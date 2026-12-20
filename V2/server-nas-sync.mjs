/**
 * server-nas-sync.mjs — Self-Hosted NAS / Home-Server Auth, Snapshot Sync & API-Key Vault
 *
 * Uses only Node built-ins (`node:crypto`) + `server-storage.mjs` + `quick-share.js`
 * so it runs identically on Synology, TrueNAS, Raspberry Pi, Docker, or local Node.
 */

import crypto from 'node:crypto';
import { mergeBackupSnapshots } from './quick-share.js';

const VAULT_RECORD_KEY = '_server_api_vault';
const AUTH_SECRET_RECORD_KEY = '_server_auth_secret';
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const PROVIDER_ENV_MAP = {
  gemini: 'GEMINI_API_KEY',
  googleTts: 'GOOGLE_TTS_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  elevenlabs: 'ELEVENLABS_API_KEY',
};

const PROVIDER_INPUT_MAP = {
  gemini: 'geminiApiKey',
  googleTts: 'googleTtsApiKey',
  openai: 'openaiApiKey',
  anthropic: 'anthropicApiKey',
  elevenlabs: 'elevenlabsApiKey',
};

export function normalizeUsername(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  if (!clean || clean.startsWith('_') || clean.length < 2 || clean.length > 40) {
    return '';
  }
  return clean;
}

export function hashPasswordScrypt(password, saltHex = '') {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password || ''), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password, storedHash) {
  if (!storedHash || !String(storedHash).includes(':')) return false;
  const [salt, expectedHex] = String(storedHash).split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(String(password || ''), salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sanitizeSnapshotSecrets(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return {};
  const copy = JSON.parse(JSON.stringify(snapshot));
  if (copy.settings && typeof copy.settings === 'object') {
    delete copy.settings.geminiApiKey;
    delete copy.settings.googleTtsApiKey;
    delete copy.settings.openaiApiKey;
    delete copy.settings.anthropicApiKey;
    delete copy.settings.elevenlabsApiKey;
    if (copy.settings.nasSync && typeof copy.settings.nasSync === 'object') {
      delete copy.settings.nasSync.token;
    }
  }
  return copy;
}

function base64UrlEncode(str) {
  return Buffer.from(str, 'utf8').toString('base64url');
}

function base64UrlDecode(str) {
  return Buffer.from(str, 'base64url').toString('utf8');
}

export function createNasSyncService(storageAdapter) {
  let cachedVault = null;
  let cachedSecret = '';
  let bootstrapPromise = null;

  async function ensureAuthSecret() {
    const envSecret = String(process.env.NAS_AUTH_SECRET || '').trim();
    if (envSecret && envSecret.length >= 16) return envSecret;
    if (cachedSecret) return cachedSecret;
    const saved = await storageAdapter.readJson('users', AUTH_SECRET_RECORD_KEY, null);
    if (saved?.secret && String(saved.secret).length >= 32) {
      cachedSecret = String(saved.secret);
      return cachedSecret;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    await storageAdapter.writeJsonAtomic('users', AUTH_SECRET_RECORD_KEY, {
      secret: generated,
      createdAt: new Date().toISOString(),
    });
    cachedSecret = generated;
    return cachedSecret;
  }

  async function loadVault() {
    if (cachedVault) return cachedVault;
    const saved = await storageAdapter.readJson('users', VAULT_RECORD_KEY, null);
    cachedVault = {
      gemini: String(saved?.gemini || '').trim(),
      googleTts: String(saved?.googleTts || '').trim(),
      openai: String(saved?.openai || '').trim(),
      anthropic: String(saved?.anthropic || '').trim(),
      elevenlabs: String(saved?.elevenlabs || '').trim(),
      updatedAt: saved?.updatedAt || null,
    };
    return cachedVault;
  }

  function readEnvKey(provider) {
    const envName = PROVIDER_ENV_MAP[provider];
    if (!envName) return '';
    const val = String(process.env[envName] || '').trim();
    if (!val || val === 'MY_GEMINI_API_KEY') return '';
    return val;
  }

  async function getVaultKey(provider) {
    const envVal = readEnvKey(provider);
    if (envVal) return envVal;
    const vault = await loadVault();
    return String(vault?.[provider] || '').trim();
  }

  function getVaultKeySync(provider) {
    const envVal = readEnvKey(provider);
    if (envVal) return envVal;
    return String(cachedVault?.[provider] || '').trim();
  }

  async function getVaultProviderFlags() {
    const vault = await loadVault();
    return {
      gemini: Boolean(readEnvKey('gemini') || vault.gemini),
      googleTts: Boolean(readEnvKey('googleTts') || vault.googleTts || readEnvKey('gemini') || vault.gemini),
      openai: Boolean(readEnvKey('openai') || vault.openai),
      anthropic: Boolean(readEnvKey('anthropic') || vault.anthropic),
      elevenlabs: Boolean(readEnvKey('elevenlabs') || vault.elevenlabs),
    };
  }

  async function saveVaultKeys(input = {}) {
    const current = await loadVault();
    const next = { ...current };
    let changed = false;
    for (const [provider, field] of Object.entries(PROVIDER_INPUT_MAP)) {
      if (Object.prototype.hasOwnProperty.call(input, field)) {
        const val = String(input[field] || '').trim();
        if (val) {
          next[provider] = val;
          changed = true;
        }
      } else if (Object.prototype.hasOwnProperty.call(input, provider)) {
        const val = String(input[provider] || '').trim();
        if (val) {
          next[provider] = val;
          changed = true;
        }
      }
    }
    if (changed) {
      next.updatedAt = new Date().toISOString();
      await storageAdapter.writeJsonAtomic('users', VAULT_RECORD_KEY, next);
      cachedVault = next;
    }
    return getVaultProviderFlags();
  }

  async function listUsers() {
    const keys = await storageAdapter.listKeys('users');
    return keys.filter((k) => !k.startsWith('_'));
  }

  async function ensureBootstrapped() {
    if (!bootstrapPromise) {
      bootstrapPromise = (async () => {
        await storageAdapter.ensureInitialized();
        await loadVault();
        await ensureAuthSecret();
        const envUser = normalizeUsername(process.env.NAS_ADMIN_USER || '');
        const envPass = String(process.env.NAS_ADMIN_PASSWORD || '');
        if (envUser && envPass.length >= 4) {
          const existing = await storageAdapter.readJson('users', envUser, null);
          if (!existing) {
            await storageAdapter.writeJsonAtomic('users', envUser, {
              username: envUser,
              passwordHash: hashPasswordScrypt(envPass),
              role: 'admin',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              lastSyncAt: null,
            });
          }
        }
      })().catch((err) => {
        bootstrapPromise = null;
        throw err;
      });
    }
    return bootstrapPromise;
  }

  async function issueToken(username) {
    const secret = await ensureAuthSecret();
    const now = Date.now();
    const exp = now + TOKEN_TTL_MS;
    const payloadStr = base64UrlEncode(JSON.stringify({ u: username, iat: now, exp }));
    const sig = crypto.createHmac('sha256', secret).update(payloadStr).digest('base64url');
    return {
      token: `${payloadStr}.${sig}`,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  async function verifyToken(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [payloadStr, sig] = token.split('.');
    if (!payloadStr || !sig) return null;
    const secret = await ensureAuthSecret();
    const expectedSig = crypto.createHmac('sha256', secret).update(payloadStr).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(base64UrlDecode(payloadStr));
      if (!parsed?.u || !parsed?.exp || Date.now() > Number(parsed.exp)) return null;
      const username = normalizeUsername(parsed.u);
      if (!username) return null;
      const user = await storageAdapter.readJson('users', username, null);
      if (!user) return null;
      return { username, role: user.role || 'user', user };
    } catch {
      return null;
    }
  }

  function extractBearerToken(req) {
    const header = String(req?.headers?.authorization || '');
    if (header.toLowerCase().startsWith('bearer ')) {
      return header.slice(7).trim();
    }
    return '';
  }

  async function authenticateRequest(req) {
    await ensureBootstrapped();
    const token = extractBearerToken(req);
    if (!token) return null;
    return verifyToken(token);
  }

  async function getPublicInfo() {
    await ensureBootstrapped();
    const users = await listUsers();
    const keyVault = await getVaultProviderFlags();
    return {
      ok: true,
      serverMode: 'vocabeln-nas-v1',
      version: '2.4.0',
      hasUsers: users.length > 0,
      userCount: users.length,
      authRequired: users.length > 0,
      firstTimeSetup: users.length === 0,
      keyVault,
    };
  }

  async function loginOrBootstrap({ username, password, registerFirstAdmin = false } = {}) {
    await ensureBootstrapped();
    const safeUser = normalizeUsername(username);
    const rawPass = String(password || '');
    if (!safeUser) {
      return { status: 400, body: { ok: false, error: 'Ungültiger Benutzername (mind. 2 Zeichen, a-z, 0-9, ._-).' } };
    }
    if (rawPass.length < 4) {
      return { status: 400, body: { ok: false, error: 'Passwort muss mindestens 4 Zeichen lang sein.' } };
    }

    const users = await listUsers();
    const existing = await storageAdapter.readJson('users', safeUser, null);

    if (users.length === 0) {
      if (!registerFirstAdmin && !existing) {
        return {
          status: 403,
          body: {
            ok: false,
            needsSetup: true,
            error: 'Noch kein NAS-Benutzer vorhanden. Bitte zuerst als Admin einrichten.',
          },
        };
      }
      const nowIso = new Date().toISOString();
      const created = {
        username: safeUser,
        passwordHash: hashPasswordScrypt(rawPass),
        role: 'admin',
        createdAt: nowIso,
        updatedAt: nowIso,
        lastSyncAt: null,
      };
      await storageAdapter.writeJsonAtomic('users', safeUser, created);
      const { token, expiresAt } = await issueToken(safeUser);
      return {
        status: 200,
        body: {
          ok: true,
          createdAdmin: true,
          token,
          expiresAt,
          user: { username: safeUser, role: 'admin', updatedAt: nowIso, lastSyncAt: null },
          keyVault: await getVaultProviderFlags(),
        },
      };
    }

    if (!existing || !verifyPasswordScrypt(rawPass, existing.passwordHash)) {
      return { status: 401, body: { ok: false, error: 'Benutzername oder Passwort stimmt nicht.' } };
    }

    const { token, expiresAt } = await issueToken(safeUser);
    return {
      status: 200,
      body: {
        ok: true,
        token,
        expiresAt,
        user: {
          username: existing.username,
          role: existing.role || 'user',
          updatedAt: existing.updatedAt || null,
          lastSyncAt: existing.lastSyncAt || null,
        },
        keyVault: await getVaultProviderFlags(),
      },
    };
  }

  async function changePassword(auth, { currentPassword, newPassword } = {}) {
    if (!auth?.user) {
      return { status: 401, body: { ok: false, error: 'Nicht angemeldet.' } };
    }
    if (!verifyPasswordScrypt(String(currentPassword || ''), auth.user.passwordHash)) {
      return { status: 403, body: { ok: false, error: 'Aktuelles Passwort stimmt nicht.' } };
    }
    const nextPass = String(newPassword || '');
    if (nextPass.length < 4) {
      return { status: 400, body: { ok: false, error: 'Neues Passwort muss mindestens 4 Zeichen lang sein.' } };
    }
    const updatedAt = new Date().toISOString();
    await storageAdapter.writeJsonAtomic('users', auth.username, {
      ...auth.user,
      passwordHash: hashPasswordScrypt(nextPass),
      updatedAt,
    });
    return { status: 200, body: { ok: true, updatedAt } };
  }

  async function getSnapshotForUser(username) {
    const safeUser = normalizeUsername(username);
    if (!safeUser) return { status: 400, body: { ok: false, error: 'Ungültiger Benutzer.' } };
    const record = await storageAdapter.readJson('sync', safeUser, null);
    if (!record) {
      return { status: 200, body: { ok: true, snapshot: null, updatedAt: null, revision: 0 } };
    }
    return {
      status: 200,
      body: {
        ok: true,
        snapshot: record.snapshot || null,
        updatedAt: record.updatedAt || null,
        revision: Number(record.revision || 1),
      },
    };
  }

  async function pushAndMergeSnapshot(username, incomingSnapshot) {
    const safeUser = normalizeUsername(username);
    if (!safeUser) return { status: 400, body: { ok: false, error: 'Ungültiger Benutzer.' } };
    if (!incomingSnapshot || typeof incomingSnapshot !== 'object') {
      return { status: 400, body: { ok: false, error: 'Snapshot fehlt oder ist ungültig.' } };
    }

    const sanitizedIncoming = sanitizeSnapshotSecrets(incomingSnapshot);
    const existing = await storageAdapter.readJson('sync', safeUser, null);
    const mergedSnapshot = existing?.snapshot
      ? sanitizeSnapshotSecrets(mergeBackupSnapshots(existing.snapshot, sanitizedIncoming))
      : sanitizedIncoming;
    const updatedAt = new Date().toISOString();
    const revision = Number(existing?.revision || 0) + 1;

    await storageAdapter.writeJsonAtomic('sync', safeUser, {
      username: safeUser,
      revision,
      updatedAt,
      snapshot: mergedSnapshot,
    });

    const user = await storageAdapter.readJson('users', safeUser, null);
    if (user) {
      await storageAdapter.writeJsonAtomic('users', safeUser, {
        ...user,
        lastSyncAt: updatedAt,
      });
    }

    return {
      status: 200,
      body: {
        ok: true,
        snapshot: mergedSnapshot,
        updatedAt,
        revision,
      },
    };
  }

  return {
    ensureBootstrapped,
    getPublicInfo,
    loginOrBootstrap,
    authenticateRequest,
    changePassword,
    getSnapshotForUser,
    pushAndMergeSnapshot,
    getVaultKey,
    getVaultKeySync,
    getVaultProviderFlags,
    saveVaultKeys,
    listUsers,
  };
}

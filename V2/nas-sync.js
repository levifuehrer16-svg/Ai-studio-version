/**
 * nas-sync.js — Client-side NAS / Home-Server Sync, Auth, Vault & App Passcode Helpers
 *
 * Keeps local-only mode working identically when no NAS URL is configured.
 * When a NAS URL is configured, connects via `/api/nas/info`, `/api/auth/login`,
 * `/api/sync/push`, `/api/nas/keys`, and configures `gemini-client.js` base URL + Bearer token.
 */

import { configureRemoteApiServer, refreshServerGeminiStatus } from './gemini-client.js';
import { mergeBackupSnapshots } from './quick-share.js';

export const DEFAULT_PASSCODE_WORD = 'LÖSCHEN';

/**
 * Pure synchronous deterministic hash (FNV-1a 64-bit double-mix + salt) so passcode
 * verification works synchronously across Web, Android WebView, and Node unit tests
 * without storing the user's raw password in plaintext.
 */
function mixHex(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function hashAppPasscode(rawPasscode, salt = 'vocabeln_v2_lock') {
  const clean = String(rawPasscode || '');
  const input = `${salt}::${clean}::${clean.length}`;
  let out = '';
  const seeds = [0x811c9dc5, 0x9e3779b1, 0x85ebca6b, 0xc2b2ae35];
  for (const s of seeds) {
    out += mixHex(input, s);
  }
  return `v1:${salt}:${out}`;
}

export function hasCustomPasscode(settings = {}) {
  return Boolean(
    String(settings?.appPasscodeHash || '').trim() ||
    String(settings?.resetPasscode || '').trim()
  );
}

export function verifyAppPasscode(entered, settings = {}) {
  const candidate = String(entered || '').trim();
  const storedHash = String(settings?.appPasscodeHash || '').trim();
  if (storedHash) {
    if (!candidate) return false;
    const parts = storedHash.split(':');
    const salt = parts.length >= 3 ? parts[1] : 'vocabeln_v2_lock';
    return hashAppPasscode(candidate, salt) === storedHash;
  }
  const legacyPlain = String(settings?.resetPasscode || '').trim();
  if (legacyPlain) {
    return candidate === legacyPlain;
  }
  return candidate.toUpperCase() === DEFAULT_PASSCODE_WORD;
}

export function normalizeServerUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function isPrivateLanHttpUrl(url) {
  if (!url || !/^http:\/\//i.test(url)) return false;
  try {
    const u = new URL(url);
    const h = u.hostname;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
    return false;
  } catch {
    return false;
  }
}

export function isAndroidLocalWebView() {
  if (typeof window === 'undefined') return false;
  const hasBridge = Boolean(window.AndroidBackup || window.AndroidWidget || window.AndroidIconBridge);
  const host = window.location?.hostname || '';
  return hasBridge && (host === '127.0.0.1' || host === 'localhost');
}

export function createNasSyncController({
  getState,
  persistState,
  collectFullSnapshot,
  applyFullSnapshot,
  onStatusChange,
  showToast,
}) {
  let autoSyncTimer = null;
  let lastError = '';
  let lastProbeInfo = null;
  let isSyncing = false;

  function getNasConfig() {
    const s = getState?.()?.settings || {};
    const cfg = s.nasSync || {};
    return {
      serverUrl: normalizeServerUrl(cfg.serverUrl || ''),
      username: String(cfg.username || '').trim(),
      token: String(cfg.token || '').trim(),
      autoSync: Boolean(cfg.autoSync),
      useServerKeys: cfg.useServerKeys !== false,
      lastSyncAt: cfg.lastSyncAt || null,
      serverKeyVault: cfg.serverKeyVault || {
        gemini: false,
        googleTts: false,
        openai: false,
        anthropic: false,
        elevenlabs: false,
      },
    };
  }

  function updateNasConfig(patch = {}) {
    const state = getState?.();
    if (!state) return;
    if (!state.settings) state.settings = {};
    const prev = getNasConfig();
    state.settings.nasSync = { ...prev, ...patch };
    persistState?.();
    applyRemoteClientConfig();
    onStatusChange?.(getStatusSummary());
  }

  function applyRemoteClientConfig() {
    const cfg = getNasConfig();
    const shouldRoute = Boolean(cfg.serverUrl && cfg.useServerKeys);
    configureRemoteApiServer({
      baseUrl: shouldRoute ? cfg.serverUrl : '',
      authToken: cfg.token || '',
    });
  }

  async function requestNasJson(path, { method = 'GET', body = null, baseUrl = '', token = '', timeoutMs = 10000 } = {}) {
    const targetBase = normalizeServerUrl(baseUrl || getNasConfig().serverUrl);
    const effectiveToken = token !== undefined && token !== '' ? token : getNasConfig().token;
    const targetUrl = `${targetBase}${path}`;

    // On Android WebView, cleartext http:// to private LAN IPs can be relayed through MainActivity's LocalAssetServer
    if (targetBase && isAndroidLocalWebView() && isPrivateLanHttpUrl(targetBase)) {
      const relayRes = await fetch('/api/nas-lan-relay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetUrl,
          method,
          headers: {
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...(effectiveToken ? { Authorization: `Bearer ${effectiveToken}` } : {}),
          },
          body: body ? JSON.stringify(body) : '',
        }),
      });
      const text = await relayRes.text().catch(() => '');
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      return { ok: relayRes.ok, status: relayRes.status, data };
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(targetUrl, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(effectiveToken ? { Authorization: `Bearer ${effectiveToken}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: controller ? controller.signal : undefined,
      });
      const data = await res.json().catch(() => null);
      return { ok: res.ok, status: res.status, data };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function getStatusSummary() {
    const cfg = getNasConfig();
    return {
      configured: Boolean(cfg.serverUrl),
      loggedIn: Boolean(cfg.token && cfg.username),
      serverUrl: cfg.serverUrl,
      username: cfg.username,
      autoSync: cfg.autoSync,
      useServerKeys: cfg.useServerKeys,
      lastSyncAt: cfg.lastSyncAt,
      serverKeyVault: cfg.serverKeyVault,
      isSyncing,
      lastError,
      probeInfo: lastProbeInfo,
    };
  }

  async function probeServer(customUrl = '') {
    const url = normalizeServerUrl(customUrl || getNasConfig().serverUrl);
    lastError = '';
    try {
      const res = await requestNasJson('/api/nas/info', { baseUrl: url, method: 'GET', timeoutMs: 7000 });
      if (!res.ok || !res.data?.ok) {
        lastError = res.data?.error || `Server antwortet nicht (HTTP ${res.status})`;
        onStatusChange?.(getStatusSummary());
        return { ok: false, error: lastError };
      }
      lastProbeInfo = res.data;
      if (res.data.keyVault) {
        updateNasConfig({
          ...(customUrl ? { serverUrl: url } : {}),
          serverKeyVault: res.data.keyVault,
        });
      }
      if (typeof refreshServerGeminiStatus === 'function') {
        refreshServerGeminiStatus({ force: true }).catch(() => {});
      }
      onStatusChange?.(getStatusSummary());
      return { ok: true, info: res.data };
    } catch (err) {
      lastError = err?.name === 'AbortError' ? 'Zeitüberschreitung beim Verbinden' : 'Server nicht erreichbar';
      onStatusChange?.(getStatusSummary());
      return { ok: false, error: lastError };
    }
  }

  async function login({ serverUrl = '', username, password, registerFirstAdmin = false } = {}) {
    const url = normalizeServerUrl(serverUrl || getNasConfig().serverUrl);
    lastError = '';
    try {
      const res = await requestNasJson('/api/auth/login', {
        baseUrl: url,
        method: 'POST',
        body: { username, password, registerFirstAdmin },
        token: '',
        timeoutMs: 10000,
      });
      if (!res.ok || !res.data?.ok) {
        lastError = res.data?.error || `Anmeldung fehlgeschlagen (HTTP ${res.status})`;
        onStatusChange?.(getStatusSummary());
        return { ok: false, error: lastError, needsSetup: Boolean(res.data?.needsSetup) };
      }
      updateNasConfig({
        serverUrl: url,
        username: res.data.user?.username || username,
        token: res.data.token || '',
        serverKeyVault: res.data.keyVault || getNasConfig().serverKeyVault,
      });
      refreshServerGeminiStatus({ force: true }).catch(() => {});
      return { ok: true, user: res.data.user, keyVault: res.data.keyVault, createdAdmin: Boolean(res.data.createdAdmin) };
    } catch (err) {
      lastError = err?.name === 'AbortError' ? 'Server antwortet nicht (Timeout)' : 'Netzwerkfehler bei der Anmeldung';
      onStatusChange?.(getStatusSummary());
      return { ok: false, error: lastError };
    }
  }

  function logout() {
    lastError = '';
    updateNasConfig({ token: '' });
    showToast?.('Vom NAS-Server abgemeldet');
  }

  async function syncNow({ silent = false } = {}) {
    const cfg = getNasConfig();
    if (!cfg.serverUrl || !cfg.token) {
      if (!silent) showToast?.('Bitte zuerst beim NAS-Server anmelden');
      return { ok: false, error: 'not_logged_in' };
    }
    if (isSyncing) return { ok: false, error: 'already_syncing' };
    isSyncing = true;
    lastError = '';
    onStatusChange?.(getStatusSummary());
    try {
      const localSnapshot = collectFullSnapshot?.() || {};
      const res = await requestNasJson('/api/sync/push', {
        method: 'POST',
        body: { snapshot: localSnapshot },
        timeoutMs: 15000,
      });
      if (!res.ok || !res.data?.ok) {
        lastError = res.data?.error || `Sync fehlgeschlagen (HTTP ${res.status})`;
        if (res.status === 401) {
          updateNasConfig({ token: '' });
        }
        if (!silent) showToast?.(lastError);
        return { ok: false, error: lastError };
      }
      if (res.data.snapshot && applyFullSnapshot) {
        const merged = mergeBackupSnapshots(localSnapshot, res.data.snapshot);
        applyFullSnapshot(merged, 'NAS-Server Sync', { silent: true });
      }
      updateNasConfig({ lastSyncAt: res.data.updatedAt || new Date().toISOString() });
      if (!silent) showToast?.(`Mit NAS synchronisiert (Rev. ${res.data.revision || 1})`);
      return { ok: true, revision: res.data.revision, updatedAt: res.data.updatedAt };
    } catch (err) {
      lastError = err?.name === 'AbortError' ? 'Sync-Timeout' : 'NAS nicht erreichbar';
      if (!silent) showToast?.(lastError);
      return { ok: false, error: lastError };
    } finally {
      isSyncing = false;
      onStatusChange?.(getStatusSummary());
    }
  }

  async function uploadKeysToVault(keys = {}) {
    const cfg = getNasConfig();
    if (!cfg.token) {
      return { ok: false, error: 'Bitte zuerst am NAS-Server anmelden.' };
    }
    try {
      const res = await requestNasJson('/api/nas/keys', {
        method: 'POST',
        body: keys,
        timeoutMs: 10000,
      });
      if (!res.ok || !res.data?.ok) {
        return { ok: false, error: res.data?.error || `Speichern fehlgeschlagen (HTTP ${res.status})` };
      }
      updateNasConfig({ serverKeyVault: res.data.keyVault || cfg.serverKeyVault });
      refreshServerGeminiStatus({ force: true }).catch(() => {});
      return { ok: true, keyVault: res.data.keyVault };
    } catch {
      return { ok: false, error: 'NAS-Tresor nicht erreichbar.' };
    }
  }

  function triggerAutoSyncDebounced(delayMs = 15000) {
    const cfg = getNasConfig();
    if (!cfg.autoSync || !cfg.token || !cfg.serverUrl) return;
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
      syncNow({ silent: true }).catch(() => {});
    }, delayMs);
  }

  applyRemoteClientConfig();

  return {
    getNasConfig,
    updateNasConfig,
    getStatusSummary,
    probeServer,
    login,
    logout,
    syncNow,
    uploadKeysToVault,
    triggerAutoSyncDebounced,
    applyRemoteClientConfig,
  };
}

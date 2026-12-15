/**
 * server-storage.mjs — Portabler, atomarer Datei-Storage-Adapter für Vocabeln V2 & Heim-NAS
 *
 * Speichert strukturierte Server-Daten (Nutzer, Jobs, Packs, Sync-Snapshots) als atomar
 * geschriebene JSON-/NDJSON-Dateien unter VOCABELN_DATA_DIR (z. B. Docker-Volume /data).
 *  - Null native C++-Abhängigkeiten (läuft identisch auf x86, ARM64, Synology, TrueNAS, Raspberry Pi)
 *  - Absturzsichere Schreibvorgänge via Temp-Datei + fs.rename
 *  - Strenger Path-Traversal-Schutz auf allen Segmenten und Schlüsseln
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_NAMESPACES = ['users', 'jobs', 'packs', 'sync', 'pairing'];

/**
 * Resolves the root server data directory from VOCABELN_DATA_DIR or a portable local default.
 */
export function resolveDataDir(customDir = '') {
  const configured = String(customDir || process.env.VOCABELN_DATA_DIR || '').trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(__dirname, '..', '.vocabeln-data');
}

/**
 * Sanitizes a single path segment (namespace or record key) to prevent path traversal.
 */
export function sanitizeSegment(raw, label = 'segment') {
  const value = String(raw || '').trim();
  if (!value || value.length > 120) {
    throw new Error(`Invalid ${label}: length out of bounds`);
  }
  if (value.includes('..') || value.includes('/') || value.includes('\\') || value.includes('\0')) {
    throw new Error(`Invalid ${label}: path traversal rejected`);
  }
  if (!/^[A-Za-z0-9._-]+$/.test(value)) {
    throw new Error(`Invalid ${label}: unsupported characters`);
  }
  return value;
}

/**
 * Resolves a safe file path inside baseDir/namespace/key.ext and verifies containment.
 */
function resolveSafeFilePath(baseDir, namespace, key, ext = '.json') {
  const safeNs = sanitizeSegment(namespace, 'namespace');
  const safeKey = sanitizeSegment(key, 'key');
  const rootResolved = path.resolve(baseDir);
  const nsDir = path.resolve(rootResolved, safeNs);
  const target = path.resolve(nsDir, `${safeKey}${ext}`);

  const rootWithSep = rootResolved.endsWith(path.sep) ? rootResolved : `${rootResolved}${path.sep}`;
  if (!nsDir.startsWith(rootWithSep) || !target.startsWith(`${nsDir}${path.sep}`)) {
    throw new Error('Resolved path escapes storage root');
  }
  return { nsDir, target };
}

/**
 * Creates a portable file-backed storage adapter suitable for local runs and Docker NAS volumes.
 */
export function createFileStorageAdapter(options = {}) {
  const baseDir = resolveDataDir(options.baseDir);

  async function ensureNamespace(namespace) {
    const safeNs = sanitizeSegment(namespace, 'namespace');
    const rootResolved = path.resolve(baseDir);
    const nsDir = path.resolve(rootResolved, safeNs);
    const rootWithSep = rootResolved.endsWith(path.sep) ? rootResolved : `${rootResolved}${path.sep}`;
    if (!nsDir.startsWith(rootWithSep)) {
      throw new Error('Namespace escapes storage root');
    }
    await fs.mkdir(nsDir, { recursive: true, mode: 0o750 });
    return nsDir;
  }

  async function ensureInitialized() {
    await fs.mkdir(baseDir, { recursive: true, mode: 0o750 });
    await Promise.all(DEFAULT_NAMESPACES.map((ns) => ensureNamespace(ns)));
    return { baseDir, namespaces: [...DEFAULT_NAMESPACES] };
  }

  async function writeJsonAtomic(namespace, key, data) {
    const { nsDir, target } = resolveSafeFilePath(baseDir, namespace, key, '.json');
    await fs.mkdir(nsDir, { recursive: true, mode: 0o750 });
    const serialized = `${JSON.stringify(data, null, 2)}\n`;
    const tmpName = `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const tmpPath = path.join(nsDir, tmpName);
    try {
      await fs.writeFile(tmpPath, serialized, { encoding: 'utf8', mode: 0o640 });
      await fs.rename(tmpPath, target);
    } catch (err) {
      try {
        await fs.unlink(tmpPath);
      } catch {
        // ignore cleanup errors
      }
      throw err;
    }
    return { ok: true, namespace, key, bytes: Buffer.byteLength(serialized, 'utf8') };
  }

  async function readJson(namespace, key, fallback = null) {
    const { target } = resolveSafeFilePath(baseDir, namespace, key, '.json');
    try {
      const raw = await fs.readFile(target, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      if (err && err.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  async function deleteRecord(namespace, key) {
    const { target } = resolveSafeFilePath(baseDir, namespace, key, '.json');
    try {
      await fs.unlink(target);
      return true;
    } catch (err) {
      if (err && err.code === 'ENOENT') return false;
      throw err;
    }
  }

  async function listKeys(namespace) {
    const nsDir = await ensureNamespace(namespace);
    try {
      const entries = await fs.readdir(nsDir, { withFileTypes: true });
      return entries
        .filter((e) => e.isFile() && e.name.endsWith('.json') && !e.name.startsWith('.'))
        .map((e) => e.name.slice(0, -5))
        .sort();
    } catch (err) {
      if (err && err.code === 'ENOENT') return [];
      throw err;
    }
  }

  async function getHealth() {
    await ensureInitialized();
    const counts = {};
    for (const ns of DEFAULT_NAMESPACES) {
      const keys = await listKeys(ns);
      counts[ns] = keys.length;
    }
    return {
      ok: true,
      adapter: 'portable-file-json',
      dataDirConfigured: Boolean(String(process.env.VOCABELN_DATA_DIR || '').trim()),
      counts,
    };
  }

  return {
    baseDir,
    ensureInitialized,
    ensureNamespace,
    writeJsonAtomic,
    readJson,
    deleteRecord,
    listKeys,
    getHealth,
  };
}

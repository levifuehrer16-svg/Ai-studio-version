/**
 * fsrs-review-log.js — Unbounded FSRS-6 Review-Log Archive (IndexedDB from Day 1)
 *
 * Stores every single vocabulary review (timestamp, cardId, rating, elapsedDays,
 * scheduledDays, durationMs, vocabScope, source) in dedicated IndexedDB
 * `vocabeln_fsrs_revlog_v1` without ever truncating old entries, so the local
 * FSRS-6 optimizer has a clean, complete history across thousands of reviews.
 *
 * Never alters existing localStorage keys or existing IndexedDB schemas.
 * Provides a graceful in-memory fallback when indexedDB is unavailable (e.g. Node tests).
 */

export const FSRS_REVLOG_DB_NAME = 'vocabeln_fsrs_revlog_v1';
export const FSRS_REVLOG_STORE_NAME = 'reviews';
const DB_VERSION = 1;

let dbPromise = null;
let memoryLogs = [];
let hydrated = false;

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

function openReviewLogDb() {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(FSRS_REVLOG_DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FSRS_REVLOG_STORE_NAME)) {
          const store = db.createObjectStore(FSRS_REVLOG_STORE_NAME, {
            keyPath: 'id',
            autoIncrement: true,
          });
          store.createIndex('by_card', 'cardId', { unique: false });
          store.createIndex('by_ts', 'timestampMs', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function normalizeReviewLogEntry(entry = {}) {
  const rawTs = entry.timestamp || entry.at || new Date().toISOString();
  const parsedMs =
    typeof entry.timestampMs === 'number' && Number.isFinite(entry.timestampMs)
      ? entry.timestampMs
      : Date.parse(String(rawTs));
  const timestampMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
  const ratingCode = Number(entry.rating_code || entry.ratingCode || 0);
  const scope = entry.vocabScope === 'active' || entry.scope === 'active' ? 'active' : 'passive';

  return {
    cardId: String(entry.cardId || entry.wordId || ''),
    timestamp: new Date(timestampMs).toISOString(),
    timestampMs,
    rating: String(entry.rating || ''),
    rating_code: ratingCode >= 1 && ratingCode <= 4 ? ratingCode : 0,
    state: String(entry.state || 'New'),
    elapsed_days: Number(entry.elapsed_days ?? entry.elapsedDays ?? 0) || 0,
    scheduled_days: Number(entry.scheduled_days ?? entry.scheduledDays ?? 0) || 0,
    duration_ms: Math.max(0, Math.round(Number(entry.duration_ms ?? entry.durationMs ?? 0) || 0)),
    desired_retention: Number(entry.desired_retention ?? entry.desiredRetention ?? 0.9) || 0.9,
    vocabScope: scope,
    source: String(entry.source || 'daily'),
  };
}

export async function initFsrsReviewLog() {
  const db = await openReviewLogDb();
  if (!db) {
    hydrated = true;
    return [...memoryLogs];
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FSRS_REVLOG_STORE_NAME, 'readonly');
      const store = tx.objectStore(FSRS_REVLOG_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        memoryLogs = rows;
        hydrated = true;
        resolve([...memoryLogs]);
      };
      req.onerror = () => {
        hydrated = true;
        resolve([...memoryLogs]);
      };
    } catch {
      hydrated = true;
      resolve([...memoryLogs]);
    }
  });
}

export async function appendFsrsReviewLog(entry) {
  const normalized = normalizeReviewLogEntry(entry);
  if (!normalized.cardId) return null;

  memoryLogs.push(normalized);
  const db = await openReviewLogDb();
  if (!db) return normalized;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FSRS_REVLOG_STORE_NAME, 'readwrite');
      const store = tx.objectStore(FSRS_REVLOG_STORE_NAME);
      const req = store.add(normalized);
      req.onsuccess = () => resolve({ ...normalized, id: req.result });
      req.onerror = () => resolve(normalized);
    } catch {
      resolve(normalized);
    }
  });
}

export async function getAllFsrsReviewLogs() {
  if (!hydrated) {
    return initFsrsReviewLog();
  }
  return [...memoryLogs];
}

export function getCachedFsrsReviewLogs() {
  return memoryLogs;
}

export function getFsrsReviewLogCountSync() {
  return memoryLogs.length;
}

export async function importFsrsReviewLogs(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  if (!hydrated) await initFsrsReviewLog();

  const existingKeys = new Set(
    memoryLogs.map((r) => `${r.cardId}_${r.timestampMs}_${r.rating_code || r.rating}`)
  );
  const fresh = [];
  for (const raw of entries) {
    const norm = normalizeReviewLogEntry(raw);
    if (!norm.cardId) continue;
    const key = `${norm.cardId}_${norm.timestampMs}_${norm.rating_code || norm.rating}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    fresh.push(norm);
  }
  if (fresh.length === 0) return 0;

  memoryLogs.push(...fresh);
  const db = await openReviewLogDb();
  if (!db) return fresh.length;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FSRS_REVLOG_STORE_NAME, 'readwrite');
      const store = tx.objectStore(FSRS_REVLOG_STORE_NAME);
      for (const item of fresh) store.add(item);
      tx.oncomplete = () => resolve(fresh.length);
      tx.onerror = () => resolve(fresh.length);
    } catch {
      resolve(fresh.length);
    }
  });
}

export async function clearFsrsReviewLogs() {
  memoryLogs = [];
  hydrated = true;
  const db = await openReviewLogDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FSRS_REVLOG_STORE_NAME, 'readwrite');
      tx.objectStore(FSRS_REVLOG_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

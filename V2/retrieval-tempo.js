/**
 * retrieval-tempo.js — Per-Card Retrieval Timer, Dynamic Rolling Median,
 * FSRS-6 Rating Suggestion & Automatic Passive -> Active Promotion.
 *
 * Pure, framework-free module implementing:
 * - Live retrieval timing capped at 20.0s
 * - Rolling median over recent 8 cards (fallback 2.1s)
 * - Honest FSRS-6 suggestion ('easy' < 0.85x median, 'hard' > 1.8x median, else 'good')
 * - Automatic Passive -> Active flip once stability >= 7d (or >= 2 clean reps) & fast recall
 * - Clean demotion back to Passive on 'again'
 * - Long-word typographic scale classes (.word-short / .word-medium / .word-long)
 */

export const RETRIEVAL_TEMPO_STORAGE_KEY = 'vocabeln_retrieval_tempo_v1';
export const MAX_RETRIEVAL_SEC = 20.0;
export const DEFAULT_MEDIAN_SEC = 2.1;
export const MEDIAN_WINDOW_SIZE = 8;

export function clampRetrievalSec(rawSec) {
  const num = Number(rawSec);
  if (!Number.isFinite(num) || num <= 0) return 0.1;
  const clamped = Math.min(MAX_RETRIEVAL_SEC, Math.max(0.1, num));
  return Math.round(clamped * 10) / 10;
}

export function calcMedianSec(samples = [], fallback = DEFAULT_MEDIAN_SEC) {
  const valid = (Array.isArray(samples) ? samples : [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= MAX_RETRIEVAL_SEC);
  if (valid.length === 0) return fallback;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(med * 10) / 10;
}

export function loadTempoSamples(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RETRIEVAL_TEMPO_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= MAX_RETRIEVAL_SEC)
      .slice(-MEDIAN_WINDOW_SIZE);
  } catch {
    return [];
  }
}

export function recordTempoSample(
  elapsedSec,
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  const clean = clampRetrievalSec(elapsedSec);
  const prev = loadTempoSamples(storage);
  const next = [...prev, clean].slice(-MEDIAN_WINDOW_SIZE);
  if (storage) {
    try {
      storage.setItem(RETRIEVAL_TEMPO_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return {
    samples: next,
    medianSec: calcMedianSec(next),
  };
}

export function suggestFsrsRating(elapsedSec, medianSec = DEFAULT_MEDIAN_SEC, ignored = false) {
  if (ignored) return null;
  const sec = Number(elapsedSec);
  const med = Number(medianSec) > 0 ? Number(medianSec) : DEFAULT_MEDIAN_SEC;
  if (!Number.isFinite(sec) || sec <= 0) return 'good';
  if (sec < med * 0.85) return 'easy';
  if (sec > med * 1.8) return 'hard';
  return 'good';
}

export function shouldFlipPassiveToActive({
  stabilityDays = 0,
  reps = 0,
  intervalDays = 0,
  elapsedSec = MAX_RETRIEVAL_SEC,
  medianSec = DEFAULT_MEDIAN_SEC,
} = {}) {
  const stab = Number(stabilityDays) || 0;
  const repCount = Number(reps) || 0;
  const interval = Number(intervalDays) || 0;
  const sec = Number(elapsedSec);
  const med = Number(medianSec) > 0 ? Number(medianSec) : DEFAULT_MEDIAN_SEC;

  const hasStabilityMaturity = stab >= 7 || (repCount >= 2 && interval >= 7);
  const isFastEnough = Number.isFinite(sec) && sec > 0 && (sec < 3.0 || sec <= med * 1.15);
  return hasStabilityMaturity && isFastEnough;
}

export function evaluatePassiveActiveTransition(
  prevScope = 'passive',
  {
    rating = 'good',
    stabilityDays = 0,
    reps = 0,
    intervalDays = 0,
    elapsedSec = MAX_RETRIEVAL_SEC,
    medianSec = DEFAULT_MEDIAN_SEC,
    ignored = false,
  } = {}
) {
  const current = prevScope === 'active' ? 'active' : 'passive';
  if (rating === 'again') {
    return {
      nextScope: 'passive',
      promoted: false,
      demoted: current === 'active',
    };
  }
  if (
    current === 'passive' &&
    !ignored &&
    (rating === 'good' || rating === 'easy' || rating === 'perfect') &&
    shouldFlipPassiveToActive({ stabilityDays, reps, intervalDays, elapsedSec, medianSec })
  ) {
    return {
      nextScope: 'active',
      promoted: true,
      demoted: false,
    };
  }
  return {
    nextScope: current,
    promoted: false,
    demoted: false,
  };
}

export function getWordScaleClass(text = '') {
  const len = String(text || '').trim().length;
  if (len > 20) return 'word-long';
  if (len > 13) return 'word-medium';
  return 'word-short';
}

export function formatTempoDisplay(elapsedSec, medianSec = DEFAULT_MEDIAN_SEC, ignored = false) {
  if (ignored) {
    return `Zeit ignoriert · Median ${Number(medianSec || DEFAULT_MEDIAN_SEC).toFixed(1)}s`;
  }
  const sec = Math.min(MAX_RETRIEVAL_SEC, Math.max(0, Number(elapsedSec) || 0));
  const cappedSuffix = sec >= MAX_RETRIEVAL_SEC ? '+' : '';
  return `${sec.toFixed(1)}s${cappedSuffix} · Median ${Number(medianSec || DEFAULT_MEDIAN_SEC).toFixed(1)}s`;
}

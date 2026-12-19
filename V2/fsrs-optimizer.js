/**
 * fsrs-optimizer.js — Lokaler Offline-FSRS-6-Optimizer (21 Parameter w0–w20)
 *
 * - Bei totalReviews < 500: offiziell hinterlegte FSRS-6 Standard-Gewichte (`default_w`).
 * - Ab totalReviews >= 500: optimiert automatisch im Hintergrund asynchron (non-blocking)
 *   alle 21 persönlichen Parameter w0..w20 lokal auf Basis der gesammelten reviewLog-Daten
 *   mit Same-Day-Review-Logik (`enable_short_term: true`).
 */

import {
  checkParameters,
  clipParameters,
  createEmptyCard,
  default_relearning_steps,
  default_w,
  fsrs,
  generatorParameters,
  Rating,
} from './vendor/ts-fsrs.js';

export const FSRS_OPTIMIZER_STORAGE_KEY = 'vocabeln_fsrs_optimizer_v1';
export const FSRS_OPTIMIZER_THRESHOLD = 500;
export const FSRS_OPTIMIZER_REOPT_STEP = 50;

const MAX_OPTIMIZER_EVENTS = 1200;

function mapEntryRating(entry) {
  if (!entry) return null;
  const code = Number(entry.rating_code);
  if (code >= 1 && code <= 4) return code;
  const r = String(entry.rating || entry.outcome || '').toLowerCase().trim();
  if (r === 'again' || r === 'fail' || r === '1') return Rating.Again;
  if (r === 'hard' || r === '2') return Rating.Hard;
  if (r === 'good' || r === 'ok' || r === '3') return Rating.Good;
  if (r === 'easy' || r === 'perfect' || r === '4') return Rating.Easy;
  return null;
}

function resolveTimestampMs(entry) {
  const raw = entry?.timestamp || entry?.at || entry?.review;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const ms = Date.parse(String(raw || ''));
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Sammelt sämtliche reviewLog-Einträge aus klassischem Tagesdeck & Daily Loop,
 * dedupliziert nach Karte + Zeitstempel und liefert chronologische Karten-Sequenzen.
 */
export function collectReviewHistory(progressMap = {}, dailyLoopSrsMap = {}, archivedLogs = []) {
  const byCard = new Map();

  const recordEvent = (cardId, log) => {
    if (!cardId || !log) return;
    const rating = mapEntryRating(log);
    const tsMs = resolveTimestampMs(log);
    if (!rating || tsMs === null) return;
    if (!byCard.has(cardId)) byCard.set(cardId, new Map());
    const eventsByTs = byCard.get(cardId);
    const dedupKey = `${tsMs}_${rating}`;
    if (!eventsByTs.has(dedupKey)) {
      eventsByTs.set(dedupKey, { tsMs, rating });
    }
  };

  const ingestMap = (sourceMap) => {
    if (!sourceMap || typeof sourceMap !== 'object') return;
    for (const [cardId, entry] of Object.entries(sourceMap)) {
      const logs = Array.isArray(entry?.reviewLog) ? entry.reviewLog : [];
      for (let idx = 0; idx < logs.length; idx++) {
        recordEvent(cardId, logs[idx]);
      }
    }
  };

  ingestMap(progressMap);
  ingestMap(dailyLoopSrsMap);

  if (Array.isArray(archivedLogs)) {
    for (let i = 0; i < archivedLogs.length; i++) {
      const row = archivedLogs[i];
      if (!row) continue;
      recordEvent(String(row.cardId || row.wordId || ''), row);
    }
  }

  const cardSequences = [];
  let totalReviews = 0;

  for (const eventsMap of byCard.values()) {
    const seq = Array.from(eventsMap.values()).sort((a, b) => a.tsMs - b.tsMs);
    if (seq.length > 0) {
      cardSequences.push(seq);
      totalReviews += seq.length;
    }
  }

  return { totalReviews, cardSequences };
}

function capCardSequences(cardSequences, maxEvents = MAX_OPTIMIZER_EVENTS) {
  let total = 0;
  for (const seq of cardSequences) total += seq.length;
  if (total <= maxEvents) return cardSequences;

  // Bevorzuge Karten mit mindestens 2 Reviews für präzise Abrufkurven-Kalibrierung
  const prioritized = [...cardSequences].sort((a, b) => b.length - a.length);
  const subset = [];
  let acc = 0;
  for (const seq of prioritized) {
    if (acc >= maxEvents) break;
    subset.push(seq);
    acc += seq.length;
  }
  return subset;
}

/**
 * Bewertet FSRS-6 Parameter (w0..w20) über Binary-Cross-Entropy (Log-Loss) + sanfte L2-Regularisierung.
 */
export function evaluateWeightsLoss(weights, cardSequences = [], { maxEvents = MAX_OPTIMIZER_EVENTS } = {}) {
  const clipped = clipParameters(
    Array.from(weights),
    default_relearning_steps.length,
    true
  );
  checkParameters(clipped);

  const scheduler = fsrs(
    generatorParameters({
      w: clipped,
      enable_short_term: true,
      enable_fuzz: false,
      request_retention: 0.9,
    })
  );

  const sequences = capCardSequences(cardSequences, maxEvents);
  let lossSum = 0;
  let sampleCount = 0;

  for (const seq of sequences) {
    if (!Array.isArray(seq) || seq.length === 0) continue;
    let card = createEmptyCard(new Date(seq[0].tsMs));
    for (let i = 0; i < seq.length; i++) {
      const ev = seq[i];
      const reviewDate = new Date(ev.tsMs);
      if (card.reps >= 1 && card.stability > 0) {
        const rawR = Number(scheduler.get_retrievability(card, reviewDate, false));
        const r = Math.max(1e-4, Math.min(1 - 1e-4, Number.isFinite(rawR) ? rawR : 0.9));
        const y = ev.rating === Rating.Again ? 0 : 1;
        lossSum += -(y * Math.log(r) + (1 - y) * Math.log(1 - r));
        sampleCount += 1;
      }
      const next = scheduler.next(card, reviewDate, ev.rating);
      card = next.card;
    }
  }

  if (sampleCount === 0) {
    return { loss: Number.POSITIVE_INFINITY, bce: Number.POSITIVE_INFINITY, sampleCount: 0, weights: clipped };
  }

  let l2 = 0;
  for (let i = 0; i < 21; i++) {
    const scale = Math.max(0.25, Math.abs(default_w[i]));
    const diff = (clipped[i] - default_w[i]) / scale;
    l2 += diff * diff;
  }
  const avgBce = lossSum / sampleCount;
  const reg = 0.0004 * (l2 / 21);

  return {
    loss: avgBce + reg,
    bce: avgBce,
    sampleCount,
    weights: clipped,
  };
}

/**
 * Optimiert lokal & asynchron im Hintergrund die 21 FSRS-6 Parameter (w0..w20),
 * sobald totalReviews >= threshold (Standard: 500).
 */
export async function optimizeFsrs6WeightsAsync(
  cardSequences = [],
  {
    totalReviews = null,
    threshold = FSRS_OPTIMIZER_THRESHOLD,
    maxPasses = 2,
    yieldMs = 0,
    onProgress = null,
  } = {}
) {
  const counted =
    totalReviews !== null && totalReviews !== undefined
      ? Number(totalReviews)
      : cardSequences.reduce((sum, s) => sum + (Array.isArray(s) ? s.length : 0), 0);

  if (counted < threshold) {
    return {
      status: 'below_threshold',
      totalReviews: counted,
      threshold,
      isPersonalized: false,
      weights: [...default_w],
      baseLoss: null,
      optimizedLoss: null,
      sampleCount: 0,
      improved: false,
    };
  }

  const evalSequences = capCardSequences(cardSequences, MAX_OPTIMIZER_EVENTS);
  let bestW = clipParameters([...default_w], default_relearning_steps.length, true);
  const baseEval = evaluateWeightsLoss(bestW, evalSequences);

  if (!Number.isFinite(baseEval.loss) || baseEval.sampleCount < 20) {
    return {
      status: 'default_retained',
      totalReviews: counted,
      threshold,
      isPersonalized: false,
      weights: [...default_w],
      baseLoss: Number.isFinite(baseEval.loss) ? Number(baseEval.loss.toFixed(6)) : null,
      optimizedLoss: Number.isFinite(baseEval.loss) ? Number(baseEval.loss.toFixed(6)) : null,
      sampleCount: baseEval.sampleCount,
      improved: false,
    };
  }

  let bestLoss = baseEval.loss;
  const stepFractions = [0.18, 0.07];
  const passes = Math.max(1, Math.min(3, Math.round(maxPasses)));

  for (let pass = 0; pass < passes; pass++) {
    const frac = stepFractions[Math.min(pass, stepFractions.length - 1)];
    for (let i = 0; i < 21; i++) {
      const step = Math.max(0.015, Math.abs(default_w[i]) * frac);
      for (const dir of [1, -1]) {
        const candidate = [...bestW];
        candidate[i] = bestW[i] + dir * step;
        const evalRes = evaluateWeightsLoss(candidate, evalSequences);
        if (evalRes.loss < bestLoss - 1e-6) {
          bestLoss = evalRes.loss;
          bestW = evalRes.weights;
          break;
        }
      }
      onProgress?.({ paramIndex: i, pass: pass + 1, totalPasses: passes });
      await new Promise((resolve) => setTimeout(resolve, yieldMs));
    }
  }

  const finalWeights = clipParameters(bestW, default_relearning_steps.length, true);
  checkParameters(finalWeights);
  const improved = bestLoss < baseEval.loss - 1e-4;

  return {
    status: improved ? 'personalized' : 'default_retained',
    totalReviews: counted,
    threshold,
    isPersonalized: improved,
    weights: improved ? finalWeights : [...default_w],
    baseLoss: Number(baseEval.loss.toFixed(6)),
    optimizedLoss: Number(bestLoss.toFixed(6)),
    sampleCount: baseEval.sampleCount,
    improved,
    executionMode: 'main_thread',
  };
}

/**
 * Führt die 21-Parameter-Optimierung bevorzugt in einem echten ES-Module-Web-Worker
 * (off-main-thread) aus und fällt in Umgebungen ohne Worker sauber auf main_thread zurück.
 */
export async function optimizeFsrs6WeightsInWorker(cardSequences = [], options = {}) {
  const canUseWorker =
    typeof Worker === 'function' &&
    typeof window !== 'undefined' &&
    options?.forceMainThread !== true;

  if (!canUseWorker) {
    return optimizeFsrs6WeightsAsync(cardSequences, options);
  }

  return new Promise((resolve) => {
    let worker = null;
    let settled = false;
    const reqId = `fsrs-opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const fallbackToMain = () => {
      if (settled) return;
      settled = true;
      try {
        worker?.terminate();
      } catch {
        // ignore
      }
      optimizeFsrs6WeightsAsync(cardSequences, options).then(resolve);
    };

    try {
      worker = new Worker(new URL('./fsrs-optimizer-worker.js', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event) => {
        const msg = event?.data || {};
        if (msg.id !== reqId) return;
        if (msg.type === 'progress') {
          options?.onProgress?.(msg.progress);
          return;
        }
        if (msg.type === 'result' && !settled) {
          settled = true;
          try {
            worker.terminate();
          } catch {
            // ignore
          }
          resolve({ ...(msg.result || {}), executionMode: 'worker' });
          return;
        }
        if (msg.type === 'error') {
          fallbackToMain();
        }
      };
      worker.onerror = () => fallbackToMain();
      const { onProgress: _ignored, forceMainThread: _ignoredFlag, ...serializableOpts } = options || {};
      worker.postMessage({
        id: reqId,
        type: 'optimize',
        cardSequences,
        options: serializableOpts,
      });
    } catch {
      fallbackToMain();
    }
  });
}

export function loadOptimizerState() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(FSRS_OPTIMIZER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveOptimizerState(stateObj) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(FSRS_OPTIMIZER_STORAGE_KEY, JSON.stringify(stateObj));
  } catch {
    // ignore storage errors
  }
}

export function clearOptimizerState() {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(FSRS_OPTIMIZER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function createFsrsOptimizerController({
  schedulerService,
  getProgressMap,
  getDailyLoopSrsMap,
  getArchivedLogs,
  onStateChange,
  threshold = FSRS_OPTIMIZER_THRESHOLD,
} = {}) {
  let isRunning = false;
  let scheduledTimer = null;
  let runtimeState = {
    status: 'below_threshold',
    isPersonalized: false,
    weights: null,
    lastOptimizedAt: null,
    lastOptimizedReviewCount: 0,
    baseLoss: null,
    optimizedLoss: null,
    sampleCount: 0,
    executionMode: 'main_thread',
  };

  function hydrateFromStorage() {
    const saved = loadOptimizerState();
    if (saved && Array.isArray(saved.weights) && saved.weights.length === 21) {
      runtimeState = {
        ...runtimeState,
        ...saved,
      };
    }
  }

  function applyWeightsToScheduler(totalReviews) {
    if (
      totalReviews >= threshold &&
      runtimeState.isPersonalized &&
      Array.isArray(runtimeState.weights) &&
      runtimeState.weights.length === 21
    ) {
      schedulerService?.setCustomWeights?.(runtimeState.weights);
      return true;
    }
    schedulerService?.setCustomWeights?.(null);
    return false;
  }

  function readMergedHistory() {
    const archived = typeof getArchivedLogs === 'function' ? getArchivedLogs() || [] : [];
    const history = collectReviewHistory(
      getProgressMap?.() || {},
      getDailyLoopSrsMap?.() || {},
      archived
    );
    return {
      ...history,
      archivedLogCount: Array.isArray(archived) ? archived.length : 0,
    };
  }

  function getStatus() {
    const { totalReviews, archivedLogCount } = readMergedHistory();
    const activePersonalized =
      totalReviews >= threshold &&
      Boolean(runtimeState.isPersonalized) &&
      Array.isArray(runtimeState.weights) &&
      runtimeState.weights.length === 21;

    return {
      totalReviews,
      archivedLogCount,
      threshold,
      pct: Math.min(100, Math.round((totalReviews / threshold) * 100)),
      isPersonalized: activePersonalized,
      isRunning,
      executionMode: runtimeState.executionMode || (typeof Worker === 'function' ? 'worker' : 'main_thread'),
      status: isRunning
        ? 'optimizing'
        : totalReviews < threshold
          ? 'below_threshold'
          : activePersonalized
            ? 'personalized'
            : runtimeState.status || 'ready',
      lastOptimizedAt: runtimeState.lastOptimizedAt || null,
      lastOptimizedReviewCount: Number(runtimeState.lastOptimizedReviewCount || 0),
      baseLoss: runtimeState.baseLoss ?? null,
      optimizedLoss: runtimeState.optimizedLoss ?? null,
      parameterCount: 21,
      weights: activePersonalized ? [...runtimeState.weights] : [...default_w],
    };
  }

  async function runOptimization({ force = false } = {}) {
    if (isRunning) return getStatus();
    const { totalReviews, cardSequences } = readMergedHistory();

    if (totalReviews < threshold) {
      applyWeightsToScheduler(totalReviews);
      const st = getStatus();
      onStateChange?.(st);
      return st;
    }

    if (
      !force &&
      runtimeState.lastOptimizedReviewCount > 0 &&
      totalReviews - runtimeState.lastOptimizedReviewCount < FSRS_OPTIMIZER_REOPT_STEP
    ) {
      return getStatus();
    }

    isRunning = true;
    onStateChange?.(getStatus());
    try {
      const res = await optimizeFsrs6WeightsInWorker(cardSequences, {
        totalReviews,
        threshold,
        maxPasses: 2,
        yieldMs: 4,
      });

      runtimeState = {
        status: res.status,
        isPersonalized: res.isPersonalized,
        weights: res.isPersonalized ? res.weights : null,
        lastOptimizedAt: new Date().toISOString(),
        lastOptimizedReviewCount: totalReviews,
        baseLoss: res.baseLoss,
        optimizedLoss: res.optimizedLoss,
        sampleCount: res.sampleCount,
        executionMode: res.executionMode || 'main_thread',
      };
      saveOptimizerState(runtimeState);
      applyWeightsToScheduler(totalReviews);
    } finally {
      isRunning = false;
      onStateChange?.(getStatus());
    }
    return getStatus();
  }

  function scheduleBackgroundRun({ delayMs = 600, force = false } = {}) {
    if (isRunning || scheduledTimer) return;
    scheduledTimer = setTimeout(() => {
      scheduledTimer = null;
      runOptimization({ force }).catch(() => {});
    }, delayMs);
  }

  function init() {
    hydrateFromStorage();
    const { totalReviews } = readMergedHistory();
    const active = applyWeightsToScheduler(totalReviews);
    if (
      totalReviews >= threshold &&
      (!active ||
        !runtimeState.lastOptimizedReviewCount ||
        totalReviews - runtimeState.lastOptimizedReviewCount >= FSRS_OPTIMIZER_REOPT_STEP)
    ) {
      scheduleBackgroundRun({ delayMs: 800, force: !runtimeState.lastOptimizedReviewCount });
    }
    const st = getStatus();
    onStateChange?.(st);
    return st;
  }

  function notifyReviewRecorded() {
    const { totalReviews } = readMergedHistory();
    if (totalReviews < threshold) {
      applyWeightsToScheduler(totalReviews);
    } else if (
      !isRunning &&
      (!runtimeState.lastOptimizedReviewCount ||
        totalReviews - runtimeState.lastOptimizedReviewCount >= FSRS_OPTIMIZER_REOPT_STEP)
    ) {
      scheduleBackgroundRun({ delayMs: 600, force: !runtimeState.lastOptimizedReviewCount });
    }
    const st = getStatus();
    onStateChange?.(st);
    return st;
  }

  function resetToDefaults() {
    clearOptimizerState();
    runtimeState = {
      status: 'default_retained',
      isPersonalized: false,
      weights: null,
      lastOptimizedAt: null,
      lastOptimizedReviewCount: 0,
      baseLoss: null,
      optimizedLoss: null,
      sampleCount: 0,
      executionMode: typeof Worker === 'function' ? 'worker' : 'main_thread',
    };
    schedulerService?.setCustomWeights?.(null);
    const st = getStatus();
    onStateChange?.(st);
    return st;
  }

  return {
    init,
    getStatus,
    notifyReviewRecorded,
    runOptimization,
    resetToDefaults,
  };
}

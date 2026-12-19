import test from 'node:test';
import assert from 'node:assert/strict';
import { createSchedulerService } from '../fsrs-scheduler.js';
import {
  FSRS_OPTIMIZER_THRESHOLD,
  collectReviewHistory,
  optimizeFsrs6WeightsAsync,
  optimizeFsrs6WeightsInWorker,
  createFsrsOptimizerController,
} from '../fsrs-optimizer.js';
import {
  FSRS_REVLOG_DB_NAME,
  initFsrsReviewLog,
  appendFsrsReviewLog,
  getAllFsrsReviewLogs,
  getCachedFsrsReviewLogs,
  importFsrsReviewLogs,
  clearFsrsReviewLogs,
} from '../fsrs-review-log.js';
import { checkParameters, default_w, Rating } from '../vendor/ts-fsrs.js';

function buildSyntheticCardSequences({ cardCount = 60, reviewsPerCard = 9, failRate = 0.25 } = {}) {
  const sequences = [];
  const startMs = Date.parse('2026-06-01T09:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;

  for (let c = 0; c < cardCount; c++) {
    const seq = [];
    let t = startMs + c * 60 * 1000;
    for (let r = 0; r < reviewsPerCard; r++) {
      // Systematische Lernkurve mit gelegentlichem Same-Day-Step + wachsenden Abständen
      const isFail = ((c * 7 + r * 3) % 100) < failRate * 100;
      const rating = r === 0 && isFail
        ? Rating.Again
        : isFail
          ? Rating.Again
          : (r % 4 === 0 ? Rating.Easy : Rating.Good);
      seq.push({ tsMs: t, rating });
      t += r === 0 ? 15 * 60 * 1000 : Math.max(1, r) * dayMs;
    }
    sequences.push(seq);
  }
  return sequences;
}

test('FSRS-6 Same-Day-Review-Logik aktiv & dynamische Gewichts-Umschaltung', () => {
  const svc = createSchedulerService();
  const infoBefore = svc.getActiveWeightsInfo();
  assert.equal(infoBefore.enableShortTerm, true);
  assert.equal(infoBefore.isPersonalized, false);
  assert.equal(infoBefore.parameterCount, 21);
  assert.equal(infoBefore.optimizerThreshold, FSRS_OPTIMIZER_THRESHOLD);

  // Same-Day Review: 09:00 Good, 14:00 Good (selber Tag, < 24h)
  const t1 = new Date('2026-12-07T09:00:00.000Z');
  const t2 = new Date('2026-12-07T14:00:00.000Z');
  const c0 = svc.createCard({ word_type: 'noun', deck_id: 'default', now: t1 });
  const r1 = svc.reviewCard(c0, 'Good', { now: t1, schedulerOptions: { enable_fuzz: false } }).card;
  const r2 = svc.reviewCard(r1, 'Good', { now: t2, schedulerOptions: { enable_fuzz: false } }).card;
  assert.ok(r2.stability > 0, 'Same-day review should preserve positive FSRS-6 stability');
  assert.equal(r2.reps, 2);

  // Gewichts-Umschaltung & Reset testen
  const custom = [...default_w];
  custom[0] = 0.35;
  const infoCustom = svc.setCustomWeights(custom);
  assert.equal(infoCustom.isPersonalized, true);
  assert.ok(Math.abs(infoCustom.weights[0] - 0.35) < 1e-6);

  const infoReset = svc.setCustomWeights(null);
  assert.equal(infoReset.isPersonalized, false);
  assert.deepEqual(infoReset.weights, [...default_w]);
});

test('FSRS-6 Optimizer: Unter 500 Reviews bleiben strikt die offiziellen Standard-Gewichte aktiv', async () => {
  const seqBelow = buildSyntheticCardSequences({ cardCount: 30, reviewsPerCard: 4 }); // 120 Reviews
  const res = await optimizeFsrs6WeightsAsync(seqBelow, { yieldMs: 0 });
  assert.equal(res.status, 'below_threshold');
  assert.equal(res.totalReviews, 120);
  assert.equal(res.isPersonalized, false);
  assert.deepEqual(res.weights, [...default_w]);
});

test('FSRS-6 Optimizer: Ab >= 500 Reviews werden 21 valide Parameter lokal optimiert', async () => {
  const seqAbove = buildSyntheticCardSequences({ cardCount: 68, reviewsPerCard: 8, failRate: 0.3 }); // 544 Reviews
  const tStart = Date.now();
  const res = await optimizeFsrs6WeightsAsync(seqAbove, { maxPasses: 2, yieldMs: 0 });
  const elapsedMs = Date.now() - tStart;

  assert.equal(res.totalReviews, 544);
  assert.equal(res.weights.length, 21);
  assert.doesNotThrow(() => checkParameters(res.weights));
  assert.ok(res.optimizedLoss <= res.baseLoss, `Expected optimizedLoss (${res.optimizedLoss}) <= baseLoss (${res.baseLoss})`);
  assert.ok(elapsedMs < 3000, `Expected background optimizer < 3000ms, took ${elapsedMs}ms`);
});

test('collectReviewHistory sammelt & dedupliziert reviewLog über Progress + Daily Loop', () => {
  const ts = '2026-12-07T10:00:00.000Z';
  const { totalReviews, cardSequences } = collectReviewHistory(
    {
      w1: { reviewLog: [{ timestamp: ts, rating: 'Good' }, { timestamp: ts, rating: 'Good' }] },
      w2: { reviewLog: [{ at: '2026-12-07T11:00:00.000Z', outcome: 'fail' }] },
    },
    {
      w3: { reviewLog: [{ timestamp: '2026-12-07T12:00:00.000Z', rating_code: 4 }] },
    }
  );
  assert.equal(totalReviews, 3);
  assert.equal(cardSequences.length, 3);
});

test('Etappe 1 (FSRS-6): Getrennte Passiv- (85%) und Aktiv-Ziel-Retention (92%)', () => {
  const svc = createSchedulerService();
  assert.equal(svc.getScopeRetention('passive'), 0.85);
  assert.equal(svc.getScopeRetention('active'), 0.92);
  assert.equal(svc.getScopeRetention('passive', { passive: 0.84, active: 0.94 }), 0.84);
  assert.equal(svc.validateScopeRetention(0.75), 0.8);
  assert.equal(svc.validateScopeRetention(0.98), 0.96);

  // Gleiche Review-Karte: Passiv (85%) ergibt längere Intervalle als Aktiv (92%)
  const t0 = new Date('2026-12-01T10:00:00.000Z');
  const t1 = new Date('2026-12-05T10:00:00.000Z');
  const base = svc.createCard({ word_type: 'noun', deck_id: 'oxford5000', now: t0 });
  const rev1 = svc.reviewCard(base, 'Good', { now: t0, schedulerOptions: { enable_fuzz: false } }).card;
  const passiveNext = svc.reviewCard(rev1, 'Good', {
    now: t1,
    vocab_scope: 'passive',
    scopeRetention: { passive: 0.85, active: 0.92 },
    schedulerOptions: { enable_fuzz: false },
  }).card;
  const activeNext = svc.reviewCard(rev1, 'Good', {
    now: t1,
    vocab_scope: 'active',
    scopeRetention: { passive: 0.85, active: 0.92 },
    schedulerOptions: { enable_fuzz: false },
  }).card;

  assert.ok(
    passiveNext.scheduled_days > activeNext.scheduled_days,
    `Expected passive interval (${passiveNext.scheduled_days}d) > active interval (${activeNext.scheduled_days}d)`
  );
});

test('Etappe 1 (FSRS-6): Unbegrenztes Review-Log-Archiv (fsrs-review-log.js) & Deduplizierung mit collectReviewHistory', async () => {
  assert.equal(FSRS_REVLOG_DB_NAME, 'vocabeln_fsrs_revlog_v1');
  await clearFsrsReviewLogs();
  await initFsrsReviewLog();

  await appendFsrsReviewLog({
    cardId: 'word-alpha',
    timestamp: '2026-12-10T09:00:00.000Z',
    rating: 'Good',
    vocabScope: 'passive',
    source: 'daily',
  });
  await appendFsrsReviewLog({
    cardId: 'word-alpha',
    timestamp: '2026-12-12T09:00:00.000Z',
    rating: 'Easy',
    vocabScope: 'active',
    source: 'loop',
  });
  const imported = await importFsrsReviewLogs([
    { cardId: 'word-beta', timestamp: '2026-12-13T10:00:00.000Z', rating: 'Hard', source: 'daily' },
  ]);
  assert.equal(imported, 1);

  const allLogs = await getAllFsrsReviewLogs();
  assert.equal(allLogs.length, 3);
  assert.equal(getCachedFsrsReviewLogs().length, 3);

  // Merge mit doppeltem Eintrag in state.progress darf nicht doppelt zählen
  const merged = collectReviewHistory(
    {
      'word-alpha': {
        reviewLog: [{ timestamp: '2026-12-10T09:00:00.000Z', rating: 'Good' }],
      },
    },
    {},
    allLogs
  );
  assert.equal(merged.totalReviews, 3);
  assert.equal(merged.cardSequences.length, 2);

  await clearFsrsReviewLogs();
});

test('Etappe 1 (FSRS-6): Web-Worker-Optimizer API mit sauberem Fallback & Controller-Status', async () => {
  const seq = buildSyntheticCardSequences({ cardCount: 68, reviewsPerCard: 8, failRate: 0.28 }); // 544 Reviews
  const res = await optimizeFsrs6WeightsInWorker(seq, { maxPasses: 1, yieldMs: 0 });
  assert.equal(res.totalReviews, 544);
  assert.equal(res.weights.length, 21);
  assert.equal(res.executionMode, 'main_thread'); // Node hat keinen Browser-Worker → sauberer Fallback

  const svc = createSchedulerService();
  const ctrl = createFsrsOptimizerController({
    schedulerService: svc,
    getProgressMap: () => ({}),
    getDailyLoopSrsMap: () => ({}),
    getArchivedLogs: () => [
      { cardId: 'w1', timestamp: '2026-12-10T09:00:00.000Z', rating: 'Good' },
      { cardId: 'w2', timestamp: '2026-12-11T09:00:00.000Z', rating: 'Easy' },
    ],
  });
  const st = ctrl.init();
  assert.equal(st.totalReviews, 2);
  assert.equal(st.archivedLogCount, 2);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeSurfaceForm,
  lemmatizeWord,
  getLemmaKey,
  indexVocabByLemma,
  findVocabByLemma,
  groupInflectedForms,
} from '../lemma-service.js';
import {
  SCAFFOLD_STAGES,
  resolveScaffoldStage,
  extractFirstSyllable,
  buildLetterScaffold,
  evaluateOverloadGuard,
  computeGentleReturnOrder,
  needsProblemWordReanchor,
  buildOfflineReanchorSentence,
} from '../retrieval-scaffolding.js';
import { selectSweetSpotDailyPackage } from '../sweet-spot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');

test('UPG-L6 lemma-service: normalizes and lemmatizes English & French inflections and irregulars', () => {
  assert.equal(normalizeSurfaceForm("  Running's! "), 'running');
  assert.equal(lemmatizeWord('ran', 'en'), 'run');
  assert.equal(lemmatizeWord('running', 'en'), 'run');
  assert.equal(lemmatizeWord('children', 'en'), 'child');
  assert.equal(lemmatizeWord('studies', 'en'), 'study');
  assert.equal(lemmatizeWord('stopped', 'en'), 'stop');
  assert.equal(lemmatizeWord('fait', 'fr'), 'faire');
  assert.equal(lemmatizeWord('allons', 'fr'), 'aller');
  assert.equal(lemmatizeWord('chevaux', 'fr'), 'cheval');
  assert.equal(getLemmaKey('running', 'en'), 'en:run');
  assert.equal(getLemmaKey('fait', 'fr'), 'fr:faire');
});

test('UPG-L6 lemma-service: indexes vocab, finds inflected surface forms and groups forms by lemma', () => {
  const vocab = [
    { id: 'v1', language: 'en', word: 'run', translation: 'laufen' },
    { id: 'v2', language: 'en', word: 'study', translation: 'lernen' },
    { id: 'v3', language: 'fr', word: 'faire', translation: 'machen' },
  ];
  const idx = indexVocabByLemma(vocab);
  assert.equal(idx.get('en:run')?.[0]?.id, 'v1');
  assert.equal(findVocabByLemma('running', vocab, 'en')?.id, 'v1');
  assert.equal(findVocabByLemma('studied', vocab, 'en')?.id, 'v2');
  assert.equal(findVocabByLemma('faisons', vocab, 'fr')?.id, 'v3');
  assert.equal(findVocabByLemma('nonexistent', vocab, 'en'), null);

  const grouped = groupInflectedForms(['run', 'ran', 'running', 'study', 'studies'], 'en');
  const runGroup = grouped.find((g) => g.lemma === 'run');
  const studyGroup = grouped.find((g) => g.lemma === 'study');
  assert.deepEqual(runGroup?.forms, ['run', 'ran', 'running']);
  assert.deepEqual(studyGroup?.forms, ['study', 'studies']);
});

test('UPG-L5 retrieval-scaffolding: fades stages from skeleton to initial to free recall', () => {
  assert.equal(resolveScaffoldStage({ fsrs: { reps: 0, lapses: 0, stability: 0 } }), SCAFFOLD_STAGES.SKELETON);
  assert.equal(resolveScaffoldStage({ fsrs: { reps: 1, lapses: 0, stability: 2 } }), SCAFFOLD_STAGES.SKELETON);
  assert.equal(resolveScaffoldStage({ fsrs: { reps: 3, lapses: 0, stability: 5 } }), SCAFFOLD_STAGES.INITIAL);
  assert.equal(resolveScaffoldStage({ fsrs: { reps: 5, lapses: 0, stability: 15 } }), SCAFFOLD_STAGES.FREE);
  // Repeated lapses on low stability stay in skeleton stage
  assert.equal(resolveScaffoldStage({ fsrs: { reps: 5, lapses: 3, stability: 5 } }), SCAFFOLD_STAGES.SKELETON);
});

test('UPG-L5 retrieval-scaffolding: builds letter scaffold, increments tips cleanly & extracts first syllable', () => {
  const skel0 = buildLetterScaffold('reluctant', SCAFFOLD_STAGES.SKELETON, 0);
  assert.equal(skel0.visible, true);
  assert.ok(skel0.display.includes('_'), 'Skeleton should mask letters with underscores');
  assert.ok(skel0.revealedCount >= 2, 'Skeleton reveals initial anchor letters');
  assert.ok(skel0.remainingHidden > 0);

  const skel1 = buildLetterScaffold('reluctant', SCAFFOLD_STAGES.SKELETON, 1);
  assert.equal(skel1.revealedCount, skel0.revealedCount + 1, 'Each tip reveals exactly +1 letter');

  const init0 = buildLetterScaffold('reluctant', SCAFFOLD_STAGES.INITIAL, 0);
  assert.equal(init0.revealedCount, 1, 'Initial stage reveals only first letter');

  const free0 = buildLetterScaffold('reluctant', SCAFFOLD_STAGES.FREE, 0);
  assert.equal(free0.visible, false);
  assert.equal(free0.display, '', 'Free stage shows no pattern until tip is requested');
  const free1 = buildLetterScaffold('reluctant', SCAFFOLD_STAGES.FREE, 1);
  assert.equal(free1.visible, true);
  assert.equal(free1.revealedCount, 1, 'Tip button reveals first letter on free stage');

  assert.equal(extractFirstSyllable('reluctant'), 'rel');
  assert.equal(extractFirstSyllable('go'), 'go');
});

test('UPG-L6 overload guard: throttles new words when due backlog is high or daily time budget is tight', () => {
  const calm = evaluateOverloadGuard({ dueCount: 8, dailyMinutesBudget: 0, baseLightQuota: 3, baseChallengingQuota: 5 });
  assert.equal(calm.throttled, false);
  assert.equal(calm.lightQuota + calm.challengingQuota, 8);

  const throttled = evaluateOverloadGuard({ dueCount: 32, dueThreshold: 25, baseLightQuota: 3, baseChallengingQuota: 5 });
  assert.equal(throttled.throttled, true);
  assert.equal(throttled.brakeActive, true);
  assert.equal(throttled.lightQuota + throttled.challengingQuota, 0);
  assert.match(throttled.message, /Neuwörter-Bremse/);

  const budgeted = evaluateOverloadGuard({
    dueCount: 24,
    dueThreshold: 40,
    dailyMinutesBudget: 10,
    avgSecPerCard: 20,
    baseLightQuota: 3,
    baseChallengingQuota: 5,
  });
  // 10 min = 600s / 20s = 30 total cards -> 6 remaining slots for new cards (< 8)
  assert.equal(budgeted.throttled, true);
  assert.equal(budgeted.lightQuota + budgeted.challengingQuota, 6);
  assert.match(budgeted.message, /Tageszeit-Budget/);
});

test('UPG-L6 gentle return & problem-word re-anchoring work deterministically', () => {
  const pastIso = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
  const dueEntries = [
    { id: 'hard-old', progress: { fsrs: { due: pastIso, stability: 2, lapses: 1, rMock: 0.25 } } },
    { id: 'warm-1', progress: { fsrs: { due: pastIso, stability: 12, lapses: 0, rMock: 0.91 } } },
    { id: 'mid-1', progress: { fsrs: { due: pastIso, stability: 6, lapses: 0, rMock: 0.65 } } },
  ];
  const res = computeGentleReturnOrder(dueEntries, {
    getRetrievability: (fsrs) => fsrs.rMock,
    overdueGapDays: 3,
  });
  assert.equal(res.isGentleReturn, true);
  assert.equal(res.ordered[0].id, 'warm-1', 'Easiest/highest-R card should lead the gentle warm-up');
  assert.equal(res.ordered[2].id, 'hard-old');
  assert.match(res.calmHeadline, /Sanfter Wiedereinstieg/);

  assert.equal(needsProblemWordReanchor({ fsrs: { lapses: 4, leech: false } }), true);
  assert.equal(needsProblemWordReanchor({ fsrs: { lapses: 4, leech: false }, reanchoredAtLapse: 4 }), false);
  assert.equal(needsProblemWordReanchor({ fsrs: { lapses: 2, leech: true } }), true);

  const enSentence = buildOfflineReanchorSentence({ word: 'resilient', translation: 'widerstandsfähig', language: 'en' });
  assert.match(enSentence, /resilient/);
  const frSentence = buildOfflineReanchorSentence({ word: 'persévérer', translation: 'durchhalten', language: 'fr' });
  assert.match(frSentence, /persévérer/);
});

test('UPG-L6 sweet-spot integration: deduplicates lemmas and applies overload guard', () => {
  const candidates = [
    { id: 'a1', language: 'en', word: 'run', level: 'A2', translation: 'laufen' },
    { id: 'a2', language: 'en', word: 'running', level: 'A2', translation: 'laufend' },
    { id: 'a3', language: 'en', word: 'coherent', level: 'B2', translation: 'schlüssig' },
  ];
  const dueCandidates = [];
  const progress = {};
  for (let i = 0; i < 30; i += 1) {
    const id = `due-${i}`;
    dueCandidates.push({ id, language: 'en', word: `word${i}`, level: 'B1', translation: `wort${i}` });
    progress[id] = { status: 'learning', nextDueAt: '2026-01-01T00:00:00.000Z', fsrs: { due: '2026-01-01T00:00:00.000Z', stability: 4 } };
  }
  const pkg = selectSweetSpotDailyPackage({
    candidates: [...dueCandidates, ...candidates],
    progress,
    dailyGoal: 10,
    todayKey: '2026-12-18',
    enableOverloadGuard: true,
    dueThrottleThreshold: 25,
    dedupeByLemma: true,
  });
  assert.equal(pkg.overloadGuard.throttled, true);
  assert.equal(pkg.overloadGuard.brakeActive, true);
  assert.equal(
    pkg.stats.newSweetSpotCount + pkg.stats.newChallengingCount,
    0,
    'New words must pause when due backlog exceeds threshold'
  );

  const openPkg = selectSweetSpotDailyPackage({
    candidates,
    progress: {},
    dailyGoal: 10,
    todayKey: '2026-12-18',
    enableOverloadGuard: true,
    dedupeByLemma: true,
  });
  assert.equal(openPkg.ids.length, 2, 'Inflected duplicate "running" must be collapsed with lemma "run"');
});

test('Etappe 3 wiring across HTML, CSS, JS, Service Worker & Android APK build script', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');
  const loopJs = fs.readFileSync(path.join(V2_DIR, 'daily-loop.js'), 'utf8');
  const translatorJs = fs.readFileSync(path.join(V2_DIR, 'example-translator.js'), 'utf8');
  const readerJs = fs.readFileSync(path.join(V2_DIR, 'book-reader.js'), 'utf8');
  const swJs = fs.readFileSync(path.join(V2_DIR, 'sw.js'), 'utf8');
  const buildSh = fs.readFileSync(path.join(V2_DIR, 'android/build-apk.sh'), 'utf8');

  assert.ok(html.includes('id="setting-daily-time-budget"'));
  assert.ok(appJs.includes('id="daily-scaffold-tip-btn"'));
  assert.ok(appJs.includes('id="daily-extras-toggle-btn"'));
  assert.ok(appJs.includes('id="daily-extras-body"'));
  assert.ok(appJs.includes('id="daily-reanchor-btn"'));
  assert.ok(loopJs.includes('id="dl-scaffold-tip-btn"'));
  assert.ok(loopJs.includes('id="dl-reanchor-btn"'));
  assert.ok(translatorJs.includes('findVocabByLemma'));
  assert.ok(readerJs.includes('lemmatizeWord'));
  assert.ok(css.includes('.dl-scaffold-bar'));
  assert.ok(css.includes('.qs-guard-banner'));
  assert.ok(css.includes('.dl-reanchor-row'));
  assert.ok(swJs.includes('./retrieval-scaffolding.js'));
  assert.ok(swJs.includes('./lemma-service.js'));
  assert.ok(buildSh.includes('"retrieval-scaffolding.js"'));
  assert.ok(buildSh.includes('"lemma-service.js"'));
});

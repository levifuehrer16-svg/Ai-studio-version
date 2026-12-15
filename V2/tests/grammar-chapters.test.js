import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeGrammarAnswer,
  evaluateChapterExercise,
  computeChapterMastery,
  isGrammarProfileColdStart,
  buildColdStartDiagnostic,
  normalizeGeneratedChapter,
  generateCustomGrammarChapter,
} from '../grammar-chapters.js';
import { createGrammarTrackerController } from '../grammar-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'grammar-rules.json'), 'utf8'));
const CHAPTERS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'grammar-chapters.json'), 'utf8'));

test('grammar-chapters.json: 12 kuratierte EN/FR-Kapitel mit gültigen Rule-IDs und je 5 Übungen', () => {
  const ruleIds = new Set(RULES.map((r) => r.id));

  // Alle 5 ursprünglichen EN-Regeln müssen erhalten bleiben
  for (const legacyId of [
    'WORD_ORDER_SPO_PT',
    'NO_VERB_SPLIT',
    'FRONTED_TIME_COMMA',
    'TENSE_CONSISTENCY',
    'CONNECTOR_USAGE',
  ]) {
    assert.ok(ruleIds.has(legacyId), `Legacy-Regel fehlt: ${legacyId}`);
  }

  assert.equal(CHAPTERS.length, 12);
  const enChapters = CHAPTERS.filter((c) => c.language === 'en');
  const frChapters = CHAPTERS.filter((c) => c.language === 'fr');
  assert.equal(enChapters.length, 6);
  assert.equal(frChapters.length, 6);

  const seenIds = new Set();
  for (const ch of CHAPTERS) {
    assert.ok(ch.id && !seenIds.has(ch.id), `Doppelte oder leere Kapitel-ID: ${ch.id}`);
    seenIds.add(ch.id);
    assert.ok(ch.title && ch.subtitle, `Titel/Untertitel fehlen bei ${ch.id}`);
    assert.ok(Array.isArray(ch.linkedRuleIds) && ch.linkedRuleIds.length >= 1, `linkedRuleIds fehlen bei ${ch.id}`);
    for (const rid of ch.linkedRuleIds) {
      assert.ok(ruleIds.has(rid), `Unbekannte linkedRuleId "${rid}" in ${ch.id}`);
    }
    assert.ok(ch.summaryCard?.coreRule, `coreRule fehlt in ${ch.id}`);
    assert.ok(ch.summaryCard?.formula, `formula fehlt in ${ch.id}`);
    assert.ok(Array.isArray(ch.summaryCard?.commonTraps) && ch.summaryCard.commonTraps.length >= 1);
    assert.equal(ch.exercises.length, 5, `Erwartet 5 Übungen in ${ch.id}`);

    for (const ex of ch.exercises) {
      assert.ok(ruleIds.has(ex.rule_id), `Unbekannte Exercise rule_id "${ex.rule_id}" in ${ch.id}`);
      assert.ok(Array.isArray(ex.acceptedAnswers) && ex.acceptedAnswers.length >= 1);
      assert.ok(ex.prompt && ex.sentence && ex.explanation);
    }
  }
});

test('normalizeGrammarAnswer & evaluateChapterExercise: tolerante Bewertung + EWMA-Evaluation', () => {
  assert.equal(normalizeGrammarAnswer("  She’s  lived there! "), "she's lived there");
  assert.equal(normalizeGrammarAnswer('« Il faut que tu fasses »'), 'il faut que tu fasses');

  const ex = CHAPTERS[0].exercises[0];
  const expected = ex.acceptedAnswers[0];

  const ok = evaluateChapterExercise(ex, `  ${expected.toUpperCase()}!  `);
  assert.equal(ok.correct, true);
  assert.equal(ok.evaluation.rule_id, ex.rule_id);
  assert.equal(ok.evaluation.result, 'hit');
  assert.equal(ok.evaluation.correction, null);

  const miss = evaluateChapterExercise(ex, 'completely wrong answer');
  assert.equal(miss.correct, false);
  assert.equal(miss.evaluation.rule_id, ex.rule_id);
  assert.equal(miss.evaluation.result, 'miss');
  assert.equal(miss.evaluation.correction, expected);
});

test('EWMA-Rückkopplung: Übungen & Kaltstart-Check aktualisieren grammarTracker-Profil live', () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const tracker = createGrammarTrackerController({
    getRules: () => RULES,
    storage,
  });

  // Anfangs: Kaltstart-Profil (alle Regeln untested)
  assert.equal(isGrammarProfileColdStart(tracker.getProfile()), true);

  const frSubjonctif = CHAPTERS.find((c) => c.id === 'fr_cap_subjonctif');
  assert.ok(frSubjonctif);
  assert.equal(computeChapterMastery(frSubjonctif, tracker.getProfile()).status, 'untested');

  // 3 falsche Antworten (MIN_OBS=3) -> Profil ist kein Kaltstart mehr & Kapitel rutscht in critical/unstable
  const miss1 = evaluateChapterExercise(frSubjonctif.exercises[0], 'fais');
  const miss2 = evaluateChapterExercise(frSubjonctif.exercises[1], 'a');
  const miss3 = evaluateChapterExercise(frSubjonctif.exercises[2], 'est');
  tracker.recordEvaluations([miss1.evaluation, miss2.evaluation, miss3.evaluation], { sourceId: 'chapter_test_1' });

  assert.equal(isGrammarProfileColdStart(tracker.getProfile()), false);
  const afterMisses = computeChapterMastery(frSubjonctif, tracker.getProfile());
  assert.equal(afterMisses.misses, 3);
  assert.ok(afterMisses.status === 'critical' || afterMisses.status === 'unstable');

  // Mehrere Treffer -> Kapitel steigt im EWMA-Score deutlich an
  const hitEvals = frSubjonctif.exercises.map(
    (ex) => evaluateChapterExercise(ex, ex.acceptedAnswers[0]).evaluation
  );
  tracker.recordEvaluations([...hitEvals, ...hitEvals], { sourceId: 'chapter_test_2' });

  const afterHits = computeChapterMastery(frSubjonctif, tracker.getProfile());
  assert.ok(afterHits.percent > afterMisses.percent, 'EWMA-Prozentwert muss nach Treffern steigen');
  assert.equal(afterHits.hits, 10);
});

test('buildColdStartDiagnostic: mischt EN & FR ausgewogen und respektiert Sprachfilter', () => {
  const mixed = buildColdStartDiagnostic(CHAPTERS, { language: 'all', maxItems: 6 });
  assert.equal(mixed.length, 6);
  const langs = new Set(mixed.map((item) => item.language));
  assert.deepEqual([...langs].sort(), ['en', 'fr']);
  // Alternierend EN / FR
  assert.notEqual(mixed[0].language, mixed[1].language);

  const onlyFr = buildColdStartDiagnostic(CHAPTERS, { language: 'fr', maxItems: 4 });
  assert.equal(onlyFr.length, 4);
  assert.ok(onlyFr.every((item) => item.language === 'fr'));

  const onlyEn = buildColdStartDiagnostic(CHAPTERS, { language: 'en', maxItems: 4 });
  assert.equal(onlyEn.length, 4);
  assert.ok(onlyEn.every((item) => item.language === 'en'));
});

test('normalizeGeneratedChapter & generateCustomGrammarChapter: Gemini-Output & Offline-Fallback', async () => {
  // 1. Mit simulierter Gemini-Antwort
  const mockGemini = async () => ({
    ok: true,
    text: JSON.stringify({
      title: 'Participle Clauses',
      subtitle: 'Sätze stilvoll verkürzen',
      level: 'C1',
      linkedRuleIds: ['PASSIVE_PARTICIPLES', 'NON_EXISTENT_RULE'],
      summaryCard: {
        coreRule: 'Partizipien ersetzen Relativ- und Nebensätze bei gleichem Subjekt.',
        formula: 'V-ing (aktiv) / V3 (passiv), Hauptsatz',
        signalWords: ['Having finished', 'Built in'],
        commonTraps: [{ wrong: 'Having finish...', right: 'Having finished...', why: 'Perfektpartizip nutzt V3.' }],
      },
      exercises: [
        {
          id: 'p1',
          type: 'cloze',
          rule_id: 'PASSIVE_PARTICIPLES',
          prompt: 'Setze das Partizip ein:',
          sentence: '___ (build) in 1920, the bridge still stands.',
          acceptedAnswers: ['Built'],
          hint: 'Passiv -> 3. Form',
          explanation: 'Passive Bedeutung verlangt das Past Participle.',
        },
      ],
    }),
  });

  const aiRes = await generateCustomGrammarChapter({
    topic: 'Participle Clauses',
    language: 'en',
    rules: RULES,
    geminiCall: mockGemini,
  });
  assert.equal(aiRes.source, 'gemini');
  assert.equal(aiRes.chapter.isCustom, true);
  assert.deepEqual(aiRes.chapter.linkedRuleIds, ['PASSIVE_PARTICIPLES']);
  assert.equal(aiRes.chapter.exercises.length, 1);

  // 2. Fallback bei fehlgeschlagenem / offline KI-Aufruf
  const fallbackRes = await generateCustomGrammarChapter({
    topic: 'Le Gérondif',
    language: 'fr',
    notesText: 'en + participe présent',
    rules: RULES,
    geminiCall: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(fallbackRes.source, 'local');
  assert.equal(fallbackRes.chapter.language, 'fr');
  assert.equal(fallbackRes.chapter.title, 'Le Gérondif');
  assert.ok(fallbackRes.chapter.summaryCard.coreRule.includes('participe présent'));

  // 3. Direktes Normalisieren filtert unbekannte Rule-IDs sauber auf Fallback
  const norm = normalizeGeneratedChapter(
    { title: 'Test', language: 'en', linkedRuleIds: ['UNKNOWN'] },
    { language: 'en', rules: RULES }
  );
  assert.equal(norm.linkedRuleIds.length, 1);
  assert.ok(RULES.some((r) => r.id === norm.linkedRuleIds[0]));
});

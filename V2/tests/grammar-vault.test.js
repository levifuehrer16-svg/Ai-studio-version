import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALPHA,
  HISTORY_CAP,
  QUICK_CHECK_WEIGHT,
  FULL_EXAM_WEIGHT,
  VAULT_INSIGHT_THRESHOLD,
  ewmaHit,
  ewmaMiss,
  createEmptyProfile,
  applyEvaluations,
  deriveErrorPersistence,
  getRuleRecentExamples,
  getErrorVaultSummary,
  filterErrorHistory,
  planVaultQuickCheckSlots,
  createGrammarTrackerController,
} from '../grammar-tracker.js';
import {
  normalizeGrammarAnswer,
  evaluateChapterExercise,
  buildVaultWeightedOfflineDiagnostic,
} from '../grammar-chapters.js';
import {
  resolveConfiguredGrammarModel,
  validateQuickCheckQuestions,
  generateQuickCheckQuestions,
  analyzeVaultPatterns,
} from '../server-grammar-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'grammar-rules.json'), 'utf8'));
const CHAPTERS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'grammar-chapters.json'), 'utf8'));

function fakeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('Sanftere EWMA-Gewichtung: 2-Min.-Check (0,5×) bewegt Score exakt halb so stark wie Klausur (1,0×)', () => {
  assert.equal(QUICK_CHECK_WEIGHT, 0.5);
  assert.equal(FULL_EXAM_WEIGHT, 1.0);

  const hitFull = ewmaHit(0.5, FULL_EXAM_WEIGHT) - 0.5;
  const hitGentle = ewmaHit(0.5, QUICK_CHECK_WEIGHT) - 0.5;
  assert.ok(Math.abs(hitGentle - hitFull * 0.5) < 1e-9);

  const missFull = 0.5 - ewmaMiss(0.5, FULL_EXAM_WEIGHT);
  const missGentle = 0.5 - ewmaMiss(0.5, QUICK_CHECK_WEIGHT);
  assert.ok(Math.abs(missGentle - missFull * 0.5) < 1e-9);
  assert.ok(Math.abs(hitGentle - (ALPHA * 0.5 * 0.5)) < 1e-9);
});

test('Hybrid Error Vault: Kurzzeitfehler vs. Langzeitfehler deterministisch getrennt', () => {
  const ruleId = 'IF_CLAUSES';
  let profile = createEmptyProfile(RULES);

  // 1. Erster Fehler an Tag 1 -> Kurzzeitfehler
  const r1 = applyEvaluations(
    profile,
    [{ rule_id: ruleId, result: 'miss', sentence: 'If I would go...', user_answer: 'would go', correction: 'went' }],
    { now: '2026-12-10T10:00:00Z', sourceKind: 'quick_check', weight: QUICK_CHECK_WEIGHT }
  );
  profile = r1.profile;
  assert.equal(profile[ruleId].persistence_tier, 'short_term');
  assert.equal(deriveErrorPersistence(profile[ruleId]), 'short_term');
  assert.equal(r1.historyEntries[0].user_answer, 'would go');
  assert.equal(r1.historyEntries[0].source_kind, 'quick_check');
  assert.equal(r1.historyEntries[0].weight, 0.5);

  // 2. Zweiter Fehler an einem anderen Tag (Tag 2) -> Langzeitfehler
  const r2 = applyEvaluations(
    profile,
    [{ rule_id: ruleId, result: 'miss', sentence: 'If she will come...', user_answer: 'will come', correction: 'comes' }],
    { now: '2026-12-12T10:00:00Z', sourceKind: 'klausur', weight: FULL_EXAM_WEIGHT }
  );
  profile = r2.profile;
  assert.equal(profile[ruleId].persistence_tier, 'long_term');
  assert.equal(profile[ruleId].miss_days.length, 2);
  assert.equal(r2.historyEntries[0].source_kind, 'klausur');
  assert.equal(r2.historyEntries[0].weight, 1.0);
});

test('Rollierendes Rohdaten-Fenster (HISTORY_CAP = 100) & max. 3–5 Beispiele pro Muster', () => {
  assert.equal(HISTORY_CAP, 100);
  const s = fakeStorage();
  const ctrl = createGrammarTrackerController({ getRules: () => RULES, storage: s });

  for (let i = 0; i < 120; i++) {
    ctrl.recordEvaluations(
      [
        {
          rule_id: i % 2 === 0 ? 'IF_CLAUSES' : 'TENSE_CONSISTENCY',
          result: 'miss',
          sentence: `Sample sentence number ${i}`,
          user_answer: `wrong_${i}`,
          correction: `right_${i}`,
        },
      ],
      {
        sourceId: `quick_check:s${i}`,
        sourceKind: 'quick_check',
        weight: QUICK_CHECK_WEIGHT,
        now: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
      }
    );
  }

  assert.equal(ctrl.getHistory().length, 100);
  const examples = getRuleRecentExamples(ctrl.getHistory(), 'IF_CLAUSES', 5);
  assert.equal(examples.length, 5);
  assert.equal(examples[0].sentence, 'Sample sentence number 118');

  const summary = ctrl.getVaultSummary({ language: 'en' });
  assert.equal(summary.windowMistakeCount, 100);
  const ifRow = summary.byRule.find((r) => r.rule.id === 'IF_CLAUSES');
  assert.ok(ifRow);
  assert.equal(ifRow.recentExamples.length, 5);
});

test('Proportionaler 70/30-Planer: Kaltstart, Langzeit-Priorität & Max-2-Deckel', () => {
  // 1. Kaltstart bei leerem Vault
  const emptyPlan = planVaultQuickCheckSlots({
    profile: createEmptyProfile(RULES),
    history: [],
    rules: RULES,
    language: 'all',
    totalSlots: 6,
  });
  assert.equal(emptyPlan.mode, 'cold_start');
  assert.equal(emptyPlan.slots.length, 6);

  // 2. Gemischter Vault: IF_CLAUSES = Langzeitfehler (mehrere Tage), CONNECTOR_USAGE = Kurzzeitfehler
  let profile = createEmptyProfile(RULES);
  const history = [];
  const pushEval = (ev, opts) => {
    const res = applyEvaluations(profile, [ev], opts);
    profile = res.profile;
    history.push(...res.historyEntries);
  };

  pushEval(
    { rule_id: 'IF_CLAUSES', result: 'miss', sentence: 'If I would know...', user_answer: 'would know', correction: 'knew' },
    { now: '2026-12-08T09:00:00Z', sourceKind: 'klausur', weight: 1.0 }
  );
  pushEval(
    { rule_id: 'IF_CLAUSES', result: 'miss', sentence: 'If he would stay...', user_answer: 'would stay', correction: 'stayed' },
    { now: '2026-12-10T09:00:00Z', sourceKind: 'klausur', weight: 1.0 }
  );
  pushEval(
    { rule_id: 'IF_CLAUSES', result: 'miss', sentence: 'If we would leave...', user_answer: 'would leave', correction: 'left' },
    { now: '2026-12-13T09:00:00Z', sourceKind: 'quick_check', weight: 0.5 }
  );
  pushEval(
    { rule_id: 'CONNECTOR_USAGE', result: 'miss', sentence: 'Despite of the rain...', user_answer: 'Despite of', correction: 'Despite' },
    { now: '2026-12-13T10:00:00Z', sourceKind: 'quick_check', weight: 0.5 }
  );
  pushEval(
    { rule_id: 'GERUND_INFINITIVE', result: 'miss', sentence: 'I look forward to see you.', user_answer: 'see', correction: 'seeing' },
    { now: '2026-12-13T11:00:00Z', sourceKind: 'quick_check', weight: 0.5 }
  );

  const plan = planVaultQuickCheckSlots({
    profile,
    history,
    rules: RULES,
    language: 'en',
    totalSlots: 6,
    now: '2026-12-14T10:00:00Z',
  });

  assert.equal(plan.mode, 'vault_70_30');
  assert.equal(plan.totalSlots, 6);
  assert.equal(plan.vaultSlotsCount, 4);
  assert.equal(plan.refreshSlotsCount, 2);

  // Langzeitfehler IF_CLAUSES bekommt die meisten Vault-Slots (gedeckelt auf max. 2)
  const ifSlots = plan.slots.filter((s) => s.rule_id === 'IF_CLAUSES');
  assert.equal(ifSlots.length, 2);
  assert.equal(ifSlots[0].persistence_tier, 'long_term');
  assert.ok(ifSlots[0].recent_examples.length >= 2);

  // Offline-Kapitel-Fallback nutzt den 70/30-Plan ohne Absturz
  const offlineItems = buildVaultWeightedOfflineDiagnostic(CHAPTERS, plan, { language: 'en', maxItems: 6 });
  assert.equal(offlineItems.length, 6);
  assert.ok(offlineItems.some((item) => item.rule_id === 'IF_CLAUSES'));
});

test('Tolerante Auswertung: accepted_answers[] (Kurz-/Langform), Handy-Apostrophe & Leerzeichen', () => {
  assert.equal(normalizeGrammarAnswer("  don’t   go  "), "don't go");
  assert.equal(normalizeGrammarAnswer("j‘ai\u00A0fait!"), "j'ai fait");

  const ex = {
    rule_id: 'IF_CLAUSES',
    sentence: 'If you ___ hurry, we will miss the train.',
    accepted_answers: ["don't", 'do not'],
    explanation: 'If-Clause Typ I nutzt Simple Present im if-Satz.',
  };

  const shortCurly = evaluateChapterExercise(ex, '  DON’T  ');
  assert.equal(shortCurly.correct, true);
  assert.equal(shortCurly.evaluation.result, 'hit');
  assert.equal(shortCurly.evaluation.user_answer, 'DON’T');

  const longForm = evaluateChapterExercise(ex, 'do   not');
  assert.equal(longForm.correct, true);

  const wrong = evaluateChapterExercise(ex, "won’t");
  assert.equal(wrong.correct, false);
  assert.equal(wrong.evaluation.result, 'miss');
  assert.equal(wrong.evaluation.user_answer, "won’t");
  assert.equal(wrong.evaluation.correction, "don't");
});

test('Server-Modell-Router (.env-konfigurierbar) & JSON-Validator ohne feste Modellnamen', async () => {
  const customEnv = {
    GEMINI_API_KEY: 'test-key-123',
    GEMINI_PRIMARY_MODEL: 'my-custom-quality-model',
    GEMINI_BATCH_MODEL: 'my-custom-fast-model',
    GEMINI_FALLBACK_MODELS: 'my-custom-quality-model,my-custom-fast-model',
  };

  const fastResolved = resolveConfiguredGrammarModel({ preference: 'fast' }, customEnv);
  assert.equal(fastResolved.available, true);
  assert.equal(fastResolved.provider, 'gemini');
  assert.equal(fastResolved.model, 'my-custom-fast-model');

  const qualityResolved = resolveConfiguredGrammarModel({ preference: 'quality' }, customEnv);
  assert.equal(qualityResolved.model, 'my-custom-quality-model');

  // Validator filtert Duplikate aus recentSentences und akzeptiert accepted_answers[]
  const validated = validateQuickCheckQuestions(
    {
      questions: [
        {
          rule_id: 'IF_CLAUSES',
          language: 'en',
          type: 'cloze',
          prompt: 'Ergänze:',
          sentence: 'If she ___ call, tell me.',
          accepted_answers: ["doesn't", 'does not'],
          explanation: 'Simple Present im if-Satz.',
        },
        {
          rule_id: 'IF_CLAUSES',
          language: 'en',
          type: 'cloze',
          prompt: 'Duplikat:',
          sentence: 'Already shown sentence.',
          accepted_answers: ['had'],
          explanation: 'Sollte gefiltert werden.',
        },
        {
          rule_id: 'IF_CLAUSES',
          language: 'en',
          type: 'mcq',
          prompt: 'Wähle richtig:',
          sentence: 'If I ___ rich, I would travel.',
          options: ['were', 'would be', 'am'],
          accepted_answers: ['were'],
          explanation: 'Typ II nutzt Simple Past.',
        },
      ],
    },
    {
      slots: [
        { rule_id: 'IF_CLAUSES', rule_name: 'If-Clauses', language: 'en', bucket: 'vault', persistence_tier: 'long_term' },
        { rule_id: 'IF_CLAUSES', rule_name: 'If-Clauses', language: 'en', bucket: 'vault', persistence_tier: 'long_term' },
      ],
      rules: RULES,
      recentSentences: ['Already shown sentence.'],
    }
  );
  assert.equal(validated.length, 2);
  assert.deepEqual(validated[0].accepted_answers, ["doesn't", 'does not']);
  assert.equal(validated[1].type, 'mcq');

  // End-to-End Mock-Aufruf über injizierten Router
  let seenModel = '';
  const gen = await generateQuickCheckQuestions({
    slots: [{ rule_id: 'IF_CLAUSES', rule_name: 'If-Clauses', language: 'en', bucket: 'vault', persistence_tier: 'long_term' }],
    rules: RULES,
    language: 'en',
    envObj: customEnv,
    llmInvoker: async ({ model }) => {
      seenModel = model;
      return {
        provider: 'gemini',
        model,
        text: JSON.stringify({
          questions: [
            {
              rule_id: 'IF_CLAUSES',
              language: 'en',
              type: 'cloze',
              prompt: 'Ergänze:',
              sentence: 'If you ___ study, you will pass.',
              accepted_answers: ['do', 'really'],
              explanation: 'Simple Present.',
            },
          ],
        }),
      };
    },
  });
  assert.equal(seenModel, 'my-custom-fast-model');
  assert.equal(gen.ok, true);
  assert.equal(gen.questions.length, 1);

  // Muster-Coach nutzt Primary-Modell und liefert valide Hinweise
  const coach = await analyzeVaultPatterns({
    rules: RULES,
    ruleSummaries: [{ rule_id: 'IF_CLAUSES', rule_name: 'If-Clauses', persistence_tier: 'long_term', total_misses: 4, mastery_score: 0.3 }],
    recentMistakes: [{ rule_id: 'IF_CLAUSES', sentence: 'If I would know', user_answer: 'would know', correction: 'knew', source_kind: 'quick_check' }],
    envObj: customEnv,
    llmInvoker: async ({ model }) => {
      assert.equal(model, 'my-custom-quality-model');
      return {
        provider: 'gemini',
        model,
        text: JSON.stringify({
          insights: [
            {
              title: 'Deutsch-Transfer bei Bedingungssätzen',
              summary: 'Du überträgst „würde“ direkt in den if-Satz.',
              related_rule_ids: ['IF_CLAUSES', 'UNKNOWN_ID'],
              tip: 'Nach if niemals will oder would.',
            },
          ],
        }),
      };
    },
  });
  assert.equal(coach.ok, true);
  assert.equal(coach.items.length, 1);
  assert.deepEqual(coach.items[0].related_rule_ids, ['IF_CLAUSES']);
});

test('Backup-Roundtrip & Muster-Coach verändern lokale Zähler nicht und erhalten alle neuen Felder', () => {
  const s1 = fakeStorage();
  const ctrl1 = createGrammarTrackerController({ getRules: () => RULES, storage: s1 });

  // 10 Fehler an 2 Tagen erzeugen -> Langzeit + Schwellenwert für Muster-Coach erreicht
  for (let i = 0; i < VAULT_INSIGHT_THRESHOLD; i++) {
    ctrl1.recordEvaluations(
      [
        {
          rule_id: 'IF_CLAUSES',
          result: 'miss',
          sentence: `Test sentence ${i}`,
          user_answer: `would go ${i}`,
          correction: `went ${i}`,
        },
      ],
      {
        sourceId: `quick_check:run_${i}`,
        sourceKind: 'quick_check',
        weight: QUICK_CHECK_WEIGHT,
        now: i < 5 ? '2026-12-10T10:00:00Z' : '2026-12-12T10:00:00Z',
      }
    );
  }

  assert.equal(ctrl1.getNewMistakesSinceInsight(), VAULT_INSIGHT_THRESHOLD);
  const missesBeforeCoach = ctrl1.getRuleStatus('IF_CLAUSES').total_misses;

  const savedInsights = ctrl1.saveInsights({
    provider: 'gemini',
    model: 'env-configured-model',
    items: [
      { id: 'vi_1', title: 'Muster 1', summary: 'Erklärung 1', related_rule_ids: ['IF_CLAUSES'], tip: 'Tipp 1' },
      { id: 'vi_2', title: 'Muster 2', summary: 'Erklärung 2', related_rule_ids: ['IF_CLAUSES'], tip: 'Tipp 2' },
    ],
  });
  assert.equal(savedInsights.items.length, 2);
  ctrl1.dismissInsight('vi_1');

  // Zähler blieben unverändert!
  assert.equal(ctrl1.getRuleStatus('IF_CLAUSES').total_misses, missesBeforeCoach);
  assert.equal(ctrl1.getNewMistakesSinceInsight(), 0);

  // Backup-Snapshot ziehen und in komplett frischen Storage laden
  const snapshot = ctrl1.getSnapshot();
  const s2 = fakeStorage();
  const ctrl2 = createGrammarTrackerController({ getRules: () => RULES, storage: s2 });
  assert.equal(ctrl2.loadSnapshot(snapshot), true);

  const restoredRule = ctrl2.getRuleStatus('IF_CLAUSES');
  assert.equal(restoredRule.total_misses, missesBeforeCoach);
  assert.equal(restoredRule.persistence_tier, 'long_term');
  assert.equal(restoredRule.miss_days.length, 2);

  const restoredHist = ctrl2.getHistory();
  assert.equal(restoredHist.length, VAULT_INSIGHT_THRESHOLD);
  assert.equal(restoredHist[0].user_answer, 'would go 0');
  assert.equal(restoredHist[0].source_kind, 'quick_check');
  assert.equal(restoredHist[0].weight, 0.5);

  const restoredInsights = ctrl2.getInsights();
  assert.equal(restoredInsights.items.length, 2);
  assert.equal(restoredInsights.items[0].dismissed, true);
  assert.equal(restoredInsights.items[1].dismissed, false);

  // Filter-Helper im Error Vault prüfen
  const filtered = filterErrorHistory(restoredHist, {
    ruleId: 'IF_CLAUSES',
    sourceKind: 'quick_check',
    persistenceTier: 'long_term',
    query: 'would go 3',
    profile: ctrl2.getProfile(),
    rules: RULES,
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].user_answer, 'would go 3');
});

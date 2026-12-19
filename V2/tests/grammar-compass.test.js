import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  resolveSelfCorrectionStep,
  isNewRuleForStarterBlock,
  buildStarterBlockExercises,
} from '../grammar-chapters.js';
import {
  COMPASS_DRILL_WEIGHT,
  DECISION_TREES,
  TIMELINE_SCENARIOS,
  CONTRAST_DRILL_SETS,
  resolveCompassTargetForRule,
  hasDedicatedCompassForRule,
} from '../grammar-compass.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');

test('UPG-L7: resolveSelfCorrectionStep prompts hint on 1st miss and reveals solution on 2nd miss or revealRequested', () => {
  const sampleExercise = { hint: 'Achte auf das Signalwort „yesterday“ (abgeschlossener Zeitpunkt).' };

  const firstMiss = resolveSelfCorrectionStep({
    result: { correct: false },
    attemptCount: 0,
    exercise: sampleExercise,
    revealRequested: false,
  });
  assert.equal(firstMiss.phase, 'retry');
  assert.equal(firstMiss.correct, false);
  assert.equal(firstMiss.revealSolution, false);
  assert.equal(firstMiss.hintText, sampleExercise.hint);

  const secondMiss = resolveSelfCorrectionStep({
    result: { correct: false },
    attemptCount: 1,
    exercise: sampleExercise,
    revealRequested: false,
  });
  assert.equal(secondMiss.phase, 'resolved');
  assert.equal(secondMiss.correct, false);
  assert.equal(secondMiss.revealSolution, true);

  const forcedReveal = resolveSelfCorrectionStep({
    result: { correct: false },
    attemptCount: 0,
    exercise: sampleExercise,
    revealRequested: true,
  });
  assert.equal(forcedReveal.phase, 'resolved');
  assert.equal(forcedReveal.revealSolution, true);

  const selfCorrectedHit = resolveSelfCorrectionStep({
    result: { correct: true },
    attemptCount: 1,
    exercise: sampleExercise,
    revealRequested: false,
  });
  assert.equal(selfCorrectedHit.phase, 'resolved');
  assert.equal(selfCorrectedHit.correct, true);
  assert.equal(selfCorrectedHit.selfCorrected, true);
  assert.equal(selfCorrectedHit.revealSolution, true);
});

test('UPG-L7: isNewRuleForStarterBlock detects unpracticed rules and buildStarterBlockExercises returns 3-5 focused items + DE contrast', () => {
  const emptyProfile = {};
  const practicedProfile = {
    TENSE_CONSISTENCY: { total_hits: 2, total_misses: 1 },
    FR_SUBJONCTIF: { total_hits: 0, total_misses: 0 },
  };
  assert.equal(isNewRuleForStarterBlock('TENSE_CONSISTENCY', emptyProfile), true);
  assert.equal(isNewRuleForStarterBlock('TENSE_CONSISTENCY', practicedProfile), false);
  assert.equal(isNewRuleForStarterBlock('FR_SUBJONCTIF', practicedProfile), true);
  assert.equal(isNewRuleForStarterBlock({ linkedRuleIds: ['TENSE_CONSISTENCY'] }, practicedProfile), false);
  assert.equal(isNewRuleForStarterBlock({ linkedRuleIds: ['FR_SUBJONCTIF'] }, practicedProfile), true);

  const chapters = JSON.parse(fs.readFileSync(path.join(V2_DIR, 'data/grammar-chapters.json'), 'utf8'));
  const sampleChapter = chapters.find((c) => Array.isArray(c.exercises) && c.exercises.length >= 5);
  assert.ok(sampleChapter, 'Expected built-in grammar chapter with >= 5 exercises');

  const starter = buildStarterBlockExercises(sampleChapter, 4);
  assert.equal(starter.isStarterBlock, true);
  assert.ok(typeof starter.deContrastRule === 'string' && starter.deContrastRule.length > 10);
  assert.ok(
    starter.exercises.length >= 3 && starter.exercises.length <= 5,
    `Starter block length should be 3-5, got ${starter.exercises.length}`
  );
  assert.equal(starter.exercises.every((ex) => ex && typeof ex.sentence === 'string'), true);
});

test('UPG-G6 Zweig A: Decision trees for EN & FR are structurally complete with valid node/result links', () => {
  for (const lang of ['en', 'fr']) {
    const tree = DECISION_TREES[lang];
    assert.ok(tree && tree.startId, `Missing decision tree for ${lang}`);
    assert.ok(tree.nodes[tree.startId], `Missing start node ${tree.startId} for ${lang}`);

    for (const [nodeId, node] of Object.entries(tree.nodes)) {
      assert.ok(typeof node.question === 'string' && node.question.length > 5, `Empty question on ${lang}:${nodeId}`);
      assert.ok(Array.isArray(node.options) && node.options.length >= 2, `Need >= 2 options on ${lang}:${nodeId}`);
      for (const opt of node.options) {
        assert.ok(opt.next || opt.result, `Option must target next or result on ${lang}:${nodeId}`);
        if (opt.next) assert.ok(tree.nodes[opt.next], `Broken next node ${opt.next}`);
        if (opt.result) assert.ok(tree.results[opt.result], `Broken result ${opt.result}`);
      }
    }

    for (const [resId, res] of Object.entries(tree.results)) {
      assert.ok(res.title && res.formula && res.deContrast && res.example && res.trap, `Incomplete result ${lang}:${resId}`);
    }
  }
});

test('UPG-G6 Zweig B & C: Visual timeline scenarios and contrast drills include signal-word-free items & self-correction hints', () => {
  assert.ok(TIMELINE_SCENARIOS.length >= 4, 'Expected at least 4 timeline scenarios across EN & FR');
  assert.ok(TIMELINE_SCENARIOS.some((s) => s.language === 'en'));
  assert.ok(TIMELINE_SCENARIOS.some((s) => s.language === 'fr'));

  for (const sc of TIMELINE_SCENARIOS) {
    assert.ok(Array.isArray(sc.entries) && sc.entries.length >= 2, `Scenario ${sc.id} needs >= 2 entries`);
    for (const row of sc.entries) {
      assert.ok(row.tense && row.sentence && row.meaningDe && typeof row.positionPct === 'number');
    }
  }

  assert.equal(COMPASS_DRILL_WEIGHT, 0.5);
  assert.ok(CONTRAST_DRILL_SETS.length >= 5, 'Expected >= 5 contrast drill sets');
  let noSignalCount = 0;
  for (const set of CONTRAST_DRILL_SETS) {
    assert.ok(set.id && set.language && set.ruleId && Array.isArray(set.items) && set.items.length >= 3);
    for (const item of set.items) {
      assert.ok(Array.isArray(item.options) && item.options.length >= 2);
      assert.ok(item.options.includes(item.answer), `Answer "${item.answer}" not in options of ${set.id}`);
      assert.ok(typeof item.selfCheckHint === 'string' && item.selfCheckHint.length > 5);
      assert.ok(typeof item.explanation === 'string' && item.explanation.length > 5);
      if (item.noSignalWord) noSignalCount += 1;
    }
  }
  assert.ok(noSignalCount >= 6, `Expected >= 6 signal-word-free context items, got ${noSignalCount}`);
});

test('UPG-G6 Zweig D: Error Vault & Baustellen rule IDs resolve cleanly to Compass targets and UI wiring is complete', () => {
  const enTarget = resolveCompassTargetForRule('TENSE_CONSISTENCY');
  assert.equal(enTarget.language, 'en');
  assert.equal(enTarget.branch, 'drills');
  assert.equal(enTarget.drillSetId, 'en-past-vs-perfect');
  assert.equal(hasDedicatedCompassForRule('TENSE_CONSISTENCY'), true);

  const enIf = resolveCompassTargetForRule('IF_CLAUSES');
  assert.equal(enIf.drillSetId, 'en-if-clauses');
  assert.equal(hasDedicatedCompassForRule('IF_CLAUSES'), true);

  const frSubj = resolveCompassTargetForRule('FR_SUBJONCTIF');
  assert.equal(frSubj.language, 'fr');
  assert.equal(frSubj.drillSetId, 'fr-subjonctif-vs-indicatif');
  assert.equal(hasDedicatedCompassForRule('FR_SUBJONCTIF'), true);

  const frImp = resolveCompassTargetForRule('FR_IMPARFAIT_PC');
  assert.equal(frImp.language, 'fr');
  assert.equal(frImp.drillSetId, 'fr-imparfait-vs-pc');
  assert.equal(hasDedicatedCompassForRule('FR_IMPARFAIT_PC'), true);

  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(V2_DIR, 'grammar-dashboard.js'), 'utf8');
  const vaultJs = fs.readFileSync(path.join(V2_DIR, 'grammar-vault.js'), 'utf8');
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');

  assert.ok(html.includes('data-grammar-section="compass"'));
  assert.ok(appJs.includes('createGrammarCompassUi'));
  assert.ok(appJs.includes('openGrammarCompass'));
  assert.ok(dashJs.includes("setView('compass')"));
  assert.ok(dashJs.includes('gd-compass-mount'));
  assert.ok(vaultJs.includes('hasDedicatedCompassForRule'));
  assert.ok(css.includes('.gcp-root'));
  assert.ok(css.includes('.gc-selfcorrect-box'));
  assert.ok(css.includes('.gc-starter-banner'));
  assert.equal(css.replace(/\/\*[\s\S]*?\*\//g, '').includes('!important'), false);
});

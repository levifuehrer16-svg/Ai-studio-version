import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SCAFFOLD_STAGES,
  extractScaffoldTarget,
  buildLetterScaffold,
  evaluateTipRatingPolicy,
  isOutcomeLockedByTips,
} from '../retrieval-scaffolding.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');
const readV2 = (rel) => fs.readFileSync(path.join(V2_DIR, rel), 'utf8');

test('Buchstabengerüst: extracts primary term from multi-synonym strings and groups words cleanly', () => {
  assert.equal(
    extractScaffoldTarget('schlüssig, zusammenhängend, folgerichtig'),
    'schlüssig',
    'Long comma-separated synonym lists must collapse to the first core word'
  );
  assert.equal(extractScaffoldTarget('to endure (sth.); to withstand'), 'to endure');

  const multi = buildLetterScaffold('give up', SCAFFOLD_STAGES.SKELETON, 0);
  assert.equal(multi.visible, true);
  assert.equal(multi.wordCount, 2);
  assert.equal(multi.words.length, 2);
  assert.match(multi.summaryLabel, /2 Wörter/);
  assert.match(multi.summaryLabel, /6 Buchst\./);

  const single = buildLetterScaffold('schlüssig, zusammenhängend, folgerichtig', SCAFFOLD_STAGES.SKELETON, 0);
  assert.equal(single.wordCount, 1);
  assert.ok(single.totalLetters <= 12, 'Must not generate a 30+ letter scaffold wall');
});

test('Tip Rating Policy: automatically locks Einfach on 1 tip and caps at Schwer on 2+ tips or tip+syllable', () => {
  const none = evaluateTipRatingPolicy({ tipsUsed: 0, syllableUsed: false, totalLetters: 8, baseSuggestion: 'easy' });
  assert.equal(none.active, false);
  assert.equal(isOutcomeLockedByTips('easy', none), false);
  assert.equal(none.adjustedSuggestion, 'easy');

  const oneTip = evaluateTipRatingPolicy({ tipsUsed: 1, syllableUsed: false, totalLetters: 8, baseSuggestion: 'easy' });
  assert.equal(oneTip.active, true);
  assert.equal(oneTip.maxOutcome, 'good');
  assert.equal(isOutcomeLockedByTips('easy', oneTip), true);
  assert.equal(isOutcomeLockedByTips('perfect', oneTip), true);
  assert.equal(isOutcomeLockedByTips('good', oneTip), false);
  assert.equal(oneTip.adjustedSuggestion, 'good');
  assert.match(oneTip.capNotice, /Einfach/);

  const twoTips = evaluateTipRatingPolicy({ tipsUsed: 2, syllableUsed: false, totalLetters: 8, baseSuggestion: 'good' });
  assert.equal(twoTips.active, true);
  assert.equal(twoTips.maxOutcome, 'hard');
  assert.equal(isOutcomeLockedByTips('good', twoTips), true);
  assert.equal(isOutcomeLockedByTips('easy', twoTips), true);
  assert.equal(isOutcomeLockedByTips('hard', twoTips), false);
  assert.equal(twoTips.adjustedSuggestion, 'hard');
  assert.match(twoTips.capNotice, /Schwer/);

  const tipPlusSyl = evaluateTipRatingPolicy({ tipsUsed: 1, syllableUsed: true, totalLetters: 8, baseSuggestion: 'easy' });
  assert.equal(tipPlusSyl.maxOutcome, 'hard');
  assert.equal(isOutcomeLockedByTips('good', tipPlusSyl), true);
});

test('UI Polish wiring: Grammar light Bento Grid home, FSRS steppers/sliders, tidy Widgets & zero !important', () => {
  const html = readV2('index.html');
  const appJs = readV2('app.js');
  const dlJs = readV2('daily-loop.js');
  const gdJs = readV2('grammar-dashboard.js');
  const css = readV2('design-system.css');

  // Grammar Bento Grid start page & flat navigation
  assert.match(gdJs, /let activeView = 'home'/);
  assert.match(gdJs, /gb-bento-grid/);
  assert.match(gdJs, /gb-tile--top/);
  assert.match(gdJs, /gb-tile--wide/);
  assert.match(gdJs, /gb-back-btn/);
  assert.match(html, /data-grammar-section="home"/);
  assert.match(appJs, /grammarSection:\s*'home'/);

  // FSRS clean steppers + synced range sliders + tidy Widgets
  assert.match(html, /id="setting-fsrs-passive-retention-slider"/);
  assert.match(html, /id="setting-fsrs-active-retention-slider"/);
  assert.match(html, /data-step-target="setting-fsrs-passive-retention"/);
  assert.match(html, /class="settings-section widget-clean-section"/);
  assert.match(appJs, /\.fsrs-step-btn\[data-step-target\]/);

  // Tip rating cap wired in both daily-loop and classic daily stage
  assert.match(dlJs, /evaluateTipRatingPolicy/);
  assert.match(dlJs, /isOutcomeLockedByTips/);
  assert.match(dlJs, /dl-tip-cap-note/);
  assert.match(appJs, /evaluateTipRatingPolicy/);
  assert.match(appJs, /isOutcomeLockedByTips/);
  assert.match(appJs, /daily-tip-cap-note/);

  // CSS invariants: Bento Grid styles present & 0 !important
  assert.match(css, /\.gb-bento-grid\s*\{/);
  assert.match(css, /\.fsrs-stepper-control\s*\{/);
  assert.match(css, /\.dl-rate-btn\.is-tip-locked/);
  assert.equal((css.replace(/\/\*[\s\S]*?\*\//g, '').match(/!important/g) || []).length, 0);
});

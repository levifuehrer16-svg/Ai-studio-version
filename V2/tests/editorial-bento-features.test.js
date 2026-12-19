import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAX_RETRIEVAL_SEC,
  clampRetrievalSec,
  calcMedianSec,
  suggestFsrsRating,
  shouldFlipPassiveToActive,
  evaluatePassiveActiveTransition,
  getWordScaleClass,
  formatTempoDisplay,
} from '../retrieval-tempo.js';
import {
  normalizeHapticLevel,
  getHapticPattern,
  triggerHaptic,
} from '../haptics-service.js';
import {
  buildElementSelector,
  formatFeedbackMarkdown,
} from '../visual-feedback-mode.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(V2_DIR, '..');

test('retrieval-tempo: clamps elapsed time at 20s and calculates rolling median accurately', () => {
  assert.equal(clampRetrievalSec(0), 0.1);
  assert.equal(clampRetrievalSec(3.46), 3.5);
  assert.equal(clampRetrievalSec(48.2), MAX_RETRIEVAL_SEC);
  assert.equal(calcMedianSec([]), 2.1);
  assert.equal(calcMedianSec([1.2, 2.0, 2.4, 3.0, 4.0]), 2.4);
  assert.equal(calcMedianSec([1.0, 2.0, 3.0, 4.0]), 2.5);
});

test('retrieval-tempo: suggests honest FSRS-6 rating and respects ignore flag', () => {
  assert.equal(suggestFsrsRating(1.2, 2.0, false), 'easy');
  assert.equal(suggestFsrsRating(2.1, 2.0, false), 'good');
  assert.equal(suggestFsrsRating(4.2, 2.0, false), 'hard');
  assert.equal(suggestFsrsRating(1.0, 2.0, true), null);
});

test('retrieval-tempo: promotes Passive -> Active when stable and fast, demotes on Again', () => {
  assert.equal(
    shouldFlipPassiveToActive({ stabilityDays: 8, reps: 2, intervalDays: 8, elapsedSec: 1.9, medianSec: 2.1 }),
    true
  );
  assert.equal(
    shouldFlipPassiveToActive({ stabilityDays: 3, reps: 1, intervalDays: 3, elapsedSec: 1.5, medianSec: 2.1 }),
    false
  );
  assert.equal(
    shouldFlipPassiveToActive({ stabilityDays: 10, reps: 3, intervalDays: 10, elapsedSec: 6.5, medianSec: 2.0 }),
    false
  );

  const promoted = evaluatePassiveActiveTransition('passive', {
    rating: 'good',
    stabilityDays: 9,
    reps: 3,
    intervalDays: 9,
    elapsedSec: 1.8,
    medianSec: 2.2,
  });
  assert.deepEqual(promoted, { nextScope: 'active', promoted: true, demoted: false });

  const demoted = evaluatePassiveActiveTransition('active', {
    rating: 'again',
    stabilityDays: 9,
    reps: 3,
    intervalDays: 9,
    elapsedSec: 5.0,
    medianSec: 2.2,
  });
  assert.deepEqual(demoted, { nextScope: 'passive', promoted: false, demoted: true });
});

test('retrieval-tempo: long-word typographic protection and tempo display formatting', () => {
  assert.equal(getWordScaleClass('coherent'), 'word-short');
  assert.equal(getWordScaleClass('unprecedentedly'), 'word-medium');
  assert.equal(getWordScaleClass('disproportionately long'), 'word-long');
  assert.equal(formatTempoDisplay(2.4, 2.1, false), '2.4s · Median 2.1s');
  assert.equal(formatTempoDisplay(20.0, 2.1, false), '20.0s+ · Median 2.1s');
  assert.equal(formatTempoDisplay(4.0, 2.1, true), 'Zeit ignoriert · Median 2.1s');
});

test('haptics-service: normalizes levels, resolves patterns, prefers AndroidHaptics and falls back to navigator.vibrate', () => {
  assert.equal(normalizeHapticLevel(false), 'off');
  assert.equal(normalizeHapticLevel('off'), 'off');
  assert.equal(normalizeHapticLevel('strong'), 'strong');
  assert.equal(normalizeHapticLevel('soft'), 'soft');
  assert.equal(getHapticPattern('tap', 'off'), null);
  assert.equal(getHapticPattern('tap', 'soft'), 8);
  assert.equal(getHapticPattern('tap', 'strong'), 16);

  const calls = [];
  const nativeEnv = {
    AndroidHaptics: {
      vibrate: (kind, level) => calls.push({ kind, level }),
    },
  };
  assert.equal(triggerHaptic('success', { level: 'strong', force: true, env: nativeEnv }), true);
  assert.deepEqual(calls, [{ kind: 'success', level: 'strong' }]);

  const webCalls = [];
  const webEnv = {
    navigator: {
      vibrate: (pattern) => {
        webCalls.push(pattern);
        return true;
      },
    },
  };
  assert.equal(triggerHaptic('tap', { level: 'soft', force: true, env: webEnv }), true);
  assert.deepEqual(webCalls, [8]);
  assert.equal(triggerHaptic('tap', { level: 'off', force: true, env: webEnv }), false);
});

test('visual-feedback-mode: formats feedback.md and builds crisp selectors', () => {
  const sel = buildElementSelector({ id: 'vocab-focus-btn' });
  assert.equal(sel, '#vocab-focus-btn');

  const md = formatFeedbackMarkdown([
    {
      world: 'Vokabeln',
      theme: 'Hell',
      viewport: '390x844',
      selector: '#vocab-focus-btn',
      text: 'Fokus',
      note: 'Etwas mehr Abstand links',
    },
  ]);
  assert.match(md, /# Index OS — Visuelles UI-Feedback/);
  assert.match(md, /\[Vokabeln \| Hell \(390x844\) \| `#vocab-focus-btn` \| "Fokus"\]: Etwas mehr Abstand links/);
});

test('design-system.css: preserves zero !important rules and defines Vocab-Only Focus Mode', () => {
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');
  const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(uncommented.includes('!important'), false, 'design-system.css must contain zero !important rules');
  assert.match(css, /body\.vocab-focus-mode/);
  assert.match(css, /--focus-fit-scale/);
  assert.match(css, /height:\s*100dvh/);
  assert.match(css, /\.widget-bento-preview/);
});

test('runtime-contracts: preserves all contracted DOM IDs in V2/index.html and wires 4-widget previews & haptics', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const contracts = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, '.agents/contracts/runtime-contracts.json'), 'utf8')
  );
  const missingIds = (contracts.dom_ids_in_both_html_and_js || []).filter(
    (id) => !html.includes(`id="${id}"`)
  );
  assert.deepEqual(missingIds, [], `Missing contracted DOM IDs: ${missingIds.join(', ')}`);

  // Verify 4-widget preview + haptics + focus mode elements exist
  for (const requiredId of [
    'vocab-focus-btn',
    'vocab-focus-exit-btn',
    'visual-feedback-btn',
    'setting-haptics-enabled',
    'haptics-level-group',
    'test-haptics-btn',
    'preview-streak-widget',
    'preview-deck-widget',
    'preview-list-widget',
    'preview-large-widget',
  ]) {
    assert.ok(html.includes(`id="${requiredId}"`), `Expected #${requiredId} in V2/index.html`);
  }

  // Verify AndroidManifest has VIBRATE permission & MainActivity exposes AndroidHaptics
  const manifest = fs.readFileSync(path.join(V2_DIR, 'android/AndroidManifest.xml'), 'utf8');
  const mainActivity = fs.readFileSync(
    path.join(V2_DIR, 'android/src/com/vocabeln/app/MainActivity.java'),
    'utf8'
  );
  assert.match(manifest, /android\.permission\.VIBRATE/);
  assert.match(mainActivity, /addJavascriptInterface\(new AndroidHapticsBridge\(\), "AndroidHaptics"\)/);
});

test('sidebar & stationary world switch: INDEX OS on one line with Vokabeln/Grammatik directly beneath and Einstellungen at footer', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  assert.ok(html.includes('id="app-sidebar"'));
  assert.ok(html.includes('id="sidebar-collapse-btn"'));
  assert.ok(html.includes('id="grammar-sidebar-nav"'));
  assert.ok(html.includes('id="mobile-sidebar-open-btn"'));

  const brandIdx = html.indexOf('id="brand-btn"');
  const switchIdx = html.indexOf('id="root-mode-slider"');
  const vocabNavIdx = html.indexOf('id="vocab-sidebar-nav"');
  const settingsIdx = html.indexOf('id="settings-btn"');
  assert.ok(brandIdx > 0 && switchIdx > brandIdx, 'root-mode-slider must sit directly beneath INDEX OS brand');
  assert.ok(vocabNavIdx > switchIdx, 'navigation must follow the stationary world switch');
  assert.ok(settingsIdx > vocabNavIdx, 'Einstellungen must remain pinned at the bottom of the sidebar');
});

test('Wortliste, Sortieren, Podcast & Abitur overhaul: dropdown import/export, compact left CEFR, airy cards without preview IPA, resilient Podcast & 15-25 min Abitur', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');
  const podcastJs = fs.readFileSync(path.join(V2_DIR, 'vocab-podcast.js'), 'utf8');
  const audioJs = fs.readFileSync(path.join(V2_DIR, 'audio-engine.js'), 'utf8');
  const abiturJs = fs.readFileSync(path.join(V2_DIR, 'abitur.js'), 'utf8');
  const loopJs = fs.readFileSync(path.join(V2_DIR, 'daily-loop.js'), 'utf8');

  // Import/Export dropdowns + collapsible compact CEFR + collapsible Sortieren filters
  assert.ok(html.includes('id="manager-import-dropdown"'));
  assert.ok(html.includes('id="manager-export-dropdown"'));
  assert.ok(html.includes('id="cefr-disclosure"'));
  assert.ok(html.includes('id="triage-filter-disclosure"'));
  assert.ok(html.includes('id="abitur-section-tabs"'));
  assert.match(html, /15–25 Min\./);

  // Airy collapsed word row: IPA & translation live inside clean-word-drawer, not in clean-word-head
  const rowFnStart = appJs.indexOf('const renderCleanRow = (w) => {');
  const drawerIdx = appJs.indexOf('class="clean-word-drawer"', rowFnStart);
  assert.ok(rowFnStart > 0 && drawerIdx > rowFnStart);
  const previewBlock = appJs.slice(rowFnStart, drawerIdx);
  assert.equal(previewBlock.includes('clean-word-ipa'), false, 'IPA must not appear in collapsed word preview');
  assert.equal(previewBlock.includes('clean-word-example'), false, 'Example must be bundled in expandable Details drawer');
  assert.equal(previewBlock.includes('clean-word-syns'), false, 'Synonyms must be bundled in expandable Details drawer');

  // Podcast & Audio engine resilience
  assert.match(podcastJs, /try\s*\{\s*const res = await speakSegmentWithCascade/);
  assert.match(audioJs, /function waitForBrowserVoices/);
  assert.match(audioJs, /__indexOsActiveUtterance/);

  // Daily loop clear button & collapsible selection drawer
  assert.ok(loopJs.includes('id="dl-manage-drawer"'));
  assert.ok(loopJs.includes('id="dl-clear-selection-btn"'));

  // Abitur defaults to substantive mediation/Sachverhalt without daily mission boxes
  assert.match(abiturJs, /mode:\s*'mediation'/);
  assert.equal(abiturJs.includes('abi-daily-missions'), false, 'Daily exam quick-test boxes should be removed from Abitur');
});

test('1:1 Editorial Bento card box, docked black flip / 4 rating cards, RemNote 4-way swipe & mobile margins', () => {
  const loopJs = fs.readFileSync(path.join(V2_DIR, 'daily-loop.js'), 'utf8');
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');

  // 1:1 Editorial Bento card structure + docked footer
  assert.ok(loopJs.includes('dl-bento-hero'));
  assert.ok(loopJs.includes('dl-bento-head'));
  assert.ok(loopJs.includes('id="dl-dock-footer"'));
  assert.ok(loopJs.includes('dl-dock-flip-btn'));
  assert.ok(loopJs.includes('dl-dock-rate-row'));

  // Beispielsatz teaser drawer (+ B shortcut) & conflict-free RemNote 4-direction swipes (↓ always Nochmal)
  assert.ok(loopJs.includes('id="dl-extras-section"'));
  assert.ok(loopJs.includes('id="dl-extras-toggle-btn"'));
  assert.ok(loopJs.includes('dl-extras-teaser'));
  assert.ok(loopJs.includes('dl-extras-kbd'));
  assert.ok(loopJs.includes('id="dl-swipe-indicator"'));
  assert.match(loopJs, /action:\s*'good'[\s\S]*→ Gut/);
  assert.match(loopJs, /action:\s*'hard'[\s\S]*← Schwer/);
  assert.match(loopJs, /action:\s*'easy'[\s\S]*↑ Einfach/);
  assert.match(loopJs, /action:\s*'again'[\s\S]*↓ Nochmal/);
  assert.equal(loopJs.includes("action: 'extras'"), false, 'Swipe-down must always rate Nochmal, never steal extras');

  // Mobile/App left-right outer margins & black rounded bottom button
  assert.match(css, /\.app-main-wrap > \.container\s*\{\s*padding:\s*16px 20px 92px;/);
  assert.match(css, /\.dl-dock-flip-btn[\s\S]*border-radius:\s*12px;[\s\S]*background:\s*#181816;/);
  assert.match(css, /\.dl-dock-rate-row\.dl-rate-row[\s\S]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
});

test('Etappe 0b: Neue Vokabeln (#daily-stage) 1:1 Focus dock parity, card-only scaling & RemNote 4-way swipe', () => {
  const appJs = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');

  // Card wrapper, scene scaling target & docked footer with black flip + 4 FSRS cards
  assert.ok(appJs.includes('id="daily-focus-card-wrap"'));
  assert.ok(appJs.includes('id="daily-active-scene"'));
  assert.ok(appJs.includes('id="daily-dock-footer"'));
  assert.ok(appJs.includes('id="daily-dock-flip-btn"'));
  assert.ok(appJs.includes('id="rate-again"'));
  assert.ok(appJs.includes('id="rate-hard"'));
  assert.ok(appJs.includes('id="rate-good"'));
  assert.ok(appJs.includes('id="rate-perfect"'));

  // RemNote 4-way swipe alignment in #daily-stage (right=good, left=hard, up=perfect, down=again)
  assert.match(appJs, /again:\s*'↓ Nochmal'/);
  assert.match(appJs, /hard:\s*'← Schwer'/);
  assert.match(appJs, /good:\s*'→ Gut'/);
  assert.match(appJs, /perfect:\s*'↑ Einfach'/);
  assert.match(appJs, /if \(Math\.abs\(dx\) >= Math\.abs\(dy\)\) return dx > 0 \? 'good' : 'hard';/);
  assert.match(appJs, /return dy < 0 \? 'perfect' : 'again';/);

  // fitVocabFocusStage scales only #daily-active-scene inside #daily-focus-card-wrap
  assert.match(appJs, /document\.getElementById\('daily-active-scene'\)/);
  assert.match(appJs, /document\.getElementById\('daily-focus-card-wrap'\)/);

  // CSS rules for Focus dock layout & E-Ink support (still 0 !important)
  assert.match(css, /body\.vocab-focus-mode \.daily-focus-card-wrap/);
  assert.match(css, /body\.vocab-focus-mode #daily-active-scene/);
  assert.match(css, /\.daily-dock-footer\.is-front \.srs-bar/);
  assert.match(css, /\.daily-dock-footer\.is-revealed \.dl-dock-flip-btn/);
  assert.match(css, /\[data-theme="eink"\] \.daily-dock-footer \.srs-bar\.dl-dock-rate-row \.srs-btn/);
});

test('Arrow keys (Left/Up/Right/Down) & +Vokabel AI auto-completion across all entry points', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');
  const loopJs = fs.readFileSync(path.join(V2_DIR, 'daily-loop.js'), 'utf8');

  // Arrow keys in Neue Vokabeln & Tagesrunde
  assert.match(appJs, /e\.key === '1' \|\| e\.key === 'ArrowDown'/);
  assert.match(appJs, /e\.key === '2' \|\| e\.key === 'ArrowLeft'/);
  assert.match(appJs, /e\.key === '3' \|\| e\.key === 'ArrowRight'/);
  assert.match(appJs, /e\.key === '4' \|\| e\.key === 'ArrowUp'/);
  assert.match(appJs, /'ArrowLeft',\s*'ArrowUp',\s*'ArrowRight',\s*'ArrowDown'/);
  assert.match(loopJs, /key === '1' \|\| key === 'ArrowDown'/);
  assert.match(loopJs, /key === '2' \|\| key === 'ArrowLeft'/);
  assert.match(loopJs, /key === '3' \|\| key === 'ArrowRight'/);
  assert.match(loopJs, /key === '4' \|\| key === 'ArrowUp'/);

  // AI auto-fill buttons in +Vokabel inline form, Vocab Editor modal, and Daily Loop quick-add
  assert.ok(html.includes('id="add-word-ai-fill-btn"'));
  assert.ok(html.includes('id="ed-ai-autofill-btn"'));
  assert.ok(loopJs.includes('id="dl-add-ai-btn"'));
  assert.match(appJs, /async function requestVocabAiCompletion/);
  assert.match(appJs, /onAiCompleteVocab:\s*\(draft\)\s*=>\s*requestVocabAiCompletion\(draft\)/);
});

test('Etappe 0c (REL-01): Android versionCode=16, 6 icons, 4 widgets, Cleartext lock & 100% resource/asset parity', () => {
  const manifest = fs.readFileSync(path.join(V2_DIR, 'android/AndroidManifest.xml'), 'utf8');
  const buildSh = fs.readFileSync(path.join(V2_DIR, 'android/build-apk.sh'), 'utf8');
  const netSec = fs.readFileSync(path.join(V2_DIR, 'android/res/xml/network_security_config.xml'), 'utf8');
  const swJs = fs.readFileSync(path.join(V2_DIR, 'sw.js'), 'utf8');

  assert.match(manifest, /android:versionCode="16"/);
  assert.match(buildSh, /--version-code 16/);
  assert.equal(manifest.includes('usesCleartextTraffic="true"'), false);
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(netSec, /cleartextTrafficPermitted="false"/);
  assert.match(netSec, /127\.0\.0\.1/);
  assert.match(netSec, /localhost/);

  // All 6 launcher aliases & 4 widget providers declared
  for (const alias of [
    '.MainActivityDefault',
    '.MainActivityGlass',
    '.MainActivityRed',
    '.MainActivityLight',
    '.MainActivityDark',
    '.MainActivityBlue',
  ]) {
    assert.ok(manifest.includes(`android:name="${alias}"`), `Missing alias ${alias}`);
  }
  for (const widget of [
    '.StreakWidgetProvider',
    '.WordDeckWidget',
    '.VocabelnWidgetProvider',
    '.VocabelnLargeWidgetProvider',
    '.VocabelnListWidgetService',
  ]) {
    assert.ok(manifest.includes(`android:name="${widget}"`), `Missing widget component ${widget}`);
  }

  // Every top-level V2/*.js runtime module is staged in build-apk.sh and cached in sw.js
  const topJs = fs.readdirSync(V2_DIR).filter((f) => f.endsWith('.js') && !f.startsWith('server'));
  for (const f of topJs) {
    assert.ok(buildSh.includes(`"${f}"`), `${f} missing in V2/android/build-apk.sh WEB_FILES`);
    if (f !== 'sw.js') {
      assert.ok(swJs.includes(`./${f}`), `${f} missing in V2/sw.js APP_SHELL`);
    }
  }
});

test('Key descriptions, directional rating fly-out animation & Etappe 1 FSRS-6 Settings UI', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');
  const loopJs = fs.readFileSync(path.join(V2_DIR, 'daily-loop.js'), 'utf8');

  // Accurate shortcut descriptions in footer & modal
  assert.match(html, /<kbd>Leertaste<\/kbd> \/ <kbd>Enter<\/kbd> Aufdecken/);
  assert.match(html, /<kbd>←<\/kbd> Schwer/);
  assert.match(html, /<kbd>↑<\/kbd> Einfach/);
  assert.match(html, /<kbd>→<\/kbd> Gut/);
  assert.match(html, /<kbd>↓<\/kbd> Nochmal/);
  assert.match(html, /<kbd>F<\/kbd> Fokus/);
  assert.match(html, /Tagesrunde &amp; Neue Vokabeln/);

  // Both Tagesrunde & Neue Vokabeln render large monospace arrows left of word (no 1-4 digits, no swipe legend)
  for (const src of [loopJs, appJs]) {
    assert.match(src, /<span class="dl-rate-head">\s*<span class="dl-rate-arrow" aria-hidden="true">↓<\/span>\s*<(?:span|strong) class="dl-rate-name">Nochmal<\/(?:span|strong)>\s*<\/span>/);
    assert.match(src, /<span class="dl-rate-head">\s*<span class="dl-rate-arrow" aria-hidden="true">←<\/span>\s*<(?:span|strong) class="dl-rate-name">Schwer<\/(?:span|strong)>\s*<\/span>/);
    assert.match(src, /<span class="dl-rate-head">\s*<span class="dl-rate-arrow" aria-hidden="true">→<\/span>\s*<(?:span|strong) class="dl-rate-name">Gut<\/(?:span|strong)>\s*<\/span>/);
    assert.match(src, /<span class="dl-rate-head">\s*<span class="dl-rate-arrow" aria-hidden="true">↑<\/span>\s*<(?:span|strong) class="dl-rate-name">Einfach<\/(?:span|strong)>\s*<\/span>/);
    assert.equal(src.includes('dl-rate-digit'), false, 'Rating boxes must not render 1-4 digits');
    assert.equal(src.includes('dl-swipe-legend'), false, 'Redundant swipe legend above rating boxes must be removed');
    assert.ok(src.includes('Beispielsatz &amp; Synonyme ausfahren'), 'Collapsible Beispielsatz button must be present');
    assert.ok(src.includes('Beispielsatz &amp; Synonyme einfahren'), 'Collapsible Beispielsatz button must toggle closed');
  }
  assert.match(css, /\.dl-rate-head\s*\{[\s\S]*display:\s*inline-flex;/);
  assert.match(css, /\.dl-rate-arrow\s*\{[\s\S]*font-family:\s*var\(--font-mono\);[\s\S]*font-size:\s*19px;/);
  assert.equal(
    css.includes('body:not(.vocab-focus-mode) .dl-extras-toggle-btn'),
    false,
    'Beispielsatz expand/collapse button must stay visible on desktop and mobile'
  );
  assert.match(css, /\.dl-rate-btn\.is-tempo-suggested\s+\.dl-rate-arrow[\s\S]*color:\s*var\(--accent-primary\)/);
  assert.ok(html.includes('<kbd>B</kbd>'));

  // Directional fly-out animation wired in JS + CSS with strict E-Ink & reduced-motion guards
  assert.match(loopJs, /function animateAndAnswer\(outcome\)/);
  assert.match(appJs, /function animateAndRateDailyCard\(wordId, rating/);
  assert.ok(css.includes('.is-fly-good'));
  assert.ok(css.includes('.is-fly-hard'));
  assert.ok(css.includes('.is-fly-easy'));
  assert.ok(css.includes('.is-fly-again'));
  assert.ok(css.includes('.is-card-entering'));
  assert.match(css, /\[data-theme="eink"\][\s\S]*\.is-fly-good/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);

  // Etappe 1 Settings UI controls for Passiv/Aktiv target retention & IndexedDB review-log meta
  assert.ok(html.includes('id="setting-fsrs-passive-retention"'));
  assert.ok(html.includes('id="setting-fsrs-active-retention"'));
  assert.ok(html.includes('id="fsrs-revlog-meta"'));
  assert.ok(appJs.includes('initFsrsReviewLog'));
  assert.ok(appJs.includes('appendFsrsReviewLog'));
  assert.ok(loopJs.includes('appendFsrsReviewLog'));
});






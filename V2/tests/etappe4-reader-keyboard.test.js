import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_TIP_SHORTCUT,
  formatShortcutLabel,
  normalizeTipShortcut,
  captureShortcutFromEvent,
  describeTipShortcutConflict,
  isEditableKeyboardTarget,
  isImeOrSystemKeyboardEvent,
  matchesTipShortcut,
  applyFullKeyboardSupport,
} from '../keyboard-compat.js';

import {
  READER_AUDIO_MODES,
  clampReaderSpeed,
  stepReaderSpeed,
  formatReaderSpeed,
  computeShadowingPauseMs,
  splitParagraphIntoSentences,
  shouldShowChoiceGloss,
  recordReaderWordTap,
  buildGlossChoiceOptions,
  analyzeChapterCoverage,
  buildChapterBridgeSummary,
} from '../reader-research.js';

const V2_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const readV2 = (rel) => fs.readFileSync(path.join(V2_DIR, rel), 'utf8');

test('keyboard-compat: custom tip shortcut normalize, capture, match, conflict & disable', () => {
  assert.deepEqual(normalizeTipShortcut(undefined), DEFAULT_TIP_SHORTCUT);
  assert.equal(normalizeTipShortcut('').disabled, true);
  assert.equal(normalizeTipShortcut({ disabled: true }).disabled, true);

  const customQ = normalizeTipShortcut('q');
  assert.equal(customQ.key, 'q');
  assert.equal(customQ.code, 'KeyQ');
  assert.equal(customQ.label, 'Q');
  assert.equal(customQ.disabled, false);

  const captured = captureShortcutFromEvent({ key: 'g', code: 'KeyG', isComposing: false, keyCode: 71 });
  assert.equal(captured.cancelled, false);
  assert.equal(captured.shortcut.label, 'G');
  assert.equal(matchesTipShortcut({ key: 'g', code: 'KeyG' }, captured.shortcut), true);
  assert.equal(matchesTipShortcut({ key: 't', code: 'KeyT' }, captured.shortcut), false);

  // Escape cancels recording, modifier-only & IME Process events are ignored
  assert.equal(captureShortcutFromEvent({ key: 'Escape' }).cancelled, true);
  assert.equal(captureShortcutFromEvent({ key: 'Shift' }), null);
  assert.equal(captureShortcutFromEvent({ key: 'Process', isComposing: true, keyCode: 229 }), null);

  // Conflict description helper
  assert.match(describeTipShortcutConflict('b'), /Beispielsatz/i);
  assert.equal(describeTipShortcutConflict('q'), '');
  assert.equal(formatShortcutLabel(' ', 'Space'), 'Leertaste');
});

test('keyboard-compat: IME / Samsung Galaxy AI / editable targets are never hijacked', () => {
  assert.equal(isEditableKeyboardTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(
    isEditableKeyboardTarget({ tagName: 'SPAN', closest: (sel) => (sel.includes('textbox') ? {} : null) }),
    true
  );
  assert.equal(isEditableKeyboardTarget({ tagName: 'BUTTON', closest: () => null }), false);

  assert.equal(isImeOrSystemKeyboardEvent({ isComposing: true, key: 't' }), true);
  assert.equal(isImeOrSystemKeyboardEvent({ keyCode: 229, key: 'Process' }), true);
  assert.equal(isImeOrSystemKeyboardEvent({ ctrlKey: true, key: 'c' }), true);
  assert.equal(isImeOrSystemKeyboardEvent({ metaKey: true, key: 'v' }), true);
  assert.equal(isImeOrSystemKeyboardEvent({ altKey: true, key: 't' }), true);
  assert.equal(isImeOrSystemKeyboardEvent({ key: 't', code: 'KeyT' }), false);

  // Tip shortcut MUST NOT fire during IME composition or Ctrl/Cmd combos
  assert.equal(matchesTipShortcut({ key: 't', code: 'KeyT', isComposing: true }, DEFAULT_TIP_SHORTCUT), false);
  assert.equal(matchesTipShortcut({ key: 't', code: 'KeyT', ctrlKey: true }, DEFAULT_TIP_SHORTCUT), false);
});

test('keyboard-compat: applyFullKeyboardSupport enables writingsuggestions/autocorrect/spellcheck on normal fields but skips password/API keys', () => {
  const makeEl = (tagName, attrs = {}) => {
    const map = new Map(Object.entries(attrs));
    return {
      tagName,
      id: attrs.id || '',
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      hasAttribute: (k) => map.has(k),
      setAttribute: (k, v) => map.set(k, String(v)),
    };
  };
  const normalInput = makeEl('INPUT', { type: 'text', autocomplete: 'off', spellcheck: 'false' });
  const textarea = makeEl('TEXTAREA', { id: 'br-bridge-reflection' });
  const passwordInput = makeEl('INPUT', { type: 'password', id: 'key-gemini' });
  const fakeRoot = { querySelectorAll: () => [normalInput, textarea, passwordInput] };

  const count = applyFullKeyboardSupport(fakeRoot);
  assert.equal(count, 2);
  assert.equal(normalInput.getAttribute('autocomplete'), 'on');
  assert.equal(normalInput.getAttribute('spellcheck'), 'true');
  assert.equal(normalInput.getAttribute('autocorrect'), 'on');
  assert.equal(normalInput.getAttribute('writingsuggestions'), 'true');
  assert.equal(textarea.getAttribute('writingsuggestions'), 'true');
  assert.equal(passwordInput.hasAttribute('writingsuggestions'), false);
});

test('UPG-L4: Reader audio speed 0.75-1.50 in 0.05 steps, shadowing pauses & sentence splitting', () => {
  assert.equal(clampReaderSpeed(0.5), 0.75);
  assert.equal(clampReaderSpeed(2.0), 1.5);
  assert.equal(stepReaderSpeed(0.95, 1), 1.0);
  assert.equal(stepReaderSpeed(0.95, -1), 0.9);
  assert.equal(stepReaderSpeed(0.75, -1), 0.75);
  assert.equal(stepReaderSpeed(1.5, 1), 1.5);
  assert.equal(formatReaderSpeed(0.95), '0,95×');

  assert.equal(computeShadowingPauseMs('Hello world.', 'off'), 0);
  assert.equal(computeShadowingPauseMs('Hello world.', 'short'), 1500);
  assert.equal(computeShadowingPauseMs('Hello world.', 'medium'), 3000);
  const autoMs = computeShadowingPauseMs('One two three four five six seven.', 'auto');
  assert.ok(autoMs >= 1200 && autoMs <= 4500);

  const sents = splitParagraphIntoSentences('First sentence. Second one! Third?');
  assert.deepEqual(sents, ['First sentence.', 'Second one!', 'Third?']);
  assert.equal(Object.keys(READER_AUDIO_MODES).length, 3);
});

test('UPG-L1: 1st tap direct gloss, 2nd/3rd+ tap 3-option choice gloss by lemma', () => {
  const lesson = { id: 'l1', language: 'en', cards: {} };
  const t1 = recordReaderWordTap(lesson, 'walking', 'en');
  assert.equal(t1.tapCount, 1);
  assert.equal(shouldShowChoiceGloss(t1.tapCount), false);

  // Same lemma via inflected form triggers 2nd tap -> choice gloss!
  const t2 = recordReaderWordTap(lesson, 'walked', 'en');
  assert.equal(t2.tapCount, 2);
  assert.equal(shouldShowChoiceGloss(t2.tapCount), true);

  const opts = buildGlossChoiceOptions({
    correctTranslation: 'ernst, feierlich',
    wordKey: 'solemn',
    lessonCards: {
      ambiguity: { translation: 'Mehrdeutigkeit' },
      dissent: { translation: 'Widerspruch' },
    },
  });
  assert.equal(opts.length, 3);
  assert.equal(opts.filter((o) => o.isCorrect).length, 1);
  assert.equal(new Set(opts.map((o) => o.label.toLowerCase())).size, 3);
});

test('UPG-L2: chapter coverage uses lemma-service and suggests voluntary warm-up below 96%', () => {
  const dictMap = new Map([
    ['shepherd', { id: 'w1', word: 'shepherd', level: 'B2', translation: 'Hirte' }],
    ['ambiguity', { id: 'w2', word: 'ambiguity', level: 'C1', translation: 'Mehrdeutigkeit' }],
    ['solemn', { id: 'w3', word: 'solemn', level: 'B2', translation: 'feierlich' }],
  ]);
  const res = analyzeChapterCoverage({
    pages: [
      {
        text: 'The solemn shepherd warned of ambiguity. Again the shepherd spoke with solemn ambiguity.',
      },
    ],
    language: 'en',
    dictMap,
    userProgress: {},
  });
  assert.ok(res.coveragePct < 96);
  assert.equal(res.needsWarmup, true);
  assert.ok(res.unknownKeywords.length >= 3);
  assert.equal(res.unknownKeywords[0].count, 2);

  // Once all 3 lemmas are mastered, coverage rises and warm-up is no longer needed
  const resMastered = analyzeChapterCoverage({
    pages: [{ text: 'The solemn shepherd warned of ambiguity.' }],
    language: 'en',
    dictMap,
    userProgress: {
      w1: { status: 'mastered' },
      w2: { status: 'mastered' },
      w3: { status: 'mastered' },
      warn: { status: 'mastered' },
    },
  });
  assert.ok(resMastered.coveragePct > res.coveragePct);
});

test('UPG-L3: 90-second chapter-end bridge ranks top tapped words with original sentences', () => {
  const lesson = {
    id: 'l1',
    language: 'en',
    pages: [
      { text: 'He gave a solemn warning before dawn. The ledger remained shrouded in ambiguity.' },
    ],
    wordTapCounts: { 'en:ambiguity': 4, 'en:solemn': 2 },
    cards: {
      solemn: { id: 'c1', word: 'solemn', translation: 'feierlich', language: 'en' },
      ambiguity: { id: 'c2', word: 'ambiguity', translation: 'Mehrdeutigkeit', language: 'en' },
    },
  };
  const bridge = buildChapterBridgeSummary({ lesson, maxWords: 5 });
  assert.equal(bridge.hasContent, true);
  assert.equal(bridge.words.length, 2);
  assert.equal(bridge.words[0].word, 'ambiguity');
  assert.match(bridge.words[0].originalSentence, /ambiguity/i);
  assert.ok(bridge.comprehensionPrompt.length > 20);
});

test('Etappe 4 & Samsung Keyboard / Tip-Shortcut wiring invariants across HTML, JS, CSS, Java, SW & APK', () => {
  const html = readV2('index.html');
  const appJs = readV2('app.js');
  const dlJs = readV2('daily-loop.js');
  const brJs = readV2('book-reader.js');
  const css = readV2('design-system.css');
  const java = readV2('android/src/com/vocabeln/app/MainActivity.java');
  const manifest = readV2('android/AndroidManifest.xml');
  const sw = readV2('sw.js');
  const apkSh = readV2('android/build-apk.sh');

  // Tip shortcut settings + shortcuts modal
  assert.match(html, /id="setting-tip-shortcut-btn"/);
  assert.match(html, /id="setting-tip-shortcut-kbd"/);
  assert.match(html, /id="shortcuts-tip-key-kbd"/);
  assert.match(appJs, /installFullKeyboardSupportObserver/);
  assert.match(appJs, /isImeOrSystemKeyboardEvent/);
  assert.match(appJs, /matchesTipShortcut/);
  assert.match(dlJs, /matchesTipShortcut/);

  // Android Samsung Keyboard / Galaxy AI WebView support
  assert.match(java, /class KeyboardFriendlyWebView extends WebView/);
  assert.match(java, /TYPE_TEXT_FLAG_NO_SUGGESTIONS/);
  assert.match(java, /IME_FLAG_NO_PERSONALIZED_LEARNING/);
  assert.match(manifest, /configChanges="[^"]*keyboard[^"]*navigation/);

  // Reader Etappe 4 UI & contracts preserved
  assert.match(brJs, /id="br-gloss-slider"/);
  assert.match(brJs, /id="br-popover-layer"/);
  assert.match(brJs, /id="br-speed-down"/);
  assert.match(brJs, /id="br-audio-prev-sent"/);
  assert.match(brJs, /id="br-pause-mode"/);
  assert.match(brJs, /id="br-audio-mode"/);
  assert.match(brJs, /id="br-choice-bypass-btn"/);
  assert.match(brJs, /id="br-warmup-toggle-btn"/);
  assert.match(brJs, /id="br-chapter-bridge"/);
  assert.match(brJs, /class="br-sent"/);

  // CSS zero !important + sharp E-Ink sentence highlight
  assert.equal((css.replace(/\/\*[\s\S]*?\*\//g, '').match(/!important/g) || []).length, 0);
  assert.match(css, /\[data-theme="eink"\] \.br-sent\.is-speaking/);
  assert.match(css, /user-select:\s*text;/);

  // SW & APK bundle
  assert.match(sw, /\.\/keyboard-compat\.js/);
  assert.match(sw, /\.\/reader-research\.js/);
  assert.match(apkSh, /"keyboard-compat\.js"/);
  assert.match(apkSh, /"reader-research\.js"/);
});

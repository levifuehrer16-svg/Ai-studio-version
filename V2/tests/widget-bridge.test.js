import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildWidgetPayload,
  pushWidgetPayloadToAndroid,
  resolveWidgetThemeFromAppearance,
  WIDGET_TONE_PRESETS,
} from '../widget-bridge.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const V2_DIR = path.resolve(__dirname, '..');
const ANDROID_DIR = path.join(V2_DIR, 'android');

test('buildWidgetPayload ranks leeches by (lapses*3 + difficulty*1.5 + dueBonus) and builds deck2x2 (8+5)', () => {
  const now = 1_700_000_000_000;
  const cards = [];

  // 10 leeches with distinct scores
  for (let i = 1; i <= 10; i += 1) {
    cards.push({
      id: `l-${i}`,
      word: `leech_${i}`,
      translation: `schwer_${i}`,
      lang: i % 2 === 0 ? 'fr' : 'en',
      lapses: i,
      difficulty: 6 + (i % 4),
      due: i === 2 ? now - 1000 : now + 86_400_000,
      reps: 4,
    });
  }

  // 8 new words
  for (let i = 1; i <= 8; i += 1) {
    cards.push({
      id: `n-${i}`,
      word: `new_${i}`,
      translation: `neu_${i}`,
      lang: 'en',
      lapses: 0,
      difficulty: 4,
      reps: 0,
    });
  }

  const payload = buildWidgetPayload(
    cards,
    { streak: 12, today: 14, goal: 20, securedToday: false },
    { dynamicWallpaper: true, bgHex: '#F6F4EE', opacity: 84, textHex: '#1C1B18', mutedHex: '#78736A' },
    { now }
  );

  assert.equal(payload.updatedAt, now);
  assert.equal(payload.stats.streak, 12);
  assert.equal(payload.stats.today, 14);
  assert.equal(payload.stats.goal, 20);
  assert.equal(payload.theme.dynamicWallpaper, true);
  assert.equal(payload.theme.alpha, 214);
  assert.equal(payload.leeches.length, 10);
  assert.equal(payload.leeches[0].w, 'leech_10');
  assert.equal(payload.leeches[0].l, 'FR');
  assert.equal(payload.newWords.length, 8);
  assert.equal(payload.deck2x2.length, 13);
  assert.equal(payload.deck2x2[0].w, 'leech_10');
  assert.equal(payload.deck2x2[8].w, 'new_1');
});

test('buildWidgetPayload supports Vocabeln state.progress lookup and graceful deck2x2 fallback', () => {
  const now = 1_700_000_000_000;
  const cards = [
    { id: 'c1', word: 'coherent', translation: 'kohärent', language: 'en' },
    { id: 'c2', word: 'cependant', translation: 'jedoch', language: 'fr' },
  ];
  const progressById = {
    c1: { status: 'review', reps: 5, lapses: 0, difficulty: 3, nextReview: now + 86_400_000 },
    c2: { status: 'review', reps: 3, lapses: 0, difficulty: 4, nextReview: now + 86_400_000 },
  };

  const payload = buildWidgetPayload(cards, { streak: 3, today: 20, goal: 20, securedToday: true }, {}, { now, progressById });
  assert.equal(payload.leeches.length, 0);
  assert.equal(payload.newWords.length, 0);
  assert.equal(payload.deck2x2.length, 2);
  assert.equal(payload.deck2x2[0].w, 'coherent');
  assert.equal(payload.deck2x2[1].l, 'FR');
  assert.equal(payload.theme.alpha, 214);
});

test('resolveWidgetThemeFromAppearance maps presets and dynamicWallpaper cleanly', () => {
  const paper = resolveWidgetThemeFromAppearance({ tone: 'paper', dynamicWallpaper: false, large: { opacity: 80 } });
  assert.equal(paper.bgHex, WIDGET_TONE_PRESETS.paper.bgHex);
  assert.equal(paper.textHex, WIDGET_TONE_PRESETS.paper.textHex);
  assert.equal(paper.opacity, 80);
  assert.equal(paper.dynamicWallpaper, false);

  const dyn = resolveWidgetThemeFromAppearance({ tone: 'obsidian', dynamicWallpaper: true, large: { opacity: 90 } });
  assert.equal(dyn.dynamicWallpaper, true);
  assert.equal(dyn.opacity, 90);
});

test('pushWidgetPayloadToAndroid forwards serialized JSON to AndroidWidget.updateWidgetPayload', () => {
  let received = null;
  const mockWin = {
    AndroidWidget: {
      updateWidgetPayload(json) {
        received = JSON.parse(json);
      },
    },
  };
  const payload = buildWidgetPayload([{ word: 'eloquent', translation: 'beredt', reps: 0 }], { streak: 5 }, { opacity: 84 });
  assert.equal(pushWidgetPayloadToAndroid(payload, mockWin), true);
  assert.equal(received.stats.streak, 5);
  assert.equal(received.theme.alpha, 214);
  assert.equal(pushWidgetPayloadToAndroid(payload, {}), false);
});

test('Android Liquid Glass & Material You widgets satisfy all 5 conflict-check invariants', () => {
  const widgetThemeJava = fs.readFileSync(
    path.join(ANDROID_DIR, 'src/com/vocabeln/app/WidgetTheme.java'),
    'utf8'
  );
  const wordDeckJava = fs.readFileSync(
    path.join(ANDROID_DIR, 'src/com/vocabeln/app/WordDeckWidget.java'),
    'utf8'
  );
  const streakJava = fs.readFileSync(
    path.join(ANDROID_DIR, 'src/com/vocabeln/app/StreakWidgetProvider.java'),
    'utf8'
  );
  const list4x2Java = fs.readFileSync(
    path.join(ANDROID_DIR, 'src/com/vocabeln/app/VocabelnWidgetProvider.java'),
    'utf8'
  );
  const list4x3Java = fs.readFileSync(
    path.join(ANDROID_DIR, 'src/com/vocabeln/app/VocabelnLargeWidgetProvider.java'),
    'utf8'
  );
  const manifestXml = fs.readFileSync(path.join(ANDROID_DIR, 'AndroidManifest.xml'), 'utf8');
  const buildApkSh = fs.readFileSync(path.join(ANDROID_DIR, 'build-apk.sh'), 'utf8');

  // Fix #1: No setColorFilter in useDynamic branch
  const dynamicBranchMatch = widgetThemeJava.match(/if\s*\(colors\.useDynamic\)\s*\{([^}]*)\}/);
  assert.ok(dynamicBranchMatch, 'WidgetTheme.java must have colors.useDynamic branch');
  assert.match(dynamicBranchMatch[1], /R\.drawable\.bg_glass_dynamic/);
  assert.doesNotMatch(dynamicBranchMatch[1], /setColorFilter/);

  // Fix #2: No XML android:alpha on widget_bg_fill across all 4 widget layouts
  for (const layoutFile of ['widget_streak.xml', 'widget_word_2x2.xml', 'widget_vocabeln.xml', 'widget_list_4x3.xml']) {
    const xml = fs.readFileSync(path.join(ANDROID_DIR, 'res/layout', layoutFile), 'utf8');
    const bgFillTag = xml.match(/<ImageView[^>]*widget_bg_fill[^>]*\/>/s);
    assert.ok(bgFillTag, `${layoutFile} must define widget_bg_fill`);
    assert.doesNotMatch(bgFillTag[0], /android:alpha=/, `${layoutFile} must NOT set android:alpha on widget_bg_fill`);
    assert.match(xml, /widget_bg_highlight/, `${layoutFile} must define widget_bg_highlight`);
  }

  // Fix #3: No <stroke> inside any bg_glass_dynamic.xml
  for (const dir of ['drawable', 'drawable-v31', 'drawable-night-v31']) {
    const dynXml = fs.readFileSync(path.join(ANDROID_DIR, 'res', dir, 'bg_glass_dynamic.xml'), 'utf8');
    assert.doesNotMatch(dynXml, /<stroke/, `${dir}/bg_glass_dynamic.xml must NOT contain <stroke>`);
  }

  // Fix #4: Dynamic Dark/Light system neutral colors in WidgetTheme.java
  assert.match(widgetThemeJava, /Configuration\.UI_MODE_NIGHT_MASK/);
  assert.match(widgetThemeJava, /android\.R\.color\.system_neutral1_900/);
  assert.match(widgetThemeJava, /android\.R\.color\.system_neutral1_50/);
  assert.match(widgetThemeJava, /android\.R\.color\.system_neutral1_300/);
  assert.match(widgetThemeJava, /android\.R\.color\.system_neutral1_600/);

  // Fix #5: hasFades guard (false on 1x1 & 2x2, true on 4x2 & 4x3)
  assert.match(wordDeckJava, /WidgetTheme\.apply\([^;]+,\s*false\)/);
  assert.match(streakJava, /WidgetTheme\.apply\([^;]+,\s*false\)/);
  assert.match(list4x2Java, /WidgetTheme\.apply\([^;]+,\s*true\)/);
  assert.match(list4x3Java, /WidgetTheme\.apply\([^;]+,\s*true\)/);

  // Double-tap 2x2 contract (450 ms window + undo -2)
  assert.match(wordDeckJava, /DOUBLE_TAP_WINDOW_MS\s*=\s*450L/);
  assert.match(wordDeckJava, /idx\s*-\s*2/);

  // All 4 widgets + RemoteViewsService registered in AndroidManifest.xml and build-apk.sh
  for (const comp of ['StreakWidgetProvider', 'WordDeckWidget', 'VocabelnWidgetProvider', 'VocabelnLargeWidgetProvider', 'VocabelnListWidgetService']) {
    assert.match(manifestXml, new RegExp(`android:name="\\.${comp}"`), `${comp} missing in AndroidManifest.xml`);
    assert.match(buildApkSh, new RegExp(`${comp}\\.java`), `${comp}.java missing in build-apk.sh`);
  }
  assert.match(manifestXml, /android\.permission\.BIND_REMOTEVIEWS/);
  assert.match(buildApkSh, /WidgetTheme\.java/);
  assert.match(buildApkSh, /widget-bridge\.js/);
});

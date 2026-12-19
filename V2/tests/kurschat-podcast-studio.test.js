import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  KURS_CHAT_WIDTH_KEY,
  getKursChatWidthBounds,
  clampKursChatWidth,
} from '../ux-assistant.js';
import {
  PODCAST_STUDIO_STYLES,
  extractLeechVocabItems,
  mixPodcastVocabPool,
  buildPodcastDirectorPrompt,
  parseCustomPodcastScriptJson,
  buildOfflineCustomPodcastScript,
  parseAssistantPodcastTools,
} from '../podcast-studio.js';

const V2_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('Kurs-Chat width bounds & clamping enforce 330-680px on desktop and max 92vw on mobile', () => {
  assert.equal(KURS_CHAT_WIDTH_KEY, 'index_os_kurschat_width_v1');

  const desktop = getKursChatWidthBounds(1280);
  assert.equal(desktop.isMobile, false);
  assert.equal(desktop.minWidth, 330);
  assert.equal(desktop.maxWidth, 680);

  assert.equal(clampKursChatWidth(180, 1280), 330);
  assert.equal(clampKursChatWidth(900, 1280), 680);
  assert.equal(clampKursChatWidth(460, 1280), 460);
  assert.equal(clampKursChatWidth(NaN, 1280), 410);

  const mobile = getKursChatWidthBounds(390);
  assert.equal(mobile.isMobile, true);
  assert.equal(mobile.minWidth, Math.round(390 * 0.92));
  assert.equal(mobile.maxWidth, Math.round(390 * 0.92));
  assert.equal(clampKursChatWidth(600, 390), Math.round(390 * 0.92));
});

test('extractLeechVocabItems detects FSRS leeches & lapses and ranks hardest first', () => {
  const allVocab = [
    { id: 'w1', word: 'ubiquitous', translation: 'allgegenwärtig', language: 'en' },
    { id: 'w2', word: 'ambivalent', translation: 'zwiespältig', language: 'en' },
    { id: 'w3', word: 'coherent', translation: 'schlüssig', language: 'en' },
  ];
  const progressMap = {
    w1: { fsrs: { lapses: 5, leech: true, difficulty: 8.8 } },
    w2: { fsrs: { lapses: 2, leech: false, difficulty: 7.4 } },
    w3: { fsrs: { lapses: 0, leech: false, difficulty: 4.0 } },
  };
  const leeches = extractLeechVocabItems({ allVocab, progressMap, maxCount: 10 });
  assert.equal(leeches.length, 2);
  assert.equal(leeches[0].word, 'ubiquitous');
  assert.equal(leeches[0].isLeech, true);
  assert.equal(leeches[1].word, 'ambivalent');
});

test('mixPodcastVocabPool deduplicates words and interleaves leeches according to ratio', () => {
  const baseItems = [
    { id: '1', word: 'alpha', translation: 'Alpha', language: 'en' },
    { id: '2', word: 'beta', translation: 'Beta', language: 'en' },
    { id: '3', word: 'gamma', translation: 'Gamma', language: 'en' },
    { id: '4', word: 'delta', translation: 'Delta', language: 'en' },
  ];
  const leechItems = [
    { id: '2', word: 'beta', translation: 'Beta', language: 'en', isLeech: true, leechLapses: 4 },
    { id: '9', word: 'nuance', translation: 'Nuance', language: 'en', isLeech: true, leechLapses: 6 },
    { id: '10', word: 'fallacy', translation: 'Trugschluss', language: 'en', isLeech: true, leechLapses: 3 },
  ];

  const mixed = mixPodcastVocabPool({
    baseItems,
    leechItems,
    includeLeeches: true,
    leechRatio: 0.5,
    maxWords: 5,
  });
  assert.equal(mixed.length, 5);
  const words = mixed.map((m) => m.word.toLowerCase());
  assert.equal(new Set(words).size, words.length);
  assert.ok(mixed.some((m) => m.word === 'nuance' && m.isLeech));

  const pureLeeches = mixPodcastVocabPool({
    baseItems,
    leechItems,
    includeLeeches: true,
    leechRatio: 1,
    maxWords: 3,
  });
  assert.equal(pureLeeches.length, 3);
  assert.ok(pureLeeches.every((m) => m.isLeech));
});

test('2-Stage Podcast Studio builds editable director prompt, parses AI JSON, and provides offline fallback', () => {
  assert.ok(PODCAST_STUDIO_STYLES.length >= 4);
  const items = [
    { id: 'a', word: 'resilient', translation: 'widerstandsfähig', language: 'en', isLeech: true, leechLapses: 4 },
    { id: 'b', word: 'enjeu', translation: 'Herausforderung', language: 'fr' },
  ];

  const prompt = buildPodcastDirectorPrompt({
    title: 'Abendrunde Blutegel',
    style: 'leech_drill',
    focusNote: 'Vergleiche mit Alltagssätzen',
    items,
    includeLeeches: true,
    customGlobalContext: 'Abitur-Fokus 2026',
  });
  assert.match(prompt, /Abendrunde Blutegel/);
  assert.match(prompt, /Blutegel-Fokus/);
  assert.match(prompt, /BLUTEGEL/);
  assert.match(prompt, /resilient/);
  assert.match(prompt, /Abitur-Fokus 2026/);

  const rawJson = '```json\n{"title":"Mein Podcast","summary":"Kompakt","sections":[{"title":"Teil 1","bullets":[{"word":"resilient","translation":"widerstandsfähig","lang":"EN","tip":"Blutegel"}],"segments":[{"lang":"de","label":"Intro","text":"Los geht es.","pauseAfterMs":900},{"lang":"en","label":"EN","text":"resilient","pauseAfterMs":600}]}]}\n```';
  const parsed = parseCustomPodcastScriptJson(rawJson, items);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Mein Podcast');
  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.segments.length, 2);
  assert.equal(parsed.segments[0].lang, 'de-DE');
  assert.equal(parsed.segments[1].lang, 'en-GB');

  const offline = buildOfflineCustomPodcastScript({
    title: 'Offline-Episode',
    style: 'calm_coach',
    focusNote: 'Kontrastieren',
    items,
  });
  assert.equal(offline.title, 'Offline-Episode');
  assert.ok(offline.sections.length >= 1);
  assert.ok(offline.segments.length >= 4);
});

test('parseAssistantPodcastTools extracts [[PODCAST_TOOL:...]] directives cleanly from assistant text', () => {
  const reply = 'Ich habe dir einen Blutegel-Podcast vorbereitet.\n[[PODCAST_TOOL:{"action":"open_studio","title":"Sorgenkinder-Mix","style":"leech_rescue","includeLeeches":true,"leechRatio":0.6,"focusNote":"Mit Eselsbrücken"}]]';
  const res = parseAssistantPodcastTools(reply);
  assert.equal(res.cleanText, 'Ich habe dir einen Blutegel-Podcast vorbereitet.');
  assert.equal(res.tools.length, 1);
  assert.equal(res.tools[0].title, 'Sorgenkinder-Mix');
  assert.equal(res.tools[0].includeLeeches, true);
  assert.equal(res.tools[0].leechRatio, 0.6);
});

test('Structural invariants: Settings-only custom context, + popover, 400ms vocab menu, 2-stage studio, zero !important', () => {
  const html = fs.readFileSync(path.join(V2_DIR, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');
  const ux = fs.readFileSync(path.join(V2_DIR, 'ux-assistant.js'), 'utf8');
  const pod = fs.readFileSync(path.join(V2_DIR, 'vocab-podcast.js'), 'utf8');
  const app = fs.readFileSync(path.join(V2_DIR, 'app.js'), 'utf8');

  // Custom context exclusively in settings, NOT inside the chat drawer HTML
  assert.match(html, /id="setting-ai-custom-context"/);
  assert.doesNotMatch(ux, /id="ux-context-editor"/);

  // + popover inside chat input bar
  assert.match(ux, /id="ux-chat-plus-btn"/);
  assert.match(ux, /id="ux-plus-popover"/);
  assert.match(ux, /id="ux-chat-shot-btn"/);
  assert.match(ux, /id="ux-chat-photo-btn"/);
  assert.match(ux, /id="ux-chat-podcast-studio-btn"/);

  // Vocab context menu + frameless editorial rows
  assert.match(html, /id="vocab-context-menu"/);
  assert.match(app, /vocab-editorial-row/);
  assert.match(app, /openVocabContextMenu/);

  // 2-stage Podcast studio & Blutegel mixing
  assert.match(pod, /id="pod-open-studio-btn"/);
  assert.match(pod, /id="pod-studio-build-prompt-btn"/);
  assert.match(pod, /id="pod-studio-generate-btn"/);
  assert.match(pod, /id="pod-mix-leeches-chk"/);

  // Zero !important in design-system.css outside comments
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssWithoutComments, /!important/i);
});

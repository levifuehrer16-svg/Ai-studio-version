import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeSubmissionRecord,
  saveGrammarSubmission,
  listGrammarSubmissions,
  deleteGrammarSubmission,
  clearMemorySubmissionsForTest,
  parseSubmissionEvaluationJson,
  analyzeSubmissionFolder,
} from '../grammar-submissions.js';
import { createGrammarTrackerController } from '../grammar-tracker.js';
import {
  tokenizeExampleSentence,
  renderClickableExampleHtml,
  findLocalVocabMatch,
  lookupExampleWordTranslation,
} from '../example-translator.js';
import { buildRouteTtsCacheKey, onTtsPlaybackChange } from '../ai-router.js';
import { computeChatSnapLayout } from '../ux-assistant.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const SAMPLE_RULES = [
  { id: 'en_if_clause_3', name: 'If-Clause Typ III', description: 'Past Perfect im if-Satz' },
  { id: 'en_present_perfect', name: 'Present Perfect vs. Simple Past', description: 'Zeitmarker since/for' },
];

test('grammar-submissions: groups multiple mediation photos in one folder and persists them', async () => {
  clearMemorySubmissionsForTest();
  const folder = await saveGrammarSubmission({
    title: 'Mediation Klimawandel Q2',
    category: 'mediation',
    language: 'en',
    pages: [
      { name: 'seite-1.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA=' },
      { name: 'seite-2.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,BBB=' },
      { name: 'seite-3.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,CCC=' },
    ],
  });

  assert.equal(folder.pages.length, 3);
  assert.equal(folder.title, 'Mediation Klimawandel Q2');
  const all = await listGrammarSubmissions();
  assert.equal(all.length, 1);
  assert.equal(all[0].pages.length, 3);

  await deleteGrammarSubmission(folder.id);
  const after = await listGrammarSubmissions();
  assert.equal(after.length, 0);
});

test('grammar-submissions: multimodal evaluation renders visible feedback AND updates EWMA profile', async () => {
  clearMemorySubmissionsForTest();
  const storage = createMemoryStorage();
  const tracker = createGrammarTrackerController({
    getSettings: () => ({ geminiApiKey: 'AIzaTestKey123' }),
    router: {},
    storage,
    getRules: () => SAMPLE_RULES,
  });

  const saved = await saveGrammarSubmission({
    title: 'Mediation: Social Media',
    category: 'mediation',
    language: 'en',
    pages: [
      { name: 'p1.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAAA' },
      { name: 'p2.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,BBBB' },
    ],
  });

  const mockGemini = async () => ({
    ok: true,
    model: 'gemini-3.8-flash',
    text: JSON.stringify({
      extracted_text: 'If I would have known this earlier, I would have reacted. Since 2020 it has changed.',
      summary: 'Gute Struktur, aber achte auf If-Clause Typ III.',
      evaluations: [
        {
          rule_id: 'en_if_clause_3',
          rule_name: 'If-Clause Typ III',
          result: 'miss',
          sentence: 'If I would have known this earlier, I would have reacted.',
          correction: 'If I had known this earlier, I would have reacted.',
          note: 'Kein would im if-Satz verwenden.',
        },
        {
          rule_id: 'en_present_perfect',
          rule_name: 'Present Perfect vs. Simple Past',
          result: 'hit',
          sentence: 'Since 2020 it has changed.',
          correction: '',
          note: 'Korrekt mit since + Present Perfect.',
        },
      ],
    }),
  });

  const res = await analyzeSubmissionFolder(saved, {
    grammarTracker: tracker,
    getSettings: () => ({ geminiApiKey: 'AIzaTestKey123' }),
    getRules: () => SAMPLE_RULES,
    geminiCall: mockGemini,
  });

  assert.equal(res.ok, true);
  assert.equal(res.trackedCount, 2);
  assert.equal(res.folder.evaluation.mistakesCount, 1);
  assert.equal(res.folder.evaluation.hitsCount, 1);
  assert.equal(res.folder.evaluation.items.length, 2);
  assert.match(res.folder.extractedText, /If I would have known/);

  const profile = tracker.getProfile();
  assert.equal(profile.en_if_clause_3.total_misses, 1);
  assert.equal(profile.en_present_perfect.total_hits, 1);
  assert.equal(tracker.getHistory().length, 2);
});

test('grammar-submissions: parseSubmissionEvaluationJson strips fences and ignores invalid records', () => {
  const raw = '```json\n{"extracted_text":"Hi","summary":"Kurz","evaluations":[{"rule_id":"en_if_clause_3","result":"miss","sentence":"If I would go","correction":"If I went","note":"Typ II"}]}\n```';
  const parsed = parseSubmissionEvaluationJson(raw, SAMPLE_RULES);
  assert.ok(parsed);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].ruleName, 'If-Clause Typ III');
  assert.equal(normalizeSubmissionRecord({ pages: [{ dataUrl: 'javascript:alert(1)' }] }).pages.length, 0);
});

test('example-translator: tokenizes sentence, highlights target word, and escapes HTML safely', () => {
  const tokens = tokenizeExampleSentence('The resilient team adapted quickly!', 'resilient');
  const words = tokens.filter((t) => t.type === 'word');
  assert.equal(words.length, 5);
  assert.equal(words[1].isTarget, true);

  const html = renderClickableExampleHtml('A <script>alert(1)</script> resilient test', 'resilient', 'en');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('<mark>resilient</mark>'));
  assert.ok(html.includes('class="ex-tok-word'));
});

test('example-translator: resolves local vocab (exact & stem) and caches /api/translate responses', async () => {
  const storage = createMemoryStorage();
  const vocab = [{ id: 'v1', language: 'en', word: 'adapt', translation: 'sich anpassen', pos: 'verb', level: 'B2' }];

  const stemHit = findLocalVocabMatch('adapted', 'en', vocab);
  assert.equal(stemHit?.id, 'v1');

  const localRes = await lookupExampleWordTranslation('adapted', 'en', {
    getAllVocab: () => vocab,
    storage,
  });
  assert.equal(localRes.ok, true);
  assert.equal(localRes.inVocab, true);
  assert.equal(localRes.translation, 'sich anpassen');

  let fetchCalls = 0;
  const mockFetch = async () => {
    fetchCalls += 1;
    return { ok: true, json: async () => ({ ok: true, translation: 'schnell', provider: 'Google Translate' }) };
  };
  const remote1 = await lookupExampleWordTranslation('quickly', 'en', {
    getAllVocab: () => vocab,
    fetchImpl: mockFetch,
    storage,
  });
  const remote2 = await lookupExampleWordTranslation('quickly', 'en', {
    getAllVocab: () => vocab,
    fetchImpl: mockFetch,
    storage,
  });
  assert.equal(remote1.translation, 'schnell');
  assert.equal(remote2.translation, 'schnell');
  assert.equal(fetchCalls, 1);
});

test('ai-router: deterministic TTS cache keys and playback subscription API', () => {
  const k1 = buildRouteTtsCacheKey('Hello world.', { lang: 'en-GB', voice: 'Fenrir', forceStandardTts: false });
  const k2 = buildRouteTtsCacheKey('Hello world.', { lang: 'en-GB', voice: 'Fenrir', forceStandardTts: false });
  const k3 = buildRouteTtsCacheKey('Hello world.', { lang: 'fr-FR', voice: 'Fenrir', forceStandardTts: false });
  const k4 = buildRouteTtsCacheKey('Hello world.', { lang: 'en-GB', voice: 'Fenrir', forceStandardTts: true });

  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);

  const unsub = onTtsPlaybackChange(() => {});
  assert.equal(typeof unsub, 'function');
  unsub();
});

test('ux-assistant: computeChatSnapLayout snaps cleanly to left, right, bottom, float, and mobile', () => {
  const left = computeChatSnapLayout({ x: 20, y: 120, width: 440, height: 600, viewportW: 1280, viewportH: 800 });
  assert.equal(left.dock, 'left');
  assert.equal(left.x, 12);
  assert.equal(left.height, 776);

  const right = computeChatSnapLayout({ x: 820, y: 100, width: 440, height: 600, viewportW: 1280, viewportH: 800 });
  assert.equal(right.dock, 'right');
  assert.equal(right.x, 1280 - 440 - 12);

  const bottom = computeChatSnapLayout({ x: 400, y: 240, width: 440, height: 540, viewportW: 1280, viewportH: 800 });
  assert.equal(bottom.dock, 'bottom');

  const floating = computeChatSnapLayout({ x: 300, y: 80, width: 440, height: 500, viewportW: 1280, viewportH: 800 });
  assert.equal(floating.dock, 'float');
  assert.equal(floating.x, 300);

  const mobile = computeChatSnapLayout({ x: 0, y: 0, width: 360, height: 600, viewportW: 390, viewportH: 844 });
  assert.equal(mobile.dock, 'bottom');
  assert.equal(mobile.width, 366);
});

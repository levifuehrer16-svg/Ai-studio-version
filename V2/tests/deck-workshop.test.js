import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

import { createFileStorageAdapter, sanitizeSegment } from '../server-storage.mjs';
import {
  buildProviderCatalog,
  recommendModelForTask,
  parseAndAuditRawList,
  generateStarterDeck,
  validateAndRepairDeckList,
  INSTANT_MAX_CARDS,
  BATCH_CHUNK_SIZE,
} from '../server-deck-engine.mjs';
import { auditRawListOffline } from '../importers/deck-workshop.js';

test('server-storage: atomic JSON write, read, list, delete & health', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'vocabeln-storage-test-'));
  try {
    const store = createFileStorageAdapter({ baseDir: tmpRoot });
    await store.ensureInitialized();

    const written = await store.writeJsonAtomic('packs', 'oxford-sample', {
      title: 'Oxford Sample',
      cards: [{ word: 'resilient', translation: 'widerstandsfähig' }],
    });
    assert.equal(written.ok, true);
    assert.ok(written.bytes > 20);

    const loaded = await store.readJson('packs', 'oxford-sample');
    assert.equal(loaded.title, 'Oxford Sample');
    assert.equal(loaded.cards.length, 1);

    const keys = await store.listKeys('packs');
    assert.deepEqual(keys, ['oxford-sample']);

    const health = await store.getHealth();
    assert.equal(health.ok, true);
    assert.equal(health.adapter, 'portable-file-json');
    assert.equal(health.counts.packs, 1);

    const deleted = await store.deleteRecord('packs', 'oxford-sample');
    assert.equal(deleted, true);
    const missing = await store.readJson('packs', 'oxford-sample', null);
    assert.equal(missing, null);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('server-storage: rejects path traversal and invalid segment names', async () => {
  assert.throws(() => sanitizeSegment('../etc/passwd'), /path traversal/i);
  assert.throws(() => sanitizeSegment('foo/bar'), /path traversal/i);
  assert.throws(() => sanitizeSegment('bad space!'), /unsupported characters/i);
  assert.equal(sanitizeSegment('user_01-abc.def'), 'user_01-abc.def');

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'vocabeln-storage-sec-'));
  try {
    const store = createFileStorageAdapter({ baseDir: tmpRoot });
    await assert.rejects(() => store.writeJsonAtomic('../escape', 'key', {}), /path traversal/i);
    await assert.rejects(() => store.readJson('packs', '..\\secret'), /path traversal/i);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('server-deck-engine: .env-configurable catalog never leaks secrets and activates OpenRouter/DeepSeek dynamically', () => {
  const env = {
    GEMINI_API_KEY: 'secret-gemini-test-key',
    GEMINI_PRIMARY_MODEL: 'custom-gemini-pro-env',
    GEMINI_BATCH_MODEL: 'custom-gemini-lite-env',
    OPENROUTER_API_KEY: 'secret-openrouter-key',
    OPENROUTER_MODELS: 'openai/gpt-4o-mini,deepseek/deepseek-chat',
    DEEPSEEK_API_KEY: 'secret-deepseek-key',
    DEEPSEEK_MODELS: 'deepseek-chat',
  };

  const catalog = buildProviderCatalog(env);
  const serialized = JSON.stringify(catalog);
  assert.equal(serialized.includes('secret-gemini-test-key'), false);
  assert.equal(serialized.includes('secret-openrouter-key'), false);
  assert.equal(serialized.includes('secret-deepseek-key'), false);

  assert.equal(catalog.providers.gemini.configured, true);
  assert.equal(catalog.providers.openrouter.configured, true);
  assert.equal(catalog.providers.deepseek.configured, true);

  assert.ok(catalog.models.some((m) => m.provider === 'gemini' && m.id === 'custom-gemini-pro-env' && m.available));
  assert.ok(catalog.models.some((m) => m.provider === 'gemini' && m.id === 'custom-gemini-lite-env' && m.available));
  assert.ok(catalog.models.some((m) => m.provider === 'openrouter' && m.id === 'openai/gpt-4o-mini' && m.available));
  assert.ok(catalog.models.some((m) => m.provider === 'deepseek' && m.id === 'deepseek-chat' && m.available));
});

test('server-deck-engine: smart model router distinguishes instant starter deck vs Oxford-5000 batch', () => {
  const env = {
    GEMINI_API_KEY: 'test-key',
    GEMINI_PRIMARY_MODEL: 'env-quality-model',
    GEMINI_BATCH_MODEL: 'env-batch-model',
  };

  const smallRec = recommendModelForTask({ mode: 'generate', language: 'fr', itemCount: 25 }, env);
  assert.equal(smallRec.executionMode, 'instant');
  assert.equal(smallRec.recommendedModel, 'env-quality-model');
  assert.equal(smallRec.availableModels.filter((m) => m.recommended).length, 1);

  const oxfordRec = recommendModelForTask({ mode: 'validate_repair', language: 'en', itemCount: 5000 }, env);
  assert.equal(oxfordRec.executionMode, 'batch_recommended');
  assert.equal(oxfordRec.recommendedModel, 'env-batch-model');
  assert.equal(oxfordRec.estimatedBatches, Math.ceil(5000 / BATCH_CHUNK_SIZE));

  const offlineRec = recommendModelForTask({ mode: 'generate', language: 'en', itemCount: 20 }, {});
  assert.equal(offlineRec.anyConfigured, false);
});

test('server-deck-engine: parses JSON, NDJSON, CSV and Oxford bare-word lists with deduplication', () => {
  const oxfordText = ['abandon v. B2', 'resilient adj. C1', 'abandon v. B2', 'sustainable'].join('\n');
  const bareAudit = parseAndAuditRawList(oxfordText, {
    language: 'en',
    existingWords: [{ language: 'en', word: 'sustainable' }],
  });
  assert.equal(bareAudit.ok, true);
  assert.equal(bareAudit.detectedFormat, 'bare_words');
  assert.equal(bareAudit.incompleteItems.length, 2);
  assert.equal(bareAudit.incompleteItems[0].card.word, 'abandon');
  assert.equal(bareAudit.incompleteItems[0].card.pos, 'Verb');
  assert.equal(bareAudit.incompleteItems[0].card.level, 'B2');
  assert.equal(bareAudit.duplicates.length, 2);

  const ndjson = [
    JSON.stringify({ word: 'nuance', translation: 'Feinheit', level: 'C1', pos: 'noun' }),
    JSON.stringify({ word: 'mitigate', translation: 'abmildern', level: 'C1', pos: 'verb' }),
  ].join('\n');
  const ndAudit = parseAndAuditRawList(ndjson, { language: 'en' });
  assert.equal(ndAudit.ok, true);
  assert.equal(ndAudit.detectedFormat, 'ndjson');
  assert.equal(ndAudit.validCards.length, 2);
  assert.equal(ndAudit.validCards[0].pos, 'Nomen');
  assert.equal(ndAudit.validCards[1].pos, 'Verb');
});

test('server-deck-engine: generateStarterDeck and validateAndRepairDeckList sanitize AI JSON output', async () => {
  const mockLlm = async () => ({
    provider: 'gemini',
    model: 'env-quality-model',
    text: '```json\n{"cards":[{"word":"la démarche","translation":"die Vorgehensweise","phonetic":"/la de.maʁʃ/","pos":"nom","level":"C1","example":"Cette démarche est très efficace.","exampleTranslation":"Diese Vorgehensweise ist sehr wirksam.","mnemonic":"Marsch -> Schritt für Schritt vorgehen","synonyms":["la méthode"]},{"word":"existant","translation":"vorhanden","level":"B2"}]}\n```',
  });

  const gen = await generateStarterDeck(
    {
      language: 'fr',
      languageName: 'Französisch',
      level: 'C1',
      count: 10,
      existingWords: ['existant'],
    },
    { invokeLlm: mockLlm, envObj: { GEMINI_API_KEY: 'test' } }
  );
  assert.equal(gen.ok, true);
  assert.equal(gen.cards.length, 1);
  assert.equal(gen.cards[0].word, 'la démarche');
  assert.equal(gen.cards[0].pos, 'Nomen');
  assert.equal(gen.stats.duplicateCount, 1);

  // Repair test with > INSTANT_MAX_CARDS bare words verifies batch deferral notice
  const manyWords = Array.from({ length: INSTANT_MAX_CARDS + 5 }, (_, i) => `word${i} v. B2`).join('\n');
  const repaired = await validateAndRepairDeckList(
    {
      rawText: manyWords,
      language: 'en',
      repairWithAi: true,
    },
    {
      envObj: { GEMINI_API_KEY: 'test' },
      invokeLlm: async () => ({
        provider: 'gemini',
        model: 'env-batch-model',
        text: JSON.stringify({
          cards: [{ word: 'word0', translation: 'Wort 0', level: 'B2', pos: 'Verb' }],
        }),
      }),
    }
  );
  assert.equal(repaired.ok, true);
  assert.equal(repaired.stats.repairedCount, 1);
  assert.equal(repaired.stats.pendingBatchCount, 5);
  assert.ok(repaired.warnings.some((w) => w.includes('Etappe 2')));
});

test('deck-workshop browser module: auditRawListOffline works 100% offline for JSON and CSV', () => {
  const jsonText = JSON.stringify({
    cards: [
      { word: 'coherent', translation: 'schlüssig', level: 'C1', pos: 'Adjektiv' },
      { word: 'abandon' },
    ],
  });
  const res = auditRawListOffline(jsonText, {
    language: 'en',
    existingVocab: [],
  });
  assert.equal(res.ok, true);
  assert.equal(res.detectedFormat, 'json');
  assert.equal(res.readyCards.length, 1);
  assert.equal(res.incompleteWords.length, 1);
  assert.equal(res.incompleteWords[0], 'abandon');
});

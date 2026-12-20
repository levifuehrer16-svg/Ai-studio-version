import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OXFORD_CEFR_LEVELS,
  clearPackLoaderCache,
  loadActivePacks,
  loadOxfordLevels,
  resolveRequiredOxfordLevels,
  getLoadedOxfordLevels,
} from '../packs/pack-loader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(V2_DIR, 'data');

function createLocalFileFetch(requestedUrls = []) {
  return async (url) => {
    const clean = String(url).split('?')[0];
    requestedUrls.push(clean);
    const rel = clean.replace(/^\.\//, '');
    const abs = path.join(V2_DIR, rel);
    if (!fs.existsSync(abs)) {
      return { ok: false, status: 404, async json() { return null; } };
    }
    const content = fs.readFileSync(abs, 'utf8');
    return {
      ok: true,
      status: 200,
      async json() {
        return JSON.parse(content);
      },
    };
  };
}

test('Oxford-5000 CEFR Sharding: keine einzige Vokabel verloren, IDs und Felder 100% identisch zu vocab.json', () => {
  const original = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'vocab.json'), 'utf8'));
  const origById = new Map(original.map((w) => [w.id, w]));

  const combined = [];
  const seenIds = new Set();

  for (const lvl of OXFORD_CEFR_LEVELS) {
    const shardPath = path.join(DATA_DIR, `oxford-${lvl.toLowerCase()}.json`);
    assert.ok(fs.existsSync(shardPath), `Shard fehlt: ${shardPath}`);
    const chunk = JSON.parse(fs.readFileSync(shardPath, 'utf8'));
    assert.ok(Array.isArray(chunk) && chunk.length > 0, `Shard ${lvl} darf nicht leer sein`);

    for (const word of chunk) {
      assert.equal(String(word.level).toUpperCase(), lvl, `Falsches Level in Shard ${lvl}: ${word.id}`);
      assert.ok(!seenIds.has(word.id), `Doppelte ID über Shards hinweg: ${word.id}`);
      seenIds.add(word.id);
      assert.deepEqual(word, origById.get(word.id), `Vokabel ${word.id} weicht von vocab.json ab`);
      combined.push(word);
    }
  }

  assert.equal(combined.length, original.length, 'Gesamtanzahl vorher muss exakt nachher entsprechen');
  assert.equal(seenIds.size, origById.size, 'Keine einzige Vokabel-ID darf fehlen');
});

test('oxford-index.json: ordnet alle 4.400 Vokabel-IDs und CEFR-Levels exakt den Teildateien zu', () => {
  const original = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'vocab.json'), 'utf8'));
  const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'oxford-index.json'), 'utf8'));

  assert.equal(index.totalCount, original.length);
  assert.equal(Object.keys(index.idToLevel).length, original.length);

  let sumCounts = 0;
  for (const lvl of OXFORD_CEFR_LEVELS) {
    const meta = index.levels[lvl];
    assert.ok(meta, `Level ${lvl} fehlt in oxford-index.json`);
    assert.equal(meta.file, `./data/oxford-${lvl.toLowerCase()}.json`);
    const shard = JSON.parse(fs.readFileSync(path.join(V2_DIR, meta.file.replace(/^\.\//, '')), 'utf8'));
    assert.equal(meta.count, shard.length);
    sumCounts += meta.count;
  }
  assert.equal(sumCounts, original.length);

  for (const w of original) {
    assert.equal(index.idToLevel[w.id], String(w.level).toUpperCase());
  }
});

test('Lazy-Loading mit oxford-index.json: lädt beim Start nur benötigte Levels inkl. FSRS-6-Wiederholungs-IDs', async () => {
  clearPackLoaderCache();
  const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'oxford-index.json'), 'utf8'));
  const c1SampleId = Object.entries(index.idToLevel).find(([, lvl]) => lvl === 'C1')?.[0];
  const b2SampleId = Object.entries(index.idToLevel).find(([, lvl]) => lvl === 'B2')?.[0];
  assert.ok(c1SampleId && b2SampleId);

  const requested = [];
  const fetchFn = createLocalFileFetch(requested);

  // Start with default A1-B1 plus one C1 FSRS-6 review card -> B2 must NOT be fetched!
  const res = await loadActivePacks({
    activeLanguages: ['en'],
    fetchFn,
    lazyOxford: true,
    requiredWordIds: [c1SampleId],
  });

  assert.deepEqual(res.loadedOxfordLevels, ['A1', 'A2', 'B1', 'C1']);
  assert.ok(requested.includes('./data/oxford-index.json'));
  assert.ok(requested.includes('./data/oxford-c1.json'));
  assert.equal(requested.includes('./data/oxford-b2.json'), false, 'B2 darf beim Start nicht unnötig geladen werden');
  assert.equal(requested.includes('./data/vocab.json'), false, 'Monolithische vocab.json darf im Normalfall nicht geladen werden');
  assert.ok(res.enVocab.some((w) => w.id === c1SampleId), 'FSRS-6 C1-Vokabel muss sofort verfügbar sein');
  assert.equal(res.enVocab.some((w) => w.id === b2SampleId), false);

  // Now lazily load B2 on demand -> only oxford-b2.json should be fetched!
  const beforeCount = requested.length;
  const b2Res = await loadOxfordLevels(['B2'], { fetchFn });
  const newlyFetched = requested.slice(beforeCount);

  assert.deepEqual(newlyFetched, ['./data/oxford-b2.json']);
  assert.deepEqual(getLoadedOxfordLevels(), ['A1', 'A2', 'B1', 'B2', 'C1']);
  assert.equal(b2Res.vocab.length, index.totalCount);
  assert.ok(b2Res.vocab.some((w) => w.id === b2SampleId));
});

test('resolveRequiredOxfordLevels erkennt FSRS-IDs und ALL-Filter exakt', () => {
  const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'oxford-index.json'), 'utf8'));
  const b2Id = Object.entries(index.idToLevel).find(([, lvl]) => lvl === 'B2')?.[0];
  assert.deepEqual(
    resolveRequiredOxfordLevels({ index, wordIds: [b2Id], preferredLevels: [], defaultLevels: [] }),
    ['B2']
  );
  assert.deepEqual(
    resolveRequiredOxfordLevels({ index, wordIds: [], preferredLevels: ['ALL'], defaultLevels: [] }),
    ['A1', 'A2', 'B1', 'B2', 'C1']
  );
});

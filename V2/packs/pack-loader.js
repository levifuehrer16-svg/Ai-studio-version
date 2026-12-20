/**
 * pack-loader.js — Lazy Language Pack & CEFR Shard Loader (Phase 2 + Oxford-5000 Sharding)
 *
 * Lädt Sprachpakete (z. B. Englisch Oxford 5000, Französisch Abitur) ausschließlich dann,
 * wenn die jeweilige Sprache in `activeLanguages` aktiviert ist.
 *
 * Für Englisch (Oxford 5000) werden über `data/oxford-index.json` gezielt nur die
 * benötigten CEFR-Teildateien (`oxford-a1.json` … `oxford-c1.json`) per Lazy-Loading
 * nachgeladen — ohne bestehende Vokabel-IDs, Lernstände oder FSRS-6-Zuordnungen zu verändern.
 */

import { getLanguageMeta, normalizeLangCode } from '../languages/registry.js';

export const OXFORD_CEFR_LEVELS = Object.freeze(['A1', 'A2', 'B1', 'B2', 'C1']);
export const DEFAULT_INITIAL_OXFORD_LEVELS = Object.freeze(['A1', 'A2', 'B1']);

export const DEFAULT_OXFORD_LEVEL_SHARDS = Object.freeze({
  A1: './data/oxford-a1.json',
  A2: './data/oxford-a2.json',
  B1: './data/oxford-b1.json',
  B2: './data/oxford-b2.json',
  C1: './data/oxford-c1.json',
});

export const DEFAULT_PACK_CATALOG = Object.freeze([
  {
    id: 'en-oxford',
    language: 'en',
    title: 'Englisch · Oxford 5000 (A1–C1)',
    description: '4.400 kuratierte Vokabeln mit Themen-Ordnern, Beispielsätzen & Eselsbrücken.',
    wordCount: 4400,
    vocabUrl: './data/vocab.json',
    indexUrl: './data/oxford-index.json',
    levelShards: DEFAULT_OXFORD_LEVEL_SHARDS,
    foldersUrl: './data/folders.json',
    entitlement: null,
    capabilities: ['abitur', 'feed'],
  },
  {
    id: 'fr-abitur',
    language: 'fr',
    title: 'Französisch · Oberstufe & Abitur (A2–C1)',
    description: '283 Oberstufen-Vokabeln + C1-Abitur-Konnektoren & Grammatik-Drills.',
    wordCount: 283,
    vocabUrl: './data/french-vocab.json',
    foldersUrl: null,
    includeAbiturSeeds: true,
    entitlement: null,
    capabilities: ['abitur', 'grammar', 'feed'],
  },
]);

const packDataCache = new Map();
const oxfordShardCache = new Map();
const oxfordShardInFlight = new Map();
let cachedCatalog = null;
let cachedOxfordIndex = null;

function resolveFetch(fetchFn) {
  if (typeof fetchFn === 'function') return fetchFn;
  if (typeof fetch === 'function') return fetch.bind(globalThis);
  return null;
}

function normalizeCefrLevel(level) {
  const up = String(level || '').trim().toUpperCase();
  return OXFORD_CEFR_LEVELS.includes(up) ? up : '';
}

export function clearPackLoaderCache() {
  packDataCache.clear();
  oxfordShardCache.clear();
  oxfordShardInFlight.clear();
  cachedCatalog = null;
  cachedOxfordIndex = null;
}

export function getOxfordIndexSync() {
  return cachedOxfordIndex;
}

export function getLoadedOxfordLevels() {
  return OXFORD_CEFR_LEVELS.filter((lvl) => oxfordShardCache.has(lvl));
}

export function areAllOxfordLevelsLoaded() {
  return OXFORD_CEFR_LEVELS.every((lvl) => oxfordShardCache.has(lvl));
}

function collectCachedOxfordWords() {
  const out = [];
  const seen = new Set();
  for (const lvl of OXFORD_CEFR_LEVELS) {
    const chunk = oxfordShardCache.get(lvl);
    if (!Array.isArray(chunk)) continue;
    for (const item of chunk) {
      if (item?.id && seen.has(item.id)) continue;
      if (item?.id) seen.add(item.id);
      out.push({
        ...item,
        language: normalizeLangCode(item.language || 'en', 'en'),
        packId: item.packId || 'en-oxford',
      });
    }
  }
  return out;
}

export async function loadPackCatalog({ fetchFn = null, cacheBust = '' } = {}) {
  if (Array.isArray(cachedCatalog) && cachedCatalog.length) return cachedCatalog;
  const doFetch = resolveFetch(fetchFn);
  if (!doFetch) {
    cachedCatalog = [...DEFAULT_PACK_CATALOG];
    return cachedCatalog;
  }
  try {
    const suffix = cacheBust ? `?v=${encodeURIComponent(cacheBust)}` : '';
    const res = await doFetch(`./packs/catalog.json${suffix}`);
    if (res && res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.packs) && json.packs.length) {
        cachedCatalog = json.packs;
        return cachedCatalog;
      }
    }
  } catch {
    // fall back to static catalog
  }
  cachedCatalog = [...DEFAULT_PACK_CATALOG];
  return cachedCatalog;
}

export function buildSyntheticLanguageFolder(langCode, customLanguages = []) {
  const norm = normalizeLangCode(langCode, 'en');
  const meta = getLanguageMeta(norm, { customLanguages });
  return {
    id: `f-lang-${norm}`,
    name: `${meta.nameDe} (${meta.shortBadge})`,
    parentId: null,
    icon: '📁',
    language: norm,
    isLanguageRoot: true,
  };
}

async function fetchJsonSafe(doFetch, url, cacheBust) {
  if (!doFetch || !url) return null;
  const sep = url.includes('?') ? '&' : '?';
  const fullUrl = cacheBust ? `${url}${sep}v=${encodeURIComponent(cacheBust)}` : url;
  const res = await doFetch(fullUrl);
  if (!res || !res.ok) {
    throw new Error(`${url} HTTP ${res ? res.status : 0}`);
  }
  return res.json();
}

export async function loadOxfordIndex({
  indexUrl = './data/oxford-index.json',
  fetchFn = null,
  cacheBust = '',
} = {}) {
  if (cachedOxfordIndex && cachedOxfordIndex.levels) return cachedOxfordIndex;
  const doFetch = resolveFetch(fetchFn);
  if (!doFetch || !indexUrl) return null;
  try {
    const data = await fetchJsonSafe(doFetch, indexUrl, cacheBust);
    if (data && typeof data === 'object' && data.levels && typeof data.levels === 'object') {
      cachedOxfordIndex = data;
      return cachedOxfordIndex;
    }
  } catch {
    // caller can fall back to monolithic vocab.json
  }
  return null;
}

/**
 * Determines the exact minimal set of CEFR levels (`A1`..`C1`) required right now,
 * using `oxford-index.json`'s `idToLevel` map so FSRS-6 cards & active loops never miss a word.
 */
export function resolveRequiredOxfordLevels({
  index = null,
  wordIds = [],
  preferredLevels = [],
  defaultLevels = DEFAULT_INITIAL_OXFORD_LEVELS,
} = {}) {
  const needed = new Set();

  if (Array.isArray(defaultLevels)) {
    for (const lvl of defaultLevels) {
      const norm = normalizeCefrLevel(lvl);
      if (norm) needed.add(norm);
    }
  }

  if (Array.isArray(preferredLevels)) {
    for (const lvl of preferredLevels) {
      if (String(lvl || '').toUpperCase() === 'ALL') {
        for (const allLvl of OXFORD_CEFR_LEVELS) needed.add(allLvl);
      } else {
        const norm = normalizeCefrLevel(lvl);
        if (norm) needed.add(norm);
      }
    }
  }

  const idMap = index?.idToLevel && typeof index.idToLevel === 'object' ? index.idToLevel : null;
  if (idMap && Array.isArray(wordIds)) {
    for (const id of wordIds) {
      if (!id) continue;
      const mapped = normalizeCefrLevel(idMap[id]);
      if (mapped) needed.add(mapped);
    }
  }

  return OXFORD_CEFR_LEVELS.filter((lvl) => needed.has(lvl));
}

/**
 * Lazily loads only the requested CEFR shard files that are not yet cached in memory.
 * Returns the full merged array of all currently loaded Oxford words (ordered A1..C1).
 */
export async function loadOxfordLevels(
  levels = OXFORD_CEFR_LEVELS,
  {
    index = null,
    indexUrl = './data/oxford-index.json',
    levelShards = DEFAULT_OXFORD_LEVEL_SHARDS,
    fallbackVocabUrl = './data/vocab.json',
    fetchFn = null,
    cacheBust = '',
  } = {}
) {
  const doFetch = resolveFetch(fetchFn);
  const resolvedIndex = index || cachedOxfordIndex || (await loadOxfordIndex({ indexUrl, fetchFn: doFetch, cacheBust }));

  const targetLevels = Array.isArray(levels)
    ? OXFORD_CEFR_LEVELS.filter((lvl) =>
        levels.some((req) => String(req || '').toUpperCase() === 'ALL' || normalizeCefrLevel(req) === lvl)
      )
    : [...OXFORD_CEFR_LEVELS];

  const missingLevels = targetLevels.filter((lvl) => !oxfordShardCache.has(lvl));
  if (missingLevels.length === 0) {
    return {
      vocab: collectCachedOxfordWords(),
      newlyLoadedLevels: [],
      loadedLevels: getLoadedOxfordLevels(),
      index: resolvedIndex,
      usedFallback: false,
    };
  }

  const newlyLoadedLevels = [];
  let usedFallback = false;

  try {
    await Promise.all(
      missingLevels.map(async (lvl) => {
        if (oxfordShardCache.has(lvl)) return;
        let promise = oxfordShardInFlight.get(lvl);
        if (!promise) {
          const url =
            resolvedIndex?.levels?.[lvl]?.file ||
            levelShards?.[lvl] ||
            DEFAULT_OXFORD_LEVEL_SHARDS[lvl];
          promise = fetchJsonSafe(doFetch, url, cacheBust)
            .then((chunk) => {
              if (!Array.isArray(chunk)) throw new Error(`Invalid shard ${url}`);
              oxfordShardCache.set(lvl, chunk);
              newlyLoadedLevels.push(lvl);
              return chunk;
            })
            .finally(() => {
              oxfordShardInFlight.delete(lvl);
            });
          oxfordShardInFlight.set(lvl, promise);
        }
        await promise;
      })
    );
  } catch {
    // Graceful fallback to monolithic vocab.json if any shard is unreachable
    if (fallbackVocabUrl && doFetch) {
      const full = await fetchJsonSafe(doFetch, fallbackVocabUrl, cacheBust);
      if (Array.isArray(full)) {
        const buckets = Object.fromEntries(OXFORD_CEFR_LEVELS.map((l) => [l, []]));
        for (const item of full) {
          const l = normalizeCefrLevel(item?.level);
          if (l) buckets[l].push(item);
        }
        for (const l of OXFORD_CEFR_LEVELS) {
          if (!oxfordShardCache.has(l)) {
            oxfordShardCache.set(l, buckets[l]);
            newlyLoadedLevels.push(l);
          }
        }
        usedFallback = true;
      }
    }
  }

  return {
    vocab: collectCachedOxfordWords(),
    newlyLoadedLevels,
    loadedLevels: getLoadedOxfordLevels(),
    index: resolvedIndex,
    usedFallback,
  };
}

export async function loadActivePacks({
  activeLanguages = ['en', 'fr'],
  customLanguages = [],
  catalog = null,
  fetchFn = null,
  cacheBust = '',
  lazyOxford = false,
  requiredOxfordLevels = null,
  requiredWordIds = null,
} = {}) {
  const doFetch = resolveFetch(fetchFn);
  const activeSet = new Set(
    (Array.isArray(activeLanguages) ? activeLanguages : ['en', 'fr'])
      .map((c) => normalizeLangCode(c, ''))
      .filter(Boolean)
  );
  if (activeSet.size === 0) activeSet.add('en');

  const resolvedCatalog = Array.isArray(catalog) && catalog.length
    ? catalog
    : await loadPackCatalog({ fetchFn: doFetch, cacheBust });

  const enVocab = [];
  const frVocab = [];
  const extraPackVocab = [];
  const folders = [];
  const loadedPackIds = [];
  let loadedOxfordLevels = getLoadedOxfordLevels();
  let oxfordIndex = cachedOxfordIndex;

  for (const pack of resolvedCatalog) {
    const lang = normalizeLangCode(pack.language, '');
    if (!lang || !activeSet.has(lang)) continue;

    if (pack.id === 'en-oxford' && (pack.indexUrl || pack.levelShards)) {
      let cachedFolders = packDataCache.get(`${pack.id}:folders`);
      const folderPromise = cachedFolders
        ? Promise.resolve(cachedFolders)
        : pack.foldersUrl
          ? fetchJsonSafe(doFetch, pack.foldersUrl, cacheBust).then((f) => {
              const arr = Array.isArray(f) ? f : [];
              packDataCache.set(`${pack.id}:folders`, arr);
              return arr;
            })
          : Promise.resolve([]);

      const useLazy = Boolean(lazyOxford || requiredOxfordLevels || requiredWordIds);
      const indexPromise = loadOxfordIndex({
        indexUrl: pack.indexUrl || './data/oxford-index.json',
        fetchFn: doFetch,
        cacheBust,
      });

      const [folderData, idx] = await Promise.all([folderPromise, indexPromise]);
      oxfordIndex = idx;

      const levelsToLoad = useLazy
        ? resolveRequiredOxfordLevels({
            index: idx,
            wordIds: Array.isArray(requiredWordIds) ? requiredWordIds : [],
            preferredLevels: Array.isArray(requiredOxfordLevels) ? requiredOxfordLevels : [],
            defaultLevels: DEFAULT_INITIAL_OXFORD_LEVELS,
          })
        : [...OXFORD_CEFR_LEVELS];

      const shardRes = await loadOxfordLevels(levelsToLoad, {
        index: idx,
        indexUrl: pack.indexUrl || './data/oxford-index.json',
        levelShards: pack.levelShards || DEFAULT_OXFORD_LEVEL_SHARDS,
        fallbackVocabUrl: pack.vocabUrl || './data/vocab.json',
        fetchFn: doFetch,
        cacheBust,
      });

      loadedPackIds.push(pack.id);
      loadedOxfordLevels = shardRes.loadedLevels;
      if (Array.isArray(folderData) && folderData.length) {
        folders.push(...folderData);
      }
      enVocab.push(...shardRes.vocab);
      continue;
    }

    let cached = packDataCache.get(pack.id);
    if (!cached) {
      const [vocabData, folderData] = await Promise.all([
        pack.vocabUrl ? fetchJsonSafe(doFetch, pack.vocabUrl, cacheBust).catch((err) => {
          if (lang === 'en') throw err;
          return [];
        }) : Promise.resolve([]),
        pack.foldersUrl ? fetchJsonSafe(doFetch, pack.foldersUrl, cacheBust) : Promise.resolve([]),
      ]);
      cached = {
        vocab: Array.isArray(vocabData) ? vocabData : [],
        folders: Array.isArray(folderData) ? folderData : [],
      };
      packDataCache.set(pack.id, cached);
    }

    loadedPackIds.push(pack.id);

    if (Array.isArray(cached.folders) && cached.folders.length) {
      folders.push(...cached.folders);
    }

    const mappedVocab = cached.vocab.map((item) => ({
      ...item,
      language: normalizeLangCode(item.language || lang, lang),
      packId: item.packId || pack.id,
    }));

    if (lang === 'en') {
      enVocab.push(...mappedVocab);
    } else if (lang === 'fr') {
      frVocab.push(...mappedVocab);
    } else {
      extraPackVocab.push(...mappedVocab);
    }
  }

  // Ensure every active language without a dedicated pack folder tree gets a clean root folder
  for (const lang of activeSet) {
    const hasPackFolderTree = resolvedCatalog.some(
      (p) => normalizeLangCode(p.language, '') === lang && Boolean(p.foldersUrl)
    );
    if (!hasPackFolderTree) {
      const synth = buildSyntheticLanguageFolder(lang, customLanguages);
      if (!folders.some((f) => f.id === synth.id)) {
        folders.push(synth);
      }
    }
  }

  return {
    activeLanguages: Array.from(activeSet),
    loadedPackIds,
    enVocab,
    frVocab,
    extraPackVocab,
    folders,
    hasEnPack: activeSet.has('en'),
    hasFrPack: activeSet.has('fr'),
    loadedOxfordLevels,
    oxfordIndex,
  };
}

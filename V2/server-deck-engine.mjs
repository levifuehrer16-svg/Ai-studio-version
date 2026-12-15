/**
 * server-deck-engine.mjs — Multi-Provider Modell-Router, Starter-Deck-Generator & Listen-Prüfer (Etappe 1)
 *
 * Verantwortlichkeiten:
 *  - Vollständig über .env konfigurierbarer Modell-Katalog (Google Gemini + optional OpenRouter & DeepSeek)
 *  - Pre-Flight-Router: schätzt Aufgaben-Umfang & Struktur ein und empfiehlt das beste verfügbare Modell
 *  - Deterministischer Multi-Format-Parser & Schema-Validator (JSON, NDJSON, CSV, TSV, "Wort - Übersetzung", reine Wortlisten)
 *  - Serverseitiger Sofort-Starter-Deck-Generator & KI-Format-Korrektor (mit automatischer Fallback-Kette)
 *
 * Sicherheits-Invarianten:
 *  - Alle Provider-Keys stammen ausschließlich aus Server-Umgebungsvariablen (niemals im Browser, niemals in Antworten)
 *  - Feste Payload-/Zeilen-Limits und strikte Schema-Normalisierung für jede erzeugte/reparierte Karte
 */

import { GoogleGenAI } from '@google/genai';

const USER_AGENT_HEADERS = { 'User-Agent': 'aistudio-build' };

export const INSTANT_MAX_CARDS = 60;
export const BATCH_CHUNK_SIZE = 35;
export const MAX_RAW_TEXT_BYTES = 2_500_000;
export const MAX_PARSED_ITEMS = 5500;

const VALID_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

const POS_ALIASES = new Map([
  ['verb', 'Verb'],
  ['v', 'Verb'],
  ['verbe', 'Verb'],
  ['nomen', 'Nomen'],
  ['noun', 'Nomen'],
  ['substantiv', 'Nomen'],
  ['nom', 'Nomen'],
  ['n', 'Nomen'],
  ['adjektiv', 'Adjektiv'],
  ['adjective', 'Adjektiv'],
  ['adjectif', 'Adjektiv'],
  ['adj', 'Adjektiv'],
  ['adverb', 'Adverb'],
  ['adverbe', 'Adverb'],
  ['adv', 'Adverb'],
  ['konnektor', 'Konnektor'],
  ['connector', 'Konnektor'],
  ['conjunction', 'Konnektor'],
  ['konjunktion', 'Konnektor'],
  ['phrase', 'Phrase'],
  ['ausdruck', 'Phrase'],
  ['idiom', 'Phrase'],
  ['expression', 'Phrase'],
  ['präposition', 'Präposition'],
  ['preposition', 'Präposition'],
]);

const HEADER_FIELD_MAP = new Map([
  ['word', 'word'],
  ['wort', 'word'],
  ['vokabel', 'word'],
  ['term', 'word'],
  ['begriff', 'word'],
  ['headword', 'word'],
  ['lemma', 'word'],
  ['front', 'word'],
  ['vorderseite', 'word'],
  ['english', 'word'],
  ['englisch', 'word'],
  ['french', 'word'],
  ['französisch', 'word'],
  ['franzoesisch', 'word'],
  ['zielsprache', 'word'],

  ['translation', 'translation'],
  ['übersetzung', 'translation'],
  ['uebersetzung', 'translation'],
  ['definition', 'translation'],
  ['bedeutung', 'translation'],
  ['deutsch', 'translation'],
  ['german', 'translation'],
  ['back', 'translation'],
  ['rückseite', 'translation'],

  ['example', 'example'],
  ['beispiel', 'example'],
  ['beispielsatz', 'example'],
  ['sentence', 'example'],
  ['context', 'example'],

  ['exampletranslation', 'exampleTranslation'],
  ['example_translation', 'exampleTranslation'],
  ['beispielübersetzung', 'exampleTranslation'],
  ['beispieluebersetzung', 'exampleTranslation'],

  ['level', 'level'],
  ['niveau', 'level'],
  ['cefr', 'level'],
  ['stufe', 'level'],

  ['pos', 'pos'],
  ['wortart', 'pos'],
  ['part of speech', 'pos'],
  ['part_of_speech', 'pos'],
  ['type', 'pos'],

  ['phonetic', 'phonetic'],
  ['ipa', 'phonetic'],
  ['reading', 'phonetic'],
  ['lautschrift', 'phonetic'],
  ['aussprache', 'phonetic'],

  ['mnemonic', 'mnemonic'],
  ['eselsbrücke', 'mnemonic'],
  ['eselsbruecke', 'mnemonic'],
  ['merkhilfe', 'mnemonic'],
  ['note', 'mnemonic'],

  ['synonyms', 'synonyms'],
  ['synonyme', 'synonyms'],

  ['language', 'language'],
  ['sprache', 'language'],
  ['lang', 'language'],
]);

function readCleanEnv(envObj, name, fallback = '') {
  const val = String((envObj && envObj[name]) ?? '').trim();
  if (!val || val === 'MY_GEMINI_API_KEY' || val === 'MY_APP_URL') return fallback;
  return val;
}

function parseModelList(csv, defaults = []) {
  const raw = String(csv || '').trim();
  const list = raw
    ? raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z0-9._:/-]{2,120}$/.test(s))
    : [...defaults];
  return Array.from(new Set(list));
}

function resolveAllowedHttpsUrl(rawUrl, fallbackUrl) {
  const candidate = String(rawUrl || '').trim();
  if (!candidate) return fallbackUrl;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:') {
      return candidate.replace(/\/+$/, '');
    }
  } catch {
    // ignore invalid URL
  }
  return fallbackUrl;
}

/**
 * Builds the active server-side provider & model catalog solely from environment variables.
 * No model ID is permanently locked in code — every ID can be overridden via .env.
 */
export function buildProviderCatalog(envObj = process.env) {
  const geminiKey = readCleanEnv(envObj, 'GEMINI_API_KEY');
  const openRouterKey = readCleanEnv(envObj, 'OPENROUTER_API_KEY');
  const deepSeekKey = readCleanEnv(envObj, 'DEEPSEEK_API_KEY');

  const geminiPrimary = readCleanEnv(envObj, 'GEMINI_PRIMARY_MODEL', 'gemini-4-hydrogen');
  const geminiBatch = readCleanEnv(envObj, 'GEMINI_BATCH_MODEL', 'gemini-3.5-flash-lite');
  const geminiFallbacks = parseModelList(
    readCleanEnv(envObj, 'GEMINI_FALLBACK_MODELS'),
    [geminiPrimary, geminiBatch, 'gemini-2.5-flash', 'gemini-2.5-flash-lite']
  );

  const openRouterModels = parseModelList(readCleanEnv(envObj, 'OPENROUTER_MODELS'), [
    'google/gemini-2.5-flash',
    'deepseek/deepseek-chat-v3-0324',
    'anthropic/claude-3.5-haiku',
  ]);
  const deepSeekModels = parseModelList(readCleanEnv(envObj, 'DEEPSEEK_MODELS'), [
    'deepseek-chat',
    'deepseek-reasoner',
  ]);

  const models = [];
  const seen = new Set();

  const pushModel = (entry) => {
    const key = `${entry.provider}::${entry.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    models.push(entry);
  };

  // Gemini models (configured via GEMINI_PRIMARY_MODEL, GEMINI_BATCH_MODEL, GEMINI_FALLBACK_MODELS)
  pushModel({
    id: geminiPrimary,
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    label: `${geminiPrimary} (Qualität & Struktur)`,
    tier: 'quality',
    available: Boolean(geminiKey),
    isDefaultPrimary: true,
    isDefaultBatch: geminiPrimary === geminiBatch,
    notes: 'Ideal für Starter-Decks, Grammatik-Treue und präzise Beispielsätze.',
  });

  if (geminiBatch !== geminiPrimary) {
    pushModel({
      id: geminiBatch,
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      label: `${geminiBatch} (Schnell & Großlisten)`,
      tier: 'batch',
      available: Boolean(geminiKey),
      isDefaultPrimary: false,
      isDefaultBatch: true,
      notes: 'Optimiert für lange Listen (z. B. Oxford 5000) in schnellen Paketen.',
    });
  }

  for (const fb of geminiFallbacks) {
    if (fb === geminiPrimary || fb === geminiBatch) continue;
    pushModel({
      id: fb,
      provider: 'gemini',
      providerLabel: 'Google Gemini',
      label: `${fb} (Fallback)`,
      tier: fb.includes('lite') ? 'batch' : 'general',
      available: Boolean(geminiKey),
      isDefaultPrimary: false,
      isDefaultBatch: false,
      notes: 'Konfigurierbares Reserve-Modell aus GEMINI_FALLBACK_MODELS.',
    });
  }

  // Optional DeepSeek models (active as soon as DEEPSEEK_API_KEY is set on the server)
  for (const dsId of deepSeekModels) {
    const isReasoner = dsId.toLowerCase().includes('reason');
    pushModel({
      id: dsId,
      provider: 'deepseek',
      providerLabel: 'DeepSeek',
      label: `${dsId} (${isReasoner ? 'Präzision' : 'Günstige Masse'})`,
      tier: isReasoner ? 'quality' : 'batch',
      available: Boolean(deepSeekKey),
      isDefaultPrimary: false,
      isDefaultBatch: false,
      notes: deepSeekKey
        ? 'Über Server-Umgebung DEEPSEEK_API_KEY aktiv.'
        : 'Auf dem Server per DEEPSEEK_API_KEY in .env freischaltbar.',
    });
  }

  // Optional OpenRouter models (active as soon as OPENROUTER_API_KEY is set on the server)
  for (const orId of openRouterModels) {
    pushModel({
      id: orId,
      provider: 'openrouter',
      providerLabel: 'OpenRouter',
      label: `${orId} (OpenRouter)`,
      tier: orId.includes('flash') || orId.includes('mini') || orId.includes('haiku') ? 'batch' : 'external',
      available: Boolean(openRouterKey),
      isDefaultPrimary: false,
      isDefaultBatch: false,
      notes: openRouterKey
        ? 'Über Server-Umgebung OPENROUTER_API_KEY aktiv.'
        : 'Auf dem Server per OPENROUTER_API_KEY in .env freischaltbar.',
    });
  }

  return {
    providers: {
      gemini: {
        configured: Boolean(geminiKey),
        label: 'Google Gemini',
        envVar: 'GEMINI_API_KEY',
      },
      deepseek: {
        configured: Boolean(deepSeekKey),
        label: 'DeepSeek',
        envVar: 'DEEPSEEK_API_KEY',
      },
      openrouter: {
        configured: Boolean(openRouterKey),
        label: 'OpenRouter',
        envVar: 'OPENROUTER_API_KEY',
      },
    },
    models,
    anyConfigured: Boolean(geminiKey || openRouterKey || deepSeekKey),
    limits: {
      instantMaxCards: INSTANT_MAX_CARDS,
      batchChunkSize: BATCH_CHUNK_SIZE,
      maxParsedItems: MAX_PARSED_ITEMS,
    },
  };
}

export function normalizeLangCodeServer(raw, fallback = 'en') {
  const clean = String(raw || fallback)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 12);
  return clean || fallback;
}

export function normalizeWordKey(word) {
  return String(word || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeLevel(rawLevel, fallback = 'B1') {
  const clean = String(rawLevel || '').trim().toUpperCase();
  if (VALID_LEVELS.has(clean)) return clean;
  const match = clean.match(/\b(A1|A2|B1|B2|C1|C2)\b/);
  if (match && VALID_LEVELS.has(match[1])) return match[1];
  const fb = String(fallback || 'B1').trim().toUpperCase();
  return VALID_LEVELS.has(fb) ? fb : 'B1';
}

export function normalizePos(rawPos, fallback = 'Nomen') {
  const clean = String(rawPos || '').trim().toLowerCase();
  if (!clean) return fallback || 'Nomen';
  if (POS_ALIASES.has(clean)) return POS_ALIASES.get(clean);
  const firstToken = clean.split(/[\/,\s]+/)[0];
  if (POS_ALIASES.has(firstToken)) return POS_ALIASES.get(firstToken);
  return String(rawPos).trim().slice(0, 28) || fallback || 'Nomen';
}

function stripBomAndNormalizeNewlines(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function countOutsideQuotes(line, char) {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === char) {
      count++;
    }
  }
  return count;
}

function detectDelimiter(text) {
  const sampleLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'))
    .slice(0, 30);

  if (sampleLines.length === 0) return 'bare';

  const scoreChar = (ch) => {
    let lines = 0;
    for (const line of sampleLines) {
      if (countOutsideQuotes(line, ch) > 0) lines++;
    }
    return lines;
  };

  const tabLines = scoreChar('\t');
  const semiLines = scoreChar(';');
  const commaLines = scoreChar(',');
  const dashLines = sampleLines.filter((l) => /\s[-–—:]\s/.test(l)).length;
  const threshold = Math.max(1, Math.ceil(sampleLines.length * 0.45));

  if (tabLines >= threshold) return '\t';
  if (semiLines >= threshold && semiLines >= commaLines) return ';';
  if (commaLines >= threshold) return ',';
  if (dashLines >= threshold) return 'dash';

  const best = [
    { d: '\t', hits: tabLines },
    { d: ';', hits: semiLines },
    { d: ',', hits: commaLines },
    { d: 'dash', hits: dashLines },
  ].sort((a, b) => b.hits - a.hits)[0];

  return best.hits > 0 ? best.d : 'bare';
}

function parseDelimitedLines(text, delimiter) {
  if (delimiter === 'bare') {
    return text
      .split('\n')
      .map((line, idx) => ({ rowNumber: idx + 1, cells: [line.trim()] }))
      .filter((r) => r.cells[0].length > 0 && !r.cells[0].startsWith('#'));
  }

  if (delimiter === 'dash') {
    const rows = [];
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      const m = line.match(/^(.*?)\s+[-–—:]\s+(.*)$/);
      if (m) {
        rows.push({ rowNumber: i + 1, cells: [m[1].trim(), m[2].trim()] });
      } else {
        rows.push({ rowNumber: i + 1, cells: [line] });
      }
    }
    return rows;
  }

  const rows = [];
  let cells = [];
  let val = '';
  let inQuotes = false;
  let lineNum = 1;
  let rowStart = 1;

  const pushRow = () => {
    cells.push(val);
    if (cells.some((c) => c.trim().length > 0)) {
      const first = cells[0].trim();
      if (!first.startsWith('#')) {
        rows.push({ rowNumber: rowStart, cells: cells.map((c) => c.trim()) });
      }
    }
    cells = [];
    val = '';
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          val += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') lineNum++;
        val += ch;
      }
      continue;
    }
    if (ch === '"' && val.length === 0) {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      cells.push(val);
      val = '';
      continue;
    }
    if (ch === '\n') {
      pushRow();
      lineNum++;
      rowStart = lineNum;
      continue;
    }
    val += ch;
  }
  if (val.length > 0 || cells.length > 0) pushRow();
  return rows;
}

function detectHeaderMap(cells = []) {
  if (!Array.isArray(cells) || cells.length < 2) return null;
  const map = {};
  let hits = 0;
  cells.forEach((cell, idx) => {
    const key = String(cell || '')
      .trim()
      .toLowerCase()
      .replace(/^["']|["']$/g, '');
    const field = HEADER_FIELD_MAP.get(key);
    if (field && map[field] === undefined) {
      map[field] = idx;
      hits++;
    }
  });
  return map.word !== undefined && hits >= 2 ? map : null;
}

function normalizeSynonyms(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, 6);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[,;|]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
  }
  return [];
}

/**
 * Canonicalizes a single card object into strict Vocabeln V2 schema.
 */
export function sanitizeVocabCard(rawCard, options = {}) {
  const {
    language = 'en',
    defaultLevel = 'B1',
    defaultPos = 'Nomen',
    folderId = '',
    idPrefix = 'deck',
    index = 0,
    now = Date.now(),
  } = options;

  const lang = normalizeLangCodeServer(rawCard?.language || language, language);
  const word = String(rawCard?.word || rawCard?.term || rawCard?.headword || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  const translation = String(rawCard?.translation || rawCard?.definition || rawCard?.deutsch || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);

  const card = {
    id:
      typeof rawCard?.id === 'string' && /^[A-Za-z0-9._-]{3,80}$/.test(rawCard.id.trim())
        ? rawCard.id.trim()
        : `${idPrefix}-${lang}-${now}-${index}`,
    language: lang,
    word,
    phonetic: String(rawCard?.phonetic || rawCard?.ipa || rawCard?.reading || '')
      .trim()
      .slice(0, 90),
    pos: normalizePos(rawCard?.pos || rawCard?.partOfSpeech, defaultPos),
    level: normalizeLevel(rawCard?.level || rawCard?.cefr, defaultLevel),
    translation,
    example: String(rawCard?.example || rawCard?.sentence || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 320),
    exampleTranslation: String(rawCard?.exampleTranslation || rawCard?.example_translation || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 320),
    mnemonic: String(rawCard?.mnemonic || rawCard?.note || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260),
    synonyms: normalizeSynonyms(rawCard?.synonyms),
    imagePrompt: String(rawCard?.imagePrompt || '').trim().slice(0, 220),
    userAdded: true,
  };
  const resolvedFolder = String(rawCard?.folderId || folderId || '').trim().slice(0, 80);
  if (resolvedFolder) {
    card.folderId = resolvedFolder;
  }
  return card;
}

/**
 * Parses and validates raw vocabulary input (JSON array, { cards }, NDJSON, CSV, TSV,
 * "word - translation", or bare-word lists like Oxford 5000).
 */
export function parseAndAuditRawList(rawInput, options = {}) {
  const {
    language = 'en',
    defaultLevel = 'B1',
    defaultPos = 'Nomen',
    folderId = '',
    existingWords = [],
    maxItems = MAX_PARSED_ITEMS,
    now = Date.now(),
  } = options;

  const baseLang = normalizeLangCodeServer(language, 'en');
  const existingSet = new Set();
  for (const w of Array.isArray(existingWords) ? existingWords : []) {
    if (typeof w === 'string' && w.trim()) {
      existingSet.add(`${baseLang}::${normalizeWordKey(w)}`);
    } else if (w && typeof w === 'object' && w.word) {
      const l = normalizeLangCodeServer(w.language || baseLang, baseLang);
      existingSet.add(`${l}::${normalizeWordKey(w.word)}`);
    }
  }

  let detectedFormat = 'unknown';
  let rawEntries = [];

  if (Array.isArray(rawInput)) {
    detectedFormat = 'json';
    rawEntries = rawInput.map((obj, idx) => ({ rowNumber: idx + 1, obj }));
  } else {
    const text = stripBomAndNormalizeNewlines(String(rawInput || ''));
    if (Buffer.byteLength(text, 'utf8') > MAX_RAW_TEXT_BYTES) {
      return {
        ok: false,
        error: `Eingabe ist zu groß (max. ${Math.round(MAX_RAW_TEXT_BYTES / 1000)} KB pro Analyse).`,
        detectedFormat: 'oversized',
        totalRows: 0,
        truncated: false,
        validCards: [],
        incompleteItems: [],
        duplicates: [],
        invalidRows: [],
      };
    }

    const trimmed = text.trim();
    if (!trimmed) {
      return {
        ok: true,
        error: null,
        detectedFormat: 'empty',
        totalRows: 0,
        truncated: false,
        validCards: [],
        incompleteItems: [],
        duplicates: [],
        invalidRows: [],
      };
    }

    // 1) Try JSON array or { cards/vocab/items }
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const arr = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.cards)
            ? parsed.cards
            : Array.isArray(parsed?.vocab)
              ? parsed.vocab
              : Array.isArray(parsed?.items)
                ? parsed.items
                : null;
        if (arr) {
          detectedFormat = 'json';
          rawEntries = arr.map((item, idx) => ({
            rowNumber: idx + 1,
            obj: typeof item === 'string' ? { word: item } : item,
          }));
        }
      } catch {
        // Might be NDJSON (one JSON object per line)
        const lines = trimmed
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        let ndjsonOk = lines.length > 0;
        const ndItems = [];
        for (let i = 0; i < lines.length; i++) {
          if (!lines[i].startsWith('{')) {
            ndjsonOk = false;
            break;
          }
          try {
            ndItems.push({ rowNumber: i + 1, obj: JSON.parse(lines[i]) });
          } catch {
            ndjsonOk = false;
            break;
          }
        }
        if (ndjsonOk && ndItems.length > 0) {
          detectedFormat = 'ndjson';
          rawEntries = ndItems;
        }
      }
    }

    // 2) Fallback: Delimited text (TSV / CSV / Semicolon / Dash / Bare word list)
    if (rawEntries.length === 0) {
      const delim = detectDelimiter(trimmed);
      detectedFormat =
        delim === '\t'
          ? 'tsv'
          : delim === ';'
            ? 'csv_semicolon'
            : delim === ','
              ? 'csv_comma'
              : delim === 'dash'
                ? 'dash_pairs'
                : 'bare_words';

      const rows = parseDelimitedLines(trimmed, delim);
      const headerMap = rows.length > 0 ? detectHeaderMap(rows[0].cells) : null;
      const dataRows = headerMap ? rows.slice(1) : rows;

      rawEntries = dataRows.map((row) => {
        const c = row.cells;
        if (headerMap) {
          return {
            rowNumber: row.rowNumber,
            obj: {
              word: c[headerMap.word] || '',
              translation: headerMap.translation !== undefined ? c[headerMap.translation] || '' : '',
              example: headerMap.example !== undefined ? c[headerMap.example] || '' : '',
              exampleTranslation:
                headerMap.exampleTranslation !== undefined ? c[headerMap.exampleTranslation] || '' : '',
              level: headerMap.level !== undefined ? c[headerMap.level] || '' : '',
              pos: headerMap.pos !== undefined ? c[headerMap.pos] || '' : '',
              phonetic: headerMap.phonetic !== undefined ? c[headerMap.phonetic] || '' : '',
              mnemonic: headerMap.mnemonic !== undefined ? c[headerMap.mnemonic] || '' : '',
              synonyms: headerMap.synonyms !== undefined ? c[headerMap.synonyms] || '' : '',
              language: headerMap.language !== undefined ? c[headerMap.language] || '' : '',
            },
          };
        }
        // Bare list or positional columns: word, translation, example, level/mnemonic
        // Also support Oxford-style lines like "abandon v. B2"
        if (c.length === 1) {
          const line = c[0];
          const oxfordMatch = line.match(
            /^(.+?)\s+(?:(n\.|v\.|adj\.|adv\.|prep\.|conj\.|pron\.|det\.|num\.)\s+)?(A1|A2|B1|B2|C1|C2)\b/i
          );
          if (oxfordMatch) {
            return {
              rowNumber: row.rowNumber,
              obj: {
                word: oxfordMatch[1].trim(),
                pos: oxfordMatch[2] ? oxfordMatch[2].replace('.', '') : '',
                level: oxfordMatch[3].toUpperCase(),
              },
            };
          }
          return { rowNumber: row.rowNumber, obj: { word: line } };
        }
        return {
          rowNumber: row.rowNumber,
          obj: {
            word: c[0] || '',
            translation: c[1] || '',
            example: c[2] || '',
            level: VALID_LEVELS.has(String(c[3] || '').trim().toUpperCase()) ? c[3] : '',
            mnemonic: VALID_LEVELS.has(String(c[3] || '').trim().toUpperCase()) ? c[4] || '' : c[3] || '',
          },
        };
      });
    }
  }

  const totalRows = rawEntries.length;
  const truncated = totalRows > maxItems;
  const working = truncated ? rawEntries.slice(0, maxItems) : rawEntries;

  const batchSeen = new Set();
  const validCards = [];
  const incompleteItems = [];
  const duplicates = [];
  const invalidRows = [];

  for (let i = 0; i < working.length; i++) {
    const entry = working[i];
    if (!entry?.obj || typeof entry.obj !== 'object') {
      invalidRows.push({ rowNumber: entry?.rowNumber || i + 1, reason: 'Ungültiges Zeilenformat' });
      continue;
    }

    const card = sanitizeVocabCard(entry.obj, {
      language: baseLang,
      defaultLevel,
      defaultPos,
      folderId,
      idPrefix: 'wrk',
      index: i,
      now,
    });

    if (!card.word) {
      invalidRows.push({ rowNumber: entry.rowNumber, reason: 'Wort fehlt' });
      continue;
    }

    const dedupKey = `${card.language}::${normalizeWordKey(card.word)}`;
    if (existingSet.has(dedupKey)) {
      duplicates.push({
        rowNumber: entry.rowNumber,
        word: card.word,
        translation: card.translation,
        language: card.language,
        reason: 'existing',
      });
      continue;
    }
    if (batchSeen.has(dedupKey)) {
      duplicates.push({
        rowNumber: entry.rowNumber,
        word: card.word,
        translation: card.translation,
        language: card.language,
        reason: 'in_file',
      });
      continue;
    }
    batchSeen.add(dedupKey);

    const missingFields = [];
    if (!card.translation) missingFields.push('translation');
    if (!card.example) missingFields.push('example');
    if (!card.phonetic) missingFields.push('phonetic');

    if (!card.translation) {
      incompleteItems.push({
        rowNumber: entry.rowNumber,
        card,
        missingFields,
      });
    } else {
      validCards.push({
        ...card,
        _missingOptional: missingFields,
      });
    }
  }

  const enrichableCount =
    incompleteItems.length + validCards.filter((c) => c._missingOptional.length > 0).length;

  return {
    ok: true,
    error: null,
    detectedFormat,
    totalRows,
    truncated,
    validCards: validCards.map(({ _missingOptional, ...clean }) => clean),
    incompleteItems,
    duplicates,
    invalidRows,
    stats: {
      totalRows,
      readyCount: validCards.length,
      incompleteCount: incompleteItems.length,
      enrichableCount,
      duplicateCount: duplicates.length,
      invalidCount: invalidRows.length,
    },
  };
}

/**
 * Recommends the optimal configured provider & model based on task mode, size, and complexity.
 */
export function recommendModelForTask(payload = {}, envObj = process.env) {
  const catalog = buildProviderCatalog(envObj);
  const mode = payload?.mode === 'validate_repair' ? 'validate_repair' : 'generate';
  const itemCount = Math.max(
    1,
    Math.min(MAX_PARSED_ITEMS, Number(payload?.itemCount) || (mode === 'generate' ? 30 : 20))
  );
  const enrichExamples = payload?.enrichExamples !== false;
  const incompleteRatio = Math.max(0, Math.min(1, Number(payload?.incompleteRatio) || 0));
  const language = normalizeLangCodeServer(payload?.language || 'en', 'en');

  const available = catalog.models.filter((m) => m.available);
  const isLargeBatch = itemCount > INSTANT_MAX_CARDS;
  const estimatedBatches = Math.max(1, Math.ceil(itemCount / BATCH_CHUNK_SIZE));
  const executionMode = isLargeBatch ? 'batch_recommended' : 'instant';

  const pickByTier = (preferredTiers) => {
    for (const tier of preferredTiers) {
      const hit = available.find((m) => m.tier === tier);
      if (hit) return hit;
    }
    return available[0] || catalog.models[0];
  };

  let recommended;
  let reason;

  if (!catalog.anyConfigured) {
    recommended = catalog.models[0];
    reason =
      'Kein KI-Provider-Schlüssel auf dem Server aktiv — lokale Listenprüfung & direkter Import funktionieren trotzdem 100 % offline.';
  } else if (isLargeBatch) {
    recommended = pickByTier(['batch', 'general', 'quality', 'external']);
    reason = `Großliste (${itemCount} Einträge → ca. ${estimatedBatches} Pakete à ${BATCH_CHUNK_SIZE} Wörter): Schnelles Batch-Modell empfohlen, um Durchsatz und Kosten stabil zu halten.`;
  } else if (mode === 'validate_repair' && incompleteRatio < 0.25 && !enrichExamples) {
    recommended = pickByTier(['batch', 'quality', 'general', 'external']);
    reason = `Geringer Reparaturbedarf (${itemCount} Einträge): Schnelles Modell genügt für die saubere Format-Korrektur.`;
  } else {
    recommended = pickByTier(['quality', 'general', 'batch', 'external']);
    reason =
      mode === 'generate'
        ? `Starter-Deck-Generierung (${itemCount} Karten, ${language.toUpperCase()}): Qualitäts-Modell empfohlen für präzise Übersetzungen, Lautschrift und idiomatische Beispielsätze.`
        : `Listen-Reparatur & Anreicherung (${itemCount} Einträge): Qualitäts-Modell empfohlen für verlässliche Ergänzung fehlender Felder und Beispielsätze.`;
  }

  return {
    ok: true,
    mode,
    language,
    itemCount,
    executionMode,
    estimatedBatches,
    recommendedProvider: recommended?.provider || 'gemini',
    recommendedModel: recommended?.id || '',
    reason,
    anyConfigured: catalog.anyConfigured,
    providers: catalog.providers,
    availableModels: catalog.models.map((m) => ({
      ...m,
      recommended: Boolean(recommended && m.provider === recommended.provider && m.id === recommended.id),
    })),
  };
}

function stripJsonCodeFences(rawText) {
  const s = String(rawText || '').trim();
  const fenced = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const firstBracket = s.indexOf('[');
  const firstBrace = s.indexOf('{');
  let start = -1;
  if (firstBracket >= 0 && firstBrace >= 0) start = Math.min(firstBracket, firstBrace);
  else start = Math.max(firstBracket, firstBrace);
  if (start > 0) return s.slice(start).trim();
  return s;
}

function parseJsonCardsFromModelText(rawText) {
  const cleaned = stripJsonCodeFences(rawText);
  const parsed = JSON.parse(cleaned);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.cards)) return parsed.cards;
  if (Array.isArray(parsed?.items)) return parsed.items;
  if (Array.isArray(parsed?.vocab)) return parsed.vocab;
  throw new Error('Modell-Antwort enthielt kein gültiges Karten-Array.');
}

async function callGeminiJson({ model, systemPrompt, userPrompt, envObj = process.env }) {
  const apiKey = readCleanEnv(envObj, 'GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY ist auf dem Server nicht konfiguriert.');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: USER_AGENT_HEADERS },
  });

  const config = {
    systemInstruction: systemPrompt,
    responseMimeType: 'application/json',
  };
  if (!String(model || '').toLowerCase().startsWith('gemini-4')) {
    config.temperature = 0.45;
  }

  const response = await ai.models.generateContent({
    model,
    contents: userPrompt,
    config,
  });

  const text = String(response?.text || '').trim();
  if (!text) throw new Error(`Leere Antwort von Gemini (${model}).`);
  return { text, provider: 'gemini', model };
}

async function callOpenAiCompatibleJson({
  provider,
  baseUrl,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  extraHeaders = {},
}) {
  if (!apiKey) throw new Error(`${provider} API-Key ist auf dem Server nicht konfiguriert.`);
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    const errText = (await res.text().catch(() => '')).slice(0, 240);
    throw new Error(`${provider} HTTP ${res.status}: ${errText || 'Upstream-Fehler'}`);
  }
  const data = await res.json();
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error(`Leere Antwort von ${provider} (${model}).`);
  return { text, provider, model };
}

/**
 * Executes a structured JSON prompt on the chosen provider/model with automatic fallback
 * across configured models if a requested model returns 404/429/503.
 */
export async function invokeStructuredDeckLlm({
  provider = 'gemini',
  model = '',
  systemPrompt,
  userPrompt,
  envObj = process.env,
}) {
  const catalog = buildProviderCatalog(envObj);
  const candidates = [];

  if (provider && model) {
    const exact = catalog.models.find((m) => m.provider === provider && m.id === model && m.available);
    if (exact) candidates.push(exact);
  }
  // Add same-provider available fallbacks first, then other configured providers
  for (const m of catalog.models) {
    if (!m.available) continue;
    if (m.provider === provider && !candidates.some((c) => c.provider === m.provider && c.id === m.id)) {
      candidates.push(m);
    }
  }
  for (const m of catalog.models) {
    if (!m.available) continue;
    if (!candidates.some((c) => c.provider === m.provider && c.id === m.id)) {
      candidates.push(m);
    }
  }

  if (candidates.length === 0) {
    throw new Error('Kein konfigurierter KI-Provider am Server verfügbar.');
  }

  const errors = [];
  for (const cand of candidates) {
    try {
      if (cand.provider === 'gemini') {
        return await callGeminiJson({ model: cand.id, systemPrompt, userPrompt, envObj });
      }
      if (cand.provider === 'deepseek') {
        const baseUrl = resolveAllowedHttpsUrl(
          readCleanEnv(envObj, 'DEEPSEEK_BASE_URL'),
          'https://api.deepseek.com/v1'
        );
        return await callOpenAiCompatibleJson({
          provider: 'deepseek',
          baseUrl,
          apiKey: readCleanEnv(envObj, 'DEEPSEEK_API_KEY'),
          model: cand.id,
          systemPrompt,
          userPrompt,
        });
      }
      if (cand.provider === 'openrouter') {
        const baseUrl = resolveAllowedHttpsUrl(
          readCleanEnv(envObj, 'OPENROUTER_BASE_URL'),
          'https://openrouter.ai/api/v1'
        );
        return await callOpenAiCompatibleJson({
          provider: 'openrouter',
          baseUrl,
          apiKey: readCleanEnv(envObj, 'OPENROUTER_API_KEY'),
          model: cand.id,
          systemPrompt,
          userPrompt,
          extraHeaders: {
            'HTTP-Referer': readCleanEnv(envObj, 'APP_URL', 'https://vocabeln.local'),
            'X-Title': 'Vocabeln V2 Deck-Werkstatt',
          },
        });
      }
    } catch (err) {
      errors.push(`${cand.provider}/${cand.id}: ${err?.message || 'Fehler'}`);
    }
  }

  throw new Error(`Alle konfigurierten KI-Modelle fehlgeschlagen (${errors.join(' | ')})`);
}

const DECK_SYSTEM_PROMPT = `Du bist ein präziser Lexikograf und Sprachdidaktiker für deutschsprachige Lernende.
Antworte AUSSCHLIESSLICH mit gültigem JSON im Format {"cards": [...]}.
Jede Karte im Array "cards" MUSS exakt diese Felder besitzen:
- "word": Vokabel in der Zielsprache (bei Nomen mit Artikel, falls sprachüblich, z. B. "la maison", "el tiempo")
- "translation": präzise deutsche Übersetzung
- "phonetic": IPA-Lautschrift oder Umschrift/Lesung (z. B. Pinyin/Romaji/IPA)
- "pos": eine von "Verb", "Nomen", "Adjektiv", "Adverb", "Konnektor", "Phrase", "Präposition"
- "level": CEFR-Niveau "A1", "A2", "B1", "B2", "C1" oder "C2"
- "example": natürlicher, idiomatischer Beispielsatz in der Zielsprache
- "exampleTranslation": natürliche deutsche Übersetzung des Beispielsatzes
- "mnemonic": knappe, einprägsame deutsche Merkhilfe (max. 1 Satz)
- "synonyms": Array aus 0–3 sinnvollen Synonymen in der Zielsprache`;

/**
 * Generates a fresh starter deck on the server and normalizes/deduplicates every card.
 */
export async function generateStarterDeck(payload = {}, options = {}) {
  const envObj = options.envObj || process.env;
  const llmInvoke = options.invokeLlm || invokeStructuredDeckLlm;

  const language = normalizeLangCodeServer(payload?.language || 'en', 'en');
  const languageName = String(payload?.languageName || language.toUpperCase()).trim().slice(0, 60);
  const level = normalizeLevel(payload?.level || 'B1', 'B1');
  const count = Math.max(5, Math.min(INSTANT_MAX_CARDS, Number(payload?.count) || 25));
  const topic = String(payload?.topic || 'Alltag, Kernwortschatz & Kommunikation')
    .trim()
    .slice(0, 140);
  const folderId = String(payload?.folderId || '').trim().slice(0, 80);

  const existingList = Array.isArray(payload?.existingWords) ? payload.existingWords.slice(0, 400) : [];
  const existingSet = new Set(existingList.map((w) => normalizeWordKey(typeof w === 'string' ? w : w?.word)));
  const avoidSample = existingList
    .map((w) => (typeof w === 'string' ? w : w?.word))
    .filter(Boolean)
    .slice(0, 40)
    .join(', ');

  const recommendation = recommendModelForTask(
    { mode: 'generate', language, itemCount: count, enrichExamples: true },
    envObj
  );
  const selectedProvider = String(payload?.provider || recommendation.recommendedProvider || 'gemini').trim();
  const selectedModel = String(payload?.model || recommendation.recommendedModel || '').trim();

  const userPrompt = [
    `Erstelle exakt ${count} hochwertige, alltagsnahe Vokabelkarten für die Zielsprache "${languageName}" (Code: ${language}).`,
    `Ziel-Niveau: ${level}.`,
    `Thema / Fokus: ${topic}.`,
    avoidSample ? `Vermeide diese bereits vorhandenen Wörter: ${avoidSample}.` : '',
    `Achte auf Abwechslung bei Wortarten (Verben, Nomen, Adjektive, nützliche Wendungen) und liefere strikt {"cards": [...]}.`,
  ]
    .filter(Boolean)
    .join('\n');

  const llmResult = await llmInvoke({
    provider: selectedProvider,
    model: selectedModel,
    systemPrompt: DECK_SYSTEM_PROMPT,
    userPrompt,
    envObj,
  });

  const rawCards = parseJsonCardsFromModelText(llmResult.text);
  const now = Date.now();
  const seen = new Set();
  const cards = [];
  let duplicateCount = 0;

  for (let i = 0; i < rawCards.length; i++) {
    const clean = sanitizeVocabCard(rawCards[i], {
      language,
      defaultLevel: level,
      folderId,
      idPrefix: 'gen',
      index: i,
      now,
    });
    if (!clean.word || !clean.translation) continue;
    const key = normalizeWordKey(clean.word);
    if (existingSet.has(key) || seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);
    cards.push(clean);
  }

  return {
    ok: true,
    mode: 'generate',
    provider: llmResult.provider,
    model: llmResult.model,
    language,
    level,
    topic,
    cards,
    stats: {
      requested: count,
      generated: cards.length,
      duplicateCount,
    },
    warnings:
      cards.length < count
        ? [`${cards.length} von ${count} eindeutigen Karten übernommen (${duplicateCount} Duplikate gefiltert).`]
        : [],
  };
}

/**
 * Checks a raw list locally and optionally repairs/enriches incomplete or bare entries via LLM.
 */
export async function validateAndRepairDeckList(payload = {}, options = {}) {
  const envObj = options.envObj || process.env;
  const llmInvoke = options.invokeLlm || invokeStructuredDeckLlm;

  const language = normalizeLangCodeServer(payload?.language || 'en', 'en');
  const languageName = String(payload?.languageName || language.toUpperCase()).trim().slice(0, 60);
  const defaultLevel = normalizeLevel(payload?.level || 'B1', 'B1');
  const folderId = String(payload?.folderId || '').trim().slice(0, 80);
  const repairWithAi = payload?.repairWithAi === true;
  const enrichMissingOptional = payload?.enrichMissingOptional === true;

  const audit = parseAndAuditRawList(payload?.rawText ?? payload?.cards ?? '', {
    language,
    defaultLevel,
    folderId,
    existingWords: payload?.existingWords || [],
  });

  if (!audit.ok) {
    return { ok: false, error: audit.error };
  }

  const needsAiItems = [];
  const untouchedReady = [];

  for (const inc of audit.incompleteItems) {
    needsAiItems.push({ ...inc.card, _reason: 'incomplete' });
  }
  for (const card of audit.validCards) {
    const missingOpt = !card.example || !card.phonetic || !card.exampleTranslation;
    if (repairWithAi && enrichMissingOptional && missingOpt) {
      needsAiItems.push({ ...card, _reason: 'enrich' });
    } else {
      untouchedReady.push(card);
    }
  }

  const recommendation = recommendModelForTask(
    {
      mode: 'validate_repair',
      language,
      itemCount: Math.max(1, needsAiItems.length || audit.totalRows),
      incompleteRatio: audit.totalRows > 0 ? audit.incompleteItems.length / audit.totalRows : 0,
      enrichExamples: enrichMissingOptional,
    },
    envObj
  );

  // If user asked for local check only OR nothing needs AI repair, return deterministically!
  if (!repairWithAi || needsAiItems.length === 0) {
    return {
      ok: true,
      mode: 'validate_only',
      detectedFormat: audit.detectedFormat,
      provider: 'local',
      model: 'deterministic-validator',
      recommendation,
      cards: audit.validCards,
      incompleteItems: audit.incompleteItems.map((x) => ({
        rowNumber: x.rowNumber,
        word: x.card.word,
        missingFields: x.missingFields,
      })),
      duplicates: audit.duplicates,
      invalidRows: audit.invalidRows,
      stats: {
        ...audit.stats,
        repairedCount: 0,
        pendingBatchCount: needsAiItems.length,
      },
      warnings:
        audit.incompleteItems.length > 0 && !repairWithAi
          ? [
              `${audit.incompleteItems.length} Einträge haben noch keine deutsche Übersetzung — aktiviere „Mit KI prüfen & ergänzen“, um sie automatisch zu vervollständigen.`,
            ]
          : [],
    };
  }

  // Instant repair handles up to INSTANT_MAX_CARDS items cleanly in one call; larger lists get batch note
  const toRepairNow = needsAiItems.slice(0, INSTANT_MAX_CARDS);
  const deferredForBatch = needsAiItems.length - toRepairNow.length;

  const selectedProvider = String(payload?.provider || recommendation.recommendedProvider || 'gemini').trim();
  const selectedModel = String(payload?.model || recommendation.recommendedModel || '').trim();

  const compactInput = toRepairNow.map((item) => ({
    word: item.word,
    translation: item.translation || '',
    phonetic: item.phonetic || '',
    pos: item.pos || '',
    level: item.level || defaultLevel,
    example: item.example || '',
    exampleTranslation: item.exampleTranslation || '',
    mnemonic: item.mnemonic || '',
  }));

  const userPrompt = [
    `Prüfe, korrigiere und vervollständige diese ${compactInput.length} Vokabeleinträge für die Zielsprache "${languageName}" (Code: ${language}, Standard-Niveau: ${defaultLevel}).`,
    `Regeln:`,
    `1. Behalte jedes gegebene Wort bei (korrigiere nur offensichtliche Tippfehler oder überflüssige Steuerzeichen).`,
    `2. Ergänze fehlende deutsche Übersetzungen, IPA/Lesung, Wortart, CEFR-Level, Beispielsatz, deutsche Satzübersetzung und kurze Merkhilfe.`,
    `3. Übernimm bereits gute Angaben und gib exakt {"cards": [...]} zurück.`,
    `Eingabe:\n${JSON.stringify(compactInput)}`,
  ].join('\n');

  const llmResult = await llmInvoke({
    provider: selectedProvider,
    model: selectedModel,
    systemPrompt: DECK_SYSTEM_PROMPT,
    userPrompt,
    envObj,
  });

  const aiRawCards = parseJsonCardsFromModelText(llmResult.text);
  const now = Date.now();
  const merged = [...untouchedReady];
  const seen = new Set(merged.map((c) => `${c.language}::${normalizeWordKey(c.word)}`));
  let repairedCount = 0;

  for (let i = 0; i < aiRawCards.length; i++) {
    const clean = sanitizeVocabCard(aiRawCards[i], {
      language,
      defaultLevel,
      folderId,
      idPrefix: 'rep',
      index: i,
      now,
    });
    if (!clean.word || !clean.translation) continue;
    const key = `${clean.language}::${normalizeWordKey(clean.word)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean._repaired = true;
    merged.push(clean);
    repairedCount++;
  }

  const warnings = [];
  if (deferredForBatch > 0) {
    warnings.push(
      `Sofort-Modus hat die ersten ${toRepairNow.length} unvollständigen Einträge repariert. ${deferredForBatch} weitere Einträge sind für den Großlisten-Hintergrund-Job (Etappe 2) vorgemerkt.`
    );
  }

  return {
    ok: true,
    mode: 'validate_repair',
    detectedFormat: audit.detectedFormat,
    provider: llmResult.provider,
    model: llmResult.model,
    recommendation,
    cards: merged.map(({ _repaired, ...rest }) => rest),
    repairedWords: merged.filter((c) => c._repaired).map((c) => c.word),
    incompleteItems: needsAiItems.slice(INSTANT_MAX_CARDS).map((item) => ({
      word: item.word,
      missingFields: item.translation ? ['example'] : ['translation'],
    })),
    duplicates: audit.duplicates,
    invalidRows: audit.invalidRows,
    stats: {
      ...audit.stats,
      readyCount: merged.length,
      repairedCount,
      pendingBatchCount: deferredForBatch,
    },
    warnings,
  };
}

/**
 * reader-research.js — Etappe 4: Lernforschung Welle 3 · Reader-Phase (UPG-L1, UPG-L2, UPG-L3, UPG-L4)
 *
 * Reines, 100 % offline lauffähiges und E-Ink-konformes Modul:
 *  - UPG-L4: Fein-Vorlesen (0,75×–1,50× in 0,05er-Schritten), -1 Satz, Nachsprech-Pause & 3 Modi
 *            (Lesen + Hören, reines Hörbuch, Still + Satz-Audio auf Doppeltipp)
 *  - UPG-L1: Auswahl-Glosse ab wiederholtem Antippen (2./3. Mal pro Grundform) + 1-Klick „Direkt zeigen“
 *  - UPG-L2: Kapitel-Abdeckung (95–98 %-Ziel mit Grundformen-Modul) & freiwilliges 3-Min.-Aufwärmen
 *  - UPG-L3: Freiwillige 90-Sek.-Kapitel-Brücke am Kapitelende (null Unterbrechung mitten im Text)
 */

import { lemmatizeWord, getLemmaKey } from './lemma-service.js';

/* ============================================================================
   UPG-L4 — VORLESEN & NACHSPRECHEN FEIN STEUERN
   ============================================================================ */

export const READER_AUDIO_MODES = Object.freeze({
  READ_LISTEN: 'read_listen',
  AUDIOBOOK: 'audiobook',
  SILENT_DBLTAP: 'silent_dbltap',
});

export const READER_AUDIO_MODE_LABELS = Object.freeze({
  read_listen: 'Lesen + Hören',
  audiobook: 'Reines Hörbuch',
  silent_dbltap: 'Still + Doppeltipp-Audio',
});

export const MIN_READER_SPEED = 0.75;
export const MAX_READER_SPEED = 1.5;
export const READER_SPEED_STEP = 0.05;

export function clampReaderSpeed(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0.95;
  const clamped = Math.max(MIN_READER_SPEED, Math.min(MAX_READER_SPEED, num));
  return Math.round(clamped * 20) / 20;
}

export function stepReaderSpeed(current, deltaSteps = 1) {
  return clampReaderSpeed(clampReaderSpeed(current) + deltaSteps * READER_SPEED_STEP);
}

export function formatReaderSpeed(rate) {
  return `${clampReaderSpeed(rate).toFixed(2).replace('.', ',')}×`;
}

/**
 * Berechnet die Nachsprech-Pause (Shadowing) in Millisekunden nach einem vorgelesenen Satz.
 * `pauseMode`: 'off' | 'short' (1,5s) | 'medium' (3s) | 'auto' (proportional zur Satzlänge)
 */
export function computeShadowingPauseMs(sentenceText, pauseMode = 'off') {
  if (!pauseMode || pauseMode === 'off' || pauseMode === '0') return 0;
  if (pauseMode === 'short' || pauseMode === '1500') return 1500;
  if (pauseMode === 'medium' || pauseMode === '3000') return 3000;
  if (pauseMode === 'auto') {
    const words = String(sentenceText || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1200, Math.min(4500, words * 360));
  }
  const num = Number(pauseMode);
  return Number.isFinite(num) && num > 0 ? Math.min(6000, Math.round(num)) : 0;
}

/**
 * Zerlegt einen Absatz sauber in Sätze, damit jeder Satz beim Vorlesen exakt und scharf
 * (E-Ink-konform) markiert und per Doppeltipp einzeln abgespielt werden kann.
 */
export function splitParagraphIntoSentences(paragraph) {
  const clean = String(paragraph || '').trim();
  if (!clean) return [];
  const raw = clean.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
  return raw.length ? raw : [clean];
}

/* ============================================================================
   UPG-L1 — AUSWAHL-GLOSSE AB WIEDERHOLTEM ANTIPPEN (2./3. MAL PRO GRUNDFORM)
   ============================================================================ */

const FALLBACK_DISTRACTORS_DE = [
  'zurückhaltend, vorsichtig',
  'plötzlich, unerwartet',
  'ausdauernd, beharrlich',
  'offensichtlich, eindeutig',
  'nachdenklich, bedacht',
  'verborgen, verdeckt',
  'entschlossen, standhaft',
  'veränderlich, schwankend',
  'gewöhnlich, alltäglich',
  'erstaunlich, bemerkenswert',
];

function cleanOptionText(raw) {
  const s = String(raw || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const first = s.split(/[,;/·]/)[0].trim();
  return first || s;
}

/**
 * Entscheidet anhand der bisherigen Antipp-Anzahl derselben Grundform,
 * ob beim Antippen eine kurze 3-Optionen-Auswahlblase (UPG-L1) gezeigt wird.
 * - 1. Antippen: immer direkte Übersetzung (null Störung beim Erstlesen)
 * - Ab 2. Antippen: 3-Optionen-Auswahlblase + 1-Klick „Direkt zeigen“
 */
export function shouldShowChoiceGloss(tapCountForLemma = 1) {
  return Number(tapCountForLemma || 0) >= 2;
}

/**
 * Zählt das Antippen einer Wort-Grundform im Kapitel hoch (rein additiv in `lesson.wordTapCounts`).
 */
export function recordReaderWordTap(lesson, surfaceWord, language = 'en') {
  if (!lesson || !surfaceWord) return { lemmaKey: '', tapCount: 1 };
  const lemmaKey = getLemmaKey(surfaceWord, language) || `${language}:${String(surfaceWord).toLowerCase()}`;
  if (!lesson.wordTapCounts || typeof lesson.wordTapCounts !== 'object') {
    lesson.wordTapCounts = {};
  }
  const nextCount = Number(lesson.wordTapCounts[lemmaKey] || 0) + 1;
  lesson.wordTapCounts[lemmaKey] = nextCount;
  return { lemmaKey, tapCount: nextCount };
}

/**
 * Erzeugt genau 3 eindeutige, deterministische Antwort-Optionen (1 korrekt + 2 plausible Ablenker)
 * für die Auswahl-Glosse ab dem 2. Antippen.
 */
export function buildGlossChoiceOptions({
  correctTranslation,
  wordKey = '',
  lessonCards = {},
  dictValues = [],
}) {
  const correctClean = cleanOptionText(correctTranslation);
  if (!correctClean) return [];

  const normCorrect = correctClean.toLowerCase();
  const pool = [];
  const seen = new Set([normCorrect]);

  const tryAdd = (raw) => {
    const opt = cleanOptionText(raw);
    if (!opt || opt.length < 2) return;
    const norm = opt.toLowerCase();
    if (seen.has(norm)) return;
    if (/noch nicht im lexikon|offline|übersetze mit ki/i.test(opt)) return;
    seen.add(norm);
    pool.push(opt);
  };

  for (const c of Object.values(lessonCards || {})) {
    if (c?.translation) tryAdd(c.translation);
    if (pool.length >= 8) break;
  }
  for (const d of dictValues || []) {
    if (d?.translation) tryAdd(d.translation);
    if (pool.length >= 16) break;
  }
  for (const fb of FALLBACK_DISTRACTORS_DE) {
    tryAdd(fb);
  }

  // Deterministische Auswahl anhand wordKey, damit Optionen nicht flackern
  let hash = 0;
  const seedStr = `${wordKey}:${normCorrect}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash + seedStr.charCodeAt(i)) | 0;
  }
  const distractors = [];
  if (pool.length >= 2) {
    const i1 = Math.abs(hash) % pool.length;
    const i2 = (i1 + 1 + (Math.abs(hash >> 3) % Math.max(1, pool.length - 1))) % pool.length;
    distractors.push(pool[i1], pool[i2 === i1 ? (i1 + 1) % pool.length : i2]);
  } else {
    distractors.push(...pool.slice(0, 2));
  }

  const options = [
    { label: correctClean, isCorrect: true },
    ...distractors.slice(0, 2).map((label) => ({ label, isCorrect: false })),
  ];

  // Deterministische Position der richtigen Antwort (0, 1 oder 2)
  const targetPos = Math.abs(hash >> 5) % options.length;
  if (targetPos > 0) {
    [options[0], options[targetPos]] = [options[targetPos], options[0]];
  }
  return options;
}

/* ============================================================================
   UPG-L2 — KAPITEL-ABDECKUNG (95–98 %) & FREIWILLIGES 3-MIN.-AUFWÄRMEN
   ============================================================================ */

export const TARGET_COVERAGE_MIN_PCT = 96;

const BASE_KNOWN_STOPWORDS = new Set([
  'the', 'and', 'that', 'have', 'for', 'not', 'with', 'you', 'this', 'but', 'his', 'from', 'they',
  'say', 'her', 'she', 'will', 'one', 'all', 'would', 'there', 'their', 'what', 'out', 'about',
  'who', 'get', 'which', 'when', 'make', 'can', 'like', 'time', 'just', 'him', 'know', 'take',
  'into', 'year', 'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now',
  'look', 'only', 'come', 'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how',
  'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these', 'give',
  'day', 'most', 'be', 'do', 'go', 'at', 'by', 'in', 'of', 'on', 'to', 'as', 'an', 'if', 'or',
  'is', 'am', 'are', 'was', 'were', 'had', 'has', 'did', 'very', 'much', 'more', 'such', 'here',
  'where', 'still', 'yet', 'yet', 'upon', 'into', 'down', 'away', 'before', 'while', 'through',
  'les', 'des', 'une', 'pour', 'dans', 'que', 'qui', 'pas', 'sur', 'avec', 'par', 'plus', 'tout',
  'mais', 'comme', 'son', 'ses', 'elle', 'nous', 'vous', 'ils', 'elles', 'être', 'avoir', 'faire',
  'dire', 'cette', 'sont', 'était', 'est', 'aux', 'ces', 'cet', 'mon', 'ton', 'nos', 'vos', 'leur',
]);

/**
 * Berechnet die persönliche Wort-Abdeckung eines ganzen Buchkapitels lokal
 * anhand des Grundformen-Moduls (UPG-L6), des eigenen Lernstands und der Buchkarten.
 * Liefert bei < 96 % die 10–15 häufigsten unbekannten Schlüsselwörter für ein
 * freiwilliges 3-Minuten-Aufwärmen.
 */
export function analyzeChapterCoverage({
  pages = [],
  language = 'en',
  dictMap = new Map(),
  userProgress = {},
  lessonCards = {},
  maxWarmupWords = 12,
} = {}) {
  const fullText = (pages || [])
    .map((p) => String(p?.text || p?.latex || '').replace(/\\[a-zA-Z]+\*?\{([^}]*)\}/g, '$1'))
    .join('\n\n');

  const tokens = fullText.match(/[\p{L}]+(?:['’-][\p{L}]+)*/gu) || [];
  if (!tokens.length) {
    return {
      totalTokens: 0,
      knownTokens: 0,
      coveragePct: 100,
      needsWarmup: false,
      unknownKeywords: [],
    };
  }

  // Index bekannter Lemmata aus userProgress (mastered oder stabiles learning) + A1-Grundwortschatz
  const knownLemmas = new Set(BASE_KNOWN_STOPWORDS);
  const dictByLemma = new Map();

  for (const [rawKey, entry] of dictMap instanceof Map ? dictMap.entries() : []) {
    const lemma = lemmatizeWord(entry?.word || rawKey, language) || rawKey;
    if (!dictByLemma.has(lemma)) dictByLemma.set(lemma, entry);
    const prog = entry?.id ? userProgress?.[entry.id] : null;
    const isStableKnown =
      prog?.status === 'mastered' ||
      (prog?.status === 'learning' && Number(prog?.fsrs?.stability || prog?.interval || 0) >= 6) ||
      entry?.level === 'A1';
    if (isStableKnown) {
      knownLemmas.add(lemma);
    }
  }

  // Bereits gelernte Buchkarten (wenn im Progress gemeistert) zählen ebenfalls als bekannt
  const sentences = fullText.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
  let knownTokens = 0;
  const unknownMap = new Map();

  for (const rawTok of tokens) {
    const clean = rawTok.toLowerCase().replace(/[’`]/g, "'");
    if (clean.length <= 2) {
      knownTokens += 1;
      continue;
    }
    const lemma = lemmatizeWord(clean, language) || clean;
    if (knownLemmas.has(lemma) || knownLemmas.has(clean)) {
      knownTokens += 1;
      continue;
    }

    const existing = unknownMap.get(lemma);
    if (existing) {
      existing.count += 1;
    } else {
      const dictHit = dictByLemma.get(lemma) || dictMap?.get?.(clean) || null;
      const cardHit = lessonCards?.[clean] || lessonCards?.[lemma] || null;
      const sampleSentence =
        sentences.find((s) => s.toLowerCase().includes(clean)) || '';
      unknownMap.set(lemma, {
        word: dictHit?.word || cardHit?.word || rawTok,
        surface: rawTok,
        lemma,
        count: 1,
        level: dictHit?.level || 'Buch',
        translation:
          (cardHit?.translation && !/noch nicht im lexikon|offline/i.test(cardHit.translation)
            ? cardHit.translation
            : '') ||
          dictHit?.translation ||
          '',
        contextSentence: sampleSentence.slice(0, 180),
        vocabId: dictHit?.id || cardHit?.id || `warmup_${lemma}`,
      });
    }
  }

  const coveragePct = Math.round((knownTokens / tokens.length) * 1000) / 10;
  const unknownKeywords = [...unknownMap.values()]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const aHasTrans = a.translation ? 1 : 0;
      const bHasTrans = b.translation ? 1 : 0;
      if (bHasTrans !== aHasTrans) return bHasTrans - aHasTrans;
      return b.word.length - a.word.length;
    })
    .slice(0, Math.max(5, Math.min(15, Number(maxWarmupWords) || 12)));

  return {
    totalTokens: tokens.length,
    knownTokens,
    coveragePct,
    needsWarmup: coveragePct < TARGET_COVERAGE_MIN_PCT && unknownKeywords.length > 0,
    unknownKeywords,
  };
}

/* ============================================================================
   UPG-L3 — FREIWILLIGE 90-SEK.-KAPITEL-BRÜCKE (NUR AM KAPITELENDE)
   ============================================================================ */

/**
 * Erstellt am Kapitelende eine ruhige, freiwillige 90-Sekunden-Brücke aus den
 * 3–5 wichtigsten angetippten/gespeicherten Wörtern im Originalsatz + einer
 * optionalen 1–2-Satz-Verständnisfrage.
 */
export function buildChapterBridgeSummary({ lesson, maxWords = 5 } = {}) {
  if (!lesson) {
    return { words: [], comprehensionPrompt: '', hasContent: false };
  }
  const pages = Array.isArray(lesson.pages) ? lesson.pages : [];
  const fullText = pages
    .map((p) => String(p?.text || p?.latex || '').replace(/\\[a-zA-Z]+\*?\{([^}]*)\}/g, '$1'))
    .join('\n\n');
  const sentences = fullText.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
  const tapCounts = lesson.wordTapCounts || {};
  const cards = Object.values(lesson.cards || {});

  const ranked = cards
    .filter((c) => c?.word && c?.translation && !/noch nicht im lexikon|offline/i.test(c.translation))
    .map((c) => {
      const lKey = getLemmaKey(c.word, c.language || lesson.language || 'en');
      const taps = Number(tapCounts[lKey] || 0);
      const origSentence =
        sentences.find((s) => s.toLowerCase().includes(String(c.word).toLowerCase())) ||
        c.example ||
        '';
      return {
        id: c.id,
        word: c.word,
        translation: c.translation,
        language: c.language || lesson.language || 'en',
        taps,
        originalSentence: origSentence.slice(0, 200),
      };
    })
    .sort((a, b) => b.taps - a.taps || a.word.localeCompare(b.word))
    .slice(0, Math.max(3, Math.min(5, Number(maxWords) || 5)));

  const lang = String(lesson.language || 'en').toLowerCase();
  const comprehensionPrompt =
    lang === 'fr'
      ? 'Freiwillige Kurzfrage (1–2 Sätze): Welcher Gedanke oder Wendepunkt bleibt dir aus diesem Abschnitt besonders im Kopf?'
      : 'Freiwillige Kurzfrage (1–2 Sätze): Was ist der Kern dieses Kapitels — und wie passt eines der obigen Wörter dazu?';

  return {
    words: ranked,
    comprehensionPrompt,
    hasContent: ranked.length > 0 || pages.length > 0,
  };
}

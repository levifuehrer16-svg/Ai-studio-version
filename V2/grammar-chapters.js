/**
 * grammar-chapters.js — Strukturierte Grammatik-Kapitel (EN & FR),
 * Kaltstart-Einstufungs-Check, 4-Stufen-Kapitel-Player & KI-Kapitel-Generator (UPG-G1..G4)
 *
 * - Speichert selbst generierte Kapitel (Foto/Hefteintrag/Thema) in IndexedDB
 *   (`vocabeln_grammar_chapters_v1`, komplett getrennt von bestehenden DBs).
 * - Jede bearbeitete Mikro-Übung und jede Diagnose-Antwort meldet direkt
 *   `hit` / `miss` an `grammarTracker.recordEvaluations(...)`, sodass
 *   EWMA-Baustellen, Lerner-Profil und Prüfungs-Readiness sofort aktuell bleiben.
 * - Baut UI ausschließlich sicher via DOM-API (`createElement` / `textContent`).
 */

import { geminiGenerateContent, hasGeminiAccess, GEMINI_TEXT_MODELS } from './gemini-client.js';
import {
  QUICK_CHECK_WEIGHT,
  planVaultQuickCheckSlots,
} from './grammar-tracker.js';

export const GRAMMAR_CHAPTERS_DB_NAME = 'vocabeln_grammar_chapters_v1';
export const GRAMMAR_CHAPTERS_STORE = 'chapters';
export const MAX_CUSTOM_CHAPTER_IMAGE_BYTES = 12 * 1024 * 1024;

const STATUS_META = Object.freeze({
  critical: { label: 'Kritisch', rank: 0 },
  unstable: { label: 'Unsicher', rank: 1 },
  untested: { label: 'Offen', rank: 2 },
  mastered: { label: 'Sitzt', rank: 3 },
});

const LANG_LABELS = Object.freeze({
  en: 'Englisch',
  fr: 'Französisch',
});

const EXERCISE_TYPE_LABELS = Object.freeze({
  cloze: 'Lückentext',
  spot_fix: 'Fehler korrigieren',
  transform: 'Umformen',
});

/* ============================ Pure Engine ============================ */

/**
 * Normalisiert Antworten tolerant für Groß-/Kleinschreibung, typografische
 * Apostrophe, doppelte Leerzeichen und abschließende Satzzeichen.
 */
export function normalizeGrammarAnswer(raw) {
  return String(raw || '')
    .replace(/[\u00A0\u200B\uFEFF]/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[’‘`´ʼ]/g, "'")
    .replace(/[«»„“”"]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/[.!?]+$/g, '')
    .trim();
}

/**
 * Prüft eine Nutzerantwort deterministisch gegen `accepted_answers[]` / `acceptedAnswers[]`
 * und liefert ein fertiges Evaluation-Objekt inkl. `user_answer` für `grammarTracker.recordEvaluations`.
 */
export function evaluateChapterExercise(exercise, userAnswer) {
  const rawAccepted = Array.isArray(exercise?.accepted_answers) && exercise.accepted_answers.length
    ? exercise.accepted_answers
    : Array.isArray(exercise?.acceptedAnswers)
      ? exercise.acceptedAnswers
      : [];
  const accepted = rawAccepted.filter((a) => typeof a === 'string' && a.trim());
  const normUser = normalizeGrammarAnswer(userAnswer);
  const matched = Boolean(normUser) && accepted.some((ans) => normalizeGrammarAnswer(ans) === normUser);
  const expected = accepted[0] || '';
  const ruleId = String(exercise?.rule_id || '').trim();
  const baseSentence = String(exercise?.sentence || exercise?.prompt || '').trim();
  const cleanUser = String(userAnswer || '').trim();

  return {
    correct: matched,
    expected,
    acceptedAnswers: accepted,
    userAnswer: cleanUser,
    explanation: String(exercise?.explanation || '').trim(),
    evaluation: ruleId
      ? {
          rule_id: ruleId,
          result: matched ? 'hit' : 'miss',
          sentence: baseSentence,
          user_answer: cleanUser || null,
          correction: matched ? null : expected || null,
          note: String(exercise?.explanation || '').trim() || null,
        }
      : null,
  };
}

/**
 * UPG-L7 — 2-stufige Selbstkorrektur vor Musterlösung:
 * Beim 1. Fehlversuch (attemptCount === 0, sofern keine direkte Auflösung angefordert wurde)
 * gibt die App erst nur einen kurzen Signalwort-/Regel-Hinweis zurück, ohne die Lösung zu spoilern.
 * Erst beim 2. Versuch (oder bei Treffer / explizitem „Musterlösung zeigen“) wird aufgelöst.
 */
export function resolveSelfCorrectionStep({
  result,
  attemptCount = 0,
  exercise = null,
  revealRequested = false,
} = {}) {
  const isCorrect = Boolean(result?.correct);
  if (isCorrect) {
    return {
      phase: 'resolved',
      correct: true,
      selfCorrected: Number(attemptCount) >= 1,
      revealSolution: true,
      hintText: '',
    };
  }
  if (!revealRequested && Number(attemptCount) === 0) {
    const rawHint = String(exercise?.hint || '').trim();
    const fallbackHint =
      'Achte genau auf Signalwort, Zeitbezug und Verbform im Satz — probiere eine eigene Korrektur (2. Versuch).';
    return {
      phase: 'retry',
      correct: false,
      selfCorrected: false,
      revealSolution: false,
      hintText: rawHint || fallbackHint,
    };
  }
  return {
    phase: 'resolved',
    correct: false,
    selfCorrected: false,
    revealSolution: true,
    hintText: '',
  };
}

/**
 * UPG-L7 — Erkennt brandneue Regeln ohne bisherige Übungsversuche für den fokussierten Einstiegsblock.
 */
export function isNewRuleForStarterBlock(chapterOrRuleId, profile = {}) {
  if (!chapterOrRuleId) return false;
  if (typeof chapterOrRuleId === 'string') {
    const st = profile?.[chapterOrRuleId];
    return !st || Number(st.total_hits || 0) + Number(st.total_misses || 0) === 0;
  }
  const linked = Array.isArray(chapterOrRuleId.linkedRuleIds) ? chapterOrRuleId.linkedRuleIds : [];
  if (!linked.length) return true;
  return linked.every((id) => {
    const st = profile?.[id];
    return !st || Number(st.total_hits || 0) + Number(st.total_misses || 0) === 0;
  });
}

/**
 * UPG-L7 — Bündelt 3–5 gezielte Einzelaufgaben + DE-Kontrastregel für den Einstiegsblock einer neuen Regel.
 */
export function buildStarterBlockExercises(chapter, maxItems = 5) {
  const all = Array.isArray(chapter?.exercises) ? chapter.exercises : [];
  const count = Math.max(3, Math.min(5, Number(maxItems) || 5));
  const picked = all.slice(0, count);
  const sc = chapter?.shortCard || {};
  const signalHint = Array.isArray(sc.signalWords) && sc.signalWords.length
    ? `Signalwörter: ${sc.signalWords.slice(0, 6).join(', ')}`
    : '';
  const deContrastRule =
    String(sc.deContrast || sc.summary || '').trim() ||
    'Achte auf den Unterschied zur deutschen Satzstruktur und prüfe jede Aufgabe in Ruhe allein.';
  return {
    isStarterBlock: true,
    chapterId: chapter?.id || null,
    deContrastRule,
    signalHint,
    exercises: picked,
  };
}

/**
 * Berechnet Status, Fortschritt (%) und Treffer-Zähler eines Kapitels
 * direkt aus dem lebenden EWMA-Grammatik-Profil.
 */
export function computeChapterMastery(chapter, profile = {}) {
  const linked = Array.isArray(chapter?.linkedRuleIds) ? chapter.linkedRuleIds : [];
  const states = linked.map((id) => profile?.[id]).filter(Boolean);

  if (!states.length) {
    return {
      status: 'untested',
      label: STATUS_META.untested.label,
      score: 0.5,
      percent: 0,
      hits: 0,
      misses: 0,
      tested: false,
    };
  }

  let totalHits = 0;
  let totalMisses = 0;
  let scoreSum = 0;
  let worstRank = 99;
  let worstStatus = 'untested';
  let anyTested = false;

  for (const st of states) {
    const h = Number(st.total_hits) || 0;
    const m = Number(st.total_misses) || 0;
    totalHits += h;
    totalMisses += m;
    if (h + m > 0) anyTested = true;
    const sc = Number.isFinite(Number(st.mastery_score)) ? Number(st.mastery_score) : 0.5;
    scoreSum += sc;
    const stName = STATUS_META[st.status] ? st.status : 'untested';
    const rank = STATUS_META[stName].rank;
    if (rank < worstRank) {
      worstRank = rank;
      worstStatus = stName;
    }
  }

  const avgScore = scoreSum / states.length;
  const percent = anyTested ? Math.round(avgScore * 100) : 0;

  return {
    status: worstStatus,
    label: (STATUS_META[worstStatus] || STATUS_META.untested).label,
    score: avgScore,
    percent,
    hits: totalHits,
    misses: totalMisses,
    tested: anyTested,
  };
}

/**
 * Prüft, ob das EWMA-Grammatik-Profil noch komplett ungetestet (Kaltstart) ist.
 */
export function isGrammarProfileColdStart(profile = {}) {
  const entries = Object.values(profile || {});
  if (!entries.length) return true;
  return entries.every((st) => (Number(st?.total_hits) || 0) + (Number(st?.total_misses) || 0) === 0);
}

/**
 * Stellt einen 2-Minuten-Einstufungs-Check aus max. 6–8 Kernkapiteln zusammen
 * (1 diagnostische Aufgabe pro Kapitel), um Kaltstart-Prioritäten im EWMA-Profil zu setzen.
 */
export function buildColdStartDiagnostic(chapters = [], { language = 'all', maxItems = 6 } = {}) {
  const filtered = (Array.isArray(chapters) ? chapters : []).filter((ch) => {
    if (!ch || !Array.isArray(ch.exercises) || !ch.exercises.length) return false;
    if (language === 'en' || language === 'fr') return ch.language === language;
    return true;
  });

  // Bei "all": EN und FR abwechselnd mischen, damit beide Fokus-Sprachen abgedeckt sind
  let ordered = filtered;
  if (language === 'all') {
    const en = filtered.filter((c) => c.language === 'en');
    const fr = filtered.filter((c) => c.language === 'fr');
    const other = filtered.filter((c) => c.language !== 'en' && c.language !== 'fr');
    ordered = [];
    const maxLen = Math.max(en.length, fr.length);
    for (let i = 0; i < maxLen; i++) {
      if (en[i]) ordered.push(en[i]);
      if (fr[i]) ordered.push(fr[i]);
    }
    ordered.push(...other);
  }

  const items = [];
  for (const ch of ordered) {
    if (items.length >= maxItems) break;
    const ex = ch.exercises[0];
    if (!ex) continue;
    items.push({
      chapterId: ch.id,
      chapterTitle: ch.title,
      language: ch.language,
      level: ch.level || 'B2',
      exercise: ex,
    });
  }
  return items;
}

/**
 * Stellt im expliziten Offline-Modus einen proportional 70/30-gewichteten Check
 * aus bestehenden Kapitel-Aufgaben zusammen (niemals als KI-Output getarnt).
 */
export function buildVaultWeightedOfflineDiagnostic(chapters = [], slotPlan = null, { language = 'all', maxItems = 6 } = {}) {
  const allChapters = Array.isArray(chapters) ? chapters : [];
  const slots = Array.isArray(slotPlan?.slots) ? slotPlan.slots : [];
  if (!slots.length) {
    return buildColdStartDiagnostic(allChapters, { language, maxItems }).map((item) => ({
      ...item,
      rule_id: item.exercise?.rule_id || '',
      rule_name: item.chapterTitle,
      bucket: 'cold_start',
      reason: 'Offline-Kapitelpool',
      persistence_tier: 'none',
    }));
  }

  const usedExerciseKeys = new Set();
  const items = [];

  for (const slot of slots) {
    if (items.length >= maxItems) break;
    let picked = null;

    // 1. Exakte Regel-ID in den Übungen suchen
    for (const ch of allChapters) {
      if (!ch || !Array.isArray(ch.exercises)) continue;
      if (slot.language && ch.language && ch.language !== slot.language) continue;
      for (const ex of ch.exercises) {
        const key = `${ch.id}::${ex.id || ex.sentence}`;
        if (ex.rule_id === slot.rule_id && !usedExerciseKeys.has(key)) {
          picked = { ch, ex, key };
          break;
        }
      }
      if (picked) break;
    }

    // 2. Fallback: Kapitel mit verknüpfter Regel-ID
    if (!picked) {
      for (const ch of allChapters) {
        if (!ch || !Array.isArray(ch.exercises)) continue;
        if (!Array.isArray(ch.linkedRuleIds) || !ch.linkedRuleIds.includes(slot.rule_id)) continue;
        for (const ex of ch.exercises) {
          const key = `${ch.id}::${ex.id || ex.sentence}`;
          if (!usedExerciseKeys.has(key)) {
            picked = { ch, ex, key };
            break;
          }
        }
        if (picked) break;
      }
    }

    if (picked) {
      usedExerciseKeys.add(picked.key);
      items.push({
        chapterId: picked.ch.id,
        chapterTitle: picked.ch.title,
        language: picked.ch.language || slot.language || 'en',
        level: picked.ch.level || 'B2',
        rule_id: slot.rule_id,
        rule_name: slot.rule_name || picked.ch.title,
        bucket: slot.bucket || 'vault',
        reason: slot.reason || 'Error-Vault-Fokus',
        persistence_tier: slot.persistence_tier || 'none',
        exercise: picked.ex,
      });
    }
  }

  if (!items.length) {
    return buildColdStartDiagnostic(allChapters, { language, maxItems });
  }
  return items;
}

/**
 * Normalisiert und validiert ein KI-generiertes (oder importiertes) Kapitel
 * sicher ins kanonische Kapitel-Schema.
 */
export function normalizeGeneratedChapter(raw, { language = 'en', fallbackTitle = 'Eigenes Kapitel', rules = [] } = {}) {
  const safeLang = language === 'fr' || raw?.language === 'fr' ? 'fr' : 'en';
  const validRuleIds = new Set((Array.isArray(rules) ? rules : []).map((r) => r?.id).filter(Boolean));
  const defaultRuleForLang =
    (Array.isArray(rules) ? rules.find((r) => r?.language === safeLang)?.id : null) ||
    (safeLang === 'fr' ? 'FR_SUBJONCTIF' : 'TENSE_CONSISTENCY');

  const rawLinked = Array.isArray(raw?.linkedRuleIds) ? raw.linkedRuleIds : [];
  const linkedRuleIds = rawLinked.filter((id) => typeof id === 'string' && (!validRuleIds.size || validRuleIds.has(id)));
  if (!linkedRuleIds.length && defaultRuleForLang) {
    linkedRuleIds.push(defaultRuleForLang);
  }

  const title = String(raw?.title || fallbackTitle || 'Eigenes Kapitel').trim().slice(0, 90);
  const subtitle = String(raw?.subtitle || 'Eigenes Grammatik-Kapitel aus Notiz / Arbeitsblatt').trim().slice(0, 140);
  const level = ['B1', 'B2', 'C1'].includes(String(raw?.level || '').toUpperCase())
    ? String(raw.level).toUpperCase()
    : 'B2';

  const sc = raw?.summaryCard && typeof raw.summaryCard === 'object' ? raw.summaryCard : {};
  const signalWords = Array.isArray(sc.signalWords)
    ? sc.signalWords.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 10)
    : [];
  const commonTraps = Array.isArray(sc.commonTraps)
    ? sc.commonTraps
        .filter((t) => t && (t.wrong || t.right))
        .slice(0, 4)
        .map((t) => ({
          wrong: String(t.wrong || '').trim(),
          right: String(t.right || '').trim(),
          why: String(t.why || '').trim(),
        }))
    : [];

  const rawExercises = Array.isArray(raw?.exercises) ? raw.exercises : [];
  const exercises = rawExercises
    .filter((ex) => ex && (ex.sentence || ex.prompt) && Array.isArray(ex.acceptedAnswers) && ex.acceptedAnswers.length)
    .slice(0, 8)
    .map((ex, idx) => {
      const ruleId =
        typeof ex.rule_id === 'string' && (!validRuleIds.size || validRuleIds.has(ex.rule_id))
          ? ex.rule_id
          : linkedRuleIds[0] || defaultRuleForLang;
      const type = EXERCISE_TYPE_LABELS[ex.type] ? ex.type : 'cloze';
      return {
        id: String(ex.id || `custom_ex_${idx + 1}`),
        type,
        rule_id: ruleId,
        prompt: String(ex.prompt || 'Ergänze die passende Form:').trim(),
        sentence: String(ex.sentence || '').trim(),
        acceptedAnswers: ex.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean),
        hint: String(ex.hint || '').trim(),
        explanation: String(ex.explanation || '').trim(),
      };
    });

  return {
    id: String(raw?.id || `custom_${safeLang}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
    language: safeLang,
    level,
    title,
    subtitle,
    linkedRuleIds,
    estimatedMinutes: Math.max(3, Math.min(20, Number(raw?.estimatedMinutes) || 6)),
    isCustom: true,
    createdAt: raw?.createdAt || new Date().toISOString(),
    summaryCard: {
      coreRule:
        String(sc.coreRule || '').trim() ||
        `Kernregel zu „${title}“: Achte auf Signalwörter, Zeitform und korrekte Satzstellung.`,
      formula: String(sc.formula || '').trim(),
      signalWords,
      commonTraps,
    },
    exercises,
  };
}

/* ============================ IndexedDB Store (Custom Chapters) ============================ */

function openChaptersDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB nicht verfügbar'));
      return;
    }
    const req = indexedDB.open(GRAMMAR_CHAPTERS_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(GRAMMAR_CHAPTERS_STORE)) {
        db.createObjectStore(GRAMMAR_CHAPTERS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB-Fehler'));
  });
}

export async function listCustomChapters() {
  try {
    const db = await openChaptersDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(GRAMMAR_CHAPTERS_STORE, 'readonly');
      const req = tx.objectStore(GRAMMAR_CHAPTERS_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        rows.sort((a, b) => String(b?.createdAt || '').localeCompare(String(a?.createdAt || '')));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomChapter(chapter) {
  const db = await openChaptersDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GRAMMAR_CHAPTERS_STORE, 'readwrite');
    tx.objectStore(GRAMMAR_CHAPTERS_STORE).put(chapter);
    tx.oncomplete = () => resolve(chapter);
    tx.onerror = () => reject(tx.error || new Error('Speichern fehlgeschlagen'));
  });
}

export async function deleteCustomChapter(id) {
  const db = await openChaptersDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GRAMMAR_CHAPTERS_STORE, 'readwrite');
    tx.objectStore(GRAMMAR_CHAPTERS_STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Löschen fehlgeschlagen'));
  });
}

/* ============================ Gemini Chapter Generator (UPG-G4) ============================ */

function splitDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function parseJsonObjectFromText(rawText) {
  const text = String(rawText || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const objMatch = candidate.match(/\{[\s\S]*\}/);
    if (objMatch) return JSON.parse(objMatch[0]);
    return null;
  }
}

function readFileAsCompressedDataUrl(file, maxDim = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || file.size > MAX_CUSTOM_CHAPTER_IMAGE_BYTES) {
      reject(new Error('Bilddatei ist zu groß (max. 12 MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(rawUrl);
        }
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Erstellt ein vollständiges Grammatik-Kapitel aus einem Foto (Tafelbild / Arbeitsblatt)
 * oder einem freigegebenen Thema + Notizen über den serverseitigen Gemini-Endpunkt.
 */
export async function generateCustomGrammarChapter({
  topic = '',
  language = 'en',
  notesText = '',
  imageDataUrl = '',
  rules = [],
  getSettings,
  geminiCall = geminiGenerateContent,
} = {}) {
  const safeLang = language === 'fr' ? 'fr' : 'en';
  const langLabel = LANG_LABELS[safeLang];
  const cleanTopic = String(topic || '').trim();
  const cleanNotes = String(notesText || '').trim();
  const settings = (typeof getSettings === 'function' ? getSettings() : {}) || {};

  if (!cleanTopic && !cleanNotes && !imageDataUrl) {
    throw new Error('Bitte Thema eintippen, Notizen einfügen oder ein Foto hochladen.');
  }

  const langRules = (Array.isArray(rules) ? rules : []).filter((r) => !r.language || r.language === safeLang);
  const ruleCatalog = langRules.map((r) => `- ${r.id}: ${r.name}`).join('\n');

  if (geminiCall !== geminiGenerateContent || hasGeminiAccess(settings)) {
    const prompt =
      `Du bist ein präziser ${langLabel}-Grammatik-Autor für die Oberstufe / Abitur.\n` +
      `Erstelle ein strukturiertes Grammatik-Kapitel auf Basis der Nutzerangaben` +
      `${imageDataUrl ? ' und des hochgeladenen Fotos (Tafelbild / Hefteintrag / Arbeitsblatt)' : ''}.\n` +
      `Thema: "${cleanTopic || 'Aus Bild/Notizen ableiten'}"\n` +
      `${cleanNotes ? `Notizen:\n${cleanNotes}\n` : ''}` +
      `Ordne das Kapitel möglichst einer oder zwei dieser Regel-IDs zu:\n${ruleCatalog || '(keine)'}\n\n` +
      `Antworte AUSSCHLIESSLICH mit validem JSON in genau diesem Format:\n` +
      `{\n` +
      `  "title": string,\n` +
      `  "subtitle": string,\n` +
      `  "language": "${safeLang}",\n` +
      `  "level": "B1"|"B2"|"C1",\n` +
      `  "linkedRuleIds": [string],\n` +
      `  "estimatedMinutes": 6,\n` +
      `  "summaryCard": {\n` +
      `    "coreRule": string (max. 3 Sätze auf Deutsch),\n` +
      `    "formula": string (knappe Merkformel),\n` +
      `    "signalWords": [string],\n` +
      `    "commonTraps": [{"wrong": string, "right": string, "why": string}]\n` +
      `  },\n` +
      `  "exercises": [\n` +
      `    {"id": "ex1", "type": "cloze"|"spot_fix"|"transform", "rule_id": string, "prompt": string, "sentence": string, "acceptedAnswers": [string], "hint": string, "explanation": string}\n` +
      `  ]\n` +
      `}\n` +
      `Erzeuge genau 5–6 eindeutige, klar auswertbare Übungen mit realistischen acceptedAnswers.`;

    const parts = [{ text: prompt }];
    const splitImg = splitDataUrl(imageDataUrl);
    if (splitImg) {
      parts.push({ inline_data: { mime_type: splitImg.mimeType, data: splitImg.data } });
    }

    try {
      const res = await geminiCall({
        apiKey: settings.geminiApiKey || '',
        model: GEMINI_TEXT_MODELS[0],
        fallbackModels: GEMINI_TEXT_MODELS.slice(1),
        body: {
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.3,
          },
        },
        timeoutMs: 26000,
      });

      if (res?.ok && res.text) {
        const parsed = parseJsonObjectFromText(res.text);
        if (parsed && (parsed.title || parsed.summaryCard || parsed.exercises)) {
          const chapter = normalizeGeneratedChapter(parsed, {
            language: safeLang,
            fallbackTitle: cleanTopic || 'Eigenes Kapitel',
            rules,
          });
          if (chapter.exercises.length > 0) {
            return { chapter, source: 'gemini' };
          }
        }
      }
    } catch {
      /* Netzwerk-/KI-Fehler -> sauberer lokaler Entwurf als Fallback */
    }
  }

  // Sauberer Offline-/Fallback-Entwurf, falls keine KI erreichbar ist
  const fallback = normalizeGeneratedChapter(
    {
      title: cleanTopic || `Eigenes ${langLabel}-Kapitel`,
      subtitle: 'Eigene Notizen — jederzeit im Kapitel-Player wiederholen',
      language: safeLang,
      level: 'B2',
      summaryCard: {
        coreRule:
          cleanNotes ||
          `Dieses Kapitel sammelt deine eigenen Regeln zum Thema „${cleanTopic || langLabel}“. Öffne die KI-Erzeugung online für automatische Mikro-Übungen.`,
        formula: '',
        signalWords: [],
        commonTraps: [],
      },
      exercises: [],
    },
    { language: safeLang, fallbackTitle: cleanTopic || 'Eigenes Kapitel', rules }
  );
  return { chapter: fallback, source: 'local' };
}

/* ============================ UI Controller ============================ */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/**
 * Erstellt die UI für Grammatik-Kapitel (Katalog, Kaltstart-Check,
 * 4-Stufen-Kapitel-Player & Eigenes Kapitel aus Foto/Thema).
 */
export function createGrammarChaptersUi({
  getBuiltInChapters,
  grammarTracker,
  getSettings,
  getRules,
  onStartDrill,
  onOpenVault,
  onTracked,
  showToast,
  fetchFn = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
} = {}) {
  let langFilter = 'all'; // 'all' | 'en' | 'fr'
  let statusFilter = 'all'; // 'all' | 'pain' | 'untested' | 'mastered'
  let customChapters = [];
  let customLoaded = false;

  // Aktiver Modus innerhalb der Kapitel-Ansicht: 'catalog' | 'player' | 'diagnostic' | 'creator'
  let viewMode = 'catalog';
  let activeChapter = null;
  let playerStep = 1; // 1 = Regel, 2 = Fallen, 3 = Übungen, 4 = Abschluss & Live-Drill
  let exerciseIdx = 0;
  let exerciseInput = '';
  let exerciseHintOpen = false;
  let exerciseAttempt = 0;
  let exerciseSelfCheckHint = '';
  let exerciseFeedback = null;
  let sessionStats = { hits: 0, misses: 0, answered: 0, selfCorrected: 0 };

  // KI-2-Minuten-Check-State (70/30 Error-Vault-verknüpft)
  let diagItems = [];
  let diagIdx = 0;
  let diagInput = '';
  let diagHintOpen = false;
  let diagAttempt = 0;
  let diagSelfCheckHint = '';
  let diagWrongChoice = '';
  let diagFeedback = null;
  let diagResults = [];
  let diagPlan = null;
  let diagLoading = false;
  let diagError = '';
  let diagSource = 'ai'; // 'ai' | 'offline_chapters'
  let diagModelMeta = null; // { provider, model }
  let diagLastOpts = { language: 'all', focusRuleId: null };
  let diagSessionId = '';
  const recentQuickCheckSentences = [];

  // Creator-State (UPG-G4)
  let creatorTopic = '';
  let creatorLang = 'en';
  let creatorNotes = '';
  let creatorImageUrl = '';
  let creatorImageName = '';
  let creatorBusy = false;

  let currentMount = null;

  function getAllChapters() {
    const builtIn = (typeof getBuiltInChapters === 'function' ? getBuiltInChapters() : []) || [];
    return [...customChapters, ...builtIn];
  }

  function resolveRules() {
    return (typeof getRules === 'function' ? getRules() : grammarTracker?.getRules?.()) || [];
  }

  function findChapterForRule(ruleId) {
    if (!ruleId) return null;
    const all = getAllChapters();
    return (
      all.find((c) => Array.isArray(c.linkedRuleIds) && c.linkedRuleIds.includes(ruleId)) ||
      all.find((c) => Array.isArray(c.exercises) && c.exercises.some((ex) => ex.rule_id === ruleId)) ||
      null
    );
  }

  async function ensureCustomLoaded() {
    if (customLoaded) return;
    customLoaded = true;
    customChapters = await listCustomChapters();
    if (currentMount) render(currentMount);
  }

  function resetPlayerForChapter(chapter) {
    activeChapter = chapter;
    viewMode = 'player';
    playerStep = 1;
    exerciseIdx = 0;
    exerciseInput = '';
    exerciseHintOpen = false;
    exerciseFeedback = null;
    exerciseAttempt = 0;
    exerciseSelfCheckHint = '';
    sessionStats = { hits: 0, misses: 0, answered: 0 };
  }

  function rememberQuickCheckSentences(items) {
    for (const item of items || []) {
      const s = String(item?.exercise?.sentence || '').trim();
      if (s && !recentQuickCheckSentences.includes(s)) {
        recentQuickCheckSentences.push(s);
      }
    }
    while (recentQuickCheckSentences.length > 24) {
      recentQuickCheckSentences.shift();
    }
  }

  function startOfflineDiagnosticFromPlan() {
    const lang = diagLastOpts?.language || 'all';
    const items = buildVaultWeightedOfflineDiagnostic(getAllChapters(), diagPlan, {
      language: lang,
      maxItems: 6,
    });
    if (!items.length) {
      showToast?.('Noch keine Kapitel für den Offline-Check geladen.');
      return;
    }
    diagItems = items;
    diagIdx = 0;
    diagInput = '';
    diagHintOpen = false;
    diagFeedback = null;
    diagAttempt = 0;
    diagSelfCheckHint = '';
    diagWrongChoice = '';
    diagResults = [];
    diagLoading = false;
    diagError = '';
    diagSource = 'offline_chapters';
    diagModelMeta = null;
    diagSessionId = Date.now().toString(36);
    viewMode = 'diagnostic';
    if (currentMount) render(currentMount);
  }

  async function startDiagnostic(lang = 'all', { focusRuleId = null, forceOffline = false } = {}) {
    const safeLang = lang === 'en' || lang === 'fr' ? lang : 'all';
    diagLastOpts = { language: safeLang, focusRuleId: focusRuleId || null };

    const rules = resolveRules();
    const profile = grammarTracker?.getProfile?.() || {};
    const history = grammarTracker?.getHistory?.() || [];
    diagPlan =
      typeof grammarTracker?.planQuickCheck === 'function'
        ? grammarTracker.planQuickCheck({ language: safeLang, totalSlots: 6, focusRuleId })
        : planVaultQuickCheckSlots({ profile, history, rules, language: safeLang, totalSlots: 6, focusRuleId });

    diagItems = [];
    diagIdx = 0;
    diagInput = '';
    diagHintOpen = false;
    diagFeedback = null;
    diagAttempt = 0;
    diagSelfCheckHint = '';
    diagWrongChoice = '';
    diagResults = [];
    diagError = '';
    diagModelMeta = null;
    diagSessionId = Date.now().toString(36);
    viewMode = 'diagnostic';

    if (forceOffline || !fetchFn || !diagPlan?.slots?.length) {
      startOfflineDiagnosticFromPlan();
      return;
    }

    diagLoading = true;
    diagSource = 'ai';
    if (currentMount) render(currentMount);

    try {
      const res = await fetchFn('/api/grammar/quick-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: safeLang,
          slots: diagPlan.slots,
          rules: rules.map((r) => ({ id: r.id, name: r.name, language: r.language })),
          recentSentences: recentQuickCheckSentences.slice(-18),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !Array.isArray(data.questions) || !data.questions.length) {
        throw new Error(data?.error || `KI-Generator nicht erreichbar (HTTP ${res.status})`);
      }

      const mapped = data.questions.map((q) => {
        const matchedChapter = findChapterForRule(q.rule_id);
        return {
          chapterId: matchedChapter?.id || null,
          chapterTitle: matchedChapter?.title || q.rule_name || q.rule_id,
          language: q.language || matchedChapter?.language || 'en',
          level: matchedChapter?.level || 'B2',
          rule_id: q.rule_id,
          rule_name: q.rule_name || q.rule_id,
          bucket: q.bucket || 'vault',
          reason: q.reason || 'Error-Vault-Fokus',
          persistence_tier: q.persistence_tier || 'none',
          exercise: {
            id: q.id,
            type: q.type || 'cloze',
            rule_id: q.rule_id,
            prompt: q.prompt,
            sentence: q.sentence,
            options: Array.isArray(q.options) ? q.options : [],
            accepted_answers: Array.isArray(q.accepted_answers) ? q.accepted_answers : q.acceptedAnswers || [],
            acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : q.accepted_answers || [],
            hint: q.hint || '',
            explanation: q.explanation || '',
          },
        };
      });

      rememberQuickCheckSentences(mapped);
      diagItems = mapped;
      diagSource = 'ai';
      diagModelMeta = {
        provider: data.provider || 'Server-Router',
        model: data.model || '',
      };
      diagError = '';
    } catch (err) {
      diagItems = [];
      diagError = String(err?.message || 'KI-2-Minuten-Check konnte nicht generiert werden.');
    } finally {
      diagLoading = false;
      if (currentMount) render(currentMount);
    }
  }

  function recordSingleEvaluation(evaluation, sourceId, { sourceKind = 'chapter', weight = 1.0 } = {}) {
    if (!evaluation || !grammarTracker?.recordEvaluations) return null;
    const tracked = grammarTracker.recordEvaluations([evaluation], {
      sourceId,
      sourceKind,
      weight,
    });
    onTracked?.();
    return tracked;
  }

  function resolvePrimaryRuleForChapter(chapter) {
    const rules = (typeof getRules === 'function' ? getRules() : grammarTracker?.getRules?.()) || [];
    const linked = Array.isArray(chapter?.linkedRuleIds) ? chapter.linkedRuleIds : [];
    for (const id of linked) {
      const hit = rules.find((r) => r?.id === id);
      if (hit) return hit;
    }
    return {
      id: linked[0] || chapter?.id || 'GENERAL_GRAMMAR',
      name: chapter?.title || 'Grammatik-Fokus',
      description: chapter?.summaryCard?.coreRule || '',
    };
  }

  /* ---- View: Catalog ---- */
  function renderCatalogView(container) {
    const profile = grammarTracker?.getProfile?.() || {};
    const coldStart = isGrammarProfileColdStart(profile);
    const chapters = getAllChapters();

    // Kaltstart-Banner (prominent bei leerem Profil, sonst kompakt als Diagnose-Einstieg)
    const hero = el('div', coldStart ? 'gc-coldstart gc-coldstart--prominent' : 'gc-coldstart');
    const heroText = el('div', 'gc-coldstart-copy');
    const vaultCount = grammarTracker?.getVaultSummary?.({ language: langFilter })?.windowMistakeCount || 0;
    heroText.appendChild(
      el(
        'h4',
        'gc-coldstart-title',
        coldStart
          ? 'Kaltstart: KI-2-Min.-Grammatik-Check'
          : 'KI-2-Min.-Check aus deinem Error Vault'
      )
    );
    heroText.appendChild(
      el(
        'p',
        'gc-coldstart-desc',
        coldStart
          ? '6 frische Sätze quer durch Englisch & Französisch — dein EWMA-Profil und dein Error Vault starten sofort.'
          : vaultCount > 0
            ? '70 % gezielt aus deinen Error-Vault-Schwerpunkten (Langzeit stärker gewichtet) · 30 % Auffrischung · sanfte 0,5× EWMA-Gewichtung.'
            : 'Erzeuge in Sekunden 6 frische Übungssätze passend zu deinem Grammatik-Profil (0,5× Gewicht).'
      )
    );
    hero.appendChild(heroText);

    const heroActions = el('div', 'gc-coldstart-actions');
    const startDiagBtn = el('button', 'gc-btn-primary', 'KI-2-Min.-Check starten');
    startDiagBtn.type = 'button';
    startDiagBtn.addEventListener('click', () => startDiagnostic(langFilter));
    heroActions.appendChild(startDiagBtn);

    const createBtn = el('button', 'gc-btn-secondary', '+ Eigenes Kapitel');
    createBtn.type = 'button';
    createBtn.addEventListener('click', () => {
      viewMode = 'creator';
      if (currentMount) render(currentMount);
    });
    heroActions.appendChild(createBtn);
    hero.appendChild(heroActions);
    container.appendChild(hero);

    // Filter-Zeile (interaktive Segmented Buttons für Sprache & Status)
    const filterRow = el('div', 'gc-filters');

    const langSeg = el('div', 'gc-seg');
    langSeg.setAttribute('role', 'group');
    langSeg.setAttribute('aria-label', 'Sprache filtern');
    for (const opt of [
      { id: 'all', label: 'Alle' },
      { id: 'en', label: 'Englisch' },
      { id: 'fr', label: 'Französisch' },
    ]) {
      const btn = el('button', `gc-seg-btn${langFilter === opt.id ? ' is-active' : ''}`, opt.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        langFilter = opt.id;
        if (currentMount) render(currentMount);
      });
      langSeg.appendChild(btn);
    }
    filterRow.appendChild(langSeg);

    const statusSeg = el('div', 'gc-seg');
    statusSeg.setAttribute('role', 'group');
    statusSeg.setAttribute('aria-label', 'Lernstatus filtern');
    for (const opt of [
      { id: 'all', label: 'Alle' },
      { id: 'pain', label: 'Baustellen' },
      { id: 'untested', label: 'Offen' },
      { id: 'mastered', label: 'Sitzt' },
    ]) {
      const btn = el('button', `gc-seg-btn${statusFilter === opt.id ? ' is-active' : ''}`, opt.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        statusFilter = opt.id;
        if (currentMount) render(currentMount);
      });
      statusSeg.appendChild(btn);
    }
    filterRow.appendChild(statusSeg);
    container.appendChild(filterRow);

    // Kapitel filtern & sortieren (Baustellen zuerst, dann eigene, dann kuratierte)
    const enriched = chapters
      .map((ch) => ({ chapter: ch, mastery: computeChapterMastery(ch, profile) }))
      .filter(({ chapter, mastery }) => {
        if (langFilter !== 'all' && chapter.language !== langFilter) return false;
        if (statusFilter === 'pain') return mastery.status === 'critical' || mastery.status === 'unstable';
        if (statusFilter === 'untested') return mastery.status === 'untested';
        if (statusFilter === 'mastered') return mastery.status === 'mastered';
        return true;
      })
      .sort((a, b) => {
        const ra = (STATUS_META[a.mastery.status] || STATUS_META.untested).rank;
        const rb = (STATUS_META[b.mastery.status] || STATUS_META.untested).rank;
        if (ra !== rb) return ra - rb;
        if (Boolean(b.chapter.isCustom) !== Boolean(a.chapter.isCustom)) {
          return b.chapter.isCustom ? 1 : -1;
        }
        return 0;
      });

    if (!enriched.length) {
      container.appendChild(
        el(
          'p',
          'gc-empty',
          'Keine Kapitel für diesen Filter gefunden. Wähle „Alle“ oder erstelle ein eigenes Kapitel.'
        )
      );
      return;
    }

    const grid = el('div', 'gc-grid');
    for (const { chapter, mastery } of enriched) {
      const card = el('article', 'gc-card');

      // Ruhige unboxed Metadaten-Zeile (Zero-Pill Discipline)
      const metaTop = el('div', 'gc-card-meta');
      const langTxt = LANG_LABELS[chapter.language] || chapter.language?.toUpperCase() || '';
      const exCount = Array.isArray(chapter.exercises) ? chapter.exercises.length : 0;
      const metaParts = [
        langTxt,
        chapter.level || 'B2',
        `${chapter.estimatedMinutes || 7} Min.`,
        `${exCount} Übungen`,
      ];
      if (chapter.isCustom) metaParts.push('Eigenes Kapitel');
      metaTop.appendChild(el('span', 'gc-meta-line', metaParts.join(' · ')));
      metaTop.appendChild(
        el('span', `gc-status-text gc-status-text--${mastery.status}`, mastery.label)
      );
      card.appendChild(metaTop);

      card.appendChild(el('h4', 'gc-card-title', chapter.title));
      if (chapter.subtitle) {
        card.appendChild(el('p', 'gc-card-sub', chapter.subtitle));
      }

      // Dezente Mastery-Linie + Zahlen (tabular-nums)
      const progWrap = el('div', 'gc-prog-row');
      const bar = el('div', 'gc-bar');
      const fill = el('div', `gc-bar-fill gc-bar-fill--${mastery.status}`);
      fill.style.width = `${mastery.tested ? Math.max(8, mastery.percent) : 0}%`;
      bar.appendChild(fill);
      progWrap.appendChild(bar);
      progWrap.appendChild(
        el(
          'span',
          'gc-prog-nums',
          mastery.tested ? `${mastery.percent} % · ${mastery.hits}✓ / ${mastery.misses}✗` : 'Noch offen'
        )
      );
      card.appendChild(progWrap);

      const foot = el('div', 'gc-card-foot');
      const openBtn = el(
        'button',
        'gc-btn-secondary gc-card-open',
        mastery.status === 'critical' || mastery.status === 'unstable'
          ? 'Gezielt nachlernen'
          : 'Kapitel öffnen'
      );
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        resetPlayerForChapter(chapter);
        if (currentMount) render(currentMount);
      });
      foot.appendChild(openBtn);

      if (chapter.isCustom) {
        const delBtn = el('button', 'gc-btn-ghost', 'Löschen');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          await deleteCustomChapter(chapter.id).catch(() => {});
          customChapters = customChapters.filter((c) => c.id !== chapter.id);
          showToast?.(`Kapitel „${chapter.title}“ gelöscht.`);
          if (currentMount) render(currentMount);
        });
        foot.appendChild(delBtn);
      }

      card.appendChild(foot);
      grid.appendChild(card);
    }

    container.appendChild(grid);
  }

  /* ---- View: 4-Step Chapter Player (UPG-G3) ---- */
  function renderPlayerView(container) {
    const ch = activeChapter;
    if (!ch) {
      viewMode = 'catalog';
      renderCatalogView(container);
      return;
    }

    const wrap = el('div', 'gc-player');

    // Kopfzeile mit Zurück & Kapitel-Meta
    const top = el('div', 'gc-player-top');
    const backBtn = el('button', 'gc-btn-ghost', '← Alle Kapitel');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      viewMode = 'catalog';
      activeChapter = null;
      if (currentMount) render(currentMount);
    });
    top.appendChild(backBtn);
    top.appendChild(
      el(
        'span',
        'gc-meta-line',
        `${LANG_LABELS[ch.language] || ch.language} · ${ch.level || 'B2'} · ${ch.estimatedMinutes || 7} Min.`
      )
    );
    wrap.appendChild(top);

    wrap.appendChild(el('h4', 'gc-player-title', ch.title));
    if (ch.subtitle) wrap.appendChild(el('p', 'gc-player-sub', ch.subtitle));

    // 4-Stufen-Navigation (interaktive Tabs)
    const steps = [
      { id: 1, label: '1. Merkblatt' },
      { id: 2, label: '2. Typische Fallen' },
      { id: 3, label: `3. Übungen (${(ch.exercises || []).length})` },
      { id: 4, label: '4. Live-Drill' },
    ];
    const stepBar = el('div', 'gc-seg gc-stepper');
    for (const st of steps) {
      const btn = el('button', `gc-seg-btn${playerStep === st.id ? ' is-active' : ''}`, st.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        playerStep = st.id;
        if (currentMount) render(currentMount);
      });
      stepBar.appendChild(btn);
    }
    wrap.appendChild(stepBar);

    const stage = el('div', 'gc-stage');
    const sc = ch.summaryCard || {};

    if (playerStep === 1) {
      stage.appendChild(el('h5', 'gc-stage-heading', '1-Minuten-Merkblatt'));
      stage.appendChild(el('p', 'gc-prose', sc.coreRule || 'Keine Kurzregel hinterlegt.'));

      if (sc.formula) {
        const formulaBox = el('div', 'gc-formula');
        formulaBox.appendChild(el('span', 'gc-label', 'Merkformel'));
        formulaBox.appendChild(el('code', 'gc-formula-code', sc.formula));
        stage.appendChild(formulaBox);
      }

      if (Array.isArray(sc.signalWords) && sc.signalWords.length) {
        const sigBlock = el('div', 'gc-signals');
        sigBlock.appendChild(el('span', 'gc-label', 'Signalwörter & Auslöser'));
        sigBlock.appendChild(el('p', 'gc-signal-list', sc.signalWords.join('  ·  ')));
        stage.appendChild(sigBlock);
      }

      const nav = el('div', 'gc-stage-nav');
      const nextBtn = el('button', 'gc-btn-primary', 'Weiter zu Typischen Fallen →');
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => {
        playerStep = 2;
        if (currentMount) render(currentMount);
      });
      nav.appendChild(nextBtn);
      stage.appendChild(nav);
    } else if (playerStep === 2) {
      stage.appendChild(el('h5', 'gc-stage-heading', 'Kontrastbeispiele: Falsch vs. Richtig'));
      const traps = Array.isArray(sc.commonTraps) ? sc.commonTraps : [];
      if (!traps.length) {
        stage.appendChild(el('p', 'gc-empty', 'Für dieses Kapitel sind keine gesonderten Stolperfallen eingetragen.'));
      } else {
        const list = el('div', 'gc-traps');
        for (const trap of traps) {
          const item = el('div', 'gc-trap');
          const wrongRow = el('div', 'gc-trap-line gc-trap-line--wrong');
          wrongRow.appendChild(el('span', 'gc-trap-tag', 'Falsch'));
          wrongRow.appendChild(el('span', 'gc-trap-text', trap.wrong));
          item.appendChild(wrongRow);

          const rightRow = el('div', 'gc-trap-line gc-trap-line--right');
          rightRow.appendChild(el('span', 'gc-trap-tag', 'Richtig'));
          rightRow.appendChild(el('span', 'gc-trap-text', trap.right));
          item.appendChild(rightRow);

          if (trap.why) {
            item.appendChild(el('p', 'gc-trap-why', trap.why));
          }
          list.appendChild(item);
        }
        stage.appendChild(list);
      }

      const nav = el('div', 'gc-stage-nav');
      const prevBtn = el('button', 'gc-btn-ghost', '← Merkblatt');
      prevBtn.type = 'button';
      prevBtn.addEventListener('click', () => {
        playerStep = 1;
        if (currentMount) render(currentMount);
      });
      nav.appendChild(prevBtn);

      const nextBtn = el(
        'button',
        'gc-btn-primary',
        (ch.exercises || []).length ? 'Mikro-Übungen starten →' : 'Zum Live-Drill →'
      );
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => {
        playerStep = (ch.exercises || []).length ? 3 : 4;
        if (currentMount) render(currentMount);
      });
      nav.appendChild(nextBtn);
      stage.appendChild(nav);
    } else if (playerStep === 3) {
      const profileNow = grammarTracker?.getProfile?.() || {};
      const starterBlock = isNewRuleForStarterBlock(ch, profileNow)
        ? buildStarterBlockExercises(ch, 5)
        : null;
      const exercises = starterBlock
        ? starterBlock.exercises
        : Array.isArray(ch.exercises)
          ? ch.exercises
          : [];
      if (!exercises.length) {
        stage.appendChild(el('p', 'gc-empty', 'Dieses Kapitel enthält noch keine Mikro-Übungen.'));
      } else {
        if (starterBlock) {
          const starterBox = el('div', 'gc-starter-banner');
          starterBox.appendChild(
            el(
              'span',
              'gc-label',
              `Einstiegsblock (neue Regel · ${exercises.length} gezielte Einzelaufgaben)`
            )
          );
          starterBox.appendChild(el('p', 'gc-prose', `DE-Kontrastregel: ${starterBlock.deContrastRule}`));
          if (starterBlock.signalHint) {
            starterBox.appendChild(el('p', 'gc-meta-line', starterBlock.signalHint));
          }
          stage.appendChild(starterBox);
        }

        const ex = exercises[Math.min(exerciseIdx, exercises.length - 1)];
        const headRow = el('div', 'gc-ex-head');
        headRow.appendChild(
          el(
            'span',
            'gc-meta-line',
            `Übung ${exerciseIdx + 1} von ${exercises.length} · ${EXERCISE_TYPE_LABELS[ex.type] || 'Übung'}`
          )
        );
        headRow.appendChild(
          el('span', 'gc-prog-nums', `${sessionStats.hits} ✓ / ${sessionStats.misses} ✗`)
        );
        stage.appendChild(headRow);

        stage.appendChild(el('p', 'gc-ex-prompt', ex.prompt));
        stage.appendChild(el('div', 'gc-ex-sentence', ex.sentence));

        const finalizeExercise = (result, { selfCorrected = false } = {}) => {
          exerciseFeedback = { ...result, selfCorrected };
          sessionStats.answered += 1;
          if (result.correct) {
            sessionStats.hits += 1;
            if (selfCorrected) sessionStats.selfCorrected += 1;
          } else {
            sessionStats.misses += 1;
          }
          recordSingleEvaluation(result.evaluation, `chapter:${ch.id}:${ex.id}`, {
            sourceKind: 'chapter',
            weight: 1.0,
          });
          if (currentMount) render(currentMount);
        };

        const form = el('form', 'gc-ex-form');
        const input = el('input', 'gc-input');
        input.type = 'text';
        input.value = exerciseInput;
        input.placeholder =
          exerciseAttempt === 1 ? 'Korrigierte Antwort für den 2. Versuch eintippen…' : 'Antwort eintippen…';
        input.disabled = Boolean(exerciseFeedback);
        input.setAttribute('aria-label', 'Deine Antwort');
        input.addEventListener('input', (e) => {
          exerciseInput = e.target.value;
        });
        form.appendChild(input);

        const actions = el('div', 'gc-ex-actions');
        if (!exerciseFeedback) {
          if (ex.hint && !exerciseHintOpen && exerciseAttempt === 0) {
            const hintBtn = el('button', 'gc-btn-ghost', 'Hinweis zeigen');
            hintBtn.type = 'button';
            hintBtn.addEventListener('click', () => {
              exerciseHintOpen = true;
              if (currentMount) render(currentMount);
            });
            actions.appendChild(hintBtn);
          }

          if (exerciseAttempt === 1) {
            const revealBtn = el('button', 'gc-btn-ghost', 'Musterlösung zeigen');
            revealBtn.type = 'button';
            revealBtn.addEventListener('click', () => {
              const res = evaluateChapterExercise(ex, exerciseInput);
              finalizeExercise(res, { selfCorrected: false });
            });
            actions.appendChild(revealBtn);
          }

          const checkBtn = el(
            'button',
            'gc-btn-primary',
            exerciseAttempt === 1 ? '2. Versuch prüfen' : 'Antwort prüfen'
          );
          checkBtn.type = 'submit';
          actions.appendChild(checkBtn);
        } else {
          const isLast = exerciseIdx + 1 >= exercises.length;
          const nextBtn = el(
            'button',
            'gc-btn-primary',
            isLast ? 'Auswertung & Live-Drill →' : 'Nächste Übung →'
          );
          nextBtn.type = 'button';
          nextBtn.addEventListener('click', () => {
            if (isLast) {
              playerStep = 4;
            } else {
              exerciseIdx += 1;
              exerciseInput = '';
              exerciseHintOpen = false;
              exerciseAttempt = 0;
              exerciseSelfCheckHint = '';
              exerciseFeedback = null;
            }
            if (currentMount) render(currentMount);
          });
          actions.appendChild(nextBtn);
        }
        form.appendChild(actions);

        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          if (exerciseFeedback) return;
          if (!String(exerciseInput || '').trim()) {
            showToast?.('Bitte erst eine Antwort eintippen.');
            return;
          }
          const result = evaluateChapterExercise(ex, exerciseInput);
          const step = resolveSelfCorrectionStep({
            result,
            attemptCount: exerciseAttempt,
            exercise: ex,
          });
          if (step.phase === 'retry') {
            exerciseAttempt = 1;
            exerciseSelfCheckHint = step.hintText;
            if (currentMount) render(currentMount);
            return;
          }
          finalizeExercise(result, { selfCorrected: step.selfCorrected });
        });
        stage.appendChild(form);

        if (exerciseAttempt === 1 && !exerciseFeedback) {
          const retryBox = el('div', 'gc-selfcorrect-box');
          retryBox.appendChild(el('strong', 'gc-feedback-head', 'Fast — prüfe zuerst selbst (2. Versuch):'));
          retryBox.appendChild(el('p', 'gc-feedback-line', exerciseSelfCheckHint));
          stage.appendChild(retryBox);
        } else if (exerciseHintOpen && ex.hint && !exerciseFeedback) {
          stage.appendChild(el('p', 'gc-hint-box', `Hinweis: ${ex.hint}`));
        }

        if (exerciseFeedback) {
          const fb = el(
            'div',
            `gc-feedback ${exerciseFeedback.correct ? 'gc-feedback--ok' : 'gc-feedback--miss'}`
          );
          fb.appendChild(
            el(
              'strong',
              'gc-feedback-head',
              exerciseFeedback.selfCorrected
                ? 'Selbst korrigiert — stark erkannt und im EWMA-Profil gewertet'
                : exerciseFeedback.correct
                  ? 'Richtig — im EWMA-Profil gewertet'
                  : 'Noch nicht ganz — im EWMA-Profil vermerkt'
            )
          );
          if (!exerciseFeedback.correct && exerciseFeedback.expected) {
            fb.appendChild(el('p', 'gc-feedback-line', `Musterlösung: ${exerciseFeedback.expected}`));
          }
          if (exerciseFeedback.explanation) {
            fb.appendChild(el('p', 'gc-feedback-line', exerciseFeedback.explanation));
          }
          stage.appendChild(fb);
        }
      }
    } else if (playerStep === 4) {
      const profile = grammarTracker?.getProfile?.() || {};
      const mastery = computeChapterMastery(ch, profile);

      stage.appendChild(el('h5', 'gc-stage-heading', 'Kapitel-Abschluss & Sprech-Transfer'));
      const summary = el('div', 'gc-finish-box');
      summary.appendChild(
        el(
          'p',
          'gc-prose',
          sessionStats.answered > 0
            ? `Du hast ${sessionStats.hits} von ${sessionStats.answered} Übungen gelöst${
                sessionStats.selfCorrected ? ` (davon ${sessionStats.selfCorrected}× per Selbstkorrektur)` : ''
              }. Dein Grammatik-Profil wurde direkt aktualisiert (${mastery.percent} % · ${mastery.label}).`
            : `Aktueller Kapitel-Stand im EWMA-Profil: ${mastery.tested ? `${mastery.percent} % (${mastery.label})` : 'Noch offen'}.`
        )
      );
      summary.appendChild(
        el(
          'p',
          'gc-meta-line',
          'Im Live-Drill trainierst du genau diese Regel frei im Gespräch mit dem KI-Sprachcoach.'
        )
      );
      stage.appendChild(summary);

      const nav = el('div', 'gc-stage-nav');
      const retryBtn = el('button', 'gc-btn-secondary', 'Übungen nochmal');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', () => {
        exerciseIdx = 0;
        exerciseInput = '';
        exerciseHintOpen = false;
        exerciseAttempt = 0;
        exerciseSelfCheckHint = '';
        exerciseFeedback = null;
        sessionStats = { hits: 0, misses: 0, answered: 0, selfCorrected: 0 };
        playerStep = 3;
        if (currentMount) render(currentMount);
      });
      nav.appendChild(retryBtn);

      const drillBtn = el('button', 'gc-btn-primary', 'Live-Drill zu diesem Kapitel starten');
      drillBtn.type = 'button';
      drillBtn.addEventListener('click', () => {
        const primaryRule = resolvePrimaryRuleForChapter(ch);
        onStartDrill?.(primaryRule);
      });
      nav.appendChild(drillBtn);
      stage.appendChild(nav);
    }

    wrap.appendChild(stage);
    container.appendChild(wrap);
  }

  /* ---- View: KI-2-Minuten-Check mit 70/30 Error-Vault-Anbindung + UPG-L7 Selbstkorrektur ---- */
  function submitDiagnosticAnswer(item, rawAnswer, { revealRequested = false } = {}) {
    if (diagFeedback) return;
    const ex = item.exercise;
    const cleanRaw = String(rawAnswer || '').trim();
    const result = evaluateChapterExercise(ex, cleanRaw);
    const step = resolveSelfCorrectionStep({
      result,
      attemptCount: diagAttempt,
      exercise: ex,
      revealRequested: revealRequested || !cleanRaw,
    });

    if (step.phase === 'retry') {
      diagAttempt = 1;
      diagWrongChoice = cleanRaw;
      diagSelfCheckHint = step.hintText;
      if (currentMount) render(currentMount);
      return;
    }

    const tracked = recordSingleEvaluation(
      result.evaluation,
      `quick_check:${diagSessionId}:${item.rule_id || item.chapterId || 'rule'}`,
      {
        sourceKind: 'quick_check',
        weight: QUICK_CHECK_WEIGHT,
      }
    );
    const delta = tracked?.deltas?.[0] || null;
    diagFeedback = {
      ...result,
      selfCorrected: step.selfCorrected,
      delta,
      chosenAnswer: cleanRaw,
    };
    diagResults.push({
      ...item,
      correct: result.correct,
      selfCorrected: step.selfCorrected,
      userAnswer: cleanRaw,
      expected: result.expected,
      delta,
    });
    if (currentMount) render(currentMount);
  }

  function renderDiagnosticView(container) {
    const wrap = el('div', 'gc-player');

    const top = el('div', 'gc-player-top');
    const backBtn = el('button', 'gc-btn-ghost', '← Zurück');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      viewMode = 'catalog';
      if (currentMount) render(currentMount);
    });
    top.appendChild(backBtn);

    const topRight = el('div', 'gc-diag-top-actions');
    const modeLabel =
      diagSource === 'offline_chapters'
        ? 'Offline-Check (Kapitel-Pool) · Gewicht 0,5×'
        : diagModelMeta?.model
          ? `KI-2-Min.-Check · ${diagModelMeta.model} · Gewicht 0,5×`
          : 'KI-2-Min.-Check · Gewicht 0,5×';
    topRight.appendChild(el('span', 'gc-meta-line', modeLabel));

    if (!diagLoading) {
      const regenBtn = el('button', 'gc-btn-ghost gc-regen-btn', 'Neu per KI generieren');
      regenBtn.type = 'button';
      regenBtn.addEventListener('click', () => {
        startDiagnostic(diagLastOpts.language, { focusRuleId: diagLastOpts.focusRuleId });
      });
      topRight.appendChild(regenBtn);
    }
    top.appendChild(topRight);
    wrap.appendChild(top);

    // Transparente 70/30-Mix-Leiste
    if (diagPlan?.summaryText) {
      const mixBar = el('div', 'gc-mix-banner');
      mixBar.appendChild(el('span', 'gc-mix-text', diagPlan.summaryText));
      if (diagSource === 'offline_chapters') {
        mixBar.appendChild(el('span', 'gc-meta-line', 'Offline-Modus (Kapitel-Aufgaben, keine KI-Ausgabe)'));
      }
      wrap.appendChild(mixBar);
    }

    const stage = el('div', 'gc-stage');

    if (diagLoading) {
      const loadBox = el('div', 'gc-diag-loading');
      loadBox.appendChild(el('h5', 'gc-stage-heading', 'Frische 2-Min.-Aufgaben werden per KI erzeugt…'));
      loadBox.appendChild(
        el(
          'p',
          'gc-prose',
          'Der Server-Modell-Router erstellt 6 neue Sätze passend zu deinem Error-Vault-Mix (ohne alte Sätze zu wiederholen).'
        )
      );
      if (diagPlan?.slots?.length) {
        const names = [...new Set(diagPlan.slots.map((s) => s.rule_name).filter(Boolean))];
        loadBox.appendChild(el('p', 'gc-meta-line', `Geplante Regeln: ${names.join(' · ')}`));
      }
      stage.appendChild(loadBox);
    } else if (diagError && !diagItems.length) {
      const errBox = el('div', 'gc-diag-error');
      errBox.appendChild(el('h5', 'gc-stage-heading', 'KI-Generierung momentan nicht erreichbar'));
      errBox.appendChild(el('p', 'gc-prose', diagError));
      errBox.appendChild(
        el(
          'p',
          'gc-meta-line',
          'Du kannst es erneut versuchen oder explizit einen 70/30-gewichteten Offline-Check aus deinen bestehenden Grammatik-Kapiteln starten.'
        )
      );

      const errNav = el('div', 'gc-stage-nav');
      const retryBtn = el('button', 'gc-btn-primary', 'Erneut per KI versuchen');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', () => {
        startDiagnostic(diagLastOpts.language, { focusRuleId: diagLastOpts.focusRuleId });
      });
      errNav.appendChild(retryBtn);

      const offlineBtn = el('button', 'gc-btn-secondary', 'Offline-Check aus deinen Kapiteln starten');
      offlineBtn.type = 'button';
      offlineBtn.addEventListener('click', () => startOfflineDiagnosticFromPlan());
      errNav.appendChild(offlineBtn);
      errBox.appendChild(errNav);
      stage.appendChild(errBox);
    } else if (diagIdx >= diagItems.length) {
      const hits = diagResults.filter((r) => r.correct).length;
      const misses = diagResults.filter((r) => !r.correct);
      stage.appendChild(el('h5', 'gc-stage-heading', '2-Minuten-Check abgeschlossen'));
      stage.appendChild(
        el(
          'p',
          'gc-prose',
          `Ergebnis: ${hits} von ${diagItems.length} richtig. Alle Antworten wurden sanft gewichtet (0,5×) in dein EWMA-Profil übernommen${
            misses.length ? ` — ${misses.length} Fehler im Error Vault gespeichert.` : '.'
          }`
        )
      );

      if (diagResults.length) {
        const recap = el('div', 'gc-finish-box');
        recap.appendChild(el('span', 'gc-label', 'EWMA- & Error-Vault-Abgleich (0,5× Gewicht)'));
        for (const r of diagResults) {
          const row = el('div', 'gc-rec-row');
          const left = el('div', 'gc-rec-copy');
          const beforePct = r.delta ? Math.round(r.delta.before * 100) : null;
          const afterPct = r.delta ? Math.round(r.delta.after * 100) : null;
          const deltaStr =
            beforePct != null && afterPct != null ? `EWMA ${beforePct} % → ${afterPct} %` : '';
          left.appendChild(
            el(
              'span',
              'gc-rec-title',
              `${r.correct ? '✓' : '✗'} ${r.rule_name || r.chapterTitle} (${LANG_LABELS[r.language] || r.language})`
            )
          );
          const subParts = [deltaStr];
          if (!r.correct) subParts.push(`Lösung: ${r.expected}`);
          if (r.delta?.slip) subParts.push('Flüchtigkeitsfehler');
          left.appendChild(el('span', 'gc-meta-line', subParts.filter(Boolean).join(' · ')));
          row.appendChild(left);

          if (!r.correct && r.chapterId) {
            const openBtn = el('button', 'gc-btn-secondary', 'Kapitel üben');
            openBtn.type = 'button';
            openBtn.addEventListener('click', () => {
              const target = getAllChapters().find((c) => c.id === r.chapterId);
              if (target) {
                resetPlayerForChapter(target);
                if (currentMount) render(currentMount);
              }
            });
            row.appendChild(openBtn);
          }
          recap.appendChild(row);
        }
        stage.appendChild(recap);
      }

      const nav = el('div', 'gc-stage-nav');
      const regenBtn = el('button', 'gc-btn-primary', 'Neu per KI generieren');
      regenBtn.type = 'button';
      regenBtn.addEventListener('click', () => {
        startDiagnostic(diagLastOpts.language, { focusRuleId: diagLastOpts.focusRuleId });
      });
      nav.appendChild(regenBtn);

      if (typeof onOpenVault === 'function') {
        const vaultBtn = el('button', 'gc-btn-secondary', 'Error Vault öffnen');
        vaultBtn.type = 'button';
        vaultBtn.addEventListener('click', () => onOpenVault());
        nav.appendChild(vaultBtn);
      }

      const doneBtn = el('button', 'gc-btn-ghost', 'Zur Kapitel-Übersicht');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => {
        viewMode = 'catalog';
        if (currentMount) render(currentMount);
      });
      nav.appendChild(doneBtn);
      stage.appendChild(nav);
    } else {
      const item = diagItems[diagIdx];
      const ex = item.exercise;
      const isMcq = ex.type === 'mcq' && Array.isArray(ex.options) && ex.options.length >= 2;

      const headRow = el('div', 'gc-ex-head');
      const focusTag =
        item.bucket === 'vault' || item.bucket === 'focus'
          ? item.persistence_tier === 'long_term'
            ? 'Error Vault · Langzeit'
            : 'Error Vault'
          : item.bucket === 'refresh'
            ? 'Auffrischung'
            : 'Einstufung';
      headRow.appendChild(
        el(
          'span',
          'gc-meta-line',
          `Frage ${diagIdx + 1} von ${diagItems.length} · ${LANG_LABELS[item.language] || item.language} · ${item.rule_name || item.chapterTitle} · ${focusTag}`
        )
      );
      stage.appendChild(headRow);

      stage.appendChild(el('p', 'gc-ex-prompt', ex.prompt));
      stage.appendChild(el('div', 'gc-ex-sentence', ex.sentence));

      if (isMcq) {
        const mcqGrid = el('div', 'gc-mcq-grid');
        for (const opt of ex.options) {
          const isChosen = diagFeedback && normalizeGrammarAnswer(diagFeedback.chosenAnswer) === normalizeGrammarAnswer(opt);
          const isWrongTry1 =
            !diagFeedback &&
            diagAttempt === 1 &&
            normalizeGrammarAnswer(diagWrongChoice) === normalizeGrammarAnswer(opt);
          const isCorrectOpt =
            diagFeedback &&
            (ex.accepted_answers || ex.acceptedAnswers || []).some(
              (a) => normalizeGrammarAnswer(a) === normalizeGrammarAnswer(opt)
            );
          let cls = 'gc-mcq-btn';
          if (diagFeedback) {
            if (isCorrectOpt) cls += ' is-correct';
            else if (isChosen) cls += ' is-wrong';
          } else if (isWrongTry1) {
            cls += ' is-wrong';
          }
          const btn = el('button', cls, opt);
          btn.type = 'button';
          btn.disabled = Boolean(diagFeedback) || isWrongTry1;
          btn.addEventListener('click', () => submitDiagnosticAnswer(item, opt));
          mcqGrid.appendChild(btn);
        }
        stage.appendChild(mcqGrid);

        const actions = el('div', 'gc-ex-actions');
        if (!diagFeedback) {
          if (ex.hint && !diagHintOpen && diagAttempt === 0) {
            const hintBtn = el('button', 'gc-btn-ghost', 'Hinweis zeigen');
            hintBtn.type = 'button';
            hintBtn.addEventListener('click', () => {
              diagHintOpen = true;
              if (currentMount) render(currentMount);
            });
            actions.appendChild(hintBtn);
          }
          const skipBtn = el(
            'button',
            'gc-btn-ghost',
            diagAttempt === 1 ? 'Musterlösung zeigen' : 'Weiß ich nicht'
          );
          skipBtn.type = 'button';
          skipBtn.addEventListener('click', () =>
            submitDiagnosticAnswer(item, diagAttempt === 1 ? diagWrongChoice : '', { revealRequested: true })
          );
          actions.appendChild(skipBtn);
        } else {
          const nextBtn = el(
            'button',
            'gc-btn-primary',
            diagIdx + 1 >= diagItems.length ? 'Auswertung anzeigen →' : 'Nächste Frage →'
          );
          nextBtn.type = 'button';
          nextBtn.addEventListener('click', () => {
            diagIdx += 1;
            diagInput = '';
            diagHintOpen = false;
            diagAttempt = 0;
            diagSelfCheckHint = '';
            diagWrongChoice = '';
            diagFeedback = null;
            if (currentMount) render(currentMount);
          });
          actions.appendChild(nextBtn);
        }
        stage.appendChild(actions);
      } else {
        const form = el('form', 'gc-ex-form');
        const input = el('input', 'gc-input');
        input.type = 'text';
        input.value = diagInput;
        input.placeholder =
          diagAttempt === 1
            ? 'Korrigierte Antwort für den 2. Versuch eintippen…'
            : 'Antwort eintippen (Kurz- & Langformen werden erkannt)…';
        input.disabled = Boolean(diagFeedback);
        input.setAttribute('aria-label', 'Diagnose-Antwort');
        input.addEventListener('input', (e) => {
          diagInput = e.target.value;
        });
        form.appendChild(input);

        const actions = el('div', 'gc-ex-actions');
        if (!diagFeedback) {
          if (ex.hint && !diagHintOpen && diagAttempt === 0) {
            const hintBtn = el('button', 'gc-btn-ghost', 'Hinweis zeigen');
            hintBtn.type = 'button';
            hintBtn.addEventListener('click', () => {
              diagHintOpen = true;
              if (currentMount) render(currentMount);
            });
            actions.appendChild(hintBtn);
          }

          const skipBtn = el(
            'button',
            'gc-btn-ghost',
            diagAttempt === 1 ? 'Musterlösung zeigen' : 'Weiß ich nicht'
          );
          skipBtn.type = 'button';
          skipBtn.addEventListener('click', () =>
            submitDiagnosticAnswer(item, diagAttempt === 1 ? diagInput : '', { revealRequested: true })
          );
          actions.appendChild(skipBtn);

          const checkBtn = el('button', 'gc-btn-primary', diagAttempt === 1 ? '2. Versuch prüfen' : 'Prüfen');
          checkBtn.type = 'submit';
          actions.appendChild(checkBtn);
        } else {
          const nextBtn = el(
            'button',
            'gc-btn-primary',
            diagIdx + 1 >= diagItems.length ? 'Auswertung anzeigen →' : 'Nächste Frage →'
          );
          nextBtn.type = 'button';
          nextBtn.addEventListener('click', () => {
            diagIdx += 1;
            diagInput = '';
            diagHintOpen = false;
            diagAttempt = 0;
            diagSelfCheckHint = '';
            diagWrongChoice = '';
            diagFeedback = null;
            if (currentMount) render(currentMount);
          });
          actions.appendChild(nextBtn);
        }
        form.appendChild(actions);

        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          if (diagFeedback) return;
          submitDiagnosticAnswer(item, diagInput);
        });
        stage.appendChild(form);
      }

      if (diagAttempt === 1 && !diagFeedback) {
        const retryBox = el('div', 'gc-selfcorrect-box');
        retryBox.appendChild(el('strong', 'gc-feedback-head', 'Erst selbst prüfen (2. Versuch):'));
        retryBox.appendChild(el('p', 'gc-feedback-line', diagSelfCheckHint));
        stage.appendChild(retryBox);
      } else if (diagHintOpen && ex.hint && !diagFeedback) {
        stage.appendChild(el('p', 'gc-hint-box', `Hinweis: ${ex.hint}`));
      }

      if (diagFeedback) {
        const fb = el('div', `gc-feedback ${diagFeedback.correct ? 'gc-feedback--ok' : 'gc-feedback--miss'}`);
        fb.appendChild(
          el(
            'strong',
            'gc-feedback-head',
            diagFeedback.selfCorrected
              ? 'Selbst korrigiert — sanft (0,5×) im EWMA-Profil gestärkt'
              : diagFeedback.correct
                ? 'Richtig — sanft (0,5×) im EWMA-Profil gestärkt'
                : `Lösung: ${diagFeedback.expected} — im Error Vault vermerkt (0,5×)`
          )
        );
        if (!diagFeedback.correct && diagFeedback.acceptedAnswers?.length > 1) {
          fb.appendChild(
            el(
              'p',
              'gc-feedback-line',
              `Ebenfalls gültig: ${diagFeedback.acceptedAnswers.slice(1, 4).join(' / ')}`
            )
          );
        }
        if (diagFeedback.explanation) {
          fb.appendChild(el('p', 'gc-feedback-line', diagFeedback.explanation));
        }
        if (diagFeedback.delta) {
          const beforePct = Math.round(diagFeedback.delta.before * 100);
          const afterPct = Math.round(diagFeedback.delta.after * 100);
          fb.appendChild(
            el(
              'p',
              'gc-meta-line',
              diagFeedback.delta.slip
                ? `EWMA ${beforePct} % unverändert (Flüchtigkeitsfehler-Schutz aktiv)`
                : `EWMA ${beforePct} % → ${afterPct} % (Gewichtung 0,5×)`
            )
          );
        }
        stage.appendChild(fb);
      }
    }

    wrap.appendChild(stage);
    container.appendChild(wrap);
  }

  /* ---- View: Custom Chapter Generator (UPG-G4) ---- */
  function renderCreatorView(container) {
    const wrap = el('div', 'gc-player');

    const top = el('div', 'gc-player-top');
    const backBtn = el('button', 'gc-btn-ghost', '← Zurück zu Kapiteln');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      viewMode = 'catalog';
      if (currentMount) render(currentMount);
    });
    top.appendChild(backBtn);
    top.appendChild(el('span', 'gc-meta-line', 'Eigenes Kapitel (IndexedDB)'));
    wrap.appendChild(top);

    wrap.appendChild(el('h4', 'gc-player-title', 'Eigenes Grammatik-Kapitel erstellen'));
    wrap.appendChild(
      el(
        'p',
        'gc-player-sub',
        'Lade ein Foto vom Tafelbild / Arbeitsblatt hoch oder gib dein Thema ein — daraus entsteht ein Merkblatt mit 5–6 interaktiven Übungen.'
      )
    );

    const form = el('form', 'gc-creator-form');

    const row = el('div', 'gc-creator-row');
    const topicField = el('label', 'gc-field');
    topicField.appendChild(el('span', 'gc-label', 'Thema / Kapitelname'));
    const topicInput = el('input', 'gc-input');
    topicInput.type = 'text';
    topicInput.placeholder = 'z. B. Inversion nach negativen Adverbien oder Gérondif';
    topicInput.value = creatorTopic;
    topicInput.disabled = creatorBusy;
    topicInput.addEventListener('input', (e) => {
      creatorTopic = e.target.value;
    });
    topicField.appendChild(topicInput);
    row.appendChild(topicField);

    const langField = el('label', 'gc-field');
    langField.appendChild(el('span', 'gc-label', 'Sprache'));
    const langSelect = el('select', 'gc-input');
    langSelect.disabled = creatorBusy;
    for (const [val, lbl] of [
      ['en', 'Englisch'],
      ['fr', 'Französisch'],
    ]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      if (creatorLang === val) opt.selected = true;
      langSelect.appendChild(opt);
    }
    langSelect.addEventListener('change', (e) => {
      creatorLang = e.target.value === 'fr' ? 'fr' : 'en';
    });
    langField.appendChild(langSelect);
    row.appendChild(langField);
    form.appendChild(row);

    const notesField = el('label', 'gc-field');
    notesField.appendChild(el('span', 'gc-label', 'Optionale Stichpunkte / Hefteintrag'));
    const notesArea = el('textarea', 'gc-textarea');
    notesArea.rows = 3;
    notesArea.placeholder = 'Optional: Regeln, Beispielsätze oder Besonderheiten aus dem Unterricht…';
    notesArea.value = creatorNotes;
    notesArea.disabled = creatorBusy;
    notesArea.addEventListener('input', (e) => {
      creatorNotes = e.target.value;
    });
    notesField.appendChild(notesArea);
    form.appendChild(notesField);

    // Optionaler Foto-Upload (Tafelbild / Arbeitsblatt)
    const uploadBox = el('div', 'gc-upload-row');
    const fileLabel = el('label', 'gc-btn-secondary', creatorImageName ? `Foto: ${creatorImageName.slice(0, 24)}` : 'Foto von Arbeitsblatt / Tafel wählen');
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.className = 'gc-file-hidden';
    fileInput.disabled = creatorBusy;
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        creatorImageUrl = await readFileAsCompressedDataUrl(file);
        creatorImageName = file.name;
        if (currentMount) render(currentMount);
      } catch (err) {
        showToast?.(err?.message || 'Foto konnte nicht verarbeitet werden.');
      }
    });
    fileLabel.appendChild(fileInput);
    uploadBox.appendChild(fileLabel);

    if (creatorImageUrl) {
      const rmBtn = el('button', 'gc-btn-ghost', 'Foto entfernen');
      rmBtn.type = 'button';
      rmBtn.disabled = creatorBusy;
      rmBtn.addEventListener('click', () => {
        creatorImageUrl = '';
        creatorImageName = '';
        if (currentMount) render(currentMount);
      });
      uploadBox.appendChild(rmBtn);
    }
    form.appendChild(uploadBox);

    const actions = el('div', 'gc-stage-nav');
    const submitBtn = el(
      'button',
      'gc-btn-primary',
      creatorBusy ? 'Kapitel wird erstellt…' : 'Kapitel erstellen & speichern'
    );
    submitBtn.type = 'submit';
    submitBtn.disabled = creatorBusy;
    actions.appendChild(submitBtn);
    form.appendChild(actions);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (creatorBusy) return;
      if (!creatorTopic.trim() && !creatorNotes.trim() && !creatorImageUrl) {
        showToast?.('Bitte Thema eingeben, Notizen einfügen oder ein Foto wählen.');
        return;
      }
      creatorBusy = true;
      if (currentMount) render(currentMount);
      try {
        const rules = (typeof getRules === 'function' ? getRules() : grammarTracker?.getRules?.()) || [];
        const { chapter, source } = await generateCustomGrammarChapter({
          topic: creatorTopic,
          language: creatorLang,
          notesText: creatorNotes,
          imageDataUrl: creatorImageUrl,
          rules,
          getSettings,
        });
        await saveCustomChapter(chapter).catch(() => {});
        customChapters = [chapter, ...customChapters.filter((c) => c.id !== chapter.id)];
        creatorTopic = '';
        creatorNotes = '';
        creatorImageUrl = '';
        creatorImageName = '';
        showToast?.(
          source === 'gemini'
            ? `Kapitel „${chapter.title}“ mit ${chapter.exercises.length} Übungen erstellt.`
            : `Kapitel „${chapter.title}“ lokal gespeichert.`
        );
        resetPlayerForChapter(chapter);
      } catch (err) {
        showToast?.(err?.message || 'Kapitel konnte nicht erstellt werden.');
      } finally {
        creatorBusy = false;
        if (currentMount) render(currentMount);
      }
    });

    wrap.appendChild(form);
    container.appendChild(wrap);
  }

  function render(mountEl) {
    if (!mountEl) return;
    currentMount = mountEl;
    ensureCustomLoaded();

    const root = el('div', 'gc-root');
    if (viewMode === 'player') {
      renderPlayerView(root);
    } else if (viewMode === 'diagnostic') {
      renderDiagnosticView(root);
    } else if (viewMode === 'creator') {
      renderCreatorView(root);
    } else {
      renderCatalogView(root);
    }
    mountEl.replaceChildren(root);
  }

  return {
    render,
    openCatalog() {
      viewMode = 'catalog';
      if (currentMount) render(currentMount);
    },
    openChapterByRuleId(ruleId) {
      const target = findChapterForRule(ruleId);
      if (target) {
        resetPlayerForChapter(target);
        if (currentMount) render(currentMount);
        return true;
      }
      viewMode = 'catalog';
      if (currentMount) render(currentMount);
      return false;
    },
    startDiagnostic,
  };
}

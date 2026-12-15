/**
 * server-grammar-engine.mjs — Server-seitiger KI-Generator für den 2-Minuten-Grammatik-Check
 * und den optionalen Error-Vault-Muster-Coach.
 *
 * WICHTIG:
 * - KEINE fest codierten Modellnamen! Nutzt ausschließlich den bestehenden `.env`-konfigurierbaren
 *   Server-Modell-Router (`buildProviderCatalog` + `invokeStructuredDeckLlm` aus `server-deck-engine.mjs`).
 * - Lücken-/Korrekturaufgaben erzwingen `accepted_answers[]` (inkl. Kurz- & Langformen wie `don't` / `do not`).
 * - Strenge JSON-Validierung & Duplikat-Filter gegen bereits gezeigte Sätze der aktuellen Sitzung.
 * - Der Muster-Coach formuliert nur regelübergreifende Verständnislücken und verändert niemals lokale Zähler.
 */

import { buildProviderCatalog, invokeStructuredDeckLlm } from './server-deck-engine.mjs';

const VALID_QUESTION_TYPES = new Set(['cloze', 'spot_fix', 'mcq']);

function normalizeTextForDedupe(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[’‘`´ʼ]/g, "'")
    .replace(/[\u00A0\u200B]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function extractJsonObject(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const match = candidate.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

/**
 * Wählt das schnelle (Batch/Fast) oder Qualitäts-Modell (Primary) dynamisch aus dem
 * `.env`-konfigurierten Server-Katalog — ohne fest codierte Modellnamen.
 */
export function resolveConfiguredGrammarModel({ preference = 'fast', provider = '', model = '' } = {}, envObj = process.env) {
  const catalog = buildProviderCatalog(envObj);
  const available = (catalog.models || []).filter((m) => m.available);
  if (!available.length) {
    return { provider: '', model: '', available: false, catalog };
  }

  if (provider && model) {
    const exact = available.find((m) => m.provider === provider && m.id === model);
    if (exact) return { provider: exact.provider, model: exact.id, available: true, catalog };
  }

  if (preference === 'fast') {
    const batch = available.find((m) => m.isDefaultBatch) || available.find((m) => m.tier === 'batch');
    if (batch) return { provider: batch.provider, model: batch.id, available: true, catalog };
  }

  const primary = available.find((m) => m.isDefaultPrimary) || available[0];
  return { provider: primary.provider, model: primary.id, available: true, catalog };
}

/**
 * Validiert und normalisiert KI-generierte 2-Minuten-Check-Fragen.
 * Stellt sicher, dass jede Aufgabe gültige `rule_id`, eindeutige Sätze und
 * `accepted_answers[]` (plus Alias `acceptedAnswers[]`) besitzt.
 */
export function validateQuickCheckQuestions(
  rawJson,
  { slots = [], rules = [], recentSentences = [] } = {}
) {
  const rawItems = Array.isArray(rawJson?.questions)
    ? rawJson.questions
    : Array.isArray(rawJson)
      ? rawJson
      : [];

  const ruleMap = new Map((Array.isArray(rules) ? rules : []).map((r) => [r.id, r]));
  const slotByRule = new Map();
  for (const s of Array.isArray(slots) ? slots : []) {
    if (!s?.rule_id) continue;
    if (!slotByRule.has(s.rule_id)) slotByRule.set(s.rule_id, []);
    slotByRule.get(s.rule_id).push(s);
  }

  const seenSentences = new Set(
    (Array.isArray(recentSentences) ? recentSentences : [])
      .map((s) => normalizeTextForDedupe(s))
      .filter(Boolean)
  );

  const valid = [];
  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || typeof item !== 'object') continue;

    const fallbackSlot = slots[i] || slots[valid.length] || null;
    let ruleId = String(item.rule_id || '').trim();
    if (!ruleId || (ruleMap.size > 0 && !ruleMap.has(ruleId))) {
      ruleId = fallbackSlot?.rule_id || '';
    }
    if (!ruleId) continue;

    const sentence = String(item.sentence || '').trim();
    if (!sentence || sentence.length < 8) continue;

    const dedupeKey = normalizeTextForDedupe(sentence);
    if (seenSentences.has(dedupeKey)) continue;

    const rawType = String(item.type || '').trim().toLowerCase();
    const type = VALID_QUESTION_TYPES.has(rawType) ? rawType : Array.isArray(item.options) && item.options.length >= 2 ? 'mcq' : 'cloze';

    const rawAccepted = Array.isArray(item.accepted_answers)
      ? item.accepted_answers
      : Array.isArray(item.acceptedAnswers)
        ? item.acceptedAnswers
        : typeof item.answer === 'string' && item.answer.trim()
          ? [item.answer]
          : [];

    const acceptedSet = [];
    const pushAccepted = (val) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      const norm = normalizeTextForDedupe(clean);
      if (!acceptedSet.some((existing) => normalizeTextForDedupe(existing) === norm)) {
        acceptedSet.push(clean);
      }
    };
    for (const ans of rawAccepted) pushAccepted(ans);

    let options = [];
    if (type === 'mcq') {
      options = (Array.isArray(item.options) ? item.options : [])
        .map((o) => String(o || '').trim())
        .filter(Boolean)
        .slice(0, 4);
      if (options.length < 2) continue;
      if (!acceptedSet.length && Number.isInteger(item.correct_index) && options[item.correct_index]) {
        pushAccepted(options[item.correct_index]);
      }
      // Falls accepted_answer nicht wörtlich in options vorkommt, versuche Normalisierungs-Match
      if (acceptedSet.length) {
        const matchedOpt = options.find((opt) =>
          acceptedSet.some((acc) => normalizeTextForDedupe(acc) === normalizeTextForDedupe(opt))
        );
        if (!matchedOpt) {
          // Korrekte Option an Position 0 oder als 4. Option sichern, damit Frage lösbar bleibt
          options = [acceptedSet[0], ...options.slice(0, 3)];
        }
      }
    }

    if (!acceptedSet.length) continue;

    const slotList = slotByRule.get(ruleId);
    const matchedSlot = slotList?.length ? slotList.shift() : fallbackSlot;
    const ruleObj = ruleMap.get(ruleId);
    const lang =
      item.language === 'fr' || item.language === 'en'
        ? item.language
        : matchedSlot?.language || ruleObj?.language || 'en';

    seenSentences.add(dedupeKey);
    valid.push({
      id: String(item.id || `qc_${Date.now().toString(36)}_${valid.length + 1}`),
      type,
      rule_id: ruleId,
      rule_name: ruleObj?.name || matchedSlot?.rule_name || ruleId,
      language: lang,
      bucket: matchedSlot?.bucket || 'vault',
      reason: matchedSlot?.reason || 'Error-Vault-Fokus',
      persistence_tier: matchedSlot?.persistence_tier || 'short_term',
      prompt:
        String(item.prompt || '').trim() ||
        (type === 'mcq'
          ? 'Wähle die grammatikalisch richtige Form:'
          : type === 'spot_fix'
            ? 'Korrigiere den markierten Fehler:'
            : 'Ergänze die passende Form:'),
      sentence,
      options: type === 'mcq' ? options : [],
      accepted_answers: acceptedSet,
      acceptedAnswers: acceptedSet,
      hint: String(item.hint || '').trim(),
      explanation: String(item.explanation || '').trim() || 'Prüfe die Regelanwendung im Kontext.',
    });
  }

  return valid;
}

/**
 * Erzeugt bis zu 6 frische, schulnahe Kurzaufgaben passend zu den geplanten 70/30-Slots
 * über den `.env`-konfigurierbaren Server-Modell-Router.
 */
export async function generateQuickCheckQuestions({
  slots = [],
  rules = [],
  language = 'all',
  recentSentences = [],
  provider = '',
  model = '',
  llmInvoker = invokeStructuredDeckLlm,
  envObj = process.env,
} = {}) {
  const safeSlots = Array.isArray(slots) ? slots.slice(0, 8) : [];
  if (!safeSlots.length) {
    throw new Error('Keine Aufgaben-Slots für den 2-Minuten-Check übergeben.');
  }

  const chosen = resolveConfiguredGrammarModel({ preference: 'fast', provider, model }, envObj);
  if (!chosen.available && llmInvoker === invokeStructuredDeckLlm) {
    throw new Error('Kein konfigurierter KI-Provider am Server verfügbar.');
  }

  const slotSpecText = safeSlots
    .map((s, idx) => {
      const examples = (Array.isArray(s.recent_examples) ? s.recent_examples : [])
        .slice(0, 3)
        .map((ex) => {
          const wrongPart = ex.user_answer ? `Nutzerfehler: "${ex.user_answer}"` : `Satz: "${ex.sentence}"`;
          const corrPart = ex.correction ? ` -> richtig: "${ex.correction}"` : '';
          return `${wrongPart}${corrPart}`;
        })
        .join(' | ');
      return (
        `${idx + 1}. rule_id="${s.rule_id}" (${s.rule_name || s.rule_id}, Sprache=${s.language || 'en'}, ` +
        `Typ-Vorschlag=${idx % 2 === 0 ? 'mcq' : 'cloze'}, Fokus=${s.bucket || 'vault'}/${s.persistence_tier || 'none'})` +
        `${s.rule_description ? ` — Regel: ${s.rule_description}` : ''}` +
        `${examples ? ` — Bisherige Fehlermuster (NICHT kopieren, sondern frischen ähnlichen Satz bauen): ${examples}` : ''}`
      );
    })
    .join('\n');

  const avoidList = (Array.isArray(recentSentences) ? recentSentences : [])
    .filter((s) => typeof s === 'string' && s.trim())
    .slice(-18);

  const systemPrompt =
    `Du bist ein präziser Oberstufen-Grammatik-Coach (Englisch & Französisch, Niveau B2/C1). ` +
    `Erstelle exakt ${safeSlots.length} kurze, in unter 2 Minuten lösbare Übungsaufgaben passend zu den vorgegebenen Slots. ` +
    `Mische kompakte Multiple-Choice-Fragen ("mcq", genau 3–4 plausible Optionen) und kurze Lücken- oder Korrekturaufgaben ("cloze" oder "spot_fix", Antwort 1–4 Wörter). ` +
    `WICHTIG für jede Lücken-/Korrekturaufgabe: Liefere in "accepted_answers" IMMER alle grammatikalisch gleichwertigen Kurz- und Langformen ` +
    `(z. B. ["don't", "do not"], ["didn't go", "did not go"], ["hasn't seen", "has not seen"], ["j'ai", "j'ai fait"]). ` +
    `Verwende frische Alltagssätze und kopiere niemals alte Beispielsätze. ` +
    `Antworte AUSSCHLIESSLICH mit validem JSON im Format:\n` +
    `{\n` +
    `  "questions": [\n` +
    `    {\n` +
    `      "rule_id": string,\n` +
    `      "language": "en"|"fr",\n` +
    `      "type": "mcq"|"cloze"|"spot_fix",\n` +
    `      "prompt": string (kurze deutsche Anweisung),\n` +
    `      "sentence": string (bei cloze mit "___" als Lücke),\n` +
    `      "options": [string] (nur bei mcq, 3–4 Optionen; sonst []),\n` +
    `      "accepted_answers": [string] (alle gültigen Antworten inkl. Kurz-/Langform),\n` +
    `      "hint": string (sehr knapper Tipp auf Deutsch),\n` +
    `      "explanation": string (1–2 knappe Sätze auf Deutsch)\n` +
    `    }\n` +
    `  ]\n` +
    `}`;

  const userPrompt =
    `Sprachfilter: ${language}\n` +
    `Erzeuge genau ${safeSlots.length} Aufgaben in exakt dieser Slot-Reihenfolge:\n${slotSpecText}` +
    (avoidList.length
      ? `\n\nVermeide diese bereits gezeigten Sätze (erzeuge komplett neue Kontexte):\n- ${avoidList.join('\n- ')}`
      : '');

  const llmRes = await llmInvoker({
    provider: chosen.provider || 'gemini',
    model: chosen.model || '',
    systemPrompt,
    userPrompt,
    envObj,
  });

  const parsed = extractJsonObject(llmRes?.text);
  const questions = validateQuickCheckQuestions(parsed, {
    slots: safeSlots,
    rules,
    recentSentences,
  });

  if (!questions.length) {
    throw new Error('Die KI-Antwort enthielt keine gültigen Grammatik-Aufgaben.');
  }

  return {
    ok: true,
    source: 'ai',
    provider: llmRes?.provider || chosen.provider,
    model: llmRes?.model || chosen.model,
    questions,
  };
}

/**
 * Validiert die Ausgabe des optionalen KI-Muster-Coachs (rein beschreibend, max. 4 Hinweise).
 */
export function validateVaultInsights(rawJson, { rules = [] } = {}) {
  const validRuleIds = new Set((Array.isArray(rules) ? rules : []).map((r) => r?.id).filter(Boolean));
  const rawItems = Array.isArray(rawJson?.insights)
    ? rawJson.insights
    : Array.isArray(rawJson?.items)
      ? rawJson.items
      : [];

  const out = [];
  for (let i = 0; i < rawItems.length && out.length < 4; i++) {
    const it = rawItems[i];
    if (!it || typeof it !== 'object') continue;
    const title = String(it.title || '').trim().slice(0, 110);
    const summary = String(it.summary || '').trim().slice(0, 340);
    if (!title || !summary) continue;

    const related = Array.isArray(it.related_rule_ids)
      ? it.related_rule_ids
          .map((id) => String(id || '').trim())
          .filter((id) => id && (!validRuleIds.size || validRuleIds.has(id)))
          .slice(0, 5)
      : [];

    out.push({
      id: `vi_${Date.now().toString(36)}_${out.length + 1}`,
      title,
      summary,
      related_rule_ids: related,
      tip: String(it.tip || '').trim().slice(0, 220),
      dismissed: false,
    });
  }
  return out;
}

/**
 * Optionaler KI-Diagnose-Coach für den Error Vault:
 * Analysiert ausschließlich das aktuelle Fehlerfenster & die lokalen Buchhaltungs-Zusammenfassungen
 * und liefert 2–4 kurze, regelübergreifende Verständnislücken — ohne Zähler zu verändern.
 */
export async function analyzeVaultPatterns({
  ruleSummaries = [],
  recentMistakes = [],
  rules = [],
  language = 'all',
  provider = '',
  model = '',
  llmInvoker = invokeStructuredDeckLlm,
  envObj = process.env,
} = {}) {
  const safeMistakes = Array.isArray(recentMistakes) ? recentMistakes.slice(0, 40) : [];
  const safeSummaries = Array.isArray(ruleSummaries) ? ruleSummaries.slice(0, 14) : [];

  if (!safeMistakes.length && !safeSummaries.length) {
    throw new Error('Noch keine gespeicherten Fehler im Error Vault für eine Muster-Analyse.');
  }

  const chosen = resolveConfiguredGrammarModel({ preference: 'quality', provider, model }, envObj);
  if (!chosen.available && llmInvoker === invokeStructuredDeckLlm) {
    throw new Error('Kein konfigurierter KI-Provider am Server verfügbar.');
  }

  const summaryLines = safeSummaries
    .map(
      (s) =>
        `- ${s.rule_id} (${s.rule_name || s.rule_id}): Einstufung=${s.persistence_tier || 'short_term'}, ` +
        `Fehler=${s.total_misses || 0}, EWMA=${Math.round((s.mastery_score ?? 0.5) * 100)}%`
    )
    .join('\n');

  const mistakeLines = safeMistakes
    .map(
      (m) =>
        `- [${m.rule_id} · ${m.source_kind || 'check'}] Satz: "${m.sentence || ''}"` +
        `${m.user_answer ? ` | Eingabe: "${m.user_answer}"` : ''}` +
        `${m.correction ? ` | Korrektur: "${m.correction}"` : ''}`
    )
    .join('\n');

  const systemPrompt =
    `Du bist ein erfahrener Sprachlern-Diagnose-Coach für Oberstufe/Abitur. ` +
    `Analysiere die dokumentierten Grammatikfehler und finde 2 bis 4 kurze, regelübergreifende Verständnislücken ` +
    `(z. B. Übergeneralisierung aus dem Deutschen, Verwechslung von Zeitform-Funktionen, fehlender Auslöser-Blick). ` +
    `Sei konkret, ermutigend, sachlich und extrem kompakt (max. 2 Sätze pro Erklärung + 1 konkreter Merk-Tipp). ` +
    `Antworte AUSSCHLIESSLICH mit validem JSON:\n` +
    `{"insights": [{"title": string, "summary": string, "related_rule_ids": [string], "tip": string}]}`;

  const userPrompt =
    `Sprachfokus: ${language}\n\n` +
    `Lokale Regel-Statistik (read-only):\n${summaryLines || '(keine)'}\n\n` +
    `Aktuelles Fehlerfenster (letzte konkrete Sätze):\n${mistakeLines || '(keine)'}`;

  const llmRes = await llmInvoker({
    provider: chosen.provider || 'gemini',
    model: chosen.model || '',
    systemPrompt,
    userPrompt,
    envObj,
  });

  const parsed = extractJsonObject(llmRes?.text);
  const items = validateVaultInsights(parsed, { rules });
  if (!items.length) {
    throw new Error('Keine verwertbaren Muster-Hinweise aus der KI-Antwort erhalten.');
  }

  return {
    ok: true,
    provider: llmRes?.provider || chosen.provider,
    model: llmRes?.model || chosen.model,
    generated_at: new Date().toISOString(),
    items,
  };
}

/**
 * grammar-registry.js — Plugin-Schnittstelle für sprachspezifische Grammatik-Prüfer (Phase 3 / UPG-B1)
 *
 * Entkoppelt `anti-shelf-help.js`, `abitur.js` und künftige Sprachmodule von festen
 * `fr`/`en`-Prüfpfaden. Jede Sprache kann ein eigenes `GrammarPlugin` registrieren;
 * für alle übrigen Sprachen (inkl. Kyrillisch, Griechisch, CJK, Arabisch & Custom)
 * greift ein Unicode-sicherer generischer Fallback.
 */

import { normalizeLangCode } from './registry.js';
import { FRENCH_GRAMMAR_PLUGIN } from '../french-grammar.js';

const CJK_REGEX = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;

/**
 * Unicode-sichere Normalisierung für beliebige Schriftsysteme:
 * faltet kombinierende Diakritika (Latein/Griechisch), bewahrt aber alle
 * Buchstaben (`\p{L}`) und Ziffern (`\p{N}`) aus Latein, Kyrillisch, CJK, Arabisch usw.
 */
export function normalizeUnicodeLoose(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’'`´]/g, "'")
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}'\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractGenericSynonymCore(entry) {
  return String(entry || '')
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/…|\.\.\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Prüft Unicode-sicher, ob `text` den gesuchten Ausdruck (oder dessen Stamm) enthält.
 * Unterstützt auch nicht-leerzeichengetrennte Schriften (Japanisch/Chinesisch).
 */
export function containsGenericExpression(text, expression) {
  const hay = normalizeUnicodeLoose(text);
  const expr = normalizeUnicodeLoose(extractGenericSynonymCore(expression));
  if (!hay || !expr) return false;
  if (hay.includes(expr)) return true;

  // Bei CJK (Japanisch/Chinesisch) zusätzlich Leerzeichen entfernen
  if (CJK_REGEX.test(expr) || CJK_REGEX.test(hay)) {
    const hayCompact = hay.replace(/\s+/g, '');
    const exprCompact = expr.replace(/\s+/g, '');
    if (exprCompact && hayCompact.includes(exprCompact)) return true;
  }

  // Bei flektierenden Sprachen (Latein/Kyrillisch/Griechisch): toleranter Stammabgleich
  const tokens = expr.split(/[\s']+/).filter((t) => t.length >= 2);
  if (!tokens.length) return false;
  const hayWords = hay.split(/[\s']+/).filter(Boolean);

  const matchedTokens = tokens.filter((tok) => {
    if (hay.includes(tok)) return true;
    const stem = tok.length >= 6 ? tok.slice(0, tok.length - 2) : tok.length >= 5 ? tok.slice(0, tok.length - 1) : tok;
    return hayWords.some((w) => w.startsWith(stem));
  });
  return matchedTokens.length >= Math.max(1, Math.ceil(tokens.length * 0.7));
}

export function matchGenericSynonyms(userInput, synonyms = []) {
  const input = String(userInput || '').trim();
  const list = Array.isArray(synonyms) ? synonyms : [];
  const matched = [];
  const missing = [];

  for (const entry of list) {
    const core = extractGenericSynonymCore(entry);
    if (!core) continue;
    if (containsGenericExpression(input, core)) {
      matched.push(core);
    } else {
      missing.push(core);
    }
  }

  return {
    matched,
    missing,
    matchedCount: matched.length,
    hasMinimumSynonyms: matched.length >= 1,
    hasTwoOrMore: matched.length >= 2,
  };
}

export function analyzeGenericMicroGrammar(sentence) {
  const raw = String(sentence || '').trim();
  const structureErrors = [];

  if (!raw) {
    structureErrors.push('Bitte einen vollständigen Satz eingeben.');
  } else if (CJK_REGEX.test(raw)) {
    const compactLen = raw.replace(/\s+/g, '').length;
    if (compactLen < 4) {
      structureErrors.push('Der Satz ist noch sehr kurz — formuliere einen vollständigen Gedanken.');
    }
  } else {
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length < 3) {
      structureErrors.push('Bitte einen vollständigen Satz mit mindestens 3 Wörtern formulieren.');
    }
  }

  return {
    hasErrors: structureErrors.length > 0,
    modeErrors: [],
    accordErrors: [],
    structureErrors,
    grammarErrors: [...structureErrors],
    registerUpgrades: [],
    triggerSatisfied: structureErrors.length === 0,
  };
}

export function evaluateGenericMirrorLocally(card, transcriptEntries = []) {
  const combined = (Array.isArray(transcriptEntries) ? transcriptEntries : [])
    .filter((e) => e?.role === 'user')
    .map((e) => e.text)
    .join(' ')
    .trim();
  const words = combined.split(/\s+/).filter(Boolean);
  const label = card?.target_expression || card?.word || 'diesen Ausdruck';
  const translation = card?.translation ? ` (${card.translation})` : '';

  const hasUsageCue =
    /(nutzt|verwendet|situation|wenn|kontext|gespräch|alltag|business|beispiel|for example|when|use|satz)/i.test(
      combined
    );
  const hasDiffOrNuance =
    /(unterschied|im gegensatz|statt|ähnlich|formal|höflich|nuance|difference|instead|register|bedeutet|tonfall)/i.test(
      combined
    );

  const gaps = [];
  if (words.length < 10) gaps.push('Erklärung ist noch zu knapp/oberflächlich.');
  if (!hasUsageCue) gaps.push('Konkreter Anwendungskontext (wann/wo man es nutzt) fehlt.');
  if (!hasDiffOrNuance) gaps.push('Abgrenzung/Nuance zu ähnlichen Ausdrücken fehlt.');

  const userTurns = (Array.isArray(transcriptEntries) ? transcriptEntries : []).filter((e) => e?.role === 'user').length;
  if (gaps.length === 0 || (userTurns >= 2 && words.length >= 14)) {
    return {
      passed: true,
      grammar_errors: [],
      gaps_detected: [],
      missing_synonyms: false,
      follow_up_question: null,
      feedback: `Bestanden! Du hast „${label}“${translation} mit Kontext und Nuance klar erklärt — echtes Verständnis nachgewiesen.`,
    };
  }

  return {
    passed: false,
    grammar_errors: [],
    gaps_detected: gaps,
    missing_synonyms: false,
    follow_up_question: !hasDiffOrNuance
      ? `Guter Anfang — aber worin liegt genau der Unterschied von „${label}“ zu einem einfacheren Synonym, und in welchem Tonfall nutzt man es?`
      : `Wann genau würdest du „${label}“ in deinem 90-Tage-Fokus einsetzen und welches typische Missverständnis vermeidest du damit?`,
    feedback: `Noch nicht ganz tief genug für den Spiegeltest: ${gaps.join(' ')}`,
  };
}

export function evaluateGenericMasteryLocally(card, sentenceInput, synonymsInput = '') {
  const cleanSentence = String(sentenceInput || '').trim();
  const cleanSyn = String(synonymsInput || '').trim();
  const micro = analyzeGenericMicroGrammar(cleanSentence);
  const errors = [...micro.grammarErrors];

  const target = card?.target_expression || card?.word || '';
  const synonyms = Array.isArray(card?.synonyms)
    ? card.synonyms
    : Array.isArray(card?.french_synonyms)
      ? card.french_synonyms
      : [];
  const synMatch = matchGenericSynonyms(`${cleanSyn} ${cleanSentence}`.trim(), synonyms);

  const usedTargetOrSyn =
    (target && containsGenericExpression(cleanSentence, target)) ||
    synonyms.some((s) => containsGenericExpression(cleanSentence, s));

  if (target && !usedTargetOrSyn) {
    errors.push(`Der Zielausdruck „${target}“ wurde in deinem Satz nicht aktiv verwendet.`);
  }

  return {
    passed: errors.length === 0,
    grammar_errors: micro.grammarErrors,
    missing_synonyms: false,
    matched_synonyms: synMatch.matched,
    register_upgrades: [],
    errors,
  };
}

export const GENERIC_GRAMMAR_PLUGIN = Object.freeze({
  language: '*',
  label: 'Generischer Unicode-/KI-Prüfer',
  isStrict: false,
  normalize: normalizeUnicodeLoose,
  extractSynonymCore: extractGenericSynonymCore,
  containsExpression: containsGenericExpression,
  matchSynonyms: matchGenericSynonyms,
  analyzeMicroGrammar: analyzeGenericMicroGrammar,
  evaluateMirrorLocally: evaluateGenericMirrorLocally,
  evaluateMasteryLocally: evaluateGenericMasteryLocally,
});

const pluginRegistry = new Map();

function hydratePlugin(langCode, plugin) {
  return Object.freeze({
    ...GENERIC_GRAMMAR_PLUGIN,
    ...(plugin && typeof plugin === 'object' ? plugin : {}),
    language: langCode,
  });
}

/**
 * Registriert ein sprachspezifisches GrammarPlugin. Fehlende Methoden werden
 * automatisch mit dem generischen Unicode-Fallback aufgefüllt.
 */
export function registerGrammarPlugin(langCode, plugin) {
  const code = normalizeLangCode(langCode, '');
  if (!code || !plugin || typeof plugin !== 'object') {
    throw new Error('registerGrammarPlugin benötigt einen gültigen Sprachcode und ein Plugin-Objekt.');
  }
  const hydrated = hydratePlugin(code, plugin);
  pluginRegistry.set(code, hydrated);
  return hydrated;
}

export function unregisterGrammarPlugin(langCode) {
  const code = normalizeLangCode(langCode, '');
  if (!code) return false;
  return pluginRegistry.delete(code);
}

/**
 * Liefert das registrierte GrammarPlugin für `langCode` oder den generischen Fallback.
 */
export function getGrammarPlugin(langCode) {
  const code = normalizeLangCode(langCode, '');
  if (code && pluginRegistry.has(code)) {
    return pluginRegistry.get(code);
  }
  return GENERIC_GRAMMAR_PLUGIN;
}

export function hasDedicatedGrammarPlugin(langCode) {
  const code = normalizeLangCode(langCode, '');
  return Boolean(code && pluginRegistry.has(code));
}

export function listGrammarPlugins() {
  return Array.from(pluginRegistry.keys()).sort();
}

// Built-in Plugin: Französisch (Abitur C1 Micro-Grammar)
registerGrammarPlugin('fr', FRENCH_GRAMMAR_PLUGIN);

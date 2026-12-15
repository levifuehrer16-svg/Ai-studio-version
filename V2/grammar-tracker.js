/**
 * Adaptiver Grammatik-Tracker & Hybrid Grammar Error Vault (FSRS-inspiriert) — reine ES-Modul-Engine.
 *
 * Architektur-Prinzip „Code zählt, KI erklärt“:
 * - Deterministischer lokaler Buchhalter: EWMA mit optionalem Gewicht (`weight`,
 *   z. B. 0,5× für 2-Min.-Checks vs. 1,0× für ganze Klausuren), Flüchtigkeitsfehler-Schutz
 *   und lokale Unterscheidung zwischen Kurzzeitfehlern (einmalig/neu) und Langzeitfehlern
 *   (wiederkehrend über mehrere Tage/Sessions).
 * - Schlankes rollierendes Rohdaten-Fenster (`HISTORY_CAP = 100`, max. 3–5 Beispiele pro Regel)
 *   statt unbegrenztem Fehler-Friedhof im localStorage.
 * - Proportionaler 70/30-Planer für den KI-2-Minuten-Check (Langzeitfehler stärker gewichtet).
 * - Optionaler KI-Muster-Coach-Cache (`INSIGHTS_KEY`) strikt getrennt von den lokalen Zählern.
 *
 * Keine Framework-Abhängigkeiten, kein DOM, kein Netz im Kernmodul.
 */

import { hasGeminiAccess } from './gemini-client.js';

export const ALPHA = 0.25;
export const START_SCORE = 0.5;
export const PROFILE_KEY = 'vocabeln_grammar_profile_v1';
export const HISTORY_KEY = 'vocabeln_grammar_history_v1';
export const INSIGHTS_KEY = 'vocabeln_grammar_insights_v1';
export const HISTORY_CAP = 100;
export const MAX_EXAMPLES_PER_RULE = 5;
export const MAX_TRACKED_DAYS = 14;
export const QUICK_CHECK_WEIGHT = 0.5;
export const FULL_EXAM_WEIGHT = 1.0;
export const VAULT_INSIGHT_THRESHOLD = 10;
export const UNTESTED_POINTS = 3;
export const CRITICAL_THRESHOLD = 0.55;
export const MASTERED_THRESHOLD = 0.8;
export const MASTERED_MIN_POINTS = 5;

export const STATUS_ORDER = { critical: 0, unstable: 1, untested: 2, mastered: 3 };
export const PERSISTENCE_ORDER = { long_term: 0, short_term: 1, none: 2 };

export const SOURCE_KIND_LABELS = Object.freeze({
  klausur: 'Klausur / Foto',
  quick_check: '2-Min.-Check',
  chapter: 'Kapitel',
  live_drill: 'Live-Drill',
  text_check: 'Text-Analyse',
});

/* ============================ Scoring-Engine ============================ */

function clampWeight(weight) {
  const num = Number(weight);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.min(2, Math.max(0.1, num));
}

function toIsoDay(ts) {
  const s = String(ts || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function makeHistoryId(ts, ruleId, idx = 0) {
  const stamp = String(ts || '').replace(/[^0-9]/g, '').slice(-10) || String(Date.now());
  const rand = Math.random().toString(36).slice(2, 6);
  return `gv_${stamp}_${String(ruleId || 'rule').slice(0, 12)}_${idx}_${rand}`;
}

export function inferSourceKind(sourceId = '', explicitKind = null) {
  const rawExplicit = String(explicitKind || '').trim().toLowerCase();
  if (rawExplicit && SOURCE_KIND_LABELS[rawExplicit]) return rawExplicit;
  const src = String(sourceId || '').toLowerCase();
  if (src.startsWith('quick_check') || src.startsWith('diagnostic')) return 'quick_check';
  if (src.startsWith('chapter')) return 'chapter';
  if (src.startsWith('live-drill') || src.startsWith('live_drill')) return 'live_drill';
  if (src.startsWith('submission') || src.startsWith('klausur') || src.startsWith('mediation')) return 'klausur';
  return 'text_check';
}

function deriveSessionToken(ts, sourceId, sourceKind) {
  const day = toIsoDay(ts);
  const cleanSrc = String(sourceId || sourceKind || 'session')
    .trim()
    .toLowerCase()
    .split(':')
    .slice(0, 2)
    .join(':');
  return `${day}::${cleanSrc || 'session'}`;
}

function pushUniqueCapped(list, value, cap = MAX_TRACKED_DAYS) {
  const arr = Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x) : [];
  if (!value) return arr.slice(-cap);
  const filtered = arr.filter((x) => x !== value);
  filtered.push(value);
  return filtered.slice(-cap);
}

/**
 * EWMA-Schritt bei korrekt angewendeter Regel (Score steigt Richtung 1.0).
 * Optionales `weight` (Standard 1.0; z. B. 0.5 für sanftere 2-Min.-Checks).
 */
export function ewmaHit(score, weight = 1) {
  const effectiveAlpha = ALPHA * clampWeight(weight);
  return score + effectiveAlpha * (1 - score);
}

/**
 * EWMA-Schritt bei Fehler (Score fällt Richtung 0.0).
 * Optionales `weight` (Standard 1.0; z. B. 0.5 für sanftere 2-Min.-Checks).
 */
export function ewmaMiss(score, weight = 1) {
  const effectiveAlpha = ALPHA * clampWeight(weight);
  return score - effectiveAlpha * score;
}

/**
 * Status-Klassifizierung gemäß Spezifikation §5.
 * @param {number} score 0.0–1.0
 * @param {number} points total_hits + total_misses
 */
export function deriveStatus(score, points) {
  if (points < UNTESTED_POINTS) return 'untested';
  if (score < CRITICAL_THRESHOLD) return 'critical';
  if (score >= MASTERED_THRESHOLD && points >= MASTERED_MIN_POINTS) return 'mastered';
  return 'unstable';
}

/**
 * Deterministische Unterscheidung zwischen Kurzzeit- und Langzeitfehler:
 * - `none`: Keine Fehler vorhanden oder sicher beherrscht (mastered + positive Serie).
 * - `long_term`: Wiederkehrender Fehler über ≥ 2 verschiedene Kalendertage ODER
 *                ≥ 3 verschiedene Sessions ODER ≥ 3 Fehler bei noch nicht gemeisterter Regel.
 * - `short_term`: Einmaliger/neuer Fehler (noch kein wiederkehrendes Muster).
 */
export function deriveErrorPersistence(entry = {}) {
  const totalMisses = Number(entry?.total_misses) || 0;
  if (totalMisses <= 0) return 'none';

  const status = entry?.status || 'untested';
  const streak = Number(entry?.recent_streak) || 0;
  if (status === 'mastered' && streak >= 2 && (Number(entry?.slip_count) || 0) === 0) {
    return 'none';
  }

  const missDays = Array.isArray(entry?.miss_days) ? entry.miss_days.length : 0;
  const missSessions = Array.isArray(entry?.miss_sessions) ? entry.miss_sessions.length : 0;

  if (missDays >= 2 || missSessions >= 3 || (totalMisses >= 3 && status !== 'mastered')) {
    return 'long_term';
  }
  return 'short_term';
}

export function createEmptyProfile(rules) {
  const profile = {};
  for (const rule of rules || []) {
    if (!rule?.id) continue;
    profile[rule.id] = {
      mastery_score: START_SCORE,
      total_hits: 0,
      total_misses: 0,
      recent_streak: 0,
      slip_count: 0,
      status: 'untested',
      last_tested: null,
      miss_days: [],
      miss_sessions: [],
      first_miss_at: null,
      last_miss_at: null,
      persistence_tier: 'none',
    };
  }
  return profile;
}

/**
 * Wendet Hit/Miss-Evaluationen auf das Profil an und liefert das neue Profil
 * sowie die History-Einträge zurück. Reine Funktion (mutiert das Input-Profil nicht).
 *
 * Flüchtigkeitsfehler-Logik: Ein `miss` bei einer Regel mit Status `mastered`
 * wird als `slip` markiert und aktualisiert den `mastery_score` noch NICHT —
 * erst ein zweiter konsekutiver Fehler lässt den Status zurückfallen.
 *
 * @returns {{ profile: object, historyEntries: object[], slips: object[], deltas: object[] }}
 */
export function applyEvaluations(profile, evaluations, { now, weight = 1, sourceKind = null, sourceId = null } = {}) {
  const next = JSON.parse(JSON.stringify(profile || {}));
  const historyEntries = [];
  const slips = [];
  const deltas = [];
  const ts = now || new Date().toISOString();
  const day = toIsoDay(ts);
  const batchWeight = clampWeight(weight);

  for (let i = 0; i < (evaluations || []).length; i++) {
    const ev = evaluations[i];
    const ruleId = ev?.rule_id;
    if (!ruleId || !next[ruleId]) continue;

    const result = ev?.result === 'miss' ? 'miss' : ev?.result === 'hit' ? 'hit' : null;
    if (!result) continue;

    const entry = next[ruleId];
    if (!Array.isArray(entry.miss_days)) entry.miss_days = [];
    if (!Array.isArray(entry.miss_sessions)) entry.miss_sessions = [];

    const evWeight = clampWeight(ev?.weight ?? batchWeight);
    const evSourceId = ev?.source_id ?? sourceId ?? null;
    const evSourceKind = inferSourceKind(evSourceId, ev?.source_kind ?? sourceKind);
    const beforeScore = Number.isFinite(Number(entry.mastery_score)) ? Number(entry.mastery_score) : START_SCORE;
    let slip = false;

    if (result === 'hit') {
      entry.mastery_score = ewmaHit(beforeScore, evWeight);
      entry.total_hits += 1;
      entry.recent_streak = Math.max(1, (Number(entry.recent_streak) || 0) + 1);
      entry.slip_count = 0;
    } else {
      entry.total_misses += 1;
      entry.recent_streak = Math.min(-1, (Number(entry.recent_streak) || 0) - 1);
      entry.miss_days = pushUniqueCapped(entry.miss_days, day, MAX_TRACKED_DAYS);
      entry.miss_sessions = pushUniqueCapped(
        entry.miss_sessions,
        deriveSessionToken(ts, evSourceId, evSourceKind),
        MAX_TRACKED_DAYS
      );
      if (!entry.first_miss_at) entry.first_miss_at = ts;
      entry.last_miss_at = ts;

      if (entry.status === 'mastered' && (Number(entry.slip_count) || 0) === 0) {
        // Erster Fehler nach "mastered" -> Flüchtigkeitsfehler, kein EWMA-Update.
        slip = true;
        entry.slip_count = 1;
      } else {
        entry.mastery_score = ewmaMiss(beforeScore, evWeight);
        entry.slip_count = 0;
      }
    }

    entry.status = deriveStatus(entry.mastery_score, entry.total_hits + entry.total_misses);
    entry.last_tested = ts;
    entry.persistence_tier = deriveErrorPersistence(entry);

    const historyEntry = {
      id: ev?.id || makeHistoryId(ts, ruleId, i),
      ts,
      rule_id: ruleId,
      result,
      sentence: ev?.sentence ?? '',
      user_answer: typeof ev?.user_answer === 'string' && ev.user_answer.trim() ? ev.user_answer.trim() : null,
      correction: ev?.correction ?? null,
      note: ev?.note ?? null,
      source_id: evSourceId,
      source_kind: evSourceKind,
      weight: evWeight,
      slip,
      persistence_tier: entry.persistence_tier,
    };
    historyEntries.push(historyEntry);
    if (slip) slips.push(historyEntry);
    deltas.push({
      rule_id: ruleId,
      result,
      weight: evWeight,
      before: beforeScore,
      after: entry.mastery_score,
      delta: entry.mastery_score - beforeScore,
      status: entry.status,
      persistence_tier: entry.persistence_tier,
      slip,
    });
  }

  return { profile: next, historyEntries, slips, deltas };
}

/* ============================ Queries ============================ */

export function getRuleStatus(profile, id) {
  return (profile && profile[id]) || null;
}

/**
 * Die schwächste Regel mit Status `critical` oder `unstable` (niedrigster
 * mastery_score). Optional inkl. `untested`. Liefert { rule, state } oder null.
 */
export function getFocusRule(profile, rules, { includeUntested = false } = {}) {
  const allowed = includeUntested
    ? ['critical', 'unstable', 'untested']
    : ['critical', 'unstable'];
  const candidates = (rules || [])
    .map((rule) => ({ rule, state: getRuleStatus(profile, rule?.id) }))
    .filter((x) => x.state && allowed.includes(x.state.status))
    .sort((a, b) => a.state.mastery_score - b.state.mastery_score);
  return candidates[0] || null;
}

/** Top-n Baustellen, sortiert nach Status-Schwere, dann niedrigster Score. */
export function getTopPainPoints(profile, rules, n = 3) {
  return (rules || [])
    .map((rule) => ({ rule, state: getRuleStatus(profile, rule?.id) }))
    .filter((x) => x.state)
    .sort((a, b) => {
      const ao = STATUS_ORDER[a.state.status] ?? 9;
      const bo = STATUS_ORDER[b.state.status] ?? 9;
      if (ao !== bo) return ao - bo;
      return a.state.mastery_score - b.state.mastery_score;
    })
    .slice(0, n);
}

export function getPastMistakes(history, limit = 20) {
  return (history || [])
    .filter((h) => h?.result === 'miss')
    .slice()
    .sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')))
    .slice(0, limit);
}

export function getRuleRecentExamples(history, ruleId, limit = MAX_EXAMPLES_PER_RULE) {
  if (!ruleId) return [];
  const seen = new Set();
  const out = [];
  const mistakes = getPastMistakes(history, HISTORY_CAP);
  for (const h of mistakes) {
    if (h.rule_id !== ruleId) continue;
    const key = `${String(h.sentence || '').trim().toLowerCase()}::${String(h.user_answer || '').trim().toLowerCase()}`;
    if (key !== '::' && seen.has(key)) continue;
    seen.add(key);
    out.push(h);
    if (out.length >= limit) break;
  }
  return out;
}

export function searchErrorHistory(history, query) {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return [];
  return (history || []).filter((h) => {
    const hay = [h.rule_id, h.sentence, h.user_answer, h.correction, h.note, h.source_kind]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Filtert Einträge des Error Vault für die UI-Liste.
 */
export function filterErrorHistory(
  history,
  {
    ruleId = 'all',
    sourceKind = 'all',
    persistenceTier = 'all',
    query = '',
    onlyMistakes = true,
    profile = null,
    rules = [],
  } = {}
) {
  const q = String(query || '').toLowerCase().trim();
  const ruleNameMap = new Map((rules || []).map((r) => [r.id, r.name || r.id]));

  return (Array.isArray(history) ? history : [])
    .filter((h) => {
      if (!h) return false;
      if (onlyMistakes && h.result !== 'miss') return false;
      if (ruleId && ruleId !== 'all' && h.rule_id !== ruleId) return false;
      const kind = inferSourceKind(h.source_id, h.source_kind);
      if (sourceKind && sourceKind !== 'all' && kind !== sourceKind) return false;

      const tier =
        (profile?.[h.rule_id] ? deriveErrorPersistence(profile[h.rule_id]) : null) ||
        h.persistence_tier ||
        'short_term';
      if (persistenceTier && persistenceTier !== 'all' && tier !== persistenceTier) return false;

      if (q) {
        const hay = [
          h.rule_id,
          ruleNameMap.get(h.rule_id) || '',
          h.sentence,
          h.user_answer,
          h.correction,
          h.note,
          SOURCE_KIND_LABELS[kind] || kind,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => String(b.ts || '').localeCompare(String(a.ts || '')));
}

/**
 * Aggregiert den Zustand des Hybrid Error Vault (deterministische Buchhaltung pro Regel
 * + kompakte Beispiel-Fenster mit max. 3–5 aktuellen Sätzen je Muster).
 */
export function getErrorVaultSummary({
  profile = {},
  history = [],
  rules = [],
  language = 'all',
  maxExamplesPerRule = MAX_EXAMPLES_PER_RULE,
} = {}) {
  const filteredRules = (Array.isArray(rules) ? rules : []).filter((r) => {
    if (!r?.id) return false;
    if (language === 'en' || language === 'fr') return !r.language || r.language === language;
    return true;
  });

  const allowedRuleIds = new Set(filteredRules.map((r) => r.id));
  const mistakes = getPastMistakes(history, HISTORY_CAP).filter(
    (h) => !allowedRuleIds.size || allowedRuleIds.has(h.rule_id)
  );

  let totalMissesAll = 0;
  let longTermCount = 0;
  let shortTermCount = 0;
  let lastTestedAt = null;
  const rows = [];

  for (const rule of filteredRules) {
    const state = profile?.[rule.id] || {
      mastery_score: START_SCORE,
      total_hits: 0,
      total_misses: 0,
      recent_streak: 0,
      slip_count: 0,
      status: 'untested',
      last_tested: null,
      miss_days: [],
      miss_sessions: [],
      persistence_tier: 'none',
    };
    const tier = deriveErrorPersistence(state);
    const totalMisses = Number(state.total_misses) || 0;
    const recentExamples = getRuleRecentExamples(mistakes, rule.id, maxExamplesPerRule);

    if (state.last_tested && (!lastTestedAt || String(state.last_tested) > String(lastTestedAt))) {
      lastTestedAt = state.last_tested;
    }

    if (totalMisses > 0 || recentExamples.length > 0) {
      totalMissesAll += Math.max(totalMisses, recentExamples.length);
      if (tier === 'long_term') longTermCount += 1;
      else if (tier === 'short_term') shortTermCount += 1;

      rows.push({
        rule,
        state: { ...state, persistence_tier: tier },
        persistenceTier: tier,
        totalMisses,
        windowMisses: mistakes.filter((m) => m.rule_id === rule.id).length,
        missDaysCount: Array.isArray(state.miss_days) ? state.miss_days.length : 0,
        recentExamples,
        sharePct: 0,
      });
    }
  }

  for (const row of rows) {
    const denom = Math.max(1, totalMissesAll);
    row.sharePct = Math.round((Math.max(row.totalMisses, row.windowMisses) / denom) * 100);
  }

  rows.sort((a, b) => {
    const pa = PERSISTENCE_ORDER[a.persistenceTier] ?? 9;
    const pb = PERSISTENCE_ORDER[b.persistenceTier] ?? 9;
    if (pa !== pb) return pa - pb;
    if (b.totalMisses !== a.totalMisses) return b.totalMisses - a.totalMisses;
    return (a.state.mastery_score ?? 0.5) - (b.state.mastery_score ?? 0.5);
  });

  return {
    windowMistakeCount: mistakes.length,
    totalRecordedMisses: totalMissesAll,
    activeRuleCount: rows.length,
    longTermCount,
    shortTermCount,
    lastTestedAt,
    byRule: rows,
  };
}

/**
 * Proportionaler 70/30-Slot-Planer für den KI-2-Minuten-Check.
 *
 * - ~70 % (4 von 6 Slots) proportional aus Error Vault & Baustellen,
 *   wobei Langzeitfehler (1,85×) deutlich stärker gewichtet werden als Kurzzeitfehler (1,15×),
 *   mit Deckel von max. 2 Slots pro Regel für Abwechslung.
 * - ~30 % (2 von 6 Slots) Auffrischung (länger ungetestete, sichere oder neue Regeln).
 * - Kaltstart-Fallback: Bei leerem Error Vault ausgewogener Querschnitt quer durch die Sprache(n).
 * - Optionaler Regel-Fokus (`focusRuleId`): 4 gezielte Slots für genau diese Regel + 2 Auffrischung.
 */
export function planVaultQuickCheckSlots({
  profile = {},
  history = [],
  rules = [],
  language = 'all',
  totalSlots = 6,
  focusRuleId = null,
  now = null,
} = {}) {
  const safeTotal = Math.max(1, Math.min(12, Math.round(Number(totalSlots) || 6)));
  const nowMs = now ? new Date(now).getTime() : Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const eligibleRules = (Array.isArray(rules) ? rules : []).filter((r) => {
    if (!r?.id) return false;
    if (language === 'en' || language === 'fr') return !r.language || r.language === language;
    return true;
  });

  if (!eligibleRules.length) {
    return {
      mode: 'empty',
      language,
      totalSlots: 0,
      vaultSlotsCount: 0,
      refreshSlotsCount: 0,
      slots: [],
      summaryText: 'Kein Regelkatalog verfügbar.',
    };
  }

  const mistakes = getPastMistakes(history, HISTORY_CAP);
  const byRuleExamples = new Map();
  const recentMissCountByRule = new Map();

  for (const r of eligibleRules) {
    const ex = getRuleRecentExamples(mistakes, r.id, 3);
    byRuleExamples.set(r.id, ex);
    const recent14d = mistakes.filter((m) => {
      if (m.rule_id !== r.id) return false;
      const ms = new Date(m.ts || 0).getTime();
      return Number.isFinite(ms) && nowMs - ms <= 14 * DAY_MS;
    }).length;
    recentMissCountByRule.set(r.id, recent14d);
  }

  const buildSlotObject = (rule, bucket, reason, persistenceTier, score) => ({
    rule_id: rule.id,
    rule_name: rule.name || rule.id,
    rule_description: rule.description || '',
    language: rule.language || (language === 'fr' ? 'fr' : 'en'),
    bucket, // 'vault' | 'refresh' | 'cold_start' | 'focus'
    reason,
    persistence_tier: persistenceTier,
    priority_score: Number(score.toFixed(3)),
    recent_examples: (byRuleExamples.get(rule.id) || []).map((m) => ({
      sentence: m.sentence || '',
      user_answer: m.user_answer || null,
      correction: m.correction || null,
      note: m.note || null,
    })),
  });

  // 1. Expliziter Einzelregel-Fokus (z. B. Schnellstart aus einer Regel-Karte im Error Vault)
  if (focusRuleId) {
    const focusRule = eligibleRules.find((r) => r.id === focusRuleId) || rules.find((r) => r.id === focusRuleId);
    if (focusRule) {
      const focusState = profile?.[focusRule.id] || {};
      const focusTier = deriveErrorPersistence(focusState);
      const focusCount = Math.min(safeTotal, Math.max(1, Math.round(safeTotal * 0.67)));
      const refreshCount = safeTotal - focusCount;
      const slots = [];
      for (let i = 0; i < focusCount; i++) {
        slots.push(
          buildSlotObject(
            focusRule,
            'focus',
            focusTier === 'long_term' ? 'Langzeit-Schwerpunkt' : 'Gezielter Regel-Fokus',
            focusTier,
            10
          )
        );
      }
      const others = eligibleRules
        .filter((r) => r.id !== focusRule.id && (!focusRule.language || r.language === focusRule.language))
        .sort((a, b) => {
          const sa = profile?.[a.id]?.last_tested || '';
          const sb = profile?.[b.id]?.last_tested || '';
          return String(sa).localeCompare(String(sb));
        });
      for (let i = 0; i < refreshCount && others.length; i++) {
        const r = others[i % others.length];
        slots.push(buildSlotObject(r, 'refresh', 'Auffrischung & Transfer', deriveErrorPersistence(profile?.[r.id]), 1));
      }
      return {
        mode: 'focus_rule',
        language: focusRule.language || language,
        focusRuleId: focusRule.id,
        totalSlots: slots.length,
        vaultSlotsCount: focusCount,
        refreshSlotsCount: slots.length - focusCount,
        slots,
        summaryText: `${focusCount} Fragen gezielt zu „${focusRule.name}“ · ${slots.length - focusCount} zur Auffrischung`,
      };
    }
  }

  // 2. Vault-Pool bewerten (Fehler & Baustellen, Langzeit stark priorisiert)
  const vaultCandidates = [];
  for (const rule of eligibleRules) {
    const st = profile?.[rule.id] || {};
    const totalMisses = Number(st.total_misses) || 0;
    const windowMisses = (byRuleExamples.get(rule.id) || []).length;
    const recent14d = recentMissCountByRule.get(rule.id) || 0;
    const status = st.status || 'untested';
    const mastery = Number.isFinite(Number(st.mastery_score)) ? Number(st.mastery_score) : START_SCORE;
    const tier = deriveErrorPersistence(st);

    const isVaultCandidate =
      totalMisses > 0 || windowMisses > 0 || status === 'critical' || status === 'unstable';
    if (!isVaultCandidate) continue;

    const weakness = Math.max(0.15, 1 - mastery);
    const persistenceBoost = tier === 'long_term' ? 1.85 : tier === 'short_term' ? 1.15 : 0.75;
    const frequencyFactor = 1 + Math.log2(1 + totalMisses + windowMisses * 0.5);
    const recencyBoost = 1 + Math.min(0.6, recent14d * 0.15);
    const statusBoost = status === 'critical' ? 1.3 : status === 'unstable' ? 1.1 : 0.85;

    const score = weakness * persistenceBoost * frequencyFactor * recencyBoost * statusBoost;
    vaultCandidates.push({
      rule,
      state: st,
      tier,
      score,
      reason:
        tier === 'long_term'
          ? 'Langzeitfehler aus deinem Error Vault'
          : status === 'critical'
            ? 'Kritische Baustelle'
            : 'Kurzzeitfehler aus deinem Error Vault',
    });
  }

  vaultCandidates.sort((a, b) => b.score - a.score);

  // 3. Kaltstart-Fallback, falls Error Vault noch komplett leer ist
  if (!vaultCandidates.length) {
    let ordered = eligibleRules.slice();
    if (language === 'all') {
      const en = eligibleRules.filter((r) => r.language === 'en');
      const fr = eligibleRules.filter((r) => r.language === 'fr');
      const other = eligibleRules.filter((r) => r.language !== 'en' && r.language !== 'fr');
      ordered = [];
      const maxLen = Math.max(en.length, fr.length);
      for (let i = 0; i < maxLen; i++) {
        if (en[i]) ordered.push(en[i]);
        if (fr[i]) ordered.push(fr[i]);
      }
      ordered.push(...other);
    }
    const slots = ordered
      .slice(0, safeTotal)
      .map((r) => buildSlotObject(r, 'cold_start', 'Einstufung (noch ungetestet)', 'none', 1));

    return {
      mode: 'cold_start',
      language,
      totalSlots: slots.length,
      vaultSlotsCount: 0,
      refreshSlotsCount: slots.length,
      slots,
      summaryText: `Kaltstart-Mix: ${slots.length} Kernregeln zur ersten Standortbestimmung`,
    };
  }

  // 4. Proportionale 70/30-Verteilung (4 Vault-Slots, 2 Auffrischungs-Slots bei 6 Aufgaben)
  const targetVaultSlots = Math.min(safeTotal, Math.max(1, Math.round(safeTotal * 0.7)));
  const maxPerRule = vaultCandidates.length === 1 && eligibleRules.length === 1 ? safeTotal : 2;
  const counts = new Map();
  const totalScore = vaultCandidates.reduce((acc, c) => acc + c.score, 0) || 1;

  // Zuerst anteilige Grundverteilung (Largest Remainder mit Max-2-Deckel)
  const quotas = vaultCandidates.map((c) => ({
    candidate: c,
    exact: (c.score / totalScore) * targetVaultSlots,
  }));

  let assigned = 0;
  for (const q of quotas) {
    const base = Math.min(maxPerRule, Math.floor(q.exact));
    if (base > 0) {
      counts.set(q.candidate.rule.id, base);
      assigned += base;
    }
  }

  // Restliche Vault-Slots nach größtem Rest / höchstem Score vergeben
  const byRemainder = quotas
    .slice()
    .sort((a, b) => {
      const ra = a.exact - Math.floor(a.exact);
      const rb = b.exact - Math.floor(b.exact);
      if (Math.abs(rb - ra) > 1e-6) return rb - ra;
      return b.candidate.score - a.candidate.score;
    });

  let guard = 0;
  while (assigned < targetVaultSlots && guard < 30) {
    guard += 1;
    let progressed = false;
    for (const q of byRemainder) {
      if (assigned >= targetVaultSlots) break;
      const cur = counts.get(q.candidate.rule.id) || 0;
      if (cur < maxPerRule) {
        counts.set(q.candidate.rule.id, cur + 1);
        assigned += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  const vaultSlots = [];
  for (const cand of vaultCandidates) {
    const c = counts.get(cand.rule.id) || 0;
    for (let i = 0; i < c; i++) {
      vaultSlots.push(buildSlotObject(cand.rule, 'vault', cand.reason, cand.tier, cand.score));
    }
  }

  // 5. Auffrischungs-Slots (30 %): bevorzuge Regeln nicht in vaultSlots, am längsten ungetestet oder mastered
  const remainingSlotsCount = Math.max(0, safeTotal - vaultSlots.length);
  const usedInVault = new Set(vaultSlots.map((s) => s.rule_id));

  const refreshPool = eligibleRules
    .filter((r) => !usedInVault.has(r.id))
    .map((rule) => {
      const st = profile?.[rule.id] || {};
      const status = st.status || 'untested';
      const lastMs = st.last_tested ? new Date(st.last_tested).getTime() : 0;
      const ageDays = lastMs ? Math.max(0, (nowMs - lastMs) / DAY_MS) : 999;
      const priority = (status === 'mastered' ? 40 : status === 'untested' ? 30 : 20) + Math.min(60, ageDays);
      return {
        rule,
        tier: deriveErrorPersistence(st),
        priority,
        reason: status === 'mastered' ? 'Auffrischung (sichere Regel)' : 'Auffrischung (lange offen)',
      };
    })
    .sort((a, b) => b.priority - a.priority);

  // Wenn alle Regeln schon im Vault sind, ergänze sauber aus dem Gesamtkatalog
  const fallbackRefreshPool = refreshPool.length
    ? refreshPool
    : eligibleRules.map((rule) => ({
        rule,
        tier: deriveErrorPersistence(profile?.[rule.id]),
        priority: 1,
        reason: 'Auffrischung',
      }));

  const refreshSlots = [];
  for (let i = 0; i < remainingSlotsCount && fallbackRefreshPool.length; i++) {
    const pick = fallbackRefreshPool[i % fallbackRefreshPool.length];
    refreshSlots.push(buildSlotObject(pick.rule, 'refresh', pick.reason, pick.tier, pick.priority));
  }

  // Interleave Vault & Refresh für angenehmen Rhythmus (z. B. V, V, R, V, V, R)
  const slots = [];
  let vi = 0;
  let ri = 0;
  while (vi < vaultSlots.length || ri < refreshSlots.length) {
    if (vi < vaultSlots.length) slots.push(vaultSlots[vi++]);
    if (vi < vaultSlots.length) slots.push(vaultSlots[vi++]);
    if (ri < refreshSlots.length) slots.push(refreshSlots[ri++]);
  }

  const longTermSlots = vaultSlots.filter((s) => s.persistence_tier === 'long_term').length;
  const summaryText =
    `${vaultSlots.length} Fragen aus deinem Error Vault` +
    `${longTermSlots > 0 ? ` (davon ${longTermSlots} Langzeit)` : ''}` +
    ` · ${refreshSlots.length} zur Auffrischung`;

  return {
    mode: 'vault_70_30',
    language,
    totalSlots: slots.length,
    vaultSlotsCount: vaultSlots.length,
    refreshSlotsCount: refreshSlots.length,
    longTermSlotsCount: longTermSlots,
    slots,
    summaryText,
  };
}

/* ============================ Prompt-Builder ============================ */

export function buildFocusDrillPrompt(rule) {
  const id = rule?.id || 'UNKNOWN';
  const name = rule?.name || id;
  const description = rule?.description || '';
  return (
    `Du bist ein englischer Sprachcoach. Der Nutzer übt heute AUSSCHLIESSLICH ` +
    `die Regel \`${id}\` (${name}${description ? `: ${description}` : ''}). ` +
    `Ignoriere alle anderen kleinen Fehler. Gib dem Nutzer kurze deutsche Sätze ` +
    `oder Stichpunkte, die er laut auf Englisch formulieren muss. Wenn die Regel ` +
    `verletzt wird, korrigiere nur diesen Punkt kurz und lass ihn den Satz sofort wiederholen.`
  );
}

/* ============================ Analyzer ============================ */

function splitSentences(text) {
  const parts = String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parts.slice(0, 60);
}

/**
 * Deterministischer Offline-Fallback: läuft nur die regex-basierten
 * `offline_checks` der Regeln. Konservativ: erzeugt ausschließlich `miss`-Einträge,
 * keine unsicheren `hit`-Vermutungen.
 */
export function localAnalyzeText(text, rules, textId = 'local') {
  const evaluations = [];
  const sentences = splitSentences(text);

  for (const sentence of sentences) {
    const seenRule = new Set();
    for (const rule of rules || []) {
      if (seenRule.has(rule.id)) continue;
      for (const check of rule.offline_checks || []) {
        if (check?.result !== 'miss' || !check.pattern) continue;
        let re;
        try {
          re = new RegExp(check.pattern, check.flags || '');
        } catch {
          continue;
        }
        if (re.test(sentence)) {
          evaluations.push({
            sentence,
            rule_id: rule.id,
            result: 'miss',
            correction: null,
            note: check.note || 'Regel prüfen.',
            slip: false,
          });
          seenRule.add(rule.id);
          break;
        }
      }
    }
  }

  return { text_id: textId, evaluations };
}

function normalizeEvaluations(data, rules) {
  const validIds = new Set((rules || []).map((r) => r.id).filter(Boolean));
  const raw = Array.isArray(data?.evaluations) ? data.evaluations : [];
  const out = [];
  for (const ev of raw) {
    const ruleId = ev?.rule_id;
    const result = ev?.result === 'miss' ? 'miss' : ev?.result === 'hit' ? 'hit' : null;
    if (!ruleId || !validIds.has(ruleId) || !result) continue;
    out.push({
      sentence: typeof ev.sentence === 'string' ? ev.sentence : '',
      user_answer: typeof ev.user_answer === 'string' ? ev.user_answer : null,
      rule_id: ruleId,
      result,
      correction: ev?.correction ?? null,
      note: ev?.note ?? null,
      source_id: ev?.source_id ?? null,
      source_kind: ev?.source_kind ?? null,
      weight: ev?.weight ?? undefined,
      slip: false,
    });
  }
  return out;
}

function hasAnyApiKey(settings) {
  return Boolean(
    hasGeminiAccess(settings) ||
      settings?.anthropicApiKey?.trim?.() ||
      settings?.openaiApiKey?.trim?.()
  );
}

/**
 * Analysiert einen Text gegen den Regelkatalog.
 */
export async function analyzeText(text, { rules, sourceId = 'unknown', settings = {}, router } = {}) {
  const localFallback = () => localAnalyzeText(text, rules, sourceId);
  const usableRouter = router?.routeStructuredJson;

  if (!usableRouter || !hasAnyApiKey(settings)) {
    return {
      data: localFallback(),
      tier: 3,
      provider: 'Lokale Engine',
      model: 'rule-based-v1',
      logs: ['Keine API-Keys oder kein Router: lokaler Regel-Evaluator genutzt.'],
    };
  }

  const ids = (rules || []).map((r) => r.id).filter(Boolean).join(', ');
  const systemPrompt =
    `Du bist ein englischer Grammatik-Analyzer für Abitur-LK. ` +
    `Prüfe den Text satzweise AUSSCHLIESSLICH gegen diese Regel-IDs: ${ids || 'keine'}. ` +
    `Bewerte NUR Sätze, in denen eine dieser Regeln tatsächlich relevant ist. ` +
    `Liefere sowohl "hit" als auch "miss", damit klar ist, was bereits funktioniert. ` +
    `Antworte ausschließlich mit validem JSON im Format: ` +
    `{"text_id": string, "evaluations": [{"sentence": string, "rule_id": string, ` +
    `"result": "hit"|"miss", "correction": string|null, "note": string|null}]}.`;

  try {
    const res = await usableRouter(systemPrompt, text, settings, localFallback);
    const evaluations = normalizeEvaluations(res?.data, rules);
    return {
      ...res,
      data: { text_id: sourceId, evaluations },
    };
  } catch (err) {
    return {
      data: localFallback(),
      tier: 3,
      provider: 'Lokale Engine',
      model: 'rule-based-v1',
      logs: [`Analyzer-Fehler, lokaler Fallback: ${err?.message || err}`],
    };
  }
}

/* ============================ Storage ============================ */

function resolveStorage(storage) {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined') {
    return globalThis.localStorage;
  }
  return null;
}

function readJson(storage, key, fallback) {
  const s = resolveStorage(storage);
  if (!s) return fallback;
  try {
    const raw = s.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify(value));
  } catch {
    /* Quota/Privacy-Modus: still ignorieren. */
  }
}

function normalizeProfileEntry(prev, base) {
  if (!prev || typeof prev !== 'object') return base;
  const entry = {
    mastery_score: Number.isFinite(Number(prev.mastery_score))
      ? Math.min(1, Math.max(0, Number(prev.mastery_score)))
      : base.mastery_score,
    total_hits: Number.isFinite(Number(prev.total_hits)) ? Math.max(0, Number(prev.total_hits)) : 0,
    total_misses: Number.isFinite(Number(prev.total_misses)) ? Math.max(0, Number(prev.total_misses)) : 0,
    recent_streak: Number.isFinite(Number(prev.recent_streak)) ? Number(prev.recent_streak) : 0,
    slip_count: Number.isFinite(Number(prev.slip_count)) ? Math.max(0, Number(prev.slip_count)) : 0,
    status: base.status,
    last_tested: prev.last_tested || null,
    miss_days: Array.isArray(prev.miss_days)
      ? prev.miss_days.filter((d) => typeof d === 'string' && d).slice(-MAX_TRACKED_DAYS)
      : [],
    miss_sessions: Array.isArray(prev.miss_sessions)
      ? prev.miss_sessions.filter((d) => typeof d === 'string' && d).slice(-MAX_TRACKED_DAYS)
      : [],
    first_miss_at: prev.first_miss_at || null,
    last_miss_at: prev.last_miss_at || null,
    persistence_tier: 'none',
  };
  entry.status = deriveStatus(entry.mastery_score, entry.total_hits + entry.total_misses);
  entry.persistence_tier = deriveErrorPersistence(entry);
  return entry;
}

export function loadGrammarProfile(rules, storage) {
  const empty = createEmptyProfile(rules || []);
  const saved = readJson(storage, PROFILE_KEY, null);
  if (!saved || typeof saved !== 'object') return empty;
  const profile = {};
  for (const rule of rules || []) {
    const id = rule?.id;
    if (!id) continue;
    profile[id] = normalizeProfileEntry(saved[id], empty[id]);
  }
  return profile;
}

export function saveGrammarProfile(profile, storage) {
  writeJson(storage, PROFILE_KEY, profile);
}

function normalizeHistoryEntry(entry, idx = 0) {
  if (!entry || typeof entry !== 'object') return null;
  const ts = entry.ts || new Date().toISOString();
  const ruleId = String(entry.rule_id || '').trim();
  const result = entry.result === 'miss' ? 'miss' : entry.result === 'hit' ? 'hit' : null;
  if (!ruleId || !result) return null;
  const sourceId = entry.source_id ?? null;
  const sourceKind = inferSourceKind(sourceId, entry.source_kind);
  return {
    id: entry.id || makeHistoryId(ts, ruleId, idx),
    ts,
    rule_id: ruleId,
    result,
    sentence: typeof entry.sentence === 'string' ? entry.sentence : '',
    user_answer: typeof entry.user_answer === 'string' && entry.user_answer.trim() ? entry.user_answer.trim() : null,
    correction: entry.correction ?? null,
    note: entry.note ?? null,
    source_id: sourceId,
    source_kind: sourceKind,
    weight: clampWeight(entry.weight ?? 1),
    slip: Boolean(entry.slip),
    persistence_tier:
      entry.persistence_tier === 'long_term' || entry.persistence_tier === 'short_term' || entry.persistence_tier === 'none'
        ? entry.persistence_tier
        : result === 'miss'
          ? 'short_term'
          : 'none',
  };
}

export function loadErrorHistory(storage) {
  const saved = readJson(storage, HISTORY_KEY, []);
  if (!Array.isArray(saved)) return [];
  return saved
    .slice(-HISTORY_CAP)
    .map((item, idx) => normalizeHistoryEntry(item, idx))
    .filter(Boolean);
}

export function saveErrorHistory(entries, storage) {
  const clean = (Array.isArray(entries) ? entries : [])
    .map((item, idx) => normalizeHistoryEntry(item, idx))
    .filter(Boolean)
    .slice(-HISTORY_CAP);
  writeJson(storage, HISTORY_KEY, clean);
  return clean;
}

export function appendErrorHistory(entries, storage) {
  if (!Array.isArray(entries) || entries.length === 0) return loadErrorHistory(storage);
  const current = loadErrorHistory(storage);
  const normalized = entries.map((item, idx) => normalizeHistoryEntry(item, idx)).filter(Boolean);
  const next = [...current, ...normalized].slice(-HISTORY_CAP);
  writeJson(storage, HISTORY_KEY, next);
  return next;
}

export function removeErrorHistoryEntry(entryId, storage) {
  const id = String(entryId || '').trim();
  const current = loadErrorHistory(storage);
  if (!id) return current;
  const next = current.filter((item) => item.id !== id);
  writeJson(storage, HISTORY_KEY, next);
  return next;
}

export function clearErrorHistory(storage) {
  writeJson(storage, HISTORY_KEY, []);
  return [];
}

/* ============================ Optional AI Pattern Insights Store ============================ */

export function createEmptyVaultInsights() {
  return {
    generated_at: null,
    provider: null,
    model: null,
    analyzed_miss_total: 0,
    items: [],
  };
}

export function normalizeVaultInsightsState(raw) {
  const base = createEmptyVaultInsights();
  if (!raw || typeof raw !== 'object') return base;
  const items = Array.isArray(raw.items)
    ? raw.items
        .filter((it) => it && typeof it === 'object' && String(it.title || '').trim())
        .slice(0, 6)
        .map((it, idx) => ({
          id: String(it.id || `vi_${idx + 1}`),
          title: String(it.title || '').trim().slice(0, 120),
          summary: String(it.summary || '').trim().slice(0, 360),
          related_rule_ids: Array.isArray(it.related_rule_ids)
            ? it.related_rule_ids.map((r) => String(r || '').trim()).filter(Boolean).slice(0, 6)
            : [],
          tip: String(it.tip || '').trim().slice(0, 220),
          dismissed: Boolean(it.dismissed),
        }))
    : [];

  return {
    generated_at: raw.generated_at || null,
    provider: raw.provider || null,
    model: raw.model || null,
    analyzed_miss_total: Number.isFinite(Number(raw.analyzed_miss_total))
      ? Math.max(0, Number(raw.analyzed_miss_total))
      : 0,
    items,
  };
}

export function loadVaultInsights(storage) {
  return normalizeVaultInsightsState(readJson(storage, INSIGHTS_KEY, null));
}

export function saveVaultInsights(payload, storage) {
  const normalized = normalizeVaultInsightsState(payload);
  writeJson(storage, INSIGHTS_KEY, normalized);
  return normalized;
}

export function dismissVaultInsight(insightId, storage) {
  const id = String(insightId || '').trim();
  const current = loadVaultInsights(storage);
  if (!id) return current;
  const next = {
    ...current,
    items: current.items.map((it) => (it.id === id ? { ...it, dismissed: true } : it)),
  };
  return saveVaultInsights(next, storage);
}

/**
 * Zählt deterministisch, wie viele neue Fehler seit der letzten KI-Muster-Analyse
 * hinzugekommen sind (nur Lesefunktion — verändert keine Zähler).
 */
export function countNewMistakesSinceInsight(profile = {}, history = [], insights = null) {
  const totalFromProfile = Object.values(profile || {}).reduce(
    (sum, st) => sum + (Number(st?.total_misses) || 0),
    0
  );
  const totalFromHistory = (Array.isArray(history) ? history : []).filter((h) => h?.result === 'miss').length;
  const currentTotal = Math.max(totalFromProfile, totalFromHistory);
  const analyzedAtTotal = Number(insights?.analyzed_miss_total) || 0;
  return Math.max(0, currentTotal - analyzedAtTotal);
}

/* ============================ Controller ============================ */

/**
 * App-Controller: verbindet Analyzer, Scoring, Error Vault, 70/30-Planer,
 * Muster-Hinweise und Backup-Snapshots für die UI.
 */
export function createGrammarTrackerController({ getSettings, router, storage, getRules }) {
  const ruleList = () => (typeof getRules === 'function' ? getRules() : getRules || []);
  const currentStorage = () => resolveStorage(storage);

  return {
    getRules: ruleList,
    getProfile: () => loadGrammarProfile(ruleList(), currentStorage()),
    getHistory: () => loadErrorHistory(currentStorage()),
    getInsights: () => loadVaultInsights(currentStorage()),

    getFocusRule: (opts) =>
      getFocusRule(loadGrammarProfile(ruleList(), currentStorage()), ruleList(), opts),
    getTopPainPoints: (n) =>
      getTopPainPoints(loadGrammarProfile(ruleList(), currentStorage()), ruleList(), n),
    getRuleStatus: (id) => getRuleStatus(loadGrammarProfile(ruleList(), currentStorage()), id),
    getPastMistakes: (limit) => getPastMistakes(loadErrorHistory(currentStorage()), limit),
    searchErrorHistory: (query) => searchErrorHistory(loadErrorHistory(currentStorage()), query),

    getVaultSummary: (opts = {}) =>
      getErrorVaultSummary({
        profile: loadGrammarProfile(ruleList(), currentStorage()),
        history: loadErrorHistory(currentStorage()),
        rules: ruleList(),
        ...opts,
      }),

    planQuickCheck: (opts = {}) =>
      planVaultQuickCheckSlots({
        profile: loadGrammarProfile(ruleList(), currentStorage()),
        history: loadErrorHistory(currentStorage()),
        rules: ruleList(),
        ...opts,
      }),

    getNewMistakesSinceInsight: () =>
      countNewMistakesSinceInsight(
        loadGrammarProfile(ruleList(), currentStorage()),
        loadErrorHistory(currentStorage()),
        loadVaultInsights(currentStorage())
      ),

    saveInsights: (payload) => {
      const profile = loadGrammarProfile(ruleList(), currentStorage());
      const history = loadErrorHistory(currentStorage());
      const totalFromProfile = Object.values(profile).reduce((s, st) => s + (Number(st?.total_misses) || 0), 0);
      const totalFromHistory = history.filter((h) => h?.result === 'miss').length;
      return saveVaultInsights(
        {
          ...payload,
          generated_at: payload?.generated_at || new Date().toISOString(),
          analyzed_miss_total:
            payload?.analyzed_miss_total ?? Math.max(totalFromProfile, totalFromHistory),
        },
        currentStorage()
      );
    },

    dismissInsight: (insightId) => dismissVaultInsight(insightId, currentStorage()),

    removeHistoryEntry: (entryId) => removeErrorHistoryEntry(entryId, currentStorage()),
    clearHistory: () => clearErrorHistory(currentStorage()),

    /**
     * Analysiert einen freien Text asynchron und aktualisiert Profil + History (1,0× Gewicht).
     */
    async analyzeAndTrack(text, { sourceId = 'unknown', sourceKind = null, weight = FULL_EXAM_WEIGHT } = {}) {
      const trimmed = String(text || '').trim();
      if (!trimmed) return null;
      const rules = ruleList();
      const result = await analyzeText(trimmed, {
        rules,
        sourceId,
        settings: getSettings?.() || {},
        router,
      });
      const profile = loadGrammarProfile(rules, currentStorage());
      const { profile: next, historyEntries, slips, deltas } = applyEvaluations(
        profile,
        result?.data?.evaluations || [],
        {
          now: new Date().toISOString(),
          weight,
          sourceId,
          sourceKind: sourceKind || inferSourceKind(sourceId),
        }
      );
      saveGrammarProfile(next, currentStorage());
      appendErrorHistory(historyEntries, currentStorage());
      return { ...result, applied: historyEntries.length, slips: slips.length, deltas, profile: next };
    },

    /**
     * Übernimmt bereits ermittelte Regel-Evaluationen (Foto-Abgaben, Kapitel, 2-Min.-Check)
     * direkt in den gewichteten EWMA-Algorithmus & das rollierende Error-Vault-Fenster.
     */
    recordEvaluations(
      rawEvaluations,
      { sourceId = 'submission', sourceKind = null, weight = FULL_EXAM_WEIGHT, now = null } = {}
    ) {
      const rules = ruleList();
      const normalized = normalizeEvaluations(
        { text_id: sourceId, evaluations: Array.isArray(rawEvaluations) ? rawEvaluations : [] },
        rules
      );
      if (!normalized.length) {
        return {
          applied: 0,
          slips: 0,
          evaluations: [],
          deltas: [],
          profile: loadGrammarProfile(rules, currentStorage()),
        };
      }
      const profile = loadGrammarProfile(rules, currentStorage());
      const { profile: next, historyEntries, slips, deltas } = applyEvaluations(profile, normalized, {
        now: now || new Date().toISOString(),
        weight,
        sourceId,
        sourceKind: sourceKind || inferSourceKind(sourceId),
      });
      saveGrammarProfile(next, currentStorage());
      appendErrorHistory(historyEntries, currentStorage());
      return {
        applied: historyEntries.length,
        slips: slips.length,
        evaluations: normalized,
        historyEntries,
        deltas,
        profile: next,
      };
    },

    /**
     * Exportiert Profil (inkl. Kurzzeit-/Langzeit-Einstufung), Roll-Fenster-History
     * (inkl. user_answer, source_kind, weight) und Muster-Hinweise für das JSON-Backup.
     */
    getSnapshot() {
      const rules = ruleList();
      return {
        schemaVersion: 2,
        profile: loadGrammarProfile(rules, currentStorage()),
        history: loadErrorHistory(currentStorage()),
        insights: loadVaultInsights(currentStorage()),
      };
    },

    /**
     * Stellt einen gesicherten Grammar-Vault-Snapshot verlustfrei wieder her.
     */
    loadSnapshot(snapshot) {
      if (!snapshot || typeof snapshot !== 'object') return false;
      const rules = ruleList();
      if (snapshot.profile && typeof snapshot.profile === 'object') {
        const empty = createEmptyProfile(rules);
        const restored = {};
        for (const rule of rules) {
          if (!rule?.id) continue;
          restored[rule.id] = normalizeProfileEntry(snapshot.profile[rule.id], empty[rule.id]);
        }
        saveGrammarProfile(restored, currentStorage());
      }
      if (Array.isArray(snapshot.history)) {
        saveErrorHistory(snapshot.history, currentStorage());
      }
      if (snapshot.insights && typeof snapshot.insights === 'object') {
        saveVaultInsights(snapshot.insights, currentStorage());
      }
      return true;
    },

    resetProfile() {
      const empty = createEmptyProfile(ruleList());
      saveGrammarProfile(empty, currentStorage());
      return empty;
    },
  };
}

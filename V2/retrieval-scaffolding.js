/**
 * retrieval-scaffolding.js — Etappe 3: Lernforschung Welle 2 (UPG-L5 & UPG-L6)
 *
 *  - UPG-L5 (Abnehmende Abrufhilfen & Tipp-Knopf):
 *      * Neu / wackelig  -> Buchstabengerüst (`r e _ u c _ a n t`)
 *      * Stabiler        -> Nur Anfangsbuchstabe (`r _ _ _ _ _ _ _ _`)
 *      * Sicher          -> Freier Abruf ohne Gerüst
 *      * Tipp-Knopf      -> Deckt schrittweise +1 Buchstabe auf + liefert erste Silbe für Audio-Tipp
 *
 *  - UPG-L6 (Überlastungs-Schutz, sanfter Wiedereinstieg & Problemwörter):
 *      * Neuwörter-Bremse bei zu vielen fälligen Wiederholungen + optionales Tageszeit-Budget (Min.)
 *      * Sanfter Wiedereinstieg nach Pause sortiert nach FSRS-Erinnerungswahrscheinlichkeit `getRetrievability()`
 *      * Problemwörter-Erkennung & Neuverankerung mit frischem Beispielsatz außerhalb des Dauerdrills
 */

/* ============================================================================
   UPG-L5 — ABNEHMENDE ABRUFHILFEN & TIPP-KNOPF
   ============================================================================ */

export const SCAFFOLD_STAGES = Object.freeze({
  SKELETON: 'skeleton',
  INITIAL: 'initial',
  FREE: 'free',
});

/**
 * Bestimmt die passende Abrufhilfe-Stufe aus dem FSRS-Lernstand einer Karte.
 */
export function resolveScaffoldStage(progressEntry) {
  const fsrs = progressEntry?.fsrs || null;
  const reps = Math.max(Number(fsrs?.reps || 0), Number(progressEntry?.repetitions || 0));
  const lapses = Math.max(Number(fsrs?.lapses || 0), Number(progressEntry?.timesAgain || 0));
  const stability = typeof fsrs?.stability === 'number' ? fsrs.stability : 0;

  if (reps < 2 || stability < 3 || (lapses >= 2 && stability < 6)) {
    return SCAFFOLD_STAGES.SKELETON;
  }
  if (stability < 12 || reps < 3) {
    return SCAFFOLD_STAGES.INITIAL;
  }
  return SCAFFOLD_STAGES.FREE;
}

export function getScaffoldStageLabel(stage) {
  if (stage === SCAFFOLD_STAGES.SKELETON) return 'Buchstabengerüst';
  if (stage === SCAFFOLD_STAGES.INITIAL) return 'Anfangsbuchstabe';
  return 'Freier Abruf';
}

/**
 * Extrahiert eine kurze erste Silbe als optionalen Aussprache-/Tipp-Impuls.
 */
export function extractFirstSyllable(rawWord) {
  const clean = String(rawWord || '')
    .trim()
    .replace(/\([^)]*\)/g, '')
    .replace(/^(to|a|an|the|le|la|les|un|une|se)\s+/i, '')
    .trim();
  if (!clean) return '';
  const firstToken = clean.split(/[\s/-]+/)[0] || '';
  if (firstToken.length <= 3) return firstToken;
  const vowelMatch = firstToken.match(/^[^aeiouyäöüàâéèêëîïôùûç]*[aeiouyäöüàâéèêëîïôùûç]+[^aeiouyäöüàâéèêëîïôùûç]?/i);
  if (vowelMatch && vowelMatch[0].length >= 2 && vowelMatch[0].length < firstToken.length) {
    return vowelMatch[0];
  }
  return firstToken.slice(0, Math.min(3, firstToken.length));
}

function isLetterChar(ch) {
  return /\p{L}/u.test(ch);
}

/**
 * Bereinigt Zieltexte für das Buchstabengerüst:
 * - Entfernt Klammer-Hinweise wie „(etw.)“ / „(sb/sth)“
 * - Nimmt bei langen Synonym-Aufzählungen („schlüssig, zusammenhängend, folgerichtig“)
 *   nur den ersten Kernbegriff, damit nie eine unlesbare 30-Buchstaben-Wand entsteht.
 */
export function extractScaffoldTarget(rawText) {
  const withoutParens = String(rawText || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .trim();
  if (!withoutParens) return '';

  // Bei mehreren Alternativen (Komma, Semikolon, Schrägstrich) den ersten Hauptbegriff nehmen
  const firstVariant = withoutParens.split(/\s*[,;/|]\s*/)[0]?.trim() || withoutParens;
  const tokens = firstVariant.split(/\s+/).filter(Boolean);
  if (tokens.length <= 3) return tokens.join(' ');
  // Falls eine lange Phrase (> 3 Wörter) vorliegt, auf die ersten 3 Wörter begrenzen
  return tokens.slice(0, 3).join(' ');
}

/**
 * Erzeugt ein klares, wortweise gruppiertes Buchstabengerüst (Monospace-kompatibel) für ein Zielwort.
 *
 * - `skeleton`: zeigt 1. Buchstabe + letzter Buchstabe (ab Länge >= 5) + jeden ~3. Buchstaben
 * - `initial`:  zeigt nur den 1. Buchstaben jedes Wortes + Unterstriche
 * - `free`:     zeigt ohne Tipp nichts (`visible: false`); erst nach Tipp-Klick (`extraRevealed > 0`)
 *               wird schrittweise der Anfangsbuchstabe + weitere Buchstaben aufgedeckt.
 */
export function buildLetterScaffold(targetWord, stage = SCAFFOLD_STAGES.SKELETON, extraRevealed = 0) {
  const raw = extractScaffoldTarget(targetWord);
  const safeExtra = Math.max(0, Math.floor(Number(extraRevealed) || 0));
  const firstSyllable = extractFirstSyllable(raw);

  if (!raw) {
    return {
      stage,
      stageLabel: getScaffoldStageLabel(stage),
      visible: false,
      display: '',
      words: [],
      wordCount: 0,
      summaryLabel: '',
      revealedCount: 0,
      totalLetters: 0,
      remainingHidden: 0,
      firstSyllable: '',
    };
  }

  // In freier Stufe bleibt das Gerüst standardmäßig verborgen, bis der Lernende aktiv den Tipp drückt.
  if (stage === SCAFFOLD_STAGES.FREE && safeExtra === 0) {
    const totalLetters = [...raw].filter(isLetterChar).length;
    const wordCount = raw.split(/\s+/).filter(Boolean).length;
    return {
      stage,
      stageLabel: getScaffoldStageLabel(stage),
      visible: false,
      display: '',
      words: [],
      wordCount,
      summaryLabel: `${wordCount === 1 ? '1 Wort' : `${wordCount} Wörter`} · ${totalLetters} Buchst.`,
      revealedCount: 0,
      totalLetters,
      remainingHidden: totalLetters,
      firstSyllable,
    };
  }

  const chars = [...raw];
  const letterIndices = [];
  const wordStartIndices = new Set();
  const wordEndIndices = new Set();

  let inWord = false;
  for (let i = 0; i < chars.length; i++) {
    if (isLetterChar(chars[i])) {
      letterIndices.push(i);
      if (!inWord) {
        wordStartIndices.add(i);
        inWord = true;
      }
      if (i + 1 >= chars.length || !isLetterChar(chars[i + 1])) {
        wordEndIndices.add(i);
      }
    } else {
      inWord = false;
    }
  }

  const revealedSet = new Set();

  if (stage === SCAFFOLD_STAGES.SKELETON) {
    // 1. Buchstabe immer, letzter Buchstabe bei längeren Wörtern + Stütz-Buchstaben (~35–45 %)
    for (const idx of wordStartIndices) revealedSet.add(idx);
    if (letterIndices.length >= 5) {
      for (const idx of wordEndIndices) revealedSet.add(idx);
    }
    for (let pos = 0; pos < letterIndices.length; pos++) {
      if (pos > 0 && pos % 3 === 1 && revealedSet.size < Math.ceil(letterIndices.length * 0.45)) {
        revealedSet.add(letterIndices[pos]);
      }
    }
  } else if (stage === SCAFFOLD_STAGES.INITIAL) {
    for (const idx of wordStartIndices) revealedSet.add(idx);
  } else if (stage === SCAFFOLD_STAGES.FREE && safeExtra > 0) {
    // Bei erstem Tipp in der freien Stufe: Anfangsbuchstabe zeigen, danach schrittweise weiter
    for (const idx of wordStartIndices) revealedSet.add(idx);
  }

  // Zusätzliche Buchstaben über Tipp-Knopf schrittweise von links nach rechts aufdecken
  const extraSteps = stage === SCAFFOLD_STAGES.FREE ? Math.max(0, safeExtra - 1) : safeExtra;
  let added = 0;
  for (const idx of letterIndices) {
    if (added >= extraSteps) break;
    if (!revealedSet.has(idx)) {
      revealedSet.add(idx);
      added += 1;
    }
  }

  // Wortweise Gruppen für klare, übersichtliche Darstellung ohne 30-Zeichen-Wand
  const words = [];
  let curTokens = [];
  let curLetters = 0;
  const flushWord = () => {
    if (!curTokens.length) return;
    words.push({
      display: curTokens.join(' '),
      letterCount: curLetters,
    });
    curTokens = [];
    curLetters = 0;
  };

  const outTokens = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isLetterChar(ch)) {
      const shown = revealedSet.has(i) ? ch : '_';
      outTokens.push(shown);
      curTokens.push(shown);
      curLetters += 1;
    } else if (ch === ' ') {
      outTokens.push('  ');
      flushWord();
    } else {
      outTokens.push(ch);
      curTokens.push(ch);
    }
  }
  flushWord();

  const display = outTokens
    .join(' ')
    .replace(/\s{3,}/g, '   ')
    .trim();

  const wordCount = words.length || 1;
  const summaryLabel = `${wordCount === 1 ? '1 Wort' : `${wordCount} Wörter`} · ${letterIndices.length} Buchst.`;

  return {
    stage,
    stageLabel: getScaffoldStageLabel(stage),
    visible: true,
    display,
    words,
    wordCount,
    summaryLabel,
    revealedCount: revealedSet.size,
    totalLetters: letterIndices.length,
    remainingHidden: Math.max(0, letterIndices.length - revealedSet.size),
    firstSyllable,
  };
}

/**
 * Bewertungs-Sperre nach Tipp-Nutzung:
 * Wer Buchstaben-Tipps oder Silben-Audio genutzt hat, kann nicht mehr auf
 * „Einfach“ (die beste FSRS-Stufe) drücken — bei mehreren Tipps max. „Schwer“.
 */
export function evaluateTipRatingPolicy({
  tipsUsed = 0,
  syllableUsed = false,
  totalLetters = 0,
  baseSuggestion = null,
} = {}) {
  const safeTips = Math.max(0, Math.floor(Number(tipsUsed) || 0));
  const usedSyllable = Boolean(syllableUsed);
  const safeTotal = Math.max(0, Math.floor(Number(totalLetters) || 0));

  if (safeTips === 0 && !usedSyllable) {
    return {
      active: false,
      maxOutcome: 'easy',
      lockedOutcomes: [],
      adjustedSuggestion: baseSuggestion,
      capNotice: '',
    };
  }

  const heavyRevealRatio = safeTotal >= 4 && safeTips / safeTotal >= 0.45;
  const isHeavyAssist = safeTips >= 2 || (safeTips >= 1 && usedSyllable) || heavyRevealRatio;

  if (isHeavyAssist) {
    const label = safeTips >= 2 ? `${safeTips} Tipps genutzt` : 'Tipp + Silbe genutzt';
    return {
      active: true,
      maxOutcome: 'hard',
      lockedOutcomes: ['good', 'easy', 'perfect'],
      adjustedSuggestion: 'hard',
      capNotice: `${label} · automatisch max. „Schwer“`,
    };
  }

  const adjusted =
    !baseSuggestion || baseSuggestion === 'easy' || baseSuggestion === 'perfect' ? 'good' : baseSuggestion;
  const label = usedSyllable ? 'Silben-Tipp genutzt' : '1 Tipp genutzt';
  return {
    active: true,
    maxOutcome: 'good',
    lockedOutcomes: ['easy', 'perfect'],
    adjustedSuggestion: adjusted,
    capNotice: `${label} · „Einfach“ automatisch gesperrt`,
  };
}

export function isOutcomeLockedByTips(outcome, policy) {
  if (!policy || !Array.isArray(policy.lockedOutcomes)) return false;
  const normalized = outcome === 'perfect' ? 'easy' : String(outcome || '').toLowerCase();
  return policy.lockedOutcomes.includes(normalized) || policy.lockedOutcomes.includes(String(outcome || '').toLowerCase());
}

/* ============================================================================
   UPG-L6 — ÜBERLASTUNGS-SCHUTZ, SANFTER WIEDEREINSTIEG & PROBLEMWÖRTER
   ============================================================================ */

export const DEFAULT_DUE_THROTTLE_THRESHOLD = 25;
export const DEFAULT_SECONDS_PER_CARD = 18;

/**
 * Berechnet Neuwörter-Bremse und optionales Tageszeit-Budget (in Minuten).
 * Wenn fällige Wiederholungen stark anwachsen, werden neue Karten ruhig gedrosselt
 * statt einen demotivierenden Rückstau aufzubauen.
 */
export function evaluateOverloadGuard({
  dueCount = 0,
  dueThreshold = DEFAULT_DUE_THROTTLE_THRESHOLD,
  dailyMinutesBudget = 0,
  avgSecPerCard = DEFAULT_SECONDS_PER_CARD,
  baseLightQuota = 3,
  baseChallengingQuota = 5,
  baseDailyGoal = 20,
} = {}) {
  const safeDue = Math.max(0, Math.floor(Number(dueCount) || 0));
  const safeThreshold = Math.max(8, Math.floor(Number(dueThreshold) || DEFAULT_DUE_THROTTLE_THRESHOLD));
  const safeMinutes = Math.max(0, Math.floor(Number(dailyMinutesBudget) || 0));
  const safeSec = Math.max(8, Math.min(60, Number(avgSecPerCard) || DEFAULT_SECONDS_PER_CARD));

  let lightQuota = Math.max(0, Math.floor(Number(baseLightQuota) || 0));
  let challengingQuota = Math.max(0, Math.floor(Number(baseChallengingQuota) || 0));
  let recommendedLimit = Math.max(1, Math.floor(Number(baseDailyGoal) || 20));
  let level = 'normal'; // 'normal' | 'soft' | 'brake'
  let message = '';

  // 1. Optionales Tageszeit-Budget bestimmt die Gesamt-Kartenkapazität pro Tag
  if (safeMinutes > 0) {
    const budgetCards = Math.max(5, Math.floor((safeMinutes * 60) / safeSec));
    recommendedLimit = Math.min(recommendedLimit, budgetCards);
    const remainingSlotsForNew = Math.max(0, budgetCards - safeDue);
    if (remainingSlotsForNew === 0) {
      lightQuota = 0;
      challengingQuota = 0;
      level = 'brake';
      message = `Tageszeit-Budget (${safeMinutes} Min.): Heute zuerst ${Math.min(safeDue, budgetCards)} fällige Wiederholungen — neue Wörter pausieren.`;
    } else if (remainingSlotsForNew < lightQuota + challengingQuota) {
      const ratio = remainingSlotsForNew / Math.max(1, lightQuota + challengingQuota);
      lightQuota = Math.min(lightQuota, Math.max(0, Math.round(lightQuota * ratio)));
      challengingQuota = Math.max(0, remainingSlotsForNew - lightQuota);
      level = 'soft';
      message = `Tageszeit-Budget (${safeMinutes} Min.): Neue Wörter sanft auf ${lightQuota + challengingQuota} begrenzt.`;
    }
  }

  // 2. Neuwörter-Bremse nach fälliger Last
  if (safeDue >= safeThreshold) {
    lightQuota = 0;
    challengingQuota = 0;
    level = 'brake';
    message = `Neuwörter-Bremse aktiv: Zuerst ${safeDue} fällige Wiederholungen in Ruhe festigen — neue Wörter starten automatisch danach wieder.`;
  } else if (safeDue >= Math.round(safeThreshold * 0.65) && level === 'normal') {
    lightQuota = Math.ceil(lightQuota / 2);
    challengingQuota = Math.ceil(challengingQuota / 2);
    level = 'soft';
    message = `Sanfte Neuwörter-Bremse: Heute maximal ${lightQuota + challengingQuota} neue Wörter, damit fällige Karten leicht bleiben.`;
  }

  return {
    dueCount: safeDue,
    dueThreshold: safeThreshold,
    dailyMinutesBudget: safeMinutes,
    throttled: level !== 'normal',
    brakeActive: level === 'brake',
    level,
    lightQuota,
    challengingQuota,
    recommendedLimit,
    message,
  };
}

/**
 * Sanfter Wiedereinstieg nach einer Pause:
 * Ordnet fällige Karten nach ihrer aktuellen FSRS-Erinnerungswahrscheinlichkeit (`getRetrievability()`),
 * sodass man mit machbaren, noch greifbaren Karten warm wird statt an einem roten Rückstau-Berg zu scheitern.
 */
export function computeGentleReturnOrder(
  dueEntries = [],
  { getRetrievability = null, now = new Date(), gentleMinDue = 8, overdueGapDays = 3 } = {}
) {
  const entries = Array.isArray(dueEntries) ? [...dueEntries] : [];
  if (!entries.length) {
    return {
      ordered: [],
      isGentleReturn: false,
      maxOverdueDays: 0,
      warmUpCount: 0,
      calmHeadline: '',
    };
  }

  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  let maxOverdueDays = 0;

  const scored = entries.map((entry) => {
    const fsrs = entry?.progress?.fsrs || null;
    const dueMs = fsrs?.due ? Date.parse(fsrs.due) : NaN;
    const overdueDays = Number.isFinite(dueMs) ? Math.max(0, (nowMs - dueMs) / (24 * 60 * 60 * 1000)) : 0;
    if (overdueDays > maxOverdueDays) maxOverdueDays = overdueDays;

    let r = 0.7;
    if (typeof getRetrievability === 'function' && fsrs) {
      try {
        const computed = Number(getRetrievability(fsrs, new Date(nowMs)));
        if (Number.isFinite(computed)) r = Math.max(0, Math.min(1, computed));
      } catch {
        // Fallback auf einfache Zeitabschätzung
      }
    } else {
      const stab = Math.max(0.5, Number(fsrs?.stability || 1));
      r = Math.max(0.05, Math.min(0.99, Math.exp(-overdueDays / (stab * 2.5))));
    }

    const isLeech = Boolean(fsrs?.leech) || Number(fsrs?.lapses || 0) >= 4;
    // Sanfter Score: machbare Karten (R ~0.55–0.90) zuerst, chronische Sorgenkinder etwas später nach Warm-up
    const warmUpScore = r - (isLeech ? 0.35 : 0);
    return { entry, r, overdueDays, isLeech, warmUpScore };
  });

  const isGentleReturn = entries.length >= gentleMinDue || maxOverdueDays >= overdueGapDays;
  if (!isGentleReturn) {
    return {
      ordered: entries,
      isGentleReturn: false,
      maxOverdueDays: Math.round(maxOverdueDays),
      warmUpCount: 0,
      calmHeadline: '',
    };
  }

  scored.sort((a, b) => b.warmUpScore - a.warmUpScore);
  const warmUpCount = Math.min(5, scored.filter((s) => s.r >= 0.45 && !s.isLeech).length || Math.min(3, scored.length));

  return {
    ordered: scored.map((s) => s.entry),
    isGentleReturn: true,
    maxOverdueDays: Math.round(maxOverdueDays),
    warmUpCount,
    calmHeadline: `Sanfter Wiedereinstieg · wir starten ruhig mit ${warmUpCount} gut greifbaren Karten`,
  };
}

/**
 * Erkennt chronische Problemwörter (Leeches / >= 4 Fehlversuche), die noch nicht
 * für den aktuellen Fehlversuchs-Stand in einem frischen Satz neu verankert wurden.
 */
export function needsProblemWordReanchor(progressEntry) {
  if (!progressEntry) return false;
  const fsrs = progressEntry.fsrs || {};
  const lapses = Math.max(Number(fsrs.lapses || 0), Number(progressEntry.timesAgain || 0));
  const isChronic = Boolean(fsrs.leech) || lapses >= 4;
  if (!isChronic) return false;
  const alreadyAt = Number(progressEntry.reanchoredAtLapse || 0);
  return lapses > alreadyAt || (Boolean(fsrs.leech) && !progressEntry.reanchoredAt);
}

/**
 * Erstellt offline einen frischen, klaren Neuverankerungs-Impuls für ein Problemwort,
 * wenn keine KI aktiv ist oder sofort ein neuer Kontext gebraucht wird.
 */
export function buildOfflineReanchorSentence(vocab) {
  const word = String(vocab?.word || '').trim();
  const trans = String(vocab?.translation || '').trim();
  const lang = String(vocab?.language || 'en').toLowerCase();
  if (!word) return '';

  if (lang === 'fr') {
    return `Dans une discussion claire, on peut utiliser « ${word} » pour exprimer « ${trans || word} » de façon précise.`;
  }
  return `In a real conversation, you can remember "${word}" whenever you want to express "${trans || word}" clearly.`;
}

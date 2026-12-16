/**
 * Vocabeln V2 — Fairer Streak-Service
 * - Lokale Ortszeit mit Tageswechsel erst um 03:00 Uhr
 * - Jeder Tag zählt ab 1 Lern-Aktion (Vokabel, Grammatik oder Reader)
 * - Stiller 2-Tage-Puffer (Streak-Freeze) im Hintergrund, lädt nach 5 Lerntagen still wieder auf
 */

export const STREAK_CUTOFF_HOUR = 3;
export const STREAK_MIN_ACTIONS_PER_DAY = 1;
export const STREAK_MAX_BUFFER_DAYS = 2;
export const STREAK_RECHARGE_DAYS = 5;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatLocalDateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Liefert das logische Tagesdatum (YYYY-MM-DD) in lokaler Ortszeit.
 * Vor 03:00 Uhr morgens zählt noch der vorherige Kalendertag.
 */
export function getLogicalDateKey(now = new Date(), cutoffHour = STREAK_CUTOFF_HOUR) {
  const shifted = new Date(now.getTime());
  shifted.setHours(shifted.getHours() - cutoffHour);
  return formatLocalDateKey(shifted);
}

/**
 * Liefert das logische Datum vor `days` Tagen.
 */
export function getLogicalYesterdayKey(now = new Date(), cutoffHour = STREAK_CUTOFF_HOUR) {
  const shifted = new Date(now.getTime());
  shifted.setHours(shifted.getHours() - cutoffHour);
  shifted.setDate(shifted.getDate() - 1);
  return formatLocalDateKey(shifted);
}

/**
 * Berechnet die Kalendertag-Differenz (newerKey - olderKey) zeitzonen-sicher via UTC-Mitternacht.
 */
export function diffDateKeys(olderKey, newerKey) {
  if (!olderKey || !newerKey) return 0;
  const parse = (k) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k).trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const a = parse(olderKey);
  const b = parse(newerKey);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / 86400000);
}

export function normalizeStreakState(raw = {}, todayKey = getLogicalDateKey()) {
  const bufferDays = Number.isFinite(Number(raw.bufferDays))
    ? Math.max(0, Math.min(STREAK_MAX_BUFFER_DAYS, Math.floor(Number(raw.bufferDays))))
    : STREAK_MAX_BUFFER_DAYS;
  const rechargeProgress = Number.isFinite(Number(raw.rechargeProgress))
    ? Math.max(0, Math.floor(Number(raw.rechargeProgress)))
    : 0;
  const reviewedToday = raw.todayDate === todayKey ? Math.max(0, Number(raw.reviewedToday || 0)) : 0;

  return {
    count: Math.max(0, Math.floor(Number(raw.count || 0))),
    lastActiveDate: raw.lastActiveDate || null,
    streakAwardedDate: raw.streakAwardedDate || null,
    reviewedToday,
    todayDate: todayKey,
    bufferDays,
    rechargeProgress,
    lastActionSource: raw.lastActionSource || null,
  };
}

/**
 * Prüft beim Tageswechsel / App-Start, ob der Streak noch aktiv ist
 * (inkl. stillem 2-Tage-Puffer) oder nach > (1 + bufferDays) verpassten Tagen abgelaufen ist.
 */
export function reconcileFairStreak(raw = {}, todayKey = getLogicalDateKey()) {
  const state = normalizeStreakState(raw, todayKey);
  const lastDate = state.streakAwardedDate || state.lastActiveDate;
  if (!lastDate || state.count <= 0) {
    return state;
  }

  const gap = diffDateKeys(lastDate, todayKey);
  if (gap <= 1) {
    return state;
  }

  const missedDays = gap - 1;
  if (missedDays <= state.bufferDays) {
    // Stiller Puffer deckt die Pause ab — Count bleibt erhalten bis zur nächsten Aktion
    return state;
  }

  // Mehr Tage verpasst als Puffer vorhanden: Streak ist unterbrochen
  return {
    ...state,
    count: 0,
    bufferDays: STREAK_MAX_BUFFER_DAYS,
    rechargeProgress: 0,
  };
}

/**
 * Verbucht eine Lern-Aktion (Vokabel, Grammatik oder Reader) für den heutigen logischen Tag.
 * Bereits ab 1 Aktion gilt der Tag als erledigt.
 */
export function recordStreakActivity(
  raw = {},
  { increment = 1, source = 'vocab', todayKey = getLogicalDateKey() } = {}
) {
  const state = normalizeStreakState(raw, todayKey);
  const inc = Math.max(0, Number(increment) || 0);
  const reviewedToday = state.reviewedToday + inc;

  if (inc <= 0) {
    return {
      streak: { ...state, reviewedToday },
      justSecuredToday: false,
      usedBufferDays: 0,
      rechargedBuffer: false,
    };
  }

  // Heute bereits gesichert -> nur Zähler hochzählen
  if (state.streakAwardedDate === todayKey) {
    return {
      streak: {
        ...state,
        reviewedToday,
        lastActiveDate: todayKey,
        lastActionSource: source || state.lastActionSource,
      },
      justSecuredToday: false,
      usedBufferDays: 0,
      rechargedBuffer: false,
    };
  }

  // Erster Abschluss heute (ab >= 1 Aktion)
  const lastDate = state.streakAwardedDate || state.lastActiveDate;
  let nextCount = state.count;
  let nextBuffer = state.bufferDays;
  let nextRecharge = state.rechargeProgress;
  let usedBufferDays = 0;
  let rechargedBuffer = false;

  if (!lastDate || nextCount <= 0) {
    nextCount = Math.max(1, nextCount + 1);
    if (nextBuffer < STREAK_MAX_BUFFER_DAYS) {
      nextRecharge += 1;
      if (nextRecharge >= STREAK_RECHARGE_DAYS) {
        nextBuffer = Math.min(STREAK_MAX_BUFFER_DAYS, nextBuffer + 1);
        nextRecharge = 0;
        rechargedBuffer = true;
      }
    }
  } else {
    const gap = diffDateKeys(lastDate, todayKey);
    if (gap <= 0) {
      nextCount = Math.max(1, nextCount);
    } else if (gap === 1) {
      nextCount += 1;
      if (nextBuffer < STREAK_MAX_BUFFER_DAYS) {
        nextRecharge += 1;
        if (nextRecharge >= STREAK_RECHARGE_DAYS) {
          nextBuffer = Math.min(STREAK_MAX_BUFFER_DAYS, nextBuffer + 1);
          nextRecharge = 0;
          rechargedBuffer = true;
        }
      } else {
        nextRecharge = 0;
      }
    } else {
      const missedDays = gap - 1;
      if (missedDays <= nextBuffer) {
        usedBufferDays = missedDays;
        nextBuffer = Math.max(0, nextBuffer - missedDays);
        nextCount += 1;
        // Am Tag nach dem Puffer zählt dieser aktive Tag bereits als 1. Aufladetick
        nextRecharge += 1;
        if (nextRecharge >= STREAK_RECHARGE_DAYS && nextBuffer < STREAK_MAX_BUFFER_DAYS) {
          nextBuffer = Math.min(STREAK_MAX_BUFFER_DAYS, nextBuffer + 1);
          nextRecharge = 0;
          rechargedBuffer = true;
        }
      } else {
        // Puffer reichte nicht -> fairer Neustart bei 1 Tag mit vollem 2-Tage-Puffer
        nextCount = 1;
        nextBuffer = STREAK_MAX_BUFFER_DAYS;
        nextRecharge = 0;
      }
    }
  }

  return {
    streak: {
      count: nextCount,
      lastActiveDate: todayKey,
      streakAwardedDate: todayKey,
      reviewedToday,
      todayDate: todayKey,
      bufferDays: nextBuffer,
      rechargeProgress: nextRecharge,
      lastActionSource: source || state.lastActionSource,
    },
    justSecuredToday: reviewedToday >= STREAK_MIN_ACTIONS_PER_DAY,
    usedBufferDays,
    rechargedBuffer,
  };
}

/**
 * Findet alle Start-/End-Indizes eines Suchbegriffs (case-insensitive) im JSON-Text.
 */
export function findJsonTextMatches(text, query) {
  const hay = String(text || '');
  const needle = String(query || '').trim();
  if (!hay || !needle) return [];
  const hayLower = hay.toLowerCase();
  const needleLower = needle.toLowerCase();
  const matches = [];
  let pos = 0;
  while (pos <= hayLower.length - needleLower.length) {
    const idx = hayLower.indexOf(needleLower, pos);
    if (idx === -1) break;
    matches.push({ start: idx, end: idx + needle.length });
    pos = idx + Math.max(1, needle.length);
  }
  return matches;
}

/**
 * Validiert eine manuelle Streak-Eingabe als ganze Zahl >= 0.
 */
export function parseValidStreakCount(raw) {
  const str = String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < 0) return null;
  return num;
}


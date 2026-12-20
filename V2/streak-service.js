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

function normalizeActiveDatesList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  for (const item of rawList) {
    const s = String(item || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) seen.add(s);
  }
  return Array.from(seen).sort().slice(-730);
}

export function computeLongestStreakRun(activeDates = []) {
  const sorted = normalizeActiveDatesList(activeDates);
  if (!sorted.length) return 0;
  let best = 1;
  let cur = 1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = diffDateKeys(sorted[i - 1], sorted[i]);
    if (gap === 1) {
      cur += 1;
      if (cur > best) best = cur;
    } else if (gap > 1) {
      cur = 1;
    }
  }
  return best;
}

export function normalizeStreakState(raw = {}, todayKey = getLogicalDateKey()) {
  const bufferDays = Number.isFinite(Number(raw.bufferDays))
    ? Math.max(0, Math.min(STREAK_MAX_BUFFER_DAYS, Math.floor(Number(raw.bufferDays))))
    : STREAK_MAX_BUFFER_DAYS;
  const rechargeProgress = Number.isFinite(Number(raw.rechargeProgress))
    ? Math.max(0, Math.floor(Number(raw.rechargeProgress)))
    : 0;
  const reviewedToday = raw.todayDate === todayKey ? Math.max(0, Number(raw.reviewedToday || 0)) : 0;
  const count = Math.max(0, Math.floor(Number(raw.count || 0)));
  const activeDates = normalizeActiveDatesList(raw.activeDates);
  const longestStreak = Math.max(
    count,
    Math.max(0, Math.floor(Number(raw.longestStreak || 0))),
    computeLongestStreakRun(activeDates)
  );

  return {
    count,
    longestStreak,
    activeDates,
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

  const nextActiveDates = state.activeDates.includes(todayKey)
    ? state.activeDates
    : normalizeActiveDatesList([...state.activeDates, todayKey]);

  // Heute bereits gesichert -> nur Zähler hochzählen
  if (state.streakAwardedDate === todayKey) {
    return {
      streak: {
        ...state,
        activeDates: nextActiveDates,
        longestStreak: Math.max(state.longestStreak, state.count, computeLongestStreakRun(nextActiveDates)),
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
      longestStreak: Math.max(state.longestStreak, nextCount, computeLongestStreakRun(nextActiveDates)),
      activeDates: nextActiveDates,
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

function shiftDateKey(dateKey, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  return formatLocalDateKey(d);
}

/**
 * Baut eine vollständige, rein echte Monats- und Tagesdaten-Übersicht für die Lernserie-Seite
 * aus Streak-Historie, Vokabel-Kalender, Progress-Zeitstempeln und heutiger Tagesrunde.
 */
export function buildStreakCalendarSnapshot({
  streak = {},
  progress = {},
  vocabList = [],
  calendarLog = {},
  todayPlannedWords = [],
  todayKey = getLogicalDateKey(),
} = {}) {
  const reconciled = reconcileFairStreak(streak || {}, todayKey);
  const completedToday =
    reconciled.streakAwardedDate === todayKey ||
    (reconciled.todayDate === todayKey && Number(reconciled.reviewedToday || 0) >= STREAK_MIN_ACTIONS_PER_DAY);

  const doneDates = new Set(reconciled.activeDates || []);
  const wordsByDate = new Map();
  const plannedByDate = new Map();

  const addWord = (map, key, word) => {
    const clean = String(word || '').trim();
    if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key) || !clean) return;
    if (!map.has(key)) map.set(key, []);
    const arr = map.get(key);
    if (!arr.some((w) => w.toLowerCase() === clean.toLowerCase())) {
      arr.push(clean);
    }
  };

  if (completedToday) doneDates.add(todayKey);
  if (reconciled.streakAwardedDate && reconciled.streakAwardedDate <= todayKey) {
    doneDates.add(reconciled.streakAwardedDate);
  }

  // Rückwirkende Rekonstruktion laufender Streak-Tage, falls activeDates noch leer war
  const anchorDate = reconciled.streakAwardedDate || reconciled.lastActiveDate;
  if (anchorDate && reconciled.count > 0) {
    for (let i = 0; i < Math.min(reconciled.count, 365); i++) {
      const k = shiftDateKey(anchorDate, -i);
      if (k && k <= todayKey) doneDates.add(k);
    }
  }

  // 1. Echte gelernte Wörter aus dem Vokabel-Kalender (vocabeln_calendar_log_v1)
  if (calendarLog && typeof calendarLog === 'object') {
    for (const [k, entries] of Object.entries(calendarLog)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !Array.isArray(entries) || entries.length === 0) continue;
      if (k <= todayKey) doneDates.add(k);
      for (const entry of entries) {
        addWord(wordsByDate, k, entry?.word);
      }
    }
  }

  // 2. Rückwirkender Abgleich aus state.progress (lastReviewed & anstehende FSRS-Termine)
  const vocabById = new Map();
  for (const w of vocabList || []) {
    if (w && w.id) vocabById.set(w.id, w);
  }
  if (progress && typeof progress === 'object') {
    for (const [id, entry] of Object.entries(progress)) {
      if (!entry || typeof entry !== 'object') continue;
      const wordText = vocabById.get(id)?.word || '';
      const rawReview = entry.lastReviewed || entry.lastReviewedAt || entry.fsrs?.last_review;
      if (rawReview) {
        const dt = new Date(rawReview);
        if (!Number.isNaN(dt.getTime())) {
          const revKey = getLogicalDateKey(dt);
          if (revKey <= todayKey) {
            doneDates.add(revKey);
            if (wordText) addWord(wordsByDate, revKey, wordText);
          }
        }
      }
      // Historische reviewLog-Einträge ebenfalls zuordnen, damit vergangene Tage ihre Wörter behalten
      if (Array.isArray(entry.reviewLog)) {
        for (const ev of entry.reviewLog) {
          const rawTs = ev && (ev.at || ev.ts || ev.date || ev.reviewedAt || (typeof ev === 'string' || typeof ev === 'number' ? ev : null));
          if (!rawTs) continue;
          const dt = new Date(rawTs);
          if (!Number.isNaN(dt.getTime())) {
            const revKey = getLogicalDateKey(dt);
            if (revKey <= todayKey) {
              doneDates.add(revKey);
              if (wordText) addWord(wordsByDate, revKey, wordText);
            }
          }
        }
      }
      const rawNextDue = entry.nextDueAt || entry.fsrs?.due;
      if (rawNextDue) {
        let dueKey = '';
        if (typeof rawNextDue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawNextDue)) {
          dueKey = rawNextDue;
        } else {
          const dueDt = new Date(rawNextDue);
          if (!Number.isNaN(dueDt.getTime())) dueKey = getLogicalDateKey(dueDt);
        }
        if (dueKey && dueKey > todayKey && wordText) {
          addWord(plannedByDate, dueKey, wordText);
        }
      }
    }
  }

  // 3. Heutige geplante Wörter (für den Tages-Detailbereich, wenn heute noch offen oder ergänzt)
  for (const w of todayPlannedWords || []) {
    addWord(plannedByDate, todayKey, typeof w === 'string' ? w : w?.word);
  }

  const longestStreak = Math.max(
    reconciled.longestStreak || 0,
    reconciled.count || 0,
    computeLongestStreakRun(Array.from(doneDates))
  );

  const countDoneInMonth = (year, monthZero) => {
    const prefix = `${year}-${pad2(monthZero + 1)}-`;
    let n = 0;
    for (const k of doneDates) {
      if (k.startsWith(prefix)) n += 1;
    }
    return n;
  };

  const getDayDetail = (dateKey) => {
    const isToday = dateKey === todayKey;
    const isFuture = dateKey > todayKey;
    const done = doneDates.has(dateKey);
    const learnedWords = (wordsByDate.get(dateKey) || []).slice(0, 12);
    const scheduledWords = (plannedByDate.get(dateKey) || []).slice(0, 12);

    if (isToday) {
      const displayWords = learnedWords.length ? learnedWords : scheduledWords;
      const statusLabel = completedToday ? 'Erledigt' : 'Heute noch offen';
      let note = '';
      if (completedToday) {
        note = learnedWords.length
          ? `Heute gelernt & wiederholt (${learnedWords.length} ${learnedWords.length === 1 ? 'Wort' : 'Wörter'}):`
          : `${Math.max(1, reconciled.reviewedToday || 1)} Lern-Aktionen heute abgeschlossen.`;
      } else {
        note = scheduledWords.length
          ? `Für deine heutige Tagesrunde vorgesehen (${scheduledWords.length} ${scheduledWords.length === 1 ? 'Wort' : 'Wörter'}):`
          : '1 Lern-Aktion sichert deinen heutigen Tag.';
      }
      return { key: dateKey, done: completedToday, isToday: true, isFuture: false, statusLabel, note, words: displayWords };
    }

    if (isFuture) {
      return {
        key: dateKey,
        done: false,
        isToday: false,
        isFuture: true,
        statusLabel: 'Geplant',
        note: scheduledWords.length
          ? `Fällige FSRS-Wiederholungen an diesem Tag (${scheduledWords.length} ${scheduledWords.length === 1 ? 'Wort' : 'Wörter'}) — neue Tagesvokabeln kommen zusätzlich dazu:`
          : 'Noch keine festen FSRS-Wiederholungen für diesen Tag fällig — neue Tagesvokabeln werden automatisch ergänzt.',
        words: scheduledWords,
      };
    }

    if (done) {
      return {
        key: dateKey,
        done: true,
        isToday: false,
        isFuture: false,
        statusLabel: 'Erledigt',
        note: learnedWords.length
          ? `An diesem Tag gelernt & wiederholt (${learnedWords.length} ${learnedWords.length === 1 ? 'Wort' : 'Wörter'}):`
          : 'Lernsitzung abgeschlossen (ältere Einzelwörter wurden noch nicht pro Tag protokolliert).',
        words: learnedWords,
      };
    }

    return {
      key: dateKey,
      done: false,
      isToday: false,
      isFuture: false,
      statusLabel: 'Pause',
      note: 'Keine Lernsitzung an diesem Tag.',
      words: [],
    };
  };

  return {
    todayKey,
    streakDays: reconciled.count,
    longestStreak,
    completedToday,
    reviewedToday: reconciled.reviewedToday,
    bufferDays: reconciled.bufferDays,
    doneDates,
    countDoneInMonth,
    getDayDetail,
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


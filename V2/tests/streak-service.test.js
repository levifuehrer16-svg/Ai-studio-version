import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getLogicalDateKey,
  getLogicalYesterdayKey,
  diffDateKeys,
  reconcileFairStreak,
  recordStreakActivity,
  STREAK_MAX_BUFFER_DAYS,
  findJsonTextMatches,
  parseValidStreakCount,
  computeLongestStreakRun,
  buildStreakCalendarSnapshot,
} from '../streak-service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('getLogicalDateKey wechselt den Tag erst um 03:00 Uhr Ortszeit', () => {
  const beforeCutoff = new Date(2026, 11, 15, 2, 59, 0); // 15.12. 02:59
  const atCutoff = new Date(2026, 11, 15, 3, 0, 0); // 15.12. 03:00
  assert.equal(getLogicalDateKey(beforeCutoff), '2026-12-14');
  assert.equal(getLogicalDateKey(atCutoff), '2026-12-15');
  assert.equal(getLogicalYesterdayKey(beforeCutoff), '2026-12-13');
  assert.equal(getLogicalYesterdayKey(atCutoff), '2026-12-14');
});

test('Bereits 1 Lern-Aktion (Vokabel, Grammatik oder Reader) sichert den Tag', () => {
  const res1 = recordStreakActivity({}, { increment: 1, source: 'reader', todayKey: '2026-12-15' });
  assert.equal(res1.justSecuredToday, true);
  assert.equal(res1.streak.count, 1);
  assert.equal(res1.streak.lastActionSource, 'reader');

  // Zweite Aktion am selben Tag zählt hoch, erhöht aber Streak-Tage nicht doppelt
  const res2 = recordStreakActivity(res1.streak, { increment: 1, source: 'grammar', todayKey: '2026-12-15' });
  assert.equal(res2.justSecuredToday, false);
  assert.equal(res2.streak.count, 1);
  assert.equal(res2.streak.reviewedToday, 2);
});

test('Stiller 2-Tage-Puffer rettet Streak bei 1 oder 2 verpassten Tagen und lädt nach 5 Lerntagen still auf', () => {
  let state = {
    count: 10,
    lastActiveDate: '2026-12-10',
    streakAwardedDate: '2026-12-10',
    reviewedToday: 0,
    todayDate: '2026-12-10',
    bufferDays: STREAK_MAX_BUFFER_DAYS,
    rechargeProgress: 0,
  };

  // 2 Tage Pause (11.12. & 12.12. verpasst) -> Lernen am 13.12.
  const reconciled = reconcileFairStreak(state, '2026-12-13');
  assert.equal(reconciled.count, 10, 'Streak bleibt während 2-Tage-Puffer erhalten');

  const afterPause = recordStreakActivity(state, { increment: 1, source: 'vocab', todayKey: '2026-12-13' });
  assert.equal(afterPause.usedBufferDays, 2);
  assert.equal(afterPause.streak.count, 11);
  assert.equal(afterPause.streak.bufferDays, 0);
  assert.equal(afterPause.streak.rechargeProgress, 1);

  // 4 weitere Lerntage (14., 15., 16., 17.) -> am 5. Lerntag (17.12.) lädt +1 Puffer-Tag still nach
  let cur = afterPause.streak;
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-16']) {
    const r = recordStreakActivity(cur, { increment: 1, source: 'grammar', todayKey: d });
    cur = r.streak;
    assert.equal(r.rechargedBuffer, false);
  }
  const day5 = recordStreakActivity(cur, { increment: 1, source: 'reader', todayKey: '2026-12-17' });
  assert.equal(day5.rechargedBuffer, true);
  assert.equal(day5.streak.bufferDays, 1);
  assert.equal(day5.streak.count, 15);
});

test('Mehr als 2 verpasste Tage ohne Puffer starten fair bei 1 Tag neu', () => {
  const old = {
    count: 12,
    lastActiveDate: '2026-12-01',
    streakAwardedDate: '2026-12-01',
    bufferDays: 2,
    rechargeProgress: 0,
  };
  const reconciled = reconcileFairStreak(old, '2026-12-05'); // 3 Tage verpasst (2., 3., 4.)
  assert.equal(reconciled.count, 0);
  const restarted = recordStreakActivity(old, { increment: 1, source: 'vocab', todayKey: '2026-12-05' });
  assert.equal(restarted.streak.count, 1);
  assert.equal(restarted.streak.bufferDays, 2);
});

test('diffDateKeys berechnet Tagesdifferenzen exakt', () => {
  assert.equal(diffDateKeys('2026-12-14', '2026-12-15'), 1);
  assert.equal(diffDateKeys('2026-12-10', '2026-12-13'), 3);
});

test('Widget-Sync & Service-Worker sind mit streak-service.js verdrahtet', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const widgetJava = fs.readFileSync(
    path.join(__dirname, '..', 'android', 'src', 'com', 'vocabeln', 'app', 'StreakWidgetProvider.java'),
    'utf8'
  );
  assert.ok(sw.includes('./streak-service.js'));
  assert.ok(widgetJava.includes('HOUR_OF_DAY, -3'));
});

test('findJsonTextMatches findet alle Treffer case-insensitiv mit Start/End-Position', () => {
  const sample = '{"streak": {"count": 5}, "settings": {"streakMode": true}}';
  const hits = findJsonTextMatches(sample, 'STREAK');
  assert.equal(hits.length, 2);
  assert.equal(sample.slice(hits[0].start, hits[0].end), 'streak');
  assert.equal(sample.slice(hits[1].start, hits[1].end), 'streak');
  assert.deepEqual(findJsonTextMatches(sample, ''), []);
  assert.deepEqual(findJsonTextMatches(sample, 'nichtda'), []);
});

test('parseValidStreakCount akzeptiert nur ganze Zahlen >= 0', () => {
  assert.equal(parseValidStreakCount('0'), 0);
  assert.equal(parseValidStreakCount(' 42 '), 42);
  assert.equal(parseValidStreakCount('-1'), null);
  assert.equal(parseValidStreakCount('3.5'), null);
  assert.equal(parseValidStreakCount('abc'), null);
  assert.equal(parseValidStreakCount(''), null);
});

test('computeLongestStreakRun berechnet längste aufeinanderfolgende Tages-Serie über Lücken hinweg', () => {
  assert.equal(computeLongestStreakRun([]), 0);
  assert.equal(computeLongestStreakRun(['2026-11-11', '2026-11-12', '2026-11-13', '2026-11-15', '2026-11-16']), 3);
  assert.equal(
    computeLongestStreakRun([
      '2026-11-04',
      '2026-11-05',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ]),
    4
  );
});

test('buildStreakCalendarSnapshot kombiniert echte Streak-, Kalender- und FSRS-Daten für Lernserie-Vollseite', () => {
  const vocabList = [
    { id: 'w1', word: 'resilient' },
    { id: 'w2', word: 'nuance' },
    { id: 'w3', word: 'coherent' },
  ];
  const tsDec18 = new Date(2026, 11, 18, 14, 0, 0).getTime();

  const snap = buildStreakCalendarSnapshot({
    todayKey: '2026-12-19',
    streak: {
      count: 3,
      longestStreak: 9,
      lastActiveDate: '2026-12-18',
      streakAwardedDate: '2026-12-18',
      activeDates: ['2026-12-16', '2026-12-17', '2026-12-18'],
    },
    calendarLog: {
      '2026-12-17': [{ word: 'nuance' }],
    },
    progress: {
      w1: { lastReviewed: tsDec18, nextDueAt: '2026-12-21' },
      w3: { nextDueAt: '2026-12-21' },
    },
    vocabList,
    todayPlannedWords: ['coherent', 'nuance'],
  });

  assert.equal(snap.streakDays, 3);
  assert.equal(snap.longestStreak, 9);
  assert.equal(snap.completedToday, false);
  assert.equal(snap.countDoneInMonth(2026, 11), 3);
  assert.ok(snap.doneDates.has('2026-12-16'));
  assert.ok(snap.doneDates.has('2026-12-17'));
  assert.ok(snap.doneDates.has('2026-12-18'));
  assert.equal(snap.doneDates.has('2026-12-19'), false);

  const d17 = snap.getDayDetail('2026-12-17');
  assert.equal(d17.statusLabel, 'Erledigt');
  assert.deepEqual(d17.words, ['nuance']);

  const d18 = snap.getDayDetail('2026-12-18');
  assert.equal(d18.statusLabel, 'Erledigt');
  assert.deepEqual(d18.words, ['resilient']);

  const dToday = snap.getDayDetail('2026-12-19');
  assert.equal(dToday.statusLabel, 'Heute noch offen');
  assert.deepEqual(dToday.words, ['coherent', 'nuance']);

  const dFuture = snap.getDayDetail('2026-12-21');
  assert.equal(dFuture.statusLabel, 'Geplant');
  assert.deepEqual(dFuture.words, ['resilient', 'coherent']);

  const dPause = snap.getDayDetail('2026-12-10');
  assert.equal(dPause.statusLabel, 'Pause');
  assert.deepEqual(dPause.words, []);
});



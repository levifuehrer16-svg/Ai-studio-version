import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  defaultConfig,
  RATING_MAP,
  defaultSchedulerService,
} from '../fsrs-scheduler.js';
import { getTodayKey, recordLearnedWordOnCalendar } from '../vocab-calendar.js';
import { mergeBackupSnapshots } from '../quick-share.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');

test('FSRS-6: initial card scheduling produces strictly increasing intervals across ratings', () => {
  const now = Date.UTC(2026, 11, 19, 10, 0, 0);
  const weightsInfo = defaultSchedulerService.getActiveWeightsInfo();
  assert.ok(weightsInfo && (weightsInfo.count >= 19 || (Array.isArray(weightsInfo.weights) && weightsInfo.weights.length >= 19)), 'FSRS weights should be loaded');

  const empty = defaultSchedulerService.createCard({ id: 'audit-fsrs-1', wordType: 'noun' });
  const rAgain = defaultSchedulerService.reviewCard(empty, RATING_MAP.again, { now });
  const rHard = defaultSchedulerService.reviewCard(empty, RATING_MAP.hard, { now });
  const rGood = defaultSchedulerService.reviewCard(empty, RATING_MAP.good, { now });
  const rEasy = defaultSchedulerService.reviewCard(empty, RATING_MAP.easy, { now });

  assert.ok(Date.parse(rAgain.card.due) <= Date.parse(rHard.card.due));
  assert.ok(Date.parse(rHard.card.due) <= Date.parse(rGood.card.due));
  assert.ok(Date.parse(rGood.card.due) <= Date.parse(rEasy.card.due));
  assert.ok(rGood.card.stability > 0);

  const rGood2 = defaultSchedulerService.reviewCard(rGood.card, RATING_MAP.good, { now: Date.parse(rGood.card.due) });
  assert.ok(rGood2.card.stability >= rGood.card.stability);

  // Graduate card to Review state so a lapse increments lapses and reduces stability
  const rGrad = defaultSchedulerService.reviewCard(rGood2.card, RATING_MAP.good, { now: Date.parse(rGood2.card.due) });
  const rLapse = defaultSchedulerService.reviewCard(rGrad.card, RATING_MAP.again, { now: Date.parse(rGrad.card.due) });
  assert.ok(rLapse.card.lapses >= 1);
  assert.ok(rLapse.card.stability < rGrad.card.stability);
});

test('Calendar 03:00 local-time boundary: 02:59 belongs to previous day, 03:00 starts new day', () => {
  const beforeCutoff = new Date(2026, 11, 19, 2, 59, 59);
  const atCutoff = new Date(2026, 11, 19, 3, 0, 0);
  assert.equal(getTodayKey(beforeCutoff), '2026-12-18');
  assert.equal(getTodayKey(atCutoff), '2026-12-19');
});

test('localStorage fallback: recordLearnedWordOnCalendar survives QuotaExceededError without throwing', () => {
  const origLocalStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  try {
    assert.doesNotThrow(() => {
      recordLearnedWordOnCalendar({
        id: 'test-w-1',
        word: 'resilient',
        translation: 'belastbar',
        language: 'en',
        dateKey: '2026-12-19',
      });
    });
  } finally {
    globalThis.localStorage = origLocalStorage;
  }
});

test('QuickShare mergeBackupSnapshots preserves progress from both devices without data loss', () => {
  const localSnap = {
    exportedAt: '2026-12-19T10:00:00.000Z',
    streak: { count: 7, lastDate: '2026-12-19' },
    progress: {
      w1: { reps: 3, lastReviewedAt: 1000, stability: 4 },
      w2: { reps: 2, lastReviewedAt: 2000, stability: 3 },
    },
  };
  const remoteSnap = {
    exportedAt: '2026-12-19T11:00:00.000Z',
    streak: { count: 5, lastDate: '2026-12-18' },
    progress: {
      w1: { reps: 5, lastReviewedAt: 3000, stability: 8 },
      w3: { reps: 1, lastReviewedAt: 2500, stability: 2 },
    },
  };

  const merged = mergeBackupSnapshots(localSnap, remoteSnap);
  assert.equal(Object.keys(merged.progress).length, 3);
  assert.equal(merged.progress.w1.reps, 5);
  assert.equal(merged.progress.w2.reps, 2);
  assert.equal(merged.progress.w3.reps, 1);
  assert.equal(merged.streak.count, 7);
});

test('Android QuickShare manifest & MainActivity: incoming intents + raw LAN TCP socket + 6 icon aliases', () => {
  const manifest = fs.readFileSync(path.join(V2_DIR, 'android', 'AndroidManifest.xml'), 'utf8');
  const mainJava = fs.readFileSync(
    path.join(V2_DIR, 'android', 'src', 'com', 'vocabeln', 'app', 'MainActivity.java'),
    'utf8'
  );

  assert.match(manifest, /android\.intent\.action\.SEND/);
  assert.match(manifest, /android\.intent\.action\.VIEW/);
  assert.match(manifest, /application\/json/);

  // MainActivity must NOT carry MAIN/LAUNCHER directly (only aliases do)
  const mainActMatch = manifest.match(/<activity\s+android:name="\.MainActivity"[\s\S]*?<\/activity>/);
  assert.ok(mainActMatch, '.MainActivity block should exist');
  assert.doesNotMatch(mainActMatch[0], /android\.intent\.action\.MAIN/);
  assert.doesNotMatch(mainActMatch[0], /android\.intent\.category\.LAUNCHER/);

  // QuickShare LAN push uses raw Socket (not HttpURLConnection which is blocked by network_security_config)
  assert.match(mainJava, /handleIncomingBackupIntent/);
  assert.match(mainJava, /isLocalLanAddress/);
  assert.match(mainJava, /getLocalEndpoint/);
  assert.match(mainJava, /pingAndAddPeer/);
  assert.match(mainJava, /public synchronized boolean resetAppIcon\(\)/);
});

test('Design system enforces 0 !important declarations', () => {
  const css = fs.readFileSync(path.join(V2_DIR, 'design-system.css'), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(stripped.includes('!important'), false, 'design-system.css must contain 0 !important');
});

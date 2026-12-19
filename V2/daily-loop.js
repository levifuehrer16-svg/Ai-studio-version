/**
 * daily-loop.js — Closed-Loop Daily Vocabulary Engine (Strict Opt-In · EN & FR · Deep TTS)
 *
 * Nur explizit in der Wortliste (Englisch oder Französisch) oder manuell als gewollt
 * markierte Vokabeln gelangen in den täglichen Closed-Loop.
 * Mit nativer TTS-Steuerung (Auto-Vorlesen, 1.0x, Langsam 0.72x, Beispielsatz-Audio).
 */

import { FRENCH_ABITUR_SEED_CARDS } from './french-abitur-data.js';
import { renderCrossMiniBadgeHtml, hydrateCrossTranslations } from './cross-translate.js';
import { defaultSchedulerService } from './fsrs-scheduler.js';
import { appendFsrsReviewLog } from './fsrs-review-log.js';
import { getWordSynonymsList, explainSynonymNuancesWithAi } from './synonym-branches.js';
import { renderClickableExampleHtml, installExampleWordPopover } from './example-translator.js';
import {
  getAllLanguages,
  getLanguageMeta,
  normalizeLangCode,
  resolveTtsLocale,
  getDirectionLabels,
} from './languages/registry.js';
import {
  MAX_RETRIEVAL_SEC,
  clampRetrievalSec,
  calcMedianSec,
  loadTempoSamples,
  recordTempoSample,
  suggestFsrsRating,
  evaluatePassiveActiveTransition,
  getWordScaleClass,
  formatTempoDisplay,
} from './retrieval-tempo.js';
import {
  resolveScaffoldStage,
  buildLetterScaffold,
  evaluateTipRatingPolicy,
  isOutcomeLockedByTips,
  evaluateOverloadGuard,
  computeGentleReturnOrder,
  needsProblemWordReanchor,
  buildOfflineReanchorSentence,
} from './retrieval-scaffolding.js';
import { triggerHaptic } from './haptics-service.js';
import { normalizeTipShortcut, matchesTipShortcut } from './keyboard-compat.js';

export const DAILY_LOOP_STORAGE_KEY = 'oxford5000_daily_loop_v1';

const SVG = {
  audio: '<svg class="lg-svg sm" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  slow: '<svg class="lg-svg sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>',
  podcast: '<svg class="lg-svg sm" viewBox="0 0 24 24"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
  book: '<svg class="lg-svg sm" viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 22z"/></svg>',
  swap: '<svg class="lg-svg sm" viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  branch: '<svg class="lg-svg sm" viewBox="0 0 24 24"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>',
  check: '<svg class="lg-svg sm" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
  x: '<svg class="lg-svg xs" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  expand: '<svg class="lg-svg sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
  dots: '<svg class="lg-svg sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>',
  chevronDown: '<svg class="lg-svg xs" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
};

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createDefaultStore() {
  return {
    version: 2,
    dailyCap: 20,
    autoSpeak: true,
    optedInIds: [],
    customLoopWords: [],
    srsById: {},
    session: {
      dateKey: getTodayKey(),
      queueIds: [],
      doneIds: [],
      missedCounts: {},
      podcastDone: false,
      closed: false,
      closedAt: null,
    },
    loopStreak: {
      count: 0,
      lastClosedDate: null,
      totalLoopsClosed: 0,
    },
  };
}

export function createDailyLoopController({
  getAllVocab,
  getFrenchVocab,
  getSettings,
  getActiveLanguages,
  getCustomLanguages,
  onSpeakWord,
  onStartPodcast,
  onGoToWordList,
  onAutoSaveBackup,
  showToast,
  getUnifiedStreak,
  getWidgetDailyWords,
  onSyncWidgetPayload,
  onCardReviewed,
  onStateChanged,
  onAiCompleteVocab,
}) {
  let store = loadStore();
  let revealAnswer = false;
  let direction = 'target_to_de';
  let manualDirectionOverride = false;
  let hostEl = null;
  let lastAutoSpokenId = null;
  let moreMenuOpen = false;
  let extrasExpanded = false;
  let scaffoldTipSteps = 0;
  let scaffoldSyllableUsed = false;
  let currentTipRatingPolicy = evaluateTipRatingPolicy();
  let synAiOpenForId = null;
  let synAiLoadingForId = null;
  let activeTimerCardId = null;
  let cardShownAtMs = 0;
  let frozenElapsedSec = null;
  let ignoreTempoForCard = false;
  let tempoTickInterval = null;
  let isAnimatingAnswer = false;
  let pendingEnterAnimation = false;

  function getScopeRetentionConfig() {
    const s = getSettings?.() || {};
    const passive = Number(s.fsrsPassiveRetention);
    const active = Number(s.fsrsActiveRetention);
    return {
      passive: Number.isFinite(passive) ? Math.max(0.8, Math.min(0.95, passive)) : 0.85,
      active: Number.isFinite(active) ? Math.max(0.82, Math.min(0.96, active)) : 0.92,
    };
  }

  function shouldSkipCardMotion() {
    if (typeof document === 'undefined') return true;
    if (document.documentElement?.getAttribute('data-theme') === 'eink') return true;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
    return false;
  }

  function animateAndAnswer(outcome) {
    if (isAnimatingAnswer) return;
    if (isOutcomeLockedByTips(outcome, currentTipRatingPolicy)) {
      showToast?.(currentTipRatingPolicy.capNotice || 'Mit Tipp ist „Einfach“ gesperrt');
      return;
    }
    if (!hostEl || shouldSkipCardMotion()) {
      answerCurrentCard(outcome);
      return;
    }
    const stageEl = hostEl.querySelector('#dl-active-card-stage');
    const indicatorEl = hostEl.querySelector('#dl-swipe-indicator');
    if (!stageEl) {
      answerCurrentCard(outcome);
      return;
    }
    const metaMap = {
      again: { label: '↓ Nochmal', tone: 'is-again', fly: 'is-fly-again' },
      hard: { label: '← Schwer', tone: 'is-hard', fly: 'is-fly-hard' },
      good: { label: '→ Gut', tone: 'is-good', fly: 'is-fly-good' },
      easy: { label: '↑ Einfach', tone: 'is-easy', fly: 'is-fly-easy' },
    };
    const meta = metaMap[outcome] || metaMap.good;
    isAnimatingAnswer = true;
    if (indicatorEl) {
      indicatorEl.className = `dl-swipe-indicator is-visible is-ready ${meta.tone}`;
      indicatorEl.textContent = meta.label;
    }
    stageEl.classList.remove('is-card-entering', 'is-fly-again', 'is-fly-hard', 'is-fly-good', 'is-fly-easy');
    stageEl.classList.add(meta.fly);
    setTimeout(() => {
      isAnimatingAnswer = false;
      pendingEnterAnimation = true;
      answerCurrentCard(outcome);
    }, 145);
  }

  function stopTempoTicker() {
    if (tempoTickInterval) {
      clearInterval(tempoTickInterval);
      tempoTickInterval = null;
    }
  }

  function getCurrentElapsedSec() {
    if (frozenElapsedSec !== null) return frozenElapsedSec;
    if (!cardShownAtMs) return 0;
    const raw = (Date.now() - cardShownAtMs) / 1000;
    return Math.min(MAX_RETRIEVAL_SEC, Math.max(0, Math.round(raw * 10) / 10));
  }

  function resolveEffectiveDirection(item) {
    if (manualDirectionOverride) return direction;
    const srs = item ? store.srsById[item.id] : null;
    return srs?.retrievalMode === 'active' ? 'de_to_target' : 'target_to_de';
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(DAILY_LOOP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...createDefaultStore(),
          ...parsed,
          optedInIds: Array.isArray(parsed.optedInIds) ? parsed.optedInIds : [],
          customLoopWords: Array.isArray(parsed.customLoopWords) ? parsed.customLoopWords : [],
          srsById: parsed.srsById && typeof parsed.srsById === 'object' ? parsed.srsById : {},
          session: {
            ...createDefaultStore().session,
            ...(parsed.session || {}),
          },
          loopStreak: {
            ...createDefaultStore().loopStreak,
            ...(parsed.loopStreak || {}),
          },
        };
      }
    } catch {
      // ignore storage errors
    }
    return createDefaultStore();
  }

  function saveStore() {
    try {
      localStorage.setItem(DAILY_LOOP_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // ignore storage errors
    }
    syncSamsungWidget();
    onStateChanged?.();
  }

  function resolveActiveLangs() {
    const raw =
      (typeof getActiveLanguages === 'function' ? getActiveLanguages() : null) ||
      getSettings?.()?.activeLanguages || ['en', 'fr'];
    const clean = (Array.isArray(raw) ? raw : ['en', 'fr']).map((c) => normalizeLangCode(c, '')).filter(Boolean);
    return clean.length ? clean : ['en'];
  }

  function resolveCustomLangs() {
    return (
      (typeof getCustomLanguages === 'function' ? getCustomLanguages() : null) ||
      getSettings?.()?.customLanguages ||
      []
    );
  }

  function buildVocabLookupMap() {
    const activeLangs = resolveActiveLangs();
    const frActive = activeLangs.includes('fr');
    const map = new Map();
    for (const w of getAllVocab?.() || []) {
      map.set(w.id, {
        id: w.id,
        word: w.word,
        ipa: w.ipa || '',
        reading: w.reading || '',
        translation: w.translation,
        example: w.example || '',
        mnemonic: w.mnemonic || '',
        synonyms: w.synonyms || [],
        level: w.level || 'B2',
        language: normalizeLangCode(w.language),
        source: 'word_list',
      });
    }
    if (frActive) {
      for (const fw of getFrenchVocab?.() || []) {
        if (!map.has(fw.id)) {
          map.set(fw.id, {
            id: fw.id,
            word: fw.word,
            ipa: fw.ipa || '',
            reading: fw.reading || '',
            translation: fw.translation,
            example: fw.example || '',
            mnemonic: fw.mnemonic || '',
            synonyms: fw.synonyms || [],
            level: fw.level || 'B2',
            language: 'fr',
            source: 'french_vocab',
          });
        }
      }
      for (const fc of FRENCH_ABITUR_SEED_CARDS || []) {
        if (!map.has(fc.id)) {
          map.set(fc.id, {
            id: fc.id,
            word: fc.target_expression || fc.word,
            ipa: '',
            reading: '',
            translation: fc.meaning_de || fc.translation || '',
            example: fc.reference_sentence || '',
            mnemonic: fc.grammar_trigger
              ? `Grammatik: ${fc.grammar_trigger}${fc.french_synonyms?.length ? ` · Synonyme: ${fc.french_synonyms.join(', ')}` : ''}`
              : '',
            synonyms: fc.french_synonyms || [],
            level: 'C1',
            language: 'fr',
            source: 'french_abitur',
          });
        }
      }
    }
    for (const cw of store.customLoopWords || []) {
      map.set(cw.id, { ...cw, language: normalizeLangCode(cw.language) });
    }
    return map;
  }

  function getOptedInItems() {
    const map = buildVocabLookupMap();
    const out = [];
    for (const id of store.optedInIds) {
      const item = map.get(id);
      if (item) out.push(item);
    }
    return out;
  }

  function isOptedIn(id) {
    return store.optedInIds.includes(id);
  }

  function toggleOptIn(id, { silent = false } = {}) {
    if (!id) return false;
    const idx = store.optedInIds.indexOf(id);
    let added = false;
    if (idx >= 0) {
      store.optedInIds.splice(idx, 1);
      store.session.queueIds = store.session.queueIds.filter((qId) => qId !== id);
    } else {
      store.optedInIds.unshift(id);
      added = true;
      ensureTodaySession(false);
      if (!store.session.closed && !store.session.queueIds.includes(id) && !store.session.doneIds.includes(id)) {
        if (store.session.queueIds.length + store.session.doneIds.length < store.dailyCap) {
          store.session.queueIds.push(id);
        }
      }
    }
    saveStore();
    if (!silent) {
      showToast?.(
        added ? 'Vokabel in deinen Daily Loop aufgenommen' : 'Vokabel aus dem Daily Loop entfernt'
      );
    }
    if (hostEl) render(hostEl);
    return added;
  }

  function bulkAddToLoop(ids = [], { silent = false, enqueueToday = false } = {}) {
    let addedCount = 0;
    let enqueuedCount = 0;
    for (const id of ids) {
      if (id && !store.optedInIds.includes(id)) {
        store.optedInIds.push(id);
        addedCount++;
      }
    }
    ensureTodaySession(false);
    if (enqueueToday && store.session && Array.isArray(store.session.queueIds)) {
      const doneSet = new Set(store.session.doneIds || []);
      const queueSet = new Set(store.session.queueIds || []);
      for (const id of ids) {
        if (id && !doneSet.has(id) && !queueSet.has(id)) {
          store.session.queueIds.push(id);
          queueSet.add(id);
          enqueuedCount++;
        }
      }
    }
    if (addedCount > 0 || enqueuedCount > 0) {
      saveStore();
      if (!silent && addedCount > 0) {
        showToast?.(`${addedCount} gewollte Vokabeln zum Daily Loop hinzugefügt`);
      }
      if (hostEl) render(hostEl);
    } else if (!silent) {
      showToast?.('Alle gewählten Vokabeln sind bereits im Daily Loop.');
    }
    return addedCount;
  }

  function addCustomWordToLoop({ word, translation, example = '', language = 'en' }) {
    const cleanWord = String(word || '').trim();
    const cleanTrans = String(translation || '').trim();
    if (!cleanWord || !cleanTrans) return null;
    const cleanLang = normalizeLangCode(language, resolveActiveLangs()[0] || 'en');
    const id = `loop_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const item = {
      id,
      word: cleanWord,
      ipa: '',
      reading: '',
      translation: cleanTrans,
      example: String(example || '').trim(),
      mnemonic: 'Eigenes Extra-Wort im Daily Loop',
      synonyms: [],
      level: cleanLang.toUpperCase().slice(0, 4),
      language: cleanLang,
      source: 'custom_loop',
    };
    store.customLoopWords.unshift(item);
    store.optedInIds.unshift(id);
    ensureTodaySession(false);
    if (!store.session.closed && !store.session.queueIds.includes(id)) {
      store.session.queueIds.unshift(id);
    }
    saveStore();
    showToast?.(`„${cleanWord}“ zum Daily Loop hinzugefügt`);
    if (hostEl) render(hostEl);
    return item;
  }

  function ensureTodaySession(forceRebuild = false) {
    const today = getTodayKey();
    const now = Date.now();
    const optedIn = getOptedInItems();
    const validIds = new Set(optedIn.map((w) => w.id));

    if (store.session.dateKey !== today || forceRebuild) {
      const dueEntries = [];
      const fresh = [];
      for (const item of optedIn) {
        const srs = store.srsById[item.id];
        if (!srs) fresh.push(item.id);
        else if ((srs.dueAtMs || 0) <= now) {
          dueEntries.push({ id: item.id, progress: { fsrs: srs.fsrs || null } });
        }
      }
      const settingsObj = getSettings?.() || {};
      const minutesBudget = Number(settingsObj.dailyTimeBudgetMinutes || 0);
      const guard = evaluateOverloadGuard({
        dueCount: dueEntries.length,
        dailyMinutesBudget: minutesBudget,
        baseLightQuota: Math.max(0, store.dailyCap - dueEntries.length),
        baseChallengingQuota: 0,
        baseDailyGoal: store.dailyCap,
      });
      const gentle = computeGentleReturnOrder(dueEntries, {
        getRetrievability: (card, dt) => defaultSchedulerService.getRetrievability(card, dt),
        now: new Date(now),
      });
      const orderedDueIds = (gentle.isGentleReturn ? gentle.ordered : dueEntries).map((e) => e.id);
      const allowedFresh = guard.brakeActive
        ? []
        : guard.throttled
          ? fresh.slice(0, Math.max(1, Math.ceil(fresh.length / 2)))
          : fresh;
      const capLimit = minutesBudget > 0 ? guard.recommendedLimit : store.dailyCap;
      let picked = [...orderedDueIds, ...allowedFresh].slice(0, capLimit);
      if (picked.length === 0 && optedIn.length > 0 && forceRebuild) {
        picked = [...optedIn]
          .sort((a, b) => (store.srsById[a.id]?.dueAtMs || 0) - (store.srsById[b.id]?.dueAtMs || 0))
          .slice(0, Math.min(store.dailyCap, optedIn.length))
          .map((w) => w.id);
      }
      store.session = {
        dateKey: today,
        queueIds: picked,
        doneIds: [],
        missedCounts: {},
        podcastDone: false,
        closed: false,
        closedAt: null,
        guardBanner: gentle.isGentleReturn
          ? gentle.calmHeadline
          : guard.throttled
            ? guard.message
            : '',
      };
      revealAnswer = false;
      lastAutoSpokenId = null;
      saveStore();
      return;
    }

    store.session.queueIds = store.session.queueIds.filter((id) => validIds.has(id));
    store.session.doneIds = store.session.doneIds.filter((id) => validIds.has(id));
    if (
      !store.session.closed &&
      store.session.queueIds.length === 0 &&
      store.session.doneIds.length === 0 &&
      optedIn.length > 0
    ) {
      const dueOrFresh = optedIn
        .filter((item) => {
          const srs = store.srsById[item.id];
          return !srs || (srs.dueAtMs || 0) <= now;
        })
        .slice(0, store.dailyCap)
        .map((w) => w.id);
      if (dueOrFresh.length > 0) {
        store.session.queueIds = dueOrFresh;
        saveStore();
      }
    }
  }

  function getTodayLoopItems() {
    ensureTodaySession(false);
    const map = buildVocabLookupMap();
    const combined = [...new Set([...store.session.doneIds, ...store.session.queueIds])];
    const items = combined.map((id) => map.get(id)).filter(Boolean);
    return items.length > 0 ? items : getOptedInItems().slice(0, store.dailyCap);
  }

  function speakItem(item, { text = null, rate = 0.95 } = {}) {
    if (!item) return;
    const spoken = text || item.word;
    const langTag = resolveTtsLocale(item.language || 'en', {
      customLanguages: resolveCustomLangs(),
      settings: getSettings?.() || null,
    });
    onSpeakWord?.(spoken, langTag, rate);
  }

  function answerCurrentCard(outcome) {
    ensureTodaySession(false);
    const currentId = store.session.queueIds[0];
    if (!currentId) return;

    const elapsedSec = clampRetrievalSec(getCurrentElapsedSec());
    const wasIgnored = Boolean(ignoreTempoForCard);
    stopTempoTicker();

    store.session.queueIds.shift();
    revealAnswer = false;
    extrasExpanded = false;
    moreMenuOpen = false;
    scaffoldTipSteps = 0;
    scaffoldSyllableUsed = false;
    currentTipRatingPolicy = evaluateTipRatingPolicy();
    lastAutoSpokenId = null;
    activeTimerCardId = null;
    cardShownAtMs = 0;
    frozenElapsedSec = null;
    ignoreTempoForCard = false;

    const prevSrs = store.srsById[currentId] || {
      intervalDays: 0,
      reps: 0,
      dueAtMs: 0,
      lapses: 0,
      retrievalMode: 'passive',
      reviewLog: [],
    };
    const isAbiturCard = String(currentId).startsWith('fr_abi_') || String(currentId).startsWith('abi_');
    const deckId = isAbiturCard ? 'abitur' : 'oxford5000';
    const fsrsRating =
      outcome === 'again'
        ? 'Again'
        : outcome === 'hard'
          ? 'Hard'
          : outcome === 'easy'
            ? 'Easy'
            : 'Good';
    const prevFsrsCard =
      prevSrs.fsrs ||
      defaultSchedulerService.createCard({
        word_type: 'noun',
        deck_id: deckId,
        now: new Date(),
      });

    const prevScope = prevSrs.retrievalMode === 'active' ? 'active' : 'passive';
    const { card: nextFsrsCard, log: fsrsLog } = defaultSchedulerService.reviewCard(
      prevFsrsCard,
      fsrsRating,
      {
        now: new Date(),
        duration_ms: wasIgnored ? 0 : Math.round(elapsedSec * 1000),
        deck_id: deckId,
        vocab_scope: prevScope,
        scopeRetention: getScopeRetentionConfig(),
      }
    );

    let medianSec = calcMedianSec(loadTempoSamples());
    if (!wasIgnored) {
      const tempoRes = recordTempoSample(elapsedSec);
      medianSec = tempoRes.medianSec;
    }

    const transition = evaluatePassiveActiveTransition(prevSrs.retrievalMode || 'passive', {
      rating: outcome,
      stabilityDays: Number(nextFsrsCard.stability || 0),
      reps: Number(nextFsrsCard.reps || 0),
      intervalDays: Number(nextFsrsCard.scheduled_days || 0),
      elapsedSec,
      medianSec,
      ignored: wasIgnored,
    });

    if (outcome === 'again') {
      triggerHaptic('warning');
      const insertPos = Math.min(2, store.session.queueIds.length);
      store.session.queueIds.splice(insertPos, 0, currentId);
      store.session.missedCounts[currentId] = (store.session.missedCounts[currentId] || 0) + 1;
      store.srsById[currentId] = {
        ...prevSrs,
        lapses: nextFsrsCard.lapses,
        lastOutcome: 'again',
        retrievalMode: transition.nextScope,
        lastRetrievalSec: wasIgnored ? null : elapsedSec,
        fsrs: nextFsrsCard,
        reviewLog: [...(prevSrs.reviewLog || []), fsrsLog].slice(-100),
      };
      showToast?.(
        transition.demoted
          ? 'Kommt gleich nochmal — zurück auf Passiv-Abfrage gestellt'
          : 'Kommt in dieser Runde gleich nochmal — bis es sitzt'
      );
    } else {
      triggerHaptic(outcome === 'hard' ? 'tap' : 'success');
      store.srsById[currentId] = {
        intervalDays: Math.max(1, nextFsrsCard.scheduled_days || 1),
        reps: nextFsrsCard.reps,
        dueAtMs: new Date(nextFsrsCard.due).getTime(),
        lapses: nextFsrsCard.lapses,
        lastOutcome: outcome,
        retrievalMode: transition.nextScope,
        lastRetrievalSec: wasIgnored ? null : elapsedSec,
        fsrs: nextFsrsCard,
        reviewLog: [...(prevSrs.reviewLog || []), fsrsLog].slice(-100),
      };
      if (!store.session.doneIds.includes(currentId)) {
        store.session.doneIds.push(currentId);
      }
      if (transition.promoted) {
        showToast?.('Stabil & schnell erkannt — Karte automatisch auf Aktiv (DE → Ziel) umgedreht');
      }
    }

    appendFsrsReviewLog({
      ...fsrsLog,
      cardId: currentId,
      vocabScope: transition.nextScope,
      source: 'loop',
    }).catch(() => {});

    onCardReviewed?.();
    saveStore();
    if (hostEl) render(hostEl);
  }

  function closeDailyLoop() {
    ensureTodaySession(false);
    if (store.session.queueIds.length > 0) {
      showToast?.('Bitte erst alle offenen Karten abschließen.');
      return;
    }
    const today = getTodayKey();
    if (!store.session.closed) {
      store.session.closed = true;
      store.session.closedAt = new Date().toISOString();
      store.loopStreak.totalLoopsClosed = (store.loopStreak.totalLoopsClosed || 0) + 1;
      const unifiedAfter = getUnifiedStreak?.();
      if (unifiedAfter?.completedToday && store.loopStreak.lastClosedDate !== today) {
        store.loopStreak.count = unifiedAfter.streakDays;
        store.loopStreak.lastClosedDate = today;
      }
      saveStore();
      onAutoSaveBackup?.({ silent: true, reason: 'daily_loop_closed' });
      const streakShown = unifiedAfter?.streakDays ?? store.loopStreak.count ?? 0;
      const needed = unifiedAfter?.cardsNeededForStreak ?? 0;
      showToast?.(
        needed > 0
          ? `Tages-Loop geschlossen · Noch ${needed} ${needed === 1 ? 'Karte' : 'Karten'} bis Streak-Sicherung`
          : `Tages-Loop geschlossen · Serie: ${streakShown} ${streakShown === 1 ? 'Tag' : 'Tage'}`
      );
    }
    if (hostEl) render(hostEl);
  }

  function markPodcastListened() {
    store.session.podcastDone = true;
    saveStore();
    if (hostEl) render(hostEl);
  }

  function syncSamsungWidget() {
    if (typeof window === 'undefined' || !window.AndroidWidget) {
      return;
    }
    try {
      const todayItems = getTodayLoopItems();
      const map = buildVocabLookupMap();
      const nextId = store.session.queueIds[0];
      const activeItem = (nextId && map.get(nextId)) || todayItems[0] || (getFrenchVocab?.() || [])[0] || (getAllVocab?.() || [])[0];
      const doneSet = new Set(store.session.doneIds || []);
      const totalToday = store.session.doneIds.length + store.session.queueIds.length;
      const doneToday = store.session.doneIds.length;
      const unified = getUnifiedStreak?.();
      const streak = unified ? unified.streakDays : (store.loopStreak?.count || 0);
      const completedToday = unified ? unified.completedToday : false;
      const remainingCards = unified ? unified.remainingCards : store.session.queueIds.length;
      const reviewedToday = unified ? unified.reviewedToday : doneToday;
      const dailyGoal = unified ? unified.dailyGoal : store.dailyCap || 20;

      const customWidget = getWidgetDailyWords?.();
      const statusText = customWidget?.progressText
        || (store.session.closed
          ? `Tagesziel ${reviewedToday}/${dailyGoal} · ${streak}T Serie`
          : `Heute ${reviewedToday}/${dailyGoal} · ${streak}T Serie${totalToday > 0 ? ` (${doneToday}/${totalToday} Loop)` : ''}`);

      const widgetQueue = Array.isArray(customWidget?.words) && customWidget.words.length > 0
        ? customWidget.words.slice(0, 15)
        : (todayItems.length ? todayItems : (getFrenchVocab?.() || getAllVocab?.() || []).slice(0, 12))
            .slice(0, 15)
            .map((w) => ({
              word: w.word,
              translation: w.translation,
              done: doneSet.has(w.id),
              level: w.level || 'B1',
            }));

      if (typeof window.AndroidWidget.updateWidget === 'function') {
        window.AndroidWidget.updateWidget(
          customWidget?.activeWord || (activeItem ? activeItem.word : 'Vocabeln V2'),
          customWidget?.activeTranslation || (activeItem ? activeItem.translation : 'Tippe für deinen Daily Loop'),
          statusText,
          JSON.stringify(widgetQueue)
        );
      }
      if (typeof window.AndroidWidget.updateStreakWidget === 'function') {
        const todayKey = getTodayKey();
        window.AndroidWidget.updateStreakWidget(streak, completedToday, completedToday ? todayKey : '');
      } else if (typeof window.AndroidWidget.syncStreakState === 'function') {
        window.AndroidWidget.syncStreakState(streak, completedToday, remainingCards);
      }
      if (typeof onSyncWidgetPayload === 'function') {
        onSyncWidgetPayload();
      }
    } catch {
      // ignore bridge errors
    }
  }

  function getStats() {
    ensureTodaySession(false);
    return {
      optedInCount: store.optedInIds.length,
      doneToday: store.session.doneIds.length,
      remainingToday: store.session.queueIds.length,
      closed: Boolean(store.session.closed),
      streak: store.loopStreak?.count || 0,
    };
  }

  function render(container) {
    if (!container) return;
    hostEl = container;
    ensureTodaySession(false);

    const map = buildVocabLookupMap();
    const optedInItems = getOptedInItems();
    const totalSession = store.session.doneIds.length + store.session.queueIds.length;
    const doneCount = store.session.doneIds.length;
    const pct = totalSession > 0 ? Math.round((doneCount / totalSession) * 100) : 0;
    const currentId = store.session.queueIds[0] || null;
    const currentItem = currentId ? map.get(currentId) : null;

    const unified = getUnifiedStreak?.();
    const displayStreak = unified ? unified.streakDays : (store.loopStreak.count || 0);
    const dailyGoal = unified ? unified.dailyGoal : (store.dailyCap || 20);
    const reviewedToday = unified ? unified.reviewedToday : doneCount;
    const securedToday = unified ? unified.completedToday : reviewedToday >= dailyGoal;
    const neededCards = unified ? unified.cardsNeededForStreak : Math.max(0, dailyGoal - reviewedToday);

    const activeLangs = resolveActiveLangs();
    const customLangs = resolveCustomLangs();
    const frActive = activeLangs.includes('fr');
    const settingsObj = getSettings?.() || {};
    const nativeLang = settingsObj.nativeLang || 'de';
    const activeLangBadges = activeLangs
      .map((c) => getLanguageMeta(c, { customLanguages: customLangs, settings: settingsObj }).shortBadge)
      .join(' · ');

    const allKnownLangs = getAllLanguages(customLangs);
    const activeSet = new Set(activeLangs);
    const orderedLangChoices = [
      ...activeLangs.map((c) => getLanguageMeta(c, { customLanguages: customLangs, settings: settingsObj })),
      ...allKnownLangs.filter((l) => !activeSet.has(l.code) && l.code !== nativeLang),
    ];

    const curMeta = currentItem
      ? getLanguageMeta(currentItem.language, { customLanguages: customLangs, settings: settingsObj })
      : null;
    const curDirLabels = currentItem
      ? getDirectionLabels(currentItem.language, nativeLang, customLangs)
      : null;

    if (currentItem) {
      if (activeTimerCardId !== currentItem.id) {
        activeTimerCardId = currentItem.id;
        cardShownAtMs = Date.now();
        frozenElapsedSec = null;
        ignoreTempoForCard = false;
        extrasExpanded = false;
        scaffoldTipSteps = 0;
        scaffoldSyllableUsed = false;
      }
    } else {
      stopTempoTicker();
      activeTimerCardId = null;
      cardShownAtMs = 0;
      frozenElapsedSec = null;
      extrasExpanded = false;
      scaffoldTipSteps = 0;
    }

    const effectiveDir = resolveEffectiveDirection(currentItem);
    const curSrs = currentItem ? store.srsById[currentItem.id] || {} : {};
    const isActiveRecall = curSrs.retrievalMode === 'active';
    const medianSec = calcMedianSec(loadTempoSamples());
    const liveElapsedSec = getCurrentElapsedSec();
    const suggestedOutcome = revealAnswer
      ? suggestFsrsRating(liveElapsedSec, medianSec, ignoreTempoForCard)
      : null;
    const promptText = currentItem
      ? effectiveDir === 'target_to_de'
        ? currentItem.word
        : currentItem.translation
      : '';
    const promptScaleClass = getWordScaleClass(promptText);
    const allPoolForCard = currentItem ? [...(getAllVocab?.() || []), ...(getFrenchVocab?.() || [])] : [];
    const curSynData = currentItem ? getWordSynonymsList(currentItem, allPoolForCard) : { words: [], cachedAi: null };
    const hasCardExtras = Boolean(
      currentItem &&
        (currentItem.example || currentItem.mnemonic || currentItem.ipa || curSynData.words.length > 0)
    );
    const isFocusActive =
      typeof document !== 'undefined' && document.body.classList.contains('vocab-focus-mode');

    container.innerHTML = `
      <div class="dl-shell">
        <div class="manager-clean-head">
          <div class="manager-head-row">
            <div>
              <h1 style="margin:0;">Tagesrunde</h1>
              <p class="muted" style="margin:0.2rem 0 0;">
                Deine persönlich ausgewählten Wörter (${escapeHtml(activeLangBadges)}) · ${doneCount}/${totalSession} im Loop · Serie ${displayStreak} ${displayStreak === 1 ? 'Tag' : 'Tage'}
              </p>
              <div id="dl-streak-status-banner" class="dl-streak-banner ${securedToday ? 'is-secured' : ''}">
                ${
                  securedToday
                    ? `Heute gesichert ✓ (${displayStreak} ${displayStreak === 1 ? 'Tag' : 'Tage'} · ${reviewedToday}/${dailyGoal})`
                    : `Noch ${neededCards} ${neededCards === 1 ? 'Karte' : 'Karten'} bis Streak-Sicherung (${reviewedToday}/${dailyGoal})`
                }
              </div>
            </div>
            <div class="btn-row">
              <button type="button" class="glass-pill-btn" id="dl-open-wordlist-btn">
                ${SVG.book} <span>Wortliste</span>
              </button>
              <button type="button" class="glass-pill-btn" id="dl-fullscreen-btn" title="Fokus-Modus: nur Vokabeln [F]">
                <span>Fokus [F]</span>
              </button>
              <button type="button" class="glass-pill-btn" id="dl-start-podcast-btn" ${optedInItems.length === 0 ? 'disabled' : ''}>
                ${SVG.podcast} <span>Podcast (${Math.max(totalSession, optedInItems.length)})</span>
              </button>
            </div>
          </div>

          <div class="dl-progress-wrap" style="margin-top:0.25rem;">
            <div class="dl-progress-bar"><div class="dl-progress-fill" style="width:${pct}%"></div></div>
            <span class="muted" style="font-size:0.8rem;font-weight:700;">${pct}%</span>
          </div>
          ${
            store.session.guardBanner
              ? `<div class="qs-guard-banner" id="dl-guard-banner">${escapeHtml(store.session.guardBanner)}</div>`
              : ''
          }
        </div>

        <button type="button" class="btn btn-secondary btn-sm exit-fullscreen-btn" id="dl-exit-fullscreen-btn">
          Fokus beenden
        </button>

        ${
          optedInItems.length === 0
            ? `
          <div class="card panel dl-empty">
            <h2 style="margin-top:0;">Deine Tagesrunde ist bereit</h2>
            <p class="muted">
              Wähle in der <strong>Wortliste</strong> gezielt Wörter aus, die du täglich festigen willst — oder füge unten direkt eigene Vokabeln hinzu.
            </p>
            <div class="btn-row" style="justify-content:center;margin-top:1rem;">
              <button type="button" class="btn btn-primary" id="dl-empty-wordlist-btn">Wortliste öffnen</button>
              <button type="button" class="btn btn-secondary ${frActive ? '' : 'hidden'}" id="dl-seed-fr-btn">5 Französisch-Wörter laden</button>
            </div>
          </div>
        `
            : currentItem
              ? `
          <div class="dl-focus-card-wrap">
            <div class="card panel dl-card-stage dl-bento-hero ${pendingEnterAnimation && !shouldSkipCardMotion() ? 'is-card-entering' : ''}" id="dl-active-card-stage" style="position:relative;">
              <div class="dl-swipe-indicator" id="dl-swipe-indicator" aria-hidden="true"></div>

              <div class="dl-bento-head">
                <div class="dl-bento-head-left">
                  <span class="dl-bento-meta-text">${escapeHtml(curMeta.shortBadge)} · ${escapeHtml(currentItem.level)}${
                    (store.session.missedCounts[currentItem.id] || 0) > 0 ? ' · Wiederholung' : ''
                  }</span>
                </div>
                <div class="dl-bento-head-right">
                  <span
                    class="tempo-live-readout"
                    id="dl-tempo-readout"
                    title="${escapeHtml(formatTempoDisplay(liveElapsedSec, medianSec, ignoreTempoForCard))}"
                  >${escapeHtml(
                    ignoreTempoForCard
                      ? 'ohne Zeit'
                      : `${Math.min(20, Math.max(0, Number(liveElapsedSec) || 0)).toFixed(1)}s${liveElapsedSec >= 20 ? '+' : ''}`
                  )}</span>
                  <button
                    type="button"
                    class="dl-more-ghost-btn card-more-menu-btn ${moreMenuOpen ? 'is-active' : ''}"
                    id="dl-more-menu-btn"
                    aria-label="Weitere Loop-Optionen"
                    aria-expanded="${moreMenuOpen ? 'true' : 'false'}"
                    title="Optionen"
                  >
                    ${SVG.dots}
                  </button>
                </div>
              </div>

              <div class="card-more-popover ${moreMenuOpen ? '' : 'hidden'}" id="dl-more-menu-popover" role="dialog" aria-label="Loop-Optionen">
                <div class="card-more-popover-head">
                  <strong>Karten-Optionen</strong>
                  <button type="button" class="icon-btn" id="dl-more-menu-close" aria-label="Menü schließen">✕</button>
                </div>
                <div class="dl-more-meta-line">
                  <span>${isActiveRecall ? 'Aktiv · DE → Ziel' : 'Passiv · Ziel → DE'}</span>
                  <span>·</span>
                  <span>Median ${Number(medianSec || 2.1).toFixed(1)}s</span>
                </div>
                <div class="btn-row" style="flex-wrap:wrap;gap:8px;align-items:center;">
                  <label class="glass-icon-btn" style="cursor:pointer;padding:0 0.65rem;" title="Wort automatisch vorlesen">
                    <input type="checkbox" id="dl-autospeak-toggle" ${store.autoSpeak ? 'checked' : ''} style="margin:0;" />
                    <span>Auto-TTS</span>
                  </label>
                  <button type="button" class="glass-icon-btn" id="dl-toggle-dir-btn" title="Richtung wechseln">
                    ${SVG.swap} <span>${effectiveDir === 'target_to_de' ? 'Ziel → DE' : 'DE → Ziel'}</span>
                  </button>
                  <button
                    type="button"
                    class="glass-icon-btn tempo-ignore-btn ${ignoreTempoForCard ? 'is-ignored' : ''}"
                    id="dl-tempo-ignore-btn"
                    title="Diese Karte ohne Zeitwertung bewerten"
                  >
                    ${ignoreTempoForCard ? 'Zeit aktivieren' : 'Zeit ignorieren'}
                  </button>
                  <button
                    type="button"
                    class="glass-icon-btn card-fs-toggle-btn"
                    id="dl-card-fs-btn"
                    title="Vollbild umschalten [F]"
                  >
                    ${SVG.expand}
                    <span class="dl-fs-btn-label">${isFocusActive ? 'Übersicht' : 'Vollbild'}</span>
                  </button>
                </div>
              </div>

              <div class="dl-flashcard ${revealAnswer ? 'revealed' : ''}" id="dl-flashcard-surface">
                <div class="dl-prompt-label">${escapeHtml(
                  effectiveDir === 'target_to_de' ? curDirLabels.targetToNative : curDirLabels.nativeToTarget
                )}</div>
                <div class="dl-prompt-word ${promptScaleClass}" dir="${effectiveDir === 'target_to_de' ? curMeta.dir : 'ltr'}">
                  ${escapeHtml(promptText)}
                </div>
                ${
                  effectiveDir === 'target_to_de' && currentItem.reading
                    ? `<div class="clean-word-meta" style="margin-top:0.2rem;">${escapeHtml(currentItem.reading)}</div>`
                    : ''
                }

                <div class="dl-tts-bar">
                  <button type="button" class="ui-control dl-audio-btn" id="dl-speak-btn" title="Wort normal vorlesen">
                    ${SVG.audio} <span>Anhören</span>
                  </button>
                  <button type="button" class="ui-control dl-audio-btn" id="dl-speak-slow-btn" title="Langsam vorlesen (0.72x)">
                    ${SVG.slow} <span>Langsam</span>
                  </button>
                </div>

                ${
                  !revealAnswer && currentItem
                    ? (() => {
                        const sStage = resolveScaffoldStage(curSrs);
                        const cueTarget = effectiveDir === 'de_to_target' ? currentItem.word : currentItem.translation;
                        const showAutoScaffold = effectiveDir === 'de_to_target' || scaffoldTipSteps > 0;
                        const sc = showAutoScaffold
                          ? buildLetterScaffold(cueTarget, sStage, scaffoldTipSteps)
                          : buildLetterScaffold(cueTarget, 'free', 0);
                        const hasMoreLetters = sc.remainingHidden > 0;
                        const tipSc = normalizeTipShortcut(settingsObj?.tipShortcutKey);
                        const tipKbdHtml = !tipSc.disabled && tipSc.label
                          ? ` <kbd class="dl-scaffold-kbd">${escapeHtml(tipSc.label)}</kbd>`
                          : '';
                        const wordsHtml =
                          Array.isArray(sc.words) && sc.words.length > 0
                            ? sc.words
                                .map((w) => `<span class="dl-scaffold-word">${escapeHtml(w.display)}</span>`)
                                .join('')
                            : `<span class="dl-scaffold-word">${escapeHtml(sc.display)}</span>`;
                        return `
                          <div class="dl-scaffold-bar" id="dl-scaffold-bar">
                            ${
                              sc.visible
                                ? `<div class="dl-scaffold-meta">
                                     <span class="dl-scaffold-stage">${escapeHtml(sc.stageLabel)}</span>
                                     ${
                                       sc.summaryLabel
                                         ? `<span class="dl-scaffold-count">${escapeHtml(sc.summaryLabel)}</span>`
                                         : ''
                                     }
                                   </div>
                                   <div class="dl-scaffold-pattern" aria-label="Abrufhilfe">${wordsHtml}</div>`
                                : ''
                            }
                            <div class="dl-scaffold-actions">
                              <button
                                type="button"
                                class="ui-control dl-scaffold-tip-btn"
                                id="dl-scaffold-tip-btn"
                                ${hasMoreLetters ? '' : 'disabled'}
                              >
                                ${sc.visible ? 'Tipp (+1 Buchstabe)' : 'Tipp anzeigen'}${tipKbdHtml}
                              </button>
                              ${
                                effectiveDir === 'de_to_target' && sc.firstSyllable
                                  ? `<button type="button" class="ui-control dl-scaffold-tip-btn" id="dl-scaffold-syllable-btn">
                                       Erste Silbe hören
                                     </button>`
                                  : ''
                              }
                            </div>
                          </div>
                        `;
                      })()
                    : ''
                }

                ${
                  revealAnswer
                    ? `
                  <div class="dl-answer-box">
                    <div class="dl-answer-primary">
                      <div class="dl-answer-main" dir="${effectiveDir === 'target_to_de' ? 'ltr' : curMeta.dir}">${escapeHtml(
                        effectiveDir === 'target_to_de' ? currentItem.translation : currentItem.word
                      )}</div>
                      <div class="dl-answer-submeta">
                        ${
                          currentItem.ipa
                            ? `<span class="clean-word-ipa">${escapeHtml(currentItem.ipa)}</span>`
                            : ''
                        }
                        ${renderCrossMiniBadgeHtml(currentItem.word, currentItem.language)}
                      </div>
                    </div>

                    ${
                      hasCardExtras
                        ? (() => {
                            const wordsHtml = curSynData.words.length
                              ? curSynData.words
                                  .map(
                                    (sw) =>
                                      `<button type="button" class="syn-word-chip" data-speak-synonym="${escapeHtml(sw)}" title="Anhören">${escapeHtml(sw)}</button>`
                                  )
                                  .join(', ')
                              : '<span class="muted">über KI-Erklärung laden</span>';
                            const showPanel = synAiOpenForId === currentItem.id;
                            const aiExp = curSynData.cachedAi?.explanation || '';
                            const isLoading = synAiLoadingForId === currentItem.id;
                            const exampleTeaser = currentItem.example
                              ? String(currentItem.example).trim().slice(0, 72) +
                                (String(currentItem.example).trim().length > 72 ? '…' : '')
                              : '';
                            return `
                              <div class="dl-extras-section ${extrasExpanded ? 'is-open' : ''}" id="dl-extras-section">
                                <button
                                  type="button"
                                  class="dl-extras-toggle-btn"
                                  id="dl-extras-toggle-btn"
                                  aria-expanded="${extrasExpanded ? 'true' : 'false'}"
                                >
                                  <span class="dl-extras-toggle-main">
                                    <span class="dl-extras-toggle-text">
                                      ${extrasExpanded ? 'Beispielsatz &amp; Synonyme einfahren' : 'Beispielsatz &amp; Synonyme ausfahren'}
                                    </span>
                                    ${
                                      !extrasExpanded && exampleTeaser
                                        ? `<span class="dl-extras-teaser">„${escapeHtml(exampleTeaser)}“</span>`
                                        : ''
                                    }
                                  </span>
                                  <span class="dl-extras-toggle-right">
                                    <kbd class="dl-extras-kbd">B</kbd>
                                    <span class="dl-extras-chevron" aria-hidden="true">${SVG.chevronDown}</span>
                                  </span>
                                </button>
                                <div class="dl-extras-body" id="dl-extras-body">
                                  ${
                                    currentItem.example
                                      ? `<div class="dl-extra-example-block">
                                           <p class="dl-answer-example" dir="${curMeta.dir}">„${renderClickableExampleHtml(
                                             currentItem.example,
                                             currentItem.word,
                                             currentItem.language || 'en'
                                           )}“</p>
                                           <button type="button" class="ui-control dl-example-audio-btn" id="dl-speak-example-btn">
                                             ${SVG.audio} <span>Beispielsatz anhören</span>
                                           </button>
                                         </div>`
                                      : ''
                                  }
                                  <div class="syn-split-row">
                                    <div class="syn-split-left">
                                      <div class="syn-label">Synonyme:</div>
                                      <div class="syn-words-list">${wordsHtml}</div>
                                    </div>
                                    <button type="button" class="syn-wannwas-btn ${showPanel ? 'is-active' : ''}" id="dl-wannwas-btn" ${isLoading ? 'disabled' : ''}>
                                      <span class="syn-wannwas-title">${SVG.branch}<span>${isLoading ? 'Lädt…' : 'Wann was?'}</span></span>
                                    </button>
                                  </div>
                                  ${
                                    showPanel && aiExp
                                      ? `<div class="syn-ai-result">${escapeHtml(aiExp).replace(/\n/g, '<br/>')}</div>`
                                      : ''
                                  }
                                  ${
                                    currentItem.mnemonic
                                      ? `<p class="muted dl-answer-mnemonic">${escapeHtml(currentItem.mnemonic)}</p>`
                                      : ''
                                  }
                                </div>
                              </div>
                            `;
                          })()
                        : ''
                    }
                    ${
                      needsProblemWordReanchor(curSrs)
                        ? `<div class="dl-reanchor-row">
                             <span>Oft vergessen? Zieh das Wort mit einem frischen Satz aus dem Dauerdrill.</span>
                             <button type="button" class="ui-control dl-reanchor-btn" id="dl-reanchor-btn">Neu verankern</button>
                           </div>`
                        : ''
                    }
                  </div>
                `
                    : ''
                }
              </div>
            </div>
          </div>

          <div class="dl-dock-footer ${revealAnswer ? 'is-revealed' : 'is-front'}" id="dl-dock-footer">
            ${
              !revealAnswer
                ? `
              <button type="button" class="dl-dock-flip-btn" id="dl-reveal-btn">
                <span>Lösung aufdecken</span>
                <kbd class="dl-dock-kbd">Space</kbd>
              </button>
            `
                : (() => {
                    const prevSrs = store.srsById[currentItem.id] || {};
                    const isAbi =
                      String(currentItem.id).startsWith('fr_abi_') ||
                      String(currentItem.id).startsWith('abi_');
                    const deckId = isAbi ? 'abitur' : 'oxford5000';
                    const now = new Date();
                    const baseCard =
                      prevSrs.fsrs ||
                      defaultSchedulerService.createCard({
                        word_type: 'noun',
                        deck_id: deckId,
                        now,
                      });
                    const curScope = prevSrs.retrievalMode === 'active' ? 'active' : 'passive';
                    const scopeRetention = getScopeRetentionConfig();
                    const fmtHint = (rating) => {
                      try {
                        const { card } = defaultSchedulerService.reviewCard(baseCard, rating, {
                          now,
                          deck_id: deckId,
                          vocab_scope: curScope,
                          scopeRetention,
                        });
                        const diffMin = Math.round((new Date(card.due).getTime() - now.getTime()) / 60000);
                        if (diffMin < 60) return `${Math.max(1, diffMin)}m`;
                        const diffHours = Math.round(diffMin / 60);
                        if (diffHours < 24) return `${diffHours}h`;
                        const days = Math.max(1, Math.round(card.scheduled_days || diffHours / 24));
                        return `${days}T`;
                      } catch {
                        return '';
                      }
                    };
                    const cueTargetForPolicy =
                      effectiveDir === 'de_to_target' ? currentItem.word : currentItem.translation;
                    const policyScaffold = buildLetterScaffold(cueTargetForPolicy, 'free', 0);
                    currentTipRatingPolicy = evaluateTipRatingPolicy({
                      tipsUsed: scaffoldTipSteps,
                      syllableUsed: scaffoldSyllableUsed,
                      totalLetters: policyScaffold.totalLetters,
                      baseSuggestion: suggestedOutcome,
                    });
                    const effSuggested = currentTipRatingPolicy.adjustedSuggestion;
                    const goodLocked = isOutcomeLockedByTips('good', currentTipRatingPolicy);
                    const easyLocked = isOutcomeLockedByTips('easy', currentTipRatingPolicy);
                    return `
              ${
                currentTipRatingPolicy.capNotice
                  ? `<div class="dl-tip-cap-note" id="dl-tip-cap-note">${escapeHtml(currentTipRatingPolicy.capNotice)}</div>`
                  : ''
              }
              <div class="dl-rate-row dl-dock-rate-row">
                <button type="button" class="ui-control dl-rate-btn dl-rate-again" id="dl-rate-again">
                  <span class="dl-rate-head">
                    <span class="dl-rate-arrow" aria-hidden="true">↓</span>
                    <span class="dl-rate-name">Nochmal</span>
                  </span>
                  <span class="dl-rate-interval">${fmtHint('Again')}</span>
                </button>
                <button type="button" class="ui-control dl-rate-btn dl-rate-hard ${effSuggested === 'hard' ? 'is-tempo-suggested' : ''}" id="dl-rate-hard">
                  <span class="dl-rate-head">
                    <span class="dl-rate-arrow" aria-hidden="true">←</span>
                    <span class="dl-rate-name">Schwer</span>
                  </span>
                  <span class="dl-rate-interval">${fmtHint('Hard')}</span>
                </button>
                <button type="button" class="ui-control dl-rate-btn dl-rate-good ${effSuggested === 'good' ? 'is-tempo-suggested' : ''} ${goodLocked ? 'is-tip-locked' : ''}" id="dl-rate-good" ${goodLocked ? 'disabled aria-disabled="true"' : ''}>
                  <span class="dl-rate-head">
                    <span class="dl-rate-arrow" aria-hidden="true">→</span>
                    <span class="dl-rate-name">Gut</span>
                  </span>
                  <span class="dl-rate-interval">${goodLocked ? 'Gesperrt' : fmtHint('Good')}</span>
                </button>
                <button type="button" class="ui-control dl-rate-btn dl-rate-easy ${effSuggested === 'easy' ? 'is-tempo-suggested' : ''} ${easyLocked ? 'is-tip-locked' : ''}" id="dl-rate-easy" ${easyLocked ? 'disabled aria-disabled="true"' : ''}>
                  <span class="dl-rate-head">
                    <span class="dl-rate-arrow" aria-hidden="true">↑</span>
                    <span class="dl-rate-name">Einfach</span>
                  </span>
                  <span class="dl-rate-interval">${easyLocked ? 'Gesperrt' : fmtHint('Easy')}</span>
                </button>
              </div>
            `;
                  })()
            }
          </div>
        `
              : `
          <div class="card panel dl-complete-card">
            <h2 style="margin-top:0;">${store.session.closed ? 'Heutiger Loop abgeschlossen' : 'Alle Karten gemeistert'}</h2>
            <p class="muted">
              ${
                store.session.closed
                  ? `Serie: ${store.loopStreak.count} Tage. Lernstand und Widget wurden aktualisiert.`
                  : 'Höre jetzt noch den generierten TTS-Podcast mit deinen heutigen Vokabeln oder schließe den Loop ab.'
              }
            </p>
            <div class="btn-row" style="justify-content:center;margin-top:1rem;flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary" id="dl-finish-podcast-btn">
                TTS-Podcast abspielen
              </button>
              ${
                !store.session.closed
                  ? `<button type="button" class="btn btn-primary" id="dl-close-loop-btn">Tages-Loop abschließen &amp; sichern</button>`
                  : `<button type="button" class="btn btn-secondary" id="dl-extra-round-btn">Extra-Runde starten</button>`
              }
            </div>
          </div>
        `
        }

        <details class="dl-manage-drawer" id="dl-manage-drawer">
          <summary class="dl-manage-summary">
            <span>Eigene Loop-Auswahl (${optedInItems.length}) &amp; Extra-Wort</span>
            <svg class="lg-svg sm disclosure-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
          </summary>
          <p class="muted dl-manage-note">
            Hier stehen nur Wörter, die du selbst aus der Wortliste oder unten manuell für deine Tagesrunde markiert hast.
          </p>
          <div class="dl-bottom-grid">
            <div class="vocab-col-section">
              <div class="vocab-col-header">
                <span class="vocab-col-title">Extra-Wort hinzufügen</span>
              </div>
              <div class="dl-quick-add-form">
                <input type="text" id="dl-add-word" placeholder="Vokabel in Zielsprache" />
                <input type="text" id="dl-add-trans" placeholder="Deutsche Bedeutung" />
                <input type="text" id="dl-add-example" placeholder="Optionaler Beispielsatz" />
                <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;">
                  <select id="dl-add-lang" class="select-sm">
                    ${orderedLangChoices
                      .map(
                        (l, idx) =>
                          `<option value="${escapeHtml(l.code)}" ${idx === 0 ? 'selected' : ''}>${escapeHtml(
                            l.nameDe
                          )} (${escapeHtml(l.shortBadge)})</option>`
                      )
                      .join('')}
                  </select>
                  <button type="button" class="btn btn-secondary btn-sm" id="dl-add-ai-btn">KI ausfüllen</button>
                  <button type="button" class="btn btn-primary btn-sm" id="dl-add-submit-btn">Hinzufügen</button>
                </div>
              </div>
            </div>

            <div class="vocab-col-section">
              <div class="vocab-col-header">
                <span class="vocab-col-title">Deine Auswahl (${optedInItems.length})</span>
                <div style="display:flex;align-items:center;gap:0.45rem;">
                  <select id="dl-cap-select" class="select-sm" aria-label="Tageslimit">
                    ${Array.from(new Set([5, 10, 15, 20, 30, 50, 100, store.dailyCap || 20]))
                      .sort((a, b) => a - b)
                      .map((n) => `<option value="${n}" ${store.dailyCap === n ? 'selected' : ''}>${n}/Tag</option>`)
                      .join('')}
                  </select>
                  ${
                    optedInItems.length > 0
                      ? `<button type="button" class="link-btn" id="dl-clear-selection-btn" title="Alle Wörter aus der Loop-Auswahl entfernen">Leeren</button>`
                      : ''
                  }
                </div>
              </div>
              <div class="clean-vocab-list" style="max-height:260px;overflow-y:auto;">
                ${
                  optedInItems.length === 0
                    ? '<p class="muted" style="font-size:0.84rem;padding:0.5rem 0;">Noch keine Wörter gewählt.</p>'
                    : optedInItems
                        .slice(0, 40)
                        .map((item) => {
                          const srs = store.srsById[item.id];
                          const isDone = store.session.doneIds.includes(item.id);
                          const itemMeta = getLanguageMeta(item.language, { customLanguages: customLangs, settings: settingsObj });
                          return `
                            <div class="clean-word-row dl-mini-row">
                              <div class="clean-word-top">
                                <div class="clean-word-main">
                                  <div class="clean-word-head">
                                    <span class="lang-code-tag ${item.language === 'fr' ? 'fr' : ''}">${escapeHtml(
                                      itemMeta.shortBadge
                                    )}</span>
                                    <strong>${escapeHtml(item.word)}</strong>
                                    <span class="muted" style="font-size:0.82rem;">${escapeHtml(item.translation)}</span>
                                  </div>
                                </div>
                                <div class="clean-word-actions">
                                  ${
                                    isDone
                                      ? `<span class="clean-word-meta" style="color:var(--status-success);">Fertig</span>`
                                      : srs?.intervalDays
                                        ? `<span class="clean-word-meta">${srs.intervalDays}T</span>`
                                        : ''
                                  }
                                  <button type="button" class="glass-icon-btn dl-speak-list-btn" data-id="${escapeHtml(
                                    item.id
                                  )}" title="Vorlesen">${SVG.audio}</button>
                                  <button type="button" class="glass-icon-btn dl-remove-btn" data-id="${escapeHtml(
                                    item.id
                                  )}" title="Aus Loop entfernen">${SVG.x}</button>
                                </div>
                              </div>
                            </div>
                          `;
                        })
                        .join('')
                }
              </div>
            </div>
          </div>
        </details>
      </div>
    `;

    hydrateCrossTranslations(container, { settings: getSettings?.() || {} });

    // Live retrieval timer (updates readout while card front is active)
    stopTempoTicker();
    if (currentItem && !revealAnswer && !ignoreTempoForCard) {
      tempoTickInterval = setInterval(() => {
        const readoutEl = container.querySelector('#dl-tempo-readout');
        if (!readoutEl) {
          stopTempoTicker();
          return;
        }
        const sec = Math.min(20, Math.max(0, Number(getCurrentElapsedSec()) || 0));
        readoutEl.textContent = ignoreTempoForCard ? 'ohne Zeit' : `${sec.toFixed(1)}s${sec >= 20 ? '+' : ''}`;
        readoutEl.title = formatTempoDisplay(sec, medianSec, ignoreTempoForCard);
      }, 120);
    }

    // Auto-speak active card when enabled (and when showing target language)
    if (currentItem && store.autoSpeak && effectiveDir === 'target_to_de' && lastAutoSpokenId !== currentItem.id) {
      lastAutoSpokenId = currentItem.id;
      setTimeout(() => speakItem(currentItem, { rate: 0.95 }), 120);
    }

    window.__updateFullscreenTopBar?.();

    container.querySelector('#dl-open-wordlist-btn')?.addEventListener('click', () => onGoToWordList?.());
    container.querySelector('#dl-fullscreen-btn')?.addEventListener('click', () =>
      (window.__toggleVocabFocusMode || window.__toggleLearningFullscreen)?.(true)
    );
    container.querySelector('#dl-card-fs-btn')?.addEventListener('click', () =>
      (window.__toggleVocabFocusMode || window.__toggleLearningFullscreen)?.()
    );
    container.querySelector('#dl-exit-fullscreen-btn')?.addEventListener('click', () =>
      (window.__toggleVocabFocusMode || window.__toggleLearningFullscreen)?.(false)
    );
    container.querySelector('#dl-tempo-ignore-btn')?.addEventListener('click', () => {
      ignoreTempoForCard = !ignoreTempoForCard;
      render(container);
    });
    container.querySelector('#dl-more-menu-btn')?.addEventListener('click', () => {
      moreMenuOpen = !moreMenuOpen;
      render(container);
    });
    container.querySelector('#dl-more-menu-close')?.addEventListener('click', () => {
      moreMenuOpen = false;
      render(container);
    });
    container.querySelector('#dl-empty-wordlist-btn')?.addEventListener('click', () => onGoToWordList?.());
    container.querySelector('#dl-seed-fr-btn')?.addEventListener('click', () => {
      const frPool = (getFrenchVocab?.() || []).slice(0, 5);
      const ids = frPool.length ? frPool.map((c) => c.id) : (FRENCH_ABITUR_SEED_CARDS || []).slice(0, 5).map((c) => c.id);
      bulkAddToLoop(ids);
    });
    container.querySelector('#dl-start-podcast-btn')?.addEventListener('click', () => onStartPodcast?.(getTodayLoopItems()));
    container.querySelector('#dl-finish-podcast-btn')?.addEventListener('click', () => onStartPodcast?.(getTodayLoopItems()));
    container.querySelector('#dl-autospeak-toggle')?.addEventListener('change', (e) => {
      store.autoSpeak = Boolean(e.target.checked);
      saveStore();
    });
    container.querySelector('#dl-toggle-dir-btn')?.addEventListener('click', () => {
      manualDirectionOverride = true;
      direction = effectiveDir === 'target_to_de' ? 'de_to_target' : 'target_to_de';
      revealAnswer = false;
      extrasExpanded = false;
      frozenElapsedSec = null;
      cardShownAtMs = Date.now();
      lastAutoSpokenId = null;
      render(container);
    });
    container.querySelector('#dl-speak-btn')?.addEventListener('click', () => speakItem(currentItem, { rate: 0.95 }));
    container.querySelector('#dl-speak-slow-btn')?.addEventListener('click', () => speakItem(currentItem, { rate: 0.72 }));
    container.querySelector('#dl-speak-example-btn')?.addEventListener('click', () => {
      if (currentItem?.example) speakItem(currentItem, { text: currentItem.example, rate: 0.92 });
    });
    installExampleWordPopover(container, {
      getAllVocab: () => [...(getAllVocab?.() || []), ...(getFrenchVocab?.() || [])],
      getSettings,
      onSpeak: (w, l) => speakItem({ word: w, language: l || currentItem?.language || 'en' }, { text: w, rate: 0.95 }),
      onAddWord: ({ word, translation, language, example }) => {
        addCustomWordToLoop({ word, translation, language, example });
      },
      showToast,
    });

    const revealCurrentCard = () => {
      if (revealAnswer || !currentItem) return;
      frozenElapsedSec = getCurrentElapsedSec();
      stopTempoTicker();
      revealAnswer = true;
      triggerHaptic('tap');
      if (currentItem && store.autoSpeak) speakItem(currentItem, { rate: 0.95 });
      render(container);
      window.__fitVocabFocusStage?.();
    };

    container.querySelector('#dl-reveal-btn')?.addEventListener('click', revealCurrentCard);

    container.querySelector('#dl-scaffold-tip-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      scaffoldTipSteps += 1;
      triggerHaptic('select');
      render(container);
      window.__fitVocabFocusStage?.();
    });

    container.querySelector('#dl-scaffold-syllable-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!currentItem) return;
      scaffoldSyllableUsed = true;
      const sc = buildLetterScaffold(currentItem.word, resolveScaffoldStage(curSrs), scaffoldTipSteps);
      if (sc.firstSyllable && typeof speakText === 'function') {
        speakText(sc.firstSyllable, { lang: resolveTtsLocale(currentItem.language || 'en'), rate: 0.78 });
      }
    });

    container.querySelector('#dl-reanchor-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!currentItem) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Verankere…';
      let freshExample = '';
      if (typeof onAiCompleteVocab === 'function') {
        try {
          const filled = await onAiCompleteVocab({
            word: currentItem.word,
            translation: currentItem.translation,
            language: currentItem.language || 'en',
          });
          if (filled?.example && filled.example !== currentItem.example) {
            freshExample = filled.example;
          }
        } catch {
          // Offline-Fallback unten
        }
      }
      if (!freshExample) freshExample = buildOfflineReanchorSentence(currentItem);
      currentItem.example = freshExample;
      const srsEntry = store.srsById[currentItem.id] || {};
      const lapsesNow = Math.max(Number(srsEntry.fsrs?.lapses || 0), Number(srsEntry.timesAgain || 0));
      srsEntry.reanchoredAt = new Date().toISOString();
      srsEntry.reanchoredAtLapse = lapsesNow;
      if (srsEntry.fsrs) srsEntry.fsrs.leech = false;
      store.srsById[currentItem.id] = srsEntry;
      extrasExpanded = true;
      saveStore();
      showToast?.('Problemwort mit neuem Beispielsatz verankert');
      render(container);
      window.__fitVocabFocusStage?.();
    });

    container.querySelector('#dl-extras-toggle-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      extrasExpanded = !extrasExpanded;
      triggerHaptic('select');
      render(container);
      window.__fitVocabFocusStage?.();
    });

    // RemNote 4-Direction Swipe & Swipe-Down for Beispielsätze + Tap-to-Flip
    const cardStageEl = container.querySelector('#dl-active-card-stage');
    const swipeIndicatorEl = container.querySelector('#dl-swipe-indicator');
    if (cardStageEl && currentItem) {
      let dragActive = false;
      let pointerId = null;
      let startX = 0;
      let startY = 0;
      let lastDx = 0;
      let lastDy = 0;
      let didDrag = false;
      const SWIPE_THRESHOLD = 58;

      const resetCardSwipeVisual = () => {
        cardStageEl.classList.remove('is-swiping');
        cardStageEl.style.removeProperty('--swipe-x');
        cardStageEl.style.removeProperty('--swipe-y');
        cardStageEl.style.removeProperty('--swipe-rot');
        if (swipeIndicatorEl) {
          swipeIndicatorEl.className = 'dl-swipe-indicator';
          swipeIndicatorEl.textContent = '';
        }
      };

      const resolveSwipeIntent = (dx, dy) => {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 18 && absY < 18) return null;
        if (absX >= absY) {
          return dx > 0
            ? { dir: 'right', action: 'good', label: '→ Gut', tone: 'is-good', ready: absX >= SWIPE_THRESHOLD }
            : { dir: 'left', action: 'hard', label: '← Schwer', tone: 'is-hard', ready: absX >= SWIPE_THRESHOLD };
        }
        if (dy < 0) {
          return { dir: 'up', action: 'easy', label: '↑ Einfach', tone: 'is-easy', ready: absY >= SWIPE_THRESHOLD };
        }
        return { dir: 'down', action: 'again', label: '↓ Nochmal', tone: 'is-again', ready: absY >= SWIPE_THRESHOLD };
      };

      cardStageEl.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        if (e.target.closest('button, a, input, select, label, .card-more-popover, .ex-word-token, .dl-extras-section')) return;
        dragActive = true;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        lastDx = 0;
        lastDy = 0;
        didDrag = false;
      });

      cardStageEl.addEventListener('pointermove', (e) => {
        if (!dragActive || e.pointerId !== pointerId) return;
        lastDx = e.clientX - startX;
        lastDy = e.clientY - startY;
        const dist = Math.hypot(lastDx, lastDy);
        if (dist > 10) didDrag = true;
        if (!revealAnswer) return;

        const intent = resolveSwipeIntent(lastDx, lastDy);
        if (!intent) return;

        // In normal scrollable mode, preserve vertical page scroll unless inside Focus Mode
        const inFocus = document.body.classList.contains('vocab-focus-mode');
        if (!inFocus && (intent.dir === 'up' || intent.dir === 'down')) {
          return;
        }

        cardStageEl.classList.add('is-swiping');
        const clampedX = Math.max(-44, Math.min(44, lastDx * 0.32));
        const clampedY = Math.max(-36, Math.min(36, lastDy * 0.28));
        const rot = Math.max(-3.5, Math.min(3.5, lastDx * 0.022));
        cardStageEl.style.setProperty('--swipe-x', `${clampedX.toFixed(1)}px`);
        cardStageEl.style.setProperty('--swipe-y', `${clampedY.toFixed(1)}px`);
        cardStageEl.style.setProperty('--swipe-rot', `${rot.toFixed(2)}deg`);

        if (swipeIndicatorEl) {
          swipeIndicatorEl.className = `dl-swipe-indicator is-visible ${intent.tone} ${intent.ready ? 'is-ready' : ''}`;
          swipeIndicatorEl.textContent = intent.label;
        }
      });

      const finishPointer = (e) => {
        if (!dragActive || e.pointerId !== pointerId) return;
        dragActive = false;
        pointerId = null;

        if (!didDrag) {
          resetCardSwipeVisual();
          if (!revealAnswer && e.target.closest('#dl-flashcard-surface')) {
            revealCurrentCard();
          }
          return;
        }

        const intent = revealAnswer ? resolveSwipeIntent(lastDx, lastDy) : null;
        resetCardSwipeVisual();
        if (!intent || !intent.ready) return;

        const inFocus = document.body.classList.contains('vocab-focus-mode');
        if (!inFocus && (intent.dir === 'up' || intent.dir === 'down')) {
          return;
        }

        if (isOutcomeLockedByTips(intent.action, currentTipRatingPolicy)) {
          showToast?.(currentTipRatingPolicy.capNotice || 'Mit Tipp ist diese Bewertung gesperrt');
          return;
        }
        answerCurrentCard(intent.action);
      };

      cardStageEl.addEventListener('pointerup', finishPointer);
      cardStageEl.addEventListener('pointercancel', () => {
        dragActive = false;
        pointerId = null;
        resetCardSwipeVisual();
      });
    }

    container.querySelectorAll('.syn-word-chip[data-speak-synonym]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentItem) speakItem(currentItem, { text: btn.dataset.speakSynonym, rate: 0.95 });
      });
    });
    container.querySelector('#dl-wannwas-btn')?.addEventListener('click', async () => {
      if (!currentItem || synAiLoadingForId === currentItem.id) return;
      if (synAiOpenForId === currentItem.id) {
        synAiOpenForId = null;
        render(container);
        return;
      }
      const allPool = [...(getAllVocab?.() || []), ...(getFrenchVocab?.() || [])];
      const synData = getWordSynonymsList(currentItem, allPool);
      synAiOpenForId = currentItem.id;
      if (synData.cachedAi?.explanation) {
        render(container);
        return;
      }
      synAiLoadingForId = currentItem.id;
      render(container);
      try {
        await explainSynonymNuancesWithAi(currentItem, synData.words, getSettings?.() || {});
      } finally {
        synAiLoadingForId = null;
        render(container);
      }
    });
    pendingEnterAnimation = false;
    container.querySelector('#dl-rate-again')?.addEventListener('click', () => animateAndAnswer('again'));
    container.querySelector('#dl-rate-hard')?.addEventListener('click', () => animateAndAnswer('hard'));
    container.querySelector('#dl-rate-good')?.addEventListener('click', () => animateAndAnswer('good'));
    container.querySelector('#dl-rate-easy')?.addEventListener('click', () => animateAndAnswer('easy'));
    container.querySelector('#dl-close-loop-btn')?.addEventListener('click', () => closeDailyLoop());
    container.querySelector('#dl-extra-round-btn')?.addEventListener('click', () => {
      ensureTodaySession(true);
      render(container);
    });
    container.querySelector('#dl-add-ai-btn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const wordEl = container.querySelector('#dl-add-word');
      const transEl = container.querySelector('#dl-add-trans');
      const exEl = container.querySelector('#dl-add-example');
      const lang = container.querySelector('#dl-add-lang')?.value || activeLangs[0] || 'en';
      const w = (wordEl?.value || '').trim();
      const t = (transEl?.value || '').trim();
      if (!w && !t) {
        showToast?.('Bitte zuerst ein Wort oder eine deutsche Bedeutung eingeben.');
        return;
      }
      if (typeof onAiCompleteVocab !== 'function') return;
      const prevLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'KI ergänzt…';
      try {
        const filled = await onAiCompleteVocab({ word: w, translation: t, language: lang });
        if (filled) {
          if (wordEl && filled.word) wordEl.value = filled.word;
          if (transEl && filled.translation) transEl.value = filled.translation;
          if (exEl && filled.example) exEl.value = filled.example;
          triggerHaptic('success');
        }
      } finally {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    });
    container.querySelector('#dl-add-submit-btn')?.addEventListener('click', () => {
      const w = container.querySelector('#dl-add-word')?.value || '';
      const t = container.querySelector('#dl-add-trans')?.value || '';
      const ex = container.querySelector('#dl-add-example')?.value || '';
      const lang = container.querySelector('#dl-add-lang')?.value || activeLangs[0] || 'en';
      if (!w.trim() || !t.trim()) {
        showToast?.('Bitte Vokabel und deutsche Bedeutung eingeben.');
        return;
      }
      addCustomWordToLoop({ word: w, translation: t, example: ex, language: lang });
    });
    container.querySelector('#dl-cap-select')?.addEventListener('change', (e) => {
      store.dailyCap = Math.max(5, Math.min(100, Math.round(Number(e.target.value) || 20)));
      saveStore();
      render(container);
    });
    container.querySelector('#dl-clear-selection-btn')?.addEventListener('click', () => {
      store.optedInIds = [];
      store.session.queueIds = [];
      store.session.doneIds = [];
      store.session.closed = false;
      revealAnswer = false;
      extrasExpanded = false;
      saveStore();
      showToast?.('Loop-Auswahl geleert — wähle neue Wörter in der Wortliste');
      render(container);
    });
    container.querySelectorAll('.dl-speak-list-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = map.get(btn.dataset.id);
        if (target) speakItem(target, { rate: 0.95 });
      });
    });
    container.querySelectorAll('.dl-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => toggleOptIn(btn.dataset.id));
    });
  }

  function setDailyCap(cap) {
    const nextCap = Math.max(5, Math.min(100, Math.round(Number(cap) || 20)));
    store.dailyCap = nextCap;
    saveStore();
    if (hostEl) render(hostEl);
    return nextCap;
  }

  function handleKeyAction(key, rawEvent = null) {
    if (!hostEl) return false;
    const currentId = store.session.queueIds[0];
    if (!currentId) return false;
    if (!revealAnswer && rawEvent && matchesTipShortcut(rawEvent, getSettings?.()?.tipShortcutKey)) {
      scaffoldTipSteps += 1;
      triggerHaptic('tap');
      render(hostEl);
      if (typeof window !== 'undefined') window.__fitVocabFocusStage?.();
      return true;
    }
    if (key === 'Space' || key === 'Enter') {
      if (!revealAnswer) {
        frozenElapsedSec = getCurrentElapsedSec();
        stopTempoTicker();
        triggerHaptic('tap');
        revealAnswer = true;
        render(hostEl);
        if (typeof window !== 'undefined') window.__fitVocabFocusStage?.();
        return true;
      }
      return false;
    }
    if (revealAnswer) {
      if (key === 'b' || key === 'B') {
        extrasExpanded = !extrasExpanded;
        triggerHaptic('select');
        render(hostEl);
        if (typeof window !== 'undefined') window.__fitVocabFocusStage?.();
        return true;
      }
      if (key === '1' || key === 'ArrowDown') {
        animateAndAnswer('again');
        return true;
      }
      if (key === '2' || key === 'ArrowLeft') {
        animateAndAnswer('hard');
        return true;
      }
      if (key === '3' || key === 'ArrowRight') {
        animateAndAnswer('good');
        return true;
      }
      if (key === '4' || key === 'ArrowUp') {
        animateAndAnswer('easy');
        return true;
      }
    }
    return false;
  }

  return {
    render,
    setDailyCap,
    handleKeyAction,
    isOptedIn,
    toggleOptIn,
    bulkAddToLoop,
    addCustomWordToLoop,
    getOptedInItems,
    getTodayLoopItems,
    markPodcastListened,
    syncSamsungWidget,
    getStats,
    getProgressSummary: () => ({
      done: store.session.doneIds.length,
      total: store.session.doneIds.length + store.session.queueIds.length,
    }),
    getSnapshot: () => store,
    loadSnapshot: (snap) => {
      if (snap && typeof snap === 'object') {
        store = { ...createDefaultStore(), ...snap };
        saveStore();
        if (hostEl) render(hostEl);
      }
    },
  };
}

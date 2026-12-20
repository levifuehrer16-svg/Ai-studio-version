import {
  routeTTS,
  routeImage,
  routeMnemonicExplanation,
  routeFolderSuggestion,
  buildVisualPrompt,
  stopAllAudio,
  getEnglishBrowserVoices,
  routeStructuredJson,
  onTtsPlaybackChange,
  isTtsPlaying,
} from './ai-router.js';
import { createAbiturController } from './abitur.js';
import { createAntiShelfHelpController } from './anti-shelf-help.js';
import { createDopamineFeedController } from './dopamine-feed.js';
import { createDailyLoopController } from './daily-loop.js';
import { createVocabPodcastController } from './vocab-podcast.js';
import { createBackupSyncController } from './backup-sync.js';
import { initQuickShareController } from './quick-share.js';
import {
  createNasSyncController,
  hashAppPasscode,
  hasCustomPasscode,
  verifyAppPasscode,
} from './nas-sync.js';
import { createBookReaderController } from './book-reader.js';
import { createVocabCalendarController, recordLearnedWordOnCalendar, formatGermanDate } from './vocab-calendar.js';
import { createUxAssistantController, APP_VERSION } from './ux-assistant.js';
import {
  getLogicalDateKey,
  getLogicalYesterdayKey,
  reconcileFairStreak,
  recordStreakActivity,
  buildStreakCalendarSnapshot,
  STREAK_MIN_ACTIONS_PER_DAY,
  findJsonTextMatches,
  parseValidStreakCount,
} from './streak-service.js';
import { createSegmentedSlider } from './segmented-slider.js';
import {
  normalizeHapticLevel,
  setHapticLevel,
  triggerHaptic,
  installGlobalHaptics,
} from './haptics-service.js';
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
import { createVisualFeedbackController } from './visual-feedback-mode.js';
import { defaultSchedulerService } from './fsrs-scheduler.js';
import { createFsrsOptimizerController } from './fsrs-optimizer.js';
import {
  initFsrsReviewLog,
  appendFsrsReviewLog,
  getCachedFsrsReviewLogs,
  getFsrsReviewLogCountSync,
} from './fsrs-review-log.js';
import {
  getEffectiveLevel,
  isCardDueToday,
  isSevereFsrsTroublemaker,
  selectSweetSpotDailyPackage,
  planDailyNewWordsForDate,
} from './sweet-spot.js';
import {
  resolveScaffoldStage,
  buildLetterScaffold,
  evaluateTipRatingPolicy,
  isOutcomeLockedByTips,
  needsProblemWordReanchor,
  buildOfflineReanchorSentence,
} from './retrieval-scaffolding.js';
import { getSynonymBranch, getWordSynonymsList, explainSynonymNuancesWithAi } from './synonym-branches.js';
import { FRENCH_ABITUR_SEED_CARDS } from './french-abitur-data.js';
import {
  initCrossTranslationIndex,
  setCrossActiveLanguages,
  renderCrossMiniBadgeHtml,
  hydrateCrossTranslations,
  installCrossMiniSpeakHandler,
} from './cross-translate.js';
import { createEntitlementService } from './entitlement-service.js';
import {
  DEFAULT_NATIVE_LANG,
  normalizeLangCode,
  getAllLanguages,
  getLanguageMeta,
  resolveTtsLocale,
  resolveSpeechRecLocale,
  getDirectionLabels,
  isAbiturSupported,
  hasStarterWordsForLanguage,
  getStarterWordsForLanguage,
  createCustomLanguageEntry,
} from './languages/registry.js';
import {
  loadActivePacks,
  loadOxfordLevels,
  resolveRequiredOxfordLevels,
  getOxfordIndexSync,
  getLoadedOxfordLevels,
  areAllOxfordLevelsLoaded,
  OXFORD_CEFR_LEVELS,
} from './packs/pack-loader.js';
import { speakSegmentWithCascade, getSelectedVoiceId, setSelectedVoiceId, playAudioBlob } from './audio-engine.js';
import {
  testGeminiConnection,
  normalizeApiKey,
  clearCachedGeminiSurface,
  hasGeminiAccess,
  isServerGeminiAvailable,
} from './gemini-client.js';
import { initFirebaseApp } from './firebase-config.js';
import {
  getRootFolderId,
  findDeepestFolderId,
  getFolderById,
  getDescendantIds,
  buildFolderOptions,
  partitionFolderOptionsForSelect,
  getFolderPathLabel,
  inferDefaultFolderId,
  resolveWordFolderId,
  canMoveFolder,
  renderRecursiveFolderTree,
} from './folder-tree.js';
import { createGrammarTrackerController, buildFocusDrillPrompt } from './grammar-tracker.js';
import { createGrammarDashboard } from './grammar-dashboard.js';
import { createLearnerProfileController } from './learner-profile.js';
import { createExamPlanController } from './exam-plan.js';
import { createExamAutopilotUi } from './exam-autopilot-ui.js';
import { createOralExamController } from './oral-exam.js';
import { createWordUpgradeController } from './word-upgrade.js';
import { createDeckImporterController } from './importers/deck-importer.js';
import { createDeckWorkshopController } from './importers/deck-workshop.js';
import {
  stampDeckSourceOnCards,
  filterVocabByEnabledSources,
  buildDeckSourcesCatalog,
  removeDeckSourceFromCustomWords,
  appendDeckHistory,
  markDeckHistoryCommitted,
  removeDeckHistoryEntry,
  createDeckSourcesController,
} from './importers/deck-sources.js';
import { createGrammarSubmissionsUi } from './grammar-submissions.js';
import { createGrammarChaptersUi } from './grammar-chapters.js';
import { createGrammarVaultUi } from './grammar-vault.js';
import { createGrammarCompassUi } from './grammar-compass.js';
import {
  renderClickableExampleHtml,
  installExampleWordPopover,
  closeExampleWordPopover,
} from './example-translator.js';
import { createDailyDoseOverlay } from './daily-dose-overlay.js';
import {
  buildWidgetPayload,
  pushWidgetPayloadToAndroid,
  resolveWidgetThemeFromAppearance,
  WIDGET_TONE_PRESETS,
} from './widget-bridge.js';
import {
  DEFAULT_TIP_SHORTCUT,
  normalizeTipShortcut,
  captureShortcutFromEvent,
  describeTipShortcutConflict,
  isEditableKeyboardTarget,
  isImeOrSystemKeyboardEvent,
  matchesTipShortcut,
  installFullKeyboardSupportObserver,
} from './keyboard-compat.js';

let grammarRules = [];
let grammarChapters = [];

const STORAGE_KEY = 'oxford5000_ai_router_app_v1';
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const OPTIMAL_DAILY_GOAL = 20;
const MIN_DAILY_GOAL = 5;
const MAX_DAILY_GOAL = 100;

function clampDailyGoal(val) {
  const num = Math.round(Number(val));
  if (!Number.isFinite(num) || num <= 0) return OPTIMAL_DAILY_GOAL;
  return Math.max(MIN_DAILY_GOAL, Math.min(MAX_DAILY_GOAL, num));
}

const DEFAULT_SETTINGS = {
  dailyLimit: OPTIMAL_DAILY_GOAL,
  selectedLevels: [...CEFR_LEVELS],
  prioritizeLearning: true,
  geminiApiKey: '',
  googleTtsApiKey: '',
  openaiApiKey: '',
  anthropicApiKey: '',
  elevenlabsApiKey: '',
  simulateFailure: 'none',
  speechLang: 'en-GB',
  speechRate: 0.95,
  preferredVoiceName: '',
  autoLoadImage: false,
  autoSpeak: false,
  listeningMode: false,
  reverseDirection: false,
  clozeMode: false,
  micMode: false,
  dailyFolderId: 'ALL',
  theme: 'light',
  haptics: 'soft',
  nativeLang: DEFAULT_NATIVE_LANG,
  activeLanguages: ['en', 'fr'],
  customLanguages: [],
  onboardingCompleted: false,
  fsrsPassiveRetention: 0.85,
  fsrsActiveRetention: 0.92,
  dailyTimeBudgetMinutes: 0,
  tipShortcutKey: { ...DEFAULT_TIP_SHORTCUT },
};

function getScopeRetentionSettings() {
  const passive = Number(state?.settings?.fsrsPassiveRetention);
  const active = Number(state?.settings?.fsrsActiveRetention);
  return {
    passive: Number.isFinite(passive) ? Math.max(0.8, Math.min(0.95, passive)) : 0.85,
    active: Number.isFinite(active) ? Math.max(0.82, Math.min(0.96, active)) : 0.92,
  };
}

let dailyRatingAnimating = false;
let dailyNextCardEnterAnim = false;

function shouldSkipDailyCardMotion() {
  if (typeof document === 'undefined') return true;
  if (document.documentElement?.getAttribute('data-theme') === 'eink') return true;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  return false;
}

function animateAndRateDailyCard(wordId, rating, sourceMode = null) {
  if (dailyRatingAnimating) return;
  if (isOutcomeLockedByTips(rating, ui.dailyTipRatingPolicy)) {
    showToast(ui.dailyTipRatingPolicy?.capNotice || 'Mit Tipp ist „Einfach“ gesperrt');
    return;
  }
  const sceneEl = document.getElementById('daily-active-scene');
  if (!sceneEl || shouldSkipDailyCardMotion()) {
    rateDailyCard(wordId, rating, sourceMode);
    return;
  }
  const metaMap = {
    again: { label: '↓ Nochmal', fly: 'is-fly-again' },
    hard: { label: '← Schwer', fly: 'is-fly-hard' },
    good: { label: '→ Gut', fly: 'is-fly-good' },
    perfect: { label: '↑ Einfach', fly: 'is-fly-easy' },
    easy: { label: '↑ Einfach', fly: 'is-fly-easy' },
  };
  const meta = metaMap[rating] || metaMap.good;
  const badgeEl = document.getElementById('swipe-preview-badge');
  dailyRatingAnimating = true;
  if (badgeEl) {
    badgeEl.dataset.rating = rating === 'easy' ? 'perfect' : rating;
    badgeEl.textContent = meta.label;
    badgeEl.classList.add('is-visible');
  }
  sceneEl.classList.remove('is-card-entering', 'is-fly-again', 'is-fly-hard', 'is-fly-good', 'is-fly-easy');
  sceneEl.classList.add(meta.fly);
  setTimeout(() => {
    dailyRatingAnimating = false;
    dailyNextCardEnterAnim = true;
    rateDailyCard(wordId, rating, sourceMode);
  }, 145);
}

function addDaysToToday(days = 1) {
  const d = new Date();
  d.setDate(d.getDate() + Number(days || 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatShortTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(
    2,
    '0'
  )}. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getTodayKey() {
  return getLogicalDateKey();
}

/**
 * Echter Fisher-Yates-Shuffle ohne Duplikate
 */
function fisherYatesShuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildDailyDeckIds(
  vocabList,
  progress,
  levels,
  limit,
  prioritizeLearning = false,
  folderFilterId = 'ALL',
  folders = [],
  challengingQuota = null,
  lightQuota = null
) {
  const lvlSet = new Set(levels?.length ? levels : CEFR_LEVELS);
  const rootId = getRootFolderId(folders);
  const allowedFolders =
    folderFilterId && folderFilterId !== 'ALL' && folderFilterId !== rootId
      ? getDescendantIds(folders, folderFilterId)
      : null;

  const candidates = (vocabList || []).filter((w) => {
    if ((progress?.[w.id]?.status || 'new') !== 'new') return false;
    const eff = getEffectiveLevel(w);
    const levelMatch =
      lvlSet.has(w.level) ||
      (w.level === 'C2' && lvlSet.has('C1')) ||
      ((lvlSet.has('B1') || lvlSet.has('A2')) && eff.isCognateUpgrade);
    if (!levelMatch) return false;
    if (allowedFolders && !allowedFolders.has(w.folderId)) return false;
    return true;
  });

  if (candidates.length === 0) return [];
  const count = Math.max(1, Math.min(clampDailyGoal(limit), candidates.length));
  const cQuota = challengingQuota ?? state.settings?.newChallengingPerDay ?? 5;
  const lQuota = lightQuota ?? state.settings?.newLightPerDay ?? 3;
  const pkg = selectSweetSpotDailyPackage({
    candidates,
    progress,
    dailyGoal: count,
    challengingQuota: cQuota,
    lightQuota: lQuota,
    todayKey: getTodayKey(),
    prioritizeLearning,
    enableOverloadGuard: true,
    dailyMinutesBudget: Number(state.settings?.dailyTimeBudgetMinutes || 0),
    getRetrievability: (card, now) => defaultSchedulerService.getRetrievability(card, now),
    dedupeByLemma: true,
  });
  if (typeof ui !== 'undefined' && ui) {
    ui.lastDeckGuardMeta = {
      overloadGuard: pkg.overloadGuard || null,
      gentleReturn: pkg.gentleReturn || null,
    };
  }
  return pkg.ids;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildWordMatchRegex(word) {
  const clean = word.trim();
  const stems = [clean];
  if (clean.length > 4 && clean.endsWith('e')) stems.push(clean.slice(0, -1));
  if (clean.length > 4 && clean.endsWith('y')) stems.push(clean.slice(0, -1) + 'i');
  const pattern = stems
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  return new RegExp(`\\b((?:${pattern})[a-z]*)\\b`, 'gi');
}

function maskTargetWord(sentence, word) {
  const safeSentence = escapeHtml(sentence || '');
  if (!word) return safeSentence;
  return safeSentence.replace(buildWordMatchRegex(word), '<span class="cloze-blank">_____</span>');
}

function highlightTargetWord(sentence, word) {
  const safeSentence = escapeHtml(sentence || '');
  if (!word) return safeSentence;
  return safeSentence.replace(buildWordMatchRegex(word), '<span class="highlight-word">$1</span>');
}

// ============================================================================
// APP STATE & LOCALSTORAGE (STRIKTE TRENNUNG: SOFTCODE JSON + USER-DELTA)
// ============================================================================

let baseFolders = [];
let baseVocab = [];
let baseFrenchVocab = [];
let baseExtraPackVocab = [];
let softcodeDefaultSettings = { ...DEFAULT_SETTINGS };
let state = loadState();
let ui = {
  rootMode: 'vocab', // 'vocab' | 'grammar'
  grammarSection: 'home', // 'home' | 'overview' | 'quickcheck' | 'vault' | 'chapters' | 'compass'
  abiturSection: 'tasks', // 'tasks' | 'oral' | 'upgrade'
  activeTab: 'loop',
  dailyScaffoldSyllableUsed: false,
  dailyTipRatingPolicy: evaluateTipRatingPolicy(),
  dailyEngineMode: 'classic',
  lastTodayView: 'loop',
  lastLearnView: 'manager',
  lastAbiturView: 'abitur',
  isFlipped: false,
  showContextHint: false,
  listeningRevealed: false,
  imageLoadingFor: null,
  showPromptDetails: false,
  lastAudioBadge: '',
  lastRouterBadge: 'Sprach- & Lern-Engine bereit',
  lastRouterStage: 1,
  lastRouterTrace: ['System gestartet — Bereit für automatische Multi-Modell-Fallbacks.'],
  liveMnemonics: {}, // { [wordId]: { text, badge } }
  editingMnemonicFor: null,
  triageLevels: [...CEFR_LEVELS],
  triageFolderId: 'ALL',
  triageIncludeLearning: false,
  triagePeek: false,
  triageHistory: [],
  triageBusy: false,
  activeFolderId: null,
  folderSearchQuery: '',
  oxfordSubtopicsExpanded: false,
  micTranscript: '',
  micVerdict: null, // { ok: boolean, message: string }
  micActive: false,
  clozeInput: '',
  clozeVerdict: null, // { ok: boolean, message: string }
  managerQuery: '',
  managerLangMode: 'split', // 'split' | 'all' | language code
  managerStatus: 'all',
  managerLevel: 'ALL',
  managerPos: 'ALL',
  managerSort: 'default',
  managerVisibleCount: 40,
  managerFrVisibleCount: 40,
  managerVisibleByLang: {},
  expandedWordId: null,
  cardMoreMenuOpen: false,
  cardShownForId: null,
  cardShownAtMs: 0,
  cardFrozenElapsedSec: null,
  cardIgnoreTempo: false,
  vocabFocusMode: false,
  dailyExtrasOpen: false,
  dailyScaffoldTips: 0,
  lastDeckGuardMeta: null,
};

let dailyTempoTickerId = null;
function stopDailyTempoTicker() {
  if (dailyTempoTickerId) {
    clearInterval(dailyTempoTickerId);
    dailyTempoTickerId = null;
  }
}

function getDailyElapsedSec() {
  if (ui.cardFrozenElapsedSec !== null) return ui.cardFrozenElapsedSec;
  if (!ui.cardShownAtMs) return 0;
  const raw = (Date.now() - ui.cardShownAtMs) / 1000;
  return Math.min(MAX_RETRIEVAL_SEC, Math.max(0, Math.round(raw * 10) / 10));
}

function getFreshState() {
  return {
    progress: {},
    customFolders: [],
    folderOverrides: {},
    deletedFolderIds: [],
    wordOverrides: {},
    deletedWordIds: [],
    customWords: [],
    deckHistory: [],
    customMnemonics: {},
    aiMnemonics: {},
    recentTriage: [],
    settings: { ...softcodeDefaultSettings },
    dailyDeck: null,
    imageCache: {},
    streak: { count: 0, lastActiveDate: null, reviewedToday: 0, todayDate: getTodayKey() },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getFreshState();
    const parsed = JSON.parse(raw);
    const base = getFreshState();
    const parsedSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    const hasExplicitOnboarding = parsedSettings.onboardingCompleted !== undefined;
    const rawActive =
      Array.isArray(parsedSettings.activeLanguages) && parsedSettings.activeLanguages.length
        ? parsedSettings.activeLanguages.map((c) => normalizeLangCode(c)).filter(Boolean)
        : ['en', 'fr'];
    const mergedSettings = {
      ...softcodeDefaultSettings,
      ...parsedSettings,
      nativeLang: parsedSettings.nativeLang || DEFAULT_NATIVE_LANG,
      activeLanguages: Array.from(new Set(rawActive)),
      customLanguages: Array.isArray(parsedSettings.customLanguages) ? parsedSettings.customLanguages : [],
      disabledDeckSources: Array.isArray(parsedSettings.disabledDeckSources)
        ? Array.from(new Set(parsedSettings.disabledDeckSources.map(String).filter(Boolean)))
        : [],
      onboardingCompleted: hasExplicitOnboarding ? Boolean(parsedSettings.onboardingCompleted) : true,
    };
    return {
      ...base,
      ...parsed,
      // Legacy-Feld für einmalige Migration nach dem Laden von data/folders.json merken
      _legacyFolders: Array.isArray(parsed.folders) ? parsed.folders : null,
      customFolders: Array.isArray(parsed.customFolders) ? parsed.customFolders : [],
      folderOverrides: parsed.folderOverrides && typeof parsed.folderOverrides === 'object' ? parsed.folderOverrides : {},
      deletedFolderIds: Array.isArray(parsed.deletedFolderIds) ? parsed.deletedFolderIds : [],
      wordOverrides: parsed.wordOverrides || {},
      deletedWordIds: Array.isArray(parsed.deletedWordIds) ? parsed.deletedWordIds : [],
      deckHistory: Array.isArray(parsed.deckHistory) ? parsed.deckHistory : [],
      recentTriage: Array.isArray(parsed.recentTriage) ? parsed.recentTriage : [],
      settings: mergedSettings,
      streak: { ...base.streak, ...(parsed.streak || {}) },
      progress: parsed.progress || {},
      customWords: Array.isArray(parsed.customWords) ? parsed.customWords : [],
      customMnemonics: parsed.customMnemonics || {},
      aiMnemonics: parsed.aiMnemonics && typeof parsed.aiMnemonics === 'object' ? parsed.aiMnemonics : {},
      imageCache: parsed.imageCache || {},
    };
  } catch {
    return getFreshState();
  }
}

const entitlementService = createEntitlementService({
  onStateChange: () => {
    renderWidgetGlassSettingsUi();
    renderSettingsLanguageGrid();
    renderEntitlementSettingsUi();
  },
  onPaywallRequired: (payload) => openEntitlementPaywall(payload),
});

function getCustomLanguages() {
  return Array.isArray(state.settings?.customLanguages) ? state.settings.customLanguages : [];
}

function getActiveLanguages() {
  const list =
    Array.isArray(state.settings?.activeLanguages) && state.settings.activeLanguages.length
      ? state.settings.activeLanguages
      : ['en', 'fr'];
  const cleaned = Array.from(new Set(list.map((c) => normalizeLangCode(c)).filter(Boolean)));
  return cleaned.length ? cleaned : ['en'];
}

function getPrimaryLearningLang() {
  return getActiveLanguages()[0] || 'en';
}

function refreshCrossIndex() {
  const active = getActiveLanguages();
  const customLangs = getCustomLanguages();
  setCrossActiveLanguages(active, customLangs);
  initCrossTranslationIndex(getAllVocab(), [], active, customLangs);
}

function populateLanguageSelects(selectedVal = null) {
  const active = getActiveLanguages();
  const customLangs = getCustomLanguages();
  const allLangs = getAllLanguages(customLangs);
  const byCode = new Map(allLangs.map((l) => [l.code, l]));
  const optionCodes = [...active];
  if (selectedVal && !optionCodes.includes(normalizeLangCode(selectedVal))) {
    optionCodes.push(normalizeLangCode(selectedVal));
  }
  const optionsHtml = optionCodes
    .map((code) => {
      const m = byCode.get(code) || getLanguageMeta(code, { customLanguages: customLangs, settings: state.settings });
      return `<option value="${escapeHtml(code)}">${escapeHtml(m.nameDe)} (${escapeHtml(m.shortBadge)})</option>`;
    })
    .join('');

  for (const id of ['new-lang', 'ed-lang']) {
    const sel = document.getElementById(id);
    if (!sel) continue;
    const prev = selectedVal || sel.value;
    sel.innerHTML = optionsHtml;
    if (prev && optionCodes.includes(prev)) sel.value = prev;
    else if (optionCodes.length) sel.value = optionCodes[0];
  }
}

function syncLanguageAwareChrome() {
  const activeLangs = getActiveLanguages();
  const abiturOk = isAbiturSupported(activeLangs);
  const abiturNavBtn = document.querySelector('.nav-tab[data-tab="abitur"]');
  if (abiturNavBtn) {
    abiturNavBtn.classList.remove('hidden');
    const labelSpan = abiturNavBtn.querySelector('.nav-tab-label');
    if (labelSpan) labelSpan.textContent = abiturOk ? 'Abitur' : 'Praxis';
    else abiturNavBtn.textContent = abiturOk ? 'Abitur' : 'Praxis';
  }
  if (
    !abiturOk &&
    (ui.activeTab === 'feed' || (ui.activeTab === 'daily' && ui.dailyEngineMode === 'ash'))
  ) {
    ui.activeTab = 'loop';
    ui.dailyEngineMode = 'classic';
  }
  populateLanguageSelects();
}

function inferCefrLevelsFromFolderId(folderId) {
  if (!folderId || typeof folderId !== 'string') return [];
  const m = folderId.match(/^f-(a1|a2|b1|b2|c1)(?:-|$)/i);
  if (m) return [m[1].toUpperCase()];
  if (folderId === 'f-root' || folderId === 'f-oxford' || folderId === 'f-lang-en') {
    return [...OXFORD_CEFR_LEVELS];
  }
  return [];
}

function collectReferencedOxfordWordIds() {
  const ids = new Set();
  for (const id of Object.keys(state.progress || {})) {
    if (id) ids.add(id);
  }
  for (const id of state.dailyDeck?.queue || []) {
    if (id) ids.add(id);
  }
  for (const id of Object.keys(state.vocabOverrides || {})) {
    if (id) ids.add(id);
  }
  try {
    if (typeof dailyLoopController !== 'undefined' && typeof dailyLoopController.getOptedInIds === 'function') {
      for (const id of dailyLoopController.getOptedInIds() || []) {
        if (id) ids.add(id);
      }
    } else if (typeof localStorage !== 'undefined') {
      const rawLoop = localStorage.getItem('oxford5000_daily_loop_v1');
      if (rawLoop) {
        const parsedLoop = JSON.parse(rawLoop);
        for (const id of parsedLoop?.optedInIds || []) {
          if (id) ids.add(id);
        }
        for (const id of parsedLoop?.session?.queueIds || []) {
          if (id) ids.add(id);
        }
      }
    }
  } catch {
    // ignore storage read issues
  }
  return Array.from(ids);
}

async function ensureOxfordLevelsLoaded({ levels = null, wordIds = null, rerender = true } = {}) {
  if (!getActiveLanguages().includes('en')) return false;
  if (areAllOxfordLevelsLoaded()) return false;
  const idx = getOxfordIndexSync();
  const targetLevels = resolveRequiredOxfordLevels({
    index: idx,
    wordIds: Array.isArray(wordIds) ? wordIds : [],
    preferredLevels: Array.isArray(levels) ? levels : [],
    defaultLevels: [],
  });
  if (!targetLevels.length) return false;
  const already = new Set(getLoadedOxfordLevels());
  const missing = targetLevels.filter((lvl) => !already.has(lvl));
  if (!missing.length) return false;

  const res = await loadOxfordLevels(missing, { index: idx });
  if (Array.isArray(res?.vocab) && res.vocab.length) {
    baseVocab = res.vocab;
    refreshCrossIndex();
    if (rerender) {
      if (ui.activeTab === 'manager') renderManager();
      else if (ui.activeTab === 'folders') renderFolders();
      else renderAll();
    }
    return true;
  }
  return false;
}

async function syncActiveLanguagePacks({ bust, requiredLevels = null, requiredWordIds = null } = {}) {
  const activeLanguages = getActiveLanguages();
  const customLanguages = getCustomLanguages();
  const preferredLevels = new Set();
  if (Array.isArray(requiredLevels)) {
    for (const l of requiredLevels) preferredLevels.add(l);
  }
  if (ui.managerLevel && ui.managerLevel !== 'ALL') {
    preferredLevels.add(ui.managerLevel);
  }
  for (const l of inferCefrLevelsFromFolderId(ui.activeFolderId)) {
    preferredLevels.add(l);
  }
  const wordIds = Array.isArray(requiredWordIds) ? requiredWordIds : collectReferencedOxfordWordIds();

  const packs = await loadActivePacks({
    activeLanguages,
    customLanguages,
    cacheBust: bust || Date.now(),
    lazyOxford: true,
    requiredOxfordLevels: Array.from(preferredLevels),
    requiredWordIds: wordIds,
  });
  baseFolders = packs.folders || [];
  baseVocab = packs.enVocab || [];
  baseFrenchVocab = packs.frVocab || [];
  baseExtraPackVocab = packs.extraPackVocab || [];
  if (ui.activeFolderId && !getFolderById(getAllFolders(), ui.activeFolderId)) {
    ui.activeFolderId = getRootFolderId(getAllFolders());
  }
  refreshCrossIndex();
  syncLanguageAwareChrome();
}

function loadStarterWordsForLanguage(langCode) {
  const code = normalizeLangCode(langCode);
  const starter = getStarterWordsForLanguage(code);
  if (!starter.length) {
    showToast('Für diese Sprache ist noch kein Starter-Set hinterlegt');
    return 0;
  }
  const existingIds = new Set((state.customWords || []).map((w) => w.id));
  const meta = getLanguageMeta(code, { customLanguages: getCustomLanguages(), settings: state.settings });
  let added = 0;
  for (const item of starter) {
    if (!existingIds.has(item.id)) {
      state.customWords.push({
        ...item,
        folderId: `f-lang-${code}`,
        deckSourceId: `deck:starter:${code}`,
        deckSourceLabel: `Starter-Wortschatz · ${meta.nameDe}`,
        deckSourceKind: 'starter',
      });
      existingIds.add(item.id);
      added++;
    }
  }
  persistState();
  refreshCrossIndex();
  ensureDailyDeck(true);
  syncTodayNewWordsToLoop();
  deckSourcesController?.render?.();
  renderAll();
  showToast(
    added > 0
      ? `${added} Starter-Vokabeln für ${meta.nameDe} geladen`
      : `Starter-Wortschatz für ${meta.nameDe} bereits geladen`
  );
  return added;
}

/**
 * Einmalige verlustfreie Migration eines älteren localStorage-Snapshots (state.folders)
 * in die saubere Delta-Struktur (customFolders + folderOverrides), sodass neue Einträge
 * in data/folders.json künftig immer automatisch nachgeladen werden!
 */
function migrateLegacyFolders() {
  if (!Array.isArray(state._legacyFolders)) {
    delete state._legacyFolders;
    delete state.folders;
    return;
  }
  const baseById = new Map(baseFolders.map((f) => [f.id, f]));
  const existingCustomIds = new Set((state.customFolders || []).map((f) => f.id));
  for (const lf of state._legacyFolders) {
    if (!lf?.id) continue;
    const bf = baseById.get(lf.id);
    if (!bf) {
      if (!existingCustomIds.has(lf.id)) {
        state.customFolders.push({
          id: lf.id,
          name: lf.name || 'Ordner',
          parentId: lf.parentId ?? getRootFolderId(baseFolders),
          icon: lf.icon || '📁',
        });
        existingCustomIds.add(lf.id);
      }
    } else if (
      (lf.name && lf.name !== bf.name) ||
      (lf.icon && lf.icon !== bf.icon) ||
      (lf.parentId ?? null) !== (bf.parentId ?? null)
    ) {
      state.folderOverrides[lf.id] = {
        ...(state.folderOverrides[lf.id] || {}),
        name: lf.name || bf.name,
        icon: lf.icon || bf.icon,
        parentId: lf.parentId ?? null,
      };
    }
  }
  delete state._legacyFolders;
  delete state.folders;
  persistState();
}

function persistState() {
  try {
    const safeCache = {};
    let inlineCount = 0;
    for (const [id, entry] of Object.entries(state.imageCache || {})) {
      if (entry?.url?.startsWith('data:image/') && !entry.url.startsWith('data:image/svg')) {
        if (inlineCount < 4) {
          safeCache[id] = entry;
          inlineCount++;
        }
      } else {
        safeCache[id] = entry;
      }
    }
    const cleanState = { ...state, imageCache: safeCache };
    delete cleanState._legacyFolders;
    delete cleanState.folders;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanState));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vocabeln:state-changed'));
    }
  } catch {
    // ignore quota errors gracefully
  }
}

/**
 * Intelligente ID-basierte Merge-Logik für Ordner:
 * Softcode (data/folders.json) + Nutzer-Overrides + eigene Ordner (localStorage) minus gelöschte IDs.
 */
function getAllFolders() {
  const deleted = new Set(state.deletedFolderIds || []);
  const overrides = state.folderOverrides || {};
  const map = new Map();
  for (const f of baseFolders) {
    if (!deleted.has(f.id)) map.set(f.id, f);
  }
  for (const cf of state.customFolders || []) {
    if (cf?.id && !deleted.has(cf.id)) map.set(cf.id, cf);
  }
  const out = [];
  for (const f of map.values()) {
    const ov = overrides[f.id];
    out.push(ov ? { ...f, ...ov, id: f.id } : { ...f });
  }
  return out;
}

/**
 * Diff-Helfer für den Live-JSON-Editor: übersetzt eine bearbeitete Ordner-Gesamtliste
 * sauber zurück in Nutzer-Deltas (customFolders, folderOverrides, deletedFolderIds).
 */
function applyFoldersSnapshotFromJson(parsedFolders) {
  if (!Array.isArray(parsedFolders) || parsedFolders.length === 0) return;
  const baseById = new Map(baseFolders.map((f) => [f.id, f]));
  const seenIds = new Set();
  const nextCustom = [];
  const nextOverrides = {};

  for (const pf of parsedFolders) {
    if (!pf?.id) continue;
    seenIds.add(pf.id);
    const bf = baseById.get(pf.id);
    if (!bf) {
      nextCustom.push({
        id: pf.id,
        name: pf.name || 'Ordner',
        parentId: pf.parentId ?? getRootFolderId(baseFolders),
        icon: pf.icon || '📁',
      });
    } else if (
      pf.name !== bf.name ||
      (pf.icon || '📁') !== (bf.icon || '📁') ||
      (pf.parentId ?? null) !== (bf.parentId ?? null)
    ) {
      nextOverrides[pf.id] = {
        name: pf.name || bf.name,
        icon: pf.icon || bf.icon || '📁',
        parentId: pf.parentId ?? null,
      };
    }
  }
  const rootId = getRootFolderId(baseFolders);
  const nextDeleted = [];
  for (const bf of baseFolders) {
    if (bf.id !== rootId && !seenIds.has(bf.id)) {
      nextDeleted.push(bf.id);
    }
  }
  state.customFolders = nextCustom;
  state.folderOverrides = nextOverrides;
  state.deletedFolderIds = nextDeleted;
}

/**
 * Intelligente ID-basierte Merge-Logik für Vokabeln:
 * Softcode (data/vocab.json) + Nutzer-Overrides + eigene Vokabeln (localStorage) minus gelöschte IDs.
 */
function getAllVocab(options = {}) {
  const includeDisabled = Boolean(options?.includeDisabled);
  const activeSet = new Set(getActiveLanguages());
  const deleted = new Set(state.deletedWordIds || []);
  const folders = getAllFolders();
  const overrides = state.wordOverrides || {};
  const map = new Map();

  if (activeSet.has('en')) {
    for (const w of baseVocab || []) {
      if (w?.id && !deleted.has(w.id)) {
        map.set(w.id, {
          ...w,
          language: normalizeLangCode(w.language || 'en'),
          deckSourceId: w.deckSourceId || 'builtin:en-core',
          deckSourceLabel: w.deckSourceLabel || 'Englisch · Grund- & Abiturwortschatz (vocab.json)',
          deckSourceKind: w.deckSourceKind || 'builtin',
        });
      }
    }
  }

  if (activeSet.has('fr')) {
    const seenFrWords = new Set();
    for (const w of baseFrenchVocab || []) {
      if (w?.id && !deleted.has(w.id)) {
        const entry = {
          ...w,
          language: 'fr',
          deckSourceId: w.deckSourceId || 'builtin:fr-core',
          deckSourceLabel: w.deckSourceLabel || 'Französisch · Abitur- & Kernwortschatz (french-vocab.json)',
          deckSourceKind: w.deckSourceKind || 'builtin',
        };
        map.set(w.id, entry);
        if (w.word) seenFrWords.add(String(w.word).toLowerCase());
      }
    }
    for (const fc of FRENCH_ABITUR_SEED_CARDS || []) {
      const term = fc.target_expression || fc.word || '';
      if (!term || deleted.has(fc.id) || seenFrWords.has(term.toLowerCase())) continue;
      seenFrWords.add(term.toLowerCase());
      map.set(fc.id, {
        id: fc.id,
        language: 'fr',
        word: term,
        ipa: '',
        pos: 'Konnektor',
        level: 'C1',
        translation: fc.meaning_de || fc.translation || '',
        synonyms: fc.french_synonyms || [],
        example: fc.reference_sentence || '',
        exampleDe: '',
        mnemonic: fc.grammar_trigger ? `Grammatik: ${fc.grammar_trigger}` : '',
        category: fc.abitur_topic || 'Abitur',
        deckSourceId: 'builtin:fr-core',
        deckSourceLabel: 'Französisch · Abitur- & Kernwortschatz (french-vocab.json)',
        deckSourceKind: 'builtin',
      });
    }
  }

  for (const w of baseExtraPackVocab || []) {
    if (!w?.id || deleted.has(w.id)) continue;
    const lang = normalizeLangCode(w.language || 'en');
    if (activeSet.has(lang)) {
      map.set(w.id, {
        ...w,
        language: lang,
        deckSourceId: w.deckSourceId || `pack:${lang}-core`,
        deckSourceKind: w.deckSourceKind || 'pack',
      });
    }
  }

  for (const cw of state.customWords || []) {
    if (!cw?.id || deleted.has(cw.id)) continue;
    const lang = normalizeLangCode(cw.language || 'en');
    if (activeSet.has(lang)) {
      map.set(cw.id, { ...cw, language: lang });
    }
  }

  const out = [];
  for (const w of map.values()) {
    const ov = overrides[w.id];
    const merged = ov ? { ...w, ...ov, id: w.id } : { ...w };
    merged.language = normalizeLangCode(merged.language || 'en');
    if (!merged.folderId && merged.language !== 'en') {
      const langFolderId = `f-lang-${merged.language}`;
      if (folders.some((f) => f.id === langFolderId)) {
        merged.folderId = langFolderId;
      }
    }
    merged.folderId = resolveWordFolderId(merged, folders);
    out.push(merged);
  }
  if (includeDisabled) return out;
  return filterVocabByEnabledSources(out, state.settings?.disabledDeckSources || []);
}

function getFrenchVocab() {
  return getAllVocab().filter((w) => w.language === 'fr');
}

function getVocabById(id) {
  const inActive = getAllVocab().find((w) => w.id === id);
  if (inActive) return inActive;
  const cw = (state.customWords || []).find((w) => w?.id === id);
  if (!cw) return null;
  const ov = state.wordOverrides?.[id];
  const merged = ov ? { ...cw, ...ov, id: cw.id } : { ...cw };
  merged.language = normalizeLangCode(merged.language || 'en');
  return merged;
}

function speakLanguageText(text, langTag = 'en-GB', rate = 0.95, scope = 'vocab') {
  const clean = String(text || '').trim();
  if (!clean) return;
  const safeRate = Math.max(0.65, Math.min(1.4, Number(rate) || 0.95));
  const targetLang = langTag || (state.settings?.speechLang === 'en-US' ? 'en-US' : 'en-GB');
  const forceStandard = state.settings?.ttsRouting?.[scope] === 'standard';

  const hasCloudTtsKey = Boolean(
    hasGeminiAccess(state.settings) ||
      state.settings?.googleTtsApiKey?.trim() ||
      state.settings?.elevenlabsApiKey?.trim() ||
      state.settings?.openaiApiKey?.trim()
  );

  // 1. Unified Cloud + Gemini 3.8 Fenrir TTS Engine (skipped if user selected Standard-Stimme for this scope)
  if (!forceStandard && hasCloudTtsKey && state.settings?.simulateFailure !== 'all_offline') {
    speakSegmentWithCascade(clean, {
      lang: targetLang,
      rate: safeRate,
      voiceId: getSelectedVoiceId(),
      lessonId: 'vocab_tts',
      blockId: targetLang,
      settings: state.settings,
      preferCache: true,
    })
      .then((res) => {
        if (res?.provider) {
          ui.lastAudioBadge = res.provider;
          updateRouterStatus(res.provider, res.usedCloud ? 1 : 3, res.trace || []);
          if (!res.usedCloud && res.fallbackReason && !ui._shownCloudTtsFallbackHint) {
            ui._shownCloudTtsFallbackHint = true;
            showToast(`KI-Stimme Fallback (${res.fallbackReason.slice(0, 65)}) — prüfe den Key in den Einstellungen`);
          }
        }
      })
      .catch(() => {});
    return;
  }

  // 2. Native Android High-Quality Neural TTS (with custom rate support!)
  if (typeof window !== 'undefined' && window.AndroidTTS) {
    try {
      if (typeof window.AndroidTTS.speakWithRate === 'function') {
        window.AndroidTTS.speakWithRate(clean, targetLang, safeRate);
        return;
      }
      if (typeof window.AndroidTTS.speak === 'function') {
        window.AndroidTTS.speak(clean, targetLang);
        return;
      }
    } catch {
      // fall through
    }
  }

  // 3. Any Non-English Language or Custom Playback Speed via Browser Web Speech API
  if (!targetLang.toLowerCase().startsWith('en') || Math.abs(safeRate - 0.95) > 0.12) {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(clean);
        u.lang = targetLang;
        u.rate = safeRate;
        const voices = window.speechSynthesis.getVoices() || [];
        const prefix = targetLang.split('-')[0].toLowerCase();
        const best =
          voices.find((v) => v.lang?.toLowerCase().replace('_', '-') === targetLang.toLowerCase()) ||
          voices.find((v) => v.lang?.toLowerCase().startsWith(prefix));
        if (best) u.voice = best;
        window.speechSynthesis.speak(u);
        return;
      } catch {
        // fall through
      }
    }
  }

  // 4. Default multi-stage router
  routeTTS(clean, { ...state.settings, speechLang: targetLang, speechRate: safeRate }).catch(() => {});
}

function getYesterdayKey() {
  return getLogicalYesterdayKey();
}

function bumpStreak(increment = 1, source = 'vocab') {
  const today = getTodayKey();
  const result = recordStreakActivity(state.streak || {}, {
    increment,
    source,
    todayKey: today,
  });
  state.streak = result.streak;

  if (result.justSecuredToday && typeof showToast === 'function') {
    const count = state.streak.count;
    showToast(
      `Heute erledigt ✓ · Streak: ${count} ${count === 1 ? 'Tag' : 'Tage'}`
    );
  }
}

function reconcileStreakWithDailyGoal({ announce = false } = {}) {
  const today = getTodayKey();
  state.streak = reconcileFairStreak(state.streak || {}, today);
  if (announce && state.streak?.streakAwardedDate === today && typeof showToast === 'function') {
    const count = state.streak.count;
    showToast(`Heute erledigt ✓ · Streak: ${count} ${count === 1 ? 'Tag' : 'Tage'}`);
  }
}

function getUnifiedStreakSnapshot() {
  const today = getTodayKey();
  const goal = clampDailyGoal(state.settings?.dailyLimit);
  const reconciled = reconcileFairStreak(state.streak || {}, today);
  const streakDays = Number(reconciled.count || 0);
  const loopStats = typeof dailyLoopController !== 'undefined' ? dailyLoopController.getStats() : null;
  const reviewedToday = reconciled.todayDate === today ? Number(reconciled.reviewedToday || 0) : 0;
  const doneInLoop = Number(loopStats?.doneToday || 0);
  const completedToday =
    reconciled.streakAwardedDate === today || reviewedToday >= STREAK_MIN_ACTIONS_PER_DAY;
  const loopRemaining = Number(loopStats?.remainingToday || 0);
  const deckFallback = Array.isArray(state.dailyDeck?.queue) ? state.dailyDeck.queue.length : 0;
  const remainingCards = loopRemaining > 0 ? loopRemaining : deckFallback;
  const cardsNeededForStreak = completedToday ? 0 : 1;
  return {
    streakDays,
    completedToday,
    remainingCards,
    cardsNeededForStreak,
    reviewedToday,
    dailyGoal: goal,
    doneInLoop,
    bufferDays: reconciled.bufferDays,
    rechargeProgress: reconciled.rechargeProgress,
  };
}

function getWidgetDailyWordsSnapshot() {
  const unified = getUnifiedStreakSnapshot();
  const vocabMap = new Map(getAllVocab().map((w) => [w.id, w]));
  const items = [];
  const seenWords = new Set();

  const pushEntry = (w, done) => {
    if (!w || !w.word) return;
    const key = String(w.word).trim().toLowerCase();
    if (!key || seenWords.has(key)) return;
    seenWords.add(key);
    const eff = getEffectiveLevel(w);
    const prog = state.progress?.[w.id];
    const isTroublemaker = isSevereFsrsTroublemaker(prog);
    const isNew = (prog?.status || 'new') === 'new';
    const isHard = isTroublemaker || (!eff.isSweetSpot && ['B2', 'C1', 'C2'].includes(w.level));
    const tag = isHard ? 'Schwer' : isNew ? 'Neu' : '';
    items.push({
      word: w.word,
      translation: w.translation || '',
      done: Boolean(done),
      level: eff.effectiveLevel,
      upgraded: eff.isCognateUpgrade,
      tag,
      priority: isHard ? 2 : isNew ? 1 : 0,
    });
  };

  // Ausschließlich die heutigen Tagesvokabeln (fällige Wiederholungen + feste Neuwörter-Auswahl)
  const deck = state.dailyDeck;
  if (deck) {
    for (const id of deck.queue || []) {
      pushEntry(vocabMap.get(id), false);
    }
    for (const id of deck.completedIds || []) {
      pushEntry(vocabMap.get(id), true);
    }
  }

  if (items.length === 0 && typeof buildDailyDeckIds === 'function') {
    const ids = buildDailyDeckIds(
      getAllVocab(),
      state.progress,
      state.settings.selectedLevels,
      state.settings.dailyLimit,
      !!state.settings.prioritizeLearning,
      state.settings.dailyFolderId || 'ALL',
      getAllFolders()
    );
    for (const id of ids) {
      pushEntry(vocabMap.get(id), false);
    }
  }

  // Auf dem großen Widget immer die neuen und schweren Vokabeln sichtbar nach vorn sortieren
  const widgetOrdered = [...items].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return (b.priority || 0) - (a.priority || 0);
  });

  const nextOpen = widgetOrdered.find((it) => !it.done) || widgetOrdered[0] || null;
  const progressText = unified.completedToday
    ? `Tagesziel ${unified.reviewedToday}/${unified.dailyGoal} ✓ · ${unified.streakDays}T Serie`
    : `Heute ${unified.reviewedToday}/${unified.dailyGoal} · Noch ${unified.cardsNeededForStreak} · ${unified.streakDays}T`;

  return {
    activeWord: nextOpen ? nextOpen.word : 'Vocabeln V2',
    activeTranslation: nextOpen ? nextOpen.translation : 'Tippe zum Starten',
    progressText,
    words: widgetOrdered.slice(0, 15),
  };
}

function pushUnifiedWidgetPayload() {
  if (typeof window === 'undefined' || !window.AndroidWidget) return false;
  try {
    const unified = getUnifiedStreakSnapshot();
    const todayKey = getTodayKey();
    const appearance = getWidgetAppearance();
    const glassTheme = resolveWidgetThemeFromAppearance(appearance);
    const cards = getAllVocab();
    const payload = buildWidgetPayload(
      cards,
      {
        streak: unified.streakDays,
        today: unified.reviewedToday,
        goal: unified.dailyGoal,
        securedToday: unified.completedToday,
        securedDate: unified.completedToday ? todayKey : '',
      },
      glassTheme,
      { progressById: state.progress || {} }
    );
    return pushWidgetPayloadToAndroid(payload, window);
  } catch {
    return false;
  }
}

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById('app-toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('hidden');
  }, 2400);
}

function updateRouterStatus(badge, stage = 1, trace = []) {
  ui.lastRouterBadge = badge;
  ui.lastRouterStage = stage;
  if (trace && trace.length) {
    ui.lastRouterTrace = trace;
  }
  renderRouterStrip();
}

function renderRouterStrip() {
  const badgeEl = document.getElementById('router-status-badge');
  const dotEl = document.getElementById('router-dot');
  const simEl = document.getElementById('sim-indicator');
  const traceEl = document.getElementById('router-trace-panel');

  if (badgeEl) badgeEl.textContent = ui.lastRouterBadge;
  if (dotEl) dotEl.className = `status-dot ${ui.lastRouterStage > 1 ? 'fallback' : ''}`;
  if (simEl) {
    const sim = state.settings.simulateFailure;
    simEl.classList.toggle('hidden', !sim || sim === 'none');
    simEl.textContent =
      sim === 'all_offline'
        ? 'SIMULATION: OFFLINE'
        : sim === 'stage1_2'
          ? 'SIMULATION: HTTP 503'
          : 'SIMULATION: HTTP 429';
  }
  if (traceEl) {
    traceEl.innerHTML = ui.lastRouterTrace
      .map((line, idx) => `<div>${idx + 1}. ${escapeHtml(line)}</div>`)
      .join('');
  }
}

// ============================================================================
// DAILY DECK MANAGEMENT
// ============================================================================

function syncDeckAfterRemoval(wordId) {
  if (!state.dailyDeck) return;
  const wasActiveCard = state.dailyDeck.queue[0] === wordId;
  const beforeLen = state.dailyDeck.queue.length;
  state.dailyDeck.queue = state.dailyDeck.queue.filter((id) => id !== wordId);
  state.dailyDeck.reQueuedIds = (state.dailyDeck.reQueuedIds || []).filter((id) => id !== wordId);
  if (state.dailyDeck.queue.length !== beforeLen) {
    // Halte totalInitial immer exakt konsistent mit completed + verbleibenden Karten
    state.dailyDeck.totalInitial =
      (state.dailyDeck.completedIds?.length || 0) + state.dailyDeck.queue.length;
  }
  if (wasActiveCard) {
    // Neue nachrückende Karte startet immer wieder auf der Vorderseite (Active Recall)
    ui.isFlipped = false;
    ui.showContextHint = false;
    ui.listeningRevealed = false;
    ui.showPromptDetails = false;
    ui.micTranscript = '';
    ui.micVerdict = null;
    ui.clozeInput = '';
    ui.clozeVerdict = null;
  }
}

function ensureDailyDeck(forceRebuild = false) {
  const vocab = getAllVocab();
  if (vocab.length === 0) return;

  const today = getTodayKey();
  if (!forceRebuild && state.dailyDeck && state.dailyDeck.date === today) {
    const validIds = new Set(vocab.map((w) => w.id));
    state.dailyDeck.queue = state.dailyDeck.queue.filter(
      (id) => validIds.has(id) && state.progress[id]?.status !== 'mastered'
    );
    const inDeck = new Set([
      ...state.dailyDeck.queue,
      ...(state.dailyDeck.completedIds || []),
      ...(state.dailyDeck.reQueuedIds || []),
    ]);
    const todayPlan = planDailyNewWordsForDate({
      dateKey: today,
      candidates: vocab,
      progress: state.progress,
      challengingQuota: state.settings.newChallengingPerDay ?? 5,
      lightQuota: state.settings.newLightPerDay ?? 3,
    });
    for (const entry of todayPlan.all) {
      const id = entry?.vocab?.id;
      if (id && validIds.has(id) && !inDeck.has(id) && (state.progress[id]?.status || 'new') === 'new') {
        state.dailyDeck.queue.push(id);
        inDeck.add(id);
      }
    }
    state.dailyDeck.totalInitial =
      (state.dailyDeck.completedIds?.length || 0) + state.dailyDeck.queue.length;
    persistState();
    return;
  }

  const ids = buildDailyDeckIds(
    vocab,
    state.progress,
    state.settings.selectedLevels,
    state.settings.dailyLimit,
    !!state.settings.prioritizeLearning,
    state.settings.dailyFolderId || 'ALL',
    getAllFolders(),
    state.settings.newChallengingPerDay ?? 5,
    state.settings.newLightPerDay ?? 3
  );

  state.dailyDeck = {
    date: today,
    queue: ids,
    completedIds: [],
    reQueuedIds: [],
    totalInitial: ids.length,
    sessionStats: { again: 0, good: 0, perfect: 0 },
  };
  ui.isFlipped = false;
  ui.showContextHint = false;
  ui.listeningRevealed = false;
  ui.showPromptDetails = false;
  ui.micTranscript = '';
  ui.micVerdict = null;
  ui.clozeInput = '';
  ui.clozeVerdict = null;
  persistState();
  syncTodayNewWordsToLoop(ids);
}

function syncTodayNewWordsToLoop(deckIds = null) {
  if (typeof dailyLoopController === 'undefined' || typeof dailyLoopController.bulkAddToLoop !== 'function') return;
  const ids = Array.isArray(deckIds)
    ? deckIds
    : [...(state.dailyDeck?.queue || []), ...(state.dailyDeck?.completedIds || [])];
  const newOnlyIds = ids.filter((id) => (state.progress?.[id]?.status || 'new') === 'new');
  if (newOnlyIds.length > 0) {
    dailyLoopController.bulkAddToLoop(newOnlyIds, { silent: true, enqueueToday: true });
  }
}

function orderExtraDailyCards(extraCount = 5) {
  const vocab = getAllVocab();
  if (!state.dailyDeck) ensureDailyDeck(false);
  const deck = state.dailyDeck;
  if (!deck) return 0;

  const alreadyUsed = new Set([
    ...(deck.queue || []),
    ...(deck.completedIds || []),
    ...(deck.reQueuedIds || []),
  ]);
  const available = vocab.filter((w) => w?.id && !alreadyUsed.has(w.id) && state.progress?.[w.id]?.status !== 'mastered');
  if (available.length === 0) return 0;

  const pkg = selectSweetSpotDailyPackage({
    candidates: available,
    progress: state.progress,
    dailyGoal: Math.max(1, extraCount),
    challengingQuota: Math.ceil(extraCount * 0.6),
    lightQuota: Math.floor(extraCount * 0.4),
    includeExtra: true,
    todayKey: getTodayKey(),
    shuffleFn: fisherYatesShuffle,
  });
  const addedIds = pkg.ids.slice(0, extraCount);
  if (addedIds.length === 0) return 0;
  deck.queue.push(...addedIds);
  deck.totalInitial = (deck.completedIds?.length || 0) + deck.queue.length;
  persistState();
  return addedIds.length;
}

function inferWordType(vocab) {
  if (!vocab) return 'noun';
  if (vocab.word_type) return vocab.word_type;
  if (vocab.falseFriend) return 'false_friend';
  const pos = String(vocab.pos || '').toLowerCase();
  if (vocab.irregular || pos.includes('irregular')) return 'irregular';
  if (pos.includes('verb')) return 'verb';
  if (pos.includes('phrase') || pos.includes('idiom') || String(vocab.word || '').trim().includes(' ')) {
    return 'phrase';
  }
  return 'noun';
}

function getDeckIdForVocab(vocab) {
  if (vocab?.deck_id) return vocab.deck_id;
  return 'oxford5000';
}

function getFsrsCardFromProgress(prev, vocab) {
  const wordType = inferWordType(vocab);
  const deckId = getDeckIdForVocab(vocab);
  if (prev?.fsrs && prev.fsrs.due) {
    return {
      ...prev.fsrs,
      word_type: prev.fsrs.word_type || wordType,
      deck_id: prev.fsrs.deck_id || deckId,
    };
  }
  return defaultSchedulerService.createCard({
    word_type: wordType,
    deck_id: deckId,
    now: new Date(),
  });
}

function mapUiRatingToFsrs(rating) {
  switch (String(rating || '').toLowerCase()) {
    case 'again':
      return 'Again';
    case 'hard':
      return 'Hard';
    case 'good':
      return 'Good';
    case 'easy':
    case 'perfect':
      return 'Easy';
    default:
      return 'Good';
  }
}

function rateDailyCard(wordId, rating, sourceMode = null) {
  const vocab = getVocabById(wordId);
  const prev = state.progress[wordId] || {
    status: 'new',
    repetitions: 0,
    interval: 0,
    timesSeen: 0,
    reviewLog: [],
    vocabScope: 'passive',
  };
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const mode =
    sourceMode ||
    (state.settings.clozeMode
      ? 'cloze'
      : state.settings.micMode
        ? 'mic'
        : state.settings.reverseDirection
          ? 'de-en'
          : 'card');

  const prevLog = Array.isArray(prev.reviewLog) ? prev.reviewLog : [];
  const wasTempoIgnored = Boolean(ui.cardIgnoreTempo);
  const elapsedSec = clampRetrievalSec(getDailyElapsedSec());
  stopDailyTempoTicker();

  const fsrsRating = mapUiRatingToFsrs(rating);
  const prevFsrsCard = getFsrsCardFromProgress(prev, vocab);
  const durationMs = wasTempoIgnored
    ? 0
    : ui.cardShownAtMs
      ? Math.max(0, Math.min(600000, Math.round(elapsedSec * 1000)))
      : 0;

  const prevScope = prev.vocabScope === 'active' ? 'active' : 'passive';
  const { card: nextFsrsCard, log: fsrsLog } = defaultSchedulerService.reviewCard(
    prevFsrsCard,
    fsrsRating,
    {
      now: nowDate,
      duration_ms: durationMs,
      deck_id: getDeckIdForVocab(vocab),
      vocab_scope: prevScope,
      scopeRetention: getScopeRetentionSettings(),
    }
  );

  let medianSec = calcMedianSec(loadTempoSamples());
  if (!wasTempoIgnored) {
    const tempoRes = recordTempoSample(elapsedSec);
    medianSec = tempoRes.medianSec;
  }

  const transition = evaluatePassiveActiveTransition(prev.vocabScope || 'passive', {
    rating,
    stabilityDays: Number(nextFsrsCard.stability || 0),
    reps: Number(nextFsrsCard.reps || 0),
    intervalDays: Number(nextFsrsCard.scheduled_days || 0),
    elapsedSec,
    medianSec,
    ignored: wasTempoIgnored,
  });

  const promoteByMode =
    (rating === 'good' || rating === 'easy' || rating === 'perfect') &&
    (mode === 'cloze' || mode === 'de-en');
  const nextScope =
    rating === 'again'
      ? transition.nextScope
      : promoteByMode || transition.nextScope === 'active'
        ? 'active'
        : 'passive';

  if (rating === 'again') {
    triggerHaptic('warning');
  } else if (rating === 'hard') {
    triggerHaptic('tap');
  } else {
    triggerHaptic('success');
  }

  if (transition.promoted && vocab) {
    showToast(`„${vocab.word}“ stabil & schnell — automatisch auf Aktiv (DE → Ziel) umgestellt`);
  } else if (transition.demoted && vocab) {
    showToast(`„${vocab.word}“ zurück auf Passiv-Abfrage gestellt`);
  }

  const nextDueAt = nextFsrsCard.due.slice(0, 10);
  const isMastered =
    rating === 'perfect' ||
    (rating === 'easy' && nextFsrsCard.state === 'Review' && nextFsrsCard.scheduled_days >= 21);
  const outcome =
    rating === 'again'
      ? 'fail'
      : rating === 'hard'
        ? 'hard'
        : rating === 'good'
          ? 'ok'
          : 'perfect';

  const isSlowCorrect =
    !wasTempoIgnored &&
    (rating === 'good' || rating === 'easy' || rating === 'perfect') &&
    medianSec > 0 &&
    elapsedSec > medianSec * 1.8;

  state.progress[wordId] = {
    ...prev,
    status: rating === 'again' ? 'learning' : isMastered ? 'mastered' : 'learning',
    repetitions: nextFsrsCard.reps,
    interval: nextFsrsCard.scheduled_days,
    lapses: nextFsrsCard.lapses,
    nextDueAt,
    lastReviewed: nextFsrsCard.last_review || now,
    lastRetrievalSec: wasTempoIgnored ? null : elapsedSec,
    isLastSlowCorrect: isSlowCorrect,
    slowCorrectCount: isSlowCorrect ? (prev.slowCorrectCount || 0) + 1 : prev.slowCorrectCount || 0,
    lastSlowCorrectAt: isSlowCorrect ? now : prev.lastSlowCorrectAt || null,
    timesSeen: (prev.timesSeen || 0) + 1,
    timesAgain: rating === 'again' ? (prev.timesAgain || 0) + 1 : prev.timesAgain || 0,
    vocabScope: nextScope,
    fsrs: nextFsrsCard,
    reviewLog: [
      ...prevLog,
      {
        ...fsrsLog,
        at: now,
        outcome,
        mode,
        elapsedSec: wasTempoIgnored ? null : elapsedSec,
        nextDueAt,
      },
    ].slice(-100),
  };

  const deck = state.dailyDeck;
  if (deck && deck.queue[0] === wordId) {
    const rest = deck.queue.slice(1);
    if (rating === 'again') {
      deck.queue = [...rest, wordId];
      if (!deck.reQueuedIds.includes(wordId)) deck.reQueuedIds.push(wordId);
    } else {
      deck.queue = rest;
      if (!deck.completedIds.includes(wordId)) deck.completedIds.push(wordId);
      deck.reQueuedIds = deck.reQueuedIds.filter((id) => id !== wordId);
    }
    deck.sessionStats[rating] = (deck.sessionStats[rating] || 0) + 1;
  }

  const prevStatus = prev.status || 'new';
  const prevTimesSeen = Number(prev.timesSeen || 0);
  const isFirstLearningContact = prevStatus === 'new' && prevTimesSeen === 0;

  ui.cardShownForId = null;
  ui.cardShownAtMs = 0;
  ui.cardFrozenElapsedSec = null;
  ui.cardIgnoreTempo = false;
  if (isFirstLearningContact && vocab && typeof recordLearnedWordOnCalendar === 'function') {
    recordLearnedWordOnCalendar({
      id: vocab.id,
      word: vocab.word,
      translation: vocab.translation,
      language: normalizeLangCode(vocab.language || 'en'),
      source: 'new_daily',
      dateKey: getTodayKey(),
    });
  }
  appendFsrsReviewLog({
    ...fsrsLog,
    cardId: wordId,
    vocabScope: nextScope,
    source: 'daily',
  }).catch(() => {});
  bumpStreak();
  if (typeof fsrsOptimizerController !== 'undefined') {
    fsrsOptimizerController.notifyReviewRecorded();
  }
  ui.isFlipped = false;
  ui.cardMoreMenuOpen = false;
  ui.showContextHint = false;
  ui.listeningRevealed = false;
  ui.showPromptDetails = false;
  ui.micTranscript = '';
  ui.micVerdict = null;
  ui.clozeInput = '';
  ui.clozeVerdict = null;
  stopAllAudio();
  persistState();
  renderAll();

  if (
    !state.settings.reverseDirection &&
    (state.settings.autoSpeak || state.settings.listeningMode) &&
    state.dailyDeck?.queue?.[0]
  ) {
    const nextVocab = getVocabById(state.dailyDeck.queue[0]);
    if (nextVocab) handleSpeak(nextVocab.word, 'vocab', nextVocab.language);
  }
  if (state.settings.micMode && ui.activeTab === 'daily' && state.dailyDeck?.queue?.[0]) {
    startMicForActiveCard();
  }
}

// ============================================================================
// AI ROUTER ACTIONS (AUDIO, IMAGE, LIVE MNEMONIC & HANDS-FREE MIC)
// ============================================================================

let micRecognition = null;
let micRestartTimer = null;
let micResumeAfterTtsTimer = null;
let ttsSpeakingDepth = 0;

function clearMicTimers() {
  if (micRestartTimer) {
    clearTimeout(micRestartTimer);
    micRestartTimer = null;
  }
  if (micResumeAfterTtsTimer) {
    clearTimeout(micResumeAfterTtsTimer);
    micResumeAfterTtsTimer = null;
  }
}

function stopMicRecognition() {
  clearMicTimers();
  ui.micActive = false;
  if (micRecognition) {
    const rec = micRecognition;
    micRecognition = null;
    try {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      if (typeof rec.abort === 'function') rec.abort();
      else rec.stop();
    } catch {
      // ignore
    }
  }
}

function suspendMicForTts() {
  ttsSpeakingDepth += 1;
  stopMicRecognition();
}

function resumeMicAfterTts() {
  ttsSpeakingDepth = Math.max(0, ttsSpeakingDepth - 1);
  if (ttsSpeakingDepth > 0 || isTtsPlaying()) return;
  if (micResumeAfterTtsTimer) clearTimeout(micResumeAfterTtsTimer);
  micResumeAfterTtsTimer = setTimeout(() => {
    micResumeAfterTtsTimer = null;
    if (
      ttsSpeakingDepth === 0 &&
      !isTtsPlaying() &&
      state.settings.micMode &&
      ui.activeTab === 'daily' &&
      state.dailyDeck?.queue?.[0]
    ) {
      startMicForActiveCard();
    }
  }, 420);
}

// Globaler Hook: sobald IRGENDEIN Modul (Neue Vokabeln, Beispielsatz, Tagesrunde, Popover)
// TTS abspielt, pausiert das Mikrofon sofort und verhindert Stottern / Selbst-Erkennung.
onTtsPlaybackChange((playing) => {
  if (playing) {
    stopMicRecognition();
  } else if (
    ttsSpeakingDepth === 0 &&
    state.settings.micMode &&
    ui.activeTab === 'daily' &&
    state.dailyDeck?.queue?.[0]
  ) {
    if (micResumeAfterTtsTimer) clearTimeout(micResumeAfterTtsTimer);
    micResumeAfterTtsTimer = setTimeout(() => {
      micResumeAfterTtsTimer = null;
      if (
        ttsSpeakingDepth === 0 &&
        !isTtsPlaying() &&
        state.settings.micMode &&
        ui.activeTab === 'daily' &&
        state.dailyDeck?.queue?.[0]
      ) {
        startMicForActiveCard();
      }
    }, 420);
  }
});

function evaluateSpokenExplanation(transcript, vocab) {
  const cleanSpoken = String(transcript || '')
    .toLowerCase()
    .replace(/[^a-zäöüß0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanSpoken) return null;

  // Sprachkommandos nach dem Umdrehen
  if (ui.isFlipped) {
    if (/\b(nochmal|wiederholen|falsch|nein)\b/.test(cleanSpoken)) {
      return { command: 'again' };
    }
    if (/\b(perfekt|abhaken|kann ich|meister|raus)\b/.test(cleanSpoken)) {
      return { command: 'perfect' };
    }
    if (/\b(gut|weiter|ok|okay|ja|passt|nächste)\b/.test(cleanSpoken)) {
      return { command: 'good' };
    }
    return null;
  }

  const isRev = !!state.settings.reverseDirection || !!state.settings.clozeMode;
  if (isRev) {
    const target = vocab.word.toLowerCase();
    const ok =
      cleanSpoken.includes(target) ||
      (target.length >= 5 && cleanSpoken.includes(target.slice(0, -1)));
    return {
      ok,
      message: ok
        ? `Ja! Richtig ausgesprochen: „${transcript}“`
        : `Knapp daneben — gehört: „${transcript}“ (Gesucht: ${vocab.word})`,
    };
  }

  // EN -> DE: Prüfe Schlüsselbegriffe aus der deutschen Übersetzung & Eselsbrücke
  const rawTargets = `${vocab.translation}`
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;/\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !['der', 'die', 'das', 'ein', 'eine', 'sich', 'und', 'oder', 'nicht', 'mit', 'von', 'für', 'zum', 'zur', 'auf'].includes(t));

  const matched = rawTargets.filter((kw) => {
    const stem = kw.length > 5 ? kw.slice(0, Math.max(4, kw.length - 2)) : kw;
    return cleanSpoken.includes(stem);
  });

  const ok = matched.length > 0;
  return {
    ok,
    message: ok
      ? `Ja! Passt („${transcript}“ → Treffer: ${matched[0]}) — sag „Gut“ oder „Perfekt“ für weiter!`
      : `Nein / unklar — gehört: „${transcript}“ (Lösung: ${vocab.translation}) — sag „Nochmal“ oder „Gut“.`,
  };
}

function startMicForActiveCard() {
  if (!state.settings.micMode || ui.activeTab !== 'daily') {
    stopMicRecognition();
    return;
  }
  if (ttsSpeakingDepth > 0 || isTtsPlaying()) {
    stopMicRecognition();
    return;
  }
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    ui.micVerdict = {
      ok: false,
      message:
        'Spracherkennung (SpeechRecognition) wird in diesem Browser nicht unterstützt — Chrome/Edge empfohlen.',
    };
    renderDailyStage();
    return;
  }
  stopMicRecognition();
  const id = state.dailyDeck?.queue?.[0];
  const vocab = id ? getVocabById(id) : null;
  if (!vocab) return;

  const rec = new SpeechRec();
  rec.lang =
    state.settings.reverseDirection || state.settings.clozeMode
      ? resolveSpeechRecLocale(vocab.language || 'en', {
          customLanguages: getCustomLanguages(),
          settings: state.settings,
        })
      : 'de-DE';
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  micRecognition = rec;
  ui.micActive = true;

  rec.onresult = (event) => {
    let finalStr = '';
    let interimStr = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0]?.transcript || '';
      if (event.results[i].isFinal) finalStr += t;
      else interimStr += t;
    }
    const text = (finalStr || interimStr).trim();
    if (!text) return;
    ui.micTranscript = text;
    const liveEl = document.getElementById('mic-live-text');
    if (liveEl) liveEl.textContent = `Gehört: „${text}“`;

    if (finalStr.trim()) {
      const curId = state.dailyDeck?.queue?.[0];
      const curVocab = curId ? getVocabById(curId) : null;
      if (!curVocab) return;
      const evalRes = evaluateSpokenExplanation(finalStr.trim(), curVocab);
      if (evalRes?.command) {
        rateDailyCard(curVocab.id, evalRes.command, 'mic');
        return;
      }
      if (evalRes) {
        ui.micVerdict = evalRes;
        ui.isFlipped = true;
        renderDailyStage();
      }
    }
  };

  rec.onerror = (event) => {
    if (event.error === 'not-allowed') {
      state.settings.micMode = false;
      persistState();
      stopMicRecognition();
      renderDailyControls();
      showToast('Mikrofon-Berechtigung verweigert — oben am Regler wieder einschaltbar');
    }
  };

  rec.onend = () => {
    ui.micActive = false;
    if (
      ttsSpeakingDepth === 0 &&
      !isTtsPlaying() &&
      state.settings.micMode &&
      ui.activeTab === 'daily' &&
      state.dailyDeck?.queue?.[0]
    ) {
      if (micRestartTimer) clearTimeout(micRestartTimer);
      micRestartTimer = setTimeout(() => {
        micRestartTimer = null;
        if (ttsSpeakingDepth === 0 && !isTtsPlaying() && state.settings.micMode && ui.activeTab === 'daily') {
          startMicForActiveCard();
        }
      }, 450);
    }
  };

  try {
    rec.start();
  } catch {
    // ignore double-start
  }
}

async function handleSpeak(text, scope = 'vocab', langHint = null) {
  const forceStandardTts = state.settings?.ttsRouting?.[scope] === 'standard';
  const speechLang = langHint
    ? resolveTtsLocale(langHint, {
        customLanguages: getCustomLanguages(),
        settings: state.settings,
      })
    : state.settings.speechLang;
  suspendMicForTts();
  try {
    const result = await routeTTS(text, { ...state.settings, speechLang, forceStandardTts });
    if (result?.cancelled) return;
    ui.lastAudioBadge = result.badge;
    updateRouterStatus(result.badge, result.stage, result.trace);
    const audioBadge = document.getElementById('card-audio-badge');
    if (audioBadge) audioBadge.textContent = result.badge;
  } finally {
    resumeMicAfterTts();
  }
}

async function handleLoadVisual(vocab, forceNewSeed = false) {
  if (!vocab || ui.imageLoadingFor === vocab.id) return;
  ui.imageLoadingFor = vocab.id;
  renderDailyStage();

  const existing = state.imageCache[vocab.id];
  const seed = forceNewSeed
    ? Math.floor(Math.random() * 999999) + 1
    : existing?.seed || Math.floor(Math.random() * 999999) + 1;

  try {
    const result = await routeImage(vocab, state.settings, { seed });
    state.imageCache[vocab.id] = {
      url: result.url,
      prompt: result.prompt,
      badge: result.badge,
      endpoint: result.endpoint || 'local://fallback',
      model: result.model || result.badge,
      stage: result.stage,
      seed: result.seed,
      updatedAt: Date.now(),
    };
    persistState();
    updateRouterStatus(result.badge, result.stage, result.trace);
  } finally {
    ui.imageLoadingFor = null;
    renderDailyStage();
  }
}

async function handleLiveMnemonic(vocab) {
  const btn = document.getElementById('live-mnemonic-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Lädt…';
  }
  const res = await routeMnemonicExplanation(vocab, state.settings);
  const savedEntry = { text: res.text, badge: res.badge, savedAt: new Date().toISOString() };
  ui.liveMnemonics[vocab.id] = savedEntry;
  if (!state.aiMnemonics) state.aiMnemonics = {};
  state.aiMnemonics[vocab.id] = savedEntry;
  persistState();
  updateRouterStatus(res.badge, res.stage, res.trace);
  renderDailyStage();
}

// ============================================================================
// APPEARANCE & FARB-ANPASSUNG (Hintergrund, Schrift, Kästchen-Füllung, Akzent)
// ============================================================================

const APPEARANCE_PRESETS = {
  light: {
    default_light: { label: 'Standard Hell', bg: '#FAF9F6', surface: '#FFFFFF', fg: '#18181B', accent: '#1E4D7B' },
    warm_paper: { label: 'Warmes Papier', bg: '#F4EFE4', surface: '#FCF9F2', fg: '#26211A', accent: '#7A4B2A' },
    crisp_white: { label: 'Klar Weiß', bg: '#FFFFFF', surface: '#F6F7F9', fg: '#0A0A0C', accent: '#2F75C3' },
  },
  dark: {
    default_dark: { label: 'Standard Dunkel', bg: '#121214', surface: '#1B1B1E', fg: '#F4F3EF', accent: '#6BA3D6' },
    oled_black: { label: 'Tiefschwarz', bg: '#070708', surface: '#141417', fg: '#FFFFFF', accent: '#2F71E3' },
    slate_night: { label: 'Schiefer-Nacht', bg: '#0F172A', surface: '#1E293B', fg: '#F1F5F9', accent: '#38BDF8' },
  },
  eink: {
    eink_paper: { label: 'E-Ink Buchpapier', bg: '#F5F2EA', surface: '#FAF8F2', fg: '#1E1E1C', accent: '#1E1E1C' },
    eink_sepia: { label: 'E-Ink Warm-Sepia', bg: '#EFE8D8', surface: '#F7F2E7', fg: '#241F18', accent: '#3B3226' },
    eink_pure: { label: 'E-Ink Hellgrau', bg: '#F2F2F0', surface: '#FFFFFF', fg: '#141414', accent: '#141414' },
  },
};

const DEFAULT_THEME_PRESET_KEY = {
  light: 'default_light',
  dark: 'default_dark',
  eink: 'eink_paper',
};

function normalizeHexColor(raw, fallback = '#FFFFFF') {
  let s = String(raw || '').trim();
  if (!s) return fallback;
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(s)) {
    return s.toUpperCase();
  }
  return fallback;
}

function getReadableOnAccent(hex) {
  const clean = normalizeHexColor(hex, '#1E4D7B').slice(1);
  const chan = (offset) => {
    const c = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lumBg = 0.2126 * chan(0) + 0.7152 * chan(2) + 0.0722 * chan(4);
  const lumDark = 0.006; // #121214 relative luminance
  const contrastWithDark = (Math.max(lumBg, lumDark) + 0.05) / (Math.min(lumBg, lumDark) + 0.05);
  const contrastWithWhite = (1.0 + 0.05) / (lumBg + 0.05);
  return contrastWithDark >= contrastWithWhite ? '#121214' : '#FFFFFF';
}

function getAppearanceSettings() {
  if (!state.settings.appearance || typeof state.settings.appearance !== 'object') {
    state.settings.appearance = {};
  }
  const ap = state.settings.appearance;
  if (!['default', 'strong'].includes(ap.contrast)) ap.contrast = 'default';
  if (!['editorial', 'serif', 'handwriting', 'sans', 'mono'].includes(ap.font)) ap.font = 'editorial';
  const fs = Number(ap.fontSize);
  ap.fontSize = Number.isFinite(fs) && fs >= 13 && fs <= 22 ? fs : 16;
  if (!ap.themes || typeof ap.themes !== 'object') ap.themes = {};
  for (const tKey of ['light', 'dark', 'eink']) {
    const defPresetKey = DEFAULT_THEME_PRESET_KEY[tKey];
    const defPreset = APPEARANCE_PRESETS[tKey][defPresetKey];
    const cur = ap.themes[tKey] || {};
    ap.themes[tKey] = {
      preset: cur.preset || defPresetKey,
      bg: normalizeHexColor(cur.bg, defPreset.bg),
      fg: normalizeHexColor(cur.fg, defPreset.fg),
      surface: normalizeHexColor(cur.surface, defPreset.surface),
      accent: normalizeHexColor(cur.accent, defPreset.accent),
    };
  }
  return ap;
}

function applyAppearanceTokens(activeTheme) {
  const themeKey = ['light', 'dark', 'eink'].includes(activeTheme) ? activeTheme : 'light';
  const ap = getAppearanceSettings();
  const tCfg = ap.themes[themeKey];
  const strong = ap.contrast === 'strong';
  const root = document.documentElement;
  const st = root.style;

  root.dataset.font = ap.font;
  root.dataset.contrast = strong ? 'strong' : 'default';
  const effectiveFontSize =
    themeKey === 'eink' && ap.fontSize === 16 ? 16.5 : ap.fontSize;
  st.setProperty('--user-font-size', `${effectiveFontSize}px`);

  st.setProperty('--bg-canvas', tCfg.bg);
  st.setProperty('--bg', tCfg.bg);
  st.setProperty('--bg-surface', tCfg.surface);
  st.setProperty('--surface', tCfg.surface);
  st.setProperty('--bg-subtle', `color-mix(in srgb, ${tCfg.surface} 91%, ${tCfg.fg})`);
  st.setProperty('--surface-soft', `color-mix(in srgb, ${tCfg.surface} 91%, ${tCfg.fg})`);
  st.setProperty('--surface-alt', `color-mix(in srgb, ${tCfg.surface} 91%, ${tCfg.fg})`);
  st.setProperty('--glass-pill-bg', `color-mix(in srgb, ${tCfg.surface} 91%, ${tCfg.fg})`);
  st.setProperty('--text-primary', tCfg.fg);
  st.setProperty('--text', tCfg.fg);
  st.setProperty('--text-secondary', `color-mix(in srgb, ${tCfg.fg} ${strong ? 90 : 76}%, ${tCfg.bg})`);
  st.setProperty('--text-muted', `color-mix(in srgb, ${tCfg.fg} ${strong ? 76 : 58}%, ${tCfg.bg})`);
  st.setProperty('--muted', `color-mix(in srgb, ${tCfg.fg} ${strong ? 76 : 58}%, ${tCfg.bg})`);
  const borderMix = strong ? 36 : themeKey === 'eink' ? 28 : 16;
  const borderExpr = `color-mix(in srgb, ${tCfg.fg} ${borderMix}%, ${tCfg.surface})`;
  st.setProperty('--border-hairline', borderExpr);
  st.setProperty('--border', borderExpr);
  st.setProperty('--glass-border', borderExpr);
  st.setProperty('--accent-primary', tCfg.accent);
  st.setProperty('--primary', tCfg.accent);
  st.setProperty('--accent-hover', `color-mix(in srgb, ${tCfg.accent} 82%, #000000)`);
  st.setProperty('--primary-hover', `color-mix(in srgb, ${tCfg.accent} 82%, #000000)`);
  st.setProperty('--accent-soft', `color-mix(in srgb, ${tCfg.accent} 14%, ${tCfg.surface})`);
  st.setProperty('--primary-soft', `color-mix(in srgb, ${tCfg.accent} 14%, ${tCfg.surface})`);
  st.setProperty('--on-accent', getReadableOnAccent(tCfg.accent));
  st.setProperty(
    '--glass-bg',
    themeKey === 'eink' ? tCfg.bg : `color-mix(in srgb, ${tCfg.bg} 93%, transparent)`
  );
}

function syncAppearanceSettingsUi() {
  const activeTheme = ['light', 'dark', 'eink'].includes(state.settings.theme) ? state.settings.theme : 'light';
  const ap = getAppearanceSettings();
  const tCfg = ap.themes[activeTheme];
  const themeNames = { light: 'Hell', dark: 'Dunkel', eink: 'E-Ink' };

  const titleEl = document.getElementById('appearance-active-theme-label');
  if (titleEl) titleEl.textContent = `Farben · ${themeNames[activeTheme]}`;

  document.querySelectorAll('.contrast-seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.contrastChoice === ap.contrast);
  });
  const fontSel = document.getElementById('setting-appearance-font');
  if (fontSel) fontSel.value = ap.font;
  const sizeSel = document.getElementById('setting-appearance-fontsize');
  if (sizeSel) sizeSel.value = String(ap.fontSize);

  const presetSel = document.getElementById('setting-theme-preset');
  if (presetSel) {
    const presets = APPEARANCE_PRESETS[activeTheme];
    presetSel.innerHTML =
      Object.entries(presets)
        .map(([k, v]) => `<option value="${k}">${escapeHtml(v.label)}</option>`)
        .join('') + '<option value="custom">Benutzerdefiniert</option>';
    presetSel.value = presets[tCfg.preset] ? tCfg.preset : 'custom';
  }

  for (const k of ['bg', 'fg', 'surface', 'accent']) {
    const val = normalizeHexColor(tCfg[k], '#FFFFFF');
    const picker = document.getElementById(`color-picker-${k}`);
    const hexInp = document.getElementById(`color-hex-${k}`);
    if (picker) picker.value = val;
    if (hexInp) hexInp.value = val;
  }

  const prevBox = document.getElementById('appearance-live-preview');
  const prevCard = document.getElementById('appearance-preview-card');
  const prevPill = document.getElementById('appearance-preview-pill');
  if (prevBox) prevBox.style.backgroundColor = tCfg.bg;
  if (prevCard) {
    prevCard.style.backgroundColor = tCfg.surface;
    prevCard.style.color = tCfg.fg;
  }
  if (prevPill) {
    prevPill.style.backgroundColor = tCfg.accent;
    prevPill.style.color = getReadableOnAccent(tCfg.accent);
  }

  // Sync Haptics settings UI
  const hapticLevel = normalizeHapticLevel(state.settings.haptics);
  setHapticLevel(hapticLevel);
  const hapticsChk = document.getElementById('setting-haptics-enabled');
  if (hapticsChk) hapticsChk.checked = hapticLevel !== 'off';
  document.querySelectorAll('#haptics-level-group .haptics-seg-btn').forEach((btn) => {
    const isSel = btn.dataset.hapticLevel === hapticLevel;
    btn.classList.toggle('active', isSel);
    btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
  });
}

// ============================================================================
// VOLLBILD-LERNBOX HILFSFUNKTIONEN (Fortschritt & SVGs für alle 3 Lern-Modi)
// ============================================================================

const CARD_EXPAND_SVG = '<svg class="lg-svg sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
const CARD_DOTS_SVG = '<svg class="lg-svg sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>';

let fsFitRaf = null;

function fitFullscreenCard() {
  if (typeof document === 'undefined' || !document.body.classList.contains('learning-fullscreen')) {
    const c = typeof document !== 'undefined' ? document.querySelector('main.container') : null;
    if (c) c.style.removeProperty('--fs-scale');
    return;
  }
  const containerEl = document.querySelector('main.container');
  if (!containerEl) return;
  if (fsFitRaf) cancelAnimationFrame(fsFitRaf);
  fsFitRaf = requestAnimationFrame(() => {
    fsFitRaf = null;
    if (!document.body.classList.contains('learning-fullscreen')) return;
    const steps = [1, 0.93, 0.86, 0.79, 0.72, 0.66];
    for (const s of steps) {
      containerEl.style.setProperty('--fs-scale', String(s));
      if (containerEl.scrollHeight <= containerEl.clientHeight + 2) {
        break;
      }
    }
  });
}

function updateFullscreenTopBar() {
  const titleEl = document.getElementById('fs-mode-title');
  const counterEl = document.getElementById('fs-progress-counter');
  const fillEl = document.getElementById('fs-progress-fill');
  const pctEl = document.getElementById('fs-progress-pct');
  if (!counterEl || !fillEl) return;

  let done = 0;
  let total = 0;
  let modeTitle = 'Neue Vokabeln';
  if (ui.activeTab === 'loop') {
    modeTitle = 'Tagesrunde';
    if (typeof dailyLoopController !== 'undefined' && typeof dailyLoopController.getProgressSummary === 'function') {
      const sum = dailyLoopController.getProgressSummary();
      done = sum.done || 0;
      total = sum.total || 0;
    }
  } else if (ui.activeTab === 'triage') {
    modeTitle = 'Schnell-Sortierung';
    const queue = getTriageQueue();
    const lvlSet = new Set(ui.triageLevels);
    const pool = getAllVocab().filter((w) => lvlSet.has(w.level));
    total = pool.length;
    done = Math.max(0, total - queue.length);
  } else {
    done = state.dailyDeck?.completedIds?.length || 0;
    total = state.dailyDeck?.totalInitial || 0;
  }

  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  if (titleEl) titleEl.textContent = modeTitle;
  counterEl.textContent = `${done} von ${total}`;
  fillEl.style.width = `${pct}%`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  fitFullscreenCard();
}

if (typeof window !== 'undefined') {
  window.__updateFullscreenTopBar = updateFullscreenTopBar;
  window.__fitFullscreenCard = fitFullscreenCard;
  window.addEventListener('resize', () => {
    if (document.body.classList.contains('learning-fullscreen')) fitFullscreenCard();
  });
}

// ============================================================================
// RENDERING: HEADER & STATS
// ============================================================================

function renderHeaderStats() {
  const vocab = getAllVocab();
  let mastered = 0;
  let unseen = 0;
  for (const w of vocab) {
    const st = state.progress[w.id]?.status || 'new';
    if (st === 'mastered') mastered++;
    else if (st === 'new') unseen++;
  }
  const pct = vocab.length ? Math.round((mastered / vocab.length) * 100) : 0;

  document.getElementById('mastery-counter').textContent = `${mastered}/${vocab.length}`;
  document.getElementById('mastery-bar-fill').style.width = `${pct}%`;
  document.getElementById('unseen-pill').textContent = String(unseen);
  document.getElementById('total-pill').textContent = String(vocab.length);
  const loopPill = document.getElementById('loop-pill');
  if (loopPill) {
    const loopRemaining =
      typeof dailyLoopController !== 'undefined' ? Number(dailyLoopController.getStats()?.remainingToday || 0) : 0;
    const dueFallback = Array.isArray(state.dailyDeck?.queue) ? state.dailyDeck.queue.length : 0;
    const dueToday = loopRemaining > 0 ? loopRemaining : dueFallback;
    loopPill.classList.toggle('hidden', dueToday <= 0);
    loopPill.textContent = dueToday > 99 ? '99+' : String(dueToday);
  }
  const unified = getUnifiedStreakSnapshot();
  const streakCount = unified.streakDays;
  const streakChipEl = document.getElementById('streak-chip');
  document.getElementById('streak-count').textContent = `${streakCount} ${streakCount === 1 ? 'Tag' : 'Tage'}`;
  const streakStatusEl = document.getElementById('streak-status-label');
  if (streakStatusEl) {
    streakStatusEl.textContent = unified.completedToday
      ? ', heute erledigt'
      : ', heute noch offen';
  }
  if (streakChipEl) {
    const isStreakActive = ui.rootMode === 'vocab' && ui.activeTab === 'streak';
    streakChipEl.classList.toggle('is-secured', unified.completedToday);
    streakChipEl.classList.toggle('active', isStreakActive);
    streakChipEl.setAttribute('aria-current', isStreakActive ? 'page' : 'false');
    streakChipEl.title = unified.completedToday
      ? `Lernserie: ${streakCount} ${streakCount === 1 ? 'Tag' : 'Tage'}, heute erledigt`
      : `Lernserie: ${streakCount} ${streakCount === 1 ? 'Tag' : 'Tage'}, heute noch offen`;
  }
  if (typeof window !== 'undefined' && window.AndroidWidget && vocab.length > 0) {
    try {
      const todayKey = getTodayKey();
      const widgetSnap = getWidgetDailyWordsSnapshot();
      if (typeof window.AndroidWidget.updateWidget === 'function') {
        window.AndroidWidget.updateWidget(
          widgetSnap.activeWord,
          widgetSnap.activeTranslation,
          widgetSnap.progressText,
          JSON.stringify(widgetSnap.words)
        );
      }
      if (typeof window.AndroidWidget.updateStreakWidget === 'function') {
        window.AndroidWidget.updateStreakWidget(streakCount, unified.completedToday, unified.completedToday ? todayKey : '');
      } else if (typeof window.AndroidWidget.syncStreakState === 'function') {
        window.AndroidWidget.syncStreakState(streakCount, unified.completedToday, unified.remainingCards);
      }
      pushUnifiedWidgetPayload();
    } catch {
      // ignore bridge errors
    }
  }

  syncLanguageAwareChrome();
  const isGrammarRoot = ui.rootMode === 'grammar';
  document.getElementById('root-view-vocab')?.classList.toggle('hidden', isGrammarRoot);
  document.getElementById('root-view-grammar')?.classList.toggle('hidden', !isGrammarRoot);
  document.getElementById('vocab-sidebar-nav')?.classList.toggle('hidden', isGrammarRoot);
  document.getElementById('grammar-sidebar-nav')?.classList.toggle('hidden', !isGrammarRoot);
  const sidebarSectionLabel = document.getElementById('sidebar-section-label');
  if (sidebarSectionLabel) {
    sidebarSectionLabel.textContent = isGrammarRoot ? 'Grammatik' : 'Vokabeln';
  }
  const mobileWorldBtn = document.getElementById('mobile-world-toggle-btn');
  const mobileWorldLbl = document.getElementById('mobile-world-toggle-label');
  if (mobileWorldBtn) mobileWorldBtn.classList.toggle('is-grammar', isGrammarRoot);
  if (mobileWorldLbl) mobileWorldLbl.textContent = isGrammarRoot ? 'Grammatik' : 'Vokabeln';
  rootModeSlider?.setValue(isGrammarRoot ? 'grammar' : 'vocab', {
    emit: false,
    tone: isGrammarRoot ? 'grammar' : 'vocab',
  });
  const activeGrammarSec = ui.grammarSection || 'home';
  grammarBottomSlider?.setValue(activeGrammarSec, { emit: false });
  document.querySelectorAll('#grammar-sidebar-nav .sidebar-nav-item[data-grammar-section]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.grammarSection === activeGrammarSec);
  });

  // Active 5-tab state + sub-navigation mapping
  const mainTab = resolveMainTab(ui.activeTab, ui.dailyEngineMode);
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === mainTab);
  });
  ['daily', 'triage', 'folders', 'manager', 'reader', 'loop', 'podcast', 'abitur', 'feed', 'streak'].forEach((tab) => {
    document.getElementById(`view-${tab}`)?.classList.toggle('hidden', ui.activeTab !== tab);
  });

  const activeSubKey =
    ui.activeTab === 'daily'
      ? ui.dailyEngineMode === 'ash'
        ? 'daily-ash'
        : 'daily-classic'
      : ui.activeTab;

  document.getElementById('subnav-today')?.classList.toggle('hidden', mainTab !== 'today');
  document.getElementById('subnav-learn')?.classList.toggle('hidden', mainTab !== 'learn');
  document.getElementById('subnav-abitur')?.classList.toggle('hidden', mainTab !== 'abitur');
  document.querySelectorAll('.subnav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.subview === activeSubKey);
  });

  // Theme (Hell, Dunkel, E-Ink Papier-Modus + optionale Schreibschrift)
  const activeTheme = ['light', 'dark', 'eink'].includes(state.settings.theme) ? state.settings.theme : 'light';
  const isDark = activeTheme === 'dark';
  const isEink = activeTheme === 'eink';
  document.documentElement.setAttribute('data-theme', activeTheme);
  document.documentElement.classList.toggle('eink-handwriting', isEink && !!state.settings.einkHandwriting);
  applyAppearanceTokens(activeTheme);
  document.querySelectorAll('.theme-choice-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === activeTheme);
  });
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.innerHTML = isDark
      ? '<svg class="lg-svg sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><span>Design: Dunkel</span>'
      : isEink
        ? '<svg class="lg-svg sm" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="14" y2="12"/></svg><span>Design: E-Ink</span>'
        : '<svg class="lg-svg sm" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg><span>Design: Hell</span>';
  }

  renderRouterStrip();
  updateFullscreenTopBar();
}

// ============================================================================
// RENDERING: TAB 1 (DAILY TRAINER)
// ============================================================================

function renderDailyControls() {
  const vocab = getAllVocab();
  const folders = getAllFolders();
  const rootId = getRootFolderId(folders);
  const lvlSet = new Set(state.settings.selectedLevels);
  const folderId = state.settings.dailyFolderId || 'ALL';
  const allowedFolders =
    folderId !== 'ALL' && folderId !== rootId
      ? getDescendantIds(folders, folderId)
      : null;

  const avail = vocab.filter((w) => {
    if (state.progress[w.id]?.status === 'mastered') return false;
    const eff = getEffectiveLevel(w);
    const levelMatch =
      lvlSet.has(w.level) ||
      (w.level === 'C2' && lvlSet.has('C1')) ||
      ((lvlSet.has('B1') || lvlSet.has('A2')) && eff.isCognateUpgrade);
    return levelMatch && (!allowedFolders || allowedFolders.has(w.folderId));
  }).length;

  const folderSuffix =
    folderId !== 'ALL' && folderId !== rootId
      ? ` · ${getFolderPathLabel(folders, folderId)}`
      : '';

  document.getElementById(
    'deck-subtitle'
  ).textContent = `Sweet-Spot-Auswahl (Fällige bis B1 & Kognaten-Upgrades zuerst) · ${avail} offene Vokabeln (${vocab.length} gesamt)${folderSuffix}`;

  const chipsEl = document.getElementById('daily-level-chips');
  chipsEl.innerHTML = CEFR_LEVELS.map((lvl) => {
    const active = state.settings.selectedLevels.includes(lvl);
    return `<button type="button" class="cefr-chip ${active ? 'active' : ''}" data-level="${lvl}">${lvl}</button>`;
  }).join('');

  chipsEl.querySelectorAll('.cefr-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lvl = btn.dataset.level;
      const cur = state.settings.selectedLevels;
      if (cur.includes(lvl)) {
        if (cur.length === 1) return;
        state.settings.selectedLevels = cur.filter((l) => l !== lvl);
      } else {
        state.settings.selectedLevels = CEFR_LEVELS.filter((l) => [...cur, lvl].includes(l));
      }
      ensureDailyDeck(true);
      renderAll();
    });
  });

  // Ordner-Filter-Dropdown synchronisieren (Oxford 5000 kompakt + Unterthemen erst als optionale Gruppe)
  const folderSel = document.getElementById('daily-folder-filter');
  if (folderSel) {
    const { primary, oxfordSubtopics } = partitionFolderOptionsForSelect(folders);
    const primaryHtml = primary
      .map(
        (o) =>
          `<option value="${escapeHtml(o.id)}" ${o.id === folderId ? 'selected' : ''}>${escapeHtml(
            o.displayLabel || o.name
          )}</option>`
      )
      .join('');
    const subHtml =
      oxfordSubtopics.length > 0
        ? `<optgroup label="Oxford 5000 · Unterthemen (optional)">${oxfordSubtopics
            .map(
              (o) =>
                `<option value="${escapeHtml(o.id)}" ${o.id === folderId ? 'selected' : ''}>${escapeHtml(
                  o.indentLabel
                )}</option>`
            )
            .join('')}</optgroup>`
        : '';
    folderSel.innerHTML =
      '<option value="ALL">Alle aktiven Vokabeldateien</option>' + primaryHtml + subHtml;
    folderSel.value = folderId;
  }

  // Globaler Mikrofon-Schieberegler OBEN
  const micWrap = document.getElementById('global-mic-wrap');
  const micChk = document.getElementById('global-mic-toggle');
  const micLbl = document.getElementById('global-mic-label');
  if (micWrap && micChk && micLbl) {
    const on = !!state.settings.micMode;
    micChk.checked = on;
    micWrap.classList.toggle('active', on);
    micLbl.textContent = on ? 'Mikrofon: An' : 'Mikrofon: Aus';
  }

  const dailyGoal = clampDailyGoal(state.settings.dailyLimit);
  document.getElementById('daily-limit-num').value = dailyGoal;
  document.getElementById('daily-limit-slider').value = dailyGoal;
  const prioEl = document.getElementById('daily-prioritize-learning');
  if (prioEl) prioEl.checked = !!state.settings.prioritizeLearning;

  const todayKey = getTodayKey();
  const dueCount = vocab.filter((w) => isCardDueToday(state.progress[w.id], todayKey)).length;
  const dueBtn = document.getElementById('practice-due-btn');
  if (dueBtn) {
    dueBtn.classList.toggle('hidden', dueCount === 0);
    dueBtn.textContent = `Fällige (${dueCount})`;
  }

  const activeVocabCount = vocab.filter((w) => state.progress[w.id]?.vocabScope === 'active').length;
  const activeBtn = document.getElementById('practice-active-btn');
  if (activeBtn) {
    activeBtn.classList.toggle('hidden', activeVocabCount === 0);
    activeBtn.textContent = `Aktiv üben (${activeVocabCount})`;
  }

  const hardCount = vocab.filter(
    (w) => (state.progress[w.id]?.timesAgain || 0) > 0 && state.progress[w.id]?.status !== 'mastered'
  ).length;
  const hardBtn = document.getElementById('practice-hard-btn');
  if (hardBtn) {
    hardBtn.classList.toggle('hidden', hardCount === 0);
    hardBtn.textContent = `Schwierige üben (${hardCount})`;
  }

  const clozeBtn = document.getElementById('quick-cloze-btn');
  if (clozeBtn) {
    const on = !!state.settings.clozeMode;
    clozeBtn.textContent = on ? 'Einsetzen: An' : 'Einsetzen: Aus';
    clozeBtn.classList.toggle('btn-emerald-soft', on);
    clozeBtn.classList.toggle('btn-secondary', !on);
  }

  const dirBtn = document.getElementById('quick-direction-btn');
  if (dirBtn) {
    const rev = !!state.settings.reverseDirection;
    const curId = state.dailyDeck?.queue?.[0];
    const curVocab = curId ? getVocabById(curId) : null;
    const dirMeta = getDirectionLabels(
      curVocab?.language || getPrimaryLearningLang(),
      state.settings.nativeLang || 'de',
      getCustomLanguages()
    );
    dirBtn.textContent = rev
      ? `${dirMeta.nativeShort} → ${dirMeta.targetShort}`
      : `${dirMeta.targetShort} → ${dirMeta.nativeShort}`;
    dirBtn.classList.toggle('btn-emerald-soft', rev);
    dirBtn.classList.toggle('btn-secondary', !rev);
  }

  const listenBtn = document.getElementById('quick-listening-btn');
  if (listenBtn) {
    const on = !!state.settings.listeningMode;
    listenBtn.textContent = on ? 'Hör-Modus: An' : 'Hör-Modus: Aus';
    listenBtn.classList.toggle('btn-emerald-soft', on);
    listenBtn.classList.toggle('btn-secondary', !on);
  }

  const autoImgBtn = document.getElementById('quick-autoimg-btn');
  if (autoImgBtn) {
    const on = !!state.settings.autoLoadImage;
    autoImgBtn.textContent = on ? 'Auto-Bild: An' : 'Auto-Bild: Aus';
    autoImgBtn.classList.toggle('btn-emerald-soft', on);
    autoImgBtn.classList.toggle('btn-secondary', !on);
  }

  renderDailyMissionBar();
}

function renderDailyMissionBar() {
  const bar = document.getElementById('daily-mission-bar');
  if (!bar) return;
  const today = getTodayKey();
  const reviewedToday = state.streak?.todayDate === today ? state.streak.reviewedToday || 0 : 0;
  const target = clampDailyGoal(state.settings.dailyLimit);
  const todayStart = new Date(`${today}T00:00:00`).getTime();
  const triagedToday = (Array.isArray(state.recentTriage) ? state.recentTriage : []).filter(
    (x) => (x.at || 0) >= todayStart
  ).length;

  let abiDoneToday = false;
  let abiDoneCount = 0;
  try {
    const raw = localStorage.getItem('oxford5000_abitur_progress_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      const completed = parsed?.completed || {};
      abiDoneCount = Object.keys(completed).length;
      abiDoneToday = Object.values(completed).some((c) => c?.completedDate === today);
    }
  } catch {
    // ignore
  }

  const vocabDone = reviewedToday >= target;
  const triageDone = triagedToday >= 5;
  const showAbiMission = isAbiturSupported(getActiveLanguages());

  bar.innerHTML = `
    <span class="muted">Tages-Plan:</span>
    <div class="daily-mission-items">
      <button type="button" class="dm-chip ${vocabDone ? 'done' : ''}" data-dm-tab="daily">
        ${vocabDone ? '✓ ' : ''}Vokabeln: ${reviewedToday}/${target}
      </button>
      <button type="button" class="dm-chip ${triageDone ? 'done' : ''}" data-dm-tab="triage">
        ${triageDone ? '✓ ' : ''}Sortierung: ${triagedToday}
      </button>
      ${
        showAbiMission
          ? `<button type="button" class="dm-chip ${abiDoneToday ? 'done' : ''}" data-dm-tab="abitur">
               ${abiDoneToday ? '✓ ' : ''}Abitur: ${abiDoneCount}/15${abiDoneToday ? ' (heute)' : ''}
             </button>`
          : ''
      }
    </div>
  `;

  bar.querySelectorAll('[data-dm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.dmTab;
      if (tab !== ui.activeTab) {
        switchToTab(tab);
      }
    });
  });
}

function renderDailyStage() {
  updateFullscreenTopBar();
  const deck = state.dailyDeck;
  const stage = document.getElementById('daily-stage');
  const progressBox = document.getElementById('round-progress');

  const totalInitial = deck?.totalInitial || 0;
  const completed = deck?.completedIds?.length || 0;
  const remaining = deck?.queue?.length || 0;
  const reQueued = deck?.reQueuedIds?.length || 0;

  progressBox.classList.toggle('hidden', totalInitial === 0);
  if (totalInitial > 0) {
    const pct = Math.min(100, Math.round((completed / totalInitial) * 100));
    document.getElementById(
      'round-progress-label'
    ).textContent = `Heutige Runde: ${completed} / ${totalInitial} abgeschlossen`;
    document.getElementById('round-remaining').textContent = `Noch ${remaining} offen`;
    document.getElementById('round-progress-fill').style.width = `${pct}%`;
    const rqEl = document.getElementById('requeue-pill');
    rqEl.classList.toggle('hidden', reQueued === 0);
    rqEl.textContent = `${reQueued}× Nochmal am Ende`;
  }

  const currentId = deck?.queue?.[0];
  const vocab = currentId ? getVocabById(currentId) : null;

  if (!vocab) {
    if (totalInitial > 0) {
      const s = deck.sessionStats || { again: 0, good: 0, perfect: 0 };
      stage.innerHTML = `
        <div class="card state-card celebration-card">
          <h2>Tagesziel erreicht</h2>
          <p class="muted">${
            totalInitial === 1
              ? 'Deine Vokabel der heutigen Runde wurde erfolgreich durchgearbeitet.'
              : `Alle ${totalInitial} Vokabeln deiner heutigen Runde erfolgreich durchgearbeitet.`
          }</p>
          <div class="triage-stats-grid" style="max-width:420px;margin:1.3rem auto;">
            <div class="stat-box"><strong style="color:var(--rose)">${s.again}</strong><span>Nochmal</span></div>
            <div class="stat-box"><strong style="color:var(--primary)">${s.good}</strong><span>Gut</span></div>
            <div class="stat-box"><strong class="text-emerald">${s.perfect}</strong><span>Gekonnt</span></div>
          </div>
          <div class="btn-row" style="justify-content:center;margin-top:1.1rem;">
            <button type="button" class="btn btn-primary" id="bonus-round-btn">Extra-Karten nachbestellen (+5)</button>
            <button type="button" class="btn btn-secondary" id="goto-triage-btn">Zur Schnell-Sortierung</button>
          </div>
        </div>
      `;
      document.getElementById('bonus-round-btn')?.addEventListener('click', () => {
        const added = orderExtraDailyCards(5);
        if (added > 0) {
          showToast(`${added} Extra-Karten nachbestellt`);
        } else {
          showToast('Keine weiteren offenen Karten verfügbar');
        }
        renderAll();
      });
      document.getElementById('goto-triage-btn')?.addEventListener('click', () => {
        switchToTab('triage');
      });
    } else if (getAllVocab().length === 0) {
      const primCode = getPrimaryLearningLang();
      const primMeta = getLanguageMeta(primCode, { customLanguages: getCustomLanguages(), settings: state.settings });
      const canStarter = hasStarterWordsForLanguage(primCode);
      stage.innerHTML = `
        <div class="card state-card">
          <h2>Noch keine ${escapeHtml(primMeta.nameDe)}-Vokabeln</h2>
          <p class="muted">Lege eigene Wörter in der Wortliste an${canStarter ? ' oder lade zuerst das Starter-Set.' : '.'}</p>
          <div class="btn-row" style="justify-content:center;margin-top:1.1rem;">
            ${
              canStarter
                ? `<button type="button" class="btn btn-primary" id="daily-load-starter-btn">Starter-Set laden (${escapeHtml(primMeta.nameDe)})</button>`
                : ''
            }
            <button type="button" class="btn ${canStarter ? 'btn-secondary' : 'btn-primary'}" id="daily-goto-manager-btn">Zur Wortliste</button>
          </div>
        </div>
      `;
      document.getElementById('daily-load-starter-btn')?.addEventListener('click', () => {
        loadStarterWordsForLanguage(primCode);
      });
      document.getElementById('daily-goto-manager-btn')?.addEventListener('click', () => {
        switchToTab('manager');
      });
    } else {
      stage.innerHTML = `
        <div class="card state-card">
          <div class="state-icon">✓</div>
          <h2>Alle Vokabeln dieser Levels sind gemeistert!</h2>
          <p class="muted">Wähle oben weitere CEFR-Levels aus oder setze gemeisterte Wörter in der Wortliste zurück.</p>
          <div class="btn-row" style="justify-content:center;margin-top:1.1rem;">
            <button type="button" class="btn btn-dark" id="enable-all-lvls-btn">Alle CEFR-Levels (A1–C1) aktivieren</button>
          </div>
        </div>
      `;
      document.getElementById('enable-all-lvls-btn')?.addEventListener('click', () => {
        state.settings.selectedLevels = [...CEFR_LEVELS];
        ensureDailyDeck(true);
        renderAll();
      });
    }
    return;
  }

  const promptPreview = buildVisualPrompt(vocab);
  const cachedImg = vocab.customImageUrl
    ? {
        url: vocab.customImageUrl,
        prompt: vocab.imagePrompt || promptPreview,
        badge: 'Manuelles Bild (100% eigene Kontrolle)',
        endpoint: 'local://manual-user-media',
        model: 'Manueller Upload / URL / SVG',
        stage: 0,
      }
    : state.imageCache[vocab.id];
  const isLoadingImg = ui.imageLoadingFor === vocab.id;
  const liveMnem = ui.liveMnemonics[vocab.id] || state.aiMnemonics?.[vocab.id];
  const personalMnem = state.customMnemonics?.[vocab.id];
  const activeMnemonicText =
    personalMnem || liveMnem?.text || vocab.mnemonic || 'Keine Eselsbrücke hinterlegt.';
  const activeMnemonicBadge = personalMnem
    ? 'Eigene Eselsbrücke'
    : liveMnem?.badge || 'Eselsbrücke via Lokal (data/vocab.json)';
  const isEditingMnem = ui.editingMnemonicFor === vocab.id;

  const inspectorHtml = ui.showPromptDetails
    ? `<div class="ai-inspector-box">
         <div class="ai-inspector-meta">
           <span><strong>Modell:</strong> ${escapeHtml(cachedImg?.model || 'Noch nicht ausgeführt')}</span>
           <span><strong>Endpunkt:</strong> ${escapeHtml(cachedImg?.endpoint || 'On-Demand / Pollinations.ai')}</span>
           <span><strong>Stufe:</strong> ${cachedImg?.stage ?? '—'}</span>
         </div>
         <label style="font-size:0.74rem;font-weight:700;">Transparenter imagePrompt (direkt umschreibbar):</label>
         <textarea id="inspector-prompt-input" rows="2">${escapeHtml(
           vocab.imagePrompt || cachedImg?.prompt || promptPreview
         )}</textarea>
         <div class="btn-row end">
           <button type="button" class="btn btn-secondary btn-sm" id="inspector-save-only-btn">Nur Prompt speichern</button>
           <button type="button" class="btn btn-primary btn-sm" id="inspector-rerun-btn">Speichern &amp; neu generieren</button>
         </div>
       </div>`
    : '';

  let visualBlockHtml = '';
  if (!cachedImg && !isLoadingImg) {
    visualBlockHtml = `
      <div class="visual-frame">
        <div class="visual-cta" style="border:none;border-radius:0;">
          <div>
            <strong style="font-size:0.88rem;display:block;">Visuelle Eselsbrücke</strong>
            <small class="muted">Konkrete Bild-Metapher ohne Text (Manuell oder KI-Fallback)</small>
          </div>
          <div class="btn-row">
            <button type="button" class="link-btn" id="toggle-prompt-btn">
              ${ui.showPromptDetails ? 'KI-Inspektor schließen' : 'KI-Inspektor & Prompt'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="gen-img-btn">
              Bild erstellen
            </button>
          </div>
        </div>
        ${inspectorHtml}
      </div>
    `;
  } else {
    visualBlockHtml = `
      <div class="visual-frame">
        <div class="visual-media-wrap">
          ${
            isLoadingImg
              ? `<div class="visual-loader">
                  <strong>Bild-Metapher wird gezeichnet…</strong>
                  <small class="muted">AI-Router prüft Pollinations → KI-Bild → SVG → Symbol-Szene</small>
                 </div>`
              : `<img src="${escapeHtml(cachedImg.url)}" alt="Visuelle Eselsbrücke für ${escapeHtml(
                  vocab.word
                )}" />
                 <span class="visual-overlay-badge">${escapeHtml(
                   cachedImg.badge || 'Bild via Pollinations'
                 )}</span>`
          }
        </div>
        <div class="visual-toolbar">
          <button type="button" class="link-btn" id="toggle-prompt-btn">
            ${ui.showPromptDetails ? 'KI-Inspektor schließen' : 'KI-Inspektor & Prompt bearbeiten'}
          </button>
          <button type="button" class="btn btn-secondary btn-sm" id="regen-img-btn" ${
            isLoadingImg ? 'disabled' : ''
          }>
            Neues Bild
          </button>
        </div>
        ${inspectorHtml}
      </div>
    `;
  }

  if (ui.cardShownForId !== vocab.id) {
    ui.cardShownForId = vocab.id;
    ui.cardShownAtMs = Date.now();
    ui.cardFrozenElapsedSec = null;
    ui.cardIgnoreTempo = false;
    ui.dailyExtrasOpen = false;
    ui.dailyScaffoldTips = 0;
    ui.dailyScaffoldSyllableUsed = false;
  }
  const prevProg = state.progress[vocab.id];
  const prevFsrsCard = getFsrsCardFromProgress(prevProg, vocab);
  const fsrsPreview = defaultSchedulerService.previewCard(prevFsrsCard, {
    deck_id: getDeckIdForVocab(vocab),
    vocab_scope: prevProg?.vocabScope === 'active' ? 'active' : 'passive',
    scopeRetention: getScopeRetentionSettings(),
  });
  const fmtFsrsInterval = (item) => {
    const mins = Math.round(item.intervalMs / 60000);
    if (mins < 60) return `${Math.max(1, mins)} Min.`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} Std.`;
    const days = Math.max(1, Math.round(item.intervalDays));
    return days === 1 ? 'Morgen wieder' : `In ${days} Tagen`;
  };
  const nextAgainHint = fmtFsrsInterval(fsrsPreview.Again);
  const nextHardHint = fmtFsrsInterval(fsrsPreview.Hard);
  const nextGoodHint = fmtFsrsInterval(fsrsPreview.Good);
  const nextEasyHint = fmtFsrsInterval(fsrsPreview.Easy);
  const isLeechCard = Boolean(prevFsrsCard.leech);
  const leechHintText =
    prevFsrsCard.leech_hint || defaultSchedulerService.config.leech?.hint || '';

  const isReQueuedCard = (deck?.reQueuedIds || []).includes(vocab.id);
  const isActiveScope = prevProg?.vocabScope === 'active';
  const isCloze = !!state.settings.clozeMode;
  const isReverse = !isCloze && (!!state.settings.reverseDirection || isActiveScope);
  const isListeningHidden =
    !isCloze && !isReverse && !!state.settings.listeningMode && !ui.listeningRevealed;
  const dailyMedianSec = calcMedianSec(loadTempoSamples());
  const dailyElapsedSec = getDailyElapsedSec();
  const dailySuggestedRating = ui.isFlipped
    ? suggestFsrsRating(dailyElapsedSec, dailyMedianSec, ui.cardIgnoreTempo)
    : null;
  const frontWordScaleClass = getWordScaleClass(isReverse ? vocab.translation : vocab.word);
  const reviewLog = Array.isArray(prevProg?.reviewLog) ? prevProg.reviewLog : [];
  const recentLogText =
    reviewLog.length > 0
      ? reviewLog
          .slice(-3)
          .reverse()
          .map((r) => `${r.outcome === 'fail' ? '✕' : '✓'} ${formatShortTimestamp(r.at)}`)
          .join(' · ')
      : 'Noch keine Abfrage protokolliert';

  const vocabLang = normalizeLangCode(vocab.language || 'en');
  const vocabMeta = getLanguageMeta(vocabLang, { customLanguages: getCustomLanguages(), settings: state.settings });
  const dirAttr = vocabMeta.dir === 'rtl' ? ' dir="rtl"' : '';
  const dirMeta = getDirectionLabels(vocabLang, state.settings.nativeLang || 'de', getCustomLanguages());
  const vocabIpa = vocab.phonetic || vocab.ipa || vocab.reading || '';
  const speakChipTag =
    vocabLang === 'en' ? (state.settings.speechLang === 'en-GB' ? 'UK' : 'US') : vocabMeta.shortBadge;

  const micBannerHtml = state.settings.micMode
    ? `<div class="mic-live-banner ${ui.micVerdict && !ui.micVerdict.ok ? 'verdict-fail' : ''}">
         <strong id="mic-live-text">${
           ui.micVerdict
             ? escapeHtml(ui.micVerdict.message)
             : ui.micTranscript
               ? `Gehört: „${escapeHtml(ui.micTranscript)}“`
               : isReverse || isCloze
                 ? 'Mikrofon aktiv — sprich das gesuchte Wort laut aus (oben am Regler ausschaltbar)'
                 : 'Mikrofon aktiv — erkläre kurz die deutsche Bedeutung (oben am Regler ausschaltbar)'
         }</strong>
       </div>`
    : '';

  const effLevel = getEffectiveLevel(vocab);
  const isDueReviewCard = prevProg?.status === 'learning' || Number(prevProg?.timesSeen || 0) > 0;

  const enterAnimClass = dailyNextCardEnterAnim && !shouldSkipDailyCardMotion() ? 'is-card-entering' : '';
  dailyNextCardEnterAnim = false;

  const dailyGuardBannerText =
    ui.lastDeckGuardMeta?.gentleReturn?.isGentleReturn && ui.lastDeckGuardMeta?.gentleReturn?.calmHeadline
      ? ui.lastDeckGuardMeta.gentleReturn.calmHeadline
      : ui.lastDeckGuardMeta?.overloadGuard?.throttled && ui.lastDeckGuardMeta?.overloadGuard?.message
        ? ui.lastDeckGuardMeta.overloadGuard.message
        : '';

  const dailyScaffoldStage = resolveScaffoldStage({
    fsrs: prevFsrsCard,
    repetitions: Number(prevProg?.repetitions || 0),
    timesAgain: Number(prevProg?.timesAgain || 0),
  });
  const dailyCueTarget = isReverse || isCloze ? vocab.word : vocab.translation;
  const showAutoDailyScaffold = isReverse || isCloze || ui.dailyScaffoldTips > 0;
  const dailyScaffold = showAutoDailyScaffold
    ? buildLetterScaffold(dailyCueTarget, dailyScaffoldStage, ui.dailyScaffoldTips)
    : buildLetterScaffold(dailyCueTarget, 'free', 0);
  const dailyTipPolicy = evaluateTipRatingPolicy({
    tipsUsed: ui.dailyScaffoldTips,
    syllableUsed: ui.dailyScaffoldSyllableUsed,
    totalLetters: dailyScaffold.totalLetters,
    baseSuggestion: dailySuggestedRating,
  });
  ui.dailyTipRatingPolicy = dailyTipPolicy;
  const dailyEffectiveSuggestion = ui.isFlipped ? dailyTipPolicy.adjustedSuggestion : null;
  const dailyGoodLocked = isOutcomeLockedByTips('good', dailyTipPolicy);
  const dailyEasyLocked = isOutcomeLockedByTips('easy', dailyTipPolicy);
  const dailyScaffoldWordsHtml =
    Array.isArray(dailyScaffold.words) && dailyScaffold.words.length > 0
      ? dailyScaffold.words
          .map((w) => `<span class="dl-scaffold-word">${escapeHtml(w.display)}</span>`)
          .join('')
      : `<span class="dl-scaffold-word">${escapeHtml(dailyScaffold.display)}</span>`;
  const dailyNeedsReanchor = isLeechCard || needsProblemWordReanchor({
    fsrs: prevFsrsCard,
    reanchoredAtLapse: Number(prevProg?.reanchoredAtLapse || 0),
    reanchoredAt: prevProg?.reanchoredAt || null,
  });
  const dailyExampleTeaser = vocab.example
    ? String(vocab.example).replace(/\s+/g, ' ').trim().slice(0, 68)
    : '';

  stage.innerHTML = `
    ${dailyGuardBannerText ? `<div class="qs-guard-banner" role="status">${escapeHtml(dailyGuardBannerText)}</div>` : ''}
    <div class="daily-focus-card-wrap" id="daily-focus-card-wrap">
      <div class="flip-scene ${enterAnimClass}" id="daily-active-scene">
        <div class="swipe-preview-badge" id="swipe-preview-badge" aria-hidden="true"></div>
        <div class="flip-card ${ui.isFlipped ? 'flipped is-flipped-swipeable' : ''}" id="active-flashcard">
        <!-- VORDERSEITE -->
        <div class="flip-face flip-front" id="card-front">
          <div class="face-top daily-clean-head">
            <span class="dl-bento-meta-text">${escapeHtml(dirMeta.targetShort || vocab.language.toUpperCase())} · ${escapeHtml(vocab.level)}${
              isReQueuedCard || isDueReviewCard ? ' · Wiederholung' : ''
            }</span>
            <div class="dl-bento-head-right">
              <span
                class="tempo-live-readout"
                id="daily-tempo-readout"
                title="${escapeHtml(formatTempoDisplay(dailyElapsedSec, dailyMedianSec, ui.cardIgnoreTempo))}"
              >${escapeHtml(
                ui.cardIgnoreTempo
                  ? 'ohne Zeit'
                  : `${Math.min(20, Math.max(0, Number(dailyElapsedSec) || 0)).toFixed(1)}s${dailyElapsedSec >= 20 ? '+' : ''}`
              )}</span>
              <button
                type="button"
                class="dl-more-ghost-btn tempo-ignore-btn ${ui.cardIgnoreTempo ? 'is-ignored' : ''}"
                id="daily-tempo-ignore-btn"
                title="Diese Karte ohne Zeitwertung bewerten"
              >${ui.cardIgnoreTempo ? 'Zeit an' : 'Zeit aus'}</button>
              <button type="button" class="dl-more-ghost-btn card-fs-toggle-btn" id="daily-card-front-fs-btn" title="Vollbild umschalten" aria-label="Vollbild umschalten">
                ${CARD_EXPAND_SVG}
              </button>
            </div>
          </div>

          <div class="word-hero">
            ${
              isCloze
                ? `<div class="cloze-exercise-box">
                     <p class="box-label" style="margin-bottom:0.35rem;">Setze das passende Wort (${escapeHtml(
                       vocab.pos
                     )}) in den Satz ein:</p>
                     <p style="margin:0;font-size:0.98rem;font-weight:700;line-height:1.5;">„${maskTargetWord(
                       vocab.example || `Use the word (${vocab.translation}) here.`,
                       vocab.word
                     )}“</p>
                     <p class="muted" style="margin:0.35rem 0 0;font-size:0.82rem;">Bedeutung: <strong>${escapeHtml(
                       vocab.translation
                     )}</strong></p>
                     <div class="cloze-input-row">
                       <input type="text" id="cloze-answer-input" value="${escapeHtml(
                         ui.clozeInput
                       )}" placeholder="Gesuchtes Wort eintippen..." autocomplete="on" autocorrect="on" spellcheck="true" writingsuggestions="true" />
                       <button type="button" class="btn btn-primary btn-sm" id="cloze-check-btn">✓ Prüfen</button>
                     </div>
                     ${
                       ui.clozeVerdict
                         ? `<div class="cloze-verdict ${ui.clozeVerdict.ok ? 'ok' : 'miss'}">${escapeHtml(
                             ui.clozeVerdict.message
                           )}</div>`
                         : ''
                     }
                   </div>`
                : isReverse
                  ? `<h2 class="word-display reverse-prompt ${frontWordScaleClass}">${escapeHtml(vocab.translation)}</h2>
                     <span class="reverse-pos-pill">${escapeHtml(vocab.pos)}</span>
                     <p class="muted" style="margin:0.45rem 0 0;font-size:0.8rem;">Wie heißt das Wort auf ${escapeHtml(
                       vocabMeta.nameDe
                     )}? Tippe zum Auflösen.</p>`
                  : isListeningHidden
                    ? `<div class="listening-mask">
                         <div class="listening-wave" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg></div>
                         <p class="listening-title">Erst hören, dann aufdecken</p>
                         <small class="muted">Schreibweise ist im Hör-Modus verdeckt<span class="kbd-only"> — drücke <kbd>A</kbd> zum Anhören</span></small>
                       </div>`
                    : `<h2 class="word-display ${frontWordScaleClass}"${dirAttr}>${escapeHtml(vocab.word)}</h2>
                       ${vocabIpa ? `<p class="word-phonetic">${escapeHtml(vocabIpa)}</p>` : ''}`
            }
            <div class="audio-btn-wrap">
              <div class="btn-row" style="justify-content:center;">
                ${
                  isReverse || isCloze
                    ? ''
                    : `<button type="button" class="audio-pill-btn" id="front-speak-btn">
                         <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg> Anhören (${escapeHtml(
                           speakChipTag
                         )})
                       </button>`
                }
                ${
                  isListeningHidden
                    ? `<button type="button" class="audio-pill-btn subtle-hint-btn" id="reveal-word-btn">
                         Schreibweise zeigen
                       </button>`
                    : ''
                }
                ${
                  isCloze
                    ? ''
                    : `<button type="button" class="audio-pill-btn subtle-hint-btn" id="context-hint-btn">
                         ${ui.showContextHint ? 'Kontext ausblenden' : 'Kontext-Hinweis<span class="kbd-only"> (C)</span>'}
                       </button>`
                }
              </div>
              ${
                isReverse || isCloze
                  ? ''
                  : `<span class="mini-provider-badge" id="card-audio-badge">${escapeHtml(
                      ui.lastAudioBadge || 'Audio bereit'
                    )}</span>`
              }
            </div>
            ${
              !isCloze && ui.showContextHint && vocab.example
                ? `<div class="context-cloze-box">„${maskTargetWord(vocab.example, vocab.word)}“</div>`
                : ''
            }
            <div class="dl-scaffold-bar" id="daily-scaffold-bar">
              ${
                dailyScaffold.visible && dailyScaffold.display
                  ? `<div class="dl-scaffold-meta">
                       <span class="dl-scaffold-stage">${escapeHtml(dailyScaffold.stageLabel)}</span>
                       ${
                         dailyScaffold.summaryLabel
                           ? `<span class="dl-scaffold-count">${escapeHtml(dailyScaffold.summaryLabel)}</span>`
                           : ''
                       }
                     </div>
                     <div class="dl-scaffold-pattern" aria-label="Abrufhilfe">${dailyScaffoldWordsHtml}</div>`
                  : ''
              }
              <div class="dl-scaffold-actions">
                <button
                  type="button"
                  class="ui-control dl-scaffold-tip-btn"
                  id="daily-scaffold-tip-btn"
                  ${dailyScaffold.remainingHidden > 0 ? '' : 'disabled'}
                >
                  ${dailyScaffold.remainingHidden <= 0 ? 'Alle Buchstaben sichtbar' : dailyScaffold.visible ? 'Tipp (+1 Buchstabe)' : 'Tipp anzeigen'}${(() => {
                    const tipSc = normalizeTipShortcut(state.settings?.tipShortcutKey);
                    return !tipSc.disabled && tipSc.label
                      ? ` <kbd class="dl-scaffold-kbd">${escapeHtml(tipSc.label)}</kbd>`
                      : '';
                  })()}
                </button>
                ${
                  (isReverse || isCloze) && dailyScaffold.firstSyllable
                    ? `<button type="button" class="ui-control dl-scaffold-tip-btn" id="daily-scaffold-syllable-btn">Erste Silbe hören</button>`
                    : ''
                }
              </div>
            </div>
            ${micBannerHtml}
          </div>

          <div class="flip-hint">
            Karte antippen<span class="kbd-only"> oder <kbd>Leertaste</kbd> drücken</span> zum Umdrehen
          </div>
        </div>

        <!-- RÜCKSEITE: Fokussierte Lern-Inhalte + Dreipunkt-Menü für Zusatzoptionen -->
        <div class="flip-face flip-back" id="card-back">
          <div class="back-scroll-safe">
            <div class="back-header">
              <div>
                <div class="back-word-row">
                  <h2 class="back-word" id="back-word-tap"${dirAttr} title="Antippen für Merkbild">${escapeHtml(
                    vocab.word
                  )}</h2>
                  <button type="button" class="icon-btn" id="back-speak-btn" aria-label="Wort vorlesen"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg></button>
                </div>
                <p class="back-translation">${escapeHtml(vocab.translation)}</p>
                ${renderCrossMiniBadgeHtml(vocab.word, vocabLang)}
              </div>
              <div class="btn-row">
                <span class="badge-level ${escapeHtml(vocab.level)}">${escapeHtml(vocab.level)}</span>
                <span class="badge-pos">${escapeHtml(vocab.pos)}</span>
                <button type="button" class="icon-btn" id="flip-back-btn" title="Umdrehen">↩</button>
                <button type="button" class="icon-btn card-fs-toggle-btn" id="daily-card-back-fs-btn" title="Vollbild-Lernbox" aria-label="Vollbild umschalten">
                  ${CARD_EXPAND_SVG}
                </button>
                <button
                  type="button"
                  class="icon-btn card-more-menu-btn ${ui.cardMoreMenuOpen ? 'is-active' : ''}"
                  id="card-more-menu-btn"
                  aria-label="Weitere Karten-Optionen"
                  aria-expanded="${ui.cardMoreMenuOpen || isEditingMnem || ui.showPromptDetails ? 'true' : 'false'}"
                  title="Weitere Optionen (Bearbeiten, Merkbild, Verlauf)"
                >
                  ${CARD_DOTS_SVG}
                </button>
              </div>
            </div>

            ${micBannerHtml}

            <div class="back-essential-grid">
              <div class="back-col-primary">
                <div class="dl-extras-section ${ui.dailyExtrasOpen ? 'is-open' : ''}" id="daily-extras-section">
                  <button
                    type="button"
                    class="dl-extras-toggle-btn"
                    id="daily-extras-toggle-btn"
                    aria-expanded="${ui.dailyExtrasOpen ? 'true' : 'false'}"
                  >
                    <span class="dl-extras-toggle-text">
                      <span class="dl-extras-toggle-title">${
                        ui.dailyExtrasOpen
                          ? 'Beispielsatz &amp; Synonyme einfahren'
                          : 'Beispielsatz &amp; Synonyme ausfahren'
                      }</span>
                      ${
                        !ui.dailyExtrasOpen && dailyExampleTeaser
                          ? `<span class="dl-extras-teaser">„${escapeHtml(dailyExampleTeaser)}${
                              vocab.example && vocab.example.length > 68 ? '…' : ''
                            }“</span>`
                          : ''
                      }
                    </span>
                    <span class="dl-extras-toggle-meta">
                      <kbd class="dl-extras-kbd" aria-hidden="true">B</kbd>
                      <span class="dl-extras-chevron" aria-hidden="true">${ui.dailyExtrasOpen ? '▴' : '▾'}</span>
                    </span>
                  </button>
                  <div class="dl-extras-body" id="daily-extras-body">
                    ${(() => {
                      const allPool = getAllVocab();
                      const synData = getWordSynonymsList(vocab, allPool);
                      const wordsHtml = synData.words.length
                        ? synData.words
                            .map(
                              (sw) =>
                                `<button type="button" class="syn-word-chip" data-speak-synonym="${escapeHtml(sw)}" title="Anhören">${escapeHtml(sw)}</button>`
                            )
                            .join(', ')
                        : '<span class="muted">über KI-Erklärung laden</span>';
                      const showPanel = ui.showSynAiFor === vocab.id;
                      const isLoading = ui.synAiLoadingFor === vocab.id;
                      const aiExp = synData.cachedAi?.explanation || '';
                      return `
                        <div class="syn-split-row">
                          <div class="syn-split-left">
                            <div class="syn-label">Synonyme:</div>
                            <div class="syn-words-list">${wordsHtml}</div>
                          </div>
                          <button type="button" class="syn-wannwas-btn ${showPanel ? 'is-active' : ''}" id="card-wannwas-btn" ${isLoading ? 'disabled' : ''}>
                            <span class="syn-wannwas-title"><svg class="lg-svg sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg><span>${isLoading ? 'Lädt…' : 'Wann was? (KI-Erklärung)'}</span></span>
                            <small>Flash-Modell</small>
                          </button>
                        </div>
                        ${
                          showPanel && aiExp
                            ? `<div class="syn-ai-result">${escapeHtml(aiExp).replace(/\n/g, '<br/>')}</div>`
                            : ''
                        }
                      `;
                    })()}

                    <div class="example-box">
                      <div>
                        <p class="box-label">Beispielsatz <span class="muted" style="font-weight:400;text-transform:none;">(Wort antippen zum Übersetzen)</span></p>
                        <p class="example-text"${dirAttr}>„${renderClickableExampleHtml(vocab.example, vocab.word, vocabLang)}“</p>
                      </div>
                      <button type="button" class="icon-btn" id="example-speak-btn" title="Beispielsatz vorlesen" aria-label="Beispielsatz vorlesen"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg></button>
                    </div>
                  </div>
                </div>
              </div>

              <div class="back-col-secondary">
                <div class="mnemonic-box">
                  <div class="mnemonic-top">
                    <span class="box-label" style="margin:0;">Eselsbrücke (Merkhilfe)</span>
                  </div>
                  <p class="mnemonic-text">${escapeHtml(activeMnemonicText)}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Dreipunkt-Überlaufmenü: Sekundäre Werkzeuge & Details -->
          <div class="card-more-popover ${
            ui.cardMoreMenuOpen || isEditingMnem || ui.showPromptDetails ? '' : 'hidden'
          }" id="card-more-menu-popover" role="dialog" aria-label="Weitere Karten-Optionen">
            <div class="card-more-popover-head">
              <strong>Optionen &amp; Details</strong>
              <button type="button" class="icon-btn" id="card-more-menu-close" aria-label="Menü schließen">✕</button>
            </div>
            <div class="btn-row" style="flex-wrap:wrap;gap:6px;">
              <button
                type="button"
                class="btn btn-sm ${isActiveScope ? 'btn-emerald-soft' : 'btn-secondary'}"
                id="toggle-active-scope-btn"
                title="Zwischen Aktiv-Wortschatz (aktiv anwenden/einsetzen) und Passiv-Wortschatz umschalten"
              >
                ${isActiveScope ? 'Aktiv-Wort' : 'Passiv → Aktiv'}
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="card-edit-word-btn" title="Alle Felder dieser Vokabel manuell oder mit KI bearbeiten">
                Bearbeiten
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="edit-mnemonic-btn">Eigene Eselsbrücke</button>
              <button type="button" class="btn btn-secondary btn-sm" id="live-mnemonic-btn">KI-Eselsbrücke</button>
            </div>
            ${
              isEditingMnem
                ? `<div class="mnemonic-editor">
                     <textarea id="personal-mnemonic-input" rows="2" placeholder="Deine eigene Merkhilfe für ${escapeHtml(
                       vocab.word
                     )}...">${escapeHtml(personalMnem || vocab.mnemonic || '')}</textarea>
                     <div class="btn-row end" style="margin-top:0.4rem;">
                       ${
                         personalMnem
                           ? '<button type="button" class="btn btn-secondary btn-sm" id="reset-mnemonic-btn">Standard</button>'
                           : ''
                       }
                       <button type="button" class="btn btn-secondary btn-sm" id="cancel-mnemonic-btn">Abbrechen</button>
                       <button type="button" class="btn btn-dark btn-sm" id="save-mnemonic-btn">Speichern</button>
                     </div>
                   </div>`
                : ''
            }
            <div class="review-log-strip">
              <span><strong>Verlauf (${reviewLog.length}×):</strong> ${escapeHtml(recentLogText)}</span>
              <span>${
                prevProg?.nextDueAt
                  ? `Nächste FSRS-6 Abfrage: <strong>${escapeHtml(formatGermanDate(prevProg.nextDueAt))}</strong>`
                  : 'Neu im Spaced Repetition'
              }</span>
              <span class="mini-provider-badge">${escapeHtml(activeMnemonicBadge)}</span>
            </div>
            <div class="visual-section">${visualBlockHtml}</div>
          </div>
        </div>
      </div>
    </div>

      ${
        dailyNeedsReanchor
          ? `<div class="dl-reanchor-row">
               <span class="dl-reanchor-note">Dieses Wort stolpert oft (${prevFsrsCard.lapses}×) — neuer Kontext hilft beim Verankern.</span>
               <button type="button" class="dl-reanchor-btn" id="daily-reanchor-btn">Neu verankern</button>
             </div>`
          : isLeechCard
            ? `<div class="leech-warning-banner">${escapeHtml(leechHintText)} (Fehlversuche: ${prevFsrsCard.lapses} · Max. Intervall 3 Tage)</div>`
            : ''
      }
    </div>

    <!-- Docked Bottom Action Bar (1:1 Editorial Bento: Solid Black Flip -> 4 Attached FSRS-6 Cards) -->
    <div class="dl-dock-footer daily-dock-footer ${ui.isFlipped ? 'is-revealed' : 'is-front'}" id="daily-dock-footer">
      <button type="button" class="dl-dock-flip-btn" id="daily-dock-flip-btn">
        <span>Lösung aufdecken</span>
        <kbd class="dl-dock-kbd">Space</kbd>
      </button>
      <!-- Spaced Repetition Buttons (FSRS-6) -->
      ${
        ui.isFlipped && dailyTipPolicy.capNotice
          ? `<div class="dl-tip-cap-note" id="daily-tip-cap-note">${escapeHtml(dailyTipPolicy.capNotice)}</div>`
          : ''
      }
      <div class="srs-bar dl-rate-row dl-dock-rate-row ${ui.isFlipped ? '' : 'locked'}">
        <button type="button" class="srs-btn dl-rate-btn dl-rate-again again" id="rate-again" ${ui.isFlipped ? '' : 'disabled'}>
          <span class="dl-rate-head"><span class="dl-rate-arrow" aria-hidden="true">↓</span><strong class="dl-rate-name">Nochmal</strong></span>
          <small class="dl-rate-interval">${nextAgainHint}</small>
        </button>
        <button type="button" class="srs-btn dl-rate-btn dl-rate-hard hard ${dailyEffectiveSuggestion === 'hard' ? 'is-tempo-suggested' : ''}" id="rate-hard" ${ui.isFlipped ? '' : 'disabled'}>
          <span class="dl-rate-head"><span class="dl-rate-arrow" aria-hidden="true">←</span><strong class="dl-rate-name">Schwer</strong></span>
          <small class="dl-rate-interval">${nextHardHint}</small>
        </button>
        <button type="button" class="srs-btn dl-rate-btn dl-rate-good good ${dailyEffectiveSuggestion === 'good' ? 'is-tempo-suggested' : ''} ${ui.isFlipped && dailyGoodLocked ? 'is-tip-locked' : ''}" id="rate-good" ${!ui.isFlipped || dailyGoodLocked ? 'disabled aria-disabled="true"' : ''}>
          <span class="dl-rate-head"><span class="dl-rate-arrow" aria-hidden="true">→</span><strong class="dl-rate-name">Gut</strong></span>
          <small class="dl-rate-interval">${ui.isFlipped && dailyGoodLocked ? 'Gesperrt' : nextGoodHint}</small>
        </button>
        <button type="button" class="srs-btn dl-rate-btn dl-rate-easy perfect ${dailyEffectiveSuggestion === 'easy' ? 'is-tempo-suggested' : ''} ${ui.isFlipped && dailyEasyLocked ? 'is-tip-locked' : ''}" id="rate-perfect" ${
          !ui.isFlipped || dailyEasyLocked ? 'disabled aria-disabled="true"' : ''
        }>
          <span class="dl-rate-head"><span class="dl-rate-arrow" aria-hidden="true">↑</span><strong class="dl-rate-name">Einfach</strong></span>
          <small class="dl-rate-interval">${ui.isFlipped && dailyEasyLocked ? 'Gesperrt' : nextEasyHint}</small>
        </button>
      </div>
    </div>
  `;

  // Live retrieval timer for classic daily stage
  stopDailyTempoTicker();
  if (!ui.isFlipped && !ui.cardIgnoreTempo) {
    dailyTempoTickerId = setInterval(() => {
      const readoutEl = document.getElementById('daily-tempo-readout');
      if (!readoutEl) {
        stopDailyTempoTicker();
        return;
      }
      const sec = Math.min(20, Math.max(0, Number(getDailyElapsedSec()) || 0));
      readoutEl.textContent = ui.cardIgnoreTempo ? 'ohne Zeit' : `${sec.toFixed(1)}s${sec >= 20 ? '+' : ''}`;
      readoutEl.title = formatTempoDisplay(sec, dailyMedianSec, ui.cardIgnoreTempo);
    }, 120);
  }

  document.getElementById('daily-tempo-ignore-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.cardIgnoreTempo = !ui.cardIgnoreTempo;
    renderDailyStage();
  });

  // Event Bindings
  const flipCardAction = () => {
    if (!ui.isFlipped) {
      ui.cardFrozenElapsedSec = getDailyElapsedSec();
      stopDailyTempoTicker();
    }
    triggerHaptic('tap');
    ui.isFlipped = !ui.isFlipped;
    if (!ui.isFlipped) ui.cardMoreMenuOpen = false;
    renderDailyStage();
    window.__fitVocabFocusStage?.();
    if (ui.isFlipped && state.settings.autoLoadImage && !state.imageCache[vocab.id]) {
      handleLoadVisual(vocab, false);
    }
  };

  document.getElementById('daily-dock-flip-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    flipCardAction();
  });
  document.getElementById('card-front')?.addEventListener('click', (e) => {
    if (e.target.closest('button, input, textarea')) return;
    flipCardAction();
  });
  document.getElementById('flip-back-btn')?.addEventListener('click', flipCardAction);
  document.getElementById('daily-card-front-fs-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    (window.__toggleVocabFocusMode || window.__toggleLearningFullscreen)?.();
  });
  document.getElementById('daily-card-back-fs-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    (window.__toggleVocabFocusMode || window.__toggleLearningFullscreen)?.();
  });
  document.getElementById('card-more-menu-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.cardMoreMenuOpen = !ui.cardMoreMenuOpen;
    renderDailyStage();
  });
  document.getElementById('card-more-menu-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.cardMoreMenuOpen = false;
    ui.editingMnemonicFor = null;
    ui.showPromptDetails = false;
    renderDailyStage();
  });
  updateFullscreenTopBar();

  stage.querySelectorAll('.wortast-node[data-speak-synonym], .syn-word-chip[data-speak-synonym]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleSpeak(btn.dataset.speakSynonym, 'vocab', vocab.language);
    });
  });

  document.getElementById('card-wannwas-btn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (ui.synAiLoadingFor === vocab.id) return;
    if (ui.showSynAiFor === vocab.id) {
      ui.showSynAiFor = null;
      renderDailyStage();
      return;
    }
    const synData = getWordSynonymsList(vocab, getAllVocab());
    ui.showSynAiFor = vocab.id;
    if (synData.cachedAi?.explanation) {
      renderDailyStage();
      return;
    }
    ui.synAiLoadingFor = vocab.id;
    renderDailyStage();
    try {
      await explainSynonymNuancesWithAi(vocab, synData.words, state.settings);
    } finally {
      ui.synAiLoadingFor = null;
      renderDailyStage();
    }
  });

  // Satz-Einsetz-Übung (Cloze) prüfen
  const runClozeCheck = () => {
    const inp = document.getElementById('cloze-answer-input');
    const typed = (inp?.value || '').trim();
    ui.clozeInput = typed;
    if (!typed) return;
    const normTyped = typed.toLowerCase();
    const normTarget = vocab.word.toLowerCase();
    const stem = normTarget.length > 4 && normTarget.endsWith('e') ? normTarget.slice(0, -1) : normTarget;
    const ok =
      normTyped === normTarget ||
      (normTyped.startsWith(stem) && normTyped.length <= normTarget.length + 4);
    ui.clozeVerdict = {
      ok,
      message: ok
        ? `Perfekt eingesetzt („${typed}“) — als Aktiv-Wortschatz vermerkt.`
        : `Gesucht war „${vocab.word}“ — Karte wurde umgedreht zum Vergleichen.`,
    };
    if (ok) {
      const p = state.progress[vocab.id] || {
        status: 'learning',
        repetitions: 0,
        interval: 0,
        easeFactor: 2.5,
        timesSeen: 0,
        reviewLog: [],
      };
      state.progress[vocab.id] = { ...p, vocabScope: 'active' };
      persistState();
    }
    ui.isFlipped = true;
    renderDailyStage();
  };
  document.getElementById('cloze-check-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    runClozeCheck();
  });
  document.getElementById('cloze-answer-input')?.addEventListener('input', (e) => {
    ui.clozeInput = e.target.value;
  });
  document.getElementById('cloze-answer-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runClozeCheck();
    }
  });

  // Aktiv / Passiv Wortschatz-Schalter direkt auf der Karte
  document.getElementById('toggle-active-scope-btn')?.addEventListener('click', () => {
    const prev = state.progress[vocab.id] || {
      status: 'learning',
      repetitions: 0,
      interval: 0,
      easeFactor: 2.5,
      timesSeen: 0,
      reviewLog: [],
    };
    const nextScope = prev.vocabScope === 'active' ? 'passive' : 'active';
    state.progress[vocab.id] = { ...prev, vocabScope: nextScope };
    persistState();
    renderDailyControls();
    renderDailyStage();
    showToast(
      nextScope === 'active'
        ? `„${vocab.word}“ auf Aktiv-Wortschatz umgestellt!`
        : `„${vocab.word}“ auf Passiv-Wortschatz gesetzt`
    );
  });

  document.getElementById('card-edit-word-btn')?.addEventListener('click', () => {
    openVocabEditor(vocab.id);
  });

  // Transparenter KI-Inspektor: Prompt direkt umschreiben & neu generieren
  const saveInspectorPrompt = (andRegen) => {
    const val = document.getElementById('inspector-prompt-input')?.value?.trim() || '';
    if (!state.wordOverrides) state.wordOverrides = {};
    state.wordOverrides[vocab.id] = {
      ...(state.wordOverrides[vocab.id] || {}),
      imagePrompt: val,
    };
    if (andRegen && state.wordOverrides[vocab.id].customImageUrl) {
      delete state.wordOverrides[vocab.id].customImageUrl;
    }
    persistState();
    const updated = getVocabById(vocab.id);
    if (andRegen && updated) {
      showToast('Neuer imagePrompt gespeichert — Bild wird neu generiert…');
      handleLoadVisual(updated, true);
    } else {
      showToast('imagePrompt gespeichert');
      renderDailyStage();
    }
  };
  document.getElementById('inspector-save-only-btn')?.addEventListener('click', () => {
    saveInspectorPrompt(false);
  });
  document.getElementById('inspector-rerun-btn')?.addEventListener('click', () => {
    saveInspectorPrompt(true);
  });

  document.getElementById('front-speak-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    handleSpeak(vocab.word, 'vocab', vocab.language);
  });
  document.getElementById('reveal-word-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.listeningRevealed = true;
    renderDailyStage();
  });
  document.getElementById('context-hint-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.showContextHint = !ui.showContextHint;
    renderDailyStage();
  });
  document.getElementById('daily-scaffold-tip-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.dailyScaffoldTips += 1;
    renderDailyStage();
  });
  document.getElementById('daily-scaffold-syllable-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.dailyScaffoldSyllableUsed = true;
    const sc = buildLetterScaffold(vocab.word, dailyScaffoldStage, ui.dailyScaffoldTips);
    handleSpeak(sc.firstSyllable || vocab.word.slice(0, 3), 'vocab', vocab.language);
  });
  document.getElementById('daily-extras-toggle-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    ui.dailyExtrasOpen = !ui.dailyExtrasOpen;
    renderDailyStage();
    window.__fitVocabFocusStage?.();
  });
  document.getElementById('daily-reanchor-btn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const btn = e.currentTarget;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Erstelle neuen Satz…';
    }
    let nextExample = '';
    try {
      const completed = await requestVocabAiCompletion({
        word: vocab.word,
        translation: vocab.translation,
        language: vocab.language || 'en',
      });
      if (completed?.example) nextExample = String(completed.example).trim();
    } catch {
      // Offline fallback below
    }
    if (!nextExample) {
      nextExample = buildOfflineReanchorSentence(vocab);
    }
    if (!state.wordOverrides) state.wordOverrides = {};
    state.wordOverrides[vocab.id] = {
      ...(state.wordOverrides[vocab.id] || {}),
      example: nextExample,
    };
    const p = state.progress[vocab.id] || {
      status: 'learning',
      repetitions: 0,
      interval: 0,
      easeFactor: 2.5,
      timesSeen: 0,
      reviewLog: [],
    };
    const curLapses = Number(p.fsrs?.lapses ?? prevFsrsCard?.lapses ?? 0);
    state.progress[vocab.id] = {
      ...p,
      reanchoredAtLapse: curLapses,
      reanchoredAt: new Date().toISOString(),
      fsrs: p.fsrs ? { ...p.fsrs, leech: false } : p.fsrs,
    };
    ui.dailyExtrasOpen = true;
    persistState();
    renderDailyStage();
    showToast('Problemwort mit neuem Beispielsatz verankert');
  });
  document.getElementById('back-speak-btn')?.addEventListener('click', () => handleSpeak(vocab.word, 'vocab', vocab.language));
  document
    .getElementById('example-speak-btn')
    ?.addEventListener('click', () => handleSpeak(vocab.example, 'examples', vocab.language));

  document.getElementById('back-word-tap')?.addEventListener('click', () => {
    if (!state.imageCache[vocab.id]) handleLoadVisual(vocab, false);
  });
  document
    .getElementById('gen-img-btn')
    ?.addEventListener('click', () => handleLoadVisual(vocab, false));
  document
    .getElementById('regen-img-btn')
    ?.addEventListener('click', () => handleLoadVisual(vocab, true));
  document.getElementById('toggle-prompt-btn')?.addEventListener('click', () => {
    ui.showPromptDetails = !ui.showPromptDetails;
    renderDailyStage();
  });
  document
    .getElementById('live-mnemonic-btn')
    ?.addEventListener('click', () => handleLiveMnemonic(vocab));
  document.getElementById('edit-mnemonic-btn')?.addEventListener('click', () => {
    ui.editingMnemonicFor = ui.editingMnemonicFor === vocab.id ? null : vocab.id;
    renderDailyStage();
    document.getElementById('personal-mnemonic-input')?.focus();
  });
  document.getElementById('cancel-mnemonic-btn')?.addEventListener('click', () => {
    ui.editingMnemonicFor = null;
    renderDailyStage();
  });
  document.getElementById('save-mnemonic-btn')?.addEventListener('click', () => {
    const val = document.getElementById('personal-mnemonic-input')?.value?.trim() || '';
    if (!state.customMnemonics) state.customMnemonics = {};
    if (val) {
      state.customMnemonics[vocab.id] = val;
      showToast('Eigene Eselsbrücke gespeichert');
    } else {
      delete state.customMnemonics[vocab.id];
    }
    ui.editingMnemonicFor = null;
    persistState();
    renderDailyStage();
  });
  document.getElementById('reset-mnemonic-btn')?.addEventListener('click', () => {
    if (state.customMnemonics) delete state.customMnemonics[vocab.id];
    ui.editingMnemonicFor = null;
    persistState();
    renderDailyStage();
    showToast('↩ Standard-Eselsbrücke wiederhergestellt');
  });

  document.getElementById('rate-again')?.addEventListener('click', () => animateAndRateDailyCard(vocab.id, 'again'));
  document.getElementById('rate-hard')?.addEventListener('click', () => animateAndRateDailyCard(vocab.id, 'hard'));
  document.getElementById('rate-good')?.addEventListener('click', () => animateAndRateDailyCard(vocab.id, 'good'));
  document
    .getElementById('rate-perfect')
    ?.addEventListener('click', () => animateAndRateDailyCard(vocab.id, 'perfect'));

  installExampleWordPopover(stage, {
    getAllVocab,
    getSettings: () => state.settings,
    onSpeak: (w, l) => handleSpeak(w, 'vocab', l || vocab.language),
    onAddWord: ({ word, translation, language, example }) => {
      const lang = normalizeLangCode(language || vocab.language || 'en');
      const newWord = {
        id: `custom-${lang}-${Date.now()}`,
        language: lang,
        word,
        phonetic: '',
        pos: 'word',
        level: 'B2',
        translation,
        example: example || '',
        mnemonic: '',
        imagePrompt: '',
      };
      state.customWords.push(newWord);
      persistState();
      refreshCrossIndex();
      dailyLoopController.addCustomWordToLoop?.({ word, translation, language: lang, example });
    },
    showToast,
  });

  if (ui.isFlipped) {
    const cardEl = document.getElementById('active-flashcard');
    const badgeEl = document.getElementById('swipe-preview-badge');
    if (cardEl && badgeEl) {
      let startX = 0;
      let startY = 0;
      let activePointerId = null;
      let dragging = false;
      const THRESHOLD = 68;
      const META = {
        again: '↓ Nochmal',
        hard: '← Schwer',
        good: '→ Gut',
        perfect: '↑ Einfach',
      };
      const detectDir = (dx, dy) => {
        if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return null;
        if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'good' : 'hard';
        return dy < 0 ? 'perfect' : 'again';
      };
      const resetSwipe = () => {
        activePointerId = null;
        dragging = false;
        cardEl.classList.remove('is-swiping');
        cardEl.classList.add('is-swipe-snapback');
        cardEl.style.transform = '';
        badgeEl.classList.remove('is-visible');
        badgeEl.removeAttribute('data-rating');
      };
      cardEl.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target.closest('button, input, textarea, select, a, label, .wortast-node, .ex-tok-word, .ex-word-popover')) return;
        activePointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        dragging = false;
        cardEl.classList.remove('is-swipe-snapback');
      });
      cardEl.addEventListener('pointermove', (e) => {
        if (activePointerId !== e.pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) > 10) {
          dragging = true;
          cardEl.classList.add('is-swiping');
          try {
            cardEl.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }
        if (!dragging) return;
        const clampDx = Math.max(-140, Math.min(140, dx));
        const clampDy = Math.max(-140, Math.min(140, dy));
        cardEl.style.transform = `rotateY(180deg) translate3d(${-clampDx * 0.45}px, ${clampDy * 0.45}px, 0)`;
        const dir = detectDir(dx, dy);
        if (dir) {
          badgeEl.dataset.rating = dir;
          badgeEl.textContent = META[dir];
          badgeEl.classList.add('is-visible');
        } else {
          badgeEl.classList.remove('is-visible');
        }
      });
      const finishSwipe = (e) => {
        if (activePointerId !== e.pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const dir = dragging && dist >= THRESHOLD ? detectDir(dx, dy) : null;
        resetSwipe();
        if (dir) {
          rateDailyCard(vocab.id, dir);
        }
      };
      cardEl.addEventListener('pointerup', finishSwipe);
      cardEl.addEventListener('pointercancel', resetSwipe);
    }
  }
  hydrateCrossTranslations(stage, { settings: state.settings });
}

// ============================================================================
// RENDERING: TAB 2 (SCHNELL-CHECK / TRIAGE)
// ============================================================================

function getTriageQueue() {
  const lvlSet = new Set(ui.triageLevels);
  const folders = getAllFolders();
  const rootId = getRootFolderId(folders);
  const folderId = ui.triageFolderId || 'ALL';
  const allowedFolders =
    folderId !== 'ALL' && folderId !== rootId
      ? getDescendantIds(folders, folderId)
      : null;

  return getAllVocab().filter((w) => {
    if (!lvlSet.has(w.level)) return false;
    if (allowedFolders && !allowedFolders.has(w.folderId)) return false;
    const st = state.progress[w.id]?.status || 'new';
    if (st === 'mastered') return false;
    if (!ui.triageIncludeLearning && st === 'learning') return false;
    return true;
  });
}

function executeTriageDecision(decision) {
  const queue = getTriageQueue();
  const word = queue[0];
  if (!word || ui.triageBusy) return;

  ui.triageBusy = true;
  const cardEl = document.getElementById('triage-active-card');
  if (cardEl) {
    cardEl.classList.add(decision === 'mastered' ? 'fly-right' : 'fly-left');
  }

  const prevEntry = state.progress[word.id] ? { ...state.progress[word.id] } : null;

  setTimeout(() => {
    const now = new Date().toISOString();
    const prevLog = Array.isArray(prevEntry?.reviewLog) ? prevEntry.reviewLog : [];
    const nextDueAt = decision === 'mastered' ? addDaysToToday(30) : getTodayKey();
    state.progress[word.id] = {
      ...(prevEntry || {
        repetitions: 0,
        interval: 0,
        easeFactor: 2.5,
        timesSeen: 0,
        vocabScope: 'passive',
      }),
      status: decision,
      lastReviewed: now,
      nextDueAt,
      timesSeen: (prevEntry?.timesSeen || 0) + 1,
      reviewLog: [
        ...prevLog,
        { at: now, outcome: decision === 'mastered' ? 'perfect' : 'fail', mode: 'triage', nextDueAt },
      ].slice(-15),
    };

    if (decision === 'mastered') {
      syncDeckAfterRemoval(word.id);
    }

    ui.triageHistory.push({ wordId: word.id, prevEntry, decision });
    if (!Array.isArray(state.recentTriage)) state.recentTriage = [];
    state.recentTriage = [
      { wordId: word.id, prevEntry, decision, at: Date.now() },
      ...state.recentTriage.filter((item) => item.wordId !== word.id),
    ].slice(0, 12);
    ui.triagePeek = false;
    ui.triageBusy = false;
    bumpStreak();
    persistState();
    renderAll();
  }, 220);
}

function restoreTriagedWord(wordId) {
  const recent = Array.isArray(state.recentTriage) ? state.recentTriage : [];
  const recIdx = recent.findIndex((item) => item.wordId === wordId);
  const histIdx = ui.triageHistory.findLastIndex
    ? ui.triageHistory.findLastIndex((h) => h.wordId === wordId)
    : ui.triageHistory.map((h) => h.wordId).lastIndexOf(wordId);
  const prevEntry =
    (histIdx >= 0 ? ui.triageHistory[histIdx].prevEntry : null) ??
    (recIdx >= 0 ? recent[recIdx].prevEntry : null);

  if (!prevEntry) {
    delete state.progress[wordId];
  } else {
    state.progress[wordId] = prevEntry;
  }
  if (recIdx >= 0) state.recentTriage.splice(recIdx, 1);
  if (histIdx >= 0) ui.triageHistory.splice(histIdx, 1);

  const w = getVocabById(wordId);
  persistState();
  ensureDailyDeck(false);
  renderAll();
  showToast(`↩ „${w?.word || wordId}“ wieder zurückgeholt`);
}

function undoTriage() {
  if (ui.triageBusy) return;
  if (ui.triageHistory.length > 0) {
    const last = ui.triageHistory[ui.triageHistory.length - 1];
    restoreTriagedWord(last.wordId);
    return;
  }
  if (Array.isArray(state.recentTriage) && state.recentTriage.length > 0) {
    restoreTriagedWord(state.recentTriage[0].wordId);
  }
}

function renderTriageRecentBox() {
  const box = document.getElementById('triage-recent-box');
  if (!box) return;
  const recent = (Array.isArray(state.recentTriage) ? state.recentTriage : []).filter((item) =>
    Boolean(getVocabById(item.wordId))
  );
  if (recent.length === 0) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="triage-recent-head">
      <div>
        <strong style="font-size:0.9rem;">Zuletzt sortiert (${recent.length})</strong>
        <small class="muted" style="display:block;">Versehentlich abgelegt? Mit einem Klick wieder zurückholen.</small>
      </div>
      <button type="button" class="link-btn" id="triage-open-mastered-btn">
        Alle Gekonnten in der Wortliste →
      </button>
    </div>
    <div class="triage-recent-list">
      ${recent
        .map((item) => {
          const w = getVocabById(item.wordId);
          const isMastered = item.decision === 'mastered';
          return `
            <div class="triage-recent-row">
              <div class="triage-recent-meta">
                <span class="badge-level ${escapeHtml(w.level)}">${escapeHtml(w.level)}</span>
                <strong>${escapeHtml(w.word)}</strong>
                <span class="muted">— ${escapeHtml(w.translation)}</span>
                <span class="status-pill ${isMastered ? 'mastered' : 'learning'}">${
            isMastered ? '✓ Gekonnt' : 'Noch lernen'
          }</span>
              </div>
              <button type="button" class="btn btn-secondary btn-sm triage-restore-btn" data-id="${escapeHtml(
                w.id
              )}">
                Zurückholen
              </button>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  box.querySelectorAll('.triage-restore-btn').forEach((btn) => {
    btn.addEventListener('click', () => restoreTriagedWord(btn.dataset.id));
  });
  box.querySelector('#triage-open-mastered-btn')?.addEventListener('click', () => {
    ui.activeTab = 'manager';
    ui.managerStatus = 'mastered';
    ui.managerLevel = 'ALL';
    ui.managerPos = 'ALL';
    ui.managerQuery = '';
    document.getElementById('manager-search').value = '';
    document.getElementById('manager-level-select').value = 'ALL';
    document.getElementById('manager-pos-select').value = 'ALL';
    renderAll();
  });
}

function renderTriage() {
  const chipsEl = document.getElementById('triage-level-chips');
  chipsEl.innerHTML = CEFR_LEVELS.map((lvl) => {
    const active = ui.triageLevels.includes(lvl);
    return `<button type="button" class="cefr-chip ${active ? 'active' : ''}" data-level="${lvl}">${lvl}</button>`;
  }).join('');

  chipsEl.querySelectorAll('.cefr-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lvl = btn.dataset.level;
      if (ui.triageLevels.includes(lvl)) {
        if (ui.triageLevels.length === 1) return;
        ui.triageLevels = ui.triageLevels.filter((l) => l !== lvl);
      } else {
        ui.triageLevels = CEFR_LEVELS.filter((l) => [...ui.triageLevels, lvl].includes(l));
      }
      renderTriage();
    });
  });

  document.getElementById('triage-include-learning').checked = ui.triageIncludeLearning;
  const triageFolderSel = document.getElementById('triage-folder-filter');
  if (triageFolderSel) {
    const curF = ui.triageFolderId || 'ALL';
    const { primary, oxfordSubtopics } = partitionFolderOptionsForSelect(getAllFolders());
    const primaryHtml = primary
      .map(
        (o) =>
          `<option value="${escapeHtml(o.id)}" ${o.id === curF ? 'selected' : ''}>${escapeHtml(
            o.displayLabel || o.name
          )}</option>`
      )
      .join('');
    const subHtml =
      oxfordSubtopics.length > 0
        ? `<optgroup label="Oxford 5000 · Unterthemen (optional)">${oxfordSubtopics
            .map(
              (o) =>
                `<option value="${escapeHtml(o.id)}" ${o.id === curF ? 'selected' : ''}>${escapeHtml(
                  o.indentLabel
                )}</option>`
            )
            .join('')}</optgroup>`
        : '';
    triageFolderSel.innerHTML =
      '<option value="ALL">Alle aktiven Vokabeldateien</option>' + primaryHtml + subHtml;
    triageFolderSel.value = curF;
  }
  const hasUndoable =
    ui.triageHistory.length > 0 || (Array.isArray(state.recentTriage) && state.recentTriage.length > 0);
  document.getElementById('triage-undo-btn').classList.toggle('hidden', !hasUndoable);
  renderTriageRecentBox();

  const queue = getTriageQueue();
  const lvlSet = new Set(ui.triageLevels);
  const poolInLevels = getAllVocab().filter((w) => lvlSet.has(w.level));
  const sortedInLevels = poolInLevels.length - queue.length;
  const triagePct = poolInLevels.length
    ? Math.round((sortedInLevels / poolInLevels.length) * 100)
    : 0;
  const tpLabel = document.getElementById('triage-progress-label');
  const tpRatio = document.getElementById('triage-progress-ratio');
  const tpFill = document.getElementById('triage-progress-fill');
  if (tpLabel) tpLabel.textContent = `Sortiert: ${triagePct}%`;
  if (tpRatio) tpRatio.textContent = `${sortedInLevels} / ${poolInLevels.length} sortiert`;
  if (tpFill) tpFill.style.width = `${triagePct}%`;

  const learnedCount = ui.triageHistory.filter((h) => h.decision === 'learning').length;
  const masteredCount = ui.triageHistory.filter((h) => h.decision === 'mastered').length;

  document.getElementById('triage-stat-learning').textContent = String(learnedCount);
  const openStatEl = document.getElementById('triage-stat-open');
  if (openStatEl) {
    const unseenSpan = document.getElementById('unseen-pill');
    if (unseenSpan) unseenSpan.textContent = String(queue.length);
    else openStatEl.textContent = String(queue.length);
  }
  document.getElementById('triage-stat-mastered').textContent = String(masteredCount);

  const stage = document.getElementById('triage-stage');
  const current = queue[0];
  const next = queue[1];

  if (!current) {
    updateFullscreenTopBar();
    stage.innerHTML = `
      <div class="card state-card">
        <h2>Alles aussortiert</h2>
        <p class="muted">Keine weiteren ungesichteten Wörter in den gewählten CEFR-Levels.</p>
        <div class="btn-row" style="justify-content:center;margin-top:1.1rem;">
          <button type="button" class="btn btn-primary" id="triage-to-daily-btn">Zum Tagesdeck →</button>
        </div>
      </div>
    `;
    document.getElementById('triage-to-daily-btn')?.addEventListener('click', () => {
      ensureDailyDeck(false);
      switchToTab('daily-classic');
    });
    return;
  }

  const curLang = normalizeLangCode(current.language || 'en');
  const curMeta = getLanguageMeta(curLang, { customLanguages: getCustomLanguages(), settings: state.settings });
  const curDirAttr = curMeta.dir === 'rtl' ? ' dir="rtl"' : '';
  const curIpa = current.phonetic || current.ipa || current.reading || '';

  stage.innerHTML = `
    <div class="triage-stack">
      ${next ? '<div class="triage-under-card" aria-hidden="true"></div>' : ''}
      <div class="triage-card" id="triage-active-card">
        <span class="stamp stamp-right hidden" id="stamp-right">Kann ich schon!</span>
        <span class="stamp stamp-left hidden" id="stamp-left">Noch lernen</span>

        <div class="face-top">
          <div class="btn-row">
            <span class="badge-level ${escapeHtml(current.level)}">${escapeHtml(current.level)}</span>
            <span class="badge-pos">${escapeHtml(current.pos)}</span>
            <span class="badge-pos">${escapeHtml(curMeta.shortBadge)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="icon-btn" id="triage-speak-btn" aria-label="Vorlesen">
              <svg class="lg-svg sm" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
            </button>
            <button type="button" class="icon-btn card-fs-toggle-btn" id="triage-card-fs-btn" title="Vollbild-Lernbox" aria-label="Vollbild umschalten">
              ${CARD_EXPAND_SVG}
            </button>
          </div>
        </div>

        <div class="word-hero" style="margin:1.2rem 0;">
          <h2 class="word-display flashcard-word"${curDirAttr}>${escapeHtml(current.word)}</h2>
          ${curIpa ? `<p class="word-phonetic phonetic">${escapeHtml(curIpa)}</p>` : ''}
          <div class="peek-box">
            ${
              ui.triagePeek
                ? `<div class="peek-reveal">
                     <strong>${escapeHtml(current.translation)}</strong>
                     <div>${renderCrossMiniBadgeHtml(current.word, curLang, { compact: true })}</div>
                     <small class="muted">„${escapeHtml(current.example)}“</small>
                   </div>`
                : `<button type="button" class="btn btn-secondary btn-sm" id="triage-peek-btn">Kurz spicken<span class="kbd-only"> (Leertaste)</span></button>`
            }
          </div>
        </div>

        <div class="triage-swipe-hints">
          <span class="triage-hint-left">← Nach links: Lernen<span class="kbd-only"> (Pfeil links)</span></span>
          <span class="triage-hint-right">Nach rechts: Gekonnt →<span class="kbd-only"> (Pfeil rechts)</span></span>
        </div>
      </div>
    </div>

    <div class="triage-buttons">
      <button type="button" class="triage-action learn" id="triage-btn-learn">
        <div>
          <strong>Noch lernen</strong>
          <small>Ins tägliche Deck aufnehmen</small>
        </div>
        <kbd>←</kbd>
      </button>
      <button type="button" class="triage-action known" id="triage-btn-known">
        <div>
          <strong>Kann ich schon</strong>
          <small>Als gekonnt ablegen</small>
        </div>
        <kbd>→</kbd>
      </button>
    </div>
  `;

  updateFullscreenTopBar();

  document
    .getElementById('triage-card-fs-btn')
    ?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.__toggleLearningFullscreen?.();
    });
  document
    .getElementById('triage-speak-btn')
    ?.addEventListener('click', () => handleSpeak(current.word, 'vocab', current.language));
  document.getElementById('triage-peek-btn')?.addEventListener('click', () => {
    ui.triagePeek = true;
    renderTriage();
  });
  document
    .getElementById('triage-btn-learn')
    ?.addEventListener('click', () => executeTriageDecision('learning'));
  document
    .getElementById('triage-btn-known')
    ?.addEventListener('click', () => executeTriageDecision('mastered'));

  // Pointer Swipe Gesten
  const cardEl = document.getElementById('triage-active-card');
  const stampR = document.getElementById('stamp-right');
  const stampL = document.getElementById('stamp-left');
  let startX = null;
  let deltaX = 0;

  cardEl?.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    startX = e.clientX;
    cardEl.setPointerCapture(e.pointerId);
  });
  cardEl?.addEventListener('pointermove', (e) => {
    if (startX === null) return;
    deltaX = e.clientX - startX;
    const rot = Math.max(-12, Math.min(12, deltaX * 0.05));
    cardEl.style.transform = `translateX(${deltaX}px) rotate(${rot}deg)`;
    stampR?.classList.toggle('hidden', deltaX <= 45);
    stampL?.classList.toggle('hidden', deltaX >= -45);
  });
  const endDrag = () => {
    if (startX === null) return;
    startX = null;
    if (deltaX > 95) {
      executeTriageDecision('mastered');
    } else if (deltaX < -95) {
      executeTriageDecision('learning');
    } else {
      cardEl.style.transition = 'transform 0.22s ease';
      cardEl.style.transform = '';
      stampR?.classList.add('hidden');
      stampL?.classList.add('hidden');
      setTimeout(() => {
        if (cardEl) cardEl.style.transition = '';
      }, 220);
    }
    deltaX = 0;
  };
  cardEl?.addEventListener('pointerup', endDrag);
  cardEl?.addEventListener('pointercancel', endDrag);
  hydrateCrossTranslations(stage, { settings: state.settings });
}

// ============================================================================
// RENDERING: TAB 3 (WORTLISTE & VERWALTUNG)
// ============================================================================

const MGR_SVG = {
  audio: '<svg class="lg-svg xs" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
  loop: '<svg class="lg-svg xs" viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  check: '<svg class="lg-svg xs" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
  more: '<svg class="lg-svg xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
};

function renderManager() {
  const activeLangs = getActiveLanguages();
  const customLangs = getCustomLanguages();
  const combinedAll = getAllVocab();

  const wordsByLang = new Map();
  for (const code of activeLangs) wordsByLang.set(code, []);
  for (const w of combinedAll) {
    const code = normalizeLangCode(w.language || 'en');
    if (!wordsByLang.has(code)) wordsByLang.set(code, []);
    wordsByLang.get(code).push(w);
  }

  const isLegacyEnFrPair =
    activeLangs.length === 2 && activeLangs.includes('en') && activeLangs.includes('fr');
  if (isLegacyEnFrPair) {
    if (!['split', 'en', 'fr'].includes(ui.managerLangMode)) ui.managerLangMode = 'split';
  } else if (activeLangs.length >= 2) {
    if (ui.managerLangMode === 'split' || (ui.managerLangMode !== 'all' && !activeLangs.includes(ui.managerLangMode))) {
      ui.managerLangMode = 'all';
    }
  } else {
    ui.managerLangMode = activeLangs[0] || 'en';
  }
  const langMode = ui.managerLangMode;

  const activePool =
    langMode === 'split' || langMode === 'all' ? combinedAll : wordsByLang.get(langMode) || [];

  const counts = { all: activePool.length, new: 0, learning: 0, mastered: 0, hard: 0, active: 0, loop: 0 };
  const byLevel = Object.fromEntries(CEFR_LEVELS.map((l) => [l, { total: 0, mastered: 0 }]));

  for (const w of activePool) {
    const entry = state.progress[w.id];
    const st = entry?.status || 'new';
    counts[st] = (counts[st] || 0) + 1;
    if ((entry?.timesAgain || 0) > 0 && st !== 'mastered') counts.hard++;
    if (entry?.vocabScope === 'active') counts.active++;
    if (typeof dailyLoopController !== 'undefined' && dailyLoopController.isOptedIn(w.id)) counts.loop++;
    if (byLevel[w.level]) {
      byLevel[w.level].total++;
      if (st === 'mastered') byLevel[w.level].mastered++;
    }
  }

  const langCountSummary = activeLangs
    .map((code) => {
      const m = getLanguageMeta(code, { customLanguages: customLangs, settings: state.settings });
      const n = (wordsByLang.get(code) || []).length;
      return `${m.shortBadge} ${n.toLocaleString('de-DE')}`;
    })
    .join(' · ');
  document.getElementById('manager-summary').textContent =
    `${langCountSummary} · ${counts.mastered} gekonnt · ${counts.loop} im Loop`;

  // Update Language Column Switcher pills dynamically (compact labels)
  const langBar = document.getElementById('manager-lang-tabs');
  if (langBar) {
    const pills = [];
    if (isLegacyEnFrPair) {
      pills.push({ mode: 'split', label: 'EN + FR' });
    } else if (activeLangs.length >= 2) {
      pills.push({ mode: 'all', label: `Alle (${combinedAll.length.toLocaleString('de-DE')})` });
    }
    for (const code of activeLangs) {
      const m = getLanguageMeta(code, { customLanguages: customLangs, settings: state.settings });
      const n = (wordsByLang.get(code) || []).length;
      pills.push({ mode: code, label: `${m.shortBadge} (${n.toLocaleString('de-DE')})` });
    }
    langBar.innerHTML = pills
      .map(
        (p) =>
          `<button type="button" class="lang-pill ${p.mode === langMode ? 'active' : ''}" data-lang-mode="${escapeHtml(
            p.mode
          )}">${escapeHtml(p.label)}</button>`
      )
      .join('');
    langBar.querySelectorAll('.lang-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.managerLangMode = btn.dataset.langMode;
        ui.managerVisibleCount = 40;
        ui.managerFrVisibleCount = 40;
        ui.managerVisibleByLang = {};
        renderManager();
      });
    });
  }

  const resetBtn = document.getElementById('reset-mastered-btn');
  if (resetBtn) {
    resetBtn.classList.toggle('hidden', counts.mastered === 0);
    const strongEl = resetBtn.querySelector('strong');
    if (strongEl) strongEl.textContent = `Gekonnte zurücksetzen (${counts.mastered})`;
    else resetBtn.textContent = `Gekonnte zurücksetzen (${counts.mastered})`;
  }

  // CEFR Progress Meters (kompakt, linksbündig, gestapelt & ausklappbar)
  const cefrLabelEl = document.getElementById('cefr-disclosure-label');
  if (cefrLabelEl) {
    cefrLabelEl.textContent =
      ui.managerLevel && ui.managerLevel !== 'ALL'
        ? `Niveau: ${ui.managerLevel} (aktiv)`
        : 'Niveaus (A1–C2)';
  }
  const cefrGrid = document.getElementById('cefr-progress-grid');
  const oxIdx = getOxfordIndexSync();
  const loadedOxSet = new Set(getLoadedOxfordLevels());
  cefrGrid.innerHTML = CEFR_LEVELS.map((lvl) => {
    const info = byLevel[lvl];
    const indexTotal = !loadedOxSet.has(lvl) && oxIdx?.levels?.[lvl]?.count ? oxIdx.levels[lvl].count : 0;
    const total = Math.max(info.total, indexTotal);
    const pct = total ? Math.round((info.mastered / total) * 100) : 0;
    const isActive = ui.managerLevel === lvl;
    return `
      <button type="button" class="cefr-meter ${isActive ? 'active' : ''}" data-filter-lvl="${lvl}" title="Nach Level ${lvl} filtern">
        <div class="cefr-meter-top">
          <span class="cefr-lvl-code">${lvl}</span>
          <span class="cefr-lvl-ratio">${info.mastered}/${total}</span>
        </div>
        <div class="cefr-meter-bar"><div class="cefr-meter-fill" style="width:${pct}%"></div></div>
      </button>
    `;
  }).join('');

  cefrGrid.querySelectorAll('[data-filter-lvl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lvl = btn.dataset.filterLvl;
      ui.managerLevel = ui.managerLevel === lvl ? 'ALL' : lvl;
      ui.managerVisibleCount = 25;
      ui.managerFrVisibleCount = 25;
      ui.managerVisibleByLang = {};
      document.getElementById('manager-level-select').value = ui.managerLevel;
      if (ui.managerLevel !== 'ALL') {
        ensureOxfordLevelsLoaded({ levels: [ui.managerLevel] });
      }
      renderManager();
    });
  });

  // Kompakte Kern-Ansichten (Alle / Daily Loop) + aufgeräumtes Paper-Status-Dropdown
  const quickStatuses = [
    { id: 'all', label: 'Alle' },
    { id: 'loop', label: 'Daily Loop' },
  ];
  const segEl = document.getElementById('manager-status-tabs');
  segEl.innerHTML = quickStatuses
    .map(
      (s) =>
        `<button type="button" class="seg-btn ${
          ui.managerStatus === s.id ? 'active' : ''
        }" data-status="${s.id}">${s.label} (${counts[s.id] ?? 0})</button>`
    )
    .join('');

  segEl.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.managerStatus = btn.dataset.status;
      ui.managerVisibleCount = 25;
      ui.managerFrVisibleCount = 25;
      ui.managerVisibleByLang = {};
      renderManager();
    });
  });

  const statusSelectEl = document.getElementById('manager-status-select');
  if (statusSelectEl) {
    const statusOpts = [
      { id: 'all', label: `Alle Stufen (${counts.all ?? 0})` },
      { id: 'new', label: `○ Neu (${counts.new ?? 0})` },
      { id: 'learning', label: `◐ Am Lernen (${counts.learning ?? 0})` },
      { id: 'loop', label: `↻ Daily Loop (${counts.loop ?? 0})` },
      { id: 'active', label: `↻ Aktiv (${counts.active ?? 0})` },
      { id: 'hard', label: `! Schwierig (${counts.hard ?? 0})` },
      { id: 'mastered', label: `✓ Gemeistert (${counts.mastered ?? 0})` },
    ];
    statusSelectEl.innerHTML = statusOpts
      .map(
        (opt) =>
          `<option value="${opt.id}" ${ui.managerStatus === opt.id ? 'selected' : ''}>${escapeHtml(
            opt.label
          )}</option>`
      )
      .join('');
    statusSelectEl.value = ui.managerStatus || 'all';
  }

  const q = ui.managerQuery.trim().toLowerCase();
  const applyFilters = (list) => {
    const out = list.filter((w) => {
      const entry = state.progress[w.id];
      const st = entry?.status || 'new';
      if (ui.managerStatus === 'loop') {
        if (!(typeof dailyLoopController !== 'undefined' && dailyLoopController.isOptedIn(w.id))) return false;
      } else if (ui.managerStatus === 'hard') {
        if (!((entry?.timesAgain || 0) > 0 && st !== 'mastered')) return false;
      } else if (ui.managerStatus === 'active') {
        if (entry?.vocabScope !== 'active') return false;
      } else if (ui.managerStatus !== 'all' && st !== ui.managerStatus) {
        return false;
      }
      if (ui.managerLevel !== 'ALL' && w.level !== ui.managerLevel) return false;
      if (ui.managerPos !== 'ALL' && w.pos !== ui.managerPos) return false;
      if (!q) return true;
      return (
        String(w.word || '').toLowerCase().includes(q) ||
        String(w.translation || '').toLowerCase().includes(q) ||
        String(w.example || '').toLowerCase().includes(q) ||
        String(w.mnemonic || '').toLowerCase().includes(q) ||
        (Array.isArray(w.synonyms) && w.synonyms.some((s) => s.toLowerCase().includes(q))) ||
        String(state.customMnemonics?.[w.id] || '').toLowerCase().includes(q)
      );
    });
    if (ui.managerSort === 'az') {
      out.sort((a, b) => a.word.localeCompare(b.word));
    } else if (ui.managerSort === 'level') {
      out.sort(
        (a, b) =>
          CEFR_LEVELS.indexOf(a.level) - CEFR_LEVELS.indexOf(b.level) ||
          a.word.localeCompare(b.word)
      );
    }
    return out;
  };

  const displayLangCodes =
    langMode === 'split' || langMode === 'all' ? activeLangs : [langMode];
  const filteredByLang = new Map();
  const filteredAll = [];
  for (const code of displayLangCodes) {
    const f = applyFilters(wordsByLang.get(code) || []);
    filteredByLang.set(code, f);
    filteredAll.push(...f);
  }

  const ffBtn = document.getElementById('filter-false-friends-btn');
  if (ffBtn) {
    const activeFf = ui.managerQuery.trim().toLowerCase() === 'falscher freund';
    ffBtn.classList.toggle('btn-primary', activeFf);
    ffBtn.classList.toggle('btn-secondary', !activeFf);
  }

  const hasCustomFilter =
    q.length > 0 ||
    ui.managerStatus !== 'all' ||
    ui.managerLevel !== 'ALL' ||
    ui.managerPos !== 'ALL';
  const trainFilteredBtn = document.getElementById('train-filtered-btn');
  if (trainFilteredBtn) {
    trainFilteredBtn.classList.toggle('hidden', !hasCustomFilter || filteredAll.length === 0);
    trainFilteredBtn.textContent = `Filter üben (${filteredAll.length})`;
  }
  const markActiveBtn = document.getElementById('mark-filtered-active-btn');
  if (markActiveBtn) {
    const notYetActive = filteredAll.filter((w) => state.progress[w.id]?.vocabScope !== 'active').length;
    markActiveBtn.classList.toggle(
      'hidden',
      !hasCustomFilter || filteredAll.length === 0 || ui.managerStatus === 'active' || notYetActive === 0
    );
    markActiveBtn.textContent = `Alle als Aktiv (${notYetActive})`;
  }
  const addLoopBtn = document.getElementById('add-filtered-loop-btn');
  if (addLoopBtn && typeof dailyLoopController !== 'undefined') {
    const notYetLoop = filteredAll.filter((w) => !dailyLoopController.isOptedIn(w.id)).length;
    addLoopBtn.classList.toggle(
      'hidden',
      !hasCustomFilter || filteredAll.length === 0 || ui.managerStatus === 'loop' || notYetLoop === 0
    );
    addLoopBtn.textContent = `Gefilterte in Loop (${Math.min(notYetLoop, 30)})`;
  }
  const clearFiltersBtn = document.getElementById('clear-filters-btn');
  if (clearFiltersBtn) {
    clearFiltersBtn.classList.toggle('hidden', !hasCustomFilter);
  }
  ui.lastFilteredIds = filteredAll.map((w) => w.id);

  const renderCleanRow = (w) => {
    const langCode = normalizeLangCode(w.language || 'en');
    const langMeta = getLanguageMeta(langCode, { customLanguages: customLangs, settings: state.settings });
    const entry = state.progress[w.id];
    const st = entry?.status || 'new';
    const inLoop = typeof dailyLoopController !== 'undefined' && dailyLoopController.isOptedIn(w.id);
    const isExpanded = ui.expandedWordId === w.id;
    const ipaText = w.ipa || w.phonetic || w.reading || '';
    const langTag = resolveTtsLocale(langCode, { customLanguages: customLangs, settings: state.settings });
    const dirAttr = langMeta.dir === 'rtl' ? ' dir="rtl"' : '';
    const mnemonicText = state.customMnemonics?.[w.id] || w.mnemonic || '';
    const synonymsList = Array.isArray(w.synonyms) ? w.synonyms.filter(Boolean) : [];

    const isChatSelected = ui.selectedChatWordId === w.id;
    const isLeechWord = Boolean(entry?.fsrs?.leech || (Number(entry?.fsrs?.lapses) || 0) >= 2);
    const isHardWord = (entry?.timesAgain || 0) > 0 && st !== 'mastered';

    const statusGlyph =
      st === 'mastered'
        ? { ch: '✓', cls: 'is-mastered', title: 'Gemeistert' }
        : isLeechWord || isHardWord
          ? { ch: '!', cls: 'is-hard', title: isLeechWord ? 'Schwierig / Blutegel' : 'Schwierig' }
          : inLoop || entry?.vocabScope === 'active'
            ? { ch: '↻', cls: 'is-active', title: inLoop ? 'Im Daily Loop' : 'Aktiv-Wortschatz' }
            : st === 'learning'
              ? { ch: '◐', cls: 'is-learning', title: 'Am Lernen' }
              : { ch: '○', cls: 'is-new', title: 'Neu' };

    return `
      <article class="clean-word-row vocab-editorial-row ${isExpanded ? 'is-expanded' : ''} ${isChatSelected ? 'is-selected' : ''}" data-word-id="${escapeHtml(w.id)}">
        <div class="clean-word-top">
          <div class="clean-word-main">
            <div class="clean-word-head">
              <span class="vocab-status-glyph ${statusGlyph.cls}" title="${statusGlyph.title}" aria-label="${statusGlyph.title}">${statusGlyph.ch}</span>
              <span class="clean-word-term vocab-word"${dirAttr}>${escapeHtml(w.word)}</span>
              <span class="vocab-pos">${escapeHtml(w.level || 'B1')}${w.pos ? ` · ${escapeHtml(w.pos)}` : ''}</span>
              ${isLeechWord ? `<span class="clean-word-meta is-leech-note">Blutegel</span>` : ''}
            </div>
            ${w.translation ? `<p class="vocab-de">${escapeHtml(w.translation)}</p>` : ''}
          </div>
          <div class="clean-word-actions">
            <span class="vocab-status" aria-hidden="true">Aktiv</span>
            <button
              type="button"
              class="vocab-ghost-icon speak-row-btn"
              data-word="${escapeHtml(w.word)}"
              data-lang="${escapeHtml(langTag)}"
              title="Vorlesen (${escapeHtml(langMeta.nameDe)})"
              aria-label="Vorlesen"
            >${MGR_SVG.audio}</button>
            <button
              type="button"
              class="vocab-ghost-loop loop-row-btn ${inLoop ? 'active' : ''}"
              data-id="${escapeHtml(w.id)}"
              title="${inLoop ? 'Aus Daily Loop entfernen' : 'In Daily Loop aufnehmen'}"
              aria-label="${inLoop ? 'Aus Daily Loop entfernen' : 'In Daily Loop aufnehmen'}"
            >${MGR_SVG.loop}<span>${inLoop ? 'Loop' : '+ Loop'}</span></button>
          </div>
        </div>
        ${
          isExpanded
            ? `
          <div class="clean-word-drawer">
            ${
              ipaText
                ? `<div class="clean-drawer-section">
                     <span class="clean-drawer-label">Lautschrift</span>
                     <div class="clean-word-ipa">${escapeHtml(ipaText)}</div>
                   </div>`
                : ''
            }
            ${
              synonymsList.length
                ? `<div class="clean-drawer-section">
                     <span class="clean-drawer-label">Synonyme</span>
                     <div class="clean-word-syns">${escapeHtml(synonymsList.join(', '))}</div>
                   </div>`
                : ''
            }
            ${
              w.example
                ? `<div class="clean-drawer-section">
                     <span class="clean-drawer-label">Beispielsatz</span>
                     <div class="clean-word-example">„${escapeHtml(w.example)}“</div>
                     ${w.exampleDe ? `<div class="muted" style="font-size:0.84rem;margin-top:0.2rem;">${escapeHtml(w.exampleDe)}</div>` : ''}
                   </div>`
                : ''
            }
            ${renderCrossMiniBadgeHtml(w.word, langCode, { compact: true })}
            ${
              mnemonicText
                ? `<div class="clean-drawer-section">
                     <span class="clean-drawer-label">Merk-Tipp</span>
                     <div style="font-size:0.86rem;">${escapeHtml(mnemonicText)}</div>
                   </div>`
                : ''
            }
            <div class="btn-row clean-drawer-actions">
              <button type="button" class="btn btn-secondary btn-sm speak-slow-row-btn" data-word="${escapeHtml(
                w.word
              )}" data-lang="${escapeHtml(langTag)}">Langsam</button>
              ${
                w.example
                  ? `<button type="button" class="btn btn-secondary btn-sm speak-example-row-btn" data-text="${escapeHtml(
                      w.example
                    )}" data-lang="${escapeHtml(langTag)}">Beispiel hören</button>`
                  : ''
              }
              <button type="button" class="btn btn-secondary btn-sm status-toggle-btn ${st === 'mastered' ? 'active' : ''}" data-id="${escapeHtml(
                w.id
              )}" data-next="${st === 'mastered' ? 'new' : 'mastered'}">${
                st === 'mastered' ? 'Gekonnt ✓' : 'Als gekonnt'
              }</button>
              <button type="button" class="btn btn-secondary btn-sm scope-row-btn" data-id="${escapeHtml(w.id)}">${
                entry?.vocabScope === 'active' ? 'Aktiv-Wort ✓' : 'Als Aktiv'
              }</button>
              <button type="button" class="btn btn-secondary btn-sm edit-row-btn" data-id="${escapeHtml(
                w.id
              )}">Bearbeiten</button>
            </div>
          </div>
        `
            : ''
        }
      </article>
    `;
  };

  const getVisibleLimit = (code) => {
    if (code === 'en') return Math.min(ui.managerVisibleCount || 25, ui.managerVisibleCount === 40 ? 25 : ui.managerVisibleCount || 25);
    if (code === 'fr') return Math.min(ui.managerFrVisibleCount || 25, ui.managerFrVisibleCount === 40 ? 25 : ui.managerFrVisibleCount || 25);
    return ui.managerVisibleByLang?.[code] || 25;
  };

  const renderColumnBlock = (code, list) => {
    const meta = getLanguageMeta(code, { customLanguages: customLangs, settings: state.settings });
    const title =
      code === 'en'
        ? 'Englisch (Oxford 5000)'
        : code === 'fr'
          ? 'Französisch (A2–C1)'
          : meta.nameDe;
    const loadMoreId =
      code === 'en' ? 'load-more-en-btn' : code === 'fr' ? 'load-more-fr-btn' : `load-more-${code}-btn`;
    const visibleCount = getVisibleLimit(code);
    const slice = list.slice(0, visibleCount);
    const more = list.length - slice.length;
    return `
      <div class="vocab-col-section">
        <div class="vocab-col-header">
          <div class="vocab-col-title">
            <span class="lang-code-tag ${code === 'fr' ? 'fr' : ''}">${escapeHtml(meta.shortBadge)}</span>
            <span>${escapeHtml(title)}</span>
          </div>
          <span class="clean-word-meta">${list.length} Wörter</span>
        </div>
        ${
          slice.length === 0
            ? hasStarterWordsForLanguage(code) && (wordsByLang.get(code) || []).length === 0
              ? `<div class="manager-empty-starter" style="margin-top:8px;">
                   <p class="muted" style="margin:0 0 10px;">Noch keine ${escapeHtml(meta.nameDe)}-Vokabeln vorhanden.</p>
                   <div class="btn-row" style="justify-content:center;">
                     <button type="button" class="btn btn-primary btn-sm load-starter-lang-btn" data-starter-lang="${escapeHtml(code)}">Starter-Wortschatz laden (${escapeHtml(meta.nameDe)})</button>
                     <button type="button" class="btn btn-secondary btn-sm empty-add-word-btn" data-add-lang="${escapeHtml(code)}">+ Eigene Vokabel</button>
                   </div>
                 </div>`
              : `<p class="muted" style="padding:0.75rem 0.25rem;font-size:0.86rem;">Keine passenden Vokabeln gefunden.</p>`
            : `<div class="clean-vocab-list">${slice.map(renderCleanRow).join('')}</div>`
        }
        ${
          more > 0
            ? `<div style="text-align:center;margin-top:0.75rem;">
                 <button type="button" class="btn btn-secondary btn-sm load-more-lang-btn" id="${escapeHtml(
                   loadMoreId
                 )}" data-load-lang="${escapeHtml(code)}">
                   Weitere ${Math.min(25, more)} von ${more} anzeigen
                 </button>
               </div>`
            : ''
        }
      </div>
    `;
  };

  const listEl = document.getElementById('manager-word-list');
  if (activePool.length === 0) {
    const emptyCode = displayLangCodes[0] || getPrimaryLearningLang();
    const emptyMeta = getLanguageMeta(emptyCode, { customLanguages: customLangs, settings: state.settings });
    const canStarter = hasStarterWordsForLanguage(emptyCode);
    listEl.innerHTML = `
      <div class="manager-empty-starter">
        <h3 style="margin:0 0 6px;">Noch keine ${escapeHtml(emptyMeta.nameDe)}-Vokabeln angelegt</h3>
        <p class="muted" style="margin:0 0 12px;">Lege deine ersten eigenen Wörter an${canStarter ? ' oder lade den Starter-Wortschatz für den schnellen Einstieg.' : '.'}</p>
        <div class="btn-row" style="justify-content:center;">
          ${
            canStarter
              ? `<button type="button" class="btn btn-primary btn-sm load-starter-lang-btn" id="manager-load-starter-btn" data-starter-lang="${escapeHtml(emptyCode)}">Starter-Wortschatz laden (${escapeHtml(emptyMeta.nameDe)})</button>`
              : ''
          }
          <button type="button" class="btn btn-secondary btn-sm empty-workshop-btn" id="manager-empty-workshop-btn" data-workshop-lang="${escapeHtml(emptyCode)}">KI-Starter-Deck generieren</button>
          <button type="button" class="btn ${canStarter ? 'btn-secondary' : 'btn-primary'} btn-sm empty-add-word-btn" id="manager-empty-add-btn" data-add-lang="${escapeHtml(emptyCode)}">+ Erste Vokabel anlegen</button>
        </div>
      </div>
    `;
    listEl.querySelectorAll('.load-starter-lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => loadStarterWordsForLanguage(btn.dataset.starterLang));
    });
    listEl.querySelectorAll('.empty-workshop-btn').forEach((btn) => {
      btn.addEventListener('click', () => openDeckWorkshop(btn.dataset.workshopLang, { mode: 'generate' }));
    });
    listEl.querySelectorAll('.empty-add-word-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openVocabEditor(null, ui.activeFolderId || getRootFolderId(getAllFolders()));
        const edLangEl = document.getElementById('ed-lang');
        if (edLangEl && btn.dataset.addLang) edLangEl.value = btn.dataset.addLang;
      });
    });
    return;
  }

  if (filteredAll.length === 0) {
    listEl.innerHTML = `<div class="card state-card"><p class="muted">Keine Vokabeln für diesen Filter gefunden.</p></div>`;
    return;
  }

  if ((langMode === 'split' || langMode === 'all') && displayLangCodes.length >= 2) {
    listEl.innerHTML = `
      <div class="vocab-split-grid">
        ${displayLangCodes.map((code) => renderColumnBlock(code, filteredByLang.get(code) || [])).join('')}
      </div>
    `;
  } else {
    const singleCode = displayLangCodes[0] || activeLangs[0] || 'en';
    listEl.innerHTML = renderColumnBlock(singleCode, filteredByLang.get(singleCode) || []);
  }
  hydrateCrossTranslations(listEl, { settings: state.settings, maxItems: 32 });

  listEl.querySelectorAll('.load-more-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.loadLang;
      if (code === 'en') ui.managerVisibleCount = (ui.managerVisibleCount === 40 ? 25 : ui.managerVisibleCount || 25) + 25;
      else if (code === 'fr') ui.managerFrVisibleCount = (ui.managerFrVisibleCount === 40 ? 25 : ui.managerFrVisibleCount || 25) + 25;
      else ui.managerVisibleByLang[code] = (ui.managerVisibleByLang?.[code] || 25) + 25;
      renderManager();
    });
  });

  listEl.querySelectorAll('.load-starter-lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => loadStarterWordsForLanguage(btn.dataset.starterLang));
  });

  listEl.querySelectorAll('.empty-add-word-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openVocabEditor(null, ui.activeFolderId || getRootFolderId(getAllFolders()));
      const edLangEl = document.getElementById('ed-lang');
      if (edLangEl && btn.dataset.addLang) edLangEl.value = btn.dataset.addLang;
    });
  });

  listEl.querySelectorAll('.loop-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      dailyLoopController.toggleOptIn(btn.dataset.id);
      renderManager();
      renderHeaderStats();
    });
  });

  listEl.querySelectorAll('.speak-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      speakLanguageText(btn.dataset.word, btn.dataset.lang, 0.95);
    });
  });

  listEl.querySelectorAll('.speak-slow-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      speakLanguageText(btn.dataset.word, btn.dataset.lang, 0.72);
    });
  });

  listEl.querySelectorAll('.speak-example-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      speakLanguageText(btn.dataset.text, btn.dataset.lang, 0.92);
    });
  });

  listEl.querySelectorAll('.scope-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const prev = state.progress[id] || {
        status: 'learning',
        repetitions: 0,
        interval: 0,
        easeFactor: 2.5,
        timesSeen: 0,
        reviewLog: [],
      };
      const nextScope = prev.vocabScope === 'active' ? 'passive' : 'active';
      state.progress[id] = { ...prev, vocabScope: nextScope };
      const w = getVocabById(id);
      persistState();
      renderAll();
      showToast(
        nextScope === 'active'
          ? `„${w?.word || id}“ auf Aktiv-Wortschatz gesetzt`
          : `„${w?.word || id}“ auf Passiv gesetzt`
      );
    });
  });

  listEl.querySelectorAll('.edit-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openVocabEditor(btn.dataset.id);
    });
  });

  listEl.querySelectorAll('.expand-row-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      ui.expandedWordId = ui.expandedWordId === btn.dataset.id ? null : btn.dataset.id;
      renderManager();
    });
  });

  // Vokabel-Interaktion: Ganze Zeile anklickbar -> setzt Kurs-Chat-Kontext & klappt Details auf/zu;
  // Text bleibt auswählbar; Long-Press (400 ms) oder Rechtsklick öffnet das Kontextmenü
  listEl.querySelectorAll('.vocab-editorial-row[data-word-id]').forEach((row) => {
    const wordId = row.dataset.wordId;
    let longPressTimer = null;
    let longPressOrigin = null;
    let suppressNextClick = false;

    const selectRowWord = () => {
      const w = getVocabById(wordId);
      if (!w) return null;
      ui.selectedChatWordId = w.id;
      const customMnem = state.customMnemonics?.[w.id] || w.mnemonic || '';
      uxAssistantController?.setActiveVocab?.({ ...w, mnemonic: customMnem });
      listEl.querySelectorAll('.vocab-editorial-row').forEach((r) => {
        r.classList.toggle('is-selected', r.dataset.wordId === w.id);
      });
      return w;
    };

    row.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, textarea, select, .clean-word-drawer')) return;
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      const sel = window.getSelection ? window.getSelection().toString() : '';
      if (sel && sel.length > 0) return;
      selectRowWord();
      ui.expandedWordId = ui.expandedWordId === wordId ? null : wordId;
      renderManager();
    });

    row.addEventListener('contextmenu', (e) => {
      if (e.target.closest('button, a, input, textarea, select')) return;
      e.preventDefault();
      const w = selectRowWord();
      if (w) openVocabContextMenu(w, e.clientX, e.clientY);
    });

    row.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a, input, textarea, select')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearTimeout(longPressTimer);
      longPressOrigin = { x: e.clientX, y: e.clientY };
      longPressTimer = setTimeout(() => {
        suppressNextClick = true;
        const w = selectRowWord();
        if (w) openVocabContextMenu(w, e.clientX, e.clientY);
      }, 400);
    });

    row.addEventListener('pointermove', (e) => {
      if (!longPressTimer || !longPressOrigin) return;
      const dist = Math.hypot(e.clientX - longPressOrigin.x, e.clientY - longPressOrigin.y);
      if (dist > 8) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    });

    const cancelLongPress = () => {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    };
    row.addEventListener('pointerup', cancelLongPress);
    row.addEventListener('pointercancel', cancelLongPress);
  });

  listEl.querySelectorAll('.status-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const next = btn.dataset.next;
      if (next === 'new') {
        delete state.progress[id];
        showToast('Vokabel ins Training zurückgesetzt');
      } else {
        state.progress[id] = {
          ...(state.progress[id] || { repetitions: 0, interval: 0, easeFactor: 2.5, timesSeen: 0 }),
          status: 'mastered',
          lastReviewed: new Date().toISOString(),
        };
        syncDeckAfterRemoval(id);
        showToast('Als gemeistert markiert');
      }
      persistState();
      renderAll();
    });
  });
}

// ============================================================================
// SETTINGS MODAL & FALLBACK TESTER
// ============================================================================

async function populateEnglishVoiceSelect(lang) {
  const sel = document.getElementById('setting-voice-name');
  if (!sel) return;
  const voices = await getEnglishBrowserVoices(lang || state.settings.speechLang || 'en-GB');
  const current = state.settings.preferredVoiceName || '';
  sel.innerHTML =
    '<option value="">Automatisch beste englische Stimme</option>' +
    voices
      .map(
        (v) =>
          `<option value="${escapeHtml(v.name)}" ${v.name === current ? 'selected' : ''}>${escapeHtml(
            v.name
          )} (${escapeHtml(v.lang)})</option>`
      )
      .join('');
}

function renderFsrsOptimizerSettingsUi() {
  const txtEl = document.getElementById('fsrs-opt-progress-text');
  const fillEl = document.getElementById('fsrs-opt-progress-fill');
  const statusEl = document.getElementById('fsrs-opt-status-text');
  const runBtn = document.getElementById('fsrs-opt-run-btn');
  const resetBtn = document.getElementById('fsrs-opt-reset-btn');
  if (!txtEl || !fillEl || !statusEl) return;

  const st =
    typeof fsrsOptimizerController !== 'undefined'
      ? fsrsOptimizerController.getStatus()
      : { totalReviews: 0, threshold: 500, pct: 0, isPersonalized: false, isRunning: false, status: 'below_threshold' };

  txtEl.textContent = `${st.totalReviews} / ${st.threshold}`;
  fillEl.style.width = `${st.pct}%`;
  fillEl.classList.toggle('is-ready', st.totalReviews >= st.threshold || st.isPersonalized);

  if (runBtn) {
    runBtn.disabled = st.totalReviews < st.threshold || st.isRunning;
    runBtn.textContent = st.isRunning ? 'Optimiert…' : 'Lokal optimieren';
  }
  if (resetBtn) {
    resetBtn.classList.toggle('hidden', !st.isPersonalized);
  }

  if (st.isRunning) {
    statusEl.textContent = `Berechnet persönliche Parameter aus ${st.totalReviews} Reviews…`;
  } else if (st.totalReviews < st.threshold) {
    const remaining = Math.max(0, st.threshold - st.totalReviews);
    statusEl.textContent = `Standard-Gewichte aktiv · noch ${remaining} Reviews bis zur Anpassung.`;
  } else if (st.isPersonalized) {
    statusEl.textContent = `Persönliche FSRS-6 Gewichte aktiv (${st.lastOptimizedReviewCount || st.totalReviews} Reviews).`;
  } else {
    statusEl.textContent = `Schwelle erreicht (${st.totalReviews} Reviews) · Standard-Gewichte aktuell optimal.`;
  }

  const metaEl = document.getElementById('fsrs-revlog-meta');
  if (metaEl) {
    const archiveCount = Math.max(Number(st.archivedLogCount || 0), getFsrsReviewLogCountSync());
    const scopeRet = getScopeRetentionSettings();
    metaEl.textContent = `${archiveCount} Reviews archiviert · Passiv ${Math.round(scopeRet.passive * 100)}% · Aktiv ${Math.round(scopeRet.active * 100)}%`;
  }
}

function updateDailyGoalInputsUi() {
  const goal = clampDailyGoal(state.settings.dailyLimit);
  const unified = getUnifiedStreakSnapshot();
  const sSlider = document.getElementById('setting-daily-goal-slider');
  const sNum = document.getElementById('setting-daily-goal');
  const sStatus = document.getElementById('setting-daily-goal-status');
  if (sSlider) sSlider.value = String(goal);
  if (sNum) sNum.value = String(goal);
  if (sStatus) {
    sStatus.textContent = unified.completedToday
      ? `Heute: ${unified.reviewedToday} / ${goal} ✓ (Streak gesichert)`
      : `Heute: ${unified.reviewedToday} / ${goal} (noch ${unified.cardsNeededForStreak})`;
  }
  const dNum = document.getElementById('daily-limit-num');
  const dSlider = document.getElementById('daily-limit-slider');
  if (dNum) dNum.value = String(goal);
  if (dSlider) dSlider.value = String(goal);
}

function applyDailyGoalChange(val, { rebuildDeck = true, silent = false } = {}) {
  const prevGoal = clampDailyGoal(state.settings.dailyLimit);
  const nextGoal = clampDailyGoal(val);
  state.settings.dailyLimit = nextGoal;
  if (typeof dailyLoopController !== 'undefined' && typeof dailyLoopController.setDailyCap === 'function') {
    dailyLoopController.setDailyCap(nextGoal);
  }
  reconcileStreakWithDailyGoal({ announce: !silent });
  updateDailyGoalInputsUi();
  if (rebuildDeck && prevGoal !== nextGoal) {
    ensureDailyDeck(true);
  }
  persistState();
  if (!silent) renderAll();
  return nextGoal;
}

let pendingPaywallAction = null;
let onboardingDraftLanguages = ['en', 'fr'];

let mobileSettingsAccordionReady = false;

function initMobileSettingsAccordion() {
  // Zweispaltiges Einstellungs-Layout: kein Akkordeon mehr nötig.
  return;
  // eslint-disable-next-line no-unreachable
  if (mobileSettingsAccordionReady) return;
  const pages = document.querySelectorAll('#settings-modal .settings-tab-page');
  if (!pages.length) return;
  mobileSettingsAccordionReady = true;

  pages.forEach((page) => {
    const sections = Array.from(page.querySelectorAll(':scope > .settings-section'));
    sections.forEach((sec, idx) => {
      const heading = sec.querySelector(':scope > h3, :scope > .fsrs-clean-head, :scope > .widget-clean-head');
      if (!heading) return;
      sec.classList.add('mobile-collapsible-section');
      heading.classList.add('mobile-section-toggle');
      const keepOpen = idx === 0 || sec.classList.contains('danger-zone');
      if (!keepOpen) {
        sec.classList.add('is-mobile-collapsed');
      }
      heading.addEventListener('click', (e) => {
        if (window.innerWidth > 639) return;
        if (e.target.closest('button, input, select, a, label')) return;
        sec.classList.toggle('is-mobile-collapsed');
      });
    });
  });
}

const SETTINGS_TAB_META = {
  general: ['Allgemein & Design', 'Darstellung, Schrift und Sprache der App.'],
  learning: ['Lernen & SRS', 'Wiederholungen, Tagesziele und Lernverhalten.'],
  widgets: ['Widgets', 'Farbe, Schrift und App-Icon für Startbildschirm-Widgets.'],
  ai: ['KI & Stimme', 'Eigene API-Schlüssel und Sprachdienste. Bei Limits wechselt die App automatisch.'],
  server: ['NAS & Sync', 'Optionaler Heimserver für Sync, Anmeldung und Schlüssel-Tresor.'],
  security: ['Passwort & Daten', 'Schutz, App-Sperre, Backup und Zurücksetzen.'],
};

function activateSettingsTab(targetTab) {
  const target = Object.prototype.hasOwnProperty.call(SETTINGS_TAB_META, targetTab) ? targetTab : 'general';
  document.querySelectorAll('.settings-tab-btn').forEach((b) => {
    const active = b.dataset.settingsTab === target;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const searchEl = document.getElementById('settings-search-input');
  if (searchEl && searchEl.value) {
    searchEl.value = '';
    filterSettingsBySearch('');
  }
  document.querySelectorAll('.settings-tab-page').forEach((page) => {
    page.classList.toggle('hidden', page.dataset.settingsPage !== target);
  });
  const meta = SETTINGS_TAB_META[target];
  const titleEl = document.getElementById('settings-active-page-title');
  const descEl = document.getElementById('settings-active-page-desc');
  if (titleEl) titleEl.textContent = meta[0];
  if (descEl) descEl.textContent = meta[1];
  document.querySelector('#settings-modal .settings-pane-body')?.scrollTo?.(0, 0);
}

function filterSettingsBySearch(rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  const body = document.querySelector('#settings-modal .settings-pane-body');
  if (!body) return;
  body.classList.toggle('is-searching', Boolean(q));
  const pages = body.querySelectorAll('.settings-tab-page');
  if (!q) {
    body.querySelectorAll('.is-search-hidden').forEach((el) => el.classList.remove('is-search-hidden'));
    const activeTab = document.querySelector('.settings-tab-btn.active')?.dataset.settingsTab || 'general';
    pages.forEach((p) => p.classList.toggle('hidden', p.dataset.settingsPage !== activeTab));
    return;
  }
  pages.forEach((page) => {
    page.classList.remove('hidden');
    let any = false;
    page.querySelectorAll(':scope > .settings-section').forEach((sec) => {
      const hit = sec.textContent.toLowerCase().includes(q);
      sec.classList.toggle('is-search-hidden', !hit);
      if (hit) any = true;
    });
    page.classList.toggle('is-search-hidden', !any);
  });
}

function renderEntitlementSettingsUi() {
  const modeSel = document.getElementById('setting-entitlement-mode');
  const statusEl = document.getElementById('entitlement-provider-status');
  const devMode = entitlementService.getDevMode();
  const info = entitlementService.getCustomerInfo();
  const proUnlocked = entitlementService.hasEntitlement('pro');
  if (modeSel) modeSel.value = devMode;
  if (statusEl) {
    if (info.provider && info.provider !== 'local_dev') {
      statusEl.textContent = proUnlocked
        ? 'Status: Google Play / Vocabeln Pro aktiv.'
        : 'Status: Google Play Basis-Version (Free).';
    } else if (devMode === 'free_preview') {
      statusEl.textContent = proUnlocked
        ? 'Status: Free-Vorschau · Pro lokal per Demo entsperrt.'
        : 'Status: Free-Vorschau aktiv (1 Lernsprache, App-Icon 1).';
    } else {
      statusEl.textContent = 'Status: Entwicklungs-Modus (alle Inhalte freigeschaltet).';
    }
  }
}

function openEntitlementPaywall({ policy, title, description, ctaLabel, onUnlocked } = {}) {
  pendingPaywallAction = typeof onUnlocked === 'function' ? onUnlocked : null;
  const modal = document.getElementById('entitlement-paywall-modal');
  const titleEl = document.getElementById('paywall-title');
  const descEl = document.getElementById('paywall-description');
  const ctaEl = document.getElementById('paywall-unlock-btn');
  const noteEl = document.getElementById('paywall-provider-note');
  if (titleEl) titleEl.textContent = title || policy?.title || 'Vocabeln Pro freischalten';
  if (descEl) {
    descEl.textContent =
      description ||
      policy?.description ||
      'Schalte mehrere parallele Lernsprachen und weitere App-Icon-Varianten frei.';
  }
  if (ctaEl) ctaEl.textContent = ctaLabel || 'Pro jetzt freischalten';
  const info = entitlementService.getCustomerInfo();
  if (noteEl) {
    noteEl.textContent =
      info.provider && info.provider !== 'local_dev'
        ? 'Bereits gekaufte In-App-Freischaltungen kannst du jederzeit wiederherstellen.'
        : 'Entwicklungs-Vorschau: Schaltet Pro lokal frei (bereit für Google Play Billing / RevenueCat).';
  }
  modal?.classList.remove('hidden');
}

async function toggleActiveLanguage(langCode) {
  const code = normalizeLangCode(langCode);
  const current = getActiveLanguages();
  const isRemoving = current.includes(code);
  if (isRemoving && current.length <= 1) {
    showToast('Mindestens eine Lernsprache muss aktiv bleiben');
    return;
  }
  const applyUpdate = async () => {
    const next = isRemoving ? current.filter((c) => c !== code) : [...current, code];
    state.settings.activeLanguages = next;
    if (ui.managerLangMode && !['split', 'all', ...next].includes(ui.managerLangMode)) {
      ui.managerLangMode = next.length === 2 && next.includes('en') && next.includes('fr') ? 'split' : 'all';
    }
    persistState();
    await syncActiveLanguagePacks();
    ensureDailyDeck(true);
    syncTodayNewWordsToLoop();
    renderSettingsLanguageGrid();
    renderAll();
    const meta = getLanguageMeta(code, { customLanguages: getCustomLanguages(), settings: state.settings });
    showToast(isRemoving ? `${meta.nameDe} ausgeblendet` : `${meta.nameDe} aktiviert`);
  };
  if (!isRemoving && current.length >= 1) {
    entitlementService.requestAccess(
      'unlimited_languages',
      { nextCount: current.length + 1 },
      { onAllowed: applyUpdate }
    );
  } else {
    await applyUpdate();
  }
}

function renderSettingsLanguageGrid() {
  const grid = document.getElementById('settings-language-grid');
  if (!grid) return;
  const active = new Set(getActiveLanguages());
  const allLangs = getAllLanguages(getCustomLanguages());
  const needProForAdditional =
    active.size >= 1 &&
    !entitlementService.canUse('unlimited_languages', { nextCount: active.size + 1 }).allowed;

  grid.innerHTML = allLangs
    .map((lang) => {
      const isActive = active.has(lang.code);
      const showPro = !isActive && needProForAdditional;
      let subtitle = lang.isCustom ? 'Eigene Sprache' : lang.nativeName;
      if (lang.hasBuiltinPack) subtitle = 'Basis-Deck enthalten';
      else if (hasStarterWordsForLanguage(lang.code)) subtitle = 'Starter-Set verfügbar';
      return `
        <button
          type="button"
          class="lang-chip-card ${isActive ? 'active' : ''}"
          data-lang-toggle="${escapeHtml(lang.code)}"
          aria-pressed="${isActive ? 'true' : 'false'}"
        >
          <span class="lang-chip-card-top">
            <span class="lang-code-badge">${escapeHtml(lang.shortBadge)}</span>
            ${
              isActive
                ? '<span class="clean-word-meta">Aktiv</span>'
                : showPro
                  ? '<span class="lang-code-badge">Pro</span>'
                  : ''
            }
          </span>
          <span class="lang-chip-name">${escapeHtml(lang.nameDe)}</span>
          <span class="lang-chip-meta">${escapeHtml(subtitle)}</span>
        </button>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toggleActiveLanguage(btn.dataset.langToggle);
    });
  });
}

function renderOnboardingLanguageGrid() {
  const grid = document.getElementById('onboarding-language-grid');
  const hintEl = document.getElementById('onboarding-limit-hint');
  if (!grid) return;
  const selected = new Set(onboardingDraftLanguages);
  const allLangs = getAllLanguages(getCustomLanguages());
  const proLimited = !entitlementService.canUse('unlimited_languages', { nextCount: 2 }).allowed;
  if (hintEl) hintEl.classList.toggle('hidden', !proLimited);

  grid.innerHTML = allLangs
    .map((lang) => {
      const isSelected = selected.has(lang.code);
      const showPro = !isSelected && selected.size >= 1 && proLimited;
      const metaLabel = lang.hasBuiltinPack
        ? 'Basis-Deck'
        : hasStarterWordsForLanguage(lang.code)
          ? 'Starter-Set'
          : lang.nativeName;
      return `
        <button
          type="button"
          class="lang-chip-card ${isSelected ? 'active' : ''}"
          data-onboard-lang="${escapeHtml(lang.code)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          <span class="lang-chip-card-top">
            <span class="lang-code-badge">${escapeHtml(lang.shortBadge)}</span>
            ${isSelected ? '<span class="clean-word-meta">Gewählt</span>' : showPro ? '<span class="lang-code-badge">Pro</span>' : ''}
          </span>
          <span class="lang-chip-name">${escapeHtml(lang.nameDe)}</span>
          <span class="lang-chip-meta">${escapeHtml(metaLabel)}</span>
        </button>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-onboard-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = normalizeLangCode(btn.dataset.onboardLang);
      if (onboardingDraftLanguages.includes(code)) {
        if (onboardingDraftLanguages.length <= 1) return;
        onboardingDraftLanguages = onboardingDraftLanguages.filter((c) => c !== code);
      } else {
        onboardingDraftLanguages = [...onboardingDraftLanguages, code];
      }
      renderOnboardingLanguageGrid();
    });
  });
}

function openLanguageOnboardingModal() {
  const current = getActiveLanguages();
  onboardingDraftLanguages = current.length ? [...current] : ['en', 'fr'];
  renderOnboardingLanguageGrid();
  document.getElementById('language-onboarding-modal')?.classList.remove('hidden');
}

let isRecordingTipShortcut = false;

function syncTipShortcutUi() {
  const sc = normalizeTipShortcut(state.settings?.tipShortcutKey);
  const kbdEl = document.getElementById('setting-tip-shortcut-kbd');
  const btnEl = document.getElementById('setting-tip-shortcut-btn');
  const hintEl = document.getElementById('setting-tip-shortcut-hint');
  const modalKbdEl = document.getElementById('shortcuts-tip-key-kbd');
  const modalRowEl = document.getElementById('shortcuts-tip-row');

  if (kbdEl) {
    kbdEl.textContent = isRecordingTipShortcut ? '…' : sc.disabled ? 'Aus' : sc.label;
    kbdEl.classList.toggle('is-recording-shortcut', isRecordingTipShortcut);
  }
  if (btnEl) {
    btnEl.textContent = isRecordingTipShortcut ? 'Jetzt beliebige Taste drücken (Esc = Abbruch)' : 'Taste belegen';
    btnEl.classList.toggle('is-recording-shortcut', isRecordingTipShortcut);
  }
  if (hintEl) {
    if (isRecordingTipShortcut) {
      hintEl.textContent = 'Drücke jetzt deine gewünschte Taste für den Buchstaben-Tipp — oder Esc zum Abbrechen.';
    } else if (sc.disabled) {
      hintEl.textContent = 'Tastenkürzel für den Tipp ist deaktiviert. Du kannst jederzeit per Klick oder neu belegter Taste tippen.';
    } else {
      const conflict = describeTipShortcutConflict(sc);
      hintEl.textContent = conflict
        ? `Aktiv: ${sc.label} (Hinweis: liegt auch auf „${conflict}“ — auf der Kartenvorderseite hat dein Tipp Vorrang).`
        : `Aktiv: Drücke „${sc.label}“ auf der Kartenvorderseite für +1 Buchstabe. Funktioniert in Tagesrunde und Neue Vokabeln.`;
    }
  }
  if (modalKbdEl) {
    modalKbdEl.textContent = sc.disabled ? 'Aus' : sc.label;
  }
  if (modalRowEl) {
    modalRowEl.classList.toggle('muted', sc.disabled);
  }
}

function openSettingsModal() {
  document.getElementById('key-gemini').value = state.settings.geminiApiKey || '';
  const aiVoiceEl = document.getElementById('setting-ai-voice');
  if (aiVoiceEl) aiVoiceEl.value = getSelectedVoiceId() || 'Fenrir';
  const gTtsEl = document.getElementById('key-google-tts');
  if (gTtsEl) gTtsEl.value = state.settings.googleTtsApiKey || '';
  document.getElementById('key-openai').value = state.settings.openaiApiKey || '';
  document.getElementById('key-anthropic').value = state.settings.anthropicApiKey || '';
  document.getElementById('key-elevenlabs').value = state.settings.elevenlabsApiKey || '';
  const apiStatusEl = document.getElementById('api-connection-status');
  if (apiStatusEl) {
    apiStatusEl.textContent = state.settings.geminiApiKey
      ? `Gemini aktiv · Eigener Key gespeichert (${state.settings.geminiApiKey.slice(0, 6)}…) · Stimme: ${getSelectedVoiceId()}`
      : isServerGeminiAvailable()
        ? `Gemini serverseitig bereit · Stimme: ${getSelectedVoiceId()}`
        : 'Keys werden beim Einfügen automatisch gespeichert.';
  }
  updateDailyGoalInputsUi();
  const cQuotaEl = document.getElementById('setting-new-challenging-quota');
  if (cQuotaEl) cQuotaEl.value = String(state.settings.newChallengingPerDay ?? 5);
  const lQuotaEl = document.getElementById('setting-new-light-quota');
  if (lQuotaEl) lQuotaEl.value = String(state.settings.newLightPerDay ?? 3);
  const scopeRet = getScopeRetentionSettings();
  const passivePct = Math.round(scopeRet.passive * 100);
  const activePct = Math.round(scopeRet.active * 100);
  const passiveRetEl = document.getElementById('setting-fsrs-passive-retention');
  const passiveSliderEl = document.getElementById('setting-fsrs-passive-retention-slider');
  if (passiveRetEl) passiveRetEl.value = String(passivePct);
  if (passiveSliderEl) passiveSliderEl.value = String(passivePct);
  const activeRetEl = document.getElementById('setting-fsrs-active-retention');
  const activeSliderEl = document.getElementById('setting-fsrs-active-retention-slider');
  if (activeRetEl) activeRetEl.value = String(activePct);
  if (activeSliderEl) activeSliderEl.value = String(activePct);
  const timeBudgetEl = document.getElementById('setting-daily-time-budget');
  if (timeBudgetEl) timeBudgetEl.value = String(Number(state.settings.dailyTimeBudgetMinutes || 0));
  isRecordingTipShortcut = false;
  syncTipShortcutUi();
  renderFsrsOptimizerSettingsUi();
  renderSecuritySettingsUi();
  renderNasSettingsUi();
  document.getElementById('setting-simulate').value = state.settings.simulateFailure || 'none';
  document.getElementById('setting-speech-lang').value = state.settings.speechLang || 'en-GB';
  document.getElementById('setting-speech-rate').value = state.settings.speechRate || 0.95;
  document.getElementById('speech-rate-val').textContent = `${Number(
    state.settings.speechRate || 0.95
  ).toFixed(2)}×`;
  populateEnglishVoiceSelect(state.settings.speechLang || 'en-GB');
  const ttsRouting = state.settings.ttsRouting || {};
  const ttsVocabEl = document.getElementById('setting-tts-vocab');
  if (ttsVocabEl) ttsVocabEl.value = ttsRouting.vocab === 'standard' ? 'standard' : 'ai';
  const ttsExEl = document.getElementById('setting-tts-examples');
  if (ttsExEl) ttsExEl.value = ttsRouting.examples === 'standard' ? 'standard' : 'ai';
  const ttsPodEl = document.getElementById('setting-tts-podcast');
  if (ttsPodEl) ttsPodEl.value = ttsRouting.podcast === 'standard' ? 'standard' : 'ai';
  const ttsReadEl = document.getElementById('setting-tts-reader');
  if (ttsReadEl) ttsReadEl.value = ttsRouting.reader === 'ai' ? 'ai' : 'standard';
  const einkHwEl = document.getElementById('setting-eink-handwriting');
  if (einkHwEl) einkHwEl.checked = !!state.settings.einkHandwriting;
  document.getElementById('setting-autoload-img').checked = !!state.settings.autoLoadImage;
  document.getElementById('setting-autospeak').checked = !!state.settings.autoSpeak;
  const cachedImgCount = Object.keys(state.imageCache || {}).length;
  const customMnemCount = Object.keys(state.customMnemonics || {}).length;
  const storageEl = document.getElementById('settings-storage-summary');
  if (storageEl) {
    storageEl.textContent = `${cachedImgCount} Merkbild(er) im lokalen Cache · ${customMnemCount} eigene Eselsbrücke(n) · ${getAllVocab().length} Vokabeln aktiv`;
  }
  document.getElementById('fallback-test-output').classList.add('hidden');
  syncAppearanceSettingsUi();
  renderSettingsLanguageGrid();
  renderEntitlementSettingsUi();
  renderWidgetGlassSettingsUi();
  deckSourcesController?.render?.();
  deckWorkshopController?.refreshLanguages?.();
  deckWorkshopController?.refreshProviders?.();
  const customCtxEl = document.getElementById('setting-ai-custom-context');
  if (customCtxEl) customCtxEl.value = uxAssistantController?.getCustomContext?.() || '';
  const customCtxMetaEl = document.getElementById('setting-ai-context-vocab-meta');
  if (customCtxMetaEl) {
    const cnt = uxAssistantController?.getActiveVocabCount?.() || 0;
    customCtxMetaEl.textContent = `${cnt} Lern-Vokabeln aktiv`;
  }
  document.getElementById('settings-modal').classList.remove('hidden');
}

let deckSourcesController = null;
let deckWorkshopController = null;
function openDeckWorkshop(langCode = '', options = {}) {
  const targetLang = langCode || getPrimaryLearningLang();
  if (deckWorkshopController?.openForLanguage) {
    deckWorkshopController.openForLanguage(targetLang, options);
  } else {
    openSettingsModal();
    activateSettingsTab('learning');
  }
}

const DEFAULT_WIDGET_APPEARANCE = {
  iconVariant: 1,
  iconOpacity: 88,
  dynamicWallpaper: false,
  tone: 'obsidian',
  large: { opacity: 84, whiteAlpha: 14, blackAlpha: 72 },
  small: { opacity: 84, whiteAlpha: 10, blackAlpha: 75, flameSwap: false },
};

let activeWidgetGlassTarget = 'large';

function getWidgetAppearance() {
  const raw = state.settings?.widgetAppearance || {};
  const clampPct = (v, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : def;
  };
  const variantNum = Number(raw.iconVariant);
  const legacyOpacity = raw.widgetOpacity !== undefined ? raw.widgetOpacity : DEFAULT_WIDGET_APPEARANCE.large.opacity;
  const legacyWhite = raw.whiteAlpha !== undefined ? raw.whiteAlpha : DEFAULT_WIDGET_APPEARANCE.large.whiteAlpha;
  const legacyBlack = raw.blackAlpha !== undefined ? raw.blackAlpha : DEFAULT_WIDGET_APPEARANCE.large.blackAlpha;
  const rawLarge = raw.large || {};
  const rawSmall = raw.small || {};
  const tone = Object.prototype.hasOwnProperty.call(WIDGET_TONE_PRESETS, raw.tone)
    ? raw.tone
    : DEFAULT_WIDGET_APPEARANCE.tone;
  return {
    iconVariant: [1, 2, 3, 4, 5, 6].includes(variantNum) ? variantNum : 1,
    iconOpacity: clampPct(raw.iconOpacity, DEFAULT_WIDGET_APPEARANCE.iconOpacity),
    dynamicWallpaper: Boolean(raw.dynamicWallpaper),
    tone,
    large: {
      opacity: clampPct(rawLarge.opacity, legacyOpacity),
      whiteAlpha: clampPct(rawLarge.whiteAlpha, legacyWhite),
      blackAlpha: clampPct(rawLarge.blackAlpha, legacyBlack),
    },
    small: {
      opacity: clampPct(rawSmall.opacity, legacyOpacity),
      whiteAlpha: clampPct(rawSmall.whiteAlpha, DEFAULT_WIDGET_APPEARANCE.small.whiteAlpha),
      blackAlpha: clampPct(rawSmall.blackAlpha, legacyBlack),
      flameSwap: Boolean(rawSmall.flameSwap),
    },
  };
}

function buildPreviewGlassGradient(cfg, isAmber = false) {
  const master = cfg.opacity / 100;
  const wAlpha = (cfg.whiteAlpha / 100) * master;
  const bAlpha = (cfg.blackAlpha / 100) * master;
  const wTop = wAlpha.toFixed(3);
  const wBot = (wAlpha * (wAlpha >= 0.5 ? (wAlpha - 0.5) * 2 : 0)).toFixed(3);
  const bTop = bAlpha.toFixed(3);
  const bBot = (bAlpha * (0.72 + 0.28 * bAlpha)).toFixed(3);
  const rgb = isAmber ? '180,108,22' : '20,24,32';
  return `linear-gradient(180deg, rgba(255,255,255,${wTop}) 0%, rgba(255,255,255,${wBot}) 100%), linear-gradient(180deg, rgba(${rgb},${bTop}) 0%, rgba(${rgb},${bBot}) 100%)`;
}

function renderWidgetGlassSettingsUi() {
  const cfg = getWidgetAppearance();
  const targetCfg = activeWidgetGlassTarget === 'small' ? cfg.small : cfg.large;

  document.querySelectorAll('#widget-icon-variant-group .widget-icon-option').forEach((btn) => {
    const variantNum = Number(btn.dataset.iconVariant) || 1;
    const isSelected = variantNum === cfg.iconVariant;
    const isUnlocked = entitlementService.canSelectAppIconVariant(variantNum);
    btn.classList.toggle('active', isSelected);
    btn.classList.toggle('is-locked', !isUnlocked);
    btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    const lockPill = btn.querySelector('[data-icon-lock]');
    if (lockPill) lockPill.classList.toggle('hidden', isUnlocked);
  });

  document.querySelectorAll('#widget-glass-target-tabs .widget-target-tab').forEach((btn) => {
    const isSel = btn.dataset.widgetTarget === activeWidgetGlassTarget;
    btn.classList.toggle('active', isSel);
    btn.setAttribute('aria-selected', isSel ? 'true' : 'false');
  });

  const bindVal = (sliderId, valId, pct) => {
    const s = document.getElementById(sliderId);
    const v = document.getElementById(valId);
    if (s) s.value = String(pct);
    if (v) v.textContent = `${pct}%`;
  };
  bindVal('setting-widget-opacity', 'setting-widget-opacity-val', targetCfg.opacity);
  bindVal('setting-widget-white-alpha', 'setting-widget-white-alpha-val', targetCfg.whiteAlpha);
  bindVal('setting-widget-black-alpha', 'setting-widget-black-alpha-val', targetCfg.blackAlpha);

  const variantMeta = entitlementService.getAppIconVariantMeta(cfg.iconVariant);
  const iconImg = document.getElementById('preview-app-icon-img');
  if (iconImg) {
    const targetSrc = variantMeta?.previewSrc || 'assets/icon-variants/variant-1.jpg';
    if (iconImg.getAttribute('src') !== targetSrc) iconImg.setAttribute('src', targetSrc);
    iconImg.style.opacity = '1';
  }

  const applyNowBtn = document.getElementById('apply-app-icon-now-btn');
  const statusEl = document.getElementById('app-icon-launcher-status');
  const bridge =
    typeof window !== 'undefined' ? window.AndroidIconBridge || window.AndroidWidget : null;
  let launcherStatus = null;
  if (bridge && typeof bridge.getActiveLauncherIconStatus === 'function') {
    try {
      launcherStatus = JSON.parse(bridge.getActiveLauncherIconStatus());
    } catch {
      launcherStatus = null;
    }
  }
  const hasNativeSwitcher = Boolean(bridge && typeof bridge.setAppIconVariant === 'function');
  if (applyNowBtn) {
    applyNowBtn.classList.toggle('hidden', !(hasNativeSwitcher && typeof bridge?.applyAppIconNow === 'function'));
  }
  if (statusEl) {
    const chosenLabel = variantMeta?.label || `Variante ${cfg.iconVariant}`;
    if (!hasNativeSwitcher) {
      statusEl.textContent = chosenLabel;
    } else if (launcherStatus?.pending) {
      statusEl.textContent = `Vorgemerkt: ${chosenLabel}`;
    } else if (launcherStatus && Number.isFinite(launcherStatus.activeVariant)) {
      const activeLabel = entitlementService.getAppIconVariantMeta(launcherStatus.activeVariant)?.label || chosenLabel;
      statusEl.textContent = `Aktiv: ${activeLabel}`;
    } else {
      statusEl.textContent = chosenLabel;
    }
  }

  const dynamicCheckbox = document.getElementById('setting-widget-dynamic-wallpaper');
  if (dynamicCheckbox) {
    dynamicCheckbox.checked = Boolean(cfg.dynamicWallpaper);
  }
  const toneGroup = document.getElementById('widget-glass-tone-group');
  if (toneGroup) {
    toneGroup.classList.toggle('is-dynamic-overridden', Boolean(cfg.dynamicWallpaper));
    toneGroup.querySelectorAll('.widget-tone-btn').forEach((btn) => {
      const isActive = btn.dataset.widgetTone === cfg.tone;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    });
  }

  const largePreview = document.getElementById('preview-large-widget');
  const deckPreview = document.getElementById('preview-deck-widget');
  const listPreview = document.getElementById('preview-list-widget');
  const streakPreview = document.getElementById('preview-streak-widget');
  const vocabWidgetPreviews = [largePreview, deckPreview, listPreview].filter(Boolean);
  const resolvedTheme = resolveWidgetThemeFromAppearance(cfg);
  const previewAlpha = (cfg.large.opacity / 100).toFixed(2);
  const previewSmallAlpha = (cfg.small.opacity / 100).toFixed(2);
  if (cfg.dynamicWallpaper) {
    const dynBg = `rgba(246, 244, 238, ${previewAlpha})`;
    const dynSmallBg = `rgba(246, 244, 238, ${previewSmallAlpha})`;
    vocabWidgetPreviews.forEach((el) => {
      el.style.background = dynBg;
      el.style.color = '#1C1B18';
    });
    if (streakPreview) {
      streakPreview.style.background = dynSmallBg;
      streakPreview.style.color = '#1C1B18';
    }
  } else if (cfg.tone === 'white' || cfg.tone === 'paper' || cfg.tone === 'mist') {
    const baseRgb = cfg.tone === 'white' ? '255, 255, 255' : cfg.tone === 'paper' ? '246, 244, 238' : '233, 236, 239';
    vocabWidgetPreviews.forEach((el) => {
      el.style.background = `rgba(${baseRgb}, ${previewAlpha})`;
      el.style.color = resolvedTheme.textHex;
    });
    if (streakPreview) {
      streakPreview.style.background = `rgba(${baseRgb}, ${previewSmallAlpha})`;
      streakPreview.style.color = resolvedTheme.textHex;
    }
  } else {
    const darkGrad = buildPreviewGlassGradient(cfg.large, false);
    vocabWidgetPreviews.forEach((el) => {
      el.style.background = darkGrad;
      el.style.color = '#F5F2EB';
    });
    if (streakPreview) {
      streakPreview.style.background = buildPreviewGlassGradient(cfg.small, !cfg.small.flameSwap);
      streakPreview.style.color = '#F5F2EB';
    }
  }

  const flamePreview = document.getElementById('preview-streak-flame');
  if (flamePreview) {
    flamePreview.style.fill = cfg.small.flameSwap ? '#111111' : '#F59E0B';
  }
  const swapBtn = document.getElementById('toggle-small-flame-swap-btn');
  if (swapBtn) {
    swapBtn.textContent = cfg.small.flameSwap
      ? 'Getauscht: Schwarz (aktiv) / Bernstein (aus)'
      : 'Standard: Bernstein (aktiv) / Schwarz (aus)';
  }
}

function applyWidgetAppearanceChange(patch = {}, { pushAndroid = true, target = null } = {}) {
  const current = getWidgetAppearance();
  const next = {
    iconVariant: patch.iconVariant !== undefined ? patch.iconVariant : current.iconVariant,
    iconOpacity: patch.iconOpacity !== undefined ? patch.iconOpacity : current.iconOpacity,
    dynamicWallpaper: patch.dynamicWallpaper !== undefined ? Boolean(patch.dynamicWallpaper) : current.dynamicWallpaper,
    tone: patch.tone !== undefined ? patch.tone : current.tone,
    large: { ...current.large },
    small: { ...current.small },
  };
  const tgt = target || activeWidgetGlassTarget;
  if (patch.opacity !== undefined) next[tgt].opacity = patch.opacity;
  if (patch.whiteAlpha !== undefined) next[tgt].whiteAlpha = patch.whiteAlpha;
  if (patch.blackAlpha !== undefined) next[tgt].blackAlpha = patch.blackAlpha;
  if (patch.flameSwap !== undefined) next.small.flameSwap = Boolean(patch.flameSwap);
  if (patch.large) next.large = { ...next.large, ...patch.large };
  if (patch.small) next.small = { ...next.small, ...patch.small };

  state.settings.widgetAppearance = next;
  const normalized = getWidgetAppearance();
  state.settings.widgetAppearance = normalized;
  persistState();
  renderWidgetGlassSettingsUi();

  if (pushAndroid && typeof window !== 'undefined' && (window.AndroidWidget || window.AndroidIconBridge)) {
    try {
      if (window.AndroidWidget && typeof window.AndroidWidget.updateWidgetAppearanceSplit === 'function') {
        window.AndroidWidget.updateWidgetAppearanceSplit(
          normalized.large.opacity,
          normalized.large.whiteAlpha,
          normalized.large.blackAlpha,
          normalized.small.opacity,
          normalized.small.whiteAlpha,
          normalized.small.blackAlpha,
          normalized.iconVariant,
          normalized.iconOpacity
        );
      } else if (window.AndroidWidget && typeof window.AndroidWidget.updateWidgetAppearance === 'function') {
        window.AndroidWidget.updateWidgetAppearance(
          normalized.large.opacity,
          normalized.large.whiteAlpha,
          normalized.large.blackAlpha,
          normalized.iconVariant,
          normalized.iconOpacity
        );
      }
      const iconBridge = window.AndroidIconBridge || window.AndroidWidget;
      if (patch.iconVariant !== undefined && typeof iconBridge?.setAppIconVariant === 'function') {
        iconBridge.setAppIconVariant(normalized.iconVariant);
      }
      if (window.AndroidWidget && typeof window.AndroidWidget.setSmallWidgetFlameSwap === 'function') {
        window.AndroidWidget.setSmallWidgetFlameSwap(Boolean(normalized.small.flameSwap));
      }
      pushUnifiedWidgetPayload();
    } catch {
      // ignore bridge errors in browser mode
    }
    if (patch.iconVariant !== undefined) {
      renderWidgetGlassSettingsUi();
    }
  }
}

function saveSettingsFromModal({ silent = false } = {}) {
  const prevGemini = state.settings.geminiApiKey || '';
  state.settings.geminiApiKey = normalizeApiKey(document.getElementById('key-gemini')?.value || '');
  const aiVoiceVal = document.getElementById('setting-ai-voice')?.value;
  if (aiVoiceVal) setSelectedVoiceId(aiVoiceVal);
  state.settings.googleTtsApiKey = normalizeApiKey(document.getElementById('key-google-tts')?.value || '');
  state.settings.openaiApiKey = normalizeApiKey(document.getElementById('key-openai')?.value || '');
  state.settings.anthropicApiKey = normalizeApiKey(document.getElementById('key-anthropic')?.value || '');
  state.settings.elevenlabsApiKey = normalizeApiKey(document.getElementById('key-elevenlabs')?.value || '');
  const customCtxInput = document.getElementById('setting-ai-custom-context');
  if (customCtxInput && typeof uxAssistantController?.setCustomContext === 'function') {
    uxAssistantController.setCustomContext(customCtxInput.value || '');
  }
  const lockEl = document.getElementById('setting-app-lock-enabled');
  if (lockEl) state.settings.appLockEnabled = Boolean(lockEl.checked);
  if (prevGemini !== state.settings.geminiApiKey) {
    clearCachedGeminiSurface(state.settings.geminiApiKey);
    ui._shownCloudTtsFallbackHint = false;
  }
  const goalInputVal = document.getElementById('setting-daily-goal')?.value;
  if (goalInputVal !== undefined && goalInputVal !== '') {
    applyDailyGoalChange(goalInputVal, { rebuildDeck: true, silent: true });
  }
  const timeBudgetVal = document.getElementById('setting-daily-time-budget')?.value;
  if (timeBudgetVal !== undefined) {
    state.settings.dailyTimeBudgetMinutes = Math.max(0, Math.round(Number(timeBudgetVal) || 0));
  }
  state.settings.simulateFailure = document.getElementById('setting-simulate').value;
  state.settings.speechLang = document.getElementById('setting-speech-lang').value;
  state.settings.speechRate = Number(document.getElementById('setting-speech-rate').value) || 0.95;
  state.settings.preferredVoiceName = document.getElementById('setting-voice-name')?.value || '';
  state.settings.ttsRouting = {
    vocab: document.getElementById('setting-tts-vocab')?.value || 'ai',
    examples: document.getElementById('setting-tts-examples')?.value || 'ai',
    podcast: document.getElementById('setting-tts-podcast')?.value || 'ai',
    reader: document.getElementById('setting-tts-reader')?.value || 'standard',
  };
  const einkHwEl = document.getElementById('setting-eink-handwriting');
  if (einkHwEl) state.settings.einkHandwriting = !!einkHwEl.checked;
  state.settings.autoLoadImage = document.getElementById('setting-autoload-img').checked;
  state.settings.autoSpeak = document.getElementById('setting-autospeak').checked;
  persistState();
  if (!silent) renderAll();
}

async function runFallbackDiagnostics() {
  saveSettingsFromModal();
  const out = document.getElementById('fallback-test-output');
  out.classList.remove('hidden');
  out.textContent = 'Starte künstlichen Fallback-Test für Bild, Text & Audio…';

  const sampleWord = getAllVocab()[0];

  const simSettings = {
    ...state.settings,
    simulateFailure:
      state.settings.simulateFailure === 'none'
        ? 'all_offline'
        : state.settings.simulateFailure,
  };

  const [imgRes, textRes, ttsRes] = await Promise.all([
    routeImage(sampleWord, simSettings),
    routeMnemonicExplanation(sampleWord, simSettings),
    routeTTS(sampleWord.word, simSettings),
  ]);

  // Zeige das Ergebnis direkt im Status-Badge
  updateRouterStatus(imgRes.badge, imgRes.stage, [
    `[Test-Modus: ${simSettings.simulateFailure}]`,
    ...imgRes.trace,
    ...textRes.trace,
    ...ttsRes.trace,
  ]);

  out.textContent = [
    `Fallback-Test für "${sampleWord.word}" (Modus: ${simSettings.simulateFailure})`,
    '',
    `[Bild-Kette] → ${imgRes.badge} (Stufe ${imgRes.stage})`,
    ...imgRes.trace.map((t) => `   • ${t}`),
    '',
    `[Text-Kette] → ${textRes.badge} (Stufe ${textRes.stage})`,
    ...textRes.trace.map((t) => `   • ${t}`),
    '',
    `[Audio-Kette] → ${ttsRes.badge} (Stufe ${ttsRes.stage})`,
    ...ttsRes.trace.map((t) => `   • ${t}`),
  ].join('\n');
}

// ============================================================================
// STATS DASHBOARD MODAL
// ============================================================================

const STREAK_MONTH_NAMES = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
const STREAK_WEEKDAYS_LONG = [
  'Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag',
];

function parseLocalDateKey(key) {
  const parts = String(key || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return new Date();
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function makeLocalDateKey(year, monthZero, day) {
  return `${year}-${String(monthZero + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function renderStreakPage() {
  const stage = document.getElementById('streak-page-stage');
  if (!stage) return;

  const todayKey = getTodayKey();
  const todayDate = parseLocalDateKey(todayKey);

  if (!ui.streakViewMonth) {
    ui.streakViewMonth = { year: todayDate.getFullYear(), month: todayDate.getMonth() };
  }
  if (!ui.streakSelectedDate || !/^\d{4}-\d{2}-\d{2}$/.test(ui.streakSelectedDate)) {
    ui.streakSelectedDate = todayKey;
  }

  const vocabList = getAllVocab();
  const calendarLog =
    typeof vocabCalendarController?.getSnapshot === 'function' ? vocabCalendarController.getSnapshot() : {};
  const todayWidget = getWidgetDailyWordsSnapshot();
  const loopItems =
    typeof dailyLoopController?.getTodayLoopItems === 'function' ? dailyLoopController.getTodayLoopItems() : [];
  const plannedToday = [
    ...(loopItems || []).map((it) => it?.word).filter(Boolean),
    ...(todayWidget?.words || []).map((it) => it?.word).filter(Boolean),
  ];

  const snap = buildStreakCalendarSnapshot({
    streak: state.streak || {},
    progress: state.progress || {},
    vocabList,
    calendarLog,
    todayPlannedWords: plannedToday,
    todayKey,
  });

  const viewYear = ui.streakViewMonth.year;
  const viewMonth = ui.streakViewMonth.month;
  const monthLabel = `${STREAK_MONTH_NAMES[viewMonth]} ${viewYear}`;
  const monthShortName = STREAK_MONTH_NAMES[viewMonth];
  const monthDoneCount = snap.countDoneInMonth(viewYear, viewMonth);

  const firstDay = new Date(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const leadingBlanks = (firstDay.getDay() + 6) % 7;

  let cellsHtml = '';
  for (let i = 0; i < leadingBlanks; i++) {
    cellsHtml += '<div class="streak-cal-cell" aria-hidden="true"></div>';
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const key = makeLocalDateKey(viewYear, viewMonth, day);
    const done = snap.doneDates.has(key);
    const isToday = key === todayKey;
    const isFuture = key > todayKey;
    const isSelected = key === ui.streakSelectedDate;

    const classes = ['streak-cal-day'];
    if (done) classes.push('is-done');
    else if (isToday) classes.push('is-today-open');
    else if (isFuture) classes.push('is-future');
    else classes.push('is-inactive');
    if (isSelected) classes.push('is-selected');

    cellsHtml += `<div class="streak-cal-cell"><button type="button" class="${classes.join(' ')}" data-streak-date="${key}">${day}</button></div>`;
  }

  const detail = snap.getDayDetail(ui.streakSelectedDate);
  const selDateObj = parseLocalDateKey(detail.key);
  const detailHeading = `${STREAK_WEEKDAYS_LONG[selDateObj.getDay()]}, ${selDateObj.getDate()}. ${STREAK_MONTH_NAMES[selDateObj.getMonth()]}`;

  const translationByWord = new Map();
  for (const v of vocabList || []) {
    if (v?.word && v?.translation) {
      translationByWord.set(String(v.word).trim().toLowerCase(), String(v.translation).trim());
    }
  }
  const wordsHtml = detail.words.length
    ? `<ul class="streak-detail-words">${detail.words
        .map((w) => {
          const tr = translationByWord.get(String(w).trim().toLowerCase());
          return `<li>${escapeHtml(w)}${tr ? ` <span class="muted">— ${escapeHtml(tr)}</span>` : ''}</li>`;
        })
        .join('')}</ul>`
    : '';

  stage.innerHTML = `
    <div class="streak-reading-column">
      <section class="streak-hero-block" aria-label="Aktuelle Lernserie">
        <div class="streak-hero-row">
          <h1 class="streak-hero-count" id="streak-hero-count">${snap.streakDays} ${snap.streakDays === 1 ? 'Tag' : 'Tage'}</h1>
          <button
            type="button"
            class="streak-toggle-pill ${snap.completedToday ? 'is-done' : ''}"
            id="streak-today-action-btn"
          >${snap.completedToday ? 'Heute erledigt' : 'Heute abschließen'}</button>
        </div>
        <div class="streak-meta-line">
          <span>Längste Serie <strong>${snap.longestStreak} ${snap.longestStreak === 1 ? 'Tag' : 'Tage'}</strong></span>
          <span><strong>${monthDoneCount} ${monthDoneCount === 1 ? 'Tag' : 'Tage'}</strong> im ${escapeHtml(monthShortName)}</span>
          <button type="button" class="streak-stats-link" id="streak-open-stats-link">Detail-Statistiken →</button>
        </div>
      </section>

      <section class="streak-calendar-block" aria-label="Monatskalender">
        <div class="streak-cal-header">
          <h2 class="streak-cal-title">${escapeHtml(monthLabel)}</h2>
          <div class="streak-cal-nav">
            <button type="button" class="streak-cal-nav-btn" id="streak-prev-month-btn" aria-label="Vorheriger Monat">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path stroke-linecap="round" stroke-linejoin="round" d="M15 18l-6-6 6-6"/></svg>
            </button>
            <button type="button" class="streak-cal-nav-btn" id="streak-next-month-btn" aria-label="Nächster Monat">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>
            </button>
          </div>
        </div>

        <div class="streak-cal-weekdays" aria-hidden="true">
          <div class="streak-cal-weekday">Mo</div>
          <div class="streak-cal-weekday">Di</div>
          <div class="streak-cal-weekday">Mi</div>
          <div class="streak-cal-weekday">Do</div>
          <div class="streak-cal-weekday">Fr</div>
          <div class="streak-cal-weekday">Sa</div>
          <div class="streak-cal-weekday">So</div>
        </div>

        <div class="streak-cal-grid">${cellsHtml}</div>
      </section>

      <section class="streak-detail-block" aria-live="polite">
        <div class="streak-detail-head">
          <div class="streak-detail-date">${escapeHtml(detailHeading)}</div>
          <div class="streak-detail-status ${detail.done ? 'is-done' : ''}">${escapeHtml(detail.statusLabel)}</div>
        </div>
        <p class="streak-detail-note">${escapeHtml(detail.note)}</p>
        ${wordsHtml}
      </section>
    </div>
  `;

  stage.querySelector('#streak-today-action-btn')?.addEventListener('click', () => {
    ui.rootMode = 'vocab';
    switchToTab('today');
    window.__toggleVocabFocusMode?.(true);
  });

  stage.querySelector('#streak-open-stats-link')?.addEventListener('click', () => {
    openStatsModal();
  });

  stage.querySelector('#streak-prev-month-btn')?.addEventListener('click', () => {
    const prev = new Date(viewYear, viewMonth - 1, 1);
    ui.streakViewMonth = { year: prev.getFullYear(), month: prev.getMonth() };
    renderStreakPage();
  });

  stage.querySelector('#streak-next-month-btn')?.addEventListener('click', () => {
    const next = new Date(viewYear, viewMonth + 1, 1);
    ui.streakViewMonth = { year: next.getFullYear(), month: next.getMonth() };
    renderStreakPage();
  });

  stage.querySelectorAll('.streak-cal-day[data-streak-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.streakSelectedDate = btn.dataset.streakDate;
      renderStreakPage();
    });
  });
}

function openStatsModal() {
  const modal = document.getElementById('stats-modal');
  const body = document.getElementById('stats-modal-body');
  const subtitle = document.getElementById('stats-modal-subtitle');
  if (!modal || !body) return;

  const vocab = getAllVocab();
  const total = vocab.length;
  let mastered = 0;
  let learning = 0;
  let hard = 0;
  let falseFriends = 0;
  let falseFriendsMastered = 0;

  const byLevel = Object.fromEntries(CEFR_LEVELS.map((l) => [l, { total: 0, mastered: 0, learning: 0 }]));
  const posOrder = ['Nomen', 'Verb', 'Adjektiv', 'Adverb'];
  const byPos = Object.fromEntries(posOrder.map((p) => [p, { total: 0, mastered: 0 }]));

  let activeCount = 0;
  let passiveKnownCount = 0;
  const tempoMedianSec = calcMedianSec(loadTempoSamples());
  const slowCorrectWords = [];

  for (const w of vocab) {
    const entry = state.progress[w.id];
    const st = entry?.status || 'new';
    const isMastered = st === 'mastered';
    const isLearning = st === 'learning';
    if (isMastered) mastered++;
    else if (isLearning) learning++;
    if ((entry?.timesAgain || 0) > 0 && !isMastered) hard++;
    if (entry?.vocabScope === 'active') activeCount++;
    else if (isMastered || isLearning) passiveKnownCount++;

    const lastSec = Number(entry?.lastRetrievalSec);
    if (entry?.isLastSlowCorrect || (Number.isFinite(lastSec) && lastSec > tempoMedianSec * 1.8 && (entry?.slowCorrectCount || 0) > 0)) {
      slowCorrectWords.push({
        word: w.word,
        sec: Number.isFinite(lastSec) && lastSec > 0 ? lastSec : null,
        count: Number(entry?.slowCorrectCount || 1),
      });
    }

    const mn = (state.customMnemonics?.[w.id] || w.mnemonic || '').toLowerCase();
    if (mn.includes('falscher freund')) {
      falseFriends++;
      if (isMastered) falseFriendsMastered++;
    }

    if (byLevel[w.level]) {
      byLevel[w.level].total++;
      if (isMastered) byLevel[w.level].mastered++;
      else if (isLearning) byLevel[w.level].learning++;
    }
    if (!byPos[w.pos]) byPos[w.pos] = { total: 0, mastered: 0 };
    byPos[w.pos].total++;
    if (isMastered) byPos[w.pos].mastered++;
  }

  const pct = total ? Math.round((mastered / total) * 100) : 0;
  const cachedImgs = Object.keys(state.imageCache || {}).length;
  const customMnCount = Object.keys(state.customMnemonics || {}).length;
  const today = getTodayKey();
  const dailyGoal = clampDailyGoal(state.settings.dailyLimit);
  const reviewedToday = state.streak?.todayDate === today ? state.streak.reviewedToday || 0 : 0;

  // 7-Tage FSRS-6 Wiederholungs-Vorschau (Heute inkl. überfällig + nächste 6 Tage)
  const forecast = [];
  const baseDate = new Date();
  baseDate.setHours(0, 0, 0, 0);
  const weekdayShort = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(baseDate.getTime() + offset * 86400000);
    const key = d.toISOString().slice(0, 10);
    forecast.push({
      offset,
      key,
      label: offset === 0 ? 'Heute' : offset === 1 ? 'Morgen' : weekdayShort[d.getDay()],
      count: 0,
    });
  }
  const forecastMap = new Map(forecast.map((f) => [f.key, f]));
  for (const w of vocab) {
    const entry = state.progress[w.id];
    if (entry?.status === 'learning' && entry?.nextDueAt) {
      if (entry.nextDueAt <= today) {
        forecast[0].count++;
      } else if (forecastMap.has(entry.nextDueAt)) {
        forecastMap.get(entry.nextDueAt).count++;
      }
    }
  }
  const maxForecast = Math.max(1, ...forecast.map((f) => f.count));

  if (subtitle) {
    subtitle.textContent = `${total} Vokabeln im Bestand · ${mastered} gekonnt (${pct}%) · ${activeCount} Aktiv · ${passiveKnownCount} Passiv`;
  }

  body.innerHTML = `
    <div class="stats-kpi-grid">
      <div class="stats-kpi-card">
        <strong>${mastered} <span style="font-size:0.82rem;color:var(--emerald)">(${pct}%)</span></strong>
        <small>Gekonnt</small>
      </div>
      <div class="stats-kpi-card">
        <strong>${activeCount} / ${passiveKnownCount}</strong>
        <small>Aktiv vs. Passiv</small>
      </div>
      <div class="stats-kpi-card">
        <strong>${getUnifiedStreakSnapshot().streakDays} ${getUnifiedStreakSnapshot().streakDays === 1 ? 'Tag' : 'Tage'}</strong>
        <small>${getUnifiedStreakSnapshot().completedToday ? 'Heute erledigt ✓' : 'Heute noch offen'} · ${reviewedToday} Aktionen (${learning} am Lernen)</small>
      </div>
      <div class="stats-kpi-card">
        <strong>${falseFriendsMastered}/${falseFriends}</strong>
        <small>Falsche Freunde</small>
      </div>
    </div>

    ${slowCorrectWords.length
      ? `<div class="settings-section">
      <h3>Wackelige Karten (${slowCorrectWords.length})</h3>
      <p class="muted" style="margin:0 0 8px;">Richtig beantwortet, aber über 1,8× deinem Median (${tempoMedianSec.toFixed(1).replace('.', ',')} s). FSRS bleibt unverändert.</p>
      <div class="btn-row" style="flex-wrap:wrap;gap:6px;">
        ${slowCorrectWords
          .slice()
          .sort((a, b) => (b.sec || 0) - (a.sec || 0))
          .slice(0, 8)
          .map((item) => `<span class="nas-vault-chip">${escapeHtml(item.word)}${item.sec ? ` · ${item.sec.toFixed(1).replace('.', ',')} s` : ''}</span>`)
          .join('')}
      </div>
    </div>`
      : ''}

    <div class="settings-section">
      <h3>7-Tage FSRS-6 Wiederholungs-Vorschau</h3>
      <div class="sm2-forecast-grid" id="sm2-forecast-grid">
        ${forecast
          .map((f) => {
            const hPct = f.count > 0 ? Math.max(14, Math.round((f.count / maxForecast) * 100)) : 4;
            const isToday = f.offset === 0;
            const canLaunch = isToday && f.count > 0;
            return `
              <button
                type="button"
                class="sm2-forecast-col ${canLaunch ? 'clickable' : ''}"
                ${canLaunch ? 'data-launch-due-today="1"' : 'disabled'}
                title="${f.label} (${f.key}): ${f.count} fällige Karte(n)${canLaunch ? ' — Klicken zum sofort Üben!' : ''}"
              >
                <span class="sm2-forecast-val">${f.count}</span>
                <div class="sm2-forecast-bar-wrap">
                  <div class="sm2-forecast-bar-fill ${isToday && f.count > 0 ? 'due-today' : ''}" style="height:${hPct}%"></div>
                </div>
                <span class="sm2-forecast-day">${escapeHtml(f.label)}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>

    <div class="settings-section">
      <h3>Fortschritt nach CEFR-Level (Klick → Wortliste)</h3>
      <div class="stats-breakdown-list">
        ${CEFR_LEVELS.map((lvl) => {
          const d = byLevel[lvl];
          const p = d.total ? Math.round((d.mastered / d.total) * 100) : 0;
          return `
            <button type="button" class="stats-row-btn" data-jump-level="${lvl}">
              <div class="stats-row-top">
                <span><span class="cefr-badge level-${lvl}">${lvl}</span> · ${d.mastered} / ${d.total} gemeistert${d.learning ? ` · ${d.learning} am Lernen` : ''}</span>
                <span class="muted">${p}%</span>
              </div>
              <div class="stats-row-bar"><div class="stats-row-fill" style="width:${p}%"></div></div>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <div class="settings-section">
      <h3>Wortarten-Verteilung (Klick → Wortliste)</h3>
      <div class="stats-breakdown-list">
        ${Object.entries(byPos)
          .filter(([, d]) => d.total > 0)
          .map(([pos, d]) => {
            const p = d.total ? Math.round((d.mastered / d.total) * 100) : 0;
            return `
              <button type="button" class="stats-row-btn" data-jump-pos="${escapeHtml(pos)}">
                <div class="stats-row-top">
                  <span>${escapeHtml(pos)} · ${d.mastered} / ${d.total} gemeistert</span>
                  <span class="muted">${p}%</span>
                </div>
                <div class="stats-row-bar"><div class="stats-row-fill pos-fill" style="width:${p}%"></div></div>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>

    <p class="muted" style="font-size:0.76rem;margin:0;">
      Lokal gespeichert: ${cachedImgs} Merkbilder im Cache · ${customMnCount} eigene Eselsbrücken · ${state.customWords.length} eigene Vokabeln
    </p>
  `;

  body.querySelector('[data-launch-due-today]')?.addEventListener('click', () => {
    modal.classList.add('hidden');
    ui.activeTab = 'daily';
    document.getElementById('practice-due-btn')?.click();
  });

  body.querySelectorAll('[data-jump-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = 'manager';
      ui.managerLevel = btn.dataset.jumpLevel;
      ui.managerPos = 'ALL';
      ui.managerStatus = 'all';
      ui.managerQuery = '';
      ui.managerVisibleCount = 40;
      document.getElementById('manager-search').value = '';
      document.getElementById('manager-level-select').value = ui.managerLevel;
      document.getElementById('manager-pos-select').value = 'ALL';
      modal.classList.add('hidden');
      renderAll();
    });
  });

  body.querySelectorAll('[data-jump-pos]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = 'manager';
      ui.managerPos = btn.dataset.jumpPos;
      ui.managerLevel = 'ALL';
      ui.managerStatus = 'all';
      ui.managerQuery = '';
      ui.managerVisibleCount = 40;
      document.getElementById('manager-search').value = '';
      document.getElementById('manager-level-select').value = 'ALL';
      document.getElementById('manager-pos-select').value = ui.managerPos;
      modal.classList.add('hidden');
      renderAll();
    });
  });

  modal.classList.remove('hidden');
}

// ============================================================================
// TAB 3: UNENDLICH TIEFE AKKORDEON-ORDNERSTRUKTUR + VOLLER EDITOR + LIVE-JSON
// ============================================================================

function renderFolders() {
  const stage = document.getElementById('folder-tree-stage');
  if (!stage) return;
  const folders = getAllFolders();
  const rootId = getRootFolderId(folders);
  if (!ui.activeFolderId || !getFolderById(folders, ui.activeFolderId)) {
    ui.activeFolderId = rootId;
  }

  const deckSources = buildDeckSourcesCatalog({
    allVocabUnfiltered: getAllVocab({ includeDisabled: true }),
    progress: state.progress,
    disabledDeckSources: state.settings.disabledDeckSources || [],
    getLanguageName: (code) =>
      getLanguageMeta(code, { customLanguages: getCustomLanguages(), settings: state.settings }).nameDe,
  });

  const deepToggleBtn = document.getElementById('folders-demo-deep-btn');
  if (deepToggleBtn) {
    deepToggleBtn.textContent = ui.oxfordSubtopicsExpanded ? 'Kompakte Datei-Ansicht' : 'Oxford-Unterthemen';
  }

  renderRecursiveFolderTree({
    container: stage,
    folders,
    activeFolderId: ui.activeFolderId,
    vocabList: getAllVocab(),
    progress: state.progress,
    searchQuery: ui.folderSearchQuery || '',
    oxfordExpanded: !!ui.oxfordSubtopicsExpanded,
    deckSources,
    callbacks: {
      onToggleOxfordExpanded: (expanded) => {
        ui.oxfordSubtopicsExpanded = Boolean(expanded);
        if (!expanded) ui.activeFolderId = rootId;
        renderFolders();
      },
      onTrainDeckSource: (sourceId) => {
        // Ensure source is enabled, switch to daily training directly
        const curDisabled = Array.isArray(state.settings.disabledDeckSources)
          ? state.settings.disabledDeckSources
          : [];
        if (curDisabled.includes(sourceId)) {
          state.settings.disabledDeckSources = curDisabled.filter((id) => id !== sourceId);
        }
        state.settings.dailyFolderId = 'ALL';
        state.settings.selectedLevels = [...CEFR_LEVELS];
        ensureDailyDeck(true);
        persistState();
        switchToTab('daily-classic');
        const matched = deckSources.find((s) => s.sourceId === sourceId);
        showToast(`Training für „${matched?.label || 'Vokabeldatei'}“ gestartet`);
      },
      onOpenDeckSourcesSettings: () => {
        openSettingsModal();
        activateSettingsTab('learning');
        requestAnimationFrame(() => {
          document.getElementById('deck-sources-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      },
      onToggleFolder: (folderId) => {
        const cur = getFolderById(folders, folderId);
        if (!cur) return;
        // Echtes Auto-Collapse-Akkordeon: Klick auf bereits aktiven Ordner klappt auf Elternordner ein;
        // Klick auf jeden anderen (z. B. Geschwister-)Ordner öffnet nur dessen Pfad und klappt alle Geschwister + Unterbäume ein!
        if (ui.activeFolderId === folderId && cur.parentId) {
          ui.activeFolderId = cur.parentId;
        } else {
          ui.activeFolderId = folderId;
        }
        const folderLevels = inferCefrLevelsFromFolderId(ui.activeFolderId);
        if (folderLevels.length) ensureOxfordLevelsLoaded({ levels: folderLevels });
        renderFolders();
      },
      onSelectFolder: (folderId, opts = {}) => {
        ui.activeFolderId = folderId;
        if (opts.expandOxford) ui.oxfordSubtopicsExpanded = true;
        if (opts.clearSearch) {
          ui.folderSearchQuery = '';
          const inp = document.getElementById('folder-search-input');
          if (inp) inp.value = '';
        }
        const folderLevels = inferCefrLevelsFromFolderId(folderId);
        if (folderLevels.length) ensureOxfordLevelsLoaded({ levels: folderLevels });
        renderFolders();
      },
      onTrainFolderDaily: (folderId) => {
        const folderLevels = inferCefrLevelsFromFolderId(folderId);
        if (folderLevels.length) ensureOxfordLevelsLoaded({ levels: folderLevels });
        state.settings.dailyFolderId = folderId;
        state.settings.selectedLevels = [...CEFR_LEVELS];
        ensureDailyDeck(true);
        persistState();
        switchToTab('daily-classic');
        showToast(`Tagesdeck für „${getFolderById(folders, folderId)?.name || 'Ordner'}“ gestartet`);
      },
      onTrainFolderTriage: (folderId) => {
        ui.triageFolderId = folderId;
        ui.triageLevels = [...CEFR_LEVELS];
        switchToTab('triage');
        showToast(`Schnell-Sortierung für „${getFolderById(folders, folderId)?.name || 'Ordner'}“ gestartet`);
      },
      onCreateSubfolder: (parentId) => openFolderActionModal('create', parentId),
      onCreateWordInFolder: (folderId) => openVocabEditor(null, folderId),
      onExportFolder: (folderId) => {
        const target = getFolderById(folders, folderId);
        const subtreeIds = getDescendantIds(folders, folderId);
        const subtreeFolders = folders.filter((f) => subtreeIds.has(f.id));
        const subtreeWords = getAllVocab().filter((w) => subtreeIds.has(resolveWordFolderId(w, folders)));
        const payload = {
          exportedAt: new Date().toISOString(),
          folderPath: getFolderPathLabel(folders, folderId),
          rootFolderId: folderId,
          folders: subtreeFolders,
          wordCount: subtreeWords.length,
          words: subtreeWords.map((w) => ({
            ...w,
            progress: state.progress[w.id] || null,
          })),
        };
        const slug = (target?.name || folderId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `oxford5000-ordner-${slug || 'export'}-${subtreeWords.length}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`⬇ Ordner „${target?.name || folderId}“ (${subtreeWords.length} Vokabeln) als JSON exportiert`);
      },
      onRenameFolder: (folderId) => openFolderActionModal('rename', folderId),
      onMoveFolder: (folderId) => openFolderActionModal('move', folderId),
      onDeleteFolder: (folderId) => {
        const curFolders = getAllFolders();
        const curRootId = getRootFolderId(curFolders);
        if (folderId === curRootId) return;
        const target = getFolderById(curFolders, folderId);
        if (!target) return;
        const fallbackParent = target.parentId || curRootId;
        // Unterordner & manuell zugewiesene Wörter sicher eine Ebene nach oben verschieben
        for (const f of curFolders) {
          if (f.parentId === folderId) {
            const customMatch = (state.customFolders || []).find((cf) => cf.id === f.id);
            if (customMatch) {
              customMatch.parentId = fallbackParent;
            } else {
              if (!state.folderOverrides) state.folderOverrides = {};
              state.folderOverrides[f.id] = {
                ...(state.folderOverrides[f.id] || {}),
                parentId: fallbackParent,
              };
            }
          }
        }
        for (const [wid, ov] of Object.entries(state.wordOverrides || {})) {
          if (ov?.folderId === folderId) ov.folderId = fallbackParent;
        }
        for (const cw of state.customWords || []) {
          if (cw.folderId === folderId) cw.folderId = fallbackParent;
        }
        // Falls Basis-Wörter explizit in diesem gelöschten Ordner lagen, auf Elternordner umhängen
        for (const bw of baseVocab) {
          if (bw.folderId === folderId && !state.wordOverrides?.[bw.id]?.folderId) {
            if (!state.wordOverrides) state.wordOverrides = {};
            state.wordOverrides[bw.id] = {
              ...(state.wordOverrides[bw.id] || {}),
              folderId: fallbackParent,
            };
          }
        }
        state.customFolders = (state.customFolders || []).filter((f) => f.id !== folderId);
        if (baseFolders.some((bf) => bf.id === folderId)) {
          if (!Array.isArray(state.deletedFolderIds)) state.deletedFolderIds = [];
          if (!state.deletedFolderIds.includes(folderId)) state.deletedFolderIds.push(folderId);
        }
        if (state.folderOverrides?.[folderId]) delete state.folderOverrides[folderId];
        if (ui.activeFolderId === folderId) ui.activeFolderId = fallbackParent;
        if (state.settings.dailyFolderId === folderId) state.settings.dailyFolderId = 'ALL';
        persistState();
        renderAll();
        showToast(`Ordner „${target.name}“ gelöscht (Inhalte nach oben verschoben)`);
      },
      onSpeakWord: (word, lang) => handleSpeak(word, 'vocab', lang),
      onEditWord: (wordId) => openVocabEditor(wordId),
      onDropWordIntoFolder: (wordId, targetFolderId) => {
        if (!state.wordOverrides) state.wordOverrides = {};
        state.wordOverrides[wordId] = {
          ...(state.wordOverrides[wordId] || {}),
          folderId: targetFolderId,
        };
        const w = getVocabById(wordId);
        const f = getFolderById(getAllFolders(), targetFolderId);
        persistState();
        renderFolders();
        showToast(`„${w?.word || wordId}“ verschoben nach „${f?.name || targetFolderId}“`);
      },
    },
  });
}

function openFolderActionModal(mode, targetId) {
  const modal = document.getElementById('folder-action-modal');
  const titleEl = document.getElementById('folder-modal-title');
  const subEl = document.getElementById('folder-modal-subtitle');
  const nameWrap = document.getElementById('fm-name-wrap');
  const iconWrap = document.getElementById('fm-icon-wrap');
  const parentWrap = document.getElementById('fm-parent-wrap');
  const nameInp = document.getElementById('fm-name');
  const iconInp = document.getElementById('fm-icon');
  const parentSel = document.getElementById('fm-parent-select');
  const folders = getAllFolders();
  const target = getFolderById(folders, targetId);

  document.getElementById('fm-mode').value = mode;
  document.getElementById('fm-target-id').value = targetId;

  if (mode === 'create') {
    titleEl.textContent = 'Neuen Unterordner erstellen';
    subEl.textContent = `Wird angelegt unter: ${getFolderPathLabel(folders, targetId)}`;
    nameWrap.classList.remove('hidden');
    iconWrap.classList.remove('hidden');
    parentWrap.classList.add('hidden');
    nameInp.value = '';
    iconInp.value = '📁';
  } else if (mode === 'rename') {
    titleEl.textContent = 'Ordner umbenennen';
    subEl.textContent = getFolderPathLabel(folders, targetId);
    nameWrap.classList.remove('hidden');
    iconWrap.classList.remove('hidden');
    parentWrap.classList.add('hidden');
    nameInp.value = target?.name || '';
    iconInp.value = target?.icon || '📁';
  } else if (mode === 'move') {
    titleEl.textContent = '⇄ Ordner verschieben';
    subEl.textContent = `Verschiebe „${target?.name || ''}“ in einen neuen Elternordner`;
    nameWrap.classList.add('hidden');
    iconWrap.classList.add('hidden');
    parentWrap.classList.remove('hidden');
    const opts = buildFolderOptions(folders).filter((o) =>
      canMoveFolder(folders, targetId, o.id)
    );
    parentSel.innerHTML = opts
      .map(
        (o) =>
          `<option value="${escapeHtml(o.id)}" ${o.id === target?.parentId ? 'selected' : ''}>${escapeHtml(
            o.indentLabel
          )}</option>`
      )
      .join('');
  }

  modal.classList.remove('hidden');
  if (mode !== 'move') nameInp.focus();
}

function openVocabEditor(wordId = null, presetFolderId = null) {
  const modal = document.getElementById('vocab-editor-modal');
  const existing = wordId ? getVocabById(wordId) : null;
  const entry = existing ? state.progress[existing.id] : null;
  const folders = getAllFolders();
  const targetLang = normalizeLangCode(existing?.language || getPrimaryLearningLang(), getPrimaryLearningLang());
  populateLanguageSelects(targetLang);

  document.getElementById('vocab-editor-title').textContent = existing
    ? `Vokabel bearbeiten: ${existing.word}`
    : 'Neue Vokabel anlegen (Manuell & KI-Co-Pilot)';
  document.getElementById('ed-word-id').value = existing?.id || '';
  document.getElementById('ed-word').value = existing?.word || '';
  document.getElementById('ed-phonetic').value = existing?.phonetic || '';
  const edLangEl = document.getElementById('ed-lang');
  if (edLangEl) edLangEl.value = targetLang;
  document.getElementById('ed-pos').value = existing?.pos || 'Verb';
  document.getElementById('ed-level').value = existing?.level || 'B2';
  document.getElementById('ed-translation').value = existing?.translation || '';
  document.getElementById('ed-status').value = entry?.status || 'new';
  document.getElementById('ed-scope').value = entry?.vocabScope || 'passive';
  document.getElementById('ed-example').value = existing?.example || '';
  document.getElementById('ed-mnemonic').value =
    (existing && state.customMnemonics?.[existing.id]) || existing?.mnemonic || '';
  document.getElementById('ed-image-prompt').value = existing?.imagePrompt || '';
  document.getElementById('ed-custom-img-url').value = existing?.customImageUrl || '';
  document.getElementById('ed-custom-svg').value = '';
  document.getElementById('ed-img-file').value = '';

  const folderSel = document.getElementById('ed-folder');
  const targetFolder = existing?.folderId || presetFolderId || ui.activeFolderId || getRootFolderId(folders);
  folderSel.innerHTML = buildFolderOptions(folders)
    .map(
      (o) =>
        `<option value="${escapeHtml(o.id)}" ${o.id === targetFolder ? 'selected' : ''}>${escapeHtml(
          o.indentLabel
        )}</option>`
    )
    .join('');

  const previewEl = document.getElementById('ed-img-preview');
  const previewUrl = existing?.customImageUrl || (existing && state.imageCache[existing.id]?.url) || '';
  if (previewUrl) {
    previewEl.innerHTML = `<img src="${escapeHtml(previewUrl)}" alt="Vorschau" />`;
    previewEl.classList.remove('hidden');
  } else {
    previewEl.innerHTML = '';
    previewEl.classList.add('hidden');
  }

  const logBox = document.getElementById('ed-review-log-box');
  const logs = Array.isArray(entry?.reviewLog) ? entry.reviewLog : [];
  if (logs.length > 0) {
    logBox.classList.remove('hidden');
    logBox.innerHTML = `<strong>Spaced-Repetition-Verlauf (${logs.length} Abfragen):</strong><br />${logs
      .slice(-6)
      .reverse()
      .map(
        (r) =>
          `${r.outcome === 'fail' ? 'Nochmal' : r.outcome === 'perfect' ? 'Abgehakt' : 'OK'} · ${formatShortTimestamp(
            r.at
          )} (${escapeHtml(r.mode || 'card')})`
      )
      .join(' &nbsp;|&nbsp; ')}`;
  } else {
    logBox.classList.add('hidden');
    logBox.innerHTML = '';
  }

  document.getElementById('ed-delete-word-btn').classList.toggle('hidden', !existing);
  modal.classList.remove('hidden');
  document.getElementById('ed-word').focus();
}

function openJsonEditor() {
  const modal = document.getElementById('json-editor-modal');
  const ta = document.getElementById('json-editor-textarea');
  const statusEl = document.getElementById('json-status-msg');
  const mergedFolders = getAllFolders();
  const snapshot = {
    meta: {
      app: 'Oxford 5000 Transparent Trainer',
      architecture: 'Hardcoded Engine + Softcoded JSON (data/folders.json & data/vocab.json) + localStorage ID-Merge',
      exportedAt: new Date().toISOString(),
      baseFolderCount: baseFolders.length,
      baseVocabCount: baseVocab.length,
      totalMergedFolders: mergedFolders.length,
      totalMergedVocab: getAllVocab().length,
    },
    folders: mergedFolders,
    customFolders: state.customFolders || [],
    folderOverrides: state.folderOverrides || {},
    deletedFolderIds: state.deletedFolderIds || [],
    customWords: state.customWords || [],
    wordOverrides: state.wordOverrides || {},
    deletedWordIds: state.deletedWordIds || [],
    customMnemonics: state.customMnemonics || {},
    progress: state.progress || {},
    streak: state.streak || {},
    antiShelfHelp: antiShelfHelpController.getSnapshot(),
    dopamineFeed: dopamineFeedController.getSnapshot(),
    settings: {
      ...state.settings,
      // Sensible Keys im Editor-Vorschau-Text nicht versehentlich preisgeben, außer sie sind leer
      geminiApiKey: state.settings.geminiApiKey ? '***SAVED***' : '',
      googleTtsApiKey: state.settings.googleTtsApiKey ? '***SAVED***' : '',
      openaiApiKey: state.settings.openaiApiKey ? '***SAVED***' : '',
      anthropicApiKey: state.settings.anthropicApiKey ? '***SAVED***' : '',
      elevenlabsApiKey: state.settings.elevenlabsApiKey ? '***SAVED***' : '',
    },
  };
  ta.value = JSON.stringify(snapshot, null, 2);
  const streakInput = document.getElementById('json-streak-input');
  if (streakInput) streakInput.value = String(Math.max(0, Number(state.streak?.count || 0)));
  const searchInput = document.getElementById('json-search-input');
  if (searchInput) searchInput.value = '';
  const searchCount = document.getElementById('json-search-count');
  if (searchCount) searchCount.textContent = '0 / 0';
  if (statusEl) {
    statusEl.textContent = `✓ Gültiges JSON · ${mergedFolders.length} Ordner (${baseFolders.length} Softcode) · ${Object.keys(state.progress || {}).length} Lernstände`;
  }
  modal.classList.remove('hidden');
}

// ============================================================================
// RENDER ALL & EVENT WIRING
// ============================================================================

const abiturController = createAbiturController({
  getSettings: () => state.settings,
  getAllVocab,
  getProgress: () => state.progress || {},
  getActiveLanguages,
  getCustomLanguages,
  getVocabStats: () => {
    const vocab = getAllVocab();
    const remainingAll = vocab.filter((w) => state.progress[w.id]?.status !== 'mastered').length;
    const remainingB2C1 = vocab.filter(
      (w) => (w.level === 'B2' || w.level === 'C1') && state.progress[w.id]?.status !== 'mastered'
    ).length;
    const today = getTodayKey();
    const reviewedToday = state.streak?.todayDate === today ? state.streak.reviewedToday || 0 : 0;
    const todayStart = new Date(`${today}T00:00:00`).getTime();
    const triagedToday = (Array.isArray(state.recentTriage) ? state.recentTriage : []).filter(
      (x) => (x.at || 0) >= todayStart
    ).length;
    return {
      remainingAll,
      remainingB2C1,
      reviewedToday,
      triagedToday,
      dailyLimit: clampDailyGoal(state.settings.dailyLimit),
    };
  },
  applyStudyPlan: ({ dailyLimit, levels }) => {
    state.settings.dailyLimit = clampDailyGoal(Number(dailyLimit) || 25);
    state.settings.selectedLevels = levels?.length ? levels : ['B2', 'C1'];
    ui.triageLevels = [...state.settings.selectedLevels];
    dailyLoopController?.setDailyCap?.(state.settings.dailyLimit);
    ensureDailyDeck(true);
    persistState();
    renderAll();
    showToast(
      `Lernplan aktiv: ${state.settings.dailyLimit} Vokabeln/Tag (${state.settings.selectedLevels.join('/')})`
    );
  },
  getVocabLookup: () => {
    const map = new Map();
    for (const w of getAllVocab()) {
      if (w.level === 'B2' || w.level === 'C1') {
        map.set(w.word.toLowerCase(), w);
      }
    }
    return map;
  },
  queueVocabWord: (vocabWord) => {
    const prev = state.progress[vocabWord.id];
    state.progress[vocabWord.id] = {
      ...(prev || { repetitions: 0, interval: 0, easeFactor: 2.5, timesSeen: 0 }),
      status: 'learning',
      lastReviewed: new Date().toISOString(),
    };
    if (state.dailyDeck && Array.isArray(state.dailyDeck.queue)) {
      if (!state.dailyDeck.queue.includes(vocabWord.id)) {
        state.dailyDeck.queue.unshift(vocabWord.id);
        state.dailyDeck.totalInitial =
          (state.dailyDeck.completedIds?.length || 0) + state.dailyDeck.queue.length;
      }
    }
    persistState();
    renderHeaderStats();
    showToast(`„${vocabWord.word}“ (${vocabWord.level}) ins Tages-Deck aufgenommen!`);
  },
  updateRouterStatus,
  showToast,
  onMediationText: (text, sourceId) => {
    void grammarTrackerController
      .analyzeAndTrack(text, { sourceId })
      .then((res) => {
        if (res) {
          learnerProfileController.refresh();
          renderAll();
        }
      })
      .catch(() => {});
  },
  onOpenDeckWorkshop: (lang, opts) => openDeckWorkshop(lang, opts),
});

const antiShelfHelpController = createAntiShelfHelpController({
  getAllVocab,
  getSettings: () => state.settings,
  updateRouterStatus,
  showToast,
  onStatsChanged: () => renderHeaderStats(),
});

const dopamineFeedController = createDopamineFeedController({
  getAllVocab,
  getUserProgress: () => state.progress || {},
  getSettings: () => state.settings,
  updateRouterStatus,
  showToast,
});

function collectUnifiedBackupSnapshot() {
  let abiturProgress = null;
  try {
    const rawAbi = localStorage.getItem('oxford5000_abitur_progress_v1');
    if (rawAbi) abiturProgress = JSON.parse(rawAbi);
  } catch {
    // ignore
  }
  return {
    schemaVersion: 3,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    progress: state.progress,
    customWords: state.customWords,
    customMnemonics: state.customMnemonics || {},
    recentTriage: state.recentTriage || [],
    streak: state.streak,
    abiturProgress,
    antiShelfHelp: antiShelfHelpController.getSnapshot(),
    dopamineFeed: dopamineFeedController.getSnapshot(),
    dailyLoop: dailyLoopController.getSnapshot(),
    bookReader: bookReaderController.getSnapshot(),
    vocabCalendar: vocabCalendarController.getSnapshot(),
    grammarVault:
      typeof grammarTrackerController !== 'undefined' && typeof grammarTrackerController.getSnapshot === 'function'
        ? grammarTrackerController.getSnapshot()
        : null,
  };
}

function applyUnifiedBackupSnapshot(parsed, sourceLabel = 'Backup') {
  if (!parsed || typeof parsed !== 'object') return;
  if (parsed.progress && typeof parsed.progress === 'object') {
    state.progress = { ...state.progress, ...parsed.progress };
  }
  if (Array.isArray(parsed.customWords)) {
    const ids = new Set(state.customWords.map((w) => w.id));
    for (const cw of parsed.customWords) {
      if (cw?.id && !ids.has(cw.id)) state.customWords.push(cw);
    }
  }
  if (parsed.customMnemonics && typeof parsed.customMnemonics === 'object') {
    state.customMnemonics = {
      ...(state.customMnemonics || {}),
      ...parsed.customMnemonics,
    };
  }
  if (Array.isArray(parsed.recentTriage)) {
    state.recentTriage = parsed.recentTriage;
  }
  if (parsed.streak) state.streak = parsed.streak;
  if (parsed.abiturProgress && typeof parsed.abiturProgress === 'object') {
    try {
      localStorage.setItem('oxford5000_abitur_progress_v1', JSON.stringify(parsed.abiturProgress));
    } catch {
      // ignore storage quota errors
    }
    abiturController.reloadFromStorage();
  }
  if (parsed.antiShelfHelp && typeof parsed.antiShelfHelp === 'object') {
    antiShelfHelpController.loadSnapshot(parsed.antiShelfHelp);
  }
  if (parsed.dopamineFeed && typeof parsed.dopamineFeed === 'object') {
    dopamineFeedController.loadSnapshot(parsed.dopamineFeed);
  }
  if (parsed.dailyLoop && typeof parsed.dailyLoop === 'object') {
    dailyLoopController.loadSnapshot(parsed.dailyLoop);
  }
  if (parsed.bookReader && typeof parsed.bookReader === 'object') {
    bookReaderController.loadSnapshot(parsed.bookReader);
  }
  if (parsed.vocabCalendar && typeof parsed.vocabCalendar === 'object') {
    vocabCalendarController.loadSnapshot(parsed.vocabCalendar);
  }
  if (
    parsed.grammarVault &&
    typeof parsed.grammarVault === 'object' &&
    typeof grammarTrackerController !== 'undefined' &&
    typeof grammarTrackerController.loadSnapshot === 'function'
  ) {
    grammarTrackerController.loadSnapshot(parsed.grammarVault);
    if (typeof learnerProfileController !== 'undefined') {
      learnerProfileController.refresh?.();
    }
  }
  if (typeof fsrsOptimizerController !== 'undefined') {
    fsrsOptimizerController.init();
  }
  persistState();
  ensureOxfordLevelsLoaded({ wordIds: collectReferencedOxfordWordIds(), rerender: true });
  ensureDailyDeck(true);
  renderAll();
  dailyLoopController.syncSamsungWidget();
  updateRouterStatus('Lernstand erfolgreich wiederhergestellt', 1, [`Geladen aus ${sourceLabel}`]);
}

const backupSyncController = createBackupSyncController({
  collectFullSnapshot: collectUnifiedBackupSnapshot,
  applyFullSnapshot: applyUnifiedBackupSnapshot,
  hasMeaningfulLocalProgress: () => {
    const pCount = Object.keys(state.progress || {}).length;
    const loopCount = dailyLoopController.getStats().optedInCount;
    return pCount > 0 || loopCount > 0 || (state.customWords?.length || 0) > 0;
  },
  showToast,
  updateRouterStatus,
});

initQuickShareController({
  buildFullSnapshot: collectUnifiedBackupSnapshot,
  applyFullSnapshot: applyUnifiedBackupSnapshot,
  showToast,
});

// ---------- NAS-Sync, Passwort & App-Sperre ----------
const nasSyncController = createNasSyncController({
  getState: () => state,
  persistState,
  collectFullSnapshot: collectUnifiedBackupSnapshot,
  applyFullSnapshot: applyUnifiedBackupSnapshot,
  onStatusChange: () => renderNasSettingsUi(),
  showToast,
});

function renderSecuritySettingsUi() {
  const custom = hasCustomPasscode(state.settings);
  const statusEl = document.getElementById('security-passcode-status');
  if (statusEl) {
    statusEl.textContent = custom
      ? 'Eigenes Passwort aktiv. Zum Ändern zuerst das aktuelle Passwort eingeben.'
      : 'Standard-Passwort aktiv: LÖSCHEN. Lege ein eigenes Passwort fest.';
  }
  ['setting-current-passcode', 'setting-reset-passcode'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const curEl = document.getElementById('setting-current-passcode');
  if (curEl) curEl.classList.toggle('hidden', !custom);
  const clearBtn = document.getElementById('clear-passcode-btn');
  if (clearBtn) clearBtn.classList.toggle('hidden', !custom);
  const lockEl = document.getElementById('setting-app-lock-enabled');
  if (lockEl) lockEl.checked = Boolean(state.settings.appLockEnabled);
}

function setPasscodeError(msg) {
  const el = document.getElementById('security-passcode-error');
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

function handleSavePasscode() {
  const cur = document.getElementById('setting-current-passcode')?.value || '';
  const next = String(document.getElementById('setting-reset-passcode')?.value || '').trim();
  if (hasCustomPasscode(state.settings) && !verifyAppPasscode(cur, state.settings)) {
    setPasscodeError('Das aktuelle Passwort stimmt nicht.');
    return;
  }
  if (next.length < 4) {
    setPasscodeError('Das neue Passwort braucht mindestens 4 Zeichen.');
    return;
  }
  state.settings.appPasscodeHash = hashAppPasscode(next);
  state.settings.resetPasscode = '';
  persistState();
  setPasscodeError('');
  renderSecuritySettingsUi();
  showToast('Passwort gespeichert');
}

function handleClearPasscode() {
  const cur = document.getElementById('setting-current-passcode')?.value || '';
  if (hasCustomPasscode(state.settings) && !verifyAppPasscode(cur, state.settings)) {
    setPasscodeError('Zum Zurücksetzen bitte das aktuelle Passwort eingeben.');
    return;
  }
  state.settings.appPasscodeHash = '';
  state.settings.resetPasscode = '';
  state.settings.appLockEnabled = false;
  persistState();
  setPasscodeError('');
  renderSecuritySettingsUi();
  showToast('Passwort auf Standard zurückgesetzt');
}

function renderNasSettingsUi() {
  const sum = nasSyncController.getStatusSummary();
  const cfg = nasSyncController.getNasConfig();
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = v;
  };
  setVal('nas-server-url', cfg.serverUrl);
  setVal('nas-username', cfg.username);
  const auto = document.getElementById('nas-auto-sync');
  if (auto) auto.checked = Boolean(cfg.autoSync);
  const useKeys = document.getElementById('nas-use-server-keys');
  if (useKeys) useKeys.checked = cfg.useServerKeys !== false;
  const pill = document.getElementById('nas-status-pill');
  if (pill) {
    pill.textContent = sum.isSyncing
      ? 'Synchronisiere …'
      : sum.loggedIn
        ? `Verbunden als ${sum.username}`
        : sum.configured
          ? 'Nicht angemeldet'
          : 'Nicht verbunden';
    pill.classList.toggle('is-online', Boolean(sum.loggedIn));
  }
  const err = document.getElementById('nas-error-text');
  if (err) {
    err.textContent = sum.lastError || '';
    err.classList.toggle('hidden', !sum.lastError);
  }
  const chips = document.getElementById('nas-vault-chips');
  if (chips) {
    const labels = { gemini: 'Gemini', googleTts: 'Google TTS', openai: 'OpenAI', anthropic: 'Anthropic', elevenlabs: 'ElevenLabs' };
    const vault = sum.serverKeyVault || {};
    chips.innerHTML = Object.entries(labels)
      .map(([k, l]) => `<span class="nas-vault-chip${vault[k] ? ' is-set' : ''}">${l}${vault[k] ? ' ✓' : ''}</span>`)
      .join('');
  }
  const nameEl = document.getElementById('settings-account-name');
  const subEl = document.getElementById('settings-account-sub');
  const avatar = document.getElementById('settings-account-avatar');
  if (nameEl) nameEl.textContent = sum.loggedIn ? sum.username : 'Dieses Gerät';
  if (subEl) subEl.textContent = sum.loggedIn ? 'NAS verbunden' : 'Lokal gespeichert';
  if (avatar) avatar.textContent = (sum.loggedIn ? sum.username : 'V').slice(0, 1).toUpperCase();
}

function showAppLoginGate() {
  const gate = document.getElementById('app-login-gate');
  if (!gate) return;
  const cfg = nasSyncController.getNasConfig();
  const useNas = Boolean(cfg.serverUrl && cfg.username);
  const userEl = document.getElementById('app-login-username-input');
  const passEl = document.getElementById('app-login-password-input');
  const errEl = document.getElementById('app-login-error');
  if (userEl) {
    userEl.classList.toggle('hidden', !useNas);
    userEl.value = cfg.username || '';
  }
  if (passEl) passEl.value = '';
  if (errEl) errEl.classList.add('hidden');
  gate.classList.remove('hidden');
  setTimeout(() => passEl?.focus(), 50);
}

async function submitAppLogin() {
  const gate = document.getElementById('app-login-gate');
  const errEl = document.getElementById('app-login-error');
  const pass = document.getElementById('app-login-password-input')?.value || '';
  const cfg = nasSyncController.getNasConfig();
  const fail = (m) => {
    if (errEl) {
      errEl.textContent = m;
      errEl.classList.remove('hidden');
    }
  };
  let ok = false;
  if (cfg.serverUrl && cfg.username) {
    const user = document.getElementById('app-login-username-input')?.value || cfg.username;
    const res = await nasSyncController.login({ serverUrl: cfg.serverUrl, username: user, password: pass });
    ok = Boolean(res?.ok);
    if (!ok && hasCustomPasscode(state.settings) && verifyAppPasscode(pass, state.settings)) ok = true;
    if (!ok) fail(res?.error || 'Anmeldung fehlgeschlagen.');
  } else {
    ok = verifyAppPasscode(pass, state.settings);
    if (!ok) fail('Passwort stimmt nicht.');
  }
  if (ok) {
    try { sessionStorage.setItem('vocabeln_session_unlocked', '1'); } catch { /* ignore */ }
    gate?.classList.add('hidden');
  }
}

function initNasAndSecurityUi() {
  document.getElementById('settings-search-input')?.addEventListener('input', (e) => filterSettingsBySearch(e.target.value));
  document.getElementById('save-passcode-btn')?.addEventListener('click', handleSavePasscode);
  document.getElementById('clear-passcode-btn')?.addEventListener('click', handleClearPasscode);
  document.getElementById('lock-app-now-btn')?.addEventListener('click', () => {
    try { sessionStorage.removeItem('vocabeln_session_unlocked'); } catch { /* ignore */ }
    showAppLoginGate();
  });
  const readNas = () => ({
    serverUrl: document.getElementById('nas-server-url')?.value || '',
    username: document.getElementById('nas-username')?.value || '',
    password: document.getElementById('nas-password')?.value || '',
  });
  document.getElementById('nas-probe-btn')?.addEventListener('click', async () => {
    const { serverUrl } = readNas();
    const res = await nasSyncController.probeServer(serverUrl);
    showToast(res?.ok ? 'Server erreichbar' : res?.error || 'Server nicht erreichbar');
    renderNasSettingsUi();
  });
  document.getElementById('nas-login-btn')?.addEventListener('click', async () => {
    const f = readNas();
    const res = await nasSyncController.login({ ...f, registerFirstAdmin: true });
    if (res?.ok) {
      const pw = document.getElementById('nas-password');
      if (pw) pw.value = '';
      showToast('Am NAS angemeldet');
    } else {
      showToast(res?.error || 'Anmeldung fehlgeschlagen');
    }
    renderNasSettingsUi();
  });
  document.getElementById('nas-logout-btn')?.addEventListener('click', () => {
    nasSyncController.logout();
    renderNasSettingsUi();
  });
  document.getElementById('nas-sync-now-btn')?.addEventListener('click', async () => {
    const res = await nasSyncController.syncNow();
    if (res && res.ok === false) showToast(res.error || 'Sync fehlgeschlagen');
    renderNasSettingsUi();
  });
  document.getElementById('nas-auto-sync')?.addEventListener('change', (e) => nasSyncController.updateNasConfig({ autoSync: e.target.checked }));
  document.getElementById('nas-use-server-keys')?.addEventListener('change', (e) => nasSyncController.updateNasConfig({ useServerKeys: e.target.checked }));
  document.getElementById('nas-upload-keys-btn')?.addEventListener('click', async () => {
    const res = await nasSyncController.uploadKeysToVault({
      geminiApiKey: document.getElementById('key-gemini')?.value || '',
      googleTtsApiKey: document.getElementById('key-google-tts')?.value || '',
      openaiApiKey: document.getElementById('key-openai')?.value || '',
      anthropicApiKey: document.getElementById('key-anthropic')?.value || '',
      elevenlabsApiKey: document.getElementById('key-elevenlabs')?.value || '',
    });
    showToast(res?.ok ? 'Schlüssel im Server-Tresor gespeichert' : res?.error || 'Fehlgeschlagen');
    renderNasSettingsUi();
  });
  document.getElementById('app-login-submit-btn')?.addEventListener('click', submitAppLogin);
  document.getElementById('app-login-password-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAppLogin();
  });
  renderNasSettingsUi();
  let unlocked = false;
  try { unlocked = sessionStorage.getItem('vocabeln_session_unlocked') === '1'; } catch { /* ignore */ }
  if (state.settings.appLockEnabled && !unlocked) showAppLoginGate();
}

const uxAssistantController = createUxAssistantController({
  getSettings: () => state.settings,
  collectFullSnapshot: collectUnifiedBackupSnapshot,
  applyFullSnapshot: applyUnifiedBackupSnapshot,
  saveLearningState: (opts) => backupSyncController.saveLearningState(opts),
  getLearningVocabContext: () => {
    const out = [];
    const seen = new Set();
    const pushItem = (v, tag = '') => {
      if (!v?.word || seen.has(v.id || v.word)) return;
      seen.add(v.id || v.word);
      out.push({
        id: v.id,
        word: v.word,
        translation: v.translation || '',
        language: normalizeLangCode(v.language || 'en'),
        level: v.level || '',
        tag,
      });
    };
    const deckIds = state.dailyDeck?.queue || [];
    for (const id of deckIds.slice(0, 15)) {
      const v = getVocabById(id);
      if (v) pushItem(v, state.dailyDeck?.mode === 'srs-review' ? 'SRS fällig' : 'Heutiges Deck');
    }
    if (typeof dailyLoopController !== 'undefined' && typeof dailyLoopController.getTodayLoopItems === 'function') {
      for (const item of dailyLoopController.getTodayLoopItems().slice(0, 15)) {
        pushItem(item, 'Tagesrunde');
      }
    }
    return out;
  },
  podcastTools: {
    getLeechSummary: () =>
      typeof vocabPodcastController !== 'undefined' && typeof vocabPodcastController.getLeechSummary === 'function'
        ? vocabPodcastController.getLeechSummary()
        : { count: 0, words: [] },
    openStudio: (preset) =>
      typeof vocabPodcastController !== 'undefined' && typeof vocabPodcastController.openStudio === 'function'
        ? vocabPodcastController.openStudio(preset)
        : null,
    buildFromTool: (opts) =>
      typeof vocabPodcastController !== 'undefined' && typeof vocabPodcastController.buildFromTool === 'function'
        ? vocabPodcastController.buildFromTool(opts)
        : null,
    navigateToPodcast: () => {
      setRootMode('vocab');
      switchTab('podcast');
    },
  },
  showToast,
});

// ==================== VOKABEL-KONTEXTMENÜ (400ms LONG-PRESS / RECHTSKLICK) ====================
let activeVocabMenuItem = null;

function openVocabContextMenu(vocabItem, clientX, clientY) {
  const menuEl = document.getElementById('vocab-context-menu');
  const titleEl = document.getElementById('vocab-menu-title');
  if (!menuEl || !vocabItem?.word) return;
  activeVocabMenuItem = vocabItem;
  if (titleEl) titleEl.textContent = vocabItem.word;
  menuEl.classList.add('is-open');
  menuEl.setAttribute('aria-hidden', 'false');

  const rect = menuEl.getBoundingClientRect();
  const pad = 12;
  const left = Math.max(pad, Math.min(window.innerWidth - rect.width - pad, clientX));
  const top = Math.max(pad, Math.min(window.innerHeight - rect.height - pad, clientY));
  menuEl.style.left = `${Math.round(left)}px`;
  menuEl.style.top = `${Math.round(top)}px`;
}

function closeVocabContextMenu() {
  const menuEl = document.getElementById('vocab-context-menu');
  if (!menuEl) return;
  menuEl.classList.remove('is-open');
  menuEl.setAttribute('aria-hidden', 'true');
  activeVocabMenuItem = null;
}

function copyWordToClipboard(text) {
  const val = String(text || '').trim();
  if (!val) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(
      () => showToast(`„${val}“ kopiert`),
      () => fallbackCopyText(val)
    );
  } else {
    fallbackCopyText(val);
  }
}

function fallbackCopyText(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(`„${text}“ kopiert`);
  } catch {
    showToast('Kopieren nicht möglich');
  }
}

const fsrsOptimizerController = createFsrsOptimizerController({
  schedulerService: defaultSchedulerService,
  getProgressMap: () => state.progress || {},
  getDailyLoopSrsMap: () =>
    typeof dailyLoopController !== 'undefined' ? dailyLoopController.getSnapshot()?.srsById || {} : {},
  getArchivedLogs: () => getCachedFsrsReviewLogs(),
  onStateChange: () => {
    renderFsrsOptimizerSettingsUi();
  },
});

function normalizeAiPos(rawPos) {
  const val = String(rawPos || '').trim().toLowerCase();
  if (val.startsWith('verb') || val === 'v') return 'Verb';
  if (val.startsWith('nom') || val.startsWith('noun') || val.startsWith('subst') || val === 'n') return 'Nomen';
  if (val.startsWith('adj')) return 'Adjektiv';
  if (val.startsWith('adv')) return 'Adverb';
  if (val.startsWith('konn') || val.startsWith('conj') || val.startsWith('link')) return 'Konnektor';
  return 'Verb';
}

function normalizeAiLevel(rawLevel) {
  const up = String(rawLevel || '').trim().toUpperCase();
  return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(up) ? up : 'B1';
}

async function requestVocabAiCompletion({ word = '', translation = '', language = 'en' } = {}) {
  const cleanWord = String(word || '').trim();
  const cleanTrans = String(translation || '').trim();
  if (!cleanWord && !cleanTrans) {
    showToast('Bitte zuerst ein Wort oder eine deutsche Übersetzung eingeben.');
    return null;
  }
  const langCode = normalizeLangCode(language || getPrimaryLearningLang(), getPrimaryLearningLang());
  const langMeta = getLanguageMeta(langCode, getCustomLanguages());
  const langName = langMeta?.nameDe || langCode.toUpperCase();

  const localMatch = () => {
    const needleW = cleanWord.toLowerCase();
    const needleT = cleanTrans.toLowerCase();
    const found = getAllVocab().find((item) => {
      if (normalizeLangCode(item.language, 'en') !== langCode) return false;
      if (needleW && String(item.word || '').trim().toLowerCase() === needleW) return true;
      if (needleT && String(item.translation || '').trim().toLowerCase().includes(needleT)) return true;
      return false;
    });
    if (!found) return null;
    return {
      word: found.word || cleanWord,
      translation: found.translation || cleanTrans,
      phonetic: found.phonetic || '',
      pos: normalizeAiPos(found.pos),
      level: normalizeAiLevel(found.level),
      example: found.example || '',
      mnemonic: found.mnemonic || '',
      imagePrompt: found.imagePrompt || '',
      _localOnly: true,
    };
  };

  const systemPrompt =
    'Du bist ein präziser Vokabel-Redakteur für Oberstufen-Lernkarten. Ergänze fehlende Felder sauber und idiomatisch.';
  const userPrompt = `Sprache: ${langName} (${langCode.toUpperCase()}).
Gegebenes Zielwort: "${cleanWord || '(noch leer — aus deutscher Bedeutung ableiten)'}"
Gegebene deutsche Übersetzung: "${cleanTrans || '(noch leer — präzise ins Deutsche übersetzen)'}"

Antworte als JSON-Objekt mit genau diesen Schlüsseln:
{
  "word": "korrektes Wort in der Zielsprache (Kleinschreibung außer Nomen/Eigenname)",
  "translation": "1-3 prägnante deutsche Bedeutungen, kommagetrennt",
  "phonetic": "IPA-Lautschrift in Schrägstrichen, z. B. /əˈbɒlɪʃ/",
  "pos": "genau einer von: Verb, Nomen, Adjektiv, Adverb, Konnektor",
  "level": "genau einer von: A1, A2, B1, B2, C1, C2",
  "example": "ein natürlicher Beispielsatz in der Zielsprache, der das Wort klar verwendet",
  "mnemonic": "eine kurze, bildhafte deutsche Eselsbrücke (1 Satz)",
  "imagePrompt": "short vivid English metaphor scene without any text or letters"
}`;

  try {
    const res = await routeStructuredJson(systemPrompt, userPrompt, state.settings, localMatch);
    const data = res?.data;
    if (!data || (!data.word && !data.translation)) {
      showToast('KI-Vervollständigung derzeit nicht erreichbar (offline oder ohne API-Zugang).');
      return null;
    }
    const normalized = {
      word: String(data.word || cleanWord).trim(),
      translation: String(data.translation || cleanTrans).trim(),
      phonetic: String(data.phonetic || '').trim(),
      pos: normalizeAiPos(data.pos),
      level: normalizeAiLevel(data.level),
      example: String(data.example || '').trim(),
      mnemonic: String(data.mnemonic || '').trim(),
      imagePrompt: String(data.imagePrompt || '').trim(),
    };
    showToast(
      res.tier === 3
        ? 'Aus vorhandenem Wortschatz vervollständigt'
        : `Mit ${res.provider || 'KI'} vervollständigt`
    );
    return normalized;
  } catch (err) {
    showToast(`KI-Vervollständigung fehlgeschlagen: ${err?.message || 'Unbekannter Fehler'}`);
    return null;
  }
}

const dailyLoopController = createDailyLoopController({
  getAllVocab,
  getFrenchVocab,
  getSettings: () => state.settings,
  getActiveLanguages,
  getCustomLanguages,
  onSpeakWord: (text, lang, rate) => speakLanguageText(text, lang, rate),
  onStartPodcast: (items) => {
    vocabPodcastController.launchWithCustomItems(items);
    ui.activeTab = 'podcast';
    renderAll();
  },
  onGoToWordList: () => {
    ui.activeTab = 'manager';
    renderAll();
  },
  onAutoSaveBackup: (opts) => backupSyncController.saveLearningState(opts),
  showToast,
  getUnifiedStreak: getUnifiedStreakSnapshot,
  getWidgetDailyWords: getWidgetDailyWordsSnapshot,
  onSyncWidgetPayload: pushUnifiedWidgetPayload,
  onCardReviewed: () => {
    bumpStreak();
    fsrsOptimizerController.notifyReviewRecorded();
    persistState();
  },
  onStateChanged: () => renderHeaderStats(),
  onAiCompleteVocab: (draft) => requestVocabAiCompletion(draft),
});

const bookReaderController = createBookReaderController({
  getAllVocab,
  getFrenchVocab,
  getUserProgress: () => state.progress || {},
  getSettings: () => state.settings,
  onAddWordToLoop: (card) => {
    dailyLoopController.addCustomWordToLoop({
      word: card.word,
      translation: card.translation,
      example: card.example || card.contextMeaning || '',
      language: card.language || 'en',
    });
    bumpStreak(1, 'reader');
    persistState();
    renderHeaderStats();
  },
  onMarkMastered: (card) => {
    const existing = getVocabById(card.id) || getAllVocab().find((w) => w.word.toLowerCase() === String(card.word || '').toLowerCase());
    const targetId = existing?.id || card.id;
    state.progress[targetId] = {
      ...(state.progress[targetId] || { repetitions: 1, interval: 7, easeFactor: 2.5, timesSeen: 1 }),
      status: 'mastered',
      lastReviewed: new Date().toISOString(),
    };
    recordLearnedWordOnCalendar({
      id: targetId,
      word: card.word,
      translation: card.translation,
      language: card.language || 'en',
      source: 'book_mastered',
    });
    bumpStreak(1, 'reader');
    persistState();
    renderHeaderStats();
    showToast(`„${card.word}“ als gemeistert markiert`);
  },
  onContextChanged: (ctx) => {
    uxAssistantController.setActiveLearningContext(ctx);
    if (ctx && (ctx.word || ctx.page) && state.streak?.streakAwardedDate !== getTodayKey()) {
      bumpStreak(1, 'reader');
      persistState();
      renderHeaderStats();
    }
  },
  showToast,
});

const vocabCalendarController = createVocabCalendarController({
  getAllVocab,
  getFrenchVocab,
  getUserProgress: () => state.progress || {},
  getSettings: () => state.settings,
  getBookCards: () => bookReaderController.getAllBookCards(),
  getOptedInLoopIds: () => (dailyLoopController.getOptedInItems() || []).map((w) => w.id),
  onSpeakWord: (text, lang, rate) => speakLanguageText(text, lang, rate),
  onLaunchTwentyDeck: (items) => {
    const ids = (items || []).map((w) => w.id).filter(Boolean);
    if (ids.length) {
      dailyLoopController.bulkAddToLoop(ids);
      showToast(`Tagespaket (${ids.length} Wörter) in deine Tagesrunde geladen`);
      renderAll();
    }
  },
});

const grammarTrackerController = createGrammarTrackerController({
  getSettings: () => state.settings,
  router: { routeStructuredJson },
  getRules: () => grammarRules,
});

const learnerProfileController = createLearnerProfileController({
  getGrammarProfile: () => grammarTrackerController.getProfile(),
  getRules: () => grammarRules,
  getFsrsSignals: () => {
    const vocab = getAllVocab();
    let progressed = 0;
    let mastered = 0;
    for (const w of vocab) {
      const p = state.progress[w.id];
      if (!p) continue;
      progressed += 1;
      if (p.status === 'mastered') mastered += 1;
    }
    return {
      masteryRatio: progressed ? mastered / progressed : null,
      retention: defaultSchedulerService.getDeckRetention('default'),
      avgSessionMinutes: null,
    };
  },
});

const startGrammarLiveDrill = (rule) => {
  const focusPrompt = buildFocusDrillPrompt(rule);
  const profilePrompt = learnerProfileController.buildSystemPrompt();
  const startRes = uxAssistantController.startFocusedLiveDrill({
    systemText: `${profilePrompt}\n\n${focusPrompt}`,
    onEnd: async ({ transcript, durationMs }) => {
      try {
        if (transcript) {
          await grammarTrackerController.analyzeAndTrack(transcript, {
            sourceId: `live-drill:${rule?.id || 'unknown'}`,
          });
        }
        learnerProfileController.recordDrillSession({
          transcript: transcript || '',
          durationMs,
        });
      } finally {
        renderAll();
      }
    },
  });
  Promise.resolve(startRes).then((started) => {
    if (started !== false) {
      showToast(`Live-Drill „${rule?.name || rule?.id || 'Fokus'}“ gestartet — sprich los, der Coach hört zu.`);
    }
  });
};

const grammarSubmissionsUi = createGrammarSubmissionsUi({
  grammarTracker: grammarTrackerController,
  getSettings: () => state.settings,
  getRules: () => grammarTrackerController.getRules(),
  onTracked: () => {
    bumpStreak(1, 'grammar');
    persistState();
    learnerProfileController.refresh?.();
    renderAll();
  },
  showToast,
});

let grammarDashboard = null;
let rootModeSlider = null;
let grammarBottomSlider = null;

const launchVaultQuickCheck = ({ language = 'all', focusRuleId = null } = {}) => {
  ui.rootMode = 'grammar';
  ui.grammarSection = 'quickcheck';
  grammarDashboard?.setView('chapters');
  renderAll();
  grammarChaptersUi.startDiagnostic(language, { focusRuleId });
};

const grammarChaptersUi = createGrammarChaptersUi({
  getBuiltInChapters: () => grammarChapters,
  grammarTracker: grammarTrackerController,
  getSettings: () => state.settings,
  getRules: () => grammarTrackerController.getRules(),
  onStartDrill: startGrammarLiveDrill,
  onOpenVault: () => grammarDashboard?.setView('vault'),
  onTracked: () => {
    bumpStreak(1, 'grammar');
    persistState();
    learnerProfileController.refresh?.();
    renderAll();
  },
  showToast,
});

const grammarCompassUi = createGrammarCompassUi({
  grammarTracker: grammarTrackerController,
  getRules: () => grammarTrackerController.getRules(),
  onOpenRuleChapter: (ruleId) => {
    ui.rootMode = 'grammar';
    grammarDashboard?.setView('chapters');
    grammarChaptersUi.openChapterByRuleId(ruleId);
  },
  onTracked: () => {
    bumpStreak(1, 'grammar');
    persistState();
    learnerProfileController.refresh?.();
    renderAll();
  },
  showToast,
});

const openGrammarCompass = (ruleId = null) => {
  ui.rootMode = 'grammar';
  ui.grammarSection = 'compass';
  grammarDashboard?.setView('compass');
  renderAll();
  if (ruleId) {
    grammarCompassUi.openForRule(ruleId);
  }
};

const grammarVaultUi = createGrammarVaultUi({
  grammarTracker: grammarTrackerController,
  getRules: () => grammarTrackerController.getRules(),
  onStartQuickCheck: launchVaultQuickCheck,
  onOpenRuleChapter: (ruleId) => {
    ui.rootMode = 'grammar';
    grammarDashboard?.setView('chapters');
    grammarChaptersUi.openChapterByRuleId(ruleId);
  },
  onOpenCompass: openGrammarCompass,
  onTracked: () => {
    bumpStreak(1, 'grammar');
    persistState();
    learnerProfileController.refresh?.();
    renderAll();
  },
  showToast,
});

grammarDashboard = createGrammarDashboard({
  getProfile: () => grammarTrackerController.getProfile(),
  getRules: () => grammarTrackerController.getRules(),
  getTopPainPoints: (n) => grammarTrackerController.getTopPainPoints(n),
  getVaultMistakeCount: () => grammarTrackerController.getVaultSummary().windowMistakeCount,
  onStartDrill: startGrammarLiveDrill,
  onStartQuickCheck: launchVaultQuickCheck,
  onOpenCompass: openGrammarCompass,
  renderSubmissions: (mountEl) => grammarSubmissionsUi.render(mountEl),
  renderVault: (mountEl) => grammarVaultUi.render(mountEl),
  renderChapters: (mountEl) => grammarChaptersUi.render(mountEl),
  renderCompass: (mountEl) => grammarCompassUi.render(mountEl),
  onViewChange: (view) => {
    if (ui.grammarSection !== 'quickcheck' || view !== 'chapters') {
      ui.grammarSection = view;
    }
    grammarBottomSlider?.setValue(ui.grammarSection || view, { emit: false });
  },
});

const examPlanController = createExamPlanController({
  getVocab: getAllVocab,
  getProgress: () => state.progress || {},
  getGrammarProfile: () => grammarTrackerController.getProfile(),
  getRules: () => grammarRules,
  getLearnerProfile: () => learnerProfileController.getProfile(),
  getGrammarHistory: () => grammarTrackerController.getHistory(),
  getStreak: getUnifiedStreakSnapshot,
  expandFolderIds: (ids) => {
    const folders = getAllFolders();
    const out = new Set();
    for (const id of ids || []) {
      out.add(id);
      const descendants = getDescendantIds(folders, id);
      if (descendants) for (const d of descendants) out.add(d);
    }
    return [...out];
  },
});

const dailyDoseOverlay = createDailyDoseOverlay({
  getVocabById,
  getAllVocab,
  getSettings: () => state.settings,
  onSpeak: (text, scope, lang) => handleSpeak(text, scope || 'vocab', lang),
  onRateWarmupCard: (vocabId, rating) => {
    const prev = state.progress[vocabId] || {
      status: 'learning',
      repetitions: 0,
      interval: 0,
      easeFactor: 2.5,
      timesSeen: 0,
      reviewLog: [],
    };
    const nextStatus = rating === 'good' && prev.repetitions >= 1 ? 'learning' : 'learning';
    state.progress[vocabId] = {
      ...prev,
      status: nextStatus,
      repetitions: rating === 'good' ? (prev.repetitions || 0) + 1 : 0,
      timesSeen: (prev.timesSeen || 0) + 1,
      lastReviewedAt: new Date().toISOString(),
    };
    bumpStreak(1, 'vocab');
    persistState();
    renderHeaderStats();
  },
  onAnalyzeImpulse: async (text, opts) => {
    const res = await grammarTrackerController.analyzeAndTrack(text, opts);
    bumpStreak(1, 'grammar');
    persistState();
    learnerProfileController.refresh?.();
    renderAll();
    return res;
  },
  onStartLiveDrill: (rule) => startGrammarLiveDrill(rule),
  onAddWord: ({ word, translation, language, example }) => {
    const lang = normalizeLangCode(language || 'en');
    state.customWords.push({
      id: `custom-${lang}-${Date.now()}`,
      language: lang,
      word,
      phonetic: '',
      pos: 'word',
      level: 'B2',
      translation,
      example: example || '',
      mnemonic: '',
      imagePrompt: '',
    });
    persistState();
    refreshCrossIndex();
  },
  onComplete: () => {
    showToast('Tägliche Dosis abgeschlossen — starker Fokus!');
    renderAll();
  },
  showToast,
});

const examAutopilotUi = createExamAutopilotUi({
  controller: examPlanController,
  getFolders: getAllFolders,
  showToast,
  onStartEtappe: (snapshot) => {
    const ids = (snapshot?.etappe?.vocabIds || []).filter(Boolean);
    if (ids.length) dailyLoopController.bulkAddToLoop(ids, { enqueueToday: true });
    dailyDoseOverlay.open(snapshot, { emergency: false });
  },
  onEmergencySprint: (snapshot) => {
    const sprint = examPlanController.getEmergencySprint();
    if (sprint?.vocabIds?.length) {
      dailyLoopController.bulkAddToLoop(sprint.vocabIds, { enqueueToday: true });
    }
    dailyDoseOverlay.open(snapshot, { emergency: true, sprint });
  },
});

const oralExamController = createOralExamController({
  uxAssistant: uxAssistantController,
  routeStructuredJson,
  getSettings: () => state.settings,
  getExamLanguage: () => getPrimaryLearningLang(),
  showToast,
});

const wordUpgradeController = createWordUpgradeController({
  showToast,
  addVocabCard: ({ word, translation, level, pos, example }) => {
    const language = getPrimaryLearningLang();
    state.customWords.push({
      id: `custom-${language}-${Date.now()}`,
      language,
      word,
      phonetic: '',
      pos: pos || 'phrase',
      level: level || 'C1',
      translation,
      example: example || '',
      mnemonic: '',
      imagePrompt: '',
    });
    persistState();
    refreshCrossIndex();
    ensureDailyDeck(false);
    renderAll();
    showToast(`„${word}“ ins FSRS-Deck geschoben`);
  },
});

async function loadGrammarRules() {
  try {
    const res = await fetch(`./grammar-rules.json?v=${Date.now()}`);
    if (res && res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) grammarRules = data;
    }
  } catch {
    /* Grammatik-Regeln sind optional; Offline-Fallback bleibt aktiv. */
  }
}

async function loadGrammarChapters() {
  try {
    const res = await fetch(`./data/grammar-chapters.json?v=${Date.now()}`);
    if (res && res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) grammarChapters = data;
    }
  } catch {
    /* Grammatik-Kapitel sind optional; eigene Kapitel aus IndexedDB bleiben nutzbar. */
  }
}

const vocabPodcastController = createVocabPodcastController({
  getAllVocab,
  getFrenchVocab,
  getUserProgress: () => state.progress || {},
  getDailyLoopItems: () => dailyLoopController.getTodayLoopItems(),
  getAllLoopItems: () => dailyLoopController.getOptedInItems(),
  getDailyLoopSrsMap: () =>
    typeof dailyLoopController !== 'undefined' ? dailyLoopController.getSnapshot()?.srsById || {} : {},
  getSettings: () => state.settings,
  getActiveLanguages,
  getCustomLanguages,
  getCustomAiContext: () => uxAssistantController?.getCustomContext?.() || '',
  onPodcastCompleted: () => dailyLoopController.markPodcastListened(),
  onContextChanged: (ctx) => uxAssistantController.setActiveLearningContext(ctx),
  onOpenChatWithPrompt: (promptText) => uxAssistantController.openWithPrompt(promptText),
  showToast,
});

function resolveMainTab(viewId, engineMode = 'classic') {
  if (viewId === 'streak') return 'streak';
  if (viewId === 'loop' || (viewId === 'daily' && engineMode !== 'ash')) return 'today';
  if (viewId === 'triage' || viewId === 'manager' || viewId === 'folders') return 'learn';
  if (viewId === 'reader') return 'reader';
  if (viewId === 'podcast') return 'podcast';
  if (viewId === 'abitur' || viewId === 'feed' || (viewId === 'daily' && engineMode === 'ash')) return 'abitur';
  return 'today';
}

function prepareDailyReviewSession() {
  const todayKey = getTodayKey();
  const vocab = getAllVocab();
  const dueCandidates = vocab.filter(
    (w) => state.progress[w.id]?.status === 'learning' && isCardDueToday(state.progress[w.id], todayKey)
  );
  if (dueCandidates.length > 0) {
    const pkg = selectSweetSpotDailyPackage({
      candidates: dueCandidates,
      progress: state.progress,
      dailyGoal: dueCandidates.length,
      todayKey,
      prioritizeLearning: true,
      shuffleFn: fisherYatesShuffle,
    });
    if (pkg.ids.length > 0) {
      state.dailyDeck = {
        date: todayKey,
        mode: 'srs-review',
        queue: pkg.ids,
        completedIds: [],
        reQueuedIds: [],
        totalInitial: pkg.ids.length,
        sessionStats: { again: 0, good: 0, perfect: 0 },
      };
      ui.isFlipped = false;
      persistState();
      return;
    }
  }
  state.dailyDeck = {
    date: todayKey,
    mode: 'srs-review',
    queue: [],
    completedIds: [],
    reQueuedIds: [],
    totalInitial: 0,
    sessionStats: { again: 0, good: 0, perfect: 0 },
  };
  ui.isFlipped = false;
  persistState();
}

function switchToTab(target) {
  let nextView = ui.activeTab;
  let nextMode = ui.dailyEngineMode;
  const abiturOk = isAbiturSupported(getActiveLanguages());
  if (!abiturOk && ['feed', 'daily-ash'].includes(target)) {
    target = 'loop';
    showToast('Dieser Bereich benötigt Englisch oder Französisch als aktive Lernsprache');
  }
  if (target === 'today') {
    const remembered = ui.lastTodayView || 'loop';
    if (remembered === 'daily-classic') {
      nextView = 'daily';
      nextMode = 'classic';
    } else {
      nextView = 'loop';
    }
  } else if (target === 'daily-review') {
    prepareDailyReviewSession();
    nextView = 'daily';
    nextMode = 'classic';
    ui.lastTodayView = 'daily-classic';
  } else if (target === 'daily-classic') {
    if (state.dailyDeck?.mode === 'srs-review') {
      ensureDailyDeck(true);
    } else {
      ensureDailyDeck(false);
    }
    nextView = 'daily';
    nextMode = 'classic';
    ui.lastTodayView = 'daily-classic';
  } else if (target === 'loop') {
    nextView = 'loop';
    ui.lastTodayView = 'loop';
  } else if (target === 'learn') {
    nextView = ui.lastLearnView || 'manager';
  } else if (target === 'triage' || target === 'manager' || target === 'folders') {
    nextView = target;
    ui.lastLearnView = target;
  } else if (target === 'reader') {
    nextView = 'reader';
  } else if (target === 'podcast') {
    nextView = 'podcast';
  } else if (target === 'abitur') {
    const remembered = ui.lastAbiturView || 'abitur';
    if (remembered === 'daily-ash') {
      nextView = 'daily';
      nextMode = 'ash';
    } else if (remembered === 'feed') {
      nextView = 'feed';
    } else {
      nextView = 'abitur';
    }
  } else if (target === 'daily-ash') {
    nextView = 'daily';
    nextMode = 'ash';
    ui.lastAbiturView = 'daily-ash';
  } else if (target === 'feed') {
    nextView = 'feed';
    ui.lastAbiturView = 'feed';
  } else if (target === 'daily') {
    nextView = 'daily';
    nextMode = ui.dailyEngineMode === 'ash' ? 'ash' : 'classic';
  } else if (target === 'streak') {
    nextView = 'streak';
  }
  ui.activeTab = nextView;
  ui.dailyEngineMode = nextMode;
  if (!(['loop', 'triage'].includes(nextView) || (nextView === 'daily' && nextMode === 'classic'))) {
    window.__toggleLearningFullscreen?.(false);
    window.__toggleVocabFocusMode?.(false);
  }
  stopAllAudio();
  closeExampleWordPopover();
  renderAll();
}

if (typeof window !== 'undefined') {
  window.__openAppTab = (tabName) => {
    if (tabName === 'widget-settings') {
      openSettingsModal();
      activateSettingsTab('widgets');
      setTimeout(() => {
        document.getElementById('settings-widget-glass-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    const allowed = new Set([
      'today', 'learn', 'reader', 'podcast', 'abitur', 'streak',
      'daily', 'daily-classic', 'daily-review', 'daily-ash', 'triage', 'folders', 'manager', 'loop', 'feed',
    ]);
    if (allowed.has(tabName)) {
      switchToTab(tabName);
    }
  };
}

function renderAll() {
  renderHeaderStats();
  if (ui.activeTab !== 'abitur') {
    abiturController.stop();
  }
  if (ui.activeTab !== 'abitur') {
    oralExamController.stop();
  }
  if (ui.activeTab !== 'daily' || ui.dailyEngineMode !== 'ash') {
    antiShelfHelpController.stop();
  }
  if (ui.activeTab !== 'feed') {
    dopamineFeedController.stop();
  }
  if (ui.activeTab !== 'podcast') {
    vocabPodcastController.stop();
  }
  if (ui.activeTab !== 'reader') {
    bookReaderController.stop();
  }
  if (ui.activeTab !== 'daily') {
    stopMicRecognition();
  }
  if (ui.activeTab === 'daily') {
    const isAsh = ui.dailyEngineMode === 'ash';
    const ashStage = document.getElementById('ash-stage');
    const classicWrap = document.getElementById('classic-daily-wrap');
    const ashBtn = document.getElementById('mode-ash-btn');
    const classicBtn = document.getElementById('mode-classic-btn');
    ashStage?.classList.toggle('hidden', !isAsh);
    classicWrap?.classList.toggle('hidden', isAsh);
    ashBtn?.classList.toggle('active', isAsh);
    classicBtn?.classList.toggle('active', !isAsh);
    if (isAsh) {
      antiShelfHelpController.render(ashStage);
    } else {
      renderDailyControls();
      renderDailyStage();
    }
  } else if (ui.activeTab === 'triage') {
    renderTriage();
  } else if (ui.activeTab === 'folders') {
    renderFolders();
  } else if (ui.activeTab === 'manager') {
    renderManager();
  } else if (ui.activeTab === 'reader') {
    bookReaderController.render(document.getElementById('reader-stage'));
  } else if (ui.rootMode === 'grammar') {
    grammarDashboard.render(document.getElementById('grammar-dashboard-stage'));
  } else if (ui.activeTab === 'loop') {
    examAutopilotUi.render(document.getElementById('exam-autopilot-stage'));
    dailyLoopController.render(document.getElementById('loop-stage'));
    vocabCalendarController.render(document.getElementById('vocab-calendar-stage'));
  } else if (ui.activeTab === 'podcast') {
    vocabPodcastController.render(document.getElementById('podcast-stage'));
  } else if (ui.activeTab === 'abitur') {
    const sec = ui.abiturSection || 'tasks';
    document.querySelectorAll('#abitur-section-tabs [data-abi-section]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.abiSection === sec);
    });
    document.getElementById('abitur-mode-bar')?.classList.toggle('hidden', sec !== 'tasks');
    document.getElementById('abitur-stage')?.classList.toggle('hidden', sec !== 'tasks');
    document.getElementById('oral-exam-stage')?.classList.toggle('hidden', sec !== 'oral');
    document.getElementById('word-upgrade-stage')?.classList.toggle('hidden', sec !== 'upgrade');
    if (sec === 'tasks') {
      abiturController.render();
    } else if (sec === 'oral') {
      oralExamController.render(document.getElementById('oral-exam-stage'));
    } else if (sec === 'upgrade') {
      wordUpgradeController.render(document.getElementById('word-upgrade-stage'));
    }
  } else if (ui.activeTab === 'feed') {
    dopamineFeedController.render(document.getElementById('feed-stage'));
  } else if (ui.activeTab === 'streak') {
    renderStreakPage();
  }
}

function wireStaticEvents() {
  const sidebarEl = document.getElementById('app-sidebar');
  const sidebarBackdropEl = document.getElementById('sidebar-backdrop');

  const clearMobileSidebarDragStyles = () => {
    if (sidebarEl) {
      sidebarEl.classList.remove('no-transition');
      sidebarEl.style.transform = '';
    }
    if (sidebarBackdropEl) {
      sidebarBackdropEl.classList.remove('no-transition');
      sidebarBackdropEl.style.opacity = '';
    }
  };

  const closeMobileSidebar = () => {
    clearMobileSidebarDragStyles();
    document.body.classList.remove('sidebar-mobile-open');
    document.getElementById('mobile-sidebar-open-btn')?.setAttribute('aria-expanded', 'false');
  };

  const openMobileSidebar = () => {
    // Zwei-Vorhänge-Exklusivität: Öffnen des linken Menüs schließt offenen Kurs-Chat sofort
    window.__closeKursChatDrawer?.();
    clearMobileSidebarDragStyles();
    document.body.classList.add('sidebar-mobile-open');
    document.getElementById('mobile-sidebar-open-btn')?.setAttribute('aria-expanded', 'true');
  };

  if (typeof window !== 'undefined') {
    window.__closeMobileSidebar = closeMobileSidebar;
    window.__openMobileSidebar = openMobileSidebar;
  }

  const toggleSidebar = () => {
    const isMobile = window.matchMedia('(max-width: 860px)').matches;
    if (isMobile) {
      if (document.body.classList.contains('sidebar-mobile-open')) {
        closeMobileSidebar();
      } else {
        openMobileSidebar();
      }
    } else {
      const nextCollapsed = !document.body.classList.contains('sidebar-collapsed');
      document.body.classList.toggle('sidebar-collapsed', nextCollapsed);
      document.getElementById('sidebar-collapse-btn')?.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true');
      try {
        sessionStorage.setItem('indexos_sidebar_collapsed', nextCollapsed ? '1' : '0');
      } catch {
        // ignore
      }
    }
  };

  // Mobiler linker Vorhang: 1:1 translate3d Wischgeste (Android/iOS-System-Zurück-sicher ab 16–56px links)
  let leftCurtainDrag = null;
  const isMobileViewport = () => window.matchMedia('(max-width: 860px)').matches;
  const hasHorizontalScrollParent = (node) => {
    let el = node;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.scrollWidth > el.clientWidth + 4) {
        const ov = getComputedStyle(el).overflowX;
        if (ov === 'auto' || ov === 'scroll') return true;
      }
      el = el.parentElement;
    }
    return false;
  };

  document.addEventListener('pointerdown', (e) => {
    if (!isMobileViewport() || !sidebarEl || !sidebarBackdropEl) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (document.body.classList.contains('vocab-focus-mode')) return;
    if (document.querySelector('.modal-backdrop:not(.hidden)')) return;

    const isOpen = document.body.classList.contains('sidebar-mobile-open');
    const sidebarW = Math.max(240, sidebarEl.getBoundingClientRect().width || 276);

    if (!isOpen) {
      // System-Zurück-Schutz: äußerste 0–15px Kante auf Android/iOS bewusst aussparen
      if (e.clientX < 16 || e.clientX > 56) return;
      if (e.target.closest('input, textarea, select, [contenteditable], .ux-chat-drawer, .ux-right-edge-zone, .dl-card-stage, #active-flashcard')) {
        return;
      }
      if (hasHorizontalScrollParent(e.target)) return;
      leftCurtainDrag = {
        mode: 'open',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocityX: 0,
        engaged: false,
        width: sidebarW,
        tx: -sidebarW,
      };
    } else if (sidebarEl.contains(e.target) && !e.target.closest('input, textarea, select')) {
      leftCurtainDrag = {
        mode: 'close',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocityX: 0,
        engaged: false,
        width: sidebarW,
        tx: 0,
      };
    }
  });

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!leftCurtainDrag || e.pointerId !== leftCurtainDrag.pointerId) return;
      const dx = e.clientX - leftCurtainDrag.startX;
      const dy = e.clientY - leftCurtainDrag.startY;

      if (!leftCurtainDrag.engaged) {
        if (Math.hypot(dx, dy) < 12) return;
        const isValidHoriz =
          leftCurtainDrag.mode === 'open'
            ? dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.15
            : dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.15;
        if (!isValidHoriz) {
          leftCurtainDrag = null;
          return;
        }
        leftCurtainDrag.engaged = true;
        if (leftCurtainDrag.mode === 'open') {
          window.__closeKursChatDrawer?.();
        }
        sidebarEl.classList.add('no-transition');
        sidebarBackdropEl.classList.add('no-transition');
      }

      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - leftCurtainDrag.lastTime);
      leftCurtainDrag.velocityX = (e.clientX - leftCurtainDrag.lastX) / dt;
      leftCurtainDrag.lastX = e.clientX;
      leftCurtainDrag.lastTime = now;

      const w = leftCurtainDrag.width;
      const tx =
        leftCurtainDrag.mode === 'open'
          ? Math.min(0, Math.max(-w, -w + dx))
          : Math.min(0, Math.max(-w, dx));
      leftCurtainDrag.tx = tx;
      sidebarEl.style.transform = `translate3d(${tx}px, 0, 0)`;
      const progress = Math.max(0, Math.min(1, 1 + tx / w));
      sidebarBackdropEl.style.opacity = String(progress);
    },
    { passive: false }
  );

  const finishLeftCurtainDrag = (e) => {
    if (!leftCurtainDrag || e.pointerId !== leftCurtainDrag.pointerId) return;
    const st = leftCurtainDrag;
    leftCurtainDrag = null;
    if (!st.engaged) return;

    if (st.mode === 'open') {
      const pulled = st.width + st.tx;
      if (pulled > 55 || st.velocityX > 0.35) {
        openMobileSidebar();
      } else {
        closeMobileSidebar();
      }
    } else {
      const pushed = -st.tx;
      if (pushed > 65 || st.velocityX < -0.35) {
        closeMobileSidebar();
      } else {
        openMobileSidebar();
      }
    }
  };
  document.addEventListener('pointerup', finishLeftCurtainDrag);
  document.addEventListener('pointercancel', finishLeftCurtainDrag);

  try {
    if (sessionStorage.getItem('indexos_sidebar_collapsed') === '1') {
      document.body.classList.add('sidebar-collapsed');
      document.getElementById('sidebar-collapse-btn')?.setAttribute('aria-expanded', 'false');
    }
  } catch {
    // ignore
  }

  document.getElementById('sidebar-collapse-btn')?.addEventListener('click', toggleSidebar);
  document.getElementById('mobile-sidebar-open-btn')?.addEventListener('click', toggleSidebar);
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('mobile-brand-btn')?.addEventListener('click', () => {
    ui.rootMode = 'vocab';
    switchToTab('today');
    window.__toggleVocabFocusMode?.(true);
    closeMobileSidebar();
  });
  document.getElementById('mobile-world-toggle-btn')?.addEventListener('click', () => {
    const nextIsGrammar = ui.rootMode !== 'grammar';
    ui.rootMode = nextIsGrammar ? 'grammar' : 'vocab';
    if (nextIsGrammar) {
      ui.grammarSection = 'home';
      grammarDashboard?.setView('home');
    }
    renderAll();
  });

  // Grundseiten-Schieberegler direkt unter INDEX OS (Vokabeln | Grammatik — stationär!)
  const rootSliderEl = document.getElementById('root-mode-slider');
  if (rootSliderEl && !rootModeSlider) {
    rootModeSlider = createSegmentedSlider({
      container: rootSliderEl,
      ariaLabel: 'Grundseite wechseln',
      compact: true,
      value: ui.rootMode || 'vocab',
      tone: ui.rootMode === 'grammar' ? 'grammar' : 'vocab',
      options: [
        { id: 'vocab', label: 'Vokabeln', tone: 'vocab' },
        { id: 'grammar', label: 'Grammatik', tone: 'grammar' },
      ],
      onChange: (nextRoot) => {
        const nextIsGrammar = nextRoot === 'grammar';
        ui.rootMode = nextIsGrammar ? 'grammar' : 'vocab';
        if (nextIsGrammar) {
          ui.grammarSection = 'home';
          grammarDashboard?.setView('home');
        }
        renderAll();
      },
    });
  }

  const selectGrammarSection = (section) => {
    ui.rootMode = 'grammar';
    ui.grammarSection = section || 'home';
    if (section === 'quickcheck') {
      grammarDashboard?.setView('chapters');
      renderAll();
      grammarChaptersUi.startDiagnostic('all');
    } else {
      grammarDashboard?.setView(section || 'home');
      renderAll();
    }
    closeMobileSidebar();
  };

  // Grammatik-Einträge in der linken Seitenleiste
  document.querySelectorAll('#grammar-sidebar-nav .sidebar-nav-item[data-grammar-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectGrammarSection(btn.dataset.grammarSection || 'home');
    });
  });

  // Baugleicher Schieberegler unten in der Grammatik-Grundseite (Synchronisiert)
  const grammarSliderEl = document.getElementById('grammar-bottom-slider');
  if (grammarSliderEl && !grammarBottomSlider) {
    grammarBottomSlider = createSegmentedSlider({
      container: grammarSliderEl,
      ariaLabel: 'Grammatik-Bereiche',
      value: ui.grammarSection || 'home',
      tone: 'grammar',
      options: [
        { id: 'home', label: 'Übersicht', tone: 'grammar' },
        { id: 'compass', label: 'Kompass', tone: 'grammar' },
        { id: 'chapters', label: 'Kapitel', tone: 'grammar' },
        { id: 'quickcheck', label: '2-Min.-Check', tone: 'grammar' },
        { id: 'overview', label: 'Baustellen', tone: 'grammar' },
        { id: 'vault', label: 'Vault', tone: 'grammar' },
      ],
      onChange: (section) => selectGrammarSection(section),
    });
  }

  // Abitur-Arbeitsbereich umschalten (Aufgaben 15-25 Min. | Mündlich | Ausdruck-Upgrade)
  document.querySelectorAll('#abitur-section-tabs [data-abi-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.abiturSection = btn.dataset.abiSection || 'tasks';
      renderAll();
    });
  });

  // Aufklapp-Menüs in der Wortliste sauber schließen (bei Auswahl oder Klick außerhalb)
  const closeManagerDropdowns = (exceptEl = null) => {
    document.querySelectorAll('.action-dropdown[open]').forEach((el) => {
      if (el !== exceptEl) el.removeAttribute('open');
    });
  };
  document.querySelectorAll('.action-dropdown').forEach((dd) => {
    dd.addEventListener('toggle', () => {
      if (dd.open) closeManagerDropdowns(dd);
    });
    dd.querySelectorAll('.action-dropdown-item').forEach((item) => {
      item.addEventListener('click', () => dd.removeAttribute('open'));
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('.action-dropdown')) {
      closeManagerDropdowns();
    }
  });

  // Navigation Tabs (5 fixed HIG main tabs + sub-segments + brand/streak shortcuts)
  document.getElementById('brand-btn').addEventListener('click', () => {
    ui.rootMode = 'vocab';
    switchToTab('today');
    window.__toggleVocabFocusMode?.(true);
    closeMobileSidebar();
  });
  document.getElementById('streak-chip')?.addEventListener('click', () => {
    const todayDate = parseLocalDateKey(getTodayKey());
    ui.rootMode = 'vocab';
    ui.streakViewMonth = { year: todayDate.getFullYear(), month: todayDate.getMonth() };
    ui.streakSelectedDate = getTodayKey();
    switchToTab('streak');
    closeMobileSidebar();
  });
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      switchToTab(targetTab);
      if (targetTab === 'today') {
        window.__toggleVocabFocusMode?.(true);
      } else {
        window.__toggleVocabFocusMode?.(false);
      }
      closeMobileSidebar();
    });
  });
  document.querySelectorAll('.subnav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.subview === 'abitur') ui.lastAbiturView = 'abitur';
      switchToTab(btn.dataset.subview);
    });
  });
  document.getElementById('settings-btn')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('vocab-focus-btn')?.addEventListener('click', closeMobileSidebar);

  document.getElementById('mode-ash-btn')?.addEventListener('click', () => {
    ui.dailyEngineMode = 'ash';
    renderAll();
  });
  document.getElementById('mode-classic-btn')?.addEventListener('click', () => {
    ui.dailyEngineMode = 'classic';
    renderAll();
  });

  // Theme Toggle
  document.getElementById('theme-toggle').addEventListener('click', () => {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    persistState();
    renderHeaderStats();
    syncAppearanceSettingsUi();
  });

  // Fokus-Timer (Klick = Start/Pause, Doppelklick = Reset)
  let timerSeconds = 0;
  let timerInterval = null;
  const timerBtn = document.getElementById('timer-toggle-btn');
  const timerDisp = document.getElementById('timer-display');
  const renderTimer = () => {
    const mins = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
    const secs = String(timerSeconds % 60).padStart(2, '0');
    if (timerDisp) timerDisp.textContent = `${mins}:${secs}`;
  };
  timerBtn?.addEventListener('click', () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
      timerBtn.classList.remove('running');
    } else {
      timerBtn.classList.add('running');
      timerInterval = setInterval(() => {
        timerSeconds++;
        renderTimer();
      }, 1000);
    }
  });
  timerBtn?.addEventListener('dblclick', () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
      timerBtn.classList.remove('running');
    }
    timerSeconds = 0;
    renderTimer();
    showToast('Fokus-Timer zurückgesetzt');
  });

  // Router Trace Toggle & Live JSON Editor
  document.getElementById('toggle-trace-btn').addEventListener('click', () => {
    document.getElementById('router-trace-panel').classList.toggle('hidden');
  });
  document.getElementById('open-json-editor-btn')?.addEventListener('click', openJsonEditor);

  // Globaler Mikrofon-Schieberegler OBEN (Hands-Free Durchjagen)
  document.getElementById('global-mic-toggle')?.addEventListener('change', (e) => {
    state.settings.micMode = e.target.checked;
    ui.micTranscript = '';
    ui.micVerdict = null;
    persistState();
    renderDailyControls();
    renderDailyStage();
    if (state.settings.micMode) {
      showToast('Mikrofon-Modus AN — sprich die Erklärung laut aus!');
      startMicForActiveCard();
    } else {
      stopMicRecognition();
      showToast('Mikrofon-Modus AUS');
    }
  });

  // Fällige SM-2 Karten gezielt üben
  document.getElementById('practice-due-btn')?.addEventListener('click', () => {
    const todayKey = getTodayKey();
    const dueIds = fisherYatesShuffle(
      getAllVocab()
        .filter((w) => {
          const p = state.progress[w.id];
          return p?.status === 'learning' && p?.nextDueAt && p.nextDueAt <= todayKey;
        })
        .map((w) => w.id)
    );
    if (dueIds.length === 0) return;
    state.dailyDeck = {
      date: todayKey,
      queue: dueIds,
      completedIds: [],
      reQueuedIds: [],
      totalInitial: dueIds.length,
      sessionStats: { again: 0, good: 0, perfect: 0 },
    };
    ui.isFlipped = false;
    persistState();
    renderAll();
    showToast(`${dueIds.length} heute fällige FSRS-6 Vokabel(n) gestartet`);
  });

  // Gezielt Aktiv-Wortschatz im Einsetz-Modus üben
  document.getElementById('practice-active-btn')?.addEventListener('click', () => {
    const activeIds = fisherYatesShuffle(
      getAllVocab()
        .filter((w) => state.progress[w.id]?.vocabScope === 'active')
        .map((w) => w.id)
    );
    if (activeIds.length === 0) return;
    state.settings.clozeMode = true;
    state.settings.reverseDirection = false;
    state.settings.listeningMode = false;
    state.dailyDeck = {
      date: getTodayKey(),
      queue: activeIds,
      completedIds: [],
      reQueuedIds: [],
      totalInitial: activeIds.length,
      sessionStats: { again: 0, good: 0, perfect: 0 },
    };
    ui.isFlipped = false;
    ui.clozeInput = '';
    ui.clozeVerdict = null;
    persistState();
    renderAll();
    showToast(`Aktiv-Wortschatz-Übung (${activeIds.length} Wörter im Einsetz-Modus) gestartet`);
  });

  // Daily Deck Controls
  document.getElementById('practice-hard-btn')?.addEventListener('click', () => {
    const hardIds = fisherYatesShuffle(
      getAllVocab()
        .filter(
          (w) =>
            (state.progress[w.id]?.timesAgain || 0) > 0 &&
            state.progress[w.id]?.status !== 'mastered'
        )
        .map((w) => w.id)
    );
    if (hardIds.length === 0) return;
    state.dailyDeck = {
      date: getTodayKey(),
      queue: hardIds,
      completedIds: [],
      reQueuedIds: [],
      totalInitial: hardIds.length,
      sessionStats: { again: 0, good: 0, perfect: 0 },
    };
    ui.isFlipped = false;
    ui.showContextHint = false;
    ui.showPromptDetails = false;
    persistState();
    renderAll();
    showToast(
      `Fokus-Runde mit ${
        hardIds.length === 1 ? '1 schwierigen Vokabel' : `${hardIds.length} schwierigen Vokabeln`
      } gestartet`
    );
  });
  const toggleClozeMode = () => {
    state.settings.clozeMode = !state.settings.clozeMode;
    if (state.settings.clozeMode) {
      state.settings.reverseDirection = false;
      state.settings.listeningMode = false;
    }
    ui.isFlipped = false;
    ui.clozeInput = '';
    ui.clozeVerdict = null;
    persistState();
    renderDailyControls();
    renderDailyStage();
    showToast(
      state.settings.clozeMode
        ? 'Satz-Einsetz-Modus aktiv — Zielwort aktiv eintippen!'
        : 'Satz-Einsetz-Modus deaktiviert'
    );
  };
  document.getElementById('quick-cloze-btn')?.addEventListener('click', toggleClozeMode);

  const toggleDirectionMode = () => {
    state.settings.reverseDirection = !state.settings.reverseDirection;
    if (state.settings.reverseDirection) {
      state.settings.listeningMode = false;
      state.settings.clozeMode = false;
      ui.listeningRevealed = false;
    }
    ui.isFlipped = false;
    ui.showContextHint = false;
    persistState();
    renderDailyControls();
    renderDailyStage();
    const curId = state.dailyDeck?.queue?.[0];
    const curVocab = curId ? getVocabById(curId) : null;
    const dirMeta = getDirectionLabels(
      curVocab?.language || getPrimaryLearningLang(),
      state.settings.nativeLang || 'de',
      getCustomLanguages()
    );
    showToast(
      state.settings.reverseDirection
        ? `Richtung: ${dirMeta.nativeToTarget} (${dirMeta.targetName} aktiv abrufen)`
        : `Richtung: ${dirMeta.targetToNative} (Standard)`
    );
  };
  document.getElementById('quick-direction-btn')?.addEventListener('click', toggleDirectionMode);

  const toggleListeningMode = () => {
    state.settings.listeningMode = !state.settings.listeningMode;
    if (state.settings.listeningMode) {
      state.settings.reverseDirection = false;
      state.settings.clozeMode = false;
    }
    ui.listeningRevealed = false;
    persistState();
    renderDailyControls();
    renderDailyStage();
    showToast(
      state.settings.listeningMode
        ? 'Hör-Modus aktiviert — erst hören, dann aufdecken'
        : 'Hör-Modus deaktiviert'
    );
    if (state.settings.listeningMode && !ui.isFlipped && state.dailyDeck?.queue?.[0]) {
      const cur = getVocabById(state.dailyDeck.queue[0]);
      if (cur) handleSpeak(cur.word, 'vocab', cur.language);
    }
  };
  document.getElementById('quick-listening-btn')?.addEventListener('click', toggleListeningMode);
  document.getElementById('quick-autoimg-btn')?.addEventListener('click', () => {
    state.settings.autoLoadImage = !state.settings.autoLoadImage;
    persistState();
    renderDailyControls();
  });
  document.getElementById('toggle-filters-btn').addEventListener('click', () => {
    document.getElementById('deck-filters-body').classList.toggle('hidden');
  });
  document.getElementById('reshuffle-btn').addEventListener('click', () => {
    ensureDailyDeck(true);
    renderAll();
  });
  document.getElementById('preset-b2c1')?.addEventListener('click', () => {
    state.settings.selectedLevels = ['B2', 'C1'];
    ensureDailyDeck(true);
    renderAll();
    showToast('Abitur-Fokus aktiv: nur B2 & C1');
  });
  document.getElementById('preset-b1b2').addEventListener('click', () => {
    state.settings.selectedLevels = ['B1', 'B2'];
    ensureDailyDeck(true);
    renderAll();
  });
  document.getElementById('preset-all').addEventListener('click', () => {
    state.settings.selectedLevels = [...CEFR_LEVELS];
    ensureDailyDeck(true);
    renderAll();
  });

  const handleLimitChange = (val) => {
    applyDailyGoalChange(val, { rebuildDeck: true, silent: false });
  };
  document.getElementById('daily-limit-num').addEventListener('change', (e) => {
    handleLimitChange(e.target.value);
  });
  document.getElementById('daily-limit-slider').addEventListener('input', (e) => {
    document.getElementById('daily-limit-num').value = e.target.value;
  });
  document.getElementById('daily-limit-slider').addEventListener('change', (e) => {
    handleLimitChange(e.target.value);
  });
  document.getElementById('daily-prioritize-learning')?.addEventListener('change', (e) => {
    state.settings.prioritizeLearning = e.target.checked;
    ensureDailyDeck(true);
    renderAll();
  });
  document.getElementById('daily-folder-filter')?.addEventListener('change', (e) => {
    state.settings.dailyFolderId = e.target.value || 'ALL';
    ensureDailyDeck(true);
    renderAll();
  });
  document.getElementById('triage-folder-filter')?.addEventListener('change', (e) => {
    ui.triageFolderId = e.target.value || 'ALL';
    renderTriage();
  });

  // Folder Tree Tab Controls
  document.getElementById('folder-search-input')?.addEventListener('input', (e) => {
    ui.folderSearchQuery = e.target.value;
    if (ui.folderSearchQuery.trim()) ensureOxfordLevelsLoaded({ levels: ['ALL'] });
    renderFolders();
  });
  document.getElementById('folders-new-word-btn')?.addEventListener('click', () => {
    const folders = getAllFolders();
    openVocabEditor(null, ui.activeFolderId || getRootFolderId(folders));
  });
  document.getElementById('folders-open-json-btn')?.addEventListener('click', openJsonEditor);
  document.getElementById('folders-demo-deep-btn')?.addEventListener('click', () => {
    const folders = getAllFolders();
    ui.oxfordSubtopicsExpanded = !ui.oxfordSubtopicsExpanded;
    ui.activeFolderId = getRootFolderId(folders);
    renderFolders();
    showToast(
      ui.oxfordSubtopicsExpanded
        ? 'Oxford 5000 Unterthemen eingeblendet'
        : 'Oxford 5000 wieder als kompakte Vokabeldatei zusammengefasst'
    );
  });
  document.getElementById('folders-ai-sort-btn')?.addEventListener('click', async () => {
    const folders = getAllFolders();
    const rootId = getRootFolderId(folders);
    const opts = buildFolderOptions(folders);
    const vocab = getAllVocab();
    // Sortiere benutzerdefinierte oder im Root liegende Wörter automatisch in thematische Unterordner
    const candidates = vocab
      .filter((w) => w.folderId === rootId || w.id.startsWith('custom-'))
      .slice(0, 12);
    if (candidates.length === 0) {
      showToast('Alle Vokabeln sind bereits sauber in Themen-Unterordnern einsortiert!');
      return;
    }
    let moved = 0;
    for (const w of candidates) {
      const fallback = inferDefaultFolderId(w, folders);
      const res = await routeFolderSuggestion(w, opts, state.settings, fallback);
      if (res.folderId && res.folderId !== w.folderId) {
        if (!state.wordOverrides) state.wordOverrides = {};
        state.wordOverrides[w.id] = { ...(state.wordOverrides[w.id] || {}), folderId: res.folderId };
        moved++;
      }
      updateRouterStatus(res.badge, res.stage, res.trace);
    }
    persistState();
    renderAll();
    showToast(`KI-Auto-Sortieren: ${moved} Vokabel(n) in passende Themen-Ordner einsortiert`);
  });

  // Triage Controls
  document.getElementById('triage-include-learning').addEventListener('change', (e) => {
    ui.triageIncludeLearning = e.target.checked;
    renderTriage();
  });
  document.getElementById('triage-preset-b2c1')?.addEventListener('click', () => {
    ui.triageLevels = ['B2', 'C1'];
    ensureOxfordLevelsLoaded({ levels: ui.triageLevels });
    renderTriage();
  });
  document.getElementById('triage-preset-a1a2').addEventListener('click', () => {
    ui.triageLevels = ['A1', 'A2'];
    renderTriage();
  });
  document.getElementById('triage-preset-b1b2').addEventListener('click', () => {
    ui.triageLevels = ['B1', 'B2'];
    ensureOxfordLevelsLoaded({ levels: ui.triageLevels });
    renderTriage();
  });
  document.getElementById('triage-preset-all').addEventListener('click', () => {
    ui.triageLevels = [...CEFR_LEVELS];
    ensureOxfordLevelsLoaded({ levels: ['ALL'] });
    renderTriage();
  });
  document.getElementById('triage-undo-btn').addEventListener('click', undoTriage);

  // Manager Controls
  document.getElementById('manager-search').addEventListener('input', (e) => {
    ui.managerQuery = e.target.value;
    ui.managerVisibleCount = 40;
    if (ui.managerQuery.trim()) ensureOxfordLevelsLoaded({ levels: ['ALL'] });
    renderManager();
  });
  document.getElementById('manager-search').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ui.managerQuery = '';
      ui.managerVisibleCount = 40;
      e.target.value = '';
      e.target.blur();
      renderManager();
    }
  });
  document.getElementById('filter-false-friends-btn')?.addEventListener('click', () => {
    const isAlready = ui.managerQuery.trim().toLowerCase() === 'falscher freund';
    ui.managerQuery = isAlready ? '' : 'Falscher Freund';
    ui.managerVisibleCount = 40;
    document.getElementById('manager-search').value = ui.managerQuery;
    renderManager();
  });
  document.getElementById('clear-filters-btn')?.addEventListener('click', () => {
    ui.managerQuery = '';
    ui.managerStatus = 'all';
    ui.managerLevel = 'ALL';
    ui.managerPos = 'ALL';
    ui.managerSort = 'default';
    ui.managerVisibleCount = 25;
    ui.managerFrVisibleCount = 25;
    document.getElementById('manager-search').value = '';
    const statusSel = document.getElementById('manager-status-select');
    if (statusSel) statusSel.value = 'all';
    document.getElementById('manager-level-select').value = 'ALL';
    document.getElementById('manager-pos-select').value = 'ALL';
    document.getElementById('manager-sort-select').value = 'default';
    renderManager();
  });
  document.getElementById('random-word-btn')?.addEventListener('click', () => {
    const pool = getAllVocab().filter((w) => state.progress[w.id]?.status !== 'mastered');
    const source = pool.length > 0 ? pool : getAllVocab();
    if (source.length === 0) return;
    const pick = source[Math.floor(Math.random() * source.length)];
    ui.managerQuery = pick.word;
    ui.managerStatus = 'all';
    ui.managerLevel = 'ALL';
    ui.managerPos = 'ALL';
    ui.managerVisibleCount = 25;
    ui.expandedWordId = pick.id;
    document.getElementById('manager-search').value = pick.word;
    const statusSel = document.getElementById('manager-status-select');
    if (statusSel) statusSel.value = 'all';
    document.getElementById('manager-level-select').value = 'ALL';
    document.getElementById('manager-pos-select').value = 'ALL';
    renderManager();
    showToast(`Zufallswort: ${pick.word} (${pick.level})`);
  });
  document.getElementById('train-filtered-btn')?.addEventListener('click', () => {
    const ids = fisherYatesShuffle(ui.lastFilteredIds || []);
    if (ids.length === 0) return;
    state.dailyDeck = {
      date: getTodayKey(),
      queue: ids,
      completedIds: [],
      reQueuedIds: [],
      totalInitial: ids.length,
      sessionStats: { again: 0, good: 0, perfect: 0 },
    };
    ui.isFlipped = false;
    ui.showContextHint = false;
    ui.showPromptDetails = false;
    persistState();
    switchToTab('daily-classic');
    showToast(
      `Filter-Deck mit ${ids.length === 1 ? '1 Vokabel' : `${ids.length} Vokabeln`} gestartet`
    );
  });
  document.getElementById('mark-filtered-active-btn')?.addEventListener('click', () => {
    const ids = ui.lastFilteredIds || [];
    if (ids.length === 0) return;
    let changed = 0;
    for (const id of ids) {
      const prev = state.progress[id] || {
        status: 'learning',
        repetitions: 0,
        interval: 0,
        easeFactor: 2.5,
        timesSeen: 0,
        reviewLog: [],
      };
      if (prev.vocabScope !== 'active') {
        state.progress[id] = { ...prev, vocabScope: 'active' };
        changed++;
      }
    }
    if (changed === 0) return;
    persistState();
    renderAll();
    showToast(`${changed} gefilterte Vokabel(n) in deinen Aktiv-Wortschatz übernommen!`);
  });
  document.getElementById('manager-status-select')?.addEventListener('change', (e) => {
    ui.managerStatus = e.target.value || 'all';
    ui.managerVisibleCount = 25;
    ui.managerFrVisibleCount = 25;
    ui.managerVisibleByLang = {};
    renderManager();
  });
  document.getElementById('manager-level-select').addEventListener('change', (e) => {
    ui.managerLevel = e.target.value;
    ui.managerVisibleCount = 25;
    ui.managerFrVisibleCount = 25;
    if (ui.managerLevel) ensureOxfordLevelsLoaded({ levels: [ui.managerLevel] });
    renderManager();
  });
  document.getElementById('manager-pos-select').addEventListener('change', (e) => {
    ui.managerPos = e.target.value;
    ui.managerVisibleCount = 25;
    ui.managerFrVisibleCount = 25;
    renderManager();
  });
  document.getElementById('manager-sort-select').addEventListener('change', (e) => {
    ui.managerSort = e.target.value;
    ui.managerVisibleCount = 25;
    ui.managerFrVisibleCount = 25;
    renderManager();
  });
  document.getElementById('reset-mastered-btn').addEventListener('click', () => {
    for (const [id, entry] of Object.entries(state.progress)) {
      if (entry?.status === 'mastered') delete state.progress[id];
    }
    persistState();
    ensureDailyDeck(false);
    renderAll();
  });

  const addForm = document.getElementById('add-word-form');
  document.getElementById('open-add-word-btn').addEventListener('click', () => {
    addForm.classList.toggle('hidden');
  });
  document.getElementById('export-json-btn').addEventListener('click', () => {
    const allWords = getAllVocab();
    const blob = new Blob([JSON.stringify(allWords, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `index-os-vocab-${allWords.length}.json`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`${allWords.length} Vokabeln als JSON exportiert`);
  });

  document.getElementById('export-csv-btn')?.addEventListener('click', () => {
    const vocab = getAllVocab();
    const q = ui.managerQuery.trim().toLowerCase();
    const rows = vocab.filter((w) => {
      const entry = state.progress[w.id];
      const st = entry?.status || 'new';
      if (ui.managerStatus === 'hard') {
        if (!((entry?.timesAgain || 0) > 0 && st !== 'mastered')) return false;
      } else if (ui.managerStatus === 'active') {
        if (entry?.vocabScope !== 'active') return false;
      } else if (ui.managerStatus !== 'all' && st !== ui.managerStatus) return false;
      if (ui.managerLevel !== 'ALL' && w.level !== ui.managerLevel) return false;
      if (ui.managerPos !== 'ALL' && w.pos !== ui.managerPos) return false;
      if (!q) return true;
      return (
        String(w.word || '').toLowerCase().includes(q) ||
        String(w.translation || '').toLowerCase().includes(q) ||
        String(w.example || '').toLowerCase().includes(q)
      );
    });
    const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Word', 'Phonetic', 'Level', 'POS', 'Scope', 'Translation', 'Example', 'Mnemonic'].join(',');
    const body = rows
      .map((w) =>
        [
          w.word,
          w.ipa || w.phonetic || '',
          w.level,
          w.pos,
          state.progress[w.id]?.vocabScope === 'active' ? 'Aktiv' : 'Passiv',
          w.translation,
          w.example,
          state.customMnemonics?.[w.id] || w.mnemonic,
        ]
          .map(csvEsc)
          .join(',')
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + '\n' + body], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `index-os-export-${rows.length}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`${rows.length} Vokabeln als CSV exportiert`);
  });
  const importFileInput = document.getElementById('import-json-file');
  document.getElementById('import-json-btn').addEventListener('click', () => {
    importFileInput.click();
  });
  importFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error('JSON muss ein Array sein.');
      const existing = new Set(getAllVocab({ includeDisabled: true }).map((w) => w.word.toLowerCase()));
      const newBatch = [];
      let added = 0;
      for (const item of parsed) {
        if (!item?.word || !item?.translation) continue;
        const key = String(item.word).trim().toLowerCase();
        if (existing.has(key)) continue;
        existing.add(key);
        newBatch.push({
          id: item.id || `imp-${Date.now()}-${added}`,
          language: normalizeLangCode(item.language || getPrimaryLearningLang(), getPrimaryLearningLang()),
          word: String(item.word).trim(),
          phonetic: item.phonetic || '',
          pos: item.pos || 'Nomen',
          level: [...CEFR_LEVELS, 'C2'].includes(item.level) ? item.level : 'B1',
          translation: String(item.translation).trim(),
          example: item.example || '',
          mnemonic: item.mnemonic || '',
          imagePrompt: item.imagePrompt || '',
          userAdded: true,
        });
        added++;
      }
      if (newBatch.length > 0) {
        const stamped = stampDeckSourceOnCards(newBatch, {
          sourceKind: 'imported',
          sourceLabel: `JSON · ${file.name}`,
        });
        state.customWords.push(...stamped);
      }
      persistState();
      refreshCrossIndex();
      deckSourcesController?.render?.();
      updateRouterStatus(`JSON Import: ${added} neue Vokabel(n) geladen`, 1, [
        `Importiert aus ${file.name}: +${added} Wörter`,
      ]);
      renderAll();
    } catch (err) {
      updateRouterStatus(`Import-Fehler: ${err.message}`, 3, [err.message]);
    } finally {
      e.target.value = '';
    }
  });

  createDeckImporterController({
    getAllVocab: () => getAllVocab({ includeDisabled: true }),
    getAllFolders,
    buildFolderOptions,
    getDefaultLang: () => {
      if (ui.managerLangMode === 'en' || ui.managerLangMode === 'fr') return ui.managerLangMode;
      return getPrimaryLearningLang();
    },
    onCommitCards: (cards, { addToLoop = false, duplicateCount = 0, sourceKind = 'imported', sourceLabel = '' } = {}) => {
      if (!Array.isArray(cards) || cards.length === 0) return;
      const stamped = stampDeckSourceOnCards(cards, { sourceKind, sourceLabel });
      state.customWords.push(...stamped);
      persistState();
      refreshCrossIndex();
      if (addToLoop && typeof dailyLoopController !== 'undefined') {
        dailyLoopController.bulkAddToLoop(stamped.map((c) => c.id));
      }
      ensureDailyDeck(false);
      deckSourcesController?.render?.();
      renderAll();
      const dupNote = duplicateCount > 0 ? ` (${duplicateCount} Duplikate übersprungen)` : '';
      const loopNote = addToLoop ? ' · in Lernloop aufgenommen' : '';
      showToast(`${stamped.length} Vokabel(n) importiert${dupNote}${loopNote}`);
    },
    showToast,
  });

  deckWorkshopController = createDeckWorkshopController({
    getAllVocab: () => getAllVocab({ includeDisabled: true }),
    getAllFolders,
    buildFolderOptions,
    getAvailableLanguages: () =>
      getAllLanguages({ customLanguages: getCustomLanguages(), settings: state.settings }).map((l) => ({
        code: l.code,
        name: l.nameDe || l.name || l.code.toUpperCase(),
      })),
    getDefaultLang: () => {
      if (ui.managerLangMode && ui.managerLangMode !== 'all' && ui.managerLangMode !== 'split') {
        return ui.managerLangMode;
      }
      return getPrimaryLearningLang();
    },
    openSettingsLearningSection: () => {
      openSettingsModal();
      activateSettingsTab('learning');
    },
    getHistory: () => (Array.isArray(state.deckHistory) ? state.deckHistory : []),
    onRecordHistory: (entry) => {
      state.deckHistory = appendDeckHistory(state.deckHistory, entry);
      persistState();
    },
    onMarkHistoryCommitted: (historyId, sourceId) => {
      state.deckHistory = markDeckHistoryCommitted(state.deckHistory, historyId, sourceId);
      persistState();
    },
    onDeleteHistoryEntry: (historyId) => {
      state.deckHistory = removeDeckHistoryEntry(state.deckHistory, historyId);
      persistState();
      showToast('Eintrag aus dem Verlauf entfernt (deine Vokabeln bleiben erhalten)');
    },
    onCommitCards: (cards, { addToLoop = false, duplicateCount = 0, sourceKind = 'generated', sourceLabel = '' } = {}) => {
      if (!Array.isArray(cards) || cards.length === 0) return '';
      const stamped = stampDeckSourceOnCards(cards, { sourceKind, sourceLabel });
      const committedSourceId = stamped[0]?.deckSourceId || '';
      state.customWords.push(...stamped);
      persistState();
      refreshCrossIndex();
      if (addToLoop && typeof dailyLoopController !== 'undefined') {
        dailyLoopController.bulkAddToLoop(stamped.map((c) => c.id));
      }
      ensureDailyDeck(false);
      deckSourcesController?.render?.();
      renderAll();
      const dupNote = duplicateCount > 0 ? ` (${duplicateCount} Duplikate übersprungen)` : '';
      const loopNote = addToLoop ? ' · in Lernloop aufgenommen' : '';
      showToast(`${stamped.length} Vokabel(n) aus Deck-Werkstatt übernommen${dupNote}${loopNote}`);
      return committedSourceId;
    },
    showToast,
  });

  deckSourcesController = createDeckSourcesController({
    getAllVocabUnfiltered: () => getAllVocab({ includeDisabled: true }),
    getProgress: () => state.progress || {},
    getDisabledSources: () =>
      Array.isArray(state.settings.disabledDeckSources) ? state.settings.disabledDeckSources : [],
    setSourceEnabled: (sourceId, enabled) => {
      const cur = new Set(
        Array.isArray(state.settings.disabledDeckSources) ? state.settings.disabledDeckSources : []
      );
      if (enabled) cur.delete(sourceId);
      else cur.add(sourceId);
      state.settings.disabledDeckSources = [...cur];
      // Lernstand (state.progress) und Vokabelkarten bleiben 100 % unverändert!
      persistState();
      refreshCrossIndex();
      ensureDailyDeck(true);
      renderAll();
    },
    enableAllSources: () => {
      state.settings.disabledDeckSources = [];
      persistState();
      refreshCrossIndex();
      ensureDailyDeck(true);
      renderAll();
    },
    deleteUserSource: (sourceId, label) => {
      const res = removeDeckSourceFromCustomWords(state.customWords || [], sourceId, {
        getLanguageName: (code) =>
          getLanguageMeta(code, { customLanguages: getCustomLanguages(), settings: state.settings }).nameDe,
      });
      if (res.removedCount === 0) {
        showToast('System- oder Sprach-Pack-Dateien können nur pausiert, nicht gelöscht werden.');
        return;
      }
      state.customWords = res.nextCustomWords;
      state.settings.disabledDeckSources = (state.settings.disabledDeckSources || []).filter(
        (id) => id !== sourceId
      );
      // Wichtig: state.progress bleibt standardmäßig vollständig erhalten!
      persistState();
      refreshCrossIndex();
      ensureDailyDeck(true);
      renderAll();
      showToast(`„${label}“ entfernt (${res.removedCount} Karten) — dein Lernstand bleibt gespeichert`);
    },
    getResetPasscode: () => state.settings.resetPasscode || '',
    getLanguageName: (code) =>
      getLanguageMeta(code, { customLanguages: getCustomLanguages(), settings: state.settings }).nameDe,
    showToast,
  });

  document.getElementById('open-deck-workshop-manager-btn')?.addEventListener('click', () => {
    const lang =
      ui.managerLangMode && ui.managerLangMode !== 'all' && ui.managerLangMode !== 'split'
        ? ui.managerLangMode
        : getPrimaryLearningLang();
    openDeckWorkshop(lang, { mode: 'validate_repair' });
  });

  document.getElementById('dw-open-sync-btn')?.addEventListener('click', () => {
    activateSettingsTab('widgets');
  });

  document.getElementById('add-word-ai-fill-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const wordEl = document.getElementById('new-word');
    const transEl = document.getElementById('new-translation');
    const langEl = document.getElementById('new-lang');
    const posEl = document.getElementById('new-pos');
    const levelEl = document.getElementById('new-level');
    const exampleEl = document.getElementById('new-example');
    const mnemEl = document.getElementById('new-mnemonic');
    const imgEl = document.getElementById('new-image-prompt');
    const prevLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'KI vervollständigt…';
    try {
      const filled = await requestVocabAiCompletion({
        word: wordEl?.value || '',
        translation: transEl?.value || '',
        language: langEl?.value || getPrimaryLearningLang(),
      });
      if (filled) {
        if (wordEl && filled.word) wordEl.value = filled.word;
        if (transEl && filled.translation) transEl.value = filled.translation;
        if (posEl && filled.pos) posEl.value = filled.pos;
        if (levelEl && filled.level) levelEl.value = filled.level;
        if (exampleEl && filled.example) exampleEl.value = filled.example;
        if (mnemEl && filled.mnemonic) mnemEl.value = filled.mnemonic;
        if (imgEl && filled.imagePrompt) imgEl.value = filled.imagePrompt;
        addForm.dataset.aiPhonetic = filled.phonetic || '';
        triggerHaptic('success');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = prevLabel;
    }
  });

  document.getElementById('cancel-add-word-btn').addEventListener('click', () => {
    addForm.classList.add('hidden');
  });
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const word = document.getElementById('new-word').value.trim();
    const translation = document.getElementById('new-translation').value.trim();
    const language = normalizeLangCode(
      document.getElementById('new-lang')?.value || getPrimaryLearningLang(),
      getPrimaryLearningLang()
    );
    if (!word || !translation) return;

    state.customWords.push({
      id: `custom-${language}-${Date.now()}`,
      language,
      word,
      phonetic: (addForm.dataset.aiPhonetic || '').trim(),
      pos: document.getElementById('new-pos').value,
      level: document.getElementById('new-level').value,
      translation,
      example: document.getElementById('new-example').value.trim(),
      mnemonic: document.getElementById('new-mnemonic').value.trim(),
      imagePrompt: document.getElementById('new-image-prompt').value.trim(),
    });
    delete addForm.dataset.aiPhonetic;
    addForm.reset();
    populateLanguageSelects();
    const newLangEl = document.getElementById('new-lang');
    if (newLangEl) newLangEl.value = language;
    addForm.classList.add('hidden');
    persistState();
    refreshCrossIndex();
    ensureDailyDeck(false);
    renderAll();
    showToast(`„${word}“ (${language.toUpperCase()}) gespeichert`);
  });

  // Vocab Editor Modal, JSON Editor Modal & Folder Action Modal
  const vocabEditorModal = document.getElementById('vocab-editor-modal');
  const jsonEditorModal = document.getElementById('json-editor-modal');
  const folderActionModal = document.getElementById('folder-action-modal');

  const closeVocabEditor = () => vocabEditorModal?.classList.add('hidden');
  document.getElementById('close-vocab-editor-btn')?.addEventListener('click', closeVocabEditor);
  document.getElementById('cancel-vocab-editor-btn')?.addEventListener('click', closeVocabEditor);
  vocabEditorModal?.addEventListener('click', (e) => {
    if (e.target === vocabEditorModal) closeVocabEditor();
  });

  const setEditorImagePreview = (url) => {
    const p = document.getElementById('ed-img-preview');
    if (!p) return;
    if (url) {
      p.innerHTML = `<img src="${escapeHtml(url)}" alt="Bildvorschau" />`;
      p.classList.remove('hidden');
    } else {
      p.innerHTML = '';
      p.classList.add('hidden');
    }
  };

  document.getElementById('ed-custom-img-url')?.addEventListener('input', (e) => {
    setEditorImagePreview(e.target.value.trim());
  });
  // Clipboard Paste Support für Screenshots/Bilder direkt im Editor!
  vocabEditorModal?.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type?.startsWith('image/')) {
        const blob = item.getAsFile();
        if (!blob) continue;
        const reader = new FileReader();
        reader.onload = () => {
          document.getElementById('ed-custom-img-url').value = String(reader.result || '');
          setEditorImagePreview(String(reader.result || ''));
          showToast('Bild aus Zwischenablage übernommen!');
        };
        reader.readAsDataURL(blob);
        break;
      }
    }
  });
  document.getElementById('ed-img-file')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('ed-custom-img-url').value = String(reader.result || '');
      setEditorImagePreview(String(reader.result || ''));
      showToast(`Datei „${file.name}“ geladen`);
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('ed-custom-svg')?.addEventListener('input', (e) => {
    const raw = e.target.value.trim();
    if (raw.startsWith('<svg') && raw.includes('</svg>')) {
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
      document.getElementById('ed-custom-img-url').value = dataUrl;
      setEditorImagePreview(dataUrl);
    }
  });

  // KI-Co-Pilot Buttons im Vokabel-Editor (schreiben direkt in editierbare Felder!)
  document.getElementById('ed-ai-autofill-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const prevLabel = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'KI vervollständigt…';
    try {
      const filled = await requestVocabAiCompletion({
        word: document.getElementById('ed-word')?.value || '',
        translation: document.getElementById('ed-translation')?.value || '',
        language: document.getElementById('ed-lang')?.value || getPrimaryLearningLang(),
      });
      if (filled) {
        const setVal = (id, v) => {
          const el = document.getElementById(id);
          if (el && v) el.value = v;
        };
        setVal('ed-word', filled.word);
        setVal('ed-phonetic', filled.phonetic);
        setVal('ed-translation', filled.translation);
        setVal('ed-pos', filled.pos === 'Konnektor' ? 'Adverb' : filled.pos);
        setVal('ed-level', filled.level);
        setVal('ed-example', filled.example);
        setVal('ed-mnemonic', filled.mnemonic);
        setVal('ed-image-prompt', filled.imagePrompt);
        const folders = getAllFolders();
        const inferredFolder = inferDefaultFolderId(
          {
            word: filled.word,
            translation: filled.translation,
            example: filled.example,
            pos: filled.pos,
            level: filled.level,
          },
          folders
        );
        const folderSel = document.getElementById('ed-folder');
        if (folderSel && inferredFolder && !document.getElementById('ed-word-id')?.value) {
          folderSel.value = inferredFolder;
        }
        triggerHaptic('success');
        showToast('Felder automatisch vervollständigt');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = prevLabel;
    }
  });

  document.getElementById('ed-ai-mnemonic-btn')?.addEventListener('click', async () => {
    const draftVocab = {
      word: document.getElementById('ed-word').value.trim() || 'word',
      pos: document.getElementById('ed-pos').value,
      level: document.getElementById('ed-level').value,
      translation: document.getElementById('ed-translation').value.trim() || 'Bedeutung',
      example: document.getElementById('ed-example').value.trim(),
      mnemonic: document.getElementById('ed-mnemonic').value.trim(),
    };
    const res = await routeMnemonicExplanation(draftVocab, state.settings);
    document.getElementById('ed-mnemonic').value = res.text;
    updateRouterStatus(res.badge, res.stage, res.trace);
    showToast(`${res.badge} in das Feld eingefügt`);
  });

  document.getElementById('ed-ai-folder-btn')?.addEventListener('click', async () => {
    const folders = getAllFolders();
    const draftVocab = {
      word: document.getElementById('ed-word').value.trim(),
      pos: document.getElementById('ed-pos').value,
      level: document.getElementById('ed-level').value,
      translation: document.getElementById('ed-translation').value.trim(),
      example: document.getElementById('ed-example').value.trim(),
    };
    const fallback = inferDefaultFolderId(draftVocab, folders);
    const res = await routeFolderSuggestion(draftVocab, buildFolderOptions(folders), state.settings, fallback);
    if (res.folderId) {
      document.getElementById('ed-folder').value = res.folderId;
      updateRouterStatus(res.badge, res.stage, res.trace);
      showToast(`Vorschlag: ${getFolderPathLabel(folders, res.folderId)}`);
    }
  });

  document.getElementById('ed-ai-image-btn')?.addEventListener('click', async () => {
    const draftVocab = {
      word: document.getElementById('ed-word').value.trim() || 'concept',
      translation: document.getElementById('ed-translation').value.trim() || 'Konzept',
      example: document.getElementById('ed-example').value.trim(),
      mnemonic: document.getElementById('ed-mnemonic').value.trim(),
      imagePrompt: document.getElementById('ed-image-prompt').value.trim(),
    };
    showToast('KI-Merkbild wird generiert…');
    const res = await routeImage(draftVocab, state.settings);
    document.getElementById('ed-image-prompt').value = res.prompt;
    document.getElementById('ed-custom-img-url').value = res.url;
    setEditorImagePreview(res.url);
    updateRouterStatus(res.badge, res.stage, res.trace);
    showToast(`${res.badge}`);
  });

  document.getElementById('ed-delete-word-btn')?.addEventListener('click', () => {
    const id = document.getElementById('ed-word-id').value;
    if (!id) return;
    if (!Array.isArray(state.deletedWordIds)) state.deletedWordIds = [];
    if (!state.deletedWordIds.includes(id)) state.deletedWordIds.push(id);
    state.customWords = (state.customWords || []).filter((w) => w.id !== id);
    syncDeckAfterRemoval(id);
    persistState();
    closeVocabEditor();
    renderAll();
    showToast('Vokabel gelöscht');
  });

  document.getElementById('vocab-editor-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const existingId = document.getElementById('ed-word-id').value.trim();
    const language = normalizeLangCode(
      document.getElementById('ed-lang')?.value || getPrimaryLearningLang(),
      getPrimaryLearningLang()
    );
    const payload = {
      language,
      word: document.getElementById('ed-word').value.trim(),
      phonetic: document.getElementById('ed-phonetic').value.trim(),
      pos: document.getElementById('ed-pos').value,
      level: document.getElementById('ed-level').value,
      translation: document.getElementById('ed-translation').value.trim(),
      folderId: document.getElementById('ed-folder').value || getRootFolderId(getAllFolders()),
      example: document.getElementById('ed-example').value.trim(),
      mnemonic: document.getElementById('ed-mnemonic').value.trim(),
      imagePrompt: document.getElementById('ed-image-prompt').value.trim(),
      customImageUrl: document.getElementById('ed-custom-img-url').value.trim(),
    };
    if (!payload.word || !payload.translation) return;

    const targetId = existingId || `custom-${language}-${Date.now()}`;
    if (existingId) {
      if (!state.wordOverrides) state.wordOverrides = {};
      state.wordOverrides[existingId] = { ...(state.wordOverrides[existingId] || {}), ...payload };
      if (state.customMnemonics && payload.mnemonic) {
        state.customMnemonics[existingId] = payload.mnemonic;
      }
    } else {
      state.customWords.push({
        id: targetId,
        ...payload,
        example: payload.example || '',
      });
    }

    const chosenStatus = document.getElementById('ed-status').value;
    const chosenScope = document.getElementById('ed-scope').value;
    const prevP = state.progress[targetId] || {
      repetitions: 0,
      interval: 0,
      easeFactor: 2.5,
      timesSeen: 0,
      reviewLog: [],
    };
    if (chosenStatus === 'new' && chosenScope === 'passive' && !prevP.reviewLog?.length) {
      delete state.progress[targetId];
    } else {
      state.progress[targetId] = {
        ...prevP,
        status: chosenStatus,
        vocabScope: chosenScope,
        lastReviewed: new Date().toISOString(),
      };
      if (chosenStatus === 'mastered') syncDeckAfterRemoval(targetId);
    }

    persistState();
    refreshCrossIndex();
    ensureDailyDeck(false);
    closeVocabEditor();
    renderAll();
    showToast(`„${payload.word}“ gespeichert`);
  });

  // Live JSON Editor Modal Events
  const closeJsonEditor = () => jsonEditorModal?.classList.add('hidden');
  document.getElementById('close-json-editor-btn')?.addEventListener('click', closeJsonEditor);
  document.getElementById('close-json-editor-footer-btn')?.addEventListener('click', closeJsonEditor);
  jsonEditorModal?.addEventListener('click', (e) => {
    if (e.target === jsonEditorModal) closeJsonEditor();
  });
  document.getElementById('json-format-btn')?.addEventListener('click', () => {
    const ta = document.getElementById('json-editor-textarea');
    const stEl = document.getElementById('json-status-msg');
    try {
      ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
      if (stEl) stEl.textContent = '✓ Formatiert & valide';
    } catch (err) {
      if (stEl) stEl.textContent = `✗ Syntaxfehler: ${err.message}`;
    }
  });
  document.getElementById('json-copy-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById('json-editor-textarea').value);
      showToast('JSON in Zwischenablage kopiert');
    } catch {
      showToast('Kopieren im Browser blockiert');
    }
  });
  document.getElementById('json-download-btn')?.addEventListener('click', () => {
    const raw = document.getElementById('json-editor-textarea').value;
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oxford5000-full-transparent-state-${getTodayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('⬇ Vollständiges JSON exportiert');
  });
  document.getElementById('json-apply-btn')?.addEventListener('click', () => {
    const ta = document.getElementById('json-editor-textarea');
    const stEl = document.getElementById('json-status-msg');
    try {
      const parsed = JSON.parse(ta.value);
      if (Array.isArray(parsed.folders) && parsed.folders.length > 0) {
        applyFoldersSnapshotFromJson(parsed.folders);
      } else {
        if (Array.isArray(parsed.customFolders)) state.customFolders = parsed.customFolders;
        if (parsed.folderOverrides && typeof parsed.folderOverrides === 'object') {
          state.folderOverrides = parsed.folderOverrides;
        }
        if (Array.isArray(parsed.deletedFolderIds)) state.deletedFolderIds = parsed.deletedFolderIds;
      }
      if (Array.isArray(parsed.customWords)) state.customWords = parsed.customWords;
      if (parsed.wordOverrides && typeof parsed.wordOverrides === 'object') {
        state.wordOverrides = parsed.wordOverrides;
      }
      if (Array.isArray(parsed.deletedWordIds)) state.deletedWordIds = parsed.deletedWordIds;
      if (parsed.customMnemonics && typeof parsed.customMnemonics === 'object') {
        state.customMnemonics = parsed.customMnemonics;
      }
      if (parsed.progress && typeof parsed.progress === 'object') state.progress = parsed.progress;
      if (parsed.streak && typeof parsed.streak === 'object') state.streak = parsed.streak;
      if (parsed.settings && typeof parsed.settings === 'object') {
        const cleanSet = { ...parsed.settings };
        for (const k of ['geminiApiKey', 'googleTtsApiKey', 'openaiApiKey', 'anthropicApiKey', 'elevenlabsApiKey']) {
          if (cleanSet[k] === '***SAVED***') cleanSet[k] = state.settings[k] || '';
        }
        state.settings = { ...softcodeDefaultSettings, ...cleanSet };
      }
      persistState();
      ensureDailyDeck(false);
      closeJsonEditor();
      renderAll();
      showToast('✓ Live-JSON validiert und sofort übernommen!');
    } catch (err) {
      if (stEl) stEl.textContent = `✗ Ungültiges JSON: ${err.message}`;
    }
  });

  // JSON-Editor: Suche, Schnell-Sprung & direkte Streak-Korrektur
  let jsonSearchMatches = [];
  let jsonSearchCursor = -1;

  const scrollAndSelectJsonRange = (ta, start, end, { keepInputFocus = false } = {}) => {
    if (!ta) return;
    const textBefore = ta.value.slice(0, start);
    const lineIndex = textBefore.split('\n').length - 1;
    const lineHeight = parseFloat(window.getComputedStyle(ta).lineHeight) || 20;
    const targetTop = Math.max(0, lineIndex * lineHeight - ta.clientHeight * 0.35);
    if (!keepInputFocus) {
      ta.focus();
    }
    ta.setSelectionRange(start, end);
    ta.scrollTop = targetTop;
  };

  const runJsonSearch = ({ advance = false, keepInputFocus = false } = {}) => {
    const ta = document.getElementById('json-editor-textarea');
    const input = document.getElementById('json-search-input');
    const countEl = document.getElementById('json-search-count');
    if (!ta || !input || !countEl) return;

    const query = input.value.trim();
    jsonSearchMatches = findJsonTextMatches(ta.value, query);
    if (!query || jsonSearchMatches.length === 0) {
      jsonSearchCursor = -1;
      countEl.textContent = query ? '0 / 0' : '0 / 0';
      return;
    }

    if (advance) {
      jsonSearchCursor = (jsonSearchCursor + 1) % jsonSearchMatches.length;
    } else {
      jsonSearchCursor = 0;
    }

    const hit = jsonSearchMatches[jsonSearchCursor];
    countEl.textContent = `${jsonSearchCursor + 1} / ${jsonSearchMatches.length}`;
    scrollAndSelectJsonRange(ta, hit.start, hit.end, { keepInputFocus });
  };

  document.getElementById('json-search-input')?.addEventListener('input', () => {
    runJsonSearch({ advance: false, keepInputFocus: true });
  });
  document.getElementById('json-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runJsonSearch({ advance: true, keepInputFocus: false });
    }
  });
  document.getElementById('json-search-next-btn')?.addEventListener('click', () => {
    runJsonSearch({ advance: true, keepInputFocus: false });
  });

  document.querySelectorAll('[data-json-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-json-jump') || '';
      const ta = document.getElementById('json-editor-textarea');
      const stEl = document.getElementById('json-status-msg');
      const input = document.getElementById('json-search-input');
      if (!ta || !key) return;
      const keyNeedle = `"${key}"`;
      const matches = findJsonTextMatches(ta.value, keyNeedle);
      if (matches.length === 0) {
        if (stEl) stEl.textContent = `Schlüssel „${key}“ nicht im aktuellen JSON gefunden`;
        return;
      }
      if (input) input.value = keyNeedle;
      jsonSearchMatches = matches;
      jsonSearchCursor = 0;
      const countEl = document.getElementById('json-search-count');
      if (countEl) countEl.textContent = `1 / ${matches.length}`;
      scrollAndSelectJsonRange(ta, matches[0].start, matches[0].end, { keepInputFocus: false });
      if (stEl) stEl.textContent = `Zu „${key}“ gesprungen`;
    });
  });

  document.getElementById('json-streak-save-btn')?.addEventListener('click', () => {
    const streakInput = document.getElementById('json-streak-input');
    const ta = document.getElementById('json-editor-textarea');
    const stEl = document.getElementById('json-status-msg');
    if (!streakInput) return;

    const validCount = parseValidStreakCount(streakInput.value);
    if (validCount === null) {
      if (stEl) stEl.textContent = '✗ Bitte eine ganze Zahl ≥ 0 für den Streak eingeben';
      streakInput.focus();
      return;
    }

    const today = getTodayKey();
    const prevStreak = state.streak || {};
    state.streak = {
      ...prevStreak,
      count: validCount,
      lastActiveDate: validCount > 0 ? prevStreak.lastActiveDate || today : null,
      streakAwardedDate: validCount > 0 ? prevStreak.streakAwardedDate || today : null,
      todayDate: today,
    };
    persistState();
    renderAll();

    if (ta) {
      try {
        const parsed = JSON.parse(ta.value);
        parsed.streak = { ...state.streak };
        ta.value = JSON.stringify(parsed, null, 2);
      } catch {
        // falls Textarea manuell bearbeitet wird, bleibt State trotzdem sauber gespeichert
      }
    }

    if (stEl) stEl.textContent = `✓ Streak auf ${validCount} ${validCount === 1 ? 'Tag' : 'Tage'} gespeichert`;
    showToast(`Streak auf ${validCount} ${validCount === 1 ? 'Tag' : 'Tage'} korrigiert`);
  });

  // Folder Action Modal (Erstellen / Umbenennen / Verschieben)
  const closeFolderModal = () => folderActionModal?.classList.add('hidden');
  document.getElementById('close-folder-modal-btn')?.addEventListener('click', closeFolderModal);
  document.getElementById('cancel-folder-modal-btn')?.addEventListener('click', closeFolderModal);
  folderActionModal?.addEventListener('click', (e) => {
    if (e.target === folderActionModal) closeFolderModal();
  });
  document.getElementById('folder-action-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const mode = document.getElementById('fm-mode').value;
    const targetId = document.getElementById('fm-target-id').value;
    const name = document.getElementById('fm-name').value.trim();
    const icon = document.getElementById('fm-icon').value.trim() || '📁';
    const folders = getAllFolders();
    const rootId = getRootFolderId(folders);

    if (mode === 'create') {
      if (!name) return;
      const newId = `f-custom-${Date.now()}`;
      if (!Array.isArray(state.customFolders)) state.customFolders = [];
      state.customFolders.push({ id: newId, name, parentId: targetId || rootId, icon });
      ui.activeFolderId = newId;
      showToast(`Unterordner „${name}“ erstellt`);
    } else if (mode === 'rename') {
      if (!name) return;
      const customTarget = (state.customFolders || []).find((cf) => cf.id === targetId);
      if (customTarget) {
        customTarget.name = name;
        customTarget.icon = icon;
      } else if (getFolderById(folders, targetId)) {
        if (!state.folderOverrides) state.folderOverrides = {};
        state.folderOverrides[targetId] = {
          ...(state.folderOverrides[targetId] || {}),
          name,
          icon,
        };
      }
      showToast(`Ordner umbenannt in „${name}“`);
    } else if (mode === 'move') {
      const newParent = document.getElementById('fm-parent-select').value;
      const f = getFolderById(folders, targetId);
      if (f && canMoveFolder(folders, targetId, newParent)) {
        const customTarget = (state.customFolders || []).find((cf) => cf.id === targetId);
        if (customTarget) {
          customTarget.parentId = newParent;
        } else {
          if (!state.folderOverrides) state.folderOverrides = {};
          state.folderOverrides[targetId] = {
            ...(state.folderOverrides[targetId] || {}),
            parentId: newParent,
          };
        }
        ui.activeFolderId = targetId;
        showToast(`⇄ Ordner „${f.name}“ verschoben`);
      }
    }
    persistState();
    closeFolderModal();
    renderAll();
  });

  // Settings Modal, Shortcuts Modal & Stats Modal
  const modal = document.getElementById('settings-modal');
  const shortcutsModal = document.getElementById('shortcuts-modal');
  const statsModal = document.getElementById('stats-modal');
  document.getElementById('mastery-chip')?.addEventListener('click', openStatsModal);
  document.getElementById('close-stats-btn')?.addEventListener('click', () => {
    statsModal?.classList.add('hidden');
  });
  statsModal?.addEventListener('click', (e) => {
    if (e.target === statsModal) statsModal.classList.add('hidden');
  });
  document.getElementById('open-shortcuts-btn')?.addEventListener('click', () => {
    syncTipShortcutUi();
    shortcutsModal?.classList.remove('hidden');
  });
  document.getElementById('close-shortcuts-btn')?.addEventListener('click', () => {
    shortcutsModal?.classList.add('hidden');
  });
  shortcutsModal?.addEventListener('click', (e) => {
    if (e.target === shortcutsModal) shortcutsModal.classList.add('hidden');
  });
  document.getElementById('settings-btn').addEventListener('click', openSettingsModal);

  // Einstellungen: Horizontale Seiten-Tabs oben
  document.querySelectorAll('.settings-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activateSettingsTab(btn.dataset.settingsTab);
    });
  });

  // Design-Auswahl (Hell, Dunkel, E-Ink) + E-Ink Schreibschrift + Farb-Anpassung
  document.querySelectorAll('.theme-choice-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const choice = btn.dataset.themeChoice;
      if (!['light', 'dark', 'eink'].includes(choice)) return;
      state.settings.theme = choice;
      persistState();
      renderHeaderStats();
      syncAppearanceSettingsUi();
    });
  });
  document.getElementById('setting-eink-handwriting')?.addEventListener('change', (e) => {
    state.settings.einkHandwriting = !!e.target.checked;
    persistState();
    renderHeaderStats();
  });

  document.querySelectorAll('.contrast-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ap = getAppearanceSettings();
      ap.contrast = btn.dataset.contrastChoice === 'strong' ? 'strong' : 'default';
      persistState();
      renderHeaderStats();
      syncAppearanceSettingsUi();
    });
  });

  document.getElementById('setting-appearance-font')?.addEventListener('change', (e) => {
    const ap = getAppearanceSettings();
    ap.font = e.target.value || 'editorial';
    persistState();
    renderHeaderStats();
    syncAppearanceSettingsUi();
  });

  document.getElementById('setting-appearance-fontsize')?.addEventListener('change', (e) => {
    const ap = getAppearanceSettings();
    ap.fontSize = Number(e.target.value) || 16;
    persistState();
    renderHeaderStats();
    syncAppearanceSettingsUi();
  });

  document.getElementById('setting-theme-preset')?.addEventListener('change', (e) => {
    const activeTheme = ['light', 'dark', 'eink'].includes(state.settings.theme) ? state.settings.theme : 'light';
    const presetKey = e.target.value;
    const preset = APPEARANCE_PRESETS[activeTheme]?.[presetKey];
    if (!preset) return;
    const ap = getAppearanceSettings();
    ap.themes[activeTheme] = {
      preset: presetKey,
      bg: preset.bg,
      fg: preset.fg,
      surface: preset.surface,
      accent: preset.accent,
    };
    persistState();
    renderHeaderStats();
    syncAppearanceSettingsUi();
  });

  for (const colorKey of ['bg', 'fg', 'surface', 'accent']) {
    document.getElementById(`color-picker-${colorKey}`)?.addEventListener('input', (e) => {
      const activeTheme = ['light', 'dark', 'eink'].includes(state.settings.theme) ? state.settings.theme : 'light';
      const ap = getAppearanceSettings();
      const val = normalizeHexColor(e.target.value, ap.themes[activeTheme][colorKey]);
      ap.themes[activeTheme][colorKey] = val;
      ap.themes[activeTheme].preset = 'custom';
      const hexInp = document.getElementById(`color-hex-${colorKey}`);
      if (hexInp) hexInp.value = val;
      const presetSel = document.getElementById('setting-theme-preset');
      if (presetSel) presetSel.value = 'custom';
      persistState();
      applyAppearanceTokens(activeTheme);
      syncAppearanceSettingsUi();
    });

    const hexInp = document.getElementById(`color-hex-${colorKey}`);
    hexInp?.addEventListener('input', (e) => {
      const raw = String(e.target.value || '').trim();
      const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
      if (!/^#[0-9a-fA-F]{6}$/.test(cleaned)) return;
      const activeTheme = ['light', 'dark', 'eink'].includes(state.settings.theme) ? state.settings.theme : 'light';
      const ap = getAppearanceSettings();
      const val = cleaned.toUpperCase();
      ap.themes[activeTheme][colorKey] = val;
      ap.themes[activeTheme].preset = 'custom';
      const picker = document.getElementById(`color-picker-${colorKey}`);
      if (picker) picker.value = val;
      const presetSel = document.getElementById('setting-theme-preset');
      if (presetSel) presetSel.value = 'custom';
      persistState();
      applyAppearanceTokens(activeTheme);
      syncAppearanceSettingsUi();
    });
    hexInp?.addEventListener('blur', () => {
      syncAppearanceSettingsUi();
    });
  }

  document.getElementById('reset-appearance-theme-btn')?.addEventListener('click', () => {
    const activeTheme = ['light', 'dark', 'eink'].includes(state.settings.theme) ? state.settings.theme : 'light';
    const defKey = DEFAULT_THEME_PRESET_KEY[activeTheme];
    const preset = APPEARANCE_PRESETS[activeTheme][defKey];
    const ap = getAppearanceSettings();
    ap.themes[activeTheme] = {
      preset: defKey,
      bg: preset.bg,
      fg: preset.fg,
      surface: preset.surface,
      accent: preset.accent,
    };
    persistState();
    renderHeaderStats();
    syncAppearanceSettingsUi();
    showToast('Design-Farben auf Standard zurückgesetzt');
  });

  // Haptisches Feedback (Vibrationen) in Einstellungen
  const applyHapticsSetting = (level, { announce = true } = {}) => {
    const norm = normalizeHapticLevel(level);
    if (norm !== 'off') {
      state.settings.hapticsPreferred = norm;
    }
    state.settings.haptics = norm;
    setHapticLevel(norm);
    persistState();
    syncAppearanceSettingsUi();
    if (norm !== 'off') {
      triggerHaptic('select', { level: norm, force: true });
    }
    if (announce) {
      const labels = { off: 'Ausgeschaltet', soft: 'Ein (Sanft)', strong: 'Ein (Deutlich)' };
      showToast(`Vibration: ${labels[norm] || norm}`);
    }
  };
  document.getElementById('setting-haptics-enabled')?.addEventListener('change', (e) => {
    const preferred = state.settings.hapticsPreferred === 'strong' ? 'strong' : 'soft';
    applyHapticsSetting(e.target.checked ? preferred : 'off');
  });
  document.querySelectorAll('#haptics-level-group .haptics-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyHapticsSetting(btn.dataset.hapticLevel || 'soft');
    });
  });
  document.getElementById('test-haptics-btn')?.addEventListener('click', () => {
    const lvl = normalizeHapticLevel(state.settings.haptics);
    if (lvl === 'off') {
      showToast('Vibration ist ausgeschaltet — schalte sie oben ein, um sie zu testen.');
      return;
    }
    const fired = triggerHaptic('success', { level: lvl, force: true });
    showToast(
      fired
        ? `Vibration ausgelöst (${lvl === 'strong' ? 'Deutlich' : 'Sanft'})`
        : 'Dieses Gerät/Browser unterstützt keine Vibration — auf Android aktiv.'
    );
  });

  // Visueller Kommentar-Modus (K / feedback.md Export)
  const visualFeedbackController = createVisualFeedbackController({
    getContext: () => ({
      world: ui.rootMode === 'grammar' ? 'Grammatik' : 'Vokabeln',
      theme: state.settings.theme || 'light',
    }),
    showToast,
  });
  if (typeof window !== 'undefined') {
    window.__visualFeedbackController = visualFeedbackController;
  }
  document.getElementById('visual-feedback-btn')?.addEventListener('click', () => {
    modal?.classList.add('hidden');
    visualFeedbackController.toggle();
  });
  document.getElementById('toggle-visual-feedback-settings-btn')?.addEventListener('click', () => {
    modal?.classList.add('hidden');
    visualFeedbackController.toggle();
  });
  document.getElementById('export-visual-feedback-settings-btn')?.addEventListener('click', () => {
    visualFeedbackController.exportMarkdown();
  });

  // Fokus-Modus: zeigt ausschließlich die aktiven Vokabelkarten und skaliert automatisch ohne Scrollen
  let focusStageObserver = null;
  let focusFitRaf = 0;

  const fitVocabFocusStage = () => {
    if (!document.body.classList.contains('vocab-focus-mode')) return;
    if (focusFitRaf) cancelAnimationFrame(focusFitRaf);
    focusFitRaf = requestAnimationFrame(() => {
      focusFitRaf = 0;
      const isDaily = ui.activeTab === 'daily';
      const cardStage = isDaily
        ? document.getElementById('daily-active-scene') || document.getElementById('daily-stage')
        : document.getElementById('dl-active-card-stage') || document.querySelector('#loop-stage .dl-shell');
      if (!cardStage) return;

      cardStage.style.setProperty('--focus-fit-scale', '1');
      const wrap = isDaily
        ? document.getElementById('daily-focus-card-wrap')
        : document.querySelector('#loop-stage .dl-focus-card-wrap');
      let availH = 0;
      let availW = 0;

      if (wrap) {
        const rect = wrap.getBoundingClientRect();
        availH = Math.max(180, rect.height - 6);
        availW = Math.max(240, rect.width);
      } else {
        const container = document.querySelector('body.vocab-focus-mode main.container');
        const cs = container ? getComputedStyle(container) : null;
        const padTop = cs ? parseFloat(cs.paddingTop) || 56 : 56;
        const padBottom = cs ? parseFloat(cs.paddingBottom) || 18 : 18;
        const padLeft = cs ? parseFloat(cs.paddingLeft) || 20 : 20;
        const padRight = cs ? parseFloat(cs.paddingRight) || 20 : 20;
        availH = Math.max(220, window.innerHeight - padTop - padBottom - 8);
        availW = Math.max(240, window.innerWidth - padLeft - padRight);
      }

      const naturalH = cardStage.scrollHeight || cardStage.offsetHeight || 0;
      const naturalW = cardStage.scrollWidth || cardStage.offsetWidth || 0;

      if (naturalH <= 0 || naturalW <= 0) return;
      const scaleH = availH / naturalH;
      const scaleW = availW / naturalW;
      const fitScale = Math.max(0.56, Math.min(1, Math.floor(Math.min(scaleH, scaleW) * 1000) / 1000));
      cardStage.style.setProperty('--focus-fit-scale', String(fitScale));
    });
  };

  const attachFocusStageObserver = () => {
    if (focusStageObserver) {
      focusStageObserver.disconnect();
      focusStageObserver = null;
    }
    if (typeof MutationObserver === 'undefined') return;
    const targets = [document.getElementById('loop-stage'), document.getElementById('daily-stage')].filter(Boolean);
    if (!targets.length) return;
    focusStageObserver = new MutationObserver(() => {
      if (document.body.classList.contains('vocab-focus-mode')) {
        fitVocabFocusStage();
      }
    });
    targets.forEach((el) => focusStageObserver.observe(el, { childList: true, subtree: true }));
  };

  window.addEventListener('resize', () => {
    if (document.body.classList.contains('vocab-focus-mode')) {
      fitVocabFocusStage();
    }
  });

  const toggleVocabFocusMode = (force = null) => {
    const next = force === null ? !document.body.classList.contains('vocab-focus-mode') : Boolean(force);
    ui.vocabFocusMode = next;
    document.body.classList.toggle('vocab-focus-mode', next);
    if (next) {
      // Immer direkt in die Vokabel-Lernansicht wechseln — keine Grammatik/Reader/Listen im Fokus-Modus
      ui.rootMode = 'vocab';
      if (ui.activeTab !== 'loop' && ui.activeTab !== 'daily') {
        ui.activeTab = 'loop';
      }
      renderAll();
      window.scrollTo?.(0, 0);
      attachFocusStageObserver();
      fitVocabFocusStage();
    } else {
      if (focusStageObserver) {
        focusStageObserver.disconnect();
        focusStageObserver = null;
      }
      document.querySelectorAll('#loop-stage .dl-shell, #dl-active-card-stage, #daily-stage, #daily-active-scene').forEach((el) => {
        el.style.removeProperty('--focus-fit-scale');
      });
    }
    const focusBtn = document.getElementById('vocab-focus-btn');
    if (focusBtn) {
      focusBtn.classList.toggle('is-active', next);
      focusBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    }
    const metaEl = document.getElementById('vocab-focus-exit-meta');
    if (metaEl) {
      metaEl.textContent = ui.activeTab === 'daily' ? 'Neue Vokabeln' : 'Tagesrunde';
    }
    triggerHaptic('select');
  };
  if (typeof window !== 'undefined') {
    window.__toggleVocabFocusMode = toggleVocabFocusMode;
    window.__fitVocabFocusStage = fitVocabFocusStage;
  }
  document.getElementById('vocab-focus-btn')?.addEventListener('click', () => toggleVocabFocusMode());
  document.getElementById('vocab-focus-exit-btn')?.addEventListener('click', () => toggleVocabFocusMode(false));

  // Fokus-Vollbildmodus nur für die Lernbox (ohne Browser-Fullscreen-API + Swipe-Down zum Beenden)
  const toggleLearningFullscreen = (force = null) => {
    const next = force === null ? !document.body.classList.contains('learning-fullscreen') : Boolean(force);
    document.body.classList.toggle('learning-fullscreen', next);
    document.body.classList.toggle('focus-fullscreen-active', next);
    document.documentElement.classList.toggle('learning-fullscreen-lock', next);
    ['daily-stage', 'loop-stage', 'triage-stage'].forEach((id) => {
      document.getElementById(id)?.classList.toggle('is-fullscreen', next);
    });
    if (next) {
      const containerEl = document.querySelector('main.container');
      if (containerEl) containerEl.scrollTop = 0;
      updateFullscreenTopBar();
    }
  };
  if (typeof window !== 'undefined') {
    window.__toggleLearningFullscreen = toggleLearningFullscreen;
  }
  document.getElementById('daily-fullscreen-btn')?.addEventListener('click', () => toggleVocabFocusMode(true));
  document.getElementById('exit-learning-fullscreen-btn')?.addEventListener('click', () => {
    toggleVocabFocusMode(false);
    toggleLearningFullscreen(false);
  });
  document.getElementById('fs-close-btn')?.addEventListener('click', () => {
    toggleVocabFocusMode(false);
    toggleLearningFullscreen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.body.classList.contains('ux-chat-open')) return;
      if (document.querySelector('.modal:not(.hidden), .modal-backdrop:not(.hidden)')) return;
      if (document.body.classList.contains('vocab-focus-mode')) {
        toggleVocabFocusMode(false);
      }
      if (document.body.classList.contains('learning-fullscreen')) {
        toggleLearningFullscreen(false);
      }
    }
  });

  // Wischgeste nach unten auf Griff-/Kopfzeile (> 50px) oder oben auf ungedrehter Karte (> 60px) beendet Fokus-Vollbild
  let fsDownPtr = null;
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!document.body.classList.contains('learning-fullscreen')) return;
      if (typeof e.button === 'number' && e.button > 0) return;
      if (e.target.closest('button, input, textarea, select, a, label, .card-more-popover')) return;
      const inTopBar = Boolean(e.target.closest('#learning-fs-topbar'));
      const inFlippedCard = ui.isFlipped && Boolean(e.target.closest('#active-flashcard'));
      if (!inTopBar && inFlippedCard) return;
      const containerEl = document.querySelector('main.container');
      const startScrollTop = containerEl ? containerEl.scrollTop : 0;
      if (!inTopBar && startScrollTop > 2) return;
      fsDownPtr = { id: e.pointerId, x: e.clientX, y: e.clientY, inTopBar };
    },
    { passive: true }
  );
  document.addEventListener(
    'pointerup',
    (e) => {
      if (!fsDownPtr || fsDownPtr.id !== e.pointerId) return;
      const dx = e.clientX - fsDownPtr.x;
      const dy = e.clientY - fsDownPtr.y;
      const minDy = fsDownPtr.inTopBar ? 50 : 60;
      const wasInTopBar = fsDownPtr.inTopBar;
      fsDownPtr = null;
      if (!document.body.classList.contains('learning-fullscreen')) return;
      const containerEl = document.querySelector('main.container');
      if (!wasInTopBar && containerEl && containerEl.scrollTop > 2) return;
      if (dy > minDy && Math.abs(dy) > Math.abs(dx) * 1.35) {
        toggleLearningFullscreen(false);
      }
    },
    { passive: true }
  );
  document.addEventListener('pointercancel', () => {
    fsDownPtr = null;
  });
  document.getElementById('close-settings-btn').addEventListener('click', () => {
    modal.classList.add('hidden');
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });
  document.getElementById('setting-daily-goal-slider')?.addEventListener('input', (e) => {
    const val = clampDailyGoal(e.target.value);
    const numEl = document.getElementById('setting-daily-goal');
    if (numEl) numEl.value = String(val);
    const stEl = document.getElementById('setting-daily-goal-status');
    const today = getTodayKey();
    const rev = state.streak?.todayDate === today ? Number(state.streak?.reviewedToday || 0) : 0;
    if (stEl) {
      stEl.textContent = rev >= val
        ? `Heute: ${rev} / ${val} ✓ (Streak gesichert)`
        : `Heute: ${rev} / ${val} (noch ${val - rev})`;
    }
  });
  document.getElementById('setting-daily-goal-slider')?.addEventListener('change', (e) => {
    applyDailyGoalChange(e.target.value, { rebuildDeck: true, silent: false });
  });
  document.getElementById('setting-daily-goal')?.addEventListener('change', (e) => {
    applyDailyGoalChange(e.target.value, { rebuildDeck: true, silent: false });
  });
  document.getElementById('reset-daily-goal-optimum-btn')?.addEventListener('click', () => {
    applyDailyGoalChange(OPTIMAL_DAILY_GOAL, { rebuildDeck: true, silent: false });
    showToast('Tagesziel auf Optimum (20 Karten/Tag) zurückgesetzt');
  });
  const bindNewQuotaInput = (id, key, label) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      const val = Math.max(0, Math.min(20, Math.round(Number(e.target.value) || 0)));
      e.target.value = String(val);
      state.settings[key] = val;
      persistState();
      ensureDailyDeck(true);
      syncTodayNewWordsToLoop();
      renderAll();
      dailyLoopController?.syncSamsungWidget?.();
      showToast(`${label}: ${val} pro Tag gespeichert`);
    });
  };
  bindNewQuotaInput('setting-new-challenging-quota', 'newChallengingPerDay', 'Anspruchsvolle Neuwörter');
  bindNewQuotaInput('setting-new-light-quota', 'newLightPerDay', 'Leichte / Ableitbare Neuwörter');
  document.querySelectorAll('#widget-icon-variant-group .widget-icon-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = Number(btn.dataset.iconVariant) || 1;
      const label = entitlementService.getAppIconVariantMeta(v)?.label || `Variante ${v}`;
      entitlementService.requestAccess('custom_app_icons', { variant: v }, {
        onAllowed: () => {
          applyWidgetAppearanceChange({ iconVariant: v });
          const iconBridge =
            typeof window !== 'undefined' ? window.AndroidIconBridge || window.AndroidWidget : null;
          const hasAndroidBridge = typeof iconBridge?.setAppIconVariant === 'function';
          showToast(
            hasAndroidBridge
              ? `App-Icon „${label}“ gewählt — tippe „App-Icon jetzt übernehmen“ oder verlasse die App`
              : `App-Icon „${label}“ in der Vorschau gespeichert (Launcher-Wechsel nur in der Android-App)`
          );
        },
      });
    });
  });
  document.getElementById('apply-app-icon-now-btn')?.addEventListener('click', () => {
    const cfg = getWidgetAppearance();
    const label = entitlementService.getAppIconVariantMeta(cfg.iconVariant)?.label || `Variante ${cfg.iconVariant}`;
    const iconBridge =
      typeof window !== 'undefined' ? window.AndroidIconBridge || window.AndroidWidget : null;
    if (typeof iconBridge?.applyAppIconNow === 'function') {
      try {
        iconBridge.applyAppIconNow(cfg.iconVariant);
        showToast(`App-Icon „${label}“ wird jetzt übernommen…`);
      } catch {
        showToast(`App-Icon „${label}“ konnte nicht direkt angewendet werden`);
      }
    } else {
      showToast(`App-Icon „${label}“: Launcher-Wechsel ist nur in der Android-App verfügbar`);
    }
  });
  document.getElementById('toggle-small-flame-swap-btn')?.addEventListener('click', () => {
    const cur = getWidgetAppearance();
    applyWidgetAppearanceChange({ flameSwap: !cur.small.flameSwap }, { pushAndroid: true, target: 'small' });
    showToast(cur.small.flameSwap
      ? 'Kleines Widget: Bernstein (aktiv) / Schwarz (aus)'
      : 'Kleines Widget getauscht: Schwarz (aktiv) / Bernstein (aus)');
  });
  document.getElementById('setting-widget-dynamic-wallpaper')?.addEventListener('change', (e) => {
    const enabled = Boolean(e.target.checked);
    applyWidgetAppearanceChange({ dynamicWallpaper: enabled }, { pushAndroid: true });
    showToast(
      enabled
        ? 'Material You aktiv: Widgets übernehmen ab Android 12 die Wallpaper-Farbe'
        : 'Manueller Glas-Farbton für Widgets aktiv'
    );
  });
  document.querySelectorAll('#widget-glass-tone-group .widget-tone-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tone = btn.dataset.widgetTone || 'obsidian';
      applyWidgetAppearanceChange({ tone, dynamicWallpaper: false }, { pushAndroid: true });
      const label = WIDGET_TONE_PRESETS[tone]?.label || tone;
      showToast(`Widget-Farbton „${label}“ übernommen`);
    });
  });
  document.querySelectorAll('#widget-glass-target-tabs .widget-target-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeWidgetGlassTarget = btn.dataset.widgetTarget === 'small' ? 'small' : 'large';
      renderWidgetGlassSettingsUi();
    });
  });
  const bindGlassSlider = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', (e) => {
      applyWidgetAppearanceChange({ [key]: Number(e.target.value) }, { pushAndroid: false });
    });
    el.addEventListener('change', (e) => {
      applyWidgetAppearanceChange({ [key]: Number(e.target.value) }, { pushAndroid: true });
    });
  };
  bindGlassSlider('setting-widget-opacity', 'opacity');
  bindGlassSlider('setting-widget-white-alpha', 'whiteAlpha');
  bindGlassSlider('setting-widget-black-alpha', 'blackAlpha');
  document.getElementById('reset-widget-glass-btn')?.addEventListener('click', () => {
    applyWidgetAppearanceChange(
      {
        iconVariant: DEFAULT_WIDGET_APPEARANCE.iconVariant,
        iconOpacity: DEFAULT_WIDGET_APPEARANCE.iconOpacity,
        dynamicWallpaper: DEFAULT_WIDGET_APPEARANCE.dynamicWallpaper,
        tone: DEFAULT_WIDGET_APPEARANCE.tone,
        large: { ...DEFAULT_WIDGET_APPEARANCE.large },
        small: { ...DEFAULT_WIDGET_APPEARANCE.small },
      },
      { pushAndroid: true }
    );
    showToast('Standard-Glas für Icon & Widgets wiederhergestellt');
  });

  // Entitlement Test-Schalter & Paywall Modal
  document.getElementById('setting-entitlement-mode')?.addEventListener('change', (e) => {
    const mode = e.target.value === 'free_preview' ? 'free_preview' : 'all_unlocked';
    entitlementService.setDevMode(mode);
    renderEntitlementSettingsUi();
    renderWidgetGlassSettingsUi();
    renderSettingsLanguageGrid();
    showToast(
      mode === 'free_preview'
        ? 'Free-Vorschau aktiv: Zusatz-Icons & 2. Sprache gesperrt'
        : 'Dev-Modus: Alle Pro-Funktionen freigeschaltet'
    );
  });

  const paywallModal = document.getElementById('entitlement-paywall-modal');
  const closePaywallModal = () => {
    pendingPaywallAction = null;
    paywallModal?.classList.add('hidden');
  };
  document.getElementById('paywall-cancel-btn')?.addEventListener('click', closePaywallModal);
  paywallModal?.addEventListener('click', (e) => {
    if (e.target === paywallModal) closePaywallModal();
  });
  document.getElementById('paywall-unlock-btn')?.addEventListener('click', async () => {
    const res = await entitlementService.purchaseFeature('custom_app_icons');
    if (res?.ok || res?.unlocked) {
      const action = pendingPaywallAction;
      pendingPaywallAction = null;
      paywallModal?.classList.add('hidden');
      renderEntitlementSettingsUi();
      renderWidgetGlassSettingsUi();
      renderSettingsLanguageGrid();
      if (typeof action === 'function') await action();
      showToast('Vocabeln Pro freigeschaltet');
    } else if (res?.error) {
      showToast(res.error);
    }
  });
  document.getElementById('paywall-restore-btn')?.addEventListener('click', async () => {
    const res = await entitlementService.restorePurchases();
    renderEntitlementSettingsUi();
    renderWidgetGlassSettingsUi();
    renderSettingsLanguageGrid();
    if (res?.restored) {
      paywallModal?.classList.add('hidden');
      showToast('Käufe erfolgreich wiederhergestellt');
    } else {
      showToast('Keine aktiven Käufe gefunden');
    }
  });

  // Lern-Sprachen & eigene Sprache in den Einstellungen
  const customLangForm = document.getElementById('custom-lang-form');
  document.getElementById('toggle-custom-lang-form-btn')?.addEventListener('click', () => {
    customLangForm?.classList.toggle('hidden');
  });
  document.getElementById('cancel-custom-lang-btn')?.addEventListener('click', () => {
    customLangForm?.classList.add('hidden');
  });
  document.getElementById('save-custom-lang-btn')?.addEventListener('click', async () => {
    const nameEl = document.getElementById('custom-lang-name');
    const codeEl = document.getElementById('custom-lang-code');
    const bcpEl = document.getElementById('custom-lang-bcp47');
    const rtlEl = document.getElementById('custom-lang-rtl');
    const nameDe = (nameEl?.value || '').trim();
    if (!nameDe) {
      showToast('Bitte gib einen Sprachnamen ein (z. B. Schwedisch)');
      nameEl?.focus();
      return;
    }
    const entry = createCustomLanguageEntry({
      code: (codeEl?.value || '').trim(),
      nameDe,
      bcp47: (bcpEl?.value || '').trim(),
      dir: rtlEl?.checked ? 'rtl' : 'ltr',
    });
    const curActive = getActiveLanguages();
    const doSave = async () => {
      const existingCustom = getCustomLanguages().filter((c) => c.code !== entry.code);
      state.settings.customLanguages = [...existingCustom, entry];
      if (!curActive.includes(entry.code)) {
        state.settings.activeLanguages = [...curActive, entry.code];
      }
      persistState();
      await syncActiveLanguagePacks();
      ensureDailyDeck(true);
      if (nameEl) nameEl.value = '';
      if (codeEl) codeEl.value = '';
      if (bcpEl) bcpEl.value = '';
      if (rtlEl) rtlEl.checked = false;
      customLangForm?.classList.add('hidden');
      renderSettingsLanguageGrid();
      deckWorkshopController?.refreshLanguages?.();
      renderAll();
      showToast(`${entry.nameDe} (${entry.shortBadge}) hinzugefügt`);
    };
    if (!curActive.includes(entry.code) && curActive.length >= 1) {
      entitlementService.requestAccess(
        'unlimited_languages',
        { nextCount: curActive.length + 1 },
        { onAllowed: doSave }
      );
    } else {
      await doSave();
    }
  });
  document.getElementById('reopen-onboarding-btn')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
    openLanguageOnboardingModal();
  });

  // Language Onboarding Modal Events
  const onboardingModal = document.getElementById('language-onboarding-modal');
  const finishOnboardingWithLanguages = async (langs) => {
    const normalized = Array.from(new Set((langs || []).map((l) => normalizeLangCode(l)).filter(Boolean)));
    state.settings.activeLanguages = normalized.length ? normalized : ['en', 'fr'];
    state.settings.onboardingCompleted = true;
    persistState();
    onboardingModal?.classList.add('hidden');
    await syncActiveLanguagePacks();
    ensureDailyDeck(true);
    syncTodayNewWordsToLoop();
    renderAll();
  };
  document.getElementById('onboarding-skip-btn')?.addEventListener('click', () => {
    finishOnboardingWithLanguages(['en', 'fr']);
  });
  document.getElementById('close-onboarding-btn')?.addEventListener('click', () => {
    finishOnboardingWithLanguages(onboardingDraftLanguages.length ? onboardingDraftLanguages : ['en', 'fr']);
  });
  onboardingModal?.addEventListener('click', (e) => {
    if (e.target === onboardingModal) {
      finishOnboardingWithLanguages(onboardingDraftLanguages.length ? onboardingDraftLanguages : ['en', 'fr']);
    }
  });
  document.getElementById('onboarding-confirm-btn')?.addEventListener('click', () => {
    const chosen = onboardingDraftLanguages.length ? onboardingDraftLanguages : ['en'];
    if (chosen.length > 1) {
      entitlementService.requestAccess(
        'unlimited_languages',
        { nextCount: chosen.length },
        { onAllowed: () => finishOnboardingWithLanguages(chosen) }
      );
    } else {
      finishOnboardingWithLanguages(chosen);
    }
  });
  document.getElementById('fsrs-opt-run-btn')?.addEventListener('click', async () => {
    const res = await fsrsOptimizerController.runOptimization({ force: true });
    renderFsrsOptimizerSettingsUi();
    if (res.isPersonalized) {
      showToast('Persönliche FSRS-6 Parameter (w₀–w₂₀) lokal aktiviert');
    } else if (res.totalReviews >= res.threshold) {
      showToast('FSRS-6 Prüfung abgeschlossen — Standard-Gewichte weiterhin optimal');
    }
  });
  document.getElementById('fsrs-opt-reset-btn')?.addEventListener('click', () => {
    fsrsOptimizerController.resetToDefaults();
    renderFsrsOptimizerSettingsUi();
    showToast('Offizielle FSRS-6 Standard-Gewichte wiederhergestellt');
  });
  const bindScopeRetentionInput = (id, sliderId, key, minPct, maxPct, label) => {
    const applyPct = (rawVal, announce = true) => {
      const pct = Math.max(minPct, Math.min(maxPct, Math.round(Number(rawVal) || minPct)));
      const inputEl = document.getElementById(id);
      const sliderEl = document.getElementById(sliderId);
      if (inputEl) inputEl.value = String(pct);
      if (sliderEl) sliderEl.value = String(pct);
      state.settings[key] = Number((pct / 100).toFixed(2));
      persistState();
      renderFsrsOptimizerSettingsUi();
      renderDailyStage();
      if (announce) showToast(`${label}: ${pct}% gespeichert`);
    };
    document.getElementById(id)?.addEventListener('change', (e) => applyPct(e.target.value, true));
    document.getElementById(sliderId)?.addEventListener('input', (e) => {
      const inputEl = document.getElementById(id);
      if (inputEl) inputEl.value = String(e.target.value);
    });
    document.getElementById(sliderId)?.addEventListener('change', (e) => applyPct(e.target.value, true));
  };
  bindScopeRetentionInput(
    'setting-fsrs-passive-retention',
    'setting-fsrs-passive-retention-slider',
    'fsrsPassiveRetention',
    80,
    95,
    'Ziel-Retention Passiv'
  );
  bindScopeRetentionInput(
    'setting-fsrs-active-retention',
    'setting-fsrs-active-retention-slider',
    'fsrsActiveRetention',
    82,
    96,
    'Ziel-Retention Aktiv'
  );
  document.querySelectorAll('.fsrs-step-btn[data-step-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.stepTarget;
      const delta = Number(btn.dataset.stepDelta) || 0;
      const inputEl = targetId ? document.getElementById(targetId) : null;
      if (!inputEl) return;
      const min = inputEl.min !== '' ? Number(inputEl.min) : -Infinity;
      const max = inputEl.max !== '' ? Number(inputEl.max) : Infinity;
      const cur = Number(inputEl.value);
      const next = Math.max(min, Math.min(max, (Number.isFinite(cur) ? cur : 0) + delta));
      inputEl.value = String(next);
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
  document.getElementById('setting-daily-time-budget')?.addEventListener('change', (e) => {
    const mins = Math.max(0, Math.round(Number(e.target.value) || 0));
    state.settings.dailyTimeBudgetMinutes = mins;
    persistState();
    showToast(mins > 0 ? `Tageszeit-Budget: ${mins} Min. gespeichert` : 'Tageszeit-Budget deaktiviert');
  });
  document.getElementById('setting-tip-shortcut-btn')?.addEventListener('click', () => {
    isRecordingTipShortcut = !isRecordingTipShortcut;
    syncTipShortcutUi();
  });
  document.getElementById('setting-tip-shortcut-reset-btn')?.addEventListener('click', () => {
    isRecordingTipShortcut = false;
    state.settings.tipShortcutKey = { ...DEFAULT_TIP_SHORTCUT };
    persistState();
    syncTipShortcutUi();
    renderDailyStage();
    if (ui.activeTab === 'loop') dailyLoopController.render(document.getElementById('loop-stage'));
    showToast('Tipp-Taste auf Standard (T) zurückgesetzt');
  });
  document.getElementById('setting-tip-shortcut-clear-btn')?.addEventListener('click', () => {
    isRecordingTipShortcut = false;
    state.settings.tipShortcutKey = { key: '', code: '', label: '', disabled: true };
    persistState();
    syncTipShortcutUi();
    renderDailyStage();
    if (ui.activeTab === 'loop') dailyLoopController.render(document.getElementById('loop-stage'));
    showToast('Tipp-Tastenkürzel deaktiviert');
  });
  document.getElementById('setting-speech-rate').addEventListener('input', (e) => {
    document.getElementById('speech-rate-val').textContent = `${Number(e.target.value).toFixed(2)}×`;
  });
  document.getElementById('setting-speech-lang')?.addEventListener('change', (e) => {
    populateEnglishVoiceSelect(e.target.value);
  });
  document.getElementById('test-voice-btn')?.addEventListener('click', async () => {
    const tempSettings = {
      ...state.settings,
      speechLang: document.getElementById('setting-speech-lang').value,
      speechRate: Number(document.getElementById('setting-speech-rate').value) || 0.95,
      preferredVoiceName: document.getElementById('setting-voice-name')?.value || '',
      simulateFailure: document.getElementById('setting-simulate').value,
    };
    const res = await routeTTS(
      'Good afternoon. This is a clear English pronunciation test for your Oxford vocabulary trainer.',
      tempSettings
    );
    updateRouterStatus(res.badge, res.stage, res.trace);
    showToast(`${res.badge}`);
  });
  abiturController.init();
  document.getElementById('save-settings-btn').addEventListener('click', () => {
    saveSettingsFromModal();
    modal.classList.add('hidden');
  });
  for (const keyInputId of ['key-gemini', 'key-google-tts', 'key-openai', 'key-anthropic', 'key-elevenlabs']) {
    const keyEl = document.getElementById(keyInputId);
    if (!keyEl) continue;
    let keySaveTimer = null;
    keyEl.addEventListener('input', () => {
      if (keySaveTimer) clearTimeout(keySaveTimer);
      keySaveTimer = setTimeout(() => {
        saveSettingsFromModal({ silent: true });
      }, 250);
    });
    keyEl.addEventListener('change', () => {
      if (keySaveTimer) clearTimeout(keySaveTimer);
      saveSettingsFromModal({ silent: true });
      const statusEl = document.getElementById('api-connection-status');
      if (statusEl) statusEl.textContent = '✓ Key lokal gespeichert — klicke „live anhören“ zum Testen.';
    });
  }
  document.getElementById('setting-ai-voice')?.addEventListener('change', (e) => {
    const chosen = setSelectedVoiceId(e.target.value);
    const statusEl = document.getElementById('api-connection-status');
    if (statusEl) statusEl.textContent = `✓ KI-Stimme auf ${chosen} umgestellt — klicke „live anhören“ zum Probehören.`;
  });
  document.getElementById('test-api-connection-btn')?.addEventListener('click', async () => {
    saveSettingsFromModal({ silent: true });
    const btn = document.getElementById('test-api-connection-btn');
    const statusEl = document.getElementById('api-connection-status');
    const apiKey = state.settings.geminiApiKey;
    const chosenVoice = getSelectedVoiceId() || 'Fenrir';
    if (!hasGeminiAccess(state.settings)) {
      if (statusEl) statusEl.textContent = 'Gemini ist aktuell nicht verfügbar.';
      showToast('Gemini ist aktuell nicht verfügbar.');
      return;
    }
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = `Prüfe Gemini + ${chosenVoice} Studio-TTS über den Server…`;
    try {
      const res = await testGeminiConnection(apiKey, {
        testTts: true,
        voiceId: chosenVoice,
        sampleText: `Bonjour ! Ich bin ${chosenVoice} mit Gemini Studio-Audio. Deine Aussprache klingt jetzt glasklar.`,
      });
      if (res.ok) {
        let playNote = '';
        if (res.ttsOk && res.ttsBlob) {
          try {
            await playAudioBlob(res.ttsBlob, state.settings.speechRate || 0.95);
            playNote = ' (wurde abgespielt)';
          } catch {
            playNote = ' (Audio bereit)';
          }
        }
        const ttsMsg = res.ttsOk
          ? `${res.ttsModel || 'gemini-3.8-flash-tts'} · ${res.ttsVoice} aktiv${playNote}`
          : `Text aktiv · Studio-TTS blockiert (${res.ttsError?.slice(0, 80) || 'Quota/Billing prüfen'})`;
        const summary = `✓ Verbunden via ${res.surfaceLabel} (${res.textModel}, ${res.latencyMs} ms) · ${ttsMsg}`;
        if (statusEl) statusEl.textContent = summary;
        updateRouterStatus(
          res.ttsOk ? `${res.ttsModel || 'Gemini 3.8 TTS'} (${res.ttsVoice})` : `Gemini ${res.surfaceLabel}`,
          1,
          [summary]
        );
        showToast(res.ttsOk ? `${res.ttsVoice} (${res.ttsModel}) läuft!` : `✓ Text OK · TTS-Hinweis: ${res.ttsError?.slice(0, 60)}`);
      } else {
        const errTxt = `✗ Verbindung fehlgeschlagen (HTTP ${res.status || 0}): ${res.error || 'Key prüfen'}`;
        if (statusEl) statusEl.textContent = errTxt;
        showToast(errTxt);
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });
  document.getElementById('run-fallback-test-btn').addEventListener('click', runFallbackDiagnostics);

  document.getElementById('live-dictation-btn')?.addEventListener('click', () => {
    uxAssistantController.toggleLiveDictation();
  });

  document.getElementById('ux-ai-chat-btn')?.addEventListener('click', () => {
    uxAssistantController.toggleChatDrawer();
  });

  // Eigenes KI-Kontextfenster (nur in Einstellungen)
  document.getElementById('setting-ai-custom-context-save')?.addEventListener('click', () => {
    const val = document.getElementById('setting-ai-custom-context')?.value || '';
    uxAssistantController.setCustomContext(val);
    showToast('Eigenes Kontextfenster gespeichert');
  });
  document.getElementById('setting-ai-custom-context-clear')?.addEventListener('click', () => {
    const el = document.getElementById('setting-ai-custom-context');
    if (el) el.value = '';
    uxAssistantController.setCustomContext('');
    showToast('Eigenes Kontextfenster geleert');
  });

  // Vokabel-Kontextmenü Aktionen & Schließen
  const vocabMenuEl = document.getElementById('vocab-context-menu');
  vocabMenuEl?.querySelectorAll('.vocab-menu-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.vocabAction;
      const item = activeVocabMenuItem;
      closeVocabContextMenu();
      if (!item?.word) return;
      if (action === 'copy') {
        copyWordToClipboard(item.word);
        return;
      }
      const customMnem = state.customMnemonics?.[item.id] || item.mnemonic || '';
      const enriched = { ...item, mnemonic: customMnem };
      if (action === 'explain') {
        uxAssistantController.openWithPrompt(`Erkläre mir „${item.word}“ kurz im Kontext.`, enriched);
      } else if (action === 'example') {
        uxAssistantController.openWithPrompt('Beispielsatz', enriched);
      } else if (action === 'mnemonic') {
        uxAssistantController.openWithPrompt('Eselsbrücke', enriched);
      }
    });
  });
  document.addEventListener('pointerdown', (e) => {
    const menuEl = document.getElementById('vocab-context-menu');
    if (!menuEl || !menuEl.classList.contains('is-open')) return;
    if (!menuEl.contains(e.target)) closeVocabContextMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeVocabContextMenu();
  });

  document.getElementById('app-update-migrate-btn')?.addEventListener('click', () => {
    uxAssistantController.performSafeUpdateAndMigrate();
  });

  document.getElementById('quick-save-progress-btn')?.addEventListener('click', () => {
    backupSyncController.saveLearningState({ silent: false, downloadInBrowser: true });
  });

  document.getElementById('add-filtered-loop-btn')?.addEventListener('click', () => {
    const ids = (ui.lastFilteredIds || []).filter((id) => !dailyLoopController.isOptedIn(id)).slice(0, 30);
    dailyLoopController.bulkAddToLoop(ids);
    renderManager();
    renderHeaderStats();
  });

  document.getElementById('export-progress-btn').addEventListener('click', () => {
    backupSyncController.saveLearningState({ silent: false, downloadInBrowser: true });
  });

  const progressFileInput = document.getElementById('import-progress-file');
  document.getElementById('import-progress-btn').addEventListener('click', () => {
    backupSyncController.triggerLoadFromBackup(progressFileInput);
  });
  progressFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      applyUnifiedBackupSnapshot(parsed, file.name);
      showToast('Backup inkl. Daily Loop & Abitur-Katalog wiederhergestellt');
    } catch (err) {
      updateRouterStatus(`Backup-Fehler: ${err.message}`, 3, [err.message]);
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('clear-img-cache-btn').addEventListener('click', () => {
    state.imageCache = {};
    persistState();
    renderAll();
  });
  {
    const resetModal = document.getElementById('reset-confirm-modal');
    const stepInd = document.getElementById('reset-step-indicator');
    const step1 = document.getElementById('reset-step-1');
    const step2 = document.getElementById('reset-step-2');
    const step3 = document.getElementById('reset-step-3');
    const ackBox = document.getElementById('reset-ack-checkbox');
    const next1Btn = document.getElementById('reset-next-step1-btn');
    const next2Btn = document.getElementById('reset-next-step2-btn');
    const finalBtn = document.getElementById('reset-final-confirm-btn');
    const passInput = document.getElementById('reset-passcode-input');
    const passHint = document.getElementById('reset-passcode-hint');
    const passErr = document.getElementById('reset-passcode-error');
    let finalLockTimer = null;

    const closeResetModal = () => {
      if (finalLockTimer) {
        clearInterval(finalLockTimer);
        finalLockTimer = null;
      }
      resetModal?.classList.add('hidden');
    };

    const showResetStep = (step) => {
      if (finalLockTimer) {
        clearInterval(finalLockTimer);
        finalLockTimer = null;
      }
      step1?.classList.toggle('hidden', step !== 1);
      step2?.classList.toggle('hidden', step !== 2);
      step3?.classList.toggle('hidden', step !== 3);
      next1Btn?.classList.toggle('hidden', step !== 1);
      next2Btn?.classList.toggle('hidden', step !== 2);
      finalBtn?.classList.toggle('hidden', step !== 3);
      if (stepInd) {
        stepInd.textContent =
          step === 1
            ? 'Schritt 1 von 3 · Sicherheitsprüfung'
            : step === 2
              ? 'Schritt 2 von 3 · Passwort-Freigabe'
              : 'Schritt 3 von 3 · Endgültige Bestätigung';
      }
      if (step === 1) {
        if (ackBox) ackBox.checked = false;
        if (next1Btn) next1Btn.disabled = true;
      } else if (step === 2) {
        const hasCustom = hasCustomPasscode(state.settings);
        if (passHint) {
          passHint.textContent = hasCustom
            ? 'Bitte gib dein festgelegtes Lösch-Passwort ein:'
            : 'Bitte gib zur Freigabe das Sicherheits-Passwort „LÖSCHEN“ ein (oder lege in den Einstellungen ein eigenes fest):';
        }
        if (passInput) {
          passInput.value = '';
          setTimeout(() => passInput.focus(), 40);
        }
        passErr?.classList.add('hidden');
      } else if (step === 3 && finalBtn) {
        let secs = 2;
        finalBtn.disabled = true;
        finalBtn.textContent = `Endgültig löschen (${secs}s)`;
        finalLockTimer = setInterval(() => {
          secs -= 1;
          if (secs <= 0) {
            clearInterval(finalLockTimer);
            finalLockTimer = null;
            finalBtn.disabled = false;
            finalBtn.textContent = 'Endgültig löschen';
          } else {
            finalBtn.textContent = `Endgültig löschen (${secs}s)`;
          }
        }, 1000);
      }
    };

    document.getElementById('reset-all-btn')?.addEventListener('click', () => {
      const learnedCount = Object.keys(state.progress || {}).length;
      const streakDays = Number(state.streak?.count || 0);
      const impactEl = document.getElementById('reset-impact-summary');
      if (impactEl) {
        impactEl.textContent = `Betroffen: ${learnedCount} gelernte Vokabeln und ${streakDays} Streak-Tage.`;
      }
      showResetStep(1);
      resetModal?.classList.remove('hidden');
    });

    ackBox?.addEventListener('change', () => {
      if (next1Btn) next1Btn.disabled = !ackBox.checked;
    });

    document.getElementById('reset-backup-first-btn')?.addEventListener('click', () => {
      backupSyncController.saveLearningState({ silent: false, downloadInBrowser: true });
    });

    next1Btn?.addEventListener('click', () => {
      if (ackBox?.checked) showResetStep(2);
    });

    const verifyPassAndAdvance = () => {
      const entered = String(passInput?.value || '').trim();
      const customPass = hasCustomPasscode(state.settings);
      const matches = verifyAppPasscode(entered, state.settings);
      if (!matches) {
        if (passErr) {
          passErr.textContent = customPass
            ? 'Passwort stimmt nicht überein.'
            : 'Ungültig — bitte „LÖSCHEN“ eingeben.';
          passErr.classList.remove('hidden');
        }
        return;
      }
      showResetStep(3);
    };

    next2Btn?.addEventListener('click', verifyPassAndAdvance);
    passInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        verifyPassAndAdvance();
      }
    });

    finalBtn?.addEventListener('click', () => {
      const keepSettings = { ...state.settings };
      const keepCustom = [...state.customWords];
      state = getFreshState();
      state.settings = keepSettings;
      state.customWords = keepCustom;
      ui.triageHistory = [];
      ensureDailyDeck(true);
      persistState();
      renderAll();
      closeResetModal();
      modal.classList.add('hidden');
      showToast('Lernstand vollständig zurückgesetzt');
    });

    document.getElementById('reset-cancel-btn')?.addEventListener('click', closeResetModal);
    document.getElementById('reset-modal-close-btn')?.addEventListener('click', closeResetModal);
  }

  // Global Keyboard Shortcuts (schützt Textfelder, IME-Komposition & Samsung Galaxy AI)
  window.addEventListener('keydown', (e) => {
    if (isRecordingTipShortcut) {
      const captured = captureShortcutFromEvent(e);
      if (!captured) return;
      e.preventDefault();
      e.stopPropagation();
      isRecordingTipShortcut = false;
      if (!captured.cancelled && captured.shortcut) {
        state.settings.tipShortcutKey = captured.shortcut;
        persistState();
        renderDailyStage();
        if (ui.activeTab === 'loop') dailyLoopController.render(document.getElementById('loop-stage'));
        const conflict = describeTipShortcutConflict(captured.shortcut);
        showToast(
          conflict
            ? `Tipp-Taste „${captured.shortcut.label}“ gespeichert (Hinweis: auch ${conflict})`
            : `Tipp-Taste „${captured.shortcut.label}“ gespeichert`
        );
      }
      syncTipShortcutUi();
      return;
    }
    if (isEditableKeyboardTarget(e.target) || isImeOrSystemKeyboardEvent(e)) return;
    if (!modal.classList.contains('hidden')) {
      if (e.key === 'Escape') {
        isRecordingTipShortcut = false;
        modal.classList.add('hidden');
      }
      return;
    }
    if (shortcutsModal && !shortcutsModal.classList.contains('hidden')) {
      if (e.key === 'Escape' || e.key === '?') {
        e.preventDefault();
        shortcutsModal.classList.add('hidden');
      }
      return;
    }
    if (vocabEditorModal && !vocabEditorModal.classList.contains('hidden')) {
      if (e.key === 'Escape') closeVocabEditor();
      return;
    }
    if (jsonEditorModal && !jsonEditorModal.classList.contains('hidden')) {
      if (e.key === 'Escape') closeJsonEditor();
      return;
    }
    if (folderActionModal && !folderActionModal.classList.contains('hidden')) {
      if (e.key === 'Escape') closeFolderModal();
      return;
    }
    if (statsModal && !statsModal.classList.contains('hidden')) {
      if (e.key === 'Escape' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        statsModal.classList.add('hidden');
      }
      return;
    }
    if (e.key === '?') {
      e.preventDefault();
      shortcutsModal?.classList.remove('hidden');
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      openStatsModal();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      window.__toggleVocabFocusMode?.();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      window.__visualFeedbackController?.toggle();
      return;
    }
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.code === 'Digit1') {
        e.preventDefault();
        switchToTab('daily-classic');
        return;
      }
      if (e.code === 'Digit2') {
        e.preventDefault();
        switchToTab('triage');
        return;
      }
      if (e.code === 'Digit3') {
        e.preventDefault();
        switchToTab('folders');
        return;
      }
      if (e.code === 'Digit4') {
        e.preventDefault();
        switchToTab('manager');
        return;
      }
      if (e.code === 'Digit5') {
        e.preventDefault();
        switchToTab('abitur');
        return;
      }
      if (e.code === 'Digit6') {
        e.preventDefault();
        switchToTab('feed');
        return;
      }
    }

    if (ui.activeTab === 'manager' && e.key === '/') {
      e.preventDefault();
      document.getElementById('manager-search')?.focus();
      return;
    }

    if (ui.activeTab === 'triage') {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (document.activeElement?.closest?.('#view-triage')) document.activeElement.blur();
        executeTriageDecision('mastered');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (document.activeElement?.closest?.('#view-triage')) document.activeElement.blur();
        executeTriageDecision('learning');
      } else if (e.code === 'Space') {
        e.preventDefault();
        ui.triagePeek = !ui.triagePeek;
        renderTriage();
      } else if (e.key.toLowerCase() === 'a') {
        const w = getTriageQueue()[0];
        if (w) handleSpeak(w.word, 'vocab', w.language);
      } else if (e.key.toLowerCase() === 'z') {
        undoTriage();
      }
      return;
    }

    if (ui.activeTab === 'daily' && ui.dailyEngineMode === 'classic') {
      const id = state.dailyDeck?.queue?.[0];
      const w = id ? getVocabById(id) : null;
      if (!w) return;

      if (!ui.isFlipped && matchesTipShortcut(e, state.settings?.tipShortcutKey)) {
        e.preventDefault();
        ui.dailyScaffoldTips += 1;
        triggerHaptic('tap');
        renderDailyStage();
        window.__fitVocabFocusStage?.();
        return;
      }

      if (e.code === 'Space' || (!ui.isFlipped && e.key === 'Enter')) {
        e.preventDefault();
        if (!ui.isFlipped) {
          ui.cardFrozenElapsedSec = getDailyElapsedSec();
          stopDailyTempoTicker();
        }
        triggerHaptic('tap');
        ui.isFlipped = !ui.isFlipped;
        renderDailyStage();
        window.__fitVocabFocusStage?.();
        if (ui.isFlipped && state.settings.autoLoadImage && !state.imageCache[w.id]) {
          handleLoadVisual(w, false);
        }
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleSpeak(w.word, 'vocab', w.language);
      } else if (e.key.toLowerCase() === 'r' && ui.isFlipped && w.example) {
        e.preventDefault();
        handleSpeak(w.example, 'examples', w.language);
      } else if (e.key.toLowerCase() === 'b' && ui.isFlipped) {
        e.preventDefault();
        ui.dailyExtrasOpen = !ui.dailyExtrasOpen;
        renderDailyStage();
        window.__fitVocabFocusStage?.();
      } else if (e.key.toLowerCase() === 'c' && !ui.isFlipped) {
        e.preventDefault();
        ui.showContextHint = !ui.showContextHint;
        renderDailyStage();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        toggleListeningMode();
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleDirectionMode();
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleClozeMode();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        const micToggle = document.getElementById('global-mic-toggle');
        if (micToggle) {
          micToggle.checked = !micToggle.checked;
          micToggle.dispatchEvent(new Event('change'));
        }
      } else if (e.key.toLowerCase() === 'i' && ui.isFlipped) {
        e.preventDefault();
        handleLoadVisual(w, !!state.imageCache[w.id]);
      } else if (ui.isFlipped && (e.key === '1' || e.key === 'ArrowDown')) {
        e.preventDefault();
        animateAndRateDailyCard(w.id, 'again');
      } else if (ui.isFlipped && (e.key === '2' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        animateAndRateDailyCard(w.id, 'hard');
      } else if (ui.isFlipped && (e.key === '3' || e.key === 'ArrowRight')) {
        e.preventDefault();
        animateAndRateDailyCard(w.id, 'good');
      } else if (ui.isFlipped && (e.key === '4' || e.key === 'ArrowUp')) {
        e.preventDefault();
        animateAndRateDailyCard(w.id, 'perfect');
      }
      return;
    }

    if (ui.rootMode !== 'grammar' && ui.activeTab === 'loop') {
      const mapped = e.code === 'Space' ? 'Space' : e.key;
      const isCustomTip = matchesTipShortcut(e, state.settings?.tipShortcutKey);
      if (
        isCustomTip ||
        ['Space', 'Enter', '1', '2', '3', '4', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'b', 'B'].includes(mapped)
      ) {
        if (dailyLoopController.handleKeyAction?.(mapped, e)) {
          e.preventDefault();
        }
      }
    }
  });
}

// ============================================================================
// PWA INSTALLATION & SERVICE WORKER
// ============================================================================

let deferredInstallPrompt = null;

function updatePwaInstallUi() {
  const topBtn = document.getElementById('pwa-install-btn');
  const setBtn = document.getElementById('settings-pwa-install-btn');
  const statusEl = document.getElementById('pwa-status-text');
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

  if (topBtn) {
    topBtn.classList.toggle('hidden', isStandalone || !deferredInstallPrompt);
  }
  if (statusEl) {
    if (isStandalone) {
      statusEl.textContent = 'Läuft bereits im installierten App-Modus (Standalone + Offline-Cache).';
    } else if (deferredInstallPrompt) {
      statusEl.textContent = 'Installationsbereit — tippe auf „Jetzt als App installieren“ für Startbildschirm / Desktop.';
    } else {
      statusEl.textContent =
        'Offline-PWA aktiv: Auf iPhone/iPad (Safari) über „Teilen → Zum Home-Bildschirm“ oder im Browser-Menü „App installieren“.';
    }
  }
  if (setBtn) {
    setBtn.disabled = isStandalone;
    setBtn.textContent = isStandalone
      ? 'Bereits als App installiert'
      : deferredInstallPrompt
        ? 'Jetzt als App installieren'
        : 'Installations-Anleitung anzeigen';
  }
}

async function triggerPwaInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    updatePwaInstallUi();
    if (res?.outcome === 'accepted') {
      showToast('Vocabeln wird als eigenständige App installiert.');
    }
    return;
  }
  const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  showToast(
    isApple
      ? 'Safari: Unten auf Teilen → „Zum Home-Bildschirm“ tippen!'
      : 'Browser-Menü (⋮) → „App installieren“ / „Zum Startbildschirm hinzufügen“ wählen!'
  );
}

function initPwa() {
  if ('serviceWorker' in navigator) {
    let isEmbeddedIframe = false;
    try {
      isEmbeddedIframe = window.self !== window.top;
    } catch {
      isEmbeddedIframe = true;
    }
    if (isEmbeddedIframe) {
      navigator.serviceWorker
        .getRegistrations?.()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    } else {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // ignore on unsupported environments
      });
    }
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updatePwaInstallUi();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updatePwaInstallUi();
    showToast('Oxford 5000 erfolgreich als App installiert!');
  });
  document.getElementById('pwa-install-btn')?.addEventListener('click', triggerPwaInstall);
  document.getElementById('settings-pwa-install-btn')?.addEventListener('click', triggerPwaInstall);
  updatePwaInstallUi();
}

// ============================================================================
// INIT
// ============================================================================

async function init() {
  initPwa();
  await Promise.all([loadGrammarRules(), loadGrammarChapters()]);
  learnerProfileController.refresh();
  wireStaticEvents();
  initNasAndSecurityUi();
  initFirebaseApp().catch(() => {});
  let openWidgetSettingsOnStart = false;
  try {
    const bust = Date.now();
    const settingsRes = await fetch(`./data/settings.json?v=${bust}`).catch(() => null);
    if (settingsRes && settingsRes.ok) {
      const loadedDefaults = await settingsRes.json().catch(() => null);
      if (loadedDefaults && typeof loadedDefaults === 'object') {
        softcodeDefaultSettings = { ...DEFAULT_SETTINGS, ...loadedDefaults };
        state.settings = { ...softcodeDefaultSettings, ...(state.settings || {}) };
      }
    }
    state.settings.dailyLimit = clampDailyGoal(state.settings.dailyLimit);

    await syncActiveLanguagePacks({ bust });
    installCrossMiniSpeakHandler((text, lang, rate) => speakLanguageText(text, lang, rate));

    migrateLegacyFolders();
    const mergedFolders = getAllFolders();
    if (!ui.activeFolderId || !getFolderById(mergedFolders, ui.activeFolderId)) {
      ui.activeFolderId = findDeepestFolderId(mergedFolders) || getRootFolderId(mergedFolders);
    }

    ensureDailyDeck(false);
    syncTodayNewWordsToLoop();

    // Complete pending "Jetzt aktualisieren" auto-migration if triggered, else auto-restore on fresh install
    const migrated = uxAssistantController.completePendingMigrationAfterReload();
    if (!migrated) {
      const prevLangSig = JSON.stringify(getActiveLanguages());
      await backupSyncController.tryAutoRestoreOnStartup().catch(() => {});
      if (JSON.stringify(getActiveLanguages()) !== prevLangSig) {
        await syncActiveLanguagePacks({ bust });
      }
    }

    state.settings.dailyLimit = clampDailyGoal(state.settings.dailyLimit);
    dailyLoopController.setDailyCap?.(state.settings.dailyLimit);
    reconcileStreakWithDailyGoal({ announce: false });
    fsrsOptimizerController.init();
    initFsrsReviewLog()
      .then(() => {
        fsrsOptimizerController.init();
        renderFsrsOptimizerSettingsUi();
      })
      .catch(() => {});

    // Honor deep-link tab when launched from the Samsung One UI Home-Screen Widget (?tab=loop, ?tab=daily-review, ?tab=podcast, ?tab=widget-settings)
    try {
      const params = new URLSearchParams(window.location.search);
      const deepTab = params.get('tab') || (window.location.hash || '').replace(/^#/, '');
      if (deepTab === 'widget-settings') {
        openWidgetSettingsOnStart = true;
      } else if (['today', 'learn', 'reader', 'podcast', 'abitur', 'daily', 'daily-classic', 'daily-review', 'daily-ash', 'triage', 'folders', 'manager', 'loop', 'feed'].includes(deepTab)) {
        if (deepTab === 'today' || deepTab === 'loop') ui.activeTab = 'loop';
        else if (deepTab === 'learn') ui.activeTab = ui.lastLearnView || 'manager';
        else if (deepTab === 'daily-review') {
          prepareDailyReviewSession();
          ui.activeTab = 'daily';
          ui.dailyEngineMode = 'classic';
          ui.lastTodayView = 'daily-classic';
        } else if (deepTab === 'daily' || deepTab === 'daily-classic') {
          ui.activeTab = 'daily';
          ui.dailyEngineMode = 'classic';
        } else if (deepTab === 'daily-ash') {
          ui.activeTab = 'daily';
          ui.dailyEngineMode = 'ash';
        } else {
          ui.activeTab = deepTab;
        }
      }
    } catch {
      // ignore
    }

    setHapticLevel(normalizeHapticLevel(state.settings.haptics));
    installGlobalHaptics({ getLevel: () => normalizeHapticLevel(state.settings.haptics) });
    installFullKeyboardSupportObserver(document);
    syncTipShortcutUi();

    syncLanguageAwareChrome();
    renderAll();
    dailyLoopController.syncSamsungWidget();

    if (openWidgetSettingsOnStart) {
      openSettingsModal();
      activateSettingsTab('widgets');
      setTimeout(() => {
        document.getElementById('settings-widget-glass-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      const hasExistingData =
        Object.keys(state.progress || {}).length > 0 || (state.customWords || []).length > 0;
      if (hasExistingData && !state.settings.onboardingCompleted) {
        state.settings.onboardingCompleted = true;
        persistState();
      } else if (!state.settings.onboardingCompleted && !hasExistingData) {
        openLanguageOnboardingModal();
      }
    }
  } catch (err) {
    const fallbackEl = document.getElementById('loop-stage') || document.getElementById('daily-stage');
    if (fallbackEl) {
      fallbackEl.innerHTML = `
      <div class="card state-card">
        <h2>Fehler beim Laden der Lerndaten</h2>
        <p class="muted">${escapeHtml(err.message)}</p>
      </div>
    `;
    }
  }
}

init();

/**
 * vocab-podcast.js — V2.3 TTS-Vokabel-Podcast Studio
 *
 * Features:
 *  - Audio-Engine mit Fenrir als Standard-Stimme (+ Kore, Puck, Aoede, Charon)
 *  - Automatische Quota-Downgrade-Kaskade + IndexedDB Audio-Cache
 *  - Strukturierte Podcast-Abschnitte: Kurze Stichpunkte + 3 interaktive Quizfragen direkt unter jedem Abschnitt
 *  - Spotify-Lyrics-Optik (aktive Zeile größer, fett, weißer Glow)
 *  - Sanftes Auto-Scroll, das bei manuellem Scrollen pausiert + schwebender Button „Zur Sprechstelle“
 */

import { FRENCH_ABITUR_SEED_CARDS } from './french-abitur-data.js';
import {
  AUDIO_ENGINE_VOICES,
  getSelectedVoiceId,
  setSelectedVoiceId,
  prefetchSegmentToCache,
  speakSegmentWithCascade,
  stopEngineAudio,
  getAudioCacheStats,
} from './audio-engine.js';
import { renderCrossMiniBadgeHtml, hydrateCrossTranslations } from './cross-translate.js';
import { getLanguageMeta, normalizeLangCode, resolveTtsLocale } from './languages/registry.js';
import { geminiGenerateContent, hasGeminiAccess, GEMINI_TEXT_MODELS } from './gemini-client.js';
import {
  PODCAST_STUDIO_STYLES,
  extractLeechVocabItems,
  mixPodcastVocabPool,
  buildPodcastDirectorPrompt,
  parseCustomPodcastScriptJson,
  buildOfflineCustomPodcastScript,
} from './podcast-studio.js';

const SVG = {
  play: '<svg class="lg-svg sm" viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  pause: '<svg class="lg-svg sm" viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  prev: '<svg class="lg-svg sm" viewBox="0 0 24 24"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg>',
  next: '<svg class="lg-svg sm" viewBox="0 0 24 24"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>',
  stop: '<svg class="lg-svg sm" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>',
  doc: '<svg class="lg-svg sm" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  locate: '<svg class="lg-svg xs" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createVocabPodcastController({
  getAllVocab,
  getFrenchVocab,
  getUserProgress,
  getDailyLoopItems,
  getAllLoopItems,
  getDailyLoopSrsMap,
  getSettings,
  getActiveLanguages,
  getCustomLanguages,
  getCustomAiContext,
  onPodcastCompleted,
  onContextChanged,
  onOpenChatWithPrompt,
  showToast,
}) {
  let hostEl = null;
  let sourceMode = 'daily_loop';
  let customItemsOverride = null;
  let selectedVoice = getSelectedVoiceId();
  let speed = 1.0;
  let pauseSec = 1.5;
  let loopEpisode = false;
  let maxWords = 15;

  // Blutegel-Mischung & 2-Stufen Custom-Podcast-Studio
  let mixLeechesEnabled = true;
  let leechRatio = 0.35;
  let studioOpen = false;
  let showTranslations = false;
  let lyricsFullscreen = false;
  let studioStyle = 'report_narrative';
  let studioTitle = '';
  let studioFocusNote = '';
  let studioDurationMin = 5;
  let studioPromptText = '';
  let studioPromptDirty = false;
  let studioIsGenerating = false;
  let studioStatusMsg = '';
  let customAiEpisode = null; // { title, summary, segments, sections, items }

  let episodeSections = []; // [{ id, title, bullets, quiz: [3 questions], segmentIndices }]
  let episodeSegments = [];
  let quizAnswers = {}; // { [quizId]: { chosenIdx, correct } }
  let currentSegIdx = 0;
  let isPlaying = false;
  let isPaused = false;
  let activeRunToken = 0;
  let pauseTimeoutId = null;
  let lastProviderBadge = `Stimme: ${selectedVoice}`;
  let autoScrollEnabled = true;
  let programmaticScrollUntil = 0;
  let manualScrollHandler = null;

  function getDetectedLeeches(limit = 24) {
    return extractLeechVocabItems({
      allVocab: getAllVocab?.() || [],
      frenchVocab: getFrenchVocab?.() || [],
      progressMap: getUserProgress?.() || {},
      dailyLoopSrsMap: typeof getDailyLoopSrsMap === 'function' ? getDailyLoopSrsMap() || {} : {},
      maxCount: limit,
    });
  }

  function resolveBasePodcastItems() {
    const activeLangs = (typeof getActiveLanguages === 'function' ? getActiveLanguages() : null) ||
      getSettings?.()?.activeLanguages || ['en', 'fr'];
    const frActive = activeLangs.includes('fr');
    if (!frActive && (sourceMode === 'french_all' || sourceMode === 'french_abitur')) {
      sourceMode = 'daily_loop';
    }

    if (sourceMode === 'leeches_only') {
      const leeches = getDetectedLeeches(maxWords);
      if (leeches.length) return leeches;
    }

    if (sourceMode === 'custom_override' && Array.isArray(customItemsOverride) && customItemsOverride.length) {
      return customItemsOverride.slice(0, maxWords);
    }
    if (sourceMode === 'daily_loop') {
      const today = getDailyLoopItems?.() || [];
      if (today.length) return today.slice(0, maxWords);
      const allLoop = getAllLoopItems?.() || [];
      if (allLoop.length) return allLoop.slice(0, maxWords);
    }
    if (sourceMode === 'all_loop') {
      const allLoop = getAllLoopItems?.() || [];
      if (allLoop.length) return allLoop.slice(0, maxWords);
    }
    if (sourceMode === 'french_all' && frActive) {
      const fr = getFrenchVocab?.() || [];
      if (fr.length) {
        return fr.slice(0, maxWords).map((w) => ({
          id: w.id,
          word: w.word,
          translation: w.translation,
          example: w.example || '',
          mnemonic: w.synonyms?.length ? `Synonyme: ${w.synonyms.join(', ')}. ${w.mnemonic || ''}` : w.mnemonic || '',
          language: 'fr',
        }));
      }
    }
    if (sourceMode === 'french_abitur' && frActive) {
      return (FRENCH_ABITUR_SEED_CARDS || []).slice(0, maxWords).map((c) => ({
        id: c.id,
        word: c.target_expression || c.word,
        translation: c.meaning_de || c.translation || '',
        example: c.reference_sentence || '',
        mnemonic: c.french_synonyms?.length
          ? `Synonyme: ${c.french_synonyms.join(', ')}. Grammatik: ${c.grammar_trigger || ''}`
          : c.grammar_trigger || '',
        language: 'fr',
      }));
    }
    if (sourceMode === 'learning_active') {
      const progress = getUserProgress?.() || {};
      const byId = new Map();
      for (const w of getAllVocab?.() || []) {
        if (w?.id && !byId.has(w.id)) byId.set(w.id, w);
      }
      for (const w of getFrenchVocab?.() || []) {
        if (w?.id && !byId.has(w.id)) byId.set(w.id, w);
      }
      const picked = Array.from(byId.values()).filter((w) => {
        const p = progress[w.id];
        return p?.status === 'learning' || p?.vocabScope === 'active';
      });
      if (picked.length) {
        return picked.slice(0, maxWords).map((w) => ({
          id: w.id,
          word: w.word,
          translation: w.translation,
          example: w.example || '',
          mnemonic: w.mnemonic || '',
          language: normalizeLangCode(w.language),
        }));
      }
    }
    return (getAllVocab?.() || []).slice(0, Math.min(9, maxWords)).map((w) => ({
      id: w.id,
      word: w.word,
      translation: w.translation,
      example: w.example || '',
      mnemonic: w.mnemonic || '',
      language: normalizeLangCode(w.language),
    }));
  }

  function resolvePodcastItems() {
    if (sourceMode === 'ai_custom' && customAiEpisode?.items?.length) {
      return customAiEpisode.items;
    }
    const baseItems = resolveBasePodcastItems();
    const leeches = getDetectedLeeches(Math.max(maxWords, 20));
    if (sourceMode === 'leeches_only') {
      return leeches.length ? leeches.slice(0, maxWords) : baseItems;
    }
    if (sourceMode === 'daily_plus_leeches') {
      return mixPodcastVocabPool({
        baseItems,
        leechItems: leeches,
        includeLeeches: true,
        leechRatio: Math.max(0.35, leechRatio),
        maxWords,
      });
    }
    return mixPodcastVocabPool({
      baseItems,
      leechItems: leeches,
      includeLeeches: mixLeechesEnabled,
      leechRatio,
      maxWords,
    });
  }

  /**
   * Builds 3 multiple-choice quiz questions directly from a podcast section's vocabulary items.
   */
  function buildSectionQuiz(secIdx, chunkItems, allItems) {
    const distractorsPool = allItems.length >= 4 ? allItems : [...allItems, ...(getAllVocab?.() || []).slice(0, 6)];
    const questions = [];
    for (let q = 0; q < 3; q++) {
      const target = chunkItems[q % chunkItems.length];
      if (!target) continue;
      const wrong = distractorsPool
        .filter((x) => x && x.word !== target.word && x.translation !== target.translation)
        .slice(q * 2, q * 2 + 2);
      while (wrong.length < 2) {
        wrong.push({ word: 'option', translation: wrong.length === 0 ? 'anderer Begriff' : 'Gegenteil' });
      }

      const askWordToDe = q % 2 === 0;
      const correctAnswer = askWordToDe ? target.translation : target.word;
      const opts = [
        correctAnswer,
        askWordToDe ? wrong[0].translation : wrong[0].word,
        askWordToDe ? wrong[1].translation : wrong[1].word,
      ];
      // Deterministic shuffle per question index
      const rot = (secIdx + q) % 3;
      const rotated = opts.map((_, i) => opts[(i + rot) % 3]);
      const correctIdx = rotated.indexOf(correctAnswer);

      questions.push({
        id: `podq_${secIdx}_${q}`,
        prompt: askWordToDe
          ? `Was bedeutet „${target.word}“ aus diesem Abschnitt?`
          : `Welcher Ausdruck passt zu „${target.translation}“?`,
        options: rotated,
        correctIdx,
        explanation: target.example ? `Beispiel: ${target.example}` : `${target.word} = ${target.translation}`,
      });
    }
    return questions;
  }

  /**
   * Groups podcast items into bite-sized structured sections (3–5 words each),
   * each with crisp bullet summaries + 3 interactive quiz questions directly below!
   */
  function buildStructuredEpisode(items) {
    const segments = [];
    const sections = [];
    if (!items.length) return { segments, sections };

    const settings = getSettings?.() || {};
    const customLanguages = (typeof getCustomLanguages === 'function' ? getCustomLanguages() : null) ||
      settings.customLanguages || [];
    const chunkSize = items.length <= 5 ? items.length : Math.min(5, Math.max(3, Math.ceil(items.length / 3)));

    segments.push({
      id: 'intro',
      sectionIdx: 0,
      lang: 'de-DE',
      label: 'Intro',
      text: `Willkommen zu deinem Vokabel-Podcast. Wir gehen ${items.length} ausgewählte Vokabeln in kompakten Abschnitten durch — sprich in den Pausen ruhig laut mit.`,
    });

    for (let s = 0; s < items.length; s += chunkSize) {
      const secIdx = sections.length;
      const chunk = items.slice(s, s + chunkSize);
      const segIndices = [];
      if (secIdx === 0) segIndices.push(0);

      chunk.forEach((item, localIdx) => {
        const globalNum = s + localIdx + 1;
        const langCode = normalizeLangCode(item.language);
        const meta = getLanguageMeta(langCode, { customLanguages, settings });
        const targetLang = resolveTtsLocale(langCode, { customLanguages, settings });
        const langLabel = meta.nameDe;
        const shortBadge = meta.shortBadge;

        segIndices.push(segments.length);
        segments.push({
          id: `w${globalNum}_prompt`,
          sectionIdx: secIdx,
          lang: 'de-DE',
          label: `Wort ${globalNum}/${items.length} · Frage`,
          text: `Nummer ${globalNum}: „${item.translation}“ — wie heißt das auf ${langLabel}?`,
          pauseAfterMs: Math.round(pauseSec * 1000),
        });

        segIndices.push(segments.length);
        segments.push({
          id: `w${globalNum}_target`,
          sectionIdx: secIdx,
          lang: targetLang,
          label: `${shortBadge} · Aussprache`,
          text: `${item.word}.`,
          pauseAfterMs: 420,
        });

        if (item.example) {
          segIndices.push(segments.length);
          segments.push({
            id: `w${globalNum}_ex`,
            sectionIdx: secIdx,
            lang: targetLang,
            label: `${shortBadge} · Beispielsatz`,
            text: item.example,
            pauseAfterMs: 450,
          });
        }
      });

      sections.push({
        id: `sec_${secIdx}`,
        title: `Abschnitt ${secIdx + 1} (Wörter ${s + 1}–${s + chunk.length})`,
        bullets: chunk.map((it) => {
          const code = normalizeLangCode(it.language);
          const meta = getLanguageMeta(code, { customLanguages, settings });
          return {
            word: it.word,
            translation: it.translation,
            lang: meta.shortBadge,
            tip: it.mnemonic ? it.mnemonic.slice(0, 95) : '',
          };
        }),
        quiz: buildSectionQuiz(secIdx, chunk, items),
        segmentIndices: segIndices,
      });
    }

    const lastSecIdx = Math.max(0, sections.length - 1);
    const outroIdx = segments.length;
    segments.push({
      id: 'outro',
      sectionIdx: lastSecIdx,
      lang: 'de-DE',
      label: 'Outro',
      text: `Stark durchgezogen! Alle ${items.length} Vokabeln sind im Ohr — beantworte unten die kurzen Check-Fragen zum Verankern.`,
    });
    sections[lastSecIdx]?.segmentIndices.push(outroIdx);

    return { segments, sections };
  }

  function rebuildEpisode() {
    if (sourceMode === 'ai_custom' && customAiEpisode?.segments?.length) {
      episodeSegments = customAiEpisode.segments;
      episodeSections = customAiEpisode.sections;
      if (currentSegIdx >= episodeSegments.length) currentSegIdx = 0;
      return customAiEpisode.items || [];
    }
    const items = resolvePodcastItems();
    const built = buildStructuredEpisode(items);
    episodeSegments = built.segments;
    episodeSections = built.sections;
    if (currentSegIdx >= episodeSegments.length) currentSegIdx = 0;
    return items;
  }

  function buildStage1Prompt(overrideOpts = {}) {
    if (typeof overrideOpts.style === 'string' && overrideOpts.style) studioStyle = overrideOpts.style;
    if (typeof overrideOpts.title === 'string') studioTitle = overrideOpts.title;
    if (typeof overrideOpts.focusNote === 'string') studioFocusNote = overrideOpts.focusNote;
    if (typeof overrideOpts.includeLeeches === 'boolean') mixLeechesEnabled = overrideOpts.includeLeeches;
    if (typeof overrideOpts.leechRatio === 'number' && Number.isFinite(overrideOpts.leechRatio)) {
      leechRatio = Math.max(0, Math.min(1, overrideOpts.leechRatio));
    }
    if (typeof overrideOpts.maxWords === 'number' && Number.isFinite(overrideOpts.maxWords)) {
      maxWords = Math.max(4, Math.min(40, Math.round(overrideOpts.maxWords)));
    }
    if (typeof overrideOpts.sourceMode === 'string' && overrideOpts.sourceMode && overrideOpts.sourceMode !== 'ai_custom') {
      sourceMode = overrideOpts.sourceMode;
    }

    const baseItems = resolveBasePodcastItems();
    const leeches = getDetectedLeeches(Math.max(maxWords, 20));
    const items = mixPodcastVocabPool({
      baseItems,
      leechItems: leeches,
      includeLeeches: sourceMode === 'leeches_only' ? true : mixLeechesEnabled,
      leechRatio: sourceMode === 'leeches_only' ? 1 : leechRatio,
      maxWords,
    });
    const customGlobalContext = typeof getCustomAiContext === 'function' ? getCustomAiContext() : '';
    studioPromptText = buildPodcastDirectorPrompt({
      items,
      title: studioTitle,
      style: studioStyle,
      focusNote: studioFocusNote,
      includeLeeches: sourceMode === 'leeches_only' ? true : mixLeechesEnabled,
      durationMin: studioDurationMin,
      customGlobalContext,
    });
    studioStatusMsg = `Stufe 1 bereit (${items.length} Wörter, ${items.filter((x) => x.isLeech).length} Blutegel) — du kannst den Prompt jetzt frei anpassen.`;
    return { prompt: studioPromptText, items };
  }

  function applyCustomScriptResult(parsedScript, items) {
    if (!parsedScript || !parsedScript.segments?.length) return false;
    const sectionsWithQuiz = parsedScript.sections.map((sec, idx) => ({
      ...sec,
      quiz: buildSectionQuiz(idx, sec.chunkItems?.length ? sec.chunkItems : items, items),
    }));
    customAiEpisode = {
      title: parsedScript.title || studioTitle || 'Eigener KI-Podcast',
      summary: parsedScript.summary || '',
      segments: parsedScript.segments,
      sections: sectionsWithQuiz,
      items,
    };
    sourceMode = 'ai_custom';
    quizAnswers = {};
    stopPlayback();
    currentSegIdx = 0;
    rebuildEpisode();
    return true;
  }

  async function generateStage2Podcast() {
    if (studioIsGenerating) return false;
    const baseItems = resolveBasePodcastItems();
    const leeches = getDetectedLeeches(Math.max(maxWords, 20));
    const items = mixPodcastVocabPool({
      baseItems,
      leechItems: leeches,
      includeLeeches: sourceMode === 'leeches_only' ? true : mixLeechesEnabled,
      leechRatio: sourceMode === 'leeches_only' ? 1 : leechRatio,
      maxWords,
    });

    if (!studioPromptDirty || !studioPromptText.trim()) {
      buildStage1Prompt();
    }

    studioIsGenerating = true;
    studioStatusMsg = 'KI schreibt dein individuelles Podcast-Skript…';
    if (hostEl) render(hostEl);

    const settings = getSettings?.() || {};
    let parsed = null;
    let usedOffline = false;

    try {
      if (hasGeminiAccess(settings)) {
        const res = await geminiGenerateContent({
          apiKey: settings.geminiApiKey,
          model: GEMINI_TEXT_MODELS[0],
          fallbackModels: GEMINI_TEXT_MODELS.slice(1),
          body: {
            contents: [{ role: 'user', parts: [{ text: studioPromptText }] }],
          },
          timeoutMs: 28000,
        });
        if (res?.ok && res.text) {
          parsed = parseCustomPodcastScriptJson(res.text, items, settings);
        }
      }
    } catch {
      parsed = null;
    }

    if (!parsed) {
      usedOffline = true;
      parsed = buildOfflineCustomPodcastScript({
        items,
        title: studioTitle,
        style: studioStyle,
        focusNote: studioFocusNote,
        pauseSec,
        settings,
      });
    }

    studioIsGenerating = false;
    applyCustomScriptResult(parsed, items);
    // Start sequential background pre-rendering of the whole episode so playback is smooth & voice stays consistent
    void startEpisodePrerender({ fromIdx: 0, settings, fullEpisode: true });
    studioStatusMsg = usedOffline
      ? `Eigener Podcast lokal erstellt (${parsed.segments.length} Sprechzeilen) — Audio wird im Hintergrund vorgerendert.`
      : `KI-Podcast „${parsed.title}“ erstellt (${parsed.segments.length} Sprechzeilen) — Audio wird im Hintergrund vorgerendert.`;
    showToast?.(usedOffline ? 'Eigener Podcast erstellt (Offline-Modus)' : `KI-Podcast „${parsed.title}“ bereit`);
    if (hostEl) render(hostEl);
    return true;
  }

  let prerenderRunToken = 0;
  let prerenderActive = false;

  async function startEpisodePrerender({ fromIdx = 0, settings = null, fullEpisode = false } = {}) {
    if (!Array.isArray(episodeSegments) || !episodeSegments.length) return;
    const cfg = settings || getSettings?.() || {};
    const myToken = ++prerenderRunToken;
    prerenderActive = true;

    const nonEmptyIndices = [];
    for (let i = Math.max(0, fromIdx); i < episodeSegments.length; i++) {
      if (episodeSegments[i] && String(episodeSegments[i].text || '').trim()) {
        nonEmptyIndices.push(i);
      }
    }
    const targetIndices = fullEpisode ? nonEmptyIndices : nonEmptyIndices.slice(0, 6);
    const total = targetIndices.length;
    let doneCount = 0;

    for (const idx of targetIndices) {
      if (myToken !== prerenderRunToken) return;
      const seg = episodeSegments[idx];
      if (!seg) continue;
      const ok = await prefetchSegmentToCache(seg.text, {
        lang: seg.lang,
        rate: speed,
        voiceId: selectedVoice,
        lessonId: `podcast_${sourceMode}`,
        blockId: seg.id,
        settings: cfg,
      }).catch(() => false);
      if (myToken !== prerenderRunToken) return;
      if (ok) doneCount += 1;
      if (fullEpisode && doneCount > 0) {
        lastProviderBadge =
          doneCount >= total
            ? `Komplett vorgerendert (${doneCount}/${total})`
            : `Audio puffert (${doneCount}/${total})…`;
        const badgeEl = hostEl?.querySelector('#pod-provider-badge');
        if (badgeEl) badgeEl.textContent = lastProviderBadge;
      }
      // Gentle spacing between sequential TTS calls prevents HTTP 429 rate-limit fallbacks
      await new Promise((r) => setTimeout(r, 180));
    }

    if (myToken === prerenderRunToken) {
      prerenderActive = false;
      const btn = hostEl?.querySelector('#pod-prerender-btn');
      if (btn) {
        btn.disabled = false;
        btn.textContent = doneCount >= total && total > 0 ? 'Vorgerendert ✓' : 'Vorrendern';
      }
    }
  }

  function stopPlayback() {
    activeRunToken += 1;
    isPlaying = false;
    isPaused = false;
    if (pauseTimeoutId) {
      clearTimeout(pauseTimeoutId);
      pauseTimeoutId = null;
    }
    stopEngineAudio();
    updateLyricsAndPlayerVisuals();
  }

  function waitMs(ms, token) {
    return new Promise((resolve) => {
      pauseTimeoutId = setTimeout(() => {
        pauseTimeoutId = null;
        resolve();
      }, ms);
      if (token !== activeRunToken) {
        clearTimeout(pauseTimeoutId);
        pauseTimeoutId = null;
        resolve();
      }
    });
  }

  async function runPlaybackLoop(token) {
    const settings = getSettings?.() || {};
    // Keep sequential pre-rendering running ahead of playback without concurrent bursts
    if (!prerenderActive) {
      void startEpisodePrerender({ fromIdx: currentSegIdx + 1, settings, fullEpisode: true });
    }
    try {
      while (token === activeRunToken && isPlaying && currentSegIdx < episodeSegments.length) {
        const seg = episodeSegments[currentSegIdx];
        if (!seg || !String(seg.text || '').trim()) {
          currentSegIdx += 1;
          continue;
        }
        onContextChanged?.({
          type: 'podcast_line',
          title: `Podcast · ${seg.label}`,
          summary: seg.text,
        });
        updateLyricsAndPlayerVisuals({ scrollIfEnabled: true });

        try {
          const res = await speakSegmentWithCascade(seg.text, {
            lang: seg.lang,
            rate: speed,
            voiceId: selectedVoice,
            lessonId: `podcast_${sourceMode}`,
            blockId: seg.id,
            settings,
            preferCache: true,
          });
          if (res?.provider) lastProviderBadge = res.provider;
        } catch (err) {
          lastProviderBadge = 'Browser-Stimme (Fallback)';
          if (token !== activeRunToken || !isPlaying) return;
          showToast?.(`Audio-Hinweis: ${err?.message || 'Abschnitt übersprungen'}`);
        }
        updateLyricsAndPlayerVisuals();

        if (token !== activeRunToken || !isPlaying) return;
        if (seg.pauseAfterMs > 0) await waitMs(seg.pauseAfterMs, token);
        if (token !== activeRunToken || !isPlaying) return;
        currentSegIdx += 1;
      }

      if (token === activeRunToken && isPlaying) {
        onPodcastCompleted?.();
        if (loopEpisode && episodeSegments.length > 0) {
          currentSegIdx = 0;
          void runPlaybackLoop(token);
        } else {
          isPlaying = false;
          currentSegIdx = 0;
          updateLyricsAndPlayerVisuals();
          showToast?.('Vokabel-Podcast abgeschlossen');
        }
      }
    } catch {
      if (token === activeRunToken) {
        isPlaying = false;
        updateLyricsAndPlayerVisuals();
      }
    }
  }

  function startOrResumePlayback() {
    if (!episodeSegments.length) rebuildEpisode();
    if (!episodeSegments.length) {
      showToast?.('Keine Vokabeln für den Podcast gefunden.');
      return;
    }
    // Mobile/Chromium Audio-Geste direkt im Klick entsperren
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.resume?.();
      }
    } catch {
      // ignore
    }
    stopPlayback();
    isPlaying = true;
    isPaused = false;
    autoScrollEnabled = true;
    if (currentSegIdx >= episodeSegments.length) currentSegIdx = 0;
    const token = ++activeRunToken;
    updateLyricsAndPlayerVisuals({ scrollIfEnabled: true });
    void runPlaybackLoop(token);
  }

  function togglePlayPause() {
    if (isPlaying) {
      stopPlayback();
      isPaused = true;
      updateLyricsAndPlayerVisuals();
    } else {
      startOrResumePlayback();
    }
  }

  function jumpToSegment(idx) {
    currentSegIdx = Math.max(0, Math.min(episodeSegments.length - 1, idx));
    autoScrollEnabled = true;
    if (isPlaying) startOrResumePlayback();
    else updateLyricsAndPlayerVisuals({ scrollIfEnabled: true });
  }

  function scrollToActiveLyric(smooth = true) {
    const activeLine = hostEl?.querySelector(`.spotify-lyric-line[data-seg-idx="${currentSegIdx}"]`);
    if (activeLine) {
      programmaticScrollUntil = Date.now() + 700;
      activeLine.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
    }
  }

  function updateAutoScrollPill() {
    const btn = hostEl?.querySelector('#pod-autoscroll-pill');
    if (btn) {
      btn.classList.toggle('hidden', autoScrollEnabled || !isPlaying);
    }
  }

  function updateLyricsAndPlayerVisuals({ scrollIfEnabled = false } = {}) {
    if (!hostEl) return;
    const iconHtml = isPlaying ? SVG.pause : SVG.play;
    const playLabel = isPlaying ? 'Pause' : isPaused ? 'Weiter' : 'Abspielen';
    for (const sel of ['#pod-play-btn', '#pod-play-btn-fs']) {
      const btn = hostEl.querySelector(sel);
      if (btn) {
        btn.innerHTML = iconHtml;
        btn.setAttribute('aria-label', playLabel);
        btn.title = playLabel;
      }
    }
    const stopBtn = hostEl.querySelector('#pod-stop-btn');
    if (stopBtn) {
      stopBtn.classList.toggle('hidden', !(isPlaying || isPaused));
    }
    const provEl = hostEl.querySelector('#pod-provider-badge');
    if (provEl) provEl.textContent = lastProviderBadge;

    const pct = episodeSegments.length ? Math.round(((currentSegIdx + 1) / episodeSegments.length) * 100) : 0;
    for (const sel of ['#pod-progress-fill', '#pod-progress-fill-fs']) {
      const fill = hostEl.querySelector(sel);
      if (fill) fill.style.width = `${pct}%`;
    }
    for (const sel of ['#pod-seg-pos', '#pod-seg-pos-fs']) {
      const posEl = hostEl.querySelector(sel);
      if (posEl) posEl.textContent = `${Math.min(currentSegIdx + 1, episodeSegments.length)} / ${episodeSegments.length}`;
    }

    hostEl.querySelectorAll('.spotify-lyric-line').forEach((el) => {
      const idx = Number(el.dataset.segIdx);
      el.classList.toggle('is-active', idx === currentSegIdx);
      el.classList.toggle('is-past', idx < currentSegIdx);
    });

    if (scrollIfEnabled && autoScrollEnabled) {
      scrollToActiveLyric(true);
    }
    updateAutoScrollPill();
  }

  function launchWithCustomItems(items) {
    customItemsOverride = Array.isArray(items) && items.length ? items : null;
    sourceMode = customItemsOverride ? 'custom_override' : 'daily_loop';
    stopPlayback();
    currentSegIdx = 0;
    rebuildEpisode();
    if (hostEl) render(hostEl);
  }

  function exportScriptTxt() {
    if (!episodeSegments.length) return;
    const lines = episodeSegments.map((s) => `[${s.label} · ${s.lang}]\n${s.text}\n`);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabeln-podcast-skript.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast?.('Podcast-Skript exportiert');
  }

  function render(container) {
    if (!container) return;
    hostEl = container;
    const items = rebuildEpisode();

    const settings = getSettings?.() || {};
    const activeLangs = (typeof getActiveLanguages === 'function' ? getActiveLanguages() : null) ||
      settings.activeLanguages || ['en', 'fr'];
    const frActive = activeLangs.includes('fr');

    const detectedLeeches = getDetectedLeeches(30);
    const activeLeechCount = items.filter((it) => it.isLeech).length;

    const episodeTitle =
      sourceMode === 'ai_custom' && customAiEpisode?.title ? customAiEpisode.title : 'Vokabel-Podcast';
    const episodeSubtitle =
      sourceMode === 'ai_custom' && customAiEpisode?.summary
        ? customAiEpisode.summary
        : `${items.length} Wörter · ${episodeSections.length} Abschnitte${activeLeechCount ? ` · ${activeLeechCount} Blutegel` : ''}`;

    const translationByWord = new Map();
    for (const it of items) {
      if (it?.word && it?.translation) {
        translationByWord.set(String(it.word).trim().toLowerCase(), String(it.translation).trim());
      }
    }
    const resolveSegmentTranslation = (seg) => {
      if (!seg) return '';
      if (seg.translation) return String(seg.translation).trim();
      const raw = String(seg.text || '').trim();
      const direct = translationByWord.get(raw.toLowerCase());
      if (direct) return direct;
      if (seg.word && translationByWord.has(String(seg.word).trim().toLowerCase())) {
        return translationByWord.get(String(seg.word).trim().toLowerCase());
      }
      return '';
    };

    const pctNow = episodeSegments.length ? Math.round(((currentSegIdx + 1) / episodeSegments.length) * 100) : 0;
    const segPosLabel = `${Math.min(currentSegIdx + 1, episodeSegments.length)} / ${episodeSegments.length}`;

    const renderBubbleLinesHtml = () =>
      episodeSegments
        .map((seg, sIdx) => {
          if (!seg || !String(seg.text || '').trim()) return '';
          const stateCls = sIdx === currentSegIdx ? 'is-active' : sIdx < currentSegIdx ? 'is-past' : '';
          const tr = showTranslations ? resolveSegmentTranslation(seg) : '';
          return `
            <button type="button" class="spotify-lyric-line pod-bubble-line ${stateCls}" data-seg-idx="${sIdx}">
              <span class="pod-bubble-line-text">${escapeHtml(seg.text)}</span>
              ${tr ? `<span class="pod-bubble-line-tr">${escapeHtml(tr)}</span>` : ''}
            </button>
          `;
        })
        .join('');

    container.innerHTML = `
      <div class="pod-shell pod-spotify-shell">
        <!-- 1. Spotify-Style Clean Player Stage -->
        <section class="pod-spotify-player" aria-label="Podcast Player">
          <div class="pod-sp-head">
            <div class="pod-sp-meta">
              <h1 class="pod-sp-title">${escapeHtml(episodeTitle)}</h1>
              <p class="pod-sp-subtitle">
                ${escapeHtml(episodeSubtitle)} · <span id="pod-provider-badge">${escapeHtml(lastProviderBadge || 'Bereit')}</span>
              </p>
            </div>
            <div class="pod-sp-head-actions">
              <span class="clean-word-meta" id="pod-cache-stat"></span>
              <button type="button" class="link-btn ${isPlaying || isPaused ? '' : 'hidden'}" id="pod-stop-btn" title="Zurücksetzen">Stopp</button>
            </div>
          </div>

          <div class="pod-sp-scrubber">
            <div class="pod-sp-track">
              <div class="pod-sp-fill" id="pod-progress-fill" style="width:${pctNow}%"></div>
            </div>
            <div class="pod-sp-times">
              <span id="pod-seg-pos">${segPosLabel}</span>
              <span>${speed}× · ${pauseSec}s Pause</span>
            </div>
          </div>

          <div class="pod-sp-transport">
            <label class="pod-sp-icon-btn ${loopEpisode ? 'is-active' : ''}" title="Episode wiederholen">
              <input type="checkbox" id="pod-loop-toggle" ${loopEpisode ? 'checked' : ''} style="position:absolute;opacity:0;pointer-events:none;" />
              <svg class="lg-svg sm" viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
            </label>
            <button type="button" class="pod-sp-icon-btn" id="pod-prev-btn" aria-label="Vorherige Zeile" title="Vorherige Zeile">${SVG.prev}</button>
            <button type="button" class="pod-sp-play-btn" id="pod-play-btn" aria-label="${isPlaying ? 'Pause' : 'Abspielen'}" title="${isPlaying ? 'Pause' : 'Abspielen'}">
              ${isPlaying ? SVG.pause : SVG.play}
            </button>
            <button type="button" class="pod-sp-icon-btn" id="pod-next-btn" aria-label="Nächste Zeile" title="Nächste Zeile">${SVG.next}</button>
            <button type="button" class="pod-sp-pill-btn" id="pod-prerender-btn" title="Alle Sprechzeilen einmalig in der gewählten Studio-Stimme vorladen" ${prerenderActive ? 'disabled' : ''}>
              ${prerenderActive ? 'Puffert…' : 'Vorrendern'}
            </button>
          </div>
        </section>

        <!-- 2. Die große Spotify-Transkript-Blase (#003865) — inline & Vollbild (⤢) -->
        <section class="pod-lyrics-bubble ${lyricsFullscreen ? 'is-fullscreen' : ''}" id="pod-lyrics-bubble" aria-label="Podcast-Transkript">
          ${
            lyricsFullscreen
              ? `
            <div class="pod-bubble-fs-top">
              <button type="button" class="pod-bubble-circle-btn" id="pod-lyrics-close-fs-btn" aria-label="Vollbild schließen" title="Schließen (Esc)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <div class="pod-bubble-fs-titles">
                <strong>${escapeHtml(episodeTitle)}</strong>
                <span>${escapeHtml(episodeSubtitle)}</span>
              </div>
              <button type="button" class="pod-bubble-circle-btn" id="pod-export-txt-btn" aria-label="Skript exportieren" title="Als .txt speichern">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              </button>
            </div>
          `
              : `
            <div class="pod-bubble-head">
              <span class="pod-bubble-title">Transkript</span>
              <div class="pod-bubble-actions">
                <button type="button" class="pod-bubble-circle-btn ${showTranslations ? 'is-active' : ''}" id="pod-translate-toggle-btn" aria-pressed="${showTranslations ? 'true' : 'false'}" title="Übersetzungen ein-/ausblenden">
                  <span class="pod-tr-glyph">文A</span>
                </button>
                <button type="button" class="pod-bubble-circle-btn" id="pod-export-txt-btn" aria-label="Skript als .txt speichern" title="Als .txt speichern">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                </button>
                <button type="button" class="pod-bubble-circle-btn" id="pod-lyrics-fullscreen-btn" aria-label="Vollbild öffnen" title="Vollbild öffnen">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                </button>
              </div>
            </div>
          `
          }

          <div class="pod-bubble-scroll" id="pod-bubble-scroll">
            ${renderBubbleLinesHtml()}
          </div>

          ${
            lyricsFullscreen
              ? `
            <div class="pod-bubble-fs-footer">
              <div class="pod-bubble-fs-row">
                <button type="button" class="pod-bubble-tr-pill ${showTranslations ? 'is-active' : ''}" id="pod-translate-toggle-btn-fs" aria-pressed="${showTranslations ? 'true' : 'false'}">
                  <span class="pod-tr-glyph">文A</span> <span>Übersetzen</span>
                </button>
              </div>
              <div class="pod-sp-scrubber is-bubble">
                <div class="pod-sp-track">
                  <div class="pod-sp-fill" id="pod-progress-fill-fs" style="width:${pctNow}%"></div>
                </div>
                <div class="pod-sp-times">
                  <span id="pod-seg-pos-fs">${segPosLabel}</span>
                  <span>${speed}×</span>
                </div>
              </div>
              <div class="pod-bubble-fs-play-wrap">
                <button type="button" class="pod-sp-play-btn" id="pod-play-btn-fs" aria-label="${isPlaying ? 'Pause' : 'Abspielen'}">
                  ${isPlaying ? SVG.pause : SVG.play}
                </button>
              </div>
            </div>
          `
              : ''
          }
        </section>

        <!-- 3. Sekundäre Karte: Eigener Podcast & Anweisungen -->
        <section class="pod-secondary-card">
          <div class="pod-secondary-head">
            <div>
              <strong>Eigener Podcast &amp; Anweisungen</strong>
              <p class="muted" style="margin:2px 0 0;font-size:12.5px;">Wünsche, Schwerpunkt und Stil frei vorgeben.</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm ${studioOpen ? 'is-active' : ''}" id="pod-open-studio-btn">
              <span>${studioOpen ? 'Zuklappen' : 'Skript bearbeiten / Studio'}</span>
            </button>
          </div>

          ${
            studioOpen
              ? `
            <div class="pod-studio-panel" id="pod-studio-panel" aria-label="Eigener Podcast Studio">
              <div class="pod-studio-head">
                <span class="clean-word-meta">Direkte Anweisungen an den Podcaster</span>
                <button type="button" class="btn btn-secondary btn-sm" id="pod-studio-open-chat-btn">Im Kurs-Chat planen</button>
              </div>

              <label class="input-group pod-studio-instruction-wrap">
                <span>Deine Anweisungen</span>
                <textarea
                  id="pod-studio-focus-input"
                  class="pod-studio-instruction-input"
                  rows="4"
                  placeholder="z. B. Erstelle einen ruhigen 5-Minuten-Podcast zu meinen heutigen Wörtern und Blutegeln. Erkläre feine Bedeutungsunterschiede, nenne kurze Eselsbrücken und lass zwischen den Sätzen kurze Denkpausen…"
                  autocorrect="on"
                  spellcheck="true"
                  writingsuggestions="true"
                >${escapeHtml(studioFocusNote)}</textarea>
              </label>

              <div class="pod-studio-form-grid">
                <label class="input-group">
                  <span>Stil &amp; Aufbau</span>
                  <select id="pod-studio-style-select">
                    ${PODCAST_STUDIO_STYLES.map(
                      (st) => `<option value="${st.id}" ${studioStyle === st.id ? 'selected' : ''}>${escapeHtml(st.label)}</option>`
                    ).join('')}
                  </select>
                </label>

                <label class="input-group">
                  <span>Titel (optional)</span>
                  <input type="text" id="pod-studio-title-input" value="${escapeHtml(studioTitle)}" placeholder="z. B. Abendrunde &amp; Blutegel" autocorrect="on" spellcheck="true" writingsuggestions="true" />
                </label>
              </div>

              <div class="pod-studio-step-bar">
                <button type="button" class="btn btn-primary" id="pod-studio-generate-btn" ${studioIsGenerating ? 'disabled' : ''}>
                  ${studioIsGenerating ? 'KI baut Podcast…' : 'Podcast jetzt erstellen'}
                </button>
              </div>

              ${studioStatusMsg ? `<div class="pod-studio-status" id="pod-studio-status">${escapeHtml(studioStatusMsg)}</div>` : ''}

              <details class="pod-studio-advanced">
                <summary>Erweiterter Regie-Prompt (optional ansehen &amp; feinjustieren)</summary>
                <div class="pod-studio-advanced-body">
                  <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">
                    <button type="button" class="btn btn-secondary btn-sm" id="pod-studio-build-prompt-btn">Regie-Prompt aktualisieren</button>
                  </div>
                  <textarea id="pod-studio-prompt-input" rows="6" placeholder="Wird automatisch aus deinen Anweisungen gebaut — hier bei Bedarf direkt bearbeitbar…" autocorrect="on" spellcheck="true" writingsuggestions="true">${escapeHtml(studioPromptText)}</textarea>
                </div>
              </details>
            </div>
          `
              : ''
          }
        </section>

        <!-- 4. Sekundäre Karte: Quelle, Stimme, Tempo & Blutegel (kompakt einklappbar) -->
        <details class="pod-secondary-card pod-settings-card">
          <summary class="pod-settings-summary">
            <span>Quelle, Stimme, Tempo &amp; Blutegel</span>
            <span class="clean-word-meta">${escapeHtml(selectedVoice)} · ${speed}× · ${maxWords} Wörter</span>
          </summary>
          <div class="pod-settings-body">
            <div class="pod-config-grid">
              <label class="input-group">
                <span>Vokabel-Quelle</span>
                <select id="pod-source-select">
                  ${
                    customAiEpisode
                      ? `<option value="ai_custom" ${sourceMode === 'ai_custom' ? 'selected' : ''}>Eigener KI-Podcast (${escapeHtml(customAiEpisode.title)})</option>`
                      : ''
                  }
                  ${
                    customItemsOverride
                      ? `<option value="custom_override" ${
                          sourceMode === 'custom_override' ? 'selected' : ''
                        }>Aktuelle Auswahl (${customItemsOverride.length} Wörter)</option>`
                      : ''
                  }
                  <option value="daily_loop" ${sourceMode === 'daily_loop' ? 'selected' : ''}>Heutige Tagesrunde</option>
                  <option value="daily_plus_leeches" ${sourceMode === 'daily_plus_leeches' ? 'selected' : ''}>Mischung: Tagesrunde + Blutegel (${detectedLeeches.length})</option>
                  <option value="leeches_only" ${sourceMode === 'leeches_only' ? 'selected' : ''}>Nur Blutegel &amp; Sorgenkinder (${detectedLeeches.length})</option>
                  <option value="all_loop" ${sourceMode === 'all_loop' ? 'selected' : ''}>Alle Wörter der Tagesrunde</option>
                  ${
                    frActive
                      ? `<option value="french_all" ${sourceMode === 'french_all' ? 'selected' : ''}>Französisch-Wortliste (A2–C1)</option>
                         <option value="french_abitur" ${sourceMode === 'french_abitur' ? 'selected' : ''}>Französisch-Abitur C1</option>`
                      : ''
                  }
                  <option value="learning_active" ${sourceMode === 'learning_active' ? 'selected' : ''}>Alle „Am Lernen“ &amp; „Aktiv“-Wörter</option>
                </select>
              </label>

              <label class="input-group">
                <span>Sprecherstimme</span>
                <select id="pod-voice-select">
                  ${AUDIO_ENGINE_VOICES.map(
                    (v) => `<option value="${v.id}" ${selectedVoice === v.id ? 'selected' : ''}>${escapeHtml(v.label)}</option>`
                  ).join('')}
                </select>
              </label>

              <label class="input-group">
                <span>Tempo · Pause · Umfang</span>
                <div style="display:flex;gap:0.4rem;">
                  <select id="pod-speed-select" class="select-sm">
                    ${[0.85, 0.95, 1.0, 1.15, 1.3].map((v) => `<option value="${v}" ${speed === v ? 'selected' : ''}>${v}×</option>`).join('')}
                  </select>
                  <select id="pod-pause-select" class="select-sm">
                    ${[0, 1.0, 1.5, 2.0, 3.0].map((v) => `<option value="${v}" ${pauseSec === v ? 'selected' : ''}>${v}s</option>`).join('')}
                  </select>
                  <select id="pod-limit-select" class="select-sm">
                    ${[9, 15, 25, 40].map((v) => `<option value="${v}" ${maxWords === v ? 'selected' : ''}>${v} Wörter</option>`).join('')}
                  </select>
                </div>
              </label>
            </div>

            <div class="pod-leech-bar">
              <label class="pod-leech-toggle">
                <input type="checkbox" id="pod-mix-leeches-chk" ${mixLeechesEnabled ? 'checked' : ''} />
                <span>Blutegel-Erkennung einmischen</span>
              </label>
              <span class="clean-word-meta" id="pod-leech-count-meta">
                ${detectedLeeches.length} erkannt · ${activeLeechCount} in dieser Episode
              </span>
              <label class="pod-leech-ratio-wrap">
                <span class="clean-word-meta">Anteil</span>
                <select id="pod-leech-ratio-select" class="select-sm" ${mixLeechesEnabled ? '' : 'disabled'}>
                  ${[
                    { v: 0.25, l: '25 %' },
                    { v: 0.35, l: '35 %' },
                    { v: 0.5, l: '50 %' },
                    { v: 0.75, l: '75 %' },
                    { v: 1.0, l: '100 %' },
                  ]
                    .map((opt) => `<option value="${opt.v}" ${Math.abs(leechRatio - opt.v) < 0.05 ? 'selected' : ''}>${opt.l}</option>`)
                    .join('')}
                </select>
              </label>
            </div>
          </div>
        </details>

        <!-- 5. Wörter & 3 Quizfragen je Abschnitt -->
        <div class="pod-sections-stack" id="pod-sections-stack">
          ${episodeSections
            .map(
              (sec) => `
            <section class="pod-section-block pod-secondary-card">
              <div class="vocab-col-header">
                <span class="vocab-col-title">${escapeHtml(sec.title)}</span>
                <span class="clean-word-meta">${sec.bullets.length} Schlüsselwörter</span>
              </div>

              <ul class="pod-bullet-list pod-bullet-list-clean">
                ${sec.bullets
                  .map(
                    (b) => `
                  <li class="pod-bullet-item">
                    <strong class="pod-bullet-word">${escapeHtml(b.word)}</strong>
                    <span class="pod-bullet-tr">${escapeHtml(b.translation)}</span>
                  </li>
                `
                  )
                  .join('')}
              </ul>

              <div class="pod-quiz-block">
                <div class="clean-word-meta" style="margin-bottom:0.45rem;text-transform:uppercase;">3 Check-Fragen zu diesem Abschnitt</div>
                ${sec.quiz
                  .map((q, qi) => {
                    const ans = quizAnswers[q.id];
                    return `
                      <div class="pod-quiz-item">
                        <div class="pod-quiz-prompt">${qi + 1}. ${escapeHtml(q.prompt)}</div>
                        <div class="pod-quiz-opts">
                          ${q.options
                            .map((opt, oi) => {
                              let cls = '';
                              if (ans) {
                                if (oi === q.correctIdx) cls = 'correct';
                                else if (oi === ans.chosenIdx) cls = 'wrong';
                              }
                              return `<button type="button" class="pod-quiz-opt ${cls}" data-qid="${q.id}" data-oi="${oi}" data-correct="${q.correctIdx}" data-prompt="${escapeHtml(q.prompt)}">${escapeHtml(opt)}</button>`;
                            })
                            .join('')}
                        </div>
                        ${ans ? `<div class="pod-quiz-feedback ${ans.correct ? 'ok' : 'err'}">${ans.correct ? 'Richtig!' : 'Nicht ganz.'} ${escapeHtml(q.explanation)}</div>` : ''}
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>
          `
            )
            .join('')}
        </div>

        <!-- Floating Auto-Scroll Resume Button -->
        <button type="button" class="pod-autoscroll-pill hidden" id="pod-autoscroll-pill">
          ${SVG.locate} <span>Zur Sprechstelle</span>
        </button>
      </div>
    `;

    // Show cache stat asynchronously without jargon
    getAudioCacheStats().then((st) => {
      const el = container.querySelector('#pod-cache-stat');
      if (el && st.count > 0) {
        const mb = (st.totalBytes / (1024 * 1024)).toFixed(1);
        el.textContent = `Offline bereit: ${st.count} Clips (${mb} MB)`;
      }
    });

    // Detect manual scrolling to pause Auto-Scroll and show floating "Zur Sprechstelle" button
    if (manualScrollHandler) {
      window.removeEventListener('wheel', manualScrollHandler);
      window.removeEventListener('touchmove', manualScrollHandler);
      window.removeEventListener('scroll', manualScrollHandler);
    }
    manualScrollHandler = () => {
      if (!isPlaying) return;
      if (Date.now() < programmaticScrollUntil) return;
      if (autoScrollEnabled) {
        autoScrollEnabled = false;
        updateAutoScrollPill();
      }
    };
    window.addEventListener('wheel', manualScrollHandler, { passive: true });
    window.addEventListener('touchmove', manualScrollHandler, { passive: true });
    window.addEventListener('scroll', manualScrollHandler, { passive: true });

    container.querySelector('#pod-autoscroll-pill')?.addEventListener('click', () => {
      autoScrollEnabled = true;
      scrollToActiveLyric(true);
      updateAutoScrollPill();
    });

    container.querySelector('#pod-prerender-btn')?.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Puffert…';
      }
      showToast?.('Podcast-Audio wird in der gewählten Studio-Stimme vorgerendert…');
      void startEpisodePrerender({ fromIdx: 0, settings: getSettings?.() || {}, fullEpisode: true });
    });

    const toggleTranslations = () => {
      showTranslations = !showTranslations;
      render(container);
    };
    container.querySelector('#pod-translate-toggle-btn')?.addEventListener('click', toggleTranslations);
    container.querySelector('#pod-translate-toggle-btn-fs')?.addEventListener('click', toggleTranslations);

    container.querySelector('#pod-lyrics-fullscreen-btn')?.addEventListener('click', () => {
      lyricsFullscreen = true;
      render(container);
      requestAnimationFrame(() => scrollToActiveLyric(false));
    });
    container.querySelector('#pod-lyrics-close-fs-btn')?.addEventListener('click', () => {
      lyricsFullscreen = false;
      render(container);
    });
    container.querySelector('#pod-play-btn-fs')?.addEventListener('click', togglePlayPause);

    if (lyricsFullscreen && typeof window !== 'undefined') {
      const onEsc = (ev) => {
        if (ev.key === 'Escape' && lyricsFullscreen) {
          lyricsFullscreen = false;
          window.removeEventListener('keydown', onEsc);
          if (hostEl) render(hostEl);
        }
      };
      window.addEventListener('keydown', onEsc);
    }

    container.querySelector('#pod-source-select')?.addEventListener('change', (e) => {
      sourceMode = e.target.value;
      stopPlayback();
      currentSegIdx = 0;
      render(container);
    });
    container.querySelector('#pod-voice-select')?.addEventListener('change', (e) => {
      selectedVoice = setSelectedVoiceId(e.target.value);
      lastProviderBadge = `Stimme: ${selectedVoice}`;
      updateLyricsAndPlayerVisuals();
      showToast?.(`Stimme auf ${selectedVoice} gesetzt`);
    });
    container.querySelector('#pod-speed-select')?.addEventListener('change', (e) => {
      speed = Number(e.target.value) || 1.0;
    });
    container.querySelector('#pod-pause-select')?.addEventListener('change', (e) => {
      pauseSec = Number(e.target.value) || 0;
      rebuildEpisode();
    });
    container.querySelector('#pod-limit-select')?.addEventListener('change', (e) => {
      maxWords = Number(e.target.value) || 15;
      stopPlayback();
      currentSegIdx = 0;
      render(container);
    });
    container.querySelector('#pod-loop-toggle')?.addEventListener('change', (e) => {
      loopEpisode = Boolean(e.target.checked);
    });
    container.querySelector('#pod-play-btn')?.addEventListener('click', togglePlayPause);
    container.querySelector('#pod-prev-btn')?.addEventListener('click', () => jumpToSegment(currentSegIdx - 1));
    container.querySelector('#pod-next-btn')?.addEventListener('click', () => jumpToSegment(currentSegIdx + 1));
    container.querySelector('#pod-stop-btn')?.addEventListener('click', () => {
      stopPlayback();
      currentSegIdx = 0;
      updateLyricsAndPlayerVisuals();
    });
    container.querySelector('#pod-open-studio-btn')?.addEventListener('click', () => {
      studioOpen = !studioOpen;
      if (studioOpen && !studioPromptText.trim()) {
        buildStage1Prompt();
      }
      render(container);
    });

    container.querySelector('#pod-mix-leeches-chk')?.addEventListener('change', (e) => {
      mixLeechesEnabled = Boolean(e.target.checked);
      if (sourceMode === 'ai_custom') sourceMode = 'daily_loop';
      stopPlayback();
      currentSegIdx = 0;
      render(container);
    });

    container.querySelector('#pod-leech-ratio-select')?.addEventListener('change', (e) => {
      leechRatio = Math.max(0, Math.min(1, Number(e.target.value) || 0.35));
      if (sourceMode === 'ai_custom') sourceMode = 'daily_loop';
      stopPlayback();
      currentSegIdx = 0;
      render(container);
    });

    container.querySelector('#pod-studio-title-input')?.addEventListener('input', (e) => {
      studioTitle = e.target.value;
      studioPromptDirty = false;
    });
    container.querySelector('#pod-studio-style-select')?.addEventListener('change', (e) => {
      studioStyle = e.target.value || 'calm_coach';
      studioPromptDirty = false;
    });
    container.querySelector('#pod-studio-focus-input')?.addEventListener('input', (e) => {
      studioFocusNote = e.target.value;
      studioPromptDirty = false;
    });
    container.querySelector('#pod-studio-prompt-input')?.addEventListener('input', (e) => {
      studioPromptText = e.target.value;
      studioPromptDirty = true;
    });
    container.querySelector('#pod-studio-build-prompt-btn')?.addEventListener('click', () => {
      buildStage1Prompt();
      studioPromptDirty = false;
      render(container);
      showToast?.('Regie-Prompt aktualisiert');
    });
    container.querySelector('#pod-studio-generate-btn')?.addEventListener('click', () => {
      void generateStage2Podcast();
    });
    container.querySelector('#pod-studio-open-chat-btn')?.addEventListener('click', () => {
      if (!studioPromptText.trim()) buildStage1Prompt();
      onOpenChatWithPrompt?.(
        `Hilf mir, diesen eigenen Podcast zu verfeinern (Stil: ${studioStyle}, Blutegel: ${mixLeechesEnabled ? `${Math.round(leechRatio * 100)}%` : 'aus'}). Was sollten wir am Ablauf oder an den Beispielen noch verbessern?`
      );
    });

    container.querySelector('#pod-export-txt-btn')?.addEventListener('click', exportScriptTxt);

    container.querySelectorAll('.spotify-lyric-line').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentSegIdx = Number(btn.dataset.segIdx) || 0;
        autoScrollEnabled = true;
        startOrResumePlayback();
      });
    });

    container.querySelectorAll('.pod-quiz-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.qid;
        const chosenIdx = Number(btn.dataset.oi);
        const correctIdx = Number(btn.dataset.correct);
        quizAnswers[qid] = { chosenIdx, correct: chosenIdx === correctIdx };
        onContextChanged?.({
          type: 'podcast_quiz',
          title: 'Podcast Quiz-Frage',
          summary: `${btn.dataset.prompt} (Antwort gewählt: ${btn.textContent})`,
        });
        render(container);
      });
    });

    hydrateCrossTranslations(container, { settings: getSettings?.() || {} });
  }

  function openStudio(preset = {}) {
    studioOpen = true;
    buildStage1Prompt(preset);
    if (hostEl) render(hostEl);
    return {
      prompt: studioPromptText,
      leeches: getDetectedLeeches(20),
    };
  }

  async function buildFromTool(opts = {}) {
    studioOpen = true;
    if (typeof opts.promptOverride === 'string' && opts.promptOverride.trim()) {
      studioPromptText = opts.promptOverride.trim();
    } else {
      buildStage1Prompt(opts);
    }
    if (opts.autoGenerate) {
      await generateStage2Podcast();
    } else if (hostEl) {
      render(hostEl);
    }
    return {
      prompt: studioPromptText,
      studioOpen,
      sourceMode,
    };
  }

  function getLeechSummary() {
    const list = getDetectedLeeches(20);
    return {
      count: list.length,
      words: list.slice(0, 12).map((w) => ({
        word: w.word,
        translation: w.translation,
        lapses: w.lapses,
        language: w.language,
      })),
    };
  }

  return {
    render,
    stop: stopPlayback,
    launchWithCustomItems,
    openStudio,
    buildFromTool,
    getLeechSummary,
  };
}

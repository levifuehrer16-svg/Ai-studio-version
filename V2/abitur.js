import { routeTTS, routeStructuredJson, stopAllAudio } from './ai-router.js';
import { renderCrossMiniBadgeHtml, hydrateCrossTranslations } from './cross-translate.js';
import {
  normalizeLangCode,
  getLanguageMeta,
  getStarterWordsForLanguage,
  isAbiturSupported,
} from './languages/registry.js';
import { getGrammarPlugin } from './languages/grammar-registry.js';
import { DEFAULT_PACK_CATALOG, loadPackCatalog } from './packs/pack-loader.js';

const ABITUR_STORAGE_KEY = 'oxford5000_abitur_progress_v1';

const PRAXIS_MODES = Object.freeze([
  { id: 'writing', label: 'Schreib-Impuls' },
  { id: 'translation', label: 'Übersetzen (DE → Ziel)' },
  { id: 'dialogue', label: 'Mini-Dialog' },
]);

/**
 * Prüft anhand des Pack-Katalogs (`capabilities: ['abitur']`), ob für mindestens
 * eine aktive Sprache das klassische Abitur-Training verfügbar ist.
 */
export function hasAbiturCapabilityForLanguages(activeLanguages = [], catalog = DEFAULT_PACK_CATALOG) {
  const langs = (Array.isArray(activeLanguages) ? activeLanguages : [])
    .map((c) => normalizeLangCode(c, ''))
    .filter(Boolean);
  if (!langs.length) return false;
  const packs = Array.isArray(catalog) && catalog.length ? catalog : DEFAULT_PACK_CATALOG;
  const abiturLangs = new Set(
    packs
      .filter((p) => Array.isArray(p?.capabilities) && p.capabilities.includes('abitur'))
      .map((p) => normalizeLangCode(p.language, ''))
      .filter(Boolean)
  );
  if (!abiturLangs.size) return isAbiturSupported(langs);
  return langs.some((code) => abiturLangs.has(code));
}

/**
 * Liefert alle aktiven Sprachen, die kein klassisches `abitur`-Pack besitzen
 * und daher über den dynamischen Praxis-Modus trainiert werden.
 */
export function getNonAbiturActiveLanguages(activeLanguages = [], catalog = DEFAULT_PACK_CATALOG) {
  const langs = (Array.isArray(activeLanguages) ? activeLanguages : [])
    .map((c) => normalizeLangCode(c, ''))
    .filter(Boolean);
  const packs = Array.isArray(catalog) && catalog.length ? catalog : DEFAULT_PACK_CATALOG;
  const abiturLangs = new Set(
    packs
      .filter((p) => Array.isArray(p?.capabilities) && p.capabilities.includes('abitur'))
      .map((p) => normalizeLangCode(p.language, ''))
      .filter(Boolean)
  );
  return langs.filter((code) => !abiturLangs.has(code));
}

/**
 * Wählt bis zu `limit` eigene FSRS-Vokabeln einer Zielsprache aus (Lernkarten zuerst,
 * dann neue Karten, zuletzt gemeisterte) und füllt bei Bedarf aus Starter-Karten auf.
 */
export function selectPracticeVocabPool(allVocab = [], progress = {}, langCode = 'es', limit = 6) {
  const normLang = normalizeLangCode(langCode, 'es');
  const prog = progress && typeof progress === 'object' ? progress : {};
  const own = (Array.isArray(allVocab) ? allVocab : []).filter(
    (w) => w && w.word && normalizeLangCode(w.language || 'en', 'en') === normLang
  );

  const rankCard = (card) => {
    const p = prog[card.id];
    if (!p) return 2; // neu / ungesehen
    if (p.status === 'learning' || (p.repetitions > 0 && p.status !== 'mastered')) return 0; // aktive FSRS-Lernkarte
    if (p.status === 'mastered') return 3; // Auffrischung
    return 1;
  };

  const sortedOwn = [...own].sort((a, b) => {
    const ra = rankCard(a);
    const rb = rankCard(b);
    if (ra !== rb) return ra - rb;
    const la = String(prog[a.id]?.lastReviewed || '');
    const lb = String(prog[b.id]?.lastReviewed || '');
    return la.localeCompare(lb);
  });

  const result = [];
  const seen = new Set();
  const plugin = getGrammarPlugin(normLang);

  for (const card of sortedOwn) {
    const key = plugin.normalize(card.word);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ ...card, language: normLang });
    if (result.length >= limit) return result;
  }

  if (result.length < Math.min(3, limit)) {
    const starters = getStarterWordsForLanguage(normLang);
    for (const stCard of starters) {
      const key = plugin.normalize(stCard.word);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push({ ...stCard, language: normLang, isStarterFallback: true });
      if (result.length >= limit) break;
    }
  }

  return result;
}

/**
 * Erstellt eine deterministische Offline-Praxisaufgabe (Schreiben, Übersetzen oder Mini-Dialog)
 * direkt aus dem FSRS-Vokabelpool der Zielsprache.
 */
export function buildLocalPracticeTask({
  mode = 'writing',
  langCode = 'es',
  vocabPool = [],
  customLanguages = [],
} = {}) {
  const normLang = normalizeLangCode(langCode, 'es');
  const meta = getLanguageMeta(normLang, { customLanguages });
  const safeMode = PRAXIS_MODES.some((m) => m.id === mode) ? mode : 'writing';
  const pool = Array.isArray(vocabPool) && vocabPool.length ? vocabPool.slice(0, 5) : getStarterWordsForLanguage(normLang).slice(0, 4);
  const targets = pool.slice(0, 4).map((w) => ({
    id: w.id || w.word,
    word: w.word,
    reading: w.reading || '',
    translation: w.translation || '',
    example: w.example || '',
    exampleTranslation: w.exampleTranslation || '',
    level: w.level || 'A2',
  }));
  const targetNames = targets.map((t) => t.word);
  const id = `praxis_${normLang}_${safeMode}_${Date.now().toString(36)}`;

  if (safeMode === 'translation') {
    const items = targets.slice(0, 3).map((t, idx) => ({
      index: idx + 1,
      german: t.exampleTranslation
        ? t.exampleTranslation
        : `Formuliere einen kurzen Satz mit der Bedeutung „${t.translation || t.word}“.`,
      hintWord: t.word,
      model: t.example || t.word,
    }));
    return {
      id,
      mode: 'translation',
      langCode: normLang,
      languageName: meta.nameDe,
      title: `Übersetzungs-Praxis (${meta.nameDe})`,
      situation: `Übertrage die ${items.length} deutschen Sätze sinngemäß ins ${meta.nameDe}e und baue deine aktiven FSRS-Vokabeln ein.`,
      instructions: 'Schreibe deine Übersetzungen (nummeriert oder als zusammenhängenden Kurztext) direkt ins Antwortfeld.',
      prompts: items,
      partnerLine: '',
      targetWords: targets,
      modelAnswer: items.map((it) => `${it.index}. ${it.model}`).join('\n'),
      source: 'local',
    };
  }

  if (safeMode === 'dialogue') {
    const first = targets[0];
    const second = targets[1] || targets[0];
    const partnerLine =
      first?.example ||
      `Hallo! Erzähle mir kurz auf ${meta.nameDe}, wie dein Alltag oder dein aktuelles Lernziel aussieht.`;
    return {
      id,
      mode: 'dialogue',
      langCode: normLang,
      languageName: meta.nameDe,
      title: `Mini-Dialog (${meta.nameDe})`,
      situation: `Du unterhältst dich locker auf ${meta.nameDe} mit einer Sprachpartnerin. Reagiere in 2–4 eigenen Sätzen und verwende möglichst viele deiner Zielwörter.`,
      instructions: `Antworte direkt auf den Gesprächsimpuls und baue mindestens 2 dieser Ausdrücke ein: ${targetNames.join(', ')}.`,
      prompts: [],
      partnerLine,
      partnerLineHint: first?.exampleTranslation || '',
      targetWords: targets,
      modelAnswer: targets
        .slice(0, 3)
        .map((t) => t.example)
        .filter(Boolean)
        .join(' ') || `Beispiel mit ${second?.word || first?.word || meta.nameDe}.`,
      source: 'local',
    };
  }

  // Default: 'writing'
  return {
    id,
    mode: 'writing',
    langCode: normLang,
    languageName: meta.nameDe,
    title: `Schreib-Impuls (${meta.nameDe})`,
    situation: `Verfasse einen kurzen Absatz (3–5 Sätze) auf ${meta.nameDe} über eine konkrete Alltagssituation oder Meinung, in dem deine FSRS-Karten natürlich vorkommen.`,
    instructions: `Verwende mindestens ${Math.min(3, Math.max(1, targetNames.length))} deiner Zielwörter aktiv im Kontext: ${targetNames.join(', ')}.`,
    prompts: [],
    partnerLine: '',
    targetWords: targets,
    modelAnswer: targets
      .slice(0, 3)
      .map((t) => t.example)
      .filter(Boolean)
      .join(' ') || `Nutze ${targetNames.join(', ')} in 3 klaren Sätzen.`,
    source: 'local',
  };
}

/**
 * Bewertet eine Praxis-Antwort offline & Unicode-sicher über das passende GrammarPlugin.
 */
export function evaluatePracticeResponseLocally({ task, userText = '', langCode = 'es' } = {}) {
  const normLang = normalizeLangCode(langCode || task?.langCode || 'es', 'es');
  const plugin = getGrammarPlugin(normLang);
  const clean = String(userText || '').trim();
  const targets = Array.isArray(task?.targetWords) ? task.targetWords : [];

  const usedWords = [];
  const missingWords = [];
  for (const t of targets) {
    const label = typeof t === 'string' ? t : t?.word || '';
    if (!label) continue;
    if (plugin.containsExpression(clean, label)) {
      usedWords.push(label);
    } else {
      missingWords.push(label);
    }
  }

  const micro = plugin.analyzeMicroGrammar(clean, null);
  const wc = countWords(clean);
  const charCount = clean.replace(/\s+/g, '').length;
  const hasSubstance = wc >= 10 || charCount >= 18;
  const hasMinimalSubstance = wc >= 5 || charCount >= 8;

  const targetMax = Math.max(1, Math.min(3, targets.length || 1));
  const targetEarned = Math.min(targetMax, usedWords.length) * 3;
  const substanceEarned = hasSubstance ? 4 : hasMinimalSubstance ? 2 : 0;
  const grammarEarned = micro.hasErrors ? 0 : 2;
  const maxPts = targetMax * 3 + 6;
  const earned = Math.min(maxPts, targetEarned + substanceEarned + grammarEarned);
  const np = calcNotenpunkte(earned, maxPts);
  const scorePct = Math.round((earned / Math.max(1, maxPts)) * 100);

  const feedbackParts = [];
  if (usedWords.length) {
    feedbackParts.push(`Aktiv eingesetzt (${usedWords.length}/${targets.length}): ${usedWords.join(', ')}.`);
  } else if (targets.length) {
    feedbackParts.push(`Keines der Zielwörter erkannt — versuche mindestens 1–2 aktiv einzubauen.`);
  }
  if (micro.grammarErrors.length) {
    feedbackParts.push(`Hinweise: ${micro.grammarErrors.join(' ')}`);
  } else if (hasSubstance) {
    feedbackParts.push('Gute Textlänge und klarer Kontext — vergleiche deinen Stil gern mit der Musterlösung.');
  } else {
    feedbackParts.push('Schreibe noch 1–2 Sätze mehr, damit die Wörter im echten Kontext verankert werden.');
  }

  return {
    np,
    scorePct,
    usedWords,
    missingWords,
    grammarErrors: micro.grammarErrors,
    feedback: feedbackParts.join(' '),
    improvedVersion: task?.modelAnswer || '',
    source: 'local',
  };
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getDefaultTargetDate() {
  // Ende November 12. Klasse → Ziel: Start der 13. Klasse (01.09. im Folgejahr)
  const now = new Date();
  const targetYear = now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear();
  return `${targetYear}-09-01`;
}

function daysUntil(isoDate) {
  const today = new Date(`${getTodayIso()}T00:00:00`);
  const target = new Date(`${isoDate || getDefaultTargetDate()}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 180;
  return Math.max(1, Math.ceil((target - today) / 86400000));
}

function calcNotenpunkte(earned, max) {
  if (!max) return 0;
  const pct = (earned / max) * 100;
  if (pct >= 95) return 15;
  if (pct >= 90) return 14;
  if (pct >= 85) return 13;
  if (pct >= 80) return 12;
  if (pct >= 75) return 11;
  if (pct >= 70) return 10;
  if (pct >= 65) return 9;
  if (pct >= 60) return 8;
  if (pct >= 55) return 7;
  if (pct >= 50) return 6;
  if (pct >= 45) return 5;
  if (pct >= 40) return 4;
  if (pct >= 33) return 3;
  if (pct >= 27) return 2;
  if (pct >= 20) return 1;
  return 0;
}

function countWords(text = '') {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function formatGlossaryText(str = '', vocabLookup = null) {
  if (!vocabLookup) return escapeHtml(str);
  return str
    .split(/\s+/)
    .map((tok) => {
      const m = tok.match(/^([^A-Za-z]*)([A-Za-z'-]+)([^A-Za-z]*)$/);
      if (!m) return escapeHtml(tok);
      const [, pre, core, post] = m;
      const hit = vocabLookup.get(core.toLowerCase());
      if (!hit) return escapeHtml(tok);
      return `${escapeHtml(pre)}<button type="button" class="abi-vocab-word" data-vid="${escapeHtml(
        hit.id
      )}" title="${escapeHtml(hit.level)} · Klick für Übersetzung &amp; Audio">${escapeHtml(
        core
      )}</button>${escapeHtml(post)}`;
    })
    .join(' ');
}

function renderGlossaryPopupHtml(gloss) {
  if (!gloss) return '';
  return `
    <div class="abi-glossary-pop">
      <div class="abi-glossary-top">
        <div>
          <span class="badge-level ${escapeHtml(gloss.level)}">${escapeHtml(gloss.level)}</span>
          <strong style="margin-left:0.35rem;">${escapeHtml(gloss.word)}</strong>
          ${gloss.phonetic ? `<span class="muted" style="margin-left:0.25rem;">${escapeHtml(gloss.phonetic)}</span>` : ''}
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-secondary btn-sm" id="abi-gloss-speak" aria-label="Anhören"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg> Anhören</button>
          <button type="button" class="btn btn-primary btn-sm" id="abi-gloss-queue">Ins Tagesdeck</button>
          <button type="button" class="link-btn" id="abi-gloss-close">✕</button>
        </div>
      </div>
      <p style="margin:0.3rem 0 0;font-weight:700;color:var(--primary);">${escapeHtml(gloss.translation)}</p>
      <div style="margin-top:0.25rem;">${renderCrossMiniBadgeHtml(gloss.word, normalizeLangCode(gloss.language || 'en', 'en'), { compact: true })}</div>
      ${
        gloss.mnemonic
          ? `<p class="muted" style="margin:0.2rem 0 0;font-size:0.78rem;">Merkhilfe: ${escapeHtml(gloss.mnemonic)}</p>`
          : ''
      }
    </div>
  `;
}

function renderLineNumberedParagraphs(paragraphs = [], vocabLookup = null) {
  let lineNum = 0;
  return paragraphs
    .map((p) => {
      const words = p.split(/\s+/);
      const lines = [];
      for (let i = 0; i < words.length; i += 11) {
        lineNum++;
        const sliceHtml = formatGlossaryText(words.slice(i, i + 11).join(' '), vocabLookup);
        const showNum = lineNum === 1 || lineNum % 5 === 0 ? String(lineNum) : '';
        lines.push(
          `<div class="abi-line"><span class="abi-lnum">${showNum}</span><span class="abi-ltxt">${sliceHtml}</span></div>`
        );
      }
      return `<div class="abi-para">${lines.join('')}</div>`;
    })
    .join('');
}

function loadSavedAbitur() {
  try {
    const raw = localStorage.getItem(ABITUR_STORAGE_KEY);
    if (!raw) {
      return {
        completed: {}, // { [taskId]: { np, earned, max, summary, completedDate, updatedAt } }
        answers: {},
        graded: {},
        mediationText: {},
        mediationEvaluated: {},
        practiceHistory: [],
        plan: {
          targetDate: getDefaultTargetDate(),
          intensity: 'intensive', // 'intensive' (Vollgas) | 'balanced' | 'relaxed'
          focusLevels: ['B2', 'C1'],
        },
      };
    }
    const parsed = JSON.parse(raw);
    return {
      completed: parsed.completed || {},
      answers: parsed.answers || {},
      graded: parsed.graded || {},
      mediationText: parsed.mediationText || {},
      mediationEvaluated: parsed.mediationEvaluated || {},
      practiceHistory: Array.isArray(parsed.practiceHistory) ? parsed.practiceHistory : [],
      plan: {
        targetDate: parsed.plan?.targetDate || getDefaultTargetDate(),
        intensity: parsed.plan?.intensity || 'intensive',
        focusLevels: Array.isArray(parsed.plan?.focusLevels) ? parsed.plan.focusLevels : ['B2', 'C1'],
      },
    };
  } catch {
    return {
      completed: {},
      answers: {},
      graded: {},
      mediationText: {},
      mediationEvaluated: {},
      practiceHistory: [],
      plan: {
        targetDate: getDefaultTargetDate(),
        intensity: 'intensive',
        focusLevels: ['B2', 'C1'],
      },
    };
  }
}

export function createAbiturController({
  getSettings,
  getVocabStats,
  getVocabLookup,
  getAllVocab,
  getProgress,
  getActiveLanguages,
  getCustomLanguages,
  getPackCatalog,
  queueVocabWord,
  applyStudyPlan,
  updateRouterStatus,
  showToast,
  onMediationText,
  onOpenDeckWorkshop,
}) {
  let tasksData = null;
  let packCatalog = [...DEFAULT_PACK_CATALOG];
  let catalogLoaded = false;
  let audioAbortToken = 0;
  let preReadTimer = null;

  const saved = loadSavedAbitur();

  const st = {
    mode: 'listening', // 'listening' | 'reading' | 'mediation'
    examStrict: true,
    selectedIndex: { listening: 0, reading: 0, mediation: 0 },
    playsUsed: {},
    isPlaying: false,
    playingSegmentIdx: -1,
    preReadRemaining: 0,
    showTranscript: {},
    showModelAnswer: {},
    activeGlossaryWord: null,
    completed: saved.completed,
    answers: saved.answers,
    graded: saved.graded,
    mediationText: saved.mediationText,
    mediationEvaluated: saved.mediationEvaluated,
    practiceHistory: saved.practiceHistory,
    plan: saved.plan,
    praxis: {
      forcePraxis: false,
      lang: '',
      mode: 'writing', // 'writing' | 'translation' | 'dialogue'
      task: null,
      draft: '',
      evaluation: null,
      loading: false,
      evaluating: false,
      showModel: false,
    },
  };

  function reloadFromStorage() {
    const fresh = loadSavedAbitur();
    st.completed = fresh.completed;
    st.answers = fresh.answers;
    st.graded = fresh.graded;
    st.mediationText = fresh.mediationText;
    st.mediationEvaluated = fresh.mediationEvaluated;
    st.practiceHistory = fresh.practiceHistory;
    st.plan = fresh.plan;
  }

  function persist() {
    try {
      localStorage.setItem(
        ABITUR_STORAGE_KEY,
        JSON.stringify({
          completed: st.completed,
          answers: st.answers,
          graded: st.graded,
          mediationText: st.mediationText,
          mediationEvaluated: st.mediationEvaluated,
          practiceHistory: st.practiceHistory.slice(0, 30),
          plan: st.plan,
        })
      );
    } catch {
      // ignore storage quota
    }
  }

  async function ensureLoaded() {
    if (tasksData) return tasksData;
    const res = await fetch(`./abitur-tasks.json?v=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    tasksData = await res.json();
    return tasksData;
  }

  function stopListeningPlayback() {
    audioAbortToken++;
    st.isPlaying = false;
    st.playingSegmentIdx = -1;
    stopAllAudio();
    if (preReadTimer) {
      clearInterval(preReadTimer);
      preReadTimer = null;
      st.preReadRemaining = 0;
    }
  }

  async function startListeningRun(task) {
    const used = st.playsUsed[task.id] || 0;
    const maxPlays = task.maxPlays || 2;
    if (st.examStrict && used >= maxPlays) {
      showToast('Abitur-Prüfungsmodus: Beide Durchläufe (2/2) wurden bereits abgespielt.');
      return;
    }
    stopListeningPlayback();
    const token = ++audioAbortToken;
    st.playsUsed[task.id] = used + 1;
    st.isPlaying = true;
    st.playingSegmentIdx = 0;
    render();

    const settings = getSettings();
    const runNum = st.playsUsed[task.id];
    showToast(
      `Abitur-Hörtext: Durchlauf ${runNum}/${maxPlays} gestartet (${settings.speechLang || 'en-GB'})`
    );

    for (let i = 0; i < task.audioSegments.length; i++) {
      if (token !== audioAbortToken) return;
      st.playingSegmentIdx = i;
      updateAudioProgressDom(task);
      const res = await routeTTS(task.audioSegments[i], settings);
      updateRouterStatus(res.badge, res.stage, res.trace);
      if (token !== audioAbortToken) return;
      await new Promise((r) => setTimeout(r, 450));
    }

    if (token === audioAbortToken) {
      st.isPlaying = false;
      st.playingSegmentIdx = -1;
      render();
      showToast(
        runNum < maxPlays
          ? `Durchlauf ${runNum}/${maxPlays} beendet — kurz Antworten prüfen, dann 2. Durchlauf starten.`
          : `Beide Abitur-Durchläufe (${runNum}/${maxPlays}) abgeschlossen.`
      );
    }
  }

  function updateAudioProgressDom(task) {
    const el = document.getElementById('abi-playing-status');
    if (el) {
      el.textContent = `Läuft: Abschnitt ${st.playingSegmentIdx + 1} von ${task.audioSegments.length}`;
    }
    const bar = document.getElementById('abi-audio-bar-fill');
    if (bar) {
      const pct = Math.round(((st.playingSegmentIdx + 1) / task.audioSegments.length) * 100);
      bar.style.width = `${pct}%`;
    }
  }

  function startPreReadTimer(seconds) {
    stopListeningPlayback();
    st.preReadRemaining = seconds;
    render();
    preReadTimer = setInterval(() => {
      st.preReadRemaining--;
      const el = document.getElementById('abi-preread-badge');
      if (el) el.textContent = `Einlesezeit: ${st.preReadRemaining}s`;
      if (st.preReadRemaining <= 0) {
        clearInterval(preReadTimer);
        preReadTimer = null;
        render();
        showToast('Einlesezeit beendet — starte jetzt Durchlauf 1/2!');
      }
    }, 1000);
  }

  function gradeQuestionSet(taskId, questions) {
    let earned = 0;
    let max = 0;
    const details = {};

    for (const q of questions) {
      max += q.points;
      const ans = st.answers[q.id];
      if (q.type === 'mc') {
        const isCorrect = Number(ans) === q.correctIndex;
        const pts = isCorrect ? q.points : 0;
        earned += pts;
        details[q.id] = {
          pts,
          max: q.points,
          ok: isCorrect,
          feedback: isCorrect ? '✓ Richtig!' : `✗ Richtig wäre: ${q.options[q.correctIndex]}`,
        };
      } else {
        const txt = String(ans || '').toLowerCase();
        const matched = (q.keywords || []).filter((kw) => txt.includes(kw.toLowerCase()));
        const needed = q.minKeywords || 2;
        const ratio = Math.min(1, matched.length / needed);
        const pts = Math.round(q.points * ratio);
        earned += pts;
        details[q.id] = {
          pts,
          max: q.points,
          ok: pts >= Math.ceil(q.points * 0.6),
          feedback:
            matched.length > 0
              ? `Erkannte Schlüsselbegriffe (${matched.length}/${needed}): ${matched.join(', ')}`
              : 'Keine der erwarteten Schlüsselbegriffe erkannt — vergleiche mit der Musterlösung.',
        };
      }
    }

    const np = calcNotenpunkte(earned, max);
    st.graded[taskId] = { earned, max, np, details };
    st.completed[taskId] = {
      np,
      earned,
      max,
      summary: `${earned}/${max} BE · ${np} NP`,
      completedDate: getTodayIso(),
      updatedAt: Date.now(),
    };
    persist();
    render();
    showToast(`Im Katalog gespeichert: ${earned}/${max} BE (${np} Notenpunkte)`);
  }

  function evaluateMediation(task) {
    const text = (st.mediationText[task.id] || '').trim();
    const lower = text.toLowerCase();
    const wc = countWords(text);

    // Adaptiver Grammatik-Tracker (non-blocking, darf die Bewertung nie stören).
    if (text && typeof onMediationText === 'function') {
      try {
        void onMediationText(text, task.id);
      } catch {
        /* Grammatik-Tracking ist optional und wird still verworfen. */
      }
    }
    const items = task.checklist.map((item) => {
      const hit = item.keywords.some((kw) => lower.includes(kw.toLowerCase()));
      return { label: item.label, hit };
    });
    const hits = items.filter((x) => x.hit).length;
    const wcOk = wc >= 140 && wc <= 270;

    // Abitur-Sprachcheck: Konnektoren, Absätze & typische Denglisch-/False-Friend-Fallen
    const linkersList = [
      'however',
      'moreover',
      'furthermore',
      'in addition',
      'consequently',
      'therefore',
      'nevertheless',
      'although',
      'whereas',
      'while',
      'despite',
      'on the other hand',
      'meanwhile',
      'instead',
      'above all',
      'as a result',
    ];
    const usedLinkers = linkersList.filter((l) => lower.includes(l));
    const paragraphs = text ? text.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length : 0;
    const falseFriendTraps = [
      { re: /\bhandy\b/i, tip: '„handy“ heißt praktisch — für Mobiltelefon besser „smartphone / mobile phone“.' },
      { re: /\bbecome\b.*\b(ticket|help|money|job|grade|offer)\b/i, tip: 'Achtung: „become“ = werden (nicht bekommen → „get / receive“).' },
      { re: /\beventually\b/i, tip: 'Prüfe „eventually“ (= schließlich/letztlich, nicht „eventuell“ → „possibly / perhaps“).' },
      { re: /\bactual(ly)?\b/i, tip: 'Prüfe „actually“ (= eigentlich/tatsächlich, nicht „aktuell“ → „currently“).' },
    ];
    const warnings = falseFriendTraps.filter((t) => t.re.test(text)).map((t) => t.tip);

    const earned = hits * 2 + (wcOk ? 2 : wc >= 80 ? 1 : 0) + (usedLinkers.length >= 2 ? 1 : 0);
    const max = task.checklist.length * 2 + 3;
    const np = calcNotenpunkte(earned, max);
    st.mediationEvaluated[task.id] = {
      items,
      hits,
      total: task.checklist.length,
      wc,
      wcOk,
      usedLinkers,
      paragraphs,
      warnings,
      earned,
      max,
      np,
    };
    st.completed[task.id] = {
      np,
      earned,
      max,
      summary: `${hits}/${task.checklist.length} Aspekte · ${usedLinkers.length} Konnektoren · ${np} NP`,
      completedDate: getTodayIso(),
      updatedAt: Date.now(),
    };
    persist();
    render();
    showToast(`Mediation im Katalog gespeichert: ${hits}/${task.checklist.length} Aspekte · ${np} NP`);
  }

  function renderPlanManagerHtml(data) {
    const vStats = getVocabStats ? getVocabStats() : null;
    const daysLeft = daysUntil(st.plan.targetDate);
    const remainingUpper = vStats ? vStats.remainingB2C1 : 800;
    const remainingAll = vStats ? vStats.remainingAll : 2000;
    const reviewedToday = vStats ? vStats.reviewedToday : 0;
    const dailyTargetCurrent = vStats ? vStats.dailyLimit : 10;
    const triagedToday = vStats ? vStats.triagedToday : 0;

    // Empfohlenes Tagespensum: bei "Vollgas (Reinbuttern)" echte 25-50 Vokabeln/Tag, damit in 13. Klasse Ruhe ist!
    const minFloor = st.plan.intensity === 'intensive' ? 25 : st.plan.intensity === 'balanced' ? 15 : 10;
    const mult = st.plan.intensity === 'intensive' ? 1.85 : st.plan.intensity === 'balanced' ? 1.15 : 0.75;
    const baseDailyNeeded = Math.max(
      minFloor,
      Math.ceil((remainingUpper / Math.max(20, daysLeft * 0.6)) * mult)
    );
    const recVocabPerDay = Math.min(50, Math.max(minFloor, Math.round(baseDailyNeeded / 5) * 5));
    const recTriagePerDay = st.plan.intensity === 'intensive' ? 30 : st.plan.intensity === 'balanced' ? 15 : 10;

    const allTasks = [...data.listening, ...data.reading, ...data.mediation];
    const doneTotal = allTasks.filter((t) => Boolean(st.completed[t.id])).length;
    const today = getTodayIso();
    const abiDoneToday = Object.values(st.completed).some((c) => c?.completedDate === today);

    const vocabMissionDone = reviewedToday >= dailyTargetCurrent;
    const triageMissionDone = triagedToday >= 5;
    const daysToFinishUpper = Math.max(1, Math.ceil(remainingUpper / Math.max(1, recVocabPerDay)));

    return `
      <div class="card panel abi-planner-card">
        <div class="abi-planner-top">
          <div>
            <div class="btn-row" style="margin-bottom:0.35rem;">
              <span class="badge-level C1">Abitur-Lernplan (12. → 13. Klasse)</span>
              <span class="abi-topic-pill">Noch ${daysLeft} Tage bis Ziel</span>
              <span class="abi-topic-pill">Katalog: ${doneTotal}/${allTasks.length} bearbeitet</span>
            </div>
            <h2 style="margin:0;font-size:1.18rem;">Gezielt auf das Abitur vorbereiten</h2>
            <p class="muted" style="margin:0.2rem 0 0;">
              Offen auf Abitur-Niveau (B2/C1): <strong>${remainingUpper} Vokabeln</strong> (Gesamt offen: ${remainingAll}).
              Mit <strong>${recVocabPerDay} Vokabeln/Tag</strong> erreichst du dein B2/C1-Ziel in ca. <strong>${daysToFinishUpper} Tagen</strong>.
            </p>
          </div>
          <div class="abi-planner-controls">
            <label class="abi-inline-field">
              <span>Ziel (z. B. Start 13. Kl.)</span>
              <input type="date" id="abi-plan-date" value="${escapeHtml(st.plan.targetDate)}" />
            </label>
            <label class="abi-inline-field">
              <span>Tempo</span>
              <select id="abi-plan-intensity" class="select-sm">
                <option value="intensive" ${st.plan.intensity === 'intensive' ? 'selected' : ''}>Intensiv</option>
                <option value="balanced" ${st.plan.intensity === 'balanced' ? 'selected' : ''}>Solide</option>
                <option value="relaxed" ${st.plan.intensity === 'relaxed' ? 'selected' : ''}>Entspannt</option>
              </select>
            </label>
            <button type="button" class="btn btn-primary btn-sm" id="abi-apply-plan-btn">
              ${recVocabPerDay}/Tag (B2/C1) aktivieren
            </button>
          </div>
        </div>

        <div class="abi-daily-missions">
          <div class="abi-mission-pill ${vocabMissionDone ? 'done' : ''}">
            ${vocabMissionDone ? '✓ ' : ''}<strong>Vokabel-Pensum heute:</strong> ${reviewedToday} / ${dailyTargetCurrent} geübt
          </div>
          <div class="abi-mission-pill ${triageMissionDone ? 'done' : ''}">
            ${triageMissionDone ? '✓ ' : ''}<strong>Schnell-Sortierung:</strong> ${triagedToday} / ${recTriagePerDay} heute sortiert
          </div>
          <div class="abi-mission-pill ${abiDoneToday ? 'done' : ''}">
            ${abiDoneToday ? '✓ ' : ''}<strong>Abitur-Aufgabe heute:</strong> ${
              abiDoneToday ? 'Erledigt' : '1 Aufgabe im Katalog bearbeiten'
            }
          </div>
        </div>
      </div>
    `;
  }

  function renderCatalogHtml(list, activeIdx, modeLabel) {
    const doneInMode = list.filter((t) => Boolean(st.completed[t.id])).length;
    return `
      <div class="card panel abi-catalog-card">
        <div class="abi-catalog-head">
          <div>
            <strong style="font-size:0.94rem;">${escapeHtml(modeLabel)}-Katalog (${doneInMode} / ${
              list.length
            } bearbeitet)</strong>
            <small class="muted" style="display:block;">Wähle einen Text aus — bereits bearbeitete Aufgaben mit Feedback sind grün markiert.</small>
          </div>
        </div>
        <div class="abi-catalog-grid">
          ${list
            .map((t, i) => {
              const done = st.completed[t.id];
              const isActive = i === activeIdx;
              return `
                <button
                  type="button"
                  class="abi-cat-card ${done ? 'completed' : ''} ${isActive ? 'active' : ''}"
                  data-cat-idx="${i}"
                >
                  <div class="abi-cat-top">
                    <span class="abi-cat-status ${done ? 'done' : ''}">
                      ${done ? `✓ Bearbeitet · ${done.np} NP` : 'Offen'}
                    </span>
                    <span class="abi-cat-num">#${i + 1}</span>
                  </div>
                  <strong class="abi-cat-title">${escapeHtml(t.title)}</strong>
                  <small class="abi-cat-topic">${escapeHtml(t.topic)}</small>
                  ${
                    done
                      ? `<div class="abi-cat-feedback">Feedback: ${escapeHtml(done.summary)}</div>`
                      : `<div class="abi-cat-feedback muted">${escapeHtml(t.durationHint || t.wordTarget || t.level)}</div>`
                  }
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderQuestionsHtml(taskId, questions) {
    const grading = st.graded[taskId];
    return questions
      .map((q) => {
        const val = st.answers[q.id];
        const res = grading?.details?.[q.id];
        return `
          <div class="abi-question ${res ? (res.ok ? 'is-ok' : 'is-wrong') : ''}">
            <div class="abi-q-head">
              <strong>${escapeHtml(q.prompt)}</strong>
              <span class="abi-pts-pill">${
                q.operator ? `${escapeHtml(q.operator)} · ` : ''
              }${q.points} BE</span>
            </div>
            ${
              q.type === 'mc'
                ? `<div class="abi-mc-options">
                     ${q.options
                       .map(
                         (opt, idx) => `
                           <label class="abi-mc-opt ${
                             grading && idx === q.correctIndex
                               ? 'correct-opt'
                               : grading && Number(val) === idx && idx !== q.correctIndex
                                 ? 'wrong-opt'
                                 : ''
                           }">
                             <input type="radio" name="q-${escapeHtml(q.id)}" value="${idx}" data-qid="${escapeHtml(
                           q.id
                         )}" ${String(val) === String(idx) ? 'checked' : ''} />
                             <span>${escapeHtml(opt)}</span>
                           </label>
                         `
                       )
                       .join('')}
                   </div>`
                : `<textarea
                     class="abi-short-input"
                     rows="3"
                     data-qid="${escapeHtml(q.id)}"
                     placeholder="Deine Antwort auf Englisch (Stichpunkte oder ganze Sätze)..."
                   >${escapeHtml(val || '')}</textarea>`
            }
            ${
              res
                ? `<div class="abi-feedback">
                     <div><strong>${res.pts}/${res.max} BE</strong> — ${escapeHtml(res.feedback)}</div>
                     ${
                       q.explanation
                         ? `<p class="muted" style="margin:0.25rem 0 0;">Begründung: ${escapeHtml(q.explanation)}</p>`
                         : ''
                     }
                     ${
                       q.modelAnswer
                         ? `<p class="muted" style="margin:0.25rem 0 0;"><strong>Musterlösung:</strong> ${escapeHtml(
                             q.modelAnswer
                           )}</p>`
                         : ''
                     }
                   </div>`
                : ''
            }
          </div>
        `;
      })
      .join('');
  }

  function wirePlannerAndCatalog(container, modeKey, data) {
    container.querySelector('#abi-plan-date')?.addEventListener('change', (e) => {
      st.plan.targetDate = e.target.value || getDefaultTargetDate();
      persist();
      render();
    });
    container.querySelector('#abi-plan-intensity')?.addEventListener('change', (e) => {
      st.plan.intensity = e.target.value;
      persist();
      render();
    });
    container.querySelector('#abi-apply-plan-btn')?.addEventListener('click', () => {
      const vStats = getVocabStats ? getVocabStats() : null;
      const daysLeft = daysUntil(st.plan.targetDate);
      const remainingUpper = vStats ? vStats.remainingB2C1 : 800;
      const minFloor = st.plan.intensity === 'intensive' ? 25 : st.plan.intensity === 'balanced' ? 15 : 10;
      const mult = st.plan.intensity === 'intensive' ? 1.85 : st.plan.intensity === 'balanced' ? 1.15 : 0.75;
      const baseDailyNeeded = Math.max(
        minFloor,
        Math.ceil((remainingUpper / Math.max(20, daysLeft * 0.6)) * mult)
      );
      const recVocabPerDay = Math.min(50, Math.max(minFloor, Math.round(baseDailyNeeded / 5) * 5));
      if (applyStudyPlan) {
        applyStudyPlan({ dailyLimit: recVocabPerDay, levels: ['B2', 'C1'] });
      }
      render();
    });

    container.querySelectorAll('[data-cat-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopListeningPlayback();
        st.selectedIndex[modeKey] = Number(btn.dataset.catIdx) || 0;
        render();
      });
    });
  }

  function renderListening(container, data) {
    const list = data.listening;
    const idx = st.selectedIndex.listening % list.length;
    const task = list[idx];
    const used = st.playsUsed[task.id] || 0;
    const maxPlays = task.maxPlays || 2;
    const locked = st.examStrict && used >= maxPlays;
    const grading = st.graded[task.id];

    container.innerHTML = `
      ${renderPlanManagerHtml(data)}
      ${renderCatalogHtml(list, idx, 'Listening Comprehension')}
      <div class="card panel abi-sheet">
        <div class="abi-sheet-top">
          <div>
            <span class="badge-level C1">${escapeHtml(task.level)}</span>
            <span class="abi-topic-pill">${escapeHtml(task.topic)}</span>
            ${
              st.completed[task.id]
                ? `<span class="abi-cat-status done" style="margin-left:0.35rem;">Bearbeitet · ${st.completed[task.id].np} NP</span>`
                : ''
            }
            <h2 class="abi-title">${escapeHtml(task.title)}</h2>
            <p class="muted">${escapeHtml(task.instructions)}</p>
          </div>
          <div class="abi-switcher">
            <label class="abi-strict-toggle" title="Im Prüfungsmodus sind exakt 2 Durchläufe wie im Abitur erlaubt">
              <input type="checkbox" id="abi-strict-chk" ${st.examStrict ? 'checked' : ''} />
              <span>Abitur-Modus (max. 2× hören)</span>
            </label>
          </div>
        </div>

        <div class="abi-audio-console">
          <div class="abi-audio-top">
            <div>
              <strong id="abi-playing-status">${
                st.isPlaying
                  ? `Läuft: Abschnitt ${st.playingSegmentIdx + 1} von ${task.audioSegments.length}`
                  : locked
                    ? 'Beide Abitur-Durchläufe abgeschlossen (2/2)'
                    : `Bereit für Durchlauf ${used + 1} von ${maxPlays} (${escapeHtml(task.durationHint)})`
              }</strong>
              <div class="abi-play-dots">
                <span class="play-dot ${used >= 1 ? 'used' : ''}">1. Durchlauf ${used >= 1 ? '✓' : ''}</span>
                <span class="play-dot ${used >= 2 ? 'used' : ''}">2. Durchlauf ${used >= 2 ? '✓' : ''}</span>
                ${
                  st.preReadRemaining > 0
                    ? `<span class="play-dot active-timer" id="abi-preread-badge">Einlesezeit: ${st.preReadRemaining}s</span>`
                    : ''
                }
              </div>
            </div>
            <div class="btn-row">
              ${
                used === 0 && !st.isPlaying && st.preReadRemaining === 0
                  ? `<button type="button" class="btn btn-secondary btn-sm" id="abi-preread-btn">${task.preReadSeconds}s Einlesezeit</button>`
                  : ''
              }
              ${
                st.isPlaying
                  ? `<button type="button" class="btn btn-danger-soft btn-sm" id="abi-stop-audio-btn">Stoppen</button>`
                  : `<button type="button" class="btn btn-primary btn-sm" id="abi-play-btn" ${
                      locked ? 'disabled' : ''
                    }>${used === 0 ? '▶ 1. Durchlauf starten' : `▶ ${used + 1}. Durchlauf starten`}</button>`
              }
              <button type="button" class="btn btn-secondary btn-sm" id="abi-reset-plays-btn">↺ Neu starten</button>
            </div>
          </div>
          <div class="progress-track mt-8">
            <div class="progress-fill" id="abi-audio-bar-fill" style="width:${
              st.isPlaying
                ? Math.round(((st.playingSegmentIdx + 1) / task.audioSegments.length) * 100)
                : used > 0
                  ? 100
                  : 0
            }%"></div>
          </div>
        </div>

        <div class="abi-questions-wrap">
          ${renderQuestionsHtml(task.id, task.questions)}
        </div>

        <div class="abi-footer-bar">
          <div class="btn-row">
            <button type="button" class="btn btn-dark" id="abi-grade-btn">✓ Abgeben &amp; bewerten (0–15 NP)</button>
            <button type="button" class="btn btn-secondary btn-sm" id="abi-toggle-transcript-btn">
              ${st.showTranscript[task.id] ? 'Transkript verbergen' : 'Transkript anzeigen'}
            </button>
          </div>
          ${
            grading
              ? `<div class="abi-score-badge">Ergebnis: <strong>${grading.earned} / ${grading.max} BE</strong> · <strong>${grading.np} Notenpunkte</strong></div>`
              : ''
          }
        </div>

        ${
          st.showTranscript[task.id]
            ? `<div class="abi-transcript-box">
                 <h3>Englisches Hörtext-Transkript · Unterstrichene B2/C1-Wörter anklickbar</h3>
                 ${renderGlossaryPopupHtml(st.activeGlossaryWord)}
                 ${task.audioSegments
                   .map((s) => `<p>${formatGlossaryText(s, getVocabLookup ? getVocabLookup() : null)}</p>`)
                   .join('')}
               </div>`
            : ''
        }
      </div>
    `;

    wirePlannerAndCatalog(container, 'listening', data);
    bindGlossaryEvents(container);
    container.querySelector('#abi-strict-chk')?.addEventListener('change', (e) => {
      st.examStrict = e.target.checked;
      render();
    });
    container.querySelector('#abi-preread-btn')?.addEventListener('click', () => {
      startPreReadTimer(task.preReadSeconds || 90);
    });
    container.querySelector('#abi-play-btn')?.addEventListener('click', () => startListeningRun(task));
    container.querySelector('#abi-stop-audio-btn')?.addEventListener('click', () => {
      stopListeningPlayback();
      render();
    });
    container.querySelector('#abi-reset-plays-btn')?.addEventListener('click', () => {
      stopListeningPlayback();
      st.playsUsed[task.id] = 0;
      delete st.graded[task.id];
      delete st.completed[task.id];
      for (const q of task.questions) delete st.answers[q.id];
      persist();
      render();
      showToast('↺ Hörverstehen-Aufgabe zurückgesetzt');
    });
    container.querySelector('#abi-toggle-transcript-btn')?.addEventListener('click', () => {
      st.showTranscript[task.id] = !st.showTranscript[task.id];
      render();
    });
    container.querySelector('#abi-grade-btn')?.addEventListener('click', () => {
      gradeQuestionSet(task.id, task.questions);
    });
    bindAnswerInputs(container);
  }

  function renderReading(container, data) {
    const list = data.reading;
    const idx = st.selectedIndex.reading % list.length;
    const task = list[idx];
    const grading = st.graded[task.id];
    const vocabLookup = getVocabLookup ? getVocabLookup() : null;
    const gloss = st.activeGlossaryWord;

    container.innerHTML = `
      ${renderPlanManagerHtml(data)}
      ${renderCatalogHtml(list, idx, 'Reading Comprehension')}
      <div class="card panel abi-sheet">
        <div class="abi-sheet-top">
          <div>
            <span class="badge-level C1">${escapeHtml(task.level)}</span>
            <span class="abi-topic-pill">${escapeHtml(task.topic)}</span>
            ${
              st.completed[task.id]
                ? `<span class="abi-cat-status done" style="margin-left:0.35rem;">Bearbeitet · ${st.completed[task.id].np} NP</span>`
                : ''
            }
            <h2 class="abi-title">${escapeHtml(task.title)}</h2>
            <p class="muted">${escapeHtml(task.source)}</p>
          </div>
          <div class="abi-switcher">
            <button type="button" class="btn btn-secondary btn-sm" id="abi-read-aloud-btn"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg> Artikel vorlesen (EN)</button>
          </div>
        </div>

        <div class="abi-split-grid">
          <article class="abi-article-box" aria-label="Abitur-Lesetext mit Zeilennummern">
            <div class="abi-article-label">Abitur-Textvorlage · Unterstrichene B2/C1-Wörter anklickbar</div>
            ${renderGlossaryPopupHtml(gloss)}
            ${renderLineNumberedParagraphs(task.paragraphs, vocabLookup)}
          </article>

          <div class="abi-tasks-col">
            ${renderQuestionsHtml(task.id, task.tasks)}
            <div class="abi-footer-bar">
              <button type="button" class="btn btn-dark" id="abi-grade-btn">✓ Aufgaben auswerten (0–15 NP)</button>
              <button type="button" class="btn btn-secondary btn-sm" id="abi-reset-read-btn">↺ Zurücksetzen</button>
            </div>
            ${
              grading
                ? `<div class="abi-score-badge mt-8">Ergebnis: <strong>${grading.earned} / ${grading.max} BE</strong> · <strong>${grading.np} Notenpunkte</strong></div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    wirePlannerAndCatalog(container, 'reading', data);
    bindGlossaryEvents(container);
    container.querySelector('#abi-read-aloud-btn')?.addEventListener('click', async () => {
      const settings = getSettings();
      showToast(`Lese Absatz 1 auf Englisch vor (${settings.speechLang || 'en-GB'})…`);
      const res = await routeTTS(task.paragraphs[0], settings);
      updateRouterStatus(res.badge, res.stage, res.trace);
    });
    container.querySelector('#abi-grade-btn')?.addEventListener('click', () => {
      gradeQuestionSet(task.id, task.tasks);
    });
    container.querySelector('#abi-reset-read-btn')?.addEventListener('click', () => {
      delete st.graded[task.id];
      delete st.completed[task.id];
      for (const q of task.tasks) delete st.answers[q.id];
      persist();
      render();
    });
    bindAnswerInputs(container);
  }

  function renderMediation(container, data) {
    const list = data.mediation;
    const idx = st.selectedIndex.mediation % list.length;
    const task = list[idx];
    const draft = st.mediationText[task.id] || '';
    const wc = countWords(draft);
    const evalRes = st.mediationEvaluated[task.id];

    container.innerHTML = `
      ${renderPlanManagerHtml(data)}
      ${renderCatalogHtml(list, idx, 'Mediation (Sprachmittlung DE → EN)')}
      <div class="card panel abi-sheet">
        <div class="abi-sheet-top">
          <div>
            <span class="badge-level B2">${escapeHtml(task.level)}</span>
            <span class="abi-topic-pill">${escapeHtml(task.topic)}</span>
            ${
              st.completed[task.id]
                ? `<span class="abi-cat-status done" style="margin-left:0.35rem;">Bearbeitet · ${st.completed[task.id].np} NP</span>`
                : ''
            }
            <h2 class="abi-title">${escapeHtml(task.title)}</h2>
            <p class="muted"><strong>Situation:</strong> ${escapeHtml(task.situation)}</p>
            <p class="abi-task-callout"><strong>Aufgabenstellung (Mediation):</strong> ${escapeHtml(task.taskPrompt)}</p>
          </div>
        </div>

        <div class="abi-split-grid">
          <article class="abi-article-box">
            <div class="abi-article-label">Deutscher Ausgangstext (sinngemäß ins Englische mitteln)</div>
            <h3 style="margin:0 0 0.65rem;font-size:1.05rem;">${escapeHtml(task.germanSourceTitle)}</h3>
            ${task.germanSource
              .split('\n\n')
              .map((p) => `<p style="margin:0 0 0.8rem;line-height:1.62;font-size:0.9rem;">${escapeHtml(p)}</p>`)
              .join('')}

            <div class="abi-phrases-box">
              <p class="box-label">Hilfreiche Redemittel (Useful Mediation Phrases)</p>
              <ul>
                ${task.usefulPhrases.map((ph) => `<li>${escapeHtml(ph)}</li>`).join('')}
              </ul>
            </div>
          </article>

          <div class="abi-tasks-col">
            <div class="abi-editor-head">
              <strong>Dein englischer Mediation-Text</strong>
              <span class="abi-wc-pill" id="abi-wc-pill">Wörter: ${wc} (Ziel: ${escapeHtml(task.wordTarget)})</span>
            </div>
            <textarea
              id="abi-mediation-input"
              class="abi-mediation-textarea"
              rows="13"
              placeholder="Write your English mediation response here (do not translate literally — focus on the addressee and key points)..."
            >${escapeHtml(draft)}</textarea>

            <div class="abi-footer-bar mt-8">
              <button type="button" class="btn btn-dark" id="abi-eval-med-btn">✓ Inhaltspunkte prüfen (0–15 NP)</button>
              <button type="button" class="btn btn-secondary btn-sm" id="abi-toggle-model-btn">
                ${st.showModelAnswer[task.id] ? 'Musterlösung verbergen' : 'Musterlösung anzeigen'}
              </button>
            </div>

            ${
              evalRes
                ? `<div class="abi-med-eval">
                     <div class="abi-score-badge">
                       Checkliste: <strong>${evalRes.hits}/${evalRes.total} Aspekte</strong> · Wörter: <strong>${evalRes.wc}</strong> · Richtwert: <strong>${evalRes.np} Notenpunkte</strong>
                     </div>
                     <div class="abi-lang-check" style="margin-top:0.55rem;padding:0.55rem 0.72rem;border-radius:12px;background:var(--surface-soft);border:1px solid var(--border);font-size:0.8rem;">
                       <strong>Abitur-Sprachcheck:</strong>
                       Konnektoren erkannt: <strong>${(evalRes.usedLinkers || []).length}</strong>${
                         (evalRes.usedLinkers || []).length
                           ? ` (${escapeHtml(evalRes.usedLinkers.join(', '))})`
                           : ' — Tipp: Nutze Linking Words wie however, moreover, whereas'
                       } · Absätze: <strong>${evalRes.paragraphs || 1}</strong>${
                         (evalRes.warnings || []).length
                           ? `<div style="margin-top:0.35rem;color:var(--amber);font-weight:700;">Hinweis: ${evalRes.warnings
                               .map((w) => escapeHtml(w))
                               .join(' · ')}</div>`
                           : ''
                       }
                     </div>
                     <ul class="abi-checklist">
                       ${evalRes.items
                         .map(
                           (it) =>
                             `<li class="${it.hit ? 'hit' : 'miss'}">${it.hit ? '✓' : '○'} ${escapeHtml(it.label)}</li>`
                         )
                         .join('')}
                     </ul>
                   </div>`
                : ''
            }

            ${
              st.showModelAnswer[task.id]
                ? `<div class="abi-transcript-box mt-8">
                     <h3>Musterlösung (Model Mediation)</h3>
                     ${task.modelAnswer
                       .split('\n\n')
                       .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
                       .join('')}
                   </div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    wirePlannerAndCatalog(container, 'mediation', data);
    container.querySelector('#abi-mediation-input')?.addEventListener('input', (e) => {
      st.mediationText[task.id] = e.target.value;
      persist();
      const pill = document.getElementById('abi-wc-pill');
      if (pill) {
        pill.textContent = `Wörter: ${countWords(e.target.value)} (Ziel: ${task.wordTarget})`;
      }
    });
    container.querySelector('#abi-eval-med-btn')?.addEventListener('click', () => evaluateMediation(task));
    container.querySelector('#abi-toggle-model-btn')?.addEventListener('click', () => {
      st.showModelAnswer[task.id] = !st.showModelAnswer[task.id];
      render();
    });
  }

  function bindGlossaryEvents(container) {
    container.querySelectorAll('.abi-vocab-word').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lookup = getVocabLookup ? getVocabLookup() : null;
        if (!lookup) return;
        for (const w of lookup.values()) {
          if (w.id === btn.dataset.vid) {
            st.activeGlossaryWord = w;
            render();
            return;
          }
        }
      });
    });
    container.querySelector('#abi-gloss-close')?.addEventListener('click', () => {
      st.activeGlossaryWord = null;
      render();
    });
    container.querySelector('#abi-gloss-speak')?.addEventListener('click', async () => {
      if (!st.activeGlossaryWord) return;
      const res = await routeTTS(st.activeGlossaryWord.word, getSettings());
      updateRouterStatus(res.badge, res.stage, res.trace);
    });
    container.querySelector('#abi-gloss-queue')?.addEventListener('click', () => {
      if (st.activeGlossaryWord && queueVocabWord) {
        queueVocabWord(st.activeGlossaryWord);
      }
    });
    hydrateCrossTranslations(container, { settings: getSettings() });
  }

  function bindAnswerInputs(container) {
    container.querySelectorAll('input[type="radio"][data-qid]').forEach((el) => {
      el.addEventListener('change', () => {
        st.answers[el.dataset.qid] = Number(el.value);
        persist();
      });
    });
    container.querySelectorAll('textarea[data-qid]').forEach((el) => {
      el.addEventListener('input', () => {
        st.answers[el.dataset.qid] = el.value;
        persist();
      });
    });
  }

  async function ensureCatalogLoaded() {
    if (typeof getPackCatalog === 'function') {
      const custom = getPackCatalog();
      if (Array.isArray(custom) && custom.length) {
        packCatalog = custom;
        catalogLoaded = true;
        return packCatalog;
      }
    }
    if (catalogLoaded) return packCatalog;
    catalogLoaded = true;
    try {
      const loaded = await loadPackCatalog();
      if (Array.isArray(loaded) && loaded.length) packCatalog = loaded;
    } catch {
      packCatalog = [...DEFAULT_PACK_CATALOG];
    }
    return packCatalog;
  }

  function resolveActiveLanguagesList() {
    if (typeof getActiveLanguages === 'function') {
      const list = getActiveLanguages();
      if (Array.isArray(list) && list.length) return list;
    }
    return ['en', 'fr'];
  }

  function resolveCustomLanguagesList() {
    return typeof getCustomLanguages === 'function' ? getCustomLanguages() || [] : [];
  }

  function ensurePraxisTask(langCode, mode) {
    const pool = selectPracticeVocabPool(
      typeof getAllVocab === 'function' ? getAllVocab() : [],
      typeof getProgress === 'function' ? getProgress() : {},
      langCode,
      6
    );
    if (st.praxis.task && st.praxis.task.langCode === langCode && st.praxis.task.mode === mode) {
      return st.praxis.task;
    }
    st.praxis.task = buildLocalPracticeTask({
      mode,
      langCode,
      vocabPool: pool,
      customLanguages: resolveCustomLanguagesList(),
    });
    st.praxis.draft = '';
    st.praxis.evaluation = null;
    st.praxis.showModel = false;
    return st.praxis.task;
  }

  async function generateAiPraxisTask(langCode, mode) {
    const customLanguages = resolveCustomLanguagesList();
    const meta = getLanguageMeta(langCode, { customLanguages });
    const pool = selectPracticeVocabPool(
      typeof getAllVocab === 'function' ? getAllVocab() : [],
      typeof getProgress === 'function' ? getProgress() : {},
      langCode,
      6
    );
    const localFallback = () => buildLocalPracticeTask({ mode, langCode, vocabPool: pool, customLanguages });

    st.praxis.loading = true;
    st.praxis.evaluation = null;
    st.praxis.showModel = false;
    render();

    const vocabSummary = pool
      .slice(0, 5)
      .map((w) => `${w.word}${w.reading ? ` [${w.reading}]` : ''} (${w.translation || ''})`)
      .join('; ');
    const modeDesc =
      mode === 'translation'
        ? '3 praxisnahe deutsche Sätze zum Übersetzen in die Zielsprache (prompts: [{index, german, hintWord, model}])'
        : mode === 'dialogue'
          ? 'einen authentischen Mini-Dialog-Eröffnungssatz in der Zielsprache (partnerLine + partnerLineHint auf Deutsch), auf den der Lernende in 2–4 Sätzen antwortet'
          : 'einen kurzen, konkreten Schreib-Impuls (3–5 Sätze in der Zielsprache) zu einer Alltagssituation';

    const sysPrompt = `Role: Sprach-Praxis-Autor für ${meta.nameDe} (${meta.nativeName}, Code ${meta.code}).
Erstelle eine kompakte, motivierende Praxisaufgabe (${modeDesc}), die aktiv diese eigenen FSRS-Vokabeln einbindet: ${vocabSummary}.
Antworte ausschließlich mit validem JSON:
{
  "title": string,
  "situation": string (auf Deutsch, 1-2 Sätze),
  "instructions": string (auf Deutsch, 1 Satz),
  "partnerLine": string (nur bei dialogue in ${meta.nameDe}, sonst ""),
  "partnerLineHint": string (deutsche Übersetzung von partnerLine, sonst ""),
  "prompts": [{"index": number, "german": string, "hintWord": string, "model": string}],
  "modelAnswer": string (natürliche Musterlösung in ${meta.nameDe})
}`;

    try {
      const res = await routeStructuredJson(
        sysPrompt,
        `Modus: ${mode}\nZielsprache: ${meta.nameDe}\nVokabeln: ${vocabSummary}`,
        getSettings?.(),
        localFallback
      );
      updateRouterStatus?.(`Sprach-Praxis (${meta.shortBadge})`, res.tier, res.logs);
      const raw = res.data;
      const base = localFallback();
      st.praxis.task = {
        ...base,
        title: String(raw?.title || base.title).trim(),
        situation: String(raw?.situation || base.situation).trim(),
        instructions: String(raw?.instructions || base.instructions).trim(),
        partnerLine: mode === 'dialogue' ? String(raw?.partnerLine || base.partnerLine).trim() : '',
        partnerLineHint: mode === 'dialogue' ? String(raw?.partnerLineHint || base.partnerLineHint || '').trim() : '',
        prompts:
          mode === 'translation' && Array.isArray(raw?.prompts) && raw.prompts.length
            ? raw.prompts.slice(0, 4).map((p, i) => ({
                index: i + 1,
                german: String(p?.german || '').trim(),
                hintWord: String(p?.hintWord || base.targetWords[i]?.word || '').trim(),
                model: String(p?.model || '').trim(),
              })).filter((p) => p.german)
            : base.prompts,
        modelAnswer: String(raw?.modelAnswer || base.modelAnswer).trim(),
        source: res.tier === 3 ? 'local' : 'ai',
      };
      st.praxis.draft = '';
      showToast?.(`Neue ${meta.nameDe}-Praxisaufgabe bereit`);
    } catch {
      st.praxis.task = localFallback();
      showToast?.(`Offline-Praxisaufgabe aus deinen ${meta.nameDe}-Vokabeln erstellt`);
    } finally {
      st.praxis.loading = false;
      render();
    }
  }

  async function evaluateActivePraxis() {
    const task = st.praxis.task;
    if (!task) return;
    const text = String(st.praxis.draft || '').trim();
    if (text.length < 4) {
      showToast?.('Bitte schreibe zuerst eine Antwort ins Textfeld.');
      return;
    }

    st.praxis.evaluating = true;
    render();

    const localRes = evaluatePracticeResponseLocally({
      task,
      userText: text,
      langCode: task.langCode,
    });

    const sysPrompt = `Role: Konstruktiver Sprach-Coach für ${task.languageName} (${task.langCode}).
Bewerte die Antwort des Lernenden auf die Aufgabe „${task.title}“ (${task.situation}).
Zielvokabeln: ${(task.targetWords || []).map((t) => t.word).join(', ')}.
Gib präzises, ermutigendes Feedback auf Deutsch, liste konkrete Sprach-/Grammatik-Hinweise auf und schlage eine natürliche verbesserte Version in ${task.languageName} vor.
Antworte ausschließlich als JSON: {"np": number (0-15), "feedback": string, "grammarErrors": string[], "improvedVersion": string}.`;

    try {
      const res = await routeStructuredJson(
        sysPrompt,
        `Aufgabe: ${task.instructions}\nAntwort des Lernenden:\n${text}`,
        getSettings?.(),
        () => localRes
      );
      updateRouterStatus?.(`Praxis-Auswertung (${task.langCode.toUpperCase()})`, res.tier, res.logs);
      const ai = res.data || {};
      const parsedNp = Number(ai.np);
      const finalEval = {
        ...localRes,
        np: Number.isFinite(parsedNp) ? Math.max(0, Math.min(15, Math.round(parsedNp))) : localRes.np,
        feedback: String(ai.feedback || localRes.feedback).trim(),
        grammarErrors: Array.isArray(ai.grammarErrors)
          ? Array.from(new Set([...localRes.grammarErrors, ...ai.grammarErrors.map((e) => String(e || '').trim()).filter(Boolean)]))
          : localRes.grammarErrors,
        improvedVersion: String(ai.improvedVersion || localRes.improvedVersion).trim(),
        source: res.tier === 3 ? 'local' : 'ai',
      };
      st.praxis.evaluation = finalEval;
      st.practiceHistory.unshift({
        id: task.id,
        langCode: task.langCode,
        mode: task.mode,
        title: task.title,
        np: finalEval.np,
        usedCount: finalEval.usedWords.length,
        totalTargets: (task.targetWords || []).length,
        completedDate: getTodayIso(),
        updatedAt: Date.now(),
      });
      st.practiceHistory = st.practiceHistory.slice(0, 30);
      persist();
      showToast?.(`Praxis bewertet: ${finalEval.np} NP (${finalEval.usedWords.length}/${(task.targetWords || []).length} Zielwörter)`);
    } catch {
      st.praxis.evaluation = localRes;
    } finally {
      st.praxis.evaluating = false;
      render();
    }
  }

  function syncViewAbiturChrome({ showPraxis, activePraxisMeta, abiturSupported }) {
    const viewEl = document.getElementById('view-abitur');
    if (!viewEl) return;
    const h1 = viewEl.querySelector('.panel-header h1');
    const sub = viewEl.querySelector('.panel-header .muted');
    const seg = viewEl.querySelector('.panel-header .status-segment');
    const oralStage = document.getElementById('oral-exam-stage');
    const upgradeStage = document.getElementById('word-upgrade-stage');

    if (showPraxis) {
      if (h1) h1.textContent = `Sprach-Praxis · ${activePraxisMeta.nameDe}`;
      if (sub) {
        sub.textContent =
          'Dynamisches Schreib-, Übersetzungs- & Mini-Dialog-Training direkt aus deinen eigenen FSRS-Vokabeln';
      }
      if (seg) seg.classList.add('hidden');
      if (oralStage) oralStage.classList.toggle('hidden', !abiturSupported);
      if (upgradeStage) upgradeStage.classList.toggle('hidden', !abiturSupported);
    } else {
      if (h1) h1.textContent = 'Abitur-Prüfungstraining (B2/C1)';
      if (sub) {
        sub.textContent =
          'Zentralabitur-getreues Hörverstehen (2 Durchläufe), Leseverstehen mit Zeilennummern & Sprachmittlung (DE → EN)';
      }
      if (seg) seg.classList.remove('hidden');
      if (oralStage) oralStage.classList.remove('hidden');
      if (upgradeStage) upgradeStage.classList.remove('hidden');
    }
  }

  function renderDynamicPraxis(container, { nonAbiturLangs, abiturSupported }) {
    const customLanguages = resolveCustomLanguagesList();
    const availableLangs = nonAbiturLangs.length ? nonAbiturLangs : resolveActiveLanguagesList();
    if (!st.praxis.lang || !availableLangs.includes(st.praxis.lang)) {
      st.praxis.lang = availableLangs[0] || 'es';
    }
    const langCode = st.praxis.lang;
    const meta = getLanguageMeta(langCode, { customLanguages });
    const task = ensurePraxisTask(langCode, st.praxis.mode);
    const evalRes = st.praxis.evaluation;
    const usedSet = new Set((evalRes?.usedWords || []).map((w) => w.toLowerCase()));
    const completedForLang = st.practiceHistory.filter((h) => h.langCode === langCode);
    const dirAttr = meta.dir === 'rtl' ? 'rtl' : 'ltr';

    syncViewAbiturChrome({ showPraxis: true, activePraxisMeta: meta, abiturSupported });

    container.innerHTML = `
      <div class="card panel abi-praxis-shell">
        <div class="abi-praxis-toolbar">
          <div class="abi-praxis-modes" role="tablist" aria-label="Praxis-Modus">
            ${PRAXIS_MODES.map(
              (m) => `
              <button
                type="button"
                class="abi-praxis-mode-btn ${st.praxis.mode === m.id ? 'is-active' : ''}"
                data-praxis-mode="${escapeHtml(m.id)}"
                role="tab"
                aria-selected="${st.praxis.mode === m.id ? 'true' : 'false'}"
              >${escapeHtml(m.label)}</button>`
            ).join('')}
          </div>
          <div class="abi-praxis-actions">
            ${
              availableLangs.length > 1
                ? `<select id="abi-praxis-lang-select" class="select-sm" aria-label="Zielsprache für Praxis">
                     ${availableLangs
                       .map((code) => {
                         const m = getLanguageMeta(code, { customLanguages });
                         return `<option value="${escapeHtml(code)}" ${code === langCode ? 'selected' : ''}>${escapeHtml(
                           m.nameDe
                         )} (${escapeHtml(m.shortBadge)})</option>`;
                       })
                       .join('')}
                   </select>`
                : ''
            }
            <button type="button" class="btn btn-primary btn-sm" id="abi-praxis-gen-btn" ${
              st.praxis.loading ? 'disabled' : ''
            }>${st.praxis.loading ? 'Erstelle Aufgabe…' : 'Neue KI-Aufgabe'}</button>
            <button type="button" class="btn btn-secondary btn-sm" id="abi-praxis-workshop-btn" title="Starter-Deck generieren oder Liste prüfen">
              Starter-Deck
            </button>
            ${
              abiturSupported
                ? `<button type="button" class="btn btn-secondary btn-sm" id="abi-praxis-back-btn">Zurück zum Abitur</button>`
                : ''
            }
          </div>
        </div>

        <div class="abi-praxis-meta">
          <span>${escapeHtml(meta.nameDe)} (${escapeHtml(meta.nativeName)})</span>
          <span>·</span>
          <span>${completedForLang.length} Praxis-Runden absolviert</span>
          <span>·</span>
          <span>Quelle: ${task.source === 'ai' ? 'KI-generiert' : 'Offline aus FSRS-Karten'}</span>
        </div>

        <div class="abi-praxis-target-wrap">
          <div class="abi-praxis-section-label">Aktive FSRS-Zielwörter (anklicken zum Anhören)</div>
          <div class="abi-praxis-words">
            ${(task.targetWords || [])
              .map(
                (tw, idx) => `
              <button
                type="button"
                class="abi-praxis-word-btn ${usedSet.has(String(tw.word || '').toLowerCase()) ? 'is-used' : ''}"
                data-praxis-speak-idx="${idx}"
                dir="${dirAttr}"
              >
                <span class="abi-praxis-word-main">${escapeHtml(tw.word)}</span>
                ${tw.reading ? `<span class="abi-praxis-word-reading">${escapeHtml(tw.reading)}</span>` : ''}
                ${tw.translation ? `<span class="abi-praxis-word-de">${escapeHtml(tw.translation)}</span>` : ''}
              </button>`
              )
              .join('')}
          </div>
        </div>

        <article class="abi-praxis-brief">
          <h2 class="abi-praxis-title">${escapeHtml(task.title)}</h2>
          <p class="abi-praxis-situation">${escapeHtml(task.situation)}</p>
          <p class="abi-praxis-instruction">${escapeHtml(task.instructions)}</p>

          ${
            task.mode === 'dialogue' && task.partnerLine
              ? `<div class="abi-praxis-dialogue-box">
                   <div class="abi-praxis-dialogue-head">
                     <span class="abi-praxis-section-label">Gesprächsimpuls</span>
                     <button type="button" class="btn btn-secondary btn-sm" id="abi-praxis-speak-partner">Anhören</button>
                   </div>
                   <p class="abi-praxis-partner-line" dir="${dirAttr}">${escapeHtml(task.partnerLine)}</p>
                   ${
                     task.partnerLineHint
                       ? `<p class="abi-praxis-partner-hint">${escapeHtml(task.partnerLineHint)}</p>`
                       : ''
                   }
                 </div>`
              : ''
          }

          ${
            task.mode === 'translation' && Array.isArray(task.prompts) && task.prompts.length
              ? `<ol class="abi-praxis-prompts">
                   ${task.prompts
                     .map(
                       (p) => `<li><strong>${escapeHtml(p.german)}</strong>${
                         p.hintWord ? ` <span class="abi-praxis-hint">(${escapeHtml(p.hintWord)})</span>` : ''
                       }</li>`
                     )
                     .join('')}
                 </ol>`
              : ''
          }
        </article>

        <div class="abi-praxis-editor">
          <div class="abi-editor-head">
            <label for="abi-praxis-textarea"><strong>Deine Antwort (${escapeHtml(meta.nameDe)})</strong></label>
            <span class="abi-praxis-counter" id="abi-praxis-counter">${countWords(st.praxis.draft)} Wörter</span>
          </div>
          <textarea
            id="abi-praxis-textarea"
            class="abi-mediation-textarea"
            rows="6"
            dir="${dirAttr}"
            placeholder="Schreibe hier deine Antwort auf ${escapeHtml(meta.nameDe)}…"
          >${escapeHtml(st.praxis.draft)}</textarea>

          <div class="abi-footer-bar mt-8">
            <button type="button" class="btn btn-dark" id="abi-praxis-eval-btn" ${
              st.praxis.evaluating ? 'disabled' : ''
            }>${st.praxis.evaluating ? 'Bewerte…' : 'Antwort auswerten (0–15 NP)'}</button>
            <button type="button" class="btn btn-secondary btn-sm" id="abi-praxis-model-btn">
              ${st.praxis.showModel ? 'Musterlösung verbergen' : 'Musterlösung anzeigen'}
            </button>
          </div>
        </div>

        ${
          evalRes
            ? `<div class="abi-praxis-eval">
                 <div class="abi-score-badge">
                   Ergebnis: <strong>${evalRes.np} Notenpunkte</strong> · Zielwörter: <strong>${evalRes.usedWords.length}/${
                     (task.targetWords || []).length
                   }</strong>
                 </div>
                 <p class="abi-praxis-feedback-text">${escapeHtml(evalRes.feedback)}</p>
                 ${
                   evalRes.grammarErrors?.length
                     ? `<ul class="abi-praxis-errors">${evalRes.grammarErrors
                         .map((e) => `<li>${escapeHtml(e)}</li>`)
                         .join('')}</ul>`
                     : ''
                 }
                 ${
                   evalRes.improvedVersion
                     ? `<div class="abi-praxis-improved">
                          <span class="abi-praxis-section-label">Stil-Vorschlag (${escapeHtml(meta.nameDe)})</span>
                          <p dir="${dirAttr}">${escapeHtml(evalRes.improvedVersion)}</p>
                        </div>`
                     : ''
                 }
               </div>`
            : ''
        }

        ${
          st.praxis.showModel && task.modelAnswer
            ? `<div class="abi-transcript-box mt-8">
                 <h3>Musterlösung (${escapeHtml(meta.nameDe)})</h3>
                 <p dir="${dirAttr}">${escapeHtml(task.modelAnswer).replace(/\n/g, '<br />')}</p>
               </div>`
            : ''
        }
      </div>
    `;

    container.querySelectorAll('[data-praxis-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.praxisMode;
        if (!nextMode || nextMode === st.praxis.mode) return;
        st.praxis.mode = nextMode;
        st.praxis.task = null;
        render();
      });
    });

    container.querySelector('#abi-praxis-lang-select')?.addEventListener('change', (e) => {
      st.praxis.lang = e.target.value;
      st.praxis.task = null;
      render();
    });

    container.querySelector('#abi-praxis-gen-btn')?.addEventListener('click', () => {
      void generateAiPraxisTask(langCode, st.praxis.mode);
    });

    container.querySelector('#abi-praxis-workshop-btn')?.addEventListener('click', () => {
      if (typeof onOpenDeckWorkshop === 'function') {
        onOpenDeckWorkshop(langCode, { mode: 'generate' });
      }
    });

    container.querySelector('#abi-praxis-back-btn')?.addEventListener('click', () => {
      st.praxis.forcePraxis = false;
      render();
    });

    container.querySelectorAll('[data-praxis-speak-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.praxisSpeakIdx);
        const tw = task.targetWords?.[idx];
        if (!tw?.word) return;
        const res = await routeTTS(tw.word, { ...(getSettings?.() || {}), lang: langCode });
        updateRouterStatus?.(res.badge, res.stage, res.trace);
      });
    });

    container.querySelector('#abi-praxis-speak-partner')?.addEventListener('click', async () => {
      if (!task.partnerLine) return;
      const res = await routeTTS(task.partnerLine, { ...(getSettings?.() || {}), lang: langCode });
      updateRouterStatus?.(res.badge, res.stage, res.trace);
    });

    container.querySelector('#abi-praxis-textarea')?.addEventListener('input', (e) => {
      st.praxis.draft = e.target.value;
      const counter = document.getElementById('abi-praxis-counter');
      if (counter) counter.textContent = `${countWords(e.target.value)} Wörter`;
    });

    container.querySelector('#abi-praxis-eval-btn')?.addEventListener('click', () => {
      void evaluateActivePraxis();
    });

    container.querySelector('#abi-praxis-model-btn')?.addEventListener('click', () => {
      st.praxis.showModel = !st.praxis.showModel;
      render();
    });
  }

  async function render() {
    const root = document.getElementById('abitur-stage');
    if (!root) return;

    const catalog = await ensureCatalogLoaded();
    const activeLangs = resolveActiveLanguagesList();
    const abiturSupported = hasAbiturCapabilityForLanguages(activeLangs, catalog);
    const nonAbiturLangs = getNonAbiturActiveLanguages(activeLangs, catalog);

    if (!abiturSupported || (st.praxis.forcePraxis && nonAbiturLangs.length > 0)) {
      renderDynamicPraxis(root, { nonAbiturLangs, abiturSupported });
      return;
    }

    syncViewAbiturChrome({
      showPraxis: false,
      activePraxisMeta: getLanguageMeta('en'),
      abiturSupported: true,
    });

    document.querySelectorAll('[data-abi-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.abiMode === st.mode);
    });

    try {
      const data = await ensureLoaded();
      if (st.mode === 'listening') renderListening(root, data);
      else if (st.mode === 'reading') renderReading(root, data);
      else renderMediation(root, data);

      // Falls zusätzlich eine Nicht-Abitur-Sprache aktiv ist, ruhiger Umschalter zur Sprach-Praxis
      if (nonAbiturLangs.length > 0) {
        const customLanguages = resolveCustomLanguagesList();
        const names = nonAbiturLangs.map((c) => getLanguageMeta(c, { customLanguages }).nameDe).join(', ');
        const banner = document.createElement('div');
        banner.className = 'abi-praxis-switch-bar';
        const copy = document.createElement('span');
        copy.textContent = `Zusätzliche Lernsprache aktiv (${names}) — direkt mit deinen FSRS-Karten üben:`;
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'btn btn-secondary btn-sm';
        openBtn.textContent = 'Sprach-Praxis öffnen';
        openBtn.addEventListener('click', () => {
          st.praxis.forcePraxis = true;
          st.praxis.lang = nonAbiturLangs[0];
          st.praxis.task = null;
          render();
        });
        banner.appendChild(copy);
        banner.appendChild(openBtn);
        root.prepend(banner);
      }
    } catch (err) {
      root.innerHTML = `<div class="card state-card"><h2>Fehler beim Laden von abitur-tasks.json</h2><p class="muted">${escapeHtml(
        err.message
      )}</p></div>`;
    }
  }

  function wireModeTabs() {
    document.querySelectorAll('[data-abi-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopListeningPlayback();
        st.praxis.forcePraxis = false;
        st.mode = btn.dataset.abiMode;
        render();
      });
    });
  }

  return {
    init: wireModeTabs,
    render,
    stop: stopListeningPlayback,
    reloadFromStorage,
  };
}

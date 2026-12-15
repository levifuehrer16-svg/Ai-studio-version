/**
 * deck-workshop.js — Deck-Werkstatt (Starter-Deck-Generator, Listen-Prüfer & Modell-Router UI)
 *
 * Reines Vanilla-JS ES-Modul (Etappe 1):
 *  - Wohnt direkt unter Einstellungen -> Lernen & SRS -> Aktive Lernsprachen
 *  - 100 % offline-sicher: lokale Listen-Vorprüfung & Direkt-Import funktionieren auch ohne Server
 *  - Verbindet sich optional mit /api/decks/providers, /api/decks/recommend, /api/decks/generate, /api/decks/validate-repair
 *  - Rendert alle Vorschauen strikt über sichere DOM-Textknoten (null rohes innerHTML für Nutzdaten)
 */

import { normalizeLangCode } from '../languages/registry.js';
import { parseDeckImport, normalizeWordKey, normalizeImportedLevel, normalizeImportedPos } from './deck-importer.js';
import { createDeckHistoryEntry } from './deck-sources.js';
import { partitionFolderOptionsForSelect } from '../folder-tree.js';

const LOCAL_AUDIT_MAX_BYTES = 2_500_000;

/**
 * Lightweight browser-side pre-audit for JSON, NDJSON, CSV/TSV, dash-pairs, and bare word lists.
 * Keeps the Deck-Werkstatt 100 % usable offline without a running server.
 */
export function auditRawListOffline(rawText, options = {}) {
  const {
    language = 'en',
    defaultLevel = 'B1',
    folderId = '',
    existingVocab = [],
  } = options;

  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  const baseLang = normalizeLangCode(language, 'en');

  if (!text) {
    return {
      ok: true,
      detectedFormat: 'empty',
      totalRows: 0,
      readyCards: [],
      incompleteWords: [],
      duplicates: [],
      invalidCount: 0,
    };
  }

  if (text.length > LOCAL_AUDIT_MAX_BYTES) {
    return {
      ok: false,
      error: `Eingabe ist zu groß (max. ${Math.round(LOCAL_AUDIT_MAX_BYTES / 1000)} KB).`,
      detectedFormat: 'oversized',
      totalRows: 0,
      readyCards: [],
      incompleteWords: [],
      duplicates: [],
      invalidCount: 0,
    };
  }

  const existingKeys = new Set();
  for (const item of Array.isArray(existingVocab) ? existingVocab : []) {
    if (!item?.word) continue;
    const l = normalizeLangCode(item.language || 'en', 'en');
    existingKeys.add(`${l}::${normalizeWordKey(item.word)}`);
  }

  // Try JSON / NDJSON first
  if (text.startsWith('[') || text.startsWith('{')) {
    let items = null;
    let fmt = 'json';
    try {
      const parsed = JSON.parse(text);
      items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.cards)
          ? parsed.cards
          : Array.isArray(parsed?.vocab)
            ? parsed.vocab
            : Array.isArray(parsed?.items)
              ? parsed.items
              : null;
    } catch {
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length > 0 && lines.every((l) => l.startsWith('{'))) {
        try {
          items = lines.map((l) => JSON.parse(l));
          fmt = 'ndjson';
        } catch {
          items = null;
        }
      }
    }

    if (items) {
      const now = Date.now();
      const seen = new Set();
      const readyCards = [];
      const incompleteWords = [];
      const duplicates = [];
      let invalidCount = 0;

      for (let i = 0; i < items.length; i++) {
        const entry = typeof items[i] === 'string' ? { word: items[i] } : items[i];
        const word = String(entry?.word || entry?.term || entry?.headword || '')
          .replace(/\s+/g, ' ')
          .trim();
        const translation = String(entry?.translation || entry?.definition || entry?.deutsch || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!word) {
          invalidCount++;
          continue;
        }
        const cardLang = normalizeLangCode(entry?.language || baseLang, baseLang);
        const key = `${cardLang}::${normalizeWordKey(word)}`;
        if (existingKeys.has(key) || seen.has(key)) {
          duplicates.push({ word, translation, language: cardLang, reason: existingKeys.has(key) ? 'existing' : 'in_file' });
          continue;
        }
        seen.add(key);

        if (!translation) {
          incompleteWords.push(word);
          continue;
        }
        const card = {
          id: `wrk-${cardLang}-${now}-${i}`,
          language: cardLang,
          word,
          phonetic: String(entry?.phonetic || entry?.ipa || entry?.reading || '').trim(),
          pos: normalizeImportedPos(entry?.pos, 'Nomen'),
          level: normalizeImportedLevel(entry?.level || entry?.cefr, defaultLevel),
          translation,
          example: String(entry?.example || entry?.sentence || '').trim(),
          exampleTranslation: String(entry?.exampleTranslation || entry?.example_translation || '').trim(),
          mnemonic: String(entry?.mnemonic || entry?.note || '').trim(),
          synonyms: Array.isArray(entry?.synonyms) ? entry.synonyms.slice(0, 6) : [],
          imagePrompt: '',
          userAdded: true,
        };
        if (folderId) card.folderId = folderId;
        readyCards.push(card);
      }

      return {
        ok: true,
        detectedFormat: fmt,
        totalRows: items.length,
        readyCards,
        incompleteWords,
        duplicates,
        invalidCount,
      };
    }
  }

  // Try existing CSV/TSV/Quizlet parser
  const csvRes = parseDeckImport(text, {
    language: baseLang,
    defaultLevel,
    folderId,
    existingVocab,
  });

  if (csvRes.error) {
    return {
      ok: false,
      error: csvRes.error,
      detectedFormat: 'error',
      totalRows: 0,
      readyCards: [],
      incompleteWords: [],
      duplicates: [],
      invalidCount: 0,
    };
  }

  const incompleteWords = [];
  for (const row of csvRes.skippedRows || []) {
    if (row.reason === 'Übersetzung fehlt' && row.raw) {
      incompleteWords.push(row.raw.split('|')[0].trim());
    }
  }

  const isBareList = csvRes.newCards.length === 0 && incompleteWords.length > 0;
  return {
    ok: true,
    detectedFormat: isBareList ? 'bare_words' : csvRes.delimiterLabel,
    totalRows: csvRes.totalRows,
    readyCards: csvRes.newCards,
    incompleteWords,
    duplicates: csvRes.duplicates,
    invalidCount: Math.max(0, (csvRes.skippedRows?.length || 0) - incompleteWords.length),
  };
}

/**
 * Mounts the Deck-Werkstatt controller inside #settings-languages-section.
 */
export function createDeckWorkshopController({
  getAllVocab,
  getAllFolders,
  buildFolderOptions,
  getAvailableLanguages,
  getDefaultLang,
  onCommitCards,
  getHistory,
  onRecordHistory,
  onMarkHistoryCommitted,
  onDeleteHistoryEntry,
  openSettingsLearningSection,
  showToast,
}) {
  const root = document.getElementById('deck-workshop-card');
  if (!root) {
    return {
      openForLanguage: () => {},
      refreshLanguages: () => {},
      refreshProviders: async () => {},
      renderHistory: () => {},
    };
  }

  const modeGenerateBtn = document.getElementById('dw-mode-generate-btn');
  const modeValidateBtn = document.getElementById('dw-mode-validate-btn');
  const generatePane = document.getElementById('dw-pane-generate');
  const validatePane = document.getElementById('dw-pane-validate');

  const langSel = document.getElementById('dw-lang-select');
  const levelSel = document.getElementById('dw-level-select');
  const folderSel = document.getElementById('dw-folder-select');

  const countInput = document.getElementById('dw-count-input');
  const topicInput = document.getElementById('dw-topic-input');

  const rawTextarea = document.getElementById('dw-raw-textarea');
  const fileBtn = document.getElementById('dw-file-btn');
  const fileInput = document.getElementById('dw-file-input');
  const repairAiChk = document.getElementById('dw-repair-ai-chk');
  const enrichOptChk = document.getElementById('dw-enrich-opt-chk');

  const recommendBtn = document.getElementById('dw-recommend-btn');
  const routerStatusEl = document.getElementById('dw-router-status');
  const routerReasonEl = document.getElementById('dw-router-reason');
  const modelSelect = document.getElementById('dw-model-select');

  const runBtn = document.getElementById('dw-run-btn');
  const summaryEl = document.getElementById('dw-result-summary');
  const previewWrap = document.getElementById('dw-preview-wrap');
  const addLoopChk = document.getElementById('dw-add-loop-chk');
  const commitBtn = document.getElementById('dw-commit-btn');
  const downloadJsonBtn = document.getElementById('dw-download-json-btn');
  const historyListEl = document.getElementById('dw-history-list');
  const historyCountEl = document.getElementById('dw-history-count');

  let activeMode = 'generate';
  let serverOnline = false;
  let lastRecommendation = null;
  let userOverrodeModel = false;
  let currentCards = [];
  let currentRepairedSet = new Set();
  let currentDuplicates = [];
  let currentIncomplete = [];
  let activeHistoryId = '';
  let activeSourceLabelOverride = '';
  let activeSourceKindOverride = '';
  let isBusy = false;
  let recommendTimer = null;
  let lastLoadedFileName = '';

  const getSelectedLangMeta = () => {
    const code = normalizeLangCode(langSel?.value || getDefaultLang?.() || 'en', 'en');
    const allLangs = typeof getAvailableLanguages === 'function' ? getAvailableLanguages() : [];
    const found = allLangs.find((l) => l.code === code);
    return {
      code,
      name: found?.name || code.toUpperCase(),
    };
  };

  const populateLanguages = (preferredCode = '') => {
    if (!langSel) return;
    const prev = preferredCode || langSel.value || (typeof getDefaultLang === 'function' ? getDefaultLang() : 'en');
    const langs = typeof getAvailableLanguages === 'function' ? getAvailableLanguages() : [];
    langSel.replaceChildren();

    const list =
      langs.length > 0
        ? langs
        : [
            { code: 'en', name: 'Englisch' },
            { code: 'fr', name: 'Französisch' },
          ];

    for (const lang of list) {
      const opt = document.createElement('option');
      opt.value = lang.code;
      opt.textContent = `${lang.name} (${lang.code.toUpperCase()})`;
      langSel.appendChild(opt);
    }

    const normalized = normalizeLangCode(prev, list[0]?.code || 'en');
    if ([...langSel.options].some((o) => o.value === normalized)) {
      langSel.value = normalized;
    }
  };

  const populateFolders = () => {
    if (!folderSel || typeof getAllFolders !== 'function') return;
    const prev = folderSel.value;
    folderSel.replaceChildren();

    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = 'Automatisch (eigene Vokabeldatei)';
    folderSel.appendChild(defOpt);

    const { primary, oxfordSubtopics } = partitionFolderOptionsForSelect(getAllFolders() || []);
    for (const o of primary) {
      const opt = document.createElement('option');
      opt.value = o.id;
      opt.textContent = o.displayLabel || o.name || o.id;
      folderSel.appendChild(opt);
    }
    if (oxfordSubtopics.length > 0) {
      const grp = document.createElement('optgroup');
      grp.label = 'Oxford 5000 · Unterthemen (optional)';
      for (const o of oxfordSubtopics) {
        const opt = document.createElement('option');
        opt.value = o.id;
        opt.textContent = o.indentLabel || o.name || o.id;
        grp.appendChild(opt);
      }
      folderSel.appendChild(grp);
    }
    if (prev && [...folderSel.options].some((o) => o.value === prev)) {
      folderSel.value = prev;
    }
  };

  const setMode = (mode) => {
    activeMode = mode === 'validate_repair' ? 'validate_repair' : 'generate';
    modeGenerateBtn?.classList.toggle('active', activeMode === 'generate');
    modeValidateBtn?.classList.toggle('active', activeMode === 'validate_repair');
    modeGenerateBtn?.setAttribute('aria-selected', activeMode === 'generate' ? 'true' : 'false');
    modeValidateBtn?.setAttribute('aria-selected', activeMode === 'validate_repair' ? 'true' : 'false');
    generatePane?.classList.toggle('hidden', activeMode !== 'generate');
    validatePane?.classList.toggle('hidden', activeMode !== 'validate_repair');

    if (runBtn) {
      runBtn.textContent =
        activeMode === 'generate' ? 'Starter-Deck generieren' : 'Liste prüfen & korrigieren';
    }
    userOverrodeModel = false;
    scheduleRecommend(120);
  };

  const renderModelSelect = (rec) => {
    if (!modelSelect) return;
    const prevValue = userOverrodeModel ? modelSelect.value : '';
    modelSelect.replaceChildren();

    const models = Array.isArray(rec?.availableModels) ? rec.availableModels : [];
    if (models.length === 0) {
      const opt = document.createElement('option');
      opt.value = 'local::offline';
      opt.textContent = 'Offline-Modus (nur lokale Listenprüfung)';
      modelSelect.appendChild(opt);
      modelSelect.disabled = true;
      return;
    }

    modelSelect.disabled = false;
    let recommendedVal = '';

    for (const m of models) {
      const val = `${m.provider}::${m.id}`;
      const opt = document.createElement('option');
      opt.value = val;
      const badges = [];
      if (m.recommended) {
        badges.push('Empfohlen');
        recommendedVal = val;
      }
      if (m.tier === 'batch') badges.push('Schnell/Masse');
      if (m.provider !== 'gemini') badges.push(m.providerLabel);
      if (!m.available) badges.push('Key in Server-.env nötig');
      const suffix = badges.length > 0 ? ` · ${badges.join(' · ')}` : '';
      opt.textContent = `${m.providerLabel}: ${m.id}${suffix}`;
      opt.disabled = !m.available;
      modelSelect.appendChild(opt);
    }

    if (prevValue && [...modelSelect.options].some((o) => o.value === prevValue && !o.disabled)) {
      modelSelect.value = prevValue;
    } else if (recommendedVal && [...modelSelect.options].some((o) => o.value === recommendedVal && !o.disabled)) {
      modelSelect.value = recommendedVal;
    } else {
      const firstEnabled = [...modelSelect.options].find((o) => !o.disabled);
      if (firstEnabled) modelSelect.value = firstEnabled.value;
    }
  };

  const getSelectedProviderModel = () => {
    const val = String(modelSelect?.value || '');
    const sep = val.indexOf('::');
    if (sep <= 0) return { provider: 'gemini', model: '' };
    return {
      provider: val.slice(0, sep),
      model: val.slice(sep + 2),
    };
  };

  const estimateCurrentTaskPayload = () => {
    const lang = getSelectedLangMeta();
    if (activeMode === 'generate') {
      const count = Math.max(5, Math.min(60, Number(countInput?.value) || 25));
      return {
        mode: 'generate',
        language: lang.code,
        itemCount: count,
        enrichExamples: true,
        incompleteRatio: 1,
      };
    }

    const localAudit = auditRawListOffline(rawTextarea?.value || '', {
      language: lang.code,
      defaultLevel: levelSel?.value || 'B1',
      folderId: folderSel?.value || '',
      existingVocab: typeof getAllVocab === 'function' ? getAllVocab() : [],
    });

    const total = Math.max(1, localAudit.totalRows || 1);
    const incRatio = localAudit.totalRows > 0 ? localAudit.incompleteWords.length / total : 0;
    return {
      mode: 'validate_repair',
      language: lang.code,
      itemCount: total,
      enrichExamples: Boolean(enrichOptChk?.checked),
      incompleteRatio: incRatio,
      _localAudit: localAudit,
    };
  };

  const refreshRecommendation = async () => {
    const payload = estimateCurrentTaskPayload();
    const localAudit = payload._localAudit;
    delete payload._localAudit;

    if (activeMode === 'validate_repair' && localAudit && rawTextarea?.value.trim()) {
      renderOfflinePreAuditSummary(localAudit);
    }

    try {
      const res = await fetch('/api/decks/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      serverOnline = true;
      lastRecommendation = data;
      renderModelSelect(data);

      if (routerStatusEl) {
        const modeTag =
          data.executionMode === 'batch_recommended'
            ? `Großliste (~${data.estimatedBatches} Pakete)`
            : 'Sofort-Modus bereit';
        routerStatusEl.textContent = data.anyConfigured
          ? `Server aktiv · ${modeTag}`
          : 'Server aktiv · Nur Offline-Prüfung (kein KI-Key in .env)';
        routerStatusEl.dataset.state = data.anyConfigured ? 'ready' : 'warn';
      }
      if (routerReasonEl) {
        routerReasonEl.textContent = data.reason || '';
      }
    } catch {
      serverOnline = false;
      lastRecommendation = null;
      renderModelSelect(null);
      if (routerStatusEl) {
        routerStatusEl.textContent = 'Offline-Modus · Lokale Listenprüfung verfügbar';
        routerStatusEl.dataset.state = 'offline';
      }
      if (routerReasonEl) {
        routerReasonEl.textContent =
          'Kein Server erreichbar — du kannst CSV-, TSV- und JSON-Listen weiterhin lokal prüfen und importieren.';
      }
    }
  };

  const scheduleRecommend = (delayMs = 240) => {
    if (recommendTimer) clearTimeout(recommendTimer);
    recommendTimer = setTimeout(() => {
      recommendTimer = null;
      refreshRecommendation();
    }, delayMs);
  };

  const renderOfflinePreAuditSummary = (audit) => {
    if (!summaryEl) return;
    if (!audit.ok) {
      summaryEl.textContent = audit.error || 'Eingabe ungültig.';
      return;
    }
    if (audit.totalRows === 0) {
      summaryEl.textContent = 'Liste einfügen oder Datei wählen (CSV, TSV, JSON, NDJSON oder reine Wortliste).';
      return;
    }
    const parts = [
      `Format: ${audit.detectedFormat}`,
      `${audit.readyCards.length} direkt bereit`,
      `${audit.incompleteWords.length} ohne Übersetzung`,
      `${audit.duplicates.length} Duplikate`,
    ];
    summaryEl.textContent = parts.join(' · ');
  };

  const renderPreviewTable = (cards, { repairedSet = new Set(), duplicates = [], incomplete = [], warnings = [] } = {}) => {
    if (!previewWrap) return;
    previewWrap.replaceChildren();

    for (const w of warnings) {
      const note = document.createElement('p');
      note.className = 'dw-warning-note';
      note.textContent = w;
      previewWrap.appendChild(note);
    }

    if (cards.length === 0 && incomplete.length === 0 && duplicates.length === 0) {
      const p = document.createElement('p');
      p.className = 'list-import-empty';
      p.textContent =
        activeMode === 'generate'
          ? 'Noch kein Starter-Deck erzeugt. Wähle Sprache, Niveau und klicke auf „Starter-Deck generieren“.'
          : 'Füge eine Vokabelliste ein oder lade eine Datei (z. B. CSV, JSON, NDJSON oder reine Wortliste wie Oxford 5000).';
      previewWrap.appendChild(p);
    } else {
      const table = document.createElement('table');
      table.className = 'list-import-table';

      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (const label of ['Wort', 'Übersetzung', 'Niveau', 'Beispiel', 'Status']) {
        const th = document.createElement('th');
        th.textContent = label;
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      const maxRows = 45;
      let shown = 0;

      for (let i = 0; i < cards.length && shown < maxRows; i++, shown++) {
        const c = cards[i];
        const tr = document.createElement('tr');

        const tdWord = document.createElement('td');
        tdWord.className = 'list-import-word';
        tdWord.textContent = c.phonetic ? `${c.word} (${c.phonetic})` : c.word;

        const tdTrans = document.createElement('td');
        tdTrans.textContent = c.translation;

        const tdLvl = document.createElement('td');
        tdLvl.className = 'list-import-num';
        tdLvl.textContent = `${String(c.language || '').toUpperCase()} · ${c.level || 'B1'}`;

        const tdEx = document.createElement('td');
        tdEx.textContent = c.example ? c.example.slice(0, 72) : '—';

        const tdStatus = document.createElement('td');
        const wasRepaired = repairedSet.has(c.word);
        tdStatus.className = wasRepaired ? 'dw-status-repaired' : 'list-import-status-new';
        tdStatus.textContent = wasRepaired ? 'KI-repariert' : 'Bereit';

        tr.append(tdWord, tdTrans, tdLvl, tdEx, tdStatus);
        tbody.appendChild(tr);
      }

      for (let i = 0; i < incomplete.length && shown < maxRows; i++, shown++) {
        const inc = incomplete[i];
        const tr = document.createElement('tr');
        tr.className = 'list-import-row-dup';

        const tdWord = document.createElement('td');
        tdWord.className = 'list-import-word';
        tdWord.textContent = typeof inc === 'string' ? inc : inc.word || '—';

        const tdTrans = document.createElement('td');
        tdTrans.textContent = 'Übersetzung fehlt';

        const tdLvl = document.createElement('td');
        tdLvl.className = 'list-import-num';
        tdLvl.textContent = '—';

        const tdEx = document.createElement('td');
        tdEx.textContent = '—';

        const tdStatus = document.createElement('td');
        tdStatus.className = 'dw-status-warn';
        tdStatus.textContent = 'Offen';

        tr.append(tdWord, tdTrans, tdLvl, tdEx, tdStatus);
        tbody.appendChild(tr);
      }

      for (let i = 0; i < duplicates.length && shown < maxRows; i++, shown++) {
        const dup = duplicates[i];
        const tr = document.createElement('tr');
        tr.className = 'list-import-row-dup';

        const tdWord = document.createElement('td');
        tdWord.className = 'list-import-word';
        tdWord.textContent = dup.word || '—';

        const tdTrans = document.createElement('td');
        tdTrans.textContent = dup.translation || '—';

        const tdLvl = document.createElement('td');
        tdLvl.className = 'list-import-num';
        tdLvl.textContent = String(dup.language || '').toUpperCase();

        const tdEx = document.createElement('td');
        tdEx.textContent = '—';

        const tdStatus = document.createElement('td');
        tdStatus.className = 'list-import-status-dup';
        tdStatus.textContent = dup.reason === 'in_file' ? 'Doppelt in Datei' : 'Vorhanden';

        tr.append(tdWord, tdTrans, tdLvl, tdEx, tdStatus);
        tbody.appendChild(tr);
      }

      table.appendChild(tbody);
      previewWrap.appendChild(table);

      const totalEntries = cards.length + incomplete.length + duplicates.length;
      if (totalEntries > maxRows) {
        const more = document.createElement('p');
        more.className = 'list-import-more';
        more.textContent = `… sowie ${totalEntries - maxRows} weitere Einträge.`;
        previewWrap.appendChild(more);
      }
    }

    if (commitBtn) {
      commitBtn.disabled = cards.length === 0;
      commitBtn.textContent =
        cards.length > 0 ? `${cards.length} Karten übernehmen` : 'Karten übernehmen';
    }
    if (downloadJsonBtn) {
      downloadJsonBtn.disabled = cards.length === 0;
    }
  };

  const formatHistoryTimestamp = (iso) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const downloadCardsAsJson = (cards, langCode, filenameHint = '') => {
    if (!Array.isArray(cards) || cards.length === 0) return;
    const slug = String(filenameHint || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 28);
    const blob = new Blob(
      [JSON.stringify({ language: langCode, exportedAt: new Date().toISOString(), cards }, null, 2)],
      { type: 'application/json;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabeln-${slug || `deck-${langCode}`}-${cards.length}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast?.('Deck als JSON gespeichert');
  };

  const renderHistory = () => {
    if (!historyListEl) return;
    const list = typeof getHistory === 'function' ? getHistory() || [] : [];
    if (historyCountEl) {
      historyCountEl.textContent =
        list.length === 0
          ? 'Noch keine Einträge'
          : `${list.length} ${list.length === 1 ? 'Eintrag' : 'Einträge'} dauerhaft gespeichert`;
    }

    historyListEl.replaceChildren();
    if (list.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted dw-history-empty';
      empty.textContent =
        'Sobald du ein Starter-Deck generierst oder eine Liste prüfst, erscheint das Ergebnis dauerhaft hier — auch nach einem Neustart.';
      historyListEl.appendChild(empty);
      return;
    }

    for (const entry of list) {
      const row = document.createElement('div');
      row.className = `dw-history-row${entry.id === activeHistoryId ? ' is-selected' : ''}`;

      const info = document.createElement('div');
      info.className = 'dw-history-info';

      const title = document.createElement('strong');
      title.className = 'dw-history-title';
      title.textContent = entry.title || 'Generiertes Deck';

      const meta = document.createElement('div');
      meta.className = 'dw-history-meta mono-metric';
      const statusText = entry.status === 'committed' ? 'Übernommen' : 'Entwurf (noch nicht übernommen)';
      const kindText = entry.kind === 'validated' ? 'Listen-Prüfung' : 'KI-Starter-Deck';
      const modelText = entry.provider && entry.model ? `${entry.provider}/${entry.model}` : 'Lokal';
      const timeText = formatHistoryTimestamp(entry.createdAt);
      const parts = [
        statusText,
        kindText,
        `${entry.cardCount || entry.cards?.length || 0} Karten`,
        modelText,
      ];
      if (timeText) parts.push(timeText);
      meta.textContent = parts.join(' · ');

      info.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'dw-history-actions';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn btn-secondary btn-sm';
      openBtn.textContent = entry.status === 'committed' ? 'Ansehen' : 'Laden';
      openBtn.disabled = !Array.isArray(entry.cards) || entry.cards.length === 0;
      openBtn.addEventListener('click', () => {
        const existingVocab = typeof getAllVocab === 'function' ? getAllVocab() : [];
        const existingKeys = new Set(
          existingVocab.map(
            (v) => `${normalizeLangCode(v.language || 'en', 'en')}::${normalizeWordKey(v.word || '')}`
          )
        );
        const storedCards = Array.isArray(entry.cards) ? entry.cards : [];
        const freshCards = [];
        const alreadyPresent = [];
        for (const c of storedCards) {
          const k = `${normalizeLangCode(c.language || entry.language || 'en', 'en')}::${normalizeWordKey(c.word || '')}`;
          if (existingKeys.has(k)) {
            alreadyPresent.push({ word: c.word, translation: c.translation, language: c.language, reason: 'existing' });
          } else {
            freshCards.push(c);
          }
        }
        activeHistoryId = entry.id;
        activeSourceLabelOverride = entry.title || '';
        activeSourceKindOverride = entry.kind === 'validated' ? 'imported' : 'generated';
        currentCards = freshCards;
        currentRepairedSet = new Set(Array.isArray(entry.repairedWords) ? entry.repairedWords : []);
        currentDuplicates = alreadyPresent;
        currentIncomplete = [];

        if (summaryEl) {
          summaryEl.textContent =
            freshCards.length > 0
              ? `Verlauf geladen: „${entry.title}“ · ${freshCards.length} neue Karte(n) bereit (${alreadyPresent.length} bereits vorhanden)`
              : `Verlauf geladen: „${entry.title}“ · alle ${alreadyPresent.length} Karte(n) sind bereits in deinem Wortschatz`;
        }
        renderPreviewTable(freshCards, {
          repairedSet: currentRepairedSet,
          duplicates: alreadyPresent,
        });
        renderHistory();
        previewWrap?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });

      const jsonBtn = document.createElement('button');
      jsonBtn.type = 'button';
      jsonBtn.className = 'btn btn-secondary btn-sm';
      jsonBtn.textContent = 'JSON';
      jsonBtn.disabled = !Array.isArray(entry.cards) || entry.cards.length === 0;
      jsonBtn.addEventListener('click', () => {
        downloadCardsAsJson(entry.cards, entry.language || 'en', entry.title);
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-secondary btn-sm';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', `„${entry.title}“ aus Verlauf entfernen`);
      removeBtn.title = 'Nur aus diesem Verlauf entfernen (übernommene Vokabeln bleiben erhalten)';
      removeBtn.addEventListener('click', () => {
        if (activeHistoryId === entry.id) activeHistoryId = '';
        onDeleteHistoryEntry?.(entry.id);
        renderHistory();
      });

      actions.append(openBtn, jsonBtn, removeBtn);
      row.append(info, actions);
      historyListEl.appendChild(row);
    }
  };

  const setBusy = (flag, statusMsg = '') => {
    isBusy = flag;
    if (runBtn) runBtn.disabled = flag;
    if (recommendBtn) recommendBtn.disabled = flag;
    if (flag && summaryEl && statusMsg) {
      summaryEl.textContent = statusMsg;
    }
  };

  const handleRun = async () => {
    if (isBusy) return;
    const langMeta = getSelectedLangMeta();
    const level = levelSel?.value || 'B1';
    const folderId = folderSel?.value || '';
    const existingVocab = typeof getAllVocab === 'function' ? getAllVocab() : [];
    const existingWordsForLang = existingVocab
      .filter((v) => normalizeLangCode(v.language || 'en', 'en') === langMeta.code)
      .map((v) => v.word);

    const { provider, model } = getSelectedProviderModel();

    if (activeMode === 'generate') {
      if (!serverOnline) {
        showToast?.('Für KI-Starter-Decks wird der laufende Server benötigt (Offline-Modus aktiv).');
        return;
      }
      const count = Math.max(5, Math.min(60, Number(countInput?.value) || 25));
      const topic = String(topicInput?.value || '').trim() || 'Alltag & Kernwortschatz';

      setBusy(true, `Generiere ${count} Karten (${langMeta.name} · ${level}) via ${model || provider}…`);
      try {
        const res = await fetch('/api/decks/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: langMeta.code,
            languageName: langMeta.name,
            level,
            count,
            topic,
            folderId,
            provider,
            model,
            existingWords: existingWordsForLang.slice(0, 300),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Server-Fehler (${res.status})`);
        }
        currentCards = Array.isArray(data.cards) ? data.cards : [];
        currentRepairedSet = new Set();
        currentDuplicates = [];
        currentIncomplete = [];

        const historyTitle = `KI-Deck · ${langMeta.name} ${level}${topic ? ` (${topic.slice(0, 32)})` : ''}`;
        const historyEntry = createDeckHistoryEntry({
          kind: 'generated',
          title: historyTitle,
          language: langMeta.code,
          languageName: langMeta.name,
          level,
          topic,
          provider: data.provider || provider,
          model: data.model || model,
          cards: currentCards,
          duplicateCount: 0,
          status: 'draft',
        });
        activeHistoryId = historyEntry.id;
        activeSourceLabelOverride = historyTitle;
        activeSourceKindOverride = 'generated';
        onRecordHistory?.(historyEntry);
        renderHistory();

        if (summaryEl) {
          summaryEl.textContent = `${currentCards.length} Karten generiert · Modell: ${data.provider}/${data.model}`;
        }
        renderPreviewTable(currentCards, { warnings: data.warnings || [] });
        showToast?.(`${currentCards.length} Starter-Karten generiert & im Verlauf gesichert`);
      } catch (err) {
        if (summaryEl) summaryEl.textContent = `Fehler: ${err.message}`;
        showToast?.(`Generierung fehlgeschlagen: ${err.message}`);
      } finally {
        setBusy(false);
      }
      return;
    }

    // Mode: validate_repair
    const rawText = String(rawTextarea?.value || '').trim();
    if (!rawText) {
      showToast?.('Bitte zuerst eine Vokabelliste einfügen oder eine Datei laden.');
      return;
    }

    const wantAiRepair = Boolean(repairAiChk?.checked) && serverOnline;
    const enrichOptional = Boolean(enrichOptChk?.checked);

    // Pure offline / deterministic local check path
    if (!serverOnline || !wantAiRepair) {
      const localRes = auditRawListOffline(rawText, {
        language: langMeta.code,
        defaultLevel: level,
        folderId,
        existingVocab,
      });
      if (!localRes.ok) {
        if (summaryEl) summaryEl.textContent = localRes.error || 'Prüfung fehlgeschlagen.';
        return;
      }
      currentCards = localRes.readyCards;
      currentRepairedSet = new Set();
      currentDuplicates = localRes.duplicates;
      currentIncomplete = localRes.incompleteWords;
      if (currentCards.length > 0) {
        const localTitle = lastLoadedFileName
          ? `Geprüft · ${lastLoadedFileName}`
          : `Geprüfte Liste · ${langMeta.name} (${new Date().toLocaleDateString('de-DE')})`;
        const historyEntry = createDeckHistoryEntry({
          kind: 'validated',
          title: localTitle,
          language: langMeta.code,
          languageName: langMeta.name,
          level,
          provider: 'local',
          model: 'offline-pruefer',
          cards: currentCards,
          duplicateCount: currentDuplicates.length,
          status: 'draft',
        });
        activeHistoryId = historyEntry.id;
        activeSourceLabelOverride = localTitle;
        activeSourceKindOverride = 'imported';
        onRecordHistory?.(historyEntry);
        renderHistory();
      }
      renderOfflinePreAuditSummary(localRes);
      const warnings = [];
      if (localRes.incompleteWords.length > 0 && !serverOnline) {
        warnings.push(
          `${localRes.incompleteWords.length} Einträge ohne Übersetzung können ergänzt werden, sobald der Server verbunden ist.`
        );
      }
      renderPreviewTable(currentCards, {
        duplicates: currentDuplicates,
        incomplete: currentIncomplete,
        warnings,
      });
      return;
    }

    setBusy(true, `Prüfe & korrigiere Liste via ${model || provider}…`);
    try {
      const res = await fetch('/api/decks/validate-repair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText,
          language: langMeta.code,
          languageName: langMeta.name,
          level,
          folderId,
          repairWithAi: true,
          enrichMissingOptional: enrichOptional,
          provider,
          model,
          existingWords: existingWordsForLang.slice(0, 1500),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Server-Fehler (${res.status})`);
      }

      currentCards = Array.isArray(data.cards) ? data.cards : [];
      currentRepairedSet = new Set(Array.isArray(data.repairedWords) ? data.repairedWords : []);
      currentDuplicates = Array.isArray(data.duplicates) ? data.duplicates : [];
      currentIncomplete = Array.isArray(data.incompleteItems) ? data.incompleteItems : [];

      if (currentCards.length > 0) {
        const valTitle = lastLoadedFileName
          ? `Geprüft · ${lastLoadedFileName}`
          : `Geprüfte Liste · ${langMeta.name} (${new Date().toLocaleDateString('de-DE')})`;
        const historyEntry = createDeckHistoryEntry({
          kind: 'validated',
          title: valTitle,
          language: langMeta.code,
          languageName: langMeta.name,
          level,
          provider: data.provider || provider,
          model: data.model || model,
          cards: currentCards,
          repairedWords: Array.isArray(data.repairedWords) ? data.repairedWords : [],
          duplicateCount: currentDuplicates.length,
          status: 'draft',
        });
        activeHistoryId = historyEntry.id;
        activeSourceLabelOverride = valTitle;
        activeSourceKindOverride = 'imported';
        onRecordHistory?.(historyEntry);
        renderHistory();
      }

      if (summaryEl) {
        summaryEl.textContent = `${currentCards.length} bereit (${data.stats?.repairedCount || 0} KI-repariert) · ${currentDuplicates.length} Duplikate · ${data.provider}/${data.model}`;
      }
      renderPreviewTable(currentCards, {
        repairedSet: currentRepairedSet,
        duplicates: currentDuplicates,
        incomplete: currentIncomplete,
        warnings: data.warnings || [],
      });
      showToast?.(`Liste geprüft: ${currentCards.length} Karten bereit & im Verlauf gesichert`);
    } catch (err) {
      if (summaryEl) summaryEl.textContent = `Fehler: ${err.message}`;
      showToast?.(`Listen-Prüfung fehlgeschlagen: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  // Wire UI events
  modeGenerateBtn?.addEventListener('click', () => setMode('generate'));
  modeValidateBtn?.addEventListener('click', () => setMode('validate_repair'));

  modelSelect?.addEventListener('change', () => {
    userOverrodeModel = true;
  });

  recommendBtn?.addEventListener('click', () => {
    userOverrodeModel = false;
    refreshRecommendation();
  });

  for (const el of [langSel, levelSel, countInput, rawTextarea, enrichOptChk]) {
    el?.addEventListener('change', () => scheduleRecommend(200));
    if (el === rawTextarea || el === countInput) {
      el?.addEventListener('input', () => scheduleRecommend(350));
    }
  }

  fileBtn?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > LOCAL_AUDIT_MAX_BYTES) {
        showToast?.(`Datei zu groß (max. ${Math.round(LOCAL_AUDIT_MAX_BYTES / 1000)} KB)`);
        return;
      }
      const content = await file.text();
      lastLoadedFileName = String(file.name || '').trim();
      if (rawTextarea) rawTextarea.value = content;
      setMode('validate_repair');
      showToast?.(`Datei „${file.name}“ geladen`);
    } catch {
      showToast?.('Datei konnte nicht gelesen werden.');
    } finally {
      e.target.value = '';
    }
  });

  runBtn?.addEventListener('click', handleRun);

  commitBtn?.addEventListener('click', () => {
    if (currentCards.length === 0) return;
    if (typeof onCommitCards === 'function') {
      const langMeta = getSelectedLangMeta();
      const level = levelSel?.value || 'B1';
      const topic = String(topicInput?.value || '').trim();
      const isGen = activeSourceKindOverride ? activeSourceKindOverride === 'generated' : activeMode === 'generate';
      const sourceLabel =
        activeSourceLabelOverride ||
        (isGen
          ? `KI-Deck · ${langMeta.name} ${level}${topic ? ` (${topic.slice(0, 32)})` : ''}`
          : lastLoadedFileName
            ? `Geprüft · ${lastLoadedFileName}`
            : `Geprüfte Liste · ${langMeta.name} (${new Date().toLocaleDateString('de-DE')})`);
      const committedSourceId = onCommitCards(currentCards, {
        addToLoop: Boolean(addLoopChk?.checked),
        duplicateCount: currentDuplicates.length,
        sourceKind: isGen ? 'generated' : 'imported',
        sourceLabel,
        historyId: activeHistoryId,
      });
      if (activeHistoryId) {
        onMarkHistoryCommitted?.(activeHistoryId, committedSourceId || '');
      }
    }
    lastLoadedFileName = '';
    activeHistoryId = '';
    activeSourceLabelOverride = '';
    activeSourceKindOverride = '';
    currentCards = [];
    currentRepairedSet = new Set();
    currentDuplicates = [];
    currentIncomplete = [];
    if (rawTextarea && activeMode === 'validate_repair') rawTextarea.value = '';
    renderPreviewTable([]);
    renderHistory();
  });

  downloadJsonBtn?.addEventListener('click', () => {
    if (currentCards.length === 0) return;
    downloadCardsAsJson(currentCards, getSelectedLangMeta().code, activeSourceLabelOverride);
  });

  const openForLanguage = (langCode = '', options = {}) => {
    if (typeof openSettingsLearningSection === 'function') {
      openSettingsLearningSection();
    }
    populateLanguages(langCode);
    populateFolders();
    renderHistory();
    if (options.mode) {
      setMode(options.mode);
    } else {
      scheduleRecommend(50);
    }
    requestAnimationFrame(() => {
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  // Initial population
  populateLanguages();
  populateFolders();
  renderPreviewTable([]);
  renderHistory();
  scheduleRecommend(150);

  return {
    openForLanguage,
    refreshLanguages: () => {
      populateLanguages();
      populateFolders();
      renderHistory();
    },
    refreshProviders: refreshRecommendation,
    renderHistory,
  };
}

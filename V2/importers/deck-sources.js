/**
 * deck-sources.js — Übersicht & Verwaltung aktiver Vokabeldateien / Lern-Decks
 *
 * Reines Vanilla-JS ES-Modul:
 *  - Gruppiert alle Vokabelquellen (System-Dateien, Sprach-Packs, KI-Decks, CSV/JSON-Importe, Eigene)
 *  - Ermöglicht einfaches Aktivieren/Pausieren per Haken — der FSRS-Lernstand (state.progress) bleibt IMMER erhalten
 *  - Sichert das Löschen eigener Vokabeldateien mehrstufig (Stufe 1: Auswirkung + Haken → Stufe 2: „LÖSCHEN“/Passwort → Stufe 3: 3-Sek.-Countdown)
 *  - Rendert alle UI-Elemente strikt über sichere DOM-Textknoten (null rohes innerHTML)
 */

import { normalizeLangCode } from '../languages/registry.js';

export const SOURCE_KIND_LABELS = {
  builtin: 'System-Datei',
  pack: 'Sprach-Pack',
  generated: 'KI-Deck',
  imported: 'Import-Datei',
  starter: 'Starter-Set',
  manual: 'Eigene Vokabeln',
};

/**
 * Generates a unique, safe deck source ID for a newly imported or generated deck batch.
 */
export function createDeckSourceId(kind = 'imported', lang = 'en', hint = '', now = Date.now()) {
  const safeKind = ['generated', 'imported', 'starter', 'manual'].includes(kind) ? kind : 'imported';
  const safeLang = normalizeLangCode(lang, 'en');
  const slug = String(hint || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `deck:${safeKind}:${safeLang}:${slug || 'batch'}-${now.toString(36)}`;
}

/**
 * Stamps deck source metadata onto every card of a new deck/import batch.
 */
export function stampDeckSourceOnCards(cards, { sourceId, sourceLabel, sourceKind = 'imported', now = Date.now() } = {}) {
  const list = Array.isArray(cards) ? cards : [];
  if (list.length === 0) return [];
  const firstLang = normalizeLangCode(list[0]?.language || 'en', 'en');
  const resolvedId = sourceId || createDeckSourceId(sourceKind, firstLang, sourceLabel, now);
  const resolvedLabel =
    String(sourceLabel || '').trim() ||
    `${SOURCE_KIND_LABELS[sourceKind] || 'Vokabeldatei'} (${firstLang.toUpperCase()})`;
  const createdAt = new Date(now).toISOString();

  return list.map((card) => ({
    ...card,
    deckSourceId: card.deckSourceId || resolvedId,
    deckSourceLabel: card.deckSourceLabel || resolvedLabel,
    deckSourceKind: card.deckSourceKind || sourceKind,
    deckSourceCreatedAt: card.deckSourceCreatedAt || createdAt,
  }));
}

/**
 * Resolves the stable source descriptor for any vocabulary card (built-in, pack, or user-added).
 */
export function resolveCardDeckSource(card, { getLanguageName } = {}) {
  const lang = normalizeLangCode(card?.language || 'en', 'en');
  const langName = typeof getLanguageName === 'function' ? getLanguageName(lang) : lang.toUpperCase();

  if (card?.deckSourceId) {
    const id = String(card.deckSourceId);
    const kind =
      card.deckSourceKind ||
      (id.startsWith('builtin:')
        ? 'builtin'
        : id.startsWith('pack:')
          ? 'pack'
          : id.startsWith('deck:generated:')
            ? 'generated'
            : id.startsWith('deck:starter:')
              ? 'starter'
              : id.startsWith('deck:imported:')
                ? 'imported'
                : 'manual');
    const deletable = kind !== 'builtin' && kind !== 'pack';
    return {
      sourceId: id,
      label: String(card.deckSourceLabel || '').trim() || `${SOURCE_KIND_LABELS[kind] || 'Vokabeldatei'} · ${langName}`,
      kind,
      deletable,
      language: lang,
      createdAt: card.deckSourceCreatedAt || '',
    };
  }

  // Fallback inference for legacy custom cards without explicit deckSourceId
  const cardId = String(card?.id || '');
  if (card?.userAdded || cardId.startsWith('custom-') || cardId.startsWith('imp-') || cardId.startsWith('gen-') || cardId.startsWith('wrk-') || cardId.startsWith('rep-')) {
    if (cardId.startsWith('gen-')) {
      return {
        sourceId: `legacy:generated:${lang}`,
        label: `KI-Starter-Decks · ${langName}`,
        kind: 'generated',
        deletable: true,
        language: lang,
        createdAt: '',
      };
    }
    if (cardId.startsWith('imp-') || cardId.startsWith('wrk-') || cardId.startsWith('rep-')) {
      return {
        sourceId: `legacy:imported:${lang}`,
        label: `Importierte Listen · ${langName}`,
        kind: 'imported',
        deletable: true,
        language: lang,
        createdAt: '',
      };
    }
    return {
      sourceId: `legacy:manual:${lang}`,
      label: `Eigene Vokabeln · ${langName}`,
      kind: 'manual',
      deletable: true,
      language: lang,
      createdAt: '',
    };
  }

  if (lang === 'en') {
    return {
      sourceId: 'builtin:en-core',
      label: 'Oxford 5000 · Englisch (vocab.json)',
      kind: 'builtin',
      deletable: false,
      language: 'en',
      createdAt: '',
    };
  }
  if (lang === 'fr') {
    return {
      sourceId: 'builtin:fr-core',
      label: 'Französisch · Abitur & Kernwortschatz (french-vocab.json)',
      kind: 'builtin',
      deletable: false,
      language: 'fr',
      createdAt: '',
    };
  }

  return {
    sourceId: `pack:${lang}-core`,
    label: `${langName} · Sprach-Pack`,
    kind: 'pack',
    deletable: false,
    language: lang,
    createdAt: '',
  };
}

/**
 * Pure filter: returns only vocabulary cards whose deck source is currently enabled.
 * Never mutates progress or cards — paused decks retain 100 % of their FSRS state.
 */
export function filterVocabByEnabledSources(vocabList, disabledDeckSources = [], options = {}) {
  const disabledSet = new Set(Array.isArray(disabledDeckSources) ? disabledDeckSources : []);
  if (disabledSet.size === 0) return Array.isArray(vocabList) ? vocabList : [];

  return (Array.isArray(vocabList) ? vocabList : []).filter((card) => {
    const { sourceId } = resolveCardDeckSource(card, options);
    return !disabledSet.has(sourceId);
  });
}

/**
 * Builds the overview list of all vocabulary files/sources with exact card and learning progress counts.
 */
export function buildDeckSourcesCatalog({
  allVocabUnfiltered = [],
  progress = {},
  disabledDeckSources = [],
  getLanguageName,
} = {}) {
  const disabledSet = new Set(Array.isArray(disabledDeckSources) ? disabledDeckSources : []);
  const groups = new Map();

  for (const card of Array.isArray(allVocabUnfiltered) ? allVocabUnfiltered : []) {
    if (!card?.id) continue;
    const desc = resolveCardDeckSource(card, { getLanguageName });
    let entry = groups.get(desc.sourceId);
    if (!entry) {
      entry = {
        sourceId: desc.sourceId,
        label: desc.label,
        kind: desc.kind,
        kindLabel: SOURCE_KIND_LABELS[desc.kind] || 'Vokabeldatei',
        deletable: desc.deletable,
        languages: new Set(),
        totalCards: 0,
        learnedCards: 0,
        masteredCards: 0,
        active: !disabledSet.has(desc.sourceId),
        createdAt: desc.createdAt || '',
      };
      groups.set(desc.sourceId, entry);
    }
    entry.languages.add(desc.language);
    entry.totalCards++;
    const prog = progress?.[card.id];
    if (prog && (prog.status === 'learning' || prog.status === 'mastered' || Number(prog.timesSeen) > 0 || Number(prog.repetitions) > 0)) {
      entry.learnedCards++;
      if (prog.status === 'mastered') entry.masteredCards++;
    }
  }

  const kindOrder = { builtin: 0, pack: 1, generated: 2, imported: 3, starter: 4, manual: 5 };
  return [...groups.values()]
    .map((g) => ({ ...g, languages: [...g.languages].sort() }))
    .sort((a, b) => {
      const ka = kindOrder[a.kind] ?? 9;
      const kb = kindOrder[b.kind] ?? 9;
      if (ka !== kb) return ka - kb;
      return a.label.localeCompare(b.label, 'de');
    });
}

/**
 * Removes all cards belonging to a user deck source from customWords.
 * By default preserves every entry in `progress` so learning state is never lost accidentally.
 */
export function removeDeckSourceFromCustomWords(customWords = [], targetSourceId = '', options = {}) {
  if (!targetSourceId) {
    return { nextCustomWords: [...customWords], removedCount: 0, removedIds: [] };
  }
  const removedIds = [];
  const nextCustomWords = [];
  for (const card of Array.isArray(customWords) ? customWords : []) {
    const desc = resolveCardDeckSource(card, options);
    if (desc.sourceId === targetSourceId && desc.deletable) {
      if (card?.id) removedIds.push(card.id);
    } else {
      nextCustomWords.push(card);
    }
  }
  return {
    nextCustomWords,
    removedCount: removedIds.length,
    removedIds,
  };
}

export const DECK_HISTORY_MAX_ENTRIES = 25;
const DECK_HISTORY_MAX_CARDS_PER_ENTRY = 250;

/**
 * Compacts a single card for durable storage in state.deckHistory so generated/checked
 * decks never vanish when switching views or reloading the browser.
 */
function compactHistoryCard(card, fallbackLang = 'en') {
  return {
    id: String(card?.id || ''),
    language: normalizeLangCode(card?.language || fallbackLang, fallbackLang),
    word: String(card?.word || '').trim(),
    phonetic: String(card?.phonetic || '').trim(),
    pos: String(card?.pos || 'Nomen').trim(),
    level: String(card?.level || 'B1').trim(),
    translation: String(card?.translation || '').trim(),
    example: String(card?.example || '').trim(),
    exampleTranslation: String(card?.exampleTranslation || '').trim(),
    mnemonic: String(card?.mnemonic || '').trim(),
    synonyms: Array.isArray(card?.synonyms) ? card.synonyms.slice(0, 6) : [],
    folderId: card?.folderId ? String(card.folderId) : '',
    userAdded: true,
  };
}

/**
 * Creates a normalized, durable history record for any generated or validated deck batch.
 */
export function createDeckHistoryEntry(
  {
    id,
    kind = 'generated',
    title = '',
    language = 'en',
    languageName = '',
    level = 'B1',
    topic = '',
    provider = 'local',
    model = 'offline',
    cards = [],
    repairedWords = [],
    duplicateCount = 0,
    status = 'draft',
    sourceId = '',
    now = Date.now(),
  } = {}
) {
  const safeKind = kind === 'validated' ? 'validated' : 'generated';
  const safeLang = normalizeLangCode(language, 'en');
  const safeCards = (Array.isArray(cards) ? cards : [])
    .filter((c) => c && c.word && c.translation)
    .slice(0, DECK_HISTORY_MAX_CARDS_PER_ENTRY)
    .map((c) => compactHistoryCard(c, safeLang));
  const totalCardCount = Array.isArray(cards) ? cards.length : 0;
  const resolvedLangName = String(languageName || safeLang.toUpperCase()).trim();
  const resolvedTitle =
    String(title || '').trim() ||
    (safeKind === 'generated'
      ? `KI-Deck · ${resolvedLangName} ${level}${topic ? ` (${String(topic).slice(0, 32)})` : ''}`
      : `Geprüfte Liste · ${resolvedLangName}`);

  return {
    id: id || `hist-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date(now).toISOString(),
    committedAt: status === 'committed' ? new Date(now).toISOString() : '',
    kind: safeKind,
    title: resolvedTitle,
    language: safeLang,
    languageName: resolvedLangName,
    level: String(level || 'B1'),
    topic: String(topic || '').trim(),
    provider: String(provider || 'local'),
    model: String(model || 'offline'),
    cardCount: totalCardCount,
    storedCardCount: safeCards.length,
    repairedCount: Array.isArray(repairedWords) ? repairedWords.length : Number(repairedWords) || 0,
    repairedWords: Array.isArray(repairedWords) ? repairedWords.slice(0, DECK_HISTORY_MAX_CARDS_PER_ENTRY) : [],
    duplicateCount: Math.max(0, Number(duplicateCount) || 0),
    status: status === 'committed' ? 'committed' : 'draft',
    sourceId: String(sourceId || ''),
    cards: safeCards,
  };
}

/**
 * Prepends a history entry while deduplicating by id and enforcing a sane cap.
 */
export function appendDeckHistory(history = [], entry, maxEntries = DECK_HISTORY_MAX_ENTRIES) {
  if (!entry || !entry.id) return Array.isArray(history) ? [...history] : [];
  const rest = (Array.isArray(history) ? history : []).filter((h) => h && h.id !== entry.id);
  return [entry, ...rest].slice(0, Math.max(1, maxEntries));
}

/**
 * Marks a history entry as committed once the user saves its cards into active vocabulary.
 */
export function markDeckHistoryCommitted(history = [], historyId = '', sourceId = '', now = Date.now()) {
  if (!historyId) return Array.isArray(history) ? [...history] : [];
  const iso = new Date(now).toISOString();
  return (Array.isArray(history) ? history : []).map((h) =>
    h && h.id === historyId
      ? {
          ...h,
          status: 'committed',
          sourceId: sourceId || h.sourceId || '',
          committedAt: iso,
        }
      : h
  );
}

/**
 * Removes an entry from the history log (never touches customWords or FSRS progress).
 */
export function removeDeckHistoryEntry(history = [], historyId = '') {
  if (!historyId) return Array.isArray(history) ? [...history] : [];
  return (Array.isArray(history) ? history : []).filter((h) => h && h.id !== historyId);
}


/**
 * Mounts the interactive Vocabulary Files & Multi-Step Delete controller inside Settings -> Lernen & SRS.
 */
export function createDeckSourcesController({
  getAllVocabUnfiltered,
  getProgress,
  getDisabledSources,
  setSourceEnabled,
  enableAllSources,
  deleteUserSource,
  getResetPasscode,
  getLanguageName,
  showToast,
}) {
  const listEl = document.getElementById('deck-sources-list');
  const summaryEl = document.getElementById('deck-sources-summary');
  const enableAllBtn = document.getElementById('deck-sources-enable-all-btn');

  // 3-step safe delete modal elements
  const delModal = document.getElementById('deck-source-delete-modal');
  const delCloseBtn = document.getElementById('dsd-close-btn');
  const delCancelBtn = document.getElementById('dsd-cancel-btn');
  const delTitleEl = document.getElementById('dsd-target-title');
  const delImpactEl = document.getElementById('dsd-impact-summary');
  const delStep1 = document.getElementById('dsd-step-1');
  const delStep2 = document.getElementById('dsd-step-2');
  const delStep3 = document.getElementById('dsd-step-3');
  const delAckChk = document.getElementById('dsd-ack-chk');
  const delNext1Btn = document.getElementById('dsd-next-1-btn');
  const delPassLabel = document.getElementById('dsd-pass-label');
  const delPassInput = document.getElementById('dsd-pass-input');
  const delPassErr = document.getElementById('dsd-pass-error');
  const delNext2Btn = document.getElementById('dsd-next-2-btn');
  const delFinalBtn = document.getElementById('dsd-final-btn');

  let pendingDeleteSource = null;
  let countdownTimer = null;

  const stopCountdown = () => {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  };

  const closeDeleteModal = () => {
    stopCountdown();
    pendingDeleteSource = null;
    delModal?.classList.add('hidden');
  };

  const showDeleteStep = (step) => {
    stopCountdown();
    delStep1?.classList.toggle('hidden', step !== 1);
    delStep2?.classList.toggle('hidden', step !== 2);
    delStep3?.classList.toggle('hidden', step !== 3);

    if (step === 1) {
      if (delAckChk) delAckChk.checked = false;
      if (delNext1Btn) delNext1Btn.disabled = true;
    } else if (step === 2) {
      const customPass = String(getResetPasscode?.() || '').trim();
      if (delPassLabel) {
        delPassLabel.textContent = customPass
          ? 'Stufe 2/3: Gib dein Lösch-Passwort ein:'
          : 'Stufe 2/3: Tippe zur Bestätigung „LÖSCHEN“ ein:';
      }
      if (delPassInput) {
        delPassInput.value = '';
        delPassInput.placeholder = customPass ? 'Dein Lösch-Passwort' : 'LÖSCHEN';
      }
      delPassErr?.classList.add('hidden');
      delPassInput?.focus();
    } else if (step === 3 && delFinalBtn) {
      let remaining = 3;
      delFinalBtn.disabled = true;
      delFinalBtn.textContent = `Datei endgültig löschen (${remaining}s)…`;
      countdownTimer = setInterval(() => {
        remaining--;
        if (remaining <= 0) {
          stopCountdown();
          delFinalBtn.disabled = false;
          delFinalBtn.textContent = 'Datei endgültig löschen';
        } else {
          delFinalBtn.textContent = `Datei endgültig löschen (${remaining}s)…`;
        }
      }, 1000);
    }
  };

  const openDeleteModal = (source) => {
    if (!source || !source.deletable || !delModal) return;
    pendingDeleteSource = source;
    if (delTitleEl) delTitleEl.textContent = source.label;
    if (delImpactEl) {
      delImpactEl.textContent = `${source.totalCards} Vokabelkarte(n) werden entfernt (${source.learnedCards} davon mit gespeichertem Lernstand — dein FSRS-Lernstand bleibt sicher gespeichert).`;
    }
    showDeleteStep(1);
    delModal.classList.remove('hidden');
  };

  delAckChk?.addEventListener('change', () => {
    if (delNext1Btn) delNext1Btn.disabled = !delAckChk.checked;
  });

  delNext1Btn?.addEventListener('click', () => {
    if (delAckChk?.checked) showDeleteStep(2);
  });

  const verifyStep2 = () => {
    const entered = String(delPassInput?.value || '').trim();
    const customPass = String(getResetPasscode?.() || '').trim();
    const expected = customPass || 'LÖSCHEN';
    const ok = customPass ? entered === expected : entered.toUpperCase() === expected;
    if (!ok) {
      if (delPassErr) {
        delPassErr.textContent = customPass
          ? 'Passwort stimmt nicht überein.'
          : 'Ungültig — bitte exakt „LÖSCHEN“ eingeben.';
        delPassErr.classList.remove('hidden');
      }
      return;
    }
    showDeleteStep(3);
  };

  delNext2Btn?.addEventListener('click', verifyStep2);
  delPassInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      verifyStep2();
    }
  });

  delFinalBtn?.addEventListener('click', () => {
    if (!pendingDeleteSource) return;
    const target = pendingDeleteSource;
    closeDeleteModal();
    if (typeof deleteUserSource === 'function') {
      deleteUserSource(target.sourceId, target.label);
    }
    render();
  });

  delCloseBtn?.addEventListener('click', closeDeleteModal);
  delCancelBtn?.addEventListener('click', closeDeleteModal);
  delModal?.addEventListener('click', (e) => {
    if (e.target === delModal) closeDeleteModal();
  });

  enableAllBtn?.addEventListener('click', () => {
    enableAllSources?.();
    render();
    showToast?.('Alle Vokabeldateien wieder im Training aktiviert');
  });

  const render = () => {
    if (!listEl) return;
    const catalog = buildDeckSourcesCatalog({
      allVocabUnfiltered: typeof getAllVocabUnfiltered === 'function' ? getAllVocabUnfiltered() : [],
      progress: typeof getProgress === 'function' ? getProgress() : {},
      disabledDeckSources: typeof getDisabledSources === 'function' ? getDisabledSources() : [],
      getLanguageName,
    });

    const activeCount = catalog.filter((s) => s.active).length;
    const activeCards = catalog.filter((s) => s.active).reduce((acc, s) => acc + s.totalCards, 0);
    const pausedCount = catalog.length - activeCount;

    if (summaryEl) {
      summaryEl.textContent = `${activeCount} von ${catalog.length} Dateien aktiv · ${activeCards} Karten im Training${
        pausedCount > 0 ? ` · ${pausedCount} pausiert (Lernstand gespeichert)` : ''
      }`;
    }
    if (enableAllBtn) {
      enableAllBtn.classList.toggle('hidden', pausedCount === 0);
    }

    listEl.replaceChildren();
    if (catalog.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'muted ds-empty';
      empty.textContent = 'Noch keine Vokabeldateien für die aktiven Sprachen vorhanden.';
      listEl.appendChild(empty);
      return;
    }

    for (const src of catalog) {
      const row = document.createElement('div');
      row.className = `ds-row${src.active ? '' : ' is-paused'}`;

      const checkLabel = document.createElement('label');
      checkLabel.className = 'ds-check-wrap';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'ds-checkbox';
      checkbox.checked = src.active;
      checkbox.setAttribute('aria-label', `${src.label} im Training aktivieren`);
      checkbox.addEventListener('change', () => {
        const nextActive = checkbox.checked;
        setSourceEnabled?.(src.sourceId, nextActive);
        render();
        showToast?.(
          nextActive
            ? `„${src.label}“ wieder im Training aktiv`
            : `„${src.label}“ pausiert — dein Lernstand bleibt vollständig erhalten`
        );
      });

      const info = document.createElement('div');
      info.className = 'ds-info';

      const titleLine = document.createElement('div');
      titleLine.className = 'ds-title-line';

      const title = document.createElement('strong');
      title.className = 'ds-title';
      title.textContent = src.label;
      titleLine.appendChild(title);

      const metaLine = document.createElement('div');
      metaLine.className = 'ds-meta mono-metric';
      const stateLabel = src.active ? 'Aktiv im Training' : 'Pausiert (Lernstand gespeichert)';
      const langs = src.languages.map((l) => l.toUpperCase()).join('/');
      metaLine.textContent = `${stateLabel} · ${src.kindLabel} · ${langs} · ${src.totalCards.toLocaleString('de-DE')} Karten · ${src.learnedCards.toLocaleString('de-DE')} gelernt`;

      info.append(titleLine, metaLine);
      checkLabel.append(checkbox, info);

      const actions = document.createElement('div');
      actions.className = 'ds-actions';

      if (src.deletable) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger-soft btn-sm';
        delBtn.textContent = 'Löschen…';
        delBtn.title = 'Vokabeldatei mehrstufig gesichert entfernen';
        delBtn.addEventListener('click', () => openDeleteModal(src));
        actions.appendChild(delBtn);
      } else {
        const lockNote = document.createElement('span');
        lockNote.className = 'ds-lock-note';
        lockNote.textContent = 'Nur pausierbar';
        actions.appendChild(lockNote);
      }

      row.append(checkLabel, actions);
      listEl.appendChild(row);
    }
  };

  return { render, closeDeleteModal };
}

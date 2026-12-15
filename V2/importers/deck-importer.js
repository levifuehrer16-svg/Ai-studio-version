/**
 * deck-importer.js — Offline CSV / TSV / Quizlet Vokabel-Importer (UPG-C1)
 *
 * Zero-dependency ES module for Vocabeln V2.4+:
 *  - Auto-detects Tab (Quizlet/TSV), Semicolon (DE Excel CSV), Comma (RFC-4180 CSV), or " - " pairs.
 *  - Recognizes optional header rows (EN & DE column names, incl. Vocabeln's own CSV export).
 *  - Deduplicates per normalized language + word against existing vocabulary and within the file.
 *  - Renders all preview UI strictly via safe DOM text nodes (no raw innerHTML injection).
 */

import { normalizeLangCode } from '../languages/registry.js';

export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 2000;

const VALID_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

const POS_ALIASES = new Map([
  ['verb', 'Verb'],
  ['v', 'Verb'],
  ['verbe', 'Verb'],
  ['nomen', 'Nomen'],
  ['noun', 'Nomen'],
  ['substantiv', 'Nomen'],
  ['nom', 'Nomen'],
  ['n', 'Nomen'],
  ['adjektiv', 'Adjektiv'],
  ['adjective', 'Adjektiv'],
  ['adjectif', 'Adjektiv'],
  ['adj', 'Adjektiv'],
  ['adverb', 'Adverb'],
  ['adverbe', 'Adverb'],
  ['adv', 'Adverb'],
  ['konnektor', 'Konnektor'],
  ['connector', 'Konnektor'],
  ['conjunction', 'Konnektor'],
  ['konjunktion', 'Konnektor'],
  ['phrase', 'Phrase'],
  ['ausdruck', 'Phrase'],
  ['idiom', 'Phrase'],
]);

const HEADER_FIELD_MAP = new Map([
  ['word', 'word'],
  ['wort', 'word'],
  ['vokabel', 'word'],
  ['term', 'word'],
  ['begriff', 'word'],
  ['front', 'word'],
  ['vorderseite', 'word'],
  ['english', 'word'],
  ['englisch', 'word'],
  ['french', 'word'],
  ['französisch', 'word'],
  ['franzoesisch', 'word'],
  ['français', 'word'],
  ['francais', 'word'],
  ['zielsprache', 'word'],

  ['translation', 'translation'],
  ['übersetzung', 'translation'],
  ['uebersetzung', 'translation'],
  ['definition', 'translation'],
  ['bedeutung', 'translation'],
  ['deutsch', 'translation'],
  ['german', 'translation'],
  ['back', 'translation'],
  ['rückseite', 'translation'],
  ['rueckseite', 'translation'],

  ['example', 'example'],
  ['beispiel', 'example'],
  ['beispielsatz', 'example'],
  ['sentence', 'example'],
  ['context', 'example'],
  ['kontext', 'example'],

  ['level', 'level'],
  ['niveau', 'level'],
  ['cefr', 'level'],
  ['stufe', 'level'],

  ['pos', 'pos'],
  ['wortart', 'pos'],
  ['part of speech', 'pos'],
  ['part_of_speech', 'pos'],
  ['type', 'pos'],

  ['phonetic', 'phonetic'],
  ['ipa', 'phonetic'],
  ['lautschrift', 'phonetic'],
  ['aussprache', 'phonetic'],

  ['mnemonic', 'mnemonic'],
  ['eselsbrücke', 'mnemonic'],
  ['eselsbruecke', 'mnemonic'],
  ['merkhilfe', 'mnemonic'],
  ['note', 'mnemonic'],
  ['notes', 'mnemonic'],
  ['notiz', 'mnemonic'],

  ['language', 'language'],
  ['sprache', 'language'],
  ['lang', 'language'],
]);

export const DELIMITER_LABELS = {
  '\t': 'Tab (Quizlet / TSV)',
  ';': 'Semikolon (Excel-CSV)',
  ',': 'Komma (CSV)',
  dash: 'Bindestrich (Textliste)',
};

export function normalizeWordKey(word) {
  return String(word || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeImportedLevel(rawLevel, fallback = 'B1') {
  const clean = String(rawLevel || '').trim().toUpperCase();
  if (VALID_LEVELS.has(clean)) return clean;
  const match = clean.match(/\b(A1|A2|B1|B2|C1|C2)\b/);
  if (match && VALID_LEVELS.has(match[1])) return match[1];
  const fb = String(fallback || 'B1').trim().toUpperCase();
  return VALID_LEVELS.has(fb) ? fb : 'B1';
}

export function normalizeImportedPos(rawPos, fallback = 'Nomen') {
  const clean = String(rawPos || '').trim().toLowerCase();
  if (!clean) return fallback || 'Nomen';
  if (POS_ALIASES.has(clean)) return POS_ALIASES.get(clean);
  const firstToken = clean.split(/[\/,\s]+/)[0];
  if (POS_ALIASES.has(firstToken)) return POS_ALIASES.get(firstToken);
  return String(rawPos).trim().slice(0, 28) || fallback || 'Nomen';
}

function stripBomAndNormalizeNewlines(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function countOutsideQuotes(line, char) {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === char) {
      count++;
    }
  }
  return count;
}

export function detectDelimiter(rawText) {
  const normalized = stripBomAndNormalizeNewlines(rawText);
  const sampleLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'))
    .slice(0, 25);

  if (sampleLines.length === 0) return '\t';

  const scoreDelimiter = (ch) => {
    let linesWithDelim = 0;
    let totalCount = 0;
    for (const line of sampleLines) {
      const c = countOutsideQuotes(line, ch);
      if (c > 0) {
        linesWithDelim++;
        totalCount += c;
      }
    }
    return { linesWithDelim, totalCount };
  };

  const tabScore = scoreDelimiter('\t');
  const semiScore = scoreDelimiter(';');
  const commaScore = scoreDelimiter(',');

  const dashLines = sampleLines.filter((l) => /\s[-–—]\s/.test(l)).length;

  const threshold = Math.max(1, Math.ceil(sampleLines.length * 0.5));
  if (tabScore.linesWithDelim >= threshold) return '\t';
  if (semiScore.linesWithDelim >= threshold && semiScore.linesWithDelim >= commaScore.linesWithDelim) {
    return ';';
  }
  if (commaScore.linesWithDelim >= threshold) return ',';
  if (dashLines >= threshold) return 'dash';

  // Fallback to whichever delimiter appeared most often
  const candidates = [
    { delim: '\t', hits: tabScore.linesWithDelim, total: tabScore.totalCount },
    { delim: ';', hits: semiScore.linesWithDelim, total: semiScore.totalCount },
    { delim: ',', hits: commaScore.linesWithDelim, total: commaScore.totalCount },
    { delim: 'dash', hits: dashLines, total: dashLines },
  ].sort((a, b) => b.hits - a.hits || b.total - a.total);

  return candidates[0].hits > 0 ? candidates[0].delim : '\t';
}

export function parseDelimitedRows(rawText, delimiter) {
  const text = stripBomAndNormalizeNewlines(rawText);
  if (!text.trim()) return [];

  if (delimiter === 'dash') {
    const rows = [];
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      const match = line.match(/^(.*?)\s+[-–—]\s+(.*)$/);
      if (match) {
        rows.push({ rowNumber: i + 1, cells: [match[1].trim(), match[2].trim()] });
      } else {
        rows.push({ rowNumber: i + 1, cells: [line] });
      }
    }
    return rows;
  }

  const rows = [];
  let currentCells = [];
  let currentVal = '';
  let inQuotes = false;
  let lineNum = 1;
  let rowStartLine = 1;

  const pushRow = () => {
    currentCells.push(currentVal);
    const hasContent = currentCells.some((c) => c.trim().length > 0);
    if (hasContent) {
      const firstTrimmed = currentCells[0].trim();
      if (!firstTrimmed.startsWith('#')) {
        rows.push({
          rowNumber: rowStartLine,
          cells: currentCells.map((c) => c.trim()),
        });
      }
    }
    currentCells = [];
    currentVal = '';
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentVal += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') lineNum++;
        currentVal += ch;
      }
      continue;
    }

    if (ch === '"' && currentVal.length === 0) {
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      currentCells.push(currentVal);
      currentVal = '';
      continue;
    }

    if (ch === '\n') {
      pushRow();
      lineNum++;
      rowStartLine = lineNum;
      continue;
    }

    currentVal += ch;
  }

  if (currentVal.length > 0 || currentCells.length > 0) {
    pushRow();
  }

  return rows;
}

export function detectHeaderMapping(cells = []) {
  if (!Array.isArray(cells) || cells.length < 2) return null;
  const map = {};
  let recognizedCount = 0;

  cells.forEach((cell, idx) => {
    const key = String(cell || '')
      .trim()
      .toLowerCase()
      .replace(/^["']|["']$/g, '');
    const field = HEADER_FIELD_MAP.get(key);
    if (field && map[field] === undefined) {
      map[field] = idx;
      recognizedCount++;
    }
  });

  if (map.word !== undefined && map.translation !== undefined && recognizedCount >= 2) {
    return map;
  }
  return null;
}

function resolveDelimiterOption(rawText, delimiterMode) {
  if (delimiterMode === 'tab' || delimiterMode === '\t') return '\t';
  if (delimiterMode === 'semicolon' || delimiterMode === ';') return ';';
  if (delimiterMode === 'comma' || delimiterMode === ',') return ',';
  if (delimiterMode === 'dash') return 'dash';
  return detectDelimiter(rawText);
}

/**
 * Parses raw CSV / TSV / Quizlet text into validated Vocabeln V2 cards with duplicate analysis.
 */
export function parseDeckImport(rawText, options = {}) {
  const {
    language = 'en',
    defaultLevel = 'B1',
    defaultPos = 'Nomen',
    folderId = '',
    delimiterMode = 'auto',
    swapColumns = false,
    existingVocab = [],
    maxRows = MAX_IMPORT_ROWS,
    now = Date.now(),
  } = options;

  const text = String(rawText || '');
  if (text.length > MAX_IMPORT_BYTES) {
    return {
      delimiter: '\t',
      delimiterLabel: DELIMITER_LABELS['\t'],
      hasHeader: false,
      totalRows: 0,
      truncated: false,
      error: `Datei ist zu groß (max. ${Math.round(MAX_IMPORT_BYTES / 1000)} KB erlaubt).`,
      newCards: [],
      duplicates: [],
      skippedRows: [],
    };
  }

  const baseLang = normalizeLangCode(language, 'en');
  const delimiter = resolveDelimiterOption(text, delimiterMode);
  const allRows = parseDelimitedRows(text, delimiter);

  if (allRows.length === 0) {
    return {
      delimiter,
      delimiterLabel: DELIMITER_LABELS[delimiter] || DELIMITER_LABELS['\t'],
      hasHeader: false,
      totalRows: 0,
      truncated: false,
      error: null,
      newCards: [],
      duplicates: [],
      skippedRows: [],
    };
  }

  const headerMap = detectHeaderMapping(allRows[0].cells);
  const hasHeader = Boolean(headerMap);
  const dataRowsAll = hasHeader ? allRows.slice(1) : allRows;
  const truncated = dataRowsAll.length > maxRows;
  const dataRows = truncated ? dataRowsAll.slice(0, maxRows) : dataRowsAll;

  const existingKeys = new Set();
  for (const item of Array.isArray(existingVocab) ? existingVocab : []) {
    if (!item?.word) continue;
    const itemLang = normalizeLangCode(item.language || 'en', 'en');
    existingKeys.add(`${itemLang}::${normalizeWordKey(item.word)}`);
  }

  const batchKeys = new Set();
  const newCards = [];
  const duplicates = [];
  const skippedRows = [];

  for (const row of dataRows) {
    const cells = row.cells;
    let rawWord = '';
    let rawTranslation = '';
    let rawExample = '';
    let rawLevel = '';
    let rawPos = '';
    let rawPhonetic = '';
    let rawMnemonic = '';
    let rawLang = '';

    if (headerMap) {
      rawWord = cells[headerMap.word] || '';
      rawTranslation = cells[headerMap.translation] || '';
      rawExample = headerMap.example !== undefined ? cells[headerMap.example] || '' : '';
      rawLevel = headerMap.level !== undefined ? cells[headerMap.level] || '' : '';
      rawPos = headerMap.pos !== undefined ? cells[headerMap.pos] || '' : '';
      rawPhonetic = headerMap.phonetic !== undefined ? cells[headerMap.phonetic] || '' : '';
      rawMnemonic = headerMap.mnemonic !== undefined ? cells[headerMap.mnemonic] || '' : '';
      rawLang = headerMap.language !== undefined ? cells[headerMap.language] || '' : '';
    } else {
      rawWord = cells[0] || '';
      rawTranslation = cells[1] || '';
      rawExample = cells[2] || '';
      rawMnemonic = cells[3] || '';
    }

    if (swapColumns) {
      const tmp = rawWord;
      rawWord = rawTranslation;
      rawTranslation = tmp;
    }

    const word = String(rawWord || '').replace(/\s+/g, ' ').trim();
    const translation = String(rawTranslation || '').replace(/\s+/g, ' ').trim();

    if (!word || !translation) {
      skippedRows.push({
        rowNumber: row.rowNumber,
        raw: cells.join(' | ').slice(0, 120),
        reason: !word && !translation ? 'Leere Zeile' : !word ? 'Wort fehlt' : 'Übersetzung fehlt',
      });
      continue;
    }

    const cardLang = rawLang ? normalizeLangCode(rawLang, baseLang) : baseLang;
    const dedupKey = `${cardLang}::${normalizeWordKey(word)}`;

    if (existingKeys.has(dedupKey)) {
      duplicates.push({
        rowNumber: row.rowNumber,
        word,
        translation,
        language: cardLang,
        reason: 'existing',
      });
      continue;
    }

    if (batchKeys.has(dedupKey)) {
      duplicates.push({
        rowNumber: row.rowNumber,
        word,
        translation,
        language: cardLang,
        reason: 'in_file',
      });
      continue;
    }

    batchKeys.add(dedupKey);
    const idx = newCards.length;
    const card = {
      id: `imp-${cardLang}-${now}-${idx}`,
      language: cardLang,
      word,
      phonetic: String(rawPhonetic || '').trim(),
      pos: normalizeImportedPos(rawPos, defaultPos),
      level: normalizeImportedLevel(rawLevel, defaultLevel),
      translation,
      example: String(rawExample || '').trim(),
      mnemonic: String(rawMnemonic || '').trim(),
      imagePrompt: '',
      userAdded: true,
    };
    if (folderId) {
      card.folderId = folderId;
    }
    newCards.push(card);
  }

  return {
    delimiter,
    delimiterLabel: DELIMITER_LABELS[delimiter] || DELIMITER_LABELS['\t'],
    hasHeader,
    totalRows: dataRowsAll.length,
    truncated,
    error: null,
    newCards,
    duplicates,
    skippedRows,
  };
}

/**
 * Mounts the interactive CSV / TSV / Quizlet import sheet inside #view-manager.
 * Uses safe DOM creation (textContent) exclusively — never raw innerHTML for user content.
 */
export function createDeckImporterController({
  getAllVocab,
  getAllFolders,
  buildFolderOptions,
  getDefaultLang,
  onCommitCards,
  showToast,
}) {
  const openBtn = document.getElementById('open-list-import-btn');
  const modal = document.getElementById('list-import-modal');
  if (!openBtn || !modal) {
    return { open: () => {}, close: () => {} };
  }

  const closeBtn = document.getElementById('close-list-import-btn');
  const cancelBtn = document.getElementById('cancel-list-import-btn');
  const fileBtn = document.getElementById('list-import-file-btn');
  const fileInput = document.getElementById('list-import-file-input');
  const textarea = document.getElementById('list-import-textarea');
  const langSel = document.getElementById('list-import-lang');
  const levelSel = document.getElementById('list-import-level');
  const folderSel = document.getElementById('list-import-folder');
  const delimSel = document.getElementById('list-import-delimiter');
  const swapChk = document.getElementById('list-import-swap');
  const addToLoopChk = document.getElementById('list-import-add-loop');
  const summaryEl = document.getElementById('list-import-summary');
  const previewWrap = document.getElementById('list-import-preview');
  const commitBtn = document.getElementById('commit-list-import-btn');

  let lastResult = null;
  let lastLoadedFileName = '';

  const populateFolders = () => {
    if (!folderSel || typeof getAllFolders !== 'function' || typeof buildFolderOptions !== 'function') return;
    const prev = folderSel.value;
    folderSel.replaceChildren();

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Automatisch (Standard-Ordner)';
    folderSel.appendChild(defaultOpt);

    const options = buildFolderOptions(getAllFolders() || []);
    for (const o of options) {
      const opt = document.createElement('option');
      opt.value = o.id;
      opt.textContent = o.indentLabel || o.name || o.id;
      folderSel.appendChild(opt);
    }
    if (prev && [...folderSel.options].some((o) => o.value === prev)) {
      folderSel.value = prev;
    }
  };

  const renderPreview = () => {
    const raw = textarea?.value || '';
    const result = parseDeckImport(raw, {
      language: langSel?.value || 'en',
      defaultLevel: levelSel?.value || 'B1',
      folderId: folderSel?.value || '',
      delimiterMode: delimSel?.value || 'auto',
      swapColumns: Boolean(swapChk?.checked),
      existingVocab: typeof getAllVocab === 'function' ? getAllVocab() : [],
    });
    lastResult = result;

    if (summaryEl) {
      summaryEl.replaceChildren();
      if (result.error) {
        const errSpan = document.createElement('span');
        errSpan.className = 'list-import-stat-warn';
        errSpan.textContent = result.error;
        summaryEl.appendChild(errSpan);
      } else if (!raw.trim()) {
        summaryEl.textContent = 'Trennzeichen wird automatisch erkannt (Tab, Semikolon, Komma oder „ - “).';
      } else {
        const parts = [
          `${result.newCards.length} neu`,
          `${result.duplicates.length} Duplikate übersprungen`,
          `${result.skippedRows.length} ungültig`,
          result.delimiterLabel,
        ];
        if (result.hasHeader) parts.push('Kopfzeile erkannt');
        if (result.truncated) parts.push(`auf ${MAX_IMPORT_ROWS} Zeilen begrenzt`);
        summaryEl.textContent = parts.join(' · ');
      }
    }

    if (previewWrap) {
      previewWrap.replaceChildren();

      if (result.error) {
        const p = document.createElement('p');
        p.className = 'list-import-empty';
        p.textContent = result.error;
        previewWrap.appendChild(p);
      } else if (!raw.trim()) {
        const p = document.createElement('p');
        p.className = 'list-import-empty';
        p.textContent =
          'Beispiel: resilient[Tab]widerstandsfähig oder nachhaltig ; sustainable (auch direkt aus Quizlet kopierbar).';
        previewWrap.appendChild(p);
      } else if (result.newCards.length === 0 && result.duplicates.length === 0) {
        const p = document.createElement('p');
        p.className = 'list-import-empty';
        p.textContent =
          'Keine gültigen Wortpaare erkannt. Prüfe das Trennzeichen (z. B. Tab, Semikolon oder „ - “).';
        previewWrap.appendChild(p);
      } else {
        const table = document.createElement('table');
        table.className = 'list-import-table';

        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        for (const label of ['#', 'Wort', 'Übersetzung', 'Niveau', 'Status']) {
          const th = document.createElement('th');
          th.textContent = label;
          headRow.appendChild(th);
        }
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        const maxPreview = 40;
        let shown = 0;

        for (let i = 0; i < result.newCards.length && shown < maxPreview; i++, shown++) {
          const card = result.newCards[i];
          const tr = document.createElement('tr');

          const tdIdx = document.createElement('td');
          tdIdx.className = 'list-import-num';
          tdIdx.textContent = String(i + 1);

          const tdWord = document.createElement('td');
          tdWord.className = 'list-import-word';
          tdWord.textContent = card.word;

          const tdTrans = document.createElement('td');
          tdTrans.textContent = card.translation;

          const tdLvl = document.createElement('td');
          tdLvl.className = 'list-import-num';
          tdLvl.textContent = `${card.language.toUpperCase()} · ${card.level}`;

          const tdStatus = document.createElement('td');
          tdStatus.className = 'list-import-status-new';
          tdStatus.textContent = 'Neu';

          tr.append(tdIdx, tdWord, tdTrans, tdLvl, tdStatus);
          tbody.appendChild(tr);
        }

        for (let i = 0; i < result.duplicates.length && shown < maxPreview; i++, shown++) {
          const dup = result.duplicates[i];
          const tr = document.createElement('tr');
          tr.className = 'list-import-row-dup';

          const tdIdx = document.createElement('td');
          tdIdx.className = 'list-import-num';
          tdIdx.textContent = '—';

          const tdWord = document.createElement('td');
          tdWord.className = 'list-import-word';
          tdWord.textContent = dup.word;

          const tdTrans = document.createElement('td');
          tdTrans.textContent = dup.translation;

          const tdLvl = document.createElement('td');
          tdLvl.className = 'list-import-num';
          tdLvl.textContent = dup.language.toUpperCase();

          const tdStatus = document.createElement('td');
          tdStatus.className = 'list-import-status-dup';
          tdStatus.textContent = dup.reason === 'in_file' ? 'Doppelt in Datei' : 'Bereits vorhanden';

          tr.append(tdIdx, tdWord, tdTrans, tdLvl, tdStatus);
          tbody.appendChild(tr);
        }

        table.appendChild(tbody);
        previewWrap.appendChild(table);

        const totalPreviewable = result.newCards.length + result.duplicates.length;
        if (totalPreviewable > maxPreview) {
          const note = document.createElement('p');
          note.className = 'list-import-more';
          note.textContent = `… sowie ${totalPreviewable - maxPreview} weitere Einträge.`;
          previewWrap.appendChild(note);
        }
      }
    }

    if (commitBtn) {
      const count = result.newCards.length;
      commitBtn.disabled = Boolean(result.error) || count === 0;
      commitBtn.textContent = count > 0 ? `${count} Karten importieren` : 'Karten importieren';
    }
  };

  const open = () => {
    populateFolders();
    if (langSel && typeof getDefaultLang === 'function') {
      const preferred = normalizeLangCode(getDefaultLang(), 'en');
      if (preferred === 'en' || preferred === 'fr') {
        langSel.value = preferred;
      }
    }
    modal.classList.remove('hidden');
    renderPreview();
    textarea?.focus();
  };

  const close = () => {
    modal.classList.add('hidden');
  };

  openBtn.addEventListener('click', open);
  closeBtn?.addEventListener('click', close);
  cancelBtn?.addEventListener('click', close);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      close();
    }
  });

  fileBtn?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT_BYTES) {
        if (typeof showToast === 'function') {
          showToast(`Datei zu groß (max. ${Math.round(MAX_IMPORT_BYTES / 1000)} KB)`);
        }
        return;
      }
      const content = await file.text();
      lastLoadedFileName = String(file.name || '').trim();
      if (textarea) textarea.value = content;
      renderPreview();
      if (typeof showToast === 'function') {
        showToast(`Datei „${file.name}“ geladen`);
      }
    } catch {
      if (typeof showToast === 'function') {
        showToast('Datei konnte nicht gelesen werden');
      }
    } finally {
      e.target.value = '';
    }
  });

  for (const el of [textarea, langSel, levelSel, folderSel, delimSel, swapChk]) {
    el?.addEventListener('input', renderPreview);
    el?.addEventListener('change', renderPreview);
  }

  commitBtn?.addEventListener('click', () => {
    renderPreview();
    if (!lastResult || lastResult.error || lastResult.newCards.length === 0) return;

    const addToLoop = Boolean(addToLoopChk?.checked);
    const cardsToAdd = lastResult.newCards;
    if (typeof onCommitCards === 'function') {
      const langUpper = String(langSel?.value || 'en').toUpperCase();
      onCommitCards(cardsToAdd, {
        addToLoop,
        duplicateCount: lastResult.duplicates.length,
        skippedCount: lastResult.skippedRows.length,
        sourceKind: 'imported',
        sourceLabel: lastLoadedFileName
          ? `Import · ${lastLoadedFileName}`
          : `Import-Liste (${langUpper} · ${new Date().toLocaleDateString('de-DE')})`,
      });
    }

    lastLoadedFileName = '';
    if (textarea) textarea.value = '';
    close();
  });

  return { open, close, refreshPreview: renderPreview };
}

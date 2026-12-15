/**
 * grammar-submissions.js — Multi-Bild-Ordner für geschriebene Texte (Mediation, Essay, Klausur)
 *
 * - Speichert alle hochgeladenen Fotos einer Abgabe gebündelt in einem Ordner in IndexedDB
 *   (`vocabeln_grammar_submissions_v1`, komplett getrennt von bestehenden DBs).
 * - Zeigt innerhalb jedes Ordners eine offene, nachvollziehbare Auswertung für den Nutzer
 *   (Fehler, Korrektur, Erklärung, Zusammenfassung, erkannter Text).
 * - Speist passende Regel-Treffer & Fehler automatisch im Hintergrund in den EWMA-Algorithmus
 *   (`grammarTrackerController.recordEvaluations`) ein.
 * - Baut UI ausschließlich nativ per `document.createElement` / `textContent` auf (kein rohes innerHTML).
 */

import { geminiGenerateContent, hasGeminiAccess, GEMINI_TEXT_MODELS } from './gemini-client.js';

export const GRAMMAR_SUBMISSIONS_DB_NAME = 'vocabeln_grammar_submissions_v1';
export const GRAMMAR_SUBMISSIONS_STORE = 'submissions';
export const MAX_PAGES_PER_FOLDER = 12;
export const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024;

export const SUBMISSION_CATEGORIES = Object.freeze([
  { id: 'mediation', label: 'Mediation' },
  { id: 'essay', label: 'Essay / Comment' },
  { id: 'klausur', label: 'Klausur / Test' },
  { id: 'homework', label: 'Hausaufgabe' },
  { id: 'other', label: 'Sonstiges' },
]);

export const SUBMISSION_CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(SUBMISSION_CATEGORIES.map((c) => [c.id, c.label]))
);

let dbPromise = null;
const memoryFallbackStore = new Map();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function makeId(prefix = 'gsub') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatShortDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
}

/* ============================ IndexedDB Persistence ============================ */

function openSubmissionsDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(GRAMMAR_SUBMISSIONS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(GRAMMAR_SUBMISSIONS_STORE)) {
          const store = db.createObjectStore(GRAMMAR_SUBMISSIONS_STORE, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function normalizeSubmissionRecord(raw) {
  const now = new Date().toISOString();
  const pages = Array.isArray(raw?.pages)
    ? raw.pages
        .filter((p) => p && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/'))
        .slice(0, MAX_PAGES_PER_FOLDER)
        .map((p, idx) => ({
          id: String(p.id || makeId('pg')),
          name: String(p.name || `Seite ${idx + 1}`).slice(0, 120),
          mimeType: String(p.mimeType || 'image/jpeg'),
          dataUrl: p.dataUrl,
          sizeBytes: Number(p.sizeBytes) || p.dataUrl.length,
          addedAt: p.addedAt || now,
        }))
    : [];

  return {
    id: String(raw?.id || makeId('gsub')),
    title: String(raw?.title || 'Unbenannte Abgabe').trim().slice(0, 120) || 'Unbenannte Abgabe',
    category: SUBMISSION_CATEGORY_LABELS[raw?.category] ? raw.category : 'mediation',
    language: raw?.language === 'fr' ? 'fr' : 'en',
    notesText: String(raw?.notesText || '').trim().slice(0, 12000),
    extractedText: String(raw?.extractedText || '').trim().slice(0, 12000),
    pages,
    evaluation: raw?.evaluation && typeof raw.evaluation === 'object' ? raw.evaluation : null,
    createdAt: raw?.createdAt || now,
    updatedAt: raw?.updatedAt || now,
  };
}

export async function listGrammarSubmissions() {
  const db = await openSubmissionsDb();
  if (!db) {
    return [...memoryFallbackStore.values()].sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GRAMMAR_SUBMISSIONS_STORE, 'readonly');
      const req = tx.objectStore(GRAMMAR_SUBMISSIONS_STORE).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result.map(normalizeSubmissionRecord) : [];
        list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveGrammarSubmission(record) {
  const normalized = normalizeSubmissionRecord({
    ...record,
    updatedAt: new Date().toISOString(),
  });
  const db = await openSubmissionsDb();
  if (!db) {
    memoryFallbackStore.set(normalized.id, normalized);
    return normalized;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GRAMMAR_SUBMISSIONS_STORE, 'readwrite');
      tx.objectStore(GRAMMAR_SUBMISSIONS_STORE).put(normalized);
      tx.oncomplete = () => resolve(normalized);
      tx.onerror = () => {
        memoryFallbackStore.set(normalized.id, normalized);
        resolve(normalized);
      };
    } catch {
      memoryFallbackStore.set(normalized.id, normalized);
      resolve(normalized);
    }
  });
}

export async function deleteGrammarSubmission(id) {
  if (!id) return false;
  memoryFallbackStore.delete(id);
  const db = await openSubmissionsDb();
  if (!db) return true;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GRAMMAR_SUBMISSIONS_STORE, 'readwrite');
      tx.objectStore(GRAMMAR_SUBMISSIONS_STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function clearMemorySubmissionsForTest() {
  memoryFallbackStore.clear();
}

/* ============================ Image Compression ============================ */

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageFileToPage(file, fallbackIndex = 1) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    throw new Error('Nur Bilddateien (JPG, PNG, WebP) werden unterstützt.');
  }
  if (Number(file.size || 0) > MAX_IMAGE_FILE_BYTES) {
    throw new Error(`Bild „${file.name}“ ist größer als 15 MB.`);
  }
  const rawDataUrl = await readFileAsDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      id: makeId('pg'),
      name: file.name || `Seite ${fallbackIndex}`,
      mimeType: file.type || 'image/jpeg',
      dataUrl: rawDataUrl,
      sizeBytes: file.size || rawDataUrl.length,
      addedAt: new Date().toISOString(),
    };
  }

  try {
    const img = await new Promise((resolve, reject) => {
      const elImg = new Image();
      elImg.onload = () => resolve(elImg);
      elImg.onerror = reject;
      elImg.src = rawDataUrl;
    });
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      if (compressed && compressed.startsWith('data:image/')) {
        return {
          id: makeId('pg'),
          name: file.name || `Seite ${fallbackIndex}`,
          mimeType: 'image/jpeg',
          dataUrl: compressed,
          sizeBytes: Math.round((compressed.length * 3) / 4),
          addedAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fallback auf Original-DataURL
  }

  return {
    id: makeId('pg'),
    name: file.name || `Seite ${fallbackIndex}`,
    mimeType: file.type || 'image/jpeg',
    dataUrl: rawDataUrl,
    sizeBytes: file.size || rawDataUrl.length,
    addedAt: new Date().toISOString(),
  };
}

/* ============================ Multimodal Analysis ============================ */

export function parseSubmissionEvaluationJson(rawText, rules = []) {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  if (!cleaned) return null;

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        parsed = JSON.parse(cleaned.slice(first, last + 1));
      } catch {
        return null;
      }
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const ruleMap = new Map((rules || []).map((r) => [r.id, r]));
  const rawItems = Array.isArray(parsed.evaluations) ? parsed.evaluations : [];
  const items = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const res = item.result === 'hit' ? 'hit' : item.result === 'miss' ? 'miss' : null;
    if (!res) continue;
    const ruleId = typeof item.rule_id === 'string' && item.rule_id.trim() ? item.rule_id.trim() : 'general_grammar';
    const matchedRule = ruleMap.get(ruleId);
    items.push({
      rule_id: ruleId,
      ruleName: matchedRule?.name || String(item.rule_name || '').trim() || 'Allgemeine Grammatik',
      result: res,
      sentence: String(item.sentence || '').trim().slice(0, 420),
      correction: item.correction != null ? String(item.correction).trim().slice(0, 420) : '',
      note: item.note != null ? String(item.note).trim().slice(0, 420) : '',
    });
  }

  return {
    extractedText: String(parsed.extracted_text || '').trim().slice(0, 12000),
    summary: String(parsed.summary || '').trim().slice(0, 1000),
    items,
  };
}

function splitDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

/**
 * Analysiert einen Abgabe-Ordner (Bilder + optionaler Text), baut eine offene
 * Nutzer-Auswertung und speist passende Regel-Bewertungen direkt in den EWMA-Tracker ein.
 */
export async function analyzeSubmissionFolder(
  folder,
  { grammarTracker, getSettings, getRules, geminiCall = geminiGenerateContent } = {}
) {
  const rules = (typeof getRules === 'function' ? getRules() : grammarTracker?.getRules?.()) || [];
  const settings = (typeof getSettings === 'function' ? getSettings() : {}) || {};
  const apiKey = String(settings.geminiApiKey || '').trim();
  const hasPages = Array.isArray(folder.pages) && folder.pages.length > 0;
  const combinedManualText = [folder.notesText, folder.extractedText].filter(Boolean).join('\n\n').trim();
  const sourceId = `submission:${folder.id}`;

  // Pfad A: Multimodale Gemini-Vision-Analyse für Foto-Ordner (1..N Seiten gemeinsam!)
  if (hasGeminiAccess(settings) && (hasPages || combinedManualText)) {
    const ruleCatalog = rules
      .map((r) => `- ${r.id}: ${r.name}${r.description ? ` (${r.description})` : ''}`)
      .join('\n');
    const langLabel = folder.language === 'fr' ? 'Französisch' : 'Englisch';
    const catLabel = SUBMISSION_CATEGORY_LABELS[folder.category] || 'Abgabe';

    const prompt =
      `Du bist ein präziser ${langLabel}-Grammatik-Korrektor für die Oberstufe/Abitur.\n` +
      `Der Nutzer hat eine ${catLabel} mit dem Titel "${folder.title}" (${folder.pages.length} Seite(n)) eingereicht.\n` +
      `Aufgaben:\n` +
      `1. Transkribiere den geschriebenen Schülertext sauber aus allen Seiten in richtiger Reihenfolge als "extracted_text".\n` +
      `2. Schreibe eine kurze, konstruktive deutsche Gesamteinschätzung (2–3 Sätze) als "summary".\n` +
      `3. Liste ALLE relevanten Grammatik- und Ausdrucksfehler ("result": "miss") UND sauber angewandte Regeln ("result": "hit") in "evaluations" auf.\n` +
      `   Ordne jeden Eintrag möglichst exakt einer dieser Regel-IDs zu:\n${ruleCatalog || '(kein Katalog)'}\n` +
      `   Wenn ein Fehler zu keiner Regel-ID passt, nutze "rule_id": "general_grammar" und gib einen klaren deutschen "rule_name" an.\n` +
      `Antworte ausschließlich mit validem JSON:\n` +
      `{"extracted_text": string, "summary": string, "evaluations": [{"rule_id": string, "rule_name": string, "result": "miss"|"hit", "sentence": string, "correction": string, "note": string}]}`;

    const parts = [{ text: prompt }];
    if (combinedManualText) {
      parts.push({ text: `Zusätzlich eingegebener Text:\n${combinedManualText}` });
    }
    for (let i = 0; i < folder.pages.length; i++) {
      const split = splitDataUrl(folder.pages[i].dataUrl);
      if (split) {
        parts.push({ text: `Seite ${i + 1} (${folder.pages[i].name}):` });
        parts.push({ inlineData: { mimeType: split.mimeType, data: split.data } });
      }
    }

    try {
      const res = await geminiCall({
        apiKey,
        model: GEMINI_TEXT_MODELS[0],
        fallbackModels: GEMINI_TEXT_MODELS.slice(1),
        body: {
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        },
        timeoutMs: 32000,
      });

      if (res?.ok && res.text) {
        const parsed = parseSubmissionEvaluationJson(res.text, rules);
        if (parsed) {
          const tracked = grammarTracker?.recordEvaluations?.(parsed.items, {
            sourceId,
            sourceKind: 'klausur',
            weight: 1.0,
          }) || {
            applied: 0,
          };
          const mistakesCount = parsed.items.filter((i) => i.result === 'miss').length;
          const hitsCount = parsed.items.filter((i) => i.result === 'hit').length;
          const evaluation = {
            analyzedAt: new Date().toISOString(),
            provider: `Gemini Vision (${res.model || GEMINI_TEXT_MODELS[0]})`,
            summary:
              parsed.summary ||
              (mistakesCount > 0
                ? `${mistakesCount} konkrete Baustelle(n) erkannt und in dein Grammatik-Profil übernommen.`
                : 'Sauberer Text — keine kritischen Grammatikfehler gefunden.'),
            mistakesCount,
            hitsCount,
            trackedCount: tracked.applied || 0,
            items: parsed.items,
          };
          const updated = await saveGrammarSubmission({
            ...folder,
            extractedText: parsed.extractedText || folder.extractedText,
            evaluation,
          });
          return { ok: true, folder: updated, trackedCount: tracked.applied || 0 };
        }
      }
    } catch {
      // Fallback unten greift automatisch
    }
  }

  // Pfad B: Offline / Text-Fallback (oder wenn Gemini-Vision nicht verfügbar war)
  if (combinedManualText && grammarTracker?.analyzeAndTrack) {
    const ruleMap = new Map(rules.map((r) => [r.id, r]));
    const trackRes = await grammarTracker.analyzeAndTrack(combinedManualText, { sourceId });
    const rawEvals = trackRes?.data?.evaluations || [];
    const items = rawEvals.map((ev) => ({
      rule_id: ev.rule_id,
      ruleName: ruleMap.get(ev.rule_id)?.name || ev.rule_id,
      result: ev.result === 'hit' ? 'hit' : 'miss',
      sentence: ev.sentence || '',
      correction: ev.correction || '',
      note: ev.note || '',
    }));
    const mistakesCount = items.filter((i) => i.result === 'miss').length;
    const hitsCount = items.filter((i) => i.result === 'hit').length;
    const evaluation = {
      analyzedAt: new Date().toISOString(),
      provider: trackRes?.provider || 'Lokale Engine',
      summary:
        items.length > 0
          ? `${mistakesCount} Fehler und ${hitsCount} sichere Anwendungen erkannt und in den EWMA-Tracker übernommen.`
          : 'Keine bekannten Regel-Muster im Text gefunden. Für detaillierte Korrektur Gemini API-Key hinterlegen.',
      mistakesCount,
      hitsCount,
      trackedCount: trackRes?.applied || 0,
      items,
    };
    const updated = await saveGrammarSubmission({
      ...folder,
      extractedText: folder.extractedText || folder.notesText,
      evaluation,
    });
    return { ok: true, folder: updated, trackedCount: trackRes?.applied || 0 };
  }

  // Pfad C: Nur Fotos hochgeladen, aber kein Gemini API-Key hinterlegt
  const saved = await saveGrammarSubmission(folder);
  return {
    ok: false,
    needsApiKeyOrText: true,
    folder: saved,
    message:
      'Ordner & Bilder in IndexedDB gespeichert. Hinterlege einen Gemini API-Key (Einstellungen) für automatische Foto-Auswertung oder ergänze den Text im Ordner.',
  };
}

/* ============================ UI Controller ============================ */

/**
 * Erstellt die UI für Foto-/Text-Abgabe-Ordner im Grammatik-Bereich.
 */
export function createGrammarSubmissionsUi({
  grammarTracker,
  getSettings,
  getRules,
  onTracked,
  showToast,
}) {
  let folders = [];
  let loaded = false;
  let createOpen = false;
  let activeFolderId = null;
  let busyFolderId = null;
  let pendingPages = [];
  let draftTitle = '';
  let draftCategory = 'mediation';
  let draftLanguage = 'en';
  let draftText = '';
  let lastMountEl = null;

  async function refreshList() {
    folders = await listGrammarSubmissions();
    loaded = true;
    if (activeFolderId && !folders.some((f) => f.id === activeFolderId)) {
      activeFolderId = null;
    }
    if (lastMountEl) renderInto(lastMountEl);
  }

  function openImageLightbox(page) {
    if (!page?.dataUrl || typeof document === 'undefined') return;
    const overlay = el('div', 'gsub-lightbox');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', page.name || 'Seitenansicht');

    const box = el('div', 'gsub-lightbox-box');
    const head = el('div', 'gsub-lightbox-head');
    head.appendChild(el('strong', null, page.name || 'Abgabe-Seite'));
    const closeBtn = el('button', 'gsub-btn-ghost', 'Schließen');
    closeBtn.type = 'button';
    const close = () => overlay.remove();
    closeBtn.addEventListener('click', close);
    head.appendChild(closeBtn);
    box.appendChild(head);

    const img = document.createElement('img');
    img.className = 'gsub-lightbox-img';
    img.src = page.dataUrl;
    img.alt = page.name || 'Hochgeladene Seite';
    box.appendChild(img);

    overlay.appendChild(box);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    document.body.appendChild(overlay);
  }

  function renderCreateForm(container) {
    const form = el('div', 'gsub-create-panel');

    const grid = el('div', 'gsub-form-grid');

    const titleWrap = el('label', 'gsub-field');
    titleWrap.appendChild(el('span', 'gsub-field-label', 'Ordner-Name (z. B. Mediation)'));
    const titleInp = el('input', 'gsub-input');
    titleInp.type = 'text';
    titleInp.placeholder = 'z. B. Mediation: Digitalisierung Q2';
    titleInp.value = draftTitle;
    titleInp.addEventListener('input', () => {
      draftTitle = titleInp.value;
    });
    titleWrap.appendChild(titleInp);
    grid.appendChild(titleWrap);

    const catWrap = el('label', 'gsub-field');
    catWrap.appendChild(el('span', 'gsub-field-label', 'Aufgabentyp'));
    const catSel = el('select', 'gsub-input');
    for (const cat of SUBMISSION_CATEGORIES) {
      const opt = el('option', null, cat.label);
      opt.value = cat.id;
      if (cat.id === draftCategory) opt.selected = true;
      catSel.appendChild(opt);
    }
    catSel.addEventListener('change', () => {
      draftCategory = catSel.value;
    });
    catWrap.appendChild(catSel);
    grid.appendChild(catWrap);

    const langWrap = el('label', 'gsub-field');
    langWrap.appendChild(el('span', 'gsub-field-label', 'Sprache'));
    const langSel = el('select', 'gsub-input');
    for (const [code, label] of [
      ['en', 'Englisch'],
      ['fr', 'Französisch'],
    ]) {
      const opt = el('option', null, label);
      opt.value = code;
      if (code === draftLanguage) opt.selected = true;
      langSel.appendChild(opt);
    }
    langSel.addEventListener('change', () => {
      draftLanguage = langSel.value;
    });
    langWrap.appendChild(langSel);
    grid.appendChild(langWrap);

    form.appendChild(grid);

    // Multi-Bild-Upload
    const uploadWrap = el('div', 'gsub-upload-box');
    const uploadHead = el('div', 'gsub-upload-head');
    uploadHead.appendChild(
      el(
        'span',
        'gsub-field-label',
        `Fotos dieser Abgabe (${pendingPages.length}/${MAX_PAGES_PER_FOLDER} — werden im Ordner in IndexedDB gespeichert)`
      )
    );
    const fileLabel = el('label', 'gsub-file-btn', '+ Bilder auswählen');
    const fileInp = document.createElement('input');
    fileInp.type = 'file';
    fileInp.accept = 'image/*';
    fileInp.multiple = true;
    fileInp.className = 'gsub-file-hidden';
    fileInp.addEventListener('change', async () => {
      const files = Array.from(fileInp.files || []);
      fileInp.value = '';
      if (!files.length) return;
      const remaining = MAX_PAGES_PER_FOLDER - pendingPages.length;
      if (remaining <= 0) {
        showToast?.(`Maximal ${MAX_PAGES_PER_FOLDER} Seiten pro Ordner.`);
        return;
      }
      for (const f of files.slice(0, remaining)) {
        try {
          const page = await compressImageFileToPage(f, pendingPages.length + 1);
          pendingPages.push(page);
        } catch (err) {
          showToast?.(err?.message || 'Bild konnte nicht geladen werden.');
        }
      }
      renderInto(lastMountEl);
    });
    fileLabel.appendChild(fileInp);
    uploadHead.appendChild(fileLabel);
    uploadWrap.appendChild(uploadHead);

    if (pendingPages.length > 0) {
      const strip = el('div', 'gsub-thumb-strip');
      pendingPages.forEach((pg, idx) => {
        const tile = el('div', 'gsub-thumb-tile');
        const img = document.createElement('img');
        img.src = pg.dataUrl;
        img.alt = pg.name;
        img.addEventListener('click', () => openImageLightbox(pg));
        tile.appendChild(img);
        const cap = el('div', 'gsub-thumb-cap');
        cap.appendChild(el('span', null, `S. ${idx + 1}`));
        const rm = el('button', 'gsub-thumb-rm', '✕');
        rm.type = 'button';
        rm.setAttribute('aria-label', `Seite ${idx + 1} entfernen`);
        rm.addEventListener('click', () => {
          pendingPages = pendingPages.filter((p) => p.id !== pg.id);
          renderInto(lastMountEl);
        });
        cap.appendChild(rm);
        tile.appendChild(cap);
        strip.appendChild(tile);
      });
      uploadWrap.appendChild(strip);
    } else {
      uploadWrap.appendChild(
        el(
          'p',
          'gsub-hint',
          'Lade 1 bis 12 Fotos deiner geschriebenen Mediation/Klausur hoch — alle Seiten landen zusammen in genau einem Ordner.'
        )
      );
    }
    form.appendChild(uploadWrap);

    // Optionaler Text
    const textWrap = el('label', 'gsub-field');
    textWrap.appendChild(el('span', 'gsub-field-label', 'Optional: Text direkt einfügen (oder nur Fotos nutzen)'));
    const textArea = el('textarea', 'gsub-textarea');
    textArea.rows = 3;
    textArea.placeholder = 'Optionaler Text deiner Mediation / deines Essays…';
    textArea.value = draftText;
    textArea.addEventListener('input', () => {
      draftText = textArea.value;
    });
    textWrap.appendChild(textArea);
    form.appendChild(textWrap);

    const actions = el('div', 'gsub-actions');
    const cancelBtn = el('button', 'gsub-btn-ghost', 'Abbrechen');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => {
      createOpen = false;
      pendingPages = [];
      draftTitle = '';
      draftText = '';
      renderInto(lastMountEl);
    });
    const saveBtn = el(
      'button',
      'gsub-btn-primary',
      busyFolderId === '__new__' ? 'Wird ausgewertet…' : 'Ordner anlegen & auswerten'
    );
    saveBtn.type = 'button';
    saveBtn.disabled = busyFolderId === '__new__';
    saveBtn.addEventListener('click', async () => {
      if (pendingPages.length === 0 && !draftText.trim()) {
        showToast?.('Bitte mindestens ein Foto hochladen oder einen Text eingeben.');
        return;
      }
      const title =
        draftTitle.trim() ||
        `${SUBMISSION_CATEGORY_LABELS[draftCategory] || 'Abgabe'} (${formatShortDate(new Date().toISOString())})`;
      busyFolderId = '__new__';
      renderInto(lastMountEl);
      try {
        const created = await saveGrammarSubmission({
          title,
          category: draftCategory,
          language: draftLanguage,
          notesText: draftText.trim(),
          pages: pendingPages.slice(),
        });
        const result = await analyzeSubmissionFolder(created, {
          grammarTracker,
          getSettings,
          getRules,
        });
        folders = await listGrammarSubmissions();
        activeFolderId = result.folder.id;
        createOpen = false;
        pendingPages = [];
        draftTitle = '';
        draftText = '';
        if (result.ok) {
          showToast?.(
            result.trackedCount > 0
              ? `Ordner „${result.folder.title}“ ausgewertet & ${result.trackedCount} Signal(e) im Grammatik-Profil verbucht.`
              : `Ordner „${result.folder.title}“ ausgewertet.`
          );
          onTracked?.();
        } else {
          showToast?.(result.message || 'Ordner in IndexedDB gespeichert.');
        }
      } finally {
        busyFolderId = null;
        renderInto(lastMountEl);
      }
    });
    actions.appendChild(cancelBtn);
    actions.appendChild(saveBtn);
    form.appendChild(actions);

    container.appendChild(form);
  }

  function renderFolderDetail(container, folder) {
    const isBusy = busyFolderId === folder.id;
    const detail = el('div', 'gsub-detail');

    const topBar = el('div', 'gsub-detail-top');
    const backBtn = el('button', 'gsub-btn-ghost', '← Alle Ordner');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      activeFolderId = null;
      renderInto(lastMountEl);
    });
    topBar.appendChild(backBtn);

    const topActions = el('div', 'gsub-detail-actions');

    const addImgLabel = el('label', 'gsub-btn-secondary', '+ Seite');
    const addImgInp = document.createElement('input');
    addImgInp.type = 'file';
    addImgInp.accept = 'image/*';
    addImgInp.multiple = true;
    addImgInp.className = 'gsub-file-hidden';
    addImgInp.addEventListener('change', async () => {
      const files = Array.from(addImgInp.files || []);
      addImgInp.value = '';
      if (!files.length) return;
      const remaining = MAX_PAGES_PER_FOLDER - folder.pages.length;
      if (remaining <= 0) {
        showToast?.(`Maximal ${MAX_PAGES_PER_FOLDER} Seiten in diesem Ordner.`);
        return;
      }
      const nextPages = [...folder.pages];
      for (const f of files.slice(0, remaining)) {
        try {
          nextPages.push(await compressImageFileToPage(f, nextPages.length + 1));
        } catch (err) {
          showToast?.(err?.message || 'Bild übersprungen.');
        }
      }
      await saveGrammarSubmission({ ...folder, pages: nextPages });
      folders = await listGrammarSubmissions();
      showToast?.('Seite(n) zum Ordner hinzugefügt');
      renderInto(lastMountEl);
    });
    addImgLabel.appendChild(addImgInp);
    topActions.appendChild(addImgLabel);

    const reanalyzeBtn = el('button', 'gsub-btn-primary', isBusy ? 'Analysiert…' : 'Auswerten');
    reanalyzeBtn.type = 'button';
    reanalyzeBtn.disabled = isBusy;
    reanalyzeBtn.addEventListener('click', async () => {
      busyFolderId = folder.id;
      renderInto(lastMountEl);
      try {
        const res = await analyzeSubmissionFolder(folder, {
          grammarTracker,
          getSettings,
          getRules,
        });
        folders = await listGrammarSubmissions();
        if (res.ok) {
          showToast?.(
            res.trackedCount > 0
              ? `Auswertung aktualisiert (${res.trackedCount} Signal(e) im EWMA-Tracker)`
              : 'Auswertung aktualisiert'
          );
          onTracked?.();
        } else {
          showToast?.(res.message || 'Für Bild-Auswertung Gemini API-Key hinterlegen oder Text ergänzen.');
        }
      } finally {
        busyFolderId = null;
        renderInto(lastMountEl);
      }
    });
    topActions.appendChild(reanalyzeBtn);

    const delBtn = el('button', 'gsub-btn-danger', 'Löschen');
    delBtn.type = 'button';
    delBtn.disabled = isBusy;
    delBtn.addEventListener('click', async () => {
      await deleteGrammarSubmission(folder.id);
      activeFolderId = null;
      folders = await listGrammarSubmissions();
      showToast?.(`Ordner „${folder.title}“ gelöscht`);
      renderInto(lastMountEl);
    });
    topActions.appendChild(delBtn);

    topBar.appendChild(topActions);
    detail.appendChild(topBar);

    const header = el('div', 'gsub-detail-head');
    header.appendChild(el('h4', 'gsub-detail-title', folder.title));
    header.appendChild(
      el(
        'p',
        'gsub-detail-meta',
        `${SUBMISSION_CATEGORY_LABELS[folder.category] || folder.category} · ${
          folder.language === 'fr' ? 'Französisch' : 'Englisch'
        } · ${folder.pages.length} Bild(er) · ${formatShortDate(folder.createdAt)}`
      )
    );
    detail.appendChild(header);

    // Seiten-Galerie
    if (folder.pages.length > 0) {
      const strip = el('div', 'gsub-thumb-strip');
      folder.pages.forEach((pg, idx) => {
        const tile = el('div', 'gsub-thumb-tile');
        const img = document.createElement('img');
        img.src = pg.dataUrl;
        img.alt = pg.name;
        img.title = 'Zum Vergrößern tippen';
        img.addEventListener('click', () => openImageLightbox(pg));
        tile.appendChild(img);
        const cap = el('div', 'gsub-thumb-cap');
        cap.appendChild(el('span', null, `Seite ${idx + 1}`));
        const rm = el('button', 'gsub-thumb-rm', '✕');
        rm.type = 'button';
        rm.setAttribute('aria-label', `Seite ${idx + 1} löschen`);
        rm.addEventListener('click', async () => {
          const nextPages = folder.pages.filter((p) => p.id !== pg.id);
          await saveGrammarSubmission({ ...folder, pages: nextPages });
          folders = await listGrammarSubmissions();
          renderInto(lastMountEl);
        });
        cap.appendChild(rm);
        tile.appendChild(cap);
        strip.appendChild(tile);
      });
      detail.appendChild(strip);
    }

    // Offene Auswertung für den Nutzer
    const evalBox = el('div', 'gsub-eval-box');
    evalBox.appendChild(el('h5', 'gsub-section-label', 'Offene Auswertung & Fehleranalyse'));

    if (!folder.evaluation) {
      evalBox.appendChild(
        el(
          'p',
          'gsub-hint',
          'Noch nicht ausgewertet. Klicke oben auf „Auswerten“, um Fehler sichtbar zu machen und direkt in deinen Grammatik-Algorithmus einzuspeisen.'
        )
      );
    } else {
      const ev = folder.evaluation;
      const summaryCard = el('div', 'gsub-summary-card');
      summaryCard.appendChild(el('p', 'gsub-summary-text', ev.summary || 'Auswertung abgeschlossen.'));
      const stats = el('div', 'gsub-summary-stats');
      stats.appendChild(el('span', 'gsub-stat-miss', `${ev.mistakesCount || 0} Fehler`));
      stats.appendChild(el('span', 'gsub-stat-hit', `${ev.hitsCount || 0} richtig angewandt`));
      stats.appendChild(
        el(
          'span',
          'gsub-stat-meta',
          `${ev.trackedCount || 0} im EWMA-Profil · ${ev.provider || 'Analyzer'}`
        )
      );
      summaryCard.appendChild(stats);
      evalBox.appendChild(summaryCard);

      const items = Array.isArray(ev.items) ? ev.items : [];
      const misses = items.filter((i) => i.result === 'miss');
      const hits = items.filter((i) => i.result === 'hit');

      if (misses.length > 0) {
        const missList = el('div', 'gsub-mistake-list');
        for (const item of misses) {
          const card = el('div', 'gsub-mistake-card');
          const top = el('div', 'gsub-mistake-top');
          top.appendChild(el('span', 'gsub-rule-tag', item.ruleName || item.rule_id));
          top.appendChild(el('span', 'gsub-miss-tag', 'Fehler'));
          card.appendChild(top);
          if (item.sentence) {
            const wrong = el('p', 'gsub-sentence-wrong');
            wrong.appendChild(el('strong', null, 'Geschrieben: '));
            wrong.appendChild(document.createTextNode(item.sentence));
            card.appendChild(wrong);
          }
          if (item.correction) {
            const corr = el('p', 'gsub-sentence-corr');
            corr.appendChild(el('strong', null, 'Besser: '));
            corr.appendChild(document.createTextNode(item.correction));
            card.appendChild(corr);
          }
          if (item.note) {
            card.appendChild(el('p', 'gsub-mistake-note', item.note));
          }
          missList.appendChild(card);
        }
        evalBox.appendChild(missList);
      } else {
        evalBox.appendChild(el('p', 'gsub-hint', 'Keine Grammatikfehler in dieser Abgabe gefunden.'));
      }

      if (hits.length > 0) {
        const details = el('details', 'gsub-details');
        details.appendChild(el('summary', null, `Bereits sicher angewandt (${hits.length})`));
        const hitList = el('ul', 'gsub-hit-list');
        for (const h of hits) {
          const li = el('li', null);
          li.appendChild(el('strong', null, `${h.ruleName || h.rule_id}: `));
          li.appendChild(document.createTextNode(h.sentence || h.note || 'Korrekt eingesetzt'));
          hitList.appendChild(li);
        }
        details.appendChild(hitList);
        evalBox.appendChild(details);
      }
    }
    detail.appendChild(evalBox);

    // Erkannter / manueller Text (editierbar für Nachanalyse)
    const textDetails = el('details', 'gsub-details');
    textDetails.appendChild(
      el(
        'summary',
        null,
        folder.extractedText || folder.notesText
          ? 'Text im Ordner anzeigen / bearbeiten'
          : 'Text manuell ergänzen (für Offline-Auswertung)'
      )
    );
    const ta = el('textarea', 'gsub-textarea');
    ta.rows = 4;
    ta.value = folder.extractedText || folder.notesText || '';
    ta.placeholder = 'Transkribierter oder selbst eingefügter Text dieser Abgabe…';
    textDetails.appendChild(ta);
    const saveTextBtn = el('button', 'gsub-btn-secondary', 'Text speichern & neu auswerten');
    saveTextBtn.type = 'button';
    saveTextBtn.disabled = isBusy;
    saveTextBtn.addEventListener('click', async () => {
      busyFolderId = folder.id;
      renderInto(lastMountEl);
      try {
        const updated = await saveGrammarSubmission({
          ...folder,
          notesText: ta.value.trim(),
          extractedText: ta.value.trim(),
        });
        const res = await analyzeSubmissionFolder(updated, {
          grammarTracker,
          getSettings,
          getRules,
        });
        folders = await listGrammarSubmissions();
        if (res.ok) {
          showToast?.('Text gespeichert & im Grammatik-Profil ausgewertet');
          onTracked?.();
        }
      } finally {
        busyFolderId = null;
        renderInto(lastMountEl);
      }
    });
    textDetails.appendChild(saveTextBtn);
    detail.appendChild(textDetails);

    container.appendChild(detail);
  }

  function renderInto(mountEl) {
    if (!mountEl) return;
    lastMountEl = mountEl;

    if (!loaded) {
      refreshList();
    }

    const wrap = el('div', 'gsub-wrap');

    const head = el('div', 'gsub-head');
    const titleBox = el('div', null);
    titleBox.appendChild(el('h4', 'gsub-title', 'Geschriebene Texte & Foto-Ordner'));
    titleBox.appendChild(
      el(
        'p',
        'gsub-subtitle',
        'Mediation, Essay oder Klausur abfotografieren — Fehler bleiben im Ordner sichtbar und fließen direkt in dein Profil.'
      )
    );
    head.appendChild(titleBox);

    if (!activeFolderId) {
      const addBtn = el('button', 'gsub-btn-primary', createOpen ? 'Schließen' : '+ Neuer Ordner');
      addBtn.type = 'button';
      addBtn.addEventListener('click', () => {
        createOpen = !createOpen;
        renderInto(mountEl);
      });
      head.appendChild(addBtn);
    }
    wrap.appendChild(head);

    if (activeFolderId) {
      const active = folders.find((f) => f.id === activeFolderId);
      if (active) {
        renderFolderDetail(wrap, active);
      } else {
        activeFolderId = null;
      }
    }

    if (!activeFolderId) {
      if (createOpen) {
        renderCreateForm(wrap);
      }

      if (folders.length === 0) {
        wrap.appendChild(
          el(
            'p',
            'gsub-empty',
            'Noch keine Abgabe-Ordner angelegt. Lade z. B. 2–3 Fotos deiner letzten Mediation in einen Ordner hoch.'
          )
        );
      } else {
        const list = el('div', 'gsub-folder-grid');
        for (const folder of folders) {
          const btn = el('button', 'gsub-folder-card');
          btn.type = 'button';
          btn.addEventListener('click', () => {
            activeFolderId = folder.id;
            createOpen = false;
            renderInto(mountEl);
          });

          const rowTop = el('div', 'gsub-folder-top');
          rowTop.appendChild(el('span', 'gsub-folder-name', folder.title));
          rowTop.appendChild(
            el(
              'span',
              'gsub-folder-cat',
              `${SUBMISSION_CATEGORY_LABELS[folder.category] || folder.category} · ${folder.language.toUpperCase()}`
            )
          );
          btn.appendChild(rowTop);

          const rowMeta = el('div', 'gsub-folder-meta');
          rowMeta.appendChild(el('span', null, `${folder.pages.length} Bild(er)`));
          if (folder.evaluation) {
            const missN = folder.evaluation.mistakesCount || 0;
            rowMeta.appendChild(
              el(
                'span',
                missN > 0 ? 'gsub-meta-miss' : 'gsub-meta-ok',
                missN > 0 ? `${missN} Fehler offen` : 'Fehlerfrei ausgewertet'
              )
            );
          } else {
            rowMeta.appendChild(el('span', null, 'Noch nicht ausgewertet'));
          }
          rowMeta.appendChild(el('span', null, formatShortDate(folder.createdAt)));
          btn.appendChild(rowMeta);

          list.appendChild(btn);
        }
        wrap.appendChild(list);
      }
    }

    mountEl.replaceChildren(wrap);
  }

  return {
    render: renderInto,
    refresh: refreshList,
  };
}

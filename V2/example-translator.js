/**
 * example-translator.js — Anklickbare Wort-Übersetzung für Beispielsätze (wie im Reader)
 *
 * - Zerlegt Beispielsätze in anklickbare Wort-Buttons (`.ex-tok-word`) unter Beibehaltung
 *   der Zielwort-Hervorhebung (`<mark>`).
 * - Übersetzt angetippte Wörter blitzschnell über:
 *     1. Lokalen Vokabel-Pool (`getAllVocab`) — sofort & offline
 *     2. Persistenten localStorage-Cache (`vocabeln_example_word_trans_v1`)
 *     3. Kostenlosen `/api/translate`-Proxy
 *     4. Gemini-Flash-Fallback (falls API-Key vorhanden)
 * - Popover wird ausschließlich sicher via DOM-API (`createElement`/`textContent`) gerendert
 *   und stoppt Event-Bubbling, damit Karten niemals versehentlich umgedreht oder gewischt werden.
 */

import { geminiGenerateContent, hasGeminiAccess, GEMINI_FAST_TEXT_MODELS } from './gemini-client.js';
import { normalizeLangCode } from './languages/registry.js';
import { findVocabByLemma } from './lemma-service.js';

export const EXAMPLE_WORD_TRANS_CACHE_KEY = 'vocabeln_example_word_trans_v1';
const MAX_CACHE_ENTRIES = 600;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanLookupToken(word) {
  return String(word || '')
    .trim()
    .replace(/^['’"„“«»()[\],.;:!?—–-]+|['’"„“«»()[\],.;:!?—–-]+$/g, '');
}

/**
 * Zerlegt einen Beispielsatz in Wort- und Nicht-Wort-Tokens und markiert das Zielwort.
 */
export function tokenizeExampleSentence(sentence, targetWord = '') {
  const text = String(sentence || '');
  if (!text) return [];
  const normTarget = cleanLookupToken(targetWord).toLowerCase();
  const targetParts = normTarget ? normTarget.split(/\s+/).filter((p) => p.length >= 2) : [];

  const tokens = [];
  const regex = /([\p{L}]+(?:['’-][\p{L}]+)*)|([^\p{L}]+)/gu;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) {
      const raw = match[1];
      const low = raw.toLowerCase();
      const isTarget =
        Boolean(normTarget) &&
        (low === normTarget ||
          (normTarget.length >= 4 && low.startsWith(normTarget.slice(0, Math.max(4, normTarget.length - 1)))) ||
          targetParts.includes(low));
      tokens.push({ type: 'word', text: raw, lookup: cleanLookupToken(raw), isTarget });
    } else if (match[2]) {
      tokens.push({ type: 'sep', text: match[2] });
    }
  }
  return tokens;
}

/**
 * Rendert einen Beispielsatz als anklickbare Wort-Chips (`.ex-tok-word`),
 * kompatibel mit `.example-text` (Neue Vokabeln) und `.dl-answer-example` (Tagesrunde).
 */
export function renderClickableExampleHtml(sentence, targetWord = '', lang = 'en') {
  const safeLang = normalizeLangCode(lang || 'en');
  const tokens = tokenizeExampleSentence(sentence, targetWord);
  if (!tokens.length) return '';
  return tokens
    .map((tok) => {
      if (tok.type !== 'word' || !tok.lookup) return escapeHtml(tok.text);
      const inner = tok.isTarget ? `<mark>${escapeHtml(tok.text)}</mark>` : escapeHtml(tok.text);
      return `<button type="button" class="ex-tok-word${tok.isTarget ? ' is-target' : ''}" data-ex-word="${escapeHtml(
        tok.lookup
      )}" data-ex-lang="${escapeHtml(safeLang)}" title="Tippen zum Übersetzen">${inner}</button>`;
    })
    .join('');
}

/* ============================ Translation Lookup ============================ */

function readTransCache(storage) {
  const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) return {};
  try {
    const raw = s.getItem(EXAMPLE_WORD_TRANS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeTransCache(cache, storage) {
  const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) return;
  try {
    const entries = Object.entries(cache);
    const trimmed =
      entries.length > MAX_CACHE_ENTRIES
        ? Object.fromEntries(entries.slice(-MAX_CACHE_ENTRIES))
        : cache;
    s.setItem(EXAMPLE_WORD_TRANS_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota
  }
}

export function findLocalVocabMatch(word, lang, vocabList = []) {
  const clean = cleanLookupToken(word).toLowerCase();
  if (!clean || !Array.isArray(vocabList) || !vocabList.length) return null;
  const targetLang = normalizeLangCode(lang || 'en');

  // Exakter Treffer zuerst (gleiche Sprache bevorzugt)
  const exactSameLang = vocabList.find(
    (v) =>
      v &&
      normalizeLangCode(v.language || 'en') === targetLang &&
      cleanLookupToken(v.word).toLowerCase() === clean
  );
  if (exactSameLang) return exactSameLang;

  const exactAny = vocabList.find((v) => v && cleanLookupToken(v.word).toLowerCase() === clean);
  if (exactAny) return exactAny;

  // UPG-L6: Gemeinsames Grundformen-Modul (inkl. unregelmäßiger Formen wie ran -> run, fait -> faire)
  const lemmaHit = findVocabByLemma(clean, vocabList, targetLang);
  if (lemmaHit) return lemmaHit;

  // Fallback: Einfache Flexions-Normalisierung (Plural -s/-es, Past -ed, -ing)
  const stems = [];
  if (clean.endsWith('ies') && clean.length > 4) stems.push(`${clean.slice(0, -3)}y`);
  if (clean.endsWith('ing') && clean.length > 5) {
    stems.push(clean.slice(0, -3), `${clean.slice(0, -3)}e`);
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    stems.push(clean.slice(0, -2), clean.slice(0, -1));
  }
  if (clean.endsWith('es') && clean.length > 4) stems.push(clean.slice(0, -2));
  if (clean.endsWith('s') && clean.length > 3) stems.push(clean.slice(0, -1));

  for (const st of stems) {
    const hit = vocabList.find(
      (v) =>
        v &&
        normalizeLangCode(v.language || 'en') === targetLang &&
        cleanLookupToken(v.word).toLowerCase() === st
    );
    if (hit) return hit;
  }
  return null;
}

export async function lookupExampleWordTranslation(
  word,
  lang = 'en',
  { getAllVocab, getSettings, fetchImpl = typeof fetch === 'function' ? fetch : null, storage } = {}
) {
  const clean = cleanLookupToken(word);
  if (!clean) return { ok: false, word: '', translation: '', source: '' };

  const safeLang = normalizeLangCode(lang || 'en');
  const vocabList = (typeof getAllVocab === 'function' ? getAllVocab() : []) || [];
  const localHit = findLocalVocabMatch(clean, safeLang, vocabList);
  if (localHit?.translation) {
    return {
      ok: true,
      word: clean,
      translation: localHit.translation,
      pos: localHit.pos || '',
      level: localHit.level || '',
      vocabId: localHit.id,
      inVocab: true,
      source: 'Wortschatz',
    };
  }

  const cacheKey = `${safeLang}::${clean.toLowerCase()}`;
  const cache = readTransCache(storage);
  if (cache[cacheKey]?.translation) {
    return {
      ok: true,
      word: clean,
      translation: cache[cacheKey].translation,
      inVocab: false,
      source: cache[cacheKey].source || 'Gespeichert',
    };
  }

  // Online-Übersetzung über lokalen Proxy /api/translate
  if (fetchImpl) {
    try {
      const url = `/api/translate?q=${encodeURIComponent(clean)}&sl=${encodeURIComponent(safeLang)}&tl=de`;
      const res = await fetchImpl(url);
      if (res?.ok) {
        const data = await res.json();
        const translation = String(data?.translation || '').trim();
        if (translation) {
          cache[cacheKey] = { translation, source: data.provider || 'Übersetzer' };
          writeTransCache(cache, storage);
          return {
            ok: true,
            word: clean,
            translation,
            inVocab: false,
            source: data.provider || 'Übersetzer',
          };
        }
      }
    } catch {
      // Weiter zum Gemini-Fallback
    }
  }

  // Gemini-Fallback falls API-Key konfiguriert
  const settings = (typeof getSettings === 'function' ? getSettings() : {}) || {};
  const apiKey = String(settings.geminiApiKey || '').trim();
  if (hasGeminiAccess(settings)) {
    try {
      const res = await geminiGenerateContent({
        apiKey,
        model: GEMINI_FAST_TEXT_MODELS[0],
        fallbackModels: GEMINI_FAST_TEXT_MODELS.slice(1),
        body: {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Übersetze das ${safeLang === 'fr' ? 'französische' : 'englische'} Wort "${clean}" knapp ins Deutsche (1–3 passende Bedeutungen, keine Erklärung, nur die Übersetzung).`,
                },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 32, temperature: 0.1 },
        },
        timeoutMs: 9000,
      });
      const translation = String(res?.text || '').trim().replace(/^["„]+|["“]+$/g, '');
      if (res?.ok && translation) {
        cache[cacheKey] = { translation, source: 'Gemini' };
        writeTransCache(cache, storage);
        return { ok: true, word: clean, translation, inVocab: false, source: 'Gemini' };
      }
    } catch {
      // Offline
    }
  }

  return {
    ok: false,
    word: clean,
    translation: 'Offline — keine Übersetzung gefunden',
    inVocab: false,
    source: 'Offline',
  };
}

/* ============================ Popover Controller ============================ */

let activePopoverEl = null;
let activeOutsideHandler = null;
let activeEscHandler = null;

export function closeExampleWordPopover() {
  if (activePopoverEl) {
    activePopoverEl.remove();
    activePopoverEl = null;
  }
  if (activeOutsideHandler) {
    document.removeEventListener('pointerdown', activeOutsideHandler, true);
    activeOutsideHandler = null;
  }
  if (activeEscHandler) {
    document.removeEventListener('keydown', activeEscHandler, true);
    activeEscHandler = null;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/**
 * Aktiviert Klick-Übersetzung auf allen `.ex-tok-word`-Buttons innerhalb von `rootEl`.
 */
export function installExampleWordPopover(
  rootEl,
  { getAllVocab, getSettings, onSpeak, onAddWord, showToast } = {}
) {
  if (!rootEl || typeof document === 'undefined') return;
  if (rootEl.__exWordPopoverBound) return;
  rootEl.__exWordPopoverBound = true;

  rootEl.addEventListener('click', async (e) => {
    const btn = e.target?.closest?.('.ex-tok-word');
    if (!btn || !rootEl.contains(btn)) return;
    e.preventDefault();
    e.stopPropagation();

    const word = btn.dataset.exWord || btn.textContent || '';
    const lang = btn.dataset.exLang || 'en';
    if (!word.trim()) return;

    closeExampleWordPopover();

    const pop = el('div', 'ex-word-popover');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `Übersetzung für ${word}`);

    const head = el('div', 'ex-pop-head');
    const wordGroup = el('div', 'ex-pop-word-group');
    wordGroup.appendChild(el('strong', 'ex-pop-word', word));
    wordGroup.appendChild(el('span', 'ex-pop-lang', lang.toUpperCase()));
    head.appendChild(wordGroup);

    const closeBtn = el('button', 'ex-pop-close', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Schließen');
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeExampleWordPopover();
    });
    head.appendChild(closeBtn);
    pop.appendChild(head);

    const transEl = el('p', 'ex-pop-trans', 'Übersetze…');
    pop.appendChild(transEl);

    const metaEl = el('div', 'ex-pop-meta', '');
    pop.appendChild(metaEl);

    const actions = el('div', 'ex-pop-actions');
    const speakBtn = el('button', 'ex-pop-btn', 'Anhören');
    speakBtn.type = 'button';
    speakBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onSpeak?.(word, lang);
    });
    actions.appendChild(speakBtn);

    const addBtn = el('button', 'ex-pop-btn ex-pop-btn--primary', '+ Speichern');
    addBtn.type = 'button';
    addBtn.disabled = true;
    actions.appendChild(addBtn);

    pop.appendChild(actions);
    document.body.appendChild(pop);
    activePopoverEl = pop;

    // Positioniere Popover sauber am angetippten Wort (innerhalb des Viewports)
    const rect = btn.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const pad = 12;
    let left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(pad, Math.min(window.innerWidth - popRect.width - pad, left));
    let top = rect.bottom + 8;
    if (top + popRect.height > window.innerHeight - pad) {
      top = Math.max(pad, rect.top - popRect.height - 8);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    activeOutsideHandler = (ev) => {
      if (!pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) {
        closeExampleWordPopover();
      }
    };
    activeEscHandler = (ev) => {
      if (ev.key === 'Escape') closeExampleWordPopover();
    };
    document.addEventListener('pointerdown', activeOutsideHandler, true);
    document.addEventListener('keydown', activeEscHandler, true);

    const result = await lookupExampleWordTranslation(word, lang, { getAllVocab, getSettings });
    if (activePopoverEl !== pop) return;

    transEl.textContent = result.translation;
    const metaParts = [result.source];
    if (result.pos) metaParts.push(result.pos);
    if (result.level) metaParts.push(result.level);
    metaEl.textContent = metaParts.filter(Boolean).join(' · ');

    if (result.inVocab) {
      addBtn.textContent = 'Bereits im Deck';
      addBtn.disabled = true;
    } else if (result.ok && typeof onAddWord === 'function') {
      addBtn.disabled = false;
      addBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const sentenceText = btn.closest('.example-text, .dl-answer-example')?.textContent || '';
        onAddWord({
          word: result.word,
          translation: result.translation,
          language: lang,
          example: sentenceText.replace(/^[„"«]+|[“"»]+$/g, '').trim(),
        });
        addBtn.textContent = 'Gespeichert ✓';
        addBtn.disabled = true;
        showToast?.(`„${result.word}“ gespeichert`);
      });
    } else {
      addBtn.hidden = true;
    }
  });
}

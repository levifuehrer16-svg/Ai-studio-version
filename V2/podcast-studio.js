/**
 * podcast-studio.js — Zweistufiger Custom-Podcast-Baukasten, Blutegel-Mischung & Kurs-Chat-Werkzeuge
 *
 * Ermöglicht:
 *  1. Blutegel- / Sorgenkinder-Erkennung aus FSRS- & Tagesrunden-Fortschritt (getLeechVocabItems)
 *  2. Gezieltes Einmischen von Blutegeln in jede Podcast-Quelle (mixPodcastVocabPool)
 *  3. Stufe 1: Editierbarer Regie-Prompt (buildPodcastDirectorPrompt)
 *  4. Stufe 2: KI-Skript-Parsing & Offline-Fallback (parseCustomPodcastScriptJson, buildOfflineCustomPodcastScript)
 *  5. Strukturierte Werkzeug-Direktiven für den Kurs-Chat (parseAssistantPodcastTools)
 */

import { isSevereFsrsTroublemaker } from './sweet-spot.js';
import { getLanguageMeta, normalizeLangCode, resolveTtsLocale } from './languages/registry.js';

export const PODCAST_STUDIO_STYLES = [
  {
    id: 'report_narrative',
    label: 'Referat / Bericht (natürlich eingebettet)',
    description: 'Bettet alle Vokabeln fließend in einen zusammenhängenden Vortrag oder Bericht ein — statt trockener Abfrage.',
  },
  {
    id: 'calm_coach',
    label: 'Ruhiger Sprach-Coach',
    description: 'Klare Aussprache, kompakte Erklärungen, kurze Nachsprechpausen.',
  },
  {
    id: 'leech_drill',
    label: 'Blutegel-Fokus (Tiefen-Drill)',
    description: 'Hartnäckige Wörter mehrfach variiert mit Eselsbrücken und Kontrasten.',
  },
  {
    id: 'story_context',
    label: 'Mini-Geschichte & Kontext',
    description: 'Verwebt alle Wörter in eine zusammenhängende, bildhafte Kurzgeschichte.',
  },
  {
    id: 'abitur_debate',
    label: 'Abitur-Debatte & Essay',
    description: 'Gehobenes Register, Argumentations-Bausteine und feine Nuancen.',
  },
];

function normalizeWordItem(w, extra = {}) {
  if (!w || !w.word) return null;
  const lang = normalizeLangCode(w.language || 'en');
  return {
    id: String(w.id || `${lang}_${String(w.word).toLowerCase()}`),
    word: String(w.word).trim(),
    translation: String(w.translation || w.meaning_de || '').trim(),
    example: String(w.example || w.reference_sentence || '').trim(),
    exampleDe: String(w.exampleDe || '').trim(),
    mnemonic: String(w.mnemonic || '').trim(),
    pos: String(w.pos || '').trim(),
    level: String(w.level || '').trim(),
    ipa: String(w.ipa || w.phonetic || '').trim(),
    synonyms: Array.isArray(w.synonyms) ? w.synonyms.filter(Boolean) : [],
    language: lang,
    isLeech: Boolean(extra.isLeech ?? w.isLeech),
    lapses: Number(extra.lapses ?? w.lapses ?? 0) || 0,
    leechScore: Number(extra.leechScore ?? w.leechScore ?? 0) || 0,
  };
}

/**
 * Findet und rankt alle FSRS-Blutegel / Sorgenkinder aus Hauptfortschritt und Tagesrunde.
 */
export function extractLeechVocabItems({
  allVocab = [],
  frenchVocab = [],
  progressMap = {},
  dailyLoopSrsMap = {},
  maxCount = 24,
} = {}) {
  const byId = new Map();
  for (const w of allVocab || []) {
    if (w?.id && !byId.has(w.id)) byId.set(w.id, w);
  }
  for (const w of frenchVocab || []) {
    if (w?.id && !byId.has(w.id)) byId.set(w.id, w);
  }

  const ranked = [];
  for (const w of byId.values()) {
    const p = progressMap?.[w.id] || null;
    const loopCard = dailyLoopSrsMap?.[w.id] || null;
    const fsrs = p?.fsrs || null;
    const lapses = Math.max(Number(fsrs?.lapses) || 0, Number(loopCard?.lapses) || 0);
    const wrong = Math.max(Number(p?.wrong) || 0, Number(loopCard?.wrong) || 0);
    const difficulty = Math.max(Number(fsrs?.difficulty) || 0, Number(loopCard?.difficulty) || 0);
    const flaggedLeech = Boolean(fsrs?.leech || loopCard?.leech);
    const severe =
      isSevereFsrsTroublemaker(p) ||
      flaggedLeech ||
      lapses >= 2 ||
      (wrong >= 2 && difficulty >= 6.8);
    if (!severe) continue;

    const urgency =
      (isSevereFsrsTroublemaker(p) ? 4 : 0) +
      (flaggedLeech ? 6 : 0) +
      lapses * 2.5 +
      wrong * 1.2 +
      (difficulty >= 7.5 ? 2 : 0) +
      difficulty * 0.35;

    const normalized = normalizeWordItem(w, {
      isLeech: true,
      lapses: Math.max(lapses, wrong),
      leechScore: Number(urgency.toFixed(2)),
    });
    if (normalized) ranked.push(normalized);
  }

  ranked.sort((a, b) => b.leechScore - a.leechScore || b.lapses - a.lapses || a.word.localeCompare(b.word));
  return ranked.slice(0, Math.max(1, Number(maxCount) || 24));
}

/**
 * Mischt Blutegel gezielt und gleichmäßig in eine Basis-Vokabelliste ein (ohne Duplikate).
 */
export function mixPodcastVocabPool({
  baseItems = [],
  leechItems = [],
  includeLeeches = true,
  leechRatio = 0.35,
  maxWords = 15,
} = {}) {
  const cap = Math.max(1, Math.min(40, Number(maxWords) || 15));
  const cleanLeeches = (leechItems || []).map((w) => normalizeWordItem(w, { isLeech: true })).filter(Boolean);
  const leechIdSet = new Set(cleanLeeches.map((w) => w.id));
  const cleanBase = (baseItems || [])
    .map((w) => normalizeWordItem(w, { isLeech: Boolean(w?.isLeech || leechIdSet.has(w?.id)) }))
    .filter(Boolean);

  if (!includeLeeches || cleanLeeches.length === 0) {
    return cleanBase.slice(0, cap);
  }

  const ratio = Math.max(0, Math.min(1, Number(leechRatio) || 0));
  if (ratio >= 0.99 || cleanBase.length === 0) {
    return cleanLeeches.slice(0, cap);
  }
  if (ratio <= 0.01) {
    return cleanBase.slice(0, cap);
  }

  const targetLeechCount = Math.min(cleanLeeches.length, Math.max(1, Math.round(cap * ratio)));
  const pickedLeeches = cleanLeeches.slice(0, targetLeechCount);
  const usedIds = new Set(pickedLeeches.map((w) => w.id));
  const nonLeechBase = cleanBase.filter((w) => !usedIds.has(w.id));
  const pickedBase = nonLeechBase.slice(0, Math.max(0, cap - pickedLeeches.length));

  // Gleichmäßig verzahnen, damit Blutegel über die gesamte Episode verteilt ankern
  const mixed = [];
  const total = pickedBase.length + pickedLeeches.length;
  let bi = 0;
  let li = 0;
  for (let i = 0; i < total; i++) {
    const wantLeech =
      li < pickedLeeches.length &&
      (bi >= pickedBase.length || (li + 1) / (pickedLeeches.length + 1) <= (i + 1) / (total + 1));
    if (wantLeech) {
      mixed.push(pickedLeeches[li++]);
    } else if (bi < pickedBase.length) {
      mixed.push(pickedBase[bi++]);
    }
  }
  return mixed.slice(0, cap);
}

/**
 * Stufe 1: Erzeugt einen transparenten, frei bearbeitbaren Regie-Prompt für den eigenen Podcast.
 */
export function buildPodcastDirectorPrompt({
  items = [],
  title = '',
  style = 'calm_coach',
  focusNote = '',
  includeLeeches = true,
  durationMin = 5,
  customGlobalContext = '',
} = {}) {
  const styleMeta = PODCAST_STUDIO_STYLES.find((s) => s.id === style) || PODCAST_STUDIO_STYLES[0];
  const leechCount = items.filter((it) => it.isLeech).length;
  const wordLines = items.map((it, idx) => {
    const tag = it.isLeech ? ' [BLUTEGEL — besonders gründlich verankern]' : '';
    const langTag = String(it.language || 'en').toUpperCase();
    const extra = [it.example ? `Beispiel: ${it.example}` : '', it.mnemonic ? `Merkhilfe: ${it.mnemonic}` : '']
      .filter(Boolean)
      .join(' | ');
    return `${idx + 1}. [${langTag}] ${it.word} = ${it.translation}${tag}${extra ? ` (${extra})` : ''}`;
  });

  const lines = [
    `Erstelle ein maßgeschneidertes Vokabel-Podcast-Skript für Index OS.`,
    `Titel-Wunsch: ${String(title || '').trim() || `Persönlicher Lern-Podcast (${styleMeta.label})`}`,
    `Stil: ${styleMeta.label} — ${styleMeta.description}`,
    `Ziel-Dauer: ca. ${Math.max(2, Math.min(20, Number(durationMin) || 5))} Minuten (${items.length} Wörter, davon ${leechCount} Blutegel/Sorgenkinder).`,
  ];

  if (focusNote && String(focusNote).trim()) {
    lines.push(`Eigene Anweisung / Thema: ${String(focusNote).trim()}`);
  }
  if (customGlobalContext && String(customGlobalContext).trim()) {
    lines.push(`Allgemeiner Lernkontext: ${String(customGlobalContext).trim()}`);
  }
  if (style === 'report_narrative') {
    lines.push(
      `Erzählweise: Schreibe einen ruhigen, natürlichen Radio-Bericht bzw. ein kurzes Referat in der Zielsprache, in dem alle Vokabeln organisch im Kontext vorkommen — ohne steife „Nummer 1: Wie heißt…“-Abfrage. Ergänze zwischen den Abschnitten jeweils einen knappen deutschen Orientierungssatz.`
    );
  }
  if (includeLeeches && leechCount > 0) {
    lines.push(
      `Blutegel-Regel: Wörter mit [BLUTEGEL] bitte mit einer kurzen, bildhaften Eselsbrücke, einer klaren Abgrenzung und einem zweiten kurzen Rückruf-Satz am Ende ihres Abschnitts versehen.`
    );
  }

  lines.push(
    ``,
    `Vokabel-Liste:`,
    wordLines.length ? wordLines.join('\n') : '(Keine Wörter gewählt — bitte 5 B2-Wörter vorschlagen.)',
    ``,
    `Wichtig für die Audio-Ausgabe (JSON-Struktur):`,
    `- Antworte ausschließlich mit einem gültigen JSON-Objekt (ohne Markdown-Codeblock-Text davor/danach):`,
    `{`,
    `  "title": "Kurzer prägnanter Episodentitel",`,
    `  "summary": "1 Satz Beschreibung der Episode",`,
    `  "sections": [`,
    `    {`,
    `      "title": "Abschnitt 1: ...",`,
    `      "segments": [`,
    `        { "label": "Moderation", "lang": "de-DE", "text": "...", "pauseAfterMs": 450 },`,
    `        { "label": "EN · Beitrag", "lang": "en-GB", "text": "...", "pauseAfterMs": 950 }`,
    `      ]`,
    `    }`,
    `  ]`,
    `}`,
    `- Halte jeden gesprochenen Satz natürlich, ruhig und gut vorlesbar (keine Emojis, keine Sternchen, keine Modell- oder Stimmennamen im gesprochenen Text).`,
    `- Nutze "lang": "de-DE" für deutsche Moderation, "en-GB" für Englisch und "fr-FR" für Französisch.`
  );

  return lines.join('\n');
}

function stripJsonFences(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return s.slice(firstBrace, lastBrace + 1).trim();
  }
  return s;
}

function normalizeSegmentLang(rawLang, fallbackLang = 'de-DE') {
  const clean = String(rawLang || '').trim();
  if (!clean) return fallbackLang;
  if (/^de/i.test(clean)) return 'de-DE';
  if (/^fr/i.test(clean)) return 'fr-FR';
  if (/^en-US/i.test(clean)) return 'en-US';
  if (/^en/i.test(clean)) return 'en-GB';
  if (/^[a-z]{2}-[A-Z]{2}$/.test(clean)) return clean;
  return fallbackLang;
}

/**
 * Stufe 2: Parst das KI-JSON-Skript sicher in abspielbare Episode-Segmente & Abschnitte.
 */
export function parseCustomPodcastScriptJson(rawText, fallbackItems = [], settings = {}) {
  const cleaned = stripJsonFences(rawText);
  if (!cleaned) return null;

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
  if (!rawSections.length) return null;

  const segments = [];
  const sections = [];
  const customLanguages = settings?.customLanguages || [];

  rawSections.forEach((rawSec, secIdx) => {
    const rawSegs = Array.isArray(rawSec?.segments) ? rawSec.segments : [];
    const segIndices = [];

    rawSegs.forEach((seg, segOffset) => {
      const txt = String(seg?.text || '').replace(/\*{1,2}|`/g, '').trim();
      if (!txt) return;
      const idx = segments.length;
      segIndices.push(idx);
      segments.push({
        id: `ai_s${secIdx}_${segOffset}`,
        sectionIdx: secIdx,
        lang: normalizeSegmentLang(seg?.lang, 'de-DE'),
        label: String(seg?.label || 'Moderation').trim().slice(0, 40),
        text: txt,
        pauseAfterMs: Math.max(0, Math.min(5000, Number(seg?.pauseAfterMs ?? 500) || 0)),
      });
    });

    if (!segIndices.length) return;

    // Stichpunkte pro Abschnitt aus KI-Output oder passenden Fallback-Wörtern ableiten
    const chunkSize = Math.max(1, Math.ceil((fallbackItems.length || 1) / Math.max(1, rawSections.length)));
    const chunkFallback = fallbackItems.slice(secIdx * chunkSize, (secIdx + 1) * chunkSize);

    const bullets = Array.isArray(rawSec.bullets) && rawSec.bullets.length
      ? rawSec.bullets
          .map((b) => ({
            word: String(b?.word || '').trim(),
            translation: String(b?.translation || '').trim(),
            lang: String(b?.lang || 'EN').trim().toUpperCase().slice(0, 4),
            tip: String(b?.tip || '').trim().slice(0, 110),
            isLeech: Boolean(b?.isLeech),
          }))
          .filter((b) => b.word)
      : chunkFallback.map((it) => {
          const code = normalizeLangCode(it.language);
          const meta = getLanguageMeta(code, { customLanguages, settings });
          return {
            word: it.word,
            translation: it.translation,
            lang: meta.shortBadge,
            tip: it.isLeech ? 'Blutegel-Fokus' : it.mnemonic ? it.mnemonic.slice(0, 90) : '',
            isLeech: Boolean(it.isLeech),
          };
        });

    sections.push({
      id: `ai_sec_${secIdx}`,
      title: String(rawSec?.title || `Abschnitt ${secIdx + 1}`).trim(),
      bullets,
      chunkItems: chunkFallback,
      segmentIndices: segIndices,
    });
  });

  if (!segments.length || !sections.length) return null;

  return {
    title: String(parsed.title || 'Eigener KI-Podcast').trim(),
    summary: String(parsed.summary || '').trim(),
    segments,
    sections,
  };
}

/**
 * Offline-Fallback für Stufe 2, falls keine KI-Verbindung aktiv ist.
 */
export function buildOfflineCustomPodcastScript({
  items = [],
  title = '',
  style = 'calm_coach',
  focusNote = '',
  pauseSec = 1.8,
  settings = {},
} = {}) {
  const styleMeta = PODCAST_STUDIO_STYLES.find((s) => s.id === style) || PODCAST_STUDIO_STYLES[0];
  const customLanguages = settings?.customLanguages || [];
  const list = items.length ? items : [];
  const chunkSize = list.length <= 4 ? Math.max(1, list.length) : Math.min(5, Math.max(3, Math.ceil(list.length / 3)));

  const segments = [];
  const sections = [];
  const leechCount = list.filter((it) => it.isLeech).length;

  segments.push({
    id: 'ai_off_intro',
    sectionIdx: 0,
    lang: 'de-DE',
    label: 'Intro',
    text: `${String(title || '').trim() || `Dein eigener Podcast im Stil ${styleMeta.label}`}. ${
      focusNote ? `Fokus: ${String(focusNote).trim()}. ` : ''
    }Wir trainieren ${list.length} Wörter${leechCount ? ` inklusive ${leechCount} Blutegel-Sorgenkindern` : ''}.`,
    pauseAfterMs: 650,
  });

  for (let s = 0; s < list.length; s += chunkSize) {
    const secIdx = sections.length;
    const chunk = list.slice(s, s + chunkSize);
    const segIndices = [];
    if (secIdx === 0) segIndices.push(0);

    chunk.forEach((item, localIdx) => {
      const num = s + localIdx + 1;
      const code = normalizeLangCode(item.language);
      const meta = getLanguageMeta(code, { customLanguages, settings });
      const targetLang = resolveTtsLocale(code, { customLanguages, settings });

      if (style === 'report_narrative') {
        segIndices.push(segments.length);
        segments.push({
          id: `ai_off_${num}_rep_ctx`,
          sectionIdx: secIdx,
          lang: targetLang,
          label: `${meta.shortBadge} · Bericht`,
          text: item.example || `${item.word}.`,
          pauseAfterMs: 550,
        });
        segIndices.push(segments.length);
        segments.push({
          id: `ai_off_${num}_rep_gl`,
          sectionIdx: secIdx,
          lang: 'de-DE',
          label: item.isLeech ? `Blutegel · Einordnung` : 'Einordnung',
          text: `${item.word} steht hier für „${item.translation}“${item.mnemonic ? ` — ${item.mnemonic}` : ''}.`,
          pauseAfterMs: Math.round(Math.max(0.8, pauseSec) * 1000),
        });
        return;
      }

      segIndices.push(segments.length);
      segments.push({
        id: `ai_off_${num}_q`,
        sectionIdx: secIdx,
        lang: 'de-DE',
        label: item.isLeech ? `Blutegel ${num} · Rückruf` : `Wort ${num} · Impuls`,
        text: item.isLeech
          ? `Achtung Sorgenkind: Wie heißt „${item.translation}“ auf ${meta.nameDe}? Kurz laut aussprechen.`
          : `Begriff ${num}: „${item.translation}“ — wie formulierst du das auf ${meta.nameDe}?`,
        pauseAfterMs: Math.round(pauseSec * 1000),
      });

      segIndices.push(segments.length);
      segments.push({
        id: `ai_off_${num}_w`,
        sectionIdx: secIdx,
        lang: targetLang,
        label: `${meta.shortBadge} · Zielwort`,
        text: `${item.word}.`,
        pauseAfterMs: 450,
      });

      if (item.example) {
        segIndices.push(segments.length);
        segments.push({
          id: `ai_off_${num}_ex`,
          sectionIdx: secIdx,
          lang: targetLang,
          label: `${meta.shortBadge} · Kontext`,
          text: item.example,
          pauseAfterMs: 500,
        });
      }

      if (item.isLeech) {
        segIndices.push(segments.length);
        segments.push({
          id: `ai_off_${num}_hook`,
          sectionIdx: secIdx,
          lang: 'de-DE',
          label: 'Blutegel-Anker',
          text: item.mnemonic
            ? `Merkhilfe für ${item.word}: ${item.mnemonic}`
            : `Noch einmal fest verankern: ${item.word} bedeutet ${item.translation}.`,
          pauseAfterMs: 550,
        });
      }
    });

    sections.push({
      id: `ai_sec_${secIdx}`,
      title: `Abschnitt ${secIdx + 1} · ${styleMeta.label}`,
      bullets: chunk.map((it) => {
        const code = normalizeLangCode(it.language);
        const meta = getLanguageMeta(code, { customLanguages, settings });
        return {
          word: it.word,
          translation: it.translation,
          lang: meta.shortBadge,
          tip: it.isLeech ? 'Blutegel' : it.mnemonic ? it.mnemonic.slice(0, 90) : '',
          isLeech: Boolean(it.isLeech),
        };
      }),
      chunkItems: chunk,
      segmentIndices: segIndices,
    });
  }

  return {
    title: String(title || '').trim() || `Eigener Podcast (${styleMeta.label})`,
    summary: focusNote ? `Fokus: ${String(focusNote).trim()}` : `${list.length} Wörter · ${leechCount} Blutegel`,
    segments,
    sections,
  };
}

/**
 * Extrahiert strukturierte Podcast-Werkzeugbefehle aus Antworten des Kurs-Chats:
 * Beispiel: [[PODCAST_TOOL:{"action":"prepare_prompt","style":"leech_drill","includeLeeches":true,"leechRatio":0.5,"focusNote":"Gesellschaft"}]]
 */
export function parseAssistantPodcastTools(replyText = '') {
  const raw = String(replyText || '');
  const tools = [];
  const regex = /\[\[PODCAST_TOOL:(\{[\s\S]*?\})\]\]/g;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    try {
      const payload = JSON.parse(match[1]);
      if (payload && typeof payload === 'object' && payload.action) {
        tools.push(payload);
      }
    } catch {
      // Ungültige Direktive ignorieren
    }
  }
  const cleanText = raw.replace(regex, '').replace(/\n{3,}/g, '\n\n').trim();
  return { cleanText, tools };
}

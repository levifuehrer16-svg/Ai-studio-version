/**
 * Unified Android Home-Screen Widget Payload & Theme Bridge
 * Supports all 4 Liquid Glass + Material You widgets:
 *   - 1×1 Streak / Tagesziel
 *   - 2×2 Wort-Deck (Single-Tap +1, Double-Tap <= 450ms -> -1)
 *   - 4×2 Scrollbare Problem- & Tageswörter (with top/bottom fades)
 *   - 4×3 Großes Lern-Dashboard & Scrollbare Liste (with top/bottom fades)
 */

export const WIDGET_TONE_PRESETS = Object.freeze({
  white: Object.freeze({
    id: 'white',
    label: 'Weiß',
    bgHex: '#FFFFFF',
    textHex: '#111114',
    mutedHex: '#4A4E58',
  }),
  paper: Object.freeze({
    id: 'paper',
    label: 'Papier',
    bgHex: '#F6F4EE',
    textHex: '#1C1B18',
    mutedHex: '#78736A',
  }),
  mist: Object.freeze({
    id: 'mist',
    label: 'Nebel',
    bgHex: '#E9ECEF',
    textHex: '#181B20',
    mutedHex: '#5F6672',
  }),
  obsidian: Object.freeze({
    id: 'obsidian',
    label: 'Obsidian',
    bgHex: '#141820',
    textHex: '#F5F2EB',
    mutedHex: '#A6AFBE',
  }),
});

export function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeHex(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) return trimmed.toUpperCase();
  return fallback;
}

function hexToRgb(hex) {
  const clean = normalizeHex(hex, '#141820').replace('#', '');
  const rgbHex = clean.length === 8 ? clean.slice(2) : clean;
  return {
    r: parseInt(rgbHex.slice(0, 2), 16),
    g: parseInt(rgbHex.slice(2, 4), 16),
    b: parseInt(rgbHex.slice(4, 6), 16),
  };
}

function rgbToHex(r, g, b) {
  const to2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').toUpperCase();
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

export function computeRelativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const srgb = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function blendHex(baseHex, targetHex, ratio) {
  const t = Math.max(0, Math.min(1, ratio));
  const a = hexToRgb(baseHex);
  const b = hexToRgb(targetHex);
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

function parseDueTimestamp(rawDue, fallbackFutureMs) {
  if (typeof rawDue === 'number' && Number.isFinite(rawDue)) return rawDue;
  if (rawDue instanceof Date && Number.isFinite(rawDue.getTime())) return rawDue.getTime();
  if (typeof rawDue === 'string' && rawDue.trim()) {
    const parsed = Date.parse(rawDue);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackFutureMs;
}

function normalizeLangTag(card) {
  const raw = card?.lang || card?.language || card?.langCode || 'EN';
  const clean = String(raw).trim().toUpperCase();
  if (!clean) return 'EN';
  if (clean.startsWith('FR')) return 'FR';
  if (clean.startsWith('ES')) return 'ES';
  if (clean.startsWith('IT')) return 'IT';
  if (clean.startsWith('DE')) return 'DE';
  if (clean.startsWith('EN')) return 'EN';
  return clean.slice(0, 3);
}

/**
 * Maps Vocabeln's `state.settings.widgetAppearance` into the unified `glassSettings`
 * object consumed by `buildWidgetPayload` and Android's `WidgetTheme.apply(...)`.
 */
export function resolveWidgetThemeFromAppearance(appearance = {}) {
  const toneKey = Object.prototype.hasOwnProperty.call(WIDGET_TONE_PRESETS, appearance.tone)
    ? appearance.tone
    : 'obsidian';
  const preset = WIDGET_TONE_PRESETS[toneKey];

  const opacityPct = clampInt(
    appearance.opacity ?? appearance.large?.opacity ?? appearance.widgetOpacity,
    0,
    100,
    84
  );

  let bgHex = normalizeHex(appearance.bgHex, preset.bgHex);
  let textHex = normalizeHex(appearance.textHex, preset.textHex);
  let mutedHex = normalizeHex(appearance.mutedHex, preset.mutedHex);

  const rawWhite = appearance.whiteAlpha ?? appearance.large?.whiteAlpha;
  const rawBlack = appearance.blackAlpha ?? appearance.large?.blackAlpha;
  const hasSliders = rawWhite !== undefined || rawBlack !== undefined;
  let sliderAdjusted = false;

  if (!appearance.bgHex && hasSliders) {
    const whiteAlpha = clampInt(rawWhite, 0, 100, toneKey === 'obsidian' ? 14 : 80);
    const blackAlpha = clampInt(rawBlack, 0, 100, toneKey === 'obsidian' ? 72 : 8);
    const presetLum = computeRelativeLuminance(preset.bgHex);

    if (presetLum < 0.42 && whiteAlpha - blackAlpha >= 24) {
      const ratio = Math.min(1, (whiteAlpha - blackAlpha) / 80);
      bgHex = blendHex(preset.bgHex, '#FFFFFF', ratio);
      sliderAdjusted = true;
    } else if (presetLum >= 0.42 && blackAlpha - whiteAlpha >= 38) {
      const ratio = Math.min(1, (blackAlpha - whiteAlpha) / 85);
      bgHex = blendHex(preset.bgHex, '#141820', ratio);
      sliderAdjusted = true;
    }
  }

  const finalLum = computeRelativeLuminance(bgHex);
  if (!appearance.textHex && (sliderAdjusted || Boolean(appearance.bgHex))) {
    if (finalLum >= 0.42) {
      textHex = '#111114';
      mutedHex = '#4A4E58';
    } else {
      textHex = '#F5F2EB';
      mutedHex = '#B2BAC8';
    }
  }

  return {
    dynamicWallpaper: Boolean(appearance.dynamicWallpaper),
    tone: toneKey,
    bgHex,
    opacity: opacityPct,
    textHex,
    mutedHex,
    isLightSurface: finalLum >= 0.42,
  };
}

/**
 * Normalizes a card from either raw FSRS spec shape or Vocabeln `{ card, progress }` shape.
 */
function normalizeWidgetCard(card, progressById, now) {
  if (!card || !card.word) return null;
  const word = String(card.word).trim();
  if (!word) return null;

  const prog = (progressById && card.id != null ? progressById[card.id] : null) || card.progress || null;
  const fsrs = prog?.fsrs || card.fsrs || null;

  const lapses = Math.max(
    0,
    Number(card.lapses ?? prog?.lapses ?? fsrs?.lapses ?? prog?.wrongCount ?? 0) || 0
  );
  const difficulty = Math.max(
    0,
    Number(card.difficulty ?? prog?.difficulty ?? fsrs?.difficulty ?? 0) || 0
  );
  const reps = Math.max(
    0,
    Number(card.reps ?? prog?.reps ?? fsrs?.reps ?? prog?.reviewCount ?? 0) || 0
  );
  const status = String(card.status ?? prog?.status ?? '').toLowerCase();
  const isNew = reps === 0 || status === 'new';
  const due = parseDueTimestamp(
    card.due ?? prog?.nextReview ?? prog?.due ?? fsrs?.due,
    now + 86400000
  );

  return {
    word,
    translation: String(card.translation || '').trim(),
    lang: normalizeLangTag(card),
    lapses,
    difficulty,
    reps,
    isNew,
    due,
    done: Boolean(card.done),
  };
}

/**
 * Builds the unified JSON payload for all 4 Android widgets.
 *
 * Signature is 100% compatible with the spec:
 *   buildWidgetPayload(cards, stats, glassSettings, options)
 *
 * - Leeches ranked by: (lapses * 3) + (difficulty * 1.5) + (due <= now ? 5 : 0)
 * - Top 15 leeches, Top 10 newWords
 * - deck2x2 = up to 8 leeches + up to 5 newWords (graceful fallback if both empty)
 * - theme.alpha in 0..255 (default 214 = 84%)
 */
export function buildWidgetPayload(cards = [], stats = {}, glassSettings = {}, options = {}) {
  const now = Number.isFinite(Number(options.now)) ? Number(options.now) : Date.now();
  const progressById = options.progressById || null;
  const list = Array.isArray(cards) ? cards : [];

  const normalized = [];
  const seen = new Set();
  for (const rawCard of list) {
    const item = normalizeWidgetCard(rawCard, progressById, now);
    if (!item) continue;
    const dedupeKey = `${item.lang}:${item.word.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    normalized.push(item);
  }

  const leeches = normalized
    .filter((c) => c.lapses > 0 || c.difficulty >= 7)
    .sort((a, b) => {
      const scoreA = a.lapses * 3 + a.difficulty * 1.5 + (a.due <= now ? 5 : 0);
      const scoreB = b.lapses * 3 + b.difficulty * 1.5 + (b.due <= now ? 5 : 0);
      return scoreB - scoreA;
    })
    .slice(0, 15)
    .map((c) => ({
      w: c.word,
      t: c.translation,
      l: c.lang,
      lapses: c.lapses,
    }));

  const leechKeySet = new Set(leeches.map((c) => `${c.l}:${c.w.toLowerCase()}`));

  const newWords = normalized
    .filter((c) => c.isNew && !leechKeySet.has(`${c.lang}:${c.word.toLowerCase()}`))
    .slice(0, 10)
    .map((c) => ({
      w: c.word,
      t: c.translation,
      l: c.lang,
    }));

  let deck2x2 = [...leeches.slice(0, 8), ...newWords.slice(0, 5)].map((c) => ({
    w: c.w,
    t: c.t,
    l: c.l,
  }));

  if (deck2x2.length === 0 && normalized.length > 0) {
    deck2x2 = normalized.slice(0, 13).map((c) => ({
      w: c.word,
      t: c.translation,
      l: c.lang,
    }));
  }

  const opacityPct = clampInt(glassSettings?.opacity, 0, 100, 84);
  const alpha = Math.round((opacityPct / 100) * 255);

  return {
    updatedAt: now,
    stats: {
      streak: Math.max(0, Number(stats?.streak) || 0),
      today: Math.max(0, Number(stats?.today) || 0),
      goal: Math.max(1, Number(stats?.goal) || 20),
      securedToday: Boolean(stats?.securedToday),
      securedDate: typeof stats?.securedDate === 'string' ? stats.securedDate : '',
    },
    theme: {
      dynamicWallpaper: Boolean(glassSettings?.dynamicWallpaper),
      bgHex: normalizeHex(glassSettings?.bgHex, '#F6F4EE'),
      alpha,
      textHex: normalizeHex(glassSettings?.textHex, '#1C1B18'),
      mutedHex: normalizeHex(glassSettings?.mutedHex, '#78736A'),
    },
    leeches,
    newWords,
    deck2x2,
  };
}

/**
 * Pushes the serialized unified payload to the native Android WebView bridge if present.
 */
export function pushWidgetPayloadToAndroid(payload, win = typeof window !== 'undefined' ? window : null) {
  if (!win || !win.AndroidWidget || typeof win.AndroidWidget.updateWidgetPayload !== 'function') {
    return false;
  }
  try {
    win.AndroidWidget.updateWidgetPayload(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

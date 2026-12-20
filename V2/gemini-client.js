/**
 * gemini-client.js — Server-Backed Google Gemini & TTS Browser Client
 *
 * Routes all Gemini API requests (unary generateContent, SSE streaming, TTS,
 * and Live API WebSocket) exclusively through the app's own server endpoints:
 *  - GET  /api/gemini/status
 *  - POST /api/gemini
 *  - POST /api/gemini/stream
 *  - WS   /api/gemini/live
 *  - POST /api/google-tts
 *
 * Keeps zero direct browser calls to external Gemini API hosts so every visitor
 * automatically works via the server-side GEMINI_API_KEY.
 */

import { resolveChirp3Locale } from './languages/registry.js';

export const GEMINI_ENDPOINT_CACHE_KEY = 'vocabeln_gemini_endpoint_v1';

export const GEMINI_TEXT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

export const GEMINI_FAST_TEXT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

export const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
];

export const GEMINI_LIVE_MODELS = [
  'gemini-4-live',
  'gemini-2.5-flash-native-audio-latest',
];

export const GEMINI_LIVE_VOICES = [
  'Fenrir',
  'Kore',
  'Puck',
  'Aoede',
  'Charon',
  'Leda',
  'Orus',
  'Zephyr',
];

const isBrowserHttpOrigin = () =>
  typeof window !== 'undefined' &&
  Boolean(window.location) &&
  (window.location.protocol === 'http:' || window.location.protocol === 'https:');

let serverGeminiAvailable = isBrowserHttpOrigin();
let serverStatusProbed = false;
let serverStatusProbePromise = null;

let remoteBaseUrl = '';
let remoteAuthToken = '';

export function configureRemoteApiServer({ baseUrl = '', authToken = '' } = {}) {
  remoteBaseUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  remoteAuthToken = String(authToken || '').trim();
  serverStatusProbed = false;
}

export function resolveServerApiUrl(path) {
  return remoteBaseUrl ? `${remoteBaseUrl}${path}` : path;
}

export function buildServerAuthHeaders(extra = {}) {
  return remoteAuthToken ? { ...extra, Authorization: `Bearer ${remoteAuthToken}` } : { ...extra };
}

export function normalizeApiKey(raw) {
  return String(raw || '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, '');
}

export function isAqAuthKey(apiKey) {
  return /^AQ\./i.test(normalizeApiKey(apiKey));
}

export function clearCachedGeminiSurface() {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(GEMINI_ENDPOINT_CACHE_KEY);
  } catch {
    // ignore
  }
}

export function isLocalProxyAvailable() {
  return isBrowserHttpOrigin();
}

export function isServerGeminiAvailable() {
  return Boolean(serverGeminiAvailable);
}

export function setServerGeminiAvailable(available) {
  serverGeminiAvailable = Boolean(available);
  serverStatusProbed = true;
}

/**
 * Checks whether Gemini is usable (server-managed GEMINI_API_KEY or optional saved key).
 */
export function hasGeminiAccess(settings = null) {
  if (serverGeminiAvailable) return true;
  const localKey = normalizeApiKey(settings?.geminiApiKey);
  return Boolean(localKey);
}

/**
 * Probes GET /api/gemini/status once per page load so the UI knows whether
 * server-side Gemini is ready. Never exposes any API key.
 */
export async function refreshServerGeminiStatus({ force = false } = {}) {
  if (!isBrowserHttpOrigin() || typeof fetch !== 'function') {
    return serverGeminiAvailable;
  }
  if (serverStatusProbed && !force) return serverGeminiAvailable;
  if (serverStatusProbePromise && !force) return serverStatusProbePromise;

  serverStatusProbePromise = (async () => {
    try {
      const res = await fetch(resolveServerApiUrl('/api/gemini/status'), {
        method: 'GET',
        headers: buildServerAuthHeaders({ Accept: 'application/json' }),
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && typeof data.available === 'boolean') {
          serverGeminiAvailable = data.available;
        }
      }
    } catch {
      // Keep current availability assumption if status probe fails transiently
    } finally {
      serverStatusProbed = true;
      serverStatusProbePromise = null;
    }
    return serverGeminiAvailable;
  })();

  return serverStatusProbePromise;
}

// Kick off lightweight non-blocking status check on browser module load
if (isBrowserHttpOrigin()) {
  refreshServerGeminiStatus().catch(() => {});
}

export function buildGeminiUrl(_surface, _model) {
  return '/api/gemini';
}

export function buildGeminiStreamUrl() {
  return resolveServerApiUrl('/api/gemini/stream');
}

export function buildGeminiLiveWebSocketUrl() {
  if (typeof window === 'undefined' || !window.location) {
    return 'ws://127.0.0.1:3000/api/gemini/live';
  }
  if (remoteBaseUrl) return `${remoteBaseUrl.replace(/^http/i, 'ws')}/api/gemini/live`;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/gemini/live`;
}

/**
 * Returns ordered candidate model attempts routed through the server's /api/gemini endpoint.
 */
export function buildGeminiCandidateRoutes(
  _apiKey,
  model = GEMINI_TEXT_MODELS[0],
  fallbackModels = []
) {
  const models = [];
  for (const m of [model, ...(Array.isArray(fallbackModels) ? fallbackModels : [])]) {
    const cm = String(m || '').trim().replace(/^models\//i, '');
    if (cm && !models.includes(cm)) models.push(cm);
  }
  return models.map((m) => ({
    surface: 'server',
    model: m,
    url: '/api/gemini',
  }));
}

async function fetchWithAbort(url, options, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function dispatchServerGeminiAttempt({ apiKey, model, body, timeoutMs }) {
  try {
    const payload = { model, body };
    const cleanKey = normalizeApiKey(apiKey);
    if (cleanKey) payload.apiKey = cleanKey;

    const res = await fetchWithAbort(
      resolveServerApiUrl('/api/gemini'),
      {
        method: 'POST',
        headers: buildServerAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      },
      timeoutMs
    );
    const rawText = await res.text().catch(() => '');
    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    return { status: res.status, ok: res.ok, data: parsed, rawText, via: 'server' };
  } catch (err) {
    return {
      status: 0,
      ok: false,
      data: null,
      rawText: err?.message || 'network_error',
      via: 'server',
      networkError: true,
    };
  }
}

export function extractGeminiResponseText(data) {
  const cand = data?.candidates?.[0];
  const parts = cand?.content?.parts || [];
  return parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
}

/**
 * Unified server-side Gemini generateContent call with model fallback chain.
 */
export async function geminiGenerateContent({
  apiKey = '',
  model = GEMINI_TEXT_MODELS[0],
  fallbackModels = [],
  body,
  timeoutMs = 15000,
}) {
  const cleanKey = normalizeApiKey(apiKey);
  const routes = buildGeminiCandidateRoutes(cleanKey, model, fallbackModels);
  let lastError = '';
  let lastStatus = 0;

  for (const route of routes) {
    const res = await dispatchServerGeminiAttempt({
      apiKey: cleanKey,
      model: route.model,
      body,
      timeoutMs,
    });

    if (res.ok && res.data) {
      serverGeminiAvailable = true;
      const cand = res.data?.candidates?.[0];
      const finishReason = cand?.finishReason || res.data?.promptFeedback?.blockReason || '';
      const text = extractGeminiResponseText(res.data);
      return {
        ok: true,
        status: res.status,
        data: res.data,
        text,
        finishReason,
        surface: 'server',
        model: route.model,
        via: 'server',
      };
    }

    const errMsg = res.data?.error?.message || res.rawText?.slice(0, 180) || `HTTP ${res.status}`;
    lastStatus = res.status;
    lastError = errMsg;

    if (res.status === 400 && !/model|publisher/i.test(lastError)) {
      break;
    }
  }

  return {
    ok: false,
    status: lastStatus,
    error: lastError || 'Gemini Anfrage fehlgeschlagen',
  };
}

/**
 * Streams text chunks from the server's SSE endpoint (POST /api/gemini/stream),
 * with automatic fallback to standard server-side `geminiGenerateContent`.
 */
export async function geminiStreamText({
  apiKey = '',
  model = GEMINI_FAST_TEXT_MODELS[0],
  fallbackModels = GEMINI_FAST_TEXT_MODELS.slice(1),
  body,
  onChunk = null,
  timeoutMs = 18000,
}) {
  const cleanKey = normalizeApiKey(apiKey);
  const routes = buildGeminiCandidateRoutes(cleanKey, model, fallbackModels);
  const firstRoute = routes[0];

  if (firstRoute && typeof fetch === 'function') {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const payload = { model: firstRoute.model, body };
      if (cleanKey) payload.apiKey = cleanKey;

      const res = await fetch(buildGeminiStreamUrl(), {
        method: 'POST',
        headers: buildServerAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });
      if (timer) clearTimeout(timer);

      if (res.ok && res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        let finishReason = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;
            try {
              const chunk = JSON.parse(jsonStr);
              const piece = extractGeminiResponseText(chunk);
              if (piece) {
                fullText += piece;
                onChunk?.(fullText);
              }
              const fr = chunk?.candidates?.[0]?.finishReason;
              if (fr) finishReason = fr;
            } catch {
              // ignore partial SSE JSON frame
            }
          }
        }
        if (fullText.trim()) {
          serverGeminiAvailable = true;
          return { ok: true, status: res.status, text: fullText, finishReason, model: firstRoute.model, via: 'server-stream' };
        }
      }
    } catch {
      if (timer) clearTimeout(timer);
      // Fall back cleanly to standard server-side generateContent
    }
  }

  return geminiGenerateContent({ apiKey: cleanKey, model, fallbackModels, body, timeoutMs });
}

/**
 * Strips any SSML/XML markup from text so Google Cloud Chirp 3 HD receives pure plaintext only.
 */
export function stripSsmlToPlainText(text) {
  return String(text || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves a canonical Google Cloud Chirp 3 HD voice name for supported Studio voices.
 */
export function resolveChirp3HdVoice(voiceId = 'Fenrir', lang = 'de-DE') {
  const allowed = ['Fenrir', 'Kore', 'Puck', 'Aoede', 'Charon', 'Sadaltager'];
  const cleanVoice = allowed.includes(voiceId) ? voiceId : 'Fenrir';
  const langCode = resolveChirp3Locale(lang);
  if (!langCode) return null;
  return `${langCode}-Chirp3-HD-${cleanVoice}`;
}

/**
 * Unified Google Cloud Text-to-Speech call via the app's server `/api/google-tts` endpoint.
 */
export async function googleCloudTtsSynthesize({
  apiKey = '',
  text,
  lang = 'de-DE',
  voiceName,
  timeoutMs = 10000,
}) {
  const cleanKey = normalizeApiKey(apiKey);
  const plainText = stripSsmlToPlainText(text);
  if (!plainText) {
    return { ok: false, status: 0, error: 'Kein Text für TTS vorhanden' };
  }

  const derivedLangCode =
    (/^([a-z]{2,3}-[A-Z0-9]{2,4})-/i.exec(String(voiceName || '')) || [])[1] || lang;

  const payload = {
    input: { text: plainText },
    voice: voiceName ? { languageCode: derivedLangCode, name: voiceName } : { languageCode: derivedLangCode },
    audioConfig: { audioEncoding: 'MP3' },
  };

  try {
    const reqBody = { body: payload };
    if (cleanKey) reqBody.apiKey = cleanKey;

    const proxyRes = await fetchWithAbort(
      resolveServerApiUrl('/api/google-tts'),
      {
        method: 'POST',
        headers: buildServerAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(reqBody),
      },
      timeoutMs
    );
    const rawText = await proxyRes.text().catch(() => '');
    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    if (proxyRes.ok && parsed?.audioContent) {
      return { ok: true, status: proxyRes.status, audioContent: parsed.audioContent };
    }
    return { ok: false, status: proxyRes.status, error: parsed?.error?.message || rawText.slice(0, 140) };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || 'Netzwerkfehler' };
  }
}

function decodeBase64ToBytes(base64Data) {
  const clean = String(base64Data || '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  throw new Error('Base64-Dekodierung nicht verfügbar');
}

function wrapPcm16MonoToWavBytes(pcmBytes, sampleRate = 24000) {
  const wavBuffer = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(wavBuffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.length, true);
  new Uint8Array(wavBuffer, 44).set(pcmBytes);
  return new Uint8Array(wavBuffer);
}

/**
 * Decodes Gemini TTS inlineData into a browser-playable audio Blob.
 * Inspects actual magic bytes so pre-wrapped WAV responses from `gemini-3.8-flash-lite-tts` / `gemini-3.8-flash-tts`
 * (`RIFF....WAVE`) are NEVER double-wrapped, while headerless PCM (`audio/L16`) receives a 44-byte WAV header.
 */
export function decodeGeminiAudioBlob(base64Data, mimeType = '') {
  const bytes = decodeBase64ToBytes(base64Data);
  if (bytes.length < 4) {
    throw new Error('Ungültige Audio-Daten (zu kurz)');
  }
  const hasRiffHeader =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46; // "RIFF"
  const hasId3Header =
    bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33; // "ID3"
  const hasMp3Sync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  const hasOggHeader =
    bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53; // "OggS"
  const hasFlacHeader =
    bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43; // "fLaC"

  if (hasRiffHeader) {
    return new Blob([bytes], { type: 'audio/wav' });
  }
  if (hasId3Header || hasMp3Sync) {
    return new Blob([bytes], { type: 'audio/mpeg' });
  }
  if (hasOggHeader) {
    return new Blob([bytes], { type: 'audio/ogg' });
  }
  if (hasFlacHeader) {
    return new Blob([bytes], { type: 'audio/flac' });
  }

  const lowerMime = String(mimeType || '').toLowerCase();
  if (/audio\/(mpeg|mp3|ogg|webm|mp4|aac|flac)/.test(lowerMime)) {
    return new Blob([bytes], { type: lowerMime.split(';')[0] });
  }

  const rateMatch = lowerMime.match(/rate=(\d{4,6})/);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(96000, Number(rateMatch[1]) || 24000)) : 24000;
  const wavBytes = wrapPcm16MonoToWavBytes(bytes, sampleRate);
  return new Blob([wavBytes], { type: 'audio/wav' });
}

/**
 * Builds a clean Gemini 3.8 / 2.5 TTS request payload.
 */
export function buildGeminiTtsRequestBody(text, { voiceId = 'Fenrir' } = {}) {
  const cleanText = String(text || '').trim();
  return {
    contents: [{ role: 'user', parts: [{ text: cleanText }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceId || 'Fenrir' } },
      },
    },
  };
}

/**
 * Live connection & Gemini Studio TTS diagnostic probe for the Settings modal.
 * Works seamlessly via the server-side Gemini endpoint even when no browser key is saved.
 */
export async function testGeminiConnection(
  apiKey = '',
  { testTts = true, voiceId = 'Fenrir', sampleText = 'Bonjour ! Ich bin Fenrir mit Gemini Studio-Audio. Alles ist bereit.' } = {}
) {
  const cleanKey = normalizeApiKey(apiKey);
  const t0 = Date.now();

  const textRes = await geminiGenerateContent({
    apiKey: cleanKey,
    model: GEMINI_TEXT_MODELS[0],
    fallbackModels: GEMINI_TEXT_MODELS.slice(1),
    body: {
      contents: [{ role: 'user', parts: [{ text: 'Antworte nur mit: OK' }] }],
      generationConfig: { maxOutputTokens: 8 },
    },
    timeoutMs: 12000,
  });

  if (!textRes.ok) {
    return {
      ok: false,
      status: textRes.status,
      latencyMs: Date.now() - t0,
      error: textRes.error,
    };
  }

  let ttsOk = false;
  let ttsModel = '';
  let ttsBlob = null;
  let ttsError = '';
  if (testTts) {
    const chosenVoice = voiceId || 'Fenrir';
    const ttsRes = await geminiGenerateContent({
      apiKey: cleanKey,
      model: GEMINI_TTS_MODELS[0],
      fallbackModels: GEMINI_TTS_MODELS.slice(1),
      body: buildGeminiTtsRequestBody(sampleText, { voiceId: chosenVoice }),
      timeoutMs: 15000,
    });
    const part = ttsRes.data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
    if (ttsRes.ok && part?.inlineData?.data) {
      try {
        ttsBlob = decodeGeminiAudioBlob(part.inlineData.data, part.inlineData.mimeType || '');
        ttsOk = Boolean(ttsBlob && ttsBlob.size > 44);
        ttsModel = ttsRes.model || GEMINI_TTS_MODELS[0];
      } catch (err) {
        ttsError = err?.message || 'Audio-Dekodierung fehlgeschlagen';
      }
    } else {
      ttsError = ttsRes.error || `HTTP ${ttsRes.status || 0}: Kein Audio-Chunk`;
    }
  }

  return {
    ok: true,
    surface: 'server',
    surfaceLabel: 'Server Gemini Gateway',
    textModel: textRes.model,
    via: textRes.via,
    ttsOk,
    ttsModel,
    ttsVoice: voiceId || 'Fenrir',
    ttsBlob,
    ttsError,
    latencyMs: Date.now() - t0,
  };
}

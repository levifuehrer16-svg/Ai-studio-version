/**
 * server-gemini.mjs — Server-Side Google Gemini SDK Gateway (@google/genai)
 *
 * Executes all Gemini API requests server-side using process.env.GEMINI_API_KEY:
 *  - GET  /api/gemini/status : reports server Gemini availability (never returns keys)
 *  - POST /api/gemini        : unary generateContent (text, structured JSON, Vision, TTS)
 *  - POST /api/gemini/stream : Server-Sent Events (SSE) generateContentStream
 *  - WS   /api/gemini/live   : bidirectional Gemini Live API WebSocket bridge (v1beta)
 */

import { GoogleGenAI, Modality } from '@google/genai';
import { WebSocketServer } from 'ws';

const USER_AGENT_HEADERS = { 'User-Agent': 'aistudio-build' };

export const SERVER_DEFAULT_TEXT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

export const SERVER_DEFAULT_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
];

export const SERVER_DEFAULT_LIVE_MODELS = [
  'gemini-4-live',
  'gemini-2.5-flash-native-audio-latest',
];

// Map deprecated or legacy aliases cleanly to valid GA models
const MODEL_ALIASES = {
  'gemini-3.8-flash': 'gemini-4-hydrogen',
  'gemini-3.8-live': 'gemini-4-live',
  'gemini-3.1-flash-live-preview': 'gemini-4-live',
};

let cachedEnvKey = null;
let sharedAi = null;
let sharedTtsAi = null;
let sharedLiveAi = null;

let vaultKeyFallback = null;
export function setGeminiVaultFallback(fn) {
  vaultKeyFallback = typeof fn === 'function' ? fn : null;
}

function readEnvGeminiKey() {
  let key = String(process.env.GEMINI_API_KEY || '').trim();
  if ((!key || key === 'MY_GEMINI_API_KEY') && vaultKeyFallback) {
    try { key = String(vaultKeyFallback() || '').trim(); } catch { key = ''; }
  }
  if (!key || key === 'MY_GEMINI_API_KEY') return '';
  return key;
}

export function isServerGeminiConfigured() {
  return Boolean(readEnvGeminiKey());
}

export function getGeminiStatusPayload() {
  return {
    ok: true,
    available: isServerGeminiConfigured(),
    streaming: true,
    live: true,
    tts: true,
  };
}

function resolveEffectiveApiKey(fallbackKey = '') {
  const envKey = readEnvGeminiKey();
  if (envKey) return envKey;
  return String(fallbackKey || '').trim();
}

function getSharedClients(apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return null;

  const envKey = readEnvGeminiKey();
  if (envKey && cleanKey === envKey) {
    if (cachedEnvKey !== envKey || !sharedAi || !sharedTtsAi || !sharedLiveAi) {
      cachedEnvKey = envKey;
      sharedAi = new GoogleGenAI({
        apiKey: envKey,
        httpOptions: { headers: USER_AGENT_HEADERS },
      });
      // speechMetadata / speechConfig require v1beta (SDK 3.x defaults to v1)
      sharedTtsAi = new GoogleGenAI({
        apiKey: envKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: USER_AGENT_HEADERS },
      });
      // Live API (BidiGenerateContent) requires v1beta (SDK 3.x defaults to v1)
      sharedLiveAi = new GoogleGenAI({
        apiKey: envKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: USER_AGENT_HEADERS },
      });
    }
    return { ai: sharedAi, ttsAi: sharedTtsAi, liveAi: sharedLiveAi };
  }

  // Ad-hoc client only when server env key is absent and a per-request key is supplied
  return {
    ai: new GoogleGenAI({
      apiKey: cleanKey,
      httpOptions: { headers: USER_AGENT_HEADERS },
    }),
    ttsAi: new GoogleGenAI({
      apiKey: cleanKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: USER_AGENT_HEADERS },
    }),
    liveAi: new GoogleGenAI({
      apiKey: cleanKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: USER_AGENT_HEADERS },
    }),
  };
}

export function normalizeModelName(rawModel, fallback = SERVER_DEFAULT_TEXT_MODELS[0]) {
  const stripped = String(rawModel || fallback).trim().replace(/^models\//i, '');
  if (!stripped) return fallback;
  return MODEL_ALIASES[stripped] || stripped;
}

export function normalizeRestPartToSdkPart(part) {
  if (!part || typeof part !== 'object') return part;
  if (part.inline_data && !part.inlineData) {
    const { inline_data, ...rest } = part;
    return {
      ...rest,
      inlineData: {
        mimeType: inline_data.mime_type || inline_data.mimeType || 'application/octet-stream',
        data: inline_data.data || '',
      },
    };
  }
  if (part.file_data && !part.fileData) {
    const { file_data, ...rest } = part;
    return {
      ...rest,
      fileData: {
        mimeType: file_data.mime_type || file_data.mimeType,
        fileUri: file_data.file_uri || file_data.fileUri,
      },
    };
  }
  return part;
}

export function normalizeRestContentsToSdk(contents) {
  if (typeof contents === 'string') return contents;
  if (!Array.isArray(contents)) return contents;
  return contents.map((item) => {
    if (!item || typeof item !== 'object') return item;
    if (Array.isArray(item.parts)) {
      return {
        ...item,
        parts: item.parts.map(normalizeRestPartToSdkPart),
      };
    }
    return item;
  });
}

export function isTtsOrV1BetaRequest(model = '', config = {}) {
  const m = String(model || '').toLowerCase();
  if (m.includes('-tts') || m.includes('preview') || m.includes('exp') || m.includes('-image')) {
    return true;
  }
  if (config?.speechConfig) return true;
  if (Array.isArray(config?.responseModalities) && config.responseModalities.includes('AUDIO')) {
    return true;
  }
  return false;
}

/**
 * Translates a standard Gemini REST-shaped payload ({ model, body }) into
 * @google/genai SDK `models.generateContent` / `generateContentStream` parameters.
 */
export function buildSdkGenerateParams(rawModel, body = {}) {
  const model = normalizeModelName(rawModel, SERVER_DEFAULT_TEXT_MODELS[0]);
  const contents = normalizeRestContentsToSdk(body?.contents ?? []);
  const genCfg = body?.generationConfig && typeof body.generationConfig === 'object' ? body.generationConfig : {};
  const config = { ...genCfg };

  if (body?.systemInstruction) {
    config.systemInstruction = body.systemInstruction;
  }
  if (body?.tools) {
    config.tools = body.tools;
  }
  if (body?.safetySettings) {
    config.safetySettings = body.safetySettings;
  }

  const useV1Beta = isTtsOrV1BetaRequest(model, config);
  const params = { model, contents };
  if (Object.keys(config).length > 0) {
    params.config = config;
  }
  return { params, useV1Beta, model };
}

export function serializeSdkResponse(sdkResponse) {
  return {
    candidates: Array.isArray(sdkResponse?.candidates) ? sdkResponse.candidates : [],
    ...(sdkResponse?.promptFeedback ? { promptFeedback: sdkResponse.promptFeedback } : {}),
    ...(sdkResponse?.usageMetadata ? { usageMetadata: sdkResponse.usageMetadata } : {}),
  };
}

function extractSdkError(err) {
  const status =
    Number(err?.status) ||
    Number(err?.statusCode) ||
    Number(err?.response?.status) ||
    502;
  const message =
    String(err?.message || err?.error?.message || 'Gemini request failed').trim();
  const safeStatus = status >= 400 && status <= 599 ? status : 502;
  return { status: safeStatus, message };
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

/**
 * Server-side JSON generation helper for internal routes (e.g. /api/feed/generate).
 */
export async function serverGenerateJson({
  systemPrompt = '',
  userPrompt = '',
  temperature = 0.9,
  fallbackApiKey = '',
} = {}) {
  const apiKey = resolveEffectiveApiKey(fallbackApiKey);
  const clients = getSharedClients(apiKey);
  if (!clients) return null;

  for (const model of SERVER_DEFAULT_TEXT_MODELS) {
    try {
      const response = await clients.ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt || undefined,
          responseMimeType: 'application/json',
          temperature,
        },
      });
      const text = String(response?.text || '').trim();
      if (text) {
        return { text, model };
      }
    } catch {
      // Try next model in fallback chain
    }
  }
  return null;
}

/**
 * POST /api/gemini — Server-side unary generateContent (text, JSON, Vision, TTS, Image).
 */
export async function handleGeminiGenerate(req, res, payload) {
  try {
    const body = payload?.body;
    if (!body || typeof body !== 'object') {
      sendJson(res, 400, { error: { message: 'missing_body' } });
      return;
    }

    const rawModel = String(payload?.model || SERVER_DEFAULT_TEXT_MODELS[0]).trim();
    if (!/^[A-Za-z0-9._/-]{2,100}$/.test(rawModel)) {
      sendJson(res, 400, { error: { message: 'invalid_model' } });
      return;
    }

    const apiKey = resolveEffectiveApiKey(payload?.apiKey);
    const clients = getSharedClients(apiKey);
    if (!clients) {
      sendJson(res, 503, { error: { message: 'GEMINI_API_KEY is not configured on the server.' } });
      return;
    }

    const { params, useV1Beta } = buildSdkGenerateParams(rawModel, body);
    const client = useV1Beta ? clients.ttsAi : clients.ai;
    const response = await client.models.generateContent(params);
    sendJson(res, 200, serializeSdkResponse(response));
  } catch (err) {
    const { status, message } = extractSdkError(err);
    sendJson(res, status, { error: { code: status, message } });
  }
}

/**
 * POST /api/gemini/stream — Server-side SSE streaming via generateContentStream.
 */
export async function handleGeminiStream(req, res, payload) {
  let headersSent = false;
  try {
    const body = payload?.body;
    if (!body || typeof body !== 'object') {
      sendJson(res, 400, { error: { message: 'missing_body' } });
      return;
    }

    const rawModel = String(payload?.model || SERVER_DEFAULT_TEXT_MODELS[0]).trim();
    if (!/^[A-Za-z0-9._/-]{2,100}$/.test(rawModel)) {
      sendJson(res, 400, { error: { message: 'invalid_model' } });
      return;
    }

    const apiKey = resolveEffectiveApiKey(payload?.apiKey);
    const clients = getSharedClients(apiKey);
    if (!clients) {
      sendJson(res, 503, { error: { message: 'GEMINI_API_KEY is not configured on the server.' } });
      return;
    }

    const { params, useV1Beta } = buildSdkGenerateParams(rawModel, body);
    const client = useV1Beta ? clients.ttsAi : clients.ai;
    const stream = await client.models.generateContentStream(params);

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableFinished) clientDisconnected = true;
    });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    headersSent = true;

    for await (const chunk of stream) {
      if (res.writableEnded || clientDisconnected) break;
      const wireChunk = serializeSdkResponse(chunk);
      res.write(`data: ${JSON.stringify(wireChunk)}\n\n`);
    }

    if (!res.writableEnded) {
      res.write('data: [DONE]\n\n');
      res.end();
    }
  } catch (err) {
    const { status, message } = extractSdkError(err);
    if (!headersSent) {
      sendJson(res, status, { error: { code: status, message } });
    } else if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: { code: status, message } })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  }
}

/**
 * Translates browser setup payload into @google/genai `liveAi.live.connect()` options.
 */
export function buildSdkLiveConnectConfig(setup = {}) {
  const model = normalizeModelName(setup?.model, SERVER_DEFAULT_LIVE_MODELS[0]);
  const genCfg = setup?.generationConfig && typeof setup.generationConfig === 'object' ? setup.generationConfig : {};

  const config = {
    responseModalities: [Modality.AUDIO],
  };

  const voiceName = genCfg?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName;
  if (voiceName) {
    config.speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: String(voiceName) },
      },
    };
  }

  if (typeof setup?.systemInstruction === 'string' && setup.systemInstruction.trim()) {
    config.systemInstruction = setup.systemInstruction;
  } else if (setup?.systemInstruction?.parts?.length) {
    const text = setup.systemInstruction.parts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .join('\n')
      .trim();
    if (text) config.systemInstruction = text;
  }

  if (setup?.inputAudioTranscription !== undefined) {
    config.inputAudioTranscription = setup.inputAudioTranscription || {};
  }
  if (setup?.outputAudioTranscription !== undefined) {
    config.outputAudioTranscription = setup.outputAudioTranscription || {};
  }

  return { model, config };
}

/**
 * Attaches the server-side Gemini Live API WebSocket bridge on WS /api/gemini/live.
 * Browser clients connect to ws(s)://<host>/api/gemini/live and exchange standard
 * setup / realtimeInput / serverContent JSON frames without ever holding an API key.
 */
export function attachGeminiLiveWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname !== '/api/gemini/live') {
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs) => {
    let session = null;
    let connecting = false;
    let closed = false;
    let setupCompleteForwarded = false;
    const queuedClientMessages = [];

    const safeSendToClient = (payload) => {
      if (closed || clientWs.readyState !== 1) return;
      try {
        clientWs.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
      } catch {
        // ignore send errors on closing socket
      }
    };

    const forwardInputToSession = (msg) => {
      if (!session || closed) return;
      try {
        if (msg?.realtimeInput && typeof msg.realtimeInput === 'object') {
          const ri = msg.realtimeInput;
          if (ri.audio?.data) {
            session.sendRealtimeInput({
              audio: {
                data: String(ri.audio.data),
                mimeType: String(ri.audio.mimeType || 'audio/pcm;rate=16000'),
              },
            });
          }
          if (ri.video?.data) {
            session.sendRealtimeInput({
              video: {
                data: String(ri.video.data),
                mimeType: String(ri.video.mimeType || 'image/jpeg'),
              },
            });
          }
          if (typeof ri.text === 'string' && ri.text.trim()) {
            session.sendRealtimeInput({ text: ri.text });
          }
        } else if (msg?.clientContent) {
          session.sendClientContent(msg.clientContent);
        }
      } catch (err) {
        safeSendToClient({ error: { message: err?.message || 'live_send_failed' } });
      }
    };

    const startLiveSession = async (setupMsg) => {
      if (connecting || session || closed) return;
      connecting = true;

      const apiKey = resolveEffectiveApiKey(setupMsg?.apiKey);
      const clients = getSharedClients(apiKey);
      if (!clients) {
        safeSendToClient({ error: { code: 503, message: 'GEMINI_API_KEY is not configured on the server.' } });
        try {
          clientWs.close(1008, 'Server Gemini key missing');
        } catch {
          // ignore
        }
        return;
      }

      const { model, config } = buildSdkLiveConnectConfig(setupMsg?.setup || setupMsg);

      try {
        const liveSession = await clients.liveAi.live.connect({
          model,
          config,
          callbacks: {
            onmessage: (serverMessage) => {
              if (closed) return;
              if (serverMessage?.setupComplete !== undefined) {
                setupCompleteForwarded = true;
              }
              safeSendToClient(serverMessage);
            },
            onerror: (err) => {
              if (closed) return;
              const message = String(err?.message || err?.error?.message || 'Gemini Live upstream error');
              safeSendToClient({ error: { message } });
            },
            onclose: (ev) => {
              if (closed) return;
              closed = true;
              const code = typeof ev?.code === 'number' && ev.code >= 1000 && ev.code <= 4999 ? ev.code : 1000;
              const reason = String(ev?.reason || '').slice(0, 120);
              try {
                if (clientWs.readyState === 1 || clientWs.readyState === 0) {
                  clientWs.close(code === 1005 || code === 1006 ? 1000 : code, reason);
                }
              } catch {
                // ignore
              }
            },
          },
        });

        if (closed) {
          try {
            liveSession.close();
          } catch {
            // ignore
          }
          return;
        }

        session = liveSession;
        // Ensure client always receives setupComplete if the SDK resolved after setup
        setTimeout(() => {
          if (!closed && !setupCompleteForwarded && clientWs.readyState === 1) {
            setupCompleteForwarded = true;
            safeSendToClient({ setupComplete: {} });
          }
        }, 120);

        while (queuedClientMessages.length > 0) {
          forwardInputToSession(queuedClientMessages.shift());
        }
      } catch (err) {
        const message = String(err?.message || 'Gemini Live connect failed');
        safeSendToClient({ error: { code: 1011, message } });
        try {
          if (clientWs.readyState === 1 || clientWs.readyState === 0) {
            clientWs.close(1011, message.slice(0, 120));
          }
        } catch {
          // ignore
        }
      }
    };

    clientWs.on('message', (rawData) => {
      if (closed) return;
      let msg;
      try {
        const str = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        msg = JSON.parse(str);
      } catch {
        return;
      }

      if (msg?.setup && !session && !connecting) {
        startLiveSession(msg);
        return;
      }

      if (!session) {
        if (queuedClientMessages.length < 32) {
          queuedClientMessages.push(msg);
        }
        return;
      }

      forwardInputToSession(msg);
    });

    const cleanup = () => {
      if (closed) return;
      closed = true;
      queuedClientMessages.length = 0;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore
        }
        session = null;
      }
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  return wss;
}

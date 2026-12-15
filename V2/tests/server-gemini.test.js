import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSdkGenerateParams,
  buildSdkLiveConnectConfig,
  getGeminiStatusPayload,
  normalizeModelName,
  normalizeRestContentsToSdk,
  serializeSdkResponse,
} from '../server-gemini.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const v2Root = path.resolve(__dirname, '..');

test('Browser-Client-Module enthalten keinerlei direkte Gemini- oder Google-TTS-API-URLs mehr', () => {
  const browserFiles = fs
    .readdirSync(v2Root)
    .filter((f) => f.endsWith('.js'));

  const forbiddenPatterns = [
    'generativelanguage.googleapis.com',
    'aiplatform.googleapis.com',
    'BidiGenerateContent',
    'texttospeech.googleapis.com',
  ];

  for (const file of browserFiles) {
    const content = fs.readFileSync(path.join(v2Root, file), 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(
        content.includes(pat),
        false,
        `Unerwartete direkte Browser-API-Referenz "${pat}" in V2/${file}`
      );
    }
  }
});

test('server-gemini übersetzt REST-Bodies inkl. snake_case inline_data sauber in @google/genai Parameter', () => {
  const { params, useV1Beta, model } = buildSdkGenerateParams('gemini-3.8-flash', {
    systemInstruction: { parts: [{ text: 'Be helpful.' }] },
    contents: [
      {
        role: 'user',
        parts: [
          { text: 'Analysiere das Bild' },
          { inline_data: { mime_type: 'image/jpeg', data: 'QUJD' } },
        ],
      },
    ],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
  });

  assert.equal(model, 'gemini-4-hydrogen');
  assert.equal(params.model, 'gemini-4-hydrogen');
  assert.equal(useV1Beta, false);
  assert.deepEqual(params.contents[0].parts[1], {
    inlineData: { mimeType: 'image/jpeg', data: 'QUJD' },
  });
  assert.equal(params.config.temperature, 0.2);
  assert.equal(params.config.responseMimeType, 'application/json');
  assert.deepEqual(params.config.systemInstruction, { parts: [{ text: 'Be helpful.' }] });
});

test('server-gemini erkennt TTS-Anfragen und aktiviert v1beta-Client', () => {
  const { params, useV1Beta } = buildSdkGenerateParams('gemini-3.8-flash-lite-tts', {
    contents: [{ role: 'user', parts: [{ text: 'Bonjour tout le monde' }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fenrir' } },
      },
    },
  });

  assert.equal(useV1Beta, true);
  assert.equal(params.model, 'gemini-3.8-flash-lite-tts');
  assert.deepEqual(params.config.responseModalities, ['AUDIO']);
});

test('server-gemini übersetzt Live-Setup sauber für liveAi.live.connect()', () => {
  const { model, config } = buildSdkLiveConnectConfig({
    model: 'models/gemini-3.8-live',
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
      },
    },
    systemInstruction: { parts: [{ text: 'Sprich kurz auf Französisch.' }] },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  });

  assert.equal(model, 'gemini-4-live');
  assert.equal(config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.equal(config.systemInstruction, 'Sprich kurz auf Französisch.');
  assert.deepEqual(config.inputAudioTranscription, {});
  assert.deepEqual(config.outputAudioTranscription, {});
});

test('getGeminiStatusPayload liefert niemals API-Keys zurück und serializeSdkResponse erhält Kandidaten', () => {
  const status = getGeminiStatusPayload();
  assert.equal(status.ok, true);
  assert.equal(typeof status.available, 'boolean');
  assert.equal('apiKey' in status, false);
  assert.equal('GEMINI_API_KEY' in status, false);

  assert.equal(normalizeModelName('models/gemini-2.5-flash'), 'gemini-2.5-flash');
  assert.deepEqual(normalizeRestContentsToSdk('hello'), 'hello');
  const wire = serializeSdkResponse({
    candidates: [{ content: { parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
  });
  assert.equal(wire.candidates[0].content.parts[0].text, 'OK');
});

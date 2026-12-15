import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeminiCandidateRoutes,
  buildGeminiStreamUrl,
  buildGeminiLiveWebSocketUrl,
  hasGeminiAccess,
  setServerGeminiAvailable,
  GEMINI_FAST_TEXT_MODELS,
  GEMINI_TEXT_MODELS,
} from '../gemini-client.js';

test('Alle Gemini-Kandidaten routen ausschließlich über den Server-Endpunkt /api/gemini', () => {
  const routes = buildGeminiCandidateRoutes(
    '',
    GEMINI_FAST_TEXT_MODELS[0],
    GEMINI_FAST_TEXT_MODELS.slice(1)
  );
  assert.ok(routes.length >= 2);
  assert.ok(routes.every((r) => r.surface === 'server'));
  assert.ok(routes.every((r) => r.url === '/api/gemini'));
  assert.equal(
    routes.some((r) => r.url.includes('generativelanguage.googleapis.com') || r.url.includes('aiplatform.googleapis.com')),
    false
  );
});

test('Streaming- und Live-API-Endpunkte zeigen ausschließlich auf Same-Origin-Serverrouten', () => {
  assert.equal(buildGeminiStreamUrl(), '/api/gemini/stream');
  const liveUrl = buildGeminiLiveWebSocketUrl();
  assert.ok(liveUrl.endsWith('/api/gemini/live'));
  assert.equal(liveUrl.includes('generativelanguage.googleapis.com'), false);
});

test('hasGeminiAccess funktioniert ohne Browser-Key, sobald Server-Gemini verfügbar ist', () => {
  setServerGeminiAvailable(false);
  assert.equal(hasGeminiAccess({}), false);
  assert.equal(hasGeminiAccess({ geminiApiKey: 'AIzaUnitTestKey' }), true);

  setServerGeminiAvailable(true);
  assert.equal(hasGeminiAccess({}), true);
  assert.equal(hasGeminiAccess(null), true);

  // Reset to Node default so other unit tests stay isolated
  setServerGeminiAvailable(false);
  assert.ok(GEMINI_TEXT_MODELS.includes('gemini-4-hydrogen'));
});

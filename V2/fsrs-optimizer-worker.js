/**
 * fsrs-optimizer-worker.js — Off-Main-Thread ES Module Web Worker for FSRS-6 Optimization
 *
 * Runs the 21-parameter FSRS-6 coordinate optimization completely off the UI thread
 * so cards, audio, and animations never stutter during background personalization.
 */

import { optimizeFsrs6WeightsAsync } from './fsrs-optimizer.js';

self.onmessage = async (event) => {
  const msg = event?.data || {};
  const { id, type, cardSequences, options } = msg;
  if (type !== 'optimize') return;

  try {
    const result = await optimizeFsrs6WeightsAsync(cardSequences || [], {
      ...(options || {}),
      yieldMs: 0,
      onProgress: (progress) => {
        self.postMessage({ id, type: 'progress', progress });
      },
    });
    self.postMessage({ id, type: 'result', result });
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      error: err?.message || String(err || 'Worker optimization failed'),
    });
  }
};

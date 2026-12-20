/**
 * haptics-service.js — Configurable Tactile Feedback (Android Native Bridge + Web Vibration API)
 *
 * Unterstützt drei Stufen: 'off', 'soft' (Standard), 'strong'.
 * Bevorzugt window.AndroidHaptics (native Android View.performHapticFeedback / VibrationEffect)
 * und nutzt im Browser navigator.vibrate(...) als Fallback.
 */

export const HAPTIC_LEVELS = Object.freeze(['off', 'soft', 'strong']);
export const DEFAULT_HAPTIC_LEVEL = 'soft';

export const HAPTIC_PATTERNS = Object.freeze({
  soft: Object.freeze({
    tap: 8,
    select: 12,
    success: Object.freeze([10, 26, 14]),
    warning: Object.freeze([18, 32, 18]),
  }),
  strong: Object.freeze({
    tap: 16,
    select: 22,
    success: Object.freeze([18, 32, 26]),
    warning: Object.freeze([28, 36, 28]),
  }),
});

const INTERACTIVE_SELECTOR = [
  'button',
  '[role="tab"]',
  '[role="radio"]',
  '[role="switch"]',
  'input[type="checkbox"]',
  'summary',
  '.ui-control',
  '.btn',
  '.icon-btn',
  '.nav-tab',
  '.subnav-btn',
  '.seg-slider-btn',
  '.widget-tone-btn',
  '.widget-target-tab',
  '.widget-icon-option',
  '.theme-choice-btn',
  '.contrast-seg-btn',
  '.srs-btn',
  '.dl-rate-btn',
].join(', ');

let currentLevel = DEFAULT_HAPTIC_LEVEL;
let lastFiredAtMs = 0;
let installedCleanup = null;

export function normalizeHapticLevel(raw) {
  if (raw === false || raw === 'off' || raw === 'none' || raw === 0) return 'off';
  if (raw === 'strong' || raw === 'high') return 'strong';
  if (raw === true || raw === 'soft' || raw === 'light' || raw === 'subtle') return 'soft';
  return DEFAULT_HAPTIC_LEVEL;
}

export function setHapticLevel(level) {
  currentLevel = normalizeHapticLevel(level);
  try {
    if (typeof window !== 'undefined' && window.AndroidHaptics && typeof window.AndroidHaptics.setEnabled === 'function') {
      window.AndroidHaptics.setEnabled(currentLevel !== 'off');
    }
    if (currentLevel === 'off' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0);
    }
  } catch {
    // ignore
  }
  return currentLevel;
}

export function getHapticLevel() {
  return currentLevel;
}

export function getHapticPattern(kind = 'tap', level = currentLevel) {
  const normLevel = normalizeHapticLevel(level);
  if (normLevel === 'off') return null;
  const table = HAPTIC_PATTERNS[normLevel] || HAPTIC_PATTERNS.soft;
  return table[kind] || table.tap;
}

export function isHapticsSupported(env = typeof window !== 'undefined' ? window : null) {
  if (!env) return false;
  if (env.AndroidHaptics && typeof env.AndroidHaptics.vibrate === 'function') return true;
  if (env.navigator && typeof env.navigator.vibrate === 'function') return true;
  return false;
}

export function triggerHaptic(kind = 'tap', options = {}) {
  const level = normalizeHapticLevel(options.level ?? currentLevel);
  if (level === 'off') return false;

  const now = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const minGapMs = typeof options.minGapMs === 'number' ? options.minGapMs : 42;
  if (!options.force && now - lastFiredAtMs < minGapMs) {
    return false;
  }
  lastFiredAtMs = now;

  const env = options.env || (typeof window !== 'undefined' ? window : null);
  if (!env) return false;

  // 1. Native Android WebView bridge (preferred: crisp hardware haptic engine)
  try {
    if (env.AndroidHaptics && typeof env.AndroidHaptics.vibrate === 'function') {
      env.AndroidHaptics.vibrate(String(kind || 'tap'), level);
      return true;
    }
  } catch {
    // fall through to Web Vibration API
  }

  // 2. Web Vibration API fallback (Android Chrome / PWA)
  const pattern = getHapticPattern(kind, level);
  if (!pattern) return false;
  try {
    if (env.navigator && typeof env.navigator.vibrate === 'function') {
      return Boolean(env.navigator.vibrate(Array.isArray(pattern) ? [...pattern] : pattern));
    }
  } catch {
    return false;
  }
  return false;
}

function resolveKindForElement(el) {
  if (!el) return 'tap';
  const explicit = el.dataset?.haptic;
  if (explicit && ['tap', 'select', 'success', 'warning', 'off'].includes(explicit)) {
    return explicit;
  }
  if (el.dataset?.hapticLevel === 'off' || el.id === 'setting-haptics-enabled') {
    return 'off';
  }
  const id = el.id || '';
  if (id === 'rate-again' || id === 'dl-rate-again' || el.classList.contains('btn-danger-soft')) {
    return 'warning';
  }
  if (
    id === 'rate-good' ||
    id === 'rate-perfect' ||
    id === 'dl-rate-good' ||
    id === 'dl-rate-easy' ||
    id === 'save-settings-btn'
  ) {
    return 'success';
  }
  if (
    el.matches('[role="tab"], [role="radio"], .seg-slider-btn, .nav-tab, .subnav-btn, .theme-choice-btn, .widget-tone-btn')
  ) {
    return 'select';
  }
  return 'tap';
}

export function installGlobalHaptics({ getLevel } = {}) {
  if (typeof document === 'undefined') return () => {};
  if (installedCleanup) installedCleanup();

  const onPointerDown = (event) => {
    if (event.button && event.button !== 0) return;
    const target = event.target?.closest?.(INTERACTIVE_SELECTOR);
    if (!target) return;
    if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;

    const kind = resolveKindForElement(target);
    if (kind === 'off') return;

    const level = typeof getLevel === 'function' ? getLevel() : currentLevel;
    triggerHaptic(kind, { level });
  };

  document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
  installedCleanup = () => {
    document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    installedCleanup = null;
  };
  return installedCleanup;
}

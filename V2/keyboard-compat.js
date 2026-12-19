/**
 * keyboard-compat.js — Frei belegbare Tipp-Taste & volle Tastatur-/IME-/Samsung-AI-Kompatibilität
 *
 * - Speichert und prüft benutzerdefinierte Tastenkürzel für den Buchstaben-Tipp (Standard: T).
 * - Schützt IME-Komposition (`isComposing` / keyCode 229), System-Kombinationen (Ctrl/Meta/Alt)
 *   und Eingabefelder, damit Samsung Tastatur (inkl. Galaxy AI Schreibassistent), Gboard,
 *   Autokorrektur, Rechtschreibprüfung, Spracheingabe und Zwischenablage uneingeschränkt funktionieren.
 */

export const DEFAULT_TIP_SHORTCUT = Object.freeze({
  key: 't',
  code: 'KeyT',
  label: 'T',
  disabled: false,
});

const RESERVED_CONFLICT_KEYS = Object.freeze({
  ' ': 'Karte aufdecken (Leertaste)',
  space: 'Karte aufdecken (Leertaste)',
  enter: 'Karte aufdecken (Enter)',
  arrowdown: 'Bewertung: Nochmal (↓)',
  arrowleft: 'Bewertung: Schwer (←)',
  arrowright: 'Bewertung: Gut (→)',
  arrowup: 'Bewertung: Einfach (↑)',
  '1': 'Bewertung: Nochmal (1)',
  '2': 'Bewertung: Schwer (2)',
  '3': 'Bewertung: Gut (3)',
  '4': 'Bewertung: Einfach (4)',
  b: 'Beispielsatz aus-/einfahren (B)',
  f: 'Fokus-Modus (F)',
  s: 'Statistik öffnen (S)',
  k: 'Kommentar-Modus (K)',
  a: 'Wort vorlesen (A)',
  r: 'Beispielsatz vorlesen (R)',
  c: 'Kontext-Hinweis (C)',
  h: 'Hör-Modus (H)',
  d: 'Lernrichtung wechseln (D)',
  e: 'Satz-Einsetz-Modus (E)',
  m: 'Mikrofon umschalten (M)',
  i: 'Merkbild laden (I)',
  '?': 'Tastenkürzel-Hilfe (?)',
});

const MODIFIER_ONLY_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'NumLock', 'ScrollLock']);

/**
 * Formatiert einen Key/Code lesbar für Kbd-Badges und Einstellungen.
 */
export function formatShortcutLabel(key = '', code = '') {
  const k = String(key || '');
  const c = String(code || '');
  if (!k && !c) return '';
  if (k === ' ' || c === 'Space') return 'Leertaste';
  if (k === 'Tab' || c === 'Tab') return 'Tab';
  if (k === 'Enter') return 'Enter';
  if (k === 'Backspace') return 'Backspace';
  if (k === 'Delete') return 'Entf';
  if (k === 'ArrowUp') return '↑';
  if (k === 'ArrowDown') return '↓';
  if (k === 'ArrowLeft') return '←';
  if (k === 'ArrowRight') return '→';
  if (k.length === 1) return k.toUpperCase();
  return k;
}

/**
 * Normalisiert die gespeicherte Tipp-Tasten-Einstellung (`string` oder `{ key, code, label, disabled }`).
 */
export function normalizeTipShortcut(raw) {
  if (raw === null || raw === '') {
    return { key: '', code: '', label: '', disabled: true };
  }
  if (raw === undefined) {
    return { ...DEFAULT_TIP_SHORTCUT };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'off') {
      return { key: '', code: '', label: '', disabled: true };
    }
    const normKey = trimmed.length === 1 ? trimmed.toLowerCase() : trimmed;
    const inferredCode =
      trimmed.length === 1 && /^[a-z]$/i.test(trimmed)
        ? `Key${trimmed.toUpperCase()}`
        : trimmed.length === 1 && /^[0-9]$/.test(trimmed)
          ? `Digit${trimmed}`
          : '';
    return {
      key: normKey,
      code: inferredCode,
      label: formatShortcutLabel(normKey, inferredCode),
      disabled: false,
    };
  }
  if (typeof raw === 'object') {
    if (raw.disabled) {
      return { key: '', code: '', label: '', disabled: true };
    }
    const key = String(raw.key || '').trim();
    const code = String(raw.code || '').trim();
    if (!key && !code) {
      return { ...DEFAULT_TIP_SHORTCUT };
    }
    const normKey = key.length === 1 ? key.toLowerCase() : key;
    return {
      key: normKey,
      code,
      label: String(raw.label || formatShortcutLabel(normKey, code)),
      disabled: false,
    };
  }
  return { ...DEFAULT_TIP_SHORTCUT };
}

/**
 * Erfasst eine beliebige Taste im Einstellungs-Rekorder (ignoriert reine Modifier & IME-Zwischencodes).
 * `Escape` liefert `{ cancelled: true }`.
 */
export function captureShortcutFromEvent(e) {
  if (!e) return null;
  if (e.isComposing || e.keyCode === 229 || e.key === 'Process' || e.key === 'Unidentified') {
    return null;
  }
  if (e.key === 'Escape') {
    return { cancelled: true };
  }
  if (MODIFIER_ONLY_KEYS.has(e.key)) {
    return null;
  }
  const key = e.key === ' ' ? ' ' : String(e.key || '');
  const code = String(e.code || '');
  const normKey = key.length === 1 ? key.toLowerCase() : key;
  return {
    cancelled: false,
    shortcut: {
      key: normKey,
      code,
      label: formatShortcutLabel(key, code),
      disabled: false,
    },
  };
}

/**
 * Prüft, ob die gewählte Tipp-Taste auf ein bereits belegtes Kürzel fällt (nur als freundlicher Hinweis).
 */
export function describeTipShortcutConflict(raw) {
  const sc = normalizeTipShortcut(raw);
  if (sc.disabled) return '';
  const k = (sc.key || '').toLowerCase();
  return RESERVED_CONFLICT_KEYS[k] || '';
}

/**
 * Prüft sicher, ob das Event-Ziel ein aktives Texteingabefeld ist (inkl. contenteditable & ARIA textbox).
 */
export function isEditableKeyboardTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = String(target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function') {
    if (target.closest('[contenteditable="true"], [contenteditable=""], [role="textbox"]')) {
      return true;
    }
  }
  return false;
}

/**
 * Prüft, ob das KeyboardEvent gerade in einer IME-Komposition (Samsung Tastatur / Gboard / AI-Einfügung)
 * oder mit System-Modifiern (Ctrl/Cmd/Alt) stattfindet und daher nicht abgefangen werden darf.
 */
export function isImeOrSystemKeyboardEvent(e) {
  if (!e) return true;
  if (e.isComposing || e.keyCode === 229 || e.key === 'Process' || e.key === 'Dead') return true;
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  return false;
}

/**
 * Prüft, ob ein KeyboardEvent der konfigurierten Tipp-Taste entspricht.
 */
export function matchesTipShortcut(e, rawSetting) {
  if (!e || isImeOrSystemKeyboardEvent(e)) return false;
  const sc = normalizeTipShortcut(rawSetting);
  if (sc.disabled) return false;
  const evKey = e.key === ' ' ? ' ' : String(e.key || '');
  const normEvKey = evKey.length === 1 ? evKey.toLowerCase() : evKey;
  if (sc.key && normEvKey === sc.key) return true;
  if (sc.code && e.code && e.code === sc.code) return true;
  return false;
}

const SENSITIVE_FIELD_IDS = new Set([
  'key-gemini',
  'key-google-tts',
  'key-openai',
  'key-anthropic',
  'key-elevenlabs',
  'setting-reset-passcode',
  'reset-passcode-input',
  'dsd-pass-input',
  'json-editor-textarea',
  'color-hex-bg',
  'color-hex-fg',
  'color-hex-surface',
  'color-hex-accent',
]);

/**
 * Aktiviert auf allen regulären Textfeldern (nicht Passwort/Code) alle nativen Tastaturfunktionen:
 * Samsung Galaxy AI Schreibassistent (`writingsuggestions="true"`), Rechtschreibprüfung,
 * Autokorrektur, Wisch-Eingabe, Zwischenablage und Wortvorschläge.
 */
export function applyFullKeyboardSupport(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let updated = 0;
  const fields = root.querySelectorAll('input, textarea');
  for (const el of fields) {
    const tag = String(el.tagName || '').toUpperCase();
    const type = String(el.getAttribute('type') || 'text').toLowerCase();
    const id = String(el.id || '');
    if (
      type === 'password' ||
      type === 'hidden' ||
      type === 'checkbox' ||
      type === 'radio' ||
      type === 'range' ||
      type === 'file' ||
      type === 'color' ||
      type === 'number' ||
      type === 'date' ||
      SENSITIVE_FIELD_IDS.has(id)
    ) {
      continue;
    }
    if (tag === 'TEXTAREA' || type === 'text' || type === 'search' || type === 'email' || type === 'url') {
      if (el.getAttribute('autocomplete') === 'off') {
        el.setAttribute('autocomplete', 'on');
      }
      if (el.getAttribute('spellcheck') === 'false') {
        el.setAttribute('spellcheck', 'true');
      } else if (!el.hasAttribute('spellcheck')) {
        el.setAttribute('spellcheck', 'true');
      }
      if (!el.hasAttribute('autocorrect')) {
        el.setAttribute('autocorrect', 'on');
      }
      if (!el.hasAttribute('writingsuggestions')) {
        el.setAttribute('writingsuggestions', 'true');
      }
      updated += 1;
    }
  }
  return updated;
}

/**
 * Beobachtet den DOM leichtgewichtig, damit auch dynamisch gerenderte Eingabefelder
 * (z. B. Chat, Cloze, Reader, Grammatik, Abitur) sofort volle Samsung-Tastatur- & AI-Unterstützung haben.
 */
export function installFullKeyboardSupportObserver(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.body) return () => {};
  applyFullKeyboardSupport(doc);
  if (typeof MutationObserver === 'undefined') return () => {};
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    const run = () => {
      scheduled = false;
      applyFullKeyboardSupport(doc);
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 16);
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}

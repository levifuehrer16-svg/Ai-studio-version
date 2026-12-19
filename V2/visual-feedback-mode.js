/**
 * visual-feedback-mode.js — Visueller Kommentar-Modus mit feedback.md-Export
 *
 * Ermöglicht direktes Anklicken beliebiger UI-Elemente (Taste K oder ✎-Button),
 * speichert Welt, Theme, exakten CSS-Selektor, sichtbaren Text, Viewport und Notiz
 * in localStorage und exportiert alle Notizen als fertige feedback.md.
 */

export const VISUAL_FEEDBACK_STORAGE_KEY = 'vocabeln_visual_feedback_v1';

export function buildElementSelector(el) {
  if (!el || typeof el !== 'object') return 'unknown';
  if (el.id) return `#${el.id}`;
  const parts = [];
  let cur = el;
  let depth = 0;
  while (cur && depth < 4) {
    const tag = String(cur.tagName || 'div').toLowerCase();
    if (cur.id) {
      parts.unshift(`#${cur.id}`);
      break;
    }
    const section = cur.getAttribute?.('data-section');
    if (section) {
      parts.unshift(`${tag}[data-section="${section}"]`);
      break;
    }
    const cls = typeof cur.className === 'string'
      ? cur.className
          .trim()
          .split(/\s+/)
          .filter((c) => c && !c.startsWith('vfb-'))
          .slice(0, 2)
      : [];
    parts.unshift(cls.length ? `${tag}.${cls.join('.')}` : tag);
    cur = cur.parentElement;
    depth++;
  }
  return parts.join(' > ') || 'body';
}

export function formatFeedbackMarkdown(entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const header = [
    '# Index OS — Visuelles UI-Feedback',
    '',
    `Exportiert: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    `Einträge: ${list.length}`,
    '',
  ];
  if (list.length === 0) {
    return `${header.join('\n')}_Keine Notizen erfasst._\n`;
  }
  const lines = list.map((item) => {
    const world = item.world || 'Vokabeln';
    const theme = item.theme || 'Hell';
    const selector = item.selector || 'unknown';
    const text = String(item.text || '').replace(/\s+/g, ' ').trim().slice(0, 48);
    const viewport = item.viewport ? ` (${item.viewport})` : '';
    const note = String(item.note || '').trim();
    return `- [${world} | ${theme}${viewport} | \`${selector}\` | "${text}"]: ${note}`;
  });
  return `${header.join('\n')}${lines.join('\n')}\n`;
}

export function createVisualFeedbackController({
  getContext,
  showToast,
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
} = {}) {
  let active = false;
  let barEl = null;
  let popoverEl = null;
  let selectedTarget = null;
  let entries = loadEntries();

  function loadEntries() {
    if (!storage) return [];
    try {
      const raw = storage.getItem(VISUAL_FEEDBACK_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveEntries() {
    if (!storage) return;
    try {
      storage.setItem(VISUAL_FEEDBACK_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // ignore storage errors
    }
  }

  function resolveThemeLabel(rawTheme) {
    if (rawTheme === 'dark') return 'Schiefer';
    if (rawTheme === 'eink') return 'E-Ink';
    return 'Hell';
  }

  function closePopover() {
    if (selectedTarget) {
      selectedTarget.classList.remove('vfb-selected-target');
      selectedTarget = null;
    }
    if (popoverEl) {
      popoverEl.remove();
      popoverEl = null;
    }
  }

  function updateBar() {
    if (!barEl) return;
    const countEl = barEl.querySelector('#vfb-count');
    if (countEl) {
      countEl.textContent = `${entries.length} ${entries.length === 1 ? 'Notiz' : 'Notizen'}`;
    }
  }

  function exportMarkdown() {
    const md = formatFeedbackMarkdown(entries);
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(md).catch(() => {});
      }
    } catch {
      // ignore clipboard errors
    }
    try {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'feedback.md';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // ignore download errors
    }
    showToast?.(`feedback.md exportiert (${entries.length} Einträge)`);
    return md;
  }

  function openPopoverFor(el, clientX, clientY) {
    closePopover();
    selectedTarget = el;
    el.classList.add('vfb-selected-target');

    const ctx = getContext?.() || {};
    const selector = buildElementSelector(el);
    const snippet = String(el.innerText || el.getAttribute?.('aria-label') || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
    const world = ctx.world || 'Vokabeln';
    const theme = resolveThemeLabel(ctx.theme || document.documentElement.dataset.theme);
    const viewport = `${window.innerWidth}x${window.innerHeight}`;

    popoverEl = document.createElement('div');
    popoverEl.className = 'vfb-popover';
    popoverEl.setAttribute('role', 'dialog');
    popoverEl.setAttribute('aria-label', 'UI-Kommentar hinzufügen');
    popoverEl.innerHTML = `
      <div class="vfb-popover-head">
        <span class="mono-metric vfb-selector-chip">${selector.replace(/</g, '&lt;')}</span>
        <button type="button" class="ui-control vfb-close-btn" id="vfb-pop-close" aria-label="Abbrechen">✕</button>
      </div>
      <div class="vfb-meta-line">${world} · ${theme} · ${viewport}</div>
      <textarea id="vfb-note-input" class="vfb-textarea" rows="3" placeholder="Was soll an diesem Element angepasst werden?"></textarea>
      <div class="vfb-popover-actions">
        <button type="button" class="ui-control" id="vfb-pop-cancel">Abbrechen</button>
        <button type="button" class="ui-control primary" id="vfb-pop-save">Notiz speichern</button>
      </div>
    `;

    document.body.appendChild(popoverEl);
    const rect = popoverEl.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - rect.width - 12, clientX - rect.width / 2));
    const top = Math.max(12, Math.min(window.innerHeight - rect.height - 68, clientY + 14));
    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;

    const input = popoverEl.querySelector('#vfb-note-input');
    input?.focus();

    const save = () => {
      const note = String(input?.value || '').trim();
      if (!note) {
        showToast?.('Bitte eine kurze Notiz eingeben.');
        return;
      }
      entries.push({
        id: `fb_${Date.now()}`,
        world,
        theme,
        viewport,
        selector,
        text: snippet,
        note,
        createdAt: new Date().toISOString(),
      });
      saveEntries();
      updateBar();
      closePopover();
      showToast?.(`Notiz gespeichert (${entries.length})`);
    };

    popoverEl.querySelector('#vfb-pop-close')?.addEventListener('click', closePopover);
    popoverEl.querySelector('#vfb-pop-cancel')?.addEventListener('click', closePopover);
    popoverEl.querySelector('#vfb-pop-save')?.addEventListener('click', save);
    input?.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        save();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePopover();
      }
    });
  }

  const onCaptureClick = (e) => {
    if (!active) return;
    if (e.target.closest?.('.vfb-bar, .vfb-popover')) return;
    e.preventDefault();
    e.stopPropagation();
    openPopoverFor(e.target, e.clientX, e.clientY);
  };

  function ensureBar() {
    if (barEl) return barEl;
    barEl = document.createElement('div');
    barEl.className = 'vfb-bar';
    barEl.innerHTML = `
      <span class="vfb-bar-title">Kommentar-Modus · Element anklicken</span>
      <span class="mono-metric vfb-bar-count" id="vfb-count">0 Notizen</span>
      <button type="button" class="ui-control" id="vfb-export-btn">feedback.md</button>
      <button type="button" class="ui-control" id="vfb-clear-btn">Leeren</button>
      <button type="button" class="ui-control primary" id="vfb-done-btn">Beenden [K]</button>
    `;
    document.body.appendChild(barEl);
    barEl.querySelector('#vfb-export-btn')?.addEventListener('click', exportMarkdown);
    barEl.querySelector('#vfb-clear-btn')?.addEventListener('click', () => {
      entries = [];
      saveEntries();
      updateBar();
      showToast?.('Kommentar-Liste geleert');
    });
    barEl.querySelector('#vfb-done-btn')?.addEventListener('click', () => setActive(false));
    updateBar();
    return barEl;
  }

  function setActive(next) {
    const targetState = Boolean(next);
    if (targetState === active) return active;
    active = targetState;
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('vfb-active', active);
      document.getElementById('visual-feedback-btn')?.classList.toggle('is-active', active);
      if (active) {
        ensureBar();
        document.addEventListener('click', onCaptureClick, true);
        showToast?.('Kommentar-Modus aktiv — Element anklicken für feedback.md');
      } else {
        document.removeEventListener('click', onCaptureClick, true);
        closePopover();
        if (barEl) {
          barEl.remove();
          barEl = null;
        }
      }
    }
    return active;
  }

  return {
    isActive: () => active,
    setActive,
    toggle: () => setActive(!active),
    getEntries: () => [...entries],
    exportMarkdown,
  };
}

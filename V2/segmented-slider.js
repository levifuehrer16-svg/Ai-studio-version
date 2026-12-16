/**
 * Index OS — Wiederverwendbare viereckige Segmented-Slider-Komponente
 * - Barrierefrei: role="tablist", role="tab", aria-selected, Pfeiltasten-Navigation
 * - Echte Gleit-Animation über .seg-slider-thumb (translateX + width)
 * - Unterstützt Modus-Farbtöne ("vocab" = Bernstein/Schiefer, "grammar" = Editorial-Rot)
 */

export function createSegmentedSlider({
  container,
  options = [],
  value = '',
  tone = 'vocab',
  ariaLabel = 'Ansicht wählen',
  compact = false,
  onChange,
} = {}) {
  if (!container) return null;

  let currentValue = value || options[0]?.id || '';
  let currentTone = tone;
  let currentOptions = Array.isArray(options) ? [...options] : [];

  const root = document.createElement('div');
  root.className = `seg-slider${compact ? ' is-compact' : ''}`;
  root.setAttribute('role', 'tablist');
  root.setAttribute('aria-label', ariaLabel);
  root.dataset.tone = currentTone;

  const thumb = document.createElement('div');
  thumb.className = 'seg-slider-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  root.appendChild(thumb);

  const buttons = new Map();

  function positionThumb() {
    const activeBtn = buttons.get(currentValue);
    if (!activeBtn) {
      thumb.style.opacity = '0';
      return;
    }
    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    if (width <= 0) return;
    thumb.style.opacity = '1';
    thumb.style.width = `${width}px`;
    thumb.style.transform = `translateX(${left}px)`;
  }

  function syncSelection({ emit = false } = {}) {
    const activeOpt = currentOptions.find((o) => o.id === currentValue);
    const resolvedTone = activeOpt?.tone || currentTone;
    root.dataset.tone = resolvedTone;

    for (const [id, btn] of buttons.entries()) {
      const selected = id === currentValue;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(positionThumb);
    } else {
      positionThumb();
    }

    if (emit && typeof onChange === 'function') {
      onChange(currentValue);
    }
  }

  function renderOptions() {
    buttons.clear();
    root.replaceChildren(thumb);

    currentOptions.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-slider-btn';
      btn.setAttribute('role', 'tab');
      btn.dataset.segId = opt.id;
      btn.textContent = opt.label;

      btn.addEventListener('click', () => {
        if (currentValue === opt.id) {
          if (typeof onChange === 'function') onChange(opt.id);
          return;
        }
        currentValue = opt.id;
        syncSelection({ emit: true });
      });

      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = (idx + dir + currentOptions.length) % currentOptions.length;
        const nextOpt = currentOptions[nextIdx];
        if (!nextOpt) return;
        currentValue = nextOpt.id;
        syncSelection({ emit: true });
        buttons.get(nextOpt.id)?.focus();
      });

      buttons.set(opt.id, btn);
      root.appendChild(btn);
    });

    syncSelection({ emit: false });
  }

  // Touch-Swipe direkt auf dem Slider
  let dragStartX = null;
  root.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches && e.touches.length === 1) {
        dragStartX = e.touches[0].clientX;
      }
    },
    { passive: true }
  );
  root.addEventListener(
    'touchend',
    (e) => {
      if (dragStartX === null || !e.changedTouches || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - dragStartX;
      dragStartX = null;
      if (Math.abs(dx) < 28) return;
      const idx = currentOptions.findIndex((o) => o.id === currentValue);
      if (idx === -1) return;
      const nextIdx = dx > 0
        ? Math.min(currentOptions.length - 1, idx + 1)
        : Math.max(0, idx - 1);
      if (nextIdx !== idx) {
        currentValue = currentOptions[nextIdx].id;
        syncSelection({ emit: true });
      }
    },
    { passive: true }
  );

  renderOptions();
  container.replaceChildren(root);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => positionThumb());
    resizeObserver.observe(root);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', positionThumb);
  }

  return {
    getValue: () => currentValue,
    setValue: (nextVal, { emit = false, tone: nextTone } = {}) => {
      if (nextTone) currentTone = nextTone;
      if (currentOptions.some((o) => o.id === nextVal)) {
        currentValue = nextVal;
      }
      syncSelection({ emit });
    },
    reposition: positionThumb,
    destroy: () => {
      resizeObserver?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', positionThumb);
      }
    },
  };
}

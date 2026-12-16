/**
 * Grammatik-Dashboard-Widget (Top-3 Baustellen, Error Vault & Grammatik-Kapitel).
 *
 * Rein additiv: rendert in ein Stage-Element, baut DOM nativ auf (keine
 * ungeprüften Userdaten via innerHTML), nutzt ausschließlich Design-Tokens
 * aus `design-system.css`.
 */

const STATUS_LABEL = {
  critical: 'Kritisch',
  unstable: 'Unsicher',
  mastered: 'Sitzt',
  untested: 'Ungetestet',
};

const VIEW_TITLES = {
  overview: 'Grammatik-Baustellen',
  vault: 'Grammar Error Vault',
  chapters: 'Grammatik-Kapitel',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function renderRow(rule, state, onStartDrill) {
  const row = el('div', 'gd-row');

  const top = el('div', 'gd-row-top');
  top.appendChild(el('span', 'gd-rule-name', rule?.name || rule?.id));
  const badge = el('span', `gd-badge gd-badge--${state.status}`, STATUS_LABEL[state.status] || state.status);
  top.appendChild(badge);
  row.appendChild(top);

  const pct = Math.round((state.mastery_score ?? 0) * 100);
  const barWrap = el('div', 'gd-bar');
  const fill = el('div', 'gd-bar-fill');
  fill.style.width = `${pct}%`;
  fill.setAttribute('role', 'progressbar');
  fill.setAttribute('aria-valuenow', String(pct));
  fill.setAttribute('aria-valuemin', '0');
  fill.setAttribute('aria-valuemax', '100');
  fill.setAttribute('aria-label', `${rule?.name || rule?.id}: ${pct} %`);
  barWrap.appendChild(fill);
  row.appendChild(barWrap);

  const meta = el('div', 'gd-meta');
  meta.appendChild(el('span', null, `${pct} %`));
  const tierSuffix =
    state.persistence_tier === 'long_term'
      ? ' · Langzeit'
      : state.persistence_tier === 'short_term'
        ? ' · Kurzzeit'
        : '';
  meta.appendChild(el('span', null, `${state.total_hits || 0} ✓ / ${state.total_misses || 0} ✗${tierSuffix}`));
  row.appendChild(meta);

  if (state.slip_count > 0) {
    row.appendChild(el('span', 'gd-slip', 'Flüchtigkeitsfehler'));
  }

  if (state.status !== 'mastered') {
    const btn = el('button', 'gd-drill-btn', 'Live-Drill starten');
    btn.type = 'button';
    btn.addEventListener('click', () => onStartDrill?.(rule));
    row.appendChild(btn);
  }

  return row;
}

/**
 * @param {object} deps
 * @param {() => object} deps.getProfile
 * @param {() => object[]} deps.getRules
 * @param {(n: number) => {rule:object, state:object}[]} deps.getTopPainPoints
 * @param {() => number} [deps.getVaultMistakeCount]
 * @param {(rule: object) => void} [deps.onStartDrill]
 * @param {(opts?: object) => void} [deps.onStartQuickCheck]
 * @param {(mountEl: HTMLElement) => void} [deps.renderSubmissions]
 * @param {(mountEl: HTMLElement) => void} [deps.renderVault]
 * @param {(mountEl: HTMLElement) => void} [deps.renderChapters]
 */
export function createGrammarDashboard({
  getProfile,
  getRules,
  getTopPainPoints,
  getVaultMistakeCount,
  onStartDrill,
  onStartQuickCheck,
  renderSubmissions,
  renderVault,
  renderChapters,
  onViewChange,
}) {
  let activeView = 'overview'; // 'overview' | 'vault' | 'chapters'
  let lastStageEl = null;

  function setView(nextView) {
    const hasVault = typeof renderVault === 'function';
    const hasChapters = typeof renderChapters === 'function';
    const normalized =
      nextView === 'vault' && hasVault
        ? 'vault'
        : nextView === 'chapters' && hasChapters
          ? 'chapters'
          : 'overview';
    if (activeView === normalized) return;
    activeView = normalized;
    if (typeof onViewChange === 'function') onViewChange(activeView);
    if (lastStageEl) render(lastStageEl);
  }

  function render(stageEl) {
    if (!stageEl) return;
    lastStageEl = stageEl;

    const rules = (typeof getRules === 'function' ? getRules() : []) || [];
    const top = (typeof getTopPainPoints === 'function' ? getTopPainPoints(3) : []) || [];
    const hasVault = typeof renderVault === 'function';
    const hasChapters = typeof renderChapters === 'function';
    if (!hasVault && activeView === 'vault') activeView = 'overview';
    if (!hasChapters && activeView === 'chapters') activeView = 'overview';

    const title = VIEW_TITLES[activeView] || VIEW_TITLES.overview;
    const card = el('section', 'gd-card');
    card.setAttribute('aria-label', title);

    const head = el('div', 'gd-head');
    head.appendChild(el('h3', 'gd-title', title));

    if (hasVault || hasChapters) {
      const switcher = el('div', 'gd-mode-switch');
      switcher.setAttribute('role', 'tablist');
      switcher.setAttribute('aria-label', 'Grammatik-Ansicht wechseln');

      const overviewBtn = el('button', 'gd-mode-btn', 'Baustellen & Foto-Ordner');
      overviewBtn.type = 'button';
      overviewBtn.setAttribute('role', 'tab');
      overviewBtn.setAttribute('aria-selected', String(activeView === 'overview'));
      overviewBtn.classList.toggle('is-active', activeView === 'overview');
      overviewBtn.addEventListener('click', () => setView('overview'));
      switcher.appendChild(overviewBtn);

      if (hasVault) {
        const mistakeCount = typeof getVaultMistakeCount === 'function' ? Number(getVaultMistakeCount()) || 0 : 0;
        const vaultLabel = mistakeCount > 0 ? `Error Vault (${mistakeCount})` : 'Error Vault';
        const vaultBtn = el('button', 'gd-mode-btn', vaultLabel);
        vaultBtn.type = 'button';
        vaultBtn.setAttribute('role', 'tab');
        vaultBtn.setAttribute('aria-selected', String(activeView === 'vault'));
        vaultBtn.classList.toggle('is-active', activeView === 'vault');
        vaultBtn.addEventListener('click', () => setView('vault'));
        switcher.appendChild(vaultBtn);
      }

      if (hasChapters) {
        const chaptersBtn = el('button', 'gd-mode-btn', 'Grammatik-Kapitel');
        chaptersBtn.type = 'button';
        chaptersBtn.setAttribute('role', 'tab');
        chaptersBtn.setAttribute('aria-selected', String(activeView === 'chapters'));
        chaptersBtn.classList.toggle('is-active', activeView === 'chapters');
        chaptersBtn.addEventListener('click', () => setView('chapters'));
        switcher.appendChild(chaptersBtn);
      }

      head.appendChild(switcher);
    }

    card.appendChild(head);

    if (activeView === 'vault' && hasVault) {
      const vaultMount = el('div', 'gd-vault-mount');
      card.appendChild(vaultMount);
      renderVault(vaultMount);
      stageEl.replaceChildren(card);
      return;
    }

    if (activeView === 'chapters' && hasChapters) {
      const chaptersMount = el('div', 'gd-chapters-mount');
      card.appendChild(chaptersMount);
      renderChapters(chaptersMount);
      stageEl.replaceChildren(card);
      return;
    }

    const body = el('div', 'gd-body');
    const isColdStart = !top.length || top.every((t) => t.state.status === 'untested');

    if (!rules.length) {
      body.appendChild(el('p', 'gd-empty', 'Kein Regelkatalog geladen.'));
    } else if (isColdStart) {
      body.appendChild(
        el(
          'p',
          'gd-empty',
          'Noch keine Analyse — lade Fotos deiner Mediation/Klausur hoch, schreib einen Text oder starte direkt den KI-2-Min.-Check.'
        )
      );
      if (hasChapters) {
        const ctaWrap = el('div', 'gd-coldstart-cta');
        const checkBtn = el('button', 'gd-drill-btn', 'KI-2-Min.-Check starten');
        checkBtn.type = 'button';
        checkBtn.addEventListener('click', () => {
          if (typeof onStartQuickCheck === 'function') {
            onStartQuickCheck({ language: 'all' });
          } else {
            setView('chapters');
          }
        });
        ctaWrap.appendChild(checkBtn);

        const openChaptersBtn = el('button', 'gc-btn-secondary', 'Grammatik-Kapitel öffnen');
        openChaptersBtn.type = 'button';
        openChaptersBtn.addEventListener('click', () => setView('chapters'));
        ctaWrap.appendChild(openChaptersBtn);
        body.appendChild(ctaWrap);
      }
    } else {
      for (const { rule, state } of top) {
        body.appendChild(renderRow(rule, state, onStartDrill));
      }
      if (hasVault || typeof onStartQuickCheck === 'function') {
        const quickRow = el('div', 'gd-coldstart-cta');
        if (typeof onStartQuickCheck === 'function') {
          const quickBtn = el('button', 'gd-drill-btn', '2-Min.-Check aus Error Vault');
          quickBtn.type = 'button';
          quickBtn.addEventListener('click', () => onStartQuickCheck({ language: 'all' }));
          quickRow.appendChild(quickBtn);
        }
        if (hasVault) {
          const vaultBtn = el('button', 'gc-btn-secondary', 'Error Vault ansehen');
          vaultBtn.type = 'button';
          vaultBtn.addEventListener('click', () => setView('vault'));
          quickRow.appendChild(vaultBtn);
        }
        body.appendChild(quickRow);
      }
    }

    card.appendChild(body);

    if (typeof renderSubmissions === 'function') {
      const subMount = el('div', 'gd-submissions-mount');
      card.appendChild(subMount);
      renderSubmissions(subMount);
    }

    stageEl.replaceChildren(card);
  }

  return { render, setView, getView: () => activeView };
}

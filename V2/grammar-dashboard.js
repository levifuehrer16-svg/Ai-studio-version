/**
 * Grammatik-Dashboard & Bento-Startseite (Übersicht, Kompass, Kapitel,
 * 2-Min.-Check, Baustellen & Foto-Ordner, Error Vault).
 *
 * Rein additiv: baut DOM sicher ohne innerHTML aus Nutzerdaten auf und
 * vermeidet verschachtelte Kästchen-in-Kästchen.
 */

const STATUS_LABEL = {
  critical: 'Kritisch',
  unstable: 'Unsicher',
  mastered: 'Sitzt',
  untested: 'Offen',
};

const VIEW_TITLES = {
  home: 'Grammatik',
  overview: 'Baustellen & Foto-Ordner',
  vault: 'Error Vault',
  chapters: 'Grammatik-Kapitel',
  compass: 'Zeitformen- & Grammatik-Kompass',
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function createIconSvg(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const add = (tag, attrs) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.appendChild(n);
  };

  if (kind === 'compass') {
    add('circle', { cx: '12', cy: '12', r: '9' });
    add('polygon', { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' });
  } else if (kind === 'chapters') {
    add('path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' });
    add('path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' });
  } else if (kind === 'check') {
    add('circle', { cx: '12', cy: '13', r: '8' });
    add('polyline', { points: '12 9 12 13 15 15' });
    add('line', { x1: '9', y1: '2', x2: '15', y2: '2' });
  } else if (kind === 'trend') {
    add('path', { d: 'M3 17l6-6 4 4 8-8' });
    add('polyline', { points: '14 7 21 7 21 14' });
  } else if (kind === 'shield') {
    add('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' });
    add('polyline', { points: '9 12 11 14 15 10' });
  } else if (kind === 'back') {
    add('line', { x1: '19', y1: '12', x2: '5', y2: '12' });
    add('polyline', { points: '12 19 5 12 12 5' });
  } else if (kind === 'arrow') {
    add('line', { x1: '5', y1: '12', x2: '19', y2: '12' });
    add('polyline', { points: '13 6 19 12 13 18' });
  }
  return svg;
}

function renderRow(rule, state, onStartDrill, onOpenCompass) {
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
    const actions = el('div', 'gd-row-actions');
    const btn = el('button', 'gd-drill-btn', 'Live-Drill starten');
    btn.type = 'button';
    btn.addEventListener('click', () => onStartDrill?.(rule));
    actions.appendChild(btn);

    if (typeof onOpenCompass === 'function' && rule?.id) {
      const cmpBtn = el('button', 'gc-btn-ghost', 'Kompass');
      cmpBtn.type = 'button';
      cmpBtn.addEventListener('click', () => onOpenCompass(rule.id));
      actions.appendChild(cmpBtn);
    }
    row.appendChild(actions);
  }

  return row;
}

function buildBentoTile({ id, spanClass, title, subtitle, visualEl, onClick }) {
  const btn = el('button', `gb-tile ${spanClass}`);
  btn.type = 'button';
  btn.dataset.gbTarget = id;

  const head = el('div', 'gb-tile-head');
  head.appendChild(el('h3', 'gb-tile-title', title));
  head.appendChild(el('p', 'gb-tile-sub', subtitle));
  btn.appendChild(head);

  if (visualEl) {
    btn.appendChild(visualEl);
  }

  btn.addEventListener('click', onClick);
  return btn;
}

function buildCompassVisual() {
  const wrap = el('div', 'gb-visual gb-visual--compass');
  const track = el('div', 'gb-v-timeline');

  const steps = ['Past', 'Present', 'Future'];
  steps.forEach((lbl, idx) => {
    const node = el('div', `gb-v-node ${idx === 1 ? 'is-focal' : ''}`);
    node.appendChild(el('span', 'gb-v-dot'));
    node.appendChild(el('span', 'gb-v-label', lbl));
    track.appendChild(node);
  });

  const badge = el('div', 'gb-v-badge-float');
  badge.appendChild(createIconSvg('compass'));
  badge.appendChild(el('span', null, 'EN · FR'));

  wrap.appendChild(badge);
  wrap.appendChild(track);
  return wrap;
}

function buildChaptersVisual(masteredCount, totalRules) {
  const wrap = el('div', 'gb-visual gb-visual--chapters');
  const ring = el('div', 'gb-v-medallion');
  ring.appendChild(createIconSvg('chapters'));

  const stat = el('div', 'gb-v-stat-line');
  stat.appendChild(el('strong', 'mono-metric', '12 Module'));
  stat.appendChild(
    el('span', null, totalRules > 0 ? `${masteredCount} von ${totalRules} Regeln sicher` : 'Englisch & Französisch')
  );

  wrap.appendChild(ring);
  wrap.appendChild(stat);
  return wrap;
}

function buildQuickCheckVisual() {
  const wrap = el('div', 'gb-visual gb-visual--check');
  const card = el('div', 'gb-v-prompt-sheet');
  const meta = el('div', 'gb-v-prompt-meta');
  meta.appendChild(el('span', null, '6 Fragen'));
  meta.appendChild(el('span', 'mono-metric', '~2 Min.'));
  card.appendChild(meta);

  const cta = el('div', 'gb-v-cta-bar');
  cta.appendChild(el('span', null, 'Check starten'));
  cta.appendChild(createIconSvg('arrow'));
  card.appendChild(cta);

  wrap.appendChild(card);
  return wrap;
}

function buildPainPointsVisual(top, isColdStart) {
  const wrap = el('div', 'gb-visual gb-visual--list');
  if (isColdStart || !top.length) {
    const empty = el('div', 'gb-v-empty-sheet');
    const iconBox = el('span', 'gb-v-icon-chip');
    iconBox.appendChild(createIconSvg('trend'));
    empty.appendChild(iconBox);
    const copy = el('div', 'gb-v-empty-copy');
    copy.appendChild(el('strong', null, 'Bereit für deine Analyse'));
    copy.appendChild(el('span', null, 'Fotos von Klausuren hochladen oder Check starten'));
    empty.appendChild(copy);
    wrap.appendChild(empty);
    return wrap;
  }

  const list = el('div', 'gb-v-mini-rows');
  for (const { rule, state } of top.slice(0, 3)) {
    const pct = Math.round((state.mastery_score ?? 0) * 100);
    const row = el('div', 'gb-v-mini-row');
    row.appendChild(el('span', 'gb-v-mini-name', rule?.name || rule?.id));
    const bar = el('span', 'gb-v-mini-bar');
    const fill = el('span', 'gb-v-mini-fill');
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);
    row.appendChild(bar);
    row.appendChild(el('span', 'gb-v-mini-pct mono-metric', `${pct}%`));
    list.appendChild(row);
  }
  wrap.appendChild(list);
  return wrap;
}

function buildVaultVisual(mistakeCount) {
  const wrap = el('div', 'gb-visual gb-visual--vault');
  const sheet = el('div', 'gb-v-vault-sheet');

  const shield = el('span', 'gb-v-icon-chip is-dark');
  shield.appendChild(createIconSvg('shield'));
  sheet.appendChild(shield);

  const copy = el('div', 'gb-v-vault-copy');
  copy.appendChild(
    el(
      'strong',
      'mono-metric',
      mistakeCount > 0
        ? `${mistakeCount} ${mistakeCount === 1 ? 'Fehlermuster' : 'Fehlermuster'}`
        : 'Keine offenen Muster'
    )
  );
  copy.appendChild(
    el(
      'span',
      null,
      mistakeCount > 0 ? 'Gezielt wiederholen & nachhaltig lösen' : 'Fehler aus Checks & Texten landen hier'
    )
  );
  sheet.appendChild(copy);

  wrap.appendChild(sheet);
  return wrap;
}

/**
 * @param {object} deps
 */
export function createGrammarDashboard({
  getProfile,
  getRules,
  getTopPainPoints,
  getVaultMistakeCount,
  onStartDrill,
  onStartQuickCheck,
  onOpenCompass,
  renderSubmissions,
  renderVault,
  renderChapters,
  renderCompass,
  onViewChange,
}) {
  let activeView = 'home'; // 'home' | 'overview' | 'vault' | 'chapters' | 'compass'
  let lastStageEl = null;

  function setView(nextView) {
    const hasVault = typeof renderVault === 'function';
    const hasChapters = typeof renderChapters === 'function';
    const hasCompass = typeof renderCompass === 'function';
    const normalized =
      nextView === 'home'
        ? 'home'
        : nextView === 'vault' && hasVault
          ? 'vault'
          : nextView === 'chapters' && hasChapters
            ? 'chapters'
            : nextView === 'compass' && hasCompass
              ? 'compass'
              : 'overview';
    if (activeView === normalized) return;
    activeView = normalized;
    if (typeof onViewChange === 'function') onViewChange(activeView);
    if (lastStageEl) render(lastStageEl);
  }

  function buildSubViewHeader(titleText) {
    const bar = el('div', 'gb-subview-bar');
    const backBtn = el('button', 'gb-back-btn');
    backBtn.type = 'button';
    backBtn.appendChild(createIconSvg('back'));
    backBtn.appendChild(el('span', null, 'Übersicht'));
    backBtn.addEventListener('click', () => setView('home'));
    bar.appendChild(backBtn);
    bar.appendChild(el('h2', 'gb-subview-title', titleText));
    return bar;
  }

  function render(stageEl) {
    if (!stageEl) return;
    lastStageEl = stageEl;

    const rules = (typeof getRules === 'function' ? getRules() : []) || [];
    const profile = (typeof getProfile === 'function' ? getProfile() : {}) || {};
    const top = (typeof getTopPainPoints === 'function' ? getTopPainPoints(3) : []) || [];
    const mistakeCount = typeof getVaultMistakeCount === 'function' ? Number(getVaultMistakeCount()) || 0 : 0;
    const masteredCount = Object.values(profile).filter((s) => s && s.status === 'mastered').length;
    const isColdStart = !top.length || top.every((t) => t.state.status === 'untested');

    const hasVault = typeof renderVault === 'function';
    const hasChapters = typeof renderChapters === 'function';
    const hasCompass = typeof renderCompass === 'function';
    if (!hasVault && activeView === 'vault') activeView = 'home';
    if (!hasChapters && activeView === 'chapters') activeView = 'home';
    if (!hasCompass && activeView === 'compass') activeView = 'home';

    const title = VIEW_TITLES[activeView] || VIEW_TITLES.home;
    const root = el('section', `gd-stage gd-stage--${activeView}`);
    root.setAttribute('aria-label', title);

    // 1. STARTSEITE: Helles Bento Grid (3 Kacheln oben, 2 breite Kacheln unten — ohne Verschachtelung)
    if (activeView === 'home') {
      const header = el('header', 'gb-home-header');
      header.appendChild(el('h2', 'gb-home-title', 'Grammatik'));
      header.appendChild(el('p', 'gb-home-sub', 'Wähle direkt deinen Bereich — klar und ohne Umwege.'));
      root.appendChild(header);

      const grid = el('div', 'gb-bento-grid');
      grid.id = 'grammar-bento-grid';

      if (hasCompass) {
        grid.appendChild(
          buildBentoTile({
            id: 'compass',
            spanClass: 'gb-tile--top',
            title: 'Zeitformen-Kompass',
            subtitle: 'Entscheidungsbaum, Zeitstrahl und Kontrast-Drill.',
            visualEl: buildCompassVisual(),
            onClick: () => {
              if (typeof onOpenCompass === 'function') {
                onOpenCompass(null);
              } else {
                setView('compass');
              }
            },
          })
        );
      }

      if (hasChapters) {
        grid.appendChild(
          buildBentoTile({
            id: 'chapters',
            spanClass: 'gb-tile--top',
            title: 'Grammatik-Kapitel',
            subtitle: '12 Oberstufen-Module für Englisch und Französisch.',
            visualEl: buildChaptersVisual(masteredCount, rules.length),
            onClick: () => setView('chapters'),
          })
        );
      }

      grid.appendChild(
        buildBentoTile({
          id: 'quickcheck',
          spanClass: 'gb-tile--top',
          title: '2-Min.-Check',
          subtitle: 'Kurze Diagnose für deinen aktuellen Stand.',
          visualEl: buildQuickCheckVisual(),
          onClick: () => {
            if (typeof onStartQuickCheck === 'function') {
              onStartQuickCheck({ language: 'all' });
            } else {
              setView('chapters');
            }
          },
        })
      );

      grid.appendChild(
        buildBentoTile({
          id: 'overview',
          spanClass: 'gb-tile--wide',
          title: 'Baustellen & Foto-Ordner',
          subtitle: 'Deine Schwerpunkte und hochgeladenen Klausur-Seiten.',
          visualEl: buildPainPointsVisual(top, isColdStart),
          onClick: () => setView('overview'),
        })
      );

      if (hasVault) {
        grid.appendChild(
          buildBentoTile({
            id: 'vault',
            spanClass: 'gb-tile--wide',
            title: 'Error Vault',
            subtitle: 'Wiederkehrende Fehlermuster sammeln und gezielt lösen.',
            visualEl: buildVaultVisual(mistakeCount),
            onClick: () => setView('vault'),
          })
        );
      }

      root.appendChild(grid);
      stageEl.replaceChildren(root);
      return;
    }

    // 2. FOKUSSIERTE UNTERANSICHTEN: Flache Kopfzeile mit „← Übersicht“ + direkter Inhalt ohne Doppelbox
    root.appendChild(buildSubViewHeader(title));

    if (activeView === 'vault' && hasVault) {
      const vaultMount = el('div', 'gd-vault-mount');
      root.appendChild(vaultMount);
      renderVault(vaultMount);
      stageEl.replaceChildren(root);
      return;
    }

    if (activeView === 'chapters' && hasChapters) {
      const chaptersMount = el('div', 'gd-chapters-mount');
      root.appendChild(chaptersMount);
      renderChapters(chaptersMount);
      stageEl.replaceChildren(root);
      return;
    }

    if (activeView === 'compass' && hasCompass) {
      const compassMount = el('div', 'gd-compass-mount');
      root.appendChild(compassMount);
      renderCompass(compassMount);
      stageEl.replaceChildren(root);
      return;
    }

    // 3. BAUSTELLEN & FOTO-ORDNER (overview)
    const body = el('div', 'gd-surface-panel');

    if (!rules.length) {
      body.appendChild(el('p', 'gd-empty', 'Kein Regelkatalog geladen.'));
    } else if (isColdStart) {
      body.appendChild(
        el(
          'p',
          'gd-empty',
          'Noch keine Analyse — lade Fotos deiner Klausur hoch oder starte direkt den 2-Min.-Check.'
        )
      );
      if (hasChapters) {
        const ctaWrap = el('div', 'gd-coldstart-cta');
        const checkBtn = el('button', 'gd-drill-btn', '2-Min.-Check starten');
        checkBtn.type = 'button';
        checkBtn.addEventListener('click', () => {
          if (typeof onStartQuickCheck === 'function') {
            onStartQuickCheck({ language: 'all' });
          } else {
            setView('chapters');
          }
        });
        ctaWrap.appendChild(checkBtn);

        const openChaptersBtn = el('button', 'gc-btn-secondary', 'Kapitel öffnen');
        openChaptersBtn.type = 'button';
        openChaptersBtn.addEventListener('click', () => setView('chapters'));
        ctaWrap.appendChild(openChaptersBtn);

        if (hasCompass) {
          const openCompassBtn = el('button', 'gc-btn-secondary', 'Zeitformen-Kompass');
          openCompassBtn.type = 'button';
          openCompassBtn.addEventListener('click', () => setView('compass'));
          ctaWrap.appendChild(openCompassBtn);
        }
        body.appendChild(ctaWrap);
      }
    } else {
      for (const { rule, state } of top) {
        body.appendChild(renderRow(rule, state, onStartDrill, onOpenCompass));
      }
      if (hasVault || hasCompass || typeof onStartQuickCheck === 'function') {
        const quickRow = el('div', 'gd-coldstart-cta');
        if (typeof onStartQuickCheck === 'function') {
          const quickBtn = el('button', 'gd-drill-btn', '2-Min.-Check starten');
          quickBtn.type = 'button';
          quickBtn.addEventListener('click', () => onStartQuickCheck({ language: 'all' }));
          quickRow.appendChild(quickBtn);
        }
        if (hasVault) {
          const vaultBtn = el('button', 'gc-btn-secondary', 'Error Vault');
          vaultBtn.type = 'button';
          vaultBtn.addEventListener('click', () => setView('vault'));
          quickRow.appendChild(vaultBtn);
        }
        if (hasCompass) {
          const compassBtn = el('button', 'gc-btn-secondary', 'Kompass');
          compassBtn.type = 'button';
          compassBtn.addEventListener('click', () => setView('compass'));
          quickRow.appendChild(compassBtn);
        }
        body.appendChild(quickRow);
      }
    }

    root.appendChild(body);

    if (typeof renderSubmissions === 'function') {
      const subMount = el('div', 'gd-submissions-mount');
      root.appendChild(subMount);
      renderSubmissions(subMount);
    }

    stageEl.replaceChildren(root);
  }

  return { render, setView, getView: () => activeView };
}

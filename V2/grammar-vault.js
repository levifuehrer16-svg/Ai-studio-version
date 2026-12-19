/**
 * grammar-vault.js — Dedizierter Reiter „Error Vault“ im Grammatik-Bereich.
 *
 * Hybrid-Muster-System („Code zählt, KI erklärt“):
 * - Lokaler Buchhalter: zeigt deterministische Kurzzeit- vs. Langzeitfehler pro Regel,
 *   Fehleranteile, EWMA-Stand und das rollierende 100-Satz-Fenster mit Such- & Filterleiste.
 * - Direkte Hauptaktion: startet den proportionalen 70/30-KI-2-Minuten-Check (oder gezielt
 *   für eine einzelne Regel).
 * - Optionaler KI-Muster-Coach: auf Knopfdruck (oder dezent empfohlen ab ≥ 10 neuen Fehlern)
 *   über den `.env`-konfigurierbaren Server-Modell-Router (`/api/grammar/vault-insights`),
 *   mit 1-Klick-Verwerfen je Hinweis — verändert niemals lokale Zähler.
 * - Baut DOM ausschließlich sicher via `createElement` / `textContent`.
 */

import {
  SOURCE_KIND_LABELS,
  HISTORY_CAP,
  VAULT_INSIGHT_THRESHOLD,
  filterErrorHistory,
  inferSourceKind,
  deriveErrorPersistence,
} from './grammar-tracker.js';
import { hasDedicatedCompassForRule } from './grammar-compass.js';

const PERSISTENCE_LABELS = Object.freeze({
  long_term: 'Langzeitfehler',
  short_term: 'Kurzzeitfehler',
  none: 'Stabil',
});

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function formatShortDate(iso) {
  if (!iso) return 'Noch keine';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function formatWeightLabel(weight) {
  const w = Number(weight);
  if (!Number.isFinite(w)) return '1,0×';
  return `${w.toFixed(1).replace('.', ',')}×`;
}

/**
 * Erstellt die UI für den eigenen Reiter „Error Vault“.
 */
export function createGrammarVaultUi({
  grammarTracker,
  getRules,
  onStartQuickCheck,
  onOpenRuleChapter,
  onOpenCompass,
  onTracked,
  showToast,
  fetchFn = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
} = {}) {
  let langFilter = 'all'; // 'all' | 'en' | 'fr'
  let ruleFilter = 'all';
  let sourceFilter = 'all';
  let tierFilter = 'all'; // 'all' | 'long_term' | 'short_term'
  let searchQuery = '';
  let clearConfirmArmed = false;

  let insightsBusy = false;
  let insightsError = '';
  let currentMount = null;

  function resolveRules() {
    return (typeof getRules === 'function' ? getRules() : grammarTracker?.getRules?.()) || [];
  }

  async function runPatternCoachAnalysis() {
    if (insightsBusy || !fetchFn) return;
    const summary = grammarTracker?.getVaultSummary?.({ language: langFilter }) || { byRule: [] };
    const history = grammarTracker?.getHistory?.() || [];
    const rules = resolveRules();
    const recentMistakes = filterErrorHistory(history, {
      onlyMistakes: true,
      profile: grammarTracker?.getProfile?.() || {},
      rules,
    }).slice(0, 35);

    if (!recentMistakes.length && !summary.byRule.length) {
      showToast?.('Noch keine Fehler im Error Vault vorhanden.');
      return;
    }

    insightsBusy = true;
    insightsError = '';
    if (currentMount) render(currentMount);

    try {
      const payload = {
        language: langFilter,
        rules: rules.map((r) => ({ id: r.id, name: r.name, language: r.language })),
        ruleSummaries: summary.byRule.map((row) => ({
          rule_id: row.rule.id,
          rule_name: row.rule.name,
          persistence_tier: row.persistenceTier,
          total_misses: row.totalMisses,
          mastery_score: row.state.mastery_score,
        })),
        recentMistakes: recentMistakes.map((m) => ({
          rule_id: m.rule_id,
          sentence: m.sentence,
          user_answer: m.user_answer,
          correction: m.correction,
          source_kind: inferSourceKind(m.source_id, m.source_kind),
        })),
      };

      const res = await fetchFn('/api/grammar/vault-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !Array.isArray(data.items)) {
        throw new Error(data?.error || `Server-Fehler (${res.status})`);
      }

      grammarTracker?.saveInsights?.({
        generated_at: data.generated_at || new Date().toISOString(),
        provider: data.provider || null,
        model: data.model || null,
        items: data.items,
      });
      showToast?.(`${data.items.length} Muster-Hinweis(e) aus deinem Error Vault erstellt.`);
    } catch (err) {
      insightsError = String(err?.message || 'Muster-Analyse momentan nicht erreichbar.');
    } finally {
      insightsBusy = false;
      if (currentMount) render(currentMount);
    }
  }

  function render(mountEl) {
    if (!mountEl) return;
    currentMount = mountEl;

    const rules = resolveRules();
    const ruleMap = new Map(rules.map((r) => [r.id, r]));
    const profile = grammarTracker?.getProfile?.() || {};
    const history = grammarTracker?.getHistory?.() || [];
    const summary = grammarTracker?.getVaultSummary?.({ language: langFilter }) || {
      windowMistakeCount: 0,
      totalRecordedMisses: 0,
      activeRuleCount: 0,
      longTermCount: 0,
      shortTermCount: 0,
      lastTestedAt: null,
      byRule: [],
    };
    const insights = grammarTracker?.getInsights?.() || { items: [] };
    const activeInsights = (insights.items || []).filter((it) => !it.dismissed);
    const newMistakesCount = grammarTracker?.getNewMistakesSinceInsight?.() || 0;
    const suggestAnalysis = newMistakesCount >= VAULT_INSIGHT_THRESHOLD && summary.windowMistakeCount > 0;

    const root = el('div', 'gv-root');

    // 1. Kompakte Kopf-Aktion & Kennzahlen-Leiste (tabular numerals, zero pill soup)
    const hero = el('div', 'gv-hero');
    const heroCopy = el('div', 'gv-hero-copy');
    heroCopy.appendChild(el('h4', 'gv-hero-title', 'Persönlicher Grammar Error Vault'));
    heroCopy.appendChild(
      el(
        'p',
        'gv-hero-desc',
        `Deterministischer Buchhalter über die letzten ${HISTORY_CAP} Sätze. Langzeitfehler erhalten im 70/30-Check automatisch mehr Gewicht.`
      )
    );
    hero.appendChild(heroCopy);

    const heroActions = el('div', 'gv-hero-actions');
    const startCheckBtn = el('button', 'gc-btn-primary', '2-Min.-Check aus Error Vault starten');
    startCheckBtn.type = 'button';
    startCheckBtn.addEventListener('click', () => {
      onStartQuickCheck?.({ language: langFilter, focusRuleId: null });
    });
    heroActions.appendChild(startCheckBtn);
    hero.appendChild(heroActions);
    root.appendChild(hero);

    const kpiStrip = el('div', 'gv-kpis');
    const kpis = [
      { label: 'Fehler im Fenster', value: `${summary.windowMistakeCount} / ${HISTORY_CAP}` },
      { label: 'Langzeit-Muster', value: String(summary.longTermCount) },
      { label: 'Kurzzeit-Fehler', value: String(summary.shortTermCount) },
      { label: 'Letzte Prüfung', value: formatShortDate(summary.lastTestedAt) },
    ];
    for (const kpi of kpis) {
      const box = el('div', 'gv-kpi');
      box.appendChild(el('span', 'gv-kpi-val', kpi.value));
      box.appendChild(el('span', 'gv-kpi-label', kpi.label));
      kpiStrip.appendChild(box);
    }
    root.appendChild(kpiStrip);

    // 2. Optionaler KI-Muster-Coach („Code zählt, KI erklärt“)
    const coachBox = el('section', 'gv-coach');
    coachBox.setAttribute('aria-label', 'Optionaler KI-Muster-Coach');

    const coachHead = el('div', 'gv-coach-head');
    const coachTitleWrap = el('div', 'gv-coach-title-wrap');
    coachTitleWrap.appendChild(el('h5', 'gv-section-title', 'KI-Muster-Coach (optional)'));
    const coachSub = suggestAnalysis
      ? `${newMistakesCount} neue Fehler seit der letzten Analyse — jetzt regelübergreifende Muster prüfen.`
      : insights.generated_at
        ? `Stand ${formatShortDate(insights.generated_at)}${insights.model ? ` · ${insights.model}` : ''} · Verändert keine lokalen Zähler.`
        : 'Formuliert aus deinem aktuellen Fehlerfenster kurze, regelübergreifende Verständnislücken — ohne Zähler zu verändern.';
    coachTitleWrap.appendChild(el('p', 'gv-meta-text', coachSub));
    coachHead.appendChild(coachTitleWrap);

    const analyzeBtn = el(
      'button',
      suggestAnalysis ? 'gc-btn-primary' : 'gc-btn-secondary',
      insightsBusy ? 'Analysiere Muster…' : 'Muster-Analyse starten'
    );
    analyzeBtn.type = 'button';
    analyzeBtn.disabled = insightsBusy || summary.windowMistakeCount === 0;
    analyzeBtn.addEventListener('click', () => {
      runPatternCoachAnalysis();
    });
    coachHead.appendChild(analyzeBtn);
    coachBox.appendChild(coachHead);

    if (insightsError) {
      coachBox.appendChild(el('p', 'gv-error-note', insightsError));
    }

    if (activeInsights.length) {
      const list = el('div', 'gv-insight-list');
      for (const item of activeInsights) {
        const card = el('article', 'gv-insight-card');
        const cardTop = el('div', 'gv-insight-top');
        cardTop.appendChild(el('strong', 'gv-insight-title', item.title));

        const dismissBtn = el('button', 'gc-btn-ghost gv-dismiss-btn', '× Verwerfen');
        dismissBtn.type = 'button';
        dismissBtn.addEventListener('click', () => {
          grammarTracker?.dismissInsight?.(item.id);
          if (currentMount) render(currentMount);
        });
        cardTop.appendChild(dismissBtn);
        card.appendChild(cardTop);

        card.appendChild(el('p', 'gv-insight-summary', item.summary));
        if (item.tip) {
          card.appendChild(el('p', 'gv-insight-tip', `Merk-Tipp: ${item.tip}`));
        }
        if (Array.isArray(item.related_rule_ids) && item.related_rule_ids.length) {
          const names = item.related_rule_ids.map((id) => ruleMap.get(id)?.name || id);
          card.appendChild(el('p', 'gv-meta-text', `Betroffene Regeln: ${names.join(' · ')}`));
        }
        list.appendChild(card);
      }
      coachBox.appendChild(list);
    }
    root.appendChild(coachBox);

    // 3. Sprach-Filter & Regel-Schwerpunkte (Lokaler Buchhalter)
    const langBar = el('div', 'gc-filters');
    const langSeg = el('div', 'gc-seg');
    langSeg.setAttribute('role', 'group');
    langSeg.setAttribute('aria-label', 'Error Vault nach Sprache filtern');
    for (const opt of [
      { id: 'all', label: 'Alle Sprachen' },
      { id: 'en', label: 'Englisch' },
      { id: 'fr', label: 'Französisch' },
    ]) {
      const btn = el('button', `gc-seg-btn${langFilter === opt.id ? ' is-active' : ''}`, opt.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        langFilter = opt.id;
        ruleFilter = 'all';
        if (currentMount) render(currentMount);
      });
      langSeg.appendChild(btn);
    }
    langBar.appendChild(langSeg);

    const tierSeg = el('div', 'gc-seg');
    tierSeg.setAttribute('role', 'group');
    tierSeg.setAttribute('aria-label', 'Kurzzeit- oder Langzeitfehler filtern');
    for (const opt of [
      { id: 'all', label: 'Alle Muster' },
      { id: 'long_term', label: 'Langzeit' },
      { id: 'short_term', label: 'Kurzzeit' },
    ]) {
      const btn = el('button', `gc-seg-btn${tierFilter === opt.id ? ' is-active' : ''}`, opt.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        tierFilter = opt.id;
        if (currentMount) render(currentMount);
      });
      tierSeg.appendChild(btn);
    }
    langBar.appendChild(tierSeg);
    root.appendChild(langBar);

    const visibleRules = summary.byRule.filter((row) =>
      tierFilter === 'all' ? true : row.persistenceTier === tierFilter
    );

    if (visibleRules.length) {
      const focusSec = el('section', 'gv-rules-section');
      focusSec.appendChild(el('h5', 'gv-section-title', 'Schwerpunkte nach Regel'));

      const grid = el('div', 'gv-rule-list');
      for (const row of visibleRules) {
        const isSelected = ruleFilter === row.rule.id;
        const item = el('div', `gv-rule-row${isSelected ? ' is-selected' : ''}`);

        const info = el('button', 'gv-rule-select');
        info.type = 'button';
        info.addEventListener('click', () => {
          ruleFilter = isSelected ? 'all' : row.rule.id;
          if (currentMount) render(currentMount);
        });

        const titleRow = el('div', 'gv-rule-top');
        titleRow.appendChild(el('span', 'gv-rule-name', row.rule.name || row.rule.id));
        titleRow.appendChild(
          el(
            'span',
            `gv-tier-label gv-tier-label--${row.persistenceTier}`,
            PERSISTENCE_LABELS[row.persistenceTier] || row.persistenceTier
          )
        );
        info.appendChild(titleRow);

        const pct = Math.round((row.state.mastery_score ?? 0.5) * 100);
        const metaParts = [
          `${row.sharePct} % Fehleranteil`,
          `${row.totalMisses} Fehler${row.missDaysCount >= 2 ? ` an ${row.missDaysCount} Tagen` : ''}`,
          `EWMA ${pct} %`,
        ];
        info.appendChild(el('span', 'gv-meta-text', metaParts.join(' · ')));
        item.appendChild(info);

        const actions = el('div', 'gv-rule-actions');
        const miniBtn = el('button', 'gc-btn-secondary gv-mini-btn', 'Regel-Check');
        miniBtn.type = 'button';
        miniBtn.addEventListener('click', () => {
          onStartQuickCheck?.({ language: row.rule.language || langFilter, focusRuleId: row.rule.id });
        });
        actions.appendChild(miniBtn);

        if (typeof onOpenRuleChapter === 'function') {
          const chBtn = el('button', 'gc-btn-ghost gv-mini-btn', 'Kapitel');
          chBtn.type = 'button';
          chBtn.addEventListener('click', () => onOpenRuleChapter(row.rule.id));
          actions.appendChild(chBtn);
        }

        if (typeof onOpenCompass === 'function' && hasDedicatedCompassForRule(row.rule.id)) {
          const cmpBtn = el('button', 'gc-btn-ghost gv-mini-btn', 'Kompass →');
          cmpBtn.type = 'button';
          cmpBtn.addEventListener('click', () => onOpenCompass(row.rule.id));
          actions.appendChild(cmpBtn);
        }

        item.appendChild(actions);
        grid.appendChild(item);
      }
      focusSec.appendChild(grid);
      root.appendChild(focusSec);
    }

    // 4. Such- & Filter-Zeile für das rollierende Fehlerprotokoll
    const logSec = el('section', 'gv-log-section');
    const logHead = el('div', 'gv-log-head');
    logHead.appendChild(
      el(
        'h5',
        'gv-section-title',
        ruleFilter !== 'all'
          ? `Fehlerprotokoll · ${ruleMap.get(ruleFilter)?.name || ruleFilter}`
          : 'Rollierendes Fehlerprotokoll'
      )
    );

    if (ruleFilter !== 'all') {
      const resetRuleBtn = el('button', 'gc-btn-ghost gv-mini-btn', 'Alle Regeln zeigen');
      resetRuleBtn.type = 'button';
      resetRuleBtn.addEventListener('click', () => {
        ruleFilter = 'all';
        if (currentMount) render(currentMount);
      });
      logHead.appendChild(resetRuleBtn);
    }
    logSec.appendChild(logHead);

    const controls = el('div', 'gv-controls');
    const searchInput = el('input', 'gc-input gv-search-input');
    searchInput.type = 'search';
    searchInput.value = searchQuery;
    searchInput.placeholder = 'Satz, Antwort, Korrektur oder Regel suchen…';
    searchInput.setAttribute('aria-label', 'Error Vault durchsuchen');
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      if (currentMount) render(currentMount);
    });
    controls.appendChild(searchInput);

    const srcSelect = el('select', 'gc-input gv-source-select');
    srcSelect.setAttribute('aria-label', 'Nach Quelle filtern');
    for (const opt of [
      { id: 'all', label: 'Alle Quellen' },
      { id: 'klausur', label: SOURCE_KIND_LABELS.klausur },
      { id: 'quick_check', label: SOURCE_KIND_LABELS.quick_check },
      { id: 'chapter', label: SOURCE_KIND_LABELS.chapter },
      { id: 'text_check', label: SOURCE_KIND_LABELS.text_check },
      { id: 'live_drill', label: SOURCE_KIND_LABELS.live_drill },
    ]) {
      const o = el('option', null, opt.label);
      o.value = opt.id;
      if (sourceFilter === opt.id) o.selected = true;
      srcSelect.appendChild(o);
    }
    srcSelect.addEventListener('change', (e) => {
      sourceFilter = e.target.value;
      if (currentMount) render(currentMount);
    });
    controls.appendChild(srcSelect);
    logSec.appendChild(controls);

    // Gefilterte Fehlerliste (inkl. Sprachfilter)
    const allowedLangRuleIds = new Set(
      rules
        .filter((r) => langFilter === 'all' || !r.language || r.language === langFilter)
        .map((r) => r.id)
    );

    const entries = filterErrorHistory(history, {
      ruleId: ruleFilter,
      sourceKind: sourceFilter,
      persistenceTier: tierFilter,
      query: searchQuery,
      onlyMistakes: true,
      profile,
      rules,
    }).filter((item) => !allowedLangRuleIds.size || allowedLangRuleIds.has(item.rule_id));

    if (!entries.length) {
      logSec.appendChild(
        el(
          'p',
          'gc-empty',
          summary.windowMistakeCount === 0
            ? 'Dein Error Vault ist noch leer. Starte einen 2-Min.-Check, ein Kapitel oder lade eine Klausur hoch — erkannte Fehler erscheinen sofort hier.'
            : 'Keine gespeicherten Fehler für diese Filter-Kombination gefunden.'
        )
      );
    } else {
      const list = el('div', 'gv-entry-list');
      for (const item of entries) {
        const ruleObj = ruleMap.get(item.rule_id);
        const kind = inferSourceKind(item.source_id, item.source_kind);
        const liveTier = profile?.[item.rule_id]
          ? deriveErrorPersistence(profile[item.rule_id])
          : item.persistence_tier || 'short_term';

        const row = el('article', 'gv-entry');

        const metaRow = el('div', 'gv-entry-top');
        const metaParts = [
          ruleObj?.name || item.rule_id,
          PERSISTENCE_LABELS[liveTier] || liveTier,
          SOURCE_KIND_LABELS[kind] || kind,
          formatShortDate(item.ts),
          `Gewicht ${formatWeightLabel(item.weight)}`,
        ];
        if (item.slip) metaParts.push('Flüchtigkeitsfehler');
        metaRow.appendChild(el('span', 'gv-meta-text', metaParts.join(' · ')));

        const delBtn = el('button', 'gc-btn-ghost gv-entry-del', 'Entfernen');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          grammarTracker?.removeHistoryEntry?.(item.id);
          showToast?.('Eintrag aus dem Error-Vault-Fenster entfernt (EWMA bleibt erhalten).');
          onTracked?.();
          if (currentMount) render(currentMount);
        });
        metaRow.appendChild(delBtn);
        row.appendChild(metaRow);

        if (item.sentence) {
          row.appendChild(el('p', 'gv-entry-sentence', item.sentence));
        }

        const diffWrap = el('div', 'gv-entry-diff');
        if (item.user_answer) {
          const wrongLine = el('div', 'gv-diff-line gv-diff-line--wrong');
          wrongLine.appendChild(el('span', 'gv-diff-label', 'Deine Antwort'));
          wrongLine.appendChild(el('span', 'gv-diff-text', item.user_answer));
          diffWrap.appendChild(wrongLine);
        }
        if (item.correction) {
          const rightLine = el('div', 'gv-diff-line gv-diff-line--right');
          rightLine.appendChild(el('span', 'gv-diff-label', 'Korrektur'));
          rightLine.appendChild(el('span', 'gv-diff-text', item.correction));
          diffWrap.appendChild(rightLine);
        }
        if (diffWrap.childNodes.length) {
          row.appendChild(diffWrap);
        }

        if (item.note) {
          row.appendChild(el('p', 'gv-entry-note', item.note));
        }

        list.appendChild(row);
      }
      logSec.appendChild(list);

      // Optionales Leeren des reinen Satzfensters mit Rückfrage (EWMA-Profil bleibt geschützt)
      const foot = el('div', 'gv-log-foot');
      if (!clearConfirmArmed) {
        const armBtn = el('button', 'gc-btn-ghost gv-mini-btn', 'Satzfenster leeren…');
        armBtn.type = 'button';
        armBtn.addEventListener('click', () => {
          clearConfirmArmed = true;
          if (currentMount) render(currentMount);
        });
        foot.appendChild(armBtn);
      } else {
        foot.appendChild(
          el('span', 'gv-meta-text', 'Nur die gespeicherten Beispielsätze leeren? (Dein EWMA-Profil bleibt erhalten.)')
        );
        const cancelBtn = el('button', 'gc-btn-ghost gv-mini-btn', 'Abbrechen');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          clearConfirmArmed = false;
          if (currentMount) render(currentMount);
        });
        foot.appendChild(cancelBtn);

        const confirmBtn = el('button', 'gc-btn-secondary gv-mini-btn', 'Ja, Satzfenster leeren');
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
          clearConfirmArmed = false;
          grammarTracker?.clearHistory?.();
          showToast?.('Fehler-Satzfenster geleert. Dein EWMA-Profil blieb erhalten.');
          onTracked?.();
          if (currentMount) render(currentMount);
        });
        foot.appendChild(confirmBtn);
      }
      logSec.appendChild(foot);
    }

    root.appendChild(logSec);
    mountEl.replaceChildren(root);
  }

  return { render };
}

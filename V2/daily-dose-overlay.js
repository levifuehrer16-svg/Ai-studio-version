/**
 * daily-dose-overlay.js — Vollbild-Fokusmodus „Tägliche Dosis“ (ohne Scrollen, 100dvh)
 *
 * Öffnet sich direkt im Vollbild beim Klick auf „Heutige Etappe starten“ oder
 * „3-Min.-Notfallmodus“ und führt ablenkungsfrei durch genau die 3 Etappen-Schritte:
 *   1. Warm-up (FSRS-Karten + Fokus-Grammatik)
 *   2. Kurzer Prüfungs-Impuls (Mini-Schreibimpuls mit Timer + Live-EWMA-Auswertung)
 *   3. Live-Drill (Fokus-Regel + direkter Start in den Sprach-Drill / Abschluss)
 *
 * Alle Texte werden sicher via DOM-API (`textContent`) gerendert; Beispielsätze
 * unterstützen Klick-Übersetzung via `example-translator.js`.
 */

import { renderClickableExampleHtml, installExampleWordPopover, closeExampleWordPopover } from './example-translator.js';
import { EXAM_TYPE_LABELS } from './exam-plan.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function buildImpulsePrompt(plan, focusRule, sampleWords) {
  const lang = plan?.language === 'fr' ? 'Französisch' : 'Englisch';
  const words = sampleWords.slice(0, 3).map((w) => w.word).filter(Boolean);
  const wordsText = words.length ? `Baue mindestens 2 dieser Wörter ein: ${words.join(', ')}.` : '';
  const ruleText = focusRule?.rule?.name
    ? `Achte besonders auf: ${focusRule.rule.name}.`
    : 'Achte auf präzise Konnektoren und korrekte Zeitformen.';

  const type = plan?.examType || 'klausur';
  if (type === 'muendlich') {
    return `Formuliere 3–4 gesprochene oder stichpunktartige Sätze auf ${lang} als Kurz-Statement für „${plan?.examTitle || 'Prüfung'}“. ${wordsText} ${ruleText}`;
  }
  if (type === 'vokabeltest') {
    return `Schreibe 3 kurze, fehlerfreie Beispielsätze auf ${lang} mit deinen heutigen Fokus-Vokabeln. ${wordsText} ${ruleText}`;
  }
  return `Verfasse einen kompakten Prüfungs-Absatz (3–4 Sätze auf ${lang}) zum Thema „${plan?.examTitle || 'Prüfung'}“. ${wordsText} ${ruleText}`;
}

/**
 * @param {object} deps
 * @param {(id: string) => object|null} deps.getVocabById
 * @param {() => object[]} deps.getAllVocab
 * @param {() => object} deps.getSettings
 * @param {(text: string, scope?: string, lang?: string) => void} deps.onSpeak
 * @param {(vocabId: string, rating: 'again'|'good') => void} [deps.onRateWarmupCard]
 * @param {(text: string, opts?: object) => Promise<object>} [deps.onAnalyzeImpulse]
 * @param {(rule: object|null) => void} [deps.onStartLiveDrill]
 * @param {(wordObj: object) => void} [deps.onAddWord]
 * @param {(summary: object) => void} [deps.onComplete]
 * @param {(msg: string) => void} [deps.showToast]
 */
export function createDailyDoseOverlay({
  getVocabById,
  getAllVocab,
  getSettings,
  onSpeak,
  onRateWarmupCard,
  onAnalyzeImpulse,
  onStartLiveDrill,
  onAddWord,
  onComplete,
  showToast,
}) {
  let overlayEl = null;
  let activeSession = null;
  let stepIndex = 0; // 0 = warmup, 1 = exam impulse, 2 = live drill (or 0..1 in emergency)
  let warmupQueue = [];
  let warmupPos = 0;
  let warmupFlipped = false;
  let warmupDoneCount = 0;
  let impulseText = '';
  let impulseFeedback = null;
  let impulseAnalyzing = false;
  let timerSec = 180;
  let timerRunning = false;
  let timerHandle = null;
  let completed = false;
  let escListener = null;

  function stopTimer() {
    timerRunning = false;
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    if (timerRunning) return;
    timerRunning = true;
    timerHandle = setInterval(() => {
      if (timerSec <= 0) {
        stopTimer();
        render();
        return;
      }
      timerSec -= 1;
      const clock = overlayEl?.querySelector('.ddo-timer-value');
      if (clock) clock.textContent = formatClock(timerSec);
    }, 1000);
    render();
  }

  function close() {
    stopTimer();
    closeExampleWordPopover();
    if (escListener) {
      document.removeEventListener('keydown', escListener, true);
      escListener = null;
    }
    if (overlayEl) {
      overlayEl.remove();
      overlayEl = null;
    }
    document.body.classList.remove('daily-dose-fullscreen-open');
    activeSession = null;
  }

  function getSteps() {
    if (!activeSession) return [];
    if (activeSession.emergency) {
      return [
        { id: 'warmup', short: 'Warm-up', label: '3-Min.-Warm-up', minutes: 2 },
        { id: 'drill', short: 'Live-Drill', label: 'Kurz-Drill & Abschluss', minutes: 1 },
      ];
    }
    const raw = activeSession.etappe?.steps || [];
    if (raw.length >= 3) {
      return [
        { id: 'warmup', short: 'Warm-up', label: raw[0].label, minutes: raw[0].minutes },
        { id: 'exam', short: 'Prüfungsimpuls', label: raw[1].label, minutes: raw[1].minutes },
        { id: 'drill', short: 'Live-Drill', label: raw[2].label, minutes: raw[2].minutes },
      ];
    }
    return [
      { id: 'warmup', short: 'Warm-up', label: 'Warm-up: FSRS + Fokus-Grammatik', minutes: 4 },
      { id: 'exam', short: 'Prüfungsimpuls', label: 'Kurzer Prüfungs-Impuls', minutes: 4 },
      { id: 'drill', short: 'Live-Drill', label: 'Live-Drill', minutes: 3 },
    ];
  }

  function renderWarmupBody(stage) {
    const focusRule = activeSession.etappe?.focusRule?.rule || null;
    const panel = el('div', 'ddo-panel ddo-panel--warmup');

    if (focusRule) {
      const chip = el('div', 'ddo-focus-strip');
      chip.appendChild(el('span', 'ddo-focus-kicker', 'Fokus-Grammatik'));
      chip.appendChild(el('strong', null, focusRule.name || focusRule.id));
      panel.appendChild(chip);
    }

    const total = warmupQueue.length;
    if (total === 0 || warmupPos >= total) {
      const doneBox = el('div', 'ddo-done-card');
      doneBox.appendChild(
        el(
          'h3',
          'ddo-done-title',
          total === 0 ? 'Alle fälligen Karten erledigt' : `Warm-up abgeschlossen (${warmupDoneCount}/${total})`
        )
      );
      doneBox.appendChild(
        el(
          'p',
          'ddo-done-sub',
          'Dein Kopf ist warmgelaufen — weiter geht es direkt mit dem nächsten Schritt deiner täglichen Dosis.'
        )
      );
      const nextBtn = el(
        'button',
        'ddo-btn ddo-btn--primary',
        activeSession.emergency ? 'Zum Kurz-Drill →' : 'Zum Prüfungs-Impuls →'
      );
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', () => {
        stepIndex = Math.min(getSteps().length - 1, stepIndex + 1);
        render();
      });
      doneBox.appendChild(nextBtn);
      panel.appendChild(doneBox);
      stage.appendChild(panel);
      return;
    }

    const vocab = warmupQueue[warmupPos];
    const card = el('div', 'ddo-card');

    const cardTop = el('div', 'ddo-card-top');
    cardTop.appendChild(el('span', 'ddo-counter', `Karte ${warmupPos + 1} von ${total}`));
    const metaTags = el('div', 'ddo-meta-tags');
    if (vocab.level) metaTags.appendChild(el('span', 'ddo-tag', vocab.level));
    if (vocab.pos) metaTags.appendChild(el('span', 'ddo-tag', vocab.pos));
    cardTop.appendChild(metaTags);
    card.appendChild(cardTop);

    const hero = el('div', 'ddo-card-hero');
    hero.appendChild(el('h2', 'ddo-word', vocab.word));
    if (vocab.phonetic) hero.appendChild(el('p', 'ddo-phonetic', vocab.phonetic));

    const audioRow = el('div', 'ddo-audio-row');
    const speakBtn = el('button', 'ddo-btn ddo-btn--ghost', 'Anhören');
    speakBtn.type = 'button';
    speakBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onSpeak?.(vocab.word, 'vocab', vocab.language || activeSession.plan?.language || 'en');
    });
    audioRow.appendChild(speakBtn);
    hero.appendChild(audioRow);
    card.appendChild(hero);

    if (!warmupFlipped) {
      const revealBtn = el('button', 'ddo-btn ddo-btn--primary ddo-reveal-btn', 'Lösung aufdecken');
      revealBtn.type = 'button';
      revealBtn.addEventListener('click', () => {
        warmupFlipped = true;
        render();
      });
      card.appendChild(revealBtn);
    } else {
      const answer = el('div', 'ddo-answer');
      answer.appendChild(el('div', 'ddo-translation', vocab.translation || '—'));
      if (vocab.example) {
        const exRow = el('div', 'ddo-example-row');
        const exText = el('p', 'ddo-example-text example-text');
        exText.innerHTML = `„${renderClickableExampleHtml(
          vocab.example,
          vocab.word,
          vocab.language || activeSession.plan?.language || 'en'
        )}“`;
        exRow.appendChild(exText);
        const exSpeak = el('button', 'ddo-btn ddo-btn--ghost ddo-btn--sm', 'Satz');
        exSpeak.type = 'button';
        exSpeak.addEventListener('click', (e) => {
          e.stopPropagation();
          onSpeak?.(vocab.example, 'examples', vocab.language || activeSession.plan?.language || 'en');
        });
        exRow.appendChild(exSpeak);
        answer.appendChild(exRow);
      }
      card.appendChild(answer);

      const rateRow = el('div', 'ddo-rate-row');
      const againBtn = el('button', 'ddo-btn ddo-btn--again', 'Nochmal');
      againBtn.type = 'button';
      againBtn.addEventListener('click', () => {
        onRateWarmupCard?.(vocab.id, 'again');
        warmupQueue.push(vocab);
        warmupPos += 1;
        warmupFlipped = false;
        render();
      });
      const goodBtn = el('button', 'ddo-btn ddo-btn--good', 'Sitzt · Weiter');
      goodBtn.type = 'button';
      goodBtn.addEventListener('click', () => {
        onRateWarmupCard?.(vocab.id, 'good');
        warmupDoneCount += 1;
        warmupPos += 1;
        warmupFlipped = false;
        render();
      });
      rateRow.appendChild(againBtn);
      rateRow.appendChild(goodBtn);
      card.appendChild(rateRow);
    }

    panel.appendChild(card);
    stage.appendChild(panel);
  }

  function renderExamImpulseBody(stage) {
    const plan = activeSession.plan || {};
    const focusRule = activeSession.etappe?.focusRule || null;
    const panel = el('div', 'ddo-panel ddo-panel--impulse');

    const head = el('div', 'ddo-impulse-head');
    head.appendChild(el('h3', 'ddo-panel-title', 'Kurzer Prüfungs-Impuls'));
    const timerBtn = el('button', 'ddo-timer-btn');
    timerBtn.type = 'button';
    timerBtn.appendChild(el('span', 'ddo-timer-value', formatClock(timerSec)));
    timerBtn.appendChild(el('span', 'ddo-timer-action', timerRunning ? 'Pause' : 'Start'));
    timerBtn.addEventListener('click', () => {
      if (timerRunning) {
        stopTimer();
        render();
      } else {
        startTimer();
      }
    });
    head.appendChild(timerBtn);
    panel.appendChild(head);

    panel.appendChild(el('p', 'ddo-impulse-prompt', buildImpulsePrompt(plan, focusRule, warmupQueue)));

    const ta = el('textarea', 'ddo-impulse-textarea');
    ta.placeholder = 'Schreibe hier 3–4 Sätze — wird beim Auswerten direkt in dein Grammatik-Profil eingespeist…';
    ta.value = impulseText;
    ta.addEventListener('input', () => {
      impulseText = ta.value;
    });
    panel.appendChild(ta);

    if (impulseFeedback) {
      const fb = el('div', 'ddo-impulse-feedback');
      fb.appendChild(el('strong', null, impulseFeedback.title));
      if (impulseFeedback.detail) fb.appendChild(el('p', null, impulseFeedback.detail));
      panel.appendChild(fb);
    }

    const row = el('div', 'ddo-impulse-actions');
    const analyzeBtn = el(
      'button',
      'ddo-btn ddo-btn--primary',
      impulseAnalyzing ? 'Wird ausgewertet…' : 'Auswerten (EWMA)'
    );
    analyzeBtn.type = 'button';
    analyzeBtn.disabled = impulseAnalyzing;
    analyzeBtn.addEventListener('click', async () => {
      const clean = impulseText.trim();
      if (!clean) {
        showToast?.('Schreibe zuerst 1–3 Sätze für die Auswertung.');
        return;
      }
      impulseAnalyzing = true;
      render();
      try {
        const res = await onAnalyzeImpulse?.(clean, { sourceId: 'daily-dose:impulse' });
        const evals = res?.data?.evaluations || [];
        const misses = evals.filter((e) => e.result === 'miss');
        impulseFeedback = {
          title:
            misses.length > 0
              ? `${misses.length} Grammatik-Hinweis(e) erkannt & im Profil gespeichert`
              : 'Stark geschrieben — im Grammatik-Profil verbucht',
          detail: misses[0]
            ? `${misses[0].correction ? `Besser: ${misses[0].correction}` : misses[0].note || misses[0].sentence}`
            : 'Bereit für den abschließenden Live-Drill.',
        };
      } finally {
        impulseAnalyzing = false;
        render();
      }
    });
    row.appendChild(analyzeBtn);

    const nextBtn = el('button', 'ddo-btn ddo-btn--ghost', 'Weiter zum Live-Drill →');
    nextBtn.type = 'button';
    nextBtn.addEventListener('click', () => {
      stopTimer();
      stepIndex = Math.min(getSteps().length - 1, stepIndex + 1);
      render();
    });
    row.appendChild(nextBtn);
    panel.appendChild(row);

    stage.appendChild(panel);
  }

  function renderLiveDrillBody(stage) {
    const focusRule = activeSession.etappe?.focusRule?.rule || null;
    const panel = el('div', 'ddo-panel ddo-panel--drill');

    if (completed) {
      const done = el('div', 'ddo-done-card');
      done.appendChild(el('h3', 'ddo-done-title', 'Tägliche Dosis erledigt'));
      done.appendChild(
        el(
          'p',
          'ddo-done-sub',
          `${warmupDoneCount} Warm-up-Karte(n) trainiert${
            impulseText.trim() ? ' · Prüfungs-Impuls absolviert' : ''
          } · Dein Lernstand ist aktualisiert.`
        )
      );
      const exitBtn = el('button', 'ddo-btn ddo-btn--primary', 'Zurück zur Übersicht');
      exitBtn.type = 'button';
      exitBtn.addEventListener('click', close);
      done.appendChild(exitBtn);
      panel.appendChild(done);
      stage.appendChild(panel);
      return;
    }

    panel.appendChild(
      el(
        'span',
        'ddo-focus-kicker',
        activeSession.emergency ? '3-Minuten-Notfall-Finish' : 'Abschluss · Live-Drill'
      )
    );
    panel.appendChild(
      el(
        'h3',
        'ddo-panel-title',
        focusRule ? `Fokus: ${focusRule.name}` : 'Freier Sprach- & Anwendungs-Drill'
      )
    );
    panel.appendChild(
      el(
        'p',
        'ddo-drill-desc',
        focusRule?.description ||
          'Trainiere deine heutigen Vokabeln und Grammatik-Strukturen direkt im interaktiven Live-Drill.'
      )
    );

    if (warmupQueue.length > 0) {
      const wordStrip = el('div', 'ddo-word-strip');
      for (const w of warmupQueue.slice(0, 6)) {
        wordStrip.appendChild(el('span', 'ddo-word-chip', w.word));
      }
      panel.appendChild(wordStrip);
    }

    const actions = el('div', 'ddo-drill-actions');
    if (typeof onStartLiveDrill === 'function') {
      const drillBtn = el('button', 'ddo-btn ddo-btn--primary', 'Live-Drill starten');
      drillBtn.type = 'button';
      drillBtn.addEventListener('click', () => {
        const ruleToDrill = focusRule;
        close();
        onStartLiveDrill(ruleToDrill);
      });
      actions.appendChild(drillBtn);
    }
    const finishBtn = el('button', 'ddo-btn ddo-btn--good', 'Tägliche Dosis abschließen ✓');
    finishBtn.type = 'button';
    finishBtn.addEventListener('click', () => {
      completed = true;
      onComplete?.({
        warmupDoneCount,
        impulseLength: impulseText.trim().length,
        emergency: activeSession.emergency,
      });
      render();
    });
    actions.appendChild(finishBtn);
    panel.appendChild(actions);

    stage.appendChild(panel);
  }

  function render() {
    if (!overlayEl || !activeSession) return;
    closeExampleWordPopover();

    const steps = getSteps();
    const currentStep = steps[stepIndex] || steps[0];
    const plan = activeSession.plan || {};

    const shell = el('div', 'ddo-shell');

    // 1. Kompakte Topbar
    const topbar = el('header', 'ddo-topbar');
    const titleGroup = el('div', 'ddo-title-group');
    titleGroup.appendChild(
      el(
        'strong',
        'ddo-brand',
        activeSession.emergency ? '3-Min.-Notfallmodus' : 'Tägliche Dosis'
      )
    );
    titleGroup.appendChild(
      el(
        'span',
        'ddo-sub',
        `${plan.examTitle || EXAM_TYPE_LABELS[plan.examType] || 'Prüfung'} · ~${
          activeSession.etappe?.totalMinutes || 3
        } Min.`
      )
    );
    topbar.appendChild(titleGroup);

    const stepper = el('nav', 'ddo-stepper');
    stepper.setAttribute('aria-label', 'Schritte der täglichen Dosis');
    steps.forEach((st, idx) => {
      const btn = el(
        'button',
        `ddo-step-pill${idx === stepIndex ? ' is-active' : ''}${idx < stepIndex ? ' is-done' : ''}`
      );
      btn.type = 'button';
      btn.appendChild(el('span', 'ddo-step-num', String(idx + 1)));
      btn.appendChild(el('span', 'ddo-step-name', st.short));
      btn.addEventListener('click', () => {
        if (idx !== stepIndex) {
          stopTimer();
          stepIndex = idx;
          render();
        }
      });
      stepper.appendChild(btn);
    });
    topbar.appendChild(stepper);

    const closeBtn = el('button', 'ddo-close-btn', 'Beenden ✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Tägliche Dosis beenden');
    closeBtn.addEventListener('click', close);
    topbar.appendChild(closeBtn);
    shell.appendChild(topbar);

    // 2. Zentrale Einzel-Fokus-Bühne (kein Scrollen)
    const stage = el('main', 'ddo-stage');
    if (currentStep.id === 'warmup') {
      renderWarmupBody(stage);
    } else if (currentStep.id === 'exam') {
      renderExamImpulseBody(stage);
    } else {
      renderLiveDrillBody(stage);
    }
    shell.appendChild(stage);

    // 3. Minimaler Footer
    const footer = el('footer', 'ddo-footer');
    const prevBtn = el('button', 'ddo-btn ddo-btn--ghost', '← Zurück');
    prevBtn.type = 'button';
    prevBtn.disabled = stepIndex === 0;
    prevBtn.addEventListener('click', () => {
      if (stepIndex > 0) {
        stopTimer();
        stepIndex -= 1;
        render();
      }
    });
    footer.appendChild(prevBtn);

    footer.appendChild(
      el('span', 'ddo-footer-meta', `Schritt ${stepIndex + 1} von ${steps.length} · ${currentStep.minutes} Min.`)
    );

    const nextBtn = el(
      'button',
      'ddo-btn ddo-btn--ghost',
      stepIndex < steps.length - 1 ? 'Weiter →' : 'Fertig ✓'
    );
    nextBtn.type = 'button';
    nextBtn.addEventListener('click', () => {
      stopTimer();
      if (stepIndex < steps.length - 1) {
        stepIndex += 1;
        render();
      } else {
        close();
      }
    });
    footer.appendChild(nextBtn);
    shell.appendChild(footer);

    overlayEl.replaceChildren(shell);
  }

  function open(snapshot, { emergency = false, sprint = null } = {}) {
    if (typeof document === 'undefined') return;
    close();

    const etappe = emergency && sprint ? { ...snapshot?.etappe, ...sprint } : snapshot?.etappe || {};
    const ids = (etappe.vocabIds || []).filter(Boolean);
    warmupQueue = ids.map((id) => getVocabById?.(id)).filter(Boolean);
    if (warmupQueue.length === 0 && typeof getAllVocab === 'function') {
      warmupQueue = (getAllVocab() || []).slice(0, emergency ? 3 : 6);
    } else {
      warmupQueue = warmupQueue.slice(0, emergency ? 3 : 6);
    }

    activeSession = {
      plan: snapshot?.plan || {},
      readiness: snapshot?.readiness || {},
      etappe,
      emergency: Boolean(emergency),
    };
    stepIndex = 0;
    warmupPos = 0;
    warmupFlipped = false;
    warmupDoneCount = 0;
    impulseText = '';
    impulseFeedback = null;
    impulseAnalyzing = false;
    timerSec = Math.max(60, (etappe?.steps?.[1]?.minutes || 3) * 60);
    completed = false;

    overlayEl = el('div', 'ddo-overlay');
    overlayEl.id = 'daily-dose-fullscreen-overlay';
    overlayEl.setAttribute('role', 'dialog');
    overlayEl.setAttribute('aria-modal', 'true');
    overlayEl.setAttribute('aria-label', 'Tägliche Dosis Vollbildmodus');
    document.body.appendChild(overlayEl);
    document.body.classList.add('daily-dose-fullscreen-open');

    installExampleWordPopover(overlayEl, {
      getAllVocab,
      getSettings,
      onSpeak: (w, l) => onSpeak?.(w, 'vocab', l),
      onAddWord,
      showToast,
    });

    escListener = (e) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', escListener, true);

    render();
  }

  return {
    open,
    close,
    isOpen: () => Boolean(overlayEl),
  };
}

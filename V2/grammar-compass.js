/**
 * grammar-compass.js — UPG-G6: Zeitformen- & Grammatik-Kompass (Tiefes Regel- & Kontextverständnis)
 *
 * 4 klar strukturierte Zweige (EN & FR, 100 % offline-fähig, Quiet Scholar & E-Ink-sicher):
 *  - Zweig A: Interaktiver Entscheidungsbaum („Wann benutze ich welche Zeitform?“) in 2–3 Leitfragen.
 *  - Zweig B: Visueller Zeitstrahl & direkter Bedeutungs-Kontrast am selben Alltagsszenario.
 *  - Zweig C: Kontrast-Drills (A vs. B, bewusst auch ohne Signalwörter) mit 2-stufiger UPG-L7-Selbstkorrektur
 *             & direkter EWMA-Rückkopplung an den Grammar-Tracker.
 *  - Zweig D: Direkte Verknüpfung mit dem Error Vault (`resolveCompassTargetForRule` + `openForRule`).
 *
 * Baut DOM ausschließlich sicher via `createElement` / `textContent`.
 */

import { evaluateChapterExercise } from './grammar-chapters.js';

export const COMPASS_DRILL_WEIGHT = 0.5;

/* ============================================================================
   ZWEIG A — INTERAKTIVER ENTSCHEIDUNGSBAUM (EN & FR)
   ============================================================================ */

export const DECISION_TREES = Object.freeze({
  en: {
    startId: 'en_root',
    nodes: {
      en_root: {
        question: 'Worum geht es in deinem Satz?',
        hint: 'Wähle zuerst die grobe Zeit- oder Satzebene.',
        options: [
          { label: 'Gegenwart (jetzt oder regelmäßig)', next: 'en_present' },
          { label: 'Vergangenheit (war schon)', next: 'en_past' },
          { label: 'Zukunft (kommt noch)', next: 'en_future' },
          { label: 'Bedingung („Wenn …, dann …“)', next: 'en_if' },
        ],
      },
      en_present: {
        question: 'Passiert es gerade in diesem Moment / vorübergehend — oder als Fakt & Gewohnheit?',
        hint: 'Prüfe, ob ein laufender Prozess im Fokus steht.',
        options: [
          { label: 'Fakt, Gewohnheit, fester Fahrplan', result: 'en_simple_present' },
          { label: 'Gerade jetzt im Verlauf / vorübergehend', result: 'en_present_progressive' },
        ],
      },
      en_past: {
        question: 'Hat die Handlung noch ein Ergebnis oder eine Verbindung bis ins Heute?',
        hint: 'Denk an eine Brücke zur Gegenwart — auch ganz ohne Signalwort!',
        options: [
          { label: 'Nein — abgeschlossener Zeitpunkt in der Vergangenheit', next: 'en_past_order' },
          { label: 'Ja — Ergebnis/Erfahrung zählt jetzt noch oder dauert bis heute an', result: 'en_present_perfect' },
        ],
      },
      en_past_order: {
        question: 'War diese Handlung NOCH VOR einer anderen vergangenen Handlung abgeschlossen?',
        hint: 'Vorvergangenheit = „hatte schon gemacht, bevor …“',
        options: [
          { label: 'Nein — normale Erzählzeit / abgeschlossenes Ereignis', result: 'en_simple_past' },
          { label: 'Ja — eindeutig davor (Vorvergangenheit)', result: 'en_past_perfect' },
        ],
      },
      en_future: {
        question: 'Stand der Plan schon vorher fest oder entsteht die Entscheidung erst jetzt?',
        hint: 'Im Deutschen reicht oft Präsens — im Englischen entscheidet die Absicht.',
        options: [
          { label: 'Spontan-Entscheidung, Versprechen oder Vermutung', result: 'en_will_future' },
          { label: 'Feste Absicht / Plan oder klares Anzeichen jetzt', result: 'en_going_to' },
        ],
      },
      en_if: {
        question: 'Wie realistisch ist die Bedingung?',
        hint: 'Merke: Niemals will oder would direkt im if-Satz!',
        options: [
          { label: 'Realistisch & erfüllbar (Gegenwart/Zukunft)', result: 'en_if_1' },
          { label: 'Unwahrscheinlich oder nur vorgestellt (jetzt)', result: 'en_if_2' },
          { label: 'Vorbei & nicht mehr änderbar (Vergangenheit)', result: 'en_if_3' },
        ],
      },
    },
    results: {
      en_simple_present: {
        title: 'Simple Present',
        formula: 'Infinitiv (he/she/it + -s)',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-simple-vs-progressive',
        scenarioId: 'en-present-contrast',
        when: 'Regelmäßige Handlungen, allgemeine Fakten, Zustandsverben (know, believe, want).',
        deContrast: 'Deutsch nutzt Präsens für alles — Englisch trennt strikt zwischen Dauer/Fakt (Simple) und Momentaufnahme (Progressive).',
        example: 'She writes an essay every week.',
        trap: 'Kein -ing bei Zustandsverben (nicht: „I am knowing“).',
      },
      en_present_progressive: {
        title: 'Present Progressive',
        formula: 'am / is / are + Verb-ing',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-simple-vs-progressive',
        scenarioId: 'en-present-contrast',
        when: 'Handlung läuft genau jetzt ab oder gilt nur vorübergehend in dieser Woche/Phase.',
        deContrast: 'Entspricht im Deutschen einem gedachten „gerade / im Moment“.',
        example: 'She is writing the introduction right now.',
        trap: 'Hilfsverb (am/is/are) nicht vergessen.',
      },
      en_simple_past: {
        title: 'Simple Past',
        formula: '2. Verbform (-ed / unregelmäßig) · did + Infinitiv',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-past-vs-perfect',
        scenarioId: 'en-past-timeline',
        when: 'Abgeschlossene Handlung in einem beendeten Zeitraum (auch wenn das Datum nur im Kontext steckt!).',
        deContrast: 'Achtung: Das deutsche Perfekt („Ich habe gestern gesehen“) wird im Englischen zwingend zum Simple Past!',
        example: 'We visited London in 2023.',
        trap: 'Nicht „have visited“ verwenden, sobald der Zeitraum vorbei ist.',
      },
      en_present_perfect: {
        title: 'Present Perfect',
        formula: 'have / has + Past Participle (3. Form)',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-past-vs-perfect',
        scenarioId: 'en-past-timeline',
        when: 'Brücke bis in die Gegenwart: Ergebnis zählt jetzt, Zeitraum läuft noch oder es geht um Lebenserfahrung.',
        deContrast: 'Deutsch unterscheidet oft nicht zwischen „Ich lebte dort“ und „Ich lebe seit 3 Jahren dort“ — Englisch trennt beides glasklar.',
        example: 'I have lived here for three years (and still live here).',
        trap: 'Niemals mit abgeschlossenem Zeitpunkt (yesterday, last year, in 2019).',
      },
      en_past_perfect: {
        title: 'Past Perfect',
        formula: 'had + Past Participle (3. Form)',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-past-vs-perfect',
        scenarioId: 'en-past-timeline',
        when: 'Vorvergangenheit: macht klar, was vor einem anderen Ereignis im Simple Past bereits geschehen war.',
        deContrast: 'Wie deutsches Plusquamperfekt („hatte bereits …“), im Englischen bei Rückblenden unverzichtbar.',
        example: 'When we arrived, the train had already left.',
        trap: 'Nicht für jede einfache Vergangenheit nutzen — braucht immer einen zweiten Bezugspunkt im Simple Past.',
      },
      en_will_future: {
        title: 'will-Future',
        formula: 'will / won’t + Infinitiv',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-will-vs-going-to',
        scenarioId: 'en-future-contrast',
        when: 'Spontane Entscheidung im Sprechmoment, Versprechen, Hoffnung oder allgemeine Vorhersage (I think / probably).',
        deContrast: 'Deutsch sagt oft einfach „Ich helfe dir!“ — Englisch braucht für die spontane Zusage „I will help you!“',
        example: 'That bag looks heavy — I will carry it for you.',
        trap: 'Nicht für schon länger gefasste Pläne nehmen.',
      },
      en_going_to: {
        title: 'going-to-Future',
        formula: 'am / is / are + going to + Infinitiv',
        ruleId: 'TENSE_CONSISTENCY',
        drillSetId: 'en-will-vs-going-to',
        scenarioId: 'en-future-contrast',
        when: 'Bereits gefasste Absicht/Plan oder Vorhersage mit sichtbarem Beweis im Jetzt (dunkle Wolken!).',
        deContrast: 'Entspricht „habe vor zu …“ oder „wird gleich offensichtlich …“.',
        example: 'Look at those dark clouds — it is going to rain.',
        trap: 'Nach „going to“ folgt immer der reine Infinitiv.',
      },
      en_if_1: {
        title: 'If-Clause Typ I (realistisch)',
        formula: 'If + Simple Present  →  will + Infinitiv',
        ruleId: 'IF_CLAUSES',
        drillSetId: 'en-if-clauses',
        scenarioId: 'en-if-contrast',
        when: 'Bedingung kann realistisch eintreten.',
        deContrast: 'Kein „will“ im if-Satz — auch wenn es um die Zukunft geht.',
        example: 'If you revise daily, you will pass easily.',
        trap: 'Falsch: „If you will revise …“',
      },
      en_if_2: {
        title: 'If-Clause Typ II (hypothetisch / jetzt unwahrscheinlich)',
        formula: 'If + Simple Past  →  would + Infinitiv',
        ruleId: 'IF_CLAUSES',
        drillSetId: 'en-if-clauses',
        scenarioId: 'en-if-contrast',
        when: 'Gedankenexperiment oder unwahrscheinliche Situation in der Gegenwart.',
        deContrast: 'Im Deutschen steht oft zweimal „würde“ („Wenn ich mehr Zeit hätte, würde ich …“) — im Englischen steht im if-Satz Simple Past!',
        example: 'If I had more time, I would learn Japanese.',
        trap: 'Niemals „If I would have …“!',
      },
      en_if_3: {
        title: 'If-Clause Typ III (vergangen / nicht mehr änderbar)',
        formula: 'If + Past Perfect (had + 3. Form)  →  would have + 3. Form',
        ruleId: 'IF_CLAUSES',
        drillSetId: 'en-if-clauses',
        scenarioId: 'en-if-contrast',
        when: 'Rückblick auf etwas, das in der Vergangenheit anders gelaufen ist.',
        deContrast: 'Wie „Wenn ich früher losgegangen wäre, hätte ich …“.',
        example: 'If she had left earlier, she would have caught the train.',
        trap: 'Kein „would have“ im if-Satz.',
      },
    },
  },
  fr: {
    startId: 'fr_root',
    nodes: {
      fr_root: {
        question: 'Welchen Grammatik-Bereich möchtest du klären?',
        hint: 'Die 3 wichtigsten Oberstufen-Entscheidungen im Französischen.',
        options: [
          { label: 'Vergangenheit (Imparfait vs. Passé Composé)', next: 'fr_past' },
          { label: 'Modus nach „que“ (Subjonctif vs. Indicatif)', next: 'fr_mode' },
          { label: 'Bedingungssatz mit „si“', next: 'fr_si' },
        ],
      },
      fr_past: {
        question: 'Beschreibst du Kulisse/Zustand/Gewohnheit — oder eine abgeschlossene Handlung?',
        hint: 'Stell dir eine Film-Szene vor: Kulisse = Imparfait, Kamera-Schnitt/Aktion = Passé Composé.',
        options: [
          { label: 'Kulisse, Gefühl, Dauer oder Gewohnheit („früher immer“)', result: 'fr_imparfait' },
          { label: 'Konkretes Ereignis, plötzlicher Einschnitt, Handlungskette', result: 'fr_pc' },
        ],
      },
      fr_mode: {
        question: 'Drückt der Hauptsatz Notwendigkeit, Wunsch, Gefühl oder Zweifel aus?',
        hint: 'Bei Fakten/Gewissheit bleibt der Indicatif.',
        options: [
          { label: 'Ja — Wunsch, Gefühl, Notwendigkeit, Zweifel (il faut que, je veux que, bien que)', result: 'fr_subjonctif' },
          { label: 'Nein — sichere Aussage, Fakt oder Überzeugung (je sais que, je pense que)', result: 'fr_indicatif' },
        ],
      },
      fr_si: {
        question: 'Geht es um eine vorgestellte Situation heute oder einen Rückblick in die Vergangenheit?',
        hint: 'Goldene Regel: „Les si n’aiment pas les -rais“ — kein Conditionnel direkt nach si!',
        options: [
          { label: 'Hypothetisch heute („Wenn ich Zeit hätte, würde ich …“)', result: 'fr_si_2' },
          { label: 'Irreal in der Vergangenheit („Wenn ich gewusst hätte, hätte ich …“)', result: 'fr_si_3' },
        ],
      },
    },
    results: {
      fr_imparfait: {
        title: 'Imparfait',
        formula: 'Stamm von nous (Présent) + -ais, -ais, -ait, -ions, -iez, -aient',
        ruleId: 'FR_IMPARFAIT_PC',
        drillSetId: 'fr-imparfait-vs-pc',
        scenarioId: 'fr-past-timeline',
        when: 'Hintergrund, Wetter, Alter, Gefühle, parallele Zustände und frühere Gewohnheiten.',
        deContrast: 'Im Deutschen steht oft einfach Präteritum oder Perfekt — Französisch unterscheidet streng nach Aspekt.',
        example: 'Il pleuvait quand je suis sorti.',
        trap: 'Nicht für plötzliche, einmalige Ereignisse benutzen.',
      },
      fr_pc: {
        title: 'Passé Composé',
        formula: 'avoir / être (Présent) + Participe passé',
        ruleId: 'FR_IMPARFAIT_PC',
        drillSetId: 'fr-imparfait-vs-pc',
        scenarioId: 'fr-past-timeline',
        when: 'Einmalige, klar begrenzte Handlungen, Einschnitte („plötzlich …“) und Handlungsabfolgen.',
        deContrast: 'Treibt die Handlung im Text voran (Aktion statt Kulisse).',
        example: 'Soudain, le téléphone a sonné.',
        trap: 'Bei Bewegungs-/reflexiven Verben mit être an den Accord denken.',
      },
      fr_subjonctif: {
        title: 'Subjonctif présent',
        formula: 'Stamm von ils (Présent) + -e, -es, -e, -ions, -iez, -ent (+ Sonderformen: sois, aie, fasse, aille)',
        ruleId: 'FR_SUBJONCTIF',
        drillSetId: 'fr-subjonctif-vs-indicatif',
        scenarioId: 'fr-mode-contrast',
        when: 'Nach Notwendigkeit (il faut que), Wunsch (vouloir que), Gefühl (être content que), Zweifel (douter que) und bien que.',
        deContrast: 'Deutsch nutzt hier meist normalen Indikativ („Es ist nötig, dass er kommt“) — Französisch erzwingt den Subjonctif.',
        example: 'Il faut que tu fasses attention.',
        trap: 'Subjektwechsel beachten: Bei gleichem Subjekt lieber Infinitiv („Je veux partir“).',
      },
      fr_indicatif: {
        title: 'Indicatif',
        formula: 'Normale Verbform (Présent, Passé Composé, Futur …)',
        ruleId: 'FR_SUBJONCTIF',
        drillSetId: 'fr-subjonctif-vs-indicatif',
        scenarioId: 'fr-mode-contrast',
        when: 'Nach Gewissheit, Fakten und bejahtem Denken/Glauben (je sais que, il est clair que, je pense que).',
        deContrast: 'Erst wenn „je pense que“ verneint wird („je ne pense pas que“), kippt es in den Subjonctif!',
        example: 'Je sais qu’il dit la vérité.',
        trap: 'Nach „espérer que“ steht im Französischen ebenfalls Indicatif (meist Futur).',
      },
      fr_si_2: {
        title: 'Si-Satz Typ II (hypothetisch)',
        formula: 'Si + Imparfait  →  Conditionnel présent',
        ruleId: 'FR_CONDITIONNEL_SI',
        drillSetId: 'fr-imparfait-vs-pc',
        scenarioId: 'fr-past-timeline',
        when: 'Vorstellbare, aber aktuell nicht gegebene Bedingung.',
        deContrast: 'Nie Conditionnel direkt hinter „si“!',
        example: 'Si j’avais plus de temps, je voyagerais en France.',
        trap: 'Falsch: „Si j’aurais …“',
      },
      fr_si_3: {
        title: 'Si-Satz Typ III (vergangen / irreal)',
        formula: 'Si + Plus-que-parfait  →  Conditionnel passé',
        ruleId: 'FR_CONDITIONNEL_SI',
        drillSetId: 'fr-imparfait-vs-pc',
        scenarioId: 'fr-past-timeline',
        when: 'Bedingung in der Vergangenheit, die nicht eingetreten ist.',
        deContrast: 'Wie „Wenn ich das gewusst hätte, wäre ich gekommen.“',
        example: 'Si tu m’avais prévenu, je serais venu.',
        trap: 'Auch hier niemals Conditionnel im si-Satz.',
      },
    },
  },
});

/* ============================================================================
   ZWEIG B — VISUELLER ZEITSTRAHL & DIREKTER BEDEUTUNGS-KONTRAST
   ============================================================================ */

export const TIMELINE_SCENARIOS = Object.freeze([
  {
    id: 'en-past-timeline',
    language: 'en',
    ruleId: 'TENSE_CONSISTENCY',
    title: 'Vergangenheit bis Gegenwart — derselbe Kontext, vier Bedeutungen',
    subtitle: 'Sieh auf einen Blick, wie sich die Bedeutung verschiebt — auch ganz ohne Signalwort.',
    axisLabels: ['Vorher', 'Abgeschlossen', 'Brücke bis heute', 'Jetzt'],
    entries: [
      {
        tense: 'Past Perfect',
        positionPct: 12,
        sentence: 'I had lived in London before I moved to Berlin.',
        meaningDe: 'War bereits vorbei, noch bevor der Umzug nach Berlin passierte.',
        cue: 'Vorvergangenheit',
      },
      {
        tense: 'Simple Past',
        positionPct: 38,
        sentence: 'I lived in London for three years.',
        meaningDe: 'Abgeschlossene Phase — heute wohne ich dort NICHT mehr.',
        cue: 'Tür zu',
      },
      {
        tense: 'Present Perfect',
        positionPct: 70,
        sentence: 'I have lived in London for three years.',
        meaningDe: 'Vor 3 Jahren begonnen — und ich wohne HEUTE noch dort!',
        cue: 'Brücke offen',
      },
      {
        tense: 'Simple Present',
        positionPct: 92,
        sentence: 'I live in London.',
        meaningDe: 'Allgemeiner Zustand in der Gegenwart (ohne Aussage über die Dauer).',
        cue: 'Fakt jetzt',
      },
    ],
  },
  {
    id: 'en-present-contrast',
    language: 'en',
    ruleId: 'TENSE_CONSISTENCY',
    title: 'Routine vs. Momentaufnahme (Simple vs. Progressive)',
    subtitle: 'Warum der gleiche Satz im Englischen zwei völlig verschiedene Bilder erzeugt.',
    axisLabels: ['Immer wieder', 'Gerade im Verlauf'],
    entries: [
      {
        tense: 'Simple Present',
        positionPct: 24,
        sentence: 'He works in Paris.',
        meaningDe: 'Sein dauerhafter Job / Normalzustand.',
        cue: 'Dauerhaft',
      },
      {
        tense: 'Present Progressive',
        positionPct: 76,
        sentence: 'He is working in Paris.',
        meaningDe: 'Nur vorübergehend (z. B. diesen Monat für ein Projekt).',
        cue: 'Vorübergehend',
      },
    ],
  },
  {
    id: 'en-future-contrast',
    language: 'en',
    ruleId: 'TENSE_CONSISTENCY',
    title: 'Zukunft: Spontan vs. Geplant (will vs. going to)',
    subtitle: 'Entscheidend ist der Moment, in dem der Entschluss entsteht.',
    axisLabels: ['Gerade beschlossen', 'Schon geplant / sichtbar'],
    entries: [
      {
        tense: 'will-Future',
        positionPct: 26,
        sentence: 'I will call Lena about the presentation.',
        meaningDe: 'Fällt mir gerade spontan ein / Zusage im Gespräch.',
        cue: 'Spontan',
      },
      {
        tense: 'going-to-Future',
        positionPct: 74,
        sentence: 'I am going to call Lena about the presentation.',
        meaningDe: 'Stand schon vorher auf meinem Plan.',
        cue: 'Feste Absicht',
      },
    ],
  },
  {
    id: 'en-if-contrast',
    language: 'en',
    ruleId: 'IF_CLAUSES',
    title: 'If-Clauses I, II & III am selben Satz',
    subtitle: 'Dieselbe Idee — von realistisch über geträumt bis unumkehrbar vorbei.',
    axisLabels: ['Typ I · Real', 'Typ II · Gedacht', 'Typ III · Vorbei'],
    entries: [
      {
        tense: 'Typ I',
        positionPct: 18,
        sentence: 'If I study tonight, I will pass the exam.',
        meaningDe: 'Die Prüfung steht noch bevor — ich kann noch lernen.',
        cue: 'Möglich',
      },
      {
        tense: 'Typ II',
        positionPct: 52,
        sentence: 'If I studied more, I would get better grades.',
        meaningDe: 'Gedankenexperiment — aktuell lerne ich eher nicht genug.',
        cue: 'Hypothetisch',
      },
      {
        tense: 'Typ III',
        positionPct: 86,
        sentence: 'If I had studied harder, I would have passed.',
        meaningDe: 'Die Prüfung ist schon vorbei und leider nicht bestanden.',
        cue: 'Unänderbar',
      },
    ],
  },
  {
    id: 'fr-past-timeline',
    language: 'fr',
    ruleId: 'FR_IMPARFAIT_PC',
    title: 'Film-Prinzip: Imparfait (Kulisse) vs. Passé Composé (Einschnitt)',
    subtitle: 'Ein Satz, zwei Rollen — Hintergrund läuft weiter, Ereignis schneidet hinein.',
    axisLabels: ['Kulisse (läuft)', 'Einschnitt (Punkt)'],
    entries: [
      {
        tense: 'Imparfait',
        positionPct: 28,
        sentence: 'Je lisais tranquillement dans le salon…',
        meaningDe: 'Zustand/Hintergrund, der bereits im Gange war.',
        cue: 'Kulisse',
      },
      {
        tense: 'Passé Composé',
        positionPct: 74,
        sentence: '…quand mon ami a frappé à la porte.',
        meaningDe: 'Plötzliches, abgeschlossenes Ereignis, das die Szene unterbricht.',
        cue: 'Aktion',
      },
    ],
  },
  {
    id: 'fr-mode-contrast',
    language: 'fr',
    ruleId: 'FR_SUBJONCTIF',
    title: 'Sicherheit vs. Subjektivität (Indicatif vs. Subjonctif)',
    subtitle: 'Der Auslöser im Hauptsatz entscheidet über den Modus im Nebensatz.',
    axisLabels: ['Fakt / Gewissheit', 'Wunsch / Zweifel / Pflicht'],
    entries: [
      {
        tense: 'Indicatif',
        positionPct: 26,
        sentence: 'Je sais qu’il comprend le problème.',
        meaningDe: 'Tatsache / gesichertes Wissen.',
        cue: 'Realität',
      },
      {
        tense: 'Subjonctif',
        positionPct: 74,
        sentence: 'Il faut qu’il comprenne le problème.',
        meaningDe: 'Notwendigkeit / Appell — noch kein gesicherter Fakt.',
        cue: 'Notwendigkeit',
      },
    ],
  },
]);

/* ============================================================================
   ZWEIG C — KONTRAST-DRILLS (A vs. B, BEWUSST AUCH OHNE SIGNALWÖRTER!)
   ============================================================================ */

export const CONTRAST_DRILL_SETS = Object.freeze([
  {
    id: 'en-past-vs-perfect',
    language: 'en',
    ruleId: 'TENSE_CONSISTENCY',
    title: 'Simple Past vs. Present Perfect',
    pairLabel: 'Abgeschlossen vs. Gegenwartsbezug',
    deContrastRule:
      'Deutsch nutzt fast immer Perfekt („Ich habe ihn gesehen“). Im Englischen entscheidest du rein nach dem Bezug zu HEUTE — auch wenn kein Signalwort im Satz steht.',
    items: [
      {
        id: 'cmp-pp-1',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Zeitform (ohne Signalwort — lies den Kontext!):',
        sentence: 'I can’t open the door because I ___ my keys.',
        options: ['lost', 'have lost'],
        answer: 'have lost',
        accepted_answers: ['have lost', "'ve lost"],
        selfCheckHint: 'Achte auf das Ergebnis IM JETZT („I can’t open the door“): Ist die Folge noch aktuell?',
        explanation: 'Present Perfect („have lost“), weil der Verlust ein direktes Ergebnis in der Gegenwart hat (die Tür bleibt zu).',
      },
      {
        id: 'cmp-pp-2',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Zeitform (ohne Signalwort!):',
        sentence: 'Shakespeare ___ 37 plays that are still performed today.',
        options: ['wrote', 'has written'],
        answer: 'wrote',
        accepted_answers: ['wrote'],
        selfCheckHint: 'Kann Shakespeare heute noch weitere Stücke schreiben — oder ist sein Leben abgeschlossen?',
        explanation: 'Simple Past („wrote“): Da Shakespeare nicht mehr lebt, ist der Handlungszeitraum vollständig abgeschlossen.',
      },
      {
        id: 'cmp-pp-3',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: false,
        prompt: 'Wähle die passende Zeitform:',
        sentence: 'We ___ to Berlin last autumn to visit our cousins.',
        options: ['drove', 'have driven'],
        answer: 'drove',
        accepted_answers: ['drove'],
        selfCheckHint: 'Prüfe den Zeitausdruck „last autumn“: Läuft dieser Zeitraum noch oder ist er vorbei?',
        explanation: 'Simple Past („drove“): Mit abgeschlossenem Zeitpunkt („last autumn“) ist Present Perfect ausgeschlossen.',
      },
      {
        id: 'cmp-pp-4',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Zeitform (ohne Signalwort!):',
        sentence: 'The kitchen looks spotless — someone ___ the whole room.',
        options: ['cleaned', 'has cleaned'],
        answer: 'has cleaned',
        accepted_answers: ['has cleaned', "'s cleaned"],
        selfCheckHint: 'Schau auf den sichtbaren Zustand JETZT („looks spotless“): Welche Zeitform zeigt das Ergebnis im Jetzt?',
        explanation: 'Present Perfect („has cleaned“): Der sichtbare Zustand in der Gegenwart steht im Vordergrund.',
      },
    ],
  },
  {
    id: 'en-simple-vs-progressive',
    language: 'en',
    ruleId: 'TENSE_CONSISTENCY',
    title: 'Simple vs. Progressive',
    pairLabel: 'Gewohnheit/Fakt vs. Verlauf',
    deContrastRule:
      'Im Deutschen klingt beides gleich („Er arbeitet in Köln“). Im Englischen trennt Simple (dauerhaft/regelmäßig) scharf von Progressive (gerade jetzt / nur vorübergehend).',
    items: [
      {
        id: 'cmp-sp-1',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Form (ohne Signalwort!):',
        sentence: 'Please lower your voice — my brother ___ for his oral exam.',
        options: ['prepares', 'is preparing'],
        answer: 'is preparing',
        accepted_answers: ['is preparing', "'s preparing"],
        selfCheckHint: 'Warum soll man leiser sprechen? Passiert es regelmäßig oder genau in diesem Augenblick?',
        explanation: 'Present Progressive („is preparing“), weil die Handlung genau jetzt im Moment stattfindet.',
      },
      {
        id: 'cmp-sp-2',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Form:',
        sentence: 'I ___ what you mean, even though the text is complex.',
        options: ['understand', 'am understanding'],
        answer: 'understand',
        accepted_answers: ['understand'],
        selfCheckHint: 'Ist „understand“ eine aktive Tätigkeit oder ein geistiger Zustand (Stative Verb)?',
        explanation: 'Simple Present („understand“): Zustandsverben (know, believe, understand) stehen normalerweise nicht im Progressive.',
      },
      {
        id: 'cmp-sp-3',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: false,
        prompt: 'Wähle die passende Form:',
        sentence: 'She usually takes the bus, but this week she ___ her bike.',
        options: ['rides', 'is riding'],
        answer: 'is riding',
        accepted_answers: ['is riding', "'s riding"],
        selfCheckHint: 'Kontrast: „usually“ = Gewohnheit; „this week“ = nur eine vorübergehende Ausnahme!',
        explanation: 'Present Progressive („is riding“) drückt eine zeitlich begrenzte Ausnahme von der Routine aus.',
      },
    ],
  },
  {
    id: 'en-will-vs-going-to',
    language: 'en',
    ruleId: 'TENSE_CONSISTENCY',
    title: 'will vs. going to',
    pairLabel: 'Spontan/Meinung vs. Plan/Anzeichen',
    deContrastRule:
      'Frage dich immer: War der Plan schon VOR diesem Satz da (going to) — oder entsteht der Gedanke erst JETZT beim Sprechen (will)?',
    items: [
      {
        id: 'cmp-fut-1',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Zukunftsform (ohne Signalwort!):',
        sentence: 'Oh, you forgot your charger? Wait, I ___ you mine.',
        options: ['will lend', 'am going to lend'],
        answer: 'will lend',
        accepted_answers: ['will lend', "'ll lend"],
        selfCheckHint: 'Wusste der Sprecher schon gestern davon, oder reagiert er spontan im selben Moment?',
        explanation: 'will-Future („will lend“) für eine spontane Entscheidung direkt im Sprechmoment.',
      },
      {
        id: 'cmp-fut-2',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Zukunftsform (ohne Signalwort!):',
        sentence: 'Look at that cyclist’s flat tire — he ___ off his bike.',
        options: ['will fall', 'is going to fall'],
        answer: 'is going to fall',
        accepted_answers: ['is going to fall', "'s going to fall"],
        selfCheckHint: 'Gibt es ein klares sichtbares Anzeichen im Jetzt („Look at that…“)?',
        explanation: 'going-to-Future („is going to fall“) bei Vorhersagen, die auf einem sichtbaren Beweis im Jetzt beruhen.',
      },
      {
        id: 'cmp-fut-3',
        rule_id: 'TENSE_CONSISTENCY',
        noSignalWord: true,
        prompt: 'Wähle die passende Zukunftsform:',
        sentence: 'We have already booked the tickets — we ___ to Edinburgh next Friday.',
        options: ['will fly', 'are going to fly'],
        answer: 'are going to fly',
        accepted_answers: ['are going to fly', "'re going to fly"],
        selfCheckHint: 'Die Tickets sind bereits gebucht — ist das spontan oder ein feststehender Plan?',
        explanation: 'going-to-Future („are going to fly“) für bereits getroffene Pläne und Absichten.',
      },
    ],
  },
  {
    id: 'en-if-clauses',
    language: 'en',
    ruleId: 'IF_CLAUSES',
    title: 'If-Clauses I vs. II vs. III',
    pairLabel: 'Real vs. Hypothetisch vs. Irreal',
    deContrastRule:
      'Merksatz gegen die typische Deutsch-Falle: Im englischen if-Satz steht regulär KEIN „will“ und KEIN „would“.',
    items: [
      {
        id: 'cmp-if-1',
        rule_id: 'IF_CLAUSES',
        noSignalWord: true,
        prompt: 'Ergänze den if-Satz (Typ II):',
        sentence: 'If I ___ fluent French, I would apply for the internship in Lyon.',
        options: ['spoke', 'would speak'],
        answer: 'spoke',
        accepted_answers: ['spoke'],
        selfCheckHint: 'Der Hauptsatz hat „would apply“ (Typ II). Welche Zeitform steht im if-Satz — niemals „would“?',
        explanation: 'If-Clause Typ II verlangt Simple Past („spoke“) im if-Satz und „would + Infinitiv“ im Hauptsatz.',
      },
      {
        id: 'cmp-if-2',
        rule_id: 'IF_CLAUSES',
        noSignalWord: true,
        prompt: 'Ergänze den if-Satz (Typ III):',
        sentence: 'If we ___ the warning earlier, we would have avoided the traffic jam.',
        options: ['had seen', 'would have seen'],
        answer: 'had seen',
        accepted_answers: ['had seen'],
        selfCheckHint: 'Der Hauptsatz zeigt „would have avoided“ (Typ III, Vergangenheit). Was steht im if-Satz?',
        explanation: 'If-Clause Typ III nutzt Past Perfect („had seen“) im if-Satz.',
      },
      {
        id: 'cmp-if-3',
        rule_id: 'IF_CLAUSES',
        noSignalWord: true,
        prompt: 'Ergänze den if-Satz (Typ I):',
        sentence: 'If the train ___ on time, we will still catch the ferry.',
        options: ['arrives', 'will arrive'],
        answer: 'arrives',
        accepted_answers: ['arrives'],
        selfCheckHint: 'Der Hauptsatz hat „will catch“ (Typ I). Darf im if-Satz noch einmal „will“ stehen?',
        explanation: 'If-Clause Typ I nutzt Simple Present („arrives“) im if-Satz — niemals „will“.',
      },
    ],
  },
  {
    id: 'fr-imparfait-vs-pc',
    language: 'fr',
    ruleId: 'FR_IMPARFAIT_PC',
    title: 'Imparfait vs. Passé Composé',
    pairLabel: 'Kulisse/Gewohnheit vs. Ereignis',
    deContrastRule:
      'Frage dich wie ein Filmregisseur: Läuft das als Kulisse/Zustand im Hintergrund (Imparfait) oder passiert es plötzlich als abgeschlossene Aktion (Passé Composé)?',
    items: [
      {
        id: 'cmp-fr-ipc-1',
        rule_id: 'FR_IMPARFAIT_PC',
        noSignalWord: true,
        prompt: 'Wähle die passende Vergangenheitsform (ohne Signalwort!):',
        sentence: 'Il ___ beau, alors nous avons décidé de marcher jusqu’au lac.',
        options: ['faisait', 'a fait'],
        answer: 'faisait',
        accepted_answers: ['faisait'],
        selfCheckHint: 'Ist das Wetter hier die Hintergrund-Kulisse oder eine plötzliche Handlung?',
        explanation: 'Imparfait („faisait“) beschreibt Wetter, Stimmung und Hintergrund-Kulisse.',
      },
      {
        id: 'cmp-fr-ipc-2',
        rule_id: 'FR_IMPARFAIT_PC',
        noSignalWord: true,
        prompt: 'Wähle die passende Vergangenheitsform:',
        sentence: 'Pendant que je révisais mes notes, mon portable ___.',
        options: ['sonnait', 'a sonné'],
        answer: 'a sonné',
        accepted_answers: ['a sonné'],
        selfCheckHint: '„je révisais“ ist die laufende Handlung — was macht das Klingeln des Handys mit dieser Szene?',
        explanation: 'Passé Composé („a sonné“) für den plötzlichen Einschnitt, der die laufende Handlung unterbricht.',
      },
      {
        id: 'cmp-fr-ipc-3',
        rule_id: 'FR_IMPARFAIT_PC',
        noSignalWord: false,
        prompt: 'Wähle die passende Vergangenheitsform:',
        sentence: 'Quand j’étais enfant, nous ___ chaque été en Bretagne.',
        options: ['allions', 'sommes allés'],
        answer: 'allions',
        accepted_answers: ['allions'],
        selfCheckHint: 'Achte auf „chaque été“: Einmalige Reise oder wiederkehrende Gewohnheit?',
        explanation: 'Imparfait („allions“) drückt wiederkehrende Gewohnheiten in der Vergangenheit aus.',
      },
    ],
  },
  {
    id: 'fr-subjonctif-vs-indicatif',
    language: 'fr',
    ruleId: 'FR_SUBJONCTIF',
    title: 'Subjonctif vs. Indicatif',
    pairLabel: 'Wunsch/Pflicht vs. Fakt',
    deContrastRule:
      'Schau immer zuerst auf den Auslöser VOR dem „que“: Fakt/Gewissheit → Indicatif; Wunsch, Gefühl, Zweifel, Notwendigkeit → Subjonctif.',
    items: [
      {
        id: 'cmp-fr-sub-1',
        rule_id: 'FR_SUBJONCTIF',
        noSignalWord: true,
        prompt: 'Wähle den richtigen Modus:',
        sentence: 'Il faut que nous ___ une solution durable avant vendredi.',
        options: ['trouvions', 'trouvons'],
        answer: 'trouvions',
        accepted_answers: ['trouvions'],
        selfCheckHint: 'Prüfe „il faut que“: Ist das eine neutrale Tatsache oder eine Notwendigkeit?',
        explanation: 'Subjonctif („trouvions“), weil „il faut que“ eine Notwendigkeit ausdrückt.',
      },
      {
        id: 'cmp-fr-sub-2',
        rule_id: 'FR_SUBJONCTIF',
        noSignalWord: true,
        prompt: 'Wähle den richtigen Modus:',
        sentence: 'Je suis sûr qu’elle ___ raison sur ce point.',
        options: ['a', 'ait'],
        answer: 'a',
        accepted_answers: ['a'],
        selfCheckHint: '„Je suis sûr que“ drückt Gewissheit aus — braucht Gewissheit den Subjonctif oder den Indicatif?',
        explanation: 'Indicatif („a“): Nach Ausdrücken der Sicherheit („être sûr que“, „savoir que“) steht kein Subjonctif.',
      },
      {
        id: 'cmp-fr-sub-3',
        rule_id: 'FR_SUBJONCTIF',
        noSignalWord: true,
        prompt: 'Wähle den richtigen Modus:',
        sentence: 'Bien qu’il ___ très fatigué, il termine son exposé.',
        options: ['est', 'soit'],
        answer: 'soit',
        accepted_answers: ['soit'],
        selfCheckHint: 'Achtung Konjunktion „bien que“ (obwohl) — verlangt sie im Französischen Subjonctif oder Indicatif?',
        explanation: 'Subjonctif („soit“): Nach „bien que“ steht im Französischen immer der Subjonctif.',
      },
    ],
  },
]);

/* ============================================================================
   ZWEIG D — ERROR-VAULT-VERKNÜPFUNG (RULE → KOMPASS-ZIEL)
   ============================================================================ */

export function resolveCompassTargetForRule(ruleId) {
  const id = String(ruleId || '').trim().toUpperCase();
  if (id === 'TENSE_CONSISTENCY' || id === 'REPORTED_SPEECH') {
    return {
      language: 'en',
      branch: 'drills',
      drillSetId: 'en-past-vs-perfect',
      scenarioId: 'en-past-timeline',
    };
  }
  if (id === 'IF_CLAUSES') {
    return {
      language: 'en',
      branch: 'drills',
      drillSetId: 'en-if-clauses',
      scenarioId: 'en-if-contrast',
    };
  }
  if (id === 'FR_IMPARFAIT_PC' || id === 'FR_CONDITIONNEL_SI') {
    return {
      language: 'fr',
      branch: 'drills',
      drillSetId: 'fr-imparfait-vs-pc',
      scenarioId: 'fr-past-timeline',
    };
  }
  if (id === 'FR_SUBJONCTIF' || id === 'FR_DISCOURS_INDIRECT') {
    return {
      language: 'fr',
      branch: 'drills',
      drillSetId: 'fr-subjonctif-vs-indicatif',
      scenarioId: 'fr-mode-contrast',
    };
  }
  // Standard-Fallback: Entscheidungsbaum in passender Sprache
  const isFr = id.startsWith('FR_');
  return {
    language: isFr ? 'fr' : 'en',
    branch: 'tree',
    drillSetId: isFr ? 'fr-imparfait-vs-pc' : 'en-past-vs-perfect',
    scenarioId: isFr ? 'fr-past-timeline' : 'en-past-timeline',
  };
}

export function hasDedicatedCompassForRule(ruleId) {
  const id = String(ruleId || '').trim().toUpperCase();
  return [
    'TENSE_CONSISTENCY',
    'IF_CLAUSES',
    'REPORTED_SPEECH',
    'FR_IMPARFAIT_PC',
    'FR_SUBJONCTIF',
    'FR_CONDITIONNEL_SI',
    'FR_DISCOURS_INDIRECT',
  ].includes(id);
}

/* ============================================================================
   UI-CONTROLLER (SAFE DOM · QUIET SCHOLAR EDITORIAL BENTO · E-INK-SAFE)
   ============================================================================ */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createGrammarCompassUi({
  grammarTracker,
  getRules,
  onOpenRuleChapter,
  onTracked,
  showToast,
} = {}) {
  let language = 'en'; // 'en' | 'fr'
  let activeBranch = 'tree'; // 'tree' | 'timeline' | 'drills'

  // Zweig A: Entscheidungsbaum-State
  let treePath = []; // [{ nodeId, choiceLabel }]
  let currentNodeId = DECISION_TREES.en.startId;
  let resolvedResultId = null;

  // Zweig B: Zeitstrahl-State
  let activeScenarioId = 'en-past-timeline';

  // Zweig C: Kontrast-Drill-State (inkl. UPG-L7 2-Stufen-Selbstkorrektur!)
  let activeDrillSetId = 'en-past-vs-perfect';
  let drillIdx = 0;
  let drillAttempt = 0; // 0 = noch nicht geantwortet, 1 = 1. Fehlversuch (Selbstkorrektur), 2 = abgeschlossen
  let drillHintMsg = '';
  let drillWrongChoice = '';
  let drillFeedback = null;
  let drillStats = { firstTryHits: 0, selfCorrected: 0, misses: 0, answered: 0 };

  let linkedFromRuleId = null;
  let currentMount = null;

  function resetTree(lang = language) {
    const tree = DECISION_TREES[lang] || DECISION_TREES.en;
    treePath = [];
    currentNodeId = tree.startId;
    resolvedResultId = null;
  }

  function resetDrillSet(setId) {
    activeDrillSetId = setId;
    drillIdx = 0;
    drillAttempt = 0;
    drillHintMsg = '';
    drillWrongChoice = '';
    drillFeedback = null;
    drillStats = { firstTryHits: 0, selfCorrected: 0, misses: 0, answered: 0 };
  }

  function setLanguage(nextLang) {
    const clean = nextLang === 'fr' ? 'fr' : 'en';
    if (clean === language) return;
    language = clean;
    resetTree(language);
    const firstScenario = TIMELINE_SCENARIOS.find((s) => s.language === language);
    if (firstScenario) activeScenarioId = firstScenario.id;
    const firstDrill = CONTRAST_DRILL_SETS.find((d) => d.language === language);
    if (firstDrill) resetDrillSet(firstDrill.id);
    if (currentMount) render(currentMount);
  }

  function openForRule(ruleId) {
    const target = resolveCompassTargetForRule(ruleId);
    linkedFromRuleId = ruleId || null;
    language = target.language;
    activeBranch = target.branch;
    resetTree(language);
    activeScenarioId = target.scenarioId;
    resetDrillSet(target.drillSetId);
    if (currentMount) render(currentMount);
  }

  function finalizeDrillItem(item, chosenOpt, { selfCorrected = false } = {}) {
    const evalRes = evaluateChapterExercise(item, chosenOpt);
    drillAttempt = 2;
    drillFeedback = {
      ...evalRes,
      chosenAnswer: chosenOpt,
      selfCorrected: evalRes.correct && selfCorrected,
    };
    drillStats.answered += 1;
    if (evalRes.correct) {
      if (selfCorrected) drillStats.selfCorrected += 1;
      else drillStats.firstTryHits += 1;
    } else {
      drillStats.misses += 1;
    }
    if (grammarTracker?.recordEvaluations && evalRes.evaluation?.rule_id) {
      grammarTracker.recordEvaluations([evalRes.evaluation], `compass:${activeDrillSetId}:${item.id}`, {
        sourceKind: 'quick_check',
        weight: COMPASS_DRILL_WEIGHT,
      });
      onTracked?.();
    }
    if (currentMount) render(currentMount);
  }

  function submitDrillChoice(item, chosenOpt) {
    if (drillFeedback) return;
    const evalRes = evaluateChapterExercise(item, chosenOpt);

    // UPG-L7: Beim 1. Fehlversuch NICHT sofort die Musterlösung spoilern — erst Kontext-Hinweis zur Selbstkorrektur!
    if (!evalRes.correct && drillAttempt === 0) {
      drillAttempt = 1;
      drillWrongChoice = chosenOpt;
      drillHintMsg =
        item.selfCheckHint ||
        'Prüfe noch einmal den genauen Zeit- oder Bedeutungsbezug im Satz und versuche es ein zweites Mal.';
      if (currentMount) render(currentMount);
      return;
    }

    finalizeDrillItem(item, chosenOpt, { selfCorrected: drillAttempt === 1 && evalRes.correct });
  }

  function renderTreeBranch(mount) {
    const tree = DECISION_TREES[language] || DECISION_TREES.en;
    const wrap = el('div', 'gcp-panel');

    if (treePath.length) {
      const crumbs = el('div', 'gcp-crumbs');
      for (const step of treePath) {
        crumbs.appendChild(el('span', 'gcp-crumb', step.choiceLabel));
      }
      const restartBtn = el('button', 'gc-btn-ghost gcp-reset-btn', 'Neu starten');
      restartBtn.type = 'button';
      restartBtn.addEventListener('click', () => {
        resetTree(language);
        if (currentMount) render(currentMount);
      });
      crumbs.appendChild(restartBtn);
      wrap.appendChild(crumbs);
    }

    if (resolvedResultId && tree.results[resolvedResultId]) {
      const res = tree.results[resolvedResultId];
      const card = el('div', 'gcp-result-card');
      card.appendChild(el('span', 'gc-label', 'Passende Zielform'));
      card.appendChild(el('h5', 'gcp-result-title', res.title));
      card.appendChild(el('div', 'gcp-formula', res.formula));

      const grid = el('div', 'gcp-result-grid');
      const whenBox = el('div', 'gcp-info-cell');
      whenBox.appendChild(el('span', 'gc-label', 'Wann verwenden?'));
      whenBox.appendChild(el('p', 'gc-prose', res.when));
      grid.appendChild(whenBox);

      const deBox = el('div', 'gcp-info-cell');
      deBox.appendChild(el('span', 'gc-label', 'Kontrast zum Deutschen'));
      deBox.appendChild(el('p', 'gc-prose', res.deContrast));
      grid.appendChild(deBox);
      card.appendChild(grid);

      const exBox = el('div', 'gcp-example-strip');
      exBox.appendChild(el('strong', 'gcp-example-text', `Beispiel: „${res.example}“`));
      if (res.trap) exBox.appendChild(el('span', 'gc-meta-line', `Falle: ${res.trap}`));
      card.appendChild(exBox);

      const actions = el('div', 'gc-stage-nav');
      const drillBtn = el('button', 'gc-btn-primary', 'Direkt im Kontrast-Drill üben →');
      drillBtn.type = 'button';
      drillBtn.addEventListener('click', () => {
        activeBranch = 'drills';
        resetDrillSet(res.drillSetId);
        if (currentMount) render(currentMount);
      });
      actions.appendChild(drillBtn);

      const timelineBtn = el('button', 'gc-btn-secondary', 'Auf Zeitstrahl vergleichen');
      timelineBtn.type = 'button';
      timelineBtn.addEventListener('click', () => {
        activeBranch = 'timeline';
        activeScenarioId = res.scenarioId;
        if (currentMount) render(currentMount);
      });
      actions.appendChild(timelineBtn);

      if (typeof onOpenRuleChapter === 'function' && res.ruleId) {
        const chBtn = el('button', 'gc-btn-ghost', 'Kapitel öffnen');
        chBtn.type = 'button';
        chBtn.addEventListener('click', () => onOpenRuleChapter(res.ruleId));
        actions.appendChild(chBtn);
      }
      card.appendChild(actions);
      wrap.appendChild(card);
    } else {
      const node = tree.nodes[currentNodeId] || tree.nodes[tree.startId];
      wrap.appendChild(el('span', 'gc-label', `Leitfrage ${treePath.length + 1}`));
      wrap.appendChild(el('h5', 'gcp-question', node.question));
      if (node.hint) wrap.appendChild(el('p', 'gc-meta-line', node.hint));

      const optList = el('div', 'gcp-option-list');
      for (const opt of node.options || []) {
        const btn = el('button', 'gcp-option-btn', opt.label);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          treePath.push({ nodeId: currentNodeId, choiceLabel: opt.label });
          if (opt.result) {
            resolvedResultId = opt.result;
          } else if (opt.next) {
            currentNodeId = opt.next;
          }
          if (currentMount) render(currentMount);
        });
        optList.appendChild(btn);
      }
      wrap.appendChild(optList);
    }

    mount.appendChild(wrap);
  }

  function renderTimelineBranch(mount) {
    const scenarios = TIMELINE_SCENARIOS.filter((s) => s.language === language);
    const activeScenario =
      scenarios.find((s) => s.id === activeScenarioId) || scenarios[0] || TIMELINE_SCENARIOS[0];
    activeScenarioId = activeScenario.id;

    const wrap = el('div', 'gcp-panel');

    const tabs = el('div', 'gcp-scenario-tabs');
    for (const sc of scenarios) {
      const btn = el('button', `gcp-tab-btn${sc.id === activeScenario.id ? ' is-active' : ''}`, sc.title.split('—')[0].trim());
      btn.type = 'button';
      btn.addEventListener('click', () => {
        activeScenarioId = sc.id;
        if (currentMount) render(currentMount);
      });
      tabs.appendChild(btn);
    }
    wrap.appendChild(tabs);

    wrap.appendChild(el('h5', 'gcp-question', activeScenario.title));
    wrap.appendChild(el('p', 'gc-meta-line', activeScenario.subtitle));

    // Visueller Zeitstrahl (scharf, typografisch, E-Ink-sicher)
    const axis = el('div', 'gcp-timeline-axis');
    const rail = el('div', 'gcp-timeline-rail');
    for (const entry of activeScenario.entries) {
      const marker = el('div', 'gcp-timeline-dot');
      marker.style.left = `${entry.positionPct}%`;
      marker.title = entry.tense;
      rail.appendChild(marker);
    }
    axis.appendChild(rail);

    const labelsRow = el('div', 'gcp-timeline-labels');
    for (const lbl of activeScenario.axisLabels || []) {
      labelsRow.appendChild(el('span', 'gcp-timeline-lbl', lbl));
    }
    axis.appendChild(labelsRow);
    wrap.appendChild(axis);

    const list = el('div', 'gcp-contrast-list');
    for (const entry of activeScenario.entries) {
      const row = el('div', 'gcp-contrast-row');
      const head = el('div', 'gcp-contrast-head');
      head.appendChild(el('strong', 'gcp-contrast-tense', entry.tense));
      head.appendChild(el('span', 'gcp-contrast-cue', entry.cue));
      row.appendChild(head);
      row.appendChild(el('p', 'gcp-contrast-sentence', `„${entry.sentence}“`));
      row.appendChild(el('p', 'gc-meta-line', entry.meaningDe));
      list.appendChild(row);
    }
    wrap.appendChild(list);

    const matchingDrill = CONTRAST_DRILL_SETS.find(
      (d) => d.language === activeScenario.language && d.ruleId === activeScenario.ruleId
    );
    if (matchingDrill) {
      const nav = el('div', 'gc-stage-nav');
      const drillBtn = el('button', 'gc-btn-primary', `Kontrast „${matchingDrill.title}“ direkt üben →`);
      drillBtn.type = 'button';
      drillBtn.addEventListener('click', () => {
        activeBranch = 'drills';
        resetDrillSet(matchingDrill.id);
        if (currentMount) render(currentMount);
      });
      nav.appendChild(drillBtn);
      wrap.appendChild(nav);
    }

    mount.appendChild(wrap);
  }

  function renderDrillsBranch(mount) {
    const sets = CONTRAST_DRILL_SETS.filter((d) => d.language === language);
    const activeSet = sets.find((d) => d.id === activeDrillSetId) || sets[0] || CONTRAST_DRILL_SETS[0];
    if (activeSet.id !== activeDrillSetId) {
      resetDrillSet(activeSet.id);
    }

    const wrap = el('div', 'gcp-panel');

    const tabs = el('div', 'gcp-scenario-tabs');
    for (const ds of sets) {
      const btn = el('button', `gcp-tab-btn${ds.id === activeSet.id ? ' is-active' : ''}`, ds.title);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        resetDrillSet(ds.id);
        if (currentMount) render(currentMount);
      });
      tabs.appendChild(btn);
    }
    wrap.appendChild(tabs);

    // DE-Kontrastregel kompakt vor dem Drill
    const ruleBanner = el('div', 'gcp-de-contrast');
    ruleBanner.appendChild(el('span', 'gc-label', `${activeSet.pairLabel} · DE-Kontrast`));
    ruleBanner.appendChild(el('p', 'gc-prose', activeSet.deContrastRule));
    wrap.appendChild(ruleBanner);

    const items = activeSet.items || [];
    if (drillIdx >= items.length) {
      const finish = el('div', 'gc-finish-box');
      finish.appendChild(el('h5', 'gc-stage-heading', `Kontrast-Drill „${activeSet.title}“ abgeschlossen`));
      finish.appendChild(
        el(
          'p',
          'gc-prose',
          `Auf Anhieb richtig: ${drillStats.firstTryHits} · Selbst korrigiert (2. Versuch): ${drillStats.selfCorrected} · Noch offen: ${drillStats.misses}. Dein EWMA-Profil wurde aktualisiert.`
        )
      );
      const nav = el('div', 'gc-stage-nav');
      const againBtn = el('button', 'gc-btn-primary', 'Drill wiederholen');
      againBtn.type = 'button';
      againBtn.addEventListener('click', () => {
        resetDrillSet(activeSet.id);
        if (currentMount) render(currentMount);
      });
      nav.appendChild(againBtn);

      if (typeof onOpenRuleChapter === 'function' && activeSet.ruleId) {
        const chBtn = el('button', 'gc-btn-secondary', 'Passendes Kapitel öffnen');
        chBtn.type = 'button';
        chBtn.addEventListener('click', () => onOpenRuleChapter(activeSet.ruleId));
        nav.appendChild(chBtn);
      }
      finish.appendChild(nav);
      wrap.appendChild(finish);
    } else {
      const item = items[drillIdx];
      const head = el('div', 'gc-ex-head');
      const sigTag = item.noSignalWord ? ' · Ohne Signalwort (reiner Kontext)' : '';
      head.appendChild(el('span', 'gc-meta-line', `Aufgabe ${drillIdx + 1} von ${items.length}${sigTag}`));
      head.appendChild(
        el(
          'span',
          'gc-prog-nums',
          `${drillStats.firstTryHits + drillStats.selfCorrected} ✓ / ${drillStats.misses} ✗`
        )
      );
      wrap.appendChild(head);

      wrap.appendChild(el('p', 'gc-ex-prompt', item.prompt));
      wrap.appendChild(el('div', 'gc-ex-sentence', item.sentence));

      const grid = el('div', 'gc-mcq-grid');
      for (const opt of item.options || []) {
        let cls = 'gc-mcq-btn';
        if (drillFeedback) {
          if (opt === item.answer) cls += ' is-correct';
          else if (opt === drillFeedback.chosenAnswer) cls += ' is-wrong';
        } else if (drillAttempt === 1 && opt === drillWrongChoice) {
          cls += ' is-wrong';
        }
        const btn = el('button', cls, opt);
        btn.type = 'button';
        btn.disabled = Boolean(drillFeedback) || (drillAttempt === 1 && opt === drillWrongChoice);
        btn.addEventListener('click', () => submitDrillChoice(item, opt));
        grid.appendChild(btn);
      }
      wrap.appendChild(grid);

      if (drillAttempt === 1 && !drillFeedback) {
        const retryBox = el('div', 'gc-selfcorrect-box');
        retryBox.appendChild(el('strong', 'gc-feedback-head', 'Erst selbst prüfen (2. Versuch):'));
        retryBox.appendChild(el('p', 'gc-feedback-line', drillHintMsg));
        const revealBtn = el('button', 'gc-btn-ghost', 'Direkt Musterlösung zeigen');
        revealBtn.type = 'button';
        revealBtn.addEventListener('click', () => finalizeDrillItem(item, drillWrongChoice, { selfCorrected: false }));
        retryBox.appendChild(revealBtn);
        wrap.appendChild(retryBox);
      }

      if (drillFeedback) {
        const fb = el(
          'div',
          `gc-feedback ${drillFeedback.correct ? 'gc-feedback--ok' : 'gc-feedback--miss'}`
        );
        fb.appendChild(
          el(
            'strong',
            'gc-feedback-head',
            drillFeedback.selfCorrected
              ? 'Selbst korrigiert — stark erkannt!'
              : drillFeedback.correct
                ? 'Richtig — sauber unterschieden'
                : `Musterlösung: ${item.answer}`
          )
        );
        if (item.explanation) fb.appendChild(el('p', 'gc-feedback-line', item.explanation));
        wrap.appendChild(fb);

        const nav = el('div', 'gc-stage-nav');
        const nextBtn = el(
          'button',
          'gc-btn-primary',
          drillIdx + 1 >= items.length ? 'Auswertung anzeigen →' : 'Nächster Kontrast →'
        );
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', () => {
          drillIdx += 1;
          drillAttempt = 0;
          drillHintMsg = '';
          drillWrongChoice = '';
          drillFeedback = null;
          if (currentMount) render(currentMount);
        });
        nav.appendChild(nextBtn);
        wrap.appendChild(nav);
      }
    }

    mount.appendChild(wrap);
  }

  function render(mountEl) {
    if (!mountEl) return;
    currentMount = mountEl;

    const root = el('div', 'gcp-root');

    // Kopfzeile: Sprach-Switch (EN / FR) + 3 Zweige (Entscheidungsbaum | Zeitstrahl | Kontrast-Drills)
    const topBar = el('div', 'gcp-topbar');
    const langSwitch = el('div', 'gcp-lang-switch');
    for (const lg of [
      { id: 'en', label: 'Englisch' },
      { id: 'fr', label: 'Französisch' },
    ]) {
      const btn = el('button', `gcp-seg-btn${language === lg.id ? ' is-active' : ''}`, lg.label);
      btn.type = 'button';
      btn.addEventListener('click', () => setLanguage(lg.id));
      langSwitch.appendChild(btn);
    }
    topBar.appendChild(langSwitch);

    const branchSwitch = el('div', 'gcp-branch-switch');
    branchSwitch.setAttribute('role', 'tablist');
    branchSwitch.setAttribute('aria-label', 'Kompass-Zweig wählen');
    for (const br of [
      { id: 'tree', label: 'A · Entscheidungsbaum' },
      { id: 'timeline', label: 'B · Zeitstrahl & Kontrast' },
      { id: 'drills', label: 'C · Kontrast-Drills' },
    ]) {
      const btn = el('button', `gcp-seg-btn${activeBranch === br.id ? ' is-active' : ''}`, br.label);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(activeBranch === br.id));
      btn.addEventListener('click', () => {
        activeBranch = br.id;
        if (currentMount) render(currentMount);
      });
      branchSwitch.appendChild(btn);
    }
    topBar.appendChild(branchSwitch);
    root.appendChild(topBar);

    // Zweig D Hinweis, wenn direkt aus dem Error Vault gesprungen
    if (linkedFromRuleId) {
      const rules = (typeof getRules === 'function' ? getRules() : grammarTracker?.getRules?.()) || [];
      const ruleName = rules.find((r) => r.id === linkedFromRuleId)?.name || linkedFromRuleId;
      const linkBanner = el('div', 'gcp-vault-link-banner');
      linkBanner.appendChild(el('span', 'gc-meta-line', `Aus Error Vault geöffnet: ${ruleName}`));
      const dismissBtn = el('button', 'gc-btn-ghost', 'Ausblenden');
      dismissBtn.type = 'button';
      dismissBtn.addEventListener('click', () => {
        linkedFromRuleId = null;
        if (currentMount) render(currentMount);
      });
      linkBanner.appendChild(dismissBtn);
      root.appendChild(linkBanner);
    }

    if (activeBranch === 'tree') renderTreeBranch(root);
    else if (activeBranch === 'timeline') renderTimelineBranch(root);
    else renderDrillsBranch(root);

    mountEl.replaceChildren(root);
  }

  return {
    render,
    openForRule,
    setLanguage,
    setBranch: (branch) => {
      if (['tree', 'timeline', 'drills'].includes(branch)) {
        activeBranch = branch;
        if (currentMount) render(currentMount);
      }
    },
    getState: () => ({
      language,
      activeBranch,
      activeScenarioId,
      activeDrillSetId,
      linkedFromRuleId,
      drillStats: { ...drillStats },
    }),
  };
}

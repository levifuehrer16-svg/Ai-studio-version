import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GENERIC_GRAMMAR_PLUGIN,
  registerGrammarPlugin,
  unregisterGrammarPlugin,
  getGrammarPlugin,
  hasDedicatedGrammarPlugin,
  listGrammarPlugins,
  normalizeUnicodeLoose,
  containsGenericExpression,
} from '../languages/grammar-registry.js';
import { FRENCH_GRAMMAR_PLUGIN } from '../french-grammar.js';
import {
  hasAbiturCapabilityForLanguages,
  getNonAbiturActiveLanguages,
  selectPracticeVocabPool,
  buildLocalPracticeTask,
  evaluatePracticeResponseLocally,
} from '../abitur.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'packs', 'catalog.json'), 'utf8')).packs;

test('UPG-B1: French GrammarPlugin ist standardmäßig registriert und erkennt Modus-/Si-Fehler streng', () => {
  assert.equal(hasDedicatedGrammarPlugin('fr'), true);
  assert.equal(hasDedicatedGrammarPlugin('fr-FR'), true);
  assert.ok(listGrammarPlugins().includes('fr'));

  const frPlugin = getGrammarPlugin('fr');
  assert.equal(frPlugin.language, 'fr');
  assert.equal(frPlugin.isStrict, true);
  assert.equal(frPlugin.label, FRENCH_GRAMMAR_PLUGIN.label);

  const subjonctifTrap = frPlugin.analyzeMicroGrammar('Bien que le projet est complexe, nous avançons.', null);
  assert.equal(subjonctifTrap.hasErrors, true);
  assert.ok(subjonctifTrap.modeErrors.length >= 1);

  const siTrap = frPlugin.analyzeMicroGrammar("Si j'aurais le temps, je lirais davantage.", null);
  assert.equal(siTrap.hasErrors, true);
  assert.ok(siTrap.modeErrors.length >= 1);

  const cleanFr = frPlugin.analyzeMicroGrammar('Bien que le projet soit complexe, nous poursuivons notre travail.', null);
  assert.equal(cleanFr.modeErrors.length, 0);
});

test('UPG-B1: Generisches Unicode-Fallback-Plugin unterstützt Spanisch, Kyrillisch, Griechisch & CJK', () => {
  assert.equal(hasDedicatedGrammarPlugin('es'), false);
  const esPlugin = getGrammarPlugin('es');
  assert.equal(esPlugin, GENERIC_GRAMMAR_PLUGIN);
  assert.equal(esPlugin.isStrict, false);

  // Spanisch mit Akzenten
  assert.equal(normalizeUnicodeLoose('¡Sin embargo, útil!'), 'sin embargo util');
  assert.equal(containsGenericExpression('Es imprescindible dormir bien hoy.', 'imprescindible'), true);

  // Japanisch (CJK ohne Leerzeichen)
  assert.equal(containsGenericExpression('毎日の復習はとても大切です。', '大切'), true);
  const jaCheck = getGrammarPlugin('ja').analyzeMicroGrammar('毎日の復習はとても大切です。');
  assert.equal(jaCheck.hasErrors, false);

  // Russisch (Kyrillisch)
  assert.equal(containsGenericExpression('Контекст помогает быстро запомнить слово.', 'запомнить'), true);

  // Griechisch
  assert.equal(containsGenericExpression('Η καθημερινή επανάληψη είναι σημαντική.', 'σημαντικός'), true);
});

test('UPG-B1: registerGrammarPlugin hydriert Teil-Plugins sauber und lässt sich deregistrieren', () => {
  const registered = registerGrammarPlugin('es-ES', {
    label: 'Spanisch Test-Plugin',
    isStrict: true,
    analyzeMicroGrammar(sentence) {
      const hasPorParaError = /\bpor para\b/i.test(sentence);
      return {
        hasErrors: hasPorParaError,
        modeErrors: [],
        accordErrors: [],
        structureErrors: hasPorParaError ? ['por/para doppelt'] : [],
        grammarErrors: hasPorParaError ? ['por/para doppelt'] : [],
        registerUpgrades: [],
        triggerSatisfied: !hasPorParaError,
      };
    },
  });

  try {
    assert.equal(registered.language, 'es');
    assert.equal(hasDedicatedGrammarPlugin('es'), true);
    const fetched = getGrammarPlugin('es');
    assert.equal(fetched.analyzeMicroGrammar('Voy por para casa').hasErrors, true);
    // Fehlende Methode wird vom generischen Fallback geerbt
    assert.equal(fetched.containsExpression('El entorno es tranquilo.', 'entorno'), true);
  } finally {
    unregisterGrammarPlugin('es');
  }
  assert.equal(hasDedicatedGrammarPlugin('es'), false);
});

test('UPG-B1: anti-shelf-help.js nutzt GrammarPlugin & Locale-Resolver statt direkter fr-FR-Hardcodings', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'anti-shelf-help.js'), 'utf8');
  assert.ok(src.includes("from './languages/grammar-registry.js'"));
  assert.ok(src.includes("from './languages/registry.js'"));
  assert.equal(src.includes("from './french-grammar.js'"), false);
  assert.equal(src.includes("'fr-FR'"), false);
  assert.equal(src.includes("'en-US'"), false);
});

test('UPG-B2: Capabilities-Prüfung & Nicht-Abitur-Sprachfilter aus catalog.json', () => {
  assert.equal(hasAbiturCapabilityForLanguages(['en'], CATALOG), true);
  assert.equal(hasAbiturCapabilityForLanguages(['fr'], CATALOG), true);
  assert.equal(hasAbiturCapabilityForLanguages(['es', 'ja'], CATALOG), false);
  assert.equal(hasAbiturCapabilityForLanguages(['en', 'es'], CATALOG), true);

  assert.deepEqual(getNonAbiturActiveLanguages(['en', 'es', 'ja'], CATALOG), ['es', 'ja']);
  assert.deepEqual(getNonAbiturActiveLanguages(['en', 'fr'], CATALOG), []);
});

test('UPG-B2: selectPracticeVocabPool priorisiert eigene FSRS-Lernkarten und fällt bei Bedarf auf Starter zurück', () => {
  const ownVocab = [
    { id: 'es-1', language: 'es', word: 'aprovechar', translation: 'nutzen', level: 'A2' },
    { id: 'es-2', language: 'es', word: 'imprescindible', translation: 'unverzichtbar', level: 'B2' },
    { id: 'es-3', language: 'es', word: 'sin embargo', translation: 'jedoch', level: 'B1' },
    { id: 'en-1', language: 'en', word: 'however', translation: 'jedoch', level: 'B1' },
  ];
  const progress = {
    'es-1': { status: 'mastered', repetitions: 5, lastReviewed: '2026-12-10T10:00:00Z' },
    'es-2': { status: 'learning', repetitions: 1, lastReviewed: '2026-12-11T10:00:00Z' },
  };

  const pool = selectPracticeVocabPool(ownVocab, progress, 'es', 4);
  assert.equal(pool.length, 3);
  assert.equal(pool[0].word, 'imprescindible'); // learning zuerst
  assert.equal(pool[1].word, 'sin embargo'); // ungesehen vor mastered
  assert.equal(pool[2].word, 'aprovechar'); // mastered zuletzt
  assert.ok(pool.every((c) => c.language === 'es'));

  // Leeres eigenes Deck -> Starter-Karten für Japanisch werden bereitgestellt
  const jaPool = selectPracticeVocabPool([], {}, 'ja', 4);
  assert.ok(jaPool.length >= 3);
  assert.ok(jaPool.every((c) => c.language === 'ja' && c.isStarterFallback === true));
});

test('UPG-B2: buildLocalPracticeTask & evaluatePracticeResponseLocally decken Schreiben, Übersetzen & Mini-Dialog ab', () => {
  const jaPool = selectPracticeVocabPool([], {}, 'ja', 4);
  const writingTask = buildLocalPracticeTask({ mode: 'writing', langCode: 'ja', vocabPool: jaPool });
  assert.equal(writingTask.mode, 'writing');
  assert.equal(writingTask.langCode, 'ja');
  assert.ok(writingTask.targetWords.length >= 3);

  const transTask = buildLocalPracticeTask({ mode: 'translation', langCode: 'es', vocabPool: [] });
  assert.equal(transTask.mode, 'translation');
  assert.ok(transTask.prompts.length >= 2);

  const dialogTask = buildLocalPracticeTask({ mode: 'dialogue', langCode: 'es', vocabPool: [] });
  assert.equal(dialogTask.mode, 'dialogue');
  assert.ok(dialogTask.partnerLine.length > 0);

  // Spanisch-Bewertung mit aktiv eingesetzten Zielwörtern
  const sampleWords = dialogTask.targetWords.slice(0, 2).map((t) => t.word);
  const goodAnswer = `En mi rutina diaria, intento ${sampleWords[0]} cada oportunidad; ${sampleWords[1]} es fundamental practicar todos los días.`;
  const goodEval = evaluatePracticeResponseLocally({ task: dialogTask, userText: goodAnswer, langCode: 'es' });
  assert.ok(goodEval.usedWords.length >= 2);
  assert.ok(goodEval.np >= 10);

  // Japanisch-Bewertung (Unicode/CJK ohne Leerzeichen)
  const jaTarget = writingTask.targetWords[0].word;
  const jaEval = evaluatePracticeResponseLocally({
    task: writingTask,
    userText: `毎日の勉強はとても${jaTarget}だと思います。毎日少しずつ続けます。`,
    langCode: 'ja',
  });
  assert.ok(jaEval.usedWords.includes(jaTarget));
  assert.equal(jaEval.grammarErrors.length, 0);
});

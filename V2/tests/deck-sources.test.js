/**
 * deck-sources.test.js — Tests für Vokabeldateien-Auswahl, Lernstand-Erhalt,
 * mehrstufiges Löschen, Deck-Generierungs-Historie & Oxford-5000-Kompaktansicht.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createDeckSourceId,
  stampDeckSourceOnCards,
  resolveCardDeckSource,
  filterVocabByEnabledSources,
  buildDeckSourcesCatalog,
  removeDeckSourceFromCustomWords,
  createDeckHistoryEntry,
  appendDeckHistory,
  markDeckHistoryCommitted,
  removeDeckHistoryEntry,
} from '../importers/deck-sources.js';
import {
  isOxfordSubtopicFolder,
  partitionFolderOptionsForSelect,
} from '../folder-tree.js';

test('resolveCardDeckSource maps Oxford 5000, French, packs, and user sources cleanly', () => {
  const ox = resolveCardDeckSource({ id: 'en-1', language: 'en', word: 'abandon' });
  assert.equal(ox.sourceId, 'builtin:en-core');
  assert.equal(ox.deletable, false);
  assert.match(ox.label, /Oxford 5000/);

  const fr = resolveCardDeckSource({ id: 'fr-1', language: 'fr', word: 'bonjour' });
  assert.equal(fr.sourceId, 'builtin:fr-core');
  assert.equal(fr.deletable, false);

  const esPack = resolveCardDeckSource(
    { id: 'es-1', language: 'es', word: 'hola' },
    { getLanguageName: () => 'Spanisch' }
  );
  assert.equal(esPack.sourceId, 'pack:es-core');
  assert.equal(esPack.deletable, false);

  const stamped = stampDeckSourceOnCards(
    [{ id: 'gen-1', language: 'es', word: 'gracias', translation: 'danke', userAdded: true }],
    { sourceKind: 'generated', sourceLabel: 'KI-Deck · Spanisch A1 (Reisen)', now: 1700000000000 }
  );
  const resolvedGen = resolveCardDeckSource(stamped[0]);
  assert.equal(resolvedGen.kind, 'generated');
  assert.equal(resolvedGen.deletable, true);
  assert.equal(resolvedGen.label, 'KI-Deck · Spanisch A1 (Reisen)');
  assert.ok(resolvedGen.sourceId.startsWith('deck:generated:es:'));
});

test('pausing a vocabulary file removes it from active training while keeping FSRS progress 100% intact', () => {
  const genCards = stampDeckSourceOnCards(
    [
      { id: 'gen-es-1', language: 'es', word: 'agua', translation: 'Wasser', userAdded: true },
      { id: 'gen-es-2', language: 'es', word: 'fuego', translation: 'Feuer', userAdded: true },
    ],
    { sourceKind: 'generated', sourceLabel: 'KI-Deck · Spanisch A1', now: 1700000000000 }
  );
  const genSourceId = genCards[0].deckSourceId;

  const allVocab = [
    { id: 'ox-1', language: 'en', word: 'resilient', translation: 'widerstandsfähig' },
    ...genCards,
  ];
  const progress = {
    'ox-1': { status: 'mastered', timesSeen: 4, repetitions: 4 },
    'gen-es-1': { status: 'learning', timesSeen: 2, repetitions: 1 },
  };

  // Pause Oxford 5000
  const activeOnly = filterVocabByEnabledSources(allVocab, ['builtin:en-core']);
  assert.equal(activeOnly.length, 2);
  assert.equal(activeOnly.some((c) => c.id === 'ox-1'), false);

  // Progress object is untouched!
  assert.equal(progress['ox-1'].status, 'mastered');
  assert.equal(progress['ox-1'].repetitions, 4);

  // Catalog still lists paused Oxford 5000 with exact learned/mastered counts
  const catalog = buildDeckSourcesCatalog({
    allVocabUnfiltered: allVocab,
    progress,
    disabledDeckSources: ['builtin:en-core'],
  });
  const oxEntry = catalog.find((s) => s.sourceId === 'builtin:en-core');
  const genEntry = catalog.find((s) => s.sourceId === genSourceId);
  assert.ok(oxEntry);
  assert.equal(oxEntry.active, false);
  assert.equal(oxEntry.totalCards, 1);
  assert.equal(oxEntry.learnedCards, 1);
  assert.equal(oxEntry.masteredCards, 1);
  assert.equal(oxEntry.deletable, false);

  assert.ok(genEntry);
  assert.equal(genEntry.active, true);
  assert.equal(genEntry.totalCards, 2);
  assert.equal(genEntry.learnedCards, 1);
  assert.equal(genEntry.deletable, true);

  // Re-enabling Oxford restores it immediately
  const restored = filterVocabByEnabledSources(allVocab, []);
  assert.equal(restored.length, 3);
});

test('removeDeckSourceFromCustomWords deletes only target user deck and blocks built-in deletion', () => {
  const deckA = stampDeckSourceOnCards(
    [{ id: 'imp-1', language: 'en', word: 'ephemeral', translation: 'flüchtig', userAdded: true }],
    { sourceKind: 'imported', sourceLabel: 'Import · a.csv', now: 1700000001000 }
  );
  const deckB = stampDeckSourceOnCards(
    [{ id: 'imp-2', language: 'en', word: 'lucid', translation: 'klar', userAdded: true }],
    { sourceKind: 'imported', sourceLabel: 'Import · b.csv', now: 1700000002000 }
  );
  const customWords = [...deckA, ...deckB];

  // Built-in source cannot be deleted
  const blocked = removeDeckSourceFromCustomWords(customWords, 'builtin:en-core');
  assert.equal(blocked.removedCount, 0);
  assert.equal(blocked.nextCustomWords.length, 2);

  // Deleting deckA keeps deckB untouched
  const res = removeDeckSourceFromCustomWords(customWords, deckA[0].deckSourceId);
  assert.equal(res.removedCount, 1);
  assert.deepEqual(res.removedIds, ['imp-1']);
  assert.equal(res.nextCustomWords.length, 1);
  assert.equal(res.nextCustomWords[0].id, 'imp-2');
});

test('deck generation history persists drafts, marks committed entries, caps length, and removes safely', () => {
  const entry = createDeckHistoryEntry({
    kind: 'generated',
    title: 'KI-Deck · Französisch B2 (Umwelt)',
    language: 'fr',
    languageName: 'Französisch',
    level: 'B2',
    topic: 'Umwelt',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    cards: [
      { id: 'gen-fr-1', language: 'fr', word: 'durable', translation: 'nachhaltig', level: 'B2' },
    ],
    now: 1700000005000,
  });

  assert.equal(entry.status, 'draft');
  assert.equal(entry.cardCount, 1);
  assert.equal(entry.cards.length, 1);

  let history = appendDeckHistory([], entry, 2);
  assert.equal(history.length, 1);

  const sourceId = createDeckSourceId('generated', 'fr', 'Umwelt', 1700000006000);
  history = markDeckHistoryCommitted(history, entry.id, sourceId, 1700000006000);
  assert.equal(history[0].status, 'committed');
  assert.equal(history[0].sourceId, sourceId);
  assert.ok(history[0].committedAt);

  // Cap enforcement
  const e2 = createDeckHistoryEntry({ id: 'h2', title: 'Deck 2', cards: [{ word: 'a', translation: 'b' }] });
  const e3 = createDeckHistoryEntry({ id: 'h3', title: 'Deck 3', cards: [{ word: 'c', translation: 'd' }] });
  history = appendDeckHistory(history, e2, 2);
  history = appendDeckHistory(history, e3, 2);
  assert.equal(history.length, 2);
  assert.equal(history[0].id, 'h3');

  // Remove entry
  history = removeDeckHistoryEntry(history, 'h3');
  assert.equal(history.length, 1);
  assert.equal(history[0].id, 'h2');
});

test('Oxford 5000 subtopic partitioning keeps Oxford root and custom folders on top level', () => {
  const sampleFolders = [
    { id: 'f-root', name: 'Oxford 5000', parentId: null },
    { id: 'f-a1', name: 'A1 · Grundlagen', parentId: 'f-root' },
    { id: 'f-a1-home', name: 'Alltag & Zuhause', parentId: 'f-a1' },
    { id: 'f-b2-clauses', name: 'Klauseln', parentId: 'f-b2-contracts' },
    { id: 'f-custom-abi', name: 'Mein Abitur-Ordner', parentId: 'f-root' },
  ];

  assert.equal(isOxfordSubtopicFolder(sampleFolders[0], 'f-root'), false);
  assert.equal(isOxfordSubtopicFolder(sampleFolders[1], 'f-root'), true);
  assert.equal(isOxfordSubtopicFolder(sampleFolders[2], 'f-root'), true);
  assert.equal(isOxfordSubtopicFolder(sampleFolders[3], 'f-root'), true);
  assert.equal(isOxfordSubtopicFolder(sampleFolders[4], 'f-root'), false);

  const { primary, oxfordSubtopics } = partitionFolderOptionsForSelect(sampleFolders);
  assert.equal(primary.length, 2);
  assert.equal(primary[0].id, 'f-root');
  assert.match(primary[0].displayLabel, /Oxford 5000/);
  assert.equal(primary[1].id, 'f-custom-abi');
  assert.equal(oxfordSubtopics.length, 2); // f-a1 and f-a1-home are attached under f-root
});

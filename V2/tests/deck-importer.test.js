import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAX_IMPORT_BYTES,
  detectDelimiter,
  parseDelimitedRows,
  detectHeaderMapping,
  parseDeckImport,
  normalizeImportedLevel,
  normalizeImportedPos,
} from '../importers/deck-importer.js';
import { isDictionaryApiSupportedLang } from '../ai-router.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');

test('detectDelimiter recognizes Quizlet TSV, Excel semicolon CSV, comma CSV and dash lists', () => {
  assert.equal(detectDelimiter('resilient\twiderstandsfähig\nnuance\tFeinheit'), '\t');
  assert.equal(detectDelimiter('Wort;Übersetzung;Beispiel\nsustainable;nachhaltig;A sustainable plan.'), ';');
  assert.equal(detectDelimiter('"word","translation"\n"nuance","Feinheit, Abstufung"'), ',');
  assert.equal(detectDelimiter('well-known - bekannt\nresilient - widerstandsfähig'), 'dash');
});

test('parseDelimitedRows handles RFC-4180 quotes, escaped quotes, BOM and comments', () => {
  const csv = '\uFEFF# Kommentar\nWord,Translation,Example\n"resilient","widerstandsfähig, belastbar","She said ""stay resilient""."\n';
  const rows = parseDelimitedRows(csv, ',');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].cells, ['Word', 'Translation', 'Example']);
  assert.deepEqual(rows[1].cells, [
    'resilient',
    'widerstandsfähig, belastbar',
    'She said "stay resilient".',
  ]);
});

test('detectHeaderMapping recognizes Vocabeln CSV export header and German headers', () => {
  const vocabelnHeader = detectHeaderMapping([
    'Word',
    'Phonetic',
    'Level',
    'POS',
    'Scope',
    'Translation',
    'Example',
    'Mnemonic',
  ]);
  assert.ok(vocabelnHeader);
  assert.equal(vocabelnHeader.word, 0);
  assert.equal(vocabelnHeader.phonetic, 1);
  assert.equal(vocabelnHeader.level, 2);
  assert.equal(vocabelnHeader.pos, 3);
  assert.equal(vocabelnHeader.translation, 5);
  assert.equal(vocabelnHeader.example, 6);
  assert.equal(vocabelnHeader.mnemonic, 7);

  const germanHeader = detectHeaderMapping(['Vokabel', 'Übersetzung', 'Niveau', 'Wortart']);
  assert.ok(germanHeader);
  assert.equal(germanHeader.word, 0);
  assert.equal(germanHeader.translation, 1);
  assert.equal(germanHeader.level, 2);
  assert.equal(germanHeader.pos, 3);

  assert.equal(detectHeaderMapping(['resilient', 'widerstandsfähig']), null);
});

test('parseDeckImport imports Quizlet TSV for EN & FR with duplicate detection and folder assignment', () => {
  const raw = [
    'resilient\twiderstandsfähig\tA resilient ecosystem.',
    'nuance\tFeinheit',
    'Resilient\twiderstandsfähig (doppelt in Datei)',
    'existingWord\tschon vorhanden',
    'kaputteZeileOhneTab',
  ].join('\n');

  const res = parseDeckImport(raw, {
    language: 'en',
    defaultLevel: 'C1',
    folderId: 'folder-abi-1',
    existingVocab: [
      { id: 'v1', language: 'en', word: 'existingword', translation: 'vorhanden' },
      { id: 'v2', language: 'fr', word: 'nuance', translation: 'Nuance' },
    ],
    now: 1700000000000,
  });

  assert.equal(res.error, null);
  assert.equal(res.delimiter, '\t');
  assert.equal(res.hasHeader, false);
  assert.equal(res.newCards.length, 2);
  assert.equal(res.duplicates.length, 2);
  assert.equal(res.skippedRows.length, 1);

  assert.equal(res.newCards[0].word, 'resilient');
  assert.equal(res.newCards[0].translation, 'widerstandsfähig');
  assert.equal(res.newCards[0].example, 'A resilient ecosystem.');
  assert.equal(res.newCards[0].level, 'C1');
  assert.equal(res.newCards[0].language, 'en');
  assert.equal(res.newCards[0].folderId, 'folder-abi-1');
  assert.equal(res.newCards[0].userAdded, true);

  // Same word in FR does not collide with EN import
  assert.equal(res.newCards[1].word, 'nuance');
  assert.equal(res.newCards[1].language, 'en');

  assert.equal(res.duplicates[0].reason, 'in_file');
  assert.equal(res.duplicates[1].reason, 'existing');
});

test('parseDeckImport supports column swap, French accents, and round-trip Vocabeln CSV export', () => {
  const swapped = parseDeckImport('nachhaltig ; durable\nUmwelt ; environnement', {
    language: 'fr',
    defaultLevel: 'B2',
    swapColumns: true,
  });
  assert.equal(swapped.newCards.length, 2);
  assert.equal(swapped.newCards[0].word, 'durable');
  assert.equal(swapped.newCards[0].translation, 'nachhaltig');
  assert.equal(swapped.newCards[0].language, 'fr');

  const roundTripCsv = [
    'Word,Phonetic,Level,POS,Scope,Translation,Example,Mnemonic',
    '"perspicacious","/ˌpɜːspɪˈkeɪʃəs/","C2","adjective","Aktiv","scharfsinnig","A perspicacious remark.","perspektivisch klug"',
  ].join('\n');
  const parsed = parseDeckImport(roundTripCsv, { language: 'en' });
  assert.equal(parsed.hasHeader, true);
  assert.equal(parsed.newCards.length, 1);
  assert.equal(parsed.newCards[0].phonetic, '/ˌpɜːspɪˈkeɪʃəs/');
  assert.equal(parsed.newCards[0].level, 'C2');
  assert.equal(parsed.newCards[0].pos, 'Adjektiv');
  assert.equal(parsed.newCards[0].mnemonic, 'perspektivisch klug');
});

test('parseDeckImport rejects oversized files and normalizes level/POS helpers', () => {
  const huge = 'a\tb\n'.repeat(Math.ceil(MAX_IMPORT_BYTES / 4) + 10);
  const res = parseDeckImport(huge, { language: 'en' });
  assert.ok(res.error);
  assert.equal(res.newCards.length, 0);

  assert.equal(normalizeImportedLevel('c1', 'B1'), 'C1');
  assert.equal(normalizeImportedLevel('ungültig', 'B2'), 'B2');
  assert.equal(normalizeImportedPos('verb'), 'Verb');
  assert.equal(normalizeImportedPos('noun'), 'Nomen');
  assert.equal(normalizeImportedPos('', 'Nomen'), 'Nomen');
});

test('UPG-A1..A4 security, deploy and language hygiene invariants hold', () => {
  // UPG-A1: firebase.json ignores android, tests, archives, APKs and package manifests
  const firebaseCfg = JSON.parse(fs.readFileSync(path.join(V2_DIR, 'firebase.json'), 'utf8'));
  const ignore = firebaseCfg?.hosting?.ignore || [];
  for (const entry of ['android/**', 'tests/**', 'V2.1/**', 'V2.4/**', '*.apk', 'package.json', 'package-lock.json']) {
    assert.ok(ignore.includes(entry), `firebase.json hosting.ignore missing ${entry}`);
  }

  // UPG-A2: AndroidManifest uses networkSecurityConfig and restricts cleartext to loopback
  const manifest = fs.readFileSync(path.join(V2_DIR, 'android', 'AndroidManifest.xml'), 'utf8');
  assert.ok(!manifest.includes('usesCleartextTraffic="true"'));
  assert.ok(manifest.includes('android:networkSecurityConfig="@xml/network_security_config"'));

  const netSec = fs.readFileSync(
    path.join(V2_DIR, 'android', 'res', 'xml', 'network_security_config.xml'),
    'utf8'
  );
  assert.ok(netSec.includes('cleartextTrafficPermitted="false"'));
  assert.ok(netSec.includes('>127.0.0.1<'));
  assert.ok(netSec.includes('>localhost<'));

  // UPG-A3: build-apk.sh reads VOCABELN_KEY_PASS without hardcoded literal password
  const buildScript = fs.readFileSync(path.join(V2_DIR, 'android', 'build-apk.sh'), 'utf8');
  assert.ok(buildScript.includes('VOCABELN_KEY_PASS'));
  assert.ok(!buildScript.includes('KEY_PASS="vocabeln2026"'));

  // UPG-A4: DictionaryAPI guard strictly accepts normalized English only
  assert.equal(isDictionaryApiSupportedLang('en'), true);
  assert.equal(isDictionaryApiSupportedLang('en-GB'), true);
  assert.equal(isDictionaryApiSupportedLang('en-US'), true);
  assert.equal(isDictionaryApiSupportedLang('fr'), false);
  assert.equal(isDictionaryApiSupportedLang('fr-FR'), false);

  // UPG-A4: abitur.js uses normalizeLangCode instead of binary fr/en ternary
  const abiturSrc = fs.readFileSync(path.join(V2_DIR, 'abitur.js'), 'utf8');
  assert.ok(!abiturSrc.includes("gloss.language === 'fr' ? 'fr' : 'en'"));
  assert.ok(abiturSrc.includes('normalizeLangCode('));
});

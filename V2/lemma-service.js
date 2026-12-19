/**
 * lemma-service.js — UPG-L6: Gemeinsames Grundformen-Modul (EN & FR + generischer Fallback)
 *
 * Bündelt gebeugte Wortformen (z. B. "ran", "running", "studies", "allés", "fait")
 * deterministisch und 100 % offline unter einer gemeinsamen Grundform für
 * Wortschatz, Beispielsatz-Übersetzer, Tagespaket-Deduplizierung und Buch-Reader.
 */

import { normalizeLangCode } from './languages/registry.js';

const EN_IRREGULAR_MAP = Object.freeze({
  // Verben (Past / Past Participle / -ing / 3rd person)
  am: 'be',
  is: 'be',
  are: 'be',
  was: 'be',
  were: 'be',
  been: 'be',
  being: 'be',
  has: 'have',
  had: 'have',
  having: 'have',
  does: 'do',
  did: 'do',
  done: 'do',
  doing: 'do',
  went: 'go',
  gone: 'go',
  goes: 'go',
  going: 'go',
  ran: 'run',
  running: 'run',
  runs: 'run',
  took: 'take',
  taken: 'take',
  taking: 'take',
  made: 'make',
  making: 'make',
  came: 'come',
  coming: 'come',
  saw: 'see',
  seen: 'see',
  seeing: 'see',
  knew: 'know',
  known: 'know',
  got: 'get',
  gotten: 'get',
  getting: 'get',
  gave: 'give',
  given: 'give',
  giving: 'give',
  found: 'find',
  thought: 'think',
  told: 'tell',
  became: 'become',
  becoming: 'become',
  left: 'leave',
  leaving: 'leave',
  felt: 'feel',
  brought: 'bring',
  began: 'begin',
  begun: 'begin',
  beginning: 'begin',
  kept: 'keep',
  held: 'hold',
  wrote: 'write',
  written: 'write',
  writing: 'write',
  stood: 'stand',
  heard: 'hear',
  meant: 'mean',
  met: 'meet',
  paid: 'pay',
  sat: 'sit',
  sitting: 'sit',
  spoke: 'speak',
  spoken: 'speak',
  led: 'lead',
  understood: 'understand',
  watched: 'watch',
  followed: 'follow',
  stopped: 'stop',
  stopping: 'stop',
  created: 'create',
  creating: 'create',
  allowed: 'allow',
  spent: 'spend',
  grew: 'grow',
  grown: 'grow',
  won: 'win',
  winning: 'win',
  offered: 'offer',
  bought: 'buy',
  caught: 'catch',
  taught: 'teach',
  sought: 'seek',
  fought: 'fight',
  built: 'build',
  sent: 'send',
  fell: 'fall',
  fallen: 'fall',
  drove: 'drive',
  driven: 'drive',
  driving: 'drive',
  broke: 'break',
  broken: 'break',
  chose: 'choose',
  chosen: 'choose',
  choosing: 'choose',
  wore: 'wear',
  worn: 'wear',
  threw: 'throw',
  thrown: 'throw',
  flew: 'fly',
  flown: 'fly',
  drew: 'draw',
  drawn: 'draw',
  sang: 'sing',
  sung: 'sing',
  drank: 'drink',
  drunk: 'drink',
  swam: 'swim',
  swum: 'swim',
  swimming: 'swim',
  ate: 'eat',
  eaten: 'eat',
  forgot: 'forget',
  forgotten: 'forget',
  forgetting: 'forget',
  forgave: 'forgive',
  forgiven: 'forgive',
  rose: 'rise',
  risen: 'rise',
  rising: 'rise',
  arose: 'arise',
  arisen: 'arise',
  sold: 'sell',
  lost: 'lose',
  losing: 'lose',
  dealt: 'deal',
  lent: 'lend',
  said: 'say',
  laid: 'lay',
  lain: 'lie',
  lying: 'lie',
  dying: 'die',
  tying: 'tie',
  shook: 'shake',
  shaken: 'shake',
  stolen: 'steal',
  stole: 'steal',
  hidden: 'hide',
  hid: 'hide',
  hiding: 'hide',
  ridden: 'ride',
  rode: 'ride',
  riding: 'ride',
  proven: 'prove',
  shown: 'show',
  struck: 'strike',
  sworn: 'swear',
  swore: 'swear',
  torn: 'tear',
  tore: 'tear',
  woke: 'wake',
  woken: 'wake',
  waking: 'wake',
  frozen: 'freeze',
  froze: 'freeze',
  freezing: 'freeze',
  slept: 'sleep',
  swept: 'sweep',
  wept: 'weep',
  lit: 'light',
  hung: 'hang',
  dug: 'dig',
  digging: 'dig',
  stuck: 'stick',
  bit: 'bite',
  bitten: 'bite',
  biting: 'bite',
  blew: 'blow',
  blown: 'blow',
  // Substantive & Adjektive (unregelmäßige Plurale & Steigerungen)
  children: 'child',
  men: 'man',
  women: 'woman',
  people: 'person',
  feet: 'foot',
  teeth: 'tooth',
  mice: 'mouse',
  geese: 'goose',
  leaves: 'leaf',
  lives: 'life',
  knives: 'knife',
  wives: 'wife',
  halves: 'half',
  selves: 'self',
  thieves: 'thief',
  wolves: 'wolf',
  analyses: 'analysis',
  crises: 'crisis',
  theses: 'thesis',
  hypotheses: 'hypothesis',
  phenomena: 'phenomenon',
  criteria: 'criterion',
  media: 'medium',
  data: 'datum',
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  further: 'far',
  furthest: 'far',
  farther: 'far',
  farthest: 'far',
  elder: 'old',
  eldest: 'old',
});

const EN_SILENT_E_STEMS = new Set([
  'mak', 'tak', 'writ', 'hav', 'us', 'chang', 'hop', 'mov', 'liv', 'lov', 'giv',
  'com', 'becom', 'leav', 'driv', 'chos', 'los', 'creat', 'decid', 'provid',
  'includ', 'continu', 'believ', 'achiev', 'improv', 'reduc', 'produc', 'introduc',
  'requir', 'encourag', 'manag', 'organis', 'organiz', 'realis', 'realiz', 'recogniz',
  'recognis', 'describ', 'receiv', 'serv', 'observ', 'preserv', 'deserv', 'solv',
  'involv', 'evolv', 'argu', 'valu', 'issu', 'pursu', 'ensur', 'measur', 'featur',
  'structur', 'cultur', 'figur', 'captur', 'secur', 'prepar', 'compar', 'shar',
  'car', 'dar', 'star', 'notic', 'practic', 'advic', 'experienc', 'influenc',
  'balanc', 'advanc', 'enhanc', 'forc', 'sourc', 'replac', 'plac', 'fac', 'trac',
  'rac', 'spac', 'embrac', 'caus', 'paus', 'rais', 'prais', 'clos', 'compos',
  'expos', 'impos', 'oppos', 'propos', 'suppos', 'abus', 'accus', 'amus', 'confus',
  'excuse', 'refus', 'excus', 'defend', 'complet', 'compet', 'delet', 'relat',
  'debating', 'debat', 'stat', 'rat', 'dat', 'hat', 'lat', 'mat', 'gat', 'plat',
  'separat', 'operat', 'generat', 'demonstrat', 'illustrat', 'concentrat', 'participat',
  'communicat', 'educat', 'indicat', 'locat', 'motiv', 'motivat', 'evaluat', 'graduat',
  'celebrat', 'cooperat', 'investigat', 'negoti', 'negotiat', 'estimat', 'dominat',
  'eliminat', 'fascinat', 'hesitat', 'imitat', 'irritat', 'manipulat', 'narrat',
  'originat', 'penetrat', 'regulat', 'simulat', 'speculat', 'stimulat', 'tolerat',
  'translat', 'violat', 'assum', 'consum', 'presum', 'resum', 'nam', 'blam', 'fram',
  'sham', 'gam', 'tim', 'prim', 'crim', 'shin', 'defin', 'combin', 'declin', 'examin',
  'imagin', 'determin', 'outlin', 'undermin', 'disciplin', 'lin', 'min', 'fin',
  'explor', 'ignor', 'restor', 'stor', 'scor', 'ador', 'bor', 'snor', 'surviv',
  'arriv', 'deriv', 'depriv', 'reviv', 'thriv', 'striv', 'div', 'sav', 'wav', 'behav',
  'pave', 'rave', 'shave', 'apologiz', 'apologis', 'criticiz', 'criticis', 'emphasiz',
  'emphasis', 'summariz', 'summaris', 'analyz', 'analys', 'prioritiz', 'prioritis',
  'specializ', 'specialis', 'stabiliz', 'stabilis', 'utiliz', 'utilis',
]);

const FR_IRREGULAR_MAP = Object.freeze({
  suis: 'être',
  es: 'être',
  est: 'être',
  sommes: 'être',
  êtes: 'être',
  etes: 'être',
  sont: 'être',
  étais: 'être',
  était: 'être',
  etait: 'être',
  étions: 'être',
  étiez: 'être',
  étaient: 'être',
  été: 'être',
  ete: 'être',
  serai: 'être',
  sera: 'être',
  serons: 'être',
  seront: 'être',
  serais: 'être',
  serait: 'être',
  sois: 'être',
  soit: 'être',
  soyons: 'être',
  soyez: 'être',
  soient: 'être',
  ai: 'avoir',
  as: 'avoir',
  avons: 'avoir',
  avez: 'avoir',
  ont: 'avoir',
  avais: 'avoir',
  avait: 'avoir',
  avions: 'avoir',
  aviez: 'avoir',
  avaient: 'avoir',
  eu: 'avoir',
  eue: 'avoir',
  eus: 'avoir',
  aurai: 'avoir',
  aura: 'avoir',
  aurons: 'avoir',
  auront: 'avoir',
  aurais: 'avoir',
  aurait: 'avoir',
  aie: 'avoir',
  ait: 'avoir',
  ayons: 'avoir',
  ayez: 'avoir',
  aient: 'avoir',
  vais: 'aller',
  vas: 'aller',
  va: 'aller',
  allons: 'aller',
  allez: 'aller',
  vont: 'aller',
  allé: 'aller',
  allée: 'aller',
  allés: 'aller',
  allées: 'aller',
  irai: 'aller',
  ira: 'aller',
  irais: 'aller',
  irait: 'aller',
  aille: 'aller',
  aillent: 'aller',
  fais: 'faire',
  fait: 'faire',
  faisons: 'faire',
  faites: 'faire',
  font: 'faire',
  faisais: 'faire',
  faisait: 'faire',
  ferai: 'faire',
  fera: 'faire',
  ferais: 'faire',
  ferait: 'faire',
  fasse: 'faire',
  fassent: 'faire',
  peux: 'pouvoir',
  peut: 'pouvoir',
  pouvons: 'pouvoir',
  pouvez: 'pouvoir',
  peuvent: 'pouvoir',
  pu: 'pouvoir',
  pourrai: 'pouvoir',
  pourra: 'pouvoir',
  pourrais: 'pouvoir',
  pourrait: 'pouvoir',
  puisse: 'pouvoir',
  puissent: 'pouvoir',
  veux: 'vouloir',
  veut: 'vouloir',
  voulons: 'vouloir',
  voulez: 'vouloir',
  veulent: 'vouloir',
  voulu: 'vouloir',
  voudrais: 'vouloir',
  voudrait: 'vouloir',
  veuille: 'vouloir',
  dois: 'devoir',
  doit: 'devoir',
  devons: 'devoir',
  devez: 'devoir',
  doivent: 'devoir',
  dû: 'devoir',
  due: 'devoir',
  devrais: 'devoir',
  devrait: 'devoir',
  sais: 'savoir',
  sait: 'savoir',
  savons: 'savoir',
  savez: 'savoir',
  savent: 'savoir',
  su: 'savoir',
  sache: 'savoir',
  vois: 'voir',
  voit: 'voir',
  voyons: 'voir',
  voyez: 'voir',
  voient: 'voir',
  vu: 'voir',
  vue: 'voir',
  verrai: 'voir',
  verrait: 'voir',
  prends: 'prendre',
  prend: 'prendre',
  prenons: 'prendre',
  prenez: 'prendre',
  prennent: 'prendre',
  pris: 'prendre',
  prise: 'prendre',
  comprends: 'comprendre',
  comprend: 'comprendre',
  comprenons: 'comprendre',
  comprennent: 'comprendre',
  compris: 'comprendre',
  comprise: 'comprendre',
  apprends: 'apprendre',
  apprend: 'apprendre',
  apprenons: 'apprendre',
  apprennent: 'apprendre',
  appris: 'apprendre',
  viens: 'venir',
  vient: 'venir',
  venons: 'venir',
  venez: 'venir',
  viennent: 'venir',
  venu: 'venir',
  venue: 'venir',
  venus: 'venir',
  deviens: 'devenir',
  devient: 'devenir',
  devenu: 'devenir',
  devenue: 'devenir',
  dis: 'dire',
  dit: 'dire',
  disons: 'dire',
  dites: 'dire',
  disent: 'dire',
  écris: 'écrire',
  écrit: 'écrire',
  écrivons: 'écrire',
  écrivent: 'écrire',
  lis: 'lire',
  lit: 'lire',
  lisons: 'lire',
  lisent: 'lire',
  lu: 'lire',
  lue: 'lire',
  mets: 'mettre',
  met: 'mettre',
  mettons: 'mettre',
  mettent: 'mettre',
  mis: 'mettre',
  mise: 'mettre',
  permets: 'permettre',
  permet: 'permettre',
  permis: 'permettre',
  connais: 'connaître',
  connaît: 'connaître',
  connaissons: 'connaître',
  connaissent: 'connaître',
  connu: 'connaître',
  crois: 'croire',
  croit: 'croire',
  croyons: 'croire',
  croient: 'croire',
  cru: 'croire',
  vis: 'vivre',
  vit: 'vivre',
  vivons: 'vivre',
  vivent: 'vivre',
  vécu: 'vivre',
  meilleurs: 'meilleur',
  meilleure: 'meilleur',
  meilleures: 'meilleur',
  yeux: 'œil',
  travaux: 'travail',
  journaux: 'journal',
  animaux: 'animal',
  chevaux: 'cheval',
  hôpitaux: 'hôpital',
  nationaux: 'national',
  sociaux: 'social',
  internationaux: 'international',
});

/**
 * Bereinigt ein Wort von Artikeln, "to ", Reflexivpronomen und Satzzeichen.
 */
export function normalizeSurfaceForm(raw, lang = 'en') {
  const safeLang = normalizeLangCode(lang || 'en');
  let clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’‘`´ʼ]/g, "'")
    .replace(/^['"„“«»()[\],.;:!?—–-]+|['"„“«»()[\],.;:!?—–-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return '';

  if (safeLang === 'en') {
    clean = clean.replace(/^(to|a|an|the)\s+/, '').replace(/'s$/i, '').trim();
  } else if (safeLang === 'fr') {
    clean = clean.replace(/^(le|la|les|un|une|des|du|de la|se)\s+/, '').trim();
    if (/^(l'|s'|d'|j'|qu')/.test(clean) && clean.length > 3) {
      clean = clean.replace(/^(l'|s'|d'|j'|qu')/, '').trim();
    }
  }
  return clean;
}

function lemmatizeEnglishToken(tok) {
  if (!tok || tok.length < 2) return tok;
  if (EN_IRREGULAR_MAP[tok]) return EN_IRREGULAR_MAP[tok];
  if (tok.length <= 3) return tok;

  // -ies -> -y (studies -> study, tries -> try)
  if (tok.endsWith('ies') && tok.length > 4) {
    return `${tok.slice(0, -3)}y`;
  }
  // -ied -> -y (studied -> study, carried -> carry)
  if (tok.endsWith('ied') && tok.length > 4) {
    return `${tok.slice(0, -3)}y`;
  }
  // -ing (running -> run, making -> make, working -> work)
  if (tok.endsWith('ing') && tok.length > 5) {
    const stem = tok.slice(0, -3);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && !/[aeioulsz]$/.test(stem.slice(0, -1))) {
      return stem.slice(0, -1);
    }
    // Doubled consonants like planning -> plan, stopping -> stop, running -> run
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && /[bdfgmnprt]$/.test(stem)) {
      return stem.slice(0, -1);
    }
    if (EN_SILENT_E_STEMS.has(stem)) {
      return `${stem}e`;
    }
    return stem;
  }
  // -ed (stopped -> stop, decided -> decide, worked -> work)
  if (tok.endsWith('ed') && tok.length > 4) {
    const stem = tok.slice(0, -2);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && /[bdfgmnprt]$/.test(stem)) {
      return stem.slice(0, -1);
    }
    if (EN_SILENT_E_STEMS.has(stem)) {
      return `${stem}e`;
    }
    // e.g. loved -> love if stem ends in single consonant after vowel & not obvious -ed root
    if (tok.endsWith('ated') || tok.endsWith('ized') || tok.endsWith('ised') || tok.endsWith('uced') || tok.endsWith('ived')) {
      return `${stem}e`;
    }
    return stem;
  }
  // -es (watches -> watch, boxes -> box, classes -> class)
  if (/(ches|shes|xes|zes|sses|oes)$/.test(tok) && tok.length > 4) {
    return tok.slice(0, -2);
  }
  // -ves -> -f/-fe already handled in irregulars; generic -s plural/3rd-person
  if (tok.endsWith('s') && !tok.endsWith('ss') && !tok.endsWith('us') && !tok.endsWith('is') && tok.length > 3) {
    return tok.slice(0, -1);
  }
  return tok;
}

function lemmatizeFrenchToken(tok) {
  if (!tok || tok.length < 2) return tok;
  if (FR_IRREGULAR_MAP[tok]) return FR_IRREGULAR_MAP[tok];
  if (tok.length <= 3) return tok;

  // -aux -> -al (nationaux -> national)
  if (tok.endsWith('aux') && tok.length > 5) {
    return `${tok.slice(0, -3)}al`;
  }
  // -eaux -> -eau (tableaux -> tableau)
  if (tok.endsWith('eaux') && tok.length > 5) {
    return tok.slice(0, -1);
  }
  // Participles & imperfect/future/plural verb endings for -er verbs
  if (/(aient|ions|iez)$/.test(tok) && tok.length > 6) {
    return `${tok.replace(/(aient|ions|iez)$/, '')}er`;
  }
  if (/(ées|és|ée)$/.test(tok) && tok.length > 5) {
    return `${tok.replace(/(ées|és|ée)$/, '')}er`;
  }
  if (tok.endsWith('é') && tok.length > 4 && !/(té|dé)$/.test(tok)) {
    return `${tok.slice(0, -1)}er`;
  }
  if (tok.endsWith('ant') && tok.length > 6 && !/(ment|tant|dant|pant)$/.test(tok)) {
    return `${tok.slice(0, -3)}er`;
  }
  // Simple plural -s / -x
  if ((tok.endsWith('s') || tok.endsWith('x')) && !tok.endsWith('us') && !tok.endsWith('is') && tok.length > 4) {
    return tok.slice(0, -1);
  }
  return tok;
}

/**
 * Reduziert ein Wort (oder eine kurze Phrase) auf seine Grundform (Lemma).
 * Für Phrasen wird das erste Inhaltswort lemmatisiert, wenn es gebeugt ist.
 */
export function lemmatizeWord(rawWord, lang = 'en') {
  const safeLang = normalizeLangCode(lang || 'en');
  const norm = normalizeSurfaceForm(rawWord, safeLang);
  if (!norm) return '';

  const parts = norm.split(' ').filter(Boolean);
  if (parts.length === 1) {
    if (safeLang === 'en') return lemmatizeEnglishToken(parts[0]);
    if (safeLang === 'fr') return lemmatizeFrenchToken(parts[0]);
    return parts[0];
  }

  // Bei Mehrwort-Ausdrücken (z. B. "ran out", "looking forward") das erste Verb lemmatisieren
  const first =
    safeLang === 'en'
      ? lemmatizeEnglishToken(parts[0])
      : safeLang === 'fr'
        ? lemmatizeFrenchToken(parts[0])
        : parts[0];
  return [first, ...parts.slice(1)].join(' ');
}

export function getLemmaKey(rawWord, lang = 'en') {
  const safeLang = normalizeLangCode(lang || 'en');
  const lemma = lemmatizeWord(rawWord, safeLang);
  return lemma ? `${safeLang}:${lemma}` : '';
}

/**
 * Baut einen schnellen Lemma-Index über eine Vokabelliste (`Map<lemmaKey, vocab[]>`).
 */
export function indexVocabByLemma(vocabList = []) {
  const map = new Map();
  if (!Array.isArray(vocabList)) return map;
  for (const v of vocabList) {
    if (!v || !v.word) continue;
    const lang = normalizeLangCode(v.language || 'en');
    const key = getLemmaKey(v.word, lang);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(v);
  }
  return map;
}

/**
 * Findet eine Vokabel über exakte Form ODER gemeinsame Grundform (z. B. "ran" / "running" → "run").
 */
export function findVocabByLemma(surfaceWord, vocabListOrIndex, lang = 'en') {
  const safeLang = normalizeLangCode(lang || 'en');
  const normSurface = normalizeSurfaceForm(surfaceWord, safeLang);
  if (!normSurface) return null;
  const lemmaKey = getLemmaKey(normSurface, safeLang);
  if (!lemmaKey) return null;

  if (vocabListOrIndex instanceof Map) {
    const hits = vocabListOrIndex.get(lemmaKey);
    if (!hits || !hits.length) return null;
    return hits.find((v) => normalizeSurfaceForm(v.word, safeLang) === normSurface) || hits[0];
  }

  if (!Array.isArray(vocabListOrIndex) || !vocabListOrIndex.length) return null;

  let lemmaFallback = null;
  for (const v of vocabListOrIndex) {
    if (!v || !v.word) continue;
    const vLang = normalizeLangCode(v.language || 'en');
    if (vLang !== safeLang) continue;
    const vNorm = normalizeSurfaceForm(v.word, safeLang);
    if (vNorm === normSurface) return v;
    if (!lemmaFallback && getLemmaKey(vNorm, safeLang) === lemmaKey) {
      lemmaFallback = v;
    }
  }
  return lemmaFallback;
}

/**
 * Bündelt beliebige Wortformen (Strings oder Objekte mit `.word`) unter einer gemeinsamen Grundform.
 */
export function groupInflectedForms(items = [], lang = 'en') {
  const safeLang = normalizeLangCode(lang || 'en');
  const groups = new Map();
  for (const item of items || []) {
    const raw = typeof item === 'string' ? item : item?.word || '';
    const lemma = lemmatizeWord(raw, safeLang);
    if (!lemma) continue;
    const key = `${safeLang}:${lemma}`;
    if (!groups.has(key)) {
      groups.set(key, { lemma, language: safeLang, forms: [], items: [] });
    }
    const g = groups.get(key);
    const cleanForm = String(raw).trim();
    if (cleanForm && !g.forms.includes(cleanForm)) g.forms.push(cleanForm);
    g.items.push(item);
  }
  return [...groups.values()];
}

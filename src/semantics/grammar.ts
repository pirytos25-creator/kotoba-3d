import {
  ADJECTIVE_PATTERNS,
  COPULA_PATTERNS,
  VERB_PATTERNS,
  buildVerb,
  type Mood,
  type VerbInflection,
} from '../language/inflection.ts';
import type { Frame, Issue, Modality, NounRef, Role, SpatialWord, Token, TokenKind } from './contract.ts';
import { foldPolish } from '../lexicon/lexicon.ts';
import { wordKey, type LexIndex, type Lexeme, type Reading } from './lexical.ts';
import {
  PARTICLE_NOTES,
  SENTENCE_FINAL,
  TOPIC_PARTICLES,
  combineNumber,
  countedForm,
  counterOf,
  polishNumber,
  type Category,
} from './structural.ts';
import { splitSentences, splitWords, tokenize, type Quantity, type RawToken } from './tokenizer.ts';
import { valencyOf, type Valency } from './valency.ts';

/**
 * Gramatyka: tokeny → frazy rzeczownikowe i orzeczenia → ramy znaczeniowe. Błąd języka zgłasza tylko
 * wtedy, gdy potrafi go nazwać (zła partykuła przy znanym czasowniku, brak partykuły, brak orzeczenia);
 * wszystko, czego nie rozumie, a co wygląda poprawnie, jest „nieobsługiwaną konstrukcją”.
 */

export interface Item {
  token: Token;
  raw: RawToken;
  category: Category | 'unknown';
  lexeme: Lexeme | null;
  /** Więcej niż jedno: homonimy, między którymi nie rozstrzygnięto. */
  options: Lexeme[];
}

export interface NP {
  ref: NounRef;
  head: Item;
  items: Item[];
  particle: string | null;
  topic: string | null;
  kind: 'noun' | 'pronoun' | 'question' | 'quantity' | 'adjective';
  role: Role | null;
  quantity: Quantity | null;
  /** „kono hon”, „kore”: wskazanie rzeczy zaznaczonej. */
  pointed: boolean;
  /** Liczebnik stojący po rzeczowniku („neko ga nihiki”): z jakim licznikiem i które słowa go tworzą. */
  counted?: { counter: string | null; from: Item; to: Item };
}

export interface Pred {
  kind: 'verb' | 'adjective' | 'copula' | 'give';
  item: Item;
  tail: Item[];
  lexeme: Lexeme | null;
  patternId: string;
  tense: 'nonpast' | 'past';
  polarity: 'affirmative' | 'negative';
  aspect: 'simple' | 'progressive';
  mood: Mood;
  politeness: 'polite' | 'plain';
  potential: boolean;
  question: boolean;
  finite: boolean;
  link: Frame['link'] | null;
  complement: NP | null;
}

export interface Clause {
  frame: Frame;
  pred: Pred;
  nps: NP[];
  valency: Valency | null;
  /** Tokeny zdania, do którego należy klauzula: z nich składa się poprawione zdanie. */
  sentence: Item[];
  polish: string;
}

export interface Analysis {
  text: string;
  tokens: Token[];
  clauses: Clause[];
  issues: Issue[];
  unsupported: string | null;
  /** Zwroty i luźne słowa bez orzeczenia: „konnichiwa”, „hai”. */
  loose: Item[];
  polish: string;
}

type El = { t: 'np'; np: NP } | { t: 'pred'; pred: Pred } | { t: 'adv'; item: Item } | { t: 'loose'; item: Item };

const KIND: Readonly<Record<Category | 'unknown', TokenKind>> = {
  noun: 'noun',
  verb: 'verb',
  'i-adjective': 'adjective',
  'na-adjective': 'adjective',
  particle: 'particle',
  copula: 'copula',
  auxiliary: 'auxiliary',
  adverb: 'adverb',
  numeral: 'numeral',
  counter: 'counter',
  pronoun: 'pronoun',
  determiner: 'demonstrative',
  question: 'question',
  conjunction: 'conjunction',
  expression: 'expression',
  suffix: 'auxiliary',
  unknown: 'unknown',
};

const NOMINAL: ReadonlySet<string> = new Set([
  'noun',
  'pronoun',
  'question',
  'numeral',
  'counter',
  'na-adjective',
  'suffix',
  'unknown',
]);
const PREDICATIVE: ReadonlySet<string> = new Set(['verb', 'i-adjective', 'copula', 'auxiliary']);
const WEAK_VERB_FORMS: ReadonlySet<VerbInflection> = new Set(['stem', 'imperative', 'volitional', 'ba']);
const VERB_TAIL_START = new Set(
  'kudasai imasu imashita imasen iru ita inai miru mimasu mimashita mite hoshii tsumori koto you ka ne yo desu deshita narimasen naranai ikemasen'.split(
    ' ',
  ),
);
const TAIL_GLOSS: Readonly<Record<string, string>> = {
  imasu: '(czynność trwa)',
  imashita: '(czynność trwała)',
  imasen: '(czynność nie trwa)',
  iru: '(czynność trwa)',
  ita: '(czynność trwała)',
  inai: '(czynność nie trwa)',
  miru: '(spróbować)',
  mimasu: '(spróbować)',
  mimashita: '(spróbowałem)',
  mite: '(spróbuj)',
  hoshii: '(chcę, żeby)',
  dekimasu: 'móc, umieć',
  arimasen: 'nie',
  natta: 'stało się',
  narimashita: 'stało się',
  ni: '(część wzorca)',
  ga: '(część wzorca)',
};
const LIKING = new Set(['suki', 'kirai', 'daisuki', 'daikirai']);
const EVENTS = new Set('shiai matsuri paatii jugyou kaigi shiken tesuto konsaato jishin kaji jiko yakusoku'.split(' '));
export const SPATIAL_POLISH: Readonly<Record<SpatialWord, string>> = {
  on: 'na',
  under: 'pod',
  in: 'w środku',
  outside: 'na zewnątrz',
  front: 'przed',
  behind: 'za',
  beside: 'obok',
  near: 'w pobliżu',
  left: 'po lewej od',
  right: 'po prawej od',
  between: 'między',
};
const ROLE_LABEL: Readonly<Record<Role, string>> = {
  agent: 'kto',
  object: 'co',
  recipient: 'komu',
  destination: 'dokąd',
  origin: 'skąd',
  location: 'gdzie',
  instrument: 'czym',
  companion: 'z kim',
  limit: 'do',
  time: 'kiedy',
  topic: 'temat',
};

/** Przymiotnik, który stoi przed rzeczownikiem bez „na”: onaji hon. */
const NO_LINKER = new Set(['onaji']);
/** Określenia czasu liczone od dziś: stoją bez „ni”. */
const PATHWAYS = new Set(['michi', 'hodou', 'rouka']);
const RELATIVE_TIME = new Set(
  (
    'ashita kinou kyou asatte ototoi ima mainichi maiasa maiban maishuu kesa konban yuube senshuu konshuu raishuu ' +
    'sengetsu kongetsu raigetsu kyonen kotoshi rainen saikin senshu konshu raishu'
  ).split(' '),
);

export const isExistence = (lexeme: Lexeme | null): 'aru' | 'iru' | null =>
  lexeme?.base === 'aru' && lexeme.group === 'G1'
    ? 'aru'
    : lexeme?.base === 'iru' && lexeme.group === 'G2'
      ? 'iru'
      : null;

export const npLexemes = (np: NP): Lexeme[] => np.head.options;
const flag = (np: NP, test: (l: Lexeme) => boolean): boolean => np.head.options.some(test);
export const npAnimate = (np: NP): boolean | null => {
  if (flag(np, (l) => l.animate === true || l.word?.person !== undefined)) return true;
  return np.head.options.length > 0 && np.head.options.every((l) => l.animate === false) ? false : null;
};
const npTime = (np: NP): boolean =>
  np.quantity ? counterOf(np.quantity.counter ?? '')?.counts === 'time' : flag(np, (l) => l.time);
const npPlace = (np: NP): boolean => np.ref.spatial !== null || flag(np, (l) => l.place);
export const npText = (np: NP): string => np.items.map((i) => i.raw.text).join(' ');

/** Ustala hasło tokenu; kilka możliwości zostawia jako nierozstrzygnięte homonimy. */
export function settle(item: Item, options: Lexeme[]): void {
  const first = options[0] ?? null;
  item.lexeme = first;
  item.options = options;
  const token = item.token;
  token.sense = first?.sense?.id ?? null;
  token.graded = first?.sense != null;
  token.polish =
    options.length > 1 ? [...new Set(options.map((o) => o.polish))].join(' / ') : (first?.polish ?? token.polish);
  if (first?.word?.note) token.note = first.word.note;
  const others = options.slice(1).flatMap((o) => (o.sense ? [o.sense.id] : []));
  if (others.length) token.homonyms = others;
  else delete token.homonyms;
}

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function analyze(text: string, index: LexIndex, inactive: LexIndex | null = null): Analysis {
  const A: Analysis = { text, tokens: [], clauses: [], issues: [], unsupported: null, loose: [], polish: '' };
  const words = splitWords(text);
  if (!words.length) {
    A.issues.push({
      kind: 'missing',
      start: 0,
      end: text.length,
      message: 'Nie widzę tu zdania. Napisz je w romaji, na przykład: mado wo akete kudasai.',
      suggestion: null,
    });
    return A;
  }
  const structural: Issue[] = [];
  const parts: string[] = [];
  for (const sentence of splitSentences(words)) scan(A, tokenize(sentence, index), index, inactive, structural, parts);
  // Przy nieznanym słowie nie da się ufać budowie zdania: zostaje sam błąd słowa, bez domysłów o partykułach.
  const lexical = A.issues.some((i) => i.kind === 'unknown-word' || i.kind === 'spelling' || i.kind === 'other-volume');
  if (!A.unsupported && !lexical) A.issues.push(...structural);
  A.issues.sort((a, b) => a.start - b.start);
  A.polish = cap(parts.filter(Boolean).join(', '));
  return A;
}

/** „Yo” przed „ji” i „nin” to cztery, nie partykuła: „yo ji” pisane osobno znaczy to samo co „yoji”. */
const shortFour = (raw: RawToken, next: RawToken | undefined): RawToken =>
  raw.text === 'yo' && !raw.after && (next?.text === 'ji' || next?.text === 'nin')
    ? { ...raw, readings: [], quantity: { value: 4, counter: null } }
    : raw;

/** Godziny, które mają własne brzmienie: nie „yon ji” ani „kyuu ji”. */
const HOUR_FORMS: Readonly<Record<string, string>> = { yon: 'yo ji', shi: 'yo ji', kyuu: 'ku ji' };

function scan(
  A: Analysis,
  written: RawToken[],
  index: LexIndex,
  inactive: LexIndex | null,
  structural: Issue[],
  parts: string[],
): void {
  const raws = written.map((raw, i) => shortFour(raw, written[i + 1]));
  const items: Item[] = [];
  const els: El[] = [];
  const unsupported = (reason: string) => void (A.unsupported ??= reason);
  const question = raws.at(-1)?.after === '?';

  const push = (raw: RawToken, category: Category | 'unknown', options: Lexeme[]): Item => {
    const token: Token = {
      text: raw.text,
      start: raw.start,
      end: raw.end,
      kind: KIND[category],
      sense: null,
      graded: false,
      polish: '',
      role: null,
      dictionary: null,
      form: null,
      note: null,
    };
    const item: Item = { token, raw, category, lexeme: null, options: [] };
    settle(item, options);
    if (category === 'particle' && item.lexeme) token.note = PARTICLE_NOTES[item.lexeme.base] ?? token.note;
    A.tokens.push(token);
    items.push(item);
    return item;
  };

  if (raws.length === 1 && raws[0]!.phrase) {
    const raw = raws[0]!;
    const item = push(raw, 'expression', distinct(raw.readings));
    item.token.polish = item.lexeme?.sense?.polish ?? item.token.polish;
    A.loose.push(item);
    parts.push(item.token.polish.replace(/^./, (c) => c.toLowerCase()));
    return;
  }

  const has = (raw: RawToken | undefined, test: (r: Reading) => boolean): boolean =>
    raw !== undefined && raw.readings.some(test);
  const isParticle = (raw: RawToken | undefined, ...names: string[]): boolean =>
    has(raw, (r) => r.lexeme.category === 'particle' && (names.length === 0 || names.includes(r.lexeme.base)));
  const startsNominal = (raw: RawToken | undefined): boolean =>
    raw !== undefined &&
    (raw.readings.length === 0
      ? raw.quantity !== null || raw.respell.length > 0
      : has(
          raw,
          (r) =>
            !r.verb &&
            (NOMINAL.has(r.lexeme.category) || r.lexeme.category === 'determiner' || r.adjective === 'plain'),
        ) &&
        !isParticle(raw) &&
        !has(raw, (r) => r.lexeme.category === 'copula'));
  const numeralLike = (raw: RawToken | undefined): boolean =>
    raw !== undefined &&
    (has(raw, (r) => r.lexeme.category === 'numeral') || (raw.readings.length === 0 && raw.quantity !== null));
  const pureCounter = (raw: RawToken | undefined): boolean =>
    raw !== undefined && counterOf(raw.text) !== null && raw.readings.every((r) => r.lexeme.category === 'counter');

  /** Ile tokenów po pozycji `from` składa się na stały ogon formy; null, gdy ogon nie pasuje. */
  const matchTail = (tail: string, from: number): number | null => {
    if (!tail) return 0;
    const want = tail.split(' ');
    let k = 0;
    let j = from;
    while (k < want.length) {
      const raw = raws[j];
      if (!raw) return null;
      for (const word of raw.words) {
        if (wordKey(word) !== wordKey(want[k] ?? '-')) return null;
        k++;
      }
      j++;
    }
    return j - from;
  };

  const tailItem = (raw: RawToken): Item => {
    const lexemes = distinct(
      raw.readings.filter((r) => !r.verb && ['particle', 'copula', 'auxiliary'].includes(r.lexeme.category)),
    );
    const adjective = raw.text === 'ii' ? distinct(raw.readings.filter((r) => r.adjective === 'plain')) : [];
    const structuralWord = index.structural(raw.text);
    const chosen = lexemes.length
      ? lexemes.slice(0, 1)
      : adjective.length
        ? adjective.slice(0, 1)
        : structuralWord
          ? [structuralWord]
          : [];
    const category = chosen[0]?.category ?? 'auxiliary';
    const item = push(raw, category === 'verb' || category === 'noun' ? 'auxiliary' : category, chosen);
    if (!chosen.length) item.token.polish = TAIL_GLOSS[raw.text] ?? '(część formy)';
    item.token.role = 'predicate';
    return item;
  };

  const lastEl = (): El | undefined => els.at(-1);
  let attributes: Item[] = [];
  let determiner: Item | null = null;
  let count: { quantity: Quantity; items: Item[] } | null = null;

  const newNP = (head: Item, kind: NP['kind']): NP => ({
    ref: {
      sense: head.token.sense,
      surface: head.raw.text,
      entities: [],
      rooms: [],
      count: null,
      attributes: [],
      possessor: null,
      spatial: null,
    },
    head,
    items: [head],
    particle: null,
    topic: null,
    kind,
    role: null,
    quantity: null,
    pointed: false,
  });

  const pattern = (
    item: Item,
    lexeme: Lexeme | null,
    more: Partial<Pred> & Pick<Pred, 'kind' | 'patternId' | 'tense' | 'polarity' | 'politeness'>,
  ): Pred => ({
    item,
    tail: [],
    lexeme,
    aspect: 'simple',
    mood: 'plain',
    potential: false,
    question: false,
    finite: true,
    link: null,
    complement: null,
    ...more,
  });

  const takeComplement = (): NP | null => {
    const last = lastEl();
    if (last?.t !== 'np' || last.np.particle || last.np.topic) return null;
    els.pop();
    return last.np;
  };

  const verbPredicate = (i: number, raw: RawToken, readings: readonly Reading[], broken: boolean): number => {
    let best: { reading: Reading; p: (typeof VERB_PATTERNS)[number]; used: number } | null = null;
    for (const reading of readings) {
      if (!reading.verb) continue;
      for (const p of VERB_PATTERNS) {
        if (p.base !== reading.verb.inflection) continue;
        const used = matchTail(p.tail, i + 1);
        if (used === null) continue;
        if (!best || used > best.used) best = { reading, p, used };
      }
    }
    if (!best) {
      const item = push(raw, 'verb', distinct(readings));
      unsupported(`forma czasownika „${raw.text}”`);
      els.push({ t: 'loose', item });
      return 1;
    }
    const { p, used } = best;
    const chosen = best.reading.verb!;
    const options = distinct(
      readings.filter((r) => r.verb?.inflection === chosen.inflection && r.verb.potential === chosen.potential),
    );
    const item = push(raw, 'verb', options);
    item.token.role = 'predicate';
    item.token.dictionary = item.lexeme?.base ?? null;
    item.token.form = broken
      ? `błędnie zbudowana forma: ${p.label}`
      : chosen.potential
        ? `forma potencjalna „móc”: ${p.label}`
        : p.label;
    const pred = pattern(item, item.lexeme, {
      kind: 'verb',
      patternId: p.id,
      tense: p.tense,
      polarity: p.polarity,
      aspect: p.aspect,
      mood: p.mood,
      politeness: p.politeness,
      potential: chosen.potential,
      question: p.question === true,
      finite: !['sequence', 'simultaneous', 'connective', 'other'].includes(p.mood),
    });
    for (let j = i + 1; j <= i + used; j++) pred.tail.push(tailItem(raws[j]!));
    if (p.mood === 'other') unsupported(`${p.label}`);
    if (p.mood === 'sequence') pred.link = 'then';
    if (p.mood === 'simultaneous') pred.link = 'while';
    els.push({ t: 'pred', pred });
    return 1 + used;
  };

  for (let i = 0; i < raws.length;) {
    const raw = raws[i]!;
    const next = raws[i + 1];
    const prev = items.at(-1) ?? null;
    const last = lastEl();

    // ── słowa, których indeks nie zna ──
    const counterHere = prev?.category === 'numeral' && counterOf(raw.text) !== null;
    if (!raw.readings.length && !raw.quantity && !counterHere) {
      const wrong = raw.wrong;
      if (wrong.length) {
        const lexemes = [...new Set(wrong.map((w) => w.lexeme))];
        const sure = lexemes.length === 1 ? wrong[0]! : null;
        A.issues.push({
          kind: 'conjugation',
          start: raw.start,
          end: raw.end,
          message: sure
            ? `Forma «${raw.text}» jest zbudowana błędnie: ${sure.mistake.reason}. Poprawnie: ${sure.mistake.correct}.`
            : `Forma «${raw.text}» jest zbudowana błędnie. Możliwe czasowniki: ${lexemes.map((l) => l.base).join(', ')}.`,
          suggestion: sure ? sure.mistake.correct : null,
        });
        const readings: Reading[] = wrong.map((w) => ({
          lexeme: w.lexeme,
          verb: { inflection: w.mistake.inflection, potential: false },
          adjective: null,
          variant: false,
        }));
        i += verbPredicate(i, raw, sure ? readings.slice(0, 1) : readings, true);
        continue;
      }
      if (raw.name) {
        // Słowo wielką literą w środku zdania to imię albo nazwa miejsca: nie hasło i nie błąd.
        const name = push(raw, 'noun', []);
        name.token.polish = '(nazwa własna)';
        els.push({ t: 'np', np: newNP(name, 'noun') });
        i++;
        continue;
      }
      const item = push(raw, 'unknown', []);
      const suggestion = raw.respell.length === 1 ? raw.respell[0]! : null;
      if (raw.respell.length)
        A.issues.push({
          kind: 'spelling',
          start: raw.start,
          end: raw.end,
          message: `Nie znam słowa «${raw.text}». Bardzo podobnie pisze się «${raw.respell.join('», «')}»: sprawdź długą samogłoskę albo podwójną spółgłoskę.`,
          suggestion,
        });
      else if (inactive?.known(raw.words))
        A.issues.push({
          kind: 'other-volume',
          start: raw.start,
          end: raw.end,
          message: `Słowo «${raw.text}» należy do tomu, który nie jest teraz włączony.`,
          suggestion: null,
        });
      else
        A.issues.push({
          kind: 'unknown-word',
          start: raw.start,
          end: raw.end,
          message: `Nie znam słowa «${raw.text}». Nie ma go w aktywnym słowniku: sprawdź pisownię albo użyj innego słowa.`,
          suggestion: null,
        });
      els.push({ t: 'np', np: newNP(item, 'noun') });
      i++;
      continue;
    }

    // ── wybór odczytania według pozycji ──
    // „Hai, sou desu”: słowo odpowiedzi na początku zdania, a nie rzeczownik o tym samym brzmieniu (płuca).
    const reply = i === 0 && raws.length > 1 && !isParticle(next) && /^(hai|iie|ee)$/.test(raw.text);
    const replies = reply ? raw.readings.filter((r) => r.lexeme.category === 'expression') : [];
    // „Atama ga itai desu”: boli, a nie „chcę być”; to drugie wymaga miejsca z „ni”.
    const aches =
      raw.text === 'itai' &&
      raw.readings.some((r) => r.adjective === 'plain') &&
      (i === 0 || isParticle(raws[i - 1], 'ga', 'wa', 'mo'));
    const rs = replies.length ? replies : aches ? raw.readings.filter((r) => r.adjective === 'plain') : raw.readings;
    const particles = rs.filter((r) => r.lexeme.category === 'particle');
    const numerals = rs.filter((r) => r.lexeme.category === 'numeral');
    const strong = rs.filter((r) => r.verb && !WEAK_VERB_FORMS.has(r.verb.inflection));
    const nonVerb = rs.filter((r) => !r.verb && r.lexeme.category !== 'expression' && r.lexeme.category !== 'particle');
    // „shukudai no tetsudai wo”: temat czasownika przed partykułą jest rzeczownikiem od tego czasownika.
    const stem =
      !strong.length && !nonVerb.length && !particles.length && isParticle(next)
        ? rs.find((r) => r.verb?.inflection === 'stem' && !r.verb.potential)
        : undefined;
    const stemNoun: Reading[] = stem
      ? [
          {
            lexeme: {
              ...stem.lexeme,
              key: `${stem.lexeme.key}:stem`,
              category: 'noun',
              group: null,
              derived: true,
              base: raw.text,
              polish: `${stem.lexeme.polish} (rzeczownik)`,
            },
            verb: null,
            adjective: null,
            variant: false,
          },
        ]
      : [];
    const verbs = stem
      ? []
      : strong.length
        ? strong
        : nonVerb.length || particles.length
          ? []
          : rs.filter((r) => r.verb);
    const adjectives = rs.filter((r) => r.adjective !== null);
    const nominal = stem ? stemNoun : nonVerb.filter((r) => !r.adjective && NOMINAL.has(r.lexeme.category));
    const closed = nonVerb.filter((r) => !r.adjective && !NOMINAL.has(r.lexeme.category));
    const expressions = rs.filter((r) => r.lexeme.category === 'expression');

    const numeralHere = numerals.length > 0 && (pureCounter(next) || numeralLike(next) || prev?.category === 'numeral');
    if (particles.length && prev && !determiner) {
      const base = particles[0]!.lexeme.base;
      const afterWord =
        (NOMINAL.has(prev.category) && !(numeralHere && pureCounter(next))) ||
        PREDICATIVE.has(prev.category) ||
        prev.category === 'adverb';
      const afterParticle =
        prev.category === 'particle' &&
        prev.lexeme?.base !== 'no' &&
        prev.lexeme?.base !== 'na' &&
        (TOPIC_PARTICLES.has(base) || SENTENCE_FINAL.has(base));
      const conjunction = closed.find((r) => r.lexeme.category === 'conjunction');
      if ((afterWord || afterParticle) && !(conjunction && last?.t === 'pred')) {
        const item = push(raw, 'particle', distinct(particles).slice(0, 1));
        i++;
        if (SENTENCE_FINAL.has(base)) {
          if (last?.t === 'pred') {
            last.pred.question ||= base === 'ka';
            item.token.role = 'predicate';
          } else if (base === 'ka' && i < raws.length) unsupported('partykuła „ka” w środku zdania');
          continue;
        }
        if (last?.t === 'pred') {
          const pred = last.pred;
          if (base === 'kara' && pred.finite) pred.link = 'because';
          else if (base === 'ga' && pred.finite) pred.link = 'but';
          else if (
            base === 'no' &&
            pred.finite &&
            (i >= raws.length || has(raws[i], (r) => r.lexeme.category === 'copula'))
          ) {
            // „…no?”, „…no desu”: wyjaśnienie albo potoczne pytanie; nie zmienia znaczenia ramy.
            if (i < raws.length) {
              const copula = tailItem(raws[i]!);
              copula.token.role = 'predicate';
              i++;
            }
          } else
            unsupported(base === 'to' ? 'cytat albo warunek z partykułą „to”' : `partykuła „${base}” po orzeczeniu`);
          continue;
        }
        if (last?.t === 'np') {
          const np = last.np;
          np.items.push(item);
          if (TOPIC_PARTICLES.has(base)) np.topic = base;
          else if (base === 'ya') unsupported('wyliczanie z partykułą „ya”');
          else if (base === 'dake' || base === 'na') void 0;
          else if (np.particle) unsupported('dwie partykuły przypadka przy jednym słowie');
          else np.particle = base;
          continue;
        }
        if (last?.t !== 'adv') unsupported('partykuła bez rzeczownika');
        continue;
      }
    }

    // ── licznik po liczebniku, liczebnik ──
    const counted = (r: RawToken | undefined): boolean =>
      !!r?.quantity?.counter &&
      r.readings.length > 0 &&
      r.readings.every((x) => x.lexeme.category === 'counter' || x.lexeme.category === 'numeral');
    // „Juugofun” i „sanjuppun” to w Tomie II kwadrans i pół godziny; zaraz po godzinie są minutami zegara.
    const before = raws[i - 1];
    const clockMinutes =
      raw.quantity?.counter === 'fun' && (before?.quantity?.counter === 'ji' || before?.text === 'ji') && !before.after;
    const quantityWord =
      raw.quantity !== null &&
      (rs.length === 0 ||
        clockMinutes ||
        counted(raw) ||
        (rs.every((r) => !r.verb && (r.lexeme.category === 'na-adjective' || r.lexeme.category === 'adverb')) &&
          next?.text !== 'na' &&
          !has(next, (r) => r.lexeme.category === 'copula')));
    if (
      numeralHere ||
      quantityWord ||
      (numerals.length && !nominal.some((r) => r.lexeme.category !== 'numeral') && !verbs.length)
    ) {
      const parts: Item[] = [];
      const values: number[] = [];
      let extra = 0;
      let fixedCounter: string | null = null;
      let j = i;
      for (; j < raws.length; j++) {
        const r = raws[j]!;
        const lexeme =
          j === i && quantityWord ? undefined : r.readings.find((x) => x.lexeme.category === 'numeral')?.lexeme;
        const word = j === i ? (quantityWord ? r.quantity : null) : r.readings.length === 0 ? r.quantity : null;
        if (!lexeme && !word) break;
        const item = push(r, 'numeral', lexeme ? [lexeme] : counted(r) ? distinct(r.readings) : []);
        // Liczebniki Tomu II („juuichi”) są hasłami słownika; ich wartość niesie sam zapis.
        if (lexeme) values.push(lexeme.word?.value ?? r.quantity?.value ?? 0);
        else if (word) {
          item.token.polish = polishNumber(word.value);
          extra += word.value;
          fixedCounter = word.counter;
          if (word.proper)
            A.issues.push({
              kind: 'spelling',
              start: r.start,
              end: r.end,
              message: `Liczebnik zrasta się tu z licznikiem inaczej: nie «${r.text}», tylko «${word.proper}».`,
              suggestion: word.proper,
            });
        }
        parts.push(item);
        if (fixedCounter) {
          j++;
          break;
        }
      }
      // „nijuu go”: słowo złożone (20) i liczebnik (5) sumują się; „ni juu go” składa się z części.
      let quantity: Quantity = { value: combineNumber(values) + extra, counter: fixedCounter };
      const counterRaw = raws[j];
      const counter = !quantity.counter && counterRaw ? counterOf(counterRaw.text) : null;
      if (counter && counterRaw) {
        const lexeme = counterRaw.readings.map((r) => r.lexeme).find((l) => l.category === 'counter' || l.time);
        const item = push(counterRaw, 'counter', lexeme ? [lexeme] : []);
        if (!lexeme) item.token.polish = counter.polish;
        const proper = counter.forms[0] === 'ji' ? HOUR_FORMS[parts.at(-1)!.raw.text] : undefined;
        if (proper)
          A.issues.push({
            kind: 'spelling',
            start: parts.at(-1)!.raw.start,
            end: counterRaw.end,
            message: `Ta godzina ma własne brzmienie: nie «${parts.at(-1)!.raw.text} ji», tylko «${proper}».`,
            suggestion: proper,
          });
        quantity = { value: quantity.value, counter: counter.forms[0] ?? null };
        parts.push(item);
        j++;
      }
      i = j;
      const kindOf = counterOf(quantity.counter ?? '')?.counts ?? 'other';
      const linking = isParticle(raws[i], 'no') && startsNominal(raws[i + 1]);
      if (linking) {
        parts.push(
          push(raws[i]!, 'particle', distinct(raws[i]!.readings.filter((r) => r.lexeme.category === 'particle'))),
        );
        i++;
        count = { quantity, items: parts };
      } else if (
        kindOf !== 'time' &&
        kindOf !== 'age' &&
        last?.t === 'np' &&
        last.np.kind !== 'quantity' &&
        (last.np.particle || last.np.topic) &&
        last.np.particle !== 'no' &&
        !has(raws[i], (r) => r.lexeme.category === 'copula')
      ) {
        last.np.ref.count = quantity.value;
        last.np.counted = { counter: quantity.counter, from: parts[0]!, to: parts.at(-1)! };
        for (const part of parts) part.token.role = null;
        last.np.items.push(...parts);
      } else {
        const np = newNP(parts[0]!, 'quantity');
        np.items = parts;
        np.quantity = quantity;
        np.ref.surface = parts.map((p) => p.raw.text).join(' ');
        np.ref.count = quantity.value;
        els.push({ t: 'np', np });
      }
      continue;
    }

    // ── czasownik ──
    const verbContext =
      next === undefined ||
      raw.after !== '' ||
      VERB_TAIL_START.has(next.text) ||
      (isParticle(next, 'mo') && raws[i + 2]?.text === 'ii') ||
      (isParticle(next, 'wa') && /^ike/.test(raws[i + 2]?.text ?? '')) ||
      (!isParticle(next) && !has(next, (r) => r.lexeme.category === 'copula'));
    const asVerb =
      verbs.length > 0 &&
      (nonVerb.length === 0 ||
        (verbContext && !determiner && !(prev?.category === 'particle' && prev.lexeme?.base === 'no')));
    if (asVerb && !closed.some((r) => r.lexeme.category === 'copula')) {
      if (
        last?.t === 'pred' &&
        last.pred.finite &&
        last.pred.politeness === 'plain' &&
        !last.pred.link &&
        prev?.raw.after === '' &&
        prev.category !== 'particle'
      ) {
        // Dwa orzeczenia potoczne pod rząd bez łącznika: pierwsze określa coś dalej albo jest zdaniem podrzędnym.
        unsupported('zdanie złożone bez łącznika');
      }
      i += verbPredicate(i, raw, verbs, false);
      continue;
    }

    // ── kopuła i słowa prośby ──
    const copula = closed.find((r) => r.lexeme.category === 'copula');
    if (copula) {
      let best: { p: (typeof COPULA_PATTERNS)[number]; used: number } | null = null;
      for (const p of COPULA_PATTERNS) {
        const used = matchTail(p.words, i);
        if (used !== null && (!best || used > best.used)) best = { p, used };
      }
      if (!best) {
        els.push({ t: 'loose', item: push(raw, 'conjunction', [copula.lexeme]) });
        i++;
        continue;
      }
      const complement = takeComplement();
      const head = tailItem(raw);
      head.token.form = best.p.label;
      const pred = pattern(head, null, {
        kind: 'copula',
        patternId: best.p.id,
        tense: best.p.tense,
        polarity: best.p.polarity,
        politeness: best.p.politeness,
        complement,
      });
      for (let j = i + 1; j < i + best.used; j++) pred.tail.push(tailItem(raws[j]!));
      if (!complement) unsupported(last?.t === 'pred' ? 'kopuła po orzeczeniu' : 'kopuła bez orzecznika');
      els.push({ t: 'pred', pred });
      i += best.used;
      continue;
    }
    const auxiliary = closed.find((r) => r.lexeme.category === 'auxiliary');
    if (auxiliary && (raw.text === 'kudasai' || raw.text === 'onegaishimasu')) {
      const verb = last?.t === 'pred' && last.pred.kind === 'verb' ? last.pred : null;
      if (raw.text === 'kudasai' && verb?.lexeme?.group && (verb.tail.at(-1) ?? verb.item).raw.after === '') {
        // „akeru kudasai”, „akemasu kudasai”: prośba o czynność wymaga formy -te.
        const correct = buildVerb(verb.lexeme.base, verb.lexeme.group, 'teKudasai');
        A.issues.push({
          kind: 'conjugation',
          start: verb.item.raw.start,
          end: raw.end,
          message: `Prośbę o czynność buduje się od formy -te, a «${verb.item.raw.text}» to inna forma. Poprawnie: ${correct}.`,
          suggestion: correct,
        });
      }
      const item = push(raw, 'auxiliary', [auxiliary.lexeme]);
      item.token.role = 'predicate';
      item.token.form = 'prośba o rzecz';
      els.push({
        t: 'pred',
        pred: pattern(item, auxiliary.lexeme, {
          kind: 'give',
          patternId: 'give',
          tense: 'nonpast',
          polarity: 'affirmative',
          politeness: 'polite',
          mood: 'request',
        }),
      });
      i++;
      continue;
    }

    // ── przymiotnik-i ──
    const afterNo = prev?.category === 'particle' && prev.lexeme?.base === 'no';
    if (adjectives.length && !(nominal.length && (isParticle(next, 'na') || afterNo))) {
      const reading = adjectives[0]!;
      const options = distinct(adjectives.filter((r) => r.adjective === reading.adjective));
      const item = push(raw, 'i-adjective', options);
      item.token.dictionary = item.lexeme?.base ?? null;
      i++;
      if (reading.adjective === 'plain' && raw.after === '' && startsNominal(next)) {
        item.token.form = 'przymiotnik-i przed rzeczownikiem';
        attributes.push(item);
        continue;
      }
      let best: { p: (typeof ADJECTIVE_PATTERNS)[number]; used: number } | null = null;
      for (const p of ADJECTIVE_PATTERNS) {
        if (p.type !== 'i' || p.use !== 'predicate' || p.base !== reading.adjective) continue;
        const used = matchTail(p.tail, i);
        if (used !== null && (!best || used > best.used)) best = { p, used };
      }
      if (best) {
        item.token.role = 'predicate';
        item.token.form = best.p.label;
        const pred = pattern(item, item.lexeme, {
          kind: 'adjective',
          patternId: best.p.id,
          tense: best.p.tense,
          polarity: best.p.polarity,
          politeness: best.p.politeness,
        });
        for (let j = i; j < i + best.used; j++) pred.tail.push(tailItem(raws[j]!));
        els.push({ t: 'pred', pred });
        i += best.used;
      } else if (reading.adjective === 'adverb') {
        item.token.form = 'przymiotnik-i jako przysłówek (-ku)';
        els.push({ t: 'adv', item });
      } else {
        item.token.role = 'predicate';
        item.token.form = 'przymiotnik-i w formie łączącej (-kute)';
        els.push({
          t: 'pred',
          pred: pattern(item, item.lexeme, {
            kind: 'adjective',
            patternId: 'te',
            tense: 'nonpast',
            polarity: 'affirmative',
            politeness: 'plain',
            finite: false,
            link: 'and',
          }),
        });
      }
      continue;
    }

    // ── słowa zamknięte: określniki, przysłówki, spójniki ──
    const closedWord = closed[0];
    if (closedWord && !(nominal.length && (isParticle(next) || has(next, (r) => r.lexeme.category === 'copula')))) {
      const category = closedWord.lexeme.category;
      const item = push(raw, category, [closedWord.lexeme]);
      i++;
      if (category === 'determiner') determiner = item;
      else if (category === 'adverb') {
        // „sakusaku desu”: przysłówek przed kopułą jest orzecznikiem.
        if (has(raws[i], (r) => r.lexeme.category === 'copula')) els.push({ t: 'np', np: newNP(item, 'adjective') });
        else els.push({ t: 'adv', item });
      } else if (category === 'conjunction') {
        if (last?.t === 'pred' && last.pred.finite)
          last.pred.link = /^(kara|node|dakara)$/.test(raw.text) ? 'because' : 'but';
        else if (raw.text === 'nara' || raw.text === 'tara') unsupported('zdanie warunkowe');
        else els.push({ t: 'loose', item });
      } else {
        if (raw.text === 'deshou' || raw.text === 'darou') unsupported('przypuszczenie z „deshou”');
        els.push({ t: 'loose', item });
      }
      continue;
    }

    // ── rzeczowniki, zaimki, słowa pytające, przymiotniki-na ──
    if (nominal.length) {
      const afterNoun = prev !== null && NOMINAL.has(prev.category) && prev.category !== 'numeral';
      const suffix = nominal.find((r) => r.lexeme.category === 'suffix');
      if (suffix && afterNoun && last?.t === 'np' && !last.np.particle) {
        last.np.items.push(push(raw, 'suffix', [suffix.lexeme]));
        i++;
        continue;
      }
      let pool = nominal.filter((r) => r.lexeme.category !== 'suffix' && r.lexeme.category !== 'numeral');
      if (!pool.length) pool = nominal;
      const proper = pool.filter((r) => !r.lexeme.derived);
      if (proper.length) pool = proper;
      // „ima ni” to salon, samo „ima” to „teraz”: określenie czasu stoi bez partykuły miejsca.
      const placeParticle = isParticle(next, 'ni', 'de', 'e', 'kara', 'made');
      const bare = !isParticle(next) && !has(next, (r) => r.lexeme.category === 'copula');
      const timed = placeParticle || bare ? pool.filter((r) => r.lexeme.time === !placeParticle) : [];
      if (timed.length && timed.length < pool.length) pool = timed;
      const category = pool[0]!.lexeme.category;
      const options = distinct(pool.filter((r) => r.lexeme.category === category));
      const item = push(raw, category, options);
      i++;
      const word = item.lexeme?.word;
      if (word?.deixis && category === 'pronoun') item.token.kind = 'demonstrative';

      if (category === 'na-adjective') {
        const linker = item.lexeme?.linker ?? 'na';
        if (
          raws[i] &&
          (raws[i]!.text === 'na' || (linker === 'no' && raws[i]!.text === 'no')) &&
          startsNominal(raws[i + 1])
        ) {
          const link = push(
            raws[i]!,
            'particle',
            distinct(raws[i]!.readings.filter((r) => r.lexeme.category === 'particle')),
          );
          link.token.polish ||= '(łącznik przymiotnika)';
          link.token.note = PARTICLE_NOTES.na ?? null;
          item.token.form = 'przymiotnik-na przed rzeczownikiem (na)';
          attributes.push(item);
          i++;
          continue;
        }
        if (
          raws[i]?.text === 'ni' &&
          has(raws[i + 1], (r) => r.verb !== null) &&
          !has(raws[i + 1], (r) => isExistence(r.lexeme) !== null)
        ) {
          push(raws[i]!, 'particle', distinct(raws[i]!.readings.filter((r) => r.lexeme.category === 'particle')));
          item.token.form = 'przymiotnik-na jako przysłówek (ni)';
          els.push({ t: 'adv', item });
          i++;
          continue;
        }
      }

      const kind: NP['kind'] =
        category === 'na-adjective'
          ? 'adjective'
          : category === 'pronoun'
            ? 'pronoun'
            : category === 'question'
              ? 'question'
              : 'noun';
      let np = newNP(item, kind);
      if (
        kind === 'noun' &&
        last?.t === 'np' &&
        last.np.kind === 'adjective' &&
        last.np.head.category === 'na-adjective' &&
        last.np.head.lexeme?.linker === 'na' &&
        !NO_LINKER.has(last.np.head.lexeme.base) &&
        !last.np.particle &&
        !last.np.topic &&
        prev === last.np.head &&
        prev.raw.after === ''
      )
        structural.push({
          kind: 'missing',
          start: prev.token.start,
          end: prev.token.end,
          message: `Między «${prev.raw.text}» a rzeczownikiem brakuje łącznika «na»: ${prev.raw.text} na ${raw.text}.`,
          suggestion: `${prev.raw.text} na ${raw.text}`,
        });
      // „tamago ryouri”: dwa rzeczowniki bez partykuły to złożenie; pierwszy określa drugi.
      if (
        last?.t === 'np' &&
        kind === 'noun' &&
        last.np.kind === 'noun' &&
        last.np.head.category === 'noun' &&
        !last.np.particle &&
        !last.np.topic
      ) {
        const before = last.np;
        if (!npTime(before) && npAnimate(before) !== true && prev === before.items.at(-1) && prev.raw.after === '') {
          els.pop();
          np.ref.attributes.push({ sense: before.head.token.sense, surface: before.head.raw.text });
          np.items.unshift(...before.items);
        }
      }
      if (
        last?.t === 'pred' &&
        last.pred.finite &&
        last.pred.politeness === 'plain' &&
        !last.pred.link &&
        prev?.raw.after === '' &&
        last.pred.kind !== 'copula'
      )
        unsupported('zdanie określające rzeczownik (na przykład „hon wo yomu hito”)');
      if (last?.t === 'np' && last.np.particle === 'no') {
        els.pop();
        const before = last.np;
        const spatial = word?.spatial;
        if (spatial) {
          before.particle = null;
          before.ref.spatial = spatial;
          before.items.push(item);
          np = before;
        } else if (before.kind === 'adjective') {
          np.ref.attributes.push({ sense: before.head.token.sense, surface: before.head.raw.text });
          np.items.unshift(...before.items);
        } else {
          np.ref.possessor = before.ref;
          np.items.unshift(...before.items);
        }
      } else if (last?.t === 'np' && last.np.particle === 'to' && npAnimate(last.np) !== true)
        unsupported('wyliczanie „A to B”');
      if (np.head === item) {
        for (const a of attributes) np.ref.attributes.push({ sense: a.token.sense, surface: a.raw.text });
        np.items.unshift(...attributes, ...(determiner ? [determiner] : []), ...(count?.items ?? []));
        if (count) np.ref.count = count.quantity.value;
        np.pointed = determiner !== null && determiner.lexeme?.word?.deixis !== undefined;
        if (determiner?.lexeme?.word?.asks) np.kind = 'question';
      }
      if (word?.deixis && category === 'pronoun' && !word.place) np.pointed = true;
      attributes = [];
      determiner = null;
      count = null;
      els.push({ t: 'np', np });
      continue;
    }

    // ── zwroty w środku zdania ──
    const fallback = expressions[0] ?? rs[0]!;
    const item = push(raw, fallback.lexeme.category === 'verb' ? 'verb' : fallback.lexeme.category, [fallback.lexeme]);
    i++;
    if (fallback.verb) {
      unsupported(`forma czasownika „${raw.text}”`);
      els.push({ t: 'loose', item });
    } else if (has(raws[i], (r) => r.lexeme.category === 'copula')) els.push({ t: 'np', np: newNP(item, 'adjective') });
    else {
      item.token.polish = fallback.lexeme.sense?.polish.replace(/^./, (c) => c.toLowerCase()) ?? item.token.polish;
      els.push({ t: 'loose', item });
    }
  }

  // ── klauzule ──
  const trailing: El[] = [];
  let current: El[] = [];
  const clauses: Clause[] = [];
  for (const el of els) {
    if (el.t !== 'pred') {
      current.push(el);
      continue;
    }
    clauses.push(build(current, el.pred, items, structural, question, index));
    current = [];
  }
  trailing.push(...current);
  const looseNps = trailing.flatMap((el) => (el.t === 'np' ? [el.np] : []));
  const lastNp = looseNps.at(-1);
  if (lastNp && lastNp.kind === 'adjective' && !lastNp.particle && !lastNp.topic) {
    // „Suki!”, „Neko ga suki”: orzecznik bez kopuły, potocznie.
    const rest = trailing.filter((el) => !(el.t === 'np' && el.np === lastNp));
    const pred = pattern(lastNp.head, null, {
      kind: 'copula',
      patternId: 'zero',
      tense: 'nonpast',
      polarity: 'affirmative',
      politeness: 'plain',
      complement: lastNp,
    });
    clauses.push(build(rest, pred, items, structural, question, index));
  } else if (looseNps.length) {
    if (clauses.length) unsupported('część zdania po orzeczeniu');
    else if (looseNps.some((np) => np.particle !== null && np.particle !== 'no')) {
      const end = looseNps.at(-1)!.items.at(-1)!.token;
      structural.push({
        kind: 'missing',
        start: end.start,
        end: end.end,
        message: `Zdanie urywa się po «${npText(looseNps.at(-1)!)}»: brakuje orzeczenia, czyli czasownika albo „desu” na końcu.`,
        suggestion: null,
      });
    } else for (const np of looseNps) A.loose.push(np.head);
  }
  for (const el of trailing) if (el.t === 'loose') A.loose.push(el.item);
  for (const el of els) if (el.t === 'loose' && !A.loose.includes(el.item)) A.loose.push(el.item);

  // Forma łącząca bierze tryb i czas z orzeczenia głównego: „akete kara nonde kudasai” to dwie prośby.
  const main = clauses.at(-1);
  if (main) {
    for (const clause of clauses) {
      const f = clause.frame;
      if (clause === main || clause.pred.finite) continue;
      if (clause.pred.link === 'then' || clause.pred.link === 'while' || clause.pred.mood === 'connective') {
        f.modality = main.frame.modality;
        f.tense = main.frame.tense;
        f.politeness = main.frame.politeness;
        if (main.frame.nuance) f.nuance = main.frame.nuance;
        f.link = clause.pred.link ?? 'then';
      }
    }
  }
  A.clauses.push(...clauses);
  const loose = items.filter((it) => A.loose.includes(it)).map((it) => it.token.polish);
  parts.push(
    [...loose, ...clauses.map((c) => c.polish)].filter(Boolean).join(', ') +
      (clauses.some((c) => c.frame.question !== false) ? '?' : ''),
  );
}

/** Pierwsze słowo polskiego znaczenia: „uroczy” i „uroczy/a!” to dla zdania to samo słowo. */
const gist = (lexeme: Lexeme): string => foldPolish(lexeme.polish.split(/[/,(]/)[0] ?? '');

function distinct(readings: readonly Reading[]): Lexeme[] {
  const out: Lexeme[] = [];
  for (const { lexeme } of readings) {
    if (out.includes(lexeme)) continue;
    if (
      lexeme.sense &&
      out.some((o) => o.sense && o.category === lexeme.category && o.group === lexeme.group && gist(o) === gist(lexeme))
    )
      continue;
    out.push(lexeme);
  }
  return out;
}

const MODALITY: Readonly<Record<Mood, Modality>> = {
  plain: 'plain',
  request: 'request',
  desire: 'desire',
  ability: 'ability',
  permission: 'permission',
  prohibition: 'prohibition',
  obligation: 'obligation',
  attempt: 'attempt',
  intention: 'intention',
  proposal: 'request',
  command: 'request',
  sequence: 'plain',
  simultaneous: 'plain',
  connective: 'request',
  other: 'plain',
};

function build(
  els: El[],
  pred: Pred,
  sentence: Item[],
  issues: Issue[],
  questionMark: boolean,
  index: LexIndex,
): Clause {
  const nps = els.flatMap((el) => (el.t === 'np' ? [el.np] : []));
  const adverbs = els.flatMap((el) => (el.t === 'adv' ? [el.item] : []));
  const complement = pred.complement;

  // Homonimy czasownika: zostają te, których rama najlepiej pasuje do partykuł w zdaniu.
  if (pred.kind === 'verb' && pred.item.options.length > 1) {
    const clash = (lexeme: Lexeme): number => {
      const v = valencyOf(lexeme.base, lexeme.group);
      if (!v) return 0.5;
      let score = 0;
      for (const np of nps) {
        if (np.particle === 'wo' && v.wo === false) score += 1;
        if (np.particle === 'ni' && v.ni === false && !npTime(np)) score += 1;
        if (np.particle === 'e' && !v.motion) score += 1;
        // „gakkou ni ikimasu”: cel-miejsce wskazuje czasownik ruchu (iku), a nie jego homonim (ikiru).
        if (np.particle === 'ni' && !v.motion && npPlace(np)) score += 0.5;
        // „Daidokoro made itte”: dojść dokądś (iku), a nie mówić (iu).
        if ((np.particle === 'made' || np.particle === 'kara') && !v.motion && npPlace(np)) score += 0.5;
        if (np.particle === 'ni' && npAnimate(np) === true) {
          // „Tomodachi ni atta”: spotkałem (au), a nie byłem (aru); „ani ni itte”: powiedz (iu), a nie idź (iku).
          if (v.ni === 'location') score += 1;
          if (v.motion) score += 0.5;
        }
      }
      // „Być” nie ma prośby, chęci ani formy trwającej od „aru”.
      if (isExistence(lexeme) === 'aru' && (pred.mood !== 'plain' || pred.aspect !== 'simple')) score += 2;
      return score;
    };
    const least = Math.min(...pred.item.options.map(clash));
    const kept = pred.item.options.filter((o) => clash(o) === least);
    settle(pred.item, kept.length ? kept : pred.item.options);
    pred.lexeme = pred.item.lexeme;
    pred.item.token.dictionary = pred.lexeme?.base ?? null;
  }
  // „Daidokoro ni ikite kudasai”: z celem ruchu to pomyłka w „iku” (itte), a nie czasownik „ikiru” (żyć).
  if (pred.kind === 'verb' && pred.lexeme && !valencyOf(pred.lexeme.base, pred.lexeme.group)?.motion) {
    const goal = nps.some((np) => (np.particle === 'ni' || np.particle === 'e') && npPlace(np) && !npAnimate(np));
    const slip = goal
      ? index.mistaken(pred.item.raw.words).find((x) => valencyOf(x.lexeme.base, x.lexeme.group)?.motion)
      : undefined;
    if (slip)
      issues.push({
        kind: 'conjugation',
        start: pred.item.token.start,
        end: pred.item.token.end,
        message: `«${pred.item.raw.text}» to forma czasownika «${pred.lexeme.base}» (${pred.lexeme.polish}). Jeśli chodzi o «${slip.lexeme.base}» (${slip.lexeme.polish}), poprawnie: ${slip.mistake.correct}.`,
        suggestion: slip.mistake.correct,
      });
  }
  const lexeme = pred.lexeme;
  const valency = pred.kind === 'verb' && lexeme ? valencyOf(lexeme.base, lexeme.group) : null;
  const existence =
    pred.kind === 'verb' && pred.aspect === 'simple' && pred.mood === 'plain' ? isExistence(lexeme) : null;
  const adjective =
    pred.kind === 'adjective' ? lexeme : complement?.kind === 'adjective' ? complement.head.lexeme : null;

  const type: Frame['type'] =
    pred.kind === 'give'
      ? 'wanting'
      : pred.kind === 'verb'
        ? existence
          ? 'existence'
          : 'action'
        : adjective
          ? LIKING.has(adjective.base)
            ? 'liking'
            : adjective.base === 'hoshii'
              ? 'wanting'
              : 'property'
          : 'identity';

  const modality: Modality = pred.potential && pred.mood === 'plain' ? 'ability' : MODALITY[pred.mood];
  const frame: Frame = {
    type,
    predicate:
      pred.kind === 'copula' && !adjective
        ? null
        : {
            sense: (adjective ?? lexeme)?.sense?.id ?? null,
            dictionary: (adjective ?? lexeme)?.base ?? pred.item.raw.text,
            surface: pred.item.raw.text,
          },
    tense: pred.tense,
    polarity: pred.polarity,
    aspect: pred.aspect,
    modality,
    politeness: pred.politeness,
    question: false,
    roles: {},
    complement: complement
      ? complement.kind === 'adjective'
        ? { sense: complement.head.token.sense, surface: complement.head.raw.text }
        : complement.ref
      : null,
    adverbs: adverbs.map((a) => ({ sense: a.token.sense, surface: a.raw.text })),
  };
  if (pred.kind === 'adjective') frame.complement = { sense: pred.item.token.sense, surface: pred.item.raw.text };
  if (pred.mood === 'proposal') frame.nuance = 'proposal';
  if (pred.mood === 'command') frame.nuance = 'command';
  if (pred.link) frame.link = pred.link;

  const say = (items: readonly Item[], change: (item: Item) => string | null): string =>
    items
      .map((item) => change(item) ?? item.raw.text)
      .filter(Boolean)
      .join(' ');
  const particleItem = (np: NP): Item | undefined =>
    np.items.find((it) => it.category === 'particle' && it.lexeme?.base === np.particle);
  const wrongParticle = (np: NP, message: string, fix: string | null): void => {
    const p = particleItem(np);
    if (!p) return;
    issues.push({
      kind: 'particle',
      start: p.token.start,
      end: p.token.end,
      message: fix ? `${message}: ${say(sentence, (it) => (it === p ? fix : null))}.` : `${message}.`,
      suggestion: fix ? say(sentence, (it) => (it === p ? fix : null)) : null,
    });
  };
  const set = (np: NP, role: Role | null): void => {
    if (role && frame.roles[role]) {
      // Drugi kandydat do tej samej roli: wcześniejszy „wa” staje się tematem.
      const earlier = nps.find((other) => other.role === role);
      if (role === 'agent' && earlier?.topic && !earlier.particle && np.particle === 'ga' && !frame.roles.topic) {
        earlier.role = 'topic';
        frame.roles.topic = earlier.ref;
      } else role = frame.roles.topic ? null : 'topic';
    }
    np.role = role;
    if (role) frame.roles[role] = np.ref;
  };

  const animateness = (np: NP): boolean | null => (np.kind === 'noun' ? npAnimate(np) : null);
  const isTool = (np: NP): boolean =>
    np.kind === 'noun' && np.head.options.length > 0 && np.head.options.every((l) => l.sense?.kind === 'object');
  const hasWo = nps.some((np) => np.particle === 'wo');
  const hasGa = nps.some((np) => np.particle === 'ga');
  const transitive = valency ? valency.wo === 'object' : false;
  const label = lexeme?.base ?? pred.item.raw.text;

  for (const np of nps) {
    const p = np.particle;
    const animate = npAnimate(np) === true;
    const time = npTime(np);
    if (p === 'wo') {
      if (type === 'existence') wrongParticle(np, `Przy «${label}» rzecz, która jest, oznacza «ga», a nie «wo»`, 'ga');
      else if (type === 'liking' || (type === 'wanting' && pred.kind !== 'give'))
        wrongParticle(
          np,
          `Przy «${adjective?.base ?? label}» to, co się lubi albo czego się chce, oznacza «ga», a nie «wo»`,
          'ga',
        );
      else if (type === 'action' && valency?.wo === false && modality !== 'desire')
        wrongParticle(
          np,
          valency.motion
            ? `Czasownik ruchu «${label}» nie ma dopełnienia z «wo». Cel ruchu oznacza «ni» albo «e»`
            : valency.ga
              ? `Przy «${label}» rzecz, o którą chodzi, oznacza «ga», a nie «wo»`
              : valency.pair
                ? `«${label}» mówi, że coś dzieje się samo, więc rzecz oznacza «ga»; kto to robi, mówi «${valency.pair}» z «wo»`
                : `Czasownik «${label}» nie łączy się z «wo»`,
          valency.motion ? 'ni' : valency.ga || valency.pair ? 'ga' : null,
        );
      else if (type === 'action' && valency?.person && animate)
        wrongParticle(
          np,
          valency.person === 'to'
            ? `Przy «${label}» osobę, z którą się rozmawia, oznacza «to», a nie «wo»`
            : `Przy «${label}» osobę, do której się mówi albo którą się pyta, oznacza «ni», a nie «wo»`,
          valency.person,
        );
      set(np, valency?.wo === 'path' ? 'location' : 'object');
    } else if (p === 'ga') {
      if (type === 'liking' || type === 'wanting') set(np, 'object');
      else if (
        type === 'action' &&
        (pred.potential || valency?.ga === 'object' || (modality === 'desire' && !animate && !hasWo))
      )
        set(np, 'object');
      else if (type === 'action' && transitive && !hasWo && npAnimate(np) === false && np.kind === 'noun') {
        // „Mado ga akete kudasai”: okno niczego nie otwiera, to ono ma zostać otwarte.
        wrongParticle(
          np,
          `Partykuła «ga» wskazuje tego, kto działa. Rzecz, na której wykonuje się «${label}», oznacza «wo»`,
          'wo',
        );
        set(np, 'object');
      } else set(np, 'agent');
    } else if (p === 'ni') {
      if (
        time &&
        !np.quantity &&
        label !== 'suru' &&
        label !== 'naru' &&
        RELATIVE_TIME.has(np.head.lexeme?.base ?? '')
      ) {
        const mark = particleItem(np)!;
        const fixed = say(sentence, (it) => (it === mark ? '' : null));
        issues.push({
          kind: 'particle',
          start: mark.token.start,
          end: mark.token.end,
          message: `«${np.head.raw.text}» mówi o czasie liczonym od dziś, więc stoi bez «ni»: ${fixed}.`,
          suggestion: fixed,
        });
      }
      if (time) set(np, 'time');
      else if (type === 'existence') set(np, 'location');
      else if (type !== 'action') set(np, animate ? 'recipient' : 'location');
      else if (!valency) set(np, animate ? 'recipient' : 'destination');
      else if (valency.ni === false && hasWo && !(valency.onSpot && (npPlace(np) || isTool(np)))) set(np, 'location');
      else if (valency.ni === false) {
        // Błąd widać tylko wtedy, gdy zdanie nie ma dopełnienia: «ni» stoi wtedy w miejscu «wo» albo «de».
        const fix = npPlace(np) || (hasWo && !animate) ? 'de' : transitive && !animate ? 'wo' : null;
        wrongParticle(
          np,
          fix === 'wo'
            ? 'Partykuła «ni» wskazuje cel albo miejsce. Rzecz, na której wykonuje się czynność, oznacza «wo»'
            : fix === 'de'
              ? npPlace(np)
                ? `Partykuła «ni» wskazuje cel albo miejsce istnienia. Miejsce, w którym coś się robi, oznacza «de»`
                : `Partykuła «ni» wskazuje cel albo miejsce. Narzędzie, którym coś się robi, oznacza «de»`
              : `Czasownik «${label}» nie łączy się tu z partykułą «ni»`,
          fix,
        );
        set(np, fix === 'wo' ? 'object' : 'location');
      } else if (valency.wo === 'path' && PATHWAYS.has(np.head.lexeme?.base ?? '') && /^(aruku|hashiru)$/.test(label)) {
        wrongParticle(np, `Drogę, po której się idzie, oznacza «wo», a nie «ni»`, 'wo');
        set(np, 'location');
      } else if (valency.ni === 'object' || (valency.medium && !hasWo && !animate && !npPlace(np))) set(np, 'object');
      else if (valency.ni === 'recipient' && !animate && npPlace(np)) set(np, 'destination');
      else if (valency.ni === 'destination' && animate) set(np, 'recipient');
      else set(np, valency.ni);
    } else if (p === 'e') {
      if (type === 'existence')
        wrongParticle(np, 'Partykuła «e» wskazuje kierunek ruchu. Miejsce, w którym coś jest, oznacza «ni»', 'ni');
      set(np, type === 'existence' ? 'location' : 'destination');
    } else if (p === 'de') {
      const agent = nps.find((other) => other.particle === 'ga' || (other.topic && !other.particle));
      if (type === 'existence' && !(agent && npLexemes(agent).some((l) => EVENTS.has(l.base))))
        wrongParticle(np, 'Partykuła «de» wskazuje miejsce działania. Miejsce, w którym coś jest, oznacza «ni»', 'ni');
      // „Isu de suwatte”, „nihon de sunde imasu”: siedzi się i mieszka „ni” czymś, nie „de”.
      else if (type === 'action' && valency?.wo === false && valency.target === 'ni' && animateness(np) === false)
        wrongParticle(np, `To, na czym się siada, oznacza «ni», a nie «de»`, 'ni');
      else if (type === 'action' && valency?.stays && npPlace(np))
        wrongParticle(np, `Przy «${label}» miejsce oznacza «ni», a nie «de»`, 'ni');
      set(np, type === 'existence' || npPlace(np) ? 'location' : 'instrument');
    } else if (p === 'to') set(np, 'companion');
    else if (p === 'kara') set(np, 'origin');
    else if (p === 'made')
      set(
        np,
        valency?.motion && npPlace(np) && !nps.some((other) => other.particle === 'ni' || other.particle === 'e')
          ? 'destination'
          : 'limit',
      );
    else if (p === 'yori') set(np, null);
    else if (np.topic || pred.kind !== 'verb' || np.kind === 'pronoun' || np.kind === 'question' || !valency) {
      // Sam temat („wa”, „mo”) albo słowo bez partykuły w zdaniu potocznym.
      const asks = np.head.lexeme?.word?.asks;
      if (np.kind === 'question' && !np.topic && (asks === 'why' || asks === 'how')) set(np, null);
      else if (time && (np.kind === 'quantity' || type === 'action' || type === 'existence')) set(np, 'time');
      else if (np.kind === 'quantity') set(np, null);
      else if (pred.kind === 'give') set(np, 'object');
      else if (type === 'existence') set(np, hasGa ? 'topic' : 'agent');
      else if (type !== 'action') set(np, 'agent');
      else if (animate) set(np, 'agent');
      else if (valency?.motion && npPlace(np)) set(np, 'topic');
      else if (transitive && !hasWo) set(np, 'object');
      else set(np, np.kind === 'question' && !np.topic ? 'object' : 'agent');
    } else if (time) set(np, 'time');
    else if (np.kind === 'quantity') set(np, null);
    else if (lexeme?.base === 'suru' && nps.at(-1) === np) set(np, 'object');
    else if (np.head.raw.quantity || np.head.category === 'counter' || np.head.category === 'numeral') set(np, null);
    else {
      const fix = existence ? 'ga' : transitive && !hasWo ? 'wo' : valency.motion ? 'ni' : null;
      const end = np.items.at(-1)!;
      const fixed = fix ? say(sentence, (it) => (it === end ? `${it.raw.text} ${fix}` : null)) : null;
      issues.push({
        kind: 'missing',
        start: np.items[0]!.token.start,
        end: end.token.end,
        message:
          fix === 'wo'
            ? `Po «${npText(np)}» brakuje partykuły. Rzecz, na której wykonuje się czynność, oznacza «wo»: ${fixed}.`
            : fix
              ? `Po «${npText(np)}» brakuje partykuły «${fix}»: ${fixed}.`
              : `Po «${npText(np)}» brakuje partykuły, która powie, jaką rolę to słowo gra w zdaniu.`,
        suggestion: fixed,
      });
      set(np, fix === 'ga' ? 'agent' : fix === 'ni' ? 'destination' : 'object');
    }
    for (const item of np.items) item.token.role = np.role;
  }
  if (complement) for (const item of complement.items) item.token.role = 'predicate';

  // aru dla rzeczy, iru dla żywych
  if (existence && frame.roles.agent) {
    const agent = nps.find((np) => np.role === 'agent');
    const animate = agent ? npAnimate(agent) : null;
    if (agent && ((existence === 'aru' && animate === true) || (existence === 'iru' && animate === false)))
      issues.push(agreement(agent, pred, existence, sentence));
  }

  // „Neko ga hitotsu imasu”: ludzi i zwierząt nie liczy się jak rzeczy; goły liczebnik też nie wystarcza.
  for (const np of nps) {
    const value = np.ref.count;
    if (value === null || !np.counted || value > 10) continue;
    const { counter, from, to } = np.counted;
    const animate = npAnimate(np);
    const person = np.head.options.some((l) => l.sense?.kind === 'person' || l.word?.animate === true);
    const proper =
      animate === true && (counter === 'tsu' || counter === null)
        ? countedForm(value, person ? 'nin' : 'hiki')
        : counter === null && type === 'existence'
          ? countedForm(value, 'tsu')
          : null;
    if (!proper) continue;
    const fixed = sentence
      .map((it) =>
        it === from
          ? proper
          : sentence.indexOf(it) > sentence.indexOf(from) && sentence.indexOf(it) <= sentence.indexOf(to)
            ? ''
            : it.raw.text,
      )
      .filter(Boolean)
      .join(' ');
    issues.push({
      kind: counter === null ? 'missing' : 'agreement',
      start: from.token.start,
      end: to.token.end,
      message:
        counter === null
          ? `Sam liczebnik nie wystarcza, żeby policzyć: potrzebny jest licznik. Poprawnie: ${fixed}.`
          : `${person ? 'Ludzi' : 'Zwierzęta'} liczy się inaczej niż rzeczy: ${fixed}.`,
      suggestion: fixed,
    });
  }

  const asked = [...nps, ...(complement ? [complement] : [])]
    .filter((np) => np.particle !== 'yori' && !(np.kind === 'question' && np.topic === 'mo'))
    .flatMap((np) => np.head.lexeme?.word?.asks ?? np.items.flatMap((it) => it.lexeme?.word?.asks ?? []));
  frame.question = asked[0] ?? (pred.question || questionMark ? true : false);
  const clause: Clause = { frame, pred, nps, valency, sentence, polish: '' };
  clause.polish = render(clause);
  return clause;
}

export function agreement(agent: NP, pred: Pred, used: 'aru' | 'iru', sentence: readonly Item[]): Issue {
  const right = used === 'aru' ? 'iru' : 'aru';
  let fixed: string | null;
  try {
    const form = buildVerb(right, right === 'aru' ? 'G1' : 'G2', pred.patternId);
    const skip = new Set(pred.tail);
    fixed = sentence
      .filter((it) => !skip.has(it))
      .map((it) => (it === pred.item ? form : it.raw.text))
      .join(' ');
  } catch {
    fixed = null;
  }
  return {
    kind: 'agreement',
    start: pred.item.token.start,
    end: pred.item.token.end,
    message:
      used === 'aru'
        ? `«${npText(agent)}» to ktoś żywy, a «aru» mówi się o rzeczach. O ludziach i zwierzętach mówi się «iru»${fixed ? `: ${fixed}` : ''}.`
        : `«${npText(agent)}» to rzecz, a «iru» mówi się o ludziach i zwierzętach. O rzeczach mówi się «aru»${fixed ? `: ${fixed}` : ''}.`,
    suggestion: fixed,
  };
}

// ───────────── dosłowne polskie znaczenie ─────────────

const accusative = (noun: string): string => (/^[\p{L}]+a$/u.test(noun) ? `${noun.slice(0, -1)}ę` : noun);

export function nounPolish(np: NP, objectCase = false): string {
  const head = np.head;
  if (np.kind === 'quantity' && np.quantity) {
    const { value, counter } = np.quantity;
    if (counter === 'ji') return `godzina ${value}`;
    return `${polishNumber(value)}${counter ? ` (${counterOf(counter)?.polish ?? ''})` : ''}`;
  }
  const lead = np.items.find((it) => it.lexeme === head.lexeme && it !== head) ?? head;
  let text = (np.ref.spatial ? lead : head).token.polish || head.raw.text;
  if (objectCase && !np.ref.spatial) text = accusative(text);
  const attributes = np.items.filter(
    (it) =>
      (it.category === 'i-adjective' || it.category === 'na-adjective' || it.category === 'determiner') && it !== head,
  );
  if (attributes.length) text = `${attributes.map((a) => a.token.polish).join(' ')} ${text}`;
  if (np.ref.count !== null) text = `${polishNumber(np.ref.count)} × ${text}`;
  if (np.ref.spatial)
    text = `${SPATIAL_POLISH[np.ref.spatial]}: ${np.items[np.items.indexOf(head)]?.token.polish || head.raw.text}`;
  if (np.ref.possessor) {
    // Właściciel stoi tuż przed „no”; przed nim może jeszcze stać „kono” albo przymiotnik.
    const no = np.items.findIndex((it) => it.category === 'particle' && it.raw.text === 'no');
    const owner = no > 0 ? np.items[no - 1] : np.items[0];
    const where = np.ref.possessor.spatial;
    text = `${text} (${where ? SPATIAL_POLISH[where] : 'czyje'}: ${owner?.token.polish || np.ref.possessor.surface})`;
  }
  return text;
}

export function verbPhrase(verb: string, frame: Frame): string {
  const no = frame.polarity === 'negative';
  switch (frame.modality) {
    case 'request':
      return frame.nuance === 'proposal' ? `zróbmy to: ${verb}` : no ? `proszę nie ${verb}` : `proszę ${verb}`;
    case 'desire':
      return no ? `nie chcę ${verb}` : `chcę ${verb}`;
    case 'ability':
      if (frame.tense === 'past') return no ? `nie dało się ${verb}` : `dało się ${verb}`;
      return no ? `nie da się ${verb}` : `da się ${verb}`;
    case 'permission':
      return `wolno ${verb}`;
    case 'prohibition':
      return `nie wolno ${verb}`;
    case 'obligation':
      return `trzeba ${verb}`;
    case 'attempt':
      return `spróbować ${verb}`;
    case 'intention':
      return no ? `zamiar: nie ${verb}` : `zamiar: ${verb}`;
    default: {
      const core = no ? `nie ${verb}` : verb;
      if (frame.aspect === 'progressive')
        return frame.tense === 'past' ? `${core} (trwało)` : `${core} (właśnie teraz)`;
      return frame.tense === 'past' ? `${core} (czas przeszły)` : core;
    }
  }
}

function render(clause: Clause): string {
  const { frame, pred, nps } = clause;
  const of = (role: Role): NP | undefined => nps.find((np) => np.role === role);
  const agent = of('agent');
  const object = of('object');
  const extras = nps
    .filter((np) => np.role && np.role !== 'agent' && np.role !== 'object')
    .map((np) => `(${ROLE_LABEL[np.role === 'topic' && npTime(np) ? 'time' : np.role!]}: ${nounPolish(np)})`)
    .join(' ');
  const adverbs = frame.adverbs
    .map((a) => clause.sentence.find((it) => it.raw.text === a.surface)?.token.polish ?? a.surface)
    .join(' ');
  const no = frame.polarity === 'negative';
  const past = frame.tense === 'past' ? ' (czas przeszły)' : '';
  const word = (pred.kind === 'adjective' ? pred.item : pred.complement?.head)?.token.polish ?? '';
  let core: string;
  switch (frame.type) {
    case 'action':
      core = [
        agent ? `${nounPolish(agent)}:` : '',
        adverbs,
        verbPhrase(pred.item.token.polish || pred.item.raw.text, frame),
        // „Nooto ni kaite”: pisze się w zeszycie, a nie zeszyt.
        object && clause.valency?.medium && object.particle === 'ni'
          ? `(gdzie: ${nounPolish(object)})`
          : object
            ? nounPolish(object, true)
            : '',
      ]
        .filter(Boolean)
        .join(' ');
      break;
    case 'existence':
      if (frame.question === 'how-many') {
        core = `ile jest: ${agent ? nounPolish(agent) : 'coś'}`;
        break;
      }
      core = `${agent ? nounPolish(agent) : 'coś'} ${no ? 'nie ma' : 'jest'}${past}`;
      break;
    case 'identity':
      core = `${agent ? `${nounPolish(agent)} ${no ? 'to nie' : 'to'}` : `to ${no ? 'nie jest' : 'jest'}`} ${pred.complement ? nounPolish(pred.complement) : '…'}${past}`;
      break;
    case 'property':
      core =
        [
          agent ? nounPolish(agent) : 'to',
          adverbs,
          no ? 'nie jest' : 'jest',
          word,
          object ? `(co: ${nounPolish(object)})` : '',
        ]
          .filter(Boolean)
          .join(' ') + past;
      break;
    case 'liking':
    case 'wanting':
      core =
        pred.kind === 'give'
          ? `poproszę ${object ? nounPolish(object, true) : ''}`.trim()
          : [
              agent ? `${nounPolish(agent)}:` : '',
              adverbs,
              no ? 'nie' : '',
              word.replace(/ć$/, 'ć'),
              object ? nounPolish(object, true) : '',
            ]
              .filter(Boolean)
              .join(' ') + past;
      break;
  }
  return [core, extras].filter(Boolean).join(' ');
}

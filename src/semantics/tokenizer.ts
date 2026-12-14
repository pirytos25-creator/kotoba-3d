import type { LexIndex, Reading, WrongForm } from './lexical.ts';
import { parseQuantityWord } from './structural.ts';

/**
 * Tekst wpisany przez gracza → słowa → tokeny. Token to najdłuższy ciąg słów, który jest formą
 * hasła albo słowa strukturalnego. Tu nie ma jeszcze gramatyki: token niesie wszystkie możliwe
 * odczytania, a o tym, które jest właściwe, decyduje pozycja w zdaniu.
 */

export interface Word {
  /** Słowo znormalizowane: małe litery, długie samogłoski pisane podwójnie. */
  text: string;
  start: number;
  end: number;
  /** Najmocniejszy znak przestankowy zaraz po słowie: '', ',', '.', '?'. */
  after: '' | ',' | '.' | '?';
  /** Zawiera znaki spoza zapisu romaji. */
  foreign: boolean;
  /** Słowo wpisano wielką literą. */
  capital: boolean;
}

export interface Quantity {
  value: number;
  /** Forma podstawowa licznika (ji, nin, ko) albo null. */
  counter: string | null;
  /** Właściwa forma, gdy licznik doczepiono bez zmiany brzmienia (yonji → yoji). */
  proper?: string;
}

export interface RawToken {
  text: string;
  start: number;
  end: number;
  words: readonly string[];
  readings: readonly Reading[];
  quantity: Quantity | null;
  /** Gdy słowa nie rozpoznano: formy błędnie zbudowane, które je wyjaśniają. */
  wrong: readonly WrongForm[];
  /** Gdy słowa nie rozpoznano: znane słowa o podobnym zapisie. */
  respell: readonly string[];
  after: Word['after'];
  /** Całe zdanie jest jednym wyrażeniem ze słownika. */
  phrase: boolean;
  /** Nieznane słowo wielką literą w środku zdania: imię albo nazwa. */
  name: boolean;
}

const MACRONS: Readonly<Record<string, string>> = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ee', ō: 'ou' };
/** Słowa, które wyglądają jak złożony liczebnik, ale nim nie są (niji: tęcza, gogo: po południu). */
const NOT_QUANTITY = new Set([
  'niji',
  'gogo',
  'goku',
  'sango',
  'kuku',
  'nini',
  'gogatsu',
  'nigatsu',
  'sangatsu',
  'ichigatsu',
  'shigatsu',
]);

export function splitWords(text: string): Word[] {
  const out: Word[] = [];
  const pattern = /[\p{L}\p{M}'’]+|\d+/gu;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    const raw = m[0];
    const clean = raw
      .toLowerCase()
      .replace(/’/g, "'")
      .replace(/[āīūēō]/g, (c) => MACRONS[c] ?? c)
      .replace(/^'+|'+$/g, '');
    if (!clean) continue;
    out.push({
      text: clean,
      start: m.index,
      end: m.index + raw.length,
      after: '',
      foreign: !/^[a-z']+$|^\d+$/.test(clean),
      capital: /^\p{Lu}/u.test(raw),
    });
  }
  out.forEach((word, i) => {
    const gap = text.slice(word.end, out[i + 1]?.start ?? text.length);
    word.after = /[?？]/.test(gap) ? '?' : /[.!。！…]/.test(gap) ? '.' : /[,;:、，]/.test(gap) ? ',' : '';
  });
  return out;
}

/** Zdania kończą się kropką, wykrzyknikiem albo pytajnikiem; przecinek zostaje w środku zdania. */
export function splitSentences(words: readonly Word[]): Word[][] {
  const out: Word[][] = [];
  let current: Word[] = [];
  for (const word of words) {
    current.push(word);
    if (word.after === '.' || word.after === '?') {
      out.push(current);
      current = [];
    }
  }
  if (current.length) out.push(current);
  return out;
}

const INNER_PARTICLE = new Set(['wo', 'ni', 'ga', 'o']);

export function tokenize(words: readonly Word[], index: LexIndex): RawToken[] {
  const n = words.length;
  const make = (from: number, to: number, more: Partial<RawToken>): RawToken => {
    const span = words.slice(from, to);
    const first = span[0]!;
    const last = span.at(-1)!;
    return {
      text: span.map((w) => w.text).join(' '),
      start: first.start,
      end: last.end,
      words: span.map((w) => w.text),
      readings: [],
      quantity: null,
      wrong: [],
      respell: [],
      after: last.after,
      phrase: false,
      name: false,
      ...more,
    };
  };
  const texts = words.map((w) => w.text);
  const clean = (from: number, to: number) => words.slice(from, to).every((w) => !w.foreign);

  // Całe zdanie jako jedno wyrażenie ze słownika: „suki desu”, „sou desu ka”, „konnichiwa”.
  if (n >= 1 && n <= index.maxPhraseWords && clean(0, n)) {
    const whole = [...index.exact(texts), ...index.loose(texts)].filter(
      (r) => r.lexeme.phrase || (r.lexeme.category === 'expression' && !r.verb),
    );
    if (whole.length) return [make(0, n, { readings: whole, phrase: true })];
  }

  const out: RawToken[] = [];
  const allowed = (reading: Reading, from: number, length: number): boolean => {
    if (reading.lexeme.phrase) return false;
    if (length === 1) return true;
    const previous = out.at(-1);
    const head = index.exact([texts[from]!]);
    // „teeburu no mae ni”: po „no” stoi rzeczownik położenia, a nie przysłówek „mae ni”.
    if (reading.lexeme.category === 'adverb' && previous?.text === 'no' && head.length) return false;
    // „fushigi na yume wo mimashita”: po określeniu stoi rzeczownik, a nie zwrot „yume wo miru”.
    if (reading.verb && texts.slice(from + 1, from + length).some((x) => INNER_PARTICLE.has(x))) {
      const adnominal =
        previous &&
        (previous.text === 'na' ||
          previous.text === 'no' ||
          previous.readings.some((r) => r.lexeme.category === 'determiner' || r.adjective === 'plain'));
      if (adnominal) return false;
    }
    return true;
  };

  for (let i = 0; i < n;) {
    let found: RawToken | null = null;
    for (const lookup of ['exact', 'loose'] as const) {
      for (let length = Math.min(index.maxWords, n - i); length >= 1 && !found; length--) {
        if (!clean(i, i + length)) continue;
        // Token nie przechodzi przez przecinek.
        if (words.slice(i, i + length - 1).some((w) => w.after !== '')) continue;
        const span = texts.slice(i, i + length);
        const readings = index[lookup](span).filter((r) => allowed(r, i, length));
        if (readings.length) found = make(i, i + length, { readings });
      }
      if (found) break;
    }
    const word = words[i]!;
    const single = found === null || found.words.length === 1;
    const quantity =
      single && /^\d+$/.test(word.text)
        ? { value: Number(word.text), counter: null }
        : single && !word.foreign && !NOT_QUANTITY.has(word.text)
          ? parseQuantityWord(word.text)
          : null;
    if (found) {
      out.push(quantity ? { ...found, quantity } : found);
      i += found.words.length;
      continue;
    }
    if (quantity) {
      out.push(make(i, i + 1, { quantity }));
      i += 1;
      continue;
    }
    // Nieznane słowo: może to błędnie zbudowana forma (także dwuwyrazowa: „benkyou surimasu”).
    let wrong: RawToken | null = null;
    for (let length = Math.min(2, n - i); length >= 1 && !wrong; length--) {
      if (!clean(i, i + length)) continue;
      const hits = index.wrong(texts.slice(i, i + length));
      if (hits.length) wrong = make(i, i + length, { wrong: hits });
    }
    if (wrong) {
      out.push(wrong);
      i += wrong.words.length;
      continue;
    }
    const respell = word.foreign ? [] : index.respell(word.text);
    // Imię albo nazwa: wielka litera w środku zdania i żadnego hasła o podobnej pisowni („Ringgo” to literówka, nie imię).
    const inside = i > 0 && !/[.?!]/.test(words[i - 1]!.after);
    const name = word.capital && inside && !word.foreign && respell.length === 0;
    out.push(make(i, i + 1, { respell, name }));
    i += 1;
  }
  return out;
}

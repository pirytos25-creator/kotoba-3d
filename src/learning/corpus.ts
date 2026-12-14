import type { Curriculum } from '../data/curriculum.ts';
import type { Sentence } from '../data/schema.ts';
import { conjugate, type VerbForm } from '../language/conjugation.ts';
import { romajiKey } from '../language/romaji.ts';
import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import { HELPER_GLOSS, MOVABLE_PARTICLES, PARTICLE_GLOSS, PHRASE_PARTICLES } from './tables.ts';
import { cleanRomaji } from './text.ts';

/**
 * Lekki rozbiór zdań autora: które słowa zdania są hasłami, które partykułami, a które słowami
 * pomocniczymi. To nie jest silnik zdań i niczego nie rozstrzyga o znaczeniu: słowo o kilku
 * możliwych hasłach zostaje niejednoznaczne, a zdanie z nierozpoznanym słowem nie trafia do ćwiczeń.
 */

export type InflectedForm = VerbForm | 'te-imasu' | 'te-iru' | 'te-imashita' | 'mashou';

export interface Word {
  /** Słowo tak, jak stoi w zdaniu: małe litery, bez znaków przestankowych; bywa kilkuwyrazowe. */
  text: string;
  /** Zakres wyrazów zdania (po rozdzieleniu odstępami), które tworzą to słowo. */
  from: number;
  to: number;
  kind: 'word' | 'particle' | 'helper' | 'unknown';
  /** Hasła, którymi to słowo może być (we wszystkich aktywnych tomach). */
  senses: readonly Sense[];
  /** Forma odmiany, jeśli słowo jest odmienionym czasownikiem. */
  form: InflectedForm | null;
  /** Tłumaczenie słowa pomocniczego albo funkcja partykuły. */
  gloss: string | null;
}

export interface Analysed {
  sentence: Sentence;
  /** Wyrazy zdania w zapisie autora (z wielkimi literami i znakami przestankowymi). */
  raw: readonly string[];
  words: readonly Word[];
  /** Wszystkie słowa rozpoznane. */
  resolved: boolean;
}

interface Hit {
  sense: Sense;
  form: InflectedForm | null;
}

const VERB_FORMS: readonly VerbForm[] = [
  'masu',
  'mashita',
  'masen',
  'masenDeshita',
  'te',
  'ta',
  'nai',
  'tai',
  'potential',
];

/**
 * Klucz brzmienia z zachowanymi granicami wyrazów. Bez nich „ni hon” (do książki) stałoby się
 * hasłem „nihon” (Japonia), a „wo kimasu” formą „okimasu”.
 */
const wordKey = (romaji: string): string =>
  cleanRomaji(romaji)
    .split(' ')
    .map((part) => romajiKey(part))
    .filter((part) => part !== '')
    .join(' ');

/** Końcówki, po których kilkuwyrazowe hasło jest całym zwrotem („suki desu”: lubię cię), a nie słowem. */
const PHRASE_ENDINGS = ['desu', 'deshita', 'da', 'ne', 'yo', 'ka'];

/** Brzmienie → hasła i formy, które tak brzmią. */
function buildIndex(lexicon: Lexicon): Map<string, Hit[]> {
  const index = new Map<string, Hit[]>();
  const add = (romaji: string, hit: Hit): void => {
    const key = wordKey(romaji);
    if (!key) return;
    const list = index.get(key) ?? [];
    if (!list.some((h) => h.sense.id === hit.sense.id)) list.push(hit);
    index.set(key, list);
  };
  for (const sense of lexicon.senses) {
    for (const form of new Set([...sense.forms, sense.base])) add(form, { sense, form: null });
    if (!sense.verbGroup) continue;
    for (const form of VERB_FORMS) {
      let text: string;
      try {
        text = conjugate(sense.base, sense.verbGroup, form);
      } catch {
        // Hasło z grupą niezgodną z końcówką (błąd w materiale): nie da się go odmienić, więc się go nie rozpoznaje.
        break;
      }
      add(text, { sense, form });
      if (form === 'te') {
        add(`${text} imasu`, { sense, form: 'te-imasu' });
        add(`${text} iru`, { sense, form: 'te-iru' });
        add(`${text} imashita`, { sense, form: 'te-imashita' });
      }
      if (form === 'masu') add(text.replace(/masu$/, 'mashou'), { sense, form: 'mashou' });
    }
  }
  return index;
}

function analyse(sentence: Sentence, index: Map<string, Hit[]>): Analysed {
  const raw = sentence.romaji.trim().split(/\s+/);
  const tokens = raw.map(cleanRomaji);
  const words: Word[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i] ?? '';
    const word = (to: number, kind: Word['kind'], hits: readonly Hit[], gloss: string | null): Word => ({
      text: tokens.slice(i, to).join(' '),
      from: i,
      to,
      kind,
      senses: hits.map((h) => h.sense),
      form: hits.find((h) => h.form !== null)?.form ?? null,
      gloss,
    });
    let found: Word | null = null;
    // Najpierw hasła kilkuwyrazowe („ka youbi”, „benkyou shimasu”), żeby „ka” nie stało się pytajnikiem.
    for (let n = Math.min(4, tokens.length - i); n >= 2 && !found; n--) {
      const span = tokens.slice(i, i + n);
      const hits = index.get(wordKey(span.join(' ')));
      if (!hits) continue;
      // Gotowy zwrot („kirei desu ne”: jesteś piękna) znaczy co innego jako część dłuższego zdania
      // („Hoshi ga kirei desu ne”), więc liczy się tylko wtedy, gdy jest całym zdaniem.
      const phrase = hits.some((h) => h.sense.pos === 'expression') || PHRASE_ENDINGS.includes(span.at(-1) ?? '');
      if (!phrase || n === tokens.length) found = word(i + n, 'word', hits, null);
    }
    const hits = index.get(wordKey(token)) ?? [];
    const previous = words.at(-1);
    if (!found && !token) found = word(i + 1, 'unknown', [], null);
    // Samodzielne słowo po innym słowie, które jest zapisem partykuły, traktuje się jak partykułę.
    if (!found && i > 0 && PARTICLE_GLOSS[token] !== undefined)
      found = word(i + 1, 'particle', hits, PARTICLE_GLOSS[token] ?? null);
    // „X no ue / shita / naka”: słowo położenia, nie forma czasownika „suru”.
    if (
      !found &&
      previous?.text === 'no' &&
      ['ue', 'shita', 'naka'].includes(token) &&
      hits.every((h) => h.form !== null)
    )
      found = word(i + 1, 'helper', [], HELPER_GLOSS[token] ?? null);
    if (!found && hits.length > 0) found = word(i + 1, 'word', hits, null);
    if (!found && HELPER_GLOSS[token] !== undefined) found = word(i + 1, 'helper', [], HELPER_GLOSS[token] ?? null);
    found ??= word(i + 1, 'unknown', [], null);
    words.push(found);
    i = found.to;
  }
  return { sentence, raw, words, resolved: words.every((w) => w.kind !== 'unknown') };
}

export interface Corpus {
  sentences: readonly Analysed[];
  /** Czasowniki, które w zdaniach autora stoją po „rzeczownik wo”: wzorzec „X wo czasownik” jest dla nich poświadczony. */
  takesWo(volumes: readonly number[]): ReadonlySet<string>;
  /** Czy w podanych tomach jest zdanie o danym kształcie (do poświadczenia wzorca). */
  attests(volumes: readonly number[], test: (sentence: Analysed) => boolean): boolean;
}

export function buildCorpus(lexicon: Lexicon, curriculum: Pick<Curriculum, 'sentences'>): Corpus {
  const index = buildIndex(lexicon);
  const sentences = curriculum.sentences.map((s) => analyse(s, index));
  const inVolumes = (volumes: readonly number[]): Analysed[] =>
    sentences.filter((s) => volumes.includes(s.sentence.volume));
  return {
    sentences,
    takesWo(volumes) {
      const verbs = new Set<string>();
      for (const { words } of inVolumes(volumes))
        words.forEach((w, at) => {
          const particle = words[at + 1];
          const verb = words[at + 2];
          if (w.kind !== 'word' || particle?.kind !== 'particle' || particle.text !== 'wo' || verb?.kind !== 'word')
            return;
          // Tylko jednoznaczne formy: „kimasu” (przyjść albo ubrać) niczego nie poświadcza.
          const keys = new Set(verb.senses.filter((s) => s.verbGroup).map((s) => s.canonicalId));
          if (keys.size === 1 && verb.senses.every((s) => s.verbGroup)) for (const key of keys) verbs.add(key);
        });
      return verbs;
    },
    attests: (volumes, test) => inVolumes(volumes).some(test),
  };
}

/** Prośba „X wo …-te kudasai” (Tom I: „Denki wo keshite kudasai.”). */
export const isRequest = ({ words }: Analysed): boolean =>
  words.some((w, at) => w.form === 'te' && words[at + 1]?.text === 'kudasai' && words[at - 1]?.text === 'wo');

/** Położenie „X no ue/shita/naka ni …” (Tom I: „Beddo no ue ni imasu.”). */
export const isLocation = ({ words }: Analysed): boolean =>
  words.some(
    (w, at) =>
      w.text === 'no' && ['ue', 'shita', 'naka'].includes(words[at + 1]?.text ?? '') && words[at + 2]?.text === 'ni',
  );

/** Godzina „liczebnik ji” (Tom I: „Hachi ji ni okimasu.”). */
export const isHour = ({ words }: Analysed): boolean => words.some((w) => w.text === 'ji');

export interface Phrasing {
  /** Frazy przed orzeczeniem: słowa i zamykająca je partykuła. */
  phrases: string[][];
  /** Orzeczenie z końcówką zdania. */
  tail: string[];
  /** Frazy da się bezpiecznie zamienić miejscami: zdanie znaczy to samo w każdej kolejności. */
  movable: boolean;
}

/**
 * Dzieli zdanie na frazy zakończone partykułą i orzeczenie. Przestawianie fraz jest uznawane tylko
 * w najprostszym kształcie: 2–3 frazy, każda z inną partykułą przypadka, bez „to”, „mo” i bez przecinka.
 */
export function phrasing(analysed: Analysed): Phrasing {
  const { words, raw } = analysed;
  const phrases: string[][] = [];
  let current: string[] = [];
  words.forEach((w, at) => {
    current.push(w.text);
    const closes = w.kind === 'particle' && PHRASE_PARTICLES.includes(w.text) && words[at + 1]?.kind !== 'particle';
    if (closes && at < words.length - 1) {
      phrases.push(current);
      current = [];
    }
  });
  const closers = phrases.map((p) => p.at(-1) ?? '');
  const movable =
    phrases.length >= 2 &&
    phrases.length <= 3 &&
    current.length > 0 &&
    phrases.every((p) => p.length >= 2) &&
    closers.every((c) => MOVABLE_PARTICLES.includes(c)) &&
    new Set(closers).size === closers.length &&
    !raw.some((token) => token.includes(','));
  return { phrases, tail: current, movable };
}

export function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, at) =>
    permutations([...items.slice(0, at), ...items.slice(at + 1)]).map((rest) => [item, ...rest]),
  );
}

import type { VerbGroup } from '../language/conjugation.ts';
import type { Frame, Role, SpatialWord } from './contract.ts';

/**
 * Słowa strukturalne: zamknięte klasy, bez których nie da się zbudować naturalnego zdania
 * (partykuły, kopuła, zaimki, wskazywanie, położenie, liczniki). Tabela mówi, CZYM słowo jest
 * w gramatyce. Jeśli to samo słowo jest hasłem aktywnego tomu, token dostaje to hasło i jest
 * oceniany; jeśli nie, słowo jest pomocnicze: `sense: null`, `graded: false`, tłumaczenie stąd.
 */

/** Kategoria gramatyczna, drobniejsza niż `TokenKind` z kontraktu. */
export type Category =
  | 'noun'
  | 'verb'
  | 'i-adjective'
  | 'na-adjective'
  | 'particle'
  | 'copula'
  | 'auxiliary'
  | 'adverb'
  | 'numeral'
  | 'counter'
  | 'pronoun'
  | 'determiner'
  | 'question'
  | 'conjunction'
  | 'expression'
  | 'suffix';

export interface StructuralWord {
  romaji: string;
  category: Category;
  polish: string;
  /** Wyjaśnienie funkcji do warstwy gramatyki. */
  note?: string;
  /** Hasło słownika pasuje tylko wtedy, gdy jego polskie znaczenie (bez znaków diakrytycznych) zawiera ten wzór. */
  gloss?: RegExp;
  spatial?: SpatialWord;
  /** Zaimek: kogo wskazuje. */
  person?: 'self' | 'you' | 'other';
  /** kore/sore/are, kono/sono/ano, koko/soko/asoko. */
  deixis?: 'near' | 'middle' | 'far';
  /** Słowo pytające: rodzaj pytania w ramie. */
  asks?: Exclude<Frame['question'], boolean>;
  /** Rzeczownik miejsca (koko, doko) albo czasu (kyou), przydatny do wyboru roli. */
  place?: true;
  time?: true;
  animate?: boolean;
  /** Czasownik z tabeli pomocniczej: grupa odmiany. */
  group?: VerbGroup;
  /** Wartość liczebnika. */
  value?: number;
  /** Słowo ze zdań autora, którego nie ma wśród haseł tomu: nie jest „strukturalne”, tylko pomocnicze. */
  fromSentences?: true;
  /** Rzeczownik niematerialny: nie ma go w scenie i nie musi być, żeby zdanie dało się wykonać. */
  abstract?: true;
}

const w = (
  romaji: string,
  category: Category,
  polish: string,
  more: Omit<StructuralWord, 'romaji' | 'category' | 'polish'> = {},
): StructuralWord => ({
  romaji,
  category,
  polish,
  ...more,
});

/** Partykuły przypadków: co oznaczają i jaką rolę najczęściej dają rzeczownikowi. */
export const PARTICLE_NOTES: Readonly<Record<string, string>> = {
  wa: 'partykuła tematu: o tym jest zdanie',
  ga: 'partykuła podmiotu; przy suki, kirai, hoshii i wakaru oznacza rzecz, o którą chodzi',
  wo: 'partykuła dopełnienia: rzecz, na której wykonuje się czynność',
  ni: 'partykuła celu, miejsca istnienia, odbiorcy albo czasu',
  e: 'partykuła kierunku',
  de: 'partykuła miejsca działania albo narzędzia',
  no: 'partykuła przynależności: łączy dwa rzeczowniki',
  to: 'partykuła „i” albo „razem z”',
  mo: 'partykuła „też”',
  kara: 'partykuła „od”',
  made: 'partykuła „do”',
  ka: 'partykuła pytania',
  ne: 'partykuła „prawda?”',
  yo: 'partykuła podkreślenia',
  ya: 'partykuła wyliczania',
  yori: 'partykuła porównania „niż”',
  tte: 'potoczny znacznik tematu',
  dake: 'partykuła „tylko”',
  na: 'łączy przymiotnik-na z rzeczownikiem',
};

const particle = (romaji: string, polish: string): StructuralWord =>
  w(romaji, 'particle', polish, {
    note: PARTICLE_NOTES[romaji] ?? polish,
    gloss: new RegExp(`[(, ]${romaji}\\)|^${romaji}$`),
  });

const NUMBER_WORDS: ReadonlyArray<[string, number, string]> = [
  ['zero', 0, 'zero'],
  ['rei', 0, 'zero'],
  ['ichi', 1, 'jeden'],
  ['ni', 2, 'dwa'],
  ['san', 3, 'trzy'],
  ['yon', 4, 'cztery'],
  ['shi', 4, 'cztery'],
  ['go', 5, 'piec'],
  ['roku', 6, 'szesc'],
  ['nana', 7, 'siedem'],
  ['shichi', 7, 'siedem'],
  ['hachi', 8, 'osiem'],
  ['kyuu', 9, 'dziewiec'],
  ['ku', 9, 'dziewiec'],
  ['juu', 10, 'dziesiec'],
  ['hyaku', 100, 'sto'],
  ['sen', 1000, 'tysiac'],
  ['man', 10000, '10 tysiecy'],
];

const POLISH_NUMBER: Readonly<Record<number, string>> = {
  0: 'zero',
  1: 'jeden',
  2: 'dwa',
  3: 'trzy',
  4: 'cztery',
  5: 'pięć',
  6: 'sześć',
  7: 'siedem',
  8: 'osiem',
  9: 'dziewięć',
  10: 'dziesięć',
  100: 'sto',
  1000: 'tysiąc',
  10000: 'dziesięć tysięcy',
};

/** Liczniki: forma podstawowa, warianty po udźwięcznieniu i to, co liczą. */
export const COUNTERS: ReadonlyArray<{
  forms: readonly string[];
  polish: string;
  counts: 'thing' | 'person' | 'time' | 'age' | 'other';
}> = [
  { forms: ['ji'], polish: 'godzina (na zegarze)', counts: 'time' },
  { forms: ['fun', 'pun'], polish: 'minuta', counts: 'time' },
  { forms: ['jikan'], polish: 'godzin (czas trwania)', counts: 'time' },
  { forms: ['gatsu'], polish: 'miesiąc (w dacie)', counts: 'time' },
  { forms: ['nichi'], polish: 'dzień', counts: 'time' },
  { forms: ['nen'], polish: 'rok', counts: 'time' },
  { forms: ['nin'], polish: 'osób', counts: 'person' },
  { forms: ['sai'], polish: 'lat (wiek)', counts: 'age' },
  { forms: ['ko'], polish: 'sztuk (małe rzeczy)', counts: 'thing' },
  { forms: ['tsu'], polish: 'sztuk', counts: 'thing' },
  { forms: ['hon', 'pon', 'bon'], polish: 'sztuk (rzeczy podłużne)', counts: 'thing' },
  { forms: ['mai'], polish: 'sztuk (rzeczy płaskie)', counts: 'thing' },
  { forms: ['satsu'], polish: 'sztuk (książki)', counts: 'thing' },
  { forms: ['hiki', 'piki', 'biki'], polish: 'sztuk (małe zwierzęta)', counts: 'thing' },
  { forms: ['dai'], polish: 'sztuk (maszyny)', counts: 'thing' },
  { forms: ['hai', 'pai', 'bai'], polish: 'szklanek, misek', counts: 'thing' },
  { forms: ['kai'], polish: 'razy', counts: 'other' },
  { forms: ['en'], polish: 'jenów', counts: 'other' },
  { forms: ['do'], polish: 'stopni', counts: 'other' },
  { forms: ['ten'], polish: 'punktów', counts: 'other' },
  { forms: ['kagetsu'], polish: 'miesięcy (czas trwania)', counts: 'time' },
  { forms: ['shuukan'], polish: 'tygodni (czas trwania)', counts: 'time' },
  { forms: ['byou'], polish: 'sekund', counts: 'time' },
];

/** Liczebniki rodzime i zrośnięte z licznikiem, których nie da się złożyć z części. */
export const FIXED_QUANTITIES: Readonly<Record<string, { value: number; counter: string }>> = {
  yonin: { value: 4, counter: 'nin' },
  hitotsu: { value: 1, counter: 'tsu' },
  futatsu: { value: 2, counter: 'tsu' },
  mittsu: { value: 3, counter: 'tsu' },
  yottsu: { value: 4, counter: 'tsu' },
  itsutsu: { value: 5, counter: 'tsu' },
  muttsu: { value: 6, counter: 'tsu' },
  nanatsu: { value: 7, counter: 'tsu' },
  yattsu: { value: 8, counter: 'tsu' },
  kokonotsu: { value: 9, counter: 'tsu' },
  too: { value: 10, counter: 'tsu' },
  hitori: { value: 1, counter: 'nin' },
  futari: { value: 2, counter: 'nin' },
  yoji: { value: 4, counter: 'ji' },
  kuji: { value: 9, counter: 'ji' },
};

/** Części liczebnika w złożeniach: „nijuu”, „sanbyaku”, „ippai”, „hachiji”. */
const NUMBER_PARTS: ReadonlyArray<[string, number]> = [
  ['kyuu', 9],
  ['hachi', 8],
  ['shichi', 7],
  ['nana', 7],
  ['roku', 6],
  ['ichi', 1],
  ['hap', 8],
  ['has', 8],
  ['hak', 8],
  ['rop', 6],
  ['rok', 6],
  ['san', 3],
  ['yon', 4],
  ['juu', 10],
  ['jup', 10],
  ['jip', 10],
  ['hyaku', 100],
  ['byaku', 100],
  ['pyaku', 100],
  ['sen', 1000],
  ['zen', 1000],
  ['man', 10000],
  ['ip', 1],
  ['ik', 1],
  ['is', 1],
  ['ni', 2],
  ['go', 5],
  ['ku', 9],
  ['yo', 4],
];

/** Składa wartości części liczebnika: [2, 10, 5] → 25, [10, 2] → 12, [3, 100] → 300. */
export function combineNumber(values: readonly number[]): number {
  let total = 0;
  let current = 0;
  for (const v of values) {
    if (v === 10 || v === 100 || v === 1000 || v === 10000) {
      total += (current || 1) * v;
      current = 0;
    } else if (v > 10) {
      total += v;
    } else current = v;
  }
  return total + current;
}

/**
 * Formy liczebnika zrośniętego z licznikiem dla 1–10 tam, gdzie zmienia się brzmienie. Pierwsza jest
 * zwykła, następne też są poprawne. Licznika spoza tabeli gra nie poprawia.
 */
const COUNTED: Readonly<Record<string, readonly string[]>> = {
  hiki: 'ippiki nihiki sanbiki yonhiki gohiki roppiki nanahiki/shichihiki happiki/hachihiki kyuuhiki juppiki/jippiki'.split(
    ' ',
  ),
  hon: 'ippon nihon sanbon yonhon gohon roppon nanahon/shichihon happon/hachihon kyuuhon juppon/jippon'.split(' '),
  hai: 'ippai nihai sanbai yonhai gohai roppai nanahai/shichihai happai/hachihai kyuuhai juppai/jippai'.split(' '),
  fun: 'ippun nifun sanpun yonpun/yonfun gofun roppun nanafun/shichifun happun/hachifun kyuufun juppun/jippun'.split(
    ' ',
  ),
  satsu:
    'issatsu nisatsu sansatsu yonsatsu gosatsu rokusatsu nanasatsu/shichisatsu hassatsu/hachisatsu kyuusatsu jussatsu/jissatsu'.split(
      ' ',
    ),
  ko: 'ikko niko sanko yonko goko rokko nanako/shichiko hakko/hachiko kyuuko jukko/jikko'.split(' '),
  ji: 'ichiji niji sanji yoji goji rokuji shichiji/nanaji hachiji kuji juuji'.split(' '),
  nin: 'hitori futari sannin yonin gonin rokunin nananin/shichinin hachinin kyuunin/kunin juunin'.split(' '),
};
const NATIVE_COUNT = 'hitotsu futatsu mittsu yottsu itsutsu muttsu nanatsu yattsu kokonotsu too'.split(' ');

/** Liczebnik z licznikiem tak, jak się go mówi: (3, hiki) → sanbiki. null, gdy tabela tego nie obejmuje. */
export function countedForm(value: number, counter: string): string | null {
  if (counter === 'tsu') return NATIVE_COUNT[value - 1] ?? null;
  return COUNTED[counter]?.[value - 1]?.split('/')[0] ?? null;
}

/** Jedności, dziesiątki, setki… ułożone jak w liczbie: „nijuugo” tak, „niku” (2 i 9) nie. */
function wellFormed(parts: ReadonlyArray<readonly [text: string, value: number]>): boolean {
  let scale = Infinity;
  let digit = false;
  for (const [at, [text, value]] of parts.entries()) {
    if (value >= 10) {
      if (value >= scale) return false;
      // „zen” i „byaku” stoją tylko po „san”, „pyaku” po „rop” i „hap”.
      if (/^(zen|byaku)$/.test(text) && parts[at - 1]?.[0] !== 'san') return false;
      if (text === 'pyaku' && !/^(rop|hap)$/.test(parts[at - 1]?.[0] ?? '')) return false;
      scale = value;
      digit = false;
    } else {
      if (digit) return false;
      digit = true;
    }
  }
  return true;
}

const CLIPPED = /^(hap|has|hak|rop|rok|jup|jip|ip|ik|is)$/;

/**
 * Jedno słowo złożone z liczebnika i ewentualnego licznika: „nijuu” → 20, „hachiji” → 8 + ji.
 * `proper` podaje właściwą formę, gdy słowo złożono z dobrych części, ale tak się nie mówi (yonji → yoji).
 */
export function parseQuantityWord(word: string): { value: number; counter: string | null; proper?: string } | null {
  const fixed = FIXED_QUANTITIES[word];
  if (fixed) return fixed;
  const parts: Array<readonly [string, number]> = [];
  let rest = word;
  // Licznik ma pierwszeństwo przed cyfrą o tym samym początku: „san-nin”, nie „san-ni-n”.
  while (rest && !(parts.length && COUNTERS.some((c) => c.forms.includes(rest)))) {
    const part = NUMBER_PARTS.find(([text]) => rest.startsWith(text));
    if (!part) break;
    parts.push(part);
    rest = rest.slice(part[0].length);
  }
  if (!parts.length || !wellFormed(parts)) return null;
  const values = parts.map(([, value]) => value);
  const end = parts.at(-1)![0];
  const counter = rest ? (COUNTERS.find((c) => c.forms.includes(rest))?.forms[0] ?? null) : null;
  if (rest && !counter) return null;
  // Pojedyncze słowo-liczebnik („ni”, „san”) jest zwykłym hasłem, nie złożeniem; ucięty temat („rop”) sam nie stoi.
  if (!rest && (values.length < 2 || CLIPPED.test(end))) return null;
  // Dziesięć rodzimych form (hitotsu…too) stoi w tabeli powyżej; „kutsu” ani „nanaichitsu” nimi nie są.
  if (counter === 'tsu') return null;
  const value = combineNumber(values);
  const forms = counter && value <= 10 ? COUNTED[counter]?.[value - 1]?.split('/') : undefined;
  if (forms && !forms.includes(word)) {
    // „kutsu”, „yohon”: temat skrócony przy złym liczniku to raczej inne słowo niż pomyłka w liczeniu.
    if (CLIPPED.test(end) || end === 'ku' || end === 'yo') return null;
    return { value, counter, proper: forms[0]! };
  }
  return { value, counter };
}

export const polishNumber = (value: number): string => POLISH_NUMBER[value] ?? String(value);
export const counterOf = (form: string) => COUNTERS.find((c) => c.forms.includes(form)) ?? null;

export const STRUCTURAL: readonly StructuralWord[] = [
  // ── partykuły ──
  particle('wa', 'temat zdania'),
  particle('ga', 'podmiot'),
  particle('wo', 'dopełnienie'),
  particle('ni', 'cel, miejsce, czas'),
  particle('e', 'kierunek'),
  particle('de', 'miejsce działania, narzędzie'),
  particle('no', 'przynależność'),
  particle('to', 'i, razem z'),
  particle('mo', 'też'),
  particle('kara', 'od'),
  particle('made', 'do'),
  particle('ka', 'pytanie'),
  particle('ne', 'prawda?'),
  particle('yo', 'podkreślenie'),
  particle('ya', 'i (wyliczanie)'),
  particle('yori', 'niż'),
  particle('dake', 'tylko'),
  w('tte', 'particle', 'jeśli chodzi o', { note: PARTICLE_NOTES.tte ?? '' }),
  w('na', 'particle', '(łącznik przymiotnika)', { note: PARTICLE_NOTES.na ?? '' }),

  // ── kopuła i słowa, z których składają się formy ──
  w('desu', 'copula', 'być (grzecznie)', { note: 'kopuła: „jest”, forma grzeczna' }),
  w('da', 'copula', 'być (potocznie)', { note: 'kopuła: „jest”, forma potoczna' }),
  w('deshita', 'copula', 'był (grzecznie)', { note: 'kopuła w czasie przeszłym' }),
  w('datta', 'copula', 'był (potocznie)', { note: 'kopuła w czasie przeszłym, potocznie' }),
  w('ja', 'copula', '(przeczenie kopuły)', { note: 'część przeczenia „ja nai”, „ja arimasen”' }),
  w('dewa', 'copula', '(przeczenie kopuły)', { note: 'część przeczenia „dewa arimasen”' }),
  w('nai', 'auxiliary', 'nie', { note: 'przeczenie' }),
  w('nakatta', 'auxiliary', 'nie było', { note: 'przeczenie w czasie przeszłym' }),
  w('ikemasen', 'auxiliary', 'nie wolno', { note: 'część zakazu „-te wa ikemasen” i obowiązku' }),
  w('ikenai', 'auxiliary', 'nie wolno', { note: 'część zakazu, potocznie' }),
  w('narimasen', 'auxiliary', 'trzeba', { note: 'część obowiązku „-nakereba narimasen”' }),
  w('naranai', 'auxiliary', 'trzeba', { note: 'część obowiązku, potocznie' }),
  w('tsumori', 'auxiliary', 'zamiar', { note: 'po czasowniku: „planuję zrobić”' }),
  w('gozaimasu', 'auxiliary', '(bardzo grzecznie)', {
    note: 'dodaje grzeczności: arigatou gozaimasu',
    fromSentences: true,
  }),
  w('you', 'auxiliary', 'tak, żeby', { note: 'część wzorca „you ni naru”' }),
  w('deshou', 'auxiliary', 'chyba, pewnie', { note: 'przypuszczenie, grzecznie' }),
  w('darou', 'auxiliary', 'chyba, pewnie', { note: 'przypuszczenie, potocznie' }),

  // ── zaimki ──
  w('watashi', 'pronoun', 'ja', { person: 'self', animate: true }),
  w('boku', 'pronoun', 'ja (chłopięce)', { person: 'self', animate: true }),
  w('ore', 'pronoun', 'ja (męskie, potoczne)', { person: 'self', animate: true }),
  w('anata', 'pronoun', 'ty', { person: 'you', animate: true }),
  w('kare', 'pronoun', 'on', { person: 'other', animate: true }),
  w('watashitachi', 'pronoun', 'my', { person: 'self', animate: true }),

  // ── wskazywanie ──
  w('kore', 'pronoun', 'to (przy mnie)', { deixis: 'near' }),
  w('sore', 'pronoun', 'to (przy tobie)', { deixis: 'middle' }),
  w('are', 'pronoun', 'tamto', { deixis: 'far' }),
  w('kono', 'determiner', 'ten', { deixis: 'near', note: 'stoi przed rzeczownikiem: kono hon' }),
  w('sono', 'determiner', 'ten (przy tobie)', { deixis: 'middle', note: 'stoi przed rzeczownikiem: sono hon' }),
  w('ano', 'determiner', 'tamten', { deixis: 'far', note: 'stoi przed rzeczownikiem: ano hon' }),
  w('koko', 'pronoun', 'tutaj', { deixis: 'near', place: true }),
  w('soko', 'pronoun', 'tam (przy tobie)', { deixis: 'middle', place: true }),
  w('asoko', 'pronoun', 'tam (daleko)', { deixis: 'far', place: true }),

  // ── pytania ──
  w('nani', 'question', 'co', { asks: 'what', gloss: /^co\b/ }),
  w('nan', 'question', 'co', { asks: 'what', note: '„nani” przed desu i licznikami' }),
  w('dare', 'question', 'kto', { asks: 'who', animate: true }),
  w('doko', 'question', 'gdzie', { asks: 'where', place: true }),
  w('itsu', 'question', 'kiedy', { asks: 'when', time: true }),
  w('naze', 'question', 'dlaczego', { asks: 'why' }),
  w('doushite', 'question', 'dlaczego', { asks: 'why', fromSentences: true }),
  w('dou', 'question', 'jak', { asks: 'how' }),
  w('dore', 'question', 'który', { asks: 'which' }),
  w('dono', 'determiner', 'który', { asks: 'which', note: 'stoi przed rzeczownikiem: dono hon' }),
  w('donna', 'determiner', 'jaki', { asks: 'which', note: 'stoi przed rzeczownikiem: donna hon' }),
  w('ikutsu', 'question', 'ile', { asks: 'how-many' }),
  w('ikura', 'question', 'ile kosztuje', { asks: 'how-many' }),
  w('nanji', 'question', 'która godzina', { asks: 'when', time: true }),
  w('nanyoubi', 'question', 'który dzień tygodnia', { asks: 'when', time: true }),
  w('nan youbi', 'question', 'który dzień tygodnia', { asks: 'when', time: true }),
  w('nangatsu', 'question', 'który miesiąc', { asks: 'when', time: true }),
  w('nannin', 'question', 'ile osób', { asks: 'how-many' }),
  w('nanbiki', 'question', 'ile (zwierząt)', { asks: 'how-many' }),
  w('nanbon', 'question', 'ile (rzeczy podłużnych)', { asks: 'how-many' }),
  w('nansatsu', 'question', 'ile (książek)', { asks: 'how-many' }),
  w('nanmai', 'question', 'ile (rzeczy płaskich)', { asks: 'how-many' }),
  w('nanko', 'question', 'ile (małych rzeczy)', { asks: 'how-many' }),
  w('nandai', 'question', 'ile (maszyn)', { asks: 'how-many' }),
  w('nanbai', 'question', 'ile (szklanek, misek)', { asks: 'how-many' }),

  // ── położenie ──
  w('ue', 'noun', 'góra, na', { spatial: 'on', gloss: /gora|na \(/ }),
  w('shita', 'noun', 'dół, pod', { spatial: 'under', gloss: /dol|pod/ }),
  w('naka', 'noun', 'środek, w środku', { spatial: 'in', gloss: /wewnatrz|srodek|w srodku/ }),
  w('soto', 'noun', 'na zewnątrz', { spatial: 'outside', gloss: /zewnatrz/ }),
  w('mae', 'noun', 'przód, przed', { spatial: 'front', gloss: /przod|przed/ }),
  w('ushiro', 'noun', 'tył, za', { spatial: 'behind', gloss: /tyl|za\b/ }),
  w('tonari', 'noun', 'obok', { spatial: 'beside', gloss: /obok/ }),
  w('yoko', 'noun', 'bok, obok', { spatial: 'beside', gloss: /bok|obok/ }),
  w('chikaku', 'noun', 'w pobliżu', { spatial: 'near', gloss: /poblizu|blisko/ }),
  w('soba', 'noun', 'tuż obok', { spatial: 'near', gloss: /obok|poblizu/ }),
  w('migi', 'noun', 'prawa strona', { spatial: 'right', gloss: /praw/ }),
  w('hidari', 'noun', 'lewa strona', { spatial: 'left', gloss: /lew/ }),
  w('aida', 'noun', 'między', { spatial: 'between', gloss: /miedzy/ }),

  // ── liczebniki ──
  ...NUMBER_WORDS.map(([romaji, value, gloss]) =>
    w(romaji, 'numeral', polishNumber(value), { value, gloss: new RegExp(`^${gloss}\\b`) }),
  ),

  // ── przysłówki i spójniki, które bez adnotacji wyglądają jak rzeczowniki ──
  w('itsumo', 'adverb', 'zawsze'),
  w('tokidoki', 'adverb', 'czasem'),
  w('kesshite', 'adverb', 'nigdy'),
  w('hayaku', 'adverb', 'szybko'),
  w('yukkuri', 'adverb', 'powoli'),
  w('mou', 'adverb', 'już, jeszcze'),
  w('mada', 'adverb', 'jeszcze'),
  w('sukoshi', 'adverb', 'trochę'),
  w('totemo', 'adverb', 'bardzo'),
  w('takusan', 'adverb', 'dużo'),
  w('massugu', 'adverb', 'prosto'),
  w('hontou ni', 'adverb', 'naprawdę'),
  w('honto ni', 'adverb', 'naprawdę'),
  w('ato de', 'adverb', 'potem'),
  w('mae ni', 'adverb', 'wcześniej'),
  w('issho ni', 'adverb', 'razem', { fromSentences: true }),
  w('chotto', 'adverb', 'chwilę, trochę', { fromSentences: true }),
  w('zutto', 'adverb', 'cały czas, zawsze', { fromSentences: true }),
  w('sugoku', 'adverb', 'bardzo', { fromSentences: true }),
  w('sonnani', 'adverb', 'tak bardzo', { fromSentences: true }),
  w('mainichi', 'adverb', 'codziennie', { time: true, fromSentences: true }),
  w('motto', 'adverb', 'bardziej'),
  w('demo', 'conjunction', 'ale', { gloss: /ale/ }),
  w('kedo', 'conjunction', 'ale, chociaż'),
  w('dakara', 'conjunction', 'dlatego, ponieważ', { fromSentences: true }),
  w('node', 'conjunction', 'ponieważ'),
  w('soshite', 'conjunction', 'a potem'),

  // ── zwroty, które stoją same albo na początku zdania ──
  ...(
    [
      ['hai', 'tak', /^tak/],
      ['ee', 'tak', /^tak/],
      ['iie', 'nie', /^nie/],
      ['arigatou', 'dziękuję', undefined],
      ['sumimasen', 'przepraszam', undefined],
      ['gomen nasai', 'przepraszam', undefined],
      ['konnichiwa', 'dzień dobry', undefined],
      ['ohayou', 'dzień dobry (rano)', undefined],
      ['konbanwa', 'dobry wieczór', undefined],
      ['oyasumi', 'dobranoc', undefined],
      ['sayounara', 'do widzenia', undefined],
      ['hajimemashite', 'miło mi', undefined],
      ['itadakimasu', 'smacznego (przed jedzeniem)', undefined],
      ['gochisousama', 'dziękuję za posiłek', undefined],
      ['ittekimasu', 'wychodzę', undefined],
      ['itterasshai', 'idź i wróć', undefined],
      ['tadaima', 'wróciłem', undefined],
      ['okaerinasai', 'witaj w domu', undefined],
      ['moshi moshi', 'halo', undefined],
      ['ganbare', 'trzymaj się', undefined],
      ['uso', 'kłamstwo, serio?', undefined],
      ['dozo yoroshiku', 'miło mi poznać', undefined],
    ] as const
  ).map(([romaji, polish, gloss]) => w(romaji, 'expression', polish, gloss ? { gloss } : {})),
  w('kudasai', 'auxiliary', 'proszę', { note: 'po formie -te: prośba; po rzeczowniku z „wo”: „poproszę”' }),
  w('onegaishimasu', 'auxiliary', 'poproszę', {
    note: 'po rzeczowniku z „wo”: uprzejma prośba o rzecz',
    fromSentences: true,
  }),

  // ── słowa ze zdań i tabel autora, których nie ma wśród haseł Tomu I ──
  w('koto', 'noun', 'sprawa, rzecz (niematerialna)', { fromSentences: true, abstract: true }),
  w('ato', 'noun', 'potem, po', { time: true }),
  w('mata', 'adverb', 'znowu, jeszcze raz'),
  w('okaasan', 'noun', 'mama (grzecznie)', { animate: true, fromSentences: true }),
  w('daisuki', 'na-adjective', 'uwielbiać', {}),
  w('nara', 'conjunction', 'jeśli'),
  w('san', 'suffix', 'pan, pani', { gloss: /przyrostek/ }),
  w('kun', 'suffix', '(przyrostek: chłopak, młodszy)', { gloss: /przyrostek/ }),
  w('chan', 'suffix', '(przyrostek zdrobniały)', { gloss: /przyrostek/ }),
  w('kan', 'suffix', 'przez (czas trwania)', { gloss: /czas trwania/ }),
  w('sama', 'suffix', '(przyrostek z szacunkiem)', { gloss: /przyrostek/ }),
  w('tsukue', 'noun', 'biurko', { fromSentences: true }),
  w('shiai', 'noun', 'mecz', { fromSentences: true }),
  w('egao', 'noun', 'uśmiech', { fromSentences: true }),
  w('mune', 'noun', 'pierś, serce', { fromSentences: true }),
  w('tabi', 'noun', 'raz, za każdym razem', { fromSentences: true }),
  w('ongaku', 'noun', 'muzyka', { fromSentences: true, abstract: true }),
  w('dokidoki', 'noun', 'bicie serca', { fromSentences: true }),
  w('nigate', 'na-adjective', 'słaba strona, nie odpowiada mi', { fromSentences: true }),
  w('tokui', 'na-adjective', 'mocna strona, dobrze mi idzie', { fromSentences: true }),
  w('fushigi', 'na-adjective', 'dziwny, tajemniczy', { fromSentences: true }),
  w('tamaranai', 'i-adjective', 'nie do wytrzymania', { fromSentences: true }),
  w('yasumu', 'verb', 'odpoczywać', { group: 'G1', fromSentences: true }),
  w('oyogu', 'verb', 'pływać', { group: 'G1', fromSentences: true }),
  w('furu', 'verb', 'padać (deszcz, śnieg)', { group: 'G1', fromSentences: true, gloss: /pada/ }),
  w('saku', 'verb', 'kwitnąć', { group: 'G1', fromSentences: true }),
  w('noboru', 'verb', 'wspinać się', { group: 'G1', fromSentences: true }),
  w('taosu', 'verb', 'pokonać', { group: 'G1', fromSentences: true }),
  w('tsukau', 'verb', 'używać', { group: 'G1', fromSentences: true }),
  w('au', 'verb', 'spotkać się', { group: 'G1', fromSentences: true }),
  w('akirameru', 'verb', 'poddać się, porzucić', { group: 'G2', fromSentences: true }),
  w('yurusu', 'verb', 'wybaczyć', { group: 'G1', fromSentences: true }),
  w('kurau', 'verb', 'przyjąć (cios)', { group: 'G1', fromSentences: true }),
  w('tokimeku', 'verb', 'drżeć z emocji', { group: 'G1', fromSentences: true }),
  w('tsukiau', 'verb', 'chodzić z kimś', { group: 'G1', fromSentences: true }),
  w('kimaru', 'verb', 'być ustalonym', { group: 'G1', fromSentences: true }),
  w('naru', 'verb', 'stawać się', { group: 'G1', fromSentences: true }),
  w('dekiru', 'verb', 'móc, umieć', { group: 'G2', fromSentences: true }),
];

/** Rola, którą partykuła daje rzeczownikowi, gdy nic innego jej nie rozstrzyga. */
export const DEFAULT_ROLE: Readonly<Record<string, Role>> = {
  wo: 'object',
  e: 'destination',
  to: 'companion',
  kara: 'origin',
  made: 'limit',
};

export const SENTENCE_FINAL: ReadonlySet<string> = new Set(['ka', 'ne', 'yo']);
/** Partykuły, które mogą stać po innej partykule: ni wa, ni mo, de wa, kara mo. */
export const TOPIC_PARTICLES: ReadonlySet<string> = new Set(['wa', 'mo', 'tte']);
export const CASE_PARTICLES: ReadonlySet<string> = new Set([
  'ga',
  'wo',
  'ni',
  'e',
  'de',
  'to',
  'kara',
  'made',
  'yori',
  'ya',
  'dake',
]);

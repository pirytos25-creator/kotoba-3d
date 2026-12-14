import type { VerbForm } from '../language/conjugation.ts';
import { foldPolish, type Lexicon, type Sense } from '../lexicon/lexicon.ts';

/**
 * Tablice pomocnicze generatora. Nie dodają słów do materiału: służą do rozpoznania haseł autora
 * (liczebniki, dni tygodnia, partykuły) i do podania tłumaczenia słowom pomocniczym, które
 * występują w zdaniach autora, ale nie są hasłami w aktywnym zakresie.
 */

/** Partykuły i ich funkcja słowami autora (Tom I, gramatyka, punkt 2). */
export const PARTICLE_GLOSS: Readonly<Record<string, string>> = {
  wa: 'temat zdania',
  ga: 'podmiot',
  wo: 'dopełnienie bliższe',
  ni: 'cel, czas, miejsce',
  e: 'kierunek',
  de: 'miejsce działania, narzędzie',
  no: 'przynależność',
  to: 'i, razem z',
  ka: 'pytajnik',
  ne: 'prawda?',
  yo: 'emfaza',
  mo: 'też',
  kara: 'od',
  made: 'do',
};

/** Partykuły, po których kończy się fraza (rzeczownik z partykułą) w prostym zdaniu. */
export const PHRASE_PARTICLES: readonly string[] = ['wa', 'ga', 'wo', 'ni', 'de', 'kara', 'made', 'e', 'to', 'mo'];

/** Frazy z tymi partykułami można w prostym zdaniu zamienić miejscami bez zmiany znaczenia. */
export const MOVABLE_PARTICLES: readonly string[] = ['wa', 'ga', 'wo', 'ni', 'de', 'kara', 'made', 'e'];

/**
 * Dla partykuły ze zdania autora: partykuły, które w tym samym miejscu na pewno nie dadzą zdania
 * o tym samym znaczeniu. Lista jest celowo krótka. „wa” i „mo” zastępują niemal każdą partykułę,
 * „ni” bywa wymienne z „e”, „de”, „kara”, „to”, a „ga” z „wo”, więc te pary nigdy nie są
 * dla siebie błędną odpowiedzią. Tak samo „de” z „to” (minna de / minna to) i „no” z „kara”
 * (kare no shisen / kare kara shisen). Dla „ni” i „mo” bezpiecznej listy nie ma: takich luk się nie tworzy.
 */
export const SAFE_PARTICLE_DISTRACTORS: Readonly<Record<string, readonly string[]>> = {
  wo: ['to', 'made', 'no'],
  wa: ['to', 'kara', 'made', 'no'],
  ga: ['to', 'made', 'e'],
  de: ['made', 'no'],
  to: ['wo', 'kara', 'made', 'no', 'e'],
  kara: ['to', 'made'],
  made: ['to', 'kara'],
  e: ['to', 'kara'],
  no: ['wo', 'ni', 'de', 'made', 'e'],
};

/** Słowa pomocnicze ze zdań autora, które nie są hasłami Tomu I. Pokazywane z tłumaczeniem, nigdy oceniane. */
export const HELPER_GLOSS: Readonly<Record<string, string>> = {
  desu: 'jest (grzecznie)',
  deshita: 'był, było (grzecznie)',
  da: 'jest (potocznie)',
  kudasai: 'proszę',
  ue: 'na, nad',
  shita: 'pod',
  naka: 'w środku',
  kono: 'ten',
  sono: 'ten (przy tobie)',
  ano: 'tamten',
  kore: 'to',
  sore: 'to (przy tobie)',
  are: 'tamto',
  watashi: 'ja',
  anata: 'ty',
  nan: 'co',
  koko: 'tutaj',
  ji: 'godzina (o godz.)',
  arimasu: 'jest (o rzeczach)',
  imasu: 'jest (o żywych)',
};

/** Nazwy form czasownika po polsku, zgodne ze ściągawką autora (Tom I, gramatyka, punkty 4 i 7). */
export const FORM_NAMES: Readonly<Partial<Record<VerbForm, string>>> = {
  masu: 'teraźniejsza grzeczna (-masu)',
  mashita: 'przeszła grzeczna (-mashita)',
  masen: 'przecząca grzeczna (-masen)',
  masenDeshita: 'przecząca przeszła grzeczna (-masen deshita)',
  te: 'forma -te',
  ta: 'przeszła potoczna (-ta)',
  tai: 'chęć (-tai)',
  potential: 'możliwość („mogę”)',
};

export const ASKED_FORMS = Object.keys(FORM_NAMES) as VerbForm[];

const NUMERALS: ReadonlyArray<readonly [value: number, polish: string, ...romaji: string[]]> = [
  [1, 'jeden', 'ichi'],
  [2, 'dwa', 'ni'],
  [3, 'trzy', 'san'],
  [4, 'cztery', 'yon', 'shi'],
  [5, 'piec', 'go'],
  [6, 'szesc', 'roku'],
  [7, 'siedem', 'nana', 'shichi'],
  [8, 'osiem', 'hachi'],
  [9, 'dziewiec', 'kyuu', 'ku'],
  [10, 'dziesiec', 'juu'],
  [11, 'jedenascie', 'juuichi'],
  [12, 'dwanascie', 'juuni'],
];

/** Godziny czytane regularnie: liczebnik + „ji”. Cztery, siedem i dziewięć mają osobne odczyty (yoji, shichiji, kuji). */
export const REGULAR_HOURS: ReadonlyArray<readonly [hour: number, numeral: string]> = [
  [1, 'ichi'],
  [2, 'ni'],
  [3, 'san'],
  [5, 'go'],
  [6, 'roku'],
  [8, 'hachi'],
  [10, 'juu'],
  [11, 'juuichi'],
  [12, 'juuni'],
];

const WEEKDAYS: ReadonlyArray<readonly [polish: string, romaji: string]> = [
  ['poniedzialek', 'getsu youbi'],
  ['wtorek', 'ka youbi'],
  ['sroda', 'sui youbi'],
  ['czwartek', 'moku youbi'],
  ['piatek', 'kin youbi'],
  ['sobota', 'do youbi'],
  ['niedziela', 'nichi youbi'],
];

const RELATIVE_DAYS: ReadonlyArray<readonly [offset: number, polish: string, romaji: string]> = [
  [-2, 'przedwczoraj', 'ototoi'],
  [-1, 'wczoraj', 'kinou'],
  [0, 'dzis', 'kyou'],
  [1, 'jutro', 'ashita'],
  [2, 'pojutrze', 'asatte'],
];

/** Hasło autora o tym zapisie, którego polskie znaczenie zaczyna się podanym słowem. Odsiewa homonimy („ni”: dwa, nie partykuła). */
function entryFor(lexicon: Lexicon, romaji: string, polishStart: string): Sense[] {
  return lexicon.lookup(romaji).filter((s) =>
    foldPolish(s.polish.replace(/\([^)]*\)/g, ' '))
      .split(' ')
      .at(0)
      ?.startsWith(polishStart),
  );
}

export interface Numeral {
  value: number;
  sense: Sense;
}

export function numerals(lexicon: Lexicon): Numeral[] {
  return NUMERALS.flatMap(([value, polish, ...romaji]) =>
    romaji.flatMap((r) => entryFor(lexicon, r, polish).map((sense) => ({ value, sense }))),
  );
}

/** Dni tygodnia: indeks 0 = poniedziałek. */
export function weekdays(lexicon: Lexicon): Array<{ index: number; sense: Sense }> {
  return WEEKDAYS.flatMap(([polish, romaji], index) =>
    entryFor(lexicon, romaji, polish).map((sense) => ({ index, sense })),
  );
}

/** Wczoraj, dziś, jutro i sąsiedzi: przesunięcie w dniach względem dzisiaj. */
export function relativeDays(lexicon: Lexicon): Array<{ offset: number; sense: Sense }> {
  return RELATIVE_DAYS.flatMap(([offset, polish, romaji]) =>
    entryFor(lexicon, romaji, polish).map((sense) => ({ offset, sense })),
  );
}

/**
 * Hasło, które jest partykułą o tym zapisie. Z adnotacjami decyduje część mowy; bez nich zapis
 * autora, który przy partykułach podaje ją w nawiasie: „Miejsce/cel (ni)”, „Tylko (z przeczeniem, shika)”.
 */
export function particleSenses(lexicon: Lexicon, romaji: string): Sense[] {
  const found = lexicon.lookup(romaji);
  const tagged = found.filter((s) => s.pos === 'particle');
  if (tagged.length > 0) return tagged;
  const inBrackets = new RegExp(`\\((?:[^)]*[ ,])?${romaji}\\)`, 'i');
  return found.filter((s) => inBrackets.test(s.polish));
}

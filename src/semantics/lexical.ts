import type { VerbGroup } from '../language/conjugation.ts';
import {
  ADJECTIVE_INFLECTIONS,
  inflectAdjective,
  misconjugations,
  verbParadigm,
  type AdjectiveInflection,
  type Misconjugation,
  type VerbInflection,
} from '../language/inflection.ts';
import { kanaKey, romajiToKana, spellingVariants } from '../language/romaji.ts';
import type { PartOfSpeech } from '../lexicon/annotations.ts';
import { foldPolish, type Lexicon, type Sense } from '../lexicon/lexicon.ts';
import { STRUCTURAL, type Category, type StructuralWord } from './structural.ts';

/**
 * Indeks form: każde słowo, które silnik potrafi rozpoznać, z każdą swoją formą odmiany.
 * Budowany raz przy tworzeniu silnika. Hasła słownika mają pierwszeństwo przed tabelą słów
 * strukturalnych; tabela daje tylko kategorię gramatyczną i tłumaczenie słów spoza tomów.
 */

/** Słowo w sensie gramatycznym: hasło (z duplikatami autora) albo słowo pomocnicze z tabeli. */
export interface Lexeme {
  key: string;
  category: Category;
  /** Hasło główne (kanoniczne); null = słowo pomocnicze spoza aktywnych tomów. */
  sense: Sense | null;
  /** Wszystkie identyfikatory tego samego słowa: hasło i jego duplikaty w dokumencie. */
  ids: readonly string[];
  word: StructuralWord | null;
  /** Postać słownikowa: czasownik w formie słownikowej, przymiotnik-na bez „na”. */
  base: string;
  polish: string;
  group: VerbGroup | null;
  /** Czym przymiotnik-na łączy się z rzeczownikiem. */
  linker: 'na' | 'no' | null;
  /** Całe wyrażenie („suki desu”, „sou desu ka”): pasuje tylko jako całe zdanie. */
  phrase: boolean;
  time: boolean;
  place: boolean;
  animate: boolean | null;
  /** Rzeczownik wyjęty z hasła „X suru” (benkyou z benkyou suru). */
  derived: boolean;
  /** false: pojęcie niematerialne (nihongo, anime), którego nie szuka się w scenie; null: nie wiadomo. */
  concrete: boolean | null;
}

export interface Reading {
  lexeme: Lexeme;
  verb: { inflection: VerbInflection; potential: boolean } | null;
  adjective: AdjectiveInflection | null;
  /** Słowo wpisano innym zapisem tej samej długiej samogłoski (koohii / kouhii). */
  variant: boolean;
}

export interface WrongForm {
  lexeme: Lexeme;
  mistake: Misconjugation;
}

export interface LexIndex {
  /** Najdłuższa forma w słowach, którą warto próbować wewnątrz zdania. */
  maxWords: number;
  /** Najdłuższe wyrażenie w słowach (dopasowanie całego zdania). */
  maxPhraseWords: number;
  exact(words: readonly string[]): readonly Reading[];
  loose(words: readonly string[]): readonly Reading[];
  wrong(words: readonly string[]): readonly WrongForm[];
  /** Pomyłki w odmianie, które dają formę innego, istniejącego słowa (ikite: żyjąc, a miało być „itte”). */
  mistaken(words: readonly string[]): readonly WrongForm[];
  /** Znane słowa, od których wpisane różni się zgubioną długą samogłoską albo podwójną spółgłoską. */
  respell(word: string): string[];
  lexemeOf(senseId: string): Lexeme | undefined;
  /** Słowo z tabeli strukturalnej: hasło, jeśli jest w słowniku, inaczej słowo pomocnicze. */
  structural(romaji: string): Lexeme | undefined;
  known(words: readonly string[]): boolean;
}

const wordKeys = new Map<string, string>();
/** Klucz brzmienia jednego słowa. Zrównuje „wo” z „o”, „ji” z „di” i zapisy Hepburna z kunrei. */
export function wordKey(word: string): string {
  let key = wordKeys.get(word);
  if (key === undefined) {
    key = kanaKey(romajiToKana(word));
    if (wordKeys.size < 200_000) wordKeys.set(word, key);
  }
  return key;
}

export const spanKey = (words: readonly string[]): string => words.map(wordKey).join(' ');

/** Różne zapisy tej samej długiej samogłoski: „ou” i „oo”, „ei” i „ee”. */
export const looseKey = (key: string): string =>
  key.replace(/([おこごそぞとどのほぼぽもよろょ])う/g, '$1お').replace(/([えけげせぜてでねへべぺめれ])い/g, '$1え');

const POS_CATEGORY: Readonly<Record<PartOfSpeech, Category>> = {
  verb: 'verb',
  noun: 'noun',
  'i-adjective': 'i-adjective',
  'na-adjective': 'na-adjective',
  adverb: 'adverb',
  particle: 'particle',
  numeral: 'numeral',
  counter: 'counter',
  pronoun: 'pronoun',
  demonstrative: 'pronoun',
  question: 'question',
  conjunction: 'conjunction',
  expression: 'expression',
};

/** Miejsca i istoty żywe Tomu I: używane tylko wtedy, gdy hasło nie ma jeszcze adnotacji. */
const PLACES = new Set(
  (
    'heya daidokoro ofuro toire shinshitsu ima niwa ie uchi gakkou mise eki machi kuni nihon umi yama kawa mori resutoran basho ' +
    'michi hama shima mizuumi nohara tani danjon isekai chuushajou tatemono kaidan yuka tenjou kabe sora'
  ).split(' '),
);
const ANIMATES = new Set(
  (
    'hito onna otoko kodomo tomodachi sensei gakusei chichi haha ryoushin ani otouto ane imouto sofu sobo musuko musume otto tsuma ' +
    'kareshi kanojo oji oba senpai kouhai yuusha akuma tenshi ryuu akachan otokonoko onnanoko otona shinseki wakamono joushi shain ' +
    'riidaa rinjin doubutsu inu neko uma kuma tora hebi konchuu maou senshi hime kishi monsutaa bosu shishou deshi teki mikata ninja ' +
    'samurai aidoru seiyuu kazoku'
  ).split(' '),
);

/** Czasowniki, którym zapis autora nie daje grupy odmiany, choć się odmieniają (chigau → chigaimasu). */
const VERB_GROUPS: Readonly<Record<string, VerbGroup>> = { chigau: 'G1' };

/** Nazwy zwierząt, które są też nazwami jedzenia: o żywym mówi się „iru”, o daniu „aru”. */
const FOOD_OR_ALIVE = new Set('sakana tori ebi kani ika tako kai niwatori maguro sake'.split(' '));

const PROPER = /^(Japonia|Polska|Tokio|Walentynki)/;
const CONCRETE_KINDS: ReadonlySet<string> = new Set(['object', 'food', 'drink', 'living', 'person', 'place', 'body']);
const HINT_FORMS: ReadonlySet<string> = new Set(['dictionary', 'masu', 'mashita', 'masen', 'te', 'ta', 'nai', 'tai']);
const FINITE_FORMS: ReadonlySet<string> = new Set(['masu', 'mashita', 'masen', 'mashou', 'ta', 'tai']);
/** Polskie znaczenie do pokazania w zdaniu: bez nawiasów autora, małą literą. */
export function cleanPolish(polish: string): string {
  const text = polish
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[?!]+$/, '')
    .trim();
  // „Słuchać/Pytać”: druga odpowiedź też małą literą, bo stoi w środku zdania.
  const shown = (text || polish.trim()).replace(/\/\s*\p{Lu}(?=\p{Ll})/gu, (m) => m.toLowerCase());
  return PROPER.test(shown) ? shown : shown.charAt(0).toLowerCase() + shown.slice(1);
}

const FUNCTION_INSIDE =
  /^(wo|ga|ni|wa|de|no|to|ka|yo|ne|mo|ja|desu|da|kudasai|shimasu|shimasen|imasu|ite|itai|suki|aru|iru|nai)$/;
const POLISH_ADJECTIVE = /[bcćdfghjklłmnńprsśtwzźż][yi]$/;

interface Draft {
  category: Category;
  word: StructuralWord | null;
  linker: 'na' | 'no' | null;
  phrase: boolean;
  time: boolean;
  place: boolean;
  animate: boolean | null;
}

const stripLinker = (form: string): string => form.replace(/ (na|no)$/, '');

/** Wiersz tabeli strukturalnej pasujący do hasła: ten sam zapis i, jeśli wiersz tego wymaga, to samo znaczenie. */
function structuralRow(sense: Sense, rows: ReadonlyMap<string, StructuralWord[]>): StructuralWord | null {
  const gloss = foldPolish(sense.polish);
  for (const form of sense.forms)
    for (const row of rows.get(form) ?? []) {
      if (row.gloss && !row.gloss.test(gloss) && !row.gloss.test(sense.polish.toLowerCase())) continue;
      // Hasło o tym samym zapisie, ale innej naturze (shika: jeleń), nie jest słowem strukturalnym.
      if (row.category === 'particle' && !row.gloss) continue;
      return row;
    }
  return null;
}

function categorize(sense: Sense, annotated: boolean, rows: ReadonlyMap<string, StructuralWord[]>): Draft {
  const row = structuralRow(sense, rows);
  const forms = sense.forms;
  const first = forms[0] ?? '';
  const words = first.split(' ');
  const section = sense.entry.section;
  const linker = forms.some((f) => f.endsWith(' na')) ? 'na' : forms.some((f) => f.endsWith(' no')) ? 'no' : null;
  const draft: Draft = {
    category: 'noun',
    word: row,
    linker: null,
    phrase: false,
    time: row?.time === true || (annotated ? sense.kind === 'time' : section === 7),
    place: row?.place === true || (annotated ? sense.kind === 'place' : forms.some((f) => PLACES.has(f))),
    animate:
      row?.animate ??
      (annotated
        ? sense.kind === 'person' || (sense.kind === 'living' && !sense.tags.includes('roslina'))
          ? true
          : sense.kind === 'object' || sense.kind === 'food' || sense.kind === 'drink' || sense.kind === 'living'
            ? false
            : null
        : forms.some((f) => ANIMATES.has(f))
          ? true
          : null),
  };
  const closed =
    row &&
    row.category !== 'noun' &&
    row.category !== 'verb' &&
    row.category !== 'i-adjective' &&
    row.category !== 'na-adjective';
  if (forms.some((f) => FOOD_OR_ALIVE.has(f)) && sense.kind !== 'drink') draft.animate = null;
  if (sense.verbGroup || (annotated && sense.pos === 'verb' && VERB_GROUPS[first]))
    return { ...draft, category: 'verb' };
  if (closed) return { ...draft, category: row.category };
  if (annotated) {
    // Czasownik bez grupy odmiany (chigau w dziale przymiotników) nie da się odmienić: zostaje gotowym zwrotem.
    const category = sense.pos === 'verb' ? 'expression' : POS_CATEGORY[sense.pos];
    return {
      ...draft,
      category,
      linker: category === 'na-adjective' ? (linker ?? 'na') : null,
      phrase: category === 'expression' && words.length > 1,
    };
  }
  if (sense.entry.group === 'adj')
    return {
      ...draft,
      category: sense.pos === 'i-adjective' ? 'i-adjective' : 'na-adjective',
      linker: sense.pos === 'i-adjective' ? null : 'na',
    };
  if (linker === 'na' || (linker === 'no' && section === 9)) return { ...draft, category: 'na-adjective', linker };

  const glossWord = (sense.polish.split(/[\s/(]/)[0] ?? '').replace(/[^\p{L}]/gu, '').toLowerCase();
  const exclaimed = /[!?]/.test(sense.polish);
  const last = words.at(-1) ?? '';
  if (!exclaimed && /[aiuo]i$/.test(last) && POLISH_ADJECTIVE.test(glossWord) && [5, 9, 11, 12, 13].includes(section)) {
    if (words.length === 1 || (words.length === 2 && !FUNCTION_INSIDE.test(words[0] ?? '')))
      return { ...draft, category: 'i-adjective' };
  }
  if (row && row.category !== 'noun')
    return { ...draft, category: row.category, linker: row.category === 'na-adjective' ? 'na' : null };
  if (words.length > 1) {
    if (words.length === 2 && (last === 'ni' || last === 'de')) return { ...draft, category: 'adverb' };
    const inner = words.slice(1).some((x) => FUNCTION_INSIDE.test(x));
    const topic = sense.entry.topic ?? '';
    if (inner || exclaimed || (sense.volume === 1 && section === 11) || topic.startsWith('Zwroty'))
      return { ...draft, category: 'expression', phrase: true };
    return draft;
  }
  if (exclaimed || (sense.entry.topic ?? '').startsWith('Zwroty')) return { ...draft, category: 'expression' };
  // Przymiotniki z sekcji przymiotników, które nie mają końcówki -i ani „na” (onaji, ira ira): odmienia je kopuła.
  if (section === 9 && sense.volume === 1) return { ...draft, category: 'na-adjective', linker: 'na' };
  return draft;
}

export function buildIndex(lexicon: Lexicon): LexIndex {
  const rows = new Map<string, StructuralWord[]>();
  for (const row of STRUCTURAL) rows.set(row.romaji, [...(rows.get(row.romaji) ?? []), row]);

  // Tom ma adnotacje, jeśli choć jedno hasło bez grupy dostało część mowy inną niż rzeczownik: zgadywanie tak nie potrafi.
  const annotatedVolumes = new Set(
    lexicon.senses.filter((s) => s.entry.group === null && s.pos !== 'noun').map((s) => s.volume),
  );

  const exact = new Map<string, Reading[]>();
  const loose = new Map<string, Reading[]>();
  const wrong = new Map<string, WrongForm[]>();
  const romajiOf = new Map<string, string>();
  const romajiLoose = new Map<string, string>();
  const lexemes = new Map<string, Lexeme>();
  const bySense = new Map<string, Lexeme>();
  const byRow = new Map<string, Lexeme>();
  let maxWords = 1;
  let maxPhraseWords = 1;

  const add = (form: string, reading: Reading) => {
    const words = form.split(' ').filter(Boolean);
    if (!words.length) return;
    const put = (parts: string[]) => {
      const key = spanKey(parts);
      const list = exact.get(key) ?? [];
      if (
        list.some(
          (r) =>
            r.lexeme === reading.lexeme &&
            r.verb?.inflection === reading.verb?.inflection &&
            r.verb?.potential === reading.verb?.potential &&
            r.adjective === reading.adjective,
        )
      )
        return;
      list.push(reading);
      exact.set(key, list);
      const wide = looseKey(key);
      loose.set(wide, [...(loose.get(wide) ?? []), reading]);
      // Podpowiedź pisowni wskazuje tylko zwykłe formy słowa, nie każdą rzadką formę odmiany.
      if (reading.verb && (reading.verb.potential || !HINT_FORMS.has(reading.verb.inflection))) return;
      if (!romajiOf.has(key)) romajiOf.set(key, parts.join(' '));
      if (!romajiLoose.has(wide)) romajiLoose.set(wide, parts.join(' '));
    };
    put(words);
    // Hasło wielowyrazowe wpisane bez odstępu („misoshiru”) to wciąż to samo słowo.
    if (words.length > 1) put([words.join('')]);
    if (reading.lexeme.phrase) maxPhraseWords = Math.max(maxPhraseWords, words.length);
    else maxWords = Math.max(maxWords, words.length);
  };

  const addForms = (lexeme: Lexeme, forms: readonly string[]) => {
    for (const form of forms) {
      if (lexeme.category === 'verb' && lexeme.group) {
        try {
          for (const f of verbParadigm(form, lexeme.group))
            add(f.form, {
              lexeme,
              verb: { inflection: f.inflection, potential: f.potential },
              adjective: null,
              variant: false,
            });
          // Słowo pomocnicze nie tłumaczy cudzych form: „aite” (otwarte) to nie błąd w „au” (spotkać się).
          for (const mistake of lexeme.sense ? misconjugations(form, lexeme.group) : []) {
            const key = spanKey(mistake.wrong.split(' '));
            wrong.set(key, [...(wrong.get(key) ?? []), { lexeme, mistake }]);
          }
        } catch {
          // Zapis, którego nie da się odmienić według grupy (aishiteru jako G3), zostaje gotową formą.
          add(form, { lexeme, verb: null, adjective: null, variant: false });
        }
      } else if (lexeme.category === 'i-adjective') {
        try {
          for (const inflection of ADJECTIVE_INFLECTIONS)
            add(inflectAdjective(form, inflection), { lexeme, verb: null, adjective: inflection, variant: false });
        } catch {
          add(form, { lexeme, verb: null, adjective: 'plain', variant: false });
        }
      } else add(stripLinker(form), { lexeme, verb: null, adjective: null, variant: false });
    }
  };

  // ── hasła słownika ──
  for (const sense of lexicon.senses) {
    const canonical = lexicon.get(sense.canonicalId) ?? sense;
    let lexeme = lexemes.get(canonical.id);
    if (!lexeme) {
      const draft = categorize(canonical, annotatedVolumes.has(canonical.volume), rows);
      const first = canonical.forms[0] ?? canonical.base;
      lexeme = {
        key: canonical.id,
        category: draft.category,
        sense: canonical,
        ids: [canonical.id, ...canonical.duplicates].sort(),
        word: draft.word,
        base: draft.category === 'na-adjective' ? stripLinker(first) : first,
        polish: cleanPolish(canonical.polish),
        group: canonical.verbGroup ?? (draft.category === 'verb' ? (VERB_GROUPS[first] ?? null) : null),
        linker: draft.linker,
        phrase: draft.phrase,
        time: draft.time,
        place: draft.place,
        animate: draft.animate,
        derived: false,
        concrete: annotatedVolumes.has(canonical.volume) ? CONCRETE_KINDS.has(canonical.kind) : null,
      };
      lexemes.set(canonical.id, lexeme);
    }
    bySense.set(sense.id, lexeme);
    const proposed = sense.correction?.proposed
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[?!.,…]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    addForms(lexeme, proposed && !sense.forms.includes(proposed) ? [...sense.forms, proposed] : sense.forms);
    for (const form of sense.forms)
      for (const row of rows.get(stripLinker(form)) ?? []) if (lexeme.word === row) byRow.set(row.romaji, lexeme);
  }

  // Hasło bez grupy, które brzmi jak odmieniona forma znanego czasownika (wakarimashita), jest zwrotem.
  for (const lexeme of lexemes.values()) {
    if (lexeme.category !== 'noun' || !lexeme.sense || lexeme.word || annotatedVolumes.has(lexeme.sense.volume))
      continue;
    const collides = lexeme.sense.forms.some((form) =>
      (exact.get(spanKey(form.split(' '))) ?? []).some(
        (r) => r.verb && FINITE_FORMS.has(r.verb.inflection) && r.lexeme !== lexeme,
      ),
    );
    if (collides) lexeme.category = 'expression';
  }

  // ── rzeczowniki z haseł „X suru” ──
  for (const lexeme of [...lexemes.values()]) {
    if (lexeme.category !== 'verb' || !lexeme.sense) continue;
    for (const form of lexeme.sense.forms) {
      const match = /^(\S+) suru$/.exec(form);
      if (!match?.[1]) continue;
      const noun = match[1];
      if ((exact.get(wordKey(noun)) ?? []).some((r) => !r.verb && r.lexeme.category === 'noun')) continue;
      const derived: Lexeme = {
        ...lexeme,
        key: `${lexeme.key}:noun`,
        category: 'noun',
        base: noun,
        polish: `${lexeme.polish} (rzeczownik)`,
        group: null,
        derived: true,
      };
      add(noun, { lexeme: derived, verb: null, adjective: null, variant: false });
    }
  }

  // ── słowa strukturalne i pomocnicze, których nie ma w słowniku ──
  for (const row of STRUCTURAL) {
    if (byRow.has(row.romaji)) continue;
    // Słowo jest w słowniku pod tym zapisem i w tej samej kategorii (np. czasownik „au” z Tomu II): hasło wystarcza.
    const present = (exact.get(spanKey(row.romaji.split(' '))) ?? []).find(
      (r) =>
        r.lexeme.sense &&
        !r.lexeme.derived &&
        r.lexeme.category === row.category &&
        (!r.verb || r.verb.inflection === 'dictionary') &&
        (!r.adjective || r.adjective === 'plain') &&
        (!row.gloss || row.gloss.test(foldPolish(r.lexeme.sense.polish))),
    );
    if (present) {
      byRow.set(row.romaji, present.lexeme);
      if (!present.lexeme.word) present.lexeme.word = row;
      continue;
    }
    const lexeme: Lexeme = {
      key: `aux:${row.romaji}:${row.category}`,
      category: row.category,
      sense: null,
      ids: [],
      word: row,
      base: row.romaji,
      polish: row.polish,
      group: row.group ?? null,
      linker: row.category === 'na-adjective' ? 'na' : null,
      phrase: false,
      time: row.time === true,
      place: row.place === true,
      animate: row.animate ?? null,
      derived: false,
      concrete: row.abstract ? false : null,
    };
    lexemes.set(lexeme.key, lexeme);
    byRow.set(row.romaji, lexeme);
    addForms(lexeme, [row.romaji]);
  }

  const order = (readings: readonly Reading[]): Reading[] => {
    const real = readings.some((r) => !r.lexeme.derived && r.lexeme.category === 'noun')
      ? readings.filter((r) => !r.lexeme.derived)
      : readings;
    const rank = (r: Reading) =>
      (r.verb?.potential ? 4 : 0) + (r.lexeme.sense ? 0 : 2) + (r.verb && r.verb.inflection !== 'dictionary' ? 1 : 0);
    return [...real].sort((a, b) => rank(a) - rank(b) || a.lexeme.key.localeCompare(b.lexeme.key));
  };

  return {
    maxWords,
    maxPhraseWords,
    exact: (words) => order(exact.get(spanKey(words)) ?? []),
    loose: (words) => order((loose.get(looseKey(spanKey(words))) ?? []).map((r) => ({ ...r, variant: true }))),
    wrong: (words) => (exact.has(spanKey(words)) ? [] : (wrong.get(spanKey(words)) ?? [])),
    mistaken: (words) => wrong.get(spanKey(words)) ?? [],
    respell(word) {
      const found = new Set<string>();
      for (const variant of spellingVariants(word)) {
        const key = wordKey(variant);
        const romaji = romajiOf.get(key) ?? romajiLoose.get(looseKey(key));
        if (romaji) found.add(romaji);
      }
      return [...found];
    },
    lexemeOf: (id) => bySense.get(id),
    structural: (romaji) => byRow.get(romaji),
    known: (words) => exact.has(spanKey(words)) || loose.has(looseKey(spanKey(words))),
  };
}

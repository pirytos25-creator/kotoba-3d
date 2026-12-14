import { verbStems, type VerbGroup } from './conjugation.ts';

/**
 * Pełna odmiana potrzebna tabelom gramatyki Tomu I: formy czasownika, przymiotników i kopuły.
 * Forma złożona („tabete kudasai”) to forma podstawowa czasownika („tabete”) i stały ogon („kudasai”);
 * ta sama tabela wzorców służy do budowania zdań i do ich rozpoznawania.
 */

export type VerbInflection =
  | 'dictionary'
  | 'masu'
  | 'mashita'
  | 'masen'
  | 'mashou'
  | 'te'
  | 'ta'
  | 'nai'
  | 'nakatta'
  | 'naide'
  | 'nakute'
  | 'nakereba'
  | 'tai'
  | 'takunai'
  | 'takatta'
  | 'takute'
  | 'nagara'
  | 'stem'
  | 'imperative'
  | 'volitional'
  | 'tara'
  | 'ba'
  | 'temo'
  | 'teru'
  | 'teta'
  | 'temasu';

export const VERB_INFLECTIONS: readonly VerbInflection[] = [
  'dictionary',
  'masu',
  'mashita',
  'masen',
  'mashou',
  'te',
  'ta',
  'nai',
  'nakatta',
  'naide',
  'nakute',
  'nakereba',
  'tai',
  'takunai',
  'takatta',
  'takute',
  'nagara',
  'stem',
  'imperative',
  'volitional',
  'tara',
  'ba',
  'temo',
  'teru',
  'teta',
  'temasu',
];

/** Formy, które tworzy się także od czasownika w formie potencjalnej (taberareru → taberaremasu). */
const POTENTIAL_INFLECTIONS: readonly VerbInflection[] = [
  'dictionary',
  'masu',
  'mashita',
  'masen',
  'nai',
  'nakatta',
  'ta',
  'te',
];

export type Mood =
  | 'plain'
  | 'request'
  | 'desire'
  | 'ability'
  | 'permission'
  | 'prohibition'
  | 'obligation'
  | 'attempt'
  | 'intention'
  /** -mashou, -ou: „zróbmy”. */
  | 'proposal'
  | 'command'
  /** -te kara: najpierw to, potem reszta zdania. */
  | 'sequence'
  /** -nagara: jednocześnie z resztą zdania. */
  | 'simultaneous'
  /** Sama forma -te: łączy z dalszą częścią zdania albo jest potoczną prośbą. */
  | 'connective'
  /** Formy rozpoznawane, ale poza tabelami Tomu I: -tara, -ba, -te mo, you ni naru. */
  | 'other';

export interface Features {
  tense: 'nonpast' | 'past';
  polarity: 'affirmative' | 'negative';
  aspect: 'simple' | 'progressive';
  mood: Mood;
  politeness: 'polite' | 'plain';
  /** Wzorzec sam jest pytaniem („-te mo ii desu ka”). */
  question?: true;
}

export interface VerbPattern extends Features {
  id: string;
  base: VerbInflection;
  /** Stałe słowa po czasowniku, bez spacji na początku; pusty tekst, gdy forma jest jednym słowem. */
  tail: string;
  /** Nazwa formy po polsku. */
  label: string;
}

/** Forma potencjalna jest czasownikiem grupy 2 i odmienia się dalej jak on. */
function potentialOf(verb: string, group: VerbGroup): string {
  return verbStems(verb, group).potential;
}

/** Jedno słowo: czasownik w podanej formie. `potential` buduje formę od czasownika „móc coś zrobić”. */
export function inflectVerb(verb: string, group: VerbGroup, inflection: VerbInflection, potential = false): string {
  if (potential) return inflectVerb(potentialOf(verb, group), 'G2', inflection);
  if (inflection === 'dictionary') return verb;
  const s = verbStems(verb, group);
  const na = s.nai.slice(0, -1);
  switch (inflection) {
    case 'masu':
    case 'mashita':
    case 'masen':
    case 'mashou':
    case 'tai':
    case 'takunai':
    case 'takatta':
    case 'takute':
    case 'nagara':
      return s.i + inflection;
    case 'stem':
      return s.i;
    case 'te':
      return s.te;
    case 'ta':
      return s.ta;
    case 'nai':
      return s.nai;
    case 'nakatta':
      return `${na}katta`;
    case 'naide':
      return `${s.nai}de`;
    case 'nakute':
      return `${na}kute`;
    case 'nakereba':
      return `${na}kereba`;
    case 'tara':
      return `${s.ta}ra`;
    case 'temo':
      return `${s.te}mo`;
    case 'teru':
      return `${s.te}ru`;
    case 'teta':
      return `${s.te}ta`;
    case 'temasu':
      return `${s.te}masu`;
    case 'ba':
      return verb.replace(/tsu$/, 'tu').replace(/u$/, 'eba');
    case 'imperative':
      if (group === 'G2') return `${verb.slice(0, -2)}ro`;
      if (group === 'G3')
        return verb === 'aisuru'
          ? 'aise'
          : verb.endsWith('suru')
            ? `${verb.slice(0, -4)}shiro`
            : `${verb.slice(0, -4)}koi`;
      return s.potential.slice(0, -2);
    case 'volitional': {
      if (group === 'G2') return `${verb.slice(0, -2)}you`;
      if (group === 'G3')
        return verb === 'aisuru'
          ? 'aisou'
          : verb.endsWith('suru')
            ? `${verb.slice(0, -4)}shiyou`
            : `${verb.slice(0, -4)}koyou`;
      // Temat -a zamienia się w -o: kaka(nai) → kakou, kawa(nai) → kaou. „aru” nie ma tematu -a.
      const a = s.nai.slice(0, -3);
      if (!a.endsWith('a')) return verb.replace(/u$/, 'ou');
      return `${a.replace(/wa$/, 'a').slice(0, -1)}ou`;
    }
  }
}

export interface VerbFormInfo {
  form: string;
  inflection: VerbInflection;
  potential: boolean;
}

/** Wszystkie jednowyrazowe formy czasownika, także od formy potencjalnej. Bez powtórzeń. */
export function verbParadigm(verb: string, group: VerbGroup): VerbFormInfo[] {
  const out: VerbFormInfo[] = [];
  const seen = new Set<string>();
  const add = (form: string, inflection: VerbInflection, potential: boolean) => {
    if (seen.has(form)) return;
    seen.add(form);
    out.push({ form, inflection, potential });
  };
  for (const inflection of VERB_INFLECTIONS) add(inflectVerb(verb, group, inflection), inflection, false);
  for (const inflection of POTENTIAL_INFLECTIONS) add(inflectVerb(verb, group, inflection, true), inflection, true);
  return out;
}

const F = (
  tense: Features['tense'],
  polarity: Features['polarity'],
  aspect: Features['aspect'],
  mood: Mood,
  politeness: Features['politeness'],
): Features => ({ tense, polarity, aspect, mood, politeness });

const vp = (
  id: string,
  base: VerbInflection,
  tail: string,
  label: string,
  features: Features,
  question = false,
): VerbPattern => ({
  id,
  base,
  tail,
  label,
  ...features,
  ...(question && { question: true as const }),
});

export const VERB_PATTERNS: readonly VerbPattern[] = [
  // ── stwierdzenia ──
  vp(
    'masu',
    'masu',
    '',
    'forma grzeczna -masu (teraz lub w przyszłości)',
    F('nonpast', 'affirmative', 'simple', 'plain', 'polite'),
  ),
  vp(
    'mashita',
    'mashita',
    '',
    'czas przeszły grzeczny (-mashita)',
    F('past', 'affirmative', 'simple', 'plain', 'polite'),
  ),
  vp('masen', 'masen', '', 'przeczenie grzeczne (-masen)', F('nonpast', 'negative', 'simple', 'plain', 'polite')),
  vp(
    'masenDeshita',
    'masen',
    'deshita',
    'przeczenie w czasie przeszłym (-masen deshita)',
    F('past', 'negative', 'simple', 'plain', 'polite'),
  ),
  vp(
    'dictionary',
    'dictionary',
    '',
    'forma słownikowa (teraz lub w przyszłości, potocznie)',
    F('nonpast', 'affirmative', 'simple', 'plain', 'plain'),
  ),
  vp('ta', 'ta', '', 'czas przeszły potoczny (-ta)', F('past', 'affirmative', 'simple', 'plain', 'plain')),
  vp('nai', 'nai', '', 'przeczenie potoczne (-nai)', F('nonpast', 'negative', 'simple', 'plain', 'plain')),
  vp('naiDesu', 'nai', 'desu', 'przeczenie (-nai desu)', F('nonpast', 'negative', 'simple', 'plain', 'polite')),
  vp(
    'nakatta',
    'nakatta',
    '',
    'przeczenie w czasie przeszłym, potocznie (-nakatta)',
    F('past', 'negative', 'simple', 'plain', 'plain'),
  ),
  vp(
    'nakattaDesu',
    'nakatta',
    'desu',
    'przeczenie w czasie przeszłym (-nakatta desu)',
    F('past', 'negative', 'simple', 'plain', 'polite'),
  ),

  // ── prośby, propozycje, rozkazy ──
  vp('teKudasai', 'te', 'kudasai', 'prośba (-te kudasai)', F('nonpast', 'affirmative', 'simple', 'request', 'polite')),
  vp(
    'naideKudasai',
    'naide',
    'kudasai',
    'prośba, żeby czegoś nie robić (-naide kudasai)',
    F('nonpast', 'negative', 'simple', 'request', 'polite'),
  ),
  vp(
    'naide',
    'naide',
    '',
    'potoczna prośba, żeby czegoś nie robić (-naide)',
    F('nonpast', 'negative', 'simple', 'request', 'plain'),
  ),
  vp(
    'mashou',
    'mashou',
    '',
    'propozycja „zróbmy” (-mashou)',
    F('nonpast', 'affirmative', 'simple', 'proposal', 'polite'),
  ),
  vp(
    'volitional',
    'volitional',
    '',
    'potoczna propozycja „zróbmy” (-ou, -you)',
    F('nonpast', 'affirmative', 'simple', 'proposal', 'plain'),
  ),
  vp('imperative', 'imperative', '', 'rozkaz', F('nonpast', 'affirmative', 'simple', 'command', 'plain')),

  // ── czynność w trakcie ──
  vp(
    'teImasu',
    'te',
    'imasu',
    'czynność w trakcie (-te imasu)',
    F('nonpast', 'affirmative', 'progressive', 'plain', 'polite'),
  ),
  vp(
    'teImashita',
    'te',
    'imashita',
    'czynność trwała (-te imashita)',
    F('past', 'affirmative', 'progressive', 'plain', 'polite'),
  ),
  vp(
    'teImasen',
    'te',
    'imasen',
    'czynność nie trwa (-te imasen)',
    F('nonpast', 'negative', 'progressive', 'plain', 'polite'),
  ),
  vp(
    'teImasenDeshita',
    'te',
    'imasen deshita',
    'czynność nie trwała (-te imasen deshita)',
    F('past', 'negative', 'progressive', 'plain', 'polite'),
  ),
  vp(
    'teIru',
    'te',
    'iru',
    'czynność w trakcie, potocznie (-te iru)',
    F('nonpast', 'affirmative', 'progressive', 'plain', 'plain'),
  ),
  vp(
    'teIta',
    'te',
    'ita',
    'czynność trwała, potocznie (-te ita)',
    F('past', 'affirmative', 'progressive', 'plain', 'plain'),
  ),
  vp(
    'teInai',
    'te',
    'inai',
    'czynność nie trwa, potocznie (-te inai)',
    F('nonpast', 'negative', 'progressive', 'plain', 'plain'),
  ),
  vp(
    'teru',
    'teru',
    '',
    'czynność w trakcie, skrót potoczny (-teru)',
    F('nonpast', 'affirmative', 'progressive', 'plain', 'plain'),
  ),
  vp(
    'teta',
    'teta',
    '',
    'czynność trwała, skrót potoczny (-teta)',
    F('past', 'affirmative', 'progressive', 'plain', 'plain'),
  ),
  vp(
    'temasu',
    'temasu',
    '',
    'czynność w trakcie, skrót (-temasu)',
    F('nonpast', 'affirmative', 'progressive', 'plain', 'polite'),
  ),

  // ── próba ──
  vp(
    'teMiru',
    'te',
    'miru',
    'próba „spróbuję zrobić” (-te miru)',
    F('nonpast', 'affirmative', 'simple', 'attempt', 'plain'),
  ),
  vp(
    'teMimasu',
    'te',
    'mimasu',
    'próba „spróbuję zrobić” (-te mimasu)',
    F('nonpast', 'affirmative', 'simple', 'attempt', 'polite'),
  ),
  vp(
    'teMimashita',
    'te',
    'mimashita',
    'próba w czasie przeszłym (-te mimashita)',
    F('past', 'affirmative', 'simple', 'attempt', 'polite'),
  ),
  vp(
    'teMiteKudasai',
    'te',
    'mite kudasai',
    'prośba „spróbuj zrobić” (-te mite kudasai)',
    F('nonpast', 'affirmative', 'simple', 'attempt', 'polite'),
  ),

  // ── chęć ──
  vp(
    'taiDesu',
    'tai',
    'desu',
    'chęć „chcę zrobić” (-tai desu)',
    F('nonpast', 'affirmative', 'simple', 'desire', 'polite'),
  ),
  vp('tai', 'tai', '', 'chęć, potocznie (-tai)', F('nonpast', 'affirmative', 'simple', 'desire', 'plain')),
  vp(
    'takunaiDesu',
    'takunai',
    'desu',
    'niechęć „nie chcę zrobić” (-takunai desu)',
    F('nonpast', 'negative', 'simple', 'desire', 'polite'),
  ),
  vp('takunai', 'takunai', '', 'niechęć, potocznie (-takunai)', F('nonpast', 'negative', 'simple', 'desire', 'plain')),
  vp(
    'takattaDesu',
    'takatta',
    'desu',
    'chęć w czasie przeszłym (-takatta desu)',
    F('past', 'affirmative', 'simple', 'desire', 'polite'),
  ),
  vp(
    'takatta',
    'takatta',
    '',
    'chęć w czasie przeszłym, potocznie (-takatta)',
    F('past', 'affirmative', 'simple', 'desire', 'plain'),
  ),
  vp(
    'teHoshiiDesu',
    'te',
    'hoshii desu',
    'życzenie „chcę, żeby ktoś to zrobił” (-te hoshii desu)',
    F('nonpast', 'affirmative', 'simple', 'desire', 'polite'),
  ),
  vp(
    'teHoshii',
    'te',
    'hoshii',
    'życzenie, potocznie (-te hoshii)',
    F('nonpast', 'affirmative', 'simple', 'desire', 'plain'),
  ),

  // ── pozwolenie, zakaz, obowiązek ──
  vp(
    'teMoIiDesuKa',
    'te',
    'mo ii desu ka',
    'pytanie o pozwolenie (-te mo ii desu ka)',
    F('nonpast', 'affirmative', 'simple', 'permission', 'polite'),
    true,
  ),
  vp(
    'teMoIiDesu',
    'te',
    'mo ii desu',
    'pozwolenie (-te mo ii desu)',
    F('nonpast', 'affirmative', 'simple', 'permission', 'polite'),
  ),
  vp(
    'teMoIi',
    'te',
    'mo ii',
    'pozwolenie, potocznie (-te mo ii)',
    F('nonpast', 'affirmative', 'simple', 'permission', 'plain'),
  ),
  vp(
    'temoIiDesu',
    'temo',
    'ii desu',
    'pozwolenie (-temo ii desu)',
    F('nonpast', 'affirmative', 'simple', 'permission', 'polite'),
  ),
  vp(
    'temoIi',
    'temo',
    'ii',
    'pozwolenie, potocznie (-temo ii)',
    F('nonpast', 'affirmative', 'simple', 'permission', 'plain'),
  ),
  vp(
    'teWaIkemasen',
    'te',
    'wa ikemasen',
    'zakaz (-te wa ikemasen)',
    F('nonpast', 'affirmative', 'simple', 'prohibition', 'polite'),
  ),
  vp(
    'teWaIkenai',
    'te',
    'wa ikenai',
    'zakaz, potocznie (-te wa ikenai)',
    F('nonpast', 'affirmative', 'simple', 'prohibition', 'plain'),
  ),
  vp(
    'nakerebaNarimasen',
    'nakereba',
    'narimasen',
    'obowiązek „muszę zrobić” (-nakereba narimasen)',
    F('nonpast', 'affirmative', 'simple', 'obligation', 'polite'),
  ),
  vp(
    'nakerebaNaranai',
    'nakereba',
    'naranai',
    'obowiązek, potocznie (-nakereba naranai)',
    F('nonpast', 'affirmative', 'simple', 'obligation', 'plain'),
  ),
  vp(
    'nakerebaIkemasen',
    'nakereba',
    'ikemasen',
    'obowiązek (-nakereba ikemasen)',
    F('nonpast', 'affirmative', 'simple', 'obligation', 'polite'),
  ),

  // ── zamiar i możliwość opisowa ──
  vp(
    'tsumoriDesu',
    'dictionary',
    'tsumori desu',
    'zamiar „planuję zrobić” (tsumori desu)',
    F('nonpast', 'affirmative', 'simple', 'intention', 'polite'),
  ),
  vp(
    'tsumoriDa',
    'dictionary',
    'tsumori da',
    'zamiar, potocznie (tsumori da)',
    F('nonpast', 'affirmative', 'simple', 'intention', 'plain'),
  ),
  vp(
    'tsumoriDeshita',
    'dictionary',
    'tsumori deshita',
    'zamiar w czasie przeszłym (tsumori deshita)',
    F('past', 'affirmative', 'simple', 'intention', 'polite'),
  ),
  vp(
    'naiTsumoriDesu',
    'nai',
    'tsumori desu',
    'zamiar, żeby czegoś nie robić (-nai tsumori desu)',
    F('nonpast', 'negative', 'simple', 'intention', 'polite'),
  ),
  vp(
    'kotoGaDekimasu',
    'dictionary',
    'koto ga dekimasu',
    'możliwość „umiem, mogę” (koto ga dekimasu)',
    F('nonpast', 'affirmative', 'simple', 'ability', 'polite'),
  ),
  vp(
    'kotoGaDekiru',
    'dictionary',
    'koto ga dekiru',
    'możliwość, potocznie (koto ga dekiru)',
    F('nonpast', 'affirmative', 'simple', 'ability', 'plain'),
  ),

  // ── łączenie dwóch czynności ──
  vp(
    'teKara',
    'te',
    'kara',
    'kolejność „po zrobieniu” (-te kara)',
    F('nonpast', 'affirmative', 'simple', 'sequence', 'plain'),
  ),
  vp(
    'nagara',
    'nagara',
    '',
    'jednoczesność „robiąc” (-nagara)',
    F('nonpast', 'affirmative', 'simple', 'simultaneous', 'plain'),
  ),
  vp(
    'te',
    'te',
    '',
    'forma -te (łączy czynności; sama jest potoczną prośbą)',
    F('nonpast', 'affirmative', 'simple', 'connective', 'plain'),
  ),

  // ── formy poza tabelami Tomu I: rozpoznawane, żeby nie nazywać ich błędem ──
  vp(
    'teKuremasenKa',
    'te',
    'kuremasen ka',
    'uprzejma prośba „czy możesz…?” (-te kuremasen ka)',
    F('nonpast', 'affirmative', 'simple', 'request', 'polite'),
  ),
  vp(
    'teKuremasu',
    'te',
    'kuremasu',
    'ktoś robi coś dla mnie (-te kuremasu)',
    F('nonpast', 'affirmative', 'simple', 'other', 'polite'),
  ),
  vp(
    'teKuremashita',
    'te',
    'kuremashita',
    'ktoś zrobił coś dla mnie (-te kuremashita)',
    F('past', 'affirmative', 'simple', 'other', 'polite'),
  ),
  vp(
    'teKureru',
    'te',
    'kureru',
    'ktoś robi coś dla mnie (-te kureru)',
    F('nonpast', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'teKureta',
    'te',
    'kureta',
    'ktoś zrobił coś dla mnie (-te kureta)',
    F('past', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'teKurete',
    'te',
    'kurete',
    'ktoś robi coś dla mnie, forma łącząca (-te kurete)',
    F('nonpast', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'teShimaimasu',
    'te',
    'shimaimasu',
    'czynność dokonana albo niechciana (-te shimaimasu)',
    F('nonpast', 'affirmative', 'simple', 'other', 'polite'),
  ),
  vp(
    'teShimaimashita',
    'te',
    'shimaimashita',
    'czynność dokonana albo niechciana (-te shimaimashita)',
    F('past', 'affirmative', 'simple', 'other', 'polite'),
  ),
  vp(
    'teShimau',
    'te',
    'shimau',
    'czynność dokonana albo niechciana (-te shimau)',
    F('nonpast', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'teShimatta',
    'te',
    'shimatta',
    'czynność dokonana albo niechciana (-te shimatta)',
    F('past', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp('tara', 'tara', '', 'warunek „jeśli, kiedy” (-tara)', F('nonpast', 'affirmative', 'simple', 'other', 'plain')),
  vp('ba', 'ba', '', 'warunek „jeśli” (-ba)', F('nonpast', 'affirmative', 'simple', 'other', 'plain')),
  vp('temo', 'temo', '', 'ustępstwo „nawet jeśli” (-te mo)', F('nonpast', 'affirmative', 'simple', 'other', 'plain')),
  vp('teMo', 'te', 'mo', 'ustępstwo „nawet jeśli” (-te mo)', F('nonpast', 'affirmative', 'simple', 'other', 'plain')),
  vp(
    'takute',
    'takute',
    '',
    'chęć w formie łączącej (-takute)',
    F('nonpast', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'nakute',
    'nakute',
    '',
    'przeczenie w formie łączącej (-nakute)',
    F('nonpast', 'negative', 'simple', 'other', 'plain'),
  ),
  vp(
    'nakereba',
    'nakereba',
    '',
    'warunek przeczący „jeśli nie” (-nakereba)',
    F('nonpast', 'negative', 'simple', 'other', 'plain'),
  ),
  vp('stem', 'stem', '', 'temat czasownika (przed -masu)', F('nonpast', 'affirmative', 'simple', 'other', 'plain')),
  vp(
    'youNiNaru',
    'dictionary',
    'you ni naru',
    'zmiana „zacząć coś umieć” (you ni naru)',
    F('nonpast', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'youNiNatta',
    'dictionary',
    'you ni natta',
    'zmiana „zacząłem coś umieć” (you ni natta)',
    F('past', 'affirmative', 'simple', 'other', 'plain'),
  ),
  vp(
    'youNiNarimashita',
    'dictionary',
    'you ni narimashita',
    'zmiana „zacząłem coś umieć” (you ni narimashita)',
    F('past', 'affirmative', 'simple', 'other', 'polite'),
  ),
];

const VERB_PATTERN_BY_ID = new Map(VERB_PATTERNS.map((p) => [p.id, p]));

/** Cała forma złożona: „tabete kudasai”, „iku tsumori desu”. */
export function buildVerb(verb: string, group: VerbGroup, patternId: string, potential = false): string {
  const pattern = VERB_PATTERN_BY_ID.get(patternId);
  if (!pattern) throw new Error(`Nieznany wzorzec formy czasownika: ${patternId}`);
  const word = inflectVerb(verb, group, pattern.base, potential);
  return pattern.tail ? `${word} ${pattern.tail}` : word;
}

export interface Misconjugation {
  wrong: string;
  /** Forma, którą najpewniej chciano zbudować. */
  inflection: VerbInflection;
  correct: string;
  /** Polskie wyjaśnienie, skąd wziął się błąd. */
  reason: string;
}

const MISTAKEN: readonly VerbInflection[] = ['masu', 'mashita', 'masen', 'mashou', 'te', 'ta', 'nai', 'tai', 'nagara'];

/**
 * Typowe błędne formy: czasownik odmieniony jak inna grupa, końcówka doklejona do formy słownikowej,
 * forma -te sklejona z tematu -masu. Formy, które przypadkiem są poprawne, nie trafiają na listę.
 */
export function misconjugations(verb: string, group: VerbGroup): Misconjugation[] {
  const right = new Set(verbParadigm(verb, group).map((f) => f.form));
  const out = new Map<string, Misconjugation>();
  const add = (wrong: string, inflection: VerbInflection, reason: string) => {
    if (right.has(wrong) || out.has(wrong)) return;
    out.set(wrong, { wrong, inflection, correct: inflectVerb(verb, group, inflection), reason });
  };
  const as = (other: VerbGroup, reason: string) => {
    for (const inflection of MISTAKEN) {
      try {
        add(inflectVerb(verb, other, inflection), inflection, reason);
      } catch {
        // Ten czasownik nie daje się odmienić według tamtej grupy: takiego błędu nikt nie zrobi.
      }
    }
  };
  if (group === 'G2')
    as('G1', 'forma zbudowana jak dla grupy 1, a to czasownik grupy 2: końcówka -ru odpada w całości');
  if (group === 'G1' && /[ie]ru$/.test(verb))
    as('G2', 'forma zbudowana jak dla grupy 2, a to czasownik grupy 1: -ru zmienia się, a nie odpada');
  if (group === 'G3') as('G1', 'forma zbudowana według zwykłej reguły, a to czasownik nieregularny');

  const dictionaryEndings: readonly VerbInflection[] = ['masu', 'mashita', 'masen', 'mashou', 'tai', 'te'];
  for (const inflection of dictionaryEndings)
    add(`${verb}${inflection}`, inflection, 'końcówka doklejona do formy słownikowej zamiast do tematu');

  if (group === 'G1') {
    const s = verbStems(verb, group);
    add(`${s.i}te`, 'te', 'forma -te sklejona z tematu -masu; w grupie 1 końcówka zależy od ostatniej sylaby');
    add(`${s.i}ta`, 'ta', 'forma -ta sklejona z tematu -masu; w grupie 1 końcówka zależy od ostatniej sylaby');
    add(s.te.replace(/nde$/, 'nte'), 'te', 'po -mu, -bu, -nu forma -te kończy się na -nde');
    add(s.ta.replace(/nda$/, 'nta'), 'ta', 'po -mu, -bu, -nu forma -ta kończy się na -nda');
    add(s.te.replace(/ide$/, 'ite'), 'te', 'po -gu forma -te kończy się na -ide');
  }
  return [...out.values()];
}

// ───────────── przymiotniki ─────────────

export type AdjectiveInflection = 'plain' | 'negative' | 'past' | 'negativePast' | 'adverb' | 'te';
export const ADJECTIVE_INFLECTIONS: readonly AdjectiveInflection[] = [
  'plain',
  'negative',
  'past',
  'negativePast',
  'adverb',
  'te',
];

/** Temat przymiotnika-i. „ii” odmienia się od „yoi”: yoku, yokatta. */
function adjectiveStem(base: string): string {
  if (base === 'ii' || base.endsWith(' ii') || base === 'kakkoii') return `${base.slice(0, -2)}yo`;
  if (!base.endsWith('i')) throw new Error(`Przymiotnik-i musi kończyć się na -i: ${base}`);
  return base.slice(0, -1);
}

/** Jedno słowo: przymiotnik-i w podanej formie. */
export function inflectAdjective(base: string, form: AdjectiveInflection): string {
  if (form === 'plain') return base;
  const stem = adjectiveStem(base);
  switch (form) {
    case 'negative':
      return `${stem}kunai`;
    case 'past':
      return `${stem}katta`;
    case 'negativePast':
      return `${stem}kunakatta`;
    case 'adverb':
      return `${stem}ku`;
    case 'te':
      return `${stem}kute`;
  }
}

export interface AdjectivePattern {
  id: string;
  type: 'i' | 'na';
  /** Forma słowa: dla przymiotników-na zawsze „plain”, bo odmienia się kopuła. */
  base: AdjectiveInflection;
  tail: string;
  label: string;
  tense: 'nonpast' | 'past';
  polarity: 'affirmative' | 'negative';
  politeness: 'polite' | 'plain';
  /** Forma przed rzeczownikiem albo przysłówkowa: nie jest orzeczeniem. */
  use: 'predicate' | 'attributive' | 'adverb' | 'connective';
}

const ap = (
  id: string,
  type: 'i' | 'na',
  base: AdjectiveInflection,
  tail: string,
  label: string,
  tense: 'nonpast' | 'past',
  polarity: 'affirmative' | 'negative',
  politeness: 'polite' | 'plain',
  use: AdjectivePattern['use'] = 'predicate',
): AdjectivePattern => ({ id, type, base, tail, label, tense, polarity, politeness, use });

export const ADJECTIVE_PATTERNS: readonly AdjectivePattern[] = [
  ap('polite', 'i', 'plain', 'desu', 'przymiotnik-i, teraz (-i desu)', 'nonpast', 'affirmative', 'polite'),
  ap('plain', 'i', 'plain', '', 'przymiotnik-i, forma podstawowa (-i)', 'nonpast', 'affirmative', 'plain'),
  ap('politePast', 'i', 'past', 'desu', 'przymiotnik-i, przeszłość (-katta desu)', 'past', 'affirmative', 'polite'),
  ap('past', 'i', 'past', '', 'przymiotnik-i, przeszłość potocznie (-katta)', 'past', 'affirmative', 'plain'),
  ap(
    'politeNegative',
    'i',
    'negative',
    'desu',
    'przymiotnik-i, przeczenie (-kunai desu)',
    'nonpast',
    'negative',
    'polite',
  ),
  ap('negative', 'i', 'negative', '', 'przymiotnik-i, przeczenie potocznie (-kunai)', 'nonpast', 'negative', 'plain'),
  ap(
    'politeNegativeSplit',
    'i',
    'adverb',
    'nai desu',
    'przymiotnik-i, przeczenie (-ku nai desu)',
    'nonpast',
    'negative',
    'polite',
  ),
  ap(
    'negativeSplit',
    'i',
    'adverb',
    'nai',
    'przymiotnik-i, przeczenie potocznie (-ku nai)',
    'nonpast',
    'negative',
    'plain',
  ),
  ap(
    'politeNegativeArimasen',
    'i',
    'adverb',
    'arimasen',
    'przymiotnik-i, przeczenie (-ku arimasen)',
    'nonpast',
    'negative',
    'polite',
  ),
  ap(
    'politeNegativePast',
    'i',
    'negativePast',
    'desu',
    'przymiotnik-i, przeczenie w przeszłości (-kunakatta desu)',
    'past',
    'negative',
    'polite',
  ),
  ap(
    'negativePast',
    'i',
    'negativePast',
    '',
    'przymiotnik-i, przeczenie w przeszłości potocznie (-kunakatta)',
    'past',
    'negative',
    'plain',
  ),
  ap(
    'politeNegativePastSplit',
    'i',
    'adverb',
    'nakatta desu',
    'przymiotnik-i, przeczenie w przeszłości (-ku nakatta desu)',
    'past',
    'negative',
    'polite',
  ),
  ap(
    'negativePastSplit',
    'i',
    'adverb',
    'nakatta',
    'przymiotnik-i, przeczenie w przeszłości potocznie (-ku nakatta)',
    'past',
    'negative',
    'plain',
  ),
  ap(
    'politeNegativePastArimasen',
    'i',
    'adverb',
    'arimasen deshita',
    'przymiotnik-i, przeczenie w przeszłości (-ku arimasen deshita)',
    'past',
    'negative',
    'polite',
  ),
  ap(
    'attributive',
    'i',
    'plain',
    '',
    'przymiotnik-i przed rzeczownikiem',
    'nonpast',
    'affirmative',
    'plain',
    'attributive',
  ),
  ap('adverb', 'i', 'adverb', '', 'przymiotnik-i jako przysłówek (-ku)', 'nonpast', 'affirmative', 'plain', 'adverb'),
  ap('te', 'i', 'te', '', 'przymiotnik-i w formie łączącej (-kute)', 'nonpast', 'affirmative', 'plain', 'connective'),

  ap('polite', 'na', 'plain', 'desu', 'przymiotnik-na, teraz (desu)', 'nonpast', 'affirmative', 'polite'),
  ap('plain', 'na', 'plain', 'da', 'przymiotnik-na, potocznie (da)', 'nonpast', 'affirmative', 'plain'),
  ap('politePast', 'na', 'plain', 'deshita', 'przymiotnik-na, przeszłość (deshita)', 'past', 'affirmative', 'polite'),
  ap('past', 'na', 'plain', 'datta', 'przymiotnik-na, przeszłość potocznie (datta)', 'past', 'affirmative', 'plain'),
  ap(
    'politeNegative',
    'na',
    'plain',
    'ja nai desu',
    'przymiotnik-na, przeczenie (ja nai desu)',
    'nonpast',
    'negative',
    'polite',
  ),
  ap(
    'negative',
    'na',
    'plain',
    'ja nai',
    'przymiotnik-na, przeczenie potocznie (ja nai)',
    'nonpast',
    'negative',
    'plain',
  ),
  ap(
    'politeNegativeArimasen',
    'na',
    'plain',
    'ja arimasen',
    'przymiotnik-na, przeczenie (ja arimasen)',
    'nonpast',
    'negative',
    'polite',
  ),
  ap(
    'politeNegativePast',
    'na',
    'plain',
    'ja nakatta desu',
    'przymiotnik-na, przeczenie w przeszłości (ja nakatta desu)',
    'past',
    'negative',
    'polite',
  ),
  ap(
    'negativePast',
    'na',
    'plain',
    'ja nakatta',
    'przymiotnik-na, przeczenie w przeszłości potocznie (ja nakatta)',
    'past',
    'negative',
    'plain',
  ),
  ap(
    'attributive',
    'na',
    'plain',
    'na',
    'przymiotnik-na przed rzeczownikiem (na)',
    'nonpast',
    'affirmative',
    'plain',
    'attributive',
  ),
  ap('adverb', 'na', 'plain', 'ni', 'przymiotnik-na jako przysłówek (ni)', 'nonpast', 'affirmative', 'plain', 'adverb'),
  ap(
    'te',
    'na',
    'plain',
    'de',
    'przymiotnik-na w formie łączącej (de)',
    'nonpast',
    'affirmative',
    'plain',
    'connective',
  ),
];

/** Cała forma przymiotnika: „takakatta desu”, „kirei ja nai desu”, „kirei na”. */
export function buildAdjective(base: string, type: 'i' | 'na', patternId: string): string {
  const pattern = ADJECTIVE_PATTERNS.find((p) => p.type === type && p.id === patternId);
  if (!pattern) throw new Error(`Nieznany wzorzec formy przymiotnika: ${type}/${patternId}`);
  const word = type === 'i' ? inflectAdjective(base, pattern.base) : base;
  return pattern.tail ? `${word} ${pattern.tail}` : word;
}

// ───────────── kopuła ─────────────

export interface CopulaPattern {
  id: string;
  /** Słowa kopuły: „desu”, „ja nai desu”. */
  words: string;
  label: string;
  tense: 'nonpast' | 'past';
  polarity: 'affirmative' | 'negative';
  politeness: 'polite' | 'plain';
}

const cp = (
  id: string,
  words: string,
  label: string,
  tense: 'nonpast' | 'past',
  polarity: 'affirmative' | 'negative',
  politeness: 'polite' | 'plain',
): CopulaPattern => ({ id, words, label, tense, polarity, politeness });

export const COPULA_PATTERNS: readonly CopulaPattern[] = [
  cp('desu', 'desu', 'kopuła „być”, teraz (desu)', 'nonpast', 'affirmative', 'polite'),
  cp('da', 'da', 'kopuła „być”, potocznie (da)', 'nonpast', 'affirmative', 'plain'),
  cp('deshita', 'deshita', 'kopuła „być”, przeszłość (deshita)', 'past', 'affirmative', 'polite'),
  cp('datta', 'datta', 'kopuła „być”, przeszłość potocznie (datta)', 'past', 'affirmative', 'plain'),
  cp('jaNaiDesu', 'ja nai desu', 'kopuła, przeczenie (ja nai desu)', 'nonpast', 'negative', 'polite'),
  cp('jaNai', 'ja nai', 'kopuła, przeczenie potocznie (ja nai)', 'nonpast', 'negative', 'plain'),
  cp('jaArimasen', 'ja arimasen', 'kopuła, przeczenie (ja arimasen)', 'nonpast', 'negative', 'polite'),
  cp('dewaArimasen', 'dewa arimasen', 'kopuła, przeczenie formalne (dewa arimasen)', 'nonpast', 'negative', 'polite'),
  cp('dewaNaiDesu', 'dewa nai desu', 'kopuła, przeczenie (dewa nai desu)', 'nonpast', 'negative', 'polite'),
  cp('dewaNai', 'dewa nai', 'kopuła, przeczenie potocznie (dewa nai)', 'nonpast', 'negative', 'plain'),
  cp(
    'jaNakattaDesu',
    'ja nakatta desu',
    'kopuła, przeczenie w przeszłości (ja nakatta desu)',
    'past',
    'negative',
    'polite',
  ),
  cp('jaNakatta', 'ja nakatta', 'kopuła, przeczenie w przeszłości potocznie (ja nakatta)', 'past', 'negative', 'plain'),
  cp(
    'jaArimasenDeshita',
    'ja arimasen deshita',
    'kopuła, przeczenie w przeszłości (ja arimasen deshita)',
    'past',
    'negative',
    'polite',
  ),
  cp(
    'dewaArimasenDeshita',
    'dewa arimasen deshita',
    'kopuła, przeczenie w przeszłości formalne (dewa arimasen deshita)',
    'past',
    'negative',
    'polite',
  ),
];

export function buildCopula(patternId: string): string {
  const pattern = COPULA_PATTERNS.find((p) => p.id === patternId);
  if (!pattern) throw new Error(`Nieznany wzorzec kopuły: ${patternId}`);
  return pattern.words;
}

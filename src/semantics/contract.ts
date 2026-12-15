import type { Lexicon } from '../lexicon/lexicon.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { ActionRequest, Environment, Failure, StateValue } from '../sim/types.ts';

/**
 * Kontrakt silnika zdań. Ta sama rama znaczeniowa służy w obie strony:
 * zdanie → rama → czynność w świecie, oraz czynność w świecie → rama → zdanie.
 * Silnik jest deterministyczny i lokalny: żadnego zewnętrznego modelu języka.
 */

export const ROLES = [
  'agent', // kto wykonuje (wa/ga)
  'object', // na czym (wo; ga przy suki/hoshii/potencjalnej)
  'recipient', // komu (ni)
  'destination', // dokąd (ni/e)
  'origin', // skąd, od kogo (kara)
  'location', // gdzie się dzieje (de) albo gdzie coś jest (ni)
  'instrument', // czym (de)
  'companion', // z kim (to)
  'limit', // dokąd w czasie lub przestrzeni (made)
  'time', // kiedy
  'topic', // temat inny niż wykonawca
] as const;
export type Role = (typeof ROLES)[number];

export type TokenKind =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'particle'
  | 'copula'
  | 'auxiliary'
  | 'adverb'
  | 'numeral'
  | 'counter'
  | 'pronoun'
  | 'demonstrative'
  | 'question'
  | 'conjunction'
  | 'expression'
  | 'unknown';

/** Kawałek zdania pokazywany w warstwie gramatyki. */
export interface Token {
  /** Tekst tak, jak go wpisano (już znormalizowany). */
  text: string;
  start: number;
  end: number;
  kind: TokenKind;
  /** Hasło, jeśli słowo jest w aktywnych tomach. */
  sense: string | null;
  /**
   * true: słowo należy do ocenianego zakresu. false: słowo pomocnicze (spoza zakresu albo
   * struktura gramatyczna); pokazuje się je z tłumaczeniem, ale nigdy nie ocenia.
   */
  graded: boolean;
  /** Polski odpowiednik w tym zdaniu. */
  polish: string;
  role: Role | 'predicate' | null;
  /** Forma słownikowa, jeśli token jest odmieniony. */
  dictionary: string | null;
  /** Nazwa formy po polsku, np. „prośba (-te kudasai)”. */
  form: string | null;
  /** Wyjaśnienie funkcji (partykuły, końcówki) po polsku. */
  note: string | null;
  /**
   * Pole opcjonalne: pozostałe hasła o tym samym brzmieniu, gdy znaczenia nie dało się ustalić.
   * Wtedy `sense` to pierwsze z nich, a żadne nie trafia do `Run.graded`.
   */
  homonyms?: string[];
}

export interface NounRef {
  sense: string | null;
  surface: string;
  /** Rzeczy sceny, które to słowo może nazywać, najlepsza pierwsza. Pusta lista: nie ma takiej rzeczy. */
  entities: string[];
  /** Miejsca sceny, które to słowo może nazywać. */
  rooms: string[];
  count: number | null;
  /** Przymiotniki stojące przed rzeczownikiem. */
  attributes: Array<{ sense: string | null; surface: string }>;
  possessor: NounRef | null;
  /** „teeburu no ue”: rzecz odniesienia jest w `sense`, a relacja tutaj. */
  spatial: SpatialWord | null;
}

export type SpatialWord =
  'on' | 'under' | 'in' | 'outside' | 'front' | 'behind' | 'beside' | 'near' | 'left' | 'right' | 'between';

export type Tense = 'nonpast' | 'past';
export type Polarity = 'affirmative' | 'negative';
export type Aspect = 'simple' | 'progressive';
export type Modality =
  | 'plain' // stwierdzenie
  | 'request' // -te kudasai
  | 'desire' // -tai desu, ga hoshii
  | 'ability' // forma potencjalna
  | 'permission' // -te mo ii desu ka
  | 'prohibition' // -te wa ikemasen
  | 'obligation' // -nakereba narimasen
  | 'attempt' // -te miru
  | 'intention'; // tsumori

export interface Frame {
  type: 'action' | 'existence' | 'identity' | 'property' | 'liking' | 'wanting';
  /** Czasownik lub przymiotnik orzeczenia; null przy samym „desu”. */
  predicate: { sense: string | null; dictionary: string; surface: string } | null;
  tense: Tense;
  polarity: Polarity;
  aspect: Aspect;
  modality: Modality;
  politeness: 'polite' | 'plain';
  /** false: zdanie oznajmujące; true: pytanie tak/nie; słowo: pytanie szczegółowe. */
  question: false | true | 'what' | 'who' | 'where' | 'when' | 'why' | 'how' | 'which' | 'how-many';
  roles: Partial<Record<Role, NounRef>>;
  /** Orzecznik przy „desu”: rzeczownik albo przymiotnik. */
  complement: NounRef | { sense: string | null; surface: string } | null;
  adverbs: Array<{ sense: string | null; surface: string }>;
  /** Pole opcjonalne: odcień prośby. „-mashou” to propozycja, forma rozkazująca to rozkaz. */
  nuance?: 'proposal' | 'command';
  /**
   * Pole opcjonalne: związek z następną ramą w `Parse.sequence`.
   * then: -te kara, -te · while: -nagara · but: ga, kedo · because: kara, node · and: pozostałe.
   */
  link?: 'then' | 'while' | 'and' | 'but' | 'because';
}

/** Jeden nazwany kłopot ze zdaniem, po polsku i bez straszenia. */
export interface Issue {
  /**
   * unknown-word: słowa nie ma w aktywnych tomach · other-volume: słowo jest w wyłączonym tomie
   * · particle: partykuła nie pasuje do roli · conjugation: forma czasownika lub przymiotnika jest
   * zbudowana błędnie · order: szyk · missing: brakuje części zdania · homonym: słowo ma kilka
   * znaczeń i nie wiadomo które · spelling: zapis różni się od autora w sposób zmieniający słowo
   * · agreement: słowa nie pasują do siebie znaczeniem (aru dla rzeczy, iru dla żywych).
   */
  kind:
    | 'unknown-word'
    | 'other-volume'
    | 'particle'
    | 'conjugation'
    | 'order'
    | 'missing'
    | 'homonym'
    | 'spelling'
    | 'agreement';
  /** Zakres znaków w tekście. */
  start: number;
  end: number;
  message: string;
  /** Propozycja poprawki, jeśli jest pewna. */
  suggestion: string | null;
}

export interface Parse {
  text: string;
  tokens: Token[];
  frame: Frame | null;
  issues: Issue[];
  /**
   * ok: zdanie zrozumiane · language-error: błąd języka (patrz issues) · unsupported: zdanie
   * wygląda poprawnie, ale ta konstrukcja nie jest jeszcze obsługiwana przez silnik.
   */
  status: 'ok' | 'language-error' | 'unsupported';
  /** Dosłowne polskie znaczenie zrozumianej części. */
  polish: string;
  /**
   * Pole opcjonalne: ramy wszystkich orzeczeń po kolei, gdy zdanie ma ich więcej niż jedno
   * (-te kara, -nagara, -te, „ga”). `frame` to zawsze orzeczenie główne, czyli ostatnie.
   */
  sequence?: Frame[];
  /** Pole opcjonalne: krótki powód po polsku, gdy status to „unsupported”. */
  reason?: string;
}

export type Outcome =
  /** Polecenie przyjęte: czynność się zaczęła (albo stanęła w kolejce). */
  | { status: 'executed'; requests: ActionRequest[] }
  /** Świat już jest w tym stanie. */
  | { status: 'already'; requests: ActionRequest[] }
  /** Zdanie opisowe zgodne ze światem („mado wa aite imasu”, „ringo ga arimasu”). */
  | { status: 'true'; because: string }
  /** Zdanie opisowe poprawne językowo, ale świat wygląda inaczej. */
  | { status: 'false'; because: string }
  /** Poprawne zdanie, którego w tej scenie nie da się wykonać (brak rzeczy, zła rzecz, zamknięta lodówka). */
  | { status: 'not-executable'; failure: Failure | null; because: string }
  /** Czasownik lub pojęcie bez obrazu w tej scenie: ma swoje miejsce gdzie indziej. */
  | { status: 'situational'; shownIn: string; because: string }
  /** Pytanie, na które silnik odpowiedział ze stanu świata. */
  | { status: 'answered'; answer: string; polish: string }
  /** Zdanie zrozumiane, ale nie dotyczy świata (powitanie, opinia): nic do wykonania ani sprawdzenia. */
  | { status: 'understood'; because: string }
  | { status: 'language-error' }
  | { status: 'unsupported' };

export interface Run {
  parse: Parse;
  outcome: Outcome;
  /** Hasła aktywnych tomów użyte w zdaniu. O tym, które z nich są oceniane, decyduje zakres nauki. */
  graded: string[];
  /** Słowa pomocnicze spoza aktywnych tomów (np. ue, shita, kono): pokazane z tłumaczeniem, nigdy nieoceniane. */
  auxiliary: Array<{ romaji: string; polish: string }>;
  /** Komunikat dla gracza po polsku: co się stało i dlaczego. */
  feedback: string;
}

export interface Context {
  /** Postać, która wykonuje polecenia bez podmiotu. */
  actor: string;
  /** Rzecz zaznaczona przez gracza; rozstrzyga niejednoznaczne rzeczowniki. */
  selected: string | null;
  /** Pokój, na który patrzy kamera. */
  focusRoom: string | null;
  /** Czynności zakończone w tej sesji, najnowsza na końcu: na nich sprawdza się zdania w czasie przeszłym. */
  history: ReadonlyArray<{ request: ActionRequest; verb: string | null }>;
}

export type DescribeForm = 'request' | 'nonpast' | 'progressive' | 'past' | 'negative' | 'desire';

export interface Description {
  romaji: string;
  polish: string;
  tokens: Token[];
  frame: Frame;
}

export interface SentenceEngine {
  /** Sama analiza, bez dotykania świata. */
  parse(text: string, context: Context): Parse;
  /** Analiza, powiązanie ze sceną i wykonanie albo sprawdzenie. `dryRun` niczego nie zmienia. */
  run(text: string, sim: Simulation, context: Context, options?: { dryRun?: boolean; queue?: boolean }): Run;
  /** Świat → język: zdanie opisujące czynność. null, gdy brakuje słowa w aktywnym zakresie. */
  describe(request: ActionRequest, sim: Simulation, form: DescribeForm): Description | null;
  /** Zdanie opisujące stan rzeczy („mado wa aite imasu”). */
  describeState(entity: string, sim: Simulation): Description[];
  /** Zdania o zegarze i niebie świata w tej chwili: godzina, dzień, miesiąc, pora dnia, pogoda. */
  describeSky(sim: Simulation): Description[];
  /** Zdania, które w tej chwili da się wykonać w scenie, do podpowiedzi i ćwiczeń. */
  suggest(sim: Simulation, context: Context, limit: number): Description[];
}

export interface EngineOptions {
  lexicon: Lexicon;
  /** Czasowniki bez obrazu w zwykłej scenie i miejsce, gdzie mają swoją sytuację. */
  situational?: ReadonlyArray<{ verb: string; shownIn: string }>;
  /**
   * Cechy rzeczy nazywane przymiotnikami: „akai” znaczy, że rzecz ma color = 'red'.
   * Wartość czyta się z entity.state[key], a gdy jej tam nie ma, z wzorca (state, potem look).
   */
  properties?: ReadonlyArray<PropertySpec>;
  /** Słowa, które opisują niebo i zegar świata. Bez nich silnik zna tylko godzinę i numer miesiąca. */
  sky?: ReadonlyArray<SkyFact>;
  /**
   * Pole opcjonalne: słownik wyłączonych tomów. Służy wyłącznie do nazwania słowa „other-volume”
   * zamiast „unknown-word”; słowo z tego słownika nigdy nie staje się hasłem tokenu.
   */
  inactive?: Lexicon;
}

/** Słowo o czasie albo pogodzie: kiedy jest prawdą i co w świecie ustawia. */
export interface SkyFact {
  sense: string;
  group: 'time' | 'flow' | 'weekday' | 'month' | 'season' | 'weather' | 'wind' | 'sky';
  patch: Partial<Environment>;
  holds(env: Environment): boolean;
}

/**
 * Powiązanie przymiotnika z cechą rzeczy w świecie. W polu `adjective` może też stać czasownik stanu
 * (aku: open = true); wtedy sprawdza się go w formie -te imasu: „mado wa aite imasu”.
 */
export interface PropertySpec {
  adjective: string;
  key: string;
  value: StateValue;
}

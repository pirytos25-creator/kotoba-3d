import type { Environment } from '../sim/types.ts';
import type { SkyFact } from './contract.ts';
import type { NP } from './grammar.ts';
import type { LexIndex, Lexeme } from './lexical.ts';
import { counterOf, countedForm } from './structural.ts';

/**
 * Zdania o czasie. Ten sam zegar świata odpowiada na pytania („Ima nanji desu ka?”), sprawdza
 * stwierdzenia („Ashita wa sui youbi desu”) i słucha poleceń z porą („Hachi ji ni okite kudasai”).
 * Zna też drogę z powrotem: z godziny robi zdanie.
 */

/** Słowa liczone od dziś. Formy spoza Tomu I przydają się tylko z rozszerzeniem. */
const DAY_OFFSET: Readonly<Record<string, number>> = { ototoi: -2, kinou: -1, kyou: 0, ashita: 1, asatte: 2 };
const MONTH_OFFSET: Readonly<Record<string, number>> = { sengetsu: -1, kongetsu: 0, raigetsu: 1 };
/** Grupy słów nieba, które orzekają o chwili: „jest noc”, „jest wtorek”, „jest deszcz”. */
const SPEAKING: ReadonlySet<SkyFact['group']> = new Set(['time', 'weekday', 'month', 'season', 'weather']);

const UNITS = ['', 'ichi', 'ni', 'san', 'yon', 'go', 'roku', 'shichi', 'hachi', 'ku', 'juu', 'juuichi', 'juuni'];
const TENS = ['', 'juu', 'nijuu', 'sanjuu', 'yonjuu', 'gojuu'];

export const wrap = (value: number, round: number): number => ((value % round) + round) % round;
const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const two = (value: number): string => String(value).padStart(2, '0');
export const clockText = (minute: number): string =>
  `${two(Math.floor(wrap(minute, 1440) / 60))}:${two(Math.floor(wrap(minute, 60)))}`;

/** Godzina tak, jak się ją mówi na zegarze dwunastogodzinnym: 640 → „juu ji yonjuppun”. */
export function sayClock(minute: number): string {
  const whole = Math.floor(wrap(minute, 1440));
  const hour = Math.floor(whole / 60) % 12 || 12;
  const rest = whole % 60;
  const said = `${hour === 4 ? 'yo' : UNITS[hour]!} ji`;
  if (!rest) return said;
  const tens = Math.floor(rest / 10);
  const unit = rest % 10;
  const minutes = unit
    ? `${TENS[tens]!}${countedForm(unit, 'fun')!}`
    : `${tens === 1 ? '' : TENS[tens]!.slice(0, -3)}juppun`;
  return `${said} ${minutes}`;
}

/** Czasowniki pogody: deszcz i śnieg „padają”, wiatr „wieje”. */
const WEATHER_VERBS: Readonly<Record<string, SkyFact['group']>> = { furu: 'weather', fuku: 'wind' };

/** „Ame ga futte imasu”: czy to, co pada albo wieje, dzieje się teraz w świecie; null, gdy zdanie mówi o czym innym. */
export function skyActs(
  verb: string,
  subject: NP | undefined,
  env: Environment,
  sky: readonly SkyFact[],
): boolean | null {
  const group = WEATHER_VERBS[verb];
  if (!group || !subject) return null;
  const ids = new Set(subject.head.options.flatMap((l) => l.ids));
  const facts = sky.filter((f) => f.group === group && ids.has(f.sense));
  return facts.length ? facts.some((f) => f.holds(env)) : null;
}

/** Nazwa miesiąca złożona z liczby: „rokugatsu”. Przydaje się tam, gdzie tom nie ma osobnego hasła. */
const sayMonth = (month: number): string => `${month === 4 ? 'shi' : UNITS[month]!}gatsu`;

const baseOf = (np: NP): string =>
  (np.head.lexeme?.word?.romaji ?? np.head.lexeme?.base ?? np.head.raw.text).replace('nan youbi', 'nanyoubi');
/** Liczba z licznikiem; nazwy miesięcy z Tomu II („hachigatsu”) są hasłami, ale też niosą swoją liczbę. */
const countOf = (np: NP) => np.quantity ?? (np.head.raw.quantity?.counter === 'gatsu' ? np.head.raw.quantity : null);
const counter = (np: NP): string | null => {
  const unit = countOf(np)?.counter;
  return unit ? (counterOf(unit)?.forms[0] ?? null) : null;
};

/** O czym mówi zdanie: o chwili, o dniu liczonym od dziś albo o miesiącu. */
export type When = { scope: 'now' } | { scope: 'day'; offset: number } | { scope: 'month'; offset: number };

/** Podmiot zdania o czasie; null, gdy zdanie mówi o czymś innym. Brak podmiotu znaczy „teraz”. */
export function whenOf(subject: NP | undefined): When | null {
  if (!subject) return { scope: 'now' };
  if (subject.ref.possessor || subject.ref.attributes.length) return null;
  const names = [baseOf(subject), ...subject.head.options.map((l) => l.base)];
  if (names.includes('ima')) return { scope: 'now' };
  for (const name of names) {
    if (name in DAY_OFFSET) return { scope: 'day', offset: DAY_OFFSET[name]! };
    if (name in MONTH_OFFSET) return { scope: 'month', offset: MONTH_OFFSET[name]! };
  }
  return null;
}

/** Świat w chwili, o której mówi zdanie: jutro ma inny dzień tygodnia, za miesiąc jest inny miesiąc. */
const shifted = (env: Environment, when: When): Environment => ({
  ...env,
  ...(when.scope === 'day' && { weekday: wrap(env.weekday + when.offset, 7) }),
  ...(when.scope === 'month' && { month: wrap(env.month - 1 + when.offset, 12) + 1 }),
});

export type TimeClaim =
  | { type: 'clock'; minute: number; exact: boolean }
  | { type: 'month'; month: number }
  | { type: 'sky'; facts: readonly SkyFact[] }
  | { type: 'ask'; what: 'clock' | 'weekday' | 'month' };

const skyOf = (np: NP, sky: readonly SkyFact[]): SkyFact[] => {
  const ids = new Set(np.head.options.flatMap((l: Lexeme) => l.ids));
  return sky.filter((fact) => ids.has(fact.sense) && SPEAKING.has(fact.group));
};

/** Co zdanie mówi o czasie; null, gdy orzecznik nie jest słowem o czasie ani pogodzie. */
export function claimOf(complement: NP, nps: readonly NP[], when: When, sky: readonly SkyFact[]): TimeClaim | null {
  if (complement.kind === 'question') {
    const asked = baseOf(complement);
    if (asked === 'nanji') return { type: 'ask', what: 'clock' };
    if (asked === 'nanyoubi') return { type: 'ask', what: 'weekday' };
    if (asked === 'nangatsu') return { type: 'ask', what: 'month' };
    if (asked === 'nan' || asked === 'nani') {
      if (when.scope === 'day') return { type: 'ask', what: 'weekday' };
      if (when.scope === 'month') return { type: 'ask', what: 'month' };
    }
    return null;
  }
  if (complement.ref.possessor || complement.ref.attributes.length) return null;
  const quantity = countOf(complement);
  if (quantity) {
    const unit = counter(complement);
    if (unit === 'ji') return { type: 'clock', minute: quantity.value * 60, exact: false };
    if (unit === 'gatsu') return { type: 'month', month: quantity.value };
    if (unit !== 'fun') return null;
    const hour = nps.find((np) => np !== complement && counter(np) === 'ji');
    return hour?.quantity ? { type: 'clock', minute: hour.quantity.value * 60 + quantity.value, exact: true } : null;
  }
  const facts = skyOf(complement, sky);
  return facts.length ? { type: 'sky', facts } : null;
}

export interface TimeReply {
  /** Prawda, fałsz albo null, gdy świat tego nie wie. */
  value: boolean | null;
  because: string;
  /** Pełne zdanie odpowiedzi na pytanie szczegółowe. */
  answer?: { romaji: string; polish: string };
}

const SUBJECT: Readonly<Record<string, readonly [romaji: string, polish: string]>> = {
  now: ['Ima', 'Teraz'],
  'day-2': ['Ototoi', 'Przedwczoraj'],
  'day-1': ['Kinou', 'Wczoraj'],
  day0: ['Kyou', 'Dzisiaj'],
  day1: ['Ashita', 'Jutro'],
  day2: ['Asatte', 'Pojutrze'],
  'month-1': ['Sengetsu', 'Zeszły miesiąc'],
  month0: ['Kongetsu', 'Ten miesiąc'],
  month1: ['Raigetsu', 'Przyszły miesiąc'],
};
const subjectOf = (when: When) => SUBJECT[when.scope === 'now' ? 'now' : `${when.scope}${when.offset}`]!;

/** Ile minut może minąć, zanim gracz dopisze zdanie o godzinie, którą widzi na tarczy. */
const SLACK = 2;

/** Zestawia zdanie z zegarem świata. */
export function weigh(
  claim: TimeClaim,
  when: When,
  now: Environment,
  deps: { sky: readonly SkyFact[]; index: LexIndex },
): TimeReply {
  const env = shifted(now, when);
  const word = (fact: SkyFact | undefined): Lexeme | undefined => fact && deps.index.lexemeOf(fact.sense);
  const current = (group: SkyFact['group']): Lexeme | undefined =>
    deps.sky.flatMap((f) => (f.group === group && f.holds(env) ? (word(f) ?? []) : []))[0];
  const [subject, polishSubject] = subjectOf(when);
  const past = when.scope !== 'now' && when.offset < 0;
  const be = past ? 'deshita' : 'desu';
  const monthName = (month: number): { romaji: string; polish: string } => {
    const lexeme = current('month');
    return lexeme
      ? { romaji: lexeme.base, polish: lexeme.polish }
      : { romaji: sayMonth(month), polish: `${month}. miesiąc roku` };
  };

  if (claim.type === 'clock' || (claim.type === 'ask' && claim.what === 'clock')) {
    const because = `Na zegarze świata jest ${clockText(now.minute)}.`;
    // O godzinie mówi się „teraz”; o dniu albo miesiącu to zdanie nie ma sensu na tarczy.
    if (when.scope !== 'now') return { value: null, because };
    if (claim.type === 'ask')
      return {
        value: null,
        because,
        answer: { romaji: `Ima ${sayClock(now.minute)} desu.`, polish: `Jest ${clockText(now.minute)}.` },
      };
    const half = (minute: number): number => wrap(minute, 720);
    const off = Math.abs(half(now.minute - claim.minute + 360) - 360);
    const sameHalf = claim.minute >= 780 ? Math.abs(now.minute - claim.minute) < 360 : true;
    return { value: sameHalf && off <= SLACK, because };
  }
  if (claim.type === 'ask' && claim.what === 'weekday') {
    const lexeme = when.scope === 'month' ? undefined : current('weekday');
    if (!lexeme) return { value: null, because: 'Tego dnia świat nie umie nazwać.' };
    return {
      value: null,
      because: '',
      answer: {
        romaji: `${when.scope === 'now' ? 'Kyou' : subject} wa ${lexeme.base} ${be}.`,
        polish: `${when.scope === 'now' ? 'Dzisiaj' : polishSubject}: ${lexeme.polish}.`,
      },
    };
  }
  if (claim.type === 'ask') {
    const name = monthName(env.month);
    return {
      value: null,
      because: '',
      answer: {
        romaji: `${when.scope === 'month' ? subject : 'Kongetsu'} wa ${name.romaji} ${be}.`,
        polish: `${when.scope === 'month' ? polishSubject : 'Ten miesiąc'}: ${name.polish}.`,
      },
    };
  }
  if (claim.type === 'month') {
    if (when.scope === 'day' && when.offset !== 0) return { value: null, because: 'Świat zna miesiąc tylko na dziś.' };
    const name = monthName(env.month);
    return { value: env.month === claim.month, because: `${polishSubject}: „${name.romaji}” (${name.polish}).` };
  }

  const group = claim.facts[0]!.group;
  const known =
    when.scope === 'now' ||
    (when.scope === 'day' && (when.offset === 0 || group === 'weekday')) ||
    (when.scope === 'month' && (group === 'month' || group === 'season'));
  if (!known)
    return {
      value: null,
      because:
        group === 'weather' ? 'Świat zna tylko dzisiejszą pogodę.' : 'Świat nie umie tego sprawdzić dla tej pory.',
    };
  const value = claim.facts.some((fact) => fact.holds(env));
  const real = value ? word(claim.facts.find((fact) => fact.holds(env))) : current(group);
  if (real) return { value, because: `${polishSubject}: „${real.base}” (${real.polish}).` };
  return {
    value,
    because:
      group === 'month'
        ? `${polishSubject}: „${sayMonth(env.month)}” (${env.month}. miesiąc roku).`
        : `${polishSubject} jest inaczej.`,
  };
}

/**
 * Pora, na którą umawia się polecenie: „hachi ji ni” → minuta 480, „ka youbi ni” → wtorek,
 * „ashita” → następny dzień tygodnia. null, gdy polecenie nie mówi o czasie.
 */
export function appointment(
  nps: readonly NP[],
  env: Environment,
  sky: readonly SkyFact[],
): Partial<Environment> | null {
  const out: Partial<Environment> = {};
  let minute: number | null = null;
  let evening = false;
  for (const np of nps) {
    // Druga pora w zdaniu („yoru, hachi ji ni”) nie ma już wolnej roli, ale dalej mówi „kiedy”.
    if (np.role !== 'time' && np.role !== 'topic' && np.role !== null) continue;
    const unit = counter(np);
    if (np.quantity && unit === 'ji') minute = (np.quantity.value % 24) * 60 + (minute ?? 0);
    else if (np.quantity && unit === 'fun') minute = (minute ?? 0) + np.quantity.value;
    else if (unit === 'gatsu') out.month = countOf(np)!.value;
    else if (!np.quantity) {
      const when = whenOf(np);
      if (when?.scope === 'day' && when.offset > 0) out.weekday = wrap(env.weekday + when.offset, 7);
      const facts = skyOf(np, sky).filter((f) => f.group !== 'weather');
      const fact = facts.find((f) => f.holds(env)) ?? facts[0];
      if (fact?.group === 'time') {
        evening = !fact.holds({ ...env, minute: 10 * 60 });
        if (!fact.holds(env)) Object.assign(out, fact.patch);
      } else if (fact && !fact.holds(env)) Object.assign(out, fact.patch);
    }
  }
  if (minute !== null) {
    // „Yoru, hachi ji ni”: wieczorna ósma to dwudziesta.
    out.minute = evening && minute >= 60 && minute < 720 ? minute + 720 : minute;
  }
  return Object.keys(out).length ? out : null;
}

/** Zdania, które teraz opisują zegar i niebo świata, od najdokładniejszego. */
export function skySentences(env: Environment, sky: readonly SkyFact[], index: LexIndex): string[] {
  const name = (group: SkyFact['group'], exact?: (fact: SkyFact) => boolean): string | null => {
    const fact = sky.find((f) => f.group === group && f.holds(env) && (exact?.(f) ?? true));
    return (fact && index.lexemeOf(fact.sense)?.base) ?? null;
  };
  const lines: Array<[string, string | null]> = [
    ['Ima ', sayClock(env.minute)],
    ['Kyou wa ', name('weekday')],
    ['Kongetsu wa ', name('month') ?? sayMonth(env.month)],
    ['Ima wa ', name('time')],
    ['Kyou wa ', name('weather')],
    ['', name('season')],
  ];
  return lines.flatMap(([start, said]) => (said ? [`${start || ''}${start ? said : cap(said)} desu.`] : []));
}

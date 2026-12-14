import type { Environment } from '../../sim/types.ts';
import { w } from '../ref.ts';

/**
 * Słowa Tomu I, które są stanem nieba: pora dnia, pogoda i pora roku.
 * Kliknięcie słowa ustawia świat, a `holds` mówi, czy słowo opisuje świat w tej chwili.
 */
export interface SkyWord {
  sense: string;
  group: 'time' | 'weather' | 'wind' | 'season' | 'sky';
  patch: Partial<Environment>;
  /** Co ustawia ponowne kliknięcie słowa, które już opisuje świat (wiatr da się uciszyć). */
  off?: Partial<Environment>;
  holds(env: Environment): boolean;
}

const hour = (env: Environment): number => env.minute / 60;
const season = (env: Environment): number => Math.floor(((((env.month + 9) % 12) + 12) % 12) / 3);

export const BASE_SKY_WORDS: readonly SkyWord[] = [
  {
    sense: w('t1-w0304', 'asa'),
    group: 'time',
    patch: { minute: 7 * 60 + 30 },
    holds: (e) => hour(e) >= 5 && hour(e) < 11,
  },
  {
    sense: w('t1-w0305', 'hiru'),
    group: 'time',
    patch: { minute: 12 * 60 },
    holds: (e) => hour(e) >= 11 && hour(e) < 17,
  },
  {
    sense: w('t1-w0306', 'yoru'),
    group: 'time',
    patch: { minute: 19 * 60 + 30 },
    holds: (e) => hour(e) >= 17 && hour(e) < 22,
  },
  // Autor wpisał „yoru” dwa razy: jako wieczór i jako noc. To dwa hasła, więc dwa przełączniki.
  {
    sense: w('t1-w0066', 'yoru'),
    group: 'time',
    patch: { minute: 23 * 60 + 30 },
    holds: (e) => hour(e) >= 22 || hour(e) < 5,
  },
  { sense: w('t1-w0352', 'hare'), group: 'weather', patch: { weather: 'clear' }, holds: (e) => e.weather === 'clear' },
  {
    sense: w('t1-w0353', 'kumori'),
    group: 'weather',
    patch: { weather: 'cloudy' },
    holds: (e) => e.weather === 'cloudy',
  },
  { sense: w('t1-w0354', 'ame'), group: 'weather', patch: { weather: 'rain' }, holds: (e) => e.weather === 'rain' },
  { sense: w('t1-w0355', 'yuki'), group: 'weather', patch: { weather: 'snow' }, holds: (e) => e.weather === 'snow' },
  { sense: w('t1-w0359', 'kiri'), group: 'weather', patch: { weather: 'fog' }, holds: (e) => e.weather === 'fog' },
  {
    sense: w('t1-w0356', 'arashi'),
    group: 'weather',
    patch: { weather: 'storm' },
    holds: (e) => e.weather === 'storm',
  },
  // Piorun widać tylko w burzy: słowo sprowadza burzę, a błysk przychodzi sam.
  {
    sense: w('t1-w0357', 'kaminari'),
    group: 'weather',
    patch: { weather: 'storm' },
    holds: (e) => e.weather === 'storm',
  },
  { sense: w('t1-w0096', 'kaze'), group: 'wind', patch: { wind: 0.9 }, off: { wind: 0.2 }, holds: (e) => e.wind > 0.6 },
  // To, co widać na niebie. Słońce i księżyc ustawiają porę, w której je widać.
  { sense: w('t1-w0089', 'sora'), group: 'sky', patch: {}, holds: () => true },
  {
    sense: w('t1-w0090', 'taiyou'),
    group: 'sky',
    patch: { minute: 12 * 60, weather: 'clear' },
    holds: (e) => hour(e) >= 6 && hour(e) < 18 && e.weather === 'clear',
  },
  {
    sense: w('t1-w0373', 'tsuki'),
    group: 'sky',
    patch: { minute: 23 * 60 + 30, weather: 'clear' },
    holds: (e) => (hour(e) >= 19 || hour(e) < 5) && e.weather === 'clear',
  },
  {
    sense: w('t1-w0372', 'hoshi'),
    group: 'sky',
    patch: { minute: 23 * 60 + 30, weather: 'clear' },
    holds: (e) => (hour(e) >= 20 || hour(e) < 4.5) && e.weather === 'clear',
  },
  // Marzec–maj wiosna, czerwiec–sierpień lato, wrzesień–listopad jesień, grudzień–luty zima.
  { sense: w('t1-w0387', 'haru'), group: 'season', patch: { month: 4 }, holds: (e) => season(e) === 0 },
  { sense: w('t1-w0388', 'natsu'), group: 'season', patch: { month: 7 }, holds: (e) => season(e) === 1 },
  { sense: w('t1-w0389', 'aki'), group: 'season', patch: { month: 10 }, holds: (e) => season(e) === 2 },
  { sense: w('t1-w0390', 'fuyu'), group: 'season', patch: { month: 1 }, holds: (e) => season(e) === 3 },
];

/** 0 wiosna, 1 lato, 2 jesień, 3 zima. */
export const seasonOf = season;

/** Zmrok: od tej chwili świat zapala latarnie. */
export const isDark = (env: Environment): boolean => hour(env) >= 18 || hour(env) < 5.5 || env.weather === 'storm';

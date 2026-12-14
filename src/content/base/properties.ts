import type { StateValue } from '../../sim/types.ts';
import { w } from '../ref.ts';

/**
 * Przymiotniki Tomu I jako cechy rzeczy. Zdanie „ocha wa atsui desu” jest prawdziwe wtedy,
 * gdy herbata ma temp = 'hot'; cecha leży w stanie rzeczy, więc czynności mogą ją zmieniać.
 * Kształt wpisu jest taki sam jak `PropertySpec` silnika zdań.
 */
export interface ThingProperty {
  adjective: string;
  key: string;
  value: StateValue;
}

export const BASE_PROPERTIES: readonly ThingProperty[] = [
  { adjective: w('t1-w0240', 'atsui'), key: 'temp', value: 'hot' },
  { adjective: w('t1-w0241', 'tsumetai'), key: 'temp', value: 'cold' },
  { adjective: w('t1-w0414', 'atatakai'), key: 'temp', value: 'warm' },
  { adjective: w('t1-w0401', 'ookii'), key: 'scale', value: 'big' },
  { adjective: w('t1-w0402', 'chiisai'), key: 'scale', value: 'small' },
  { adjective: w('t1-w0403', 'nagai'), key: 'length', value: 'long' },
  { adjective: w('t1-w0405', 'takai'), key: 'height', value: 'high' },
  { adjective: w('t1-w0406', 'hikui'), key: 'height', value: 'low' },
  { adjective: w('t1-w0408', 'atarashii'), key: 'age', value: 'new' },
  { adjective: w('t1-w0409', 'furui'), key: 'age', value: 'old' },
  { adjective: w('t1-w0438', 'karappo na'), key: 'amount', value: 0 },
  { adjective: w('t1-w0439', 'ippai na'), key: 'amount', value: 1 },
  { adjective: w('t1-w0238', 'amai'), key: 'taste', value: 'sweet' },
  { adjective: w('t1-w0239', 'karai'), key: 'taste', value: 'spicy' },
  { adjective: w('t1-w0236', 'oishii'), key: 'tasty', value: true },
  { adjective: w('t1-w0450', 'kirei na'), key: 'pretty', value: true },
  { adjective: w('t1-w0418', 'kawaii'), key: 'cute', value: true },
  { adjective: w('t1-w0417', 'utsukushii'), key: 'beautiful', value: true },
  { adjective: w('t1-w0429', 'tanoshii'), key: 'mood', value: 'happy' },
  { adjective: w('t1-w0430', 'kanashii'), key: 'mood', value: 'sad' },
];

type Props = Readonly<Record<string, StateValue>>;
const hot: Props = { temp: 'hot' };
const cold: Props = { temp: 'cold' };
const sweet: Props = { taste: 'sweet' };

/** Cechy rzeczy z mieszkania, pod kluczem wzorca. Trafiają do stanu początkowego egzemplarza. */
export const HOME_PROPERTIES: Readonly<Record<string, Props>> = {
  tea: hot,
  coffee: hot,
  miso: hot,
  soup: hot,
  noodles: hot,
  rice: { temp: 'warm' },
  water: cold,
  milk: cold,
  beer: cold,
  juice: { ...cold, ...sweet },
  icecream: { ...cold, ...sweet },
  cake: { ...sweet, tasty: true },
  chocolate: sweet,
  cookie: sweet,
  sugar: sweet,
  apple: sweet,
  banana: { ...sweet, length: 'long' },
  pepper: { taste: 'spicy' },
  sushi: { tasty: true },
  carrot: { length: 'long' },
  chopsticks: { length: 'long' },
  towel: { length: 'long' },
  fridge: { scale: 'big', height: 'high' },
  bed: { scale: 'big' },
  table: { scale: 'big' },
  tv: { scale: 'big', age: 'new' },
  key: { scale: 'small' },
  egg: { scale: 'small' },
  garlic: { scale: 'small' },
  soap: { scale: 'small' },
  phone: { scale: 'small', age: 'new' },
  laptop: { age: 'new' },
  photo: { age: 'old' },
  wardrobe: { age: 'old' },
  book: { age: 'old' },
  'low-table': { height: 'low' },
  'low-table-square': { height: 'low' },
  flowers: { pretty: true, beautiful: true },
  cat: { cute: true, scale: 'small' },
};

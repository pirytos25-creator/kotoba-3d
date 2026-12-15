import type { Archetype, EntityInit, Environment, Room, SceneDef, Vec3 } from '../../sim/types.ts';
import { thing } from '../kit.ts';
import { w } from '../ref.ts';
import { TOWN_ARCHETYPES } from './town.ts';

/**
 * Zegar nieba: ogród na górze nad miastem, w którym czas i liczby są rzeczami. Pośrodku leży tarcza
 * zegara świata, nad nią łuk słońca i księżyca. Dookoła stoi siedem dni, a za nimi dwanaście miesięcy,
 * każdy na godzinie o swoim numerze. Z przodu jest ogród liczb z tacą do liczenia kamieni.
 * Układ w metrach: X na wschód, Z na południe, dwunasta leży na północy.
 */

/** Promienie kręgów: brzeg tarczy, łuk słońca, dni tygodnia, miesiące. */
export const DIAL = 3.3;
export const ARCH = 3.75;
export const WEEK_RING = 4.3;
export const YEAR_RING = 6;
/** Wysokość, na której leży tarcza: wyżej niż kolana, żeby zegar był pomnikiem, a nie dywanem. */
const DECK = 0.72;

/** Punkt kręgu o podanym promieniu; `turn` to ułamek obrotu od dwunastej, zgodnie z ruchem zegara. */
export const onRing = (radius: number, turn: number): Vec3 => [
  Math.sin(turn * 2 * Math.PI) * radius,
  0,
  -Math.cos(turn * 2 * Math.PI) * radius,
];

// ───────────── co robią znaki ─────────────

/** Zmiana, którą wywołuje znak: ustawienie nieba, przesunięcie czasu albo liczba kamieni na tacy. */
export type Deed =
  | { type: 'env'; env: Partial<Environment> }
  | { type: 'minutes'; by: number }
  | { type: 'months'; by: number }
  | { type: 'count'; count: number }
  | { type: 'stones'; by: number };

export interface SignDeed {
  label: string;
  deed: Deed;
}

const DAY = 24 * 60;

interface DayDef {
  noun: string;
  look: string;
}
/** Dni tygodnia: każdy pokazany rzeczą, od której ma nazwę (księżyc, ogień, woda, drzewo, złoto, ziemia, słońce). */
const DAYS: readonly DayDef[] = [
  { noun: w('t1-w0339', 'getsu youbi'), look: 'moon' },
  { noun: w('t1-w0340', 'ka youbi'), look: 'fire' },
  { noun: w('t1-w0341', 'sui youbi'), look: 'water' },
  { noun: w('t1-w0342', 'moku youbi'), look: 'tree' },
  { noun: w('t1-w0343', 'kin youbi'), look: 'gold' },
  { noun: w('t1-w0344', 'do youbi'), look: 'earth' },
  { noun: w('t1-w0345', 'nichi youbi'), look: 'sun' },
];

/** Miesiące. Tom I nazywa pięć pierwszych; pozostałe są tu tłem, dopóki nie włączy się Tom II. */
const MONTHS: ReadonlyArray<{ noun: string | null; label: string }> = [
  { noun: w('t1-w0346', 'ichigatsu'), label: 'styczeń' },
  { noun: w('t1-w0347', 'nigatsu'), label: 'luty' },
  { noun: w('t1-w0348', 'sangatsu'), label: 'marzec' },
  { noun: w('t1-w0349', 'shigatsu'), label: 'kwiecień' },
  { noun: w('t1-w0350', 'gogatsu'), label: 'maj' },
  { noun: null, label: 'czerwiec' },
  { noun: null, label: 'lipiec' },
  { noun: null, label: 'sierpień' },
  { noun: null, label: 'wrzesień' },
  { noun: null, label: 'październik' },
  { noun: null, label: 'listopad' },
  { noun: null, label: 'grudzień' },
];

const NUMBERS: readonly string[] = [
  w('t1-w0326', 'ichi'),
  w('t1-w0327', 'ni'),
  w('t1-w0328', 'san'),
  w('t1-w0329', 'yon'),
  w('t1-w0330', 'go'),
  w('t1-w0331', 'roku'),
  w('t1-w0332', 'nana'),
  w('t1-w0333', 'hachi'),
  w('t1-w0334', 'kyuu'),
  w('t1-w0335', 'juu'),
];

/** Przyciski na karcie znaku, pod kluczem wzorca. */
export const SIGN_DEEDS: Readonly<Record<string, readonly SignDeed[]>> = {
  ...Object.fromEntries(
    DAYS.map((_, i) => [`day-${i}`, [{ label: 'niech będzie ten dzień', deed: { type: 'env', env: { weekday: i } } }]]),
  ),
  ...Object.fromEntries(
    MONTHS.map((_, i) => [
      `month-${i + 1}`,
      [{ label: 'niech będzie ten miesiąc', deed: { type: 'env', env: { month: i + 1 } } }],
    ]),
  ),
  ...Object.fromEntries(
    NUMBERS.map((_, i) => [
      `number-${i + 1}`,
      [{ label: 'połóż tyle kamieni na tacy', deed: { type: 'count', count: i + 1 } }],
    ]),
  ),
  yesterday: [{ label: 'cofnij świat o dzień', deed: { type: 'minutes', by: -DAY } }],
  tomorrow: [{ label: 'przejdź do jutra', deed: { type: 'minutes', by: DAY } }],
  'day-after': [{ label: 'przejdź do pojutrza', deed: { type: 'minutes', by: 2 * DAY } }],
  'last-month': [{ label: 'cofnij świat o miesiąc', deed: { type: 'months', by: -1 } }],
  'next-month': [{ label: 'przejdź do następnego miesiąca', deed: { type: 'months', by: 1 } }],
  'hour-hand': [
    { label: 'godzinę później', deed: { type: 'minutes', by: 60 } },
    { label: 'godzinę wcześniej', deed: { type: 'minutes', by: -60 } },
  ],
  'minute-hand': [
    { label: 'minutę później', deed: { type: 'minutes', by: 1 } },
    { label: 'minutę wcześniej', deed: { type: 'minutes', by: -1 } },
  ],
  'second-hand': [
    { label: 'sekundę później', deed: { type: 'minutes', by: 1 / 60 } },
    { label: 'sekundę wcześniej', deed: { type: 'minutes', by: -1 / 60 } },
  ],
  tray: [
    { label: 'dołóż jeden kamień', deed: { type: 'stones', by: 1 } },
    { label: 'zabierz jeden kamień', deed: { type: 'stones', by: -1 } },
  ],
};

// ───────────── taca do liczenia ─────────────

export const TRAY = 'tray';
export const STONES: readonly string[] = NUMBERS.map((_, i) => `stone-${i + 1}`);
const TRAY_AT: Vec3 = [0, 0, 10.2];
const TRAY_TOP = 0.4;

/** Miejsce kolejnego kamienia na tacy: dwa rzędy po pięć, żeby liczbę było widać od razu. */
export const stoneSpot = (index: number): Vec3 => [
  TRAY_AT[0] + ((index % 5) - 2) * 0.46,
  TRAY_TOP,
  TRAY_AT[2] + (index < 5 ? 0.26 : -0.26),
];

// ───────────── wzorce rzeczy ─────────────

const borrowed = (key: string): Archetype => {
  const kind = TOWN_ARCHETYPES.find((k) => k.key === key);
  if (!kind) throw new Error(`Miasto nie ma wzorca ${key}`);
  return kind;
};

export const CLOCK_ARCHETYPES: readonly Archetype[] = [
  ...['resident', 'tree-sakura', 'tree-pine', 'flowers', 'grass', 'stairs', 'bench'].map(borrowed),

  // ── zegar ──
  thing('dial', null, 'dial', [DIAL * 2, DECK / 0.8, DIAL * 2], [], {
    label: 'tarcza zegara',
  }),
  thing('mini-town', w('t1-w0075', 'machi'), 'mini-town', [DIAL * 2, 0.9, DIAL * 2], ['sign', 'dusk-light'], {
    state: { on: false },
    label: 'miasteczko na brzegu zegara',
  }),
  // „hi” autora to dzień: łuk prowadzi słońce od wschodu do zachodu.
  thing('arch', w('t1-w0065', 'hi'), 'sky-arch', [ARCH * 2, ARCH, 0.16], ['sign'], { label: 'dzień: droga słońca' }),
  thing('sun', w('t1-w0090', 'taiyou'), 'arch-sun', [0.7, 0.7, 0.7], ['sign']),
  thing('moon', w('t1-w0373', 'tsuki'), 'arch-moon', [0.56, 0.56, 0.56], ['sign']),
  thing('hour-hand', w('t1-w0303', 'jikan'), 'hand', [0.4, 0.1, 1.9], ['sign', 'clock-hand'], {
    look: { hand: 'hour' },
  }),
  thing('minute-hand', w('t1-w0302', 'fun'), 'hand', [0.26, 0.1, 2.7], ['sign', 'clock-hand'], {
    look: { hand: 'minute' },
  }),
  thing('second-hand', w('t1-w0301', 'byou'), 'hand', [0.12, 0.1, 3], ['sign', 'clock-hand'], {
    look: { hand: 'second' },
  }),

  // ── dni i tydzień ──
  thing('week-ring', w('t1-w0311', 'konshu'), 'ring-path', [WEEK_RING * 2 + 1, 0.04, WEEK_RING * 2 + 1], ['sign'], {
    look: { radius: WEEK_RING, parts: 7 },
  }),
  ...DAYS.map((day, i) =>
    thing(`day-${i}`, day.noun, 'day-post', [0.56, 1, 0.56], ['sign'], {
      state: { on: false },
      look: { day: day.look },
    }),
  ),
  thing('yesterday', w('t1-w0309', 'kinou'), 'day-lantern', [0.3, 0.62, 0.3], ['sign'], { look: { when: 'past' } }),
  thing('today', w('t1-w0307', 'kyou'), 'day-lantern', [0.42, 0.95, 0.42], ['sign'], {
    state: { on: true },
    look: { when: 'now' },
  }),
  thing('tomorrow', w('t1-w0308', 'ashita'), 'day-lantern', [0.34, 0.72, 0.34], ['sign'], { look: { when: 'next' } }),
  thing('day-after', w('t1-w0310', 'asatte'), 'day-lantern', [0.28, 0.52, 0.28], ['sign'], { look: { when: 'later' } }),

  // ── miesiące i rok ──
  thing('year-ring', w('t1-w0315', 'kotoshi'), 'ring-path', [YEAR_RING * 2 + 1, 0.04, YEAR_RING * 2 + 1], ['sign'], {
    also: [w('t1-w0067', 'toshi')],
    look: { radius: YEAR_RING, parts: 12 },
  }),
  ...MONTHS.map((month, i) =>
    thing(`month-${i + 1}`, month.noun, 'month-post', [0.8, 1.15, 0.8], ['sign'], {
      state: { on: false },
      look: { month: i + 1 },
      label: month.label,
    }),
  ),
  thing('last-month', null, 'month-flag', [0.34, 1, 0.12], ['sign'], {
    look: { when: 'past' },
    label: 'poprzedni miesiąc',
  }),
  thing('this-month', w('t1-w0314', 'kongetsu'), 'month-flag', [0.46, 1.5, 0.12], ['sign'], { look: { when: 'now' } }),
  thing('next-month', null, 'month-flag', [0.34, 1.1, 0.12], ['sign'], {
    look: { when: 'next' },
    label: 'następny miesiąc',
  }),

  // ── liczby ──
  ...NUMBERS.map((noun, i) =>
    thing(`number-${i + 1}`, noun, 'number-stand', [0.62, 0.62, 0.62], ['sign'], {
      state: { on: false },
      look: { count: i + 1 },
    }),
  ),
  thing('hundred', w('t1-w0336', 'hyaku'), 'number-blocks', [0.52, 0.1, 0.52], ['sign'], { look: { count: 100 } }),
  thing('thousand', w('t1-w0337', 'sen'), 'number-blocks', [0.46, 0.46, 0.46], ['sign'], { look: { count: 1000 } }),
  thing('ten-thousand', w('t1-w0338', 'man'), 'number-blocks', [2.2, 0.9, 0.46], ['sign'], { look: { count: 10000 } }),
  thing('tray', null, 'sand-tray', [2.8, TRAY_TOP, 1.4], ['surface', 'tally'], { label: 'taca do liczenia' }),
  thing('pebble', w('t1-w0370', 'ishi'), 'pebble', [0.32, 0.2, 0.28], ['portable']),

  // ── ogród ──
  thing('stone-lantern', null, 'stone-lantern', [0.62, 1.5, 0.62], ['switchable', 'light', 'dusk-light'], {
    state: { on: false },
    label: 'kamienna latarnia',
  }),
];

// ───────────── układ ─────────────

const NIWA = w('t1-w0163', 'niwa');
const EDGE = 3.4;
const SIDE = 7;

/** Tarcza leży pośrodku, więc drogi postaci obchodzą ją pokojami po czterech stronach. */
const ROOMS: readonly Room[] = [
  {
    id: 'numbers',
    noun: NIWA,
    label: 'ogród liczb',
    floor: [-SIDE, SIDE, SIDE, 11.5],
    floorY: 0,
    hub: [0, 0, 7.7],
    ground: 'raked',
    outdoor: true,
    doors: [{ to: 'south', at: [0, 0, SIDE] }],
  },
  {
    id: 'south',
    noun: null,
    label: 'przed zegarem',
    floor: [-SIDE, EDGE, SIDE, SIDE],
    floorY: 0,
    hub: [0, 0, 5.15],
    ground: 'stone',
    outdoor: true,
    doors: [
      { to: 'numbers', at: [0, 0, SIDE] },
      { to: 'dial', at: [0, 0, 3.8] },
      { to: 'west', at: [-4.1, 0, EDGE] },
      { to: 'east', at: [4.1, 0, EDGE] },
    ],
  },
  {
    id: 'dial',
    noun: null,
    label: 'tarcza zegara',
    floor: [-EDGE, -EDGE, EDGE, EDGE],
    floorY: 0,
    hub: [0, 0, 3.8],
    ground: 'stone',
    outdoor: true,
    doors: [{ to: 'south', at: [0, 0, 3.8] }],
  },
  {
    id: 'west',
    noun: null,
    label: 'zachodnia strona zegara',
    quiet: true,
    floor: [-SIDE, -EDGE, -EDGE, EDGE],
    floorY: 0,
    hub: [-5.15, 0, -0.9],
    ground: 'stone',
    outdoor: true,
    doors: [
      { to: 'south', at: [-4.1, 0, EDGE] },
      { to: 'north', at: [-4.1, 0, -EDGE] },
    ],
  },
  {
    id: 'east',
    noun: null,
    label: 'wschodnia strona zegara',
    quiet: true,
    floor: [EDGE, -EDGE, SIDE, EDGE],
    floorY: 0,
    hub: [5.15, 0, -0.9],
    ground: 'stone',
    outdoor: true,
    doors: [
      { to: 'south', at: [4.1, 0, EDGE] },
      { to: 'north', at: [4.1, 0, -EDGE] },
    ],
  },
  {
    id: 'north',
    noun: null,
    label: 'za zegarem',
    quiet: true,
    floor: [-SIDE, -SIDE, SIDE, -EDGE],
    floorY: 0,
    hub: [0.9, 0, -5.15],
    ground: 'stone',
    outdoor: true,
    doors: [
      { to: 'west', at: [-4.1, 0, -EDGE] },
      { to: 'east', at: [4.1, 0, -EDGE] },
    ],
  },
];

/** Pokój, w którym leży punkt kręgu. */
const roomAt = ([x, , z]: Vec3): string => {
  const inside = (r: Room) => x >= r.floor[0] && x <= r.floor[2] && z >= r.floor[1] && z <= r.floor[3];
  return ROOMS.find(inside)?.id ?? 'south';
};
/** Rzecz na kręgu, przodem na zewnątrz ustawiona do widza stojącego w ogrodzie liczb. */
const ringed = (id: string, kind: string, pos: Vec3, yaw = 0): EntityInit => ({
  id,
  kind,
  room: roomAt(pos),
  pos,
  yaw,
});

/** Dzień `weekday` stoi na siódmej części kręgu; latarnia czeka tuż obok niego. */
export const dayTurn = (weekday: number): number => weekday / 7;
const LANTERN_OFF = 0.036;
/** Miesiąc stoi na godzinie o swoim numerze: styczeń na pierwszej, grudzień na dwunastej. */
export const monthTurn = (month: number): number => (month % 12) / 12;
const FLAG_OFF = 0.02;

export const lanternSpot = (weekday: number): Vec3 => onRing(WEEK_RING, dayTurn(weekday) + LANTERN_OFF);
export const flagSpot = (month: number): Vec3 => onRing(YEAR_RING, monthTurn(month) + FLAG_OFF);
export const ringRoom = roomAt;

const START: Pick<Environment, 'weekday' | 'month'> = { weekday: 1, month: 4 };

const ENTITIES: readonly EntityInit[] = [
  { id: 'dial', kind: 'dial', room: 'dial', pos: [0, 0, 0] },
  { id: 'mini-town', kind: 'mini-town', room: 'dial', pos: [0, DECK, 0] },
  { id: 'arch', kind: 'arch', room: 'dial', pos: [0, 0, 0] },
  { id: 'sun', kind: 'sun', room: 'dial', pos: [0, 0, 0] },
  { id: 'moon', kind: 'moon', room: 'dial', pos: [0, 0, 0] },
  { id: 'hour-hand', kind: 'hour-hand', room: 'dial', pos: [0, DECK + 0.1, 0] },
  { id: 'minute-hand', kind: 'minute-hand', room: 'dial', pos: [0, DECK + 0.18, 0] },
  { id: 'second-hand', kind: 'second-hand', room: 'dial', pos: [0, DECK + 0.26, 0] },
  { id: 'week-ring', kind: 'week-ring', room: 'south', pos: [0, 0, 0] },
  { id: 'year-ring', kind: 'year-ring', room: 'south', pos: [0, 0, 0] },

  ...DAYS.map((_, i) => ringed(`day-${i}`, `day-${i}`, onRing(WEEK_RING, dayTurn(i)))),
  ringed('yesterday', 'yesterday', lanternSpot(START.weekday - 1)),
  ringed('today', 'today', lanternSpot(START.weekday)),
  ringed('tomorrow', 'tomorrow', lanternSpot(START.weekday + 1)),
  ringed('day-after', 'day-after', lanternSpot(START.weekday + 2)),

  ...MONTHS.map((_, i) => ringed(`month-${i + 1}`, `month-${i + 1}`, onRing(YEAR_RING, monthTurn(i + 1)))),
  ringed('last-month', 'last-month', flagSpot(START.month - 1)),
  ringed('this-month', 'this-month', flagSpot(START.month)),
  ringed('next-month', 'next-month', flagSpot(START.month + 1)),

  ...NUMBERS.map((_, i): EntityInit => ({
    id: `number-${i + 1}`,
    kind: `number-${i + 1}`,
    room: 'numbers',
    pos: [(i - 4.5) * 1.12, 0, 8.6],
  })),
  { id: TRAY, kind: 'tray', room: 'numbers', pos: TRAY_AT },
  ...STONES.map((id, i): EntityInit => ({
    id,
    kind: 'pebble',
    room: 'numbers',
    on: TRAY,
    pos: stoneSpot(i),
    yaw: i * 1.7,
    gone: i >= 3,
  })),
  { id: 'hundred', kind: 'hundred', room: 'numbers', pos: [2.4, 0, 10.5] },
  { id: 'thousand', kind: 'thousand', room: 'numbers', pos: [3.4, 0, 10.5] },
  { id: 'ten-thousand', kind: 'ten-thousand', room: 'numbers', pos: [5.2, 0, 10.5] },

  { id: 'stairs-down', kind: 'stairs', room: 'numbers', pos: [-5.7, 0, 10.5], yaw: Math.PI },
  { id: 'bench', kind: 'bench', room: 'numbers', pos: [-3.2, 0, 10.7], yaw: Math.PI },
  { id: 'resident', kind: 'resident', room: 'numbers', pos: [1.1, 0, 7.6], yaw: 0.2 },
  { id: 'sakura', kind: 'tree-sakura', room: 'north', pos: [5.75, 0, -5.75] },
  { id: 'pine', kind: 'tree-pine', room: 'north', pos: [-5.85, 0, -5.8] },
  { id: 'lantern-west', kind: 'stone-lantern', room: 'south', pos: [-6.2, 0, 6.1] },
  { id: 'lantern-east', kind: 'stone-lantern', room: 'south', pos: [6.2, 0, 6.1] },
  { id: 'flowers', kind: 'flowers', room: 'south', pos: [5.1, 0, 6.2] },
  { id: 'grass', kind: 'grass', room: 'south', pos: [-5.2, 0, 6.2] },
];

export const CLOCK_SCENE: SceneDef = {
  id: 'clock',
  title: 'Zegar nieba',
  noun: NIWA,
  gates: [
    {
      entity: 'stairs-down',
      action: 'exit',
      to: 'town',
      arrive: 'hill',
      label: 'zejść do miasta',
      noun: w('t1-w0075', 'machi'),
    },
  ],
  rooms: ROOMS,
  entities: ENTITIES,
  home: 'numbers',
  env: { minute: 10 * 60 + 10, ...START },
  view: { azimuth: 0.3 },
};

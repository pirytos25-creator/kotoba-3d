import { HOME_PROPERTIES } from './properties.ts';
import type { Archetype, EntityInit, Room, SceneDef, Vec3 } from '../../sim/types.ts';
import { thing, type Look } from '../kit.ts';
import { w } from '../ref.ts';

/**
 * Mieszkanie: pierwsza diorama świata podstawowego. Każda rzecz z hasłem należy do Tomu I.
 * Rzeczy bez hasła (noun: null) są tłem: gra o nie nie pyta, dopóki nie nazwie ich Tom II.
 * Układ w metrach: X na wschód, Z na południe, środek mieszkania w zerze.
 */

const food = (key: string, noun: string, model: string, size: Vec3, look: Look = {}): Archetype =>
  thing(key, noun, model, size, ['portable', 'edible'], { look, state: { amount: 1 } });
const drink = (key: string, noun: string, model: string, size: Vec3, look: Look = {}): Archetype =>
  thing(key, noun, model, size, ['portable', 'drinkable', 'vessel'], { look, state: { amount: 1 } });
const ingredient = (key: string, noun: string, model: string, size: Vec3, look: Look = {}): Archetype =>
  thing(key, noun, model, size, ['portable', 'ingredient'], { look });

const DOOR = w('t1-w0157', 'doa');
const WINDOW = w('t1-w0158', 'mado');
const LAMP = w('t1-w0165', 'ranpu');
const TABLE = w('t1-w0166', 'teburu');
const BOOK = w('t1-w0083', 'hon');

const THINGS: readonly Archetype[] = [
  // ── postacie ──
  thing('resident', w('t1-w0051', 'hito'), 'person', [0.42, 1.62, 0.3], ['actor'], {
    also: [w('t1-w0057', 'gakusei')],
    state: { posture: 'stand', mood: 'calm', doing: null, act: null, gait: null, holding: null, seat: null },
    look: { hair: '#2b2320', top: '#d9c8a8', bottom: '#3d4f6b', skin: '#f0cfae', style: 'bob' },
    label: 'mieszkanka',
  }),
  thing('friend', w('t1-w0055', 'tomodachi'), 'person', [0.44, 1.7, 0.3], ['actor'], {
    state: { posture: 'stand', mood: 'calm', doing: null, act: null, gait: null, holding: null, seat: null },
    look: { hair: '#3a2a1c', top: '#7b9a6d', bottom: '#4a4540', skin: '#e8c29c', style: 'short' },
  }),
  thing('cat', w('t1-w0377', 'neko'), 'cat', [0.18, 0.28, 0.46], ['animal'], {
    also: [w('t1-w0375', 'doubutsu')],
    state: { posture: 'sit', mood: 'calm' },
    look: { coat: '#e6dccb', patch: '#b9733f' },
  }),

  // ── drzwi, okna, światło ──
  thing('door', DOOR, 'door', [0.86, 2, 0.05], ['openable'], { state: { open: false }, useFrom: [0, 0, 0.62] }),
  thing('door-entrance', DOOR, 'door', [0.9, 2.05, 0.06], ['openable'], {
    state: { open: false },
    look: { style: 'entrance' },
    useFrom: [0, 0, 0.7],
  }),
  thing('lock', w('t1-w0191', 'jou'), 'lock', [0.06, 0.1, 0.04], []),
  thing('window', WINDOW, 'window', [1.5, 1.15, 0.08], ['openable'], { state: { open: false }, useFrom: [0, 0, 0.55] }),
  thing('window-door', WINDOW, 'window', [1.9, 2.05, 0.08], ['openable'], {
    state: { open: false },
    look: { tall: true },
    useFrom: [0, 0, -0.6],
  }),
  thing('ceiling-light', w('t1-w0189', 'denki'), 'ceiling-light', [0.46, 0.12, 0.46], ['switchable', 'light'], {
    also: [w('t1-w0200', 'akari')],
    state: { on: true },
    useFrom: [0, 0, 0.35],
  }),
  thing('lamp-floor', LAMP, 'glb:kt_light_andon', [0.32, 0.62, 0.32], ['switchable', 'light'], {
    state: { on: false },
    useFrom: [0, 0, 0.5],
  }),
  thing('lamp-desk', LAMP, 'lamp-desk', [0.16, 0.38, 0.16], ['switchable', 'light', 'portable'], {
    state: { on: false },
  }),

  // ── kuchnia ──
  thing('fridge', w('t1-w0173', 'reizouko'), 'fridge', [0.72, 1.78, 0.7], ['openable', 'container'], {
    state: { open: false },
    inside: [0, 0.2, 0.02],
    useFrom: [0.2, 0, 0.85],
  }),
  thing('counter', null, 'counter', [2.7, 0.88, 0.62], ['surface'], { label: 'blat kuchenny' }),
  thing('stove', w('t1-w0174', 'konro'), 'stove', [0.6, 0.07, 0.48], ['switchable', 'stove'], { state: { on: false } }),
  thing('tap', w('t1-w0199', 'suidou'), 'sink', [0.72, 0.3, 0.5], ['tap'], { state: { on: false } }),
  thing('pantry', null, 'shelf', [1.5, 1.8, 0.36], ['container'], {
    inside: [0, 0.34, 0.02],
    label: 'regał ze spiżarką',
  }),
  thing('table', TABLE, 'table', [1.5, 0.72, 0.9], ['surface']),
  thing('chair', w('t1-w0167', 'isu'), 'chair', [0.44, 0.9, 0.46], ['seat'], { surfaceY: 0.45, useFrom: [0, 0, 0.5] }),
  thing('bin', null, 'bin', [0.3, 0.42, 0.3], ['container'], { label: 'kosz na śmieci', inside: [0, 0.05, 0] }),
  thing('litter', w('t1-w0190', 'gomi'), 'litter', [0.14, 0.1, 0.14], ['portable'], { state: { litter: true } }),

  thing(
    'plate',
    w('t1-w0175', 'osara'),
    'plate',
    [0.24, 0.025, 0.24],
    ['portable', 'surface', 'washable', 'breakable'],
    {
      state: { clean: true, broken: false },
    },
  ),
  thing(
    'plate-used',
    w('t1-w0175', 'osara'),
    'plate',
    [0.24, 0.025, 0.24],
    ['portable', 'surface', 'washable', 'breakable'],
    {
      state: { clean: false, broken: false },
    },
  ),
  thing(
    'glass',
    w('t1-w0176', 'koppu'),
    'glass',
    [0.075, 0.11, 0.075],
    ['portable', 'vessel', 'washable', 'breakable'],
    {
      state: { amount: 0, clean: true, broken: false },
    },
  ),
  thing('knife', w('t1-w0177', 'houcho'), 'cutlery', [0.04, 0.02, 0.3], ['portable', 'tool', 'washable'], {
    look: { kind: 'knife' },
    state: { clean: true },
  }),
  thing('spoon', w('t1-w0178', 'supuun'), 'cutlery', [0.035, 0.015, 0.17], ['portable', 'tool', 'washable'], {
    look: { kind: 'spoon' },
    state: { clean: true },
  }),
  thing('fork', w('t1-w0179', 'fooku'), 'cutlery', [0.03, 0.015, 0.18], ['portable', 'tool', 'washable'], {
    look: { kind: 'fork' },
    state: { clean: true },
  }),
  thing('chopsticks', w('t1-w0180', 'ohashi'), 'cutlery', [0.03, 0.012, 0.23], ['portable', 'tool', 'washable'], {
    look: { kind: 'chopsticks' },
    state: { clean: true },
  }),

  // ── jedzenie gotowe ──
  food('rice', w('t1-w0201', 'gohan'), 'bowl', [0.13, 0.08, 0.13], { content: 'rice' }),
  food('bread', w('t1-w0202', 'pan'), 'bread', [0.13, 0.11, 0.24]),
  food('noodles', w('t1-w0203', 'men'), 'bowl', [0.19, 0.09, 0.19], { content: 'noodles', big: true }),
  food('soup', w('t1-w0204', 'suupu'), 'bowl', [0.16, 0.07, 0.16], { content: 'soup' }),
  food('miso', w('t1-w0205', 'miso shiru'), 'bowl', [0.12, 0.075, 0.12], { content: 'miso', lacquer: true }),
  food('chicken', w('t1-w0206', 'tori'), 'meat', [0.2, 0.06, 0.14], { kind: 'chicken' }),
  food('beef', w('t1-w0207', 'gyuuniku'), 'meat', [0.2, 0.04, 0.14], { kind: 'beef' }),
  food('pork', w('t1-w0208', 'butaniku'), 'meat', [0.2, 0.04, 0.14], { kind: 'pork' }),
  food('fish', w('t1-w0209', 'sakana'), 'fish', [0.26, 0.05, 0.1]),
  food('sushi', w('t1-w0210', 'sushi'), 'sushi', [0.24, 0.05, 0.12]),
  food('egg', w('t1-w0211', 'tamago'), 'produce', [0.045, 0.058, 0.045], { kind: 'egg' }),
  food('apple', w('t1-w0214', 'ringo'), 'produce', [0.08, 0.08, 0.08], { kind: 'apple' }),
  food('tomato', w('t1-w0215', 'tomato'), 'produce', [0.075, 0.062, 0.075], { kind: 'tomato' }),
  food('carrot', w('t1-w0216', 'ninjin'), 'produce', [0.04, 0.04, 0.17], { kind: 'carrot' }),
  food('onion', w('t1-w0217', 'tamanegi'), 'produce', [0.08, 0.075, 0.08], { kind: 'onion' }),
  food('garlic', w('t1-w0245', 'ninniku'), 'produce', [0.05, 0.05, 0.05], { kind: 'garlic' }),
  food('banana', w('t1-w0246', 'banana'), 'produce', [0.04, 0.05, 0.19], { kind: 'banana' }),
  food('butter', w('t1-w0222', 'bataa'), 'block', [0.11, 0.035, 0.06], { color: '#f1d877', wrap: '#e8e3d2' }),
  food('cheese', w('t1-w0224', 'chiizu'), 'block', [0.11, 0.06, 0.09], { color: '#f0b93c', wedge: true }),
  food('tofu', w('t1-w0247', 'toufu'), 'block', [0.11, 0.05, 0.08], { color: '#f4efe2' }),
  food('icecream', w('t1-w0229', 'aisukuriimu'), 'icecream', [0.07, 0.13, 0.07]),
  food('cake', w('t1-w0230', 'keeki'), 'cake', [0.1, 0.08, 0.12]),
  food('chocolate', w('t1-w0231', 'chokoreeto'), 'block', [0.08, 0.012, 0.16], { color: '#4a2b1c', wrap: '#b8433a' }),
  food('cookie', w('t1-w0250', 'kukki'), 'cookies', [0.15, 0.03, 0.15]),

  // ── napoje ──
  drink('water', w('t1-w0062', 'mizu'), 'glass', [0.075, 0.11, 0.075], { content: 'water' }),
  drink('milk', w('t1-w0223', 'gyuunyuu'), 'carton', [0.07, 0.2, 0.07], { color: '#f4f1ea', band: '#3f6fb5' }),
  drink('juice', w('t1-w0227', 'juusu'), 'carton', [0.07, 0.2, 0.07], { color: '#f0a23a', band: '#fff4dc' }),
  drink('tea', w('t1-w0225', 'ocha'), 'cup', [0.075, 0.08, 0.075], { content: 'tea', style: 'yunomi' }),
  drink('coffee', w('t1-w0226', 'koohii'), 'cup', [0.09, 0.085, 0.09], { content: 'coffee', style: 'mug' }),
  drink('beer', w('t1-w0228', 'biiru'), 'bottle', [0.065, 0.23, 0.065], { color: '#7a4a1e', label: '#e9d9a6' }),
  drink('sake', w('t1-w0249', 'osake'), 'bottle', [0.075, 0.2, 0.075], {
    color: '#e9e4d6',
    label: '#2e4a7d',
    style: 'tokkuri',
  }),

  // ── składniki ──
  ingredient('raw-rice', w('t1-w0242', 'kome'), 'sack', [0.2, 0.26, 0.1], { color: '#efe7d3', band: '#b8433a' }),
  ingredient('flour', w('t1-w0243', 'komugiko'), 'sack', [0.16, 0.24, 0.09], { color: '#f5f0e4', band: '#6d8fb8' }),
  ingredient('sugar', w('t1-w0218', 'satou'), 'jar', [0.09, 0.13, 0.09], { color: '#fbf8f1', lid: '#c9523f' }),
  ingredient('salt', w('t1-w0219', 'shio'), 'jar', [0.05, 0.1, 0.05], {
    color: '#f7f7f4',
    lid: '#9aa6b1',
    shaker: true,
  }),
  ingredient('pepper', w('t1-w0220', 'koshou'), 'jar', [0.05, 0.1, 0.05], {
    color: '#5a4a3e',
    lid: '#2c2a29',
    shaker: true,
  }),
  ingredient('soy-sauce', w('t1-w0221', 'shouyu'), 'bottle', [0.06, 0.17, 0.06], {
    color: '#2a1712',
    label: '#c9523f',
    cap: '#c9523f',
  }),
  ingredient('oil', w('t1-w0244', 'abura'), 'bottle', [0.07, 0.24, 0.07], {
    color: '#e3c24a',
    label: '#f4efe2',
    clear: true,
  }),

  // ── salon ──
  thing('sofa', null, 'sofa', [1.7, 0.78, 0.82], ['seat'], { surfaceY: 0.42, useFrom: [0, 0, 0.7], label: 'kanapa' }),
  thing('low-table', TABLE, 'glb:kt_furniture_chabudai_round', [0.9, 0.33, 0.9], ['surface']),
  thing('low-table-square', TABLE, 'glb:kt_furniture_chabudai_square', [0.75, 0.33, 0.75], ['surface']),
  thing('cushion-indigo', null, 'glb:kt_furniture_zabuton_indigo', [0.6, 0.09, 0.6], ['seat'], {
    label: 'poduszka do siedzenia',
  }),
  thing('cushion-madder', null, 'glb:kt_furniture_zabuton_madder', [0.6, 0.09, 0.6], ['seat'], {
    label: 'poduszka do siedzenia',
  }),
  thing('tv-stand', null, 'cabinet', [1.5, 0.4, 0.42], ['surface'], { label: 'szafka pod telewizor' }),
  thing('tv', w('t1-w0172', 'terebi'), 'tv', [1.05, 0.64, 0.09], ['switchable', 'screen', 'sounding'], {
    state: { on: false },
    useFrom: [0, 0, 1.3],
  }),
  thing('aircon', w('t1-w0194', 'eakon'), 'aircon', [0.82, 0.28, 0.22], ['switchable'], {
    state: { on: false },
    useFrom: [0, 0, 0.7],
  }),
  thing('heater', w('t1-w0195', 'danbou'), 'heater', [0.5, 0.56, 0.2], ['switchable'], { state: { on: false } }),
  thing('phone', w('t1-w0081', 'denwa'), 'phone', [0.075, 0.012, 0.15], ['portable', 'phone']),
  thing('photo', w('t1-w0098', 'shashin'), 'photo', [0.2, 0.26, 0.05], ['portable']),
  thing('flowers', w('t1-w0095', 'hana'), 'vase', [0.16, 0.36, 0.16], ['portable', 'plant']),
  thing('key', w('t1-w0164', 'kagi'), 'key', [0.09, 0.012, 0.035], ['portable']),
  thing('money', w('t1-w0063', 'okane'), 'money', [0.17, 0.03, 0.1], ['portable', 'money']),
  thing('book', BOOK, 'book', [0.15, 0.03, 0.21], ['portable', 'readable'], {
    state: { open: false },
    look: { cover: '#a3392f' },
  }),
  thing('book-blue', BOOK, 'book', [0.15, 0.035, 0.21], ['portable', 'readable'], {
    state: { open: false },
    look: { cover: '#27406b' },
  }),
  thing('book-green', BOOK, 'book', [0.14, 0.03, 0.2], ['portable', 'readable'], {
    state: { open: false },
    look: { cover: '#55704a' },
  }),
  thing('manga', w('t1-w0607', 'manga'), 'book', [0.115, 0.022, 0.175], ['portable', 'readable'], {
    state: { open: false },
    look: { cover: '#e8b84a', manga: true },
  }),

  // ── sypialnia i pokój do nauki ──
  thing('bed', w('t1-w0168', 'beddo'), 'bed', [1.15, 0.46, 2.1], ['bed', 'surface'], { useFrom: [0.95, 0, 0.2] }),
  thing('pillow', w('t1-w0170', 'makura'), 'pillow', [0.52, 0.12, 0.34], ['portable']),
  thing('duvet', w('t1-w0171', 'futon'), 'duvet', [1.1, 0.1, 1.35], []),
  thing(
    'wardrobe',
    w('t1-w0169', 'tansu'),
    'glb:kt_furniture_tansu',
    [0.95, 0.82, 0.47],
    ['openable', 'container', 'surface'],
    {
      state: { open: false },
      inside: [0, 0.3, 0],
    },
  ),
  thing('nightstand', null, 'cabinet', [0.45, 0.5, 0.4], ['surface'], { look: { small: true }, label: 'szafka nocna' }),
  thing('desk', null, 'desk', [1.25, 0.72, 0.62], ['surface'], { label: 'biurko', useFrom: [0, 0, 0.75] }),
  thing('laptop', w('t1-w0082', 'konpyuuta'), 'laptop', [0.34, 0.23, 0.24], ['switchable', 'screen', 'portable'], {
    state: { on: false },
  }),
  thing('notebook', null, 'notebook', [0.18, 0.012, 0.25], ['portable', 'writable'], { label: 'zeszyt' }),
  thing('bookcase', null, 'shelf', [1.1, 1.5, 0.32], ['container'], {
    inside: [0, 0.32, 0.02],
    look: { books: true },
    label: 'regał',
  }),

  // ── łazienka i toaleta ──
  // Klapa się nie otwiera na polecenie: „toire wo akeru” znaczyłoby po japońsku otwarcie drzwi toalety, nie klapy.
  thing('toilet', w('t1-w0154', 'toire'), 'toilet', [0.4, 0.78, 0.68], [], { state: { open: false } }),
  thing('tub', w('t1-w0188', 'ofuro'), 'tub', [0.8, 0.58, 1.3], ['bath'], { surfaceY: 0.2, useFrom: [0.75, 0, 0] }),
  thing('shower', w('t1-w0187', 'shawaa'), 'shower', [0.24, 2, 0.24], ['tap'], { state: { on: false } }),
  thing('basin', null, 'basin', [0.62, 0.86, 0.46], ['surface', 'tap'], {
    state: { on: false },
    label: 'umywalka',
  }),
  thing('mirror', w('t1-w0183', 'kagami'), 'mirror', [0.6, 0.8, 0.04], ['mirror'], { useFrom: [0, 0, 0.75] }),
  thing('towel', w('t1-w0184', 'taoru'), 'towel', [0.5, 0.62, 0.07], ['portable']),
  thing('soap', w('t1-w0185', 'sekken'), 'soap', [0.085, 0.035, 0.055], ['portable']),
  thing('toothbrush', w('t1-w0186', 'haburashi'), 'toothbrush', [0.06, 0.17, 0.06], ['portable']),

  // ── balkon ──
  thing('planter', null, 'planter', [0.34, 0.6, 0.34], ['plant'], { label: 'roślina w doniczce' }),
];

const HALF = Math.PI / 2;

const ROOMS: readonly Room[] = [
  {
    id: 'hall',
    noun: null,
    label: 'przedpokój',
    floor: [-1.8, -3.6, 0, -0.6],
    floorY: 0,
    hub: [-0.9, 0, -2],
    doors: [
      { to: 'kitchen', at: [0, 0, -2] },
      { to: 'bedroom', at: [-1.8, 0, -2.6], door: 'door-bedroom' },
      { to: 'toilet', at: [-0.9, 0, -0.6], door: 'door-toilet' },
    ],
    light: 'light-hall',
  },
  {
    id: 'kitchen',
    noun: w('t1-w0152', 'daidokoro'),
    label: 'kuchnia',
    floor: [0, -3.6, 5, -0.4],
    floorY: 0,
    hub: [1.3, 0, -2.2],
    doors: [
      { to: 'hall', at: [0, 0, -2] },
      { to: 'living', at: [1.3, 0, -0.4] },
    ],
    light: 'light-kitchen',
  },
  {
    id: 'living',
    noun: w('t1-w0156', 'ima'),
    alsoNouns: [w('t1-w0151', 'heya')],
    label: 'salon',
    floor: [0, -0.4, 5, 3.6],
    floorY: 0,
    hub: [1.1, 0, 0.5],
    doors: [
      { to: 'kitchen', at: [1.3, 0, -0.4] },
      { to: 'bath', at: [0, 0, 2.7], door: 'door-bath' },
      { to: 'balcony', at: [2.6, 0, 3.6], door: 'door-balcony' },
    ],
    light: 'light-living',
  },
  {
    id: 'bath',
    noun: w('t1-w0153', 'ofuro'),
    label: 'łazienka',
    floor: [-1.8, 0.8, 0, 3.6],
    floorY: 0,
    hub: [-0.6, 0, 2.5],
    doors: [{ to: 'living', at: [0, 0, 2.7], door: 'door-bath' }],
    light: 'light-bath',
  },
  {
    id: 'toilet',
    noun: w('t1-w0154', 'toire'),
    label: 'toaleta',
    floor: [-1.8, -0.6, 0, 0.8],
    floorY: 0,
    hub: [-0.9, 0, -0.1],
    doors: [{ to: 'hall', at: [-0.9, 0, -0.6], door: 'door-toilet' }],
    light: 'light-toilet',
  },
  {
    id: 'bedroom',
    noun: w('t1-w0155', 'shinshitsu'),
    label: 'sypialnia',
    floor: [-5, -3.6, -1.8, 0.2],
    floorY: 0,
    hub: [-2.9, 0, -1.5],
    doors: [
      { to: 'hall', at: [-1.8, 0, -2.6], door: 'door-bedroom' },
      { to: 'study', at: [-3.2, 0, 0.2], door: 'door-study' },
    ],
    light: 'light-bedroom',
  },
  {
    id: 'study',
    noun: w('t1-w0151', 'heya'),
    label: 'pokój do nauki',
    floor: [-5, 0.2, -1.8, 3.6],
    floorY: 0,
    hub: [-3.2, 0, 1.6],
    doors: [{ to: 'bedroom', at: [-3.2, 0, 0.2], door: 'door-study' }],
    light: 'light-study',
  },
  {
    id: 'balcony',
    railing: true,
    noun: null,
    label: 'balkon',
    floor: [0.4, 3.6, 4.8, 4.9],
    floorY: 0,
    hub: [2.6, 0, 4.25],
    doors: [{ to: 'living', at: [2.6, 0, 3.6], door: 'door-balcony' }],
    outdoor: true,
  },
];

const LIGHT_Y = 2.32;

const ENTITIES: readonly EntityInit[] = [
  // przedpokój
  { id: 'door-entrance', kind: 'door-entrance', room: 'hall', pos: [-0.9, 0, -3.6] },
  { id: 'lock', kind: 'lock', room: 'hall', pos: [-0.56, 1, -3.55] },
  { id: 'door-bedroom', kind: 'door', room: 'hall', pos: [-1.8, 0, -2.6], yaw: HALF },
  { id: 'door-toilet', kind: 'door', room: 'hall', pos: [-0.9, 0, -0.6] },
  { id: 'shoe-cabinet', kind: 'nightstand', room: 'hall', pos: [-0.3, 0, -3.3], yaw: 0 },
  { id: 'key', kind: 'key', room: 'hall', on: 'shoe-cabinet' },
  { id: 'money', kind: 'money', room: 'hall', on: 'shoe-cabinet' },
  { id: 'light-hall', kind: 'ceiling-light', room: 'hall', pos: [-0.9, LIGHT_Y, -2.1] },

  // kuchnia
  { id: 'fridge', kind: 'fridge', room: 'kitchen', pos: [0.5, 0, -3.22] },
  { id: 'counter', kind: 'counter', room: 'kitchen', pos: [2.35, 0, -3.27] },
  { id: 'stove', kind: 'stove', room: 'kitchen', on: 'counter', pos: [1.55, 0.88, -3.27] },
  { id: 'tap', kind: 'tap', room: 'kitchen', on: 'counter', pos: [3.15, 0.88, -3.27] },
  { id: 'knife', kind: 'knife', room: 'kitchen', on: 'counter', pos: [2.3, 0.88, -3.2], yaw: 0.3 },
  { id: 'plate-used', kind: 'plate-used', room: 'kitchen', on: 'counter', pos: [2.62, 0.88, -3.22] },
  { id: 'window-kitchen', kind: 'window', room: 'kitchen', pos: [2.35, 1.12, -3.6] },
  { id: 'pantry', kind: 'pantry', room: 'kitchen', pos: [4.8, 0, -2.6], yaw: -HALF },
  { id: 'table', kind: 'table', room: 'kitchen', pos: [3, 0, -1.55] },
  { id: 'chair-1', kind: 'chair', room: 'kitchen', pos: [2.6, 0, -2.25] },
  { id: 'chair-2', kind: 'chair', room: 'kitchen', pos: [3.4, 0, -2.25] },
  { id: 'chair-3', kind: 'chair', room: 'kitchen', pos: [2.6, 0, -0.85], yaw: Math.PI },
  { id: 'chair-4', kind: 'chair', room: 'kitchen', pos: [3.4, 0, -0.85], yaw: Math.PI },
  { id: 'bin', kind: 'bin', room: 'kitchen', pos: [4.7, 0, -1.2] },
  { id: 'light-kitchen', kind: 'ceiling-light', room: 'kitchen', pos: [2.6, LIGHT_Y, -1.9] },

  { id: 'rice', kind: 'rice', room: 'kitchen', on: 'table', pos: [2.62, 0.72, -1.78] },
  { id: 'miso', kind: 'miso', room: 'kitchen', on: 'table', pos: [2.84, 0.72, -1.82] },
  { id: 'chopsticks', kind: 'chopsticks', room: 'kitchen', on: 'table', pos: [2.72, 0.72, -1.62], yaw: HALF },
  { id: 'water', kind: 'water', room: 'kitchen', on: 'table', pos: [2.42, 0.72, -1.58] },
  { id: 'glass', kind: 'glass', room: 'kitchen', on: 'table', pos: [3.56, 0.72, -1.3] },
  { id: 'plate', kind: 'plate', room: 'kitchen', on: 'table', pos: [3.38, 0.72, -1.78] },
  { id: 'apple', kind: 'apple', room: 'kitchen', on: 'plate' },
  { id: 'spoon', kind: 'spoon', room: 'kitchen', on: 'table', pos: [3.6, 0.72, -1.78] },
  { id: 'fork', kind: 'fork', room: 'kitchen', on: 'table', pos: [3.16, 0.72, -1.78] },
  { id: 'flowers', kind: 'flowers', room: 'kitchen', on: 'table', pos: [3, 0.72, -1.42] },
  { id: 'tea', kind: 'tea', room: 'kitchen', on: 'table', pos: [3.3, 0.72, -1.3] },
  { id: 'bread', kind: 'bread', room: 'kitchen', on: 'counter', pos: [1.18, 0.88, -3.24], yaw: 0.2 },

  { id: 'milk', kind: 'milk', room: 'kitchen', in: 'fridge' },
  { id: 'juice', kind: 'juice', room: 'kitchen', in: 'fridge' },
  { id: 'beer', kind: 'beer', room: 'kitchen', in: 'fridge' },
  { id: 'egg', kind: 'egg', room: 'kitchen', in: 'fridge' },
  { id: 'butter', kind: 'butter', room: 'kitchen', in: 'fridge' },
  { id: 'cheese', kind: 'cheese', room: 'kitchen', in: 'fridge' },
  { id: 'tofu', kind: 'tofu', room: 'kitchen', in: 'fridge' },
  { id: 'tomato', kind: 'tomato', room: 'kitchen', in: 'fridge' },
  { id: 'carrot', kind: 'carrot', room: 'kitchen', in: 'fridge' },
  { id: 'chicken', kind: 'chicken', room: 'kitchen', in: 'fridge' },
  { id: 'beef', kind: 'beef', room: 'kitchen', in: 'fridge' },
  { id: 'pork', kind: 'pork', room: 'kitchen', in: 'fridge' },
  { id: 'fish', kind: 'fish', room: 'kitchen', in: 'fridge' },
  { id: 'sushi', kind: 'sushi', room: 'kitchen', in: 'fridge' },
  { id: 'cake', kind: 'cake', room: 'kitchen', in: 'fridge' },
  { id: 'icecream', kind: 'icecream', room: 'kitchen', in: 'fridge' },

  { id: 'raw-rice', kind: 'raw-rice', room: 'kitchen', in: 'pantry' },
  { id: 'flour', kind: 'flour', room: 'kitchen', in: 'pantry' },
  { id: 'oil', kind: 'oil', room: 'kitchen', in: 'pantry' },
  { id: 'soy-sauce', kind: 'soy-sauce', room: 'kitchen', in: 'pantry' },
  { id: 'sake', kind: 'sake', room: 'kitchen', in: 'pantry' },
  { id: 'sugar', kind: 'sugar', room: 'kitchen', in: 'pantry' },
  { id: 'salt', kind: 'salt', room: 'kitchen', in: 'pantry' },
  { id: 'pepper', kind: 'pepper', room: 'kitchen', in: 'pantry' },
  { id: 'onion', kind: 'onion', room: 'kitchen', in: 'pantry' },
  { id: 'garlic', kind: 'garlic', room: 'kitchen', in: 'pantry' },
  { id: 'banana', kind: 'banana', room: 'kitchen', in: 'pantry' },
  { id: 'chocolate', kind: 'chocolate', room: 'kitchen', in: 'pantry' },
  { id: 'noodles', kind: 'noodles', room: 'kitchen', in: 'pantry' },
  { id: 'soup', kind: 'soup', room: 'kitchen', in: 'pantry' },

  // salon
  { id: 'sofa', kind: 'sofa', room: 'living', pos: [1.75, 0, 1.75], yaw: HALF },
  { id: 'low-table', kind: 'low-table', room: 'living', pos: [3.1, 0, 1.75] },
  { id: 'cushion-1', kind: 'cushion-indigo', room: 'living', pos: [3.1, 0, 2.7], yaw: Math.PI },
  { id: 'cushion-2', kind: 'cushion-madder', room: 'living', pos: [3.1, 0, 0.8] },
  { id: 'tv-stand', kind: 'tv-stand', room: 'living', pos: [4.74, 0, 1.75], yaw: -HALF },
  { id: 'tv', kind: 'tv', room: 'living', on: 'tv-stand', pos: [4.76, 0.4, 1.75], yaw: -HALF },
  { id: 'photo', kind: 'photo', room: 'living', on: 'tv-stand', pos: [4.72, 0.4, 0.86], yaw: -HALF + 0.3 },
  { id: 'book', kind: 'book', room: 'living', on: 'low-table', pos: [2.92, 0.33, 1.6], yaw: 0.4 },
  { id: 'cookie', kind: 'cookie', room: 'living', on: 'low-table', pos: [3.28, 0.33, 1.95] },
  { id: 'coffee', kind: 'coffee', room: 'living', on: 'low-table', pos: [3.3, 0.33, 1.52] },
  { id: 'phone', kind: 'phone', room: 'living', on: 'low-table', pos: [2.96, 0.33, 2] },
  { id: 'lamp-floor', kind: 'lamp-floor', room: 'living', pos: [0.5, 0, 3.15] },
  { id: 'heater', kind: 'heater', room: 'living', pos: [0.2, 0, 0.6], yaw: HALF },
  { id: 'aircon', kind: 'aircon', room: 'living', pos: [4.88, 2, 3], yaw: -HALF },
  { id: 'door-balcony', kind: 'window-door', room: 'living', pos: [2.6, 0, 3.6] },
  { id: 'door-bath', kind: 'door', room: 'living', pos: [0, 0, 2.7], yaw: HALF },
  { id: 'litter-1', kind: 'litter', room: 'living', pos: [1.25, 0, 3] },
  { id: 'litter-2', kind: 'litter', room: 'living', pos: [4.1, 0, 3.05] },
  { id: 'light-living', kind: 'ceiling-light', room: 'living', pos: [2.6, LIGHT_Y, 1.7] },

  // sypialnia
  { id: 'bed', kind: 'bed', room: 'bedroom', pos: [-4.38, 0, -2.5] },
  { id: 'pillow', kind: 'pillow', room: 'bedroom', on: 'bed', pos: [-4.38, 0.46, -3.28] },
  { id: 'duvet', kind: 'duvet', room: 'bedroom', on: 'bed', pos: [-4.38, 0.46, -2.1] },
  { id: 'nightstand', kind: 'nightstand', room: 'bedroom', pos: [-3.5, 0, -3.34] },
  { id: 'lamp-bedside', kind: 'lamp-desk', room: 'bedroom', on: 'nightstand' },
  { id: 'wardrobe', kind: 'wardrobe', room: 'bedroom', pos: [-2.5, 0, -3.3] },
  { id: 'window-bedroom', kind: 'window', room: 'bedroom', pos: [-5, 1.05, -1.1], yaw: HALF },
  { id: 'door-study', kind: 'door', room: 'bedroom', pos: [-3.2, 0, 0.2] },
  { id: 'light-bedroom', kind: 'ceiling-light', room: 'bedroom', pos: [-3.3, LIGHT_Y, -1.7] },

  // pokój do nauki
  { id: 'desk', kind: 'desk', room: 'study', pos: [-4.25, 0, 3.24], yaw: Math.PI },
  { id: 'chair-desk', kind: 'chair', room: 'study', pos: [-4.25, 0, 2.55] },
  { id: 'laptop', kind: 'laptop', room: 'study', on: 'desk', pos: [-4.25, 0.72, 3.3], yaw: Math.PI },
  { id: 'notebook', kind: 'notebook', room: 'study', on: 'desk', pos: [-3.85, 0.72, 3.16], yaw: Math.PI - 0.15 },
  { id: 'book-blue', kind: 'book-blue', room: 'study', on: 'desk', pos: [-4.7, 0.72, 3.2], yaw: 0.2 },
  { id: 'bookcase', kind: 'bookcase', room: 'study', pos: [-1.97, 0, 2.3], yaw: -HALF },
  { id: 'manga', kind: 'manga', room: 'study', in: 'bookcase' },
  { id: 'book-green', kind: 'book-green', room: 'study', in: 'bookcase' },
  { id: 'low-table-study', kind: 'low-table-square', room: 'study', pos: [-3.3, 0, 1.2] },
  { id: 'cushion-3', kind: 'cushion-madder', room: 'study', pos: [-3.3, 0, 0.75] },
  { id: 'window-study', kind: 'window', room: 'study', pos: [-2.75, 1.05, 3.6], yaw: Math.PI },
  { id: 'light-study', kind: 'ceiling-light', room: 'study', pos: [-3.4, LIGHT_Y, 1.9] },

  // toaleta i łazienka
  { id: 'toilet', kind: 'toilet', room: 'toilet', pos: [-0.9, 0, 0.42], yaw: Math.PI },
  { id: 'light-toilet', kind: 'ceiling-light', room: 'toilet', pos: [-0.9, LIGHT_Y, 0.1] },
  { id: 'tub', kind: 'tub', room: 'bath', pos: [-1.36, 0, 2.9] },
  { id: 'shower', kind: 'shower', room: 'bath', pos: [-0.3, 0, 3.42], yaw: Math.PI },
  { id: 'basin', kind: 'basin', room: 'bath', pos: [-1.52, 0, 1.35], yaw: HALF },
  { id: 'mirror', kind: 'mirror', room: 'bath', pos: [-1.77, 1.2, 1.35], yaw: HALF },
  { id: 'soap', kind: 'soap', room: 'bath', on: 'basin', pos: [-1.5, 0.86, 1.14] },
  { id: 'toothbrush', kind: 'toothbrush', room: 'bath', on: 'basin', pos: [-1.56, 0.86, 1.55] },
  { id: 'towel', kind: 'towel', room: 'bath', pos: [-0.9, 0.95, 0.86] },
  { id: 'light-bath', kind: 'ceiling-light', room: 'bath', pos: [-0.9, LIGHT_Y, 2.2] },

  // balkon
  { id: 'chair-balcony', kind: 'chair', room: 'balcony', pos: [1.1, 0, 4.3], yaw: HALF },
  { id: 'planter-1', kind: 'planter', room: 'balcony', pos: [4.4, 0, 4.5] },
  { id: 'planter-2', kind: 'planter', room: 'balcony', pos: [3.9, 0, 4.55] },

  // mieszkańcy
  { id: 'resident', kind: 'resident', room: 'kitchen', pos: [1.5, 0, -1.4], yaw: 0.6 },
  { id: 'friend', kind: 'friend', room: 'living', pos: [1.4, 0, 0.7], yaw: 1.2 },
  { id: 'cat', kind: 'cat', room: 'living', pos: [2.3, 0, 2.9], yaw: -0.8 },
];

/** Wzorce rzeczy razem z cechami nazywanymi przez przymiotniki (properties.ts). */
export const HOME_ARCHETYPES: readonly Archetype[] = THINGS.map((kind) => {
  const properties = HOME_PROPERTIES[kind.key];
  return properties ? { ...kind, state: { ...kind.state, ...properties } } : kind;
});

export const HOME_SCENE: SceneDef = {
  id: 'home',
  title: 'Mieszkanie',
  noun: w('t1-w0058', 'ie'),
  gates: [
    {
      entity: 'door-entrance',
      action: 'exit',
      to: 'town',
      arrive: 'garden',
      label: 'wyjść na zewnątrz',
      noun: w('t1-w0075', 'machi'),
    },
  ],
  rooms: ROOMS,
  entities: ENTITIES,
  home: 'living',
  wallHeight: 2.4,
  env: { minute: 9 * 60 + 20 },
};

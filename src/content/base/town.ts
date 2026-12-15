import type { Archetype, EntityInit, Room, SceneDef, Vec3 } from '../../sim/types.ts';
import { ACTOR_STATE, thing, type Look } from '../kit.ts';
import { w } from '../ref.ts';

/**
 * Miasto: druga diorama świata podstawowego. Ludzie, miasto i przyroda z Tomu I w jednym kadrze.
 * Skala makiety: ludzie mają prawdziwy wzrost, domy są mniejsze niż w rzeczywistości.
 * Układ w metrach: X na wschód, Z na południe, ulica biegnie środkiem ze wschodu na zachód.
 */

const HALF = Math.PI / 2;

const person = (key: string, noun: string, height: number, look: Look, label?: string): Archetype =>
  thing(key, noun, 'person', [0.26 * height, height, 0.19 * height], ['actor'], {
    state: ACTOR_STATE,
    look,
    ...(label && { label }),
  });
const building = (key: string, noun: string, model: string, size: Vec3, look: Look = {}): Archetype =>
  thing(key, noun, model, size, [], { look, useFrom: [0, 0, size[2] / 2 + 0.7] });
const animal = (key: string, noun: string, model: string, size: Vec3, look: Look = {}): Archetype =>
  thing(key, noun, model, size, ['animal'], { look, state: { posture: 'stand', mood: 'calm' } });

export const TOWN_ARCHETYPES: readonly Archetype[] = [
  // ── ludzie ──
  thing('resident', w('t1-w0051', 'hito'), 'person', [0.42, 1.62, 0.3], ['actor'], {
    also: [w('t1-w0057', 'gakusei')],
    state: ACTOR_STATE,
    look: { hair: '#2b2320', top: '#d9c8a8', bottom: '#3d4f6b', skin: '#f0cfae', style: 'bob' },
    label: 'mieszkanka',
  }),
  person('father', w('t1-w0252', 'chichi'), 1.76, {
    hair: '#2a2420',
    top: '#4f6d8f',
    bottom: '#3a3a40',
    skin: '#e6c09a',
    style: 'short',
  }),
  person('mother', w('t1-w0253', 'haha'), 1.62, {
    hair: '#3a2a22',
    top: '#c9737a',
    bottom: '#6b5a70',
    skin: '#f0cfae',
    style: 'bob',
  }),
  person('grandfather', w('t1-w0259', 'sofu'), 1.66, {
    hair: '#cfcfca',
    top: '#7a7460',
    bottom: '#4a4a44',
    skin: '#dfb896',
    style: 'short',
  }),
  person('grandmother', w('t1-w0260', 'sobo'), 1.52, {
    hair: '#e3e1dc',
    top: '#8d6f9a',
    bottom: '#5a5560',
    skin: '#e8c6a6',
    style: 'bob',
  }),
  person('big-brother', w('t1-w0255', 'ani'), 1.72, {
    hair: '#231d1a',
    top: '#3f7a6a',
    bottom: '#2f3a4a',
    skin: '#e8c29c',
    style: 'short',
  }),
  person('big-sister', w('t1-w0257', 'ane'), 1.64, {
    hair: '#2b2320',
    top: '#e3b65a',
    bottom: '#4a5f7a',
    skin: '#f0cfae',
    style: 'bob',
  }),
  person('little-brother', w('t1-w0256', 'otouto'), 1.2, {
    hair: '#2a2420',
    top: '#e07a4a',
    bottom: '#3d4f6b',
    skin: '#eccaa6',
    style: 'short',
  }),
  person('little-sister', w('t1-w0258', 'imouto'), 1.08, {
    hair: '#33261f',
    top: '#f0a0b4',
    bottom: '#8d6f9a',
    skin: '#f2d3b4',
    style: 'bob',
  }),
  thing('baby', w('t1-w0281', 'akachan'), 'pram', [0.5, 0.9, 0.85], [], { look: { hood: '#9cc2d6' } }),
  person('teacher', w('t1-w0056', 'sensei'), 1.7, {
    hair: '#2b2320',
    top: '#e9e4d8',
    bottom: '#2f3440',
    skin: '#e8c29c',
    style: 'short',
  }),
  person('child', w('t1-w0054', 'kodomo'), 1.15, {
    hair: '#2a2420',
    top: '#f2d25a',
    bottom: '#3d4f6b',
    skin: '#eccaa6',
    style: 'short',
  }),
  person('boy', w('t1-w0282', 'otokonoko'), 1.28, {
    hair: '#1f1a18',
    top: '#5a8fc2',
    bottom: '#3a3a40',
    skin: '#e6c09a',
    style: 'short',
  }),
  person('girl', w('t1-w0283', 'onnanoko'), 1.24, {
    hair: '#3a2a22',
    top: '#d96a6a',
    bottom: '#33405a',
    skin: '#f2d3b4',
    style: 'bob',
  }),
  person('woman', w('t1-w0052', 'onna'), 1.6, {
    hair: '#33261f',
    top: '#6aa39a',
    bottom: '#d8cdb8',
    skin: '#f0cfae',
    style: 'bob',
  }),
  person('man', w('t1-w0053', 'otoko'), 1.74, {
    hair: '#231d1a',
    top: '#8a5a3c',
    bottom: '#3d4450',
    skin: '#dfb896',
    style: 'short',
  }),
  person('neighbour', w('t1-w0192', 'rinjin'), 1.68, {
    hair: '#4a4440',
    top: '#b9b08a',
    bottom: '#55504a',
    skin: '#e6c09a',
    style: 'short',
  }),
  person('adult', w('t1-w0284', 'otona'), 1.7, {
    hair: '#2b2320',
    top: '#e9e4d8',
    bottom: '#5a6a7a',
    skin: '#e8c29c',
    style: 'short',
  }),
  person('teen', w('t1-w0291', 'wakamono'), 1.58, {
    hair: '#5a3a2a',
    top: '#3a3a40',
    bottom: '#7a8a9a',
    skin: '#f0cfae',
    style: 'bob',
  }),
  person('boss', w('t1-w0292', 'joushi'), 1.75, {
    hair: '#55504c',
    top: '#2f3440',
    bottom: '#2f3440',
    skin: '#dfb896',
    style: 'short',
  }),
  person('employee', w('t1-w0293', 'shain'), 1.7, {
    hair: '#231d1a',
    top: '#5a6478',
    bottom: '#3a3f4a',
    skin: '#e6c09a',
    style: 'short',
  }),

  // ── zwierzęta ──
  animal('dog', w('t1-w0376', 'inu'), 'dog', [0.24, 0.46, 0.66], { coat: '#c99a5a', patch: '#f2e6cf' }),
  animal('bird', w('t1-w0378', 'tori'), 'bird', [0.14, 0.16, 0.2], { coat: '#5a8fc2', belly: '#f2e6cf' }),
  animal('horse', w('t1-w0379', 'uma'), 'horse', [0.5, 1.6, 1.9], { coat: '#8a5a3c', mane: '#2a2420' }),
  animal('bear', w('t1-w0380', 'kuma'), 'bear', [0.8, 1.05, 1.5], { coat: '#5a4030' }),
  animal('snake', w('t1-w0382', 'hebi'), 'snake', [0.34, 0.1, 0.5], { coat: '#6a9a4a' }),

  // ── budynki i ulica ──
  building('house', w('t1-w0058', 'ie'), 'house', [4.6, 3.6, 3.8]),
  building('shop', w('t1-w0076', 'mise'), 'shop', [3.4, 3.2, 3.2]),
  building('restaurant', w('t1-w0232', 'resutoran'), 'restaurant', [3, 3, 3.2]),
  building('tower', w('t1-w0181', 'tatemono'), 'tower', [2.2, 6.8, 2.4]),
  building('school', w('t1-w0059', 'gakkou'), 'school', [5.8, 4.4, 3.4]),
  building('station', w('t1-w0080', 'eki'), 'station', [5.2, 3.2, 2.4]),
  thing('stairs', w('t1-w0162', 'kaidan'), 'stairs', [1.4, 0.45, 1.6], []),
  thing('platform', null, 'platform', [9.6, 0.45, 1.3], ['surface'], { label: 'peron' }),
  thing('train', w('t1-w0079', 'densha'), 'train', [1.5, 2, 7.6], ['vehicle']),
  thing('car', w('t1-w0078', 'kuruma'), 'car', [1.35, 1.2, 2.9], ['vehicle'], { look: { paint: '#c2452f' } }),
  thing('parking', w('t1-w0196', 'chuushajou'), 'parking', [2.8, 1.9, 2.6], []),
  thing('postbox', w('t1-w0198', 'posuto'), 'postbox', [0.36, 1.05, 0.34], []),
  thing('streetlight', null, 'streetlight', [0.3, 3.1, 0.3], ['switchable', 'light', 'dusk-light'], {
    state: { on: false },
    label: 'latarnia',
  }),
  thing('bench', null, 'bench', [1.3, 0.78, 0.46], ['seat'], { surfaceY: 0.42, label: 'ławka' }),
  thing('crossing', null, 'crossing', [1.8, 0.01, 2.9], [], { label: 'przejście dla pieszych' }),

  // ── przyroda ──
  thing('tree', w('t1-w0100', 'ki'), 'tree', [1.9, 3.3, 1.9], ['plant']),
  thing('tree-sakura', w('t1-w0100', 'ki'), 'tree', [2.1, 3.1, 2.1], ['plant'], { look: { kind: 'sakura' } }),
  thing('tree-pine', w('t1-w0100', 'ki'), 'tree', [1.5, 3.6, 1.5], ['plant'], { look: { kind: 'pine' } }),
  thing('flowers', w('t1-w0095', 'hana'), 'flowerbed', [0.9, 0.34, 0.6], ['plant'], {
    state: { pretty: true, beautiful: true },
  }),
  thing('grass', w('t1-w0384', 'kusa'), 'grass', [0.6, 0.3, 0.6], ['plant']),
  thing('plant', w('t1-w0383', 'shokubutsu'), 'planter', [0.34, 0.6, 0.34], ['plant']),
  thing('leaf', w('t1-w0385', 'ha'), 'leaf', [0.16, 0.02, 0.24], ['portable'], { state: { scale: 'small' } }),
  thing('seed', w('t1-w0386', 'tane'), 'seed', [0.07, 0.045, 0.07], ['portable'], { state: { scale: 'small' } }),
  thing('soil', w('t1-w0369', 'tsuchi'), 'soilbed', [1.3, 0.14, 0.9], ['surface']),
  thing('stone', w('t1-w0370', 'ishi'), 'stone', [0.5, 0.34, 0.42], ['portable', 'seat'], { surfaceY: 0.3 }),
  thing('sand', w('t1-w0371', 'suna'), 'sandcastle', [0.8, 0.5, 0.8], []),
  thing('campfire', w('t1-w0093', 'hi'), 'campfire', [0.6, 0.5, 0.6], ['switchable', 'light'], {
    state: { on: true, temp: 'hot' },
  }),
  thing('mountain', w('t1-w0092', 'yama'), 'mountain', [4.6, 5.2, 4.6], [], {
    also: [w('t1-w0363', 'yama')],
    state: { scale: 'big', height: 'high' },
  }),
  thing('island', w('t1-w0368', 'shima'), 'island', [1.9, 0.9, 1.7], [], { state: { scale: 'small' } }),
  thing('bridge', null, 'bridge', [2.2, 0.5, 1.1], [], { label: 'mostek' }),
];

const MICHI = w('t1-w0077', 'michi');

const ROOMS: readonly Room[] = [
  {
    id: 'street',
    noun: MICHI,
    label: 'ulica',
    floor: [-14, -1.5, 14, 1.5],
    floorY: 0,
    hub: [0, 0, 0],
    ground: 'asphalt',
    outdoor: true,
    doors: [
      { to: 'garden', at: [-10.5, 0, -1.5] },
      { to: 'shops', at: [-2.5, 0, -1.5] },
      { to: 'schoolyard', at: [5.5, 0, -1.5] },
      { to: 'hill', at: [11.5, 0, -1.5] },
      { to: 'forest', at: [-8.5, 0, 1.5] },
      { to: 'station', at: [0, 0, 1.5] },
      { to: 'beach', at: [9.5, 0, 1.5] },
    ],
  },
  {
    id: 'garden',
    noun: w('t1-w0163', 'niwa'),
    label: 'ogród przy domu',
    floor: [-14, -9, -7, -1.5],
    floorY: 0,
    hub: [-10.5, 0, -2.6],
    ground: 'grass',
    outdoor: true,
    doors: [{ to: 'street', at: [-10.5, 0, -1.5] }],
  },
  {
    id: 'shops',
    noun: w('t1-w0076', 'mise'),
    alsoNouns: [w('t1-w0232', 'resutoran')],
    label: 'przed sklepami',
    floor: [-7, -9, 2, -1.5],
    floorY: 0,
    hub: [-2.5, 0, -2.6],
    ground: 'paving',
    outdoor: true,
    doors: [{ to: 'street', at: [-2.5, 0, -1.5] }],
  },
  {
    id: 'schoolyard',
    noun: w('t1-w0059', 'gakkou'),
    label: 'szkoła',
    floor: [2, -9, 9, -1.5],
    floorY: 0,
    hub: [5.5, 0, -2.6],
    ground: 'gravel',
    outdoor: true,
    doors: [{ to: 'street', at: [5.5, 0, -1.5] }],
  },
  {
    id: 'hill',
    noun: w('t1-w0092', 'yama'),
    alsoNouns: [w('t1-w0363', 'yama')],
    label: 'pod górą',
    floor: [9, -9, 14, -1.5],
    floorY: 0,
    hub: [11.5, 0, -2.6],
    ground: 'grass',
    outdoor: true,
    doors: [{ to: 'street', at: [11.5, 0, -1.5] }],
  },
  {
    id: 'river',
    noun: w('t1-w0361', 'kawa'),
    label: 'rzeka',
    floor: [-14, 1.5, -12.5, 9],
    floorY: 0,
    hub: [-13.25, 0, 5],
    ground: 'water',
    outdoor: true,
    doors: [],
  },
  {
    id: 'forest',
    noun: w('t1-w0365', 'mori'),
    label: 'las',
    floor: [-12.5, 1.5, -5, 9],
    floorY: 0,
    hub: [-8.5, 0, 2.8],
    ground: 'grass',
    outdoor: true,
    doors: [{ to: 'street', at: [-8.5, 0, 1.5] }],
  },
  {
    id: 'station',
    noun: w('t1-w0080', 'eki'),
    label: 'stacja',
    floor: [-5, 1.5, 5, 7.4],
    floorY: 0,
    hub: [0, 0, 2.6],
    ground: 'paving',
    outdoor: true,
    doors: [{ to: 'street', at: [0, 0, 1.5] }],
  },
  {
    id: 'rails',
    noun: null,
    label: 'tory',
    floor: [-5, 7.4, 5, 9],
    floorY: 0,
    hub: [0, 0, 8.2],
    ground: 'gravel',
    outdoor: true,
    doors: [],
  },
  {
    id: 'beach',
    noun: w('t1-w0367', 'hama'),
    label: 'plaża',
    floor: [5, 1.5, 14, 5.5],
    floorY: 0,
    hub: [9.5, 0, 3],
    ground: 'sand',
    outdoor: true,
    doors: [{ to: 'street', at: [9.5, 0, 1.5] }],
  },
  {
    id: 'sea',
    noun: w('t1-w0091', 'umi'),
    alsoNouns: [w('t1-w0360', 'umi')],
    label: 'morze',
    floor: [5, 5.5, 14, 9],
    floorY: 0,
    hub: [9.5, 0, 7.2],
    ground: 'water',
    outdoor: true,
    doors: [],
  },
];

const ENTITIES: readonly EntityInit[] = [
  // ogród i dom
  { id: 'house', kind: 'house', room: 'garden', pos: [-11, 0, -6.5] },
  { id: 'father', kind: 'father', room: 'garden', pos: [-11.6, 0, -3.6], yaw: 0.3 },
  { id: 'mother', kind: 'mother', room: 'garden', pos: [-10.6, 0, -3.4], yaw: -0.2 },
  { id: 'bench-garden', kind: 'bench', room: 'garden', pos: [-8.5, 0, -4.2] },
  { id: 'grandfather', kind: 'grandfather', room: 'garden', pos: [-8.9, 0, -3.5], yaw: 0.2 },
  { id: 'grandmother', kind: 'grandmother', room: 'garden', pos: [-8.1, 0, -3.5], yaw: -0.3 },
  { id: 'little-sister', kind: 'little-sister', room: 'garden', pos: [-9.7, 0, -2.4], yaw: 2.6 },
  { id: 'little-brother', kind: 'little-brother', room: 'garden', pos: [-12.8, 0, -2.3], yaw: 1.2 },
  { id: 'baby', kind: 'baby', room: 'garden', pos: [-12.6, 0, -4.1], yaw: 0.5 },
  { id: 'dog', kind: 'dog', room: 'garden', pos: [-7.7, 0, -2.5], yaw: -1.9 },
  { id: 'sakura', kind: 'tree-sakura', room: 'garden', pos: [-8.0, 0, -7.6] },
  { id: 'soil', kind: 'soil', room: 'garden', pos: [-7.9, 0, -5.5] },
  { id: 'seed', kind: 'seed', room: 'garden', on: 'soil' },
  { id: 'flowers-garden', kind: 'flowers', room: 'garden', pos: [-13.3, 0, -5.2], yaw: HALF },
  { id: 'plant', kind: 'plant', room: 'garden', pos: [-13.5, 0, -3.3] },

  // sklepy
  { id: 'shop', kind: 'shop', room: 'shops', pos: [-5.2, 0, -6.7] },
  { id: 'restaurant', kind: 'restaurant', room: 'shops', pos: [-1.9, 0, -6.7] },
  { id: 'tower', kind: 'tower', room: 'shops', pos: [0.85, 0, -7.3] },
  { id: 'postbox', kind: 'postbox', room: 'shops', pos: [-3.45, 0, -4.6] },
  { id: 'parking', kind: 'parking', room: 'shops', pos: [0.4, 0, -3.6] },
  { id: 'woman', kind: 'woman', room: 'shops', pos: [-4.6, 0, -3.6], yaw: 2.9 },
  { id: 'man', kind: 'man', room: 'shops', pos: [-2.1, 0, -3.3], yaw: 2.6 },
  { id: 'neighbour', kind: 'neighbour', room: 'shops', pos: [-6.2, 0, -2.5], yaw: -1.2 },
  { id: 'big-sister', kind: 'big-sister', room: 'shops', pos: [-5.5, 0, -4.2], yaw: 3 },
  { id: 'streetlight-1', kind: 'streetlight', room: 'shops', pos: [-6.7, 0, -1.9] },
  { id: 'streetlight-2', kind: 'streetlight', room: 'shops', pos: [1.6, 0, -1.9] },

  // szkoła
  { id: 'school', kind: 'school', room: 'schoolyard', pos: [5.6, 0, -6.6] },
  { id: 'teacher', kind: 'teacher', room: 'schoolyard', pos: [4.2, 0, -3.8], yaw: 0.5 },
  { id: 'child', kind: 'child', room: 'schoolyard', pos: [5.4, 0, -3.0], yaw: 3.4 },
  { id: 'boy', kind: 'boy', room: 'schoolyard', pos: [6.5, 0, -3.5], yaw: 3 },
  { id: 'girl', kind: 'girl', room: 'schoolyard', pos: [7.5, 0, -2.8], yaw: 3.6 },

  // pod górą
  { id: 'mountain', kind: 'mountain', room: 'hill', pos: [11.6, 0, -6.3] },
  { id: 'bear', kind: 'bear', room: 'hill', pos: [10.4, 0, -3.0], yaw: 0.9 },
  { id: 'pine-1', kind: 'tree-pine', room: 'hill', pos: [13.2, 0, -2.7] },
  { id: 'pine-2', kind: 'tree-pine', room: 'hill', pos: [9.8, 0, -4.9] },

  // ulica
  { id: 'car', kind: 'car', room: 'street', pos: [3.2, 0, 0.55], yaw: HALF },
  { id: 'crossing', kind: 'crossing', room: 'street', pos: [-2.5, 0, 0] },
  { id: 'big-brother', kind: 'big-brother', room: 'street', pos: [-1.9, 0, -1.2], yaw: 0 },

  // las i rzeka
  { id: 'tree-1', kind: 'tree', room: 'forest', pos: [-11.2, 0, 6.9] },
  { id: 'tree-2', kind: 'tree', room: 'forest', pos: [-9.1, 0, 7.9] },
  { id: 'tree-3', kind: 'tree', room: 'forest', pos: [-6.9, 0, 7.3] },
  { id: 'tree-4', kind: 'tree', room: 'forest', pos: [-10.4, 0, 4.4] },
  { id: 'tree-5', kind: 'tree-pine', room: 'forest', pos: [-5.9, 0, 5.3] },
  { id: 'bird', kind: 'bird', room: 'forest', pos: [-10.4, 3.25, 4.4], yaw: 0.8 },
  { id: 'campfire', kind: 'campfire', room: 'forest', pos: [-8.3, 0, 4.6] },
  { id: 'stone', kind: 'stone', room: 'forest', pos: [-7.4, 0, 3.9], yaw: 0.4 },
  { id: 'grass', kind: 'grass', room: 'forest', pos: [-9.7, 0, 2.9] },
  { id: 'flowers-forest', kind: 'flowers', room: 'forest', pos: [-11.6, 0, 3.1] },
  { id: 'leaf', kind: 'leaf', room: 'forest', pos: [-8.9, 0, 6.1], yaw: 0.7 },
  { id: 'horse', kind: 'horse', room: 'forest', pos: [-6.3, 0, 2.9], yaw: -1.2 },
  { id: 'snake', kind: 'snake', room: 'forest', pos: [-11.5, 0, 5.5], yaw: 1 },
  { id: 'bridge', kind: 'bridge', room: 'river', pos: [-13.25, 0, 3.4], yaw: HALF },

  // stacja
  { id: 'station', kind: 'station', room: 'station', pos: [-0.4, 0, 4.7] },
  { id: 'stairs', kind: 'stairs', room: 'station', pos: [3.6, 0, 5.3], yaw: Math.PI },
  { id: 'platform', kind: 'platform', room: 'station', pos: [0, 0, 6.72] },
  { id: 'train', kind: 'train', room: 'rails', pos: [-0.6, 0, 8.2], yaw: HALF },
  { id: 'resident', kind: 'resident', room: 'station', pos: [1.2, 0, 2.3], yaw: 3.3 },
  { id: 'employee', kind: 'employee', room: 'station', pos: [-2.2, 0, 2.6], yaw: 2.9 },
  { id: 'boss', kind: 'boss', room: 'station', pos: [-3.2, 0, 2.9], yaw: 2.2 },
  { id: 'teen', kind: 'teen', room: 'station', pos: [3.4, 0, 2.6], yaw: 3.6 },
  { id: 'streetlight-3', kind: 'streetlight', room: 'station', pos: [-4.5, 0, 1.9] },
  { id: 'streetlight-4', kind: 'streetlight', room: 'station', pos: [4.6, 0, 1.9] },

  // plaża i morze
  { id: 'sand', kind: 'sand', room: 'beach', pos: [8.2, 0, 4.3] },
  { id: 'adult', kind: 'adult', room: 'beach', pos: [10.6, 0, 3.1], yaw: 0.4 },
  { id: 'island', kind: 'island', room: 'sea', pos: [11.6, 0, 7.5] },
];

export const TOWN_SCENE: SceneDef = {
  id: 'town',
  title: 'Miasto',
  noun: w('t1-w0075', 'machi'),
  gates: [
    { entity: 'house', action: 'enter', to: 'home', arrive: 'hall', label: 'wejść do środka' },
    { entity: 'mountain', action: 'enter', to: 'clock', arrive: 'numbers', label: 'wejść na górę, do zegara nieba' },
  ],
  rooms: ROOMS,
  entities: ENTITIES,
  home: 'garden',
  env: { minute: 10 * 60 + 40 },
};

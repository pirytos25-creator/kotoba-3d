import type { Vector3 } from 'three';
import { P } from '../kit/palette.ts';
import { shape, type Shape } from '../kit/shape.ts';
import { isOn, solid, str, type Builder, type Look, type ModelDef, type PartDef, type Values } from './types.ts';

/**
 * Modele Zegara nieba. Tarcza, wskazówki, słońce i księżyc czytają wygładzony czas świata
 * (`values.minute`), więc wszystkie poruszają się razem i zawsze pokazują tę samą chwilę.
 * Znaki miesięcy i liczb mają własny plik: `clock-signs.ts`.
 */

type V3 = readonly [number, number, number];
const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const BRASS = '#c99a3f';
const BRASS_DARK = '#8f6a2a';
const NIGHT = '#22345a';
const IVORY = '#f4e8c8';

export const num = (look: Look, key: string, fallback: number): number => {
  const value = look[key];
  return typeof value === 'number' ? value : fallback;
};
/** Rozrzut bez losowości: ten sam kształt przy każdym uruchomieniu. */
export const scatter = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Punkt tarczy: `turn` to ułamek obrotu od dwunastej, zgodnie z ruchem zegara. */
const at = (r: number, turn: number, y = 0): V3 => [Math.sin(turn * TAU) * r, y, -Math.cos(turn * TAU) * r];
/** Obrót, po którym oś Z bryły biegnie wzdłuż promienia. */
const along = (turn: number): V3 => [0, -turn * TAU, 0];

const minuteOf = (v: Values): number => v.minute ?? 0;
const ramp = (value: number, from: number, to: number): number =>
  Math.min(1, Math.max(0, (value - from) / (to - from)));

/** Świecący krąg u podstawy znaku, który teraz obowiązuje (dzisiejszy dzień, ten miesiąc, ta liczba). */
export const halo = (r: number, y = 0.03): PartDef => ({
  name: 'halo',
  shape: shape().ring(r, 0.028, P.lampWarm, [0, y, 0], { seg: 28, layer: 'glow' }),
  show: isOn,
});

export const pedestal = (r: number, h: number, hex: string = P.stone): Shape =>
  shape()
    .cyl(r, r * 1.08, h * 0.7, hex, [0, 0, 0], { seg: 8, shade: 0.3 })
    .cyl(r * 0.86, r, h * 0.3, hex, [0, h * 0.7, 0], { seg: 8, shade: 0 });

// ───────────── tarcza z miasteczkiem ─────────────

const FACE = 2.55;
const LANE = 3.18;
/** Środek pasa, na którym stoją domy. */
const TOWN = 2.85;

interface House {
  turn: number;
  r: number;
  w: number;
  d: number;
  h: number;
  wall: string;
  roof: string;
  /** Kilka okien świeci całą noc: ktoś jeszcze nie śpi. */
  late: boolean;
}
const WALLS = ['#efe6d3', '#d9c3a0', '#e6d6c4', '#c9b694', '#f4efe2'];
const ROOFS = [P.kawara, '#5a4a44', '#4a5a66', '#7a3b30', P.kawara];
const HOUSES: readonly House[] = Array.from({ length: 30 }, (_, i) => ({
  turn: (i + 0.5) / 30,
  r: TOWN + (scatter(i, 2) - 0.5) * 0.06,
  w: 0.23 + scatter(i, 3) * 0.12,
  d: 0.19 + scatter(i, 4) * 0.06,
  h: 0.17 + scatter(i, 5) ** 2 * 0.36,
  wall: WALLS[i % WALLS.length]!,
  roof: ROOFS[(i * 3) % ROOFS.length]!,
  late: scatter(i, 6) > 0.8,
}));

/**
 * Okna domów na dwóch ścianach widocznych z ogrodu: od środka tarczy i od zewnątrz.
 * Wysokości liczone są od ziemi miasteczka.
 */
function windows(pick: (house: House) => boolean, hex: string, glow: boolean): Shape {
  const s = shape();
  for (const house of HOUSES) {
    if (!pick(house)) continue;
    const rows = house.h > 0.3 ? 2 : 1;
    for (let row = 0; row < rows; row++)
      for (const side of [-1, 1])
        for (const x of glow ? [-0.24, 0.24] : [0]) {
          const base = at(house.r + side * (house.d / 2 + (glow ? 0.004 : 0)), house.turn);
          const shift = at(x * house.w, house.turn + 0.25);
          const spot: V3 = [base[0] + shift[0], 0.05 + row * 0.13, base[2] + shift[2]];
          s.box([glow ? 0.045 : house.w * 0.72, 0.045, 0.006], hex, spot, {
            rot: along(house.turn),
            round: 0,
            shade: 0,
            layer: glow ? 'glow' : 'lit',
          });
        }
  }
  return s;
}

/** Płaski krąg: pas na ziemi o podanym promieniu i szerokości. */
const band = (s: Shape, r: number, width: number, y: number, hex: string, seg = 56): Shape =>
  s.lathe(
    [
      [r + width / 2, y],
      [r - width / 2, y],
    ],
    hex,
    [0, 0, 0],
    { seg, shade: 0 },
  );

/** Kreski minut i godzin, złote kropki z numerem godziny i gwiazdy na środku tarczy. */
function dialMarks(body: Shape, y: number): void {
  for (let i = 0; i < 60; i++) {
    const turn = i / 60;
    const hour = i % 5 === 0;
    const [tw, td] = i % 15 === 0 ? [0.1, 0.3] : hour ? [0.055, 0.22] : [0.016, 0.08];
    // Kreski godzin świecą lekko same, żeby tarczę dało się odczytać także w nocy.
    body.box([tw, 0.012, td], hour ? '#e9dcb4' : BRASS, at(FACE - 0.08 - td / 2, turn, y), {
      rot: along(turn),
      round: 0,
      shade: 0,
      layer: hour ? 'glow' : 'lit',
    });
  }
  // Godzina jest ilością: przy każdej leży tyle złotych kropek, ile wynosi jej numer.
  for (let hour = 1; hour <= 12; hour++) {
    const turn = (hour % 12) / 12;
    const perRow = hour <= 4 ? 2 : 3;
    for (let k = 0; k < hour; k++) {
      const row = Math.floor(k / perRow);
      const inRow = Math.min(perRow, hour - row * perRow);
      const base = at(FACE - 0.48 - row * 0.095, turn, y);
      const shift = at(((k % perRow) - (inRow - 1) / 2) * 0.095, turn + 0.25);
      body.box([0.056, 0.016, 0.056], '#e0b64e', [base[0] + shift[0], y, base[2] + shift[2]], {
        rot: along(turn + 0.125),
        round: 0,
        shade: 0,
        layer: 'glow',
      });
    }
  }
  for (let i = 0; i < 26; i++)
    body.box([0.022, 0.006, 0.022], i % 3 ? '#8fa3cf' : IVORY, at(0.4 + scatter(i, 8) * 1.08, scatter(i, 9), y), {
      rot: [0, i, 0],
      round: 0,
      shade: 0,
    });
}

function townHouses(): Shape {
  const top = 0;
  const town = shape();
  for (const house of HOUSES) {
    const base = at(house.r, house.turn, top);
    town
      .box([house.w, house.h, house.d], house.wall, base, { rot: along(house.turn), round: 0, shade: 0.2 })
      .cone(0.74, house.h * 0.36 + 0.06, house.roof, [base[0], top + house.h, base[2]], {
        seg: 4,
        rot: along(house.turn),
        scale: [(house.w + 0.06) * 0.8, 1, (house.d + 0.06) * 0.8],
      });
  }
  for (let i = 0; i < 30; i++)
    if (scatter(i, 11) > 0.45)
      town.cone(
        0.055,
        0.17 + scatter(i, 13) * 0.08,
        i % 4 ? P.leafDark : '#e9a6ae',
        at(TOWN - 0.08 + scatter(i, 12) * 0.22, i / 30, top),
        { seg: 6 },
      );
  // Pagoda na dwunastej, brama na szóstej: po nich poznaje się górę i dół tarczy.
  const [px, , pz] = at(TOWN, 0);
  for (let i = 0; i < 4; i++) {
    const side = 0.24 - i * 0.035;
    town
      .box([side, 0.12, side], '#b5523f', [px, top + i * 0.17, pz], { round: 0 })
      .cone(side + 0.03, 0.07, P.kawara, [px, top + 0.11 + i * 0.17, pz], { seg: 4, rot: [0, Math.PI / 4, 0] });
  }
  town.cone(0.02, 0.2, BRASS, [px, top + 0.7, pz], { seg: 5 });
  const [gx, , gz] = at(TOWN, 0.5);
  const red = '#c8452f';
  for (const x of [-0.14, 0.14]) town.cyl(0.02, 0.024, 0.32, red, [gx + x, top, gz], { seg: 6 });
  return town
    .box([0.42, 0.035, 0.05], red, [gx, top + 0.32, gz], { round: 0 })
    .box([0.34, 0.025, 0.03], red, [gx, top + 0.25, gz], { round: 0 })
    .merge(windows(() => true, '#51606e', false));
}

const dial: Builder = ([w, h]) => {
  const R = w / 2;
  const top = h * 0.8;
  const body = shape()
    // Tarcza stoi na dwóch kamiennych stopniach, jak pomnik.
    .cyl(R + 0.26, R + 0.28, 0.16, '#a39b88', [0, 0, 0], { seg: 56, shade: 0.3 })
    .cyl(R, R + 0.07, top - 0.22, '#8f8673', [0, 0.16, 0], { seg: 56, shade: 0.35 })
    .ring(R, 0.045, BRASS, [0, top - 0.05, 0], { seg: 56 })
    // Ziemia miasteczka i tory, po których jeździ tramwaj.
    .cyl(R - 0.02, R - 0.02, 0.06, '#8fa873', [0, top - 0.06, 0], { seg: 56, shade: 0 })
    .cyl(FACE, FACE, 0.05, NIGHT, [0, top, 0], { seg: 56, shade: 0 })
    .ring(FACE, 0.035, BRASS, [0, top + 0.045, 0], { seg: 56 })
    .cyl(0.2, 0.24, 0.06, BRASS, [0, top + 0.04, 0], { seg: 18 });
  band(body, LANE, 0.03, top + 0.004, '#6b6456');
  band(body, LANE - 0.07, 0.03, top + 0.004, '#6b6456');
  band(body, 1.56, 0.03, top + 0.054, BRASS_DARK);
  dialMarks(body, top + 0.05);
  return solid(body);
};

/** Miasteczko na brzegu tarczy: żyje w rytmie doby, choć czas można przewijać w obie strony. */
const miniTown: Builder = () => {
  const tram = shape()
    .box([0.11, 0.1, 0.3], '#c8452f', [0, 0.02, 0], { round: 0.02 })
    .box([0.115, 0.04, 0.26], '#f4efe2', [0, 0.065, 0], { round: 0 })
    .box([0.09, 0.016, 0.26], '#5a4a44', [0, 0.12, 0], { round: 0 });
  const people = shape();
  const COATS = [P.indigo, P.madder, P.yellow, '#5a8fc2', P.green, P.purple];
  for (let i = 0; i < 24; i++) {
    const spot = at(TOWN - 0.22 + scatter(i, 21) * 0.46, (i + scatter(i, 22) * 0.7) / 24);
    people
      .cone(0.024, 0.08, COATS[i % COATS.length]!, spot, { seg: 5 })
      .box([0.03, 0.03, 0.03], P.skin, [spot[0], 0.07, spot[2]], { round: 0, shade: 0 });
  }
  const only = (shown: boolean): number => (shown ? 1 : 0.0001);
  const hour = (v: Values): number => minuteOf(v) / 60;
  return {
    clock: true,
    spot: (_v, out) => void out.set(...at(TOWN, 0.4)),
    // Po zmroku miasteczko świeci na cały krąg dni: to ono jest lampą tego ogrodu.
    light: { color: '#ffca85', reach: 7, height: 1.7 },
    parts: [
      { name: 'town', shape: townHouses() },
      // Okna: o zmierzchu zapalają się wszystkie, przed północą zostaje kilka.
      {
        name: 'windows',
        shape: windows((house) => !house.late, '#ffd27a', true),
        pose: (v, pose) =>
          void pose.scale.setScalar(only((hour(v) > 17.5 && hour(v) < 23) || (hour(v) > 5 && hour(v) < 6.5))),
      },
      {
        name: 'windows-late',
        shape: windows((house) => house.late, '#ffc25e', true),
        pose: (v, pose) => void pose.scale.setScalar(only(hour(v) > 17.5 || hour(v) < 6.5)),
      },
      // Tramwaj objeżdża tarczę raz na godzinę; w nocy stoi przy bramie.
      {
        name: 'tram',
        shape: tram,
        pose: (v, pose) => {
          const turn = hour(v) < 5.5 || hour(v) > 23.5 ? 0.5 : hour(v) % 1;
          pose.pos.set(...at(LANE - 0.035, turn));
          pose.rot.y = -turn * TAU + HALF;
        },
      },
      // Mieszkańcy wychodzą rano i wracają do domów wieczorem.
      {
        name: 'people',
        shape: people,
        pose: (v, pose) => {
          const out = Math.min(ramp(hour(v), 6, 7.5), 1 - ramp(hour(v), 20, 22));
          pose.scale.set(1, Math.max(0.0001, out), 1);
          pose.rot.y = (-hour(v) / 24) * TAU;
        },
      },
    ],
  };
};

// ───────────── łuk słońca i księżyca ─────────────

const skyArch: Builder = ([w]) => {
  const R = w / 2;
  const arc = { rot: [-HALF, 0, 0] as V3, seg: 40, arc: Math.PI };
  const s = shape()
    .ring(R, 0.028, BRASS, [0, 0, 0], arc)
    .ring(R - 0.1, 0.012, BRASS_DARK, [0, 0, 0], arc);
  // Godziny od szóstej do osiemnastej: po jednej na koralik, większe co trzy; w południe najjaśniejszy.
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    const hex = i === 6 ? '#ffd56a' : BRASS;
    s.ball(i % 3 === 0 ? 0.07 : 0.042, hex, [Math.cos(a) * R, Math.sin(a) * R, 0], { seg: 8 });
  }
  for (const x of [-R, R]) s.cyl(0.11, 0.16, 0.14, P.stone, [x, 0, 0], { seg: 8 });
  return solid(s);
};

const ARCH = 3.75;
/** Miejsce ciała niebieskiego na łuku: o szóstej wschodzi po prawej, o osiemnastej zachodzi po lewej. */
const onArch = (minute: number, out: Vector3): number => {
  const phi = ((minute - 360) / 720) * Math.PI;
  out.set(Math.cos(phi) * ARCH, Math.sin(phi) * ARCH, 0);
  return out.y;
};

/** Słońce albo księżyc; `shift` to przesunięcie drogi w minutach (księżyc idzie pół doby za słońcem). */
const orb = (height: number, body: Shape, shift: number): ModelDef => ({
  clock: true,
  lingers: true,
  spot: (v, out) => {
    onArch(minuteOf(v) + shift, out);
    out.y -= height / 2;
  },
  parts: [
    {
      name: 'body',
      shape: body,
      pivot: [0, height / 2, 0],
      pose: (v, pose) => {
        const up = onArch(minuteOf(v) + shift, pose.pos);
        pose.pos.y -= height / 2;
        // Za horyzontem kula maleje do zera, zamiast wisieć pod ziemią.
        pose.scale.setScalar(Math.max(0.0001, ramp(up, -0.25, 0.35)));
      },
    },
  ],
});

const archSun: Builder = ([w, h]) => {
  const r = w * 0.34;
  const s = shape().ball(r, '#ffc94a', [0, h / 2, 0], { seg: 16, layer: 'glow' });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    s.cone(0.045, 0.13, '#ffab3a', [Math.cos(a) * r, h / 2 + Math.sin(a) * r, 0], {
      seg: 4,
      rot: [0, 0, a - HALF],
      layer: 'glow',
    });
  }
  return orb(h, s, 0);
};

const archMoon: Builder = ([w, h]) => {
  const r = w * 0.44;
  const s = shape().ball(r, '#f3ecd2', [0, h / 2, 0], { seg: 16, layer: 'glow' });
  for (const [size, x, y, z] of [
    [0.22, 0.3, 0.25, 0.84],
    [0.15, -0.35, -0.2, 0.88],
    [0.12, 0.1, -0.5, 0.82],
  ] as const)
    s.ball(r * size, '#d9cfae', [r * x, h / 2 + r * y, r * z], { seg: 7, layer: 'glow', scale: [1, 1, 0.4] });
  return orb(h, s, 720);
};

// ───────────── wskazówki ─────────────

const HANDS = {
  hour: { round: 720, reach: 1.34, color: '#f0c65a' },
  minute: { round: 60, reach: 2.14, color: IVORY },
  second: { round: 1, reach: 2.3, color: '#d8523c' },
} as const;

function drawHand(which: keyof typeof HANDS, hex: string, layer: 'lit' | 'glass'): Shape {
  const o = { layer, shade: 0.1 } as const;
  const tip = { ...o, rot: [0, Math.PI / 4, 0] as V3 };
  if (which === 'hour')
    return shape()
      .box([0.15, 0.05, 0.95], hex, [0, 0, -0.35], o)
      .cyl(0.2, 0.2, 0.05, hex, [0, 0, -0.95], { ...o, seg: 18 })
      .box([0.18, 0.05, 0.18], hex, [0, 0, -1.16], tip);
  if (which === 'minute')
    return shape().box([0.09, 0.05, 1.95], hex, [0, 0, -0.85], o).box([0.16, 0.05, 0.16], hex, [0, 0, -1.9], tip);
  return shape()
    .box([0.03, 0.04, 2.5], hex, [0, 0, -0.95], { ...o, round: 0 })
    .cyl(0.09, 0.09, 0.045, hex, [0, 0, 0.3], { ...o, seg: 12 })
    .cyl(0.06, 0.06, 0.045, hex, [0, 0, -1.95], { ...o, seg: 10 });
}

const HAND_SCALE = 1.1;

const hand: Builder = (_size, look) => {
  const which = str(look, 'hand', 'hour') as keyof typeof HANDS;
  const { round, reach, color } = HANDS[which];
  // Świecący środek wskazówki: godzinę widać także o północy.
  const inlay = { round: 0, shade: 0, layer: 'glow' } as const;
  const body = shape().merge(drawHand(which, color, 'lit'), [0, 0, 0], [0, 0, 0], HAND_SCALE);
  if (which === 'hour')
    body
      .cyl(0.12, 0.12, 0.062, NIGHT, [0, 0, -0.95 * HAND_SCALE], { seg: 14 })
      .box([0.06, 0.06, 0.66], '#ffe3a0', [0, 0, -0.42], inlay);
  if (which === 'minute') body.box([0.036, 0.06, 1.75], '#fff3d0', [0, 0, -0.98], inlay);
  if (which === 'second') body.cyl(0.07, 0.09, 0.07, BRASS, [0, 0, 0], { seg: 12 });
  const turnOf = (minute: number): number => (minute % round) / round;
  const parts: PartDef[] = [
    { name: 'body', shape: body, pose: (v, pose) => void (pose.rot.y = -turnOf(minuteOf(v)) * TAU) },
  ];
  // Blade wskazówki pokazują chwilę, którą gracz odłożył do porównania.
  if (which !== 'second')
    parts.push({
      name: 'mark',
      shape: shape().merge(drawHand(which, '#cfe0ff', 'glass'), [0, 0, 0], [0, 0, 0], HAND_SCALE),
      pose: (v, pose) => {
        const mark = v.markMinute ?? -1;
        pose.pos.y = -0.03;
        pose.rot.y = -turnOf(Math.max(0, mark)) * TAU;
        pose.scale.setScalar(mark < 0 ? 0.0001 : 1);
      },
    });
  return {
    clock: true,
    parts,
    spot: (v, out) => void out.set(...at(reach, turnOf(minuteOf(v)))),
  };
};

// ───────────── kręgi i dni ─────────────

const ringPath: Builder = (_size, look) => {
  const r = num(look, 'radius', 4);
  const parts = num(look, 'parts', 7);
  const week = parts === 7;
  const half = week ? 0.36 : 0.44;
  const s = shape().lathe(
    [
      [r + half, 0],
      [r + half, 0.02],
      [r + half - 0.02, 0.024],
      [r - half + 0.02, 0.024],
      [r - half, 0.02],
      [r - half, 0],
    ],
    week ? '#c9b48a' : '#a9b59c',
    [0, 0, 0],
    { seg: 84, shade: 0 },
  );
  for (let i = 0; i < parts; i++)
    s.box([0.05, 0.012, half * 2 - 0.06], week ? '#8f7a54' : '#73806a', at(r, (i + 0.5) / parts, 0.02), {
      rot: along((i + 0.5) / parts),
      round: 0,
      shade: 0,
    });
  return {
    parts: [{ name: 'body', shape: s }],
    // Podpis staje na wolnym odcinku ścieżki przed zegarem, a nie na środku koła.
    spot: (_v, out) => void out.set(...at(r, week ? 0.5 : 0.5 + 0.5 / parts)),
  };
};

/** Rzecz, od której dzień ma nazwę. `y` to wierzch cokołu. */
const DAY_SIGNS: Readonly<Record<string, (s: Shape, y: number) => void>> = {
  moon: (s, y) =>
    // Sierp: łuk bez części obwodu.
    void s.ring(0.2, 0.075, '#f3ecd2', [0, y + 0.32, 0], {
      rot: [-HALF, 0, 0.9],
      seg: 18,
      arc: Math.PI * 1.25,
      layer: 'glow',
    }),
  fire: (s, y) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      s.cyl(0.035, 0.035, 0.36, P.woodDark, [Math.cos(a) * 0.17, y + 0.03, Math.sin(a) * 0.17], {
        seg: 6,
        rot: [-Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2],
      });
    }
    s.cone(0.17, 0.5, P.flame, [0, y + 0.05, 0], { seg: 7, layer: 'glow' })
      .cone(0.1, 0.32, '#ffd36a', [0.07, y + 0.05, 0.1], { seg: 6, layer: 'glow' })
      .cone(0.09, 0.28, '#f2702f', [-0.1, y + 0.05, 0.07], { seg: 6, layer: 'glow' });
  },
  water: (s, y) =>
    void s
      .lathe(
        [
          [0.06, 0],
          [0.18, 0.05],
          [0.25, 0.17],
          [0.22, 0.17],
          [0.16, 0.08],
          [0, 0.07],
        ],
        '#dfe6e4',
        [0, y, 0],
        { seg: 16 },
      )
      .cyl(0.215, 0.2, 0.02, P.water, [0, y + 0.135, 0], { seg: 16, shade: 0 })
      .ball(0.095, '#5fb0d8', [0, y + 0.35, 0], { seg: 12 })
      .cone(0.088, 0.2, '#5fb0d8', [0, y + 0.375, 0], { seg: 12, shade: 0 }),
  tree: (s, y) =>
    void s
      .cyl(0.035, 0.055, 0.26, P.brown, [0, y, 0], { seg: 7 })
      .ball(0.21, P.leaf, [0, y + 0.4, 0], { seg: 9 })
      .ball(0.14, P.leafDark, [0.15, y + 0.32, 0.05], { seg: 8 })
      .ball(0.14, '#73a65a', [-0.14, y + 0.35, 0.08], { seg: 8 }),
  gold: (s, y) => {
    for (const [x, up, z] of [
      [-0.12, 0, 0.05],
      [0.12, 0, 0.05],
      [0, 0.1, 0.04],
    ] as const)
      s.box([0.22, 0.1, 0.12], '#f0bf3a', [x, y + up, z], { round: 0.02, shade: 0.3 });
    s.cyl(0.15, 0.15, 0.035, '#ffd35a', [0, y + 0.36, 0.03], { seg: 20, rot: [HALF, 0, 0], shade: 0 }).box(
      [0.07, 0.07, 0.05],
      '#a87a1e',
      [0, y + 0.325, 0.048],
      { round: 0, shade: 0 },
    );
  },
  earth: (s, y) =>
    void s
      .lathe(
        [
          [0.25, 0],
          [0.23, 0.1],
          [0.15, 0.24],
          [0.05, 0.31],
          [0, 0.32],
        ],
        '#7a5636',
        [0, y, 0],
        { seg: 11, shade: 0.4 },
      )
      .cyl(0.012, 0.014, 0.12, P.leafDark, [0, y + 0.3, 0], { seg: 5 })
      .ball(0.06, P.leaf, [0.055, y + 0.43, 0], { seg: 7, scale: [1, 0.35, 0.6], rot: [0, 0, 0.5] })
      .ball(0.06, '#73a65a', [-0.055, y + 0.43, 0], { seg: 7, scale: [1, 0.35, 0.6], rot: [0, 0, -0.5] }),
  sun: (s, y) => {
    s.ball(0.16, '#ffc94a', [0, y + 0.32, 0], { seg: 14, layer: 'glow' });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      s.cone(0.038, 0.1, '#ffab3a', [Math.cos(a) * 0.18, y + 0.32 + Math.sin(a) * 0.18, 0], {
        seg: 4,
        rot: [0, 0, a - HALF],
        layer: 'glow',
      });
    }
  },
};

const dayPost: Builder = ([w, h], look) => {
  const base = h * 0.34;
  const s = pedestal(w * 0.44, base);
  DAY_SIGNS[str(look, 'day', 'sun')]?.(s, base);
  return { parts: [{ name: 'body', shape: s }, halo(w * 0.62)] };
};

/** Latarnia dnia: wczoraj wypalona, dziś świeci, jutro czeka nowa, pojutrze jeszcze obwiązana. */
const dayLantern: Builder = ([w, h], look) => {
  const when = str(look, 'when', 'now');
  const wood = when === 'past' ? '#6b655c' : P.woodDark;
  const foot = h * 0.2;
  const tall = h * 0.66;
  const r = w * 0.36;
  const s = shape()
    .box([w, 0.04, w], wood, [0, 0, 0], { round: 0.01 })
    .box([0.05, foot, 0.05], wood, [0, 0.03, 0], { round: 0 })
    .box([r * 2.1, 0.03, r * 2.1], wood, [0, foot, 0], { round: 0 })
    .box([r * 2.2, 0.035, r * 2.2], wood, [0, foot + tall, 0], { round: 0 })
    .ring(0.05, 0.01, wood, [0, h * 0.94, 0], { rot: [HALF, 0, 0], seg: 10 });
  for (const x of [-1, 1])
    for (const z of [-1, 1]) s.box([0.025, tall, 0.025], wood, [x * r, foot, z * r], { round: 0 });
  const paper = (hex: string, layer: 'lit' | 'glow' = 'lit') =>
    s.box([r * 1.86, tall - 0.02, r * 1.86], hex, [0, foot + 0.02, 0], { round: 0, layer });
  if (when === 'now') {
    paper('#ffdf9c', 'glow');
    return solid(s);
  }
  if (when === 'past')
    paper('#8d877c').box([r * 0.9, tall * 0.5, 0.012], '#4a453e', [0, foot + tall * 0.4, r * 0.95], { round: 0 });
  else if (when === 'next') paper('#f7f2e4');
  else {
    paper('#c9d3dc');
    for (const y of [0.25, 0.5, 0.75])
      s.box([r * 2, 0.02, r * 2], P.indigo, [0, foot + tall * y, 0], { round: 0, shade: 0 });
  }
  return solid(s);
};

const monthFlag: Builder = ([w, h], look) => {
  const when = str(look, 'when', 'now');
  const cloth = when === 'past' ? '#a39c90' : when === 'next' ? '#9db4d4' : P.madder;
  return solid(
    shape()
      .cyl(0.018, 0.022, h, P.woodDark, [-w * 0.42, 0, 0], { seg: 6 })
      .ball(0.035, when === 'now' ? BRASS : P.woodMid, [-w * 0.42, h, 0], { seg: 7 })
      .box([w * 0.9, 0.02, 0.02], P.woodDark, [0, h * 0.94, 0], { round: 0 })
      .box([w * 0.78, h * 0.6, 0.014], cloth, [w * 0.02, h * 0.33, 0], { round: 0, shade: 0.2 })
      .cyl(w * 0.2, w * 0.2, 0.02, P.paper, [w * 0.02, h * 0.63, 0.002], { seg: 14, rot: [HALF, 0, 0], shade: 0 }),
  );
};

/** Modele tarczy, łuku i dni pod kluczem z pola `model` wzorca rzeczy. */
export const CLOCK: Readonly<Record<string, Builder>> = {
  dial,
  'mini-town': miniTown,
  'sky-arch': skyArch,
  'arch-sun': archSun,
  'arch-moon': archMoon,
  hand,
  'ring-path': ringPath,
  'day-post': dayPost,
  'day-lantern': dayLantern,
  'month-flag': monthFlag,
};

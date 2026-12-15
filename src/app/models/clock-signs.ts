import { P } from '../kit/palette.ts';
import { shape, type Shape } from '../kit/shape.ts';
import { halo, num, pedestal, scatter } from './clock.ts';
import { isOff, isOn, solid, type Builder } from './types.ts';

/** Znaki dwunastu miesięcy, liczby jako ilości i drobiazgi ogrodu przy Zegarze nieba. */

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const BARK = '#4d362c';
const BRASS = '#c99a3f';

// ───────────── dwanaście miesięcy ─────────────

/** Opadłe płatki albo liście wokół pnia. */
function fallen(s: Shape, y: number, colors: readonly string[], count: number, salt: number): void {
  for (let i = 0; i < count; i++)
    s.box(
      [0.05, 0.004, 0.04],
      colors[i % colors.length]!,
      [(scatter(i, salt) - 0.5) * 0.52, y + 0.002, (scatter(i, salt + 1) - 0.5) * 0.52],
      { rot: [0, i, 0], round: 0, shade: 0 },
    );
}

/** Kępka kwiatów rozrzucona w kuli o promieniu `r`. */
function blossoms(s: Shape, hex: string, count: number, r: number, y: number, size: number, salt: number): void {
  for (let i = 0; i < count; i++) {
    const a = scatter(i, salt) * TAU;
    const rr = r * Math.sqrt(scatter(i, salt + 1));
    s.ball(
      size * (0.8 + scatter(i, salt + 2) * 0.5),
      hex,
      [Math.cos(a) * rr, y + (scatter(i, salt + 3) - 0.3) * r * 1.1, Math.sin(a) * rr],
      { seg: 6 },
    );
  }
}

/** Znak miesiąca: to, po czym w Japonii poznaje się tę porę roku. `y` to wierzch cokołu. */
const MONTH_SIGNS: ReadonlyArray<(s: Shape, y: number) => void> = [
  // styczeń: kadomatsu, bambus i sosna przy noworocznych drzwiach
  (s, y) => {
    for (const [x, z, tall] of [
      [0, 0.02, 0.72],
      [-0.1, -0.05, 0.58],
      [0.1, -0.05, 0.46],
    ] as const)
      s.cyl(0.05, 0.05, tall, '#86a84e', [x, y, z], { seg: 9 }).cyl(0.034, 0.034, 0.012, '#e9efc9', [x, y + tall, z], {
        seg: 9,
        shade: 0,
      });
    s.cyl(0.19, 0.17, 0.2, '#c9a56a', [0, y, 0], { seg: 12 }).ring(0.185, 0.018, P.madder, [0, y + 0.12, 0], {
      seg: 14,
    });
    for (let i = 0; i < 7; i++)
      s.cone(0.05, 0.22, P.leafDark, [Math.cos(i * 0.9) * 0.17, y + 0.18, Math.sin(i * 0.9) * 0.17], { seg: 5 });
  },
  // luty: kwiat śliwy w śniegu
  (s, y) => {
    s.ball(0.3, P.white, [0, y, 0], { seg: 12, scale: [1, 0.4, 1] })
      .cyl(0.03, 0.05, 0.42, BARK, [0, y + 0.06, 0], { seg: 6, rot: [0, 0, 0.12] })
      .cyl(0.016, 0.028, 0.34, BARK, [-0.04, y + 0.3, 0], { seg: 5, rot: [0.2, 0, 0.8] })
      .cyl(0.016, 0.028, 0.32, BARK, [-0.04, y + 0.36, 0], { seg: 5, rot: [-0.2, 0, -0.7] });
    blossoms(s, '#d9466a', 14, 0.26, y + 0.55, 0.042, 31);
  },
  // marzec: para lalek na czerwonym stopniu
  (s, y) => {
    s.box([0.56, 0.09, 0.36], '#c23a36', [0, y, 0], { round: 0 });
    for (const [x, robe, belt] of [
      [-0.13, '#4a4e8c', BRASS],
      [0.13, '#e4739a', '#f7d774'],
    ] as const)
      s.cone(0.13, 0.3, robe, [x, y + 0.09, 0], { seg: 9 })
        .ring(0.08, 0.018, belt, [x, y + 0.2, 0], { seg: 10 })
        .ball(0.062, P.white, [x, y + 0.42, 0], { seg: 9 })
        .ball(0.064, P.black, [x, y + 0.44, -0.012], { seg: 9, scale: [1, 0.9, 1] });
    blossoms(s, '#f3a3b5', 6, 0.2, y + 0.12, 0.032, 41);
  },
  // kwiecień: wiśnia
  (s, y) => {
    s.cyl(0.035, 0.06, 0.34, BARK, [0, y, 0], { seg: 7, rot: [0, 0, 0.08] })
      .ball(0.24, '#f3c3cd', [0, y + 0.56, 0], { seg: 9, scale: [1, 0.8, 1] })
      .ball(0.17, '#f8d7de', [-0.19, y + 0.48, 0.07], { seg: 8 })
      .ball(0.17, '#eaa9b6', [0.19, y + 0.5, 0.02], { seg: 8 })
      .ball(0.13, '#f8d7de', [0.04, y + 0.47, 0.18], { seg: 8 });
    fallen(s, y, ['#f3c3cd', '#f8d7de'], 7, 51);
  },
  // maj: proporce w kształcie karpi
  (s, y) => {
    s.cyl(0.02, 0.026, 0.92, P.woodPale, [-0.24, y, 0], { seg: 6 }).ball(0.04, BRASS, [-0.24, y + 0.93, 0], { seg: 8 });
    for (const [drop, size, hex] of [
      [0.12, 1, '#2f3440'],
      [0.33, 0.86, '#c8452f'],
      [0.51, 0.7, '#3f78b5'],
    ] as const) {
      const cy = y + 0.92 - drop;
      s.cyl(0.05 * size, 0.08 * size, 0.46 * size, hex, [-0.22, cy, 0], { seg: 8, rot: [0, 0, -HALF - 0.12], shade: 0 })
        .cone(0.085 * size, 0.12 * size, hex, [-0.22 + 0.54 * size, cy - 0.065 * size, 0], {
          seg: 5,
          rot: [0, 0, HALF - 0.12],
          shade: 0,
        })
        .ball(0.024, P.white, [-0.16, cy + 0.015, 0.068 * size], { seg: 6 });
    }
  },
  // czerwiec: hortensje i parasolka na porę deszczową
  (s, y) => {
    for (const [x, z, hex, tall] of [
      [-0.15, 0.1, '#6f8fd0', 0.26],
      [0.13, 0.14, '#9b7fc9', 0.22],
      [-0.02, -0.12, '#88a8e0', 0.36],
    ] as const)
      s.cyl(0.014, 0.018, tall, P.leafDark, [x, y, z], { seg: 5 })
        .ball(0.13, hex, [x, y + tall + 0.06, z], { seg: 9, scale: [1, 0.8, 1] })
        .ball(0.1, P.leaf, [x * 1.3, y + tall * 0.5, z * 1.3], { seg: 6, scale: [1.2, 0.3, 0.8] });
    s.cyl(0.01, 0.01, 0.42, P.woodDark, [0.2, y + 0.2, -0.14], { seg: 5, rot: [0, 0, -0.2] }).cone(
      0.24,
      0.12,
      '#c8452f',
      [0.27, y + 0.58, -0.14],
      { seg: 10, rot: [0, 0, -0.2] },
    );
  },
  // lipiec: bambus z życzeniami na Tanabatę
  (s, y) => {
    const green = '#6f9a44';
    s.cyl(0.02, 0.03, 0.84, green, [0, y, 0], { seg: 6 });
    ['#e4739a', '#f0c44a', '#5fa8d8', '#8fc06a', '#b48ad0', '#f2884a'].forEach((hex, i) => {
      const a = i * 1.05 + 0.3;
      const top = y + 0.34 + i * 0.075;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      s.box([0.22, 0.012, 0.012], green, [x * 0.1, top, z * 0.1], { rot: [0, -a, 0], round: 0 })
        .box([0.07, 0.18, 0.006], hex, [x * 0.2, top - 0.18, z * 0.2], { rot: [0, HALF - a, 0], round: 0, shade: 0 })
        .ball(0.07, '#86b455', [x * 0.12, top + 0.03, z * 0.12], { seg: 5, scale: [1.6, 0.3, 0.6], rot: [0, -a, 0] });
    });
  },
  // sierpień: słonecznik i plaster arbuza
  (s, y) => {
    s.cyl(0.018, 0.024, 0.56, P.leafDark, [-0.08, y, -0.04], { seg: 6 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      s.ball(0.06, '#f2b92e', [-0.08 + Math.cos(a) * 0.15, y + 0.6 + Math.sin(a) * 0.15, 0], {
        seg: 6,
        scale: [1.2, 0.6, 0.3],
        rot: [0, 0, a],
      });
    }
    s.cyl(0.11, 0.11, 0.05, '#5a3a22', [-0.08, y + 0.6, -0.01], { seg: 14, rot: [HALF, 0, 0] })
      .ball(0.09, P.leaf, [0.03, y + 0.26, -0.02], { seg: 6, scale: [1.2, 0.3, 0.7], rot: [0, 0, 0.4] })
      // Arbuz: trójkąt z zieloną skórką u dołu.
      .cyl(0.19, 0.19, 0.07, '#3f7a3a', [0.16, y + 0.1, 0.16], { seg: 3, rot: [HALF, 0, 0] })
      .cyl(0.15, 0.15, 0.08, '#e0503f', [0.16, y + 0.115, 0.155], { seg: 3, rot: [HALF, 0, 0] });
  },
  // wrzesień: trawy i kulki dango na święto księżyca
  (s, y) => {
    s.box([0.34, 0.12, 0.28], P.woodPale, [0.08, y, 0.06], { round: 0 });
    const dango = (x: number, up: number, z: number) =>
      s.ball(0.055, P.white, [0.08 + x, y + 0.17 + up, 0.06 + z], { seg: 8 });
    for (const x of [-0.1, 0, 0.1]) for (const z of [-0.05, 0.05]) dango(x, 0, z);
    for (const x of [-0.05, 0.05]) dango(x, 0.085, 0);
    dango(0, 0.165, 0);
    for (let i = 0; i < 6; i++) {
      const tilt = (i - 2.5) * 0.13;
      s.cyl(0.006, 0.009, 0.6, '#b9a86a', [-0.2, y, -0.1], { seg: 4, rot: [0, 0, -tilt] }).ball(
        0.035,
        '#ead9a6',
        [-0.2 + Math.sin(tilt) * 0.64, y + Math.cos(tilt) * 0.64, -0.1],
        { seg: 6, scale: [0.7, 2.4, 0.7], rot: [0, 0, -tilt] },
      );
    }
  },
  // październik: persymony
  (s, y) => {
    const bark = '#5a4030';
    s.cyl(0.035, 0.055, 0.42, bark, [0, y, 0], { seg: 7 })
      .cyl(0.014, 0.026, 0.34, bark, [0, y + 0.38, 0], { seg: 5, rot: [0.2, 0, 0.9] })
      .cyl(0.014, 0.026, 0.34, bark, [0, y + 0.38, 0], { seg: 5, rot: [-0.2, 0, -0.9] })
      .cyl(0.014, 0.026, 0.3, bark, [0, y + 0.4, 0], { seg: 5, rot: [0.6, 0, 0.1] });
    for (const [x, up, z] of [
      [-0.25, 0.5, 0.05],
      [0.25, 0.5, -0.05],
      [0.1, 0.42, 0.16],
      [-0.1, 0.4, 0.1],
      [0, 0.62, 0.13],
      [0.18, 0.64, 0.02],
    ] as const)
      s.ball(0.075, '#e8762c', [x, y + up, z], { seg: 9, scale: [1, 0.85, 1] }).cone(
        0.03,
        0.02,
        P.leafDark,
        [x, y + up + 0.055, z],
        { seg: 4 },
      );
  },
  // listopad: czerwony klon
  (s, y) => {
    s.cyl(0.03, 0.055, 0.36, '#4a342a', [0, y, 0], { seg: 7, rot: [0, 0, 0.1] })
      .ball(0.23, '#c43d2c', [0, y + 0.56, 0], { seg: 8, scale: [1.1, 0.72, 1] })
      .ball(0.17, '#e0662f', [-0.21, y + 0.47, 0.06], { seg: 7, scale: [1, 0.7, 1] })
      .ball(0.16, '#d94f2c', [0.21, y + 0.49, 0.05], { seg: 7, scale: [1, 0.7, 1] })
      .ball(0.12, '#f0913a', [0.04, y + 0.44, 0.19], { seg: 7, scale: [1, 0.7, 1] });
    fallen(s, y, ['#c43d2c', '#e88a35'], 8, 61);
  },
  // grudzień: sosna pod śniegiem
  (s, y) => {
    s.ball(0.3, P.white, [0, y, 0], { seg: 12, scale: [1, 0.25, 1] }).cyl(0.04, 0.05, 0.14, '#5a3d2b', [0, y, 0], {
      seg: 6,
    });
    for (const [r, up, h] of [
      [0.25, 0.1, 0.3],
      [0.19, 0.28, 0.28],
      [0.13, 0.46, 0.28],
    ] as const)
      // Czapa śniegu leży na górnej części stożka, więc jest od niego odrobinę szersza.
      s.cone(r, h, P.leafDark, [0, y + up, 0], { seg: 9 }).cone(r * 0.64, h * 0.6, P.white, [0, y + up + h * 0.43, 0], {
        seg: 9,
        shade: 0.05,
      });
  },
];

const monthPost: Builder = ([w, h], look) => {
  const base = h * 0.19;
  const s = pedestal(w * 0.45, base, '#97917f');
  MONTH_SIGNS[num(look, 'month', 1) - 1]?.(s, base);
  return { parts: [{ name: 'body', shape: s }, halo(w * 0.56)] };
};

// ───────────── liczby ─────────────

/** Rzędy po pięć, tak samo jak na tacy: liczbę rozpoznaje się wzrokiem, bez liczenia po kolei. */
const numberStand: Builder = ([w, h], look) => {
  const count = num(look, 'count', 1);
  const top = h * 0.56;
  const s = shape()
    .box([w * 0.3, top - 0.05, w * 0.3], P.woodMid, [0, 0, 0], { round: 0 })
    .box([w, 0.06, w], P.woodPale, [0, top - 0.06, 0], { round: 0.015 })
    .box([w * 0.9, 0.012, w * 0.9], '#f2ead6', [0, top - 0.004, 0], { round: 0, shade: 0 });
  const rows = Math.ceil(count / 5);
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 5);
    const inRow = Math.min(5, count - row * 5);
    const x = ((i % 5) - (inRow - 1) / 2) * 0.108;
    const z = (rows === 1 ? 0 : 0.5 - row) * 0.2;
    s.ball(0.05, P.madder, [x, top + 0.05, z], { seg: 10 });
  }
  return { parts: [{ name: 'body', shape: s }, halo(w * 0.6, 0.025)] };
};

const UNIT = 0.046;

/** Kostka tysiąca: na każdej widocznej ścianie kratka dziesięć na dziesięć. */
function cube(s: Shape, [x, y, z]: readonly [number, number, number], side: number, hex: string, grid: boolean): void {
  s.box([side, side, side], hex, [x, y, z], { round: 0, shade: 0.18 });
  if (!grid) return;
  const line = (size: [number, number, number], at: [number, number, number]) =>
    s.box(size, '#74382f', at, { round: 0, shade: 0 });
  for (let i = 1; i < 10; i++) {
    const t = -side / 2 + (i / 10) * side;
    const up = y + side / 2 + t;
    line([0.006, 0.004, side], [x + t, y + side - 0.001, z]);
    line([side, 0.004, 0.006], [x, y + side - 0.001, z + t]);
    for (const k of [-1, 1]) {
      line([0.006, side, 0.004], [x + t, y, z + (k * side) / 2]);
      line([side, 0.006, 0.004], [x, up, z + (k * side) / 2]);
      line([0.004, side, 0.006], [x + (k * side) / 2, y, z + t]);
      line([0.004, 0.006, side], [x + (k * side) / 2, up, z]);
    }
  }
}

/** Sto, tysiąc i dziesięć tysięcy w jednej skali: płytka, kostka z dziesięciu płytek, dziesięć kostek. */
const numberBlocks: Builder = (_size, look) => {
  const count = num(look, 'count', 100);
  const side = UNIT * 10;
  const s = shape();
  if (count <= 100) {
    s.box([side + 0.06, 0.02, side + 0.06], P.woodPale, [0, 0, 0], { round: 0 });
    for (let x = 0; x < 10; x++)
      for (let z = 0; z < 10; z++)
        s.box(
          [UNIT * 0.86, UNIT, UNIT * 0.86],
          (x + z) % 2 ? '#a8483c' : '#bb5c4c',
          [(x - 4.5) * UNIT, 0.02, (z - 4.5) * UNIT],
          { round: 0, shade: 0 },
        );
  } else if (count <= 1000) cube(s, [0, 0, 0], side, '#bb5c4c', true);
  else
    for (let i = 0; i < 10; i++)
      cube(
        s,
        [((i % 5) - 2) * (side - 0.03), Math.floor(i / 5) * (side - 0.04), 0],
        side - 0.045,
        i % 2 ? '#bb5c4c' : '#a8483c',
        false,
      );
  return solid(s);
};

// ───────────── taca, kamień, latarnia ─────────────

const sandTray: Builder = ([w, h, d]) => {
  const s = shape();
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.box([0.1, h * 0.8, 0.1], P.woodDark, [x * (w / 2 - 0.12), 0, z * (d / 2 - 0.12)], { round: 0 });
  s.box([w, 0.14, d], P.woodMid, [0, h - 0.18, 0], { round: 0.02 }).box(
    [w - 0.12, 0.02, d - 0.12],
    '#efe4c6',
    [0, h - 0.02, 0],
    { round: 0, shade: 0 },
  );
  for (const x of [-1, 1]) s.box([0.06, 0.07, d], P.woodMid, [x * (w / 2 - 0.03), h - 0.03, 0], { round: 0 });
  for (const z of [-1, 1]) s.box([w, 0.07, 0.06], P.woodMid, [0, h - 0.03, z * (d / 2 - 0.03)], { round: 0 });
  // Ślady grabi w piasku.
  for (let i = 0; i < 9; i++)
    s.box([w - 0.2, 0.004, 0.012], '#d6c8a0', [0, h - 0.001, (i - 4) * ((d - 0.24) / 9)], { round: 0, shade: 0 });
  return solid(s);
};

const pebble: Builder = ([w, h, d]) =>
  solid(shape().ball(w / 2, '#5f6670', [0, h / 2, 0], { seg: 12, scale: [1, h / w, d / w], shade: 0.3 }));

const stoneLantern: Builder = ([w, h]) => {
  const r = w / 2;
  const hex = '#8f8c82';
  const box = h * 0.55;
  const tall = h * 0.16;
  const s = shape()
    .cyl(r * 0.8, r * 0.95, h * 0.07, hex, [0, 0, 0], { seg: 6 })
    .cyl(r * 0.26, r * 0.34, h * 0.4, hex, [0, h * 0.06, 0], { seg: 8 })
    .cyl(r * 0.78, r * 0.4, h * 0.1, hex, [0, h * 0.45, 0], { seg: 6 })
    .cone(r * 1.08, h * 0.18, '#7c7a70', [0, box + tall, 0], { seg: 6 })
    .ball(r * 0.17, hex, [0, h * 0.94, 0], { seg: 7, scale: [1, 1.4, 1] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    s.box([0.06, tall, 0.06], hex, [Math.cos(a) * r * 0.56, box, Math.sin(a) * r * 0.56], {
      rot: [0, -a, 0],
      round: 0,
    });
  }
  const fire = (fill: string, layer: 'lit' | 'glow') =>
    shape().cyl(r * 0.48, r * 0.48, tall, fill, [0, box, 0], { seg: 6, layer, shade: 0 });
  return {
    parts: [
      { name: 'body', shape: s },
      { name: 'dark', shape: fire('#4a4740', 'lit'), show: isOff },
      { name: 'glow', shape: fire(P.lampWarm, 'glow'), show: isOn },
    ],
    light: { color: '#ffd9a0', reach: 3.6, height: box + tall / 2 },
  };
};

export const CLOCK_SIGNS: Readonly<Record<string, Builder>> = {
  'month-post': monthPost,
  'number-stand': numberStand,
  'number-blocks': numberBlocks,
  'sand-tray': sandTray,
  pebble,
  'stone-lantern': stoneLantern,
};

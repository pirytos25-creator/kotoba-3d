import { shelfGrid } from '../../sim/layout.ts';
import { P } from '../kit/palette.ts';
import { shape, type Shape } from '../kit/shape.ts';
import { flag, isOn, solid, str, type Builder } from './types.ts';

/** Kuchnia: sprzęty, naczynia i sztućce. */

const fridge: Builder = ([w, h, d]) => {
  const t = 0.035;
  const grid = shelfGrid([w, h, d], [0, 0.2, 0.02]);
  const shell = shape()
    .box([w, h, t], P.white, [0, 0, -d / 2 + t / 2], { round: 0.01 })
    .box([t, h, d - 0.05], P.white, [-w / 2 + t / 2, 0, -0.025], { round: 0.01 })
    .box([t, h, d - 0.05], P.white, [w / 2 - t / 2, 0, -0.025], { round: 0.01 })
    .box([w, t, d - 0.05], P.white, [0, h - t, -0.025], { round: 0.01 })
    .box([w, 0.14, d - 0.05], '#e4e2dc', [0, 0, -0.025], { round: 0.01 })
    .box([w - 2 * t, h - 0.2, 0.01], '#eef3f4', [0, 0.14, -d / 2 + t + 0.005], { round: 0, shade: 0 });
  for (const level of grid.levels.slice(1))
    shell.box([w - 2 * t, 0.014, d - 0.14], '#dfe8ea', [0, level - 0.014, -0.03], { round: 0, shade: 0 });
  const doorLeaf = shape()
    .box([w, h - 0.02, 0.05], P.white, [0, 0.01, d / 2 - 0.025], { round: 0.016 })
    .box([0.025, 0.5, 0.035], P.steel, [w / 2 - 0.07, h * 0.5, d / 2 + 0.012], { round: 0.01 })
    .box([w - 0.1, 0.004, 0.004], '#d9d6cf', [0, h * 0.34, d / 2 + 0.001], { round: 0 });
  const inner = shape().box([w - 2 * t - 0.02, 0.02, 0.04], '#fff6d8', [0, h - t - 0.03, -d / 2 + 0.12], {
    layer: 'glow',
    round: 0,
  });
  return {
    parts: [
      { name: 'body', shape: shell },
      {
        name: 'door',
        shape: doorLeaf,
        pivot: [-w / 2 + 0.01, 0, d / 2 - 0.02],
        pose: (v, pose) => void (pose.rot.y = -(v.open ?? 0) * 1.9),
      },
      { name: 'inner-light', shape: inner, show: (s) => s.open === true },
    ],
  };
};

const counter: Builder = ([w, h, d]) => {
  const s = shape()
    .box([w, 0.09, d - 0.06], P.iron, [0, 0, -0.02], { round: 0 })
    .box([w, h - 0.13, d - 0.02], P.woodPale, [0, 0.09, 0], { round: 0.008 })
    .box([w + 0.03, 0.04, d + 0.03], '#e7e3da', [0, h - 0.04, 0], { round: 0.012, shade: 0 });
  const doors = Math.max(2, Math.round(w / 0.56));
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    s.box([dw - 0.03, h - 0.2, 0.012], '#e3c79c', [x, 0.12, d / 2 - 0.004], { round: 0.004 }).box(
      [0.09, 0.014, 0.018],
      P.steelDark,
      [x, h - 0.16, d / 2 + 0.008],
      { round: 0.004 },
    );
  }
  return solid(s);
};

const stove: Builder = ([w, h, d]) => {
  const body = shape()
    .box([w, h, d], P.black, [0, 0, 0], { round: 0.012 })
    .box([w, h * 0.9, 0.03], P.steelDark, [0, 0, d / 2 - 0.015], { round: 0.006 });
  const flames = shape();
  for (const x of [-w * 0.24, w * 0.24]) {
    body
      .ring(0.08, 0.012, P.steelDark, [x, h + 0.006, -0.03], { seg: 14 })
      .cyl(0.045, 0.05, 0.012, '#3a3a3d', [x, h, -0.03], { seg: 12 });
    body.cyl(0.016, 0.016, 0.02, P.steel, [x, h * 0.3, d / 2], { rot: [Math.PI / 2, 0, 0], seg: 8 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      flames.cone(
        0.012,
        0.035,
        i % 2 ? '#7fc8ff' : P.flame,
        [x + Math.cos(a) * 0.055, h + 0.012, -0.03 + Math.sin(a) * 0.055],
        { layer: 'glow', seg: 5 },
      );
    }
  }
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'flame',
        shape: flames,
        show: isOn,
        tint: (_v, time, out) => void out.setScalar(0.85 + Math.sin(time * 17) * 0.1 + Math.sin(time * 29) * 0.05),
      },
    ],
    light: { color: '#ff9a4a', reach: 1.6, height: 0.2 },
  };
};

/** Strumień wody z kranu: widać go tylko, gdy kran jest odkręcony. */
const stream = (x: number, top: number, bottom: number, z: number): Shape =>
  shape().cyl(0.008, 0.012, top - bottom, P.water, [x, bottom, z], { layer: 'glass', seg: 6 });

const sink: Builder = ([w, h, d]) => {
  const rim = 0.03;
  const body = shape()
    .box([w, 0.02, d], P.chrome, [0, 0, 0], { round: 0.006 })
    .box([w - rim * 2, 0.012, d - rim * 2 - 0.06], '#7f8a90', [0, 0.02, 0.03], { round: 0, shade: 0 })
    .box([rim, 0.03, d], P.chrome, [-w / 2 + rim / 2, 0.02, 0], { round: 0.008 })
    .box([rim, 0.03, d], P.chrome, [w / 2 - rim / 2, 0.02, 0], { round: 0.008 })
    .box([w, 0.03, rim], P.chrome, [0, 0.02, d / 2 - rim / 2], { round: 0.008 })
    .box([w, 0.03, 0.09], P.chrome, [0, 0.02, -d / 2 + 0.045], { round: 0.008 })
    .cyl(0.016, 0.02, h * 0.75, P.chrome, [0, 0.05, -d / 2 + 0.05], { seg: 8 })
    .cyl(0.012, 0.012, 0.16, P.chrome, [0, h * 0.75 + 0.04, -d / 2 + 0.05], { rot: [Math.PI / 2, 0, 0], seg: 8 })
    .box([0.05, 0.012, 0.02], P.steelDark, [0.06, 0.07, -d / 2 + 0.05], { round: 0.004 });
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'water', shape: stream(0, h * 0.75 + 0.04, 0.03, -d / 2 + 0.2), show: isOn },
    ],
  };
};

const shelf: Builder = ([w, h, d], look) => {
  const t = 0.03;
  const grid = shelfGrid([w, h, d], [0, flag(look, 'books') ? 0.32 : 0.34, 0.02]);
  const s = shape()
    .box([t, h, d], P.woodLight, [-w / 2 + t / 2, 0, 0], { round: 0.006 })
    .box([t, h, d], P.woodLight, [w / 2 - t / 2, 0, 0], { round: 0.006 })
    .box([w, t, d], P.woodLight, [0, h - t, 0], { round: 0.006 })
    .box([w, 0.06, d - 0.02], P.woodMid, [0, 0, 0], { round: 0 })
    .box([w - t, h - 0.04, 0.012], '#a67a4c', [0, 0.02, -d / 2 + 0.006], { round: 0 });
  for (const level of grid.levels)
    s.box([w - 2 * t, 0.022, d - 0.03], P.woodLight, [0, level - 0.022, 0.005], { round: 0 });
  if (flag(look, 'books')) {
    const covers = [P.madder, P.indigo, '#55704a', P.yellow, '#7a5a8a', P.cream, '#b06a3a', '#3f6a6a'];
    grid.levels.slice(1).forEach((level, row) => {
      let x = -w / 2 + t + 0.03;
      for (let i = 0; x < w / 2 - t - 0.06 && i < 30; i++) {
        const bw = 0.022 + ((i * 7 + row * 3) % 5) * 0.006;
        const bh = 0.19 + ((i * 5 + row) % 4) * 0.018;
        if ((i + row * 2) % 9 !== 7)
          s.box([bw, bh, d * 0.62], covers[(i + row * 3) % covers.length]!, [x + bw / 2, level, -0.02], {
            round: 0.003,
          });
        x += bw + 0.004;
      }
    });
  }
  return solid(s);
};

const table: Builder = ([w, h, d]) => {
  const leg = 0.06;
  const s = shape()
    .box([w, 0.045, d], P.woodLight, [0, h - 0.045, 0], { round: 0.014, shade: 0 })
    .box([w - 0.16, 0.07, d - 0.16], P.woodMid, [0, h - 0.115, 0], { round: 0.006 });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.box([leg, h - 0.045, leg], P.woodMid, [x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08)], { round: 0.012 });
  return solid(s);
};

const chair: Builder = ([w, h, d]) => {
  const seat = 0.45;
  const leg = 0.035;
  const s = shape()
    .box([w, 0.04, d], P.woodLight, [0, seat - 0.04, 0], { round: 0.014 })
    .box([w - 0.06, 0.025, d - 0.06], P.indigo, [0, seat - 0.005, 0], { round: 0.012 });
  for (const x of [-1, 1]) {
    s.box([leg, seat - 0.04, leg], P.woodMid, [x * (w / 2 - 0.03), 0, d / 2 - 0.03], { round: 0.008 });
    s.box([leg, h, leg], P.woodMid, [x * (w / 2 - 0.03), 0, -d / 2 + 0.03], { round: 0.008 });
  }
  s.box([w - 0.04, 0.14, 0.025], P.woodLight, [0, h - 0.17, -d / 2 + 0.03], { round: 0.01 }).box(
    [w - 0.04, 0.05, 0.02],
    P.woodLight,
    [0, h - 0.3, -d / 2 + 0.03],
    { round: 0.008 },
  );
  return solid(s);
};

const bin: Builder = ([w, h]) =>
  solid(
    shape()
      .lathe(
        [
          [w * 0.36, 0],
          [w * 0.5, h],
          [w * 0.46, h],
          [w * 0.33, 0.02],
        ],
        P.steelDark,
        [0, 0, 0],
        { seg: 16 },
      )
      .cyl(w * 0.45, w * 0.45, 0.01, '#3a4147', [0, h * 0.72, 0], { seg: 16, shade: 0 }),
  );

const litter: Builder = ([w]) =>
  solid(
    shape()
      .ball(w * 0.42, P.paper, [0, w * 0.36, 0], { seg: 7, scale: [1, 0.85, 0.95] })
      .ball(w * 0.26, '#e6dfcc', [w * 0.2, w * 0.3, w * 0.12], { seg: 6 })
      .ball(w * 0.22, '#eae4d4', [-w * 0.18, w * 0.42, -w * 0.1], { seg: 6 }),
  );

const plate: Builder = ([w]) => {
  const r = w / 2;
  const dish = shape().lathe(
    [
      [0, 0.004],
      [r * 0.55, 0.004],
      [r, 0.022],
      [r, 0.027],
      [r * 0.55, 0.012],
      [0, 0.012],
    ],
    P.white,
    [0, 0, 0],
    { seg: 20, shade: 0 },
  );
  const stain = shape()
    .cyl(r * 0.3, r * 0.3, 0.003, '#9a6a3a', [r * 0.1, 0.012, 0.02], { seg: 8, shade: 0 })
    .cyl(r * 0.16, r * 0.16, 0.003, '#b5823f', [-r * 0.28, 0.013, -r * 0.2], { seg: 7, shade: 0 })
    .cyl(r * 0.1, r * 0.1, 0.003, '#7d5a34', [r * 0.3, 0.014, -r * 0.3], { seg: 6, shade: 0 });
  const shards = shape();
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    shards.box([r * 0.7, 0.008, r * 0.5], P.white, [Math.cos(a) * r * 0.6, 0.002 + i * 0.001, Math.sin(a) * r * 0.6], {
      rot: [0.05 * i, a, 0.08],
      round: 0,
    });
  }
  return {
    parts: [
      { name: 'body', shape: dish, show: (s) => s.broken !== true },
      { name: 'stain', shape: stain, show: (s) => s.clean === false && s.broken !== true },
      { name: 'shards', shape: shards, show: (s) => s.broken === true },
    ],
  };
};

const glass: Builder = ([w, h], look) => {
  const r = w / 2;
  const cup = shape().lathe(
    [
      [r * 0.72, 0],
      [r, h],
      [r * 0.92, h],
      [r * 0.66, 0.008],
      [0, 0.008],
    ],
    '#dff2f6',
    [0, 0, 0],
    { layer: 'glass', seg: 14 },
  );
  const water = shape().cyl(
    r * 0.86,
    r * 0.68,
    h * 0.72,
    str(look, 'content', 'water') === 'water' ? P.water : '#e8b84a',
    [0, 0.01, 0],
    { layer: 'glass', seg: 14 },
  );
  const shards = shape();
  for (let i = 0; i < 5; i++)
    shards.box([r * 0.9, 0.004, r * 0.6], '#dff2f6', [Math.cos(i * 1.4) * r, 0.002, Math.sin(i * 1.4) * r], {
      rot: [0, i, 0.1],
      layer: 'glass',
      round: 0,
    });
  return {
    parts: [
      { name: 'body', shape: cup, show: (s) => s.broken !== true },
      { name: 'content', shape: water, show: (s) => Number(s.amount ?? 0) > 0 && s.broken !== true },
      { name: 'shards', shape: shards, show: (s) => s.broken === true },
    ],
  };
};

const cutlery: Builder = ([, , d], look) => {
  const kind = str(look, 'kind', 'spoon');
  const s = shape();
  if (kind === 'knife') {
    s.box([0.035, 0.004, d * 0.6], P.chrome, [0, 0.004, -d * 0.2], { round: 0 }).box(
      [0.022, 0.018, d * 0.38],
      P.woodDark,
      [0, 0, d * 0.3],
      { round: 0.006 },
    );
  } else if (kind === 'spoon') {
    s.ball(0.018, P.chrome, [0, 0.006, -d * 0.38], { seg: 8, scale: [1, 0.3, 1.4] }).box(
      [0.008, 0.005, d * 0.72],
      P.chrome,
      [0, 0.002, d * 0.1],
      { round: 0 },
    );
  } else if (kind === 'fork') {
    for (const x of [-0.009, 0, 0.009]) s.box([0.004, 0.004, d * 0.28], P.chrome, [x, 0.003, -d * 0.36], { round: 0 });
    s.box([0.024, 0.004, 0.02], P.chrome, [0, 0.003, -d * 0.2], { round: 0 }).box(
      [0.008, 0.005, d * 0.62],
      P.chrome,
      [0, 0.002, d * 0.16],
      { round: 0 },
    );
  } else {
    s.box([0.006, 0.006, d], '#3a2418', [-0.008, 0.002, 0], { round: 0, rot: [0, 0.03, 0] }).box(
      [0.006, 0.006, d],
      '#3a2418',
      [0.008, 0.002, 0],
      { round: 0, rot: [0, -0.03, 0] },
    );
    s.box([0.03, 0.008, 0.012], P.paper, [0, 0, d * 0.32], { round: 0.003 });
  }
  return solid(s);
};

export const KITCHEN: Record<string, Builder> = {
  fridge,
  counter,
  stove,
  sink,
  shelf,
  table,
  chair,
  bin,
  litter,
  plate,
  glass,
  cutlery,
};

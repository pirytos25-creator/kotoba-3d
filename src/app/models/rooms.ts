import { P } from '../kit/palette.ts';
import { shape } from '../kit/shape.ts';
import { flag, isOn, solid, str, type Builder } from './types.ts';

/** Salon, sypialnia, pokój do nauki, łazienka i balkon. */

const sofa: Builder = ([w, h, d]) => {
  const fabric = '#7d8f86';
  const dark = '#66776f';
  const s = shape()
    .box([w, 0.2, d], dark, [0, 0.06, 0], { round: 0.04 })
    .box([w - 0.34, 0.16, d - 0.24], fabric, [0, 0.26, 0.1], { round: 0.05 })
    .box([w - 0.3, h - 0.3, 0.2], fabric, [0, 0.3, -d / 2 + 0.11], { round: 0.07 })
    .box([0.17, 0.36, d], dark, [-w / 2 + 0.085, 0.2, 0], { round: 0.06 })
    .box([0.17, 0.36, d], dark, [w / 2 - 0.085, 0.2, 0], { round: 0.06 })
    .box([0.36, 0.3, 0.12], '#d9b98a', [-w * 0.28, 0.42, -d / 2 + 0.24], { round: 0.05, rot: [-0.25, 0.1, 0] })
    .box([0.36, 0.3, 0.12], P.madder, [w * 0.26, 0.42, -d / 2 + 0.24], { round: 0.05, rot: [-0.25, -0.12, 0] });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.box([0.05, 0.06, 0.05], P.woodDark, [x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08)], { round: 0.01 });
  return solid(s);
};

const cabinet: Builder = ([w, h, d], look) => {
  const s = shape()
    .box([w, h - 0.05, d], P.woodLight, [0, 0.05, 0], { round: 0.012 })
    .box([w - 0.06, 0.05, d - 0.06], P.woodDark, [0, 0, 0], { round: 0 })
    .box([w + 0.02, 0.025, d + 0.02], P.woodMid, [0, h - 0.025, 0], { round: 0.008, shade: 0 });
  if (flag(look, 'small')) {
    s.box([w - 0.06, h * 0.32, 0.012], '#c99b68', [0, h * 0.52, d / 2], { round: 0.004 }).box(
      [w - 0.06, h * 0.32, 0.012],
      '#c99b68',
      [0, h * 0.14, d / 2],
      { round: 0.004 },
    );
    s.ball(0.014, P.iron, [0, h * 0.68, d / 2 + 0.012], { seg: 6 }).ball(0.014, P.iron, [0, h * 0.3, d / 2 + 0.012], {
      seg: 6,
    });
  } else {
    const doors = Math.max(2, Math.round(w / 0.5));
    for (let i = 0; i < doors; i++) {
      const x = -w / 2 + (w / doors) * (i + 0.5);
      s.box([w / doors - 0.03, h - 0.14, 0.012], '#c99b68', [x, 0.08, d / 2], { round: 0.004 }).box(
        [0.014, 0.08, 0.016],
        P.iron,
        [x + (i % 2 ? -1 : 1) * (w / doors / 2 - 0.05), h * 0.42, d / 2 + 0.01],
        { round: 0.004 },
      );
    }
  }
  return solid(s);
};

const tv: Builder = ([w, h, d]) => {
  const body = shape()
    .box([w, h - 0.07, d * 0.5], P.black, [0, 0.07, 0], { round: 0.012 })
    .box([w - 0.04, h - 0.11, 0.004], P.screenOff, [0, 0.09, d * 0.25 + 0.001], { round: 0, shade: 0 })
    .box([0.08, 0.07, 0.04], P.iron, [0, 0, 0], { round: 0.006 })
    .box([w * 0.36, 0.014, d * 1.6], P.iron, [0, 0, 0], { round: 0.006 });
  const screen = shape();
  // Obraz z kilku plam koloru: bez tekstur, a widać, że telewizor gra.
  const sw = w - 0.04;
  const sh = h - 0.11;
  screen.box([sw, sh, 0.004], '#8fc7e8', [0, 0.09, d * 0.25 + 0.003], { layer: 'glow', round: 0 });
  screen.box([sw, sh * 0.34, 0.004], '#6fae62', [0, 0.09, d * 0.25 + 0.0045], { layer: 'glow', round: 0 });
  screen.ball(sh * 0.14, '#fff2b0', [sw * 0.28, 0.09 + sh * 0.72, d * 0.25 + 0.004], {
    layer: 'glow',
    seg: 10,
    scale: [1, 1, 0.05],
  });
  screen.cone(sh * 0.3, sh * 0.42, '#4f8f5f', [-sw * 0.22, 0.09 + sh * 0.3, d * 0.25 + 0.005], {
    layer: 'glow',
    seg: 3,
    scale: [1, 1, 0.1],
  });
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'screen',
        shape: screen,
        show: isOn,
        tint: (_v, time, out) => {
          const k = 0.9 + Math.sin(time * 2.3) * 0.08;
          out.setRGB(k, k * (0.96 + Math.sin(time * 0.9) * 0.04), k * (0.94 + Math.cos(time * 1.3) * 0.06));
        },
      },
    ],
    light: { color: '#9fc8ff', reach: 2.6, height: 0.3 },
  };
};

const aircon: Builder = ([w, h, d]) => ({
  parts: [
    {
      name: 'body',
      shape: shape()
        .box([w, h, d], P.white, [0, 0, 0], { round: 0.04 })
        .box([w - 0.06, 0.012, d * 0.5], '#d9dbd8', [0, h * 0.72, d * 0.26], { round: 0 })
        .box([w - 0.08, 0.03, 0.02], '#3c4347', [0, 0.02, d / 2 - 0.02], { round: 0 }),
    },
    {
      name: 'flap',
      shape: shape().box([w - 0.08, 0.012, 0.09], '#eceeeb', [0, 0, 0.045], { round: 0.004 }),
      pose: (v, pose, time) => {
        pose.pos.set(0, 0.03, d / 2 - 0.04);
        pose.rot.x = (v.on ?? 0) * (0.7 + Math.sin(time * 0.8) * 0.25);
      },
    },
    {
      name: 'led',
      shape: shape().ball(0.008, '#7dff9a', [w / 2 - 0.06, h * 0.3, d / 2], { layer: 'glow', seg: 5 }),
      show: isOn,
    },
  ],
});

const heater: Builder = ([w, h, d]) => {
  const body = shape()
    .box([w, h - 0.06, d], P.white, [0, 0.06, 0], { round: 0.03 })
    .box([0.06, 0.06, d + 0.06], P.steelDark, [-w / 2 + 0.08, 0, 0], { round: 0.01 })
    .box([0.06, 0.06, d + 0.06], P.steelDark, [w / 2 - 0.08, 0, 0], { round: 0.01 });
  const grille = (hex: string, layer: 'lit' | 'glow') => {
    const g = shape();
    for (let i = 0; i < 6; i++) g.box([w - 0.1, 0.022, 0.01], hex, [0, 0.14 + i * 0.058, d / 2], { layer, round: 0 });
    return g;
  };
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'grille', shape: grille('#b9bcb8', 'lit'), show: (s) => s.on !== true },
      {
        name: 'heat',
        shape: grille('#ff8a4a', 'glow'),
        show: isOn,
        tint: (_v, time, out) => void out.setScalar(0.9 + Math.sin(time * 3) * 0.08),
      },
    ],
    light: { color: '#ff9a5a', reach: 1.8, height: 0.3 },
  };
};

const phone: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w, h, d], P.black, [0, 0, 0], { round: 0.005 })
      .box([w - 0.01, 0.002, d - 0.016], '#2c3a4d', [0, h, 0], { round: 0, shade: 0 }),
  );

const photo: Builder = ([w, h]) => {
  const tilt: [number, number, number] = [-0.22, 0, 0];
  return solid(
    shape()
      .box([w, h, 0.016], P.woodDark, [0, 0, 0], { round: 0.004, rot: tilt })
      .box([w - 0.04, h - 0.04, 0.004], '#bfdcea', [0, 0.02, 0.01], { round: 0, rot: tilt, shade: 0 })
      .box([w - 0.04, h * 0.36, 0.005], '#8fb37a', [0, 0.02, 0.011], { round: 0, rot: tilt, shade: 0 })
      .ball(0.022, '#f6d27a', [w * 0.2, h * 0.68, -0.004], { seg: 8, scale: [1, 1, 0.2] })
      .box([0.02, h * 0.7, 0.012], P.woodDark, [0, 0, -0.03], { round: 0, rot: [0.4, 0, 0] }),
  );
};

const vase: Builder = ([w, h]) => {
  const r = w / 2;
  const s = shape().lathe(
    [
      [r * 0.5, 0],
      [r * 0.8, h * 0.14],
      [r * 0.7, h * 0.34],
      [r * 0.36, h * 0.46],
      [r * 0.46, h * 0.5],
    ],
    '#4f6f8f',
    [0, 0, 0],
    { seg: 14 },
  );
  const heads = ['#f2a7b5', '#f7d96a', '#fbf4ec', '#e98aa0'];
  heads.forEach((hex, i) => {
    const a = (i / heads.length) * Math.PI * 2 + 0.4;
    const x = Math.cos(a) * r * 0.7;
    const z = Math.sin(a) * r * 0.7;
    const top = h * (0.82 + (i % 2) * 0.14);
    s.cyl(0.004, 0.004, top - h * 0.46, P.leafDark, [x * 0.5, h * 0.46, z * 0.5], {
      seg: 4,
      rot: [z * 1.2, 0, -x * 1.2],
    });
    s.ball(r * 0.34, hex, [x, top, z], { seg: 8, scale: [1, 0.7, 1] }).ball(
      r * 0.14,
      '#e8a23a',
      [x, top + r * 0.14, z],
      { seg: 6 },
    );
    s.ball(r * 0.22, P.leaf, [x * 0.9, h * 0.6, z * 0.9], { seg: 6, scale: [1.3, 0.3, 0.8], rot: [0, a, 0.5] });
  });
  return {
    parts: [
      {
        name: 'body',
        shape: s,
        pivot: [0, 0, 0],
        pose: (_v, pose, time) => void (pose.rot.z = Math.sin(time * 0.7) * 0.012),
      },
    ],
  };
};

const key: Builder = ([w]) =>
  solid(
    shape()
      .ring(0.014, 0.004, '#c9a23a', [-w * 0.3, 0.005, 0], { seg: 10 })
      .box([w * 0.6, 0.005, 0.007], '#c9a23a', [w * 0.12, 0.002, 0], { round: 0 })
      .box([0.008, 0.005, 0.012], '#c9a23a', [w * 0.3, 0.002, 0.008], { round: 0 })
      .box([0.008, 0.005, 0.009], '#c9a23a', [w * 0.4, 0.002, 0.007], { round: 0 }),
  );

const money: Builder = ([w, , d]) =>
  solid(
    shape()
      .box([w, 0.008, d * 0.78], '#b9c9a0', [0, 0, -d * 0.08], { round: 0 })
      .box([w * 0.96, 0.006, d * 0.76], '#cdd9b4', [0.006, 0.008, -d * 0.06], { round: 0, rot: [0, 0.08, 0], shade: 0 })
      .box([w * 0.3, 0.002, d * 0.3], '#8fa57a', [0.006, 0.014, -d * 0.06], { round: 0, rot: [0, 0.08, 0], shade: 0 })
      .cyl(0.013, 0.013, 0.004, '#d9b24a', [w * 0.3, 0, d * 0.36], { seg: 10 })
      .cyl(0.011, 0.011, 0.004, '#c8ccd0', [w * 0.14, 0, d * 0.4], { seg: 10 }),
  );

const book: Builder = ([w, h, d], look) => {
  const cover = str(look, 'cover', P.madder);
  const closed = shape()
    .box([w, h, d], cover, [0, 0, 0], { round: 0.004 })
    .box([w - 0.012, h - 0.008, d - 0.01], P.paper, [0.004, 0.004, 0], { round: 0, shade: 0 })
    .box([w * 0.5, 0.001, d * 0.14], '#f4e6c4', [0, h, -d * 0.2], { round: 0, shade: 0 });
  const open = shape().box([w * 2, 0.006, d], cover, [0, 0, 0], { round: 0.003 });
  for (const side of [-1, 1]) {
    open.box([w - 0.008, h * 0.5, d - 0.012], P.paper, [side * (w / 2), 0.006, 0], {
      round: 0.003,
      rot: [0, 0, side * -0.06],
      shade: 0,
    });
    const lines = flag(look, 'manga') ? 2 : 6;
    for (let i = 0; i < lines; i++) {
      if (flag(look, 'manga'))
        open.box(
          [w * 0.7, 0.001, d * 0.34],
          i % 2 ? '#c9c4b8' : '#a9b4c0',
          [side * (w / 2), 0.008 + h * 0.5, (i - 0.5) * d * 0.42],
          { round: 0, shade: 0 },
        );
      else
        open.box([w * 0.7, 0.001, 0.006], '#8a8478', [side * (w / 2), 0.008 + h * 0.5, (i - 2.5) * d * 0.13], {
          round: 0,
          shade: 0,
        });
    }
  }
  return {
    parts: [
      { name: 'body', shape: closed, show: (s) => s.open !== true },
      { name: 'open', shape: open, show: (s) => s.open === true },
    ],
  };
};

const bed: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w, 0.22, d], P.woodLight, [0, 0.04, 0], { round: 0.016 })
      .box([w - 0.06, h - 0.26, d - 0.08], '#f3efe6', [0, 0.26, 0.02], { round: 0.05 })
      .box([w + 0.04, 0.62, 0.06], P.woodMid, [0, 0.04, -d / 2 + 0.01], { round: 0.016 })
      .box([0.07, 0.04, 0.07], P.woodDark, [-w / 2 + 0.07, 0, -d / 2 + 0.07], { round: 0 })
      .box([0.07, 0.04, 0.07], P.woodDark, [w / 2 - 0.07, 0, -d / 2 + 0.07], { round: 0 })
      .box([0.07, 0.04, 0.07], P.woodDark, [-w / 2 + 0.07, 0, d / 2 - 0.07], { round: 0 })
      .box([0.07, 0.04, 0.07], P.woodDark, [w / 2 - 0.07, 0, d / 2 - 0.07], { round: 0 }),
  );

const pillow: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w, h, d], '#fbf8f1', [0, 0, 0], { round: h * 0.48 })
      .box([w * 0.9, h * 0.2, d * 0.9], '#e9e4d8', [0, h * 0.1, 0], { round: h * 0.09 }),
  );

const duvet: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w, h, d], '#7f9bb8', [0, 0, 0], { round: h * 0.48 })
      .box([w, h * 1.3, d * 0.16], '#f3efe6', [0, 0, -d / 2 + d * 0.08], { round: h * 0.48 })
      .box([w * 0.02, h * 1.02, d * 0.8], '#6f8aa6', [-w * 0.17, 0, d * 0.08], { round: 0.004 })
      .box([w * 0.02, h * 1.02, d * 0.8], '#6f8aa6', [w * 0.17, 0, d * 0.08], { round: 0.004 }),
  );

const desk: Builder = ([w, h, d]) => {
  const s = shape()
    .box([w, 0.04, d], P.woodLight, [0, h - 0.04, 0], { round: 0.012, shade: 0 })
    .box([0.04, h - 0.04, d - 0.06], P.woodMid, [-w / 2 + 0.04, 0, 0], { round: 0.008 })
    .box([w * 0.3, h - 0.1, d - 0.08], P.woodMid, [w / 2 - w * 0.15 - 0.02, 0.06, 0], { round: 0.008 });
  for (let i = 0; i < 3; i++) {
    s.box(
      [w * 0.3 - 0.03, (h - 0.2) / 3 - 0.02, 0.012],
      '#c99b68',
      [w / 2 - w * 0.15 - 0.02, 0.09 + i * ((h - 0.16) / 3), d / 2 - 0.04],
      { round: 0.004 },
    );
    s.box(
      [0.07, 0.012, 0.014],
      P.iron,
      [w / 2 - w * 0.15 - 0.02, 0.09 + i * ((h - 0.16) / 3) + (h - 0.2) / 6, d / 2 - 0.03],
      { round: 0.003 },
    );
  }
  s.box([w - 0.1, h * 0.36, 0.02], P.woodMid, [0, h * 0.5, -d / 2 + 0.03], { round: 0.006 });
  return solid(s);
};

const laptop: Builder = ([w, h, d]) => {
  const tilt: [number, number, number] = [-0.22, 0, 0];
  const body = shape()
    .box([w, 0.014, d], '#b9bec3', [0, 0, 0], { round: 0.005 })
    .box([w - 0.04, 0.002, d * 0.5], '#5b6168', [0, 0.014, -d * 0.12], { round: 0, shade: 0 })
    .box([w * 0.3, 0.002, d * 0.2], '#a4a9ae', [0, 0.014, d * 0.32], { round: 0, shade: 0 })
    .box([w, h, 0.01], '#b9bec3', [0, 0.012, -d / 2 + 0.005], { round: 0.004, rot: tilt })
    .box([w - 0.03, h - 0.03, 0.002], P.screenOff, [0, 0.026, -d / 2 + 0.012], { round: 0, rot: tilt, shade: 0 });
  const screen = shape()
    .box([w - 0.03, h - 0.03, 0.002], '#dfe9f2', [0, 0.026, -d / 2 + 0.0135], { round: 0, rot: tilt, layer: 'glow' })
    .box([w * 0.5, 0.012, 0.002], '#4f7fb8', [-w * 0.14, h * 0.74, -d / 2 - 0.022], {
      round: 0,
      rot: tilt,
      layer: 'glow',
    })
    .box([w * 0.66, 0.008, 0.002], '#9aa7b4', [-w * 0.06, h * 0.56, -d / 2 - 0.012], {
      round: 0,
      rot: tilt,
      layer: 'glow',
    })
    .box([w * 0.58, 0.008, 0.002], '#9aa7b4', [-w * 0.1, h * 0.44, -d / 2 - 0.006], {
      round: 0,
      rot: tilt,
      layer: 'glow',
    });
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'screen', shape: screen, show: isOn },
    ],
    light: { color: '#bcd6ff', reach: 1.4, height: 0.2 },
  };
};

const notebook: Builder = ([w, , d]) => {
  const s = shape()
    .box([w, 0.01, d], P.paper, [0, 0, 0], { round: 0.003 })
    .box([0.012, 0.011, d], P.indigo, [-w / 2 + 0.006, 0, 0], { round: 0 });
  for (let i = 0; i < 7; i++)
    s.box([w * 0.66, 0.001, 0.004], '#8fa3c0', [0.01, 0.0105, (i - 3) * d * 0.1], { round: 0, shade: 0 });
  s.cyl(0.004, 0.004, d * 0.6, P.yellow, [w / 2 + 0.02, 0.004, d * 0.3], { rot: [-Math.PI / 2, 0, 0.2], seg: 6 });
  return solid(s);
};

const toilet: Builder = ([w, h, d]) => ({
  parts: [
    {
      name: 'body',
      shape: shape()
        .lathe(
          [
            [w * 0.3, 0],
            [w * 0.34, 0.16],
            [w * 0.46, 0.38],
            [w * 0.48, 0.42],
            [w * 0.36, 0.42],
            [w * 0.26, 0.3],
          ],
          P.white,
          [0, 0, d * 0.12],
          { seg: 14 },
        )
        .box([w * 0.9, h - 0.4, d * 0.26], P.white, [0, 0.4, -d / 2 + d * 0.13], { round: 0.03 })
        .box([w * 0.9, 0.03, d * 0.28], '#eceae4', [0, h - 0.03, -d / 2 + d * 0.13], { round: 0.012 })
        .box([0.05, 0.02, 0.02], P.chrome, [w * 0.3, h - 0.1, -d / 2 + d * 0.27], { round: 0 })
        .ring(w * 0.4, 0.016, '#f2efe8', [0, 0.43, d * 0.12], { seg: 16 })
        .cyl(w * 0.3, w * 0.3, 0.004, P.water, [0, 0.36, d * 0.12], { seg: 12, layer: 'glass' }),
    },
    {
      name: 'lid',
      shape: shape().cyl(w * 0.44, w * 0.44, 0.022, '#f4f1ea', [0, 0, w * 0.42], { seg: 16 }),
      pose: (v, pose) => {
        pose.pos.set(0, 0.445, d * 0.12 - w * 0.42);
        pose.rot.x = -(v.open ?? 0) * 1.45;
      },
    },
  ],
});

const tub: Builder = ([w, h, d]) => {
  const t = 0.07;
  return solid(
    shape()
      .box([w, 0.16, d], P.white, [0, 0, 0], { round: 0.03 })
      .box([t, h, d], P.white, [-w / 2 + t / 2, 0, 0], { round: 0.03 })
      .box([t, h, d], P.white, [w / 2 - t / 2, 0, 0], { round: 0.03 })
      .box([w, h, t], P.white, [0, 0, -d / 2 + t / 2], { round: 0.03 })
      .box([w, h, t], P.white, [0, 0, d / 2 - t / 2], { round: 0.03 })
      .box([w - t * 2, 0.01, d - t * 2], P.water, [0, h * 0.74, 0], { layer: 'glass', round: 0 })
      .cyl(0.014, 0.014, 0.12, P.chrome, [0, h, -d / 2 + 0.05], { seg: 6 })
      .cyl(0.011, 0.011, 0.1, P.chrome, [0, h + 0.11, -d / 2 + 0.05], { rot: [Math.PI / 2, 0, 0], seg: 6 }),
  );
};

const shower: Builder = ([w, h]) => {
  const body = shape()
    .cyl(0.014, 0.014, h * 0.94, P.chrome, [0, 0.02, -w / 2 + 0.03], { seg: 8 })
    .box([0.1, 0.04, 0.04], P.chrome, [0, 1.05, -w / 2 + 0.05], { round: 0.01 })
    .cyl(0.012, 0.012, 0.2, P.chrome, [0, h * 0.94, -w / 2 + 0.03], { rot: [Math.PI / 2.4, 0, 0], seg: 6 })
    .cyl(0.07, 0.03, 0.03, P.chrome, [0, h * 0.94 - 0.06, w / 2 - 0.05], { seg: 12 });
  const water = shape();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    water.cyl(0.004, 0.006, h * 0.86, P.water, [Math.cos(a) * 0.05, 0.02, w / 2 - 0.05 + Math.sin(a) * 0.05], {
      layer: 'glass',
      seg: 4,
    });
  }
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'water',
        shape: water,
        show: isOn,
        tint: (_v, time, out) => void out.setScalar(0.85 + Math.sin(time * 21) * 0.15),
      },
    ],
  };
};

const basin: Builder = ([w, h, d]) => {
  const body = shape()
    .box([w, h - 0.12, d - 0.04], P.woodPale, [0, 0, -0.02], { round: 0.012 })
    .box([w / 2 - 0.03, h - 0.24, 0.012], '#e3c79c', [-w / 4, 0.06, d / 2 - 0.04], { round: 0.004 })
    .box([w / 2 - 0.03, h - 0.24, 0.012], '#e3c79c', [w / 4, 0.06, d / 2 - 0.04], { round: 0.004 })
    .box([w + 0.02, 0.04, d + 0.01], P.white, [0, h - 0.04, 0], { round: 0.014, shade: 0 })
    .lathe(
      [
        [w * 0.16, 0],
        [w * 0.3, 0.05],
        [w * 0.32, 0.06],
        [w * 0.26, 0.06],
        [w * 0.12, 0.014],
        [0, 0.014],
      ],
      '#f7f5ef',
      [0, h - 0.002, 0.03],
      { seg: 16 },
    )
    .cyl(0.014, 0.016, 0.14, P.chrome, [0, h, -d / 2 + 0.07], { seg: 8 })
    .cyl(0.011, 0.011, 0.12, P.chrome, [0, h + 0.13, -d / 2 + 0.07], { rot: [Math.PI / 2, 0, 0], seg: 6 });
  const water = shape().cyl(0.007, 0.01, 0.11, P.water, [0, h + 0.016, -d / 2 + 0.18], { layer: 'glass', seg: 6 });
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'water', shape: water, show: isOn },
    ],
  };
};

const mirror: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w, h, d * 0.6], P.woodMid, [0, 0, 0], { round: 0.01 })
      .box([w - 0.05, h - 0.05, 0.004], '#cfe2ea', [0, 0.025, d * 0.3 + 0.001], { round: 0, shade: 0 })
      .box([w * 0.1, h * 0.8, 0.004], '#eef6fa', [-w * 0.18, h * 0.1, d * 0.3 + 0.002], {
        round: 0,
        rot: [0, 0, -0.35],
        shade: 0,
      })
      .box([w * 0.04, h * 0.6, 0.004], '#eef6fa', [-w * 0.02, h * 0.2, d * 0.3 + 0.002], {
        round: 0,
        rot: [0, 0, -0.35],
        shade: 0,
      }),
  );

const towel: Builder = ([w, h, d]) => ({
  parts: [
    {
      name: 'body',
      shape: shape()
        .cyl(0.01, 0.01, w + 0.08, P.chrome, [-w / 2 - 0.04, h - 0.01, d * 0.4], { rot: [0, 0, -Math.PI / 2], seg: 6 })
        .box([0.02, 0.02, d * 0.5], P.chrome, [-w / 2 - 0.02, h - 0.02, d * 0.15], { round: 0 })
        .box([0.02, 0.02, d * 0.5], P.chrome, [w / 2 + 0.02, h - 0.02, d * 0.15], { round: 0 }),
    },
    {
      name: 'cloth',
      shape: shape()
        .box([w * 0.86, h * 0.94, 0.02], '#e7d7b8', [0, -h * 0.94, 0.012], { round: 0.008 })
        .box([w * 0.86, h * 0.6, 0.02], '#e7d7b8', [0, -h * 0.6, -0.012], { round: 0.008 })
        .box([w * 0.87, 0.04, 0.022], P.madder, [0, -h * 0.84, 0.012], { round: 0.006, shade: 0 }),
      pose: (_v, pose, time) => {
        pose.pos.set(0, h - 0.01, d * 0.4);
        pose.rot.x = Math.sin(time * 0.9) * 0.02;
      },
    },
  ],
});

const soap: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w * 1.3, 0.008, d * 1.5], '#d9e4e2', [0, 0, 0], { round: 0.003 })
      .box([w, h - 0.008, d], '#f3c9d6', [0, 0.008, 0], { round: Math.min(w, d, h) * 0.3 }),
  );

const toothbrush: Builder = ([w, h]) =>
  solid(
    shape()
      .cyl(w * 0.5, w * 0.42, h * 0.56, '#bcdbe6', [0, 0, 0], { seg: 12 })
      .cyl(0.005, 0.005, h * 0.9, '#5fa8d8', [0.008, 0.01, 0], { rot: [0, 0, -0.2], seg: 5 })
      .box([0.012, 0.03, 0.008], P.white, [0.008 + h * 0.18, h * 0.86, 0], { round: 0, rot: [0, 0, -0.2] }),
  );

const planter: Builder = ([w, h]) => {
  const r = w / 2;
  const pot = shape().lathe(
    [
      [r * 0.6, 0],
      [r * 0.86, h * 0.36],
      [r * 0.9, h * 0.4],
      [r * 0.76, h * 0.4],
    ],
    '#b06a4a',
    [0, 0, 0],
    { seg: 12 },
  );
  pot.cyl(r * 0.76, r * 0.76, 0.01, P.soil, [0, h * 0.37, 0], { seg: 12, shade: 0 });
  const leaves = shape();
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    const rr = r * (0.2 + (i % 3) * 0.22);
    leaves.ball(
      r * (0.5 - (i % 3) * 0.06),
      i % 2 ? P.leaf : P.leafDark,
      [Math.cos(a) * rr, h * (0.56 + (i % 4) * 0.1), Math.sin(a) * rr],
      { seg: 7, scale: [1, 0.9, 1] },
    );
  }
  return {
    parts: [
      { name: 'body', shape: pot },
      {
        name: 'leaves',
        shape: leaves,
        pivot: [0, h * 0.4, 0],
        pose: (_v, pose, time) => {
          pose.rot.z = Math.sin(time * 0.8) * 0.03;
          pose.rot.x = Math.cos(time * 0.6) * 0.02;
        },
      },
    ],
  };
};

export const ROOMS: Record<string, Builder> = {
  sofa,
  cabinet,
  tv,
  aircon,
  heater,
  phone,
  photo,
  vase,
  key,
  money,
  book,
  bed,
  pillow,
  duvet,
  desk,
  laptop,
  notebook,
  toilet,
  tub,
  shower,
  basin,
  mirror,
  towel,
  soap,
  toothbrush,
  planter,
};

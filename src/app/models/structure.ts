import { P } from '../kit/palette.ts';
import { shape } from '../kit/shape.ts';
import { flag, isOff, isOn, str, type Builder } from './types.ts';

/** Drzwi, okna i światło: rzeczy wbudowane w ściany. Przód rzeczy patrzy na +Z. */

const door: Builder = ([w, h], look) => {
  const entrance = str(look, 'style', '') === 'entrance';
  const frameColor = entrance ? P.steelDark : P.woodDark;
  const frame = shape()
    .box([0.07, h + 0.05, 0.16], frameColor, [-w / 2 - 0.035, 0, 0], { round: 0.008 })
    .box([0.07, h + 0.05, 0.16], frameColor, [w / 2 + 0.035, 0, 0], { round: 0.008 })
    .box([w + 0.14, 0.07, 0.16], frameColor, [0, h, 0], { round: 0.008 })
    .box([w, 0.02, 0.14], entrance ? P.stone : P.woodMid, [0, 0, 0], { round: 0 });
  const leaf = shape();
  if (entrance) {
    leaf
      .box([w - 0.02, h - 0.02, 0.05], '#5d6c7a', [0, 0.01, 0], { round: 0.01 })
      .box([w - 0.2, 0.5, 0.012], '#6d7c8a', [0, 1.25, 0.026], { round: 0.004 })
      .box([w - 0.2, 0.8, 0.012], '#6d7c8a', [0, 0.25, 0.026], { round: 0.004 })
      .box([0.03, 0.16, 0.05], P.chrome, [w / 2 - 0.1, 0.95, 0.03], { round: 0.01 })
      .box([0.03, 0.16, 0.05], P.chrome, [w / 2 - 0.1, 0.95, -0.03], { round: 0.01 });
  } else {
    leaf
      .box([w - 0.02, h - 0.02, 0.04], P.woodPale, [0, 0.01, 0], { round: 0.008 })
      .box([w - 0.22, h * 0.36, 0.01], '#e6cfa6', [0, h * 0.54, 0.021], { round: 0.003 })
      .box([w - 0.22, h * 0.36, 0.01], '#e6cfa6', [0, h * 0.54, -0.021], { round: 0.003 })
      .box([w - 0.22, h * 0.38, 0.01], '#e6cfa6', [0, h * 0.1, 0.021], { round: 0.003 })
      .box([w - 0.22, h * 0.38, 0.01], '#e6cfa6', [0, h * 0.1, -0.021], { round: 0.003 })
      .ball(0.028, P.iron, [w / 2 - 0.09, 0.98, 0.045], { seg: 8 })
      .ball(0.028, P.iron, [w / 2 - 0.09, 0.98, -0.045], { seg: 8 });
  }
  return {
    parts: [
      { name: 'body', shape: frame },
      {
        name: 'leaf',
        shape: leaf,
        pivot: [-w / 2 + 0.01, 0, 0],
        pose: (v, pose) => void (pose.rot.y = (v.open ?? 0) * 1.72),
      },
    ],
  };
};

const windowModel: Builder = ([w, h, d], look) => {
  const tall = flag(look, 'tall');
  const bar = 0.05;
  const frame = shape()
    .box([w + 0.08, bar, d + 0.06], P.woodDark, [0, -0.01, 0], { round: 0.008 })
    .box([w + 0.08, bar, d + 0.06], P.woodDark, [0, h - bar + 0.01, 0], { round: 0.008 })
    .box([bar, h, d + 0.06], P.woodDark, [-w / 2 - 0.015, 0, 0], { round: 0.008 })
    .box([bar, h, d + 0.06], P.woodDark, [w / 2 + 0.015, 0, 0], { round: 0.008 });
  if (!tall) frame.box([w + 0.16, 0.03, d + 0.14], P.woodLight, [0, -0.035, 0], { round: 0.008 });
  const sash = (z: number) => {
    const s = shape();
    const sw = w / 2 + 0.02;
    const sh = h - bar * 2 + 0.02;
    s.box([sw, 0.035, 0.022], P.white, [0, bar - 0.01, z], { round: 0 })
      .box([sw, 0.035, 0.022], P.white, [0, bar - 0.01 + sh - 0.035, z], { round: 0 })
      .box([0.035, sh, 0.022], P.white, [-sw / 2 + 0.0175, bar - 0.01, z], { round: 0 })
      .box([0.035, sh, 0.022], P.white, [sw / 2 - 0.0175, bar - 0.01, z], { round: 0 })
      .box([sw - 0.07, sh - 0.07, 0.006], P.glass, [0, bar + 0.025, z], { layer: 'glass', round: 0 });
    if (tall) s.box([sw - 0.07, 0.03, 0.02], P.white, [0, h * 0.42, z], { round: 0 });
    return s;
  };
  const slide = w / 2 - 0.06;
  return {
    parts: [
      { name: 'body', shape: frame.merge(sash(-0.014), [-w / 4 + 0.01, 0, 0]) },
      {
        name: 'sash',
        shape: sash(0.014),
        pose: (v, pose) => void (pose.pos.x = w / 4 - 0.01 - (v.open ?? 0) * slide),
      },
    ],
  };
};

const ceilingLight: Builder = ([w, h]) => {
  const r = w / 2;
  const fixture = shape()
    .cyl(0.07, 0.07, 0.03, P.woodDark, [0, h - 0.03, 0], { seg: 12 })
    .ring(r, 0.012, P.woodDark, [0, 0.012, 0], { seg: 20 })
    .ring(r, 0.012, P.woodDark, [0, h - 0.035, 0], { seg: 20 });
  const shadeOff = shape().cyl(r - 0.005, r - 0.005, h - 0.05, '#d9d2c0', [0, 0.012, 0], { seg: 20, shade: 0 });
  const shadeOn = shape().cyl(r - 0.005, r - 0.005, h - 0.05, P.lampWarm, [0, 0.012, 0], { seg: 20, layer: 'glow' });
  return {
    parts: [
      { name: 'body', shape: fixture },
      { name: 'shade', shape: shadeOff, show: isOff },
      { name: 'glow', shape: shadeOn, show: isOn },
    ],
    light: { color: '#ffd9a0', reach: 5.2, height: -0.25 },
  };
};

const lampDesk: Builder = ([w, h]) => {
  const body = shape()
    .cyl(w * 0.42, w * 0.46, 0.02, P.iron, [0, 0, 0], { seg: 14 })
    .cyl(0.008, 0.008, h * 0.62, P.iron, [0, 0.02, 0], { seg: 6 });
  const shade = (hex: string, layer: 'lit' | 'glow') =>
    shape().lathe(
      [
        [w * 0.5, 0],
        [w * 0.3, h * 0.36],
        [w * 0.27, h * 0.36],
        [w * 0.47, 0],
      ],
      hex,
      [0, h * 0.62, 0],
      { layer, seg: 14 },
    );
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'shade', shape: shade('#cfc7b4', 'lit'), show: isOff },
      { name: 'glow', shape: shade(P.lampWarm, 'glow'), show: isOn },
    ],
    light: { color: '#ffcf8f', reach: 2.6, height: h * 0.7 },
  };
};

const lock: Builder = ([w, h, d]) => ({
  parts: [
    {
      name: 'body',
      shape: shape()
        .box([w, h, d], P.chrome, [0, 0, 0], { round: 0.008 })
        .cyl(0.014, 0.014, 0.012, P.iron, [0, h * 0.55, d / 2], { rot: [Math.PI / 2, 0, 0], seg: 8 })
        .box([0.006, 0.02, 0.008], P.iron, [0, h * 0.32, d / 2 + 0.002], { round: 0 }),
    },
  ],
});

export const STRUCTURE: Record<string, Builder> = {
  door,
  window: windowModel,
  'ceiling-light': ceilingLight,
  'lamp-desk': lampDesk,
  lock,
};

import { P } from '../kit/palette.ts';
import { shape } from '../kit/shape.ts';
import { flag, solid, str, type Builder } from './types.ts';

/** Jedzenie, napoje i składniki. Każda rzecz ma własną sylwetkę, żeby dało się ją rozpoznać bez podpisu. */

const full = (s: { amount?: unknown }) => Number(s.amount ?? 1) > 0;

const bowl: Builder = ([w, h], look) => {
  const r = w / 2;
  const lacquer = flag(look, 'lacquer');
  const outer = lacquer ? '#2a1a16' : P.white;
  const inner = lacquer ? '#9c2f25' : '#ece8de';
  const dish = shape()
    .lathe(
      [
        [r * 0.42, 0],
        [r * 0.46, h * 0.12],
        [r * 0.86, h * 0.7],
        [r, h],
      ],
      outer,
      [0, 0, 0],
      { seg: 18 },
    )
    .lathe(
      [
        [r, h],
        [r * 0.94, h],
        [r * 0.8, h * 0.68],
        [0, h * 0.4],
      ],
      inner,
      [0, 0, 0],
      { seg: 18, shade: 0 },
    );
  const content = shape();
  const kind = str(look, 'content', 'rice');
  if (kind === 'rice') {
    content.ball(r * 0.82, '#fbfaf5', [0, h * 0.78, 0], { seg: 12, scale: [1, 0.55, 1], shade: 0 });
  } else if (kind === 'noodles') {
    content.cyl(r * 0.9, r * 0.8, 0.012, '#d9a04a', [0, h * 0.74, 0], { seg: 16, shade: 0 });
    content.ball(r * 0.6, '#f0d890', [0, h * 0.82, 0], { seg: 10, scale: [1, 0.3, 1], shade: 0 });
    content.cyl(r * 0.24, r * 0.24, 0.012, '#f6f1e6', [r * 0.38, h * 0.9, r * 0.1], { seg: 10, shade: 0 });
    content.cyl(r * 0.09, r * 0.09, 0.014, '#e88aa0', [r * 0.38, h * 0.9, r * 0.1], { seg: 8, shade: 0 });
    content.box([r * 0.5, 0.01, r * 0.34], '#2f4a35', [-r * 0.4, h * 0.88, -r * 0.2], { rot: [0.2, 0.5, 0], round: 0 });
    content.ball(r * 0.2, '#f3ead0', [-r * 0.1, h * 0.92, r * 0.42], { seg: 8, scale: [1, 0.6, 1] });
  } else if (kind === 'miso') {
    content.cyl(r * 0.88, r * 0.8, 0.01, '#b98a4e', [0, h * 0.76, 0], { seg: 16, shade: 0 });
    content.box([r * 0.22, 0.012, r * 0.22], '#f4efe2', [r * 0.2, h * 0.8, 0.01], { round: 0 });
    content.box([r * 0.2, 0.012, r * 0.2], '#f4efe2', [-r * 0.3, h * 0.8, -r * 0.2], { round: 0, rot: [0, 0.6, 0] });
    content.box([r * 0.3, 0.006, r * 0.12], '#4c7a45', [-r * 0.1, h * 0.81, r * 0.36], { round: 0, rot: [0, 0.3, 0] });
  } else {
    content.cyl(r * 0.88, r * 0.8, 0.01, '#e0863a', [0, h * 0.76, 0], { seg: 16, shade: 0 });
    content.ball(r * 0.14, '#f3c24a', [r * 0.3, h * 0.82, r * 0.1], { seg: 6 });
    content.ball(r * 0.12, '#6f9a52', [-r * 0.24, h * 0.82, -r * 0.2], { seg: 6 });
    content.ball(r * 0.13, '#f08a5a', [-r * 0.1, h * 0.82, r * 0.36], { seg: 6 });
  }
  return {
    parts: [
      { name: 'body', shape: dish },
      { name: 'content', shape: content, show: full },
    ],
    steam: [0, h + 0.02, 0],
  };
};

const bread: Builder = ([w, h, d]) =>
  solid(
    shape()
      .box([w, h * 0.62, d], '#c98a45', [0, 0, 0], { round: 0.03 })
      .ball(w * 0.56, '#b97632', [0, h * 0.6, 0], { seg: 12, scale: [1, 0.72, (d / w) * 0.98] })
      .box([w * 0.7, 0.004, 0.012], '#e8c88a', [0, h * 0.99, -d * 0.2], { rot: [0, 0.5, 0], round: 0 })
      .box([w * 0.7, 0.004, 0.012], '#e8c88a', [0, h * 0.99, d * 0.02], { rot: [0, 0.5, 0], round: 0 })
      .box([w * 0.7, 0.004, 0.012], '#e8c88a', [0, h * 0.99, d * 0.24], { rot: [0, 0.5, 0], round: 0 }),
  );

const meat: Builder = ([w, h, d], look) => {
  const kind = str(look, 'kind', 'beef');
  const s = shape()
    .box([w, 0.012, d], '#f1efe9', [0, 0, 0], { round: 0.006 })
    .box([w - 0.02, 0.006, d - 0.02], '#e2dfd6', [0, 0.012, 0], { round: 0, shade: 0 });
  if (kind === 'chicken') {
    s.ball(w * 0.26, '#f0c9a0', [-w * 0.12, 0.012 + h * 0.5, 0], { seg: 10, scale: [1.2, 0.7, 0.9] });
    s.cyl(0.012, 0.016, w * 0.3, '#f5e6cf', [w * 0.1, 0.03, 0], { rot: [0, 0, -Math.PI / 2], seg: 6 });
    s.ball(0.02, '#f7efe0', [w * 0.4, 0.03, 0], { seg: 6 });
  } else {
    const flesh = kind === 'beef' ? '#9c2f2a' : '#e58f8a';
    const fat = kind === 'beef' ? '#f1ddd0' : '#f7e9e2';
    s.box([w * 0.78, h * 0.7, d * 0.7], flesh, [0, 0.014, 0], { round: 0.012 });
    s.box([w * 0.78, h * 0.72, 0.014], fat, [0, 0.014, d * 0.32], { round: 0.005 });
    s.box([w * 0.3, 0.004, 0.012], fat, [-w * 0.1, 0.014 + h * 0.7, -0.01], { rot: [0, 0.6, 0], round: 0 });
  }
  return solid(s);
};

const fish: Builder = ([w, h, d]) =>
  solid(
    shape()
      .ball(d * 0.5, '#8fa9b8', [-w * 0.06, h * 0.55, 0], { seg: 12, scale: [(w * 0.74) / d, h / d, 0.62] })
      .ball(d * 0.42, '#dfe7ea', [-w * 0.06, h * 0.42, 0], { seg: 10, scale: [(w * 0.66) / d, (h / d) * 0.7, 0.58] })
      .cone(d * 0.36, w * 0.2, '#6f8a9a', [w * 0.44, h * 0.5, 0], {
        rot: [0, 0, Math.PI / 2],
        seg: 4,
        scale: [1, 1, 1],
      })
      .ball(0.007, P.black, [-w * 0.34, h * 0.66, d * 0.2], { seg: 5 })
      .ball(0.007, P.black, [-w * 0.34, h * 0.66, -d * 0.2], { seg: 5 }),
  );

const sushi: Builder = ([w, h, d]) => {
  const s = shape()
    .box([w, 0.012, d], P.woodLight, [0, 0.012, 0], { round: 0.004 })
    .box([0.02, 0.012, d * 0.9], P.woodMid, [-w * 0.34, 0, 0], { round: 0 })
    .box([0.02, 0.012, d * 0.9], P.woodMid, [w * 0.34, 0, 0], { round: 0 });
  const toppings = ['#e8603c', '#f4a23a', '#f6ece0'];
  toppings.forEach((top, i) => {
    const x = (i - 1) * w * 0.3;
    s.box([w * 0.2, h * 0.34, d * 0.44], '#fbfaf5', [x, 0.024, 0], { round: 0.01 });
    s.box([w * 0.22, h * 0.16, d * 0.56], top, [x, 0.024 + h * 0.3, 0], { round: 0.008 });
  });
  return solid(s);
};

const produce: Builder = ([w, h, d], look) => {
  const kind = str(look, 'kind', 'apple');
  const s = shape();
  const r = w / 2;
  switch (kind) {
    case 'egg':
      s.ball(r, '#f4e6d0', [0, h / 2, 0], { seg: 10, scale: [1, h / w, 1] });
      break;
    case 'apple':
      s.ball(r, '#cf3b30', [0, h * 0.48, 0], { seg: 12, scale: [1, 0.92, 1] })
        .cyl(0.004, 0.004, 0.02, P.woodDark, [0, h * 0.9, 0], { seg: 5 })
        .ball(0.014, P.leaf, [0.012, h * 1.06, 0], { seg: 6, scale: [1.4, 0.3, 0.8] });
      break;
    case 'tomato':
      s.ball(r, '#d9412f', [0, h / 2, 0], { seg: 12, scale: [1, h / w, 1] });
      for (let i = 0; i < 5; i++)
        s.box([0.022, 0.004, 0.008], P.leafDark, [0, h * 0.98, 0], { rot: [0, (i / 5) * Math.PI * 2, 0], round: 0 });
      break;
    case 'carrot':
      s.cone(w * 0.5, d * 0.82, '#e8862e', [0, w * 0.5, d * 0.4], { rot: [-Math.PI / 2, 0, 0], seg: 8 });
      s.ball(0.018, P.leaf, [0, w * 0.5, d * 0.46], { seg: 6, scale: [0.8, 0.8, 1.6] });
      break;
    case 'onion':
      s.ball(r, '#d9a35c', [0, h * 0.46, 0], { seg: 12, scale: [1, 0.86, 1] }).cone(
        r * 0.3,
        h * 0.3,
        '#c98a45',
        [0, h * 0.8, 0],
        { seg: 6 },
      );
      break;
    case 'garlic':
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        s.ball(r * 0.52, '#f3eee2', [Math.cos(a) * r * 0.36, h * 0.4, Math.sin(a) * r * 0.36], {
          seg: 6,
          scale: [1, 1.2, 1],
        });
      }
      s.cone(r * 0.2, h * 0.36, '#e6dcc6', [0, h * 0.7, 0], { seg: 5 });
      break;
    case 'banana':
      for (let i = 0; i < 5; i++) {
        const t = (i - 2) / 2;
        s.ball(w * 0.5, i === 0 || i === 4 ? '#c9a23a' : '#f2cf4a', [0, h * 0.4 + t * t * h * 0.5, t * d * 0.42], {
          seg: 7,
          scale: [1, 1, 2.2 - Math.abs(t) * 0.8],
        });
      }
      break;
    default:
      s.ball(r, P.green, [0, h / 2, 0], { seg: 10 });
  }
  return solid(s);
};

const block: Builder = ([w, h, d], look) => {
  const colour = str(look, 'color', P.cream);
  const wrap = str(look, 'wrap', '');
  const s = shape();
  if (flag(look, 'wedge')) {
    s.cyl(w * 0.6, w * 0.6, h, colour, [0, 0, 0], { seg: 3, rot: [0, Math.PI / 6, 0] });
    s.cyl(0.008, 0.008, 0.004, '#d99a28', [0.01, h, 0.01], { seg: 6, shade: 0 }).cyl(
      0.006,
      0.006,
      0.004,
      '#d99a28',
      [-0.02, h, -0.01],
      { seg: 6, shade: 0 },
    );
  } else {
    s.box([w, h, d], colour, [0, 0, 0], { round: Math.min(0.01, h * 0.3) });
    if (wrap) s.box([w * 1.02, h * 1.04, d * 0.56], wrap, [0, -h * 0.02, -d * 0.2], { round: Math.min(0.01, h * 0.3) });
  }
  return solid(s);
};

const icecream: Builder = ([w, h]) =>
  solid(
    shape()
      .cone(w * 0.42, h * 0.56, '#d9a35c', [0, h * 0.56, 0], { rot: [Math.PI, 0, 0], seg: 10 })
      .ball(w * 0.48, '#f6c8d0', [0, h * 0.66, 0], { seg: 10 })
      .ball(w * 0.36, '#fbf3e2', [0, h * 0.9, 0], { seg: 10 }),
  );

const cake: Builder = ([w, h, d]) =>
  solid(
    shape()
      .cyl(d * 0.62, d * 0.62, h * 0.34, '#f1d9a0', [0, 0, 0], { seg: 3, rot: [0, Math.PI / 2, 0] })
      .cyl(d * 0.62, d * 0.62, h * 0.1, '#fbf6ee', [0, h * 0.34, 0], { seg: 3, rot: [0, Math.PI / 2, 0], shade: 0 })
      .cyl(d * 0.62, d * 0.62, h * 0.3, '#f1d9a0', [0, h * 0.44, 0], { seg: 3, rot: [0, Math.PI / 2, 0], shade: 0 })
      .cyl(d * 0.64, d * 0.64, h * 0.1, '#fbf6ee', [0, h * 0.74, 0], { seg: 3, rot: [0, Math.PI / 2, 0], shade: 0 })
      .ball(w * 0.16, '#d9342f', [0, h * 0.94, d * 0.1], { seg: 8, scale: [1, 1.1, 1] }),
  );

const cookies: Builder = ([w]) => {
  const r = w / 2;
  const s = shape().lathe(
    [
      [0, 0.003],
      [r * 0.6, 0.003],
      [r, 0.014],
      [r, 0.018],
      [0, 0.008],
    ],
    '#e9e2d0',
    [0, 0, 0],
    { seg: 16, shade: 0 },
  );
  [
    [0, 0],
    [0.04, 0.02],
    [-0.03, 0.035],
    [-0.02, -0.04],
  ].forEach(([x, z], i) => {
    s.cyl(0.026, 0.028, 0.008, '#c98a45', [x!, 0.01 + i * 0.004, z!], { seg: 10 });
    s.ball(0.005, '#4a2b1c', [x! + 0.008, 0.02 + i * 0.004, z!], { seg: 4 }).ball(
      0.005,
      '#4a2b1c',
      [x! - 0.01, 0.02 + i * 0.004, z! + 0.008],
      { seg: 4 },
    );
  });
  return solid(s);
};

const carton: Builder = ([w, h, d], look) =>
  solid(
    shape()
      .box([w, h * 0.8, d], str(look, 'color', P.white), [0, 0, 0], { round: 0.006 })
      .box([w * 1.01, h * 0.22, d * 1.01], str(look, 'band', P.blue), [0, h * 0.3, 0], { round: 0.006, shade: 0 })
      .cyl(w * 0.72, w * 0.72, d * 0.98, str(look, 'color', P.white), [0, h * 0.8, -d * 0.49], {
        seg: 3,
        rot: [Math.PI / 2, 0, 0],
        scale: [1, 1, 1],
      })
      .box([w * 0.9, h * 0.06, 0.012], '#e6e2d8', [0, h * 0.94, 0], { round: 0 }),
  );

const cup: Builder = ([w, h], look) => {
  const r = w / 2;
  const mug = str(look, 'style', 'yunomi') === 'mug';
  const colour = mug ? '#e9e4d6' : '#5f7d76';
  const body = shape().lathe(
    [
      [r * 0.7, 0],
      [r * 0.74, h * 0.1],
      [r, h],
      [r * 0.9, h],
      [r * 0.66, h * 0.14],
      [0, h * 0.14],
    ],
    colour,
    [0, 0, 0],
    { seg: 14 },
  );
  if (mug) body.ring(h * 0.26, 0.009, colour, [r + h * 0.16, h * 0.52, 0], { rot: [Math.PI / 2, 0, 0], seg: 10 });
  const liquid = shape().cyl(
    r * 0.88,
    r * 0.8,
    0.006,
    str(look, 'content', 'tea') === 'tea' ? '#9aa74a' : '#3a2418',
    [0, h * 0.8, 0],
    { seg: 14, shade: 0 },
  );
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'content', shape: liquid, show: full },
    ],
    steam: [0, h + 0.02, 0],
  };
};

const bottle: Builder = ([w, h], look) => {
  const r = w / 2;
  const colour = str(look, 'color', P.brown);
  const s = shape();
  if (str(look, 'style', '') === 'tokkuri') {
    s.lathe(
      [
        [r * 0.6, 0],
        [r, h * 0.16],
        [r, h * 0.52],
        [r * 0.36, h * 0.8],
        [r * 0.5, h],
        [r * 0.4, h],
      ],
      colour,
      [0, 0, 0],
      { seg: 14 },
    );
    s.cyl(r * 1.01, r * 1.01, h * 0.16, str(look, 'label', P.indigo), [0, h * 0.24, 0], { seg: 14, shade: 0 });
  } else {
    s.lathe(
      [
        [r * 0.92, 0],
        [r, h * 0.04],
        [r, h * 0.56],
        [r * 0.38, h * 0.76],
        [r * 0.36, h * 0.95],
      ],
      colour,
      [0, 0, 0],
      { seg: 12 },
    );
    s.cyl(r * 0.42, r * 0.42, h * 0.06, str(look, 'cap', P.yellow), [0, h * 0.94, 0], { seg: 8 });
    s.cyl(r * 1.02, r * 1.02, h * 0.24, str(look, 'label', P.paper), [0, h * 0.2, 0], { seg: 12, shade: 0 });
  }
  return solid(s);
};

const sack: Builder = ([w, h, d], look) =>
  solid(
    shape()
      .box([w, h * 0.9, d], str(look, 'color', P.cream), [0, 0, 0], { round: Math.min(w, d) * 0.3 })
      .box([w * 0.84, h * 0.1, d * 0.5], str(look, 'color', P.cream), [0, h * 0.88, 0], { round: 0.01 })
      .box([w * 1.01, h * 0.26, d * 1.02], str(look, 'band', P.red), [0, h * 0.3, 0], {
        round: Math.min(w, d) * 0.3,
        shade: 0,
      }),
  );

const jar: Builder = ([w, h], look) => {
  const r = w / 2;
  const s = shape()
    .cyl(r, r * 0.94, h * 0.82, str(look, 'color', P.white), [0, 0, 0], { seg: 12 })
    .cyl(r * 1.04, r * 1.04, h * 0.18, str(look, 'lid', P.red), [0, h * 0.82, 0], { seg: 12 });
  if (flag(look, 'shaker'))
    for (let i = 0; i < 3; i++)
      s.ball(0.003, P.black, [Math.cos(i * 2.1) * r * 0.4, h + 0.001, Math.sin(i * 2.1) * r * 0.4], { seg: 4 });
  return solid(s);
};

export const FOOD: Record<string, Builder> = {
  bowl,
  bread,
  meat,
  fish,
  sushi,
  produce,
  block,
  icecream,
  cake,
  cookies,
  carton,
  cup,
  bottle,
  sack,
  jar,
};

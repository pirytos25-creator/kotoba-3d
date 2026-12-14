import { P } from '../kit/palette.ts';
import { shape, type Opt, type Shape } from '../kit/shape.ts';
import { isOff, isOn, solid, str, type Builder, type ModelDef, type PartDef } from './types.ts';

/**
 * Miasto: budynki, ulica, przyroda i zwierzęta drugiej dioramy.
 * Metry, początek układu w środku podstawy, przód rzeczy patrzy na +Z.
 * Budżet słabej karty: pudełka bez zaokrągleń (12 trójkątów) wszędzie tam, gdzie krawędzi nie widać.
 */

type V3 = [number, number, number];
type Motion = NonNullable<PartDef['pose']>;

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
/** Ciemne wnętrze widziane przez szybę. */
const INSIDE = '#2f3f52';
const EYE = '#2a2224';

/** Rozrzut bez losowości: ten sam kształt przy każdym uruchomieniu. */
const scatter = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Ten sam kolor ciemniej (k < 1) albo jaśniej (k > 1). */
const tone = (hex: string, k: number): string => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = Number.parseInt(hex.slice(1), 16);
  const c = (shift: number) => Math.min(255, Math.round(((n >> shift) & 255) * k));
  return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`;
};

/** Obrót, po którym oś Y bryły odchyla się od pionu o `tilt` w stronę kąta `a` (w płaszczyźnie XZ, od osi X). */
const lean = (a: number, tilt: number): V3 => {
  const x = Math.cos(a) * Math.sin(tilt);
  const z = Math.sin(a) * Math.sin(tilt);
  return [Math.atan2(z, Math.cos(tilt)), 0, -Math.asin(x)];
};

/** Łagodne kołysanie wokół osi obrotu części. */
const sway =
  (rate: number, amount: number, phase = 0): Motion =>
  (_v, pose, time) => {
    pose.rot.z = Math.sin(time * rate + phase) * amount;
    pose.rot.x = Math.cos(time * rate * 0.77 + phase) * amount * 0.7;
  };

const shifted = (s: Shape, z: number): Shape => shape().merge(s, [0, 0, z]);

// ───────────── ściany, okna, dachy ─────────────

type Face = 'front' | 'back' | 'left' | 'right';
const FACES: readonly Face[] = ['front', 'back', 'left', 'right'];

const span = (face: Face, bw: number, bd: number): { len: number; out: number } =>
  face === 'front' || face === 'back' ? { len: bw, out: bd / 2 } : { len: bd, out: bw / 2 };

/**
 * Płyta na ścianie budynku. `out` to odległość ściany od środka, `along` biegnie wzdłuż ściany
 * (w prawo dla patrzącego z zewnątrz), `y` to dolna krawędź, `t` grubość na zewnątrz.
 */
function plate(
  s: Shape,
  face: Face,
  out: number,
  along: number,
  y: number,
  w: number,
  h: number,
  t: number,
  hex: string,
  opt: Opt = {},
): Shape {
  const o: Opt = { round: 0, ...opt };
  if (face === 'front') return s.box([w, h, t], hex, [along, y, out + t / 2], o);
  if (face === 'back') return s.box([w, h, t], hex, [-along, y, -out - t / 2], o);
  if (face === 'right') return s.box([t, h, w], hex, [out + t / 2, y, -along], o);
  return s.box([t, h, w], hex, [-out - t / 2, y, along], o);
}

/** Pas szyby na ciemnym tle: najtańsze okno (wieżowiec, szkoła, pociąg). */
function glazing(s: Shape, face: Face, out: number, along: number, y: number, w: number, h: number): void {
  plate(s, face, out, along, y, w, h, 0.01, INSIDE, { shade: 0 });
  plate(s, face, out + 0.012, along, y, w, h, 0.004, P.glass, { layer: 'glass' });
}

/** Okno: szyba, rama i pionowe szprosy. */
function windowOn(
  s: Shape,
  face: Face,
  out: number,
  along: number,
  y: number,
  w: number,
  h: number,
  frame: string,
  bars = 1,
): void {
  const f = 0.05;
  glazing(s, face, out, along, y, w, h);
  plate(s, face, out, along, y - f, w + 2 * f, f, 0.035, frame);
  plate(s, face, out, along, y + h, w + 2 * f, f, 0.035, frame);
  plate(s, face, out, along - w / 2 - f / 2, y, f, h, 0.035, frame);
  plate(s, face, out, along + w / 2 + f / 2, y, f, h, 0.035, frame);
  for (let i = 1; i <= bars; i++) plate(s, face, out, along - w / 2 + (w * i) / (bars + 1), y, 0.03, h, 0.028, frame);
}

/** Drzwi przesuwne z papierem i kratką: dwa skrzydła w ciemnej futrynie. */
function slidingDoor(s: Shape, face: Face, out: number, y: number, w: number, h: number): void {
  plate(s, face, out, 0, y, w, h, 0.035, P.woodDark);
  const leaf = (w - 0.12) / 2;
  for (const side of [-1, 1]) {
    const x = side * (leaf / 2 + 0.01);
    plate(s, face, out + 0.035, x, y + 0.04, leaf, h - 0.1, 0.012, P.woodLight);
    plate(s, face, out + 0.047, x, y + h * 0.3, leaf - 0.1, h * 0.58, 0.005, P.washi, { shade: 0 });
    for (const k of [-1, 0, 1])
      plate(s, face, out + 0.047, x + (k * (leaf - 0.1)) / 4, y + h * 0.3, 0.014, h * 0.58, 0.01, P.woodMid);
    plate(s, face, out + 0.047, x, y + h * 0.58, leaf - 0.1, 0.014, 0.01, P.woodMid);
  }
}

/**
 * Dach dwuspadowy kryty dachówką, kalenica wzdłuż X, nad ścianami w × d. `y` to wysokość okapu przy
 * ścianie, `rise` wysokość kalenicy nad nim, `over` wysunięcie okapu.
 */
function gable(s: Shape, w: number, d: number, y: number, rise: number, tile: string, wall: string, over = 0.25): void {
  const run = d / 2;
  const pitch = Math.atan2(rise, run);
  const slope = Math.hypot(rise, run) + over;
  const t = 0.07;
  const len = w + 2 * over;
  // Szczyt: trójkątna ściana pod połaciami (graniastosłup z walca o trzech bokach).
  s.cyl(1, 1, w - 0.04, wall, [-w / 2 + 0.02, y + rise / 3, 0], {
    seg: 3,
    rot: [-HALF, 0, -HALF],
    scale: [run / 0.866, 1, rise / 1.5],
    shade: 0,
  });
  const rows = Math.max(3, Math.round(len / 0.42));
  for (const side of [1, -1]) {
    const cy = y + rise - (Math.sin(pitch) * slope) / 2;
    const cz = (side * Math.cos(pitch) * slope) / 2;
    s.box([len, t, slope], tile, [0, cy, cz], { rot: [side * pitch, 0, 0], round: 0.025 });
    // Rzędy dachówek: listwy od kalenicy do okapu.
    for (let i = 0; i < rows; i++)
      s.box(
        [0.07, 0.03, slope - 0.06],
        tone(tile, 0.8),
        [-len / 2 + (len * (i + 0.5)) / rows, cy + Math.cos(pitch) * t, cz + side * Math.sin(pitch) * t],
        { rot: [side * pitch, 0, 0], round: 0 },
      );
  }
  s.cyl(0.085, 0.085, len + 0.04, tone(tile, 0.78), [-len / 2 - 0.02, y + rise + 0.07, 0], {
    rot: [0, 0, -HALF],
    seg: 6,
    shade: 0,
  });
}

/** Tynk w drewnianej ramie na kamiennej podmurówce: wspólna bryła domu, restauracji i stacji. */
function timberBox(bw: number, bd: number, eave: number, boards: string, boardsTo: number): Shape {
  const s = shape()
    .box([bw + 0.12, 0.16, bd + 0.12], P.stone, [0, 0, 0], { round: 0 })
    .box([bw, eave - 0.14, bd], P.plaster, [0, 0.14, 0], { round: 0.03 });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.box([0.12, eave - 0.14, 0.12], P.woodDark, [x * (bw / 2 - 0.04), 0.14, z * (bd / 2 - 0.04)], { round: 0 });
  for (const face of FACES) {
    const { len, out } = span(face, bw, bd);
    plate(s, face, out, 0, 0.14, len - 0.16, boardsTo - 0.14, 0.02, boards);
    plate(s, face, out, 0, eave - 0.14, len - 0.16, 0.12, 0.03, P.woodDark);
  }
  return s;
}

// ───────────── budynki ─────────────

const house: Builder = ([w, h, d]) => {
  const bw = w - 0.5;
  const bd = d - 1.05;
  const eave = h * 0.58;
  const rise = h - eave - 0.16;
  const front = bd / 2;
  const s = timberBox(bw, bd, eave, P.woodMid, 0.64);
  windowOn(s, 'front', front, -bw * 0.3, 0.86, 0.86, 0.72, P.woodDark, 2);
  windowOn(s, 'front', front, bw * 0.3, 0.86, 0.86, 0.72, P.woodDark, 2);
  windowOn(s, 'left', bw / 2, 0, 0.86, 1, 0.72, P.woodDark, 2);
  windowOn(s, 'right', bw / 2, 0, 0.86, 1, 0.72, P.woodDark, 2);
  windowOn(s, 'back', front, -bw * 0.24, 0.86, 0.86, 0.72, P.woodDark, 1);
  windowOn(s, 'back', front, bw * 0.24, 0.86, 0.86, 0.72, P.woodDark, 1);
  slidingDoor(s, 'front', front, 0.16, 1.16, 1.62);
  gable(s, bw, bd, eave, rise, P.kawara, P.plaster, 0.28);

  // Ganek: daszek szczytem do ulicy, dwa słupy i kamienny stopień.
  const ridge = eave - 0.14;
  const half = 0.82;
  const drop = 0.3;
  const pitch = Math.atan2(drop, half);
  const slope = Math.hypot(drop, half) + 0.08;
  const depth = 0.8;
  for (const side of [-1, 1]) {
    const cx = (side * Math.cos(pitch) * slope) / 2;
    const cy = ridge - (Math.sin(pitch) * slope) / 2;
    s.box([slope, 0.05, depth], P.kawara, [cx, cy, front + depth / 2], { rot: [0, 0, -side * pitch], round: 0.02 });
    s.box([0.09, ridge - drop - 0.02, 0.09], P.woodDark, [side * (half - 0.12), 0, front + depth - 0.14], {
      round: 0,
    });
  }
  s.cyl(1, 1, 0.05, P.plaster, [0, ridge - drop + drop / 3, front + depth - 0.1], {
    seg: 3,
    rot: [-HALF, 0, Math.PI],
    scale: [(half - 0.06) / 0.866, 1, drop / 1.5],
    shade: 0,
  })
    .cyl(0.06, 0.06, depth + 0.04, tone(P.kawara, 0.78), [0, ridge + 0.05, front], {
      rot: [HALF, 0, 0],
      seg: 6,
      shade: 0,
    })
    .box([half * 2 - 0.2, 0.08, 0.08], P.woodDark, [0, ridge - drop - 0.06, front + depth - 0.14], { round: 0 })
    .box([1.5, 0.1, 0.62], P.floorStone, [0, 0, front + 0.33], { round: 0 });
  return solid(shifted(s, -0.27));
};

const shop: Builder = ([w, h, d]) => {
  const bw = w - 0.2;
  const bd = d - 1;
  const top = h - 0.3;
  const front = bd / 2;
  const back = -0.36;
  const s = shape()
    .box([bw + 0.08, 0.12, bd + 0.08], P.stone, [0, 0, 0], { round: 0 })
    .box([bw, top - 0.1, bd], '#f1dfc0', [0, 0.1, 0], { round: 0.04 })
    .box([bw + 0.1, 0.14, bd + 0.1], P.wallEdge, [0, top - 0.02, 0], { round: 0.03 })
    .box([0.7, 0.24, 0.5], P.steel, [bw * 0.2, top + 0.1, -bd * 0.12], { round: 0 })
    .box([0.6, 0.02, 0.4], P.steelDark, [bw * 0.2, top + 0.34, -bd * 0.12], { round: 0 });

  // Witryna: drzwi pośrodku, po bokach okna wystawowe na kolorowym cokole.
  windowOn(s, 'front', front, 0, 0.14, 0.8, 1.55, P.woodDark, 1);
  for (const side of [-1, 1]) {
    windowOn(s, 'front', front, side * bw * 0.31, 0.62, 0.95, 1.02, P.white, 0);
    plate(s, 'front', front, side * bw * 0.31, 0.12, 1.05, 0.42, 0.03, '#5f8f7a');
  }
  windowOn(s, 'left', bw / 2, 0, 1.4, 0.8, 0.55, P.white, 1);
  windowOn(s, 'right', bw / 2, 0, 1.4, 0.8, 0.55, P.white, 1);
  windowOn(s, 'back', front, -bw * 0.22, 1.2, 0.8, 0.6, P.white, 1);
  plate(s, 'back', front, bw * 0.22, 0.12, 0.72, 1.5, 0.03, P.steelDark);

  // Markiza w pasy z falbaną.
  const stripes = 8;
  const sw = (bw - 0.08) / stripes;
  const reach = 0.8;
  const fall = 0.28;
  const pitch = Math.atan2(fall, reach);
  const slope = Math.hypot(fall, reach);
  for (let i = 0; i < stripes; i++) {
    const x = -(bw - 0.08) / 2 + sw * (i + 0.5);
    const hex = i % 2 ? P.white : P.red;
    s.box([sw, 0.03, slope], hex, [x, 2.02 - fall / 2, front + reach / 2], { rot: [pitch, 0, 0], round: 0 });
    s.box([sw, 0.13, 0.02], hex, [x, 2.02 - fall - 0.11, front + reach], { round: 0, shade: 0 });
  }

  // Szyld bez napisu: kolorowe pasy i czerwone koło.
  plate(s, 'front', front, 0, 2.2, bw - 0.4, 0.54, 0.06, P.indigo);
  plate(s, 'front', front + 0.06, 0.28, 2.28, bw - 1.5, 0.07, 0.012, P.yellow, { shade: 0 });
  plate(s, 'front', front + 0.06, 0.28, 2.4, bw - 1.5, 0.14, 0.012, P.white, { shade: 0 });
  plate(s, 'front', front + 0.06, 0.28, 2.59, bw - 1.5, 0.07, 0.012, P.orange, { shade: 0 });
  s.cyl(0.18, 0.18, 0.02, P.red, [-(bw / 2 - 0.62), 2.47, front + 0.06], { rot: [HALF, 0, 0], seg: 10, shade: 0 });

  // Skrzynki z owocami przed lewym oknem.
  const goods = [P.orange, P.red, P.moss, P.yellow, P.orange, P.red];
  for (let i = 0; i < 2; i++) {
    const x = -bw * 0.31 + (i - 0.5) * 0.5;
    s.box([0.44, 0.24, 0.32], P.woodLight, [x, 0, front + 0.36], { round: 0 });
    for (let k = 0; k < 3; k++)
      s.cyl(0.035, 0.075, 0.07, goods[i * 3 + k]!, [x + (k - 1) * 0.13, 0.24, front + 0.36 + (k % 2 ? 0.05 : -0.04)], {
        seg: 6,
        shade: 0,
      });
  }

  // Chorągiew nobori: żółte płótno z czerwonym pasem, kołysane wiatrem wokół drzewca.
  const pole: V3 = [bw / 2 - 0.2, 0, front + 0.62 + back];
  const banner = shape()
    .box([0.3, 1.15, 0.012], P.yellow, [0.17, 0.52, 0], { round: 0, shade: 0 })
    .box([0.3, 0.16, 0.016], P.red, [0.17, 1.3, 0], { round: 0, shade: 0 })
    .box([0.3, 0.07, 0.016], P.red, [0.17, 0.62, 0], { round: 0, shade: 0 })
    .box([0.34, 0.02, 0.02], P.woodDark, [0.16, 1.67, 0], { round: 0 });
  const body = shifted(s, back)
    .box([0.03, 1.74, 0.03], P.woodDark, pole, { round: 0 })
    .cyl(0.09, 0.11, 0.06, P.stone, pole, { seg: 6 });
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'banner',
        shape: shape().merge(banner, pole),
        pivot: pole,
        pose: (_v, pose, time) => void (pose.rot.y = Math.sin(time * 0.9) * 0.22 + Math.sin(time * 2.3) * 0.06),
      },
    ],
  };
};

const restaurant: Builder = ([w, h, d]) => {
  const bw = w - 0.4;
  const bd = d - 1.1;
  const eave = h * 0.62;
  const rise = h - eave - 0.17;
  const front = bd / 2;
  const back = -0.28;
  const tile = '#34383d';
  const s = timberBox(bw, bd, eave, '#5b3b29', eave * 0.62);
  slidingDoor(s, 'front', front, 0.16, 1.16, 1.52);
  // Okna z drewnianą kratą, za nią ciepły papier.
  for (const side of [-1, 1]) {
    const x = side * (bw / 2 - 0.4);
    plate(s, 'front', front, x, 0.78, 0.52, 0.66, 0.035, '#f6dfa6', { shade: 0 });
    plate(s, 'front', front, x, 0.73, 0.6, 0.05, 0.05, P.woodDark);
    plate(s, 'front', front, x, 1.44, 0.6, 0.05, 0.05, P.woodDark);
    for (let i = 0; i < 6; i++)
      plate(s, 'front', front + 0.035, x - 0.25 + i * 0.1, 0.78, 0.024, 0.66, 0.02, P.woodDark);
  }
  windowOn(s, 'left', bw / 2, 0, 1.2, 0.8, 0.45, P.woodDark, 2);
  windowOn(s, 'right', bw / 2, 0, 1.2, 0.8, 0.45, P.woodDark, 2);
  plate(s, 'back', front, bw * 0.2, 0.16, 0.7, 1.45, 0.03, P.woodMid);
  windowOn(s, 'back', front, -bw * 0.2, 1.2, 0.7, 0.45, P.woodDark, 1);
  gable(s, bw, bd, eave, rise, tile, P.plaster, 0.3);
  // Komin z daszkiem nad kuchnią.
  s.cyl(0.07, 0.07, 0.5, P.steelDark, [bw * 0.28, eave + rise * 0.4, -bd * 0.22], { seg: 6 }).cone(
    0.12,
    0.07,
    P.iron,
    [bw * 0.28, eave + rise * 0.4 + 0.5, -bd * 0.22],
    { seg: 6 },
  );
  // Tablica z kartą dań: dwie deski oparte o siebie, na przedniej kolorowe pasy zamiast pisma.
  const bx = -bw / 2 + 0.36;
  const bz = front + 0.72;
  const tilt = 0.25;
  s.box([0.42, 0.62, 0.02], P.woodLight, [bx, 0, bz + 0.15], { rot: [-tilt, 0, 0], round: 0 }).box(
    [0.42, 0.62, 0.02],
    P.woodMid,
    [bx, 0, bz - 0.15],
    { rot: [tilt, 0, 0], round: 0 },
  );
  [P.madder, P.iron, P.iron, P.moss].forEach((hex, i) => {
    const up = 0.48 - i * 0.11;
    s.box(
      [i ? 0.3 : 0.34, i ? 0.035 : 0.06, 0.006],
      hex,
      [bx, Math.cos(tilt) * up + Math.sin(tilt) * 0.012, bz + 0.15 - Math.sin(tilt) * up + Math.cos(tilt) * 0.012],
      { rot: [-tilt, 0, 0], round: 0, shade: 0 },
    );
  });

  // Noren: cztery płaty płótna na drążku nad wejściem.
  const rodY = 1.7;
  const rodZ = front + 0.13;
  const noren = shape().cyl(0.016, 0.016, 1.36, P.woodPale, [-0.68, rodY, rodZ], {
    rot: [0, 0, -HALF],
    seg: 5,
    shade: 0,
  });
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.31;
    noren.box([0.29, 0.5, 0.012], P.indigo, [x, rodY - 0.5, rodZ], { round: 0, shade: 0.25 });
    noren.box([0.29, 0.045, 0.016], P.white, [x, rodY - 0.4, rodZ], { round: 0, shade: 0 });
  }
  // Czerwony lampion pod okapem: świeci zawsze, lekko się kołysze.
  const hang: V3 = [bw / 2 - 0.34, eave - 0.2, front + 0.3];
  const lantern = shape()
    .box([0.01, 0.16, 0.01], P.iron, [hang[0], hang[1] - 0.16, hang[2]], { round: 0 })
    .cyl(0.075, 0.075, 0.035, P.black, [hang[0], hang[1] - 0.19, hang[2]], { seg: 8 })
    .ball(0.15, '#e2452f', [hang[0], hang[1] - 0.36, hang[2]], { seg: 8, scale: [1, 1.22, 1], layer: 'glow' })
    .cyl(0.075, 0.075, 0.035, P.black, [hang[0], hang[1] - 0.565, hang[2]], { seg: 8 });
  return {
    parts: [
      { name: 'body', shape: shifted(s, back) },
      {
        name: 'noren',
        shape: shifted(noren, back),
        pivot: [0, rodY, rodZ + back],
        pose: (_v, pose, time) => void (pose.rot.x = Math.sin(time * 1.1) * 0.05 + Math.sin(time * 0.37) * 0.03),
      },
      {
        name: 'lantern',
        shape: shifted(lantern, back),
        pivot: [hang[0], hang[1], hang[2] + back],
        pose: (_v, pose, time) => void (pose.rot.z = Math.sin(time * 0.9) * 0.06),
        tint: (_v, time, out) => void out.setScalar(0.92 + Math.sin(time * 2.1) * 0.05 + Math.sin(time * 7.3) * 0.03),
      },
    ],
  };
};

const tower: Builder = ([w, h, d]) => {
  const bw = w - 0.16;
  const bd = d - 0.34;
  const base = 1;
  const top = h - 0.45;
  const floors = 6;
  const fh = (top - base) / floors;
  const front = bd / 2;
  const s = shape()
    .box([bw + 0.1, base, bd + 0.1], '#b9b2a4', [0, 0, 0], { round: 0.03 })
    .box([bw, top - base, bd], P.wallCool, [0, base, 0], { round: 0.04 })
    .box([bw + 0.08, 0.14, bd + 0.08], P.steelDark, [0, top - 0.02, 0], { round: 0 })
    .box([0.9, 0.28, 0.7], P.steel, [-bw * 0.16, top + 0.12, -bd * 0.1], { round: 0 })
    .cyl(0.24, 0.24, 0.3, '#d9d6cc', [bw * 0.24, top + 0.12, bd * 0.14], { seg: 8 });
  // Rzędy okien: pas szyby na każdym piętrze i pionowe żebra dzielące go na okna.
  for (const face of FACES) {
    const { len, out } = span(face, bw, bd);
    for (let f = 0; f < floors; f++) glazing(s, face, out, 0, base + f * fh + fh * 0.3, len - 0.26, fh * 0.48);
    for (let k = 0; k <= 4; k++)
      plate(
        s,
        face,
        out,
        -(len - 0.26) / 2 + ((len - 0.26) * k) / 4,
        base + 0.04,
        0.07,
        top - base - 0.1,
        0.045,
        '#c5cfcd',
      );
  }
  // Parter: przeszklone wejście pod daszkiem.
  windowOn(s, 'front', front + 0.05, 0, 0.12, 1.2, 0.72, P.steelDark, 3);
  plate(s, 'left', bw / 2 + 0.05, 0, 0.4, 1.2, 0.4, 0.012, INSIDE, { shade: 0 });
  plate(s, 'right', bw / 2 + 0.05, 0, 0.4, 1.2, 0.4, 0.012, INSIDE, { shade: 0 });
  s.box([1.6, 0.06, 0.36], P.steelDark, [0, 0.92, front + 0.2], { round: 0 });
  return solid(shifted(s, -0.1));
};

const school: Builder = ([w, h, d]) => {
  const bw = w - 0.2;
  const bd = d - 0.95;
  const top = h * 0.8;
  const front = bd / 2;
  const bay = 1.6;
  const bf = front + 0.3;
  const trim = '#c9b79a';
  const s = shape()
    .box([bw + 0.1, 0.14, bd + 0.1], P.stone, [0, 0, 0], { round: 0 })
    .box([bw, top - 0.1, bd], P.cream, [0, 0.1, 0], { round: 0.04 })
    .box([bw + 0.1, 0.14, bd + 0.1], trim, [0, top - 0.02, 0], { round: 0 })
    .box([bay, h - 0.22, 0.9], '#e9d9b8', [0, 0.1, bf - 0.45], { round: 0.04 })
    .box([bay + 0.1, 0.12, 1], trim, [0, h - 0.14, bf - 0.45], { round: 0 });
  for (const face of FACES) {
    const { len, out } = span(face, bw, bd);
    plate(s, face, out, 0, top * 0.5 - 0.02, len - 0.1, 0.1, 0.02, trim);
  }
  const rows = [0.6, top * 0.5 + 0.38];
  const wing = (bw / 2 + bay / 2) / 2;
  for (const y of rows) {
    windowOn(s, 'front', front, -wing, y, bw / 2 - bay / 2 - 0.5, 0.8, P.white, 3);
    windowOn(s, 'front', front, wing, y, bw / 2 - bay / 2 - 0.5, 0.8, P.white, 3);
    windowOn(s, 'back', front, 0, y, bw - 0.8, 0.8, P.white, 7);
    windowOn(s, 'left', bw / 2, 0, y, bd - 1, 0.8, P.white, 2);
    windowOn(s, 'right', bw / 2, 0, y, bd - 1, 0.8, P.white, 2);
  }
  // Wejście pod daszkiem, nad nim okno i zegar.
  windowOn(s, 'front', bf, 0, 0.16, 1, 1.42, P.woodDark, 1);
  windowOn(s, 'front', bf, 0, top * 0.5 + 0.3, 0.9, 0.72, P.white, 1);
  s.box([bay + 0.3, 0.08, 0.62], trim, [0, 1.72, bf + 0.3], { round: 0 })
    .box([0.08, 1.72, 0.08], P.white, [-bay / 2, 0, bf + 0.52], { round: 0 })
    .box([0.08, 1.72, 0.08], P.white, [bay / 2, 0, bf + 0.52], { round: 0 })
    .box([bay + 0.2, 0.07, 0.66], P.floorStone, [0, 0, bf + 0.33], { round: 0 });
  // Zegar: godzina 10:40, jak w chwili otwarcia sceny.
  const cy = top + (h - 0.14 - top) * 0.46;
  const cr = Math.min(0.4, (h - 0.14 - top) * 0.44);
  const hour = ((10 + 40 / 60) / 12) * TAU;
  const minute = (40 / 60) * TAU;
  s.cyl(cr * 1.14, cr * 1.14, 0.04, P.woodDark, [0, cy, bf], { rot: [HALF, 0, 0], seg: 14, shade: 0 })
    .cyl(cr, cr, 0.055, P.white, [0, cy, bf], { rot: [HALF, 0, 0], seg: 14, shade: 0 })
    .box([cr * 0.11, cr * 0.56, 0.01], P.iron, [0, cy, bf + 0.062], { rot: [0, 0, -hour], round: 0, shade: 0 })
    .box([cr * 0.08, cr * 0.84, 0.01], P.iron, [0, cy, bf + 0.068], { rot: [0, 0, -minute], round: 0, shade: 0 })
    .cyl(cr * 0.09, cr * 0.09, 0.022, P.madder, [0, cy, bf + 0.055], { rot: [HALF, 0, 0], seg: 6, shade: 0 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    s.box(
      [cr * 0.07, cr * 0.16, 0.008],
      P.iron,
      [Math.sin(a) * cr * 0.86, cy + Math.cos(a) * cr * 0.86 - cr * 0.08, bf + 0.058],
      {
        round: 0,
        shade: 0,
      },
    );
  }
  return solid(shifted(s, -0.2));
};

const station: Builder = ([w, h, d]) => {
  const bw = w - 0.5;
  const bd = d - 0.9;
  const eave = h * 0.64;
  const rise = Math.min(h - eave - 0.17, bd * 0.46);
  const front = bd / 2;
  const tile = '#4f7068';
  const s = timberBox(bw, bd, eave, P.woodMid, 0.7);
  // Wejście: ciemny otwór i trzy bramki biletowe.
  for (const face of ['front', 'back'] as const) {
    plate(s, face, front, 0, 0.16, 1.4, 1.6, 0.03, '#2b2622', { shade: 0 });
    plate(s, face, front, 0, 1.76, 1.52, 0.08, 0.05, P.woodDark);
    plate(s, face, front, -0.73, 0.16, 0.07, 1.6, 0.05, P.woodDark);
    plate(s, face, front, 0.73, 0.16, 0.07, 1.6, 0.05, P.woodDark);
  }
  for (const x of [-0.42, 0, 0.42]) {
    s.box([0.14, 0.55, 0.36], P.steel, [x, 0.14, front - 0.04], { round: 0 });
    s.box([0.1, 0.02, 0.1], x ? '#5fbf7a' : P.red, [x, 0.69, front + 0.06], { round: 0, shade: 0 });
  }
  windowOn(s, 'front', front, -bw * 0.33, 0.9, 1, 0.7, P.woodDark, 2);
  windowOn(s, 'back', front, -bw * 0.3, 0.9, 1, 0.7, P.woodDark, 2);
  windowOn(s, 'back', front, bw * 0.3, 0.9, 1, 0.7, P.woodDark, 2);
  windowOn(s, 'left', bw / 2, 0, 0.9, bd - 0.7, 0.7, P.woodDark, 1);
  windowOn(s, 'right', bw / 2, 0, 0.9, bd - 0.7, 0.7, P.woodDark, 1);
  gable(s, bw, bd, eave, rise, tile, P.plaster, 0.25);

  // Zadaszenie wejścia na dwóch słupach, na nim tablica z nazwą stacji (pasy zamiast pisma).
  const reach = 0.7;
  const cw = 2.5;
  const cy = eave - 0.34;
  s.box([cw, 0.07, reach + 0.04], tile, [0, cy, front + reach / 2], { rot: [0.13, 0, 0], round: 0.02 })
    .box([0.09, cy - 0.06, 0.09], P.woodDark, [-cw / 2 + 0.14, 0, front + reach - 0.1], { round: 0 })
    .box([0.09, cy - 0.06, 0.09], P.woodDark, [cw / 2 - 0.14, 0, front + reach - 0.1], { round: 0 })
    .box([cw - 0.1, 0.08, 0.08], P.woodDark, [0, cy - 0.12, front + reach - 0.1], { round: 0 })
    .box([1.5, 0.34, 0.05], P.white, [0, cy + 0.02, front + reach - 0.06], { round: 0, shade: 0 })
    .box([1.5, 0.07, 0.056], '#3f8f6a', [0, cy + 0.05, front + reach - 0.06], { round: 0, shade: 0 })
    .box([0.8, 0.09, 0.056], P.indigo, [0, cy + 0.19, front + reach - 0.06], { round: 0, shade: 0 });

  // Automat z napojami po prawej, ławka po lewej.
  const vx = bw * 0.33;
  s.box([0.62, 1.3, 0.4], P.blue, [vx, 0.02, front + 0.22], { round: 0.03 })
    .box([0.5, 0.52, 0.012], '#eaf6ff', [vx, 0.68, front + 0.42], { round: 0, layer: 'glow' })
    .box([0.5, 0.2, 0.012], P.white, [vx, 0.4, front + 0.42], { round: 0, shade: 0 })
    .box([0.3, 0.1, 0.014], P.iron, [vx, 0.16, front + 0.42], { round: 0, shade: 0 });
  [P.red, P.orange, '#5fbf7a', P.yellow, P.red].forEach((hex, i) =>
    s.box([0.06, 0.1, 0.02], hex, [vx - 0.2 + i * 0.1, 0.76 + (i % 2) * 0.2, front + 0.425], { round: 0, shade: 0 }),
  );
  const benchX = -bw * 0.33;
  s.box([1, 0.05, 0.3], P.woodLight, [benchX, 0.36, front + 0.24], { round: 0 })
    .box([0.05, 0.36, 0.26], P.iron, [benchX - 0.4, 0, front + 0.24], { round: 0 })
    .box([0.05, 0.36, 0.26], P.iron, [benchX + 0.4, 0, front + 0.24], { round: 0 });
  return solid(shifted(s, -0.3));
};

// ───────────── stacja i ulica ─────────────

const stairs: Builder = ([w, h, d]) => {
  const steps = 3;
  const riser = h / steps;
  const tread = Math.min(0.36, d / (steps + 1));
  const s = shape();
  for (let i = 0; i < steps; i++) {
    const near = d / 2 - i * tread;
    const far = i === steps - 1 ? -d / 2 : near - tread;
    s.box([w, riser * (i + 1), near - far], P.floorStone, [0, 0, (near + far) / 2], { round: 0, shade: 0.12 });
    s.box([w - 0.06, 0.006, 0.05], P.yellow, [0, riser * (i + 1), near - 0.04], { round: 0, shade: 0 });
  }
  return solid(s);
};

const platform: Builder = ([w, h, d]) => {
  const s = shape()
    .box([w, h - 0.06, d - 0.08], '#a39f95', [0, 0, 0], { round: 0, shade: 0.25 })
    .box([w, 0.06, d], '#cbc7bc', [0, h - 0.06, 0], { round: 0, shade: 0 })
    .box([w, 0.004, 0.07], P.white, [0, h - 0.001, d / 2 - 0.07], { round: 0, shade: 0 })
    .box([w, 0.005, 0.2], P.yellow, [0, h - 0.001, d / 2 - 0.3], { round: 0, shade: 0 });
  const joints = Math.max(2, Math.round(w / 1.2));
  for (let i = 1; i < joints; i++)
    s.box([0.012, 0.003, d - 0.46], '#aaa69b', [-w / 2 + (w * i) / joints, h - 0.001, -0.2], { round: 0, shade: 0 });
  return solid(s);
};

/** Jeden wagon: kabina maszynisty patrzy na +Z. `lead` = przód składu (białe światła), inaczej tył (czerwone). */
function trainCar(w: number, h: number, len: number, lead: boolean): Shape {
  const bw = w - 0.1;
  const side = bw / 2;
  const floor = 0.46;
  const top = h - 0.26;
  const line = '#5f9a5a';
  const s = shape()
    .box([bw, top - floor, len], '#e6e7e2', [0, floor, 0], { round: 0.07 })
    .box([bw - 0.16, 0.14, len - 0.12], '#9aa3a8', [0, top - 0.03, 0], { round: 0.05 })
    .box([0.7, 0.1, 1], '#b9c0c4', [0, top + 0.1, -len * 0.2], { round: 0 })
    .box([bw - 0.3, 0.28, len - 0.4], P.iron, [0, 0.2, 0], { round: 0 });
  for (const sgn of [-1, 1]) {
    const x = sgn * side;
    // Pas okien na całą długość, na nim słupki i drzwi.
    s.box([0.01, 0.46, len - 0.7], INSIDE, [x + sgn * 0.003, 1, 0], { round: 0, shade: 0 })
      .box([0.004, 0.46, len - 0.7], P.glass, [x + sgn * 0.012, 1, 0], { round: 0, layer: 'glass' })
      .box([0.012, 0.16, len - 0.08], line, [x + sgn * 0.004, floor + 0.28, 0], { round: 0, shade: 0 })
      .box([0.012, 0.05, len - 0.08], line, [x + sgn * 0.004, top - 0.14, 0], { round: 0, shade: 0 });
    for (const k of [-0.42, -0.08, 0.08, 0.42])
      s.box([0.024, 0.48, 0.12], '#e6e7e2', [x + sgn * 0.008, 0.99, k * len], { round: 0, shade: 0 });
    for (const k of [-0.25, 0.25]) {
      s.box([0.024, 1.14, 0.56], '#d6d9d4', [x + sgn * 0.008, floor + 0.02, k * len], { round: 0 })
        .box([0.008, 0.42, 0.4], INSIDE, [x + sgn * 0.022, 1.02, k * len], { round: 0, shade: 0 })
        .box([0.004, 0.42, 0.4], P.glass, [x + sgn * 0.03, 1.02, k * len], { round: 0, layer: 'glass' })
        .box([0.012, 1.12, 0.014], P.steelDark, [x + sgn * 0.02, floor + 0.03, k * len], { round: 0, shade: 0 });
    }
  }
  // Czoło: szyba, pas w kolorze linii, światła i świecąca tablica kierunkowa bez napisu.
  const nose = len / 2;
  const lamp = lead ? '#fff3c4' : '#ff4a3a';
  s.box([bw - 0.3, 0.52, 0.01], INSIDE, [0, 0.98, nose + 0.003], { round: 0, shade: 0 })
    .box([bw - 0.3, 0.52, 0.004], P.glass, [0, 0.98, nose + 0.012], { round: 0, layer: 'glass' })
    .box([0.04, 0.52, 0.02], '#e6e7e2', [0, 0.98, nose + 0.006], { round: 0, shade: 0 })
    .box([bw - 0.12, 0.3, 0.012], line, [0, floor + 0.1, nose + 0.004], { round: 0, shade: 0 })
    .box([0.16, 0.07, 0.02], lamp, [-side + 0.26, floor + 0.2, nose + 0.012], { round: 0, layer: 'glow' })
    .box([0.16, 0.07, 0.02], lamp, [side - 0.26, floor + 0.2, nose + 0.012], { round: 0, layer: 'glow' })
    .box([0.5, 0.08, 0.012], '#ffb347', [0, 1.56, nose + 0.006], { round: 0, layer: 'glow' });
  // Wózki: rama i dwie osie z kołami.
  for (const z of [-len * 0.31, len * 0.31]) {
    s.box([bw - 0.2, 0.16, 0.95], '#232326', [0, 0.14, z], { round: 0 });
    for (const dz of [-0.3, 0.3])
      s.cyl(0.2, 0.2, bw - 0.1, '#3a3d42', [-(bw - 0.1) / 2, 0.2, z + dz], { rot: [0, 0, -HALF], seg: 8, shade: 0 });
  }
  if (lead) {
    // Pantograf.
    const py = top + 0.1;
    const pz = len * 0.16;
    s.box([0.5, 0.04, 0.44], P.steelDark, [0, py, pz], { round: 0 })
      .box([0.03, 0.3, 0.03], P.iron, [0, py + 0.03, pz - 0.14], { rot: [0.75, 0, 0], round: 0 })
      .box([0.03, 0.3, 0.03], P.iron, [0, py + 0.03, pz + 0.14], { rot: [-0.75, 0, 0], round: 0 })
      .box([0.86, 0.022, 0.05], P.iron, [0, py + 0.24, pz], { round: 0 });
  }
  return s;
}

const train: Builder = ([w, h, d]) => {
  const gap = 0.14;
  const len = (d - gap) / 2;
  const offset = len / 2 + gap / 2;
  return solid(
    shape()
      .merge(trainCar(w, h, len, true), [0, 0, offset])
      .merge(trainCar(w, h, len, false), [0, 0, -offset], [0, Math.PI, 0])
      .box([w * 0.6, h * 0.62, gap + 0.06], '#2c2d31', [0, 0.48, 0], { round: 0, shade: 0 }),
  );
};

const car: Builder = ([w, h, d], look) => {
  const paint = str(look, 'paint', '#c2452f');
  const bw = w - 0.06;
  const wr = h * 0.2;
  const belt = h * 0.56;
  const cw = bw - 0.12;
  const cl = d * 0.62;
  const cz = -d * 0.06;
  const s = shape()
    .box([bw - 0.2, 0.12, d - 0.5], P.iron, [0, wr * 0.6, 0], { round: 0 })
    .box([bw, belt - wr * 0.8, d - 0.06], paint, [0, wr * 0.8, 0], { round: 0.1 })
    .box([cw, h - belt + 0.02, cl], paint, [0, belt - 0.04, cz], { round: 0.12 })
    .box([cw - 0.14, 0.03, cl - 0.2], P.white, [0, h - 0.035, cz], { round: 0, shade: 0 });
  // Szyby: przednia, tylna i po dwie boczne.
  const gy = belt + 0.06;
  const gh = h - belt - 0.2;
  for (const sgn of [-1, 1]) {
    const z = cz + (sgn * cl) / 2;
    s.box([cw - 0.2, gh, 0.01], INSIDE, [0, gy, z + sgn * 0.003], { round: 0, shade: 0 }).box(
      [cw - 0.2, gh, 0.004],
      P.glass,
      [0, gy, z + sgn * 0.012],
      { round: 0, layer: 'glass' },
    );
    for (const k of [-0.24, 0.22]) {
      const x = (sgn * cw) / 2;
      s.box([0.01, gh, cl * 0.36], INSIDE, [x + sgn * 0.003, gy, cz + k * cl], { round: 0, shade: 0 }).box(
        [0.004, gh, cl * 0.36],
        P.glass,
        [x + sgn * 0.012, gy, cz + k * cl],
        { round: 0, layer: 'glass' },
      );
    }
    // Lusterka i szczeliny drzwi.
    s.box([0.06, 0.05, 0.05], paint, [sgn * (bw / 2 + 0.012), belt + 0.02, cz + cl * 0.42], { round: 0 });
    s.box([0.008, belt - wr * 1.2, 0.012], tone(paint, 0.6), [sgn * (bw / 2 + 0.001), wr * 1.15, cz], {
      round: 0,
      shade: 0,
    });
  }
  const nose = d / 2 - 0.03;
  s.box([bw - 0.08, 0.13, 0.07], P.steelDark, [0, wr * 0.75, nose], { round: 0 })
    .box([bw - 0.08, 0.13, 0.07], P.steelDark, [0, wr * 0.75, -nose], { round: 0 })
    .box([bw * 0.42, 0.07, 0.02], P.iron, [0, belt - 0.2, nose + 0.012], { round: 0, shade: 0 })
    .box([0.26, 0.1, 0.012], P.yellow, [0, wr * 0.8 + 0.02, nose + 0.036], { round: 0, shade: 0 })
    .box([0.26, 0.1, 0.012], P.yellow, [0, wr * 0.8 + 0.02, -nose - 0.036], { round: 0, shade: 0 });
  for (const sgn of [-1, 1]) {
    s.box([0.2, 0.1, 0.02], '#fff6d8', [sgn * (bw / 2 - 0.2), belt - 0.21, nose + 0.014], { round: 0, shade: 0 });
    s.box([0.16, 0.1, 0.02], P.madder, [sgn * (bw / 2 - 0.18), belt - 0.21, -nose - 0.014], { round: 0, shade: 0 });
    // Koła.
    for (const z of [-d * 0.31, d * 0.31]) {
      const x = sgn * (bw / 2 - 0.16);
      s.cyl(wr, wr, 0.17, P.black, [x - 0.085, wr, z], { rot: [0, 0, -HALF], seg: 9, shade: 0 });
      s.cyl(wr * 0.5, wr * 0.5, 0.02, P.chrome, [x + sgn * 0.085 - 0.01, wr, z], {
        rot: [0, 0, -HALF],
        seg: 6,
        shade: 0,
      });
    }
  }
  return solid(s);
};

const parking: Builder = ([w, h, d]) => {
  const paint = '#f2efe6';
  const s = shape();
  for (const x of [-1, 1]) s.box([0.09, 0.008, d], paint, [x * (w / 2 - 0.045), 0, 0], { round: 0, shade: 0 });
  s.box([w, 0.008, 0.09], paint, [0, 0, -d / 2 + 0.045], { round: 0, shade: 0 });
  // Ograniczniki kół.
  for (const x of [-1, 1])
    s.box([0.56, 0.1, 0.15], '#b7b3a8', [x * w * 0.2, 0, -d / 2 + 0.5], { round: 0 }).box(
      [0.56, 0.012, 0.05],
      P.yellow,
      [x * w * 0.2, 0.1, -d / 2 + 0.5],
      { round: 0, shade: 0 },
    );
  // Znak: niebieska tablica z białą literą P ułożoną z klocków.
  const px = w / 2 - 0.32;
  const pz = -d / 2 + 0.16;
  const side = Math.min(0.56, h * 0.3);
  const sy = h - side;
  const k = side / 0.56;
  s.cyl(0.07, 0.09, 0.06, P.stone, [px, 0, pz], { seg: 6 })
    .cyl(0.028, 0.028, h - 0.03, P.steel, [px, 0, pz], { seg: 6 })
    .box([side, side, 0.035], '#2f62ad', [px, sy, pz + 0.04], { round: 0.03 })
    .box([0.075 * k, 0.36 * k, 0.01], P.white, [px - 0.09 * k, sy + 0.1 * k, pz + 0.062], { round: 0, shade: 0 })
    .box([0.2 * k, 0.07 * k, 0.01], P.white, [px - 0.0275 * k, sy + 0.39 * k, pz + 0.062], { round: 0, shade: 0 })
    .box([0.2 * k, 0.07 * k, 0.01], P.white, [px - 0.0275 * k, sy + 0.24 * k, pz + 0.062], { round: 0, shade: 0 })
    .box([0.075 * k, 0.22 * k, 0.01], P.white, [px + 0.11 * k, sy + 0.24 * k, pz + 0.062], { round: 0, shade: 0 });
  return solid(s);
};

const postbox: Builder = ([w, h]) => {
  const r = w * 0.4;
  const body = h * 0.7;
  const base = h * 0.09;
  const s = shape()
    .cyl(r * 1.08, r * 1.2, base, '#8f8a80', [0, 0, 0], { seg: 8 })
    .cyl(r, r, body, P.red, [0, base, 0], { seg: 10 })
    .cyl(r * 1.05, r * 1.05, 0.025, tone(P.red, 0.82), [0, base + body * 0.12, 0], { seg: 10, shade: 0 })
    .lathe(
      [
        [r * 1.2, 0],
        [r * 1.2, h * 0.03],
        [r, h * 0.05],
        [r * 0.86, h * 0.11],
        [r * 0.5, h * 0.18],
        [0, h * 0.2],
      ],
      P.red,
      [0, base + body, 0],
      { seg: 10, shade: 0.05 },
    )
    // Otwór na listy z daszkiem, znak poczty i tabliczka z godzinami.
    .box([r * 1.05, 0.024, 0.02], P.black, [0, base + body * 0.8, r - 0.006], { round: 0, shade: 0 })
    .box([r * 1.25, 0.016, 0.05], tone(P.red, 0.82), [0, base + body * 0.8 + 0.03, r], { round: 0 })
    .box([r * 0.7, 0.014, 0.012], P.white, [0, base + body * 0.66, r - 0.004], { round: 0, shade: 0 })
    .box([r * 0.7, 0.014, 0.012], P.white, [0, base + body * 0.66 - 0.026, r - 0.004], { round: 0, shade: 0 })
    .box([0.014, 0.05, 0.012], P.white, [0, base + body * 0.66 - 0.076, r - 0.004], { round: 0, shade: 0 })
    .box([r * 0.8, 0.07, 0.012], P.paper, [0, base + body * 0.36, r - 0.005], { round: 0, shade: 0 });
  return solid(s);
};

const streetlight: Builder = ([w, h]) => {
  const post = '#2f3b36';
  const top = h * 0.86;
  const lr = w * 0.36;
  const lh = h * 0.085;
  const body = shape()
    .cyl(0.055, 0.085, 0.24, post, [0, 0, 0], { seg: 8 })
    .cyl(0.032, 0.042, top - 0.2, post, [0, 0.2, 0], { seg: 6 })
    .cyl(lr * 0.95, lr * 0.5, 0.05, post, [0, top - 0.04, 0], { seg: 6 })
    .cone(lr * 1.5, h * 0.04, post, [0, top + lh, 0], { seg: 6 })
    .ball(0.03, post, [0, top + lh + h * 0.045, 0], { seg: 5 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    body.box([0.014, lh, 0.014], post, [Math.sin(a) * lr * 1.06, top, Math.cos(a) * lr * 1.06], {
      rot: lean(HALF - a, 0.11),
      round: 0,
    });
  }
  const shade = (hex: string, layer: 'lit' | 'glow') =>
    shape().cyl(lr * 1.18, lr * 0.92, lh, hex, [0, top + 0.005, 0], { seg: 6, layer, shade: 0 });
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'shade', shape: shade('#d9d2c0', 'lit'), show: isOff },
      { name: 'glow', shape: shade(P.lampWarm, 'glow'), show: isOn },
    ],
    light: { color: '#ffd9a0', reach: 6, height: top + lh / 2 },
  };
};

const bench: Builder = ([w, h, d]) => {
  const seat = 0.42;
  const s = shape();
  for (let i = 0; i < 3; i++)
    s.box([w, 0.03, d * 0.2], P.woodLight, [0, seat - 0.03, -d * 0.06 + i * d * 0.23], { round: 0 });
  for (let i = 0; i < 2; i++)
    s.box([w, h * 0.12, 0.028], P.woodLight, [0, seat + 0.1 + i * h * 0.19, -d * 0.36 - i * 0.03], {
      rot: [-0.16, 0, 0],
      round: 0,
    });
  for (const x of [-1, 1]) {
    const lx = x * (w / 2 - 0.14);
    s.box([0.04, seat - 0.03, 0.04], P.iron, [lx, 0, d * 0.38], { round: 0 })
      .box([0.04, h - 0.02, 0.04], P.iron, [lx, 0, -d * 0.3], { rot: [-0.16, 0, 0], round: 0 })
      .box([0.04, 0.03, d * 0.74], P.iron, [lx, seat - 0.06, d * 0.04], { round: 0 });
  }
  return solid(s);
};

const crossing: Builder = ([w, h, d]) => {
  const count = Math.max(3, Math.round(d / 0.6));
  const stripe = d / (count * 2 - 1);
  const s = shape();
  for (let i = 0; i < count; i++)
    s.box([w, h, stripe], '#f2efe6', [0, 0, -d / 2 + stripe / 2 + i * stripe * 2], { round: 0, shade: 0 });
  return solid(s);
};

// ───────────── przyroda ─────────────

type Blob = readonly [x: number, y: number, z: number, r: number, hex: string];

/** Korona z kul: współrzędne w ułamkach promienia (x, z, r) i wysokości drzewa (y). */
function crownOf(blobs: readonly Blob[], r: number, h: number, flat = 1): Shape {
  const s = shape();
  blobs.forEach(([x, y, z, size, hex], i) =>
    s.ball(size * r, hex, [x * r, y * h, z * r], { seg: i ? 8 : 9, scale: [1, flat, 1], shade: 0.22 }),
  );
  return s;
}

function broadleaf(w: number, h: number): ModelDef {
  const r = w / 2;
  const fork = h * 0.45;
  const trunk = shape()
    .cyl(r * 0.2, r * 0.27, h * 0.04, P.brown, [0, 0, 0], { seg: 7 })
    .cyl(r * 0.12, r * 0.18, fork, P.brown, [0, 0, 0], { seg: 7 })
    .cyl(r * 0.05, r * 0.09, h * 0.22, P.brown, [0, fork * 0.84, 0], { seg: 5, rot: lean(0.5, 0.7) })
    .cyl(r * 0.05, r * 0.09, h * 0.22, P.brown, [0, fork * 0.78, 0], { seg: 5, rot: lean(3.5, 0.75) });
  const crown = crownOf(
    [
      [0, 0.71, 0, 0.74, P.leaf],
      [0.5, 0.64, 0.2, 0.5, P.leafDark],
      [-0.5, 0.66, -0.15, 0.5, '#4f7d43'],
      [0.05, 0.62, -0.52, 0.48, P.leafDark],
      [-0.1, 0.63, 0.52, 0.48, '#679a52'],
      [0.1, 0.86, 0.05, 0.46, '#73a65a'],
    ],
    r,
    h,
  );
  return {
    parts: [
      { name: 'body', shape: trunk },
      { name: 'crown', shape: crown, pivot: [0, fork, 0], pose: sway(0.7, 0.018) },
    ],
  };
}

function sakura(w: number, h: number): ModelDef {
  const r = w / 2;
  const bark = '#4d362c';
  const fork = h * 0.32;
  const trunk = shape()
    .cyl(r * 0.18, r * 0.25, h * 0.04, bark, [0, 0, 0], { seg: 7 })
    .cyl(r * 0.11, r * 0.16, fork, bark, [0, 0, 0], { seg: 7, rot: [0, 0, 0.06] });
  const limbs: ReadonlyArray<readonly [number, number]> = [
    [0.4, 0.75],
    [2.5, 0.8],
    [4.6, 0.7],
  ];
  for (const [a, tilt] of limbs)
    trunk.cyl(r * 0.045, r * 0.085, h * 0.3, bark, [-fork * 0.06, fork * 0.92, 0], { seg: 5, rot: lean(a, tilt) });
  // Opadłe płatki pod drzewem.
  for (let i = 0; i < 6; i++) {
    const a = scatter(i, 4) * TAU;
    const rr = r * (0.35 + scatter(i, 5) * 0.6);
    const at: V3 = [Math.cos(a) * rr, 0.003, Math.sin(a) * rr];
    trunk.box([0.09, 0.005, 0.06], '#f3c3cd', at, { rot: [0, a * 3, 0], round: 0, shade: 0 });
  }
  const crown = crownOf(
    [
      [0, 0.7, 0, 0.64, '#f3c3cd'],
      [0.55, 0.64, 0.15, 0.45, '#eaa9b6'],
      [-0.55, 0.66, -0.1, 0.45, '#f8d7de'],
      [0.1, 0.62, -0.55, 0.44, '#e79fb0'],
      [-0.15, 0.62, 0.55, 0.44, '#f3c3cd'],
      [0.3, 0.84, -0.1, 0.38, '#f8d7de'],
      [-0.3, 0.82, 0.2, 0.36, '#eaa9b6'],
    ],
    r,
    h,
    0.86,
  );
  // Płatki w locie: garść płatków opada, znika przy ziemi i wraca w koronę.
  const drift = (seed: number): Shape => {
    const s = shape();
    for (let i = 0; i < 4; i++) {
      const at: V3 = [
        (scatter(i, seed) - 0.5) * 0.5,
        (scatter(i, seed + 1) - 0.5) * 0.5,
        (scatter(i, seed + 2) - 0.5) * 0.5,
      ];
      const rot: V3 = [scatter(i, seed + 3) * 2, scatter(i, seed + 4) * 3, 0];
      s.box([0.075, 0.005, 0.05], i % 2 ? '#f8d7de' : '#f3c3cd', at, { rot, round: 0, shade: 0 });
    }
    return s;
  };
  const fall =
    (phase: number, x: number, z: number): Motion =>
    (_v, pose, time) => {
      const k = (((time * 0.1 + phase) % 1) + 1) % 1;
      pose.pos.set(x + Math.sin(time * 0.7 + phase * 9) * 0.14, h * 0.56 * (1 - k) + 0.04, z);
      pose.rot.y = time * 0.6 + phase * 5;
      pose.rot.x = Math.sin(time * 1.3 + phase * 3) * 0.4;
      pose.scale.setScalar(Math.max(0.001, Math.min(1, k * 7, (1 - k) * 7)));
    };
  return {
    parts: [
      { name: 'body', shape: trunk },
      { name: 'crown', shape: crown, pivot: [0, fork, 0], pose: sway(0.62, 0.016) },
      { name: 'petals-a', shape: drift(11), pose: fall(0.3, r * 0.55, r * 0.35) },
      { name: 'petals-b', shape: drift(23), pose: fall(0.75, -r * 0.5, r * 0.5) },
    ],
  };
}

function pine(w: number, h: number): ModelDef {
  const r = w / 2;
  const trunk = shape()
    .cyl(r * 0.2, r * 0.28, h * 0.03, '#5a3d2b', [0, 0, 0], { seg: 6 })
    .cyl(r * 0.1, r * 0.19, h * 0.5, '#5a3d2b', [0, 0, 0], { seg: 6 });
  const crown = shape();
  const tiers: ReadonlyArray<readonly [radius: number, bottom: number, height: number, hex: string]> = [
    [1, 0.2, 0.32, '#35603a'],
    [0.82, 0.4, 0.29, P.leafDark],
    [0.62, 0.59, 0.26, '#44724a'],
    [0.42, 0.76, 0.24, '#4c7d4f'],
  ];
  tiers.forEach(([radius, bottom, height, hex], i) => {
    const R = radius * r;
    const H = height * h;
    crown.lathe(
      [
        [0, H * 0.1],
        [R * 0.8, 0],
        [R, H * 0.04],
        [R * 0.9, H * 0.12],
        [R * 0.38, H * 0.52],
        [0, H],
      ],
      hex,
      [(scatter(i, 7) - 0.5) * r * 0.06, bottom * h, (scatter(i, 8) - 0.5) * r * 0.06],
      { seg: 8, rot: [0, i * 0.4, 0], shade: 0.3 },
    );
  });
  return {
    parts: [
      { name: 'body', shape: trunk },
      { name: 'crown', shape: crown, pivot: [0, h * 0.2, 0], pose: sway(0.55, 0.012) },
    ],
  };
}

const tree: Builder = ([w, h], look) => {
  const kind = str(look, 'kind', 'round');
  if (kind === 'pine') return pine(w, h);
  if (kind === 'sakura') return sakura(w, h);
  return broadleaf(w, h);
};

const flowerbed: Builder = ([w, h, d]) => {
  const bed = shape()
    .box([w, 0.07, d], P.stone, [0, 0, 0], { round: 0 })
    .box([w - 0.1, 0.02, d - 0.1], P.soil, [0, 0.06, 0], { round: 0, shade: 0 });
  const blooms = shape();
  const petals = [P.pink, P.yellow, '#fbf4ec', P.red, P.purple, P.orange];
  petals.forEach((hex, i) => {
    const x = ((i % 3) - 1) * w * 0.29 + (scatter(i, 1) - 0.5) * 0.08;
    const z = (i < 3 ? -1 : 1) * d * 0.17 + (scatter(i, 2) - 0.5) * 0.08;
    const y = h * (0.62 + scatter(i, 3) * 0.26);
    const r = 0.062 + scatter(i, 4) * 0.014;
    const heart = hex === P.yellow || hex === P.orange ? P.brown : P.yellow;
    blooms
      .cone(0.012, y - 0.07, P.leafDark, [x, 0.07, z], { seg: 3 })
      .cyl(r, r * 0.4, 0.03, hex, [x, y, z], { seg: 6, shade: 0.3 })
      .cone(r * 0.42, 0.024, heart, [x, y + 0.028, z], { seg: 4, shade: 0 });
  });
  // Liście: spłaszczone stożki rozchylone na boki.
  for (let i = 0; i < 8; i++) {
    const a = i * 0.83 + 0.3;
    const at: V3 = [Math.cos(a) * w * 0.3, 0.07, Math.sin(a) * d * 0.28];
    const rot = lean(a + (i % 2 ? 0.8 : -0.8), 0.45 + scatter(i, 6) * 0.3);
    blooms.cone(0.04, h * (0.4 + scatter(i, 5) * 0.2), i % 2 ? P.leaf : P.leafDark, at, {
      seg: 3,
      rot,
      scale: [1, 1, 0.4],
    });
  }
  return {
    parts: [
      { name: 'body', shape: bed },
      { name: 'flowers', shape: blooms, pivot: [0, 0.07, 0], pose: sway(0.9, 0.03) },
    ],
  };
};

const grass: Builder = ([w, h, d]) => {
  const tuft = (seed: number, count: number): Shape => {
    const s = shape();
    for (let i = 0; i < count; i++) {
      const a = scatter(i, seed) * TAU;
      const rr = Math.sqrt(scatter(i, seed + 1)) * 0.36;
      const tall = h * (0.55 + scatter(i, seed + 2) * 0.45);
      const at: V3 = [Math.cos(a) * rr * w, 0, Math.sin(a) * rr * d];
      s.cone(0.02 + scatter(i, seed + 3) * 0.012, tall, i % 3 ? P.leaf : '#73a65a', at, {
        seg: 3,
        rot: lean(a, 0.12 + rr * 0.9),
        scale: [1, 1, 0.4],
        shade: 0.35,
      });
    }
    return s;
  };
  const base = shape().cyl(w * 0.3, w * 0.38, 0.012, '#4f7d43', [0, 0, 0], {
    seg: 8,
    scale: [1, 1, d / w],
    shade: 0,
  });
  return {
    parts: [
      { name: 'body', shape: base },
      { name: 'blades-a', shape: tuft(1, 12), pivot: [0, 0, 0], pose: sway(1.3, 0.09) },
      { name: 'blades-b', shape: tuft(9, 11), pivot: [0, 0, 0], pose: sway(1.05, 0.07, 1.9) },
    ],
  };
};

const leaf: Builder = ([w, , d]) => {
  const r = w / 2;
  const s = shape()
    .ball(r, P.leaf, [0, 0.008, -d * 0.06], { seg: 8, scale: [1, 0.1, (d * 0.4) / r], shade: 0 })
    .cone(r * 0.62, d * 0.3, P.leaf, [0, 0.008, d * 0.2], { seg: 6, rot: [HALF, 0, 0], scale: [1, 1, 0.1], shade: 0 })
    .box([0.007, 0.004, d * 0.8], P.leafDark, [0, 0.0145, 0], { round: 0, shade: 0 })
    .box([0.008, 0.006, d * 0.16], P.brown, [0, 0.004, -d * 0.5], { round: 0, shade: 0 });
  // Nerwy boczne.
  for (const side of [-1, 1])
    for (const z of [-0.2, 0.06])
      s.box([0.004, 0.003, r * 0.8], P.leafDark, [side * r * 0.3, 0.0148, d * z + r * 0.22], {
        rot: [0, side * 0.95, 0],
        round: 0,
        shade: 0,
      });
  return solid(s);
};

const seed: Builder = ([w, h, d]) => {
  const flat = (h * 0.9) / w;
  return solid(
    shape()
      .ball(w * 0.5, '#7a5632', [0, h * 0.45, -d * 0.06], { seg: 8, scale: [0.84, flat, 0.88] })
      .cone(w * 0.3, d * 0.3, '#c9a36a', [0, h * 0.45, d * 0.2], {
        seg: 6,
        rot: [HALF, 0, 0],
        scale: [1, 1, 0.66],
        shade: 0,
      }),
  );
};

const soilbed: Builder = ([w, h, d]) => {
  const rim = h * 0.86;
  const s = shape()
    .box([w - 0.08, h - 0.006, d - 0.08], P.soil, [0, 0, 0], { round: 0, shade: 0.1 })
    .box([w, rim, 0.05], P.woodMid, [0, 0, d / 2 - 0.025], { round: 0 })
    .box([w, rim, 0.05], P.woodMid, [0, 0, -d / 2 + 0.025], { round: 0 })
    .box([0.05, rim, d - 0.1], P.woodMid, [w / 2 - 0.025, 0, 0], { round: 0 })
    .box([0.05, rim, d - 0.1], P.woodMid, [-w / 2 + 0.025, 0, 0], { round: 0 });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      s.box([0.07, h, 0.07], P.woodDark, [x * (w / 2 - 0.035), 0, z * (d / 2 - 0.035)], { round: 0 });
  // Bruzdy: jaśniejsze pasy przekopanej ziemi.
  const rows = Math.max(2, Math.round(d / 0.22));
  for (let i = 0; i < rows; i++)
    s.box([w - 0.26, 0.006, 0.08], '#63503e', [0, h - 0.006, -d / 2 + (d * (i + 0.5)) / rows], { round: 0, shade: 0 });
  return solid(s);
};

const stone: Builder = ([w, h, d]) => {
  const r = w * 0.4;
  const main: V3 = [1.12, (h * 0.46) / r, (d * 0.47) / r];
  return solid(
    shape()
      .ball(r, P.stone, [-w * 0.03, h * 0.42, 0], { seg: 7, scale: main, rot: [0.1, 0.5, 0.06] })
      .ball(r * 0.7, tone(P.stone, 0.9), [w * 0.22, h * 0.3, d * 0.12], {
        seg: 6,
        scale: [1.1, 0.8, 0.9],
        rot: [0.3, 1.1, 0.2],
      })
      .ball(r * 0.6, tone(P.stone, 1.08), [-w * 0.24, h * 0.26, -d * 0.14], {
        seg: 6,
        scale: [1, 0.8, 1.1],
        rot: [0.2, 2, 0.1],
      })
      // Mech na wierzchu.
      .ball(r * 0.55, P.moss, [-w * 0.08, h * 0.84, -d * 0.06], {
        seg: 6,
        scale: [1.2, 0.3, 1],
        rot: [0.1, 0, 0.08],
        shade: 0.1,
      }),
  );
};

const sandcastle: Builder = ([w, h, d]) => {
  const sand = '#d9c08a';
  const wet = '#c8ac74';
  const r = Math.min(w, d) / 2;
  const c = r * 0.46;
  const s = shape()
    .cyl(r * 0.78, r, h * 0.2, sand, [0, 0, 0], { seg: 8 })
    .cyl(r * 0.26, r * 0.3, h * 0.52, sand, [0, h * 0.2, 0], { seg: 6 })
    .cone(r * 0.34, h * 0.2, wet, [0, h * 0.72, 0], { seg: 6 })
    .box([0.006, h * 0.14, 0.006], P.woodDark, [0, h * 0.9, 0], { round: 0 })
    .box([0.07, 0.04, 0.004], P.red, [0.036, h * 0.96, 0], { round: 0, shade: 0 })
    .box([r * 0.24, h * 0.16, 0.012], '#8a7350', [0, h * 0.2, c + 0.02], { round: 0, shade: 0 });
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      s.cyl(r * 0.17, r * 0.2, h * 0.42, sand, [x * c, h * 0.2, z * c], { seg: 6 });
      s.cone(r * 0.22, h * 0.14, wet, [x * c, h * 0.62, z * c], { seg: 6 });
    }
  // Mury między basztami.
  for (const side of [-1, 1]) {
    s.box([r * 0.92, h * 0.26, 0.05], sand, [0, h * 0.2, side * c], { round: 0 });
    s.box([0.05, h * 0.26, r * 0.92], sand, [side * c, h * 0.2, 0], { round: 0 });
  }
  return solid(s);
};

const campfire: Builder = ([w, h]) => {
  const r = w / 2;
  const body = shape().cyl(r * 0.7, r * 0.74, 0.012, '#3a3230', [0, 0, 0], { seg: 6, shade: 0 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const size = r * (0.22 + scatter(i, 2) * 0.08);
    const at: V3 = [Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8];
    body.cyl(size * 0.6, size, size * 0.8, tone(P.stone, 0.9 + scatter(i, 3) * 0.2), at, { seg: 5, rot: [0, a, 0] });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.5;
    const at: V3 = [Math.cos(a) * r * 0.5, 0.01, Math.sin(a) * r * 0.5];
    body.cyl(r * 0.1, r * 0.12, h * 0.62, i % 2 ? P.woodDark : '#3a2418', at, {
      seg: 5,
      rot: lean(a + Math.PI, 0.95),
    });
  }
  const flames = shape()
    .cyl(r * 0.42, r * 0.5, 0.02, '#ff5a2a', [0, 0.012, 0], { seg: 6, layer: 'glow' })
    .cone(r * 0.3, h * 0.72, P.flame, [0, 0.03, 0], { seg: 5, layer: 'glow' })
    .cone(r * 0.17, h * 0.5, '#ffd65a', [0, 0.05, 0.01], { seg: 5, layer: 'glow' });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.3;
    const at: V3 = [Math.cos(a) * r * 0.24, 0.03, Math.sin(a) * r * 0.24];
    flames.cone(r * 0.16, h * 0.42, '#ff6a2a', at, { seg: 5, rot: lean(a, 0.22), layer: 'glow' });
  }
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'flame',
        shape: flames,
        show: isOn,
        pivot: [0, 0.02, 0],
        pose: (v, pose, time) => {
          const lit = v.on ?? 1;
          pose.scale.set(1, lit * (1 + Math.sin(time * 11) * 0.1 + Math.sin(time * 23) * 0.05), 1);
          pose.rot.z = Math.sin(time * 6.3) * 0.05;
          pose.rot.x = Math.sin(time * 4.7) * 0.04;
        },
        tint: (_v, time, out) => void out.setScalar(0.88 + Math.sin(time * 17) * 0.08 + Math.sin(time * 29) * 0.05),
      },
    ],
    light: { color: '#ff9a4a', reach: 4.5, height: h * 0.6 },
  };
};

const mountain: Builder = ([w, h, d]) => {
  const r = w / 2;
  const squash = d / w;
  const rock = '#7d8794';
  const green = '#6f9160';
  const snow = '#f7f6f2';
  type Profile = ReadonlyArray<readonly [number, number]>;
  const scaled = (points: Profile): Array<readonly [number, number]> => points.map(([a, b]) => [a * r, b * h] as const);
  const round = (a: number, radius: number, y: number): V3 => [
    Math.cos(a) * radius * r,
    y * h,
    Math.sin(a) * radius * r * squash,
  ];
  const oval: V3 = [1, 1, squash];
  const foot: Profile = [
    [1, 0],
    [0.84, 0.1],
    [0.7, 0.22],
  ];
  const slope: Profile = [
    [0.7, 0.22],
    [0.55, 0.4],
    [0.4, 0.58],
    [0.29, 0.72],
  ];
  const cap: Profile = [
    [0.295, 0.715],
    [0.2, 0.84],
    [0.11, 0.94],
    [0.05, 0.985],
    [0, 0.98],
  ];
  // Niższy wierzchołek obok: góra nie jest równym stożkiem.
  const side: V3 = [-r * 0.42, 0, r * 0.36 * squash];
  const sideFoot: Profile = [
    [0.56, 0],
    [0.45, 0.1],
    [0.36, 0.2],
  ];
  const sideSlope: Profile = [
    [0.36, 0.2],
    [0.22, 0.38],
    [0.09, 0.52],
    [0, 0.56],
  ];
  const s = shape()
    .lathe(scaled(foot), green, [0, 0, 0], { seg: 12, scale: oval, shade: 0.25 })
    .lathe(scaled(slope), rock, [0, 0, 0], { seg: 12, scale: oval, shade: 0.16 })
    .lathe(scaled(cap), snow, [0, 0, 0], { seg: 12, scale: oval, shade: 0.06 })
    .lathe(scaled(sideFoot), green, side, { seg: 8, shade: 0.2 })
    .lathe(scaled(sideSlope), tone(rock, 0.94), side, { seg: 8, shade: 0.16 });
  // Grzbiety schodzące do podnóża.
  [0.5, 2.9, 4.1, 5.4].forEach((a, i) => {
    const hex = tone(rock, 0.9 + scatter(i, 2) * 0.12);
    s.cone(r * (0.3 + scatter(i, 1) * 0.06), h * 0.69, hex, round(a, 0.78, 0), {
      seg: 5,
      rot: lean(a + Math.PI, 0.31),
      shade: 0.5,
    });
  });
  // Jęzory śniegu poniżej czapy.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + scatter(i, 3) * 0.6;
    s.cone(r * (0.07 + scatter(i, 4) * 0.04), h * (0.07 + scatter(i, 5) * 0.08), snow, round(a, 0.265, 0.74), {
      seg: 4,
      rot: lean(a, Math.PI - 0.335),
      shade: 0,
    });
  }
  // Las u podnóża: małe ciemne stożki dają skalę.
  for (let i = 0; i < 9; i++) {
    const up = 0.03 + scatter(i, 7) * 0.13;
    const at = round(scatter(i, 6) * TAU, (1 - up * 1.45) * 0.98, up);
    s.cone(r * 0.055, h * 0.07, i % 2 ? '#35603a' : P.leafDark, at, { seg: 4 });
  }
  return solid(s);
};

const island: Builder = ([w, h, d]) => {
  const r = w / 2;
  const squash = d / w;
  const sand = '#e6d3a3';
  const bark = '#5a3d2b';
  const body = shape()
    .cyl(r * 0.98, r, 0.012, '#eef7fb', [0, 0, 0], { seg: 10, scale: [1, 1, squash], shade: 0 })
    .lathe(
      [
        [r * 0.93, 0.01],
        [r * 0.8, h * 0.08],
        [r * 0.52, h * 0.19],
        [r * 0.22, h * 0.26],
        [0, h * 0.28],
      ],
      sand,
      [0, 0, 0],
      { seg: 10, scale: [1, 1, squash], shade: 0.3 },
    )
    .ball(r * 0.4, '#8fb36a', [r * 0.06, h * 0.2, -r * 0.05], { seg: 6, scale: [1.1, 0.3, 0.95] })
    .ball(r * 0.16, P.stone, [-r * 0.5, h * 0.12, r * 0.3 * squash], { seg: 5, scale: [1.2, 0.8, 1], rot: [0, 0.6, 0] })
    .ball(r * 0.11, tone(P.stone, 0.88), [r * 0.52, h * 0.1, r * 0.34 * squash], { seg: 4, scale: [1, 0.8, 1.2] });
  // Sosna pochylona nad wodą: dwa odcinki pnia i trzy płaskie „chmury” igieł.
  const foot: V3 = [r * 0.1, h * 0.22, 0];
  const l1 = h * 0.34;
  const l2 = h * 0.26;
  const t1 = 0.38;
  const t2 = 0.75;
  const a = 0.3;
  const dir = (tilt: number): V3 => [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
  const d1 = dir(t1);
  const d2 = dir(t2);
  const knee: V3 = [foot[0] + d1[0] * l1, foot[1] + d1[1] * l1, foot[2] + d1[2] * l1];
  const tip: V3 = [knee[0] + d2[0] * l2, knee[1] + d2[1] * l2, knee[2] + d2[2] * l2];
  body
    .cyl(r * 0.04, r * 0.06, l1 + 0.02, bark, foot, { seg: 5, rot: lean(a, t1) })
    .cyl(r * 0.028, r * 0.04, l2, bark, knee, { seg: 5, rot: lean(a, t2) })
    .cyl(r * 0.02, r * 0.03, h * 0.2, bark, knee, { seg: 4, rot: lean(a + 2.6, 0.9) });
  const pad: V3 = [1.2, 0.5, 1];
  const needles = shape()
    .ball(r * 0.27, '#3f6a3a', [tip[0], tip[1] + h * 0.02, tip[2]], { seg: 7, scale: pad })
    .ball(r * 0.2, '#4c7d4f', [knee[0] - r * 0.16, knee[1] + h * 0.14, knee[2] - r * 0.1], { seg: 7, scale: pad })
    .ball(r * 0.17, '#35603a', [tip[0] + r * 0.1, tip[1] + h * 0.14, tip[2] + r * 0.04], { seg: 6, scale: pad });
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'needles', shape: needles, pivot: knee, pose: sway(0.6, 0.03) },
    ],
  };
};

const bridge: Builder = ([w, h, d]) => {
  const half = w / 2;
  const rise = h * 0.4;
  const rail = h * 0.5;
  const deck = (x: number): number => rise * (1 - (x / half) ** 2) + 0.02;
  const tilt = (x: number): number => Math.atan((-2 * rise * x) / half ** 2);
  const s = shape();
  // Pokład z desek ułożonych po łuku.
  const planks = 12;
  for (let i = 0; i < planks; i++) {
    const x = -half + (w * (i + 0.5)) / planks;
    s.box([w / planks + 0.012, 0.03, d * 0.84], i % 2 ? P.woodLight : P.floorWood, [x, deck(x) - 0.015, 0], {
      rot: [0, 0, tilt(x)],
      round: 0,
    });
  }
  const spans = 6;
  for (const z of [-1, 1]) {
    for (let i = 0; i < spans; i++) {
      const x0 = -half + (w * i) / spans;
      const x1 = x0 + w / spans;
      const x = (x0 + x1) / 2;
      const len = Math.hypot(x1 - x0, deck(x1) - deck(x0)) + 0.02;
      const angle = Math.atan2(deck(x1) - deck(x0), x1 - x0);
      // Dźwigar pod pokładem i poręcz nad nim.
      s.box([len, 0.07, 0.06], P.woodMid, [x, deck(x) - 0.085, z * d * 0.4], { rot: [0, 0, angle], round: 0 });
      s.box([len, 0.035, 0.05], P.madder, [x, deck(x) + rail - 0.02, z * d * 0.45], { rot: [0, 0, angle], round: 0 });
    }
    for (let i = 0; i <= 4; i++) {
      const x = -half * 0.92 + (half * 1.84 * i) / 4;
      const end = i === 0 || i === 4;
      s.box([0.055, rail + (end ? 0.05 : 0), 0.055], P.woodDark, [x, deck(x) - 0.03, z * d * 0.45], { round: 0 });
      if (end) s.cone(0.045, 0.05, P.iron, [x, deck(x) + rail + 0.02, z * d * 0.45], { seg: 4 });
    }
  }
  return solid(s);
};

// ───────────── wózek z niemowlęciem ─────────────

const pram: Builder = ([w, h, d], look) => {
  const hood = str(look, 'hood', '#9cc2d6');
  const wr = h * 0.13;
  const tubW = w * 0.74;
  const tubL = d * 0.72;
  const tubY = h * 0.32;
  const tubTop = h * 0.54;
  const tz = d * 0.04;
  const axle: Opt = { rot: [0, 0, -HALF], shade: 0 };
  const body = shape()
    .box([tubW, tubTop - tubY, tubL], tone(hood, 0.82), [0, tubY, tz], { round: 0.06 })
    .box([tubW - 0.1, 0.03, tubL - 0.13], P.white, [0, tubTop - 0.012, tz], { round: 0, shade: 0 })
    .ball(tubW * 0.42, '#f6e7b8', [0, tubTop + 0.012, tz + tubL * 0.16], { seg: 6, scale: [1, 0.34, 1.5] });
  for (const z of [-1, 1]) {
    const wz = tz + z * tubL * 0.4;
    body.box([w * 0.8, 0.016, 0.016], P.steelDark, [0, wr - 0.008, wz], { round: 0 });
    for (const x of [-1, 1]) {
      const wx = x * (w / 2 - 0.035);
      body
        .cyl(wr, wr, 0.03, P.black, [wx - 0.015, wr, wz], { ...axle, seg: 9 })
        .cyl(wr * 0.36, wr * 0.36, 0.04, P.chrome, [wx - 0.02, wr, wz], { ...axle, seg: 6 })
        .box([0.016, tubY - wr + 0.04, 0.016], P.steelDark, [x * tubW * 0.44, wr, wz], {
          rot: [-z * 0.25, 0, 0],
          round: 0,
        });
    }
  }
  // Rączka.
  const hz = tz - tubL / 2 + 0.03;
  const hl = h * 0.42;
  const pitch = -0.5;
  const grip: V3 = [-tubW * 0.45, tubTop - 0.06 + Math.cos(pitch) * hl, hz + Math.sin(pitch) * hl];
  for (const x of [-1, 1])
    body.box([0.018, hl, 0.018], P.steelDark, [x * tubW * 0.42, tubTop - 0.06, hz], { rot: [pitch, 0, 0], round: 0 });
  body.cyl(0.016, 0.016, tubW * 0.9, P.black, grip, { ...axle, seg: 5 });
  // Budka: półkopuła o dwóch ściankach (widać ją także od środka), odchylona do tyłu.
  const R = tubW * 0.54;
  const Ri = R - 0.012;
  const arc = [0, 0.4, 0.8, 1.2, HALF];
  const dome = (radius: number): Array<readonly [number, number]> =>
    arc.map((t) => [Math.cos(t) * radius, Math.sin(t) * radius] as const);
  const hoodAt: V3 = [0, tubTop - 0.01, tz - tubL * 0.2];
  const hoodOpt: Opt = { seg: 8, rot: [-1.12, 0, 0], shade: 0.1 };
  // Dwie osobne powłoki: wspólny wierzchołek na osi psułby cieniowanie czubka.
  body.lathe([[Ri, 0], ...dome(R)], hood, hoodAt, hoodOpt).lathe(dome(Ri).reverse(), tone(hood, 0.86), hoodAt, hoodOpt);
  // Niemowlę: głowa wystaje spod kołderki, rusza się przez sen.
  const hr = w * 0.15;
  const face: Opt = { rot: [-0.9, 0, 0], round: 0, shade: 0 };
  const baby = shape()
    .ball(hr, P.skin, [0, 0, 0], { seg: 8 })
    .ball(hr * 0.5, '#3a2a22', [0, hr * 0.66, -hr * 0.5], { seg: 5, scale: [1.3, 0.7, 1.2] });
  for (const x of [-1, 1])
    baby
      .box([hr * 0.16, hr * 0.06, hr * 0.1], EYE, [x * hr * 0.36, hr * 0.5, hr * 0.74], face)
      .box([hr * 0.2, hr * 0.05, hr * 0.14], '#f0a8a0', [x * hr * 0.56, hr * 0.26, hr * 0.7], face);
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'baby',
        shape: baby,
        pose: (_v, pose, time) => {
          pose.pos.set(0, tubTop + hr * 0.72, tz - tubL * 0.1);
          pose.rot.y = Math.sin(time * 0.5) * 0.25;
          pose.rot.z = Math.sin(time * 0.8) * 0.1;
        },
      },
    ],
  };
};

// ───────────── zwierzęta ─────────────

const dog: Builder = ([w, h, d], look) => {
  const coat = str(look, 'coat', '#c99a5a');
  const patch = str(look, 'patch', '#f2e6cf');
  const r = w * 0.46;
  const body = shape()
    .ball(r, coat, [0, h * 0.56, -d * 0.1], { seg: 10, scale: [1, 0.95, 2] })
    .ball(r * 0.98, coat, [0, h * 0.6, d * 0.12], { seg: 8, scale: [1, 1.05, 1] })
    .ball(r * 0.75, patch, [0, h * 0.5, d * 0.19], { seg: 6, scale: [0.9, 1, 0.7] });
  for (const x of [-1, 1])
    for (const z of [d * 0.15, -d * 0.33]) {
      body.cyl(r * 0.36, r * 0.3, h * 0.44, coat, [x * w * 0.27, h * 0.06, z], { seg: 5 });
      body.cyl(r * 0.32, r * 0.38, h * 0.08, patch, [x * w * 0.27, 0, z + 0.008], { seg: 5 });
    }
  const hr = w * 0.38;
  const eye: Opt = { seg: 4, scale: [0.8, 1.2, 0.5], shade: 0 };
  const head = shape()
    .ball(hr, coat, [0, 0, 0], { seg: 8, scale: [1.05, 0.95, 1] })
    .ball(hr * 0.6, patch, [0, -hr * 0.3, hr * 0.8], { seg: 6, scale: [0.95, 0.75, 1.2] })
    .ball(hr * 0.2, EYE, [0, -hr * 0.18, hr * 1.48], { seg: 4, shade: 0 });
  for (const x of [-1, 1])
    head
      .cone(hr * 0.42, hr * 0.72, coat, [x * hr * 0.62, hr * 0.52, -hr * 0.1], { seg: 4, rot: [0, 0, -x * 0.25] })
      .ball(hr * 0.13, EYE, [x * hr * 0.42, hr * 0.18, hr * 0.86], eye);
  // Ogon zawinięty nad grzbiet.
  const tail = shape();
  const curl = r * 0.5;
  for (let i = 0; i < 4; i++) {
    const a = i * 0.95;
    const at: V3 = [0, curl * (1 - Math.cos(a)), -curl * Math.sin(a)];
    tail.ball(r * (0.44 - i * 0.045), i > 1 ? patch : coat, at, { seg: 5 });
  }
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'head',
        shape: head,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.74, d * 0.27);
          pose.rot.y = Math.sin(time * 0.5) * 0.3;
          pose.rot.z = Math.sin(time * 0.31) * 0.12;
        },
      },
      {
        name: 'tail',
        shape: tail,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.64, -d * 0.4);
          pose.rot.z = Math.sin(time * 5.2) * 0.3;
        },
      },
    ],
  };
};

const bird: Builder = ([w, h, d], look) => {
  const coat = str(look, 'coat', '#5a8fc2');
  const belly = str(look, 'belly', '#f2e6cf');
  const dark = tone(coat, 0.72);
  const r = w * 0.36;
  const body = shape()
    .ball(r, coat, [0, h * 0.42, -d * 0.04], { seg: 8, scale: [1, 0.95, 1.4], rot: [-0.3, 0, 0] })
    .ball(r * 0.86, belly, [0, h * 0.36, d * 0.03], { seg: 6, scale: [0.92, 0.9, 1.1] });
  for (const x of [-1, 1])
    body
      .box([0.006, h * 0.2, 0.006], P.orange, [x * w * 0.14, 0, 0], { round: 0 })
      .box([0.016, 0.004, 0.034], P.orange, [x * w * 0.14, 0, 0.01], { round: 0 });
  const hr = w * 0.27;
  const head = shape()
    .ball(hr, coat, [0, 0, 0], { seg: 8 })
    .ball(hr * 0.55, belly, [0, -hr * 0.4, hr * 0.5], { seg: 5, scale: [1.3, 0.6, 0.9] })
    .cone(hr * 0.3, hr * 0.8, P.orange, [0, -hr * 0.08, hr * 0.85], { seg: 4, rot: [HALF, 0, 0] })
    .ball(hr * 0.17, EYE, [hr * 0.62, hr * 0.2, hr * 0.64], { seg: 4, shade: 0 })
    .ball(hr * 0.17, EYE, [-hr * 0.62, hr * 0.2, hr * 0.64], { seg: 4, shade: 0 });
  const tail = shape().box([w * 0.26, 0.008, d * 0.38], dark, [0, -0.004, -d * 0.19], { round: 0 });
  const wing = (): Shape =>
    shape().ball(r * 0.9, dark, [0, -r * 0.55, -r * 0.1], { seg: 6, scale: [0.28, 0.75, 1.25], rot: [-0.3, 0, 0] });
  // Skrzydła leżą przy tułowiu; co kilka sekund ptak nimi zatrzepocze.
  const flap =
    (side: number): Motion =>
    (_v, pose, time) => {
      const burst = Math.max(0, Math.sin(time * 0.55)) ** 14;
      pose.pos.set(side * r * 0.9, h * 0.56, -d * 0.04);
      pose.rot.z = side * (0.08 + burst * Math.abs(Math.sin(time * 19)) * 1.1);
    };
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'head',
        shape: head,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.76, d * 0.2);
          pose.rot.y = Math.sin(time * 1.1) * 0.5 + Math.sin(time * 2.7) * 0.15;
          pose.rot.x = Math.max(0, Math.sin(time * 0.9 - 1)) ** 8 * 0.5;
        },
      },
      {
        name: 'tail',
        shape: tail,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.44, -d * 0.28);
          pose.rot.x = 0.35 + Math.sin(time * 3.1) * 0.12;
        },
      },
      { name: 'wing-a', shape: wing(), pose: flap(1) },
      { name: 'wing-b', shape: wing(), pose: flap(-1) },
    ],
  };
};

const horse: Builder = ([w, h, d], look) => {
  const coat = str(look, 'coat', '#8a5a3c');
  const mane = str(look, 'mane', '#2a2420');
  const r = w / 2;
  const back = h * 0.61;
  const body = shape()
    .ball(r, coat, [0, back, -d * 0.08], { seg: 10, scale: [0.92, 1, 2.2] })
    .ball(r * 0.98, coat, [0, back + h * 0.025, d * 0.17], { seg: 8, scale: [0.9, 1.1, 1] })
    .ball(r * 1.02, coat, [0, back + h * 0.02, -d * 0.28], { seg: 6, scale: [0.95, 1.06, 1.05] });
  for (const x of [-1, 1]) {
    const fore: V3 = [x * w * 0.24, 0, d * 0.19];
    const hind: V3 = [x * w * 0.26, 0, -d * 0.33];
    body
      .cyl(r * 0.3, r * 0.2, h * 0.52, coat, [fore[0], h * 0.04, fore[2]], { seg: 5 })
      .cyl(r * 0.36, r * 0.2, h * 0.54, coat, [hind[0], h * 0.04, hind[2]], { seg: 5, rot: [0.06, 0, 0] })
      .cyl(r * 0.23, r * 0.27, h * 0.045, EYE, fore, { seg: 5 })
      .cyl(r * 0.23, r * 0.27, h * 0.045, EYE, hind, { seg: 5 });
  }
  // Szyja i głowa: początek układu w nasadzie szyi.
  const nl = h * 0.29;
  const tilt = 0.65;
  const ty = Math.cos(tilt) * nl;
  const tz = Math.sin(tilt) * nl;
  const nod: V3 = [0.55, 0, 0];
  const head = shape()
    .cyl(r * 0.36, r * 0.64, nl + h * 0.03, coat, [0, -h * 0.03, -d * 0.012], {
      seg: 7,
      rot: [tilt, 0, 0],
      scale: [0.8, 1, 1.15],
    })
    .ball(r * 0.44, coat, [0, ty + h * 0.005, tz + d * 0.035], { seg: 8, scale: [0.82, 0.92, 1.75], rot: nod })
    .ball(r * 0.27, tone(coat, 0.7), [0, ty - h * 0.05, tz + d * 0.105], { seg: 5, scale: [0.9, 0.85, 1.1], rot: nod })
    .ball(r * 0.3, mane, [0, ty * 0.5 + h * 0.035, tz * 0.5 - d * 0.05], {
      seg: 6,
      scale: [0.4, 2.9, 0.8],
      rot: [tilt, 0, 0],
    })
    .ball(r * 0.2, mane, [0, ty + h * 0.05, tz + d * 0.02], { seg: 4, scale: [0.8, 0.8, 1.3] });
  for (const x of [-1, 1])
    head
      .cone(r * 0.12, h * 0.055, coat, [x * r * 0.2, ty + h * 0.055, tz - d * 0.012], { seg: 4 })
      .ball(r * 0.075, EYE, [x * r * 0.31, ty + h * 0.024, tz + d * 0.04], { seg: 4, shade: 0 });
  const tail = shape()
    .ball(r * 0.3, mane, [0, -r * 0.6, -r * 0.2], { seg: 6, scale: [0.8, 2.3, 0.8], rot: [-0.25, 0, 0] })
    .ball(r * 0.24, mane, [0, -r * 1.6, -r * 0.42], { seg: 6, scale: [0.7, 2.2, 0.7], rot: [-0.1, 0, 0] });
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'head',
        shape: head,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.655, d * 0.225);
          pose.rot.x = 0.04 + Math.sin(time * 0.45) * 0.11;
          pose.rot.y = Math.sin(time * 0.3) * 0.16;
        },
      },
      {
        name: 'tail',
        shape: tail,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.68, -d * 0.41);
          pose.rot.z = Math.sin(time * 1.6) * 0.25;
          pose.rot.x = Math.sin(time * 0.9) * 0.08;
        },
      },
    ],
  };
};

const bear: Builder = ([w, h, d], look) => {
  const coat = str(look, 'coat', '#5a4030');
  const pale = tone(coat, 1.5);
  const r = w / 2;
  const body = shape()
    .ball(r, coat, [0, h * 0.57, -d * 0.1], { seg: 10, scale: [0.95, 0.88, 1.38] })
    .ball(r * 0.82, coat, [0, h * 0.66, d * 0.13], { seg: 8, scale: [1, 0.95, 1] })
    .ball(r * 0.88, coat, [0, h * 0.55, -d * 0.26], { seg: 8 });
  for (const x of [-1, 1]) {
    body.cyl(r * 0.34, r * 0.3, h * 0.44, coat, [x * w * 0.27, 0, d * 0.19], { seg: 7 });
    body.cyl(r * 0.36, r * 0.32, h * 0.44, coat, [x * w * 0.28, 0, -d * 0.3], { seg: 7 });
  }
  const hr = w * 0.27;
  const head = shape()
    .ball(hr, coat, [0, 0, 0], { seg: 10, scale: [1.05, 0.95, 1] })
    .ball(hr * 0.5, pale, [0, -hr * 0.28, hr * 0.8], { seg: 6, scale: [1, 0.8, 1.1] })
    .ball(hr * 0.17, EYE, [0, -hr * 0.16, hr * 1.3], { seg: 4, shade: 0 })
    .ball(hr * 0.32, coat, [hr * 0.72, hr * 0.74, -hr * 0.1], { seg: 5 })
    .ball(hr * 0.32, coat, [-hr * 0.72, hr * 0.74, -hr * 0.1], { seg: 5 })
    .ball(hr * 0.1, EYE, [hr * 0.38, hr * 0.22, hr * 0.86], { seg: 4, shade: 0 })
    .ball(hr * 0.1, EYE, [-hr * 0.38, hr * 0.22, hr * 0.86], { seg: 4, shade: 0 });
  const tail = shape().ball(r * 0.2, coat, [0, r * 0.06, -r * 0.1], { seg: 6, scale: [1, 1, 1.3] });
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'head',
        shape: head,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.66, d * 0.33);
          pose.rot.y = Math.sin(time * 0.35) * 0.3;
          pose.rot.x = 0.1 + Math.sin(time * 0.5) * 0.08;
          pose.rot.z = Math.sin(time * 0.23) * 0.06;
        },
      },
      {
        name: 'tail',
        shape: tail,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.6, -d * 0.46);
          pose.rot.y = Math.sin(time * 3.3) * 0.5;
        },
      },
    ],
  };
};

const snake: Builder = ([w, h, d], look) => {
  const coat = str(look, 'coat', '#6a9a4a');
  const dark = tone(coat, 0.8);
  const br = h * 0.36;
  /** Oś ciała: t = 0 przy ogonie, t = 1 przy szyi. */
  const path = (t: number): [number, number] => [Math.sin(t * TAU * 1.1 + 0.4) * w * 0.3, -d * 0.36 + t * d * 0.62];
  const heading = (t: number): number => {
    const a = path(t - 0.01);
    const b = path(t + 0.01);
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
  };
  const body = shape();
  const count = 10;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const [x, z] = path(t);
    const rr = br * (0.82 + Math.sin(t * Math.PI) * 0.18);
    body.ball(rr, i % 2 ? dark : coat, [x, rr * 0.88, z], { seg: 5, scale: [1, 0.88, 2.3], rot: [0, heading(t), 0] });
  }
  const hr = h * 0.4;
  const head = shape().ball(hr, coat, [0, 0, 0], { seg: 8, scale: [1.15, 0.75, 1.55] });
  for (const x of [-1, 1])
    head.box([hr * 0.22, hr * 0.22, hr * 0.26], EYE, [x * hr * 0.7, hr * 0.22, hr * 0.6], { round: 0, shade: 0 });
  const tongue = shape().box([0.006, 0.003, hr * 1.1], P.red, [0, -hr * 0.2, hr * 2], { round: 0, shade: 0 });
  for (const x of [-1, 1])
    tongue.box([0.005, 0.003, hr * 0.5], P.red, [x * 0.006, -hr * 0.2, hr * 2.7], {
      rot: [0, x * 0.5, 0],
      round: 0,
      shade: 0,
    });
  const tail = shape();
  for (let i = 0; i < 3; i++) {
    const at: V3 = [0, -i * br * 0.14, -br * (0.6 + i * 1.25)];
    tail.ball(br * (0.72 - i * 0.2), i % 2 ? coat : dark, at, { seg: 5, scale: [1, 0.88, 1.9] });
  }
  const [nx, nz] = path(1);
  const [tx, tz] = path(0);
  const neck = heading(1);
  const raise: Motion = (_v, pose, time) => {
    pose.pos.set(nx + Math.sin(neck) * hr * 0.9, br * 1.25, nz + Math.cos(neck) * hr * 0.9);
    pose.rot.y = neck + Math.sin(time * 0.6) * 0.35;
    pose.rot.x = -0.2;
  };
  return {
    parts: [
      { name: 'body', shape: body },
      { name: 'head', shape: head, pose: raise },
      {
        name: 'tongue',
        shape: tongue,
        pose: (v, pose, time) => {
          raise(v, pose, time);
          // Język wysuwa się na chwilę i chowa z powrotem w głowie.
          pose.scale.z = 0.25 + Math.max(0, Math.sin(time * 1.7)) ** 6 * 0.75;
        },
      },
      {
        name: 'tail',
        shape: tail,
        pose: (_v, pose, time) => {
          pose.pos.set(tx, br * 0.8, tz);
          pose.rot.y = heading(0) + Math.sin(time * 1.4) * 0.35;
        },
      },
    ],
  };
};

/** Modele miasta pod kluczem z pola `model` wzorca rzeczy. */
export const TOWN: Readonly<Record<string, Builder>> = {
  house,
  shop,
  restaurant,
  tower,
  school,
  station,
  stairs,
  platform,
  train,
  car,
  parking,
  postbox,
  streetlight,
  bench,
  crossing,
  tree,
  flowerbed,
  grass,
  leaf,
  seed,
  soilbed,
  stone,
  sandcastle,
  campfire,
  mountain,
  island,
  bridge,
  pram,
  dog,
  bird,
  horse,
  bear,
  snake,
};

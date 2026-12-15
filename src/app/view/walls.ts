import type { Simulation } from '../../sim/simulation.ts';
import type { Ground } from '../../sim/types.ts';
import type { Room, Vec3 } from '../../sim/types.ts';
import { P } from '../kit/palette.ts';
import { shape, type Shape } from '../kit/shape.ts';

/**
 * Ściany, podłogi i postument dioramy liczone z prostokątów pokojów. Ściana między dwoma
 * pokojami powstaje raz; drzwi, okna i przejścia wycinają w niej otwory. Każdy odcinek ściany
 * może się osobno opuścić (przekrój domku), żeby kamera zajrzała do środka.
 */
export interface WallSegment {
  id: string;
  /** 'x': ściana biegnie wzdłuż osi X (stałe Z); 'z': wzdłuż osi Z (stałe X). */
  axis: 'x' | 'z';
  fixed: number;
  from: number;
  to: number;
  /** Pokój po stronie mniejszych współrzędnych i po stronie większych; null = na zewnątrz. */
  negative: string | null;
  positive: string | null;
  shape: Shape;
  /** Rzeczy wbudowane w ten odcinek (okna, lustro): opuszczają się razem z nim. */
  attached: string[];
}

export interface Shell {
  floor: Shape;
  segments: WallSegment[];
  beams: Shape;
  /** Granice całej sceny: [minX, minZ, maxX, maxZ]. */
  bounds: [number, number, number, number];
}

const EXTERIOR = 0.14;
const INTERIOR = 0.09;
const EPS = 1e-4;

const FLOORS: Record<string, { color: string; pattern: Ground }> = {
  hall: { color: P.floorStone, pattern: 'stone' },
  kitchen: { color: '#d3ab7a', pattern: 'planks' },
  living: { color: P.floorWood, pattern: 'planks' },
  bath: { color: P.floorTile, pattern: 'tiles' },
  toilet: { color: '#dcd8cc', pattern: 'tiles' },
  bedroom: { color: '#c9a273', pattern: 'planks' },
  study: { color: P.tatami, pattern: 'tatami' },
  balcony: { color: '#a9a69c', pattern: 'deck' },
};

const GROUND_COLOR: Record<Ground, string> = {
  planks: P.floorWood,
  tiles: P.floorTile,
  tatami: P.tatami,
  stone: P.floorStone,
  deck: '#a9a69c',
  asphalt: '#5d6068',
  grass: '#8fb36a',
  water: '#6fb3d6',
  sand: '#e6d3a3',
  paving: '#c9c2b4',
  soil: '#9a7654',
  gravel: '#aaa59b',
  raked: '#d6cfbf',
};

/** Rozrzut bez losowości: ten sam wzór przy każdym uruchomieniu. */
const scatter = (i: number, salt: number): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function floorOf(room: Room, out: Shape): void {
  const [x0, z0, x1, z1] = room.floor;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const style = room.ground
    ? { color: GROUND_COLOR[room.ground], pattern: room.ground }
    : (FLOORS[room.id] ?? { color: P.floorWood, pattern: 'planks' as const });
  const y = room.floorY;
  out.box([w, 0.1, d], style.color, [cx, y - 0.1, cz], { round: 0, shade: 0 });
  const line = (lw: number, ld: number, x: number, z: number, hex: string) =>
    out.box([lw, 0.004, ld], hex, [x, y - 0.002, z], { round: 0, shade: 0 });
  switch (style.pattern) {
    case 'planks':
      for (let z = z0 + 0.16; z < z1 - 0.02; z += 0.16) line(w - 0.02, 0.006, cx, z, '#a9814f');
      for (let i = 0, x = x0 + 0.5; x < x1 - 0.1; x += 0.83, i++)
        for (let z = z0 + (i % 2 ? 0.16 : 0); z < z1 - 0.16; z += 0.32) line(0.006, 0.16, x, z + 0.08, '#a9814f');
      break;
    case 'tiles':
      for (let z = z0 + 0.3; z < z1 - 0.02; z += 0.3) line(w - 0.02, 0.008, cx, z, '#b3bbb9');
      for (let x = x0 + 0.3; x < x1 - 0.02; x += 0.3) line(0.008, d - 0.02, x, cz, '#b3bbb9');
      break;
    case 'stone':
      for (let z = z0 + 0.45; z < z1 - 0.02; z += 0.45) line(w - 0.02, 0.01, cx, z, '#84827a');
      for (let x = x0 + 0.45; x < x1 - 0.02; x += 0.45) line(0.01, d - 0.02, x, cz, '#84827a');
      break;
    case 'tatami': {
      const mat = 0.91;
      for (let z = z0; z < z1 - 0.1; z += mat) line(w, 0.03, cx, Math.max(z, z0 + 0.015), '#3f5a45');
      for (let i = 0, z = z0; z < z1 - 0.1; z += mat, i++)
        for (let x = x0 + (i % 2 ? mat : mat * 2); x < x1 - 0.1; x += mat * 2)
          line(0.03, Math.min(mat, z1 - z), x, z + Math.min(mat, z1 - z) / 2, '#3f5a45');
      break;
    }
    case 'raked':
      for (let z = z0 + 0.22; z < z1 - 0.1; z += 0.22) line(w - 0.2, 0.05, cx, z, '#c3bbaa');
      break;
    case 'deck':
      for (let x = x0 + 0.14; x < x1 - 0.02; x += 0.14) line(0.008, d - 0.02, x, cz, '#8d8a80');
      break;
    case 'asphalt': {
      // Przerywana linia środkiem dłuższej osi.
      const alongX = w >= d;
      for (let t = 0.6; t < (alongX ? w : d) - 0.6; t += 1.6)
        line(alongX ? 0.8 : 0.1, alongX ? 0.1 : 0.8, alongX ? x0 + t + 0.4 : cx, alongX ? cz : z0 + t + 0.4, '#e9e4d2');
      break;
    }
    case 'paving':
      for (let z = z0 + 0.6; z < z1 - 0.02; z += 0.6) line(w - 0.02, 0.012, cx, z, '#aaa294');
      for (let x = x0 + 0.6; x < x1 - 0.02; x += 0.6) line(0.012, d - 0.02, x, cz, '#aaa294');
      break;
    case 'grass':
    case 'sand':
    case 'soil':
    case 'gravel': {
      // Plamy o innym odcieniu: trawa, piasek i ziemia nie są jednolitą płytą.
      const tone = { grass: '#7fa65c', sand: '#d9c592', soil: '#8a6848', gravel: '#98938a' }[style.pattern];
      const count = Math.min(90, Math.round(w * d * 0.9));
      for (let i = 0; i < count; i++) {
        const r = 0.12 + scatter(i, 3) * 0.28;
        out.cyl(
          r,
          r,
          0.004,
          tone,
          [x0 + r + scatter(i, 1) * (w - 2 * r), y - 0.002, z0 + r + scatter(i, 2) * (d - 2 * r)],
          { seg: 7, shade: 0 },
        );
      }
      break;
    }
    case 'water':
      for (let i = 0; i < Math.min(40, Math.round(w * d * 0.5)); i++)
        line(
          0.3 + scatter(i, 5) * 0.5,
          0.025,
          x0 + 0.5 + scatter(i, 1) * (w - 1),
          z0 + 0.2 + scatter(i, 2) * (d - 0.4),
          '#a9d6ec',
        );
      break;
  }
}

interface Opening {
  from: number;
  to: number;
  bottom: number;
  top: number;
  /** Przejście bez drzwi dostaje drewnianą opaskę. */
  trim: boolean;
}

interface Edge {
  axis: 'x' | 'z';
  fixed: number;
  from: number;
  to: number;
  room: string;
  /** Po której stronie ściany leży pokój. */
  side: 'negative' | 'positive';
}

export function buildShell(sim: Simulation): Shell {
  const rooms = sim.roomList();
  const height = sim.scene.wallHeight ?? 0;
  const floor = shape();
  const beams = shape();
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const room of rooms) {
    floorOf(room, floor);
    bounds[0] = Math.min(bounds[0], room.floor[0]);
    bounds[1] = Math.min(bounds[1], room.floor[1]);
    bounds[2] = Math.max(bounds[2], room.floor[2]);
    bounds[3] = Math.max(bounds[3], room.floor[3]);
  }
  // Postument: diorama stoi na drewnianej podstawie, jak model kolekcjonerski.
  const bw = bounds[2] - bounds[0] + 1.1;
  const bd = bounds[3] - bounds[1] + 1.1;
  const bx = (bounds[0] + bounds[2]) / 2;
  const bz = (bounds[1] + bounds[3]) / 2;
  floor
    .box([bw - 0.5, 0.12, bd - 0.5], '#6f6a60', [bx, -0.22, bz], { round: 0.03, shade: 0 })
    .box([bw, 0.26, bd], '#3a2a20', [bx, -0.48, bz], { round: 0.09 })
    .box([bw + 0.16, 0.08, bd + 0.16], '#2a1e17', [bx, -0.56, bz], { round: 0.04 });

  const segments: WallSegment[] = [];
  if (height > 0) {
    const edges: Edge[] = [];
    for (const room of rooms) {
      if (room.outdoor) continue;
      const [x0, z0, x1, z1] = room.floor;
      edges.push({ axis: 'x', fixed: z0, from: x0, to: x1, room: room.id, side: 'positive' });
      edges.push({ axis: 'x', fixed: z1, from: x0, to: x1, room: room.id, side: 'negative' });
      edges.push({ axis: 'z', fixed: x0, from: z0, to: z1, room: room.id, side: 'positive' });
      edges.push({ axis: 'z', fixed: x1, from: z0, to: z1, room: room.id, side: 'negative' });
    }
    const lines = new Map<string, Edge[]>();
    for (const edge of edges) {
      const key = `${edge.axis}:${edge.fixed.toFixed(3)}`;
      lines.set(key, [...(lines.get(key) ?? []), edge]);
    }
    for (const [key, onLine] of lines) {
      const cuts = [...new Set(onLine.flatMap((e) => [e.from, e.to]))].sort((a, b) => a - b);
      let current: WallSegment | null = null;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i]!;
        const b = cuts[i + 1]!;
        const mid = (a + b) / 2;
        const covering = onLine.filter((e) => e.from < mid && e.to > mid);
        if (!covering.length) {
          current = null;
          continue;
        }
        const negative = covering.find((e) => e.side === 'negative')?.room ?? null;
        const positive = covering.find((e) => e.side === 'positive')?.room ?? null;
        if (current && current.negative === negative && current.positive === positive && Math.abs(current.to - a) < EPS)
          current.to = b;
        else {
          const first = onLine[0]!;
          current = {
            id: `${key}:${a.toFixed(2)}`,
            axis: first.axis,
            fixed: first.fixed,
            from: a,
            to: b,
            negative,
            positive,
            shape: shape(),
            attached: [],
          };
          segments.push(current);
        }
      }
    }
    for (const segment of segments) wallOf(sim, segment, height);

    // Belka pod sufitem w każdym pokoju ze światłem: lampa ma na czym wisieć, choć sufitu nie ma.
    for (const room of rooms) {
      const lamp = sim.entity(room.light);
      if (!lamp || room.outdoor) continue;
      const [x0, z0, x1, z1] = room.floor;
      const top = lamp.pos[1] + sim.archetype(lamp).size[1];
      if (x1 - x0 <= z1 - z0)
        beams.box([x1 - x0, 0.1, 0.09], P.woodDark, [(x0 + x1) / 2, top, lamp.pos[2]], { round: 0.01 });
      else beams.box([0.09, 0.1, z1 - z0], P.woodDark, [lamp.pos[0], top, (z0 + z1) / 2], { round: 0.01 });
    }
  }

  // Balustrada wokół miejsc na zewnątrz, tam gdzie nie przylegają do ściany.
  for (const room of rooms) {
    if (!room.outdoor || !room.railing) continue;
    const [x0, z0, x1, z1] = room.floor;
    const sides: Array<[number, number, number, number]> = [
      [x0, z1, x1, z1],
      [x0, z0, x0, z1],
      [x1, z0, x1, z1],
    ];
    for (const [ax, az, bx2, bz2] of sides) {
      const along = Math.hypot(bx2 - ax, bz2 - az);
      const isX = Math.abs(bz2 - az) < EPS;
      floor.box(isX ? [along, 0.05, 0.05] : [0.05, 0.05, along], P.steelDark, [(ax + bx2) / 2, 0.95, (az + bz2) / 2], {
        round: 0.012,
      });
      for (let t = 0; t <= along + EPS; t += along / Math.max(2, Math.round(along / 0.18))) {
        floor.box([0.02, 0.95, 0.02], P.steelDark, [isX ? ax + t : ax, 0, isX ? az : az + t], { round: 0 });
      }
    }
  }
  return { floor, segments, beams, bounds };
}

function wallOf(sim: Simulation, segment: WallSegment, height: number): void {
  const exterior = !segment.negative || !segment.positive;
  const thick = exterior ? EXTERIOR : INTERIOR;
  const openings: Opening[] = [];
  const along = (pos: Vec3) => (segment.axis === 'x' ? pos[0] : pos[2]);
  const across = (pos: Vec3) => (segment.axis === 'x' ? pos[2] : pos[0]);
  const onLine = (pos: Vec3) =>
    Math.abs(across(pos) - segment.fixed) < 0.08 && along(pos) > segment.from - EPS && along(pos) < segment.to + EPS;

  for (const entity of sim.entities()) {
    const kind = sim.archetype(entity);
    if (entity.anchor || !onLine(entity.pos)) {
      // Rzecz wisząca na tej ścianie (lustro, klimatyzator, ręcznik) opuszcza się razem z nią.
      const near =
        Math.abs(across(entity.pos) - segment.fixed) < 0.3 &&
        along(entity.pos) > segment.from &&
        along(entity.pos) < segment.to;
      if (!entity.anchor && near && entity.pos[1] > 0.5 && !sim.has(entity, 'light')) segment.attached.push(entity.id);
      continue;
    }
    if (kind.model === 'door' || (kind.model === 'window' && kind.look?.tall === true)) {
      const half = kind.size[0] / 2 + 0.07;
      openings.push({
        from: along(entity.pos) - half,
        to: along(entity.pos) + half,
        bottom: 0,
        top: kind.size[1] + 0.07,
        trim: false,
      });
    } else if (kind.model === 'window') {
      const half = kind.size[0] / 2 + 0.04;
      openings.push({
        from: along(entity.pos) - half,
        to: along(entity.pos) + half,
        bottom: entity.pos[1] - 0.03,
        top: entity.pos[1] + kind.size[1] + 0.02,
        trim: false,
      });
      segment.attached.push(entity.id);
    } else if (entity.pos[1] > 0.5) segment.attached.push(entity.id);
  }
  for (const id of [segment.negative, segment.positive]) {
    for (const way of sim.room(id ?? undefined)?.doors ?? []) {
      if (way.door || !onLine(way.at)) continue;
      const c = along(way.at);
      if (!openings.some((o) => c > o.from && c < o.to))
        openings.push({ from: c - 0.55, to: c + 0.55, bottom: 0, top: 2.08, trim: true });
    }
  }
  openings.sort((a, b) => a.from - b.from);

  const s = segment.shape;
  const color = exterior ? P.wallWarm : '#f1e9d8';
  const piece = (from: number, to: number, bottom: number, top: number) => {
    if (to - from < 0.01 || top - bottom < 0.01) return;
    const len = to - from;
    const mid = (from + to) / 2;
    const size: Vec3 = segment.axis === 'x' ? [len, top - bottom, thick] : [thick, top - bottom, len];
    const at: Vec3 = segment.axis === 'x' ? [mid, bottom, segment.fixed] : [segment.fixed, bottom, mid];
    s.box(size, color, at, { round: 0, shade: 0.1 });
    if (top >= height - EPS) {
      const cap: Vec3 = segment.axis === 'x' ? [len, 0.025, thick + 0.004] : [thick + 0.004, 0.025, len];
      s.box(cap, P.wallEdge, [at[0], height - 0.02, at[2]], { round: 0, shade: 0 });
    }
    if (bottom <= EPS) {
      const skirt: Vec3 = segment.axis === 'x' ? [len, 0.08, thick + 0.014] : [thick + 0.014, 0.08, len];
      s.box(skirt, P.woodMid, [at[0], 0, at[2]], { round: 0, shade: 0 });
    }
  };
  // Narożniki: ściana zewnętrzna wychodzi poza swój odcinek o pół grubości, żeby rogi się domykały.
  const start = segment.from - (exterior ? EXTERIOR / 2 : 0);
  const end = segment.to + (exterior ? EXTERIOR / 2 : 0);
  let cursor = start;
  for (const o of openings) {
    piece(cursor, o.from, 0, height);
    piece(o.from, o.to, 0, o.bottom);
    piece(o.from, o.to, o.top, height);
    if (o.trim) {
      const post: Vec3 = segment.axis === 'x' ? [0.06, o.top, thick + 0.03] : [thick + 0.03, o.top, 0.06];
      const lintel: Vec3 =
        segment.axis === 'x' ? [o.to - o.from, 0.06, thick + 0.03] : [thick + 0.03, 0.06, o.to - o.from];
      const mid = (o.from + o.to) / 2;
      const p = (c: number): Vec3 => (segment.axis === 'x' ? [c, 0, segment.fixed] : [segment.fixed, 0, c]);
      s.box(post, P.woodDark, p(o.from + 0.03), { round: 0.006 }).box(post, P.woodDark, p(o.to - 0.03), {
        round: 0.006,
      });
      const lp = p(mid);
      s.box(lintel, P.woodDark, [lp[0], o.top - 0.06, lp[2]], { round: 0.006 });
    }
    cursor = o.to;
  }
  piece(cursor, end, 0, height);
}

/** Środek odcinka ściany na wysokości podłogi. */
export function segmentCentre(segment: WallSegment): Vec3 {
  const mid = (segment.from + segment.to) / 2;
  return segment.axis === 'x' ? [mid, 0, segment.fixed] : [segment.fixed, 0, mid];
}

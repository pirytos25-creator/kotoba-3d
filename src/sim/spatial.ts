import type { Simulation } from './simulation.ts';
import { rotate } from './simulation.ts';
import type { Entity, Failure, Vec3 } from './types.ts';

/**
 * Relacje przestrzenne liczone ze stanu świata. Zdanie „ringo wa teeburu no ue ni arimasu”
 * jest prawdziwe wtedy i tylko wtedy, gdy `holds` zwraca true; to samo sprawdzenie ocenia
 * ustawienie rzeczy przez gracza.
 */
export const RELATIONS = [
  'on',
  'under',
  'in',
  'outside',
  'front',
  'behind',
  'beside',
  'near',
  'left',
  'right',
  'between',
] as const;
export type Relation = (typeof RELATIONS)[number];

const NEAR = 1.2;
const BESIDE_GAP = 0.45;

const footprint = (sim: Simulation, entity: Entity): { halfX: number; halfZ: number; height: number } => {
  const [w, h, d] = sim.archetype(entity).size;
  // Obrót o ćwierć obrotu zamienia szerokość z głębokością; pośrednie kąty przybliża większy wymiar.
  const quarter = Math.abs(Math.sin(entity.yaw));
  const halfX = (w * (1 - quarter) + d * quarter) / 2;
  const halfZ = (d * (1 - quarter) + w * quarter) / 2;
  return { halfX, halfZ, height: h };
};

/** Położenie `a` względem `b` w układzie `b` (X w prawo rzeczy, Z do przodu rzeczy). */
function localOffset(a: Entity, b: Entity): Vec3 {
  return rotate([a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]], -b.yaw);
}

const overlapsXZ = (sim: Simulation, a: Entity, b: Entity, slack = 0): boolean => {
  const fb = footprint(sim, b);
  return Math.abs(a.pos[0] - b.pos[0]) <= fb.halfX + slack && Math.abs(a.pos[2] - b.pos[2]) <= fb.halfZ + slack;
};

const gapXZ = (sim: Simulation, a: Entity, b: Entity): number => {
  const fa = footprint(sim, a);
  const fb = footprint(sim, b);
  const dx = Math.max(0, Math.abs(a.pos[0] - b.pos[0]) - fa.halfX - fb.halfX);
  const dz = Math.max(0, Math.abs(a.pos[2] - b.pos[2]) - fa.halfZ - fb.halfZ);
  return Math.hypot(dx, dz);
};

/** Czy `a` jest w relacji do `b` (dla „between” potrzebna jest trzecia rzecz `c`). */
export function holds(sim: Simulation, a: Entity, relation: Relation, b: Entity, c?: Entity): boolean {
  if (a.gone || b.gone || a.id === b.id) return false;
  const local = localOffset(a, b);
  const fb = footprint(sim, b);
  switch (relation) {
    case 'on': {
      if (a.anchor?.relation === 'on' && a.anchor.host === b.id) return true;
      if (a.anchor) return false;
      const top = sim.topOf(b);
      return overlapsXZ(sim, a, b) && Math.abs(a.pos[1] - top) < 0.08;
    }
    case 'in': {
      if (a.anchor?.relation === 'in' && a.anchor.host === b.id) return true;
      return false;
    }
    case 'outside':
      return !(a.anchor?.relation === 'in' && a.anchor.host === b.id) && a.room !== b.id;
    case 'under':
      return (
        !a.anchor &&
        overlapsXZ(sim, a, b) &&
        a.pos[1] + sim.archetype(a).size[1] <= sim.topOf(b) + 0.02 &&
        a.pos[1] < b.pos[1] + fb.height * 0.6
      );
    case 'beside':
      return (
        a.room === b.room && !anchoredTo(a, b) && gapXZ(sim, a, b) <= BESIDE_GAP && Math.abs(a.pos[1] - b.pos[1]) < 0.6
      );
    case 'near':
      return a.room === b.room && gapXZ(sim, a, b) <= NEAR;
    case 'front':
      return (
        a.room === b.room &&
        !anchoredTo(a, b) &&
        local[2] > 0 &&
        Math.abs(local[0]) <= Math.max(fb.halfX, 0.3) + 0.25 &&
        gapXZ(sim, a, b) <= NEAR
      );
    case 'behind':
      return (
        a.room === b.room &&
        !anchoredTo(a, b) &&
        local[2] < 0 &&
        Math.abs(local[0]) <= Math.max(fb.halfX, 0.3) + 0.25 &&
        gapXZ(sim, a, b) <= NEAR
      );
    case 'right':
      // Prawa strona widziana przez patrzącego na przód rzeczy: jej własne lewo.
      return (
        a.room === b.room &&
        !anchoredTo(a, b) &&
        local[0] < 0 &&
        Math.abs(local[2]) <= Math.max(fb.halfZ, 0.3) + 0.25 &&
        gapXZ(sim, a, b) <= NEAR
      );
    case 'left':
      return (
        a.room === b.room &&
        !anchoredTo(a, b) &&
        local[0] > 0 &&
        Math.abs(local[2]) <= Math.max(fb.halfZ, 0.3) + 0.25 &&
        gapXZ(sim, a, b) <= NEAR
      );
    case 'between': {
      if (!c || c.gone) return false;
      const abx = c.pos[0] - b.pos[0];
      const abz = c.pos[2] - b.pos[2];
      const length2 = abx * abx + abz * abz;
      if (length2 < 0.01) return false;
      const t = ((a.pos[0] - b.pos[0]) * abx + (a.pos[2] - b.pos[2]) * abz) / length2;
      if (t <= 0.15 || t >= 0.85) return false;
      const px = b.pos[0] + abx * t;
      const pz = b.pos[2] + abz * t;
      return Math.hypot(a.pos[0] - px, a.pos[2] - pz) <= 0.4;
    }
  }
}

const anchoredTo = (a: Entity, b: Entity): boolean => a.anchor?.host === b.id;

/** Wszystkie relacje, które teraz zachodzą między `a` i `b`. */
export function relationsBetween(sim: Simulation, a: Entity, b: Entity): Relation[] {
  return RELATIONS.filter((relation) => relation !== 'between' && relation !== 'outside' && holds(sim, a, relation, b));
}

/**
 * Ustawia `a` tak, żeby relacja do `b` zaszła. Zwraca przyczynę, jeśli się nie da
 * (np. włożyć do zamkniętej lodówki).
 */
export function place(sim: Simulation, a: Entity, relation: Relation, b: Entity, c?: Entity): Failure | null {
  if (a.id === b.id) return { code: 'blocked', reason: 'Rzeczy nie da się ustawić względem niej samej.' };
  if (relation === 'on') {
    if (!sim.has(b, 'surface')) return { code: 'wrong-target', action: 'put', target: b.id };
    return sim.move(a.id, { on: b.id });
  }
  if (relation === 'in') {
    if (!sim.has(b, 'container')) return { code: 'wrong-target', action: 'put', target: b.id };
    return sim.move(a.id, { in: b.id });
  }
  const fa = footprint(sim, a);
  const fb = footprint(sim, b);
  const floorY = sim.room(b.room)?.floorY ?? 0;
  const base: Vec3 = [b.pos[0], b.anchor ? b.pos[1] : floorY, b.pos[2]];
  const side = (local: Vec3): Vec3 => {
    const off = rotate(local, b.yaw);
    return [base[0] + off[0], base[1], base[2] + off[2]];
  };
  const reachX = sim.archetype(b).size[0] / 2 + Math.max(fa.halfX, fa.halfZ) + 0.18;
  const reachZ = sim.archetype(b).size[2] / 2 + Math.max(fa.halfX, fa.halfZ) + 0.18;
  let pos: Vec3;
  switch (relation) {
    case 'under':
      if (sim.archetype(a).size[1] > sim.topOf(b) - floorY - 0.04)
        return { code: 'blocked', reason: 'Ta rzecz jest za wysoka, żeby zmieścić się pod spodem.' };
      pos = [b.pos[0], floorY, b.pos[2]];
      break;
    case 'front':
      pos = side([0, 0, reachZ]);
      break;
    case 'behind':
      pos = side([0, 0, -reachZ]);
      break;
    case 'left':
      pos = side([reachX, 0, 0]);
      break;
    case 'right':
    case 'beside':
      pos = side([-reachX, 0, 0]);
      break;
    case 'near':
      pos = side([-reachX - 0.3, 0, reachZ * 0.5]);
      break;
    case 'outside':
      pos = side([0, 0, reachZ + 0.3]);
      break;
    case 'between':
      if (!c) return { code: 'needs-target', action: 'put' };
      pos = [(b.pos[0] + c.pos[0]) / 2, floorY, (b.pos[2] + c.pos[2]) / 2];
      break;
  }
  void fb;
  return sim.move(a.id, { pos });
}

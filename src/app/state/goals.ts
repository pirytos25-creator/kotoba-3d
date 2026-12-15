import type { WorldGoal } from '../../learning/contract.ts';
import type { Simulation } from '../../sim/simulation.ts';
import type { ActionRequest, Anchor } from '../../sim/types.ts';

/**
 * Sprawdzanie zadań wykonywanych w świecie. Generator ćwiczeń podaje cel jako dane, a tutaj
 * zapada decyzja, czy to, co gracz właśnie zrobił, cel spełnia, mija się z nim, czy jeszcze
 * niczego nie rozstrzyga. Czyste funkcje nad stanem symulacji.
 */

/** Co zaszło w świecie od początku zadania. */
export type Deed =
  | { type: 'selected'; entity: string }
  | { type: 'acted'; request: ActionRequest }
  | { type: 'moved'; entity: string }
  /** Gracz sam zgłasza, że skończył (zegar, liczenie). */
  | { type: 'declared' };

export type GoalCheck = 'met' | 'missed' | 'open';

/** Stan zapamiętany na początku zadania, żeby odróżnić zmianę od tego, co już było. */
export interface Baseline {
  anchors: Record<string, string>;
}

const anchorKey = (anchor: Anchor | null): string => (anchor ? `${anchor.relation}:${anchor.host}` : 'floor');

export function baselineOf(goals: readonly WorldGoal[], sim: Simulation): Baseline {
  const anchors: Record<string, string> = {};
  for (const goal of goals)
    if (goal.type === 'place') anchors[goal.entity] = anchorKey(sim.entity(goal.entity)?.anchor ?? null);
  return { anchors };
}

/** Odległość dwóch pór na tarczy doby w minutach. */
const clockGap = (a: number, b: number): number => {
  const gap = Math.abs(a - b) % 1440;
  return Math.min(gap, 1440 - gap);
};

/** Czy stan świata spełnia cel, niezależnie od tego, jak do niego doszło. */
export function holds(goal: WorldGoal, sim: Simulation): boolean {
  switch (goal.type) {
    case 'state':
      return goal.entities.some((id) => sim.entity(id)?.state[goal.key] === goal.value);
    case 'place': {
      const anchor = sim.entity(goal.entity)?.anchor;
      return (
        (goal.relation === 'on' || goal.relation === 'in') &&
        anchorKey(anchor ?? null) === `${goal.relation}:${goal.host}`
      );
    }
    case 'count':
      return (
        sim.entities().filter((e) => e.kind === goal.kind && (!goal.host || e.anchor?.host === goal.host)).length ===
        goal.count
      );
    case 'calendar':
      return sim.world.env.weekday === goal.weekday;
    case 'clock': {
      const minute = sim.world.env.minute;
      return [goal.minute, ...(goal.alsoMinute === undefined ? [] : [goal.alsoMinute])].some(
        (wanted) => clockGap(minute, wanted) <= goal.tolerance,
      );
    }
    case 'select':
    case 'action':
      return false;
  }
}

/**
 * Ocenia jedno zdarzenie względem celu. `open` znaczy: to jeszcze nie odpowiedź (postać dopiero
 * wzięła rzecz do ręki, gracz zaznaczył coś przy zadaniu, które zaznaczenia nie ocenia).
 */
export function checkGoal(goal: WorldGoal, deed: Deed, sim: Simulation, baseline: Baseline): GoalCheck {
  switch (goal.type) {
    case 'select':
      if (deed.type !== 'selected') return 'open';
      return goal.entities.includes(deed.entity) ? 'met' : 'missed';
    case 'action': {
      if (deed.type !== 'acted') return 'open';
      const { action, object } = deed.request;
      const onRight = goal.objects.length === 0 || (object !== undefined && goal.objects.includes(object));
      return action === goal.action && onRight ? 'met' : 'missed';
    }
    case 'state':
      if (deed.type !== 'acted') return 'open';
      return holds(goal, sim) ? 'met' : 'missed';
    case 'place': {
      if (deed.type !== 'acted' && deed.type !== 'moved') return 'open';
      const anchor = sim.entity(goal.entity)?.anchor ?? null;
      // Rzecz w ręce postaci jest w drodze; ta sama pozycja co na początku to nie odpowiedź.
      if (anchor?.relation === 'held' || anchorKey(anchor) === baseline.anchors[goal.entity]) return 'open';
      return holds(goal, sim) ? 'met' : 'missed';
    }
    case 'count':
    case 'clock':
    case 'calendar':
      if (deed.type !== 'declared') return 'open';
      return holds(goal, sim) ? 'met' : 'missed';
  }
}

/** Czy cel rozstrzyga dopiero zgłoszenie gracza, a nie samo zdarzenie w świecie. */
export const needsDeclaration = (goal: WorldGoal): boolean =>
  goal.type === 'clock' || goal.type === 'count' || goal.type === 'calendar';

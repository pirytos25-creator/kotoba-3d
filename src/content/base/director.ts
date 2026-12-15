import type { Placement, Simulation } from '../../sim/simulation.ts';
import type { Environment } from '../../sim/types.ts';
import { flagSpot, lanternSpot, ringRoom, SIGN_DEEDS, STONES, stoneSpot, TRAY, type Deed } from './clock.ts';
import { isDark } from './sky.ts';

/**
 * Reżyser otoczenia: to, co świat robi sam, gdy zmienia się pora dnia, data albo pogoda: latarnie,
 * znaki dni i miesięcy, słońce i księżyc na łuku. Jego zmiany nie trafiają do historii cofania.
 */

/** Słońce stoi nad horyzontem od szóstej do osiemnastej; resztę doby świeci księżyc. */
const isDay = (env: Environment): boolean => env.minute >= 6 * 60 && env.minute < 18 * 60;

/** Ile kamieni leży teraz na tacy. Kamień wyniesiony ręką gracza przestaje się liczyć. */
export const stonesOnTray = (sim: Simulation): number =>
  STONES.filter((id) => sim.entity(id)?.anchor?.host === TRAY).length;

const holds = (deed: Deed, env: Environment, stones: number): boolean | null => {
  if (deed.type === 'count') return deed.count === stones;
  if (deed.type !== 'env') return null;
  return Object.entries(deed.env).every(([key, value]) => env[key as keyof Environment] === value);
};

const wrap = (value: number, round: number): number => ((value % round) + round) % round;

/** Latarnie dni i chorągwie miesięcy: o ile kroków od „dziś” stoi każda. */
const DAY_MARKS: Readonly<Record<string, number>> = { yesterday: -1, today: 0, tomorrow: 1, 'day-after': 2 };
const MONTH_MARKS: Readonly<Record<string, number>> = { 'last-month': -1, 'this-month': 0, 'next-month': 1 };

export function direct(sim: Simulation): void {
  const { env } = sim.world;
  const dark = isDark(env);
  const stones = sim.entity(TRAY) ? stonesOnTray(sim) : 0;
  const moves: Placement[] = [];
  for (const entity of sim.entities()) {
    const { id, kind } = entity;
    if (sim.has(entity, 'dusk-light')) sim.setState(id, 'on', dark, false);
    if (!sim.has(entity, 'sign')) continue;
    const deed = SIGN_DEEDS[kind]?.[0]?.deed;
    const now = deed ? holds(deed, env, stones) : null;
    if (now !== null) sim.setState(id, 'on', now, false);
    if (kind === 'sun' || kind === 'moon') sim.setState(id, 'hidden', (kind === 'sun') !== isDay(env), false);
    const day = DAY_MARKS[kind];
    const month = MONTH_MARKS[kind];
    const pos =
      day !== undefined
        ? lanternSpot(wrap(env.weekday + day, 7))
        : month !== undefined
          ? flagSpot(wrap(env.month - 1 + month, 12) + 1)
          : null;
    if (pos) moves.push({ id, pos, room: ringRoom(pos) });
  }
  sim.arrange(moves);
}

/**
 * Reżyser na stałe: patrzy na świat po każdej zmianie i poprawia otoczenie, gdy zmieniło się coś, co go
 * obchodzi. Dzięki temu latarnie gasną o świcie także wtedy, gdy czas płynie sam.
 */
export function attend(sim: Simulation): () => void {
  let seen = '';
  const look = (): void => {
    const { env } = sim.world;
    const now = [env.weekday, env.month, isDark(env), isDay(env), sim.entity(TRAY) ? stonesOnTray(sim) : 0].join('|');
    if (now === seen) return;
    seen = now;
    direct(sim);
  };
  look();
  return sim.subscribe(look);
}

/** Kładzie na tacy dokładnie tyle kamieni; pozostałe znikają. */
export function layStones(sim: Simulation, count: number): void {
  sim.arrange(STONES.map((id, i) => ({ id, gone: i >= count, on: TRAY, pos: stoneSpot(i) })));
}

/** Wykonuje to, co obiecuje przycisk na karcie znaku. Zwraca false, gdy nic się nie zmieniło. */
export function doDeed(sim: Simulation, deed: Deed): boolean {
  const { env } = sim.world;
  switch (deed.type) {
    case 'env':
      if (holds(deed, env, 0)) return false;
      sim.checkpointSky();
      sim.setEnvironment(deed.env);
      break;
    case 'minutes':
      sim.checkpointSky();
      sim.shiftTime(deed.by);
      break;
    case 'months':
      sim.checkpointSky();
      sim.setEnvironment({ month: wrap(env.month - 1 + deed.by, 12) + 1 });
      break;
    case 'count':
    case 'stones': {
      const now = stonesOnTray(sim);
      const goal = deed.type === 'count' ? deed.count : now + deed.by;
      if (goal === now || goal < 0 || goal > STONES.length) return false;
      sim.checkpoint();
      layStones(sim, goal);
    }
  }
  direct(sim);
  return true;
}

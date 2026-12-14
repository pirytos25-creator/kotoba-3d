import type { Simulation } from '../../sim/simulation.ts';
import { isDark } from './sky.ts';

/**
 * Reżyser otoczenia: to, co świat robi sam, gdy zmienia się pora dnia albo pogoda.
 * Wywoływany po każdej zmianie nieba; zmiany nie trafiają do historii cofania.
 */
export function direct(sim: Simulation): void {
  const dark = isDark(sim.world.env);
  for (const entity of Object.values(sim.world.entities))
    if (sim.has(entity, 'dusk-light')) sim.setState(entity.id, 'on', dark, false);
}

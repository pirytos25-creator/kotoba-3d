import type { Archetype } from '../../sim/types.ts';
import { CLOCK } from './clock.ts';
import { CLOCK_SIGNS } from './clock-signs.ts';
import { loadGlb } from './glb.ts';
import { FOOD } from './food.ts';
import { KITCHEN } from './kitchen.ts';
import { ANIMALS, person } from './people.ts';
import { ROOMS } from './rooms.ts';
import { STRUCTURE } from './structure.ts';
import { TOWN } from './town.ts';
import type { Builder, ModelDef } from './types.ts';

/** Wszystkie modele budowane w kodzie, pod kluczem z pola `model` wzorca rzeczy. */
export const BUILDERS: Readonly<Record<string, Builder>> = {
  ...STRUCTURE,
  ...KITCHEN,
  ...FOOD,
  ...ROOMS,
  ...ANIMALS,
  ...TOWN,
  ...CLOCK,
  ...CLOCK_SIGNS,
  person,
};

/** Buduje model każdego wzorca. Zwraca mapę pod kluczem wzorca (`Archetype.key`). */
export async function buildModels(archetypes: readonly Archetype[]): Promise<Map<string, ModelDef>> {
  const models = new Map<string, ModelDef>();
  await Promise.all(
    archetypes.map(async (kind) => {
      if (kind.model.startsWith('glb:')) models.set(kind.key, await loadGlb(kind.model.slice(4)));
      else {
        const builder = BUILDERS[kind.model];
        if (!builder) throw new Error(`Wzorzec ${kind.key} wskazuje nieznany model ${kind.model}`);
        models.set(kind.key, builder(kind.size, kind.look ?? {}));
      }
    }),
  );
  return models;
}

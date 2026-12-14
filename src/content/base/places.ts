import type { Archetype, SceneDef } from '../../sim/types.ts';
import { HOME_ARCHETYPES, HOME_SCENE } from './home.ts';
import { TOWN_ARCHETYPES, TOWN_SCENE } from './town.ts';

/** Miejsce świata: scena z własnym zestawem wzorców rzeczy. */
export interface PlaceDef {
  id: string;
  scene: SceneDef;
  archetypes: readonly Archetype[];
}

/** Miejsca świata podstawowego (Tom I), w kolejności zwiedzania. */
export const BASE_PLACES: readonly PlaceDef[] = [
  { id: HOME_SCENE.id, scene: HOME_SCENE, archetypes: HOME_ARCHETYPES },
  { id: TOWN_SCENE.id, scene: TOWN_SCENE, archetypes: TOWN_ARCHETYPES },
];

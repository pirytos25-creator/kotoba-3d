import type { StateValue } from '../../sim/types.ts';
import type { ExtraNames } from '../kit.ts';
import { BASE_ACTIONS, BASE_SITUATIONAL } from './actions.ts';
import { BASE_PLACES } from './places.ts';
import { BASE_PROPERTIES } from './properties.ts';
import { BASE_SKY_WORDS } from './sky.ts';

/** Gdzie w świecie da się zobaczyć rzecz albo miejsce. */
export interface Spot {
  place: string;
  entity: string | null;
  room: string | null;
}

/** Sposób, w jaki hasło istnieje w świecie: to jest cel „portalu” ze słownika do sceny. */
export type Manifestation =
  | { kind: 'thing'; spot: Spot }
  | { kind: 'place'; spot: Spot }
  | { kind: 'action'; action: string; spot: Spot | null }
  | { kind: 'situation'; spot: Spot }
  | { kind: 'sky' }
  | { kind: 'property'; key: string; value: StateValue; spot: Spot | null };

export const MANIFESTATION_LABEL: Record<Manifestation['kind'], string> = {
  thing: 'rzecz',
  place: 'miejsce',
  action: 'czynność',
  situation: 'czynność sytuacyjna',
  sky: 'niebo',
  property: 'cecha',
};

/**
 * Spis wszystkiego, co świat podstawowy pokazuje, pod identyfikatorem hasła.
 * Liczy sam zapis treści, więc raport pokrycia i atlas słów mówią to samo.
 */
export function buildManifest(extra: Readonly<Record<string, ExtraNames>> = {}): Map<string, Manifestation[]> {
  const out = new Map<string, Manifestation[]>();
  const add = (id: string | null | undefined, how: Manifestation) => {
    if (!id) return;
    const list = out.get(id);
    if (list) list.push(how);
    else out.set(id, [how]);
  };

  for (const place of BASE_PLACES) {
    const first = new Map<string, { id: string; room: string }>();
    for (const entity of place.scene.entities)
      if (!first.has(entity.kind)) first.set(entity.kind, { id: entity.id, room: entity.room });
    for (const kind of place.archetypes) {
      const entity = first.get(kind.key);
      if (!entity) continue;
      const spot: Spot = { place: place.id, entity: entity.id, room: entity.room };
      const more = extra[place.id]?.kinds?.[kind.key] ?? [];
      for (const noun of [kind.noun, ...(kind.alsoNouns ?? []), ...more]) add(noun, { kind: 'thing', spot });
    }
    add(place.scene.noun, { kind: 'place', spot: { place: place.id, entity: null, room: null } });
    for (const room of place.scene.rooms)
      for (const noun of [room.noun, ...(room.alsoNouns ?? []), ...(extra[place.id]?.rooms?.[room.id] ?? [])])
        add(noun, { kind: 'place', spot: { place: place.id, entity: null, room: room.id } });
  }

  /** Pierwsza rzecz świata, która spełnia warunek: przykład dla czynności i cech. */
  const example = (fits: (traits: readonly string[], state: Readonly<Record<string, StateValue>>) => boolean) => {
    for (const place of BASE_PLACES) {
      const kinds = new Map(place.archetypes.map((kind) => [kind.key, kind]));
      for (const entity of place.scene.entities) {
        const kind = kinds.get(entity.kind);
        if (kind && fits(kind.traits, { ...kind.state, ...entity.state }))
          return { place: place.id, entity: entity.id, room: entity.room } satisfies Spot;
      }
    }
    return null;
  };

  for (const action of BASE_ACTIONS) {
    const wanted = action.object?.traits ?? [];
    const spot = wanted.length ? example((traits) => wanted.some((trait) => traits.includes(trait))) : null;
    for (const verb of action.verbs) add(verb, { kind: 'action', action: action.key, spot });
  }
  const home = BASE_PLACES[0]!;
  for (const verb of BASE_SITUATIONAL)
    add(verb.verb, { kind: 'situation', spot: { place: home.id, entity: null, room: verb.shownIn } });
  for (const word of BASE_SKY_WORDS) add(word.sense, { kind: 'sky' });
  for (const property of BASE_PROPERTIES)
    add(property.adjective, {
      kind: 'property',
      key: property.key,
      value: property.value,
      spot: example((_, state) => state[property.key] === property.value),
    });
  return out;
}

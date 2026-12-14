import type { Archetype, StateValue, Trait, Vec3 } from '../sim/types.ts';

/** Skróty do zapisywania wzorców rzeczy w treści świata. */
export type Look = Readonly<Record<string, string | number | boolean>>;
export interface More {
  also?: readonly string[];
  state?: Readonly<Record<string, StateValue>>;
  look?: Look;
  surfaceY?: number;
  inside?: Vec3;
  useFrom?: Vec3;
  label?: string;
}
export const thing = (
  key: string,
  noun: string | null,
  model: string,
  size: Vec3,
  traits: readonly Trait[],
  more: More = {},
): Archetype => ({
  key,
  noun,
  model,
  size,
  traits,
  ...(more.also && { alsoNouns: more.also }),
  ...(more.state && { state: more.state }),
  ...(more.look && { look: more.look }),
  ...(more.surfaceY !== undefined && { surfaceY: more.surfaceY }),
  ...(more.inside && { inside: more.inside }),
  ...(more.useFrom && { useFrom: more.useFrom }),
  ...(more.label && { label: more.label }),
});

/** Stan początkowy każdej postaci. */
export const ACTOR_STATE: Readonly<Record<string, StateValue>> = {
  posture: 'stand',
  mood: 'calm',
  doing: null,
  act: null,
  gait: null,
  holding: null,
  seat: null,
};

/** Dodatkowe nazwy rzeczy (pod kluczem wzorca) i pokoi jednego miejsca, dopisywane przez rozszerzenie. */
export interface ExtraNames {
  kinds?: Readonly<Record<string, readonly string[]>>;
  rooms?: Readonly<Record<string, readonly string[]>>;
}

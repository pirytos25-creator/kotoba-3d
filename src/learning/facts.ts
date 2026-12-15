import type { Lexicon } from '../lexicon/lexicon.ts';
import type { ActionSpec } from '../sim/actions.ts';
import type { SkyFact } from '../semantics/contract.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { Entity } from '../sim/types.ts';
import type { SceneFacts, Scope } from './contract.ts';

/**
 * Fakty o scenie dla generatora ćwiczeń, odczytane ze stanu symulacji. Tylko odczyt: nic tu nie
 * zmienia świata. Hasła spoza tomów zakresu nie trafiają do faktów wcale.
 */

export interface FactsOptions {
  lexicon: Lexicon;
  scope: Pick<Scope, 'volumes'>;
  /** Nazwa miejsca zapisywana w pamięci jako kontekst. Domyślnie identyfikator sceny. */
  place?: string;
  /** Postać, z której punktu widzenia liczy się wykonalność. Domyślnie pierwsza postać sceny. */
  actor?: string;
  /** Słowa nieba i zegara. Bez nich nie powstają zadania o pogodzie i porze dnia. */
  sky?: readonly SkyFact[];
}

/**
 * Klucz tego, co widać po czynności. Czasowniki o tym samym kluczu wyglądają w świecie tak samo
 * (wziąć i chwycić, dać i pożyczyć, iść i wrócić), więc nie mogą być dla siebie błędną odpowiedzią.
 */
export function effectKey(spec: ActionSpec): string {
  const does = spec.does;
  switch (does.type) {
    case 'set':
      return `set:${does.state}:${String(does.value)}`;
    case 'consume':
      return `consume:${does.mode}`;
    case 'posture':
      return `posture:${does.to}`;
    case 'travel':
      return does.mode === 'halt' || does.mode === 'hop' ? `travel:${does.mode}` : `travel:${spec.gait ?? 'walk'}`;
    case 'take':
      return `take:${does.mode}`;
    case 'transfer':
      return `transfer:${does.mode}`;
    case 'care':
      return `care:${does.mode}`;
    case 'seek':
      return `seek:${does.mode}`;
    case 'put':
    case 'throw':
      return does.type;
    case 'activity':
    case 'express':
      return `${does.type}:${spec.clip}`;
  }
}

/**
 * Czynności, w których rzecz jest dopełnieniem bliższym i sama wystarcza do wykonania:
 * otworzyć, zjeść, przeczytać, wziąć, rzucić, pokazać, umyć, zepsuć, naprawić. Odpadają czynności
 * z rzeczą opcjonalną (pisać, słuchać, rozmawiać: tam partykuła zależy od rzeczy), dotykanie
 * („ni sawaru”) oraz dawanie i branie od kogoś (zdanie potrzebuje drugiej osoby).
 */
function isDirect(spec: ActionSpec): boolean {
  if (!spec.object || spec.object.optional) return false;
  if (spec.target && !spec.target.optional) return false;
  const does = spec.does;
  if (does.type === 'take') return does.mode === 'hold';
  if (does.type === 'transfer') return does.mode === 'show';
  if (does.type === 'care') return does.mode !== 'cook' && does.mode !== 'tidy';
  return ['set', 'consume', 'activity', 'throw'].includes(does.type);
}

/** Czy czynność coś teraz zmieni na tej rzeczy. Powtarza warunki symulacji bez uruchamiania czegokolwiek. */
function worksOn(sim: Simulation, spec: ActionSpec, actor: Entity | null, object: Entity): boolean {
  if (object.id === actor?.id || !sim.visible(object)) return false;
  if (!spec.object?.traits.some((t) => sim.has(object, t))) return false;
  const does = spec.does;
  switch (does.type) {
    case 'set':
      return object.state[does.state] !== does.value;
    case 'consume':
      return does.mode !== 'drink' || Number(object.state.amount ?? 1) > 0;
    case 'activity':
      return !does.needsOn || object.state.on === true;
    case 'take':
      return !(does.mode === 'hold' && actor?.state.holding === object.id);
    case 'put':
    case 'throw':
      return actor?.state.holding === object.id || does.type === 'throw';
    case 'care':
      if (does.mode === 'wash') return object.state.clean !== true;
      if (does.mode === 'break') return object.state.broken !== true;
      if (does.mode === 'fix') return object.state.broken === true;
      return true;
    case 'seek':
      return does.mode === 'search';
    default:
      return true;
  }
}

/** Czy czynność da się teraz w ogóle zacząć: jest druga postać, krzesło, łóżko, kuchenka. */
function possible(sim: Simulation, spec: ActionSpec, actor: Entity | null): boolean {
  if (!actor) return false;
  const does = spec.does;
  const seen = sim.entities().filter((e) => sim.visible(e));
  const target = spec.target;
  if (target && !target.optional) {
    if (target.kind === 'actor' && !sim.actors().some((a) => a.id !== actor.id)) return false;
    if (target.kind === 'room' && sim.roomList().length < 2) return false;
    if (target.kind === 'entity' && !seen.some((e) => (target.traits ?? []).some((t) => sim.has(e, t)))) return false;
  }
  switch (does.type) {
    case 'posture':
      if (does.to === 'sit') return seen.some((e) => sim.has(e, 'seat'));
      if (does.to === 'lie') return seen.some((e) => sim.has(e, 'bed'));
      return does.to === 'stand' ? actor.state.posture !== 'stand' : actor.state.posture === 'lie';
    case 'travel':
      return does.mode !== 'halt' || sim.busy(actor.id) !== null;
    case 'care':
      if (does.mode === 'cook') return seen.some((e) => sim.has(e, 'stove'));
      if (does.mode === 'tidy')
        return seen.some((e) => e.room === actor.room && (e.state.litter === true || e.state.clean === false));
      return true;
    case 'seek':
      return does.mode === 'search' || sim.entities().some((e) => e.state.hidden === true);
    default:
      return true;
  }
}

/** Taca do liczenia i rzeczy, które mogą na niej leżeć, także te jeszcze nie położone. */
function tallyOf(sim: Simulation): SceneFacts['tally'] {
  const host = sim.entities().find((e) => sim.has(e, 'tally'));
  if (!host) return undefined;
  const counted = Object.values(sim.world.entities).filter((e) => e.anchor?.host === host.id && sim.has(e, 'portable'));
  const kind = counted[0]?.kind;
  if (!kind) return undefined;
  const same = counted.filter((e) => e.kind === kind);
  return { host: host.id, kind, count: same.filter((e) => !e.gone).length, max: same.length };
}

export function sceneFacts(sim: Simulation, options: FactsOptions): SceneFacts {
  const { lexicon, scope } = options;
  const allowed = (id: string): boolean => {
    const sense = lexicon.get(id);
    return !!sense && scope.volumes.includes(sense.volume);
  };
  const actor = sim.entity(options.actor) ?? sim.actors()[0] ?? null;
  const entities = sim.entities();

  const things = entities.map((e) => ({
    entity: e.id,
    senses: sim.nouns(e).filter(allowed),
    visible: sim.visible(e),
    room: e.room,
    state: { ...e.state },
    traits: [...sim.archetype(e).traits] as string[],
    anchor: e.anchor ? { relation: e.anchor.relation, host: e.anchor.host } : null,
  }));

  const actions: Array<SceneFacts['actions'][number]> = [];
  for (const spec of sim.actionList()) {
    if (!possible(sim, spec, actor)) continue;
    const objects = entities.filter((e) => worksOn(sim, spec, actor, e)).map((e) => e.id);
    // Czynność wymagająca rzeczy, na której teraz nic nie zmieni, nie jest „możliwa teraz”.
    if (spec.object && !spec.object.optional && objects.length === 0) continue;
    for (const verb of spec.verbs.filter(allowed))
      actions.push({
        verb,
        action: spec.key,
        objects,
        effect: effectKey(spec),
        direct: isDirect(spec),
        ...(spec.does.type === 'set' && { sets: { key: spec.does.state, value: spec.does.value } }),
      });
  }

  const { env } = sim.world;
  const tally = tallyOf(sim);
  const words = (options.sky ?? []).filter((w) => allowed(w.sense));
  return {
    place: options.place ?? sim.scene.id,
    things,
    actions,
    actors: sim.actors().map((a) => a.id),
    ...(tally && { tally }),
    ...(words.length > 0 && {
      sky: {
        minute: env.minute,
        month: env.month,
        words: words.map((word) => ({ sense: word.sense, group: word.group, now: word.holds(env) })),
      },
    }),
  };
}

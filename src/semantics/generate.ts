import { buildVerb } from '../language/inflection.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { ActionRequest, Entity } from '../sim/types.ts';
import type { Context, DescribeForm, Description } from './contract.ts';
import { isAlive, nounOf, roomNoun, shadowOf, toParse, type Deps } from './execute.ts';
import type { Analysis } from './grammar.ts';
import { skySentences } from './time.ts';
import { valencyOf } from './valency.ts';

/**
 * Świat → język. Zdanie powstaje z haseł słownika (czasownik czynności, rzeczownik rzeczy) i jest
 * od razu analizowane tym samym parserem, więc opis zawsze da się wpisać z powrotem.
 */

const PATTERN: Readonly<Record<DescribeForm, string>> = {
  request: 'teKudasai',
  nonpast: 'masu',
  progressive: 'teImasu',
  past: 'mashita',
  negative: 'masen',
  desire: 'taiDesu',
};

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function createGenerator(deps: Deps, analyzeText: (text: string) => Analysis) {
  const { index } = deps;

  const fromText = (romaji: string): Description | null => {
    const parse = toParse(analyzeText(romaji));
    if (parse.status !== 'ok' || !parse.frame) return null;
    return { romaji, polish: `${parse.polish}.`, tokens: parse.tokens, frame: parse.frame };
  };
  const animate = (sim: Simulation, e: Entity): boolean => isAlive(sim, index, e);

  function describe(request: ActionRequest, sim: Simulation, form: DescribeForm): Description | null {
    const spec = sim.spec(request.action);
    if (!spec) return null;
    const verb = [request.verb, ...spec.verbs]
      .flatMap((id) => (id ? (index.lexemeOf(id) ?? []) : []))
      .find((l) => l.group !== null);
    if (!verb?.group) return null;
    const valency = valencyOf(verb.base, verb.group);
    const parts: string[] = [];
    const word = (id: string): { base: string; entity: Entity } | null => {
      const entity = sim.world.entities[id];
      const noun = entity ? nounOf(sim, index, entity) : null;
      return entity && noun ? { base: noun.base, entity } : null;
    };
    if (form !== 'request') {
      const actor = word(request.actor);
      if (actor) parts.push(`${actor.base} wa`);
    }
    if (spec.does.type === 'travel' && spec.does.mode === 'exit') {
      // Wychodzi się „na” miejsce pod gołym niebem (niwa ni deru), a „z” pomieszczenia (daidokoro wo deru).
      const whole = sim.scene.gates?.some((g) => g.entity === request.target)
        ? index.lexemeOf(sim.scene.noun ?? '')?.base
        : null;
      const here = sim.entity(request.actor)?.room;
      const to = whole ? null : sim.room(request.room);
      // Wyjście do innego pomieszczenia nie ma naturalnego zdania: po japońsku się tam „wchodzi”.
      if (to && (!to.outdoor || to.id === here)) return null;
      const outside = to ? roomNoun(sim, index, to.id) : null;
      if (to && !outside) return null;
      const inside = outside ? null : roomNoun(sim, index, here);
      if (whole) parts.push(`${whole} wo`);
      else if (outside) parts.push(`${outside.base} ni`);
      else if (inside) parts.push(`${inside.base} wo`);
    } else if (request.target) {
      const target = word(request.target);
      if (!target) return null;
      parts.push(`${target.base} ${spec.target?.kind === 'room' ? 'ni' : (valency?.target ?? 'ni')}`);
    } else if (request.room && spec.target?.kind === 'room') {
      const room = roomNoun(sim, index, request.room);
      if (!room) return null;
      parts.push(`${room.base} ${spec.does.type === 'care' ? 'wo' : 'ni'}`);
    }
    if (request.object) {
      const object = word(request.object);
      if (!object) return null;
      const particle = valency?.with ? (animate(sim, object.entity) ? valency.with.animate : valency.with.thing) : 'wo';
      parts.push(`${object.base} ${particle}`);
    }
    parts.push(buildVerb(verb.base, verb.group, PATTERN[form]));
    return fromText(`${cap(parts.join(' '))}.`);
  }

  function describeState(entityId: string, sim: Simulation): Description[] {
    const entity = sim.entity(entityId);
    const noun = entity ? nounOf(sim, index, entity) : null;
    // Znak czasu albo liczby nie jest rzeczą, która gdzieś „jest”: mówi o niej niebo (`describeSky`).
    if (!entity || !noun || sim.has(entity, 'sign')) return [];
    const out: Description[] = [];
    const add = (text: string): void => {
      const description = fromText(text);
      if (description) out.push(description);
    };
    const verb = animate(sim, entity) ? 'imasu' : 'arimasu';
    const host = entity.anchor && entity.anchor.relation !== 'held' ? sim.entity(entity.anchor.host) : null;
    const hostNoun = host ? nounOf(sim, index, host) : null;
    const room = roomNoun(sim, index, entity.room);
    if (hostNoun && entity.anchor)
      add(`${cap(noun.base)} wa ${hostNoun.base} no ${entity.anchor.relation === 'on' ? 'ue' : 'naka'} ni ${verb}.`);
    if (room && (!hostNoun || out.length === 0)) add(`${cap(noun.base)} wa ${room.base} ni ${verb}.`);
    const kind = sim.archetype(entity);
    for (const property of deps.properties) {
      const value =
        property.key in entity.state
          ? entity.state[property.key]
          : (kind.state?.[property.key] ?? kind.look?.[property.key]);
      if (value !== property.value) continue;
      const lexeme = index.lexemeOf(property.adjective);
      if (!lexeme) continue;
      add(
        lexeme.group
          ? `${cap(noun.base)} wa ${buildVerb(lexeme.base, lexeme.group, 'teImasu')}.`
          : `${cap(noun.base)} wa ${lexeme.base} desu.`,
      );
    }
    return out;
  }

  const describeSky = (sim: Simulation): Description[] =>
    skySentences(sim.world.env, deps.sky, index).flatMap((text) => fromText(text) ?? []);

  function suggest(sim: Simulation, context: Context, limit: number): Description[] {
    const actor = sim.entity(context.actor);
    if (!actor || limit <= 0) return [];
    const shadow = shadowOf(sim);
    const starts = (request: ActionRequest): boolean => {
      shadow.world = sim.snapshot();
      const result = shadow.request(request);
      return result.ok && result.outcome !== 'already';
    };
    const near = (e: Entity): number => (e.pos[0] - actor.pos[0]) ** 2 + (e.pos[2] - actor.pos[2]) ** 2;
    const things = sim
      .entities()
      .filter((e) => e.id !== actor.id && sim.visible(e) && !sim.has(e, 'sign') && nounOf(sim, index, e) !== null)
      .sort(
        (a, b) =>
          Number(b.room === context.focusRoom) - Number(a.room === context.focusRoom) ||
          Number(b.room === actor.room) - Number(a.room === actor.room) ||
          near(a) - near(b),
      );
    const other = sim.actors().find((a) => a.id !== actor.id);
    const roomsUsed = new Map<string, number>();
    const texts = new Set<string>();
    const out: Description[] = [];
    for (const spec of sim.actionList()) {
      if (out.length >= limit) break;
      let candidates: Array<{ request: ActionRequest; room: string }>;
      const base = { action: spec.key, actor: actor.id };
      if (spec.object) {
        const target = spec.target?.kind === 'actor' && !spec.target.optional ? other?.id : undefined;
        if (spec.target?.kind === 'actor' && !spec.target.optional && !target) continue;
        candidates = things
          .filter((e) => spec.object!.traits.some((t) => sim.has(e, t)))
          .map((e) => ({ request: { ...base, object: e.id, ...(target && { target }) }, room: e.room }));
      } else if (spec.does.type === 'travel' && spec.does.mode === 'exit')
        candidates = [{ request: base, room: actor.room }];
      else if (spec.target?.kind === 'room')
        candidates = sim
          .roomList()
          .filter((r) => r.id !== actor.room && roomNoun(sim, index, r.id) !== null)
          .map((r) => ({ request: { ...base, room: r.id }, room: r.id }));
      else if (spec.target?.kind === 'entity')
        candidates = things
          .filter((e) => spec.target!.traits?.some((t) => sim.has(e, t)) ?? true)
          .map((e) => ({ request: { ...base, target: e.id }, room: e.room }));
      else candidates = [{ request: base, room: actor.room }];
      // Pokój, z którego było dotąd najmniej podpowiedzi, idzie pierwszy: zdania mają prowadzić po całej scenie.
      const ordered = candidates
        .map((c, order) => ({ c, order }))
        .sort((a, b) => (roomsUsed.get(a.c.room) ?? 0) - (roomsUsed.get(b.c.room) ?? 0) || a.order - b.order)
        .slice(0, 8);
      for (const { c } of ordered) {
        if (!starts(c.request)) continue;
        const description = describe(c.request, sim, 'request');
        if (!description || texts.has(description.romaji)) continue;
        texts.add(description.romaji);
        roomsUsed.set(c.room, (roomsUsed.get(c.room) ?? 0) + 1);
        out.push(description);
        break;
      }
    }
    return out;
  }

  return { describe, describeState, describeSky, suggest };
}

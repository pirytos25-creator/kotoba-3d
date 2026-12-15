import { buildVerb, inflectAdjective } from '../language/inflection.ts';
import type { ActionSpec } from '../sim/actions.ts';
import { createEventBus } from '../sim/events.ts';
import { failureText } from '../sim/messages.ts';
import { Simulation } from '../sim/simulation.ts';
import { holds } from '../sim/spatial.ts';
import type { ActionRequest, Entity, Failure, RequestResult, Trait } from '../sim/types.ts';
import type { Context, Issue, Outcome, Parse, PropertySpec, Role, Run, SkyFact, Token } from './contract.ts';
import {
  agreement,
  isExistence,
  npAnimate,
  npLexemes,
  npText,
  settle,
  type Analysis,
  type Clause,
  type Item,
  type NP,
} from './grammar.ts';
import type { LexIndex, Lexeme } from './lexical.ts';
import { countedForm } from './structural.ts';
import { appointment, claimOf, clockText, skyActs, weigh, whenOf } from './time.ts';

/**
 * Rama → świat. Tu zdanie spotyka scenę: rzeczowniki dostają rzeczy, czasownik dostaje czynność,
 * a wynik jest jednym z dziesięciu rodzajów `Outcome`. Próba „na sucho” działa na kopii świata,
 * więc niczego nie zmienia i nie wysyła zdarzeń.
 */

export interface Deps {
  index: LexIndex;
  situational: ReadonlyMap<string, string>;
  properties: readonly PropertySpec[];
  sky: readonly SkyFact[];
}

type Verdict = { outcome: Outcome; feedback: string };
type Built = { request: ActionRequest; spec: ActionSpec } | Verdict;

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const dist2 = (a: Entity, b: Entity): number => (a.pos[0] - b.pos[0]) ** 2 + (a.pos[2] - b.pos[2]) ** 2;

export function shadowOf(sim: Simulation): Simulation {
  const shadow = new Simulation({
    scene: sim.scene,
    archetypes: sim.archetypes(),
    actions: sim.actionList(),
    bus: createEventBus(),
  });
  shadow.world = sim.snapshot();
  return shadow;
}

export function toParse(A: Analysis): Parse {
  const status = A.issues.length ? 'language-error' : A.unsupported ? 'unsupported' : 'ok';
  const parse: Parse = {
    text: A.text,
    tokens: A.tokens,
    frame: A.clauses.at(-1)?.frame ?? null,
    issues: A.issues,
    status,
    polish: A.polish,
  };
  if (A.clauses.length > 1) parse.sequence = A.clauses.map((c) => c.frame);
  if (status === 'unsupported' && A.unsupported) parse.reason = A.unsupported;
  return parse;
}

const gradedOf = (tokens: readonly Token[]): string[] => [
  ...new Set(tokens.flatMap((t) => (t.sense && t.graded && !t.homonyms ? [t.sense] : []))),
];
const auxiliaryOf = (tokens: readonly Token[]): Run['auxiliary'] => {
  const seen = new Map<string, string>();
  for (const t of tokens) if (!t.sense && t.kind !== 'unknown' && t.polish) seen.set(t.dictionary ?? t.text, t.polish);
  return [...seen].map(([romaji, polish]) => ({ romaji, polish }));
};

export const issueText = (issue: Issue): string =>
  issue.suggestion && !issue.message.includes(issue.suggestion)
    ? `${issue.message} Spróbuj: ${issue.suggestion}.`
    : issue.message;

/** Hasło, którym słownik nazywa rzecz sceny; null, gdy rzecz jest tłem albo jej słowo jest poza zakresem. */
export function nounOf(sim: Simulation, index: LexIndex, entity: Entity): Lexeme | null {
  for (const id of sim.nouns(entity)) {
    const lexeme = index.lexemeOf(id);
    if (lexeme) return lexeme;
  }
  return null;
}

/** Ktoś żywy: postać, zwierzę albo rzecz sceny, której słowo nazywa kogoś żywego (niemowlę w wózku). */
export const isAlive = (sim: Simulation, index: LexIndex, entity: Entity): boolean =>
  sim.has(entity, 'actor') || sim.has(entity, 'animal') || nounOf(sim, index, entity)?.animate === true;

export function roomNoun(sim: Simulation, index: LexIndex, roomId: string | undefined): Lexeme | null {
  const room = sim.room(roomId);
  for (const id of [room?.noun, ...(room?.alsoNouns ?? [])]) {
    const lexeme = id ? index.lexemeOf(id) : undefined;
    if (lexeme) return lexeme;
  }
  return null;
}

export function execute(
  A: Analysis,
  sim: Simulation,
  context: Context,
  options: { dryRun?: boolean; queue?: boolean },
  deps: Deps,
): Run {
  const { index } = deps;
  const done = (verdict: Verdict): Run => ({
    parse: toParse(A),
    outcome: verdict.outcome,
    graded: gradedOf(A.tokens),
    auxiliary: auxiliaryOf(A.tokens),
    feedback: verdict.feedback,
  });
  const languageError = (): Run => done({ outcome: { status: 'language-error' }, feedback: issueText(A.issues[0]!) });
  if (A.issues.length) return languageError();
  if (A.unsupported)
    return done({
      outcome: { status: 'unsupported' },
      feedback: `Rozumiem słowa, ale tej konstrukcji silnik jeszcze nie obsługuje: ${A.unsupported}. Powiedz to prościej, jednym krótkim zdaniem.`,
    });
  const understood = (text: string): Verdict => {
    // Tłumaczenie bywa już zakończone znakiem zapytania albo wykrzyknikiem: bez drugiej kropki po nim.
    const because = text.replace(/([?!])\./g, '$1');
    return { outcome: { status: 'understood', because }, feedback: because };
  };
  if (!A.clauses.length) return done(understood(`Rozumiem: ${A.polish || A.text.trim()}.`));

  const actorOf = (id: string): Entity | null => sim.entity(id);
  const nameOf = (world: Simulation, id: string): string => {
    const entity = world.world.entities[id];
    if (!entity) return `«${id}»`;
    const lexeme = nounOf(world, index, entity);
    return lexeme ? `„${lexeme.base}” (${lexeme.polish})` : (world.archetype(entity).label ?? id);
  };
  const fail = (world: Simulation, failure: Failure): Verdict => ({
    outcome: { status: 'not-executable', failure, because: failureText(failure, world, (id) => nameOf(world, id)) },
    feedback: `Zdanie jest poprawne, ale tutaj nie da się go wykonać. ${failureText(failure, world, (id) => nameOf(world, id))}`,
  });
  const missing = (np: NP): Verdict => {
    const because = `W tej scenie nie ma niczego, co nazywa się „${np.head.raw.text}” (${np.head.token.polish || '?'}).`;
    return {
      outcome: { status: 'not-executable', failure: { code: 'missing', what: np.ref.surface }, because },
      feedback: `Zdanie jest poprawne, ale tutaj nie da się go wykonać. ${because}`,
    };
  };

  // ───────────── rzeczowniki → rzeczy sceny ─────────────

  const rank = (world: Simulation, list: Entity[]): Entity[] => {
    const actor = world.entity(context.actor);
    const key = (e: Entity): number[] => [
      e.id === context.selected ? 0 : 1,
      context.focusRoom && e.room === context.focusRoom ? 0 : 1,
      world.visible(e) ? 0 : 1,
      actor && e.room === actor.room ? 0 : 1,
      actor ? dist2(e, actor) : 0,
    ];
    const keys = new Map(list.map((e) => [e.id, key(e)]));
    return [...list].sort((a, b) => {
      const ka = keys.get(a.id)!;
      const kb = keys.get(b.id)!;
      for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
      return a.id.localeCompare(b.id);
    });
  };
  const fits = (world: Simulation, e: Entity, traits: readonly Trait[] | null): boolean =>
    !traits || traits.some((t) => world.has(e, t));

  /** Wypełnia `entities` i `rooms`; zwraca false, gdy homonimu nie da się rozstrzygnąć, a ma to znaczenie. */
  const ground = (np: NP, world: Simulation, hint: { rooms: boolean; traits: readonly Trait[] | null }): boolean => {
    const word = np.head.lexeme?.word;
    const actor = world.entity(context.actor);
    if (np.ref.possessor) np.ref.possessor.entities = [];
    if (word?.person) {
      np.ref.entities = word.person === 'other' ? [] : [context.actor];
      return true;
    }
    if (word?.deixis && np.kind === 'pronoun') {
      if (word.place) np.ref.rooms = [context.focusRoom ?? actor?.room ?? ''].filter(Boolean);
      else np.ref.entities = context.selected && world.entity(context.selected) ? [context.selected] : [];
      return true;
    }
    type Option = { lexeme: Lexeme; entities: Entity[]; rooms: string[] };
    let options: Option[] = npLexemes(np).map((lexeme) => ({
      lexeme,
      entities: [...new Set(lexeme.ids.flatMap((id) => world.named(id)))],
      rooms: [...new Set(lexeme.ids.flatMap((id) => world.roomsNamed(id).map((r) => r.id)))],
    }));
    const narrow = (test: (o: Option) => boolean): void => {
      const kept = options.filter(test);
      if (kept.length) options = kept;
    };
    if (options.length > 1) {
      const selected = options.filter((o) => o.entities.some((e) => e.id === context.selected));
      if (selected.length === 1) options = selected;
    }
    if (options.length > 1) narrow((o) => o.entities.length + o.rooms.length > 0);
    if (options.length > 1) narrow((o) => (hint.rooms ? o.rooms.length > 0 : o.entities.length > 0));
    if (options.length > 1 && hint.traits) narrow((o) => o.entities.some((e) => fits(world, e, hint.traits)));
    if (options.length > 1) narrow((o) => o.entities.some((e) => world.visible(e)));
    const referents = options.filter((o) => o.entities.length + o.rooms.length > 0);
    if (referents.length > 1) return false;
    const chosen = referents[0] ?? (options.length === 1 ? options[0] : undefined);
    if (chosen && np.head.options.length > 1) {
      resolve(np.head, chosen.lexeme);
      np.ref.sense = np.head.token.sense;
    }
    const entities = rank(world, chosen?.entities ?? []);
    np.ref.entities = entities.map((e) => e.id);
    const primary = new Set(
      chosen?.lexeme.ids.flatMap((id) => world.roomList().flatMap((r) => (r.noun === id ? [r.id] : []))) ?? [],
    );
    np.ref.rooms = [...(chosen?.rooms ?? [])].sort(
      (a, b) =>
        Number(b === context.focusRoom) - Number(a === context.focusRoom) ||
        Number(primary.has(b)) - Number(primary.has(a)),
    );
    return true;
  };
  const homonym = (np: NP): void => {
    A.issues.push({
      kind: 'homonym',
      start: np.head.token.start,
      end: np.head.token.end,
      message: `Słowo «${np.head.raw.text}» ma kilka znaczeń (${npLexemes(np)
        .map((l) => l.polish)
        .join(', ')}) i w tej scenie pasuje więcej niż jedno. Zaznacz rzecz, o którą chodzi, albo dopowiedz zdanie.`,
      suggestion: null,
    });
  };
  /** Rozstrzygnięty homonim: token dostaje jedno hasło, a polskie znaczenie zdania przestaje wymieniać oba. */
  function resolve(item: Item, lexeme: Lexeme): void {
    const before = item.token.polish;
    settle(item, [lexeme]);
    const after = item.token.polish;
    if (!before || before === after) return;
    const swap = (text: string): string => text.split(before).join(after).split(cap(before)).join(cap(after));
    A.polish = swap(A.polish);
    for (const clause of A.clauses) clause.polish = swap(clause.polish);
  }
  const role = (clause: Clause, name: Role): NP | undefined => clause.nps.find((np) => np.role === name);
  const groundOrFlag = (
    np: NP | undefined,
    world: Simulation,
    hint: { rooms: boolean; traits: readonly Trait[] | null },
  ): boolean => {
    if (!np) return true;
    if (ground(np, world, hint)) return true;
    homonym(np);
    return false;
  };
  const stop: Verdict = { outcome: { status: 'language-error' }, feedback: '' };

  // ───────────── czasownik → czynność ─────────────

  const verbSpecs = (world: Simulation, lexeme: Lexeme): { verb: string; specs: readonly ActionSpec[] } | null => {
    for (const id of lexeme.ids) {
      const specs = world.actionsForVerb(id);
      if (specs.length) return { verb: id, specs };
    }
    return null;
  };
  const actionKeys = (clause: Clause): Set<string> =>
    new Set(clause.pred.item.options.flatMap((l) => verbSpecs(sim, l)?.specs.map((s) => s.key) ?? []));
  const noAction = (clause: Clause): Verdict => {
    const lexeme = clause.pred.lexeme;
    const label = `«${lexeme?.base ?? clause.pred.item.raw.text}» (${lexeme?.polish ?? '?'})`;
    for (const option of clause.pred.item.options)
      for (const id of option.ids) {
        const shownIn = deps.situational.get(id);
        if (!shownIn) continue;
        const because = `Czasownik ${label} nie ma obrazu w tej scenie: pokazuje go osobna sytuacja („${shownIn}”).`;
        return { outcome: { status: 'situational', shownIn, because }, feedback: `Zdanie jest poprawne. ${because}` };
      }
    const failure: Failure = { code: 'unknown-action', action: lexeme?.base ?? clause.pred.item.raw.text };
    const because = `Czasownika ${label} świat jeszcze nie umie pokazać.`;
    return {
      outcome: { status: 'not-executable', failure, because },
      feedback: `Zdanie jest poprawne, ale tutaj nie da się go wykonać. ${because}`,
    };
  };

  const build = (clause: Clause, world: Simulation, lexeme: Lexeme): Built => {
    const found = verbSpecs(world, lexeme);
    if (!found) return noAction(clause);
    const agent = role(clause, 'agent');
    let actor = context.actor;
    if (agent) {
      if (!groundOrFlag(agent, world, { rooms: false, traits: ['actor'] })) return stop;
      const entities = agent.ref.entities.flatMap((id) => world.entity(id) ?? []);
      const person = entities.find((e) => world.has(e, 'actor')) ?? entities[0];
      if (!person) return missing(agent);
      actor = person.id;
    }
    const direct = role(clause, 'object');
    const withObject = clause.valency?.with ? (role(clause, 'companion') ?? role(clause, 'instrument')) : undefined;
    const others = (['recipient', 'destination', 'origin', 'location', 'instrument', 'companion'] as const).flatMap(
      (r) => role(clause, r) ?? [],
    );

    let failure: Verdict | null = null;
    let fallback: Built | null = null;
    for (const spec of found.specs) {
      const objectNP = spec.object ? (direct ?? withObject) : undefined;
      const targetNP = others.find((np) => np !== objectNP) ?? (!spec.object ? direct : undefined);
      const request: ActionRequest = { action: spec.key, actor, verb: found.verb };
      let suits = true;
      if (objectNP) {
        if (!groundOrFlag(objectNP, world, { rooms: false, traits: spec.object?.traits ?? null })) return stop;
        let entities = objectNP.ref.entities.flatMap((id) => world.entity(id) ?? []);
        const place = role(clause, 'location');
        if (
          place &&
          place !== targetNP &&
          ground(place, world, { rooms: true, traits: null }) &&
          place.ref.rooms.length
        ) {
          const here = entities.filter((e) => place.ref.rooms.includes(e.room));
          entities = [...here, ...entities.filter((e) => !here.includes(e))];
        }
        const object = entities.find((e) => fits(world, e, spec.object?.traits ?? null)) ?? entities[0];
        if (object) {
          suits = fits(world, object, spec.object?.traits ?? null);
          request.object = object.id;
        } else {
          // „nihongo wo benkyou suru”: pojęcia niematerialnego nie szuka się w scenie, czynność idzie bez rzeczy.
          const abstract = npLexemes(objectNP).length > 0 && npLexemes(objectNP).every((l) => l.concrete === false);
          if (!(spec.object?.optional && abstract && objectNP.ref.rooms.length === 0)) {
            failure ??= missing(objectNP);
            continue;
          }
        }
      }
      // „Machi ni itte”: cel nazywa sąsiednie miejsce świata, więc droga prowadzi przez próg, a nie do
      // rzeczy w tej scenie o tej samej nazwie (miniaturowe miasteczko przy zegarze).
      const away =
        spec.does.type === 'travel' && targetNP && targetNP.particle !== 'wo' && targetNP.particle !== 'kara'
          ? world.scene.gates?.find((g) => g.noun && npLexemes(targetNP).some((l) => l.ids.includes(g.noun!)))
          : undefined;
      const through = away && world.spec(away.action);
      if (away && through) {
        const room = world.entity(away.entity)?.room;
        return {
          request: { action: away.action, actor, verb: found.verb, target: away.entity, ...(room && { room }) },
          spec: through,
        };
      }
      // „Daidokoro wo dete”, „ofuro kara dete”: rzeczownik mówi, skąd wyjść, a nie dokąd.
      const leaves =
        spec.does.type === 'travel' &&
        spec.does.mode === 'exit' &&
        targetNP !== undefined &&
        (targetNP.particle === 'wo' || targetNP.particle === 'kara');
      if (leaves) {
        // „Ie wo dete”: wychodzi się z całego miejsca, przez jego próg.
        const { noun: whole, gates } = world.scene;
        const gate = gates?.find((g) => g.action === spec.key);
        if (gate && whole && npLexemes(targetNP).some((l) => l.ids.includes(whole))) {
          request.target = gate.entity;
          return { request, spec };
        }
        if (!groundOrFlag(targetNP, world, { rooms: true, traits: null })) return stop;
        const inside = new Set([
          ...targetNP.ref.rooms,
          ...targetNP.ref.entities.flatMap((id) => world.entity(id)?.room ?? []),
        ]);
        if (!inside.size) {
          failure ??= missing(targetNP);
          continue;
        }
        if (!inside.has(world.entity(actor)?.room ?? ''))
          return fail(world, {
            code: 'blocked',
            reason: `Postaci nie ma w miejscu „${npText(targetNP).replace(/ (wo|kara)$/, '')}”, więc nie może stamtąd wyjść.`,
          });
      } else if (targetNP) {
        const wantsRoom = spec.target?.kind === 'room';
        const traits: readonly Trait[] | null =
          spec.target?.kind === 'actor' ? ['actor'] : (spec.target?.traits ?? null);
        if (!groundOrFlag(targetNP, world, { rooms: wantsRoom, traits })) return stop;
        const entities = targetNP.ref.entities.flatMap((id) => world.entity(id) ?? []);
        const pointed = entities.find((e) => e.id === context.selected);
        const room = targetNP.ref.rooms[0];
        if (wantsRoom && room && !pointed) request.room = room;
        else if (spec.target || targetNP.role !== 'location') {
          const target = pointed ?? entities.find((e) => fits(world, e, traits)) ?? entities[0];
          if (target && spec.target) {
            request.target = target.id;
            if (wantsRoom) request.room = target.room;
          } else if (!target && room && wantsRoom) request.room = room;
          else if (!target && !room && spec.target) {
            failure ??= missing(targetNP);
            continue;
          }
        }
      }
      const built: Built = { request, spec };
      if (suits) return built;
      fallback ??= built;
    }
    return fallback ?? failure ?? noAction(clause);
  };

  const verdictOf = (world: Simulation, result: RequestResult, clause: Clause): Verdict => {
    if (!result.ok) return fail(world, result.failure);
    const label = world.spec(result.action)?.label ?? result.action;
    if (result.outcome === 'already')
      return {
        outcome: { status: 'already', requests: [result.request] },
        feedback: `Zdanie jest poprawne, a świat już tak wygląda: nie trzeba „${label}”.`,
      };
    return {
      outcome: { status: 'executed', requests: [result.request] },
      feedback: `${cap(clause.polish)}. ${result.outcome === 'queued' ? 'Czynność czeka w kolejce' : 'Wykonuję'}: ${label}.`,
    };
  };

  /** Buduje polecenie dla klauzuli; przy homonimach czasownika wybiera ten, którego czynność da się zacząć. */
  const plan = (clause: Clause, world: Simulation): Built => {
    const options = clause.pred.item.options;
    const able = options.filter((l) => verbSpecs(world, l));
    if (!able.length) return noAction(clause);
    let first: Built | null = null;
    let chosen = able[0]!;
    for (const lexeme of able) {
      const built = build(clause, world, lexeme);
      if (built === stop) return stop;
      first ??= built;
      if ('request' in built && (able.length === 1 || shadowOf(world).request(built.request).ok)) {
        first = built;
        chosen = lexeme;
        break;
      }
    }
    if (options.length > 1) {
      resolve(clause.pred.item, chosen);
      clause.pred.lexeme = chosen;
    }
    return first!;
  };

  const executable = (clause: Clause): boolean => {
    const f = clause.frame;
    if (f.type !== 'action' || f.polarity !== 'affirmative' || f.question !== false || clause.pred.potential)
      return false;
    return (
      f.modality === 'request' ||
      f.modality === 'attempt' ||
      (f.modality === 'plain' && f.tense === 'nonpast' && f.aspect === 'simple')
    );
  };

  /** Czy czynność z ramy dałoby się teraz zacząć: próba na kopii świata. */
  const feasible = (clause: Clause): { ok: boolean; why: string } | Verdict => {
    const world = shadowOf(sim);
    const built = plan(clause, world);
    if (built === stop) return stop;
    if (!('request' in built))
      return built.outcome.status === 'situational' ? built : { ok: false, why: built.feedback };
    const result = world.request(built.request);
    return result.ok
      ? { ok: true, why: '' }
      : { ok: false, why: failureText(result.failure, world, (id) => nameOf(world, id)) };
  };

  // ───────────── zdania sprawdzane ─────────────

  const truth = (value: boolean, clause: Clause, because: string): Verdict => {
    const holdsTrue = clause.frame.polarity === 'negative' ? !value : value;
    return {
      outcome: { status: holdsTrue ? 'true' : 'false', because },
      feedback: holdsTrue ? `Zgadza się. ${because}` : `Zdanie jest poprawne, ale świat wygląda inaczej. ${because}`,
    };
  };
  const answer = (romaji: string, polish: string): Verdict => ({
    outcome: { status: 'answered', answer: romaji, polish },
    feedback: `${romaji} (${polish})`,
  });
  const animateEntity = (e: Entity): boolean => isAlive(sim, index, e);

  const hostedBy = (e: Entity, host: Entity, relation: 'on' | 'in' | null): boolean => {
    let current: Entity | null = e;
    for (let depth = 0; current?.anchor && depth < 6; depth++) {
      if (current.anchor.host === host.id) return relation === null || current.anchor.relation === relation;
      current = sim.entity(current.anchor.host);
    }
    return false;
  };
  const within = (e: Entity, place: NP): boolean => {
    const relation = place.ref.spatial;
    if (place.ref.rooms.includes(e.room) && (!relation || relation === 'in')) return true;
    for (const id of place.ref.entities) {
      const host = sim.entity(id);
      if (!host || host.id === e.id) continue;
      if (!relation) {
        if (hostedBy(e, host, null)) return true;
      } else if ((relation === 'on' || relation === 'in') && hostedBy(e, host, relation)) return true;
      else if (holds(sim, e, relation, host)) return true;
    }
    return false;
  };
  const whereIs = (e: Entity): { romaji: string; polish: string } => {
    const host = e.anchor && e.anchor.relation !== 'held' ? sim.entity(e.anchor.host) : null;
    const hostNoun = host ? nounOf(sim, index, host) : null;
    if (host && hostNoun && e.anchor) {
      const on = e.anchor.relation === 'on';
      return {
        romaji: `${hostNoun.base} no ${on ? 'ue' : 'naka'} ni`,
        polish: `${on ? 'na' : 'w środku'}: ${hostNoun.polish}`,
      };
    }
    const noun = roomNoun(sim, index, e.room);
    return noun
      ? { romaji: `${noun.base} ni`, polish: `w miejscu: ${noun.polish}` }
      : { romaji: 'asoko ni', polish: `tam: ${sim.room(e.room)?.label ?? e.room}` };
  };
  /** Ile czegoś jest, powiedziane właściwym licznikiem: ludzie -nin, zwierzęta -hiki, rzeczy -tsu. */
  const howMany = (list: readonly Entity[]): string => {
    const person = list.some((e) => sim.has(e, 'actor') || nounOf(sim, index, e)?.sense?.kind === 'person');
    const counter = person ? 'nin' : list.some(animateEntity) ? 'hiki' : 'tsu';
    return countedForm(list.length, counter) ?? String(list.length);
  };

  const checkExistence = (clause: Clause): Verdict => {
    const f = clause.frame;
    const used = isExistence(clause.pred.lexeme) ?? 'aru';
    const agent = role(clause, 'agent');
    const place = role(clause, 'location');
    if (place && place.kind !== 'question' && !groundOrFlag(place, sim, { rooms: true, traits: null })) return stop;
    const here = (list: Entity[]): Entity[] =>
      place && place.kind !== 'question' ? list.filter((e) => within(e, place)) : list;
    const polite = (negative: boolean): string =>
      buildVerb(used, used === 'aru' ? 'G1' : 'G2', negative ? 'masen' : 'masu');
    const named = (list: Entity[]): Lexeme[] =>
      [...new Set(list.flatMap((e) => nounOf(sim, index, e) ?? []))].slice(0, 6);

    if (agent?.kind === 'question' && (f.question === 'what' || f.question === 'who')) {
      const who = f.question === 'who';
      const room = context.focusRoom ?? actorOf(context.actor)?.room;
      const all = sim
        .entities()
        .filter((e) =>
          who
            ? sim.has(e, 'actor')
            : used === 'iru'
              ? animateEntity(e)
              : !animateEntity(e) && !sim.has(e, 'sign') && (place !== undefined || sim.visible(e)),
        );
      const list = named(place ? here(all) : who ? all : all.filter((e) => e.room === room));
      if (!list.length)
        return answer(`${who ? 'Dare' : 'Nani'} mo ${polite(true)}.`, who ? 'Nikogo nie ma.' : 'Niczego nie ma.');
      return answer(
        `${cap(list.map((l) => l.base).join(' to '))} ga ${polite(false)}.`,
        `${used === 'iru' ? 'Są' : 'Jest'}: ${list.map((l) => l.polish).join(', ')}.`,
      );
    }
    if (!agent) {
      // „Beddo no ue ni imasu”: bez podmiotu mówi się o sobie, czyli o postaci gracza.
      const self =
        used === 'iru' && place && place.kind !== 'question' && f.question === false ? actorOf(context.actor) : null;
      if (self) return truth(within(self, place!), clause, `Postać jest teraz ${whereIs(self).polish}.`);
      return understood(`Rozumiem: ${clause.polish}. Nie wiem, o jaką rzecz chodzi, więc niczego nie sprawdzam.`);
    }
    if (!groundOrFlag(agent, sim, { rooms: false, traits: null })) return stop;
    const entities = agent.ref.entities.flatMap((id) => sim.entity(id) ?? []);
    // Słowo, które nazywa i zwierzę, i danie (sakana), stoi z oboma czasownikami.
    const animate = entities.some(animateEntity) ? true : npAnimate(agent);
    if ((used === 'aru' && animate === true) || (used === 'iru' && animate === false)) {
      A.issues.push(agreement(agent, clause.pred, used, clause.sentence));
      return stop;
    }
    const label = `„${agent.head.raw.text}” (${agent.head.token.polish})`;
    if (f.question === 'where' || place?.kind === 'question') {
      const thing = entities[0];
      if (!thing) return missing(agent);
      const where = whereIs(thing);
      return answer(
        `${cap(agent.head.raw.text)} wa ${where.romaji} ${polite(false)}.`,
        `${cap(agent.head.token.polish)} jest ${where.polish}.`,
      );
    }
    const found = here(entities);
    if (f.question === 'how-many') {
      const n = found.length;
      if (!n) return answer(`${cap(agent.head.raw.text)} wa ${polite(true)}.`, `${cap(agent.head.token.polish)}: 0.`);
      return answer(
        `${cap(agent.head.raw.text)} wa ${howMany(found)} ${polite(false)}.`,
        `${cap(agent.head.token.polish)}: ${n}.`,
      );
    }
    const wanted = agent.ref.count;
    const value = wanted !== null ? found.length === wanted : found.length > 0;
    const placeText = place ? ` w miejscu „${npText(place)}”` : '';
    const because =
      wanted !== null
        ? `W scenie${placeText} jest ${found.length} × ${label}.`
        : found.length
          ? `${cap(label)} jest${placeText}: ${whereIs(found[0]!).polish}.`
          : entities.length
            ? `${cap(label)} jest gdzie indziej: ${whereIs(entities[0]!).polish}.`
            : `W tej scenie nie ma niczego, co nazywa się ${label}.`;
    if (f.question === true)
      return value
        ? answer(`Hai, ${polite(false)}.`, `Tak. ${because}`)
        : answer(`Iie, ${polite(true)}.`, `Nie. ${because}`);
    return truth(value, clause, because);
  };

  const stateOf = (e: Entity, key: string): unknown => {
    if (key in e.state) return e.state[key];
    const kind = sim.archetype(e);
    return kind.state?.[key] ?? kind.look?.[key];
  };
  const propertyFor = (ids: readonly string[]): PropertySpec | undefined =>
    deps.properties.find((p) => ids.includes(p.adjective));

  /** Zdanie o godzinie, dniu, miesiącu albo pogodzie. null: zdanie mówi o czymś innym. */
  const checkTime = (clause: Clause): Verdict | null => {
    const f = clause.frame;
    const agent = role(clause, 'agent');
    const complement = clause.pred.complement;
    const when = whenOf(agent);
    if (f.type !== 'identity' || !complement || !when) return null;
    const claim = claimOf(complement, clause.nps, when, deps.sky);
    if (!claim) return null;
    // „Ima” to i salon, i teraz. Przy słowie o czasie znaczy „teraz”.
    const now = agent?.head.options.find((l) => l.time);
    if (agent && now && agent.head.options.length > 1) resolve(agent.head, now);
    const past = f.tense === 'past';
    if (past !== (when.scope !== 'now' && when.offset < 0)) {
      if (past)
        return understood(
          `Rozumiem: ${clause.polish}. „Deshita” mówi o tym, co już minęło, a świat pokazuje teraz tylko obecną chwilę.`,
        );
      // „Kinou wa getsu youbi desu” mówi się potocznie o dacie: zdanie jest zrozumiałe, więc gra je sprawdza.
    }
    const reply = weigh(claim, when, sim.world.env, { sky: deps.sky, index });
    if (reply.answer) return answer(reply.answer.romaji, reply.answer.polish);
    if (reply.value === null) return understood(`Rozumiem: ${clause.polish}. ${reply.because}`);
    if (f.question === true)
      return reply.value
        ? answer('Hai, sou desu.', `Tak. ${reply.because}`)
        : answer('Iie, chigaimasu.', `Nie. ${reply.because}`);
    return truth(reply.value, clause, reply.because);
  };

  const checkDescription = (clause: Clause): Verdict => {
    const timely = checkTime(clause);
    if (timely) return timely;
    const f = clause.frame;
    const agent = role(clause, 'agent');
    const complement = clause.pred.complement;
    if (f.type === 'liking' || f.type === 'wanting')
      return understood(`Rozumiem: ${clause.polish}. Tego zdania świat nie sprawdza ani nie wykonuje.`);
    if (!agent) return understood(`Rozumiem: ${clause.polish}.`);
    if (!groundOrFlag(agent, sim, { rooms: false, traits: null })) return stop;
    const entities = agent.ref.entities.flatMap((id) => sim.entity(id) ?? []);
    const pointing = agent.pointed && agent.kind === 'pronoun';
    const nothingPointed: Verdict = {
      outcome: {
        status: 'not-executable',
        failure: null,
        because: 'Żadna rzecz nie jest zaznaczona, więc nie wiadomo, na co wskazuje to zdanie.',
      },
      feedback:
        'Zdanie jest poprawne, ale żadna rzecz nie jest zaznaczona. Zaznacz rzecz w scenie i powiedz to jeszcze raz.',
    };
    if (complement?.kind === 'question' && f.question === 'where') {
      const thing = entities[0];
      if (!thing) return missing(agent);
      const where = whereIs(thing);
      const verb = animateEntity(thing) ? 'imasu' : 'arimasu';
      return answer(
        `${cap(agent.head.raw.text)} wa ${where.romaji} ${verb}.`,
        `${cap(agent.head.token.polish)} jest ${where.polish}.`,
      );
    }
    if (f.type === 'identity' && complement?.kind === 'question' && f.question === 'what') {
      const thing = entities[0];
      if (!thing) return pointing ? nothingPointed : missing(agent);
      const noun = nounOf(sim, index, thing);
      if (!noun) return understood('Ta rzecz nie ma jeszcze swojego słowa w aktywnym słowniku.');
      const subject = pointing
        ? agent.head.raw.text === 'kore'
          ? 'Sore'
          : agent.head.raw.text === 'sore'
            ? 'Kore'
            : 'Are'
        : cap(agent.head.raw.text);
      return answer(`${subject} wa ${noun.base} desu.`, `To jest ${noun.polish}.`);
    }
    if (f.type === 'identity' && complement && complement.kind === 'noun') {
      const ids = new Set(npLexemes(complement).flatMap((l) => l.ids));
      const known = sim
        .archetypes()
        .some((a) => [a.noun, ...(a.alsoNouns ?? [])].some((n) => n !== null && ids.has(n)));
      if (!entities.length)
        return pointing
          ? nothingPointed
          : understood(`Rozumiem: ${clause.polish}. W scenie nie ma tej rzeczy, więc niczego nie sprawdzam.`);
      if (!known) return understood(`Rozumiem: ${clause.polish}. Tego świat nie potrafi sprawdzić.`);
      const value = entities.some((e) => sim.nouns(e).some((n) => ids.has(n)));
      const first = entities[0]!;
      const real = nounOf(sim, index, first);
      const result = truth(
        value,
        clause,
        real ? `Ta rzecz to „${real.base}” (${real.polish}).` : 'Ta rzecz nie ma tu swojego słowa.',
      );
      if (f.question === true && result.outcome.status !== 'language-error')
        return value ? answer('Hai, sou desu.', 'Tak, zgadza się.') : answer('Iie, chigaimasu.', 'Nie, to coś innego.');
      return result;
    }
    if (f.type === 'property') {
      const adjective = clause.pred.kind === 'adjective' ? clause.pred.lexeme : complement?.head.lexeme;
      const spec = adjective ? propertyFor(adjective.ids) : undefined;
      if (!spec || !entities.length) {
        if (!entities.length && pointing) return nothingPointed;
        return understood(`Rozumiem: ${clause.polish}. Tej cechy świat nie potrafi sprawdzić.`);
      }
      const thing = entities[0]!;
      const actual = stateOf(thing, spec.key);
      if (actual === undefined)
        return understood(
          `Rozumiem: ${clause.polish}. Tej cechy ta rzecz w świecie nie ma, więc niczego nie sprawdzam.`,
        );
      const value = actual === spec.value;
      const because = `${cap(nameOf(sim, thing.id))}: cecha „${adjective?.base ?? ''}” ${value ? 'pasuje' : 'nie pasuje'} do tego, co widać.`;
      if (f.question === true) {
        // Na pytanie o cechę odpowiada się cechą: „Hai, kawaii desu”, „Iie, kawaikunai desu”.
        const base = adjective?.base ?? '';
        const no =
          adjective?.category === 'i-adjective' ? `${inflectAdjective(base, 'negative')} desu` : `${base} ja arimasen`;
        return value ? answer(`Hai, ${base} desu.`, `Tak. ${because}`) : answer(`Iie, ${no}.`, `Nie. ${because}`);
      }
      return truth(value, clause, because);
    }
    return understood(`Rozumiem: ${clause.polish}.`);
  };

  const namedIds = (np: NP): Set<string> => {
    const ids = new Set(npLexemes(np).flatMap((l) => l.ids));
    const kinds = new Set(
      sim
        .archetypes()
        .flatMap((a) => ([a.noun, ...(a.alsoNouns ?? [])].some((n) => n !== null && ids.has(n)) ? [a.key] : [])),
    );
    return new Set(Object.values(sim.world.entities).flatMap((e) => (kinds.has(e.kind) ? [e.id] : [])));
  };

  const checkAction = (clause: Clause): Verdict => {
    const f = clause.frame;
    const keys = actionKeys(clause);
    const idle = understood(`Rozumiem: ${clause.polish}. To zdanie niczego nie uruchamia.`);
    if (f.modality === 'plain' && f.aspect === 'progressive' && f.tense === 'nonpast') {
      const now = skyActs(clause.pred.lexeme?.base ?? '', role(clause, 'agent'), sim.world.env, deps.sky);
      const because = now ? 'Widać to teraz na niebie.' : 'Na niebie tego teraz nie ma.';
      if (now !== null && f.question === true)
        return now ? answer('Hai, sou desu.', `Tak. ${because}`) : answer('Iie, chigaimasu.', `Nie. ${because}`);
      if (now !== null && f.question === false) return truth(now, clause, because);
    }
    if (f.question !== false && f.modality !== 'permission') return idle;
    if (f.modality === 'desire' && f.polarity === 'affirmative' && f.tense === 'nonpast' && clause.pred.lexeme?.group) {
      const skip = new Set([...clause.pred.tail, ...(role(clause, 'agent')?.items ?? [])]);
      const object = role(clause, 'object');
      const marker = object?.items.find((it) => it.category === 'particle' && it.lexeme?.base === 'ga');
      const hint = clause.sentence
        .filter((it) => !skip.has(it) && !(it.category === 'particle' && SENTENCE_END.has(it.lexeme?.base ?? '')))
        .map((it) =>
          it === clause.pred.item
            ? buildVerb(clause.pred.lexeme!.base, clause.pred.lexeme!.group!, 'teKudasai')
            : it === marker
              ? 'wo'
              : it.raw.text,
        )
        .join(' ');
      return understood(
        `Rozumiem: ${clause.polish}. Chęć niczego nie uruchamia. Żeby postać to zrobiła, poproś: ${cap(hint)}.`,
      );
    }
    if (f.modality === 'ability' || f.modality === 'permission') {
      if (f.modality === 'permission' && f.question === false) return idle;
      if (f.tense === 'past') return idle;
      if (!keys.size) {
        const none = noAction(clause);
        return none.outcome.status === 'situational' ? none : idle;
      }
      const verdict = feasible(clause);
      if ('outcome' in verdict) return verdict;
      if (f.modality === 'permission')
        return verdict.ok
          ? answer('Hai, ii desu yo.', 'Tak, można.')
          : answer('Iie, dame desu.', `Nie da się. ${verdict.why}`);
      return truth(verdict.ok, clause, verdict.ok ? 'W tej scenie da się to zrobić.' : verdict.why);
    }
    if (f.modality !== 'plain') return idle;
    if (!keys.size) {
      const verbIds = clause.pred.item.options.flatMap((l) => l.ids);
      const spec = f.aspect === 'progressive' && f.tense === 'nonpast' ? propertyFor(verbIds) : undefined;
      const agent = role(clause, 'agent');
      if (spec && agent && ground(agent, sim, { rooms: false, traits: null })) {
        const thing = agent.ref.entities.flatMap((id) => sim.entity(id) ?? [])[0];
        if (thing)
          return truth(
            stateOf(thing, spec.key) === spec.value,
            clause,
            `${cap(nameOf(sim, thing.id))}: tak teraz wygląda ta rzecz.`,
          );
      }
      const none = noAction(clause);
      return none.outcome.status === 'situational' && f.polarity === 'affirmative' ? none : idle;
    }
    const agent = role(clause, 'agent');
    if (agent && !groundOrFlag(agent, sim, { rooms: false, traits: ['actor'] })) return stop;
    const actors = agent ? agent.ref.entities : null;
    const object =
      role(clause, 'object') ??
      (clause.valency?.with ? (role(clause, 'companion') ?? role(clause, 'instrument')) : undefined);
    const objects = object ? namedIds(object) : null;
    const matches = (request: ActionRequest): boolean =>
      keys.has(request.action) &&
      (!objects || (request.object !== undefined && objects.has(request.object))) &&
      (!actors || actors.includes(request.actor));
    if (f.tense === 'past' && f.aspect === 'simple') {
      const did = context.history.some((h) => matches(h.request));
      return truth(
        did,
        clause,
        did ? 'Ta czynność została wykonana w tej sesji.' : 'W tej sesji nikt jeszcze tego nie zrobił.',
      );
    }
    if (f.aspect === 'progressive' && f.tense === 'nonpast') {
      const who = actors
        ? actors.flatMap((id) => sim.entity(id) ?? [])
        : [actorOf(context.actor)].flatMap((e) => e ?? []);
      const specs = [...keys].flatMap((k) => sim.spec(k) ?? []);
      const doing =
        sim.world.processes.some((p) => matches(p.request) && (actors !== null || p.request.actor === context.actor)) ||
        who.some((e) =>
          specs.some((s) => {
            if (s.does.type === 'posture') return e.state.posture === (s.does.to === 'rise' ? 'stand' : s.does.to);
            return s.continuous === true && e.state.doing === s.clip;
          }),
        );
      return truth(doing, clause, doing ? 'Postać właśnie to robi.' : 'Postać teraz tego nie robi.');
    }
    return idle;
  };

  // ───────────── wykonanie ─────────────

  /**
   * Polecenie z porą („Hachi ji ni okite kudasai”) przenosi świat na tę porę razem z czynnością.
   * W trakcie zadania zegar świata stoi i zdanie go nie rusza.
   */
  const keepTime = (world: Simulation, nps: readonly NP[], verdict: Verdict): Verdict => {
    const { status } = verdict.outcome;
    if (world.clockHeld || (status !== 'executed' && status !== 'already')) return verdict;
    const patch = appointment(nps, world.world.env, deps.sky);
    if (!patch) return verdict;
    world.leap(patch, status === 'executed');
    const { env } = world.world;
    return { ...verdict, feedback: `${verdict.feedback} Na zegarze świata jest ${clockText(env.minute)}.` };
  };

  const clauses = A.clauses;
  const finish = (verdict: Verdict): Run => (verdict === stop || A.issues.length ? languageError() : done(verdict));

  if (clauses.length > 1 && clauses.every(executable)) {
    // Kolejka: najpierw cała próba na kopii świata, żeby niewykonalny krok nie zaczął poprzednich.
    const world = shadowOf(sim);
    const requests: ActionRequest[] = [];
    let moved = false;
    for (const clause of clauses) {
      const built = plan(clause, world);
      if (!('request' in built)) return finish(built);
      const result = world.request(built.request);
      if (!result.ok) return finish(fail(world, result.failure));
      moved ||= result.outcome !== 'already';
      requests.push(result.request);
      world.settle();
    }
    if (!options.dryRun) {
      for (const request of requests) {
        const waiting = sim.busy(request.actor) !== null || sim.world.queue.some((q) => q.actor === request.actor);
        if (waiting && (requests.indexOf(request) > 0 || options.queue)) sim.world.queue.push({ ...request });
        else sim.request(request, options.queue ? { queue: true } : {});
      }
    }
    if (!options.dryRun && moved)
      keepTime(sim, clauses.find((c) => c.nps.some((np) => np.role === 'time'))?.nps ?? [], {
        outcome: { status: 'executed', requests },
        feedback: '',
      });
    const labels = requests.map((r) => sim.spec(r.action)?.label ?? r.action).join(', potem ');
    return finish({
      outcome: { status: moved ? 'executed' : 'already', requests },
      feedback: moved
        ? `${cap(A.polish)}. Kolejno: ${labels}.`
        : `Zdanie jest poprawne, a świat już tak wygląda (${labels}).`,
    });
  }

  const main = clauses.at(-1)!;
  if (executable(main)) {
    const world = options.dryRun ? shadowOf(sim) : sim;
    const built = plan(main, world);
    if (!('request' in built)) return finish(built);
    if (A.issues.length) return languageError();
    const result = world.request(built.request, options.queue ? { queue: true } : {});
    return finish(keepTime(world, main.nps, verdictOf(world, result, main)));
  }
  const f = main.frame;
  if (f.type === 'existence') return finish(checkExistence(main));
  if (f.type === 'action') return finish(checkAction(main));
  return finish(checkDescription(main));
}

const SENTENCE_END: ReadonlySet<string> = new Set(['ka', 'ne', 'yo']);

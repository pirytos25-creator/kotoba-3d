import type { ActionSpec } from './actions.ts';
import { shelfGrid } from './layout.ts';
import type { EventBus } from './events.ts';
import {
  DEFAULT_ENV,
  type ActionRequest,
  type Anchor,
  type Archetype,
  type Entity,
  type EntityInit,
  type Environment,
  type Failure,
  type Process,
  type RequestResult,
  type Room,
  type SceneDef,
  type StateValue,
  type Trait,
  type Vec3,
  type WorldState,
} from './types.ts';

const WALK_SPEED = 1.35;
const RUN_SPEED = 3.6;
const HISTORY_LIMIT = 60;

export interface SimulationOptions {
  scene: SceneDef;
  archetypes: readonly Archetype[];
  actions: readonly ActionSpec[];
  bus: EventBus;
  /** Stan z zapisu. Rzeczy, których zapis nie zna, dostają stan początkowy. */
  saved?: WorldState | null;
}

/** Jeden krok cofania: albo rzeczy i postacie, albo samo niebo i zegar. */
type Undo = { world: string; env?: Environment } | { env: Environment };

/** Co zmienić w rzeczy, gdy układa ją świat, a nie postać ani ręka gracza. */
export interface Placement {
  id: string;
  gone?: boolean;
  pos?: Vec3;
  room?: string;
  on?: string;
}

/** Najkrótsza droga między dwoma wskazaniami tarczy o obwodzie `round`. */
const shortest = (delta: number, round: number): number => delta - round * Math.round(delta / round);

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const dist2 = (a: Vec3, b: Vec3): number => (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2;

/** Przesunięcie z układu rzeczy do układu sceny. */
export function rotate(local: Vec3, yaw: number): Vec3 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [local[0] * c + local[2] * s, local[1], -local[0] * s + local[2] * c];
}

/**
 * Symulacja jednej sceny. Stan jest zwykłym obiektem danych, więc cofnięcie, zapis i odtworzenie
 * to kopiowanie. Czas płynie tylko przez step(), dzięki czemu testy są powtarzalne.
 */
export class Simulation {
  world: WorldState;
  readonly scene: SceneDef;
  /** Rośnie przy każdej nieciągłej zmianie stanu; obraz odświeża się na tej podstawie. */
  version = 0;
  /** Mnożnik upływu czasu czynności: 0 zatrzymuje, 4 przyspiesza. */
  rate = 1;

  private readonly kinds = new Map<string, Archetype>();
  private readonly specs = new Map<string, ActionSpec>();
  private readonly byVerb = new Map<string, ActionSpec[]>();
  private readonly rooms = new Map<string, Room>();
  private readonly bus: EventBus;
  private readonly initial: string;
  private history: Undo[] = [];
  /** Zegar stoi na czas pytania: lekcja nie może zmieniać się pod ręką gracza. */
  clockHeld = false;
  private readonly listeners = new Set<() => void>();
  /** Opisy z treści podstawowej, zanim rozszerzenie dopisało swoje nazwy. */
  private readonly baseKinds: readonly Archetype[];

  constructor({ scene, archetypes, actions, bus, saved }: SimulationOptions) {
    this.scene = scene;
    this.bus = bus;
    this.baseKinds = archetypes;
    for (const a of archetypes) this.kinds.set(a.key, a);
    for (const r of scene.rooms) this.rooms.set(r.id, r);
    this.registerActions(actions);
    this.world = this.build();
    this.initial = JSON.stringify(this.world);
    if (saved && saved.scene === scene.id) this.adopt(saved);
  }

  /**
   * Dopisuje rzeczom i pokojom nazwy z rozszerzenia; pusta lista je zdejmuje. Stan świata zostaje,
   * zmienia się tylko to, jak rzeczy da się nazwać. Rzecz tła dostaje pierwszą nazwę jako główną.
   */
  setExtraNames(
    extra: {
      kinds?: Readonly<Record<string, readonly string[]>>;
      rooms?: Readonly<Record<string, readonly string[]>>;
    } = {},
  ): void {
    for (const kind of this.baseKinds) {
      const more = extra.kinds?.[kind.key] ?? [];
      const [first, ...rest] = kind.noun ? [kind.noun, ...more] : more;
      this.kinds.set(
        kind.key,
        more.length ? { ...kind, noun: first ?? null, alsoNouns: [...(kind.alsoNouns ?? []), ...rest] } : kind,
      );
    }
    for (const room of this.scene.rooms) {
      const more = extra.rooms?.[room.id] ?? [];
      const [first, ...rest] = room.noun ? [room.noun, ...more] : more;
      this.rooms.set(
        room.id,
        more.length ? { ...room, noun: first ?? null, alsoNouns: [...(room.alsoNouns ?? []), ...rest] } : room,
      );
    }
    this.touch();
  }

  // ───────────── odczyt ─────────────

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  entity(id: string | undefined): Entity | null {
    const e = id ? this.world.entities[id] : undefined;
    return e && !e.gone ? e : null;
  }

  entities(): Entity[] {
    return Object.values(this.world.entities).filter((e) => !e.gone);
  }

  archetype(entity: Entity): Archetype {
    const kind = this.kinds.get(entity.kind);
    if (!kind) throw new Error(`Nieznany wzorzec rzeczy: ${entity.kind}`);
    return kind;
  }

  archetypes(): Archetype[] {
    return [...this.kinds.values()];
  }

  has(entity: Entity, trait: Trait): boolean {
    return this.archetype(entity).traits.includes(trait);
  }

  room(id: string | undefined): Room | null {
    return (id && this.rooms.get(id)) || null;
  }

  roomList(): Room[] {
    return [...this.rooms.values()];
  }

  /** Hasła nazywające rzecz: główne i dodatkowe. */
  nouns(entity: Entity): string[] {
    const kind = this.archetype(entity);
    return [...(kind.noun ? [kind.noun] : []), ...(kind.alsoNouns ?? [])];
  }

  /** Rzeczy, które da się nazwać danym hasłem i które teraz istnieją. */
  named(sense: string): Entity[] {
    return this.entities().filter((e) => this.nouns(e).includes(sense));
  }

  roomsNamed(sense: string): Room[] {
    return this.roomList().filter((r) => r.noun === sense || r.alsoNouns?.includes(sense));
  }

  /** Rzecz jest schowana, gdy leży w zamkniętym pojemniku albo została ukryta do szukania. */
  hiddenBy(entity: Entity): Entity | null {
    let current: Entity | null = entity;
    for (let depth = 0; current?.anchor && depth < 6; depth++) {
      const host: Entity | null = this.entity(current.anchor.host);
      if (!host) return null;
      if (current.anchor.relation === 'in' && this.has(host, 'openable') && host.state.open !== true) return host;
      current = host;
    }
    return null;
  }

  visible(entity: Entity): boolean {
    return !entity.gone && entity.state.hidden !== true && !this.hiddenBy(entity);
  }

  spec(key: string): ActionSpec | undefined {
    return this.specs.get(key);
  }

  actionsForVerb(verb: string): readonly ActionSpec[] {
    return this.byVerb.get(verb) ?? [];
  }

  actionList(): ActionSpec[] {
    return [...this.specs.values()];
  }

  /** Czynności, które mają sens na tej rzeczy jako dopełnieniu. */
  actionsOn(entity: Entity): ActionSpec[] {
    return this.actionList().filter((s) => s.object?.traits.some((t) => this.has(entity, t)));
  }

  /** Czynności, które postać może wykonać sama, bez rzeczy. */
  actionsAlone(): ActionSpec[] {
    return this.actionList().filter((s) => !s.object || s.object.optional);
  }

  busy(actor: string): Process | null {
    return this.world.processes.find((p) => p.request.actor === actor) ?? null;
  }

  idle(): boolean {
    return this.world.processes.length === 0 && this.world.queue.length === 0;
  }

  actors(): Entity[] {
    return this.entities().filter((e) => this.has(e, 'actor'));
  }

  roomAt(pos: Vec3): Room | null {
    return (
      this.roomList().find(
        (r) => pos[0] >= r.floor[0] && pos[0] <= r.floor[2] && pos[2] >= r.floor[1] && pos[2] <= r.floor[3],
      ) ?? null
    );
  }

  /** Wysokość, na której leżą rzeczy położone na tej rzeczy. */
  topOf(entity: Entity): number {
    const kind = this.archetype(entity);
    return entity.pos[1] + (kind.surfaceY ?? kind.size[1]);
  }

  // ───────────── rejestr czynności ─────────────

  registerActions(actions: readonly ActionSpec[]): void {
    for (const spec of actions) {
      this.specs.set(spec.key, spec);
      for (const verb of spec.verbs) {
        const list = (this.byVerb.get(verb) ?? []).filter((s) => s.key !== spec.key);
        this.byVerb.set(verb, [...list, spec]);
      }
    }
  }

  registerArchetypes(archetypes: readonly Archetype[]): void {
    for (const a of archetypes) this.kinds.set(a.key, a);
  }

  // ───────────── budowa i odtwarzanie ─────────────

  private build(): WorldState {
    const world: WorldState = {
      scene: this.scene.id,
      entities: {},
      env: { ...DEFAULT_ENV, ...this.scene.env },
      processes: [],
      queue: [],
      seq: 0,
    };
    this.world = world;
    for (const init of this.scene.entities) this.spawn(init);
    return world;
  }

  /** Dodaje rzecz do świata. Gospodarz (`on`/`in`) musi już istnieć. */
  spawn(init: EntityInit): Entity {
    const kind = this.kinds.get(init.kind);
    if (!kind) throw new Error(`Scena używa nieznanego wzorca: ${init.kind}`);
    const room = this.rooms.get(init.room);
    const entity: Entity = {
      id: init.id,
      kind: init.kind,
      room: init.room,
      pos: init.pos ? [...init.pos] : [room?.hub[0] ?? 0, room?.floorY ?? 0, room?.hub[2] ?? 0],
      yaw: init.yaw ?? 0,
      anchor: null,
      state: { ...kind.state, ...init.state },
      gone: init.gone ?? false,
    };
    this.world.entities[entity.id] = entity;
    const hostId = init.on ?? init.in;
    if (hostId) {
      const host = this.world.entities[hostId];
      if (!host) throw new Error(`Rzecz ${init.id} stoi na nieistniejącej rzeczy ${hostId}`);
      entity.anchor = { relation: init.on ? 'on' : 'in', host: hostId };
      if (!init.pos) entity.pos = init.on ? this.slotOn(entity, host) : this.slotIn(entity, host);
      if (init.yaw === undefined) entity.yaw = host.yaw;
    }
    return entity;
  }

  /**
   * Łączy rzecz ze sceny z jej zapisem. Dom, drzewo i zegar stoją tam, gdzie stawia je scena;
   * zapis pamięta miejsce tylko tego, co się rusza.
   */
  private recall(fresh: Entity, saved: Entity): Entity {
    const moves = this.has(fresh, 'portable') || this.has(fresh, 'actor');
    const { pos, yaw, room, anchor } = moves ? saved : fresh;
    return { ...fresh, ...saved, pos, yaw, room, anchor, state: { ...fresh.state, ...saved.state } };
  }

  /** Rzecz leżąca na czymś, co scena przestawiła od czasu zapisu, przenosi się razem z tym. */
  private follow(saved: WorldState, entities: Record<string, Entity>): void {
    for (const entity of Object.values(entities)) {
      const { anchor } = entity;
      if (!anchor || anchor.relation === 'held' || saved.entities[entity.id] === undefined) continue;
      const before = saved.entities[anchor.host];
      const now = entities[anchor.host];
      if (!before || !now || this.has(now, 'portable') || this.has(now, 'actor')) continue;
      const [dx, dy, dz] = now.pos.map((value, i) => value - before.pos[i]!) as Vec3;
      if (dx || dy || dz) entity.pos = [entity.pos[0] + dx, entity.pos[1] + dy, entity.pos[2] + dz];
    }
  }

  private adopt(saved: WorldState): void {
    const fresh = this.world;
    for (const [id, entity] of Object.entries(saved.entities)) {
      const current = fresh.entities[id];
      // Zapis sprzed zmiany sceny może mieć rzecz innego rodzaju pod tym samym identyfikatorem.
      if (current?.kind !== entity.kind || !this.kinds.has(entity.kind)) continue;
      fresh.entities[id] = this.recall(current, entity);
    }
    this.follow(saved, fresh.entities);
    fresh.env = { ...fresh.env, ...saved.env };
    // Czynność przerwana zamknięciem karty nie jest wznawiana: postacie stają tam, gdzie były.
    for (const actor of this.actors()) {
      actor.state.act = null;
      actor.state.gait = null;
    }
    this.touch();
  }

  // ───────────── cofanie i przywracanie ─────────────

  /** Zapamiętuje stan sprzed zmiany, żeby dało się ją cofnąć. */
  checkpoint(): void {
    this.remember({ world: JSON.stringify(this.world) });
  }

  /** Zapamiętuje samo niebo i zegar: cofnięcie godziny nie może cofać tego, co zrobiły postacie. */
  checkpointSky(): void {
    this.remember({ env: { ...this.world.env } });
  }

  /**
   * Przenosi świat na porę, o której mówiło polecenie. `joined`: zmiana należy do czynności, która
   * właśnie się zaczęła, więc jedno cofnięcie zdejmuje obie.
   */
  leap(patch: Partial<Environment>, joined: boolean): void {
    const last = this.history.at(-1);
    if (joined && last && 'world' in last) last.env ??= { ...this.world.env };
    else this.checkpointSky();
    this.setEnvironment(patch);
  }

  private remember(step: Undo): void {
    this.history.push(step);
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
  }

  canUndo(): boolean {
    return this.history.length > 0;
  }

  undo(): boolean {
    const previous = this.history.pop();
    if (!previous) return false;
    if (!('world' in previous)) this.world.env = previous.env;
    else {
      // Cofnięcie czynności dotyczy rzeczy i postaci. Pora dnia i pogoda mają własne kroki,
      // chyba że polecenie samo przestawiło zegar („o ósmej wstań”).
      const env = previous.env ?? this.world.env;
      this.world = JSON.parse(previous.world) as WorldState;
      this.world.env = env;
    }
    this.touch();
    return true;
  }

  /** Przywraca stan początkowy całej sceny, jednego pokoju albo jednej rzeczy. */
  reset(scope: { room?: string; entity?: string } = {}): void {
    this.checkpoint();
    const initial = JSON.parse(this.initial) as WorldState;
    if (!scope.room && !scope.entity) {
      const env = this.world.env;
      this.world = initial;
      this.world.env = env;
    } else {
      for (const [id, entity] of Object.entries(initial.entities)) {
        if (scope.entity ? id !== scope.entity : entity.room !== scope.room) continue;
        this.world.entities[id] = entity;
      }
      const touched = new Set(
        Object.keys(initial.entities).filter((id) => this.world.entities[id] === initial.entities[id]),
      );
      this.world.processes = this.world.processes.filter(
        (p) => !touched.has(p.request.actor) && !touched.has(p.request.object ?? ''),
      );
    }
    this.touch();
  }

  /** Zatrzymuje wszystkie czynności; postacie zostają tam, gdzie stoją. */
  stopAll(): void {
    this.world.processes = [];
    this.world.queue = [];
    for (const actor of this.actors()) {
      actor.state.act = null;
      actor.state.gait = null;
    }
    this.touch();
  }

  snapshot(): WorldState {
    return clone(this.world);
  }

  /**
   * Wczytuje zapisany stan miejsca. Rzecz, której zapis nie zna albo zna pod innym wzorcem,
   * zostaje w stanie początkowym; rzecz, której nie ma już w scenie, znika. Czynności w toku
   * nie są wznawiane: postacie stoją tam, gdzie zastał je zapis.
   */
  restore(saved: WorldState): boolean {
    if (saved.scene !== this.scene.id) return false;
    const initial = JSON.parse(this.initial) as WorldState;
    const entities: Record<string, Entity> = {};
    for (const [id, fresh] of Object.entries(initial.entities)) {
      const old = saved.entities[id];
      const usable = old?.kind === fresh.kind && this.rooms.has(old.room);
      entities[id] = usable ? this.recall(fresh, clone(old)) : fresh;
    }
    // Zakotwiczenie do rzeczy, która zniknęła albo wróciła na początek, traci sens.
    for (const entity of Object.values(entities)) {
      const host = entity.anchor ? entities[entity.anchor.host] : undefined;
      if (entity.anchor && !host) Object.assign(entity, initial.entities[entity.id]);
    }
    this.follow(saved, entities);
    this.world = {
      scene: this.scene.id,
      entities,
      env: { ...initial.env, ...saved.env },
      processes: [],
      queue: [],
      seq: Math.max(initial.seq, Number(saved.seq) || 0),
    };
    for (const actor of this.actors()) {
      actor.state.act = null;
      actor.state.gait = null;
    }
    this.history = [];
    this.touch();
    return true;
  }

  // ───────────── bezpośrednia manipulacja ─────────────

  /** Zmiana cechy rzeczy ręką gracza (nie czynnością postaci). */
  setState(id: string, key: string, value: StateValue, byUser = true): boolean {
    const entity = this.entity(id);
    if (!entity || entity.state[key] === value) return false;
    if (byUser) this.checkpoint();
    this.change(entity, key, value, byUser);
    this.touch();
    return true;
  }

  /** Przeniesienie rzeczy ręką gracza: na blat, do środka albo w wolne miejsce na podłodze. */
  move(id: string, to: { on?: string; in?: string; pos?: Vec3; yaw?: number }): Failure | null {
    const entity = this.entity(id);
    if (!entity) return { code: 'missing', what: id };
    const hostId = to.on ?? to.in;
    const host = hostId ? this.entity(hostId) : null;
    if (hostId && !host) return { code: 'missing', what: hostId };
    if (host && host.id === entity.id) return { code: 'blocked', reason: 'Rzecz nie może leżeć na samej sobie.' };
    if (host && to.in && this.has(host, 'openable') && host.state.open !== true)
      return { code: 'closed-inside', object: entity.id, container: host.id };
    if (host && to.on && !this.has(host, 'surface')) return { code: 'wrong-target', action: 'put', target: host.id };
    if (host && to.in && !this.has(host, 'container')) return { code: 'wrong-target', action: 'put', target: host.id };
    this.checkpoint();
    const from: Vec3 = [...entity.pos];
    this.release(entity);
    if (host) {
      entity.anchor = { relation: to.on ? 'on' : 'in', host: host.id };
      entity.room = host.room;
      entity.pos = to.pos ? [...to.pos] : to.on ? this.slotOn(entity, host) : this.slotIn(entity, host);
    } else if (to.pos) {
      entity.anchor = null;
      entity.pos = [...to.pos];
      entity.room = this.roomAt(to.pos)?.id ?? entity.room;
    }
    if (to.yaw !== undefined) entity.yaw = to.yaw;
    this.carry(entity);
    this.bus.emit({ type: 'ObjectMoved', entity: entity.id, from, to: [...entity.pos], byUser: true });
    this.touch();
    return null;
  }

  setEnvironment(patch: Partial<Environment>): void {
    this.world.env = { ...this.world.env, ...patch };
    this.world.env.minute = ((this.world.env.minute % 1440) + 1440) % 1440;
    this.touch();
  }

  /** Przesuwa zegar o podaną liczbę minut w dowolną stronę; przez północ zmienia się też dzień. */
  shiftTime(minutes: number): void {
    const env = this.world.env;
    const total = env.minute + minutes;
    const days = Math.floor(total / 1440);
    this.world.env = { ...env, minute: total - days * 1440, weekday: (((env.weekday + days) % 7) + 7) % 7 };
    this.touch();
  }

  /** Odkłada bieżącą chwilę do porównania; `null` ją zdejmuje. */
  markMoment(on: boolean): void {
    const { minute, weekday, month } = this.world.env;
    this.setEnvironment({ mark: on ? { minute, weekday, month } : null });
  }

  /** Zamienia bieżącą chwilę z zapamiętaną: dwa razy wraca do punktu wyjścia. */
  swapMoments(): boolean {
    const { minute, weekday, month, mark } = this.world.env;
    if (!mark) return false;
    this.setEnvironment({ ...mark, mark: { minute, weekday, month } });
    return true;
  }

  /**
   * Obraca wskazówkę w stronę `turn` (ułamek obrotu od dwunastej, zgodnie z ruchem zegara).
   * Zegar idzie krótszą drogą, więc minutowa przeprowadzona przez dwunastkę zmienia godzinę.
   */
  turnHand(hand: 'hour' | 'minute' | 'second', turn: number): void {
    const round = { hour: 720, minute: 60, second: 1 }[hand];
    const step = { hour: 5, minute: 1, second: 1 / 60 }[hand];
    const now = this.world.env.minute;
    const goal = now + shortest(turn * round - (now % round), round);
    const delta = Math.round(goal / step) * step - now;
    if (Math.abs(delta) > 1e-6) this.shiftTime(delta);
  }

  /** Układa rzeczy tak, jak chce świat (reżyser, taca do liczenia). Nie zapisuje kroku cofania. */
  arrange(changes: readonly Placement[]): void {
    let changed = false;
    for (const change of changes) {
      const entity = this.world.entities[change.id];
      if (!entity) continue;
      const before = JSON.stringify(entity);
      if (change.on !== undefined || change.pos) this.release(entity);
      if (change.on !== undefined) {
        const host = this.world.entities[change.on];
        if (host) {
          entity.anchor = { relation: 'on', host: host.id };
          entity.room = host.room;
        }
      }
      if (change.pos) entity.pos = [...change.pos];
      if (change.room !== undefined) entity.room = change.room;
      if (change.gone !== undefined) entity.gone = change.gone;
      changed ||= JSON.stringify(entity) !== before;
    }
    if (changed) this.touch();
  }

  // ───────────── czynności ─────────────

  /** Sprawdza, czy czynność da się zacząć, i zaczyna ją (albo ustawia w kolejce postaci). */
  request(input: ActionRequest, options: { queue?: boolean } = {}): RequestResult {
    const request = { ...input };
    const fail = (failure: Failure): RequestResult => {
      this.bus.emit({ type: 'ActionFailed', request, failure });
      return { ok: false, failure, request };
    };
    const spec = this.specs.get(request.action);
    if (!spec) return fail({ code: 'unknown-action', action: request.action });
    const actor = this.entity(request.actor);
    if (!actor || !this.has(actor, 'actor')) return fail({ code: 'no-actor', actor: request.actor });

    this.fillDefaults(spec, request, actor);
    const object = this.entity(request.object);
    const target = this.entity(request.target);
    if (request.object && !object) return fail({ code: 'missing', what: request.object });
    if (spec.object) {
      if (!object && !spec.object.optional) return fail({ code: 'needs-object', action: spec.key });
      if (object && !spec.object.traits.some((t) => this.has(object, t)))
        return fail({ code: 'wrong-object', action: spec.key, object: object.id });
    } else if (object) return fail({ code: 'wrong-object', action: spec.key, object: object.id });
    if (spec.target && spec.target.kind !== 'room') {
      if (!target && !spec.target.optional) return fail({ code: 'needs-target', action: spec.key });
      if (target && spec.target.kind === 'actor' && !this.has(target, 'actor'))
        return fail({ code: 'wrong-target', action: spec.key, target: target.id });
      if (target && spec.target.traits && !spec.target.traits.some((t) => this.has(target, t)))
        return fail({ code: 'wrong-target', action: spec.key, target: target.id });
    }
    if (spec.target?.kind === 'room' && !spec.target.optional && !this.room(request.room))
      return fail({ code: 'needs-target', action: spec.key });
    if (object) {
      const closed = this.hiddenBy(object);
      if (closed) return fail({ code: 'closed-inside', object: object.id, container: closed.id });
    }
    const verdict = this.check(spec, request, actor, object, target);
    if (verdict === 'already') return { ok: true, outcome: 'already', action: spec.key, request };
    if (verdict) return fail(verdict);

    if (options.queue && (this.busy(actor.id) || this.world.queue.some((q) => q.actor === actor.id))) {
      this.world.queue.push(request);
      this.touch();
      return { ok: true, outcome: 'queued', action: spec.key, request };
    }
    this.checkpoint();
    this.world.processes = this.world.processes.filter((p) => p.request.actor !== actor.id);
    this.begin(spec, request, actor);
    return { ok: true, outcome: 'started', action: spec.key, request };
  }

  /** Uzupełnia to, czego czynność potrzebuje, a czego nie podano: najbliższe krzesło, łóżko, zlew. */
  private fillDefaults(spec: ActionSpec, request: ActionRequest, actor: Entity): void {
    const nearest = (trait: Trait): string | undefined =>
      this.entities()
        .filter((e) => this.has(e, trait) && this.visible(e))
        .sort(
          (a, b) =>
            Number(a.room !== actor.room) - Number(b.room !== actor.room) ||
            dist2(a.pos, actor.pos) - dist2(b.pos, actor.pos),
        )[0]?.id;
    const does = spec.does;
    const aim = (id: string | undefined) => {
      if (id && !request.target) request.target = id;
    };
    const head = (id: string | undefined) => {
      if (id && !request.room) request.room = id;
    };
    if (does.type === 'posture' && does.to === 'sit') aim(nearest('seat'));
    if (does.type === 'posture' && does.to === 'lie') aim(nearest('bed'));
    if (does.type === 'travel' && does.mode === 'return') head(this.scene.home ?? actor.room);
    if (does.type === 'travel' && does.mode === 'exit') head(this.room(actor.room)?.doors[0]?.to);
    if (does.type === 'care' && does.mode === 'tidy') head(actor.room);
    if (does.type === 'care' && does.mode === 'cook') aim(nearest('stove'));
    if (does.type === 'care' && does.mode === 'wash') aim(nearest('tap'));
    if (does.type === 'put' && !request.object && typeof actor.state.holding === 'string')
      request.object = actor.state.holding;
    if (does.type === 'throw' && !request.object && typeof actor.state.holding === 'string')
      request.object = actor.state.holding;
  }

  private check(
    spec: ActionSpec,
    request: ActionRequest,
    actor: Entity,
    object: Entity | null,
    target: Entity | null,
  ): Failure | 'already' | null {
    const does = spec.does;
    const blocked = (reason: string): Failure => ({ code: 'blocked', reason });
    switch (does.type) {
      case 'set':
        return object?.state[does.state] === does.value ? 'already' : null;
      case 'consume':
        if (!object) return null;
        if (does.mode === 'drink' && Number(object.state.amount ?? 1) <= 0) return blocked('Naczynie jest puste.');
        return null;
      case 'posture':
        if (does.to === 'sit')
          return !target ? blocked('Nie ma tu na czym usiąść.') : actor.state.seat === target.id ? 'already' : null;
        if (does.to === 'lie')
          return !target
            ? blocked('Nie ma tu łóżka.')
            : actor.state.posture === 'lie' && actor.state.seat === target.id
              ? 'already'
              : null;
        if (does.to === 'stand') return actor.state.posture === 'stand' ? 'already' : null;
        return actor.state.posture === 'lie' ? null : 'already';
      case 'travel': {
        if (does.mode === 'halt') return this.busy(actor.id) || actor.state.doing ? null : 'already';
        if (does.mode === 'wander' || does.mode === 'hop') return null;
        if (target) return null;
        const room = this.room(request.room);
        if (!room) return { code: 'needs-target', action: spec.key };
        if (does.mode === 'exit') return room.id === actor.room ? 'already' : null;
        return room.id === actor.room && actor.state.posture === 'stand' && !actor.state.bathing ? 'already' : null;
      }
      case 'activity':
        if (does.needsOn && object && object.state.on !== true) return blocked('To jest wyłączone.');
        return null;
      case 'take':
        return does.mode === 'hold' && object && actor.state.holding === object.id ? 'already' : null;
      case 'put':
        if (!object) return { code: 'needs-object', action: spec.key };
        if (target && this.has(target, 'openable') && this.has(target, 'container') && !this.has(target, 'surface'))
          return target.state.open === true ? null : { code: 'closed-inside', object: object.id, container: target.id };
        return null;
      case 'transfer':
        if (target?.id === actor.id) return blocked('Nie można przekazać czegoś samemu sobie.');
        if (does.mode === 'give' && object && target?.state.holding === object.id) return 'already';
        if (does.mode === 'receive' && object && actor.state.holding === object.id) return 'already';
        return null;
      case 'throw':
        return null;
      case 'care':
        if (does.mode === 'wash') return object?.state.clean === true ? 'already' : null;
        if (does.mode === 'break') return object?.state.broken === true ? 'already' : null;
        if (does.mode === 'fix') return object?.state.broken === true ? null : 'already';
        if (does.mode === 'cook') return target ? null : blocked('Nie ma tu kuchenki.');
        return this.messIn(request.room ?? actor.room).length ? null : 'already';
      case 'express':
        return null;
      case 'seek': {
        const hidden = this.entities().filter((e) => e.state.hidden === true);
        if (does.mode === 'search') return null;
        if (object) return object.state.hidden === true ? null : 'already';
        return hidden.length ? null : blocked('Nic tu nie jest schowane.');
      }
    }
  }

  private messIn(room: string): Entity[] {
    return this.entities().filter((e) => e.room === room && (e.state.litter === true || e.state.clean === false));
  }

  private begin(spec: ActionSpec, request: ActionRequest, actor: Entity): void {
    const process: Process = { id: ++this.world.seq, request, phase: 'approach', path: [], elapsed: 0, applied: false };
    const goal = this.approachPoint(spec, request, actor);
    const mustMove = goal !== null && dist2(goal.pos, actor.pos) > 0.04;
    if (mustMove || spec.does.type === 'travel') this.standUp(actor);
    if (goal && mustMove) {
      process.path = this.route(actor, goal.pos, goal.room);
      actor.state.gait = spec.gait ?? (spec.does.type === 'travel' && spec.clip === 'run' ? 'run' : 'walk');
    }
    actor.state.doing = null;
    if (!process.path.length) this.enterAct(process, spec, actor);
    this.world.processes.push(process);
    this.bus.emit({ type: 'ActionStarted', process: process.id, request, verb: request.verb ?? null });
    this.touch();
  }

  private standUp(actor: Entity): void {
    if (actor.state.posture === 'stand' && !actor.state.seat) return;
    this.change(actor, 'posture', 'stand', false);
    actor.state.seat = null;
    actor.state.asleep = false;
    actor.state.bathing = false;
    const room = this.room(actor.room);
    if (room) actor.pos[1] = room.floorY;
  }

  private approachPoint(spec: ActionSpec, request: ActionRequest, actor: Entity): { pos: Vec3; room: string } | null {
    const towards = (entity: Entity | null): { pos: Vec3; room: string } | null => {
      if (!entity) return null;
      let root = entity;
      for (let depth = 0; root.anchor && depth < 6; depth++) {
        const host = this.entity(root.anchor.host);
        if (!host || root.anchor.relation === 'held') break;
        root = host;
      }
      if (root.id === actor.id) return null;
      const kind = this.archetype(root);
      const offset = kind.useFrom ?? [0, 0, kind.size[2] / 2 + 0.42];
      const local = rotate(offset, root.yaw);
      const room = this.room(root.room);
      return { pos: [root.pos[0] + local[0], room?.floorY ?? root.pos[1], root.pos[2] + local[2]], room: root.room };
    };
    const does = spec.does;
    if (does.type === 'travel') {
      if (does.mode === 'halt' || does.mode === 'hop') return null;
      const entity = this.entity(request.target);
      if (entity) return towards(entity);
      if (does.mode === 'wander') {
        const room = this.room(actor.room);
        if (!room) return null;
        // Okrąża punkt środkowy pokoju: zawsze w inne miejsce niż to, w którym stoi.
        const angle = Math.atan2(actor.pos[0] - room.hub[0], actor.pos[2] - room.hub[2]) + 2.2;
        const r = Math.min(room.floor[2] - room.floor[0], room.floor[3] - room.floor[1]) * 0.28;
        return {
          pos: [room.hub[0] + Math.sin(angle) * r, room.floorY, room.hub[2] + Math.cos(angle) * r],
          room: room.id,
        };
      }
      const room = this.room(request.room);
      return room ? { pos: [...room.hub], room: room.id } : null;
    }
    if (does.type === 'care' && does.mode === 'tidy') {
      const mess = this.messIn(request.room ?? actor.room)[0];
      return mess ? towards(mess) : null;
    }
    if (spec.approach === 'object') return towards(this.entity(request.object)) ?? towards(this.entity(request.target));
    if (spec.approach === 'target') return towards(this.entity(request.target)) ?? towards(this.entity(request.object));
    return null;
  }

  /** Droga przez drzwi: z pokoju do pokoju prowadzi przez punkty środkowe i przejścia. */
  private route(actor: Entity, goal: Vec3, goalRoom: string): Vec3[] {
    if (actor.room === goalRoom || !this.rooms.has(goalRoom) || !this.rooms.has(actor.room)) return [goal];
    const previous = new Map<string, { from: string; at: Vec3 }>();
    const open = [actor.room];
    const seen = new Set(open);
    while (open.length) {
      const id = open.shift()!;
      if (id === goalRoom) break;
      for (const door of this.rooms.get(id)?.doors ?? []) {
        if (seen.has(door.to) || !this.rooms.has(door.to)) continue;
        seen.add(door.to);
        previous.set(door.to, { from: id, at: door.at });
        open.push(door.to);
      }
    }
    if (!previous.has(goalRoom)) return [goal];
    const path: Vec3[] = [goal];
    for (let id = goalRoom; previous.has(id);) {
      const step = previous.get(id)!;
      path.unshift([...step.at]);
      id = step.from;
    }
    return path;
  }

  private enterAct(process: Process, spec: ActionSpec, actor: Entity): void {
    process.phase = 'act';
    process.elapsed = 0;
    actor.state.gait = null;
    actor.state.act = spec.clip;
    const focus = this.entity(process.request.object) ?? this.entity(process.request.target);
    if (focus && focus.id !== actor.id && dist2(focus.pos, actor.pos) > 0.0004)
      actor.yaw = Math.atan2(focus.pos[0] - actor.pos[0], focus.pos[2] - actor.pos[2]);
    this.touch();
  }

  /** Przesuwa czas o dt sekund. */
  step(dt: number): void {
    const env = this.world.env;
    if (env.flow > 0 && !this.clockHeld) {
      const before = Math.floor(env.minute);
      env.minute += env.flow * dt;
      if (env.minute >= 1440) {
        env.minute -= 1440;
        env.weekday = (env.weekday + 1) % 7;
      }
      if (Math.floor(env.minute) !== before) this.touch();
    }
    const delta = dt * this.rate;
    if (delta <= 0 || !this.world.processes.length) return;
    for (const process of [...this.world.processes]) {
      const spec = this.specs.get(process.request.action);
      const actor = this.entity(process.request.actor);
      if (!spec || !actor) {
        this.finish(process, false);
        continue;
      }
      if (process.phase === 'approach') this.walk(process, spec, actor, delta);
      else {
        process.elapsed += delta;
        if (!process.applied && process.elapsed >= spec.effectAt) {
          process.applied = true;
          this.apply(spec, process.request, actor);
          this.touch();
        }
        if (process.elapsed >= spec.duration) this.finish(process, true);
      }
      this.carryHeld(actor);
    }
  }

  private walk(process: Process, spec: ActionSpec, actor: Entity, delta: number): void {
    let budget = (actor.state.gait === 'run' ? RUN_SPEED : WALK_SPEED) * delta;
    while (budget > 0 && process.path.length) {
      const next = process.path[0]!;
      const dx = next[0] - actor.pos[0];
      const dz = next[2] - actor.pos[2];
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) actor.yaw = Math.atan2(dx, dz);
      if (d <= budget) {
        actor.pos = [next[0], next[1], next[2]];
        budget -= d;
        process.path.shift();
        this.passDoor(actor, next);
      } else {
        actor.pos = [actor.pos[0] + (dx / d) * budget, actor.pos[1], actor.pos[2] + (dz / d) * budget];
        budget = 0;
      }
    }
    if (!process.path.length) {
      const here = this.roomAt(actor.pos);
      if (here) actor.room = here.id;
      this.enterAct(process, spec, actor);
    }
  }

  /** Przechodząc przez przejście, postać otwiera drzwi i zmienia pokój. */
  private passDoor(actor: Entity, at: Vec3): void {
    const doorway = this.room(actor.room)?.doors.find((d) => dist2(d.at, at) < 0.01);
    if (!doorway) return;
    const door = this.entity(doorway.door);
    if (door && door.state.open !== true) this.change(door, 'open', true, false);
    actor.room = doorway.to;
    this.bus.emit({ type: 'PlaceEntered', place: doorway.to });
    this.touch();
  }

  private finish(process: Process, completed: boolean): void {
    this.world.processes = this.world.processes.filter((p) => p !== process);
    const actor = this.entity(process.request.actor);
    if (actor) {
      actor.state.act = null;
      actor.state.gait = null;
    }
    if (completed)
      this.bus.emit({
        type: 'ActionCompleted',
        process: process.id,
        request: process.request,
        verb: process.request.verb ?? null,
      });
    const next = this.world.queue.findIndex((q) => q.actor === process.request.actor);
    if (next >= 0) {
      const [request] = this.world.queue.splice(next, 1);
      // Krok kolejki, który przestał mieć sens, jest pomijany: reszta sekwencji idzie dalej.
      if (request) {
        const result = this.request(request);
        // Krok bez skutku („już tak jest”) albo niemożliwy nie zatrzymuje reszty sekwencji.
        if (!result.ok || result.outcome === 'already')
          this.finish({ id: -1, request, phase: 'act', path: [], elapsed: 0, applied: true }, false);
      }
    }
    this.touch();
  }

  /** Postać przychodzi z innego miejsca świata: staje przy progu, wstaje i porzuca to, co tu robiła. */
  arrive(actorId: string, room: string): void {
    const actor = this.entity(actorId);
    const place = this.room(room);
    if (!actor || !place) return;
    this.world.processes = this.world.processes.filter((p) => p.request.actor !== actorId);
    this.world.queue = this.world.queue.filter((q) => q.actor !== actorId);
    this.standUp(actor);
    actor.state.act = null;
    actor.state.gait = null;
    actor.state.doing = null;
    actor.room = room;
    actor.pos = [...place.hub];
    this.touch();
  }

  /** Dokańcza wszystkie zaczęte czynności bez animacji (tryb bez ruchu, testy). */
  settle(limitSeconds = 600): void {
    const rate = this.rate;
    this.rate = 1;
    for (let t = 0; t < limitSeconds && !this.idle(); t += 0.1) this.step(0.1);
    this.rate = rate;
  }

  private apply(spec: ActionSpec, request: ActionRequest, actor: Entity): void {
    const object = this.entity(request.object);
    const target = this.entity(request.target);
    const does = spec.does;
    if (spec.continuous) actor.state.doing = spec.clip;
    switch (does.type) {
      case 'set':
        if (object) this.change(object, does.state, does.value, false);
        break;
      case 'consume':
        if (!object) break;
        this.change(object, 'amount', 0, false);
        if (does.mode === 'eat') {
          this.release(object);
          object.gone = true;
        }
        break;
      case 'posture':
        if (does.to === 'sit' && target) this.settleOn(actor, target, 'sit');
        else if (does.to === 'lie' && target) {
          this.settleOn(actor, target, 'lie');
          actor.state.asleep = true;
        } else this.standUp(actor);
        break;
      case 'travel':
        if (does.mode === 'halt') actor.state.doing = null;
        if (does.mode === 'enter' && target && this.has(target, 'bath')) {
          this.settleOn(actor, target, 'sit');
          actor.state.bathing = true;
        }
        break;
      case 'activity':
        if (object && this.has(object, 'readable')) this.change(object, 'open', true, false);
        break;
      case 'take':
        if (object && does.mode === 'hold') this.hold(actor, object);
        break;
      case 'put':
        if (object) {
          const host = target ?? this.nearestSurface(actor);
          this.release(object);
          if (host) {
            const inside = this.has(host, 'container') && !this.has(host, 'surface');
            object.anchor = { relation: inside ? 'in' : 'on', host: host.id };
            object.room = host.room;
            object.pos = inside ? this.slotIn(object, host) : this.slotOn(object, host);
          } else this.dropAt(object, actor, 0.5);
        }
        break;
      case 'transfer':
        if (object && target && does.mode === 'give') this.hold(target, object);
        if (object && does.mode === 'receive') this.hold(actor, object);
        break;
      case 'throw':
        if (object) {
          this.release(object);
          this.dropAt(object, actor, 2.2);
          if (this.has(object, 'breakable')) this.change(object, 'broken', true, false);
        }
        break;
      case 'care':
        if (does.mode === 'wash' && object) this.change(object, 'clean', true, false);
        if (does.mode === 'break' && object) this.change(object, 'broken', true, false);
        if (does.mode === 'fix' && object) this.change(object, 'broken', false, false);
        if (does.mode === 'cook') {
          if (target) this.change(target, 'on', true, false);
          if (object) this.change(object, 'cooked', true, false);
        }
        if (does.mode === 'tidy')
          for (const mess of this.messIn(request.room ?? actor.room)) {
            if (mess.state.litter === true) {
              this.release(mess);
              mess.gone = true;
            } else this.change(mess, 'clean', true, false);
          }
        break;
      case 'express':
        this.change(actor, 'mood', does.mood, false);
        break;
      case 'seek':
        if (does.mode === 'find') {
          const found = object ?? this.entities().find((e) => e.state.hidden === true);
          if (found) this.change(found, 'hidden', false, false);
        }
        break;
    }
  }

  // ───────────── położenie rzeczy ─────────────

  private settleOn(actor: Entity, seat: Entity, posture: 'sit' | 'lie'): void {
    actor.pos = [seat.pos[0], this.topOf(seat), seat.pos[2]];
    actor.yaw = seat.yaw;
    actor.room = seat.room;
    actor.state.seat = seat.id;
    this.change(actor, 'posture', posture, false);
  }

  private hold(actor: Entity, object: Entity): void {
    const carried = this.entity(typeof actor.state.holding === 'string' ? actor.state.holding : undefined);
    if (carried && carried.id !== object.id) {
      this.release(carried);
      this.dropAt(carried, actor, 0.45);
    }
    this.release(object);
    object.anchor = { relation: 'held', host: actor.id };
    object.room = actor.room;
    actor.state.holding = object.id;
    this.carryHeld(actor);
  }

  /** Zdejmuje rzecz z tego, na czym leży, i z ręki, która ją trzyma. */
  private release(entity: Entity): void {
    const anchor: Anchor | null = entity.anchor;
    if (anchor?.relation === 'held') {
      const holder = this.world.entities[anchor.host];
      if (holder?.state.holding === entity.id) holder.state.holding = null;
    }
    entity.anchor = null;
  }

  private dropAt(object: Entity, actor: Entity, distance: number): void {
    const from: Vec3 = [...object.pos];
    const room = this.room(actor.room);
    let x = actor.pos[0] + Math.sin(actor.yaw) * distance;
    let z = actor.pos[2] + Math.cos(actor.yaw) * distance;
    if (room) {
      x = Math.min(Math.max(x, room.floor[0] + 0.25), room.floor[2] - 0.25);
      z = Math.min(Math.max(z, room.floor[1] + 0.25), room.floor[3] - 0.25);
    }
    object.pos = [x, room?.floorY ?? 0, z];
    object.room = actor.room;
    this.bus.emit({ type: 'ObjectMoved', entity: object.id, from, to: [...object.pos], byUser: false });
  }

  private nearestSurface(actor: Entity): Entity | null {
    return (
      this.entities()
        .filter((e) => e.room === actor.room && this.has(e, 'surface') && !this.has(e, 'actor'))
        .sort((a, b) => dist2(a.pos, actor.pos) - dist2(b.pos, actor.pos))[0] ?? null
    );
  }

  private carryHeld(actor: Entity): void {
    const held = this.entity(typeof actor.state.holding === 'string' ? actor.state.holding : undefined);
    if (!held) return;
    const hand = rotate([0.22, actor.state.posture === 'stand' ? 0.95 : 0.6, 0.22], actor.yaw);
    held.pos = [actor.pos[0] + hand[0], actor.pos[1] + hand[1], actor.pos[2] + hand[2]];
    held.yaw = actor.yaw;
    held.room = actor.room;
  }

  /** Rzeczy leżące na przeniesionej rzeczy albo w niej jadą razem z nią. */
  private carry(host: Entity): void {
    for (const rider of this.entities()) {
      if (rider.anchor?.host !== host.id || rider.anchor.relation === 'held') continue;
      rider.pos = rider.anchor.relation === 'on' ? this.slotOn(rider, host) : this.slotIn(rider, host);
      rider.room = host.room;
      this.carry(rider);
    }
  }

  /** Wolne miejsce na blacie: siatka od środka na zewnątrz, z odstępem zależnym od wielkości rzeczy. */
  slotOn(item: Entity, host: Entity): Vec3 {
    const hostKind = this.archetype(host);
    const size = this.archetype(item).size;
    const span = Math.max(size[0], size[2], 0.12);
    const taken = this.entities().filter(
      (e) => e.id !== item.id && e.anchor?.host === host.id && e.anchor.relation === 'on',
    );
    const halfW = Math.max(hostKind.size[0] / 2 - span / 2 - 0.03, 0);
    const halfD = Math.max(hostKind.size[2] / 2 - span / 2 - 0.03, 0);
    const step = span + 0.05;
    const y = this.topOf(host);
    let best: Vec3 = [host.pos[0], y, host.pos[2]];
    let bestGap = -1;
    for (let ring = 0; ring <= 6; ring++) {
      for (let ix = -ring; ix <= ring; ix++) {
        for (let iz = -ring; iz <= ring; iz++) {
          if (Math.max(Math.abs(ix), Math.abs(iz)) !== ring) continue;
          const lx = ix * step;
          const lz = iz * step;
          if (Math.abs(lx) > halfW || Math.abs(lz) > halfD) continue;
          const off = rotate([lx, 0, lz], host.yaw);
          const candidate: Vec3 = [host.pos[0] + off[0], y, host.pos[2] + off[2]];
          const gap = Math.min(
            ...taken.map(
              (t) =>
                Math.sqrt(dist2(t.pos, candidate)) - Math.max(...this.archetype(t).size.filter((_, i) => i !== 1)) / 2,
            ),
            9,
          );
          if (gap >= span / 2) return candidate;
          if (gap > bestGap) {
            bestGap = gap;
            best = candidate;
          }
        }
      }
    }
    return best;
  }

  /** Miejsce w środku pojemnika: kolumny i rzędy na kolejnych półkach (układ wspólny z obrazem). */
  slotIn(item: Entity, host: Entity): Vec3 {
    const kind = this.archetype(host);
    const origin = kind.inside ?? [0, 0.1, 0];
    const grid = shelfGrid(kind.size, origin);
    const others = this.entities().filter((e) => e.anchor?.host === host.id && e.anchor.relation === 'in');
    const found = others.findIndex((e) => e.id === item.id);
    const index = found >= 0 ? found : others.length;
    const perShelf = grid.columns * grid.rows;
    const shelf = Math.min(Math.floor(index / perShelf), grid.levels.length - 1);
    const onShelf = index % perShelf;
    const column = onShelf % grid.columns;
    const row = Math.floor(onShelf / grid.columns);
    const lx = grid.columns === 1 ? 0 : -grid.width / 2 + (grid.width / (grid.columns - 1)) * column;
    const lz = grid.rows === 1 ? 0 : (row - (grid.rows - 1) / 2) * -grid.rowGap;
    const off = rotate([origin[0] + lx, grid.levels[shelf] ?? origin[1], origin[2] + lz], host.yaw);
    return [host.pos[0] + off[0], host.pos[1] + off[1], host.pos[2] + off[2]];
  }

  // ───────────── wspólne ─────────────

  private change(entity: Entity, key: string, value: StateValue, byUser: boolean): void {
    const from = entity.state[key] ?? null;
    if (from === value) return;
    entity.state[key] = value;
    this.bus.emit({ type: 'ObjectStateChanged', entity: entity.id, key, from, to: value, byUser });
  }

  private touch(): void {
    this.version++;
    for (const listener of [...this.listeners]) listener();
  }
}

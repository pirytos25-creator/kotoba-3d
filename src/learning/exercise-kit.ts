import { conjugate } from '../language/conjugation.ts';
import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import type { RelationType } from '../lexicon/annotations.ts';
import type { Context as EngineContext, SentenceEngine } from '../semantics/contract.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { StateValue } from '../sim/types.ts';
import type { ChoiceExercise, Exercise, Mechanic, Memory, SceneFacts, Scope, Skill, SupportLevel } from './contract.ts';
import { isRequest, type Analysed, type Corpus, type Word } from './corpus.ts';
import { hashSeed, hex, shuffle, type Rng } from './random.ts';
import { inScope, scopedSenses } from './scope.ts';
import { HELPER_GLOSS, PARTICLE_GLOSS, particleSenses } from './tables.ts';
import { capitalize, polishExact, polishMeanings, romajiAnswers, soundKeys } from './text.ts';

/**
 * Wspólne zaplecze budowniczych zadań: zakres, rzeczy sceny, uczciwe błędne odpowiedzi,
 * zdania autora nadające się do ćwiczeń. Budowniczy zwraca null zawsze, gdy nie da się
 * ułożyć zadania rozwiązywalnego i jednoznacznego.
 */

export interface World {
  sim: Simulation;
  context: EngineContext;
}

export interface Support {
  romaji: string;
  polish: string;
}

export interface NamedThing {
  entity: string;
  /** Hasła z zakresu nazywające rzecz; pierwsze jest główne. */
  names: readonly Sense[];
  primary: Sense;
  raw: SceneFacts['things'][number];
}

export interface SceneAction {
  verb: Sense;
  action: string;
  effect: string;
  /** Widoczne rzeczy, na których czynność teraz zadziała. */
  objects: readonly string[];
  sets: { key: string; value: StateValue } | null;
  /** Rzecz jest dopełnieniem bliższym („X wo …”): wolno ułożyć polecenie ze wzorca autora. */
  direct: boolean;
}

/** Polecenie wykonalne w scenie: „rzecz wo czynność-te kudasai”. */
export interface Command {
  verb: Sense;
  noun: Sense;
  action: string;
  objects: readonly string[];
  romaji: string;
  support: readonly Support[];
  sets: { key: string; value: StateValue } | null;
}

/** Zdanie autora, którego każde słowo jest hasłem zakresu albo słowem pomocniczym z tłumaczeniem. */
export interface Usable {
  analysed: Analysed;
  /** Słowa oceniane: jednoznaczne hasła z zakresu. */
  graded: ReadonlyArray<{ word: Word; sense: Sense }>;
  support: readonly Support[];
}

/** Wszystko, co nie zależy od ziarna: liczone raz dla zakresu, pamięci i sceny. */
export interface Base {
  lexicon: Lexicon;
  corpus: Corpus;
  engine: SentenceEngine | null;
  world: World | null;
  scope: Scope;
  memory: Memory;
  facts: SceneFacts;
  now: Date;
  speech: boolean;
  /** Zakres bez filtra stanu nauki: stąd biorą się błędne odpowiedzi i słowa kontekstu. */
  pool: readonly Sense[];
  /** Hasła do ćwiczenia: zakres z filtrem stanu nauki. */
  study: readonly Sense[];
  /** Hasło zakresu reprezentujące podany identyfikator (duplikaty autora mają jedno). */
  rep(id: string): Sense | undefined;
  isStudy(sense: Sense): boolean;
  groups: ReadonlyMap<string, readonly Sense[]>;
  things: readonly NamedThing[];
  actions: readonly SceneAction[];
  cache: Map<string, unknown>;
}

export interface Ctx extends Base {
  level: SupportLevel;
  seed: string;
  rng: Rng;
  /** Hasło, o które prosi wywołujący; budowniczy nie może go zamienić na inne. */
  wanted: Sense | null;
}

export type Builder = (ctx: Ctx) => Exercise | null;

/** Ile kandydatów budowniczy sprawdza, zanim uzna, że zadania nie da się ułożyć. */
export const TRIES = 48;

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];
export const groupKey = (sense: Sense): string => `${sense.pos}|${sense.kind}`;
export const idsOf = (sense: Sense): string[] => [sense.id, ...sense.duplicates];

export interface BaseInput {
  lexicon: Lexicon;
  corpus: Corpus;
  engine: SentenceEngine | null;
  world: World | null;
  scope: Scope;
  memory: Memory;
  facts: SceneFacts;
  now: Date;
  speech: boolean;
  exclude: ReadonlySet<string>;
}

export function prepare(input: BaseInput): Base {
  const { lexicon, scope, memory, facts, now, exclude } = input;
  const kept = (s: Sense): boolean => !idsOf(s).some((id) => exclude.has(id));
  const pool = scopedSenses(lexicon, { ...scope, status: 'all' }, memory, now).filter(kept);
  const byKey = new Map(pool.map((s) => [s.canonicalId, s]));
  const studyKeys = new Set(scopedSenses(lexicon, scope, memory, now).map((s) => s.canonicalId));
  const study = pool.filter((s) => studyKeys.has(s.canonicalId));
  const rep = (id: string): Sense | undefined => {
    const sense = lexicon.get(id);
    return sense && inScope(sense, scope) ? byKey.get(sense.canonicalId) : undefined;
  };

  const groups = new Map<string, Sense[]>();
  for (const sense of pool) {
    const group = groups.get(groupKey(sense));
    if (group) group.push(sense);
    else groups.set(groupKey(sense), [sense]);
  }

  const things: NamedThing[] = [];
  for (const raw of facts.things) {
    if (!raw.visible) continue;
    const names = unique(raw.senses.flatMap((id) => rep(id) ?? []));
    const primary = names[0];
    if (primary) things.push({ entity: raw.entity, names, primary, raw });
  }
  const visible = new Set(facts.things.filter((t) => t.visible).map((t) => t.entity));
  const actions: SceneAction[] = [];
  for (const raw of facts.actions) {
    const verb = rep(raw.verb);
    if (!verb) continue;
    actions.push({
      verb,
      action: raw.action,
      effect: raw.effect ?? raw.action,
      objects: raw.objects.filter((o) => visible.has(o)),
      sets: raw.sets ?? null,
      direct: raw.direct === true,
    });
  }

  return {
    lexicon,
    corpus: input.corpus,
    engine: input.engine,
    world: input.world,
    scope,
    memory,
    facts,
    now,
    speech: input.speech,
    pool,
    study,
    rep,
    isStudy: (sense) => studyKeys.has(sense.canonicalId),
    groups,
    things,
    actions,
    cache: new Map(),
  };
}

/** Wartość liczona raz na zakres i scenę. */
export function cached<T>(base: Base, key: string, make: () => T): T {
  if (!base.cache.has(key)) base.cache.set(key, make());
  return base.cache.get(key) as T;
}

/**
 * Kandydaci na cel zadania: żądane hasło albo hasła do nauki spełniające warunek, w losowej
 * kolejności. Warunek jest sprawdzany dopiero po przetasowaniu i tylko do zebrania `limit` haseł.
 */
export function candidates(ctx: Ctx, eligible: (sense: Sense) => boolean, limit = TRIES): Sense[] {
  if (ctx.wanted) return eligible(ctx.wanted) ? [ctx.wanted] : [];
  const out: Sense[] = [];
  for (const sense of shuffle(ctx.rng, ctx.study)) {
    if (out.length >= limit) break;
    if (eligible(sense)) out.push(sense);
  }
  return out;
}

// ───────────── relacje i uczciwość błędnych odpowiedzi ─────────────

export function related(lexicon: Lexicon, a: Sense, b: Sense, types?: readonly RelationType[]): boolean {
  const other = new Set(idsOf(b));
  return idsOf(a).some((id) =>
    lexicon
      .relationsOf(id)
      .some((r) => (!types || types.includes(r.type)) && (other.has(r.from) || other.has(r.to)) && r.from !== r.to),
  );
}

const profiles = new WeakMap<Sense, { sounds: Set<string>; meanings: Set<string> }>();
function profile(sense: Sense): { sounds: Set<string>; meanings: Set<string> } {
  let p = profiles.get(sense);
  if (!p) {
    const keys = romajiAnswers(sense).map(soundKeys);
    p = {
      sounds: new Set(keys.flatMap((k) => [k.strict, k.loose, k.joined])),
      meanings: new Set(polishMeanings(sense.polish)),
    };
    profiles.set(sense, p);
  }
  return p;
}

const overlaps = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].some((x) => b.has(x));

/**
 * Czy `b` mogłoby uchodzić za poprawną odpowiedź tam, gdzie celem jest `a`: to samo hasło,
 * duplikat, homonim (to samo brzmienie), synonim (wspólne polskie znaczenie) albo kategoria i jej element.
 */
export function clash(lexicon: Lexicon, a: Sense, b: Sense): boolean {
  if (a.canonicalId === b.canonicalId) return true;
  if (a.homonyms.includes(b.id) || b.homonyms.includes(a.id)) return true;
  const pa = profile(a);
  const pb = profile(b);
  return overlaps(pa.sounds, pb.sounds) || overlaps(pa.meanings, pb.meanings) || related(lexicon, a, b, ['category']);
}

/**
 * Hasła zakresu o tym samym polskim znaczeniu co cel, razem z dopowiedzeniem w nawiasie. W odpowiedzi
 * pisanej są uznawane jako inna poprawna odpowiedź: gracz, który wpisał drugie słowo o tym znaczeniu,
 * nie popełnił błędu. „Być (rzeczy)” i „Być (żywi)” synonimami nie są.
 */
export function synonyms(ctx: Base, target: Sense): Sense[] {
  const index = cached(ctx, 'synonyms', () => {
    const byMeaning = new Map<string, Sense[]>();
    for (const sense of ctx.pool)
      for (const meaning of polishExact(sense.polish)) {
        const list = byMeaning.get(meaning);
        if (list) list.push(sense);
        else byMeaning.set(meaning, [sense]);
      }
    return byMeaning;
  });
  const found = polishExact(target.polish).flatMap((meaning) => index.get(meaning) ?? []);
  return unique(found).filter((s) => s.canonicalId !== target.canonicalId);
}

/** Dwa hasła mają wspólne polskie znaczenie (bez dopowiedzeń w nawiasach). */
export const sameMeaning = (a: Sense, b: Sense): boolean => overlaps(profile(a).meanings, profile(b).meanings);

export interface DistractorOptions {
  /** Etykieta opcji: zapis japoński albo polskie znaczenie. Decyduje, co musi być różne. */
  label: 'romaji' | 'polish';
  count?: number;
  /** Najmniejsza liczba błędnych odpowiedzi, przy której zadanie ma sens (domyślnie 2). */
  min?: number;
  /** Dodatkowe hasła, z którymi błędna odpowiedź nie może się mylić (inne nazwy tej samej rzeczy). */
  avoid?: readonly Sense[];
  allow?: (sense: Sense) => boolean;
}

/** Ile błędnych odpowiedzi dostaje zadanie na danym poziomie wsparcia. */
export const distractorCount = (level: SupportLevel): number => (level === 'assisted' ? 2 : 3);

/**
 * Błędne odpowiedzi dla celu: ta sama część mowy i rodzaj znaczenia, z zakresu, na pewno błędne.
 * Pierwszeństwo mają hasła, które gracz już z celem pomylił, potem relacja „confusable”, potem
 * ta sama podkategoria i dział. Zwraca null, gdy uczciwych kandydatów jest mniej niż dwóch.
 */
export function distractors(ctx: Ctx, target: Sense, options: DistractorOptions): Sense[] | null {
  const { lexicon, memory } = ctx;
  const avoid = [target, ...(options.avoid ?? [])];
  const mine = memory[target.canonicalId]?.confusions ?? {};
  const tier = (s: Sense): number => {
    if (mine[s.canonicalId] || memory[s.canonicalId]?.confusions[target.canonicalId]) return 0;
    if (related(lexicon, target, s, ['confusable'])) return 1;
    if (s.volume !== target.volume || s.entry.section !== target.entry.section) return 4;
    return s.entry.topic === target.entry.topic ? 2 : 3;
  };
  const fair = (ctx.groups.get(groupKey(target)) ?? []).filter(
    (s) => (options.allow?.(s) ?? true) && !avoid.some((a) => clash(lexicon, a, s)),
  );
  const ranked = shuffle(ctx.rng, fair)
    .map((sense) => ({ sense, tier: tier(sense) }))
    .sort((a, b) => a.tier - b.tier);
  const chosen: Sense[] = [];
  for (const { sense } of ranked) {
    if (chosen.length >= (options.count ?? distractorCount(ctx.level))) break;
    // Dwie błędne odpowiedzi też nie mogą wyglądać tak samo.
    const p = profile(sense);
    const taken = chosen.some((c) =>
      options.label === 'romaji' ? overlaps(profile(c).sounds, p.sounds) : overlaps(profile(c).meanings, p.meanings),
    );
    if (!taken) chosen.push(sense);
  }
  return chosen.length >= (options.min ?? 2) ? chosen : null;
}

// ───────────── składanie zadania ─────────────

export const typedLevel = (level: SupportLevel): boolean => level !== 'assisted' && level !== 'recognition';

/** Podpowiedzi od najlżejszej; ostatnia odsłania odpowiedź. Na poziomie bez wsparcia nie ma żadnej. */
export function ladder(level: SupportLevel, light: readonly string[], reveal: string | null): string[] {
  if (level === 'unassisted') return [];
  if (level === 'transfer') return light.slice(0, 1);
  return reveal ? [...light, reveal] : [...light];
}

export interface Head {
  mechanic: Mechanic;
  skill: Skill;
  targets: readonly Sense[];
  instruction: string;
  /** Treść zadania wchodząca do identyfikatora: to samo ziarno i ta sama treść dają ten sam identyfikator. */
  signature: string;
  light?: readonly string[];
  reveal?: string | null;
  support?: readonly Support[];
  speak?: string | null;
  focus?: readonly string[];
  context?: string;
}

export function head(ctx: Ctx, h: Head) {
  const targets = unique(h.targets.map((s) => s.id));
  const seen = new Set<string>();
  const support = (h.support ?? []).filter((s) => !seen.has(s.romaji) && !!seen.add(s.romaji));
  return {
    id: `${h.mechanic}:${hex(hashSeed(ctx.seed, h.mechanic, ctx.level, targets.join(','), h.signature))}`,
    mechanic: h.mechanic,
    skill: h.skill,
    targets,
    instruction: h.instruction,
    support,
    hints: ladder(ctx.level, h.light ?? [], h.reveal ?? null),
    speak: h.speak ?? null,
    ...(h.focus && h.focus.length > 0 && { focus: h.focus }),
    ...(h.context !== undefined && { context: h.context }),
  };
}

export interface Option {
  label: string;
  sense: Sense | null;
}

/** Zadanie wyboru z jedną poprawną opcją. Zwraca null, gdy dwie opcje wyglądają tak samo. */
export function choice(
  ctx: Ctx,
  h: Omit<Head, 'signature' | 'reveal'>,
  prompt: ChoiceExercise['prompt'],
  correct: Option,
  wrong: readonly Option[],
): ChoiceExercise | null {
  const all = shuffle(ctx.rng, [correct, ...wrong]);
  if (new Set(all.map((o) => o.label.trim().toLowerCase())).size !== all.length || wrong.length < 1) return null;
  const options = all.map((o, at) => ({ id: `o${at + 1}`, label: o.label, sense: o.sense?.id ?? null }));
  const correctId = options[all.indexOf(correct)]?.id;
  if (!correctId) return null;
  return {
    ...head(ctx, {
      ...h,
      signature: `${prompt.text ?? ''}|${prompt.showSense ?? ''}|${all.map((o) => o.label).join('|')}`,
      reveal: `Odpowiedź: «${correct.label}».`,
    }),
    kind: 'choice',
    prompt,
    options,
    correct: [correctId],
  };
}

// ───────────── słowa pomocnicze i zdania autora ─────────────

/** Tłumaczenie słowa, które stoi w zdaniu, ale nie jest oceniane. null: słowo jest hasłem zakresu i tłumaczenia nie potrzebuje. */
function helperFor(
  base: Base,
  text: string,
  senses: readonly Sense[],
  gloss: string | null,
): Support | null | 'unusable' {
  const inVolumes = senses.filter((s) => base.scope.volumes.includes(s.volume));
  if (inVolumes.some((s) => base.rep(s.id))) return null;
  const polish =
    inVolumes.length > 0 ? unique(inVolumes.map((s) => s.polish)).join(' / ') : (gloss ?? HELPER_GLOSS[text]);
  return polish ? { romaji: text, polish } : 'unusable';
}

/** Słowa pomocnicze dla wzorca zdania („wo”, „kudasai”); null, gdy któregoś nie da się objaśnić. */
export function supportFor(base: Base, words: readonly string[]): Support[] | null {
  const out: Support[] = [];
  for (const text of words) {
    const particle = PARTICLE_GLOSS[text];
    const senses = particle !== undefined ? particleSenses(base.lexicon, text) : base.lexicon.lookup(text);
    const helper = helperFor(base, text, senses, particle ?? null);
    if (helper === 'unusable') return null;
    if (helper) out.push(helper);
  }
  return out;
}

/** Zdania autora z zakresu, w których każde słowo jest hasłem zakresu albo słowem pomocniczym z tłumaczeniem. */
export function usableSentences(base: Base): readonly Usable[] {
  return cached(base, 'usable', () => {
    const { scope } = base;
    const out: Usable[] = [];
    for (const analysed of base.corpus.sentences) {
      const { sentence, words } = analysed;
      if (!analysed.resolved || !scope.volumes.includes(sentence.volume)) continue;
      if (scope.sections.length > 0 && !scope.sections.includes(`${sentence.volume}:${sentence.section}`)) continue;
      const graded: Array<{ word: Word; sense: Sense }> = [];
      const support: Support[] = [];
      let ok = true;
      for (const word of words) {
        if (word.kind === 'particle' || word.kind === 'helper') {
          const senses = word.kind === 'particle' ? particleSenses(base.lexicon, word.text) : [];
          const helper = helperFor(base, word.text, senses, word.gloss);
          if (helper === 'unusable') ok = false;
          else if (helper) support.push(helper);
          continue;
        }
        const inVolumes = word.senses.filter((s) => scope.volumes.includes(s.volume));
        const reps = unique(inVolumes.flatMap((s) => base.rep(s.id) ?? []));
        const meanings = new Set(inVolumes.map((s) => s.canonicalId));
        if (reps.length === 1 && meanings.size === 1) graded.push({ word, sense: reps[0] as Sense });
        else {
          const helper = helperFor(base, word.text, word.senses, null);
          if (helper === 'unusable') ok = false;
          else if (helper) support.push(helper);
        }
      }
      if (ok) out.push({ analysed, graded, support });
    }
    return out;
  });
}

// ───────────── polecenia wykonalne w scenie ─────────────

function patternCommands(base: Base): Command[] {
  const { scope, corpus } = base;
  if (!corpus.attests(scope.volumes, isRequest)) return [];
  const support = supportFor(base, ['wo', 'kudasai']);
  if (!support) return [];
  const takesWo = cached(base, 'takesWo', () => corpus.takesWo(scope.volumes));
  const out: Command[] = [];
  for (const action of base.actions) {
    const { verb } = action;
    if (!action.direct || !verb.verbGroup || !takesWo.has(verb.canonicalId)) continue;
    let te: string;
    try {
      te = conjugate(verb.base, verb.verbGroup, 'te');
    } catch {
      continue;
    }
    const byNoun = new Map<string, { noun: Sense; objects: string[] }>();
    for (const thing of base.things) {
      // Osoba jako dopełnienie zwykle wymaga innej partykuły („tomodachi ni…”, „tomodachi to…”).
      if (!action.objects.includes(thing.entity) || thing.raw.traits.includes('actor')) continue;
      const entry = byNoun.get(thing.primary.canonicalId) ?? { noun: thing.primary, objects: [] };
      entry.objects.push(thing.entity);
      byNoun.set(thing.primary.canonicalId, entry);
    }
    for (const { noun, objects } of byNoun.values())
      out.push({
        verb,
        noun,
        action: action.action,
        objects,
        romaji: `${capitalize(noun.base)} wo ${te} kudasai.`,
        support,
        sets: action.sets,
      });
  }
  return out;
}

/** Hasło należy do tomu, którego zakres nie obejmuje. */
export function outsideVolumes(lexicon: Lexicon, scope: Scope, id: string | null): boolean {
  const sense = id ? lexicon.get(id) : undefined;
  return !!sense && !scope.volumes.includes(sense.volume);
}

function engineCommands(base: Base): Command[] {
  const { engine, world, scope, lexicon } = base;
  if (!engine || !world) return [];
  const out: Command[] = [];
  for (const d of engine.suggest(world.sim, world.context, 40)) {
    const frame = d.frame;
    const object = frame.roles.object;
    if (frame.type !== 'action' || frame.modality !== 'request' || !frame.predicate?.sense || !object?.sense) continue;
    if (Object.keys(frame.roles).length !== 1) continue;
    const verb = base.rep(frame.predicate.sense);
    const noun = base.rep(object.sense);
    const action = base.actions.find(
      (a) => a.verb.canonicalId === verb?.canonicalId && a.objects.some((o) => object.entities.includes(o)),
    );
    if (!verb || !noun || !action) continue;
    // Zdanie silnika ze słowem z wyłączonego tomu nie trafia do zadania.
    if (d.tokens.some((t) => outsideVolumes(lexicon, scope, t.sense))) continue;
    out.push({
      verb,
      noun,
      action: action.action,
      objects: action.objects.filter((o) => object.entities.includes(o)),
      romaji: d.romaji,
      support: d.tokens
        .filter((t) => !(t.sense && base.rep(t.sense)))
        .map((t) => ({ romaji: t.text, polish: t.polish })),
      sets: action.sets,
    });
  }
  return out;
}

/**
 * Polecenia wykonalne teraz w scenie. Z silnikiem zdań pochodzą z `suggest`; bez niego ze wzorca
 * autora „X wo …-te kudasai”, wyłącznie dla czasowników, które w zdaniach autora stoją po „wo”,
 * i wyłącznie dla par rzecz–czynność, które scena zgłasza jako możliwe.
 */
export function commands(base: Base): readonly Command[] {
  return cached(base, 'commands', () => {
    const all = [...engineCommands(base), ...patternCommands(base)];
    const seen = new Set<string>();
    return all
      .filter((c) => {
        const key = `${c.verb.canonicalId}|${c.noun.canonicalId}|${c.action}`;
        return !seen.has(key) && !!seen.add(key);
      })
      .sort((a, b) => `${a.verb.id}${a.noun.id}`.localeCompare(`${b.verb.id}${b.noun.id}`));
  });
}

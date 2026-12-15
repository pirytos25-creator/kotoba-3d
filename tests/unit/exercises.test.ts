import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { romajiKey } from '../../src/language/romaji.ts';
import {
  MECHANICS,
  SUPPORT_LEVELS,
  type Exercise,
  type Mechanic,
  type Memory,
  type SceneFacts,
  type Scope,
  type SupportLevel,
  type WorldGoal,
} from '../../src/learning/contract.ts';
import {
  createExerciseFactory,
  defects,
  IMPLEMENTED,
  modelAnswer,
  type GenerateInput,
} from '../../src/learning/exercises.ts';
import { holds } from '../../src/app/state/goals.ts';
import { direct } from '../../src/content/base/director.ts';
import { BASE_SKY_WORDS } from '../../src/content/base/sky.ts';
import { sceneFacts } from '../../src/learning/facts.ts';
import { judge } from '../../src/learning/grading.ts';
import { recordAnswer, recordExercise } from '../../src/learning/memory.ts';
import { createReviewScheduler, type ReviewScheduler } from '../../src/learning/scheduler.ts';
import { inScope, sectionKey } from '../../src/learning/scope.ts';
import { foldPolish, type Lexicon, type Sense } from '../../src/lexicon/lexicon.ts';
import type { Description, SentenceEngine, Token } from '../../src/semantics/contract.ts';
import { after, clockFacts, homeFacts, NOW, practised, scopeOf, senseOf } from './learning-helpers.ts';
import { curriculum1, curriculumBoth, lexicon1, lexiconBoth, makeClock, makeHome } from './world.ts';
import { doDeed, layStones } from '../../src/content/base/director.ts';

let scheduler: ReviewScheduler;
beforeAll(async () => {
  scheduler = await createReviewScheduler();
});

const T1 = scopeOf([1]);
// Oba tomy załadowane, zakres ograniczony do Tomu I: najostrzejsza próba szczelności.
const factory = createExerciseFactory({ lexicon: lexiconBoth, curriculum: curriculumBoth });
const home = homeFacts(lexiconBoth, T1);
const clock = clockFacts(lexiconBoth, T1);
/** Liczyć kamienie można tylko tam, gdzie stoi taca; resztę zadań ćwiczy się w mieszkaniu. */
const placeOf = (mechanic: Mechanic | undefined) => (mechanic === 'quantity-manifestation' ? clock : home);
const NOT_IMPLEMENTED = MECHANICS.filter((m) => !IMPLEMENTED.includes(m));

// Jedna pusta pamięć dla wszystkich wywołań: fabryka rozpoznaje tę samą sytuację po tożsamości obiektów.
const NO_MEMORY: Memory = {};
const make = (extra: Partial<GenerateInput> & { seed: string | number }): Exercise | null =>
  factory.generate({
    scope: T1,
    memory: NO_MEMORY,
    facts: home.facts,
    level: 'recognition',
    now: NOW,
    speech: true,
    ...extra,
  });

/** Kilka zadań tej samej mechaniki z kolejnych ziaren. */
const several = (mechanic: Mechanic, count: number, extra: Partial<GenerateInput> = {}): Exercise[] =>
  Array.from({ length: count }, (_, i) =>
    make({
      mechanic,
      facts: placeOf(mechanic).facts,
      seed: `ziarno-${i}`,
      level: SUPPORT_LEVELS[i % 4] ?? 'recall',
      ...extra,
    }),
  ).flatMap((e) => e ?? []);

// Niezależne od generatora miary „to samo słowo” i „to samo znaczenie”.
const sounds = (s: Sense): string[] => [...s.forms, s.base].map((f) => romajiKey(f));
const meanings = (s: Sense): string[] =>
  s.polish
    .replace(/\([^)]*\)/g, ' ')
    .split(/[/,;]/)
    .map(foldPolish)
    .filter(Boolean);
const shares = (a: readonly string[], b: readonly string[]): boolean => a.some((x) => b.includes(x));

/** Wszystkie identyfikatory haseł, które zadanie pokazuje albo ocenia. */
function sensesIn(exercise: Exercise): string[] {
  const out = [...exercise.targets];
  if (exercise.prompt.showSense) out.push(exercise.prompt.showSense);
  if (exercise.kind === 'choice') for (const o of exercise.options) if (o.sense) out.push(o.sense);
  if (exercise.kind === 'world') out.push(...Object.values(exercise.names ?? {}));
  return out;
}

/** Warunki, które musi spełniać każde zadanie, niezależnie od mechaniki. */
function checkExercise(exercise: Exercise, lexicon: Lexicon, scope: Scope): void {
  const label = `${exercise.id} ${JSON.stringify(exercise.prompt)}`;
  expect(defects(exercise, lexicon, scope), label).toEqual([]);
  expect(JSON.stringify(exercise), label).not.toMatch(scope.volumes.includes(2) ? /t3-/ : /t2-/);
  expect(exercise.instruction.length, label).toBeGreaterThan(5);
  // Wykrzyknik może pochodzić tylko z materiału autora cytowanego w podpowiedzi, nigdy z polecenia.
  expect(exercise.instruction, label).not.toContain('!');
  expect(MECHANICS, label).toContain(exercise.mechanic);

  for (const id of sensesIn(exercise)) {
    const sense = lexicon.get(id);
    expect(sense && inScope(sense, { ...scope, status: 'all' }), `${label}: ${id} poza zakresem`).toBe(true);
  }
  for (const s of exercise.support) expect(s.polish.length, `${label}: ${s.romaji} bez tłumaczenia`).toBeGreaterThan(0);

  expect(judge(exercise, modelAnswer(exercise), lexicon).correct, `${label}: wzorzec nie przechodzi`).toBe(true);

  if (exercise.kind === 'choice') {
    expect(exercise.correct, label).toHaveLength(1);
    expect(exercise.options.length, label).toBeGreaterThanOrEqual(2);
    expect(new Set(exercise.options.map((o) => o.label.toLowerCase())).size, label).toBe(exercise.options.length);
    const right = exercise.options.filter((o) => exercise.correct.includes(o.id));
    expect(right, label).toHaveLength(1);
    const target = right[0]?.sense ? lexicon.get(right[0].sense) : undefined;
    for (const option of exercise.options) {
      const verdict = judge(exercise, { kind: 'choice', option: option.id }, lexicon);
      expect(verdict.correct, label).toBe(exercise.correct.includes(option.id));
      const other = option.sense ? lexicon.get(option.sense) : undefined;
      if (!target || !other || other.id === target.id) continue;
      // Błędna opcja nie może być tym samym hasłem, homonimem ani synonimem poprawnej.
      expect(other.canonicalId, `${label}: duplikat jako błędna opcja`).not.toBe(target.canonicalId);
      expect(shares(sounds(other), sounds(target)), `${label}: homonim ${other.id}`).toBe(false);
      expect(shares(meanings(other), meanings(target)), `${label}: synonim ${other.id}`).toBe(false);
      expect(`${other.pos}|${other.kind}`, `${label}: inna część mowy`).toBe(`${target.pos}|${target.kind}`);
    }
  }
  if (exercise.kind === 'assemble') {
    const wrongOrder = [...exercise.tokens];
    expect(
      judge(exercise, { kind: 'assemble', tokens: wrongOrder }, lexicon).correct,
      `${label}: klocki już ułożone`,
    ).toBe(false);
    for (const solution of exercise.solutions)
      expect(judge(exercise, { kind: 'assemble', tokens: solution }, lexicon).correct, label).toBe(true);
  }
  if (exercise.kind === 'type') {
    expect(judge(exercise, { kind: 'type', text: '' }, lexicon).correct, label).toBe(false);
    for (const accepted of exercise.accepted)
      expect(judge(exercise, { kind: 'type', text: accepted }, lexicon).correct, label).toBe(true);
  }
  if (exercise.kind === 'world')
    expect(judge(exercise, { kind: 'world', satisfied: false, touched: [] }, lexicon).correct, label).toBe(false);
}

describe('dostępność mechanik', () => {
  it('zna wszystkie 40 rodzin, a dla niezaimplementowanych zwraca false', () => {
    const available = factory.available(T1, {}, home.facts, NOW, { speech: true });
    expect(Object.keys(available).sort()).toEqual([...MECHANICS].sort());
    expect(IMPLEMENTED.length + NOT_IMPLEMENTED.length).toBe(40);
    for (const mechanic of NOT_IMPLEMENTED) {
      expect(available[mechanic], mechanic).toBe(false);
      expect(make({ mechanic, seed: 1 }), mechanic).toBeNull();
    }
  });

  it('w swoim miejscu, z głosem i z historią gracza, każda zaimplementowana mechanika daje zadanie', () => {
    const samui = senseOf(lexiconBoth, 'samui');
    const atsui = senseOf(lexiconBoth, 'atsui', 'Gorący');
    let memory: Memory = practised({}, senseOf(lexiconBoth, 'hon'), scheduler, { times: 2 });
    memory = recordAnswer(
      memory,
      {
        sense: samui,
        mechanic: 'open-recall',
        skill: 'recall',
        verdict: { correct: false, quality: 'wrong', mistakenFor: atsui.canonicalId },
        hint: 0,
        context: 'test',
      },
      NOW,
      scheduler,
    );
    const available = {
      home: factory.available(T1, memory, home.facts, NOW, { speech: true }),
      clock: factory.available(T1, memory, clock.facts, NOW, { speech: true }),
    };
    const needsAnnotations: Mechanic[] = lexiconBoth.relations.length === 0 ? ['semantic-association'] : [];
    for (const mechanic of IMPLEMENTED)
      if (!needsAnnotations.includes(mechanic))
        expect(available[placeOf(mechanic) === clock ? 'clock' : 'home'][mechanic], mechanic).toBe(true);
  });

  it('bez sceny zostają mechaniki słownikowe i zdaniowe; bez głosu nie ma zadań słuchowych', () => {
    const empty: SceneFacts = { place: 'nigdzie', things: [], actions: [], actors: [] };
    const available = factory.available(T1, {}, empty, NOW);
    for (const mechanic of [
      'object-identification',
      'object-naming',
      'action-execution',
      'multi-step',
      'quantity-recognition',
    ] as const)
      expect(available[mechanic], mechanic).toBe(false);
    for (const mechanic of [
      'open-recall',
      'reverse-translation',
      'conjugation',
      'sentence-assembly',
      'source-sentence',
      'particle-selection',
    ] as const)
      expect(available[mechanic], mechanic).toBe(true);
    expect(available['audio-identification']).toBe(false);
    expect(available['listening-to-reality']).toBe(false);
    expect(make({ mechanic: 'audio-identification', seed: 1, speech: false })).toBeNull();
  });
});

describe('każde wygenerowane zadanie jest uczciwe', () => {
  it.each(IMPLEMENTED)('%s: 40 ziaren, wzorzec przechodzi ocenę, opcje są jednoznaczne', (mechanic) => {
    const hon = senseOf(lexiconBoth, 'hon');
    let memory: Memory = practised({}, hon, scheduler, { times: 2 });
    for (const [a, b] of [
      ['samui', 'atsui'],
      ['inu', 'neko'],
      ['taberu', 'nomu'],
    ] as const)
      memory = recordAnswer(
        memory,
        {
          sense: senseOf(lexiconBoth, a),
          mechanic: 'open-recall',
          skill: 'recall',
          verdict: { correct: false, quality: 'wrong', mistakenFor: lexiconBoth.lookup(b)[0]?.canonicalId ?? null },
          hint: 0,
          context: 'test',
        },
        NOW,
        scheduler,
      );
    const exercises = several(mechanic, 40, { memory });
    if (mechanic === 'semantic-association' && lexiconBoth.relations.length === 0) return;
    expect(exercises.length, `${mechanic}: żadne ziarno nie dało zadania`).toBeGreaterThan(0);
    for (const exercise of exercises) {
      expect(exercise.mechanic).toBe(mechanic);
      checkExercise(exercise, lexiconBoth, T1);
    }
  });

  it('dowolne ziarno, mechanika, poziom i wycinek działów Tomu I: zero haseł Tomu II i spoza zakresu', () => {
    const sections = [...new Set(lexicon1.senses.map(sectionKey))];
    let made = 0;
    fc.assert(
      fc.property(
        fc.string({ maxLength: 12 }),
        fc.constantFrom(...IMPLEMENTED, undefined),
        fc.constantFrom(...SUPPORT_LEVELS),
        fc.oneof(fc.constant<string[]>([]), fc.subarray(sections, { minLength: 1, maxLength: 4 })),
        (seed, mechanic, level, chosen) => {
          const scope = scopeOf([1], { sections: chosen });
          const exercise = factory.generate({
            scope,
            memory: NO_MEMORY,
            facts: home.facts,
            now: NOW,
            speech: true,
            seed,
            level,
            ...(mechanic && { mechanic }),
          });
          if (!exercise) return;
          made += 1;
          checkExercise(exercise, lexiconBoth, scope);
        },
      ),
      { numRuns: 400 },
    );
    expect(made).toBeGreaterThan(150);
  });

  it('przy zegarze nieba wszystkie rodziny zadań też są uczciwe i zostają w Tomie I', () => {
    const seen = new Set<Mechanic>();
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100000 }),
        fc.constantFrom(...IMPLEMENTED),
        fc.constantFrom(...SUPPORT_LEVELS),
        (seed, mechanic, level) => {
          const exercise = make({ seed, mechanic, level, facts: clock.facts });
          if (!exercise) return;
          seen.add(exercise.mechanic);
          checkExercise(exercise, lexiconBoth, T1);
        },
      ),
      { numRuns: 400 },
    );
    for (const mechanic of ['calendar', 'quantity-manifestation', 'environment-description'] as const)
      expect(seen, mechanic).toContain(mechanic);
  });

  it('z oboma tomami w zakresie zadania też są uczciwe', () => {
    const both = scopeOf([1, 2]);
    const facts = sceneFacts(home.sim, { lexicon: lexiconBoth, scope: both });
    let made = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100000 }),
        fc.constantFrom(...IMPLEMENTED),
        fc.constantFrom(...SUPPORT_LEVELS),
        (seed, mechanic, level) => {
          const exercise = factory.generate({
            scope: both,
            memory: NO_MEMORY,
            facts,
            now: NOW,
            speech: true,
            seed,
            level,
            mechanic,
          });
          if (!exercise) return;
          made += 1;
          checkExercise(exercise, lexiconBoth, both);
        },
      ),
      { numRuns: 250 },
    );
    expect(made).toBeGreaterThan(100);
  });

  it('sam Tom I (bez DLC w pamięci) działa tak samo', () => {
    const alone = createExerciseFactory({ lexicon: lexicon1, curriculum: curriculum1 });
    const facts = sceneFacts(home.sim, { lexicon: lexicon1, scope: T1 });
    for (const mechanic of IMPLEMENTED)
      for (let seed = 0; seed < 6; seed++) {
        const exercise = alone.generate({
          scope: T1,
          memory: NO_MEMORY,
          facts,
          now: NOW,
          speech: true,
          seed,
          level: seed % 2 ? 'recall' : 'recognition',
          mechanic,
        });
        if (exercise) checkExercise(exercise, lexicon1, T1);
      }
  });
});

describe('powtarzalność', () => {
  it('to samo ziarno daje to samo zadanie, także z nowej fabryki', () => {
    const again = createExerciseFactory({ lexicon: lexiconBoth, curriculum: curriculumBoth });
    fc.assert(
      fc.property(
        fc.string({ maxLength: 10 }),
        fc.constantFrom(...IMPLEMENTED),
        fc.constantFrom(...SUPPORT_LEVELS),
        (seed, mechanic, level) => {
          const input = {
            scope: T1,
            memory: NO_MEMORY,
            facts: home.facts,
            now: NOW,
            speech: true,
            seed,
            level,
            mechanic,
          };
          expect(again.generate(input)).toEqual(factory.generate(input));
        },
      ),
      { numRuns: 120 },
    );
  });

  it('różne ziarna dają zwykle różne zadania', () => {
    for (const mechanic of ['open-recall', 'reverse-translation', 'object-identification', 'conjugation'] as const) {
      const ids = new Set(Array.from({ length: 30 }, (_, seed) => make({ mechanic, seed })?.id));
      expect(ids.size, mechanic).toBeGreaterThan(20);
    }
    const mixed = new Set(Array.from({ length: 40 }, (_, seed) => make({ seed })?.mechanic));
    expect(mixed.size).toBeGreaterThan(8);
  });
});

describe('zakres, cel i stan nauki', () => {
  it('cel spoza zakresu daje null, a cel z zakresu trafia do zadania', () => {
    const hon = senseOf(lexiconBoth, 'hon');
    const konbini = senseOf(lexiconBoth, 'konbini');
    expect(make({ mechanic: 'open-recall', target: konbini.id, seed: 1 })).toBeNull();
    expect(make({ mechanic: 'open-recall', target: 'nie-ma-takiego', seed: 1 })).toBeNull();
    expect(
      make({ mechanic: 'open-recall', target: hon.id, seed: 1, scope: scopeOf([1], { sections: ['1:999'] }) }),
    ).toBeNull();
    for (const mechanic of ['open-recall', 'reverse-translation', 'object-identification', 'object-naming'] as const) {
      const exercise = make({ mechanic, target: hon.id, seed: mechanic });
      expect(exercise?.targets, mechanic).toEqual([hon.id]);
    }
  });

  it('filtr stanu wybiera cele, ale błędne odpowiedzi nadal pochodzą z całego zakresu', () => {
    const known = lexicon1.senses
      .filter((s) => s.pos === 'noun' && s.id === s.canonicalId && s.homonyms.length === 0)
      .slice(0, 2);
    let memory: Memory = {};
    for (const sense of known)
      memory = practised(memory, sense, scheduler, { times: 2, start: after(-9), everyDays: 5 });
    const keys = new Set(known.map((s) => s.canonicalId));
    const canonical = (id: string | null | undefined): string => lexiconBoth.get(id ?? '')?.canonicalId ?? '';
    for (let seed = 0; seed < 25; seed++) {
      const fresh = make({ mechanic: 'reverse-translation', seed, memory, scope: scopeOf([1], { status: 'new' }) });
      expect(fresh && !keys.has(canonical(fresh.targets[0])), `ziarno ${seed}`).toBe(true);
      const old = make({ mechanic: 'reverse-translation', seed, memory, scope: scopeOf([1], { status: 'known' }) });
      if (old?.kind !== 'choice') throw new Error('brak zadania dla znanego hasła');
      expect(keys.has(canonical(old.targets[0])), `ziarno ${seed}`).toBe(true);
      // Znane są tylko dwa hasła, a błędnych odpowiedzi jest więcej: muszą pochodzić spoza filtra stanu.
      expect(old.options.filter((o) => !keys.has(canonical(o.sense))).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('hasła z nierozstrzygniętą poprawką pisowni są domyślnie pomijane', () => {
    const pending = new Set(lexiconBoth.senses.filter((s) => s.correction).map((s) => s.id));
    expect(pending.size).toBeGreaterThan(0);
    const table = senseOf(lexiconBoth, 'teburu');
    expect(pending.has(table.id)).toBe(true);
    expect(make({ mechanic: 'object-naming', target: table.id, seed: 1 })).toBeNull();
    for (const mechanic of IMPLEMENTED)
      for (const exercise of several(mechanic, 12))
        for (const id of sensesIn(exercise)) expect(pending.has(id), exercise.id).toBe(false);
    const open = createExerciseFactory({ lexicon: lexiconBoth, curriculum: curriculumBoth, includeCorrected: true });
    const asked = open.generate({
      mechanic: 'object-naming',
      target: table.id,
      seed: 1,
      scope: T1,
      memory: {},
      facts: home.facts,
      level: 'recall',
      now: NOW,
    });
    expect(asked?.targets).toEqual([table.id]);
    expect(asked && judge(asked, { kind: 'type', text: 'teeburu' }, lexiconBoth).correct).toBe(true);
    const shut = createExerciseFactory({
      lexicon: lexiconBoth,
      curriculum: curriculumBoth,
      exclude: [senseOf(lexiconBoth, 'hon').id],
    });
    expect(
      shut.generate({
        mechanic: 'open-recall',
        target: senseOf(lexiconBoth, 'hon').id,
        seed: 1,
        scope: T1,
        memory: {},
        facts: home.facts,
        level: 'recall',
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe('mechaniki zależne od pamięci gracza', () => {
  it('adaptive-contrast stawia obok siebie parę z własnych pomyłek', () => {
    const inu = senseOf(lexiconBoth, 'inu');
    const neko = senseOf(lexiconBoth, 'neko');
    expect(make({ mechanic: 'adaptive-contrast', seed: 1 })).toBeNull();
    const memory = recordAnswer(
      {},
      {
        sense: inu,
        mechanic: 'open-recall',
        skill: 'recall',
        verdict: { correct: false, quality: 'wrong', mistakenFor: neko.canonicalId },
        hint: 0,
        context: 'test',
      },
      NOW,
      scheduler,
    );
    for (let seed = 0; seed < 10; seed++) {
      const exercise = make({ mechanic: 'adaptive-contrast', seed, memory });
      if (exercise?.kind !== 'choice') throw new Error('brak zadania');
      expect(exercise.targets).toEqual([inu.id]);
      expect(exercise.options.map((o) => o.sense)).toContain(neko.id);
      checkExercise(exercise, lexiconBoth, T1);
    }
  });

  it('błędne odpowiedzi biorą pierwszeństwo z pomyłek gracza', () => {
    const inu = senseOf(lexiconBoth, 'inu');
    const tori = senseOf(lexiconBoth, 'tori', 'Ptak');
    const memory = recordAnswer(
      {},
      {
        sense: inu,
        mechanic: 'open-recall',
        skill: 'recall',
        verdict: { correct: false, quality: 'wrong', mistakenFor: tori.canonicalId },
        hint: 0,
        context: 'test',
      },
      NOW,
      scheduler,
    );
    for (let seed = 0; seed < 10; seed++) {
      const exercise = make({ mechanic: 'reverse-translation', target: inu.id, seed, memory });
      if (exercise?.kind !== 'choice') throw new Error('brak zadania');
      expect(exercise.options.map((o) => o.sense)).toContain(tori.id);
    }
  });

  it('context-variation: tylko słowo, które gracz już ćwiczył, i tylko w zdaniu, którego nie widział', () => {
    expect(make({ mechanic: 'context-variation', seed: 1, level: 'recall' })).toBeNull();
    const hon = senseOf(lexiconBoth, 'hon');
    let memory: Memory = practised({}, hon, scheduler, { times: 2 });
    const seen = new Set<string>();
    for (let round = 0; round < 12; round++) {
      const exercise = make({ mechanic: 'context-variation', seed: round, memory, level: 'recall' });
      if (!exercise) break;
      checkExercise(exercise, lexiconBoth, T1);
      expect(exercise.targets).toEqual([hon.id]);
      expect(exercise.skill).toBe('context');
      expect(exercise.context && !seen.has(exercise.context), 'zdanie albo miejsce się powtórzyło').toBe(true);
      seen.add(exercise.context ?? '');
      memory = recordExercise(
        memory,
        exercise,
        judge(exercise, modelAnswer(exercise), lexiconBoth),
        { hint: 0, context: 'home' },
        after(round + 1),
        scheduler,
        lexiconBoth,
      );
    }
    expect(seen.size).toBeGreaterThan(0);
    // Gdy wszystkie konteksty są już w pamięci, zadania nie ma: generator nie udaje nowości.
    expect(make({ mechanic: 'context-variation', seed: 99, memory, level: 'recall' })).toBeNull();
  });

  it('homonim: zapis podany razem z pozostałymi znaczeniami, jedna poprawna odpowiedź', () => {
    const exercises = several('homonym', 30);
    expect(exercises.length).toBeGreaterThan(10);
    for (const exercise of exercises) {
      if (exercise.kind !== 'choice') throw new Error('homonim powinien być wyborem');
      const target = lexiconBoth.get(exercise.targets[0] ?? '');
      expect(target?.homonyms.length).toBeGreaterThan(0);
      // Żadna opcja poza poprawną nie jest znaczeniem tego samego zapisu.
      for (const option of exercise.options) {
        const sense = lexiconBoth.get(option.sense ?? '');
        if (sense && target && sense.id !== target.id) expect(shares(sounds(sense), sounds(target))).toBe(false);
      }
    }
    // Pytanie o znaczenie zapisu, który ma kilka znaczeń, nie powstaje bez kontekstu.
    const day = senseOf(lexiconBoth, 'hi', 'Dzień');
    expect(make({ mechanic: 'reverse-translation', target: day.id, seed: 1 })).toBeNull();
    expect(make({ mechanic: 'audio-identification', target: day.id, seed: 1 })).toBeNull();
  });
});

describe('zadania w świecie da się wykonać w prawdziwej symulacji', () => {
  const feasible = (goal: WorldGoal, label: string): void => {
    const { sim } = makeHome();
    const actor = sim.actors()[0]?.id ?? '';
    if (goal.type === 'select') {
      expect(goal.entities.length, label).toBeGreaterThan(0);
      for (const id of goal.entities)
        expect(sim.entity(id) && sim.visible(sim.entity(id)!), `${label}: ${id}`).toBe(true);
    } else if (goal.type === 'action') {
      expect(goal.objects.length, label).toBeGreaterThan(0);
      for (const object of goal.objects) {
        const result = makeHome().sim.request({ action: goal.action, actor, object });
        expect(
          result.ok && result.outcome !== 'already',
          `${label}: ${goal.action} ${object} ${JSON.stringify(result)}`,
        ).toBe(true);
      }
    } else if (goal.type === 'state') {
      for (const id of goal.entities) {
        expect(sim.entity(id)?.state[goal.key], `${label}: ${id} już w tym stanie`).not.toBe(goal.value);
        expect(sim.setState(id, goal.key, goal.value), label).toBe(true);
      }
    } else if (goal.type === 'place') {
      expect(goal.relation === 'on' || goal.relation === 'in', label).toBe(true);
      const before = sim.entity(goal.entity)?.anchor;
      expect(before?.host === goal.host && before.relation === goal.relation, `${label}: rzecz już tam jest`).toBe(
        false,
      );
      expect(sim.move(goal.entity, goal.relation === 'on' ? { on: goal.host } : { in: goal.host }), label).toBeNull();
      expect(sim.entity(goal.entity)?.anchor, label).toEqual({ relation: goal.relation, host: goal.host });
    } else if (goal.type === 'clock') {
      expect(goal.minute, label).toBeGreaterThanOrEqual(0);
      expect(goal.minute, label).toBeLessThan(720);
      expect(goal.alsoMinute, label).toBe(goal.minute + 720);
    } else throw new Error(`${label}: nieobsługiwany cel ${goal.type}`);
  };

  const WORLD: Mechanic[] = [
    'object-identification',
    'listening-to-reality',
    'action-execution',
    'sentence-execution',
    'property-transformation',
    'spatial-reconstruction',
    'multi-step',
    'clock',
  ];

  it.each(WORLD)('%s', (mechanic) => {
    const exercises = several(mechanic, 40);
    expect(exercises.length).toBeGreaterThan(0);
    for (const exercise of exercises) {
      if (exercise.kind !== 'world') throw new Error(`${mechanic} powinno być zadaniem w świecie`);
      for (const goal of exercise.steps ?? [exercise.goal])
        feasible(goal, `${exercise.id} ${exercise.prompt.text ?? ''}`);
      if (exercise.steps) expect(exercise.steps.at(-1)).toEqual(exercise.goal);
    }
  });

  it('polecenia ze wzorca autora łączą tylko czynności z dopełnieniem bliższym i rzeczy ze sceny', () => {
    const texts = new Set(several('action-execution', 60).map((e) => e.prompt.text ?? ''));
    expect(texts.size).toBeGreaterThan(5);
    for (const text of texts) expect(text).toMatch(/^[A-Z][a-z' ]+ wo [a-z]+(te|de) kudasai\.$/);
    // Rozmawiać, dotykać i dawać komuś nie pasują do wzorca „X wo …-te kudasai”.
    for (const text of texts) expect(text).not.toMatch(/hanashite|sawatte|agete|kashite|kiite/);
    // Bez pola `direct` w faktach generator nie układa poleceń sam.
    const bare: SceneFacts = { ...home.facts, actions: home.facts.actions.map((a) => ({ ...a, direct: false })) };
    expect(make({ mechanic: 'action-execution', seed: 1, facts: bare })).toBeNull();
  });

  it('zadania o liczeniu i położeniu zgadzają się ze sceną', () => {
    for (const exercise of several('quantity-recognition', 30)) {
      const shown = exercise.focus ?? [];
      const answer = lexiconBoth.get(exercise.targets[0] ?? '');
      const numerals: Record<string, number> = {
        ichi: 1,
        ni: 2,
        san: 3,
        yon: 4,
        shi: 4,
        go: 5,
        roku: 6,
        nana: 7,
        shichi: 7,
        hachi: 8,
        kyuu: 9,
        ku: 9,
        juu: 10,
      };
      expect(numerals[answer?.base ?? ''], exercise.id).toBe(shown.length);
      expect(shown.length).toBeGreaterThanOrEqual(2);
      const names = new Set(shown.map((id) => home.facts.things.find((t) => t.entity === id)?.senses[0]));
      expect(names.size, 'liczone rzeczy mają tę samą nazwę').toBe(1);
    }
    for (const exercise of several('spatial-description', 30)) {
      if (exercise.kind !== 'assemble') throw new Error('opis położenia powinien być układaniem');
      const [thing, host] = exercise.focus ?? [];
      const anchor = home.sim.entity(thing)?.anchor;
      expect(anchor?.host, exercise.id).toBe(host);
      expect(exercise.model).toContain(anchor?.relation === 'on' ? ' no ue ni ' : ' no naka ni ');
    }
  });
});

describe('zadania przy zegarze nieba', () => {
  const weekday = (romaji: string): number =>
    ['getsu youbi', 'ka youbi', 'sui youbi', 'moku youbi', 'kin youbi', 'do youbi', 'nichi youbi'].indexOf(romaji);
  const OFFSET: Record<string, number> = { ototoi: -2, kinou: -1, kyou: 0, ashita: 1, asatte: 2 };

  it('liczebnik na tacy: cel da się ułożyć przyciskami i na początku nie jest spełniony', () => {
    const exercises = several('quantity-manifestation', 40);
    expect(new Set(exercises.map((e) => e.prompt.text)).size).toBeGreaterThan(4);
    for (const exercise of exercises) {
      if (exercise.kind !== 'world' || exercise.goal.type !== 'count') throw new Error('to powinno być liczenie');
      const { sim } = makeClock();
      const label = `${exercise.prompt.text}`;
      expect(exercise.goal.count, label).toBeLessThanOrEqual(10);
      expect(holds(exercise.goal, sim), `${label}: już spełnione`).toBe(false);
      layStones(sim, exercise.goal.count);
      expect(holds(exercise.goal, sim), label).toBe(true);
    }
    // Bez tacy nie ma czego układać: zadanie nie powstaje.
    expect(make({ mechanic: 'quantity-manifestation', seed: 1, facts: home.facts })).toBeNull();
  });

  it('krąg dni: wskazany dzień i ustawiony dzień zgadzają się ze słowem, w każdym dniu tygodnia', () => {
    const kinds = new Set<string>();
    for (let today = 0; today < 7; today++) {
      const { sim } = makeClock();
      doDeed(sim, { type: 'env', env: { weekday: today } });
      direct(sim);
      const facts = sceneFacts(sim, { lexicon: lexiconBoth, scope: T1, sky: BASE_SKY_WORDS });
      for (const exercise of several('calendar', 40, { facts })) {
        if (exercise.kind !== 'world') continue;
        kinds.add(exercise.goal.type);
        const text = exercise.prompt.text ?? '';
        if (exercise.goal.type === 'select') {
          const days = exercise.goal.entities.filter((id) => /^day-\d$/.test(id));
          expect(days, text).toEqual([`day-${(today + OFFSET[text]! + 7) % 7}`]);
        } else if (exercise.goal.type === 'calendar') {
          expect(holds(exercise.goal, sim), `${text}: już prawda`).toBe(false);
          const [, said, day] = /^(\w+) wa (.+) (?:desu|deshita)\.$/.exec(text)!;
          expect((exercise.goal.weekday + OFFSET[said!.toLowerCase()]! + 7) % 7, text).toBe(weekday(day!));
          const solved = makeClock().sim;
          doDeed(solved, { type: 'env', env: { weekday: exercise.goal.weekday } });
          expect(holds(exercise.goal, solved), text).toBe(true);
        } else throw new Error(`nieoczekiwany cel ${exercise.goal.type}`);
      }
    }
    expect([...kinds].sort()).toEqual(['calendar', 'select']);
  });

  it('opis otoczenia pyta tylko o to, co świat teraz pokazuje', () => {
    for (const [minute, month, weather] of [
      [480, 4, 'clear'],
      [780, 1, 'snow'],
      [1200, 10, 'rain'],
      [1030, 7, 'fog'],
    ] as const) {
      const { sim } = makeClock();
      sim.setEnvironment({ minute, month, weather });
      const facts = sceneFacts(sim, { lexicon: lexiconBoth, scope: T1, sky: BASE_SKY_WORDS });
      const exercises = several('environment-description', 40, { facts });
      expect(exercises.length).toBeGreaterThan(10);
      for (const exercise of exercises) {
        const word = BASE_SKY_WORDS.find(
          (w) => w.holds(sim.world.env) && exercise.targets.includes(lexiconBoth.get(w.sense)?.canonicalId ?? ''),
        );
        expect(word, exercise.prompt.text ?? exercise.instruction).toBeDefined();
        // O siedemnastej jedni powiedzą „dzień”, inni „wieczór”: gra o to nie pyta.
        if (minute === 1030) expect(word?.group).not.toBe('time');
      }
    }
  });
});

describe('silnik zdań jako opcjonalne źródło', () => {
  const hon = senseOf(lexiconBoth, 'hon');
  const yomu = senseOf(lexiconBoth, 'yomu');
  const wo = senseOf(lexiconBoth, 'wo');
  const token = (text: string, at: number, extra: Partial<Token>): Token => ({
    text,
    start: at,
    end: at + text.length,
    kind: 'noun',
    sense: null,
    graded: false,
    polish: text,
    role: null,
    dictionary: null,
    form: null,
    note: null,
    ...extra,
  });
  const describe1 = (noun: Sense, entity: string): Description => ({
    romaji: `${noun.base.charAt(0).toUpperCase()}${noun.base.slice(1)} wo yonde kudasai.`,
    polish: 'Proszę przeczytać.',
    tokens: [
      token(noun.base, 0, { sense: noun.id, graded: true, polish: noun.polish, role: 'object' }),
      token('wo', 4, { kind: 'particle', sense: wo.id, graded: true, polish: 'dopełnienie', role: null }),
      token('yonde', 7, {
        kind: 'verb',
        sense: yomu.id,
        graded: true,
        polish: 'czytać',
        role: 'predicate',
        dictionary: 'yomu',
      }),
      token('kudasai', 13, { kind: 'auxiliary', polish: 'proszę' }),
    ],
    frame: {
      type: 'action',
      predicate: { sense: yomu.id, dictionary: 'yomu', surface: 'yonde' },
      tense: 'nonpast',
      polarity: 'affirmative',
      aspect: 'simple',
      modality: 'request',
      politeness: 'polite',
      question: false,
      roles: {
        object: {
          sense: noun.id,
          surface: noun.base,
          entities: [entity],
          rooms: [],
          count: null,
          attributes: [],
          possessor: null,
          spatial: null,
        },
      },
      complement: null,
      adverbs: [],
    },
  });
  const engine = (suggestions: Description[], accepts: (text: string) => boolean): SentenceEngine => ({
    parse: (text) => ({
      text,
      tokens: [],
      frame: null,
      issues: [],
      status: accepts(text) ? 'ok' : 'language-error',
      polish: '',
    }),
    run: () => {
      throw new Error('test nie wykonuje zdań');
    },
    describe: () => null,
    describeState: () => [],
    describeSky: () => [],
    suggest: () => suggestions,
  });
  const context = { actor: 'resident', selected: null, focusRoom: null, history: [] };

  it('zdania podpowiedziane przez silnik stają się zadaniami, z tymi samymi gwarancjami', () => {
    const withEngine = createExerciseFactory({
      lexicon: lexiconBoth,
      curriculum: curriculumBoth,
      engine: engine([describe1(hon, 'book')], () => false),
    });
    const input = {
      scope: T1,
      memory: {},
      facts: home.facts,
      now: NOW,
      level: 'recognition' as SupportLevel,
      world: { sim: home.sim, context },
    };
    const built = Array.from({ length: 30 }, (_, seed) =>
      withEngine.generate({ ...input, seed, mechanic: 'sentence-assembly' }),
    ).flatMap((e) => e ?? []);
    for (const exercise of built) checkExercise(exercise, lexiconBoth, T1);
    const fromEngine = built.filter((e) => e.kind === 'assemble' && e.model === 'Hon wo yonde kudasai.');
    expect(fromEngine.length).toBeGreaterThan(0);
    expect(fromEngine[0]?.targets.slice().sort()).toEqual([hon.id, wo.id, yomu.id].sort());
    expect(fromEngine[0]?.support).toEqual([{ romaji: 'kudasai', polish: 'proszę' }]);
    // „source-sentence” zostaje przy zdaniach autora.
    for (let seed = 0; seed < 20; seed++)
      expect(withEngine.generate({ ...input, seed, mechanic: 'source-sentence' })?.context).toMatch(/^t1-s/);
  });

  it('zdanie silnika ze słowem Tomu II nie trafia do zadań Tomu I', () => {
    const konbini = senseOf(lexiconBoth, 'konbini');
    const withEngine = createExerciseFactory({
      lexicon: lexiconBoth,
      curriculum: curriculumBoth,
      engine: engine([describe1(konbini, 'book')], () => false),
    });
    for (const mechanic of ['sentence-assembly', 'action-execution', 'sentence-execution', 'multi-step'] as const)
      for (let seed = 0; seed < 25; seed++) {
        const exercise = withEngine.generate({
          scope: T1,
          memory: {},
          facts: home.facts,
          now: NOW,
          level: 'recall',
          seed,
          mechanic,
          world: { sim: home.sim, context },
        });
        expect(JSON.stringify(exercise)).not.toContain('konbini');
      }
  });

  it('partykuła, z którą silnik uznaje zdanie za poprawne, nie jest błędną odpowiedzią', () => {
    const strict = createExerciseFactory({
      lexicon: lexiconBoth,
      curriculum: curriculumBoth,
      engine: engine([], (text) => / (kara|made) /.test(text)),
    });
    let asked = 0;
    for (let seed = 0; seed < 60; seed++) {
      const exercise = strict.generate({
        scope: T1,
        memory: {},
        facts: home.facts,
        now: NOW,
        level: 'recognition',
        seed,
        mechanic: 'particle-selection',
      });
      if (exercise?.kind !== 'choice') continue;
      asked += 1;
      const wrong = exercise.options.filter((o) => !exercise.correct.includes(o.id)).map((o) => o.label);
      expect(wrong).not.toContain('kara');
      expect(wrong).not.toContain('made');
      checkExercise(exercise, lexiconBoth, T1);
    }
    expect(asked).toBeGreaterThan(10);
  });

  it('partykuła czytana przez silnik inaczej niż zdanie autora zostaje błędną odpowiedzią, czytana tak samo znika', () => {
    // Silnik rozumie każde zdanie, a „kara” czyta tak samo jak „wa”: tak zachowuje się pobłażliwy rozbiór.
    const lenient: SentenceEngine = {
      ...engine([], () => true),
      parse: (text) => ({
        text,
        tokens: [],
        frame: {
          type: 'action',
          predicate: { sense: null, dictionary: text.replace(/ (wa|kara) /g, ' * '), surface: '' },
          tense: 'nonpast',
          polarity: 'affirmative',
          aspect: 'simple',
          modality: 'plain',
          politeness: 'polite',
          question: false,
          roles: {},
          complement: null,
          adverbs: [],
        },
        issues: [],
        status: 'ok',
        polish: '',
      }),
    };
    const factory2 = createExerciseFactory({ lexicon: lexiconBoth, curriculum: curriculumBoth, engine: lenient });
    const asked = new Map<string, Set<string>>();
    for (let seed = 0; seed < 120; seed++) {
      const exercise = factory2.generate({
        scope: T1,
        memory: NO_MEMORY,
        facts: home.facts,
        now: NOW,
        level: 'recognition',
        seed,
        mechanic: 'particle-selection',
      });
      if (exercise?.kind !== 'choice') continue;
      checkExercise(exercise, lexiconBoth, T1);
      const right = exercise.options.find((o) => exercise.correct.includes(o.id))?.label ?? '';
      const wrong = asked.get(right) ?? new Set<string>();
      exercise.options.filter((o) => !exercise.correct.includes(o.id)).forEach((o) => wrong.add(o.label));
      asked.set(right, wrong);
    }
    // Zadania nadal powstają, choć silnik „rozumie” każdy wariant.
    expect([...asked.values()].reduce((sum, wrong) => sum + wrong.size, 0)).toBeGreaterThan(4);
    expect(asked.get('wa')?.size).toBeGreaterThan(0);
    expect(asked.get('wa')?.has('kara')).toBe(false);
    expect(asked.get('wa')?.has('made')).toBe(true);
  });

  it('„no” jest błędną odpowiedzią tylko przed samym czasownikiem, nigdy przed rzeczownikiem', () => {
    const both = scopeOf([1, 2]);
    const facts = homeFacts(lexiconBoth, both).facts;
    let offered = 0;
    for (let seed = 0; seed < 300; seed++) {
      const exercise = factory.generate({
        scope: both,
        memory: NO_MEMORY,
        facts,
        now: NOW,
        level: 'recognition',
        seed,
        mechanic: 'particle-selection',
      });
      if (exercise?.kind !== 'choice') continue;
      const wrong = exercise.options.filter((o) => !exercise.correct.includes(o.id)).map((o) => o.label);
      if (!wrong.includes('no')) continue;
      offered += 1;
      const after = /___ (.+?)[.?!]*\n/.exec(exercise.prompt.text ?? '')?.[1] ?? '';
      // Po luce stoi jedno słowo (z ewentualną końcówką zdania), a nie „rzeczownik + reszta”.
      expect(after, exercise.prompt.text ?? '').toMatch(/^[a-z']+( (kudasai|ka|ne|yo|imasu|iru))*$/);
      expect(after).not.toMatch(/^(souji|doko|hidari|kami|eiga)\b/);
    }
    expect(offered).toBeGreaterThan(5);
  });
});

import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Memory, SupportLevel } from '../../src/learning/contract.ts';
import { createExerciseFactory, modelAnswer } from '../../src/learning/exercises.ts';
import { judge } from '../../src/learning/grading.ts';
import { recordAnswer, recordExercise } from '../../src/learning/memory.ts';
import { mulberry32 } from '../../src/learning/random.ts';
import { createReviewScheduler, type ReviewScheduler } from '../../src/learning/scheduler.ts';
import { statusOf } from '../../src/learning/scope.ts';
import {
  advance,
  currentStep,
  exerciseFor,
  planSession,
  SESSION_RULES,
  sessionSummary,
  startSession,
  type PlanInput,
  type SessionLength,
  type SessionState,
} from '../../src/learning/session.ts';
import type { Sense } from '../../src/lexicon/lexicon.ts';
import { after, deepFreeze, homeFacts, NOW, practised, scopeOf } from './learning-helpers.ts';
import { curriculum1, lexicon1 } from './world.ts';

let scheduler: ReviewScheduler;
let lived: Memory;
const nouns = lexicon1.senses.filter((s) => s.pos === 'noun' && s.id === s.canonicalId && s.homonyms.length === 0);
const pickNouns = (from: number, count: number): Sense[] => nouns.slice(from, from + count);
const troubledOnes = pickNouns(0, 3);
const dueOnes = pickNouns(10, 6);
const knownOnes = pickNouns(30, 4);

beforeAll(async () => {
  scheduler = await createReviewScheduler();
  // Pamięć gracza po kilku tygodniach: hasła w kłopocie, zaległe powtórki i dobrze znane słowa.
  let memory: Memory = {};
  for (const sense of dueOnes) memory = practised(memory, sense, scheduler, { times: 1, start: after(-20) });
  for (const sense of knownOnes)
    memory = practised(memory, sense, scheduler, { times: 3, start: after(-12), everyDays: 5 });
  for (const sense of troubledOnes)
    for (let i = 0; i < 2; i++)
      memory = recordAnswer(
        memory,
        {
          sense,
          mechanic: 'open-recall',
          skill: 'recall',
          verdict: { correct: false, quality: 'wrong', mistakenFor: null },
          hint: 0,
          context: 'test',
          exercise: `blad-${i}`,
        },
        after(-3 + i),
        scheduler,
      );
  lived = deepFreeze(memory);
});

const T1 = scopeOf([1]);
const home = homeFacts(lexicon1, T1);
const factory = createExerciseFactory({ lexicon: lexicon1, curriculum: curriculum1 });
const LENGTHS: SessionLength[] = [3, 5, 10, 15, 30, null];

const plan = (extra: Partial<PlanInput> = {}) =>
  planSession({
    minutes: 10,
    scope: T1,
    memory: {},
    lexicon: lexicon1,
    facts: home.facts,
    now: NOW,
    seed: 'sesja',
    level: 'recall',
    ...extra,
  });

const keyOf = (id: string): string => lexicon1.get(id)?.canonicalId ?? id;
const noRepeats = (senses: readonly string[]): boolean =>
  senses.every((id, at) => at === 0 || keyOf(id) !== keyOf(senses[at - 1] ?? ''));

describe('plan sesji', () => {
  it.each(LENGTHS)('sesja %s min mieści się w limicie i nie powtarza hasła dwa razy z rzędu', (minutes) => {
    for (const memory of [{}, lived]) {
      const made = plan({ minutes, memory });
      const limit = minutes === null ? SESSION_RULES.openSteps + 1 : (minutes * 60) / SESSION_RULES.secondsPerStep;
      expect(made.steps.length).toBeGreaterThan(0);
      expect(made.steps.length).toBeLessThanOrEqual(limit);
      expect(made.capacity).toBe(minutes === null ? null : limit);
      if (minutes !== null) expect(made.estimatedMinutes).toBeLessThanOrEqual(minutes);
      expect(made.newWords.length).toBeLessThanOrEqual(SESSION_RULES.newWords[minutes ?? 'open']);
      expect(noRepeats(made.steps.map((s) => s.sense))).toBe(true);
      expect(made.steps.at(-1)).toMatchObject({ reason: 'closing', skill: 'recognition' });
      expect(made.steps.filter((s) => s.reason === 'closing')).toHaveLength(1);
      for (const step of made.steps) expect(step.mechanics.length, step.sense).toBeGreaterThan(0);
    }
  });

  it('najpierw hasła w kłopocie i zaległe powtórki, nowe słowa tylko w pozostałym miejscu', () => {
    const made = plan({ minutes: 5, memory: lived });
    const reasons = (reason: string): string[] =>
      made.steps.filter((s) => s.reason === reason).map((s) => keyOf(s.sense));
    expect(reasons('troubled').sort()).toEqual(troubledOnes.map((s) => s.canonicalId).sort());
    expect(reasons('due').sort()).toEqual(dueOnes.map((s) => s.canonicalId).sort());
    // 5 minut = 15 kroków; po rezerwie na powroty i zamknięciu zostaje 11, z czego 9 zajmują powtórki.
    expect(made.newWords).toHaveLength(1);
    expect(reasons('new')).toHaveLength(2);
    // Krótka sesja z wieloma zaległościami nie wprowadza nowych słów wcale.
    const short = plan({ minutes: 3, memory: lived });
    expect(short.newWords).toEqual([]);
    expect(short.steps.filter((s) => s.reason === 'troubled')).toHaveLength(3);
    // Zamknięcie to najlepiej utrwalone hasło, a nie hasło w kłopocie.
    const closing = made.steps.at(-1)?.sense ?? '';
    expect(knownOnes.map((s) => s.canonicalId)).toContain(keyOf(closing));
    expect(statusOf(lived[keyOf(closing)], NOW)).toBe('known');
  });

  it('nowe słowo: najpierw przedstawienie i rozpoznanie z pełnym wsparciem, po kilku krokach przypomnienie', () => {
    const made = plan({ minutes: 10 });
    expect(made.newWords).toHaveLength(SESSION_RULES.newWords[10]);
    for (const word of made.newWords) {
      const at = made.steps.flatMap((s, index) => (s.sense === word && s.reason === 'new' ? [index] : []));
      expect(at).toHaveLength(2);
      const [first, second] = at as [number, number];
      expect(made.steps[first]).toMatchObject({ skill: 'recognition', level: 'assisted', introduce: true });
      expect(made.steps[second]).toMatchObject({ skill: 'recall', level: 'recall' });
      expect(made.steps[second]?.introduce).toBeUndefined();
      expect(second - first).toBeGreaterThan(SESSION_RULES.gap);
    }
    // Nowe słowa idą w kolejności autora.
    const order = lexicon1.senses.filter((s) => s.id === s.canonicalId).map((s) => s.id);
    expect(made.newWords).toEqual(order.filter((id) => made.newWords.includes(id)).slice(0, made.newWords.length));
  });

  it('poziom wsparcia ogranicza umiejętności, a kroki słuchowe wymagają głosu', () => {
    const skills = (level: SupportLevel, speech = false): Set<string> =>
      new Set(plan({ minutes: 30, memory: lived, level, speech }).steps.map((s) => s.skill));
    expect([...skills('assisted')]).toEqual(['recognition']);
    expect(skills('recall').has('recall')).toBe(true);
    expect(skills('recall').has('production')).toBe(false);
    expect(skills('production').has('production')).toBe(true);
    expect(skills('recall').has('listening')).toBe(false);
    expect(skills('recall', true).has('listening')).toBe(true);
  });

  it('przeplata mechaniki i pomija te, których teraz nie da się ułożyć', () => {
    const available = factory.available(T1, lived, home.facts, NOW);
    const made = plan({ minutes: 30, memory: lived, available });
    for (const step of made.steps)
      for (const mechanic of step.mechanics) expect(available[mechanic], mechanic).toBe(true);
    const leads = made.steps.map((s) => s.mechanics[0]);
    const sameInRow = leads.filter((m, at) => at > 0 && m === leads[at - 1]).length;
    expect(sameInRow).toBeLessThan(leads.length / 3);
    expect(new Set(leads).size).toBeGreaterThan(2);
  });

  it('jest czystą funkcją: to samo wejście daje ten sam plan i niczego nie zmienia', () => {
    const input = deepFreeze({
      minutes: 15 as const,
      scope: T1,
      memory: lived,
      lexicon: lexicon1,
      facts: home.facts,
      now: NOW,
      seed: 7,
      level: 'production' as const,
    });
    expect(planSession(input)).toEqual(planSession(input));
    expect(planSession({ ...input, seed: 8 }).steps.map((s) => s.seed)).not.toEqual(
      planSession(input).steps.map((s) => s.seed),
    );
  });

  it('pusty zakres albo nic do zrobienia: plan bez kroków, bez dopychania', () => {
    expect(plan({ scope: scopeOf([1], { sections: ['1:999'] }) }).steps).toEqual([]);
    // Tylko znane hasła, żadnej zaległości: nie ma czego powtarzać przed terminem.
    const set = knownOnes.map((s) => s.id);
    expect(plan({ memory: lived, scope: scopeOf([1], { customSet: set }) }).steps).toEqual([]);
  });

  it('dowolne ziarno, długość i poziom: plan trzyma swoje gwarancje', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 8 }),
        fc.constantFrom(...LENGTHS),
        fc.constantFrom<SupportLevel>('assisted', 'recognition', 'recall', 'production', 'transfer', 'unassisted'),
        fc.boolean(),
        fc.boolean(),
        (seed, minutes, level, withMemory, speech) => {
          const made = plan({ seed, minutes, level, speech, memory: withMemory ? lived : {} });
          const ok =
            noRepeats(made.steps.map((s) => s.sense)) &&
            (made.capacity === null || made.steps.length <= made.capacity) &&
            made.newWords.length <= SESSION_RULES.newWords[minutes ?? 'open'] &&
            made.steps.every((s) => lexicon1.get(s.sense)?.volume === 1 && s.mechanics.length > 0);
          return ok;
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('przebieg sesji', () => {
  const wrong = { correct: false };
  const right = { correct: true };

  it('błędne hasło wraca po kilku innych krokach, z pełnym wsparciem', () => {
    let start = startSession(plan({ minutes: 15, memory: lived }));
    // Zwykła powtórka: hasło występuje w planie raz, więc widać dokładnie, gdzie wraca.
    while (currentStep(start)?.reason !== 'due') start = advance(start, right);
    const failed = currentStep(start);
    if (!failed) throw new Error('w planie nie ma powtórki');
    const next = advance(deepFreeze(start), wrong);
    expect(next.position).toBe(start.position + 1);
    expect(next.steps.length).toBe(start.steps.length + 1);
    const back = next.steps.findIndex((s, at) => at > start.position && s.sense === failed.sense);
    expect(back).toBe(start.position + 1 + SESSION_RULES.gap);
    expect(next.steps[back]).toMatchObject({ reason: 'retry', level: 'assisted', skill: 'recognition' });
    expect(next.retries).toEqual({ [failed.sense]: 1 });
    expect(noRepeats(next.steps.map((s) => s.sense))).toBe(true);
    expect(advance(start, right).steps).toEqual(start.steps);
  });

  it('hasło wraca najwyżej dwa razy, a sesja z limitem nie rośnie ponad limit', () => {
    let state = startSession(plan({ minutes: 30, memory: lived }));
    const first = currentStep(state)?.sense ?? '';
    let shown = 0;
    for (let guard = 0; guard < 400 && currentStep(state); guard++) {
      const step = currentStep(state);
      if (step?.sense === first) shown += 1;
      state = advance(state, step?.sense === first ? wrong : right);
    }
    expect(currentStep(state)).toBeNull();
    expect(state.retries[first]).toBe(SESSION_RULES.maxRetries);
    expect(shown).toBeGreaterThanOrEqual(1 + SESSION_RULES.maxRetries);
    expect(state.results).toHaveLength(state.steps.length);

    let tight: SessionState = startSession(plan({ minutes: 3, memory: lived }));
    for (let guard = 0; guard < 400 && currentStep(tight); guard++) tight = advance(tight, wrong);
    expect(tight.steps.length).toBeLessThanOrEqual(9);
    expect(noRepeats(tight.steps.map((s) => s.sense))).toBe(true);
  });

  it('błąd tuż przed zamknięciem: powrót idzie za zadanie zamykające, nigdy obok tego samego hasła', () => {
    let state = startSession(plan({ minutes: 10, memory: lived }));
    while ((state.steps[state.position + 1]?.reason ?? 'closing') !== 'closing') state = advance(state, right);
    const failed = currentStep(state);
    const after1 = advance(state, wrong);
    expect(after1.steps.at(-1)).toMatchObject({ sense: failed?.sense, reason: 'retry' });
    expect(after1.steps.at(-2)?.reason).toBe('closing');
    expect(noRepeats(after1.steps.map((s) => s.sense))).toBe(true);
    // Nieudane zadanie zamykające nie wraca: jego kartą zajmie się termin powtórki.
    const closing = advance(advance(state, right), wrong);
    expect(currentStep(closing)).toBeNull();
  });

  it('dowolny ciąg odpowiedzi: sesja się kończy, hasło nie stoi dwa razy z rzędu, wejście zostaje nietknięte', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LENGTHS),
        fc.integer(),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (minutes, seed, errorRate) => {
          const rng = mulberry32(seed);
          let state: SessionState = deepFreeze(startSession(plan({ minutes, memory: lived, seed })));
          const shown: string[] = [];
          for (let guard = 0; guard < 600 && currentStep(state); guard++) {
            shown.push(currentStep(state)?.sense ?? '');
            state = deepFreeze(advance(state, { correct: rng() >= errorRate }));
          }
          const summary = sessionSummary(state);
          return (
            currentStep(state) === null &&
            noRepeats(shown) &&
            (state.capacity === null || shown.length <= state.capacity) &&
            summary.steps === shown.length &&
            Object.values(state.retries).every((n) => n <= SESSION_RULES.maxRetries)
          );
        },
      ),
      { numRuns: 120 },
    );
  });

  it('każdy krok planu dostaje zadanie dla swojego hasła, a cała sesja zapisuje się w pamięci', () => {
    let memory: Memory = lived;
    let state = startSession(
      plan({ minutes: 15, memory, level: 'production', available: factory.available(T1, memory, home.facts, NOW) }),
    );
    const rng = mulberry32(11);
    let asked = 0;
    for (let guard = 0; guard < 200 && currentStep(state); guard++) {
      const step = currentStep(state);
      if (!step) break;
      const exercise = exerciseFor(step, factory, { scope: T1, memory, facts: home.facts, now: after(guard / 5000) });
      if (!exercise) throw new Error(`brak zadania dla kroku ${step.sense} (${step.mechanics.join(', ')})`);
      asked += 1;
      expect(exercise.targets.map(keyOf)).toContain(keyOf(step.sense));
      expect(step.mechanics).toContain(exercise.mechanic);
      const answer = rng() < 0.25 ? ({ kind: 'type', text: 'zzz' } as const) : modelAnswer(exercise);
      const verdict = judge(
        exercise,
        exercise.kind === 'type' || answer.kind !== 'type' ? answer : modelAnswer(exercise),
        lexicon1,
      );
      memory = recordExercise(
        memory,
        exercise,
        verdict,
        { hint: 0, context: home.facts.place },
        after(guard / 5000),
        scheduler,
        lexicon1,
      );
      state = advance(state, verdict);
    }
    expect(asked).toBe(state.steps.length);
    expect(asked).toBeGreaterThan(10);
    // Każde hasło z planu ma po sesji ślad w pamięci.
    for (const step of state.steps)
      expect(memory[keyOf(step.sense)]?.history.length ?? 0, step.sense).toBeGreaterThan(0);
  });
});

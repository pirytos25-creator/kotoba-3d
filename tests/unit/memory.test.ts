import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { MECHANICS, SKILLS, type Memory, type TypeExercise, type Verdict } from '../../src/learning/contract.ts';
import { absorb, initialEvidenceState, interpret } from '../../src/learning/evidence.ts';
import {
  emptyRecord,
  evidenceOf,
  HISTORY_LIMIT,
  manualRate,
  recordAnswer,
  recordContact,
  recordExercise,
  type AnswerInput,
} from '../../src/learning/memory.ts';
import { findConfusions } from '../../src/learning/misconceptions.ts';
import { dumpMemory, loadMemory, MEMORY_VERSION } from '../../src/learning/persistence.ts';
import { createReviewScheduler, type ReviewScheduler } from '../../src/learning/scheduler.ts';
import { statusOf } from '../../src/learning/scope.ts';
import { memoryStats, STATS_RULES } from '../../src/learning/stats.ts';
import { after, deepFreeze, NOW, practised, scopeOf, senseOf } from './learning-helpers.ts';
import { curriculumBoth, lexicon1, lexiconBoth } from './world.ts';

let scheduler: ReviewScheduler;
beforeAll(async () => {
  scheduler = await createReviewScheduler();
});

const gakkou = senseOf(lexicon1, 'gakkou');
const sensei = senseOf(lexicon1, 'sensei');
const right: Verdict = { correct: true, quality: 'exact', mistakenFor: null, feedback: '', model: '' };
const wrong: Verdict = { correct: false, quality: 'wrong', mistakenFor: null, feedback: '', model: '' };

const answer = (extra: Partial<AnswerInput> = {}): AnswerInput => ({
  sense: gakkou,
  mechanic: 'open-recall',
  skill: 'recall',
  verdict: right,
  hint: 0,
  context: 'kuchnia',
  ...extra,
});
const lastGrade = (memory: Memory, key = gakkou.canonicalId) => memory[key]?.history.at(-1)?.grade;

describe('kontakt nie jest dowodem', () => {
  it('obejrzenie i odsłuchanie liczą kontakty, ale nie tworzą karty', () => {
    let memory = recordContact({}, { sense: gakkou, kind: 'seen', context: 'kuchnia' }, NOW);
    memory = recordContact(memory, { sense: gakkou, kind: 'heard', context: 'salon' }, after(1));
    const record = memory[gakkou.canonicalId];
    expect(record).toMatchObject({ contacts: 2, heard: 1, card: null, history: [], contexts: ['kuchnia', 'salon'] });
    expect(record?.bySkill.recall).toEqual({ right: 0, wrong: 0 });
  });

  it('kontakt nie rusza istniejącej karty', () => {
    const before = recordAnswer({}, answer(), NOW, scheduler);
    const next = recordContact(before, { sense: gakkou, kind: 'seen', context: 'salon' }, after(30));
    expect(next[gakkou.canonicalId]?.card).toEqual(before[gakkou.canonicalId]?.card);
    expect(next[gakkou.canonicalId]?.history).toHaveLength(1);
  });
});

describe('reguły oceny odpowiedzi', () => {
  it('błąd → again; poprawnie po obejrzeniu odpowiedzi → again; z podpowiedzią → hard; bez pomocy → good', () => {
    expect(lastGrade(recordAnswer({}, answer({ verdict: wrong }), NOW, scheduler))).toBe('again');
    expect(lastGrade(recordAnswer({}, answer({ hint: 2 }), NOW, scheduler))).toBe('again');
    expect(lastGrade(recordAnswer({}, answer({ hint: 1 }), NOW, scheduler))).toBe('hard');
    expect(lastGrade(recordAnswer({}, answer({ hint: 0 }), NOW, scheduler))).toBe('good');
  });

  it('poprawna odpowiedź przepisana z odsłoniętego rozwiązania nie liczy się jako trafienie', () => {
    const record = recordAnswer({}, answer({ hint: 2 }), NOW, scheduler)[gakkou.canonicalId];
    expect(record?.bySkill.recall).toEqual({ right: 0, wrong: 1 });
    expect(record?.retrievals).toBe(0);
  });

  it('„easy” nie pochodzi nigdy z odpowiedzi, tylko z ręcznej oceny', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom<0 | 1 | 2>(0, 1, 2),
        fc.constantFrom(...SKILLS),
        fc.constantFrom(...MECHANICS),
        fc.constantFrom('retrieval', 'recognition', 'form', 'shared', undefined) as fc.Arbitrary<
          AnswerInput['evidence']
        >,
        (correct, hint, skill, mechanic, evidence) => {
          const input = answer({
            verdict: correct ? right : wrong,
            hint,
            skill,
            mechanic,
            ...(evidence && { evidence }),
          });
          const grade = lastGrade(recordAnswer({}, input, NOW, scheduler));
          return grade === null || grade === 'again' || grade === 'hard' || grade === 'good';
        },
      ),
    );
    const rated = manualRate({}, gakkou, 'easy', NOW, scheduler);
    expect(rated[gakkou.canonicalId]?.manual).toEqual({ grade: 'easy', at: NOW.toISOString() });
    expect(rated[gakkou.canonicalId]?.card).not.toBeNull();
    // Bez planisty zostaje sama deklaracja gracza.
    expect(manualRate({}, gakkou, 'again', NOW)[gakkou.canonicalId]?.card).toBeNull();
  });

  it('jedno zadanie daje hasłu najwyżej jedną ocenę', () => {
    const first = recordAnswer({}, answer({ verdict: wrong, exercise: 'zad-1' }), NOW, scheduler);
    const second = recordAnswer(first, answer({ verdict: right, exercise: 'zad-1' }), after(0.001), scheduler);
    const record = second[gakkou.canonicalId];
    expect(record?.history.map((h) => h.grade)).toEqual(['again', null]);
    expect(record?.card).toEqual(first[gakkou.canonicalId]?.card);
    expect(record?.bySkill.recall).toEqual({ right: 0, wrong: 1 });
    // Inne zadanie jest już nowym dowodem.
    const third = recordAnswer(second, answer({ exercise: 'zad-2' }), after(1), scheduler);
    expect(lastGrade(third)).toBe('good');
  });

  it('pomyłki trafiają do „confusions” tylko przy błędzie', () => {
    const mistaken = { ...wrong, mistakenFor: sensei.canonicalId };
    let memory = recordAnswer({}, answer({ verdict: mistaken, exercise: 'a' }), NOW, scheduler);
    memory = recordAnswer(memory, answer({ verdict: mistaken, exercise: 'b' }), after(1), scheduler);
    memory = recordAnswer(
      memory,
      answer({ verdict: { ...right, mistakenFor: sensei.canonicalId }, exercise: 'c' }),
      after(2),
      scheduler,
    );
    expect(memory[gakkou.canonicalId]?.confusions).toEqual({ [sensei.canonicalId]: 2 });
  });

  it('historia jest ograniczona', () => {
    let memory: Memory = {};
    for (let i = 0; i < HISTORY_LIMIT + 15; i++)
      memory = recordAnswer(memory, answer({ exercise: `zad-${i}` }), after(i), scheduler);
    const record = memory[gakkou.canonicalId];
    expect(record?.history).toHaveLength(HISTORY_LIMIT);
    expect(record?.history.at(-1)?.exercise).toBe(`zad-${HISTORY_LIMIT + 14}`);
    expect(record?.bySkill.recall.right).toBe(HISTORY_LIMIT + 15);
  });

  it('zapis nie ma pól nacisku: serii, kar ani punktów', () => {
    expect(Object.keys(emptyRecord(gakkou, NOW)).sort()).toEqual(
      [
        'bySkill',
        'card',
        'confusions',
        'contacts',
        'contexts',
        'firstSeenAt',
        'heard',
        'history',
        'lastSeenAt',
        'manual',
        'retrievals',
        'sense',
      ].sort(),
    );
    // Błąd skraca odstęp karty, ale niczego nie kasuje: liczniki i historia rosną dalej.
    const learned = practised({}, gakkou, scheduler, { times: 3 });
    const failed = recordAnswer(learned, answer({ verdict: wrong, exercise: 'x' }), after(1), scheduler);
    expect(failed[gakkou.canonicalId]?.bySkill.recall.right).toBe(3);
    expect(failed[gakkou.canonicalId]?.history).toHaveLength(4);
    expect(failed[gakkou.canonicalId]?.card?.stability ?? 0).toBeGreaterThan(0);
  });
});

describe('pamięć nie zmienia wejścia', () => {
  it('recordAnswer, recordContact i manualRate zwracają nową pamięć', () => {
    const base = deepFreeze(practised({}, gakkou, scheduler, { times: 2 }));
    const snapshot = JSON.stringify(base);
    const next = recordAnswer(base, answer({ verdict: { ...wrong, mistakenFor: sensei.canonicalId } }), NOW, scheduler);
    recordContact(base, { sense: gakkou, kind: 'heard', context: 'nowe miejsce' }, NOW);
    manualRate(base, gakkou, 'good', NOW, scheduler);
    expect(JSON.stringify(base)).toBe(snapshot);
    expect(next).not.toBe(base);
    expect(next[gakkou.canonicalId]?.history).toHaveLength(3);
  });

  it('dowolna seria odpowiedzi nie zmienia poprzednich stanów pamięci', () => {
    const step = fc.record({
      correct: fc.boolean(),
      hint: fc.constantFrom<0 | 1 | 2>(0, 1, 2),
      skill: fc.constantFrom(...SKILLS),
      who: fc.constantFrom(gakkou, sensei),
      contact: fc.boolean(),
    });
    fc.assert(
      fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
        let memory: Memory = deepFreeze({});
        steps.forEach((s, at) => {
          const input = answer({
            sense: s.who,
            skill: s.skill,
            hint: s.hint,
            verdict: s.correct ? right : wrong,
            exercise: `z-${at}`,
          });
          const next = s.contact
            ? recordContact(memory, { sense: s.who, kind: 'seen', context: 'test' }, after(at))
            : recordAnswer(memory, input, after(at), scheduler);
          memory = deepFreeze(next);
        });
        return Object.values(memory).every(
          (r) => r.history.length <= HISTORY_LIMIT && r.history.every((h) => h.grade !== 'easy'),
        );
      }),
      { numRuns: 40 },
    );
  });
});

describe('rozpoznanie jest słabszym dowodem niż przypomnienie', () => {
  it('samo rozpoznawanie nie przesuwa karty poza pierwszy stopień', () => {
    const first = practised({}, gakkou, scheduler, { times: 1, skill: 'recognition' });
    const many = practised({}, gakkou, scheduler, { times: 5, skill: 'recognition' });
    const step = first[gakkou.canonicalId]?.card?.stability ?? 0;
    expect(step).toBeGreaterThan(0);
    expect(many[gakkou.canonicalId]?.card?.stability).toBeLessThanOrEqual(step);
    expect(many[gakkou.canonicalId]?.retrievals).toBe(0);
    expect(statusOf(many[gakkou.canonicalId], after(-30))).not.toBe('known');
  });

  it('po pierwszym przypomnieniu rozpoznanie liczy się normalnie', () => {
    const recalled = practised({}, gakkou, scheduler, { times: 1, skill: 'recall' });
    const start = after(5, new Date(recalled[gakkou.canonicalId]?.history.at(-1)?.at ?? ''));
    const then = practised(recalled, gakkou, scheduler, { times: 2, skill: 'recognition', start });
    const capped = practised({}, gakkou, scheduler, { times: 3, skill: 'recognition' });
    expect(then[gakkou.canonicalId]?.card?.stability ?? 0).toBeGreaterThan(
      capped[gakkou.canonicalId]?.card?.stability ?? 0,
    );
  });

  it('odmiana podanego czasownika nie rusza karty', () => {
    const taberu = senseOf(lexicon1, 'taberu');
    const exercise: TypeExercise = {
      id: 'conjugation:test',
      mechanic: 'conjugation',
      skill: 'production',
      targets: [taberu.id],
      instruction: 'Wpisz czasownik w podanej formie.',
      support: [],
      hints: [],
      speak: null,
      kind: 'type',
      prompt: { text: 'taberu → -masu', showSense: null },
      answerIn: 'romaji',
      accepted: ['tabemasu'],
      model: 'tabemasu',
    };
    expect(evidenceOf(exercise)).toBe('form');
    const memory = recordExercise({}, exercise, right, { hint: 0, context: 'test' }, NOW, scheduler, lexicon1);
    expect(memory[taberu.canonicalId]).toMatchObject({ card: null, retrievals: 0 });
    expect(memory[taberu.canonicalId]?.bySkill.production).toEqual({ right: 1, wrong: 0 });
    expect(lastGrade(memory, taberu.canonicalId)).toBeNull();
  });
});

describe('homonimy, duplikaty i synonimy', () => {
  it('homonimy mają osobne zapisy pamięci', () => {
    const day = senseOf(lexicon1, 'hi', 'Dzień');
    const fire = senseOf(lexicon1, 'hi', 'Ogień');
    expect(day.homonyms).toContain(fire.id);
    expect(day.canonicalId).not.toBe(fire.canonicalId);
    const memory = recordAnswer({}, answer({ sense: day }), NOW, scheduler);
    expect(Object.keys(memory)).toEqual([day.canonicalId]);
    expect(statusOf(memory[fire.canonicalId], NOW)).toBe('new');
  });

  it('duplikaty autora dzielą jeden zapis', () => {
    const twin = lexicon1.senses.find((s) => s.duplicates.length > 0 && s.id !== s.canonicalId);
    if (!twin) throw new Error('brak duplikatu w danych');
    const canonical = lexicon1.get(twin.canonicalId);
    if (!canonical) throw new Error('brak hasła głównego');
    let memory = recordAnswer({}, answer({ sense: twin, exercise: 'a' }), NOW, scheduler);
    memory = recordAnswer(memory, answer({ sense: canonical, exercise: 'b' }), after(4), scheduler);
    expect(Object.keys(memory)).toEqual([twin.canonicalId]);
    expect(memory[twin.canonicalId]?.history).toHaveLength(2);
  });

  it('synonim podany zamiast celu: dowód dostaje to, co padło, cel tylko kontakt', () => {
    const samui = senseOf(lexicon1, 'samui');
    const tsumetai = senseOf(lexicon1, 'tsumetai');
    const verdict: Verdict = { ...right, quality: 'other-valid', credited: tsumetai.canonicalId };
    const memory = recordAnswer({}, answer({ sense: samui, verdict }), NOW, scheduler);
    expect(memory[samui.canonicalId]).toMatchObject({ card: null, contacts: 1, history: [] });
    expect(memory[tsumetai.canonicalId]?.history.at(-1)).toMatchObject({ correct: true, grade: 'good' });
  });

  it('błąd w zadaniu o kilku hasłach nie obciąża żadnego z nich', () => {
    const hon = senseOf(lexicon1, 'hon');
    const yomu = senseOf(lexicon1, 'yomu');
    const exercise = {
      id: 'source-sentence:test',
      mechanic: 'source-sentence',
      skill: 'production',
      targets: [hon.id, yomu.id],
      instruction: 'Odtwórz zdanie autora z klocków.',
      support: [],
      hints: [],
      speak: null,
      kind: 'assemble',
      prompt: { text: 'Czytam książkę.', showSense: null },
      tokens: ['yomimasu', 'hon', 'wo'],
      solutions: [['hon', 'wo', 'yomimasu']],
      model: 'Hon wo yomimasu.',
    } as const;
    const failed = recordExercise({}, exercise, wrong, { hint: 0, context: 'test' }, NOW, scheduler, lexicon1);
    for (const sense of [hon, yomu]) {
      expect(failed[sense.canonicalId]?.card).toBeNull();
      expect(failed[sense.canonicalId]?.history.at(-1)).toMatchObject({ correct: false, grade: null });
    }
    const solved = recordExercise({}, exercise, right, { hint: 0, context: 'test' }, NOW, scheduler, lexicon1);
    for (const sense of [hon, yomu]) expect(lastGrade(solved, sense.canonicalId)).toBe('good');
  });
});

describe('zdarzenia świata jako dowody', () => {
  const options = { lexicon: lexiconBoth, volumes: [1] as const };
  const state = initialEvidenceState('home');

  it('obejrzenie rzeczy i usłyszenie słowa to kontakt', () => {
    const inspected = interpret(state, { type: 'ObjectInspected', entity: 'book', senses: [gakkou.id] }, options);
    expect(inspected.entries).toEqual([{ kind: 'contact', sense: gakkou.id, how: 'seen', context: 'home' }]);
    const heard = interpret(state, { type: 'VocabularyHeard', sense: gakkou.id }, options);
    expect(heard.entries).toEqual([{ kind: 'contact', sense: gakkou.id, how: 'heard', context: 'home' }]);
    expect(interpret(state, { type: 'ObjectSelected', entity: 'book', senses: [gakkou.id] }, options).entries).toEqual(
      [],
    );
    expect(
      interpret(state, { type: 'SentenceParsed', text: 'x', understood: true, senses: [gakkou.id] }, options).entries,
    ).toEqual([]);
  });

  it('zdanie wykonane samodzielnie to użycie w kontekście; z podpowiedzi albo w trakcie zadania tylko kontakt', () => {
    const own = interpret(
      state,
      { type: 'SentenceExecuted', text: 'x', senses: [gakkou.id, sensei.id], assisted: false },
      options,
    );
    expect(own.entries).toHaveLength(2);
    expect(own.entries[0]).toMatchObject({
      kind: 'answer',
      skill: 'context',
      evidence: 'retrieval',
      correct: true,
      hint: 0,
    });
    const helped = interpret(
      state,
      { type: 'SentenceExecuted', text: 'x', senses: [gakkou.id], assisted: true },
      options,
    );
    expect(helped.entries).toEqual([{ kind: 'contact', sense: gakkou.id, how: 'seen', context: 'home' }]);
    const started = interpret(
      state,
      { type: 'ExerciseStarted', exercise: 'e1', mechanic: 'sentence-execution', senses: [] },
      options,
    );
    const during = interpret(
      started.state,
      { type: 'SentenceExecuted', text: 'x', senses: [gakkou.id], assisted: false },
      options,
    );
    expect(during.entries.every((e) => e.kind === 'contact')).toBe(true);
    const ended = interpret(
      started.state,
      { type: 'ExerciseCompleted', exercise: 'e1', mechanic: 'sentence-execution', skipped: false },
      options,
    );
    expect(ended.state.exercise).toBeNull();
  });

  it('słowo z wyłączonego tomu nie zostawia śladu', () => {
    const konbini = senseOf(lexiconBoth, 'konbini');
    expect(
      interpret(state, { type: 'ObjectInspected', entity: 'x', senses: [konbini.id, 'nie-ma'] }, options).entries,
    ).toEqual([]);
    expect(interpret(state, { type: 'VocabularyHeard', sense: konbini.id }, options).entries).toEqual([]);
  });

  it('odpowiedź na zadanie trafia do pamięci raz, a miejsce pochodzi ze zdarzeń', () => {
    const answered = {
      type: 'ExerciseAnswered',
      exercise: 'e7',
      mechanic: 'open-recall',
      sense: gakkou.id,
      correct: false,
      hint: 0,
      mistakenFor: sensei.id,
      attempt: 1,
    } as const;
    let run = absorb({}, state, { type: 'PlaceEntered', place: 'kuchnia' }, NOW, scheduler, options);
    run = absorb(run.memory, run.state, answered, NOW, scheduler, options);
    run = absorb(run.memory, run.state, { ...answered, correct: true, attempt: 2 }, after(0.001), scheduler, options);
    const record = run.memory[gakkou.canonicalId];
    expect(record?.history.map((h) => h.grade)).toEqual(['again', null]);
    expect(record?.contexts).toEqual(['kuchnia']);
    expect(record?.confusions).toEqual({ [sensei.canonicalId]: 1 });
    // Bez dostępu do zadania odpowiedź liczy się ostrożnie, jako rozpoznanie.
    expect(record?.history[0]).toMatchObject({ skill: 'recognition', mechanic: 'open-recall' });
  });
});

describe('pomyłki i statystyki z prawdziwych odpowiedzi', () => {
  it('pary pomyłek są łączone, sortowane i nazwane', () => {
    const day = senseOf(lexicon1, 'hi', 'Dzień');
    const fire = senseOf(lexicon1, 'hi', 'Ogień');
    const samui = senseOf(lexicon1, 'samui');
    const tsumetai = senseOf(lexicon1, 'tsumetai');
    const wa = senseOf(lexicon1, 'wa');
    const wo = senseOf(lexicon1, 'wo');
    let memory: Memory = {};
    const confuse = (a: typeof day, b: typeof day, times: number): void => {
      for (let i = 0; i < times; i++)
        memory = recordAnswer(
          memory,
          answer({ sense: a, verdict: { ...wrong, mistakenFor: b.canonicalId }, exercise: `${a.id}-${b.id}-${i}` }),
          after(i),
          scheduler,
        );
    };
    confuse(samui, tsumetai, 2);
    confuse(tsumetai, samui, 1);
    confuse(wa, wo, 2);
    confuse(day, fire, 1);
    const found = findConfusions(memory, lexicon1);
    expect(found.map((c) => c.count)).toEqual([3, 2, 1]);
    expect(found[0]).toMatchObject({ kind: 'meaning', count: 3 });
    expect([found[0]?.a, found[0]?.b].sort()).toEqual([samui.canonicalId, tsumetai.canonicalId].sort());
    expect(found[1]?.kind).toBe('particle');
    expect(found[2]?.kind).toBe('context');
    expect(findConfusions(memory, lexicon1, { limit: 1 })).toHaveLength(1);
  });

  it('pomyłka o długość głoski jest opisana jako zapis', () => {
    const aunt = senseOf(lexiconBoth, 'obasan');
    const grandma = senseOf(lexiconBoth, 'obaasan');
    const memory = recordAnswer(
      {},
      answer({ sense: grandma, verdict: { ...wrong, mistakenFor: aunt.canonicalId } }),
      NOW,
      scheduler,
    );
    expect(findConfusions(memory, lexiconBoth)).toEqual([
      {
        a: [aunt.canonicalId, grandma.canonicalId].sort()[0],
        b: [aunt.canonicalId, grandma.canonicalId].sort()[1],
        count: 1,
        kind: 'spelling',
      },
    ]);
    // Zakres Tomu I nie pokazuje pomyłek między słowami Tomu II.
    expect(findConfusions(memory, lexiconBoth, { scope: scopeOf([1]) })).toEqual([]);
  });

  it('pusta pamięć: liczby są zerami, a odsetki nieznane', () => {
    const stats = memoryStats({ lexicon: lexicon1, scope: scopeOf([1]), memory: {}, now: NOW });
    expect(stats.total).toBe(new Set(lexicon1.senses.map((s) => s.canonicalId)).size);
    expect(stats.byStatus).toEqual({ new: stats.total, seen: 0, due: 0, known: 0, troubled: 0 });
    expect(stats.neverSeen).toHaveLength(stats.total);
    expect(stats.retention).toEqual({ reviews: 0, correct: 0, rate: null });
    expect(Object.values(stats.bySkill).every((s) => s.accuracy === null)).toBe(true);
    expect(stats.forecast).toHaveLength(STATS_RULES.forecastDays);
    expect(stats.forecast.every((d) => d.due === 0)).toBe(true);
    expect(stats.bySection.reduce((sum, s) => sum + s.total, 0)).toBe(stats.total);
    expect(stats.confusions).toEqual([]);
  });

  it('odsetki pojawiają się dopiero od progu danych, a prognoza wynika z terminów kart', () => {
    let memory: Memory = practised({}, gakkou, scheduler, { times: 4, everyDays: 6, start: after(-40) });
    const few = memoryStats({ lexicon: lexicon1, scope: scopeOf([1]), memory, now: NOW });
    expect(few.bySkill.recall).toEqual({ right: 4, wrong: 0, accuracy: null });
    expect(few.retention).toEqual({ reviews: 3, correct: 3, rate: null });

    memory = practised(memory, sensei, scheduler, { times: 8, everyDays: 4, start: after(-40) });
    memory = recordAnswer(memory, answer({ sense: sensei, verdict: wrong, exercise: 'lapse' }), after(-2), scheduler);
    const stats = memoryStats({ lexicon: lexicon1, scope: scopeOf([1]), memory, now: NOW });
    expect(stats.bySkill.recall).toEqual({ right: 12, wrong: 1, accuracy: 12 / 13 });
    expect(stats.bySkill.listening.accuracy).toBeNull();
    expect(stats.retention).toEqual({ reviews: 11, correct: 10, rate: 10 / 11 });
    expect(stats.neverSeen).toHaveLength(stats.total - 2);

    const cards = [memory[gakkou.canonicalId]?.card, memory[sensei.canonicalId]?.card];
    const inWindow = cards.filter((c) => c && c.dueAt.getTime() < after(STATS_RULES.forecastDays).getTime()).length;
    expect(stats.forecast.reduce((sum, d) => sum + d.due, 0)).toBe(inWindow);
    expect(stats.forecast.reduce((sum, d) => sum + d.due, 0) + stats.dueLater).toBe(2);
    // Zakres Tomu I przy załadowanych obu tomach nie liczy ani jednego hasła Tomu II.
    const both = memoryStats({ lexicon: lexiconBoth, scope: scopeOf([1]), memory, now: NOW });
    expect(both.total).toBe(stats.total);
    expect(both.neverSeen.every((id) => id.startsWith('t1-'))).toBe(true);
    expect(both.bySection.every((s) => s.section.startsWith('1:'))).toBe(true);
  });

  it('działy dostają tytuły autora z programu, a bez programu tytuł jest nieznany', () => {
    const input = { lexicon: lexiconBoth, scope: scopeOf([1, 2]), memory: {}, now: NOW };
    expect(memoryStats(input).bySection.every((s) => s.title === null)).toBe(true);

    const titled = memoryStats({ ...input, sections: curriculumBoth.sections });
    expect(titled.bySection.length).toBeGreaterThan(1);
    for (const section of titled.bySection) {
      const [volume, number] = section.section.split(':').map(Number);
      const source = curriculumBoth.sections.find((s) => s.volume === volume && s.number === number);
      expect(source, section.section).toBeDefined();
      expect(section.title).toBe(source?.title);
    }
    // Ten sam numer działu w obu tomach to dwa różne działy o własnych tytułach.
    expect(new Set(titled.bySection.map((s) => s.section)).size).toBe(titled.bySection.length);
  });
});

describe('zapis pamięci', () => {
  const build = (): Memory => {
    let memory: Memory = practised({}, gakkou, scheduler, { times: 3 });
    memory = recordContact(memory, { sense: sensei, kind: 'heard', context: 'salon' }, after(-3));
    memory = recordAnswer(
      memory,
      answer({ sense: sensei, verdict: { ...wrong, mistakenFor: gakkou.canonicalId }, exercise: 'x' }),
      after(-2),
      scheduler,
    );
    return manualRate(memory, sensei, 'easy', after(-1), scheduler);
  };

  it('jest czystym JSON-em i po odczycie daje te same obliczenia', () => {
    const memory = build();
    const saved = dumpMemory(memory);
    expect(saved.version).toBe(MEMORY_VERSION);
    const text = JSON.stringify(saved);
    expect(JSON.parse(text)).toEqual(saved);

    const loaded = loadMemory(JSON.parse(text));
    if (!loaded) throw new Error('zapis nie został odczytany');
    expect(loaded.rejected).toEqual([]);
    expect(loaded.memory).toEqual(memory);
    expect(loaded.memory[gakkou.canonicalId]?.card?.dueAt).toBeInstanceOf(Date);

    const next = (m: Memory): Memory => recordAnswer(m, answer({ exercise: 'po-odczycie' }), after(12), scheduler);
    expect(next(loaded.memory)).toEqual(next(memory));
    for (const key of Object.keys(memory)) expect(statusOf(loaded.memory[key], NOW)).toBe(statusOf(memory[key], NOW));
  });

  it('uszkodzony zapis jednego hasła nie odbiera reszty', () => {
    const saved = dumpMemory(build());
    const broken = JSON.parse(JSON.stringify(saved)) as typeof saved;
    broken.records[sensei.canonicalId] = { ...(broken.records[sensei.canonicalId] as object), contacts: -4 };
    broken.records['t1-w9999'] = saved.records[gakkou.canonicalId];
    broken.records['t1-w0001'] = 'to nie jest zapis';
    const loaded = loadMemory(broken);
    expect(Object.keys(loaded?.memory ?? {})).toEqual([gakkou.canonicalId]);
    expect(loaded?.rejected.map((r) => r.sense).sort()).toEqual([sensei.canonicalId, 't1-w0001', 't1-w9999'].sort());
    expect(loaded?.rejected.every((r) => r.reason.length > 0)).toBe(true);
  });

  it('obcy plik albo nieznana wersja nie udają pamięci', () => {
    expect(loadMemory(null)).toBeNull();
    expect(loadMemory('{}')).toBeNull();
    expect(loadMemory({ version: 99, records: {} })).toBeNull();
    expect(loadMemory({ version: MEMORY_VERSION, records: {} })).toEqual({ memory: {}, rejected: [] });
  });
});

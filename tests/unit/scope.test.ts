import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { emptyRecord, recordAnswer, recordContact } from '../../src/learning/memory.ts';
import { createReviewScheduler, type ReviewScheduler } from '../../src/learning/scheduler.ts';
import { inScope, scopedSenses, sectionKey, STATUS_RULES, statusOf } from '../../src/learning/scope.ts';
import type { Memory } from '../../src/learning/contract.ts';
import { after, NOW, practised, scopeOf, senseOf } from './learning-helpers.ts';
import { lexicon1, lexiconBoth } from './world.ts';

let scheduler: ReviewScheduler;
beforeAll(async () => {
  scheduler = await createReviewScheduler();
});

const wrong = { correct: false, quality: 'wrong', mistakenFor: null } as const;
const right = { correct: true, quality: 'exact', mistakenFor: null } as const;

describe('zakres materiału', () => {
  it('nazywa dział kluczem „tom:dział”', () => {
    const gakkou = senseOf(lexicon1, 'gakkou');
    expect(sectionKey(gakkou)).toBe(`1:${gakkou.entry.section}`);
    expect(sectionKey(gakkou)).toMatch(/^1:\d+$/);
  });

  it('nie przepuszcza tomu spoza zakresu, także przez własny zestaw', () => {
    const konbini = senseOf(lexiconBoth, 'konbini');
    expect(konbini.volume).toBe(2);
    expect(inScope(konbini, scopeOf([1]))).toBe(false);
    expect(inScope(konbini, scopeOf([1], { customSet: [konbini.id] }))).toBe(false);
    expect(inScope(konbini, scopeOf([1, 2]))).toBe(true);
    expect(inScope(konbini, scopeOf([2]))).toBe(true);
  });

  it('filtruje po dziale, podkategorii i własnym zestawie', () => {
    const gakkou = senseOf(lexicon1, 'gakkou');
    const here = sectionKey(gakkou);
    expect(inScope(gakkou, scopeOf([1], { sections: [here] }))).toBe(true);
    expect(inScope(gakkou, scopeOf([1], { sections: ['1:999'] }))).toBe(false);
    expect(inScope(gakkou, scopeOf([1], { topics: ['nie ma takiej podkategorii'] }))).toBe(false);
    expect(inScope(gakkou, scopeOf([1], { customSet: [gakkou.id] }))).toBe(true);
    expect(inScope(gakkou, scopeOf([1], { customSet: ['t1-w0001'] }))).toBe(false);
    const withTopic = lexiconBoth.senses.find((s) => s.entry.topic !== null);
    if (withTopic)
      expect(inScope(withTopic, scopeOf([withTopic.volume], { topics: [withTopic.entry.topic ?? ''] }))).toBe(true);
  });

  it('liczy duplikaty autora raz i prowadzi je pod jednym kluczem pamięci', () => {
    const duplicated = lexicon1.senses.filter((s) => s.duplicates.length > 0);
    expect(duplicated.length).toBeGreaterThan(0);
    for (const sense of lexiconBoth.senses)
      expect(lexiconBoth.get(sense.canonicalId)?.canonicalId).toBe(sense.canonicalId);

    const scoped = scopedSenses(lexicon1, scopeOf([1]), {}, NOW);
    expect(scoped.length).toBe(new Set(lexicon1.senses.map((s) => s.canonicalId)).size);
    expect(new Set(scoped.map((s) => s.canonicalId)).size).toBe(scoped.length);
    expect(scoped.length).toBeLessThan(lexicon1.senses.length);

    // Własny zestaw z jednym z dwóch wpisów obejmuje to hasło, niezależnie od tego, który wpis podano.
    const twin = duplicated[0];
    if (!twin) throw new Error('brak duplikatu w danych');
    const other = twin.duplicates[0] ?? '';
    expect(scopedSenses(lexicon1, scopeOf([1], { customSet: [other] }), {}, NOW).map((s) => s.canonicalId)).toEqual([
      twin.canonicalId,
    ]);
    expect(scopedSenses(lexicon1, scopeOf([1], { customSet: [twin.id, other] }), {}, NOW)).toHaveLength(1);
  });

  it('dla dowolnego zakresu Tomu I nie zwraca żadnego hasła Tomu II', () => {
    const sections = [...new Set(lexiconBoth.senses.map(sectionKey))];
    fc.assert(
      fc.property(
        fc.subarray(sections),
        fc.constantFrom('all', 'new', 'seen', 'due', 'known', 'troubled'),
        (chosen, status) => {
          const scoped = scopedSenses(lexiconBoth, scopeOf([1], { sections: chosen, status }), {}, NOW);
          return scoped.every(
            (s) => s.volume === 1 && s.id.startsWith('t1-') && (chosen.length === 0 || chosen.includes(sectionKey(s))),
          );
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('stan nauki hasła', () => {
  const gakkou = senseOf(lexicon1, 'gakkou');

  it('new: brak zapisu albo zapis pusty', () => {
    expect(statusOf(undefined, NOW)).toBe('new');
    expect(statusOf(emptyRecord(gakkou, NOW), NOW)).toBe('new');
  });

  it('seen: sam kontakt nie tworzy karty', () => {
    const memory = recordContact({}, { sense: gakkou, kind: 'seen', context: 'kuchnia' }, NOW);
    expect(memory[gakkou.canonicalId]?.card).toBeNull();
    expect(statusOf(memory[gakkou.canonicalId], NOW)).toBe('seen');
  });

  it('due: termin karty minął; przed terminem hasło nie jest do powtórki', () => {
    const memory = recordAnswer(
      {},
      { sense: gakkou, mechanic: 'open-recall', skill: 'recall', verdict: right, hint: 0, context: 'test' },
      NOW,
      scheduler,
    );
    const record = memory[gakkou.canonicalId];
    const dueAt = record?.card?.dueAt;
    if (!record || !dueAt) throw new Error('brak karty');
    expect(statusOf(record, new Date(dueAt.getTime() - 1000))).toBe('seen');
    expect(statusOf(record, new Date(dueAt.getTime() + 1000))).toBe('due');
  });

  it('known: dopiero stabilność karty od progu w górę, czyli co najmniej dwie udane powtórki w odstępie', () => {
    const once = practised({}, gakkou, scheduler, { times: 1 });
    expect(once[gakkou.canonicalId]?.card?.stability ?? 0).toBeLessThan(STATUS_RULES.knownStabilityDays);
    const twice = practised({}, gakkou, scheduler, { times: 2 });
    const record = twice[gakkou.canonicalId];
    expect(record?.card?.stability ?? 0).toBeGreaterThanOrEqual(STATUS_RULES.knownStabilityDays);
    const lastAnswer = new Date(record?.history.at(-1)?.at ?? '');
    expect(statusOf(record, after(1, lastAnswer))).toBe('known');
  });

  it('troubled: dwa błędy wśród pięciu ostatnich ocen, z pierwszeństwem przed terminem i przed „known”', () => {
    let memory: Memory = practised({}, gakkou, scheduler, { times: 3 });
    const start = new Date(memory[gakkou.canonicalId]?.history.at(-1)?.at ?? '');
    const answer = (verdict: typeof wrong | typeof right, at: Date, id: string): void => {
      memory = recordAnswer(
        memory,
        { sense: gakkou, mechanic: 'open-recall', skill: 'recall', verdict, hint: 0, context: 'test', exercise: id },
        at,
        scheduler,
      );
    };
    answer(wrong, after(20, start), 'a');
    expect(statusOf(memory[gakkou.canonicalId], after(20, start))).not.toBe('troubled');
    answer(wrong, after(21, start), 'b');
    expect(statusOf(memory[gakkou.canonicalId], after(21, start))).toBe('troubled');
    expect(statusOf(memory[gakkou.canonicalId], after(400, start))).toBe('troubled');
    // Cztery kolejne dobre odpowiedzi wypychają jeden z błędów poza okno pięciu ocen.
    for (let i = 0; i < 4; i++) answer(right, after(22 + i * 3, start), `ok-${i}`);
    expect(statusOf(memory[gakkou.canonicalId], after(31.5, start))).not.toBe('troubled');
  });

  it('filtr stanu wybiera z zakresu tylko hasła w tym stanie', () => {
    const memory = recordContact({}, { sense: gakkou, kind: 'seen', context: 'test' }, NOW);
    const seen = scopedSenses(lexicon1, scopeOf([1], { status: 'seen' }), memory, NOW);
    expect(seen.map((s) => s.id)).toEqual([gakkou.id]);
    const fresh = scopedSenses(lexicon1, scopeOf([1], { status: 'new' }), memory, NOW);
    expect(fresh.some((s) => s.id === gakkou.id)).toBe(false);
    expect(fresh.length).toBe(scopedSenses(lexicon1, scopeOf([1]), memory, NOW).length - 1);
  });
});

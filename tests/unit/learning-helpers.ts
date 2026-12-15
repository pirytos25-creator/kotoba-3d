import type { VolumeNumber } from '../../src/data/schema.ts';
import type { Lexicon, Sense } from '../../src/lexicon/lexicon.ts';
import type { Memory, SceneFacts, Scope } from '../../src/learning/contract.ts';
import { sceneFacts } from '../../src/learning/facts.ts';
import { recordAnswer } from '../../src/learning/memory.ts';
import type { ReviewScheduler } from '../../src/learning/scheduler.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import { BASE_SKY_WORDS } from '../../src/content/base/sky.ts';
import { direct } from '../../src/content/base/director.ts';
import { makeClock, makeHome } from './world.ts';

/** Wspólne narzędzia testów silnika nauki. Czas jest stały: testy nie czytają zegara. */

export const NOW = new Date('2026-03-01T09:00:00.000Z');
export const DAY = 24 * 60 * 60 * 1000;
export const after = (days: number, from: Date = NOW): Date => new Date(from.getTime() + days * DAY);

export const scopeOf = (volumes: readonly VolumeNumber[], extra: Partial<Scope> = {}): Scope => ({
  volumes,
  sections: [],
  topics: [],
  customSet: null,
  status: 'all',
  ...extra,
});

/** Fakty o mieszkaniu próbnym, odczytane z prawdziwej symulacji. */
export function homeFacts(lexicon: Lexicon, scope: Pick<Scope, 'volumes'>): { sim: Simulation; facts: SceneFacts } {
  const { sim } = makeHome();
  return { sim, facts: sceneFacts(sim, { lexicon, scope, sky: BASE_SKY_WORDS }) };
}

/** Fakty o zegarze nieba: krąg dni ze świecącym „dziś” i taca do liczenia. */
export function clockFacts(lexicon: Lexicon, scope: Pick<Scope, 'volumes'>): { sim: Simulation; facts: SceneFacts } {
  const { sim } = makeClock();
  direct(sim);
  return { sim, facts: sceneFacts(sim, { lexicon, scope, sky: BASE_SKY_WORDS }) };
}

/** Hasło po zapisie; opcjonalnie po polskim znaczeniu, gdy zapis ma kilka znaczeń. */
export function senseOf(lexicon: Lexicon, romaji: string, polish?: string): Sense {
  const found = lexicon.lookup(romaji).find((s) => polish === undefined || s.polish === polish);
  if (!found) throw new Error(`Brak hasła ${romaji}${polish ? ` (${polish})` : ''}`);
  return found;
}

/** Zamraża wartość w głąb: każda próba zmiany wejścia kończy się wyjątkiem. Daty zostają, bo planista ich nie zmienia. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !(value instanceof Date) && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}

/** Pamięć po serii poprawnych odpowiedzi bez pomocy, rozłożonych co kilka dni. */
export function practised(
  memory: Memory,
  sense: Sense,
  scheduler: ReviewScheduler,
  options: { times: number; skill?: 'recall' | 'recognition'; start?: Date; everyDays?: number },
): Memory {
  let next = memory;
  for (let i = 0; i < options.times; i++)
    next = recordAnswer(
      next,
      {
        sense,
        mechanic: options.skill === 'recognition' ? 'reverse-translation' : 'open-recall',
        skill: options.skill ?? 'recall',
        verdict: { correct: true, quality: 'exact', mistakenFor: null },
        hint: 0,
        context: 'test',
        exercise: `practice-${sense.id}-${i}`,
      },
      after(i * (options.everyDays ?? 5), options.start ?? after(-60)),
      scheduler,
    );
  return next;
}

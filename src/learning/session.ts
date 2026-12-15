import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import {
  SKILLS,
  SUPPORT_LEVELS,
  type Exercise,
  type Mechanic,
  type Memory,
  type MemoryRecord,
  type SceneFacts,
  type Scope,
  type Skill,
  type SupportLevel,
  type Verdict,
} from './contract.ts';
import type { ExerciseFactory, Situation } from './exercises.ts';
import { hashSeed, mulberry32, shuffle } from './random.ts';
import { recordOf, scopedSenses, statusOf } from './scope.ts';

/**
 * Plan sesji nauki. Czyste funkcje: plan zależy wyłącznie od wejścia i ziarna.
 *
 * Kolejność pracy: najpierw hasła sprawiające kłopot, potem powtórki, których termin minął,
 * na końcu nowe słowa w liczbie zależnej od długości sesji. Plan nie jest dopychany hasłami,
 * których termin jeszcze nie nadszedł: krótsza sesja jest uczciwsza niż powtórka bez potrzeby.
 * Nie ma tu serii, kar ani utraty postępu.
 */

export type SessionLength = 3 | 5 | 10 | 15 | 30 | null;
export type StepReason = 'troubled' | 'due' | 'new' | 'retry' | 'closing';

/**
 * Liczby rządzące planem. Wszystkie są założeniami projektu, nie wynikiem pomiaru:
 * po zebraniu prawdziwych czasów odpowiedzi należy je zastąpić danymi.
 */
export const SESSION_RULES = {
  /** Średni czas jednego kroku w sekundach (założenie). */
  secondsPerStep: 20,
  /** Ile nowych słów mieści sesja danej długości (założenie). Klucz „open”: sesja bez limitu. */
  newWords: { 3: 2, 5: 3, 10: 5, 15: 8, 30: 12, open: 15 },
  /** Ile innych kroków dzieli powrót tego samego hasła w jednej sesji. */
  gap: 3,
  /** Ile razy błędne hasło może wrócić w tej samej sesji. */
  maxRetries: 2,
  /** Część limitu zostawiona na powroty błędnych haseł (założenie). */
  retryReserve: 0.15,
  /** Najwięcej kroków w sesji bez limitu czasu. */
  openSteps: 90,
} as const;

export interface SessionStep {
  /** Hasło do ćwiczenia (identyfikator z zakresu). */
  sense: string;
  reason: StepReason;
  skill: Skill;
  /** Poziom wsparcia dla tego kroku: nowe i powracające hasło dostaje więcej pomocy. */
  level: SupportLevel;
  /** Mechaniki do wypróbowania po kolei: pierwsza, która da zadanie dla tego hasła. */
  mechanics: readonly Mechanic[];
  seed: string;
  /**
   * Pierwsze spotkanie z nowym słowem: zanim padnie pytanie, gra pokazuje słowo z jego znaczeniem
   * (rzecz w świecie, zapis, tłumaczenie). Samo pokazanie jest kontaktem, nie dowodem.
   */
  introduce?: true;
}

export interface SessionPlan {
  minutes: SessionLength;
  /** Najwięcej kroków razem z powrotami; null = bez limitu. */
  capacity: number | null;
  steps: readonly SessionStep[];
  /** Nowe słowa wprowadzane w tej sesji. */
  newWords: readonly string[];
  /** Przewidywany czas planu w minutach, liczony z `secondsPerStep`. */
  estimatedMinutes: number;
}

export interface SessionState {
  steps: readonly SessionStep[];
  position: number;
  capacity: number | null;
  retries: Readonly<Record<string, number>>;
  results: ReadonlyArray<{ sense: string; reason: StepReason; correct: boolean }>;
}

export interface PlanInput {
  minutes: SessionLength;
  scope: Scope;
  memory: Memory;
  lexicon: Lexicon;
  facts: SceneFacts;
  now: Date;
  seed: string | number;
  level: SupportLevel;
  /** Wynik `factory.available(...)`: mechaniki, których teraz nie da się ułożyć, nie trafiają do planu. */
  available?: Readonly<Partial<Record<Mechanic, boolean>>>;
  /** Czy urządzenie ma japoński głos. Bez niego plan nie zawiera kroków słuchowych. */
  speech?: boolean;
}

/** Mechaniki niezależne od sceny, według ćwiczonej umiejętności. */
const BY_SKILL: Record<Skill, readonly Mechanic[]> = {
  recognition: [
    'reverse-translation',
    'particle-selection',
    'semantic-association',
    'homonym',
    'calendar',
    'environment-description',
  ],
  recall: ['open-recall', 'calendar'],
  production: ['sentence-assembly', 'source-sentence', 'conjugation', 'environment-description'],
  listening: ['audio-identification'],
  context: ['context-variation', 'source-sentence'],
};

/** Mechaniki dla hasła, które jest teraz w scenie: rzecz widać, czynność da się wykonać. */
const IN_SCENE: Record<Skill, readonly Mechanic[]> = {
  recognition: [
    'object-identification',
    'action-identification',
    'action-execution',
    'property-transformation',
    'quantity-manifestation',
    'quantity-recognition',
    'clock',
  ],
  recall: ['object-naming', 'reverse-action', 'quantity-recognition'],
  production: ['sentence-execution', 'spatial-description'],
  listening: ['listening-to-reality'],
  context: ['context-variation'],
};

/** Mechaniki, które dadzą zadanie dla niemal każdego hasła: ostatnia deska planu. */
const FALLBACK: Record<Skill, readonly Mechanic[]> = {
  // Zapis o kilku znaczeniach nie nadaje się do pytania „co to znaczy”: zostaje pytanie o drugie znaczenie albo o zapis.
  recognition: ['reverse-translation', 'homonym', 'open-recall'],
  recall: ['open-recall', 'reverse-translation', 'homonym'],
  production: ['open-recall', 'reverse-translation', 'homonym'],
  listening: ['reverse-translation', 'homonym', 'open-recall'],
  context: ['open-recall', 'reverse-translation', 'homonym'],
};

/** Umiejętności dostępne na danym poziomie wsparcia. */
function skillsAt(level: SupportLevel, speech: boolean): Skill[] {
  const rank = SUPPORT_LEVELS.indexOf(level);
  const out: Skill[] = ['recognition'];
  if (speech) out.push('listening');
  if (rank >= SUPPORT_LEVELS.indexOf('recall')) out.push('recall');
  if (rank >= SUPPORT_LEVELS.indexOf('production')) out.push('production');
  if (rank >= SUPPORT_LEVELS.indexOf('transfer')) out.push('context');
  return out;
}

/** Umiejętność, w której hasło ma najmniej prób; przy remisie kolejność wybiera numer kroku. */
function weakestSkill(record: MemoryRecord | undefined, allowed: readonly Skill[], turn: number): Skill {
  const tries = (skill: Skill): number => (record ? record.bySkill[skill].right + record.bySkill[skill].wrong : 0);
  const least = Math.min(...allowed.map(tries));
  const tied = allowed.filter((skill) => tries(skill) === least);
  return tied[turn % tied.length] ?? 'recognition';
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

interface Draft {
  sense: Sense;
  reason: StepReason;
  skill: Skill;
  level: SupportLevel;
  introduce?: true;
}

/** Miesza kolejki tak, żeby rodzaje kroków przeplatały się równomiernie, a kolejność wewnątrz kolejki została. */
function weave<T>(queues: ReadonlyArray<readonly T[]>): T[] {
  const taken = queues.map(() => 0);
  const out: T[] = [];
  const total = queues.reduce((sum, q) => sum + q.length, 0);
  while (out.length < total) {
    let best = -1;
    let bestShare = Infinity;
    queues.forEach((q, at) => {
      const used = taken[at] ?? 0;
      if (used >= q.length) return;
      const share = (used + 0.5) / q.length;
      if (share < bestShare) {
        bestShare = share;
        best = at;
      }
    });
    const queue = queues[best];
    const item = queue?.[taken[best] ?? 0];
    if (item === undefined) break;
    out.push(item);
    taken[best] = (taken[best] ?? 0) + 1;
  }
  return out;
}

/** To samo hasło nigdy dwa razy z rzędu: sąsiadujący krok zamienia się miejscem z późniejszym albo znika. */
function separate<T extends { sense: { canonicalId: string } }>(steps: readonly T[]): T[] {
  const out = [...steps];
  for (let i = 1; i < out.length; i++) {
    const here = out[i];
    const before = out[i - 1];
    if (!here || !before || here.sense.canonicalId !== before.sense.canonicalId) continue;
    const swap = out.findIndex(
      (other, at) =>
        at > i &&
        other.sense.canonicalId !== here.sense.canonicalId &&
        out[at + 1]?.sense.canonicalId !== here.sense.canonicalId &&
        out[at - 1]?.sense.canonicalId !== here.sense.canonicalId,
    );
    const other = out[swap];
    if (other) {
      out[i] = other;
      out[swap] = here;
    } else {
      out.splice(i, 1);
      i -= 1;
    }
  }
  return out;
}

export function planSession(input: PlanInput): SessionPlan {
  const { minutes, scope, memory, lexicon, facts, now, level } = input;
  const rng = mulberry32(hashSeed(String(input.seed), 'session', minutes ?? 'open', level));
  const speech = input.speech ?? false;
  const allowed = skillsAt(level, speech);
  const capacity = minutes === null ? null : Math.max(1, Math.floor((minutes * 60) / SESSION_RULES.secondsPerStep));
  const budget =
    capacity === null
      ? SESSION_RULES.openSteps
      : Math.max(1, Math.floor(capacity * (1 - SESSION_RULES.retryReserve)) - 1);
  const newLimit = SESSION_RULES.newWords[minutes ?? 'open'];

  const senses = scopedSenses(lexicon, scope, memory, now);
  const status = new Map(senses.map((s) => [s.canonicalId, statusOf(recordOf(memory, s), now)]));
  const of = (wanted: string): Sense[] => senses.filter((s) => status.get(s.canonicalId) === wanted);
  const dueAt = (s: Sense): number => recordOf(memory, s)?.card?.dueAt.getTime() ?? 0;

  const troubled = of('troubled');
  const due = of('due').sort((a, b) => dueAt(a) - dueAt(b));
  // Najpierw hasła już widziane w świecie, ale jeszcze niesprawdzone, potem zupełnie nowe w kolejności autora.
  const untested = of('seen').filter((s) => !recordOf(memory, s)?.card);
  const fresh = [...untested, ...of('new')];

  let left = budget;
  const take = (list: readonly Sense[], each: number, limit = Infinity): Sense[] => {
    const count = Math.max(0, Math.min(list.length, limit, Math.floor(left / each)));
    left -= count * each;
    return list.slice(0, count);
  };
  const troubledNow = take(troubled, 1);
  const dueNow = take(due, 1);
  // Nowe słowo pojawia się dwa razy: najpierw do rozpoznania, po kilku krokach do przypomnienia.
  const freshNow = take(fresh, 2, newLimit);

  let turn = 0;
  const review =
    (reason: 'troubled' | 'due') =>
    (sense: Sense): Draft => ({
      sense,
      reason,
      // Hasło w kłopocie wraca od rozpoznania i z pełnym wsparciem; zwykła powtórka ćwiczy najsłabszą umiejętność.
      skill: reason === 'troubled' ? 'recognition' : weakestSkill(recordOf(memory, sense), allowed, turn++),
      level: reason === 'troubled' ? 'assisted' : level,
    });
  const first = freshNow.map((sense): Draft => ({
    sense,
    reason: 'new',
    skill: 'recognition',
    level: 'assisted',
    introduce: true,
  }));
  const second = freshNow.map((sense): Draft => ({
    sense,
    reason: 'new',
    skill: allowed.includes('recall') ? 'recall' : 'recognition',
    level,
  }));

  let drafts = weave([troubledNow.map(review('troubled')), dueNow.map(review('due')), first]);
  for (const again of second) {
    let at = drafts.findIndex((d) => d.sense.canonicalId === again.sense.canonicalId);
    // Pierwsze spotkanie na samym końcu planu: przesuwa się wcześniej, żeby powrót słowa dzieliły od niego inne kroki.
    const moved = at > 0 && at === drafts.length - 1 ? drafts.pop() : undefined;
    if (moved) {
      at = Math.max(0, at - SESSION_RULES.gap);
      drafts.splice(at, 0, moved);
    }
    drafts.splice(Math.min(at + 1 + SESSION_RULES.gap, drafts.length), 0, again);
  }
  drafts = separate(drafts);

  // Zamknięcie: zadanie o dużej szansie powodzenia. Najlepiej utrwalone hasło zakresu, do rozpoznania.
  // Zakres obowiązuje w całości, razem z filtrem stanu słów: przy „tylko nowe” zamyka słowo z lekcji.
  const last = drafts.at(-1)?.sense.canonicalId;
  const all = scopedSenses(lexicon, scope, memory, now);
  const stability = (s: Sense): number => recordOf(memory, s)?.card?.stability ?? 0;
  const closing =
    all
      .filter((s) => s.canonicalId !== last && stability(s) > 0 && statusOf(recordOf(memory, s), now) !== 'troubled')
      .sort((a, b) => stability(b) - stability(a))[0] ?? drafts.find((d) => d.sense.canonicalId !== last)?.sense;
  if (closing && drafts.length > 0)
    drafts.push({ sense: closing, reason: 'closing', skill: 'recognition', level: 'recognition' });

  const inScene = new Set([
    ...facts.things.filter((t) => t.visible).flatMap((t) => t.senses),
    ...facts.actions.map((a) => a.verb),
  ]);
  const usable = (mechanic: Mechanic): boolean => input.available?.[mechanic] !== false;
  let previous: Mechanic | undefined;
  const steps = drafts.map((draft, at): SessionStep => {
    const present = [draft.sense.id, ...draft.sense.duplicates].some((id) => inScene.has(id));
    const confused = Object.keys(recordOf(memory, draft.sense)?.confusions ?? {}).length > 0;
    const ordered = unique([
      // Para z własnych pomyłek jest najlepszym zadaniem dla hasła w kłopocie.
      ...(confused && draft.reason !== 'new' ? (['adaptive-contrast'] as const) : []),
      ...(present ? shuffle(rng, IN_SCENE[draft.skill]) : []),
      ...shuffle(rng, BY_SKILL[draft.skill]),
      ...FALLBACK[draft.skill],
    ]);
    const possible = ordered.filter(usable);
    const kept = possible.length > 0 ? possible : FALLBACK[draft.skill];
    // Przeplatanie: ta sama mechanika nie zaczyna dwóch kroków z rzędu, jeśli jest czym ją zastąpić.
    const lead = kept.findIndex((m) => m !== previous);
    const mechanics = lead > 0 ? [...kept.slice(lead), ...kept.slice(0, lead)] : kept;
    previous = mechanics[0];
    return {
      sense: draft.sense.id,
      reason: draft.reason,
      skill: draft.skill,
      level: draft.level,
      mechanics,
      seed: `${input.seed}:${at}:${draft.sense.id}`,
      ...(draft.introduce && { introduce: true as const }),
    };
  });

  return {
    minutes,
    capacity,
    steps,
    newWords: freshNow.map((s) => s.id),
    estimatedMinutes: Math.round(((steps.length * SESSION_RULES.secondsPerStep) / 60) * 10) / 10,
  };
}

export const startSession = (plan: SessionPlan): SessionState => ({
  steps: plan.steps,
  position: 0,
  capacity: plan.capacity,
  retries: {},
  results: [],
});

/** Bieżący krok; null, gdy sesja się skończyła. */
export const currentStep = (state: SessionState): SessionStep | null => state.steps[state.position] ?? null;

/**
 * Przyjmuje wynik bieżącego kroku i zwraca nowy stan. Błędne hasło wraca w tej samej sesji po
 * kilku innych krokach, z pełnym wsparciem i do rozpoznania; najwyżej `maxRetries` razy i tylko
 * dopóki sesja mieści się w limicie. Powrót staje przed zadaniem zamykającym, o ile dzieli go
 * od błędu choć jeden inny krok.
 */
export function advance(state: SessionState, verdict: Pick<Verdict, 'correct'>): SessionState {
  const step = currentStep(state);
  if (!step) return state;
  const results = [...state.results, { sense: step.sense, reason: step.reason, correct: verdict.correct }];
  const next = { ...state, position: state.position + 1, results };
  const used = state.retries[step.sense] ?? 0;
  const room = state.capacity === null || state.steps.length < state.capacity;
  if (verdict.correct || step.reason === 'closing' || used >= SESSION_RULES.maxRetries || !room) return next;

  const steps = [...state.steps];
  const closingAt = steps.findIndex((s, at) => at > state.position && s.reason === 'closing');
  const end = closingAt === -1 ? steps.length : closingAt;
  // Między błędem a powrotem musi stać choć jeden inny krok, a powrót nie może sąsiadować z tym samym hasłem.
  const earliest = state.position + 2;
  const wanted = Math.min(state.position + 1 + SESSION_RULES.gap, end);
  const fits = (index: number): boolean =>
    index >= earliest && steps[index - 1]?.sense !== step.sense && steps[index]?.sense !== step.sense;
  const places: number[] = [];
  for (let index = wanted; index <= end; index++) places.push(index);
  for (let index = wanted - 1; index >= earliest; index--) places.push(index);
  // Błąd tuż przed zamknięciem: powrót idzie za zadanie zamykające, które staje się tym „innym krokiem”.
  if (closingAt !== -1) places.push(steps.length);
  const at = places.find(fits);
  if (at === undefined) return next;
  const retry: SessionStep = {
    sense: step.sense,
    reason: 'retry',
    skill: 'recognition',
    level: 'assisted',
    mechanics: unique([
      ...step.mechanics.filter((m) => m === 'adaptive-contrast'),
      ...FALLBACK.recognition,
      ...step.mechanics,
    ]),
    seed: `${step.seed}:retry${used + 1}`,
  };
  steps.splice(at, 0, retry);
  return { ...next, steps, retries: { ...state.retries, [step.sense]: used + 1 } };
}

/** Zadanie dla kroku: pierwsza mechanika z listy kroku, która da się ułożyć dla tego hasła. */
export function exerciseFor(step: SessionStep, factory: ExerciseFactory, situation: Situation): Exercise | null {
  for (const mechanic of step.mechanics) {
    const exercise = factory.generate({
      ...situation,
      mechanic,
      target: step.sense,
      level: step.level,
      seed: step.seed,
    });
    if (exercise) return exercise;
  }
  return null;
}

/** Podsumowanie skończonej sesji: same liczby, bez ocen i porównań. */
export function sessionSummary(state: SessionState): {
  steps: number;
  correct: number;
  bySkill: Record<Skill, number>;
} {
  const bySkill = Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
  state.steps.slice(0, state.position).forEach((step) => (bySkill[step.skill] += 1));
  return { steps: state.results.length, correct: state.results.filter((r) => r.correct).length, bySkill };
}

import type { VolumeNumber } from '../data/schema.ts';
import type { Lexicon } from '../lexicon/lexicon.ts';
import type { KotobaEvent } from '../sim/events.ts';
import { MECHANICS, type Exercise, type Mechanic, type Memory, type Skill } from './contract.ts';
import { evidenceOf, recordAnswer, recordContact, type Evidence } from './memory.ts';
import type { ReviewScheduler } from './scheduler.ts';

/**
 * Tłumaczy zdarzenia świata na wpisy pamięci. Samo zdarzenie nie jest postępem: tu zapada decyzja,
 * co jest tylko kontaktem ze słowem, a co dowodem, i dowodem jakiej umiejętności.
 *
 * | zdarzenie                                   | wpis                                                    |
 * | ------------------------------------------- | ------------------------------------------------------- |
 * | ObjectInspected, VocabularyDiscovered       | kontakt (widziane)                                      |
 * | VocabularyHeard                             | kontakt (słyszane)                                      |
 * | ActionCompleted z czasownikiem              | kontakt: gracz zobaczył czynność                        |
 * | SentenceExecuted, assisted: true            | kontakt: zdanie ułożono z podpowiedzi                   |
 * | SentenceExecuted, assisted: false           | dowód użycia w kontekście (przypomnienie) dla każdego słowa; w trakcie zadania tylko kontakt, bo ocenę niesie odpowiedź na zadanie |
 * | ExerciseAnswered                            | dowód umiejętności ćwiczonej przez zadanie              |
 * | ObjectSelected, SentenceParsed i pozostałe  | nic: zaznaczenie i samo zrozumienie zdania to nie nauka |
 */

export type EvidenceEntry =
  | { kind: 'contact'; sense: string; how: 'seen' | 'heard'; context: string }
  | {
      kind: 'answer';
      sense: string;
      mechanic: Mechanic;
      skill: Skill;
      evidence: Evidence;
      correct: boolean;
      hint: 0 | 1 | 2;
      mistakenFor: string | null;
      context: string;
      exercise?: string;
    };

/** To, co trzeba pamiętać między zdarzeniami: gdzie jest gracz i czy trwa zadanie. */
export interface EvidenceState {
  place: string;
  /** Identyfikator trwającego zadania; null poza zadaniem. */
  exercise: string | null;
}

export const initialEvidenceState = (place = ''): EvidenceState => ({ place, exercise: null });

export interface EvidenceOptions {
  lexicon: Pick<Lexicon, 'get'>;
  /** Aktywne tomy. Słowo z innego tomu nie zostawia w pamięci żadnego śladu. */
  volumes: readonly VolumeNumber[];
  /**
   * Zadanie o podanym identyfikatorze. Zdarzenie ExerciseAnswered nie niesie ani umiejętności,
   * ani postaci zadania, więc bez tej funkcji odpowiedź liczy się ostrożnie: jako rozpoznanie.
   */
  exerciseOf?: (id: string) => Exercise | undefined;
}

const isMechanic = (value: string): value is Mechanic => (MECHANICS as readonly string[]).includes(value);

/** Umiejętność przyjmowana, gdy zadania nie da się odnaleźć: najsłabsze uczciwe odczytanie odpowiedzi. */
const CAUTIOUS: { skill: Skill; evidence: Evidence } = { skill: 'recognition', evidence: 'recognition' };

/** Co zdarzenie mówi o pamięci. Zwraca nowy stan i wpisy do zapisania; niczego nie zapisuje. */
export function interpret(
  state: EvidenceState,
  event: KotobaEvent,
  options: EvidenceOptions,
): { state: EvidenceState; entries: EvidenceEntry[] } {
  const known = (id: string | null | undefined): string[] => {
    const sense = id ? options.lexicon.get(id) : undefined;
    return sense && options.volumes.includes(sense.volume) ? [sense.id] : [];
  };
  const seen = (ids: readonly string[], context = state.place): EvidenceEntry[] =>
    [...new Set(ids.flatMap(known))].map((sense) => ({ kind: 'contact', sense, how: 'seen', context }));

  switch (event.type) {
    case 'PlaceEntered':
      return { state: { ...state, place: event.place }, entries: [] };
    case 'ExerciseStarted':
      return { state: { ...state, exercise: event.exercise }, entries: [] };
    case 'ExerciseCompleted':
      return { state: { ...state, exercise: null }, entries: [] };
    case 'ObjectInspected':
      return { state, entries: seen(event.senses) };
    case 'VocabularyDiscovered':
      return { state, entries: seen([event.sense], event.context || state.place) };
    case 'VocabularyHeard':
      return {
        state,
        entries: known(event.sense).map((sense) => ({ kind: 'contact', sense, how: 'heard', context: state.place })),
      };
    case 'ActionCompleted':
      return { state, entries: seen(event.verb ? [event.verb] : []) };
    case 'SentenceExecuted': {
      if (event.assisted || state.exercise !== null) return { state, entries: seen(event.senses) };
      const entries = [...new Set(event.senses.flatMap(known))].map((sense): EvidenceEntry => ({
        kind: 'answer',
        sense,
        mechanic: 'free-composition',
        skill: 'context',
        evidence: 'retrieval',
        correct: true,
        hint: 0,
        mistakenFor: null,
        context: state.place,
      }));
      return { state, entries };
    }
    case 'ExerciseAnswered': {
      const exercise = options.exerciseOf?.(event.exercise);
      const mechanic = exercise?.mechanic ?? (isMechanic(event.mechanic) ? event.mechanic : null);
      if (!mechanic) return { state, entries: [] };
      const entries = known(event.sense).map((sense): EvidenceEntry => ({
        kind: 'answer',
        sense,
        mechanic,
        skill: exercise?.skill ?? CAUTIOUS.skill,
        evidence: exercise ? evidenceOf(exercise) : CAUTIOUS.evidence,
        correct: event.correct,
        hint: event.hint,
        mistakenFor: known(event.mistakenFor)[0] ?? null,
        context: exercise?.context ?? state.place,
        exercise: event.exercise,
      }));
      return { state, entries };
    }
    default:
      return { state, entries: [] };
  }
}

/** Zapisuje wpisy w pamięci. Zwraca nową pamięć; przekazana zostaje nietknięta. */
export function applyEvidence(
  memory: Memory,
  entries: readonly EvidenceEntry[],
  now: Date,
  scheduler: ReviewScheduler,
  lexicon: Pick<Lexicon, 'get'>,
): Memory {
  const key = (id: string): string => lexicon.get(id)?.canonicalId ?? id;
  return entries.reduce((next, entry) => {
    if (entry.kind === 'contact')
      return recordContact(next, { sense: key(entry.sense), kind: entry.how, context: entry.context }, now);
    return recordAnswer(
      next,
      {
        sense: key(entry.sense),
        mechanic: entry.mechanic,
        skill: entry.skill,
        verdict: {
          correct: entry.correct,
          quality: entry.correct ? 'exact' : 'wrong',
          mistakenFor: entry.mistakenFor ? key(entry.mistakenFor) : null,
        },
        hint: entry.hint,
        context: entry.context,
        evidence: entry.evidence,
        ...(entry.exercise !== undefined && { exercise: entry.exercise }),
      },
      now,
      scheduler,
    );
  }, memory);
}

/** Jedno zdarzenie od początku do końca: odczytanie i zapis. */
export function absorb(
  memory: Memory,
  state: EvidenceState,
  event: KotobaEvent,
  now: Date,
  scheduler: ReviewScheduler,
  options: EvidenceOptions & { lexicon: Pick<Lexicon, 'get'> },
): { memory: Memory; state: EvidenceState } {
  const read = interpret(state, event, options);
  return { memory: applyEvidence(memory, read.entries, now, scheduler, options.lexicon), state: read.state };
}

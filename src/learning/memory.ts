import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import {
  SKILLS,
  type AnswerRecord,
  type Exercise,
  type Mechanic,
  type Memory,
  type MemoryRecord,
  type Skill,
  type Verdict,
} from './contract.ts';
import type { Grade, ReviewScheduler } from './scheduler.ts';

/**
 * Pamięć gracza. Każda funkcja zwraca nową pamięć i nie zmienia przekazanej.
 *
 * Reguły dowodu (co odpowiedź mówi o pamięci hasła):
 *
 * | co zrobił gracz                                     | ocena FSRS                     |
 * | --------------------------------------------------- | ------------------------------ |
 * | obejrzał rzecz, usłyszał słowo                      | żadna: to kontakt, nie dowód   |
 * | odpowiedział błędnie                                | again                          |
 * | odpowiedział poprawnie po odsłonięciu odpowiedzi    | again (bez nagrody)            |
 * | odpowiedział poprawnie z podpowiedzią               | hard                           |
 * | odpowiedział poprawnie bez pomocy                   | good                           |
 * | sam ocenił hasło                                    | to, co wybrał; „easy” tylko tu |
 * | kolejna próba w tym samym zadaniu                   | żadna: liczy się pierwsza      |
 * | odmienił czasownik podany w poleceniu               | żadna: słowo było podane       |
 * | podał synonim zamiast celu (`other-valid`)          | dowód dostaje podane hasło     |
 * | pomylił się w zadaniu o kilku hasłach (zdanie)      | żadna: nie wiadomo, które hasło |
 *
 * Rozpoznanie jest słabszym dowodem niż przypomnienie. Dopóki gracz ani razu sam nie przywołał
 * japońskiej postaci hasła (`retrievals` = 0), poprawne rozpoznanie nie może dać karcie większej
 * stabilności niż pierwsza powtórka z tą samą oceną. Karta zostaje na pierwszym stopniu (odstęp
 * kilku dni), aż pojawi się przypomnienie; od tej chwili rozpoznanie liczy się normalnie.
 * To reguła projektu przyjęta jako założenie, nie wynik badania.
 *
 * Nie ma tu serii dni, kar ani utraty postępu: błąd skraca odstęp karty i nic więcej.
 */

export const HISTORY_LIMIT = 40;
export const CONTEXT_LIMIT = 24;

/** Hasło podane wprost albo gotowy klucz pamięci (`Sense.canonicalId`). */
export type SenseRef = string | Pick<Sense, 'canonicalId'>;
export const memoryKey = (sense: SenseRef): string => (typeof sense === 'string' ? sense : sense.canonicalId);

/**
 * Siła dowodu.
 * - `retrieval`: gracz sam wpisał japońskie słowo, nie widząc go (także w zdaniu własnym).
 * - `recognition`: słowo było widać albo słychać, gracz rozpoznał znaczenie: wybór z listy,
 *   wskazanie w świecie, wykonanie polecenia, ułożenie gotowych klocków, wpisanie polskiego znaczenia.
 * - `form`: hasło podano w poleceniu i sprawdzana jest sama forma. Nie rusza karty.
 * - `shared`: błąd w zadaniu o kilku ocenianych hasłach (zdanie, polecenie). Nie wiadomo, którego
 *   słowa gracz nie znał, a często znał wszystkie i pomylił szyk. Nie rusza żadnej karty.
 */
export type Evidence = 'retrieval' | 'recognition' | 'form' | 'shared';

const emptySkills = (): MemoryRecord['bySkill'] =>
  Object.fromEntries(SKILLS.map((skill) => [skill, { right: 0, wrong: 0 }])) as MemoryRecord['bySkill'];

export function emptyRecord(sense: SenseRef, now: Date): MemoryRecord {
  const at = now.toISOString();
  return {
    sense: memoryKey(sense),
    firstSeenAt: at,
    lastSeenAt: at,
    contacts: 0,
    heard: 0,
    bySkill: emptySkills(),
    history: [],
    contexts: [],
    confusions: {},
    card: null,
    manual: null,
    retrievals: 0,
  };
}

const withContext = (contexts: readonly string[], context: string): string[] =>
  !context || contexts.includes(context) ? [...contexts] : [...contexts, context].slice(-CONTEXT_LIMIT);

/** Kopia zapisu gotowa do zmiany; wejściowy zapis zostaje nietknięty. */
function open(memory: Memory, key: string, now: Date): MemoryRecord {
  const prev = memory[key];
  if (!prev) return emptyRecord(key, now);
  return {
    ...prev,
    bySkill: Object.fromEntries(SKILLS.map((s) => [s, { ...prev.bySkill[s] }])) as MemoryRecord['bySkill'],
    history: [...prev.history],
    contexts: [...prev.contexts],
    confusions: { ...prev.confusions },
  };
}

export interface Contact {
  sense: SenseRef;
  /** `heard`: słowo odczytał lektor. `seen`: gracz obejrzał rzecz albo hasło. */
  kind: 'seen' | 'heard';
  context: string;
}

/** Kontakt z hasłem. Nie jest dowodem pamięci: nie tworzy karty i nie zmienia terminu. */
export function recordContact(memory: Memory, contact: Contact, now: Date): Memory {
  const key = memoryKey(contact.sense);
  const record = open(memory, key, now);
  record.contacts += 1;
  if (contact.kind === 'heard') record.heard += 1;
  record.lastSeenAt = now.toISOString();
  record.contexts = withContext(record.contexts, contact.context);
  return { ...memory, [key]: record };
}

export interface AnswerInput {
  sense: SenseRef;
  mechanic: Mechanic;
  skill: Skill;
  verdict: Pick<Verdict, 'correct' | 'quality' | 'mistakenFor' | 'credited'>;
  /** 0 = bez pomocy, 1 = z podpowiedzią, 2 = po obejrzeniu odpowiedzi. */
  hint: 0 | 1 | 2;
  context: string;
  /** Identyfikator zadania: druga i kolejne próby tego samego zadania nie są oceniane. */
  exercise?: string;
  /** Siła dowodu; bez niej wynika z rodzaju umiejętności (patrz `evidenceOfSkill`). */
  evidence?: Evidence;
}

/** Mechaniki, w których hasło stoi w poleceniu, a sprawdzana jest tylko jego forma. */
const FORM_ONLY: readonly Mechanic[] = ['conjugation'];

export const evidenceOfSkill = (skill: Skill): Evidence =>
  skill === 'recall' || skill === 'production' || skill === 'context' ? 'retrieval' : 'recognition';

/** Siła dowodu wynikająca z postaci zadania. */
export function evidenceOf(exercise: Exercise): Evidence {
  if (FORM_ONLY.includes(exercise.mechanic)) return 'form';
  if (exercise.kind === 'type' && exercise.answerIn === 'romaji') return 'retrieval';
  // Zdanie napisane przez gracza i wykonane w świecie: słowa przywołał sam.
  if (exercise.kind === 'world' && exercise.mechanic === 'sentence-execution') return 'retrieval';
  return 'recognition';
}

/** Odpowiedź zaliczona: poprawna i nie przepisana z odsłoniętego rozwiązania. */
export const passed = (answer: { correct: boolean; hint: 0 | 1 | 2 }): boolean => answer.correct && answer.hint < 2;

/** Czy gracz kiedykolwiek sam przywołał to hasło (albo zadeklarował, że je zna). */
export const hasRetrieved = (record: MemoryRecord): boolean =>
  (record.retrievals ?? 0) > 0 || record.manual?.grade === 'good' || record.manual?.grade === 'easy';

/**
 * Ocena FSRS wynikająca z odpowiedzi; null, gdy odpowiedź nie jest dowodem pamięci hasła.
 * `repeated`: to kolejna próba zadania, które już raz oceniono dla tego hasła.
 */
export function gradeFor(
  answer: Pick<AnswerInput, 'verdict' | 'hint'>,
  evidence: Evidence,
  repeated: boolean,
): Grade | null {
  if (repeated || evidence === 'form' || evidence === 'shared') return null;
  if (!answer.verdict.correct) return 'again';
  if (answer.hint === 2) return 'again';
  return answer.hint === 1 ? 'hard' : 'good';
}

/**
 * Zapisuje odpowiedź na zadanie dla jednego hasła i zwraca nową pamięć.
 * Zadanie o kilku celach zapisuje się osobnym wywołaniem dla każdego celu (patrz `recordExercise`).
 */
export function recordAnswer(memory: Memory, input: AnswerInput, now: Date, scheduler: ReviewScheduler): Memory {
  const target = memoryKey(input.sense);
  const credited = input.verdict.credited;
  // Gracz podał inne, równie poprawne słowo: cel zadania został tylko pokazany, a dowód dostaje to, co padło.
  if (input.verdict.correct && input.verdict.quality === 'other-valid' && credited && credited !== target) {
    const seen = recordContact(memory, { sense: target, kind: 'seen', context: input.context }, now);
    const verdict = { correct: true, quality: 'exact', mistakenFor: null } as const;
    return recordAnswer(seen, { ...input, sense: credited, verdict }, now, scheduler);
  }

  const record = open(memory, target, now);
  const evidence = input.evidence ?? evidenceOfSkill(input.skill);
  const repeated = input.exercise !== undefined && record.history.some((h) => h.exercise === input.exercise);
  const ok = passed({ correct: input.verdict.correct, hint: input.hint });
  const grade = gradeFor(input, evidence, repeated);

  if (grade !== null) {
    let next = scheduler.review(record.card ?? scheduler.create(target, now), grade, now);
    if (ok && evidence === 'recognition' && !hasRetrieved(record)) {
      // Pierwszy stopień: tyle, ile dałaby ta sama ocena świeżej karcie. Rozpoznanie nie idzie dalej.
      const firstStep = scheduler.review(scheduler.create(target, now), grade, now);
      if (next.stability > firstStep.stability) next = firstStep;
    }
    record.card = next;
  }
  if (!repeated) {
    record.bySkill[input.skill][ok ? 'right' : 'wrong'] += 1;
    if (ok && evidence === 'retrieval') record.retrievals = (record.retrievals ?? 0) + 1;
  }

  const mistaken = input.verdict.mistakenFor;
  if (!input.verdict.correct && mistaken && mistaken !== target)
    record.confusions[mistaken] = (record.confusions[mistaken] ?? 0) + 1;

  const entry: AnswerRecord = {
    at: now.toISOString(),
    mechanic: input.mechanic,
    skill: input.skill,
    correct: input.verdict.correct,
    hint: input.hint,
    context: input.context,
    grade,
    ...(input.exercise !== undefined && { exercise: input.exercise }),
  };
  record.history = [...record.history, entry].slice(-HISTORY_LIMIT);
  record.contacts += 1;
  record.lastSeenAt = entry.at;
  record.contexts = withContext(record.contexts, input.context);
  return { ...memory, [target]: record };
}

/**
 * Zapisuje wynik całego zadania: każde oceniane hasło dostaje najwyżej jedną ocenę.
 * Kontekstem jest zdanie autora wskazane przez zadanie, a gdy go nie ma, podane miejsce.
 */
export function recordExercise(
  memory: Memory,
  exercise: Exercise,
  verdict: Verdict,
  answer: { hint: 0 | 1 | 2; context: string },
  now: Date,
  scheduler: ReviewScheduler,
  lexicon: Pick<Lexicon, 'get'>,
): Memory {
  const keys = [...new Set(exercise.targets.map((id) => lexicon.get(id)?.canonicalId ?? id))];
  // Błędu w zadaniu o kilku hasłach nie da się przypisać jednemu z nich: zostaje w historii, karty nie rusza.
  const shared = keys.length > 1 && !verdict.correct;
  const evidence = shared ? 'shared' : evidenceOf(exercise);
  return keys.reduce(
    (next, sense) =>
      recordAnswer(
        next,
        {
          sense,
          mechanic: exercise.mechanic,
          skill: exercise.skill,
          verdict: shared ? { ...verdict, mistakenFor: null } : verdict,
          hint: answer.hint,
          context: exercise.context ?? answer.context,
          exercise: exercise.id,
          evidence,
        },
        now,
        scheduler,
      ),
    memory,
  );
}

/**
 * Ręczna ocena gracza („znam”, „nie znam”). Jedyna droga do oceny „easy”.
 * Bez planisty zapisuje samą deklarację; z planistą przesuwa też termin karty.
 */
export function manualRate(
  memory: Memory,
  sense: SenseRef,
  grade: Grade,
  now: Date,
  scheduler?: ReviewScheduler,
): Memory {
  const key = memoryKey(sense);
  const record = open(memory, key, now);
  record.manual = { grade, at: now.toISOString() };
  record.lastSeenAt = record.manual.at;
  if (scheduler) record.card = scheduler.review(record.card ?? scheduler.create(key, now), grade, now);
  return { ...memory, [key]: record };
}

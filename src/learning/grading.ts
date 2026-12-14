import type { VolumeNumber } from '../data/schema.ts';
import { conjugate, type VerbForm } from '../language/conjugation.ts';
import { foldPolish, type Lexicon, type Sense } from '../lexicon/lexicon.ts';
import type {
  Answer,
  AssembleExercise,
  ChoiceExercise,
  Exercise,
  TypeExercise,
  Verdict,
  WorldExercise,
} from './contract.ts';
import {
  cleanRomaji,
  displayRomaji,
  nearMiss,
  polishAnswers,
  romajiAnswers,
  sameSound,
  soundKeys,
  type NearKind,
  type SoundKeys,
} from './text.ts';

/**
 * Ocenianie odpowiedzi. Nie ma tu odległości edycyjnej ani „prawie dobrze”: odpowiedź jest uznana
 * tylko wtedy, gdy jest tym samym słowem (ewentualnie innym zapisem tego samego brzmienia) albo
 * inną poprawną odpowiedzią. Literówka zmieniająca słowo dostaje nazwę, ale nie zaliczenie.
 */

export interface JudgeOptions {
  /**
   * Tomy, z których wolno nazwać pomylone hasło. Domyślnie tomy celów zadania: komunikat
   * o błędzie nie może zdradzić słowa z wyłączonego tomu.
   */
  volumes?: readonly VolumeNumber[];
}

const say = (text: string): string => `«${text}»`;

const wrong = (model: string, feedback: string, mistakenFor: string | null = null): Verdict => ({
  correct: false,
  quality: 'wrong',
  mistakenFor,
  feedback,
  model,
});

const right = (model: string, quality: 'exact' | 'cosmetic' | 'other-valid', feedback: string): Verdict => ({
  correct: true,
  quality,
  mistakenFor: null,
  feedback,
  model,
});

const targetsOf = (exercise: Exercise, lexicon: Lexicon): Sense[] =>
  exercise.targets.flatMap((id) => lexicon.get(id) ?? []);

function allowedVolumes(exercise: Exercise, lexicon: Lexicon, options: JudgeOptions): readonly VolumeNumber[] {
  if (options.volumes) return options.volumes;
  const fromTargets = [...new Set(targetsOf(exercise, lexicon).map((s) => s.volume))];
  return fromTargets.length > 0 ? fromTargets : lexicon.volumes;
}

// ───────────── wybór z listy ─────────────

function judgeChoice(exercise: ChoiceExercise, option: string, lexicon: Lexicon): Verdict {
  const model = exercise.options
    .filter((o) => exercise.correct.includes(o.id))
    .map((o) => o.label)
    .join(' / ');
  const chosen = exercise.options.find((o) => o.id === option);
  if (!chosen) return wrong(model, 'Tej opcji nie ma w zadaniu.');
  if (exercise.correct.includes(chosen.id)) return right(model, 'exact', 'Dobrze.');
  const sense = chosen.sense ? lexicon.get(chosen.sense) : undefined;
  const targetKeys = new Set(targetsOf(exercise, lexicon).map((s) => s.canonicalId));
  if (!sense) return wrong(model, `Poprawna odpowiedź: ${say(model)}.`);
  // Etykieta opcji jest albo polskim znaczeniem, albo japońskim zapisem: wyjaśnienie podaje tę drugą stronę.
  const other = foldPolish(chosen.label) === foldPolish(sense.polish) ? displayRomaji(sense) : sense.polish;
  return wrong(
    model,
    `${say(chosen.label)} to ${say(other)}. Poprawna odpowiedź: ${say(model)}.`,
    targetKeys.has(sense.canonicalId) ? null : sense.canonicalId,
  );
}

// ───────────── odpowiedź pisana w romaji ─────────────

const NEAR_TEXT: Record<NearKind, (shorter: boolean) => string> = {
  vowel: (shorter) => (shorter ? 'Brakuje długiej samogłoski' : 'Samogłoska jest tu krótka'),
  consonant: (shorter) => (shorter ? 'Brakuje podwojonej spółgłoski' : 'Spółgłoska nie jest tu podwojona'),
  n: () => 'Zwróć uwagę na „n” przed samogłoską',
  mixed: () => 'Długość głosek się nie zgadza',
};

const OTHER_FORMS: readonly VerbForm[] = [
  'dictionary',
  'masu',
  'mashita',
  'masen',
  'masenDeshita',
  'te',
  'ta',
  'nai',
  'tai',
  'potential',
];

/** Formy czasownika, w których można go wpisać: odmiana z `conjugate` i forma trwająca. */
function spokenForms(verb: Sense): string[] {
  const group = verb.verbGroup;
  if (!group) return [];
  const forms: string[] = [];
  for (const form of OTHER_FORMS) {
    try {
      const text = conjugate(verb.base, group, form);
      forms.push(text);
      if (form === 'te') forms.push(`${text} imasu`, `${text} iru`);
    } catch {
      // Hasło z grupą niezgodną z końcówką: nie da się go odmienić.
      return forms;
    }
  }
  return forms;
}

const saysVerb = (key: SoundKeys, verb: Sense | undefined): boolean =>
  !!verb && spokenForms(verb).some((form) => sameSound(key, soundKeys(form)));

const verbIndexes = new WeakMap<Lexicon, Map<string, Sense[]>>();
const lettersOf = (romaji: string): string => cleanRomaji(romaji).replace(/ /g, '');

/**
 * Czasowniki słownika, których któraś forma ma dokładnie ten zapis (bez odstępów), w kolejności
 * słownika. Odmiana całego słownika trwa, więc spis powstaje raz na słownik, przy pierwszej potrzebie;
 * zapis porównuje się literalnie, bo lista uznanych odpowiedzi pochodzi z tej samej odmiany.
 */
function verbsWritten(lexicon: Lexicon, literal: string): readonly Sense[] {
  let index = verbIndexes.get(lexicon);
  if (!index) {
    index = new Map();
    for (const verb of lexicon.senses) {
      if (verb.verbGroup === null) continue;
      for (const written of new Set(spokenForms(verb).map(lettersOf))) {
        const list = index.get(written);
        if (list) list.push(verb);
        else index.set(written, [verb]);
      }
    }
    verbIndexes.set(lexicon, index);
  }
  return index.get(literal) ?? [];
}

function judgeRomaji(
  exercise: TypeExercise,
  text: string,
  lexicon: Lexicon,
  volumes: readonly VolumeNumber[],
): Verdict {
  const model = exercise.model;
  const typed = cleanRomaji(text);
  if (!typed) return wrong(model, 'Nie ma jeszcze odpowiedzi.');
  const key = soundKeys(typed);
  const targets = targetsOf(exercise, lexicon);
  const targetKeys = new Set(targets.map((s) => s.canonicalId));
  const own = new Set([cleanRomaji(model), ...targets.flatMap(romajiAnswers)].map((a) => soundKeys(a).literal));

  const accepted = exercise.accepted.map((literal) => ({ literal, key: soundKeys(literal) }));
  // Inne hasło ze słownika o dokładnie tym brzmieniu ma pierwszeństwo przed luźniejszym zrównaniem zapisów.
  const others = lexicon.lookup(typed).filter((s) => volumes.includes(s.volume) && !targetKeys.has(s.canonicalId));
  const hit =
    accepted.find((a) => a.key.literal === key.literal) ??
    accepted.find((a) => a.key.strict === key.strict) ??
    (others.length === 0 ? accepted.find((a) => sameSound(a.key, key)) : undefined);
  if (hit) {
    if (own.has(hit.key.literal)) {
      return hit.key.literal === key.literal
        ? right(model, 'exact', 'Dobrze.')
        : right(model, 'cosmetic', `Uznane. Zapis autora: ${say(hit.literal)}.`);
    }
    // Inna poprawna odpowiedź: synonim z zakresu albo inna forma tego samego słowa.
    // Odmieniona forma celu („tabemasu” zamiast „taberu”) zostaje dowodem dla celu. Inne hasło,
    // także wpisane w odmianie, dostaje dowód samo.
    const allowed = (s: Sense): boolean => volumes.includes(s.volume) && !targetKeys.has(s.canonicalId);
    const other = targets.some((t) => saysVerb(hit.key, t))
      ? undefined
      : (lexicon.lookup(hit.literal).find(allowed) ?? verbsWritten(lexicon, hit.key.literal).find(allowed));
    const verdict = right(
      model,
      'other-valid',
      other
        ? `Uznane: ${say(typed)} też znaczy ${say(other.polish)}. W tym zadaniu chodziło o ${say(model)}.`
        : `Uznane. Odpowiedź wzorcowa: ${say(model)}.`,
    );
    return other ? { ...verdict, credited: other.canonicalId } : verdict;
  }

  // Inne hasło ze słownika: to pomyłka słów, nie literówka.
  const mistaken = others.find((s) => targets.some((t) => t.pos === s.pos)) ?? others[0];
  if (mistaken)
    return wrong(
      model,
      `${say(typed)} to inne słowo: ${say(mistaken.polish)}. Szukane: ${say(model)}.`,
      mistaken.canonicalId,
    );

  for (const candidate of [cleanRomaji(model), ...exercise.accepted]) {
    const near = nearMiss(typed, candidate);
    if (near)
      return {
        correct: false,
        quality: 'near',
        mistakenFor: null,
        feedback: `${NEAR_TEXT[near.kind](near.shorter)}: ${say(candidate)}, nie ${say(typed)}.`,
        model,
      };
  }

  if (exercise.mechanic === 'conjugation' && saysVerb(key, targets[0]))
    return wrong(model, `${say(typed)} to inna forma tego czasownika. Szukana: ${say(model)}.`);
  return wrong(model, `Poprawna odpowiedź: ${say(model)}.`);
}

// ───────────── odpowiedź pisana po polsku ─────────────

const polishIndexes = new WeakMap<Lexicon, Map<string, Sense[]>>();

function polishIndex(lexicon: Lexicon): Map<string, Sense[]> {
  let index = polishIndexes.get(lexicon);
  if (!index) {
    index = new Map();
    for (const sense of lexicon.senses)
      for (const answer of polishAnswers(sense.polish)) index.set(answer, [...(index.get(answer) ?? []), sense]);
    polishIndexes.set(lexicon, index);
  }
  return index;
}

function judgePolish(
  exercise: TypeExercise,
  text: string,
  lexicon: Lexicon,
  volumes: readonly VolumeNumber[],
): Verdict {
  const model = exercise.model;
  const typed = foldPolish(text);
  if (!typed) return wrong(model, 'Nie ma jeszcze odpowiedzi.');
  if (exercise.accepted.includes(typed)) return right(model, 'exact', 'Dobrze.');
  const targetKeys = new Set(targetsOf(exercise, lexicon).map((s) => s.canonicalId));
  const others = (polishIndex(lexicon).get(typed) ?? []).filter(
    (s) => volumes.includes(s.volume) && !targetKeys.has(s.canonicalId),
  );
  // Pomylone hasło da się wskazać tylko wtedy, gdy to polskie znaczenie ma w materiale jedno słowo.
  const mistaken = new Set(others.map((s) => s.canonicalId)).size === 1 ? others[0] : undefined;
  const lead = mistaken ? `${say(text.trim())} to po japońsku ${say(displayRomaji(mistaken))}. ` : '';
  return wrong(
    model,
    `${lead}Autor podaje: ${say(model)}. Jeśli Twoja odpowiedź znaczy to samo, możesz ocenić to hasło samodzielnie.`,
    mistaken?.canonicalId ?? null,
  );
}

// ───────────── układanie ─────────────

const joinTokens = (tokens: readonly string[]): string => tokens.map(cleanRomaji).join('\u0001');

function judgeAssemble(exercise: AssembleExercise, tokens: readonly string[]): Verdict {
  const model = exercise.model;
  const given = joinTokens(tokens);
  const index = exercise.solutions.findIndex((solution) => joinTokens(solution) === given);
  if (index === 0) return right(model, 'exact', 'Dobrze.');
  if (index > 0) return right(model, 'other-valid', `Uznane: tak też można. Wzorzec: ${say(model)}.`);
  const sorted = (list: readonly string[]): string => [...list].map(cleanRomaji).sort().join('\u0001');
  const allUsed = exercise.solutions.some((solution) => sorted(solution) === sorted(tokens));
  return wrong(
    model,
    allUsed
      ? `Kolejność się nie zgadza. Wzorzec: ${say(model)}.`
      : `Użyj wszystkich klocków, każdego jeden raz. Wzorzec: ${say(model)}.`,
  );
}

// ───────────── zadanie w świecie ─────────────

function judgeWorld(
  exercise: WorldExercise,
  answer: Extract<Answer, { kind: 'world' }>,
  lexicon: Lexicon,
  volumes: readonly VolumeNumber[],
): Verdict {
  const model = exercise.model ?? exercise.prompt.text ?? '';
  if (answer.satisfied) return right(model, 'exact', 'Dobrze.');
  const targetKeys = new Set(targetsOf(exercise, lexicon).map((s) => s.canonicalId));
  // Wskazano inną rzecz: jej hasło mówi, z czym pomylono szukane słowo.
  const touched = exercise.goal.type === 'select' ? answer.touched.at(-1) : undefined;
  const named = touched ? lexicon.get(exercise.names?.[touched] ?? '') : undefined;
  if (named && volumes.includes(named.volume) && !targetKeys.has(named.canonicalId))
    return wrong(
      model,
      `To ${say(named.polish)}, po japońsku ${say(displayRomaji(named))}. Szukane: ${say(model)}.`,
      named.canonicalId,
    );
  return wrong(model, model ? `Jeszcze nie. Chodziło o: ${say(model)}.` : 'Jeszcze nie.');
}

/** Ocenia odpowiedź na zadanie. Czysta funkcja: ten sam wkład daje ten sam werdykt. */
/** Najdłuższa odpowiedź, którą w ogóle się porównuje: dłuższa nie jest żadnym słowem ani zdaniem autora. */
export const MAX_ANSWER = 300;

export function judge(exercise: Exercise, answer: Answer, lexicon: Lexicon, options: JudgeOptions = {}): Verdict {
  const volumes = allowedVolumes(exercise, lexicon, options);
  if (exercise.kind === 'type' && answer.kind === 'type' && answer.text.length > MAX_ANSWER)
    return wrong(exercise.model, `Ta odpowiedź jest za długa. Poprawna: ${say(exercise.model)}.`);
  if (exercise.kind === 'choice' && answer.kind === 'choice') return judgeChoice(exercise, answer.option, lexicon);
  if (exercise.kind === 'type' && answer.kind === 'type')
    return exercise.answerIn === 'romaji'
      ? judgeRomaji(exercise, answer.text, lexicon, volumes)
      : judgePolish(exercise, answer.text, lexicon, volumes);
  if (exercise.kind === 'assemble' && answer.kind === 'assemble') return judgeAssemble(exercise, answer.tokens);
  if (exercise.kind === 'world' && answer.kind === 'world') return judgeWorld(exercise, answer, lexicon, volumes);
  const model = exercise.kind === 'choice' ? '' : (exercise.model ?? '');
  return wrong(model, 'Ta odpowiedź nie pasuje do rodzaju zadania.');
}

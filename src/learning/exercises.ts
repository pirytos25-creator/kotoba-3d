import type { Curriculum } from '../data/curriculum.ts';
import type { Lexicon } from '../lexicon/lexicon.ts';
import type { SentenceEngine } from '../semantics/contract.ts';
import {
  MECHANICS,
  SUPPORT_LEVELS,
  type Answer,
  type Exercise,
  type Mechanic,
  type Memory,
  type SceneFacts,
  type Scope,
  type SupportLevel,
  type WorldGoal,
} from './contract.ts';
import { buildCorpus } from './corpus.ts';
import {
  actionExecution,
  actionIdentification,
  clock,
  listeningToReality,
  multiStep,
  objectIdentification,
  objectNaming,
  propertyTransformation,
  quantityRecognition,
  reverseAction,
  sentenceExecution,
  spatialDescription,
  spatialReconstruction,
} from './builders-scene.ts';
import { contextVariation, particleSelection, sentenceAssembly, sourceSentence } from './builders-sentence.ts';
import {
  adaptiveContrast,
  audioIdentification,
  conjugation,
  homonym,
  openRecall,
  reverseTranslation,
  semanticAssociation,
} from './builders-word.ts';
import { calendar, environmentDescription, quantityManifestation } from './builders-time.ts';
import { outsideVolumes, prepare, type Base, type Builder, type World } from './exercise-kit.ts';
import { judge } from './grading.ts';
import { hashSeed, mulberry32, shuffle } from './random.ts';

/**
 * Generator ćwiczeń. Zadanie powstaje z ziarna, zakresu, pamięci gracza i faktów o scenie;
 * to samo wejście daje zawsze to samo zadanie. Zanim zadanie opuści generator, przechodzi
 * kontrolę: da się je rozwiązać odpowiedzią wzorcową, ma dokładnie jedną poprawną opcję
 * i nie zawiera ocenianego słowa spoza zakresu. Gdy uczciwego zadania nie da się ułożyć,
 * wynikiem jest null, nigdy zadanie „prawie dobre”.
 */

const BUILDERS: Partial<Record<Mechanic, Builder>> = {
  'object-identification': objectIdentification,
  'object-naming': objectNaming,
  'action-identification': actionIdentification,
  'action-execution': actionExecution,
  'reverse-action': reverseAction,
  'property-transformation': propertyTransformation,
  'spatial-reconstruction': spatialReconstruction,
  'spatial-description': spatialDescription,
  'quantity-manifestation': quantityManifestation,
  'quantity-recognition': quantityRecognition,
  clock,
  calendar,
  'sentence-assembly': sentenceAssembly,
  'sentence-execution': sentenceExecution,
  'particle-selection': particleSelection,
  conjugation,
  'listening-to-reality': listeningToReality,
  'audio-identification': audioIdentification,
  'semantic-association': semanticAssociation,
  homonym,
  'multi-step': multiStep,
  'open-recall': openRecall,
  'reverse-translation': reverseTranslation,
  'environment-description': environmentDescription,
  'source-sentence': sourceSentence,
  'context-variation': contextVariation,
  'adaptive-contrast': adaptiveContrast,
};

/** Rodziny mechanik, które generator potrafi ułożyć. Pozostałe są w kontrakcie, ale `available` zwraca dla nich false. */
export const IMPLEMENTED: readonly Mechanic[] = MECHANICS.filter((m) => BUILDERS[m] !== undefined);

/**
 * Najniższy poziom wsparcia, przy którym mechanika jest losowana sama z siebie. Zadania bez listy
 * opcji nie pojawiają się na poziomach, na których gracz prosił o wsparcie. Prośba o konkretną
 * mechanikę omija tę tabelę: wtedy decyduje wywołujący.
 */
const FROM_LEVEL: Partial<Record<Mechanic, SupportLevel>> = {
  'open-recall': 'recall',
  'reverse-action': 'recall',
  'context-variation': 'recall',
  'spatial-description': 'recall',
  'multi-step': 'recall',
  'sentence-execution': 'production',
};

const levelIndex = (level: SupportLevel): number => SUPPORT_LEVELS.indexOf(level);

export interface FactoryOptions {
  lexicon: Lexicon;
  curriculum: Pick<Curriculum, 'sentences'>;
  /** Silnik zdań. Bez niego mechaniki zdaniowe opierają się na zdaniach autora. */
  engine?: SentenceEngine | null;
  /** Dodatkowe hasła wyłączone z oceniania. Nie są celem ani błędną odpowiedzią. */
  exclude?: readonly string[];
  /**
   * Hasła z propozycją poprawki pisowni czekającą na decyzję autora (`Sense.correction`) są
   * domyślnie pomijane: nie są celem ani błędną odpowiedzią, a w zdaniach autora stoją jako słowa
   * pomocnicze z tłumaczeniem. `true` włącza je z powrotem; ocenianie uznaje wtedy oba zapisy.
   */
  includeCorrected?: boolean;
}

/** Sytuacja, w której powstaje zadanie. */
export interface Situation {
  scope: Scope;
  memory: Memory;
  facts: SceneFacts;
  now: Date;
  /** Czy urządzenie ma japoński głos. Bez niego zadania słuchowe nie powstają. Domyślnie false. */
  speech?: boolean;
  /** Żywa scena dla silnika zdań. Bez niej silnik nie jest pytany o podpowiedzi. */
  world?: World | null;
}

export interface GenerateInput extends Situation {
  mechanic?: Mechanic;
  /** Hasło, które ma być celem zadania. Musi należeć do zakresu (filtr stanu nauki go nie dotyczy). */
  target?: string;
  level: SupportLevel;
  seed: string | number;
}

export interface ExerciseFactory {
  /** Które mechaniki dadzą teraz zadanie. Dla rodzin niezaimplementowanych zawsze false. */
  available(
    scope: Scope,
    memory: Memory,
    facts: SceneFacts,
    now: Date,
    extras?: Pick<Situation, 'speech' | 'world'> & { level?: SupportLevel },
  ): Record<Mechanic, boolean>;
  generate(input: GenerateInput): Exercise | null;
}

function goalEntities(goal: WorldGoal): readonly string[] {
  switch (goal.type) {
    case 'select':
    case 'state':
      return goal.entities;
    case 'action':
      return goal.objects;
    case 'place':
      return [goal.entity, goal.host];
    case 'count':
    case 'clock':
    case 'calendar':
      return [];
  }
}

/** Odpowiedź wzorcowa: ta, którą zadanie samo uznaje za poprawną. Służy kontroli i przyciskowi „pokaż odpowiedź”. */
export function modelAnswer(exercise: Exercise): Answer {
  switch (exercise.kind) {
    case 'choice':
      return { kind: 'choice', option: exercise.correct[0] ?? '' };
    case 'type':
      return { kind: 'type', text: exercise.model };
    case 'assemble':
      return { kind: 'assemble', tokens: exercise.solutions[0] ?? [] };
    case 'world':
      return { kind: 'world', satisfied: true, touched: goalEntities(exercise.goal).slice(0, 1) };
  }
}

const sorted = (items: readonly string[]): string => [...items].sort().join('\u0001');

/** Powody, dla których zadanie nie może opuścić generatora. Pusta lista: zadanie jest uczciwe. */
export function defects(exercise: Exercise, lexicon: Lexicon, scope: Scope): string[] {
  const out: string[] = [];
  if (exercise.targets.length === 0) out.push('brak ocenianego hasła');
  for (const id of exercise.targets) {
    const sense = lexicon.get(id);
    if (!sense) out.push(`nieznane hasło ${id}`);
    else if (!scope.volumes.includes(sense.volume)) out.push(`hasło spoza tomów zakresu: ${id}`);
  }
  if (exercise.instruction.includes('!')) out.push('wykrzyknik w poleceniu');
  if (exercise.kind === 'choice') {
    const { options, correct } = exercise;
    if (options.length < 2) out.push('mniej niż dwie opcje');
    if (correct.length !== 1 || !options.some((o) => o.id === correct[0]))
      out.push('liczba poprawnych opcji inna niż jedna');
    if (new Set(options.map((o) => o.id)).size !== options.length) out.push('powtórzony identyfikator opcji');
    if (new Set(options.map((o) => o.label.trim().toLowerCase())).size !== options.length)
      out.push('dwie opcje o tej samej treści');
    for (const o of options)
      if (outsideVolumes(lexicon, scope, o.sense)) out.push(`opcja spoza tomów zakresu: ${o.sense}`);
  }
  if (exercise.kind === 'type' && (exercise.accepted.length === 0 || exercise.model.trim() === ''))
    out.push('brak wzorca odpowiedzi');
  if (exercise.kind === 'assemble') {
    const { tokens, solutions } = exercise;
    if (solutions.length === 0) out.push('brak rozwiązania');
    if (solutions.some((s) => sorted(s) !== sorted(tokens))) out.push('rozwiązanie nie składa się z podanych klocków');
    if (solutions.some((s) => s.join(' ') === tokens.join(' '))) out.push('klocki są już ułożone');
  }
  if (exercise.kind === 'world' && exercise.steps?.length === 0) out.push('pusta lista kroków');
  if (out.length === 0 && !judge(exercise, modelAnswer(exercise), lexicon, { volumes: scope.volumes }).correct)
    out.push('odpowiedź wzorcowa nie przechodzi oceny');
  return out;
}

export function createExerciseFactory(options: FactoryOptions): ExerciseFactory {
  const { lexicon } = options;
  const corpus = buildCorpus(lexicon, options.curriculum);
  const engine = options.engine ?? null;
  const exclude = new Set([
    ...(options.exclude ?? []),
    ...(options.includeCorrected ? [] : lexicon.senses.filter((s) => s.correction !== null).map((s) => s.id)),
  ]);

  // Ostatnio przygotowana sytuacja: plan sesji pyta o wiele zadań dla tych samych danych.
  let last: { key: readonly unknown[]; base: Base } | null = null;
  const baseFor = (s: Situation): Base => {
    const key = [
      s.scope,
      s.memory,
      s.facts,
      s.now.getTime(),
      s.speech ?? false,
      s.world?.sim ?? null,
      s.world?.context ?? null,
    ];
    if (last && last.key.every((part, at) => part === key[at])) return last.base;
    const base = prepare({
      lexicon,
      corpus,
      engine,
      exclude,
      scope: s.scope,
      memory: s.memory,
      facts: s.facts,
      now: s.now,
      speech: s.speech ?? false,
      world: s.world ?? null,
    });
    last = { key, base };
    return base;
  };

  function build(
    base: Base,
    mechanic: Mechanic,
    input: Pick<GenerateInput, 'level' | 'seed' | 'target'>,
  ): Exercise | null {
    const builder = BUILDERS[mechanic];
    if (!builder) return null;
    const wanted = input.target === undefined ? null : (base.rep(input.target) ?? null);
    if (input.target !== undefined && !wanted) return null;
    // Kilka prób z ziaren pochodnych: budowniczy bierze czasem tylko pierwszego kandydata.
    for (let attempt = 0; attempt < 3; attempt++) {
      const seed = attempt === 0 ? String(input.seed) : `${input.seed}#${attempt}`;
      const exercise = builder({
        ...base,
        level: input.level,
        seed,
        rng: mulberry32(hashSeed(seed, mechanic, input.level)),
        wanted,
      });
      if (exercise && defects(exercise, lexicon, base.scope).length === 0) return exercise;
    }
    return null;
  }

  return {
    generate(input) {
      const base = baseFor(input);
      if (input.mechanic) return build(base, input.mechanic, input);
      const fits = IMPLEMENTED.filter((m) => levelIndex(FROM_LEVEL[m] ?? 'assisted') <= levelIndex(input.level));
      const rng = mulberry32(hashSeed(String(input.seed), 'mechanic', input.level));
      for (const mechanic of shuffle(rng, fits)) {
        const exercise = build(base, mechanic, input);
        if (exercise) return exercise;
      }
      return null;
    },

    available(scope, memory, facts, now, extras = {}) {
      const base = baseFor({ scope, memory, facts, now, ...extras });
      const levels: readonly SupportLevel[] = extras.level ? [extras.level] : ['recognition', 'recall'];
      const works = (mechanic: Mechanic): boolean =>
        levels.some((level) => ['a', 'b', 'c'].some((seed) => build(base, mechanic, { level, seed }) !== null));
      return Object.fromEntries(MECHANICS.map((m) => [m, BUILDERS[m] !== undefined && works(m)])) as Record<
        Mechanic,
        boolean
      >;
    },
  };
}

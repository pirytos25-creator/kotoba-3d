import { create } from 'zustand';
import { direct } from '../../content/base/director.ts';
import {
  type Answer,
  type Exercise,
  type Mechanic,
  type Memory,
  type Scope,
  type SupportLevel,
  type Verdict,
  type WorldGoal,
} from '../../learning/contract.ts';
import { absorb, initialEvidenceState, type EvidenceState } from '../../learning/evidence.ts';
import { createExerciseFactory, type ExerciseFactory } from '../../learning/exercises.ts';
import { BASE_SKY_WORDS } from '../../content/base/sky.ts';
import { sceneFacts } from '../../learning/facts.ts';
import { judge } from '../../learning/grading.ts';
import { manualRate, recordExercise } from '../../learning/memory.ts';
import { createReviewScheduler, type Grade, type ReviewScheduler } from '../../learning/scheduler.ts';
import {
  advance,
  currentStep,
  exerciseFor,
  planSession,
  startSession,
  type SessionLength,
  type SessionState,
  type SessionStep,
} from '../../learning/session.ts';
import type { Lexicon } from '../../lexicon/lexicon.ts';
import type { KotobaEvent } from '../../sim/events.ts';
import { hasJapaneseVoice, speakJapanese } from '../../speech/speech.ts';
import { parseSave, readSave, SAVE_VERSION, serializeSave, writeSave, type Save } from '../../storage/save.ts';
import { baselineOf, checkGoal, needsDeclaration, type Baseline, type Deed } from './goals.ts';
import { useApp } from './store.ts';

/**
 * Nauka spięta ze światem: pamięć słów, lekcje i zapis gry. Sam silnik nauki (`src/learning`)
 * jest czysty; tutaj dostaje zdarzenia świata, stan sceny i decyzje gracza.
 */

export type Stage = 'closed' | 'setup' | 'intro' | 'asking' | 'answered' | 'summary';

export interface LearningState {
  ready: boolean;
  memory: Memory;
  /** Czy urządzenie ma japoński głos. Bez niego zadania słuchowe nie powstają. */
  speech: boolean;
  minutes: SessionLength;
  level: SupportLevel;
  /** Wybrane działy („tom:dział”); pusta lista = wszystkie z aktywnych tomów. */
  sections: string[];
  status: Scope['status'];

  stage: Stage;
  session: SessionState | null;
  /** Plan bieżącej lekcji: ile kroków i ile nowych słów. */
  planned: { steps: number; newWords: number; minutes: number } | null;
  step: SessionStep | null;
  exercise: Exercise | null;
  /** Ile podpowiedzi gracz odsłonił w bieżącym zadaniu. */
  hints: number;
  verdict: Verdict | null;
  /** Ile kroków zadania wieloetapowego jest już za graczem. */
  progress: number;
  /** Kroki pominięte przez gracza i kroki, dla których nie dało się teraz ułożyć zadania. */
  skipped: number;
  unavailable: number;
  /** Krótka wiadomość dla gracza: o zapisie, o pustym zakresie. */
  note: string | null;
  observatory: boolean;
  savedAt: string | null;
  /** Dlaczego gra nie może się teraz zapisywać; null, gdy zapis działa. */
  saveProblem: string | null;

  init(): Promise<void>;
  open(): void;
  close(): void;
  configure(patch: Partial<Pick<LearningState, 'minutes' | 'level' | 'sections' | 'status'>>): void;
  start(): void;
  /** Jedno zadanie na wskazane słowo, poza planem lekcji. Bez podanej mechaniki wybiera pierwszą, którą da się ułożyć. */
  practice(sense: string, mechanic?: Mechanic): void;
  /** Po przedstawieniu nowego słowa: przejście do pytania. */
  ask(): void;
  answer(answer: Answer): void;
  /** Gracz zgłasza, że skończył zadanie w świecie (zegar) albo że nie wie. */
  declare(known: boolean): void;
  hint(): void;
  skip(): void;
  next(): void;
  rate(sense: string, grade: Grade): void;
  scope(): Scope;
  openObservatory(): void;
  closeObservatory(): void;
  save(): void;
  exportText(): string;
  importText(text: string): Promise<string[]>;
  resetWorld(): void;
  resetLearning(): void;
}

let started = false;
let scheduler: ReviewScheduler | null = null;
let evidence: EvidenceState = initialEvidenceState();
let factoryFor: { lexicon: Lexicon; engine: unknown; factory: ExerciseFactory } | null = null;
let baseline: Baseline = { anchors: {} };
/** Czynności zaczęte przed zadaniem nie są odpowiedzią na nie. */
let processFloor = 0;
let lessons = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Od kiedy zapis czeka na swoją kolej. */
let savePending = 0;

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

function factory(): ExerciseFactory | null {
  const { lexicon, curriculum, engine } = useApp.getState();
  if (!lexicon || !curriculum) return null;
  if (factoryFor?.lexicon !== lexicon || factoryFor.engine !== engine)
    factoryFor = { lexicon, engine, factory: createExerciseFactory({ lexicon, curriculum, engine }) };
  return factoryFor.factory;
}

/** Kolejność prób przy ćwiczeniu jednego słowa: najpierw to, co dzieje się w świecie. */
const PRACTICE_ORDER: readonly Mechanic[] = [
  'object-identification',
  'action-execution',
  'property-transformation',
  'spatial-reconstruction',
  'action-identification',
  'object-naming',
  'reverse-action',
  'spatial-description',
  'quantity-manifestation',
  'quantity-recognition',
  'environment-description',
  'clock',
  'calendar',
  'sentence-assembly',
  'particle-selection',
  'source-sentence',
  'homonym',
  'semantic-association',
  'reverse-translation',
  'open-recall',
  'conjugation',
];

const goalsOf = (exercise: Exercise): readonly WorldGoal[] =>
  exercise.kind === 'world' ? (exercise.steps ?? [exercise.goal]) : [];

/** Jak bardzo gracz sobie pomógł: 0 = wcale, 1 = lekka podpowiedź, 2 = odsłonięta odpowiedź. */
function hintLevel(exercise: Exercise, level: SupportLevel, shown: number): 0 | 1 | 2 {
  if (shown === 0) return 0;
  // Ostatnia podpowiedź odsłania odpowiedź; tylko poziom „transfer” ma samą lekką.
  return level !== 'transfer' && shown >= exercise.hints.length ? 2 : 1;
}

export const useLearning = create<LearningState>((set, get) => {
  const situation = () => {
    const app = useApp.getState();
    const { sim, lexicon } = app;
    if (!sim || !lexicon) return null;
    const scope = get().scope();
    return {
      scope,
      memory: get().memory,
      facts: sceneFacts(sim, { lexicon, scope, place: app.place, actor: app.actor, sky: BASE_SKY_WORDS }),
      now: new Date(),
      speech: get().speech,
      world: { sim, context: app.context() },
    };
  };

  /** Ustawia świat pod zadanie: wycisza nazwy, pokazuje rzecz albo odgrywa czynność, czyta na głos. */
  const present = (exercise: Exercise) => {
    const app = useApp.getState();
    const { sim, lexicon } = app;
    if (!sim || !lexicon) return;
    app.select(null);
    // Ostatnie zdanie albo podpis czynności mógłby zawierać odpowiedź na to pytanie.
    app.clearLine();
    app.setExam(exercise.mechanic === 'sentence-execution' ? 'sentence' : 'on');
    const focus = exercise.focus?.[0] ?? null;
    const shown = exercise.prompt.showSense ? lexicon.get(exercise.prompt.showSense) : undefined;
    if (shown && (shown.pos === 'verb' || sim.actionsForVerb(shown.id).length > 0)) {
      // Czynność trzeba zobaczyć: postać wykonuje ją teraz na wskazanej rzeczy.
      for (const spec of sim.actionsForVerb(shown.id)) {
        const result = sim.request({
          action: spec.key,
          actor: app.actor,
          verb: shown.id,
          ...(focus && { object: focus }),
        });
        if (result.ok) break;
      }
      app.lookAt(focus ? { kind: 'entity', id: focus } : { kind: 'entity', id: app.actor });
    } else if (focus && sim.entity(focus)) {
      app.mark(focus);
      app.lookAt({ kind: 'entity', id: focus });
    }
    if (exercise.speak) void speakJapanese(exercise.speak);
    baseline = baselineOf(goalsOf(exercise), sim);
    processFloor = sim.world.seq;
    app.bus.emit({
      type: 'ExerciseStarted',
      exercise: exercise.id,
      mechanic: exercise.mechanic,
      senses: [...exercise.targets],
    });
  };

  const leaveExercise = () => {
    const app = useApp.getState();
    app.setExam('off');
    app.mark(null);
  };

  /** Bierze kolejny krok lekcji. Krok, dla którego teraz nie da się ułożyć zadania, jest pomijany bez oceny. */
  const proceed = (session: SessionState) => {
    const make = factory();
    let state = session;
    let unavailable = get().unavailable;
    for (;;) {
      const step = currentStep(state);
      if (!step || !make) {
        leaveExercise();
        return set({ session: state, step: null, exercise: null, verdict: null, stage: 'summary', unavailable });
      }
      const now = situation();
      const exercise = now ? exerciseFor(step, make, now) : null;
      if (!exercise) {
        state = { ...state, position: state.position + 1 };
        unavailable += 1;
        continue;
      }
      set({ session: state, step, exercise, verdict: null, hints: 0, progress: 0, unavailable });
      if (step.introduce) {
        leaveExercise();
        const app = useApp.getState();
        app.bus.emit({ type: 'VocabularyDiscovered', sense: step.sense, context: app.place });
        const spot = app.manifest
          .get(app.lexicon?.get(step.sense)?.canonicalId ?? '')
          ?.find((m) => m.kind === 'thing' && m.spot.place === app.place);
        const shown = spot?.kind === 'thing' ? spot.spot.entity : null;
        const room = app.sim?.roomsNamed(step.sense)[0];
        if (shown) {
          app.mark(shown);
          app.lookAt({ kind: 'entity', id: shown });
        } else if (room) app.lookAt({ kind: 'room', id: room.id });
        return set({ stage: 'intro' });
      }
      present(exercise);
      return set({ stage: 'asking' });
    }
  };

  /** Zdarzenie świata jako odpowiedź na zadanie wykonywane w świecie. */
  const watch = (event: KotobaEvent) => {
    const { stage, exercise, progress } = get();
    const sim = useApp.getState().sim;
    if (stage !== 'asking' || exercise?.kind !== 'world' || !sim) return;
    if (exercise.mechanic === 'sentence-execution' && event.type === 'SentenceParsed') {
      // Zdanie, którego świat nie wykonał, jest odpowiedzią błędną; „już tak jest” niczego nie rozstrzyga.
      if (event.outcome && event.outcome !== 'executed' && event.outcome !== 'already')
        get().answer({ kind: 'world', satisfied: false, touched: [] });
      return;
    }
    const deed: Deed | null =
      event.type === 'ObjectSelected'
        ? { type: 'selected', entity: event.entity }
        : event.type === 'ActionCompleted' && event.process > processFloor
          ? { type: 'acted', request: event.request }
          : event.type === 'ObjectMoved' && event.byUser
            ? { type: 'moved', entity: event.entity }
            : null;
    if (!deed) return;
    const goals = goalsOf(exercise);
    const goal = goals[progress];
    if (!goal) return;
    const check = checkGoal(goal, deed, sim, baseline);
    if (check === 'open') return;
    const touched = deed.type === 'selected' ? [deed.entity] : deed.type === 'acted' ? [deed.request.object ?? ''] : [];
    if (check === 'met' && progress + 1 < goals.length) return set({ progress: progress + 1 });
    get().answer({ kind: 'world', satisfied: check === 'met', touched: touched.filter(Boolean) });
  };

  const scheduleSave = () => {
    // Gdy czas świata płynie, zmiany przychodzą bez przerwy: zapis nie może czekać na ciszę w nieskończoność.
    if (saveTimer && Date.now() - savePending > 8000) return;
    if (saveTimer) clearTimeout(saveTimer);
    else savePending = Date.now();
    saveTimer = setTimeout(() => {
      saveTimer = null;
      get().save();
    }, 1500);
  };

  const currentSave = (): Save => {
    const app = useApp.getState();
    const { minutes, level, sections, status, memory } = get();
    return {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      volumes: [...app.volumes],
      place: app.place,
      settings: {
        motion: app.motion,
        names: app.names,
        quality: app.quality,
        render: app.custom,
        minutes,
        level,
        sections,
        status,
      },
      worlds: Object.fromEntries(Object.entries(app.places).map(([id, place]) => [id, place.sim.snapshot()])),
      memory,
    };
  };

  /** Wczytuje zapis do działającej gry. Zwraca uwagi dla gracza (co się nie wczytało). */
  const adopt = async (save: Save, keepPlace: boolean): Promise<void> => {
    const app = useApp.getState();
    if (save.volumes.includes(2) !== (app.expansion === 'on')) await app.setExpansion(save.volumes.includes(2));
    const now = useApp.getState();
    for (const [id, place] of Object.entries(now.places)) {
      const world = save.worlds[id];
      if (world) place.sim.restore(world);
      direct(place.sim);
    }
    const { settings } = save;
    if (settings.motion) now.setMotion(settings.motion);
    if (settings.names !== undefined) now.setNames(settings.names);
    // Adres z wymuszoną jakością (testy, pomiary) ma pierwszeństwo przed zapisem.
    if (!new URLSearchParams(location.search).has('quality')) {
      if (settings.render) now.setCustom(settings.render);
      if (settings.quality) now.setQuality(settings.quality);
    }
    if (!keepPlace && save.place && save.place !== now.place && now.places[save.place]) now.travel(save.place);
    set({
      memory: save.memory,
      ...(settings.minutes !== undefined && { minutes: settings.minutes }),
      ...(settings.level && { level: settings.level }),
      ...(settings.sections && { sections: settings.sections }),
      ...(settings.status && { status: settings.status }),
      savedAt: save.savedAt,
    });
  };

  return {
    ready: false,
    memory: {},
    speech: false,
    minutes: 5,
    level: 'assisted',
    sections: [],
    status: 'all',
    stage: 'closed',
    session: null,
    planned: null,
    step: null,
    exercise: null,
    hints: 0,
    verdict: null,
    progress: 0,
    skipped: 0,
    unavailable: 0,
    note: null,
    observatory: false,
    savedAt: null,
    saveProblem: null,

    async init() {
      if (started) return;
      started = true;
      const app = useApp.getState();
      scheduler = await createReviewScheduler();
      set({ speech: await hasJapaneseVoice() });
      evidence = initialEvidenceState(app.place);

      const store = storage();
      if (!store) {
        const problem = 'Ta przeglądarka nie pozwala zapisywać: postęp zniknie po zamknięciu karty.';
        set({ note: problem, saveProblem: problem });
      } else {
        const loaded = readSave(store);
        if (loaded.kind !== 'empty' && loaded.save) {
          const fromLink = new URLSearchParams(window.location.search).has('place');
          await adopt(loaded.save, fromLink);
        }
        if (loaded.kind === 'damaged')
          set({
            note: loaded.save
              ? `Część zapisu była nieczytelna. Wczytałem resztę, a oryginał zachowałem w kopii. ${loaded.notes.join(' ')}`
              : `Zapisu nie dało się odczytać, więc zaczynamy od początku. Oryginał jest zachowany w kopii. ${loaded.notes.join(' ')}`,
          });
        else if (loaded.kind === 'ok' && loaded.migratedFrom !== null)
          set({ note: 'Zapis ze starszej wersji gry został przeniesiony do nowej.' });
      }
      // O losie zapisu gracz dowiaduje się od razu, a nie dopiero w lekcji.
      const fate = get().note;
      if (fate) useApp.getState().tell(fate, 'problem');

      useApp.getState().bus.onAny((event, at) => {
        const now = useApp.getState();
        // Po wyłączeniu rozszerzenia jego działy wypadają z wybranego zakresu: inaczej zakres lekcji byłby pusty.
        if (event.type === 'ExpansionActivated') {
          const kept = get().sections.filter((key) => event.volumes.includes(Number(key.split(':')[0])));
          if (kept.length !== get().sections.length) {
            set({ sections: kept });
            scheduleSave();
          }
        }
        // Odpowiedzi na zadania zapisuje `answer` (zna cały werdykt), więc tutaj nie liczą się drugi raz.
        if (scheduler && now.lexicon && event.type !== 'ExerciseAnswered') {
          const next = absorb(get().memory, evidence, event, at, scheduler, {
            lexicon: now.lexicon,
            volumes: now.volumes,
          });
          evidence = next.state;
          if (next.memory !== get().memory) set({ memory: next.memory });
        }
        watch(event);
        scheduleSave();
      });
      for (const place of Object.values(useApp.getState().places)) place.sim.subscribe(scheduleSave);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') get().save();
      });
      set({ ready: true });
    },

    scope() {
      const { sections, status } = get();
      return { volumes: [...useApp.getState().volumes], sections, topics: [], customSet: null, status };
    },

    open() {
      if (get().stage === 'closed') set({ stage: 'setup', note: null });
    },

    close() {
      const { stage, exercise } = get();
      if (stage === 'asking' && exercise)
        useApp.getState().bus.emit({
          type: 'ExerciseCompleted',
          exercise: exercise.id,
          mechanic: exercise.mechanic,
          skipped: true,
        });
      leaveExercise();
      set({ stage: 'closed', session: null, step: null, exercise: null, verdict: null, planned: null });
    },

    configure(patch) {
      set(patch);
      scheduleSave();
    },

    start() {
      const make = factory();
      const now = situation();
      const lexicon = useApp.getState().lexicon;
      if (!make || !now || !lexicon) return;
      const { minutes, level } = get();
      const plan = planSession({
        minutes,
        scope: now.scope,
        memory: now.memory,
        lexicon,
        facts: now.facts,
        now: now.now,
        seed: `${now.now.toISOString().slice(0, 10)}:${++lessons}:${Object.keys(now.memory).length}`,
        level,
        available: make.available(now.scope, now.memory, now.facts, now.now, {
          speech: now.speech,
          world: now.world,
          level,
        }),
        speech: now.speech,
      });
      if (plan.steps.length === 0)
        return set({ note: 'W tym zakresie nie ma teraz nic do ćwiczenia. Zmień zakres albo wróć później.' });
      set({
        planned: { steps: plan.steps.length, newWords: plan.newWords.length, minutes: plan.estimatedMinutes },
        skipped: 0,
        unavailable: 0,
        note: null,
      });
      proceed(startSession(plan));
    },

    practice(sense, mechanic) {
      if (get().stage === 'asking' || get().stage === 'intro') return;
      const step: SessionStep = {
        sense,
        reason: 'due',
        skill: 'recognition',
        level: get().level,
        mechanics: mechanic ? [mechanic] : PRACTICE_ORDER,
        seed: `practice:${++lessons}:${sense}`,
      };
      set({ planned: { steps: 1, newWords: 0, minutes: 0 }, skipped: 0, unavailable: 0, note: null });
      proceed({ steps: [step], position: 0, capacity: 1, retries: {}, results: [] });
    },

    ask() {
      const { stage, exercise } = get();
      if (stage !== 'intro' || !exercise) return;
      useApp.getState().mark(null);
      present(exercise);
      set({ stage: 'asking' });
    },

    answer(answer) {
      const { stage, exercise, session, step, hints } = get();
      const app = useApp.getState();
      if (stage !== 'asking' || !exercise || !session || !step || !app.lexicon || !scheduler) return;
      const verdict = judge(exercise, answer, app.lexicon, { volumes: app.volumes });
      const hint = hintLevel(exercise, step.level, hints);
      const memory = recordExercise(
        get().memory,
        exercise,
        verdict,
        { hint, context: app.place },
        new Date(),
        scheduler,
        app.lexicon,
      );
      // Najpierw stan, potem zdarzenia: słuchacz zdarzeń nie może potraktować ich jak kolejnej odpowiedzi.
      set({
        memory,
        verdict,
        stage: 'answered',
        // Odpowiedź po odsłonięciu rozwiązania wraca w tej samej lekcji tak jak błędna.
        session: advance(session, { correct: verdict.correct && hint < 2 }),
      });
      leaveExercise();
      for (const sense of exercise.targets)
        app.bus.emit({
          type: 'ExerciseAnswered',
          exercise: exercise.id,
          mechanic: exercise.mechanic,
          sense,
          correct: verdict.correct,
          hint,
          mistakenFor: verdict.mistakenFor,
          attempt: 1,
        });
      app.bus.emit({ type: 'ExerciseCompleted', exercise: exercise.id, mechanic: exercise.mechanic, skipped: false });
    },

    declare(known) {
      const { stage, exercise, progress } = get();
      const sim = useApp.getState().sim;
      if (stage !== 'asking' || exercise?.kind !== 'world' || !sim) return;
      const goal = goalsOf(exercise)[progress];
      const met =
        known && !!goal && needsDeclaration(goal) && checkGoal(goal, { type: 'declared' }, sim, baseline) === 'met';
      get().answer({ kind: 'world', satisfied: met, touched: [] });
    },

    hint() {
      const { stage, exercise, hints } = get();
      if (stage === 'asking' && exercise && hints < exercise.hints.length) set({ hints: hints + 1 });
    },

    skip() {
      const { stage, exercise, session } = get();
      if ((stage !== 'asking' && stage !== 'intro') || !exercise || !session) return;
      if (stage === 'asking')
        useApp.getState().bus.emit({
          type: 'ExerciseCompleted',
          exercise: exercise.id,
          mechanic: exercise.mechanic,
          skipped: true,
        });
      set({ skipped: get().skipped + 1 });
      // Pominięcie nie jest odpowiedzią: nie zostawia oceny i nie wraca jako błąd.
      proceed({ ...session, position: session.position + 1 });
    },

    next() {
      const { stage, session } = get();
      if (stage === 'answered' && session) proceed(session);
    },

    rate(sense, grade) {
      if (!scheduler) return;
      const key = useApp.getState().lexicon?.get(sense)?.canonicalId ?? sense;
      set({ memory: manualRate(get().memory, key, grade, new Date(), scheduler) });
      scheduleSave();
    },

    openObservatory() {
      set({ observatory: true });
    },
    closeObservatory() {
      set({ observatory: false });
    },

    save() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      const store = storage();
      if (!store || !get().ready) return;
      try {
        const save = currentSave();
        writeSave(store, save);
        set({ savedAt: save.savedAt, saveProblem: null });
        useApp.getState().bus.emit({ type: 'SceneSaved', scene: useApp.getState().place });
      } catch (error) {
        console.warn('Nie udało się zapisać gry', error);
        const problem =
          'Nie udało się zapisać gry w tej przeglądarce (brak miejsca albo zapis jest wyłączony). Zapisz ją do pliku w Obserwatorium.';
        // Gra próbuje zapisywać po każdej zmianie; o tej samej awarii mówi raz, a Archiwum pokazuje ją stale.
        if (!get().saveProblem) useApp.getState().tell(problem, 'problem');
        set({ saveProblem: problem });
      }
    },

    exportText() {
      return serializeSave(currentSave(), true);
    },

    async importText(text) {
      const parsed = parseSave(text, new Date());
      if (!parsed.save) return parsed.notes.length ? parsed.notes : ['Tego pliku nie da się wczytać.'];
      get().close();
      await adopt(parsed.save, false);
      get().save();
      return parsed.notes;
    },

    resetWorld() {
      const app = useApp.getState();
      for (const place of Object.values(app.places)) {
        place.sim.stopAll();
        place.sim.reset();
        direct(place.sim);
      }
      app.select(null);
      get().save();
    },

    resetLearning() {
      get().close();
      set({ memory: {} });
      get().save();
    },
  };
});

// Stan trzyma nasłuchy i działający świat, więc nie da się go podmienić w locie: po zmianie tego pliku
// w trakcie pracy nad grą strona wczytuje się od nowa.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

import { create } from 'zustand';
import { BASE_ACTIONS, BASE_SITUATIONAL } from '../../content/base/actions.ts';
import { SIGN_DEEDS } from '../../content/base/clock.ts';
import { attend, direct, doDeed } from '../../content/base/director.ts';
import { buildManifest, type Manifestation, type Spot } from '../../content/base/manifest.ts';
import { BASE_PLACES } from '../../content/base/places.ts';
import { BASE_PROPERTIES } from '../../content/base/properties.ts';
import { BASE_SKY_WORDS } from '../../content/base/sky.ts';
import type { ExtraNames } from '../../content/kit.ts';
import { loadCurriculum, type Curriculum } from '../../data/curriculum.ts';
import type { VolumeNumber } from '../../data/schema.ts';
import { annotationFileSchema, type AnnotationFile } from '../../lexicon/annotations.ts';
import { buildLexicon, type Lexicon, type Sense } from '../../lexicon/lexicon.ts';
import type { Context, Run, SentenceEngine, Token } from '../../semantics/contract.ts';
import { createEventBus, type EventBus } from '../../sim/events.ts';
import { speakJapanese } from '../../speech/speech.ts';
import { failureText } from '../../sim/messages.ts';
import { Simulation } from '../../sim/simulation.ts';
import type { ActionRequest, Entity, Vec3 } from '../../sim/types.ts';
import { buildModels } from '../models/index.ts';
import type { ModelDef } from '../models/types.ts';
import { clockText } from '../view/atmosphere.ts';
import { startSoundscape, type Soundscape } from '../sound/soundscape.ts';
import { hasWebGL, QUALITIES, renderOf, type CustomRender, type Quality, type Render } from './quality.ts';

/** Stan aplikacji: to, co łączy świat, język i obsługę. Stan nauki ma własny moduł. */

export type Tone = 'done' | 'info' | 'problem';

export interface Line {
  tone: Tone;
  /** Zdanie po japońsku (romaji), jeśli komunikat jest zdaniem. */
  romaji: string | null;
  polish: string;
  tokens: Token[];
  /** Hasła do odsłuchania. */
  speak: string | null;
  nonce: number;
}

export type Motion = 'full' | 'reduced';

/** Miejsce, w które gracz upuszcza niesioną rzecz. */
export interface Drop {
  ok: boolean;
  host: string | null;
  relation: 'on' | 'in' | null;
  pos: Vec3;
}

export interface AppState {
  phase: 'loading' | 'ready' | 'failed';
  error: string | null;
  volumes: VolumeNumber[];
  curriculum: Curriculum | null;
  lexicon: Lexicon | null;
  /** Miejsce, w którym jesteśmy. Każde miejsce ma własny świat, który pamięta swój stan. */
  place: string;
  places: Record<string, { sim: Simulation; models: Map<string, ModelDef> }>;
  /** Świat i modele bieżącego miejsca. */
  sim: Simulation | null;
  bus: EventBus;
  models: Map<string, ModelDef> | null;
  engine: SentenceEngine | null;
  /** Postać, która wykonuje polecenia bez podmiotu. */
  actor: string;
  selected: string | null;
  hovered: string | null;
  /** Rzecz wskazana przez lekcję: podświetlona, ale niezaznaczona. */
  marked: string | null;
  /**
   * Trwa pytanie lekcji: świat nie podpowiada nazw. „sentence” znaczy, że odpowiedzią jest zdanie,
   * więc lista czynności przy rzeczy też znika.
   */
  exam: 'off' | 'on' | 'sentence';
  /** Pokój, któremu przygląda się kamera; null = całe mieszkanie. */
  room: string | null;
  /** Rośnie przy każdym żądaniu ruchu kamery. */
  cameraNonce: number;
  cameraTarget: { kind: 'home' } | { kind: 'room'; id: string } | { kind: 'entity'; id: string };
  line: Line | null;
  names: boolean;
  motion: Motion;
  /** Jakość obrazu wybrana przez gracza i wynikające z niej przełączniki sceny. */
  quality: Quality;
  render: Render;
  custom: CustomRender;
  /** Czy przeglądarka narysuje scenę 3D. Bez tego zostaje tryb tekstowy. */
  webgl: boolean;
  /** Dźwięk świata. Zawsze zaczyna wyłączony; włącza go dopiero gracz. */
  sound: boolean;
  history: Array<{ request: ActionRequest; verb: string | null }>;
  /** Co świat pokazuje, pod identyfikatorem hasła (po sprowadzeniu powtórek do jednego). */
  manifest: Map<string, Manifestation[]>;
  /** Atlas słów: nocne niebo ze wszystkimi hasłami aktywnych tomów. */
  atlas: boolean;
  atlasWord: string | null;

  /** Rozszerzenie (Tom II): wyłączone, w trakcie wczytywania albo włączone. */
  expansion: 'off' | 'loading' | 'on';

  boot(): Promise<void>;
  /** Włącza albo wyłącza Tom II: słownik, atlas i silnik zdań przebudowują się, stan świata zostaje. */
  setExpansion(on: boolean): Promise<void>;
  /** Przenosi do innego miejsca świata; niebo idzie razem z nami. */
  travel(place: string): void;
  /** Przejście przez próg tego miejsca (drzwi domu): postać podchodzi, a świat zmienia się, gdy dojdzie. */
  passGate(entity: string): void;
  /** Przycisk na karcie znaku (dzień, miesiąc, liczba, wskazówka): zmienia zegar świata albo tacę. */
  useSign(entity: string, index: number): void;
  /** Przesuwa zegar świata o podaną liczbę minut. */
  shiftTime(minutes: number): void;
  /** Wskazówka obracana ręką; `turn` to ułamek obrotu od dwunastej. Cały obrót to jeden krok cofania. */
  turnHand(id: string, turn: number, first: boolean): void;
  /** Tempo czasu: ile minut świata mija w sekundzie; 0 zatrzymuje zegar. */
  setFlow(flow: number): void;
  /** Odkłada bieżącą chwilę do porównania albo ją zdejmuje. */
  markMoment(on: boolean): void;
  /** Przełącza świat między bieżącą a zapamiętaną chwilą. */
  swapMoments(): void;
  select(id: string | null): void;
  hover(id: string | null): void;
  mark(id: string | null): void;
  setExam(exam: AppState['exam']): void;
  lookAt(target: AppState['cameraTarget']): void;
  /** Czynność wybrana z koła: świat → język. */
  act(action: string, object: string | null, verb: string | null, target?: string): void;
  /** Rzecz przeniesiona ręką gracza. */
  drop(id: string, to: Drop | null): void;
  /** Zdanie wpisane przez gracza: język → świat. */
  say(text: string): Run | null;
  /** Komunikat po polsku nad polem zdania, bez zdania japońskiego. */
  tell(polish: string, tone?: Tone): void;
  /** Usuwa ostatnie zdanie z ekranu: w lekcji mogłoby podpowiadać odpowiedź. */
  clearLine(): void;
  /** Słowo pory dnia, pogody albo pory roku ustawia niebo. */
  setSky(sense: string): void;
  setNames(on: boolean): void;
  setMotion(motion: Motion): void;
  setQuality(quality: Quality): void;
  /** Zmiana jednego przełącznika obrazu: jakość staje się „własna”. */
  setCustom(patch: Partial<CustomRender>): void;
  setSound(on: boolean): void;
  undo(): void;
  context(): Context;
  openAtlas(word?: string | null): void;
  closeAtlas(): void;
  /** Przejście ze słownika do świata: miejsce, pokój albo konkretna rzecz. */
  portal(spot: Spot): void;
  /** Odtwarza słowo japońskim głosem; bez takiego głosu mówi o tym wprost. */
  hear(sense: Sense): Promise<void>;
}

const annotationFiles = import.meta.glob<{ default: unknown }>('../../../data/annotations/tom-*.json');

async function loadAnnotations(volumes: readonly VolumeNumber[]): Promise<AnnotationFile[]> {
  const files: AnnotationFile[] = [];
  for (const volume of volumes) {
    const load = annotationFiles[`../../../data/annotations/tom-${volume}.json`];
    if (load) files.push(annotationFileSchema.parse((await load()).default));
  }
  return files;
}

/** Dni tygodnia po polsku, od poniedziałku. */
export const WEEKDAYS = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] as const;

/** Wskazówki, które gracz może obracać. */
const HANDS: Readonly<Record<string, 'hour' | 'minute' | 'second'>> = {
  'hour-hand': 'hour',
  'minute-hand': 'minute',
  'second-hand': 'second',
};

let nonce = 0;

/** Dłuższy tekst nie jest zdaniem, które da się powiedzieć. */
export const MAX_SENTENCE = 400;

interface Language {
  curriculum: Curriculum;
  lexicon: Lexicon;
  manifest: Map<string, Manifestation[]>;
  engine: SentenceEngine | null;
  /** Nazwy z rozszerzenia dla rzeczy tła, osobno dla każdego miejsca. */
  extra: Readonly<Record<string, ExtraNames>>;
}

/** Wszystko, co zależy od aktywnych tomów. Tom II wczytuje się tylko wtedy, gdy jest na liście. */
async function loadLanguage(volumes: readonly VolumeNumber[]): Promise<Language> {
  const [curriculum, annotations, extra] = await Promise.all([
    loadCurriculum(volumes),
    loadAnnotations(volumes),
    volumes.includes(2) ? import('../../content/dlc/names.ts').then((m) => m.DLC_NAMES) : {},
  ]);
  const lexicon = buildLexicon(curriculum, annotations);
  const manifest = new Map<string, Manifestation[]>();
  for (const [id, list] of buildManifest(extra)) {
    const sense = lexicon.get(id);
    if (sense) manifest.set(sense.canonicalId, [...(manifest.get(sense.canonicalId) ?? []), ...list]);
  }
  let engine: SentenceEngine | null = null;
  const engines = import.meta.glob<{
    createSentenceEngine: (options: {
      lexicon: Lexicon;
      situational: typeof BASE_SITUATIONAL;
      properties: typeof BASE_PROPERTIES;
      sky: typeof BASE_SKY_WORDS;
    }) => SentenceEngine;
  }>('../../semantics/engine.ts');
  const loadEngine = engines['../../semantics/engine.ts'];
  if (loadEngine)
    engine = (await loadEngine()).createSentenceEngine({
      lexicon,
      situational: BASE_SITUATIONAL,
      properties: BASE_PROPERTIES,
      sky: BASE_SKY_WORDS,
    });
  return { curriculum, lexicon, manifest, engine, extra };
}
let started = false;
let soundscape: Soundscape | null = null;

const screenDpr = (): number => (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
const DEFAULT_CUSTOM: CustomRender = { dpr: 1, shadows: true, weather: true, msaa: true };

/** Jakość na start: tekstowa, gdy nie ma WebGL; adres może ją wymusić (?quality=text) dla testów. */
function startQuality(webgl: boolean): Quality {
  if (!webgl) return 'text';
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('quality');
  return QUALITIES.find((quality) => quality === asked) ?? 'auto';
}
const WEBGL = typeof document === 'undefined' ? false : hasWebGL();
const START_QUALITY = startQuality(WEBGL);

/** Adres może wskazać miejsce startu (?place=town): przydaje się testom i pomiarom. */
function startPlace(): string {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('place');
  return BASE_PLACES.find((place) => place.id === asked)?.id ?? BASE_PLACES[0]!.id;
}

export const useApp = create<AppState>((set, get) => ({
  phase: 'loading',
  error: null,
  volumes: [1],
  curriculum: null,
  lexicon: null,
  place: startPlace(),
  places: {},
  sim: null,
  bus: createEventBus(),
  models: null,
  engine: null,
  actor: 'resident',
  selected: null,
  hovered: null,
  marked: null,
  exam: 'off',
  room: null,
  cameraNonce: 0,
  cameraTarget: { kind: 'home' },
  line: null,
  names: false,
  motion:
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full',
  quality: START_QUALITY,
  render: renderOf(START_QUALITY, screenDpr(), DEFAULT_CUSTOM),
  custom: DEFAULT_CUSTOM,
  webgl: WEBGL,
  sound: false,
  history: [],
  manifest: new Map(),
  atlas: false,
  atlasWord: null,
  expansion: 'off',

  async boot() {
    // Start jest jednorazowy dla tego stanu; ponowne wywołanie (np. po odświeżeniu modułu) nic nie robi.
    if (started) return;
    started = true;
    try {
      const { volumes, bus } = get();
      const [language, built] = await Promise.all([
        loadLanguage(volumes),
        // Miejsce, którego modeli nie da się zbudować, jest niedostępne; reszta świata działa dalej.
        Promise.allSettled(BASE_PLACES.map((place) => buildModels(place.archetypes))),
      ]);
      const places: AppState['places'] = {};
      BASE_PLACES.forEach((place, index) => {
        const models = built[index]!;
        if (models.status === 'rejected') return console.warn(`Miejsce ${place.id} jest niedostępne:`, models.reason);
        places[place.id] = {
          sim: new Simulation({ scene: place.scene, archetypes: place.archetypes, actions: BASE_ACTIONS, bus }),
          models: models.value,
        };
      });
      for (const place of Object.values(places)) attend(place.sim);
      const start = places[get().place] ? get().place : Object.keys(places)[0];
      const here = start ? places[start] : undefined;
      if (!start || !here) throw new Error('Żadnego miejsca świata nie udało się zbudować.');
      bus.on('ActionCompleted', (event) =>
        set((s) => ({ history: [...s.history.slice(-199), { request: event.request, verb: event.verb }] })),
      );
      bus.on('ActionCompleted', ({ request }) => {
        // W trakcie pytania świat stoi w miejscu: przejście zabrałoby rzeczy, o które pyta lekcja.
        const { sim, exam, actor, places: all } = get();
        const gate = sim?.scene.gates?.find((g) => g.entity === request.target);
        if (!gate || exam !== 'off' || request.actor !== actor) return;
        // „Ie ni kaette” też prowadzi przez próg domu.
        if (request.action !== gate.action && !(gate.to === 'home' && request.action === 'return')) return;
        // Zdanie, które tu przyprowadziło, zostaje na ekranie, ale nie jest czytane drugi raz.
        const line = get().line;
        all[gate.to]?.sim.arrive('resident', gate.arrive);
        get().travel(gate.to);
        if (line) set({ line: { ...line, speak: null } });
        if (get().place === gate.to) get().lookAt({ kind: 'room', id: gate.arrive });
      });
      for (const [id, place] of Object.entries(places)) place.sim.setExtraNames(language.extra[id]);
      set({
        phase: 'ready',
        curriculum: language.curriculum,
        lexicon: language.lexicon,
        manifest: language.manifest,
        expansion: volumes.includes(2) ? 'on' : 'off',
        places,
        place: start,
        sim: here.sim,
        models: here.models,
        engine: language.engine,
      });
    } catch (error) {
      console.error(error);
      set({ phase: 'failed', error: error instanceof Error ? error.message : String(error) });
    }
  },

  async setExpansion(on) {
    const { expansion, places, bus } = get();
    if (expansion === 'loading' || (expansion === 'on') === on) return;
    set({ expansion: 'loading' });
    const volumes: VolumeNumber[] = on ? [1, 2] : [1];
    try {
      const language = await loadLanguage(volumes);
      for (const [id, place] of Object.entries(places)) place.sim.setExtraNames(language.extra[id]);
      set({
        volumes,
        curriculum: language.curriculum,
        lexicon: language.lexicon,
        manifest: language.manifest,
        engine: language.engine,
        expansion: on ? 'on' : 'off',
        // Słowo spoza aktywnych tomów nie może zostać zaznaczone w atlasie.
        atlasWord: null,
        line: {
          tone: 'info',
          romaji: null,
          polish: on
            ? 'Tom II jest włączony: słownik, atlas i zdania obejmują teraz oba tomy.'
            : 'Tom II jest wyłączony: świat zna tylko słowa Tomu I.',
          tokens: [],
          speak: null,
          nonce: ++nonce,
        },
      });
      bus.emit({ type: 'ExpansionActivated', volumes });
    } catch (error) {
      console.error(error);
      set({
        expansion,
        line: {
          tone: 'problem',
          romaji: null,
          polish: 'Nie udało się wczytać Tomu II. Świat działa dalej na Tomie I.',
          tokens: [],
          speak: null,
          nonce: ++nonce,
        },
      });
    }
  },

  travel(place) {
    const { places, sim, bus } = get();
    const next = places[place];
    if (!next || next.sim === sim) return;
    if (sim) {
      // Niebo i zegar są wspólne dla całego świata: także tempo, w jakim płynie czas.
      next.sim.setEnvironment({ ...sim.world.env });
    }
    direct(next.sim);
    set((s) => ({
      place,
      sim: next.sim,
      models: next.models,
      selected: null,
      hovered: null,
      marked: null,
      exam: 'off',
      room: null,
      actor: next.sim.entity('resident') ? 'resident' : s.actor,
      cameraTarget: { kind: 'home' },
      cameraNonce: s.cameraNonce + 1,
      line: null,
    }));
    bus.emit({ type: 'PlaceEntered', place });
  },

  passGate(entity) {
    const gate = get().sim?.scene.gates?.find((g) => g.entity === entity);
    if (gate) get().act(gate.action, null, null, gate.entity);
  },

  useSign(id, index) {
    const { sim, lexicon } = get();
    const entity = sim?.entity(id);
    const sign = entity && SIGN_DEEDS[entity.kind]?.[index];
    if (!sim || !lexicon || !entity || !sign) return;
    const changed = doDeed(sim, sign.deed);
    const sense = senseOf(sim, lexicon, entity);
    const env = sim.world.env;
    if (get().exam !== 'off') return;
    set({
      line: {
        tone: changed ? 'done' : 'info',
        romaji: sense?.base ?? null,
        polish: !changed
          ? 'Tak już jest.'
          : sign.deed.type === 'minutes'
            ? `Na zegarze świata jest teraz ${clockText(Math.floor(env.minute))}, ${WEEKDAYS[env.weekday]}.`
            : (sense?.polish ?? sim.archetype(entity).label ?? ''),
        tokens: [],
        speak: sense?.speechText ?? null,
        nonce: ++nonce,
      },
    });
  },

  shiftTime(minutes) {
    const { sim } = get();
    if (sim) doDeed(sim, { type: 'minutes', by: minutes });
  },

  turnHand(id, turn, first) {
    const { sim } = get();
    const hand = HANDS[sim?.entity(id)?.kind ?? ''];
    if (!sim || !hand) return;
    if (first) sim.checkpointSky();
    sim.turnHand(hand, turn);
  },

  setFlow(flow) {
    const { sim } = get();
    if (!sim || sim.world.env.flow === flow) return;
    sim.checkpointSky();
    sim.setEnvironment({ flow });
  },

  markMoment(on) {
    const { sim } = get();
    if (!sim) return;
    sim.checkpointSky();
    sim.markMoment(on);
  },

  swapMoments() {
    const { sim } = get();
    if (!sim?.world.env.mark) return;
    sim.checkpointSky();
    sim.swapMoments();
  },

  select(id) {
    const { sim, bus, selected } = get();
    if (id === selected) return;
    set({ selected: id });
    const entity = sim?.entity(id ?? undefined);
    if (sim && entity) {
      bus.emit({ type: 'ObjectSelected', entity: entity.id, senses: sim.nouns(entity) });
      // Poza pytaniem zaznaczenie pokazuje słowo: to kontakt z nim, jeszcze nie dowód pamięci.
      if (get().exam === 'off') bus.emit({ type: 'ObjectInspected', entity: entity.id, senses: sim.nouns(entity) });
      if (sim.has(entity, 'actor')) set({ actor: entity.id });
    }
  },

  hover(id) {
    if (id !== get().hovered) set({ hovered: id });
  },

  mark(id) {
    if (id !== get().marked) set({ marked: id });
  },

  setExam(exam) {
    if (exam !== get().exam) set({ exam });
    // Na czas pytania zegar stoi: inaczej odpowiedź zmieniałaby się w trakcie czytania.
    const { sim } = get();
    if (sim) sim.clockHeld = exam !== 'off';
  },

  lookAt(target) {
    set((s) => ({
      cameraTarget: target,
      cameraNonce: s.cameraNonce + 1,
      room: target.kind === 'room' ? target.id : target.kind === 'home' ? null : s.room,
    }));
  },

  act(action, object, verb, target) {
    const { sim, engine, actor, lexicon } = get();
    if (!sim || !lexicon) return;
    const goal = sim.entity(target);
    const request: ActionRequest = {
      action,
      actor,
      ...(object && { object }),
      ...(verb && { verb }),
      // Cel ruchu to miejsce, więc rzecz-próg idzie razem z pokojem, w którym stoi.
      ...(goal && { target: goal.id, room: goal.room }),
    };
    const described = engine?.describe(request, sim, 'request') ?? null;
    const result = sim.request(request);
    const spec = sim.spec(action);
    if (!result.ok) {
      set({
        line: {
          tone: 'problem',
          romaji: described?.romaji ?? null,
          polish: failureText(result.failure, sim, namer(sim, lexicon)),
          tokens: described?.tokens ?? [],
          speak: null,
          nonce: ++nonce,
        },
      });
      return;
    }
    const polish =
      result.outcome === 'already' ? 'Tak już jest.' : (described?.polish ?? `Polecenie: ${spec?.label ?? action}.`);
    set({
      line: {
        tone: result.outcome === 'already' ? 'info' : 'done',
        romaji: described?.romaji ?? null,
        polish,
        tokens: described?.tokens ?? [],
        speak: described?.romaji ?? null,
        nonce: ++nonce,
      },
    });
  },

  drop(id, to) {
    const { sim, lexicon, engine } = get();
    if (!sim || !lexicon) return;
    const name = namer(sim, lexicon);
    const say = (tone: Tone, polish: string, romaji: string | null = null, tokens: Token[] = []) =>
      set({ line: { tone, romaji, polish, tokens, speak: romaji, nonce: ++nonce } });
    if (!to || !to.ok) return say('problem', 'Tu nie da się tego położyć, więc rzecz wraca na miejsce.');
    const failure = sim.move(
      id,
      to.host ? (to.relation === 'in' ? { in: to.host } : { on: to.host, pos: to.pos }) : { pos: to.pos },
    );
    if (failure) return say('problem', failureText(failure, sim, name));
    const where = engine?.describeState(id, sim).find((d) => d.frame.type === 'existence') ?? null;
    if (where) return say('done', where.polish, where.romaji, where.tokens);
    say(
      'done',
      to.host
        ? `${name(id)} ${to.relation === 'in' ? 'jest teraz w środku:' : 'leży teraz na:'} ${name(to.host)}.`
        : `${name(id)} leży teraz na podłodze.`,
    );
  },

  say(text) {
    const { sim, engine } = get();
    const clean = text.trim();
    if (!sim || !clean) return null;
    if (clean.length > MAX_SENTENCE) {
      get().tell(`To za długie na jedno zdanie (najwyżej ${MAX_SENTENCE} znaków). Podziel je na krótsze.`, 'problem');
      return null;
    }
    if (!engine) {
      set({
        line: {
          tone: 'problem',
          romaji: clean,
          polish: 'Silnik zdań nie jest jeszcze wczytany.',
          tokens: [],
          speak: null,
          nonce: ++nonce,
        },
      });
      return null;
    }
    const run = engine.run(clean, sim, get().context(), { queue: true });
    const status = run.outcome.status;
    const tone: Tone =
      status === 'executed' || status === 'true' || status === 'answered'
        ? 'done'
        : status === 'language-error' || status === 'not-executable' || status === 'false'
          ? 'problem'
          : 'info';
    get().bus.emit({
      type: 'SentenceParsed',
      text: clean,
      understood: run.parse.status === 'ok',
      senses: run.graded,
      outcome: status,
    });
    if (status === 'executed')
      get().bus.emit({ type: 'SentenceExecuted', text: clean, senses: run.graded, assisted: false });
    set({
      line: {
        tone,
        romaji: run.parse.text,
        polish: run.feedback,
        tokens: run.parse.tokens,
        speak: status === 'answered' ? run.outcome.answer : null,
        nonce: ++nonce,
      },
    });
    return run;
  },

  tell(polish, tone = 'info') {
    set({ line: { tone, romaji: null, polish, tokens: [], speak: null, nonce: ++nonce } });
  },

  clearLine() {
    if (get().line) set({ line: null });
  },

  setSky(senseId) {
    const { sim, lexicon, bus } = get();
    const word = BASE_SKY_WORDS.find((w) => w.sense === senseId);
    const sense = lexicon?.get(senseId);
    if (!sim || !word || !sense) return;
    const change = word.holds(sim.world.env) ? word.off : word.patch;
    if (change && Object.keys(change).length) {
      sim.checkpointSky();
      sim.setEnvironment(change);
    }
    bus.emit({ type: 'VocabularyDiscovered', sense: sense.id, context: 'sky' });
    set({
      line: { tone: 'done', romaji: sense.base, polish: sense.polish, tokens: [], speak: sense.base, nonce: ++nonce },
    });
  },

  setNames(on) {
    set({ names: on });
    get().bus.emit({ type: 'WorldLayerChanged', layer: 'names', on });
  },

  setMotion(motion) {
    set({ motion });
  },

  setQuality(asked) {
    // Bez WebGL nie ma czego przełączać: zostaje tryb tekstowy.
    const quality = get().webgl ? asked : 'text';
    set({ quality, render: renderOf(quality, screenDpr(), get().custom) });
  },

  setCustom(patch) {
    if (!get().webgl) return;
    // Punktem wyjścia jest to, co gracz właśnie widzi, nie stare własne ustawienie.
    const { render, quality } = get();
    const base: CustomRender =
      quality === 'custom'
        ? get().custom
        : { dpr: render.dpr, shadows: render.shadows, weather: render.weather, msaa: render.msaa };
    const custom = { ...base, ...patch };
    set({ quality: 'custom', custom, render: renderOf('custom', screenDpr(), custom) });
  },

  setSound(on) {
    soundscape?.stop();
    soundscape = on ? startSoundscape(get().bus, () => get().sim) : null;
    set({ sound: soundscape !== null });
  },

  undo() {
    const { sim } = get();
    if (!sim?.undo()) return;
    // Cofnięte rzeczy mogą pamiętać inną porę: otoczenie wraca do tej, która jest na zegarze.
    direct(sim);
    set({
      line: {
        tone: 'info',
        romaji: null,
        polish: 'Cofnięto ostatnią zmianę.',
        tokens: [],
        speak: null,
        nonce: ++nonce,
      },
    });
  },

  context() {
    const { actor, selected, room, history } = get();
    return { actor, selected, focusRoom: room, history };
  },

  openAtlas(word) {
    set((s) => ({ atlas: true, atlasWord: word === undefined ? s.atlasWord : word }));
    get().bus.emit({ type: 'WorldLayerChanged', layer: 'atlas', on: true });
  },

  closeAtlas() {
    if (!get().atlas) return;
    set({ atlas: false });
    get().bus.emit({ type: 'WorldLayerChanged', layer: 'atlas', on: false });
  },

  portal(spot) {
    if (!get().places[spot.place]) return;
    get().travel(spot.place);
    get().closeAtlas();
    if (spot.entity) {
      get().select(spot.entity);
      get().lookAt({ kind: 'entity', id: spot.entity });
    } else get().lookAt(spot.room ? { kind: 'room', id: spot.room } : { kind: 'home' });
  },

  async hear(sense) {
    // Zapis do czytania uwzględnia przyjęte poprawki wymowy (teburu czytane jako teeburu).
    const status = await speakJapanese(sense.speechText);
    if (status === 'ready') get().bus.emit({ type: 'VocabularyHeard', sense: sense.id });
    else
      set({
        line: {
          tone: 'info',
          romaji: null,
          polish: 'Na tym urządzeniu nie ma japońskiego głosu, więc słowa nie da się odsłuchać.',
          tokens: [],
          speak: null,
          nonce: ++nonce,
        },
      });
  },
}));

/** Nazwa rzeczy do komunikatów: japońskie słowo z polskim znaczeniem albo polski opis tła. */
export function namer(sim: Simulation, lexicon: Lexicon): (id: string) => string {
  return (id) => {
    const entity = sim.entity(id);
    if (!entity) return 'ta rzecz';
    const sense = senseOf(sim, lexicon, entity);
    return sense ? `${sense.base} (${sense.polish.toLowerCase()})` : (sim.archetype(entity).label ?? 'ta rzecz');
  };
}

/** Pierwsze hasło aktywnych tomów, które nazywa rzecz. */
export function senseOf(sim: Simulation, lexicon: Lexicon, entity: Entity): Sense | null {
  for (const id of sim.nouns(entity)) {
    const sense = lexicon.get(id);
    if (sense) return sense;
  }
  return null;
}

// Stan trzyma nasłuchy i działający świat, więc nie da się go podmienić w locie: po zmianie tego pliku
// w trakcie pracy nad grą strona wczytuje się od nowa.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

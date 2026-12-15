import type { VolumeNumber } from '../data/schema.ts';
import type { SkyFact } from '../semantics/contract.ts';
import type { StateValue } from '../sim/types.ts';
import type { Card, Grade } from './scheduler.ts';

/**
 * Kontrakt silnika nauki: typy wspólne dla generatora ćwiczeń, oceniania, pamięci i aplikacji.
 * Wszystko tutaj jest czystymi danymi, bez Reacta i three.js.
 */

/** Rodzaj umiejętności. Rozpoznanie, przypomnienie i użycie to różne rzeczy i nie zalicza się jednej za drugą. */
export const SKILLS = ['recognition', 'recall', 'production', 'listening', 'context'] as const;
export type Skill = (typeof SKILLS)[number];

/** Poziom wsparcia wybierany przez gracza (konstytucja, art. 058). */
export const SUPPORT_LEVELS = ['assisted', 'recognition', 'recall', 'production', 'transfer', 'unassisted'] as const;
export type SupportLevel = (typeof SUPPORT_LEVELS)[number];

/** Rodziny mechanik (konstytucja, art. 063). Klucz jest stały: trafia do zapisu i statystyk. */
export const MECHANICS = [
  'object-identification', // 01 wskaż rzecz w świecie
  'object-naming', // 02 nazwij rzecz
  'action-identification', // 03 rozpoznaj czynność
  'action-execution', // 04 wykonaj polecenie w świecie
  'action-direction', // 05 wybierz postać, rzecz i czynność
  'reverse-action', // 06 zobacz czynność, opisz ją
  'property-transformation', // 07 zmień cechę rzeczy
  'property-recognition', // 08 nazwij cechę
  'contrast', // 09 porównaj dwie sceny
  'spatial-reconstruction', // 10 ustaw rzeczy według zdania
  'spatial-description', // 11 opisz ustawienie
  'quantity-manifestation', // 12 utwórz tyle rzeczy
  'quantity-recognition', // 13 policz
  'clock', // 14 ustaw godzinę
  'calendar', // 15 dzień, wczoraj–dziś–jutro
  'sentence-assembly', // 16 ułóż zdanie
  'sentence-execution', // 17 uruchom zdanie
  'particle-selection', // 18 wybierz partykułę
  'conjugation', // 19 dobierz formę czasownika
  'temporal-reconstruction', // 20 forma a przebieg zdarzenia
  'dialogue-response', // 21 odpowiedz postaci
  'listening-to-reality', // 22 zrób to, co słyszysz
  'audio-identification', // 23 rozpoznaj słowo ze słuchu
  'scene-memory', // 24 zapamiętaj scenę
  'missing-element', // 25 co się zmieniło
  'semantic-association', // 26 połącz słowa
  'homonym', // 27 które znaczenie
  'multi-step', // 28 kilka poleceń po kolei
  'scene-translation', // 29 przetłumacz zdanie o scenie
  'open-recall', // 30 przywołaj słowo bez listy
  'reverse-translation', // 31 romaji → polski
  'error-correction', // 32 znajdź błąd
  'shopping', // 33
  'transport', // 34
  'perspective', // 35 zmień osobę mówiącą
  'environment-description', // 36 opisz pogodę i miejsce
  'free-composition', // 37 własna scena i zdanie
  'source-sentence', // 38 odtwórz zdanie autora
  'context-variation', // 39 znane słowo w nowym miejscu
  'adaptive-contrast', // 40 para z własnych pomyłek
] as const;
export type Mechanic = (typeof MECHANICS)[number];

/** Zakres materiału: co wolno pokazywać i oceniać. Tom spoza `volumes` nie pojawia się nigdzie. */
export interface Scope {
  volumes: readonly VolumeNumber[];
  /** Działy w postaci „tom:dział”, np. „1:5”. Pusta lista = wszystkie. */
  sections: readonly string[];
  /** Podkategorie (pole topic haseł). Pusta lista = wszystkie. */
  topics: readonly string[];
  /** Własny zestaw: identyfikatory haseł. null = bez ograniczenia. */
  customSet: readonly string[] | null;
  /** Filtr stanu nauki. */
  status: 'all' | 'new' | 'seen' | 'due' | 'known' | 'troubled';
}

export interface AnswerRecord {
  at: string;
  mechanic: Mechanic;
  skill: Skill;
  correct: boolean;
  hint: 0 | 1 | 2;
  /** Miejsce lub scena, w której padła odpowiedź. */
  context: string;
  grade: Grade | null;
  /** Identyfikator zadania. Kolejna próba tego samego zadania nie daje drugiej oceny. */
  exercise?: string;
}

/** Stan nauki jednego znaczenia (konstytucja, art. 057). Klucz: Sense.canonicalId. */
export interface MemoryRecord {
  sense: string;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Wszystkie kontakty, także samo obejrzenie rzeczy lub odsłuchanie słowa. */
  contacts: number;
  heard: number;
  bySkill: Record<Skill, { right: number; wrong: number }>;
  /** Ostatnie odpowiedzi, najnowsza na końcu. Lista jest ograniczona. */
  history: AnswerRecord[];
  /** Miejsca, w których słowo wystąpiło. */
  contexts: string[];
  /** Z czym mylono: identyfikator znaczenia → ile razy. */
  confusions: Record<string, number>;
  /** Karta powtórek; null, dopóki nie było żadnego dowodu przypomnienia. */
  card: Card | null;
  /** Ręczna ocena gracza („znam”, „nie znam”), jeśli ją podał. */
  manual: { grade: Grade; at: string } | null;
  /**
   * Ile razy gracz sam przywołał japońską postać hasła: bez listy opcji i bez odsłoniętej
   * odpowiedzi. Dopóki jest zero, samo rozpoznawanie nie przesuwa karty dalej niż pierwszy stopień.
   */
  retrievals?: number;
}

export type Memory = Record<string, MemoryRecord>;

/** Co o scenie wie generator ćwiczeń. Buduje to aplikacja ze stanu symulacji. */
export interface SceneFacts {
  place: string;
  things: ReadonlyArray<{
    entity: string;
    /** Hasła nazywające rzecz; pierwsze jest główne. Tylko z aktywnego zakresu. */
    senses: readonly string[];
    visible: boolean;
    room: string;
    state: Readonly<Record<string, StateValue>>;
    traits: readonly string[];
    /** Na czym rzecz leży albo w czym jest. Brak pola: nie wiadomo; wtedy zadania o położeniu się nie tworzą. */
    anchor?: { relation: 'on' | 'in' | 'held'; host: string } | null;
  }>;
  /** Czynności możliwe teraz w scenie: czasownik i rzeczy, na których zadziała. */
  actions: ReadonlyArray<{
    verb: string;
    action: string;
    objects: readonly string[];
    /**
     * Klucz tego, co widać po wykonaniu. Dwie czynności o tym samym kluczu wyglądają tak samo
     * (motsu i tsukamu), więc nie są dla siebie błędnymi odpowiedziami. Brak pola: kluczem jest `action`.
     */
    effect?: string;
    /** Cecha rzeczy, którą czynność ustawia (otwórz: open = true), jeśli to jej cały skutek. */
    sets?: { key: string; value: StateValue };
    /**
     * Rzecz jest dopełnieniem bliższym czynności („X wo akeru”) i sama rzecz wystarcza, żeby ją
     * wykonać. Tylko takie czynności wolno ubrać we wzorzec „X wo …-te kudasai” bez silnika zdań;
     * przy „rozmawiać”, „dotknąć” czy „dać komuś” partykuła albo skład zdania są inne.
     */
    direct?: boolean;
  }>;
  actors: readonly string[];
  /** Taca do liczenia: ile rzeczy tego wzorca na niej leży i ile najwięcej się zmieści. */
  tally?: { host: string; kind: string; count: number; max: number };
  /** Niebo i zegar świata: słowa, które je opisują, i to, które są teraz prawdą. */
  sky?: {
    minute: number;
    month: number;
    words: ReadonlyArray<{ sense: string; group: SkyFact['group']; now: boolean }>;
  };
}

/** Warunek zaliczenia zadania wykonywanego w świecie. Sprawdza go aplikacja na stanie symulacji. */
export type WorldGoal =
  | { type: 'select'; entities: readonly string[] }
  | { type: 'state'; entities: readonly string[]; key: string; value: StateValue }
  | { type: 'action'; action: string; objects: readonly string[] }
  | { type: 'place'; entity: string; relation: 'on' | 'in' | 'under' | 'beside'; host: string }
  /** `host`: liczą się tylko rzeczy leżące na tej jednej. */
  | { type: 'count'; kind: string; count: number; host?: string }
  /** Dzień tygodnia świata: 0 = poniedziałek. */
  | { type: 'calendar'; weekday: number }
  | {
      type: 'clock';
      minute: number;
      tolerance: number;
      /** Drugi czas, który też zalicza zadanie: ta sama godzina po południu. */
      alsoMinute?: number;
    };

interface ExerciseBase {
  /** Powtarzalny: to samo ziarno daje ten sam identyfikator i tę samą treść. */
  id: string;
  mechanic: Mechanic;
  skill: Skill;
  /** Znaczenia oceniane. Każde ma hasło z aktywnego zakresu. */
  targets: readonly string[];
  /** Polecenie po polsku. */
  instruction: string;
  /** Słowa pomocnicze spoza ocenianego zakresu: pokazane z tłumaczeniem, nigdy nie oceniane. */
  support: ReadonlyArray<{ romaji: string; polish: string }>;
  /** Podpowiedzi od najlżejszej; ostatnia może odsłonić odpowiedź. */
  hints: readonly string[];
  /** Tekst dla japońskiego lektora (kana), jeśli zadanie jest słuchowe. */
  speak: string | null;
  /** Rzeczy sceny, których dotyczy bodziec: do pokazania kamerą albo podświetlenia. */
  focus?: readonly string[];
  /** Kontekst do zapisania w pamięci zamiast miejsca: identyfikator zdania autora. */
  context?: string;
}

export interface ChoiceExercise extends ExerciseBase {
  kind: 'choice';
  /** Bodziec: tekst romaji lub polski, albo hasło, którego postać świat ma pokazać. */
  prompt: { text: string | null; showSense: string | null };
  options: ReadonlyArray<{ id: string; label: string; sense: string | null }>;
  /** Identyfikatory poprawnych opcji (zwykle jedna). */
  correct: readonly string[];
}

export interface TypeExercise extends ExerciseBase {
  kind: 'type';
  prompt: { text: string | null; showSense: string | null };
  answerIn: 'romaji' | 'polish';
  /** Wszystkie uznawane odpowiedzi, już w postaci do porównania. */
  accepted: readonly string[];
  /** Odpowiedź wzorcowa pokazywana po zadaniu. */
  model: string;
}

export interface AssembleExercise extends ExerciseBase {
  kind: 'assemble';
  prompt: { text: string | null; showSense: string | null };
  /** Klocki do ułożenia, już przemieszane. */
  tokens: readonly string[];
  /** Każda poprawna kolejność klocków. */
  solutions: ReadonlyArray<readonly string[]>;
  model: string;
}

export interface WorldExercise extends ExerciseBase {
  kind: 'world';
  prompt: { text: string | null; showSense: string | null };
  goal: WorldGoal;
  /** Kilka celów do spełnienia po kolei. `goal` jest wtedy ostatnim z nich. */
  steps?: readonly WorldGoal[];
  /** Odpowiedź wzorcowa pokazywana po zadaniu. */
  model?: string;
  /** Rzecz sceny → jej główne hasło: pozwala nazwać pomyłkę, gdy gracz wskazał coś innego. */
  names?: Readonly<Record<string, string>>;
}

export type Exercise = ChoiceExercise | TypeExercise | AssembleExercise | WorldExercise;

export type Answer =
  | { kind: 'choice'; option: string }
  | { kind: 'type'; text: string }
  | { kind: 'assemble'; tokens: readonly string[] }
  | { kind: 'world'; satisfied: boolean; touched: readonly string[] };

export interface Verdict {
  correct: boolean;
  /**
   * exact: bez zastrzeżeń · cosmetic: drobna różnica zapisu, która nie zmienia słowa (uznana)
   * · other-valid: inna poprawna odpowiedź niż wzorcowa (uznana) · near: literówka zmieniająca
   * słowo (nieuznana, ale nazwana) · wrong: błąd.
   */
  quality: 'exact' | 'cosmetic' | 'other-valid' | 'near' | 'wrong';
  /** Znaczenie, z którym odpowiedź pomylono, jeśli da się je wskazać. */
  mistakenFor: string | null;
  /**
   * Przy `other-valid`: inne hasło, które gracz faktycznie podał (synonim). Dowód pamięci należy
   * się temu hasłu, a nie celowi zadania.
   */
  credited?: string;
  /** Wyjaśnienie po polsku: co się nie zgadza i dlaczego. */
  feedback: string;
  /** Poprawna odpowiedź do pokazania. */
  model: string;
}

/** Jedna para często mylonych znaczeń, policzona z prawdziwych odpowiedzi. */
export interface Confusion {
  a: string;
  b: string;
  count: number;
  /** Przypuszczalny powód, wyłącznie opisowy. */
  kind: 'sound' | 'spelling' | 'meaning' | 'verb' | 'adjective' | 'particle' | 'conjugation' | 'order' | 'context';
}

export const EMPTY_SCOPE: Scope = { volumes: [1], sections: [], topics: [], customSet: null, status: 'all' };

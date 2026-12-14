import type { StateValue, Trait } from './types.ts';

/**
 * Rejestr czynności. Czasownik nie jest przyciskiem z definicją: jest operacją na stanie świata.
 * Wpis jest deklaracją (dane), a sposób działania wybiera pole `does`. Jedna rodzina obsługuje
 * wiele czasowników, więc nowe słowo to zwykle nowy wpis, a nie nowy kod.
 */
export type Behaviour =
  /** Ustawia stan rzeczy: otwórz, zamknij, włącz, wyłącz. */
  | { type: 'set'; state: string; value: StateValue }
  /** Zjada (rzecz znika) albo wypija (naczynie zostaje puste). */
  | { type: 'consume'; mode: 'eat' | 'drink' }
  /** Zmienia pozycję ciała. */
  | { type: 'posture'; to: 'sit' | 'stand' | 'lie' | 'rise' }
  /** Przemieszcza postać. */
  | { type: 'travel'; mode: 'go' | 'come' | 'return' | 'enter' | 'exit' | 'wander' | 'halt' | 'hop' }
  /** Czynność, która trwa, dopóki postać nie zajmie się czymś innym. */
  | { type: 'activity'; needsOn?: boolean }
  /** Bierze rzecz do ręki albo tylko jej dotyka. */
  | { type: 'take'; mode: 'hold' | 'touch' }
  /** Odkłada trzymaną rzecz na blat albo do środka. */
  | { type: 'put' }
  /** Przekazuje rzecz między postaciami. */
  | { type: 'transfer'; mode: 'give' | 'receive' | 'show' }
  | { type: 'throw' }
  /** Dbanie o rzeczy i miejsce. */
  | { type: 'care'; mode: 'wash' | 'tidy' | 'break' | 'fix' | 'cook' }
  /** Wyraz emocji: zmienia nastrój postaci. */
  | { type: 'express'; mood: string }
  /** Szuka ukrytej rzeczy albo ją znajduje. */
  | { type: 'seek'; mode: 'search' | 'find' };

export interface ActionSpec {
  key: string;
  /** Hasła czasowników, które uruchamiają tę czynność. */
  verbs: readonly string[];
  /** Polski bezokolicznik do list i komunikatów: „otworzyć”. */
  label: string;
  does: Behaviour;
  /** Dopełnienie: rzecz, na której czynność działa. Wystarczy jedna z cech. */
  object?: { traits: readonly Trait[]; optional?: boolean };
  /** Cel: odbiorca (postać), rzecz docelowa albo miejsce. */
  target?: { kind: 'actor' | 'entity' | 'room'; traits?: readonly Trait[]; optional?: boolean };
  /** Do czego postać podchodzi przed wykonaniem. */
  approach: 'object' | 'target' | 'none';
  /** Klucz animacji postaci. */
  clip: string;
  /** Czas trwania samej czynności w sekundach (bez dojścia). */
  duration: number;
  /** Chwila, w której skutek staje się faktem, licząc od początku czynności. */
  effectAt: number;
  /** Po zakończeniu postać dalej to robi (czyta, śpi, ogląda). */
  continuous?: boolean;
  gait?: 'walk' | 'run';
  /** Skąd kamera pokazuje czynność. */
  camera: 'actor' | 'object' | 'wide';
  sound?: string;
}

/** Czasowniki bez obrazu w zwykłej scenie: pojęcia myśli i mowy pokazywane sytuacją, nie animacją rzeczy. */
export interface SituationalVerb {
  verb: string;
  /** Gdzie słowo ma swoją scenę. */
  shownIn: string;
}

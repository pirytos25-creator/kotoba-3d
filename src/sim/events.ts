import type { ActionRequest, Failure, StateValue, Vec3 } from './types.ts';

/**
 * Zdarzenia świata i nauki. Mechaniki edukacyjne słuchają tej szyny zamiast zaglądać do obrazu.
 * Samo zdarzenie nie jest postępem: o tym, co jest dowodem znajomości słowa, decyduje
 * src/learning/evidence.ts.
 */
export type KotobaEvent =
  | { type: 'ObjectSelected'; entity: string; senses: string[] }
  | { type: 'ObjectInspected'; entity: string; senses: string[] }
  | { type: 'ObjectMoved'; entity: string; from: Vec3; to: Vec3; byUser: boolean }
  | { type: 'ObjectStateChanged'; entity: string; key: string; from: StateValue; to: StateValue; byUser: boolean }
  | { type: 'ActionStarted'; process: number; request: ActionRequest; verb: string | null }
  | { type: 'ActionCompleted'; process: number; request: ActionRequest; verb: string | null }
  | { type: 'ActionFailed'; request: ActionRequest; failure: Failure }
  /** outcome: co świat zrobił ze zdaniem (status wykonania silnika zdań), jeśli zdanie do niego trafiło. */
  | { type: 'SentenceParsed'; text: string; understood: boolean; senses: string[]; outcome?: string }
  | { type: 'SentenceExecuted'; text: string; senses: string[]; assisted: boolean }
  | { type: 'ExerciseStarted'; exercise: string; mechanic: string; senses: string[] }
  | {
      type: 'ExerciseAnswered';
      exercise: string;
      mechanic: string;
      sense: string;
      correct: boolean;
      /** 0 = bez pomocy, 1 = z podpowiedzią, 2 = po obejrzeniu odpowiedzi. */
      hint: 0 | 1 | 2;
      /** Znaczenie, z którym odpowiedź pomylono, jeśli da się je wskazać. */
      mistakenFor: string | null;
      attempt: number;
    }
  | { type: 'ExerciseCompleted'; exercise: string; mechanic: string; skipped: boolean }
  | { type: 'VocabularyDiscovered'; sense: string; context: string }
  | { type: 'VocabularyHeard'; sense: string }
  | { type: 'ReviewScheduled'; sense: string; dueAt: string }
  | { type: 'WorldLayerChanged'; layer: string; on: boolean }
  | { type: 'ExpansionActivated'; volumes: number[] }
  | { type: 'SceneSaved'; scene: string }
  | { type: 'PlaceEntered'; place: string };

export type EventType = KotobaEvent['type'];
export type EventOf<T extends EventType> = Extract<KotobaEvent, { type: T }>;
type Listener = (event: KotobaEvent, at: Date) => void;

export interface EventBus {
  emit(event: KotobaEvent, at?: Date): void;
  /** Zwraca funkcję, która kończy nasłuch. */
  on<T extends EventType>(type: T, listener: (event: EventOf<T>, at: Date) => void): () => void;
  onAny(listener: Listener): () => void;
}

export function createEventBus(): EventBus {
  const listeners = new Set<Listener>();
  return {
    emit(event, at = new Date()) {
      // Błąd jednego słuchacza nie może zatrzymać świata ani pozostałych słuchaczy.
      for (const listener of [...listeners]) {
        try {
          listener(event, at);
        } catch (error) {
          console.error('Słuchacz zdarzenia zawiódł', event.type, error);
        }
      }
    },
    on(type, listener) {
      const wrapped: Listener = (event, at) => {
        if (event.type === type) listener(event as EventOf<typeof type>, at);
      };
      listeners.add(wrapped);
      return () => void listeners.delete(wrapped);
    },
    onAny(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

import { z } from 'zod';
import { MECHANICS, SKILLS, type Memory, type MemoryRecord, type Skill } from './contract.ts';
import { cardSchema, type Card } from './scheduler.ts';

/**
 * Pamięć gracza w zapisie gry. `dumpMemory` daje czysty JSON (daty jako tekst ISO), a `loadMemory`
 * sprawdza każdy zapis hasła osobno: uszkodzony zapis jednego hasła nie odbiera postępu w pozostałych.
 * Tu nie ma dostępu do dysku ani przeglądarki; gdzie zapis leży, decyduje `src/storage`.
 */

export const MEMORY_VERSION = 1;

const GRADES = ['again', 'hard', 'good', 'easy'] as const;
const count = z.int().nonnegative();
const isoDate = z.iso.datetime();

const answerSchema = z.object({
  at: isoDate,
  mechanic: z.enum(MECHANICS),
  skill: z.enum(SKILLS),
  correct: z.boolean(),
  hint: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  context: z.string(),
  grade: z.enum(GRADES).nullable(),
  exercise: z.string().optional(),
});

const skillSchema = z.object({ right: count, wrong: count });

const recordSchema = z.object({
  sense: z.string().min(1),
  firstSeenAt: isoDate,
  lastSeenAt: isoDate,
  contacts: count,
  heard: count,
  bySkill: z.object({
    recognition: skillSchema,
    recall: skillSchema,
    production: skillSchema,
    listening: skillSchema,
    context: skillSchema,
  } satisfies Record<Skill, typeof skillSchema>),
  history: z.array(answerSchema),
  contexts: z.array(z.string()),
  confusions: z.record(z.string(), count),
  card: cardSchema.nullable(),
  manual: z.object({ grade: z.enum(GRADES), at: isoDate }).nullable(),
  retrievals: count.optional(),
});

const fileSchema = z.object({ version: z.literal(MEMORY_VERSION), records: z.record(z.string(), z.unknown()) });

/** Postać pamięci w zapisie: sam JSON, bez obiektów Date. */
export interface SavedMemory {
  version: typeof MEMORY_VERSION;
  records: Record<string, unknown>;
}

export interface LoadedMemory {
  memory: Memory;
  /** Zapisy haseł, których nie dało się odczytać, z powodem. Pusta lista: zapis jest cały. */
  rejected: ReadonlyArray<{ sense: string; reason: string }>;
}

/** Pamięć jako czysty JSON: wynik przechodzi przez JSON.stringify i JSON.parse bez strat. */
export function dumpMemory(memory: Memory): SavedMemory {
  return { version: MEMORY_VERSION, records: JSON.parse(JSON.stringify(memory)) as Record<string, unknown> };
}

/**
 * Odczytuje pamięć z zapisu. Zwraca null, gdy to w ogóle nie jest zapis pamięci w znanej wersji;
 * w przeciwnym razie wszystkie poprawne zapisy haseł i listę odrzuconych. Daty kart wracają jako Date.
 */
export function loadMemory(saved: unknown): LoadedMemory | null {
  const file = fileSchema.safeParse(saved);
  if (!file.success) return null;
  const memory: Memory = {};
  const rejected: Array<{ sense: string; reason: string }> = [];
  for (const [key, value] of Object.entries(file.data.records)) {
    const parsed = recordSchema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      rejected.push({ sense: key, reason: issue ? `${issue.path.join('.')}: ${issue.message}` : 'nieznany błąd' });
      continue;
    }
    // Klucz pamięci i pole `sense` muszą wskazywać to samo hasło: inaczej zapis podmieniłby cudzy postęp.
    if (parsed.data.sense !== key) {
      rejected.push({ sense: key, reason: `sense: zapis należy do hasła ${parsed.data.sense}` });
      continue;
    }
    const data = parsed.data;
    const record: MemoryRecord = {
      sense: data.sense,
      firstSeenAt: data.firstSeenAt,
      lastSeenAt: data.lastSeenAt,
      contacts: data.contacts,
      heard: data.heard,
      bySkill: data.bySkill,
      history: data.history.map(({ exercise, ...answer }) => ({
        ...answer,
        ...(exercise !== undefined && { exercise }),
      })),
      contexts: data.contexts,
      confusions: data.confusions,
      card: data.card as Card | null,
      manual: data.manual,
      ...(data.retrievals !== undefined && { retrievals: data.retrievals }),
    };
    memory[key] = record;
  }
  return { memory, rejected };
}

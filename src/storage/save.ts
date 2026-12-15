import { z } from 'zod';
import type { VolumeNumber } from '../data/schema.ts';
import { SUPPORT_LEVELS, type Memory } from '../learning/contract.ts';
import { emptyRecord } from '../learning/memory.ts';
import { dumpMemory, loadMemory } from '../learning/persistence.ts';
import { cardSchema, type Card } from '../learning/scheduler.ts';
import { WEATHERS, type WorldState } from '../sim/types.ts';

/**
 * Zapis gry w pamięci przeglądarki. Nauka (`memory`) i stan świata (`worlds`) leżą w jednym pliku,
 * ale są od siebie niezależne: wyzerowanie świata nie rusza nauki i odwrotnie.
 *
 * Wersje:
 * - 1: scena próbna (lampa, drzwi, szuflada) i same karty powtórek;
 * - 2: pamięć słów z historią odpowiedzi, stan każdego miejsca, ustawienia.
 * Zapis starszej wersji jest przenoszony przy odczycie; nowszej niż znana nie ruszamy.
 */
export const SAVE_KEY = 'kotoba.save';
export const SAVE_VERSION = 2;

const volume = z.union([z.literal(1), z.literal(2)]);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);

const entitySchema = z.object({
  id: z.string(),
  kind: z.string(),
  room: z.string(),
  pos: vec3,
  yaw: z.number(),
  anchor: z.object({ relation: z.enum(['on', 'in', 'held']), host: z.string() }).nullable(),
  state: z.record(z.string(), z.union([z.boolean(), z.number(), z.string(), z.null()])),
  gone: z.boolean(),
});

const worldSchema = z.object({
  scene: z.string(),
  entities: z.record(z.string(), entitySchema),
  env: z.object({
    mark: z
      .object({
        minute: z.number().min(0).lt(1440),
        weekday: z.number().int().min(0).max(6),
        month: z.number().int().min(1).max(12),
      })
      .nullable()
      .default(null),
    minute: z.number().min(0).lt(1440),
    weekday: z.number().int().min(0).max(6),
    month: z.number().int().min(1).max(12),
    weather: z.enum(WEATHERS),
    wind: z.number().min(0).max(1),
    flow: z.number().min(0),
  }),
  seq: z.number().default(0),
});

const settingsSchema = z
  .object({
    motion: z.enum(['full', 'reduced']),
    names: z.boolean(),
    quality: z.enum(['auto', 'low', 'medium', 'high', 'ultra', 'custom', 'text']),
    /** Własne przełączniki obrazu; mają znaczenie przy jakości „custom”. */
    render: z.object({
      dpr: z.number().min(0.5).max(2),
      shadows: z.boolean(),
      weather: z.boolean(),
      msaa: z.boolean(),
    }),
    sound: z.boolean(),
    minutes: z.union([z.literal(3), z.literal(5), z.literal(10), z.literal(15), z.literal(30), z.null()]),
    level: z.enum(SUPPORT_LEVELS),
    sections: z.array(z.string()),
    status: z.enum(['all', 'new', 'seen', 'due', 'known', 'troubled']),
  })
  .partial();
/** Ustawienia gracza. Każde pole jest opcjonalne: brakujące dostaje wartość domyślną gry. */
export type Settings = z.infer<typeof settingsSchema>;

const fileSchema = z.object({
  version: z.literal(SAVE_VERSION),
  savedAt: z.string(),
  volumes: z.array(volume).min(1),
  place: z.string().nullable().default(null),
  settings: z.unknown().optional(),
  worlds: z.record(z.string(), z.unknown()).default({}),
  memory: z.unknown(),
});

const oldSchema = z.object({
  version: z.literal(1),
  volumes: z.array(volume).min(1),
  cards: z.record(z.string(), z.unknown()),
});

export interface Save {
  version: typeof SAVE_VERSION;
  savedAt: string;
  volumes: VolumeNumber[];
  /** Miejsce, w którym gracz skończył. */
  place: string | null;
  settings: Settings;
  /** Stan świata, osobno dla każdego miejsca (klucz: identyfikator miejsca). */
  worlds: Record<string, WorldState>;
  memory: Memory;
}

export type LoadResult =
  | { kind: 'ok'; save: Save; migratedFrom: number | null }
  | { kind: 'empty' }
  /** save: to, co dało się uratować, albo null. Surowy zapis jest już w kopii. `notes` mówi po polsku, co przepadło. */
  | { kind: 'damaged'; save: Save | null; notes: string[] };

/** Zapis jako tekst: ten sam trafia do pamięci przeglądarki i do pliku eksportu. */
export function serializeSave(save: Save, pretty = false): string {
  const file = { app: 'kotoba', ...save, version: SAVE_VERSION, memory: dumpMemory(save.memory) };
  return JSON.stringify(file, null, pretty ? 2 : undefined);
}

export function writeSave(storage: Storage, save: Save): void {
  storage.setItem(SAVE_KEY, serializeSave(save));
}

/** Kolejna kopia nie zastępuje poprzedniej, a ten sam plik nie jest kopiowany drugi raz. */
function keepCopy(storage: Storage, raw: string): void {
  for (let n = 1; ; n++) {
    const key = `${SAVE_KEY}.damaged${n === 1 ? '' : n}`;
    const existing = storage.getItem(key);
    if (existing === raw) return;
    if (existing === null) return storage.setItem(key, raw);
  }
}

/** Zapis wersji 1 znał tylko karty powtórek: każda staje się zapisem słowa bez historii odpowiedzi. */
function migrateFromV1(old: z.infer<typeof oldSchema>, now: Date, notes: string[]): Save {
  const memory: Memory = {};
  for (const [id, value] of Object.entries(old.cards)) {
    const card = cardSchema.safeParse(value);
    if (card.success) memory[id] = { ...emptyRecord(id, now), card: card.data as Card };
    else notes.push(`Karta słowa ${id} była nieczytelna i została pominięta.`);
  }
  return {
    version: SAVE_VERSION,
    savedAt: now.toISOString(),
    volumes: old.volumes,
    place: null,
    settings: {},
    worlds: {},
    memory,
  };
}

/**
 * Odczytuje tekst zapisu (z pamięci przeglądarki albo z pliku). Ratuje wszystko, co się da:
 * zepsute słowo, miejsce czy ustawienie przepada samo, bez reszty. `complete` mówi, czy nic nie przepadło.
 */
export function parseSave(
  raw: string,
  now: Date,
): { save: Save | null; complete: boolean; migratedFrom: number | null; notes: string[] } {
  const notes: string[] = [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { save: null, complete: false, migratedFrom: null, notes: ['Zapis nie jest poprawnym plikiem.'] };
  }
  const version = (json as { version?: unknown } | null)?.version;
  if (typeof version === 'number' && version > SAVE_VERSION)
    return {
      save: null,
      complete: false,
      migratedFrom: null,
      notes: [`Zapis pochodzi z nowszej wersji gry (${version}); ta wersja go nie odczyta.`],
    };

  const old = oldSchema.safeParse(json);
  if (old.success) {
    const save = migrateFromV1(old.data, now, notes);
    return { save, complete: notes.length === 0, migratedFrom: 1, notes };
  }

  const file = fileSchema.safeParse(json);
  if (!file.success) return { save: null, complete: false, migratedFrom: null, notes: ['Zapis ma nieznaną budowę.'] };

  const loaded = loadMemory(file.data.memory);
  if (!loaded) notes.push('Pamięć słów była nieczytelna; nauka zaczyna się od początku.');
  for (const lost of loaded?.rejected ?? []) notes.push(`Zapis słowa ${lost.sense} był nieczytelny: ${lost.reason}.`);

  const worlds: Record<string, WorldState> = {};
  for (const [place, value] of Object.entries(file.data.worlds)) {
    const world = worldSchema.safeParse(value);
    if (world.success) worlds[place] = { ...world.data, processes: [], queue: [] };
    else notes.push(`Stan miejsca „${place}” był nieczytelny; miejsce wraca do stanu początkowego.`);
  }

  const settings = settingsSchema.safeParse(file.data.settings ?? {});
  if (!settings.success) notes.push('Ustawienia były nieczytelne; wracają domyślne.');

  const save: Save = {
    version: SAVE_VERSION,
    savedAt: file.data.savedAt,
    volumes: file.data.volumes,
    place: file.data.place,
    settings: settings.success ? settings.data : {},
    worlds,
    memory: loaded?.memory ?? {},
  };
  return { save, complete: notes.length === 0, migratedFrom: null, notes };
}

export function readSave(storage: Storage, now: Date = new Date()): LoadResult {
  const raw = storage.getItem(SAVE_KEY);
  if (raw === null) return { kind: 'empty' };
  const parsed = parseSave(raw, now);
  if (parsed.save && parsed.complete) return { kind: 'ok', save: parsed.save, migratedFrom: parsed.migratedFrom };
  keepCopy(storage, raw);
  return { kind: 'damaged', save: parsed.save, notes: parsed.notes };
}

import { z } from 'zod';

const source = z.strictObject({
  document: z.enum(['tom-1.docx', 'tom-2.pdf']),
  table: z.int().positive(),
  row: z.int().positive(),
  column: z.enum(['left', 'right', 'full']),
  page: z.int().positive().nullable(),
});

const volumeNumber = z.union([z.literal(1), z.literal(2)]);

export const entrySchema = z.strictObject({
  id: z.string().regex(/^t[12]-w\d{4}$/),
  volume: volumeNumber,
  section: z.int().positive(),
  topic: z.string().nullable(),
  polish: z.string().min(1),
  romaji: z.string().min(1),
  romajiVariants: z.array(z.string().min(1)).min(1),
  kanjiHint: z.string().nullable(),
  group: z.enum(['G1', 'G2', 'G3', 'adj']).nullable(),
  sourceCells: z.array(z.string()).length(2).nullable(),
  source,
});

export const sentenceSchema = z.strictObject({
  id: z.string().regex(/^t[12]-s\d{4}$/),
  volume: volumeNumber,
  section: z.int().positive(),
  romaji: z.string().min(1),
  polish: z.string().min(1),
  source,
});

export const volumeSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    volume: volumeNumber,
    document: z.string(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    title: z.string(),
    declaredTotal: z.int(),
    sections: z.array(
      z.strictObject({
        index: z.int(),
        title: z.string(),
        declared: z.int().nullable(),
        topics: z.array(z.strictObject({ title: z.string(), declared: z.int().nullable(), actual: z.int() })),
      }),
    ),
    entries: z.array(entrySchema),
    sentences: z.array(sentenceSchema),
    grammar: z.array(
      z.strictObject({
        title: z.string(),
        notes: z.array(z.string()),
        header: z.array(z.string()),
        rows: z.array(z.array(z.string())),
      }),
    ),
  })
  // Izolacja DLC: w pliku tomu nie może być rekordu z innego tomu.
  .refine(
    (v) => [...v.entries, ...v.sentences].every((x) => x.volume === v.volume && x.id.startsWith(`t${v.volume}-`)),
    { error: 'Rekord z innego tomu w pliku tomu' },
  )
  .refine(
    (v) => new Set([...v.entries, ...v.sentences].map((x) => x.id)).size === v.entries.length + v.sentences.length,
    {
      error: 'Powtórzony identyfikator',
    },
  );

export type Entry = z.infer<typeof entrySchema>;
export type Sentence = z.infer<typeof sentenceSchema>;
export type Volume = z.infer<typeof volumeSchema>;
export type VolumeNumber = Volume['volume'];

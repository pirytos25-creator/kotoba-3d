import { z } from 'zod';

/**
 * Warstwa adnotacji: dane dopisane do haseł autora, nigdy w ich miejsce. Źródło (data/generated)
 * zostaje nietknięte; wszystko, co tu jest, da się wyłączyć bez utraty słownika.
 */

const senseId = z.string().regex(/^t[12]-w\d{4}$/);

export const PARTS_OF_SPEECH = [
  'verb',
  'noun',
  'i-adjective',
  'na-adjective',
  'adverb',
  'particle',
  'numeral',
  'counter',
  'pronoun',
  'demonstrative',
  'question',
  'conjunction',
  'expression',
] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

/** Natura znaczenia: od niej zależy, jaką postać słowo przyjmuje w świecie (konstytucja, art. 017). */
export const MEANING_KINDS = [
  'object', // rzecz, którą można wziąć lub postawić
  'food',
  'drink',
  'living', // zwierzę, roślina, istota
  'person', // człowiek lub rola człowieka
  'body', // część ciała
  'place',
  'phenomenon', // pogoda, światło, ogień
  'time',
  'quantity',
  'social', // relacja, rola, zdarzenie między ludźmi
  'inner', // uczucie, stan wewnętrzny
  'abstract',
  'linguistic', // partykuła, zwrot, słowo funkcyjne
  'action', // czasownik: coś się dzieje
  'state', // czasownik lub zwrot: coś trwa
  'property', // przymiotnik: cecha
] as const;
export type MeaningKind = (typeof MEANING_KINDS)[number];

export const senseAnnotationSchema = z.strictObject({
  id: senseId,
  pos: z.enum(PARTS_OF_SPEECH),
  kind: z.enum(MEANING_KINDS),
  /** Krótkie znaczniki tematyczne małymi literami, po polsku bez znaków diakrytycznych. */
  tags: z.array(z.string().regex(/^[a-z0-9-]+$/)).max(6),
});
export type SenseAnnotation = z.infer<typeof senseAnnotationSchema>;

export const RELATION_TYPES = [
  'antonym', // przeciwieństwo: ookii – chiisai
  'converse', // ta sama sytuacja z drugiej strony lub czynność odwrotna: ageru – morau, akeru – shimeru
  'acts-on', // czasownik → rzecz, na której typowo działa: yomu → hon
  'category', // element → kategoria: ringo → kudamono
  'part-of', // część → całość: ha → ki
  'located-in', // rzecz → miejsce, w którym zwykle jest: reizouko → daidokoro
  'sequence', // następnik w szeregu: ichi → ni, kinou → kyou
  'describes', // przymiotnik → rzecz, którą typowo opisuje: oishii → tabemono
  'used-with', // dwie rzeczy używane razem: ohashi – gohan
  'confusable', // łatwo pomylić (brzmienie lub znaczenie), choć to nie homonimy
] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

export const relationSchema = z.strictObject({
  type: z.enum(RELATION_TYPES),
  from: senseId,
  to: senseId,
  /** Uzasadnienie po polsku, jedno krótkie zdanie. Połączenie bez powodu nie przechodzi. */
  why: z.string().min(3),
});
export type Relation = z.infer<typeof relationSchema>;

export const correctionSchema = z.strictObject({
  id: senseId,
  original: z.string().min(1),
  proposed: z.string().min(1),
  reason: z.string().min(3),
  /** Kto to sprawdził. Żadna poprawka nie jest potwierdzona przez autora, dopóki sam tego nie zrobi. */
  verification: z.enum(['narzędzie', 'autor', 'niesprawdzone']),
  /** Wpływ na ćwiczenia, zdanie po polsku. */
  exerciseImpact: z.string().min(3),
  applied: z.strictObject({
    /** Słownik zawsze pokazuje zapis autora; true dodaje obok propozycję. */
    shownAsNote: z.boolean(),
    /** Odpowiedź wpisana w obu zapisach jest uznawana. */
    acceptedInAnswers: z.boolean(),
    /** Lektor czyta zapis proponowany, żeby nie uczyć błędnej wymowy. */
    usedForSpeech: z.boolean(),
  }),
});
export type Correction = z.infer<typeof correctionSchema>;

export const annotationFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  volume: z.union([z.literal(1), z.literal(2)]),
  senses: z.array(senseAnnotationSchema),
  relations: z.array(relationSchema),
  corrections: z.array(correctionSchema),
});
export type AnnotationFile = z.infer<typeof annotationFileSchema>;

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Volume } from '../../src/data/schema.ts';
import { annotationFileSchema, type AnnotationFile, type RelationType } from '../../src/lexicon/annotations.ts';
import { tom1, tom2 } from './data.ts';

/** Pliki z dysku, tak jak je dostaje gra. Odtwarza je `npm run data:annotate`. */
const read = (n: 1 | 2): unknown => JSON.parse(readFileSync(`data/annotations/tom-${n}.json`, 'utf8'));
const load = (n: 1 | 2): AnnotationFile => annotationFileSchema.parse(read(n));

const SYMMETRIC = new Set<RelationType>(['antonym', 'converse', 'used-with', 'confusable']);
const ids1 = new Set(tom1.entries.map((e) => e.id));
const ids2 = new Set(tom2.entries.map((e) => e.id));
const idsBoth = new Set([...ids1, ...ids2]);

const cases: [name: string, volume: Volume, n: 1 | 2, own: Set<string>, reachable: Set<string>][] = [
  ['Tom I', tom1, 1, ids1, ids1],
  ['Tom II', tom2, 2, ids2, idsBoth],
];

describe.each(cases)('adnotacje: %s', (_name, volume, n, own, reachable) => {
  const file = load(n);

  it('plik przechodzi schemat i należy do swojego tomu', () => {
    expect(annotationFileSchema.safeParse(read(n)).success).toBe(true);
    expect(file.volume).toBe(n);
  });

  it('każde hasło ma dokładnie jedną adnotację znaczenia', () => {
    expect(file.senses.map((s) => s.id)).toEqual(volume.entries.map((e) => e.id));
  });

  it('hasło z grupą odmiany G1, G2 lub G3 jest czasownikiem', () => {
    const pos = new Map(file.senses.map((s) => [s.id, s.pos]));
    const wrong = volume.entries
      .filter((e) => e.group === 'G1' || e.group === 'G2' || e.group === 'G3')
      .filter((e) => pos.get(e.id) !== 'verb')
      .map((e) => e.id);
    expect(wrong).toEqual([]);
  });

  it('relacje wskazują istniejące hasła, a każda dotyczy swojego tomu', () => {
    const lost = file.relations.filter((r) => !reachable.has(r.from) || !reachable.has(r.to));
    expect(lost).toEqual([]);
    const foreign = file.relations.filter((r) => !own.has(r.from) && !own.has(r.to));
    expect(foreign).toEqual([]);
  });

  it('żadna relacja nie łączy hasła z samym sobą', () => {
    expect(file.relations.filter((r) => r.from === r.to)).toEqual([]);
  });

  it('relacje się nie powtarzają, także w odwrotnej kolejności przy relacjach symetrycznych', () => {
    const keys = file.relations.map((r) =>
      SYMMETRIC.has(r.type) ? `${r.type}|${[r.from, r.to].sort().join('|')}` : `${r.type}|${r.from}|${r.to}`,
    );
    const repeated = keys.filter((key, i) => keys.indexOf(key) !== i);
    expect(repeated).toEqual([]);
  });

  it('poprawki dotyczą haseł tego tomu, cytują zapis autora i nie udają jego zgody', () => {
    const romaji = new Map(volume.entries.map((e) => [e.id, e.romaji]));
    for (const c of file.corrections) {
      expect(romaji.get(c.id), c.id).toBe(c.original);
      expect(c.proposed, c.id).not.toBe(c.original);
      expect(c.verification, c.id).not.toBe('autor');
    }
    expect(new Set(file.corrections.map((c) => c.id)).size).toBe(file.corrections.length);
  });
});

describe('adnotacje: izolacja Tomu II', () => {
  it('plik Tomu I nie zawiera żadnego identyfikatora Tomu II', () => {
    expect(readFileSync('data/annotations/tom-1.json', 'utf8')).not.toContain('t2-');
  });
});

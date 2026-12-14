import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { volumeSchema } from '../../src/data/schema.ts';
import proposals from '../../data/review/proposals.json' with { type: 'json' };
import { tom1, tom2 } from './data.ts';

describe('import słownictwa', () => {
  it('dokumenty źródłowe są nietknięte i to z nich pochodzą dane', () => {
    for (const volume of [tom1, tom2]) {
      const bytes = readFileSync(`sources/${volume.document}`);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(volume.sha256);
    }
  });

  it('ma dokładnie tyle pozycji, ile jest w tabelach, bez uzupełniania do 1000', () => {
    expect([tom1.entries.length, tom1.sentences.length, tom1.grammar.length]).toEqual([612, 110, 10]);
    expect([tom2.entries.length, tom2.sentences.length]).toEqual([1500, 322]);
  });

  it('zgadza się z liczbami wydrukowanymi przy każdym dziale i temacie Tomu II', () => {
    for (const section of tom2.sections) {
      expect(tom2.entries.filter((e) => e.section === section.index)).toHaveLength(section.declared ?? -1);
      for (const topic of section.topics) expect(topic.actual, topic.title).toBe(topic.declared);
    }
  });

  it('czyta obie połowy wiersza w kolejności dokumentu', () => {
    expect(tom1.entries.slice(0, 4).map((e) => e.romaji)).toEqual(['aru', 'iru', 'suru', 'iku']);
    expect(tom2.entries.slice(0, 3).map((e) => e.romaji)).toEqual(['au', 'noru', 'oriru']);
  });

  it('skleja zawinięte komórki', () => {
    expect(tom2.entries.find((e) => e.romaji === 'katazukeru')?.polish).toBe('Odkładać na miejsce / porządkować');
    expect(tom2.entries.find((e) => e.romaji === 'ichidai')?.polish).toContain('(licznik -dai)');
  });

  it('łączy tabelę podzieloną między strony w jeden temat, bez powtórzonych nagłówków', () => {
    const shopping = tom2.entries.filter((e) => e.topic === 'Zakupy i usługi');
    expect(shopping).toHaveLength(38);
    expect(new Set(shopping.map((e) => e.source.page))).toEqual(new Set([4, 5]));
    expect(new Set(shopping.map((e) => e.source.table)).size).toBe(1);
    expect([...tom1.entries, ...tom2.entries].some((e) => e.romaji === 'Romaji')).toBe(false);
  });

  it('odwraca układ „Kluczowych wyrażeń” i zachowuje oryginalne komórki', () => {
    const e = tom1.entries.find((x) => x.romaji === 'itadakimasu');
    expect(e).toMatchObject({
      polish: 'przed jedzeniem',
      sourceCells: ['Itadakimasu', 'itadakimasu — przed jedzeniem'],
    });
  });

  it('nie gubi ani nie powtarza identyfikatorów', () => {
    const ids = [tom1, tom2].flatMap((v) => [...v.entries, ...v.sentences].map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('odrzuca plik tomu z rekordem z innego tomu', () => {
    expect(volumeSchema.safeParse({ ...tom1, entries: [...tom1.entries, tom2.entries[0]] }).success).toBe(false);
  });

  it('propozycje poprawek czekają na autora i nie weszły do danych', () => {
    for (const p of proposals.entries) expect(tom1.entries.find((e) => e.id === p.id)?.romaji).toBe(p.current);
    for (const p of proposals.grammar) expect(JSON.stringify(tom1.grammar)).toContain(p.current);
  });
});

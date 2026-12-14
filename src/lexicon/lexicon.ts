import type { Curriculum } from '../data/curriculum.ts';
import type { Entry, VolumeNumber } from '../data/schema.ts';
import type { VerbGroup } from '../language/conjugation.ts';
import { romajiKey, romajiToKana } from '../language/romaji.ts';
import type { AnnotationFile, Correction, MeaningKind, PartOfSpeech, Relation } from './annotations.ts';

/**
 * Znaczenie: jedno hasło autora razem z tym, co o nim dopisano. Identyfikator jest ten sam co
 * w dokumencie, więc dwa hasła „kiru” (ciąć, ubrać) to dwa znaczenia z osobnym stanem nauki.
 */
export interface Sense {
  id: string;
  entry: Entry;
  volume: VolumeNumber;
  polish: string;
  pos: PartOfSpeech;
  kind: MeaningKind;
  tags: readonly string[];
  /** Zapisy autora oczyszczone do porównań: małe litery, bez nawiasów i znaków przestankowych. */
  forms: readonly string[];
  /** Postać do budowania zdań: przymiotnik bez „na”/„no”/„(da)”, czasownik w formie słownikowej. */
  base: string;
  verbGroup: VerbGroup | null;
  /** Inne znaczenia o tym samym brzmieniu wśród aktywnych tomów. */
  homonyms: readonly string[];
  /** To samo słowo i to samo polskie znaczenie wpisane w dokumencie drugi raz. */
  duplicates: readonly string[];
  /** Pierwsze z duplikatów: stan nauki prowadzi się pod tym identyfikatorem. */
  canonicalId: string;
  correction: Correction | null;
  /** Tekst dla japońskiego lektora (kana), po uwzględnieniu poprawki wymowy. */
  speechText: string;
}

export interface Lexicon {
  volumes: readonly VolumeNumber[];
  senses: readonly Sense[];
  get(id: string): Sense | undefined;
  /** Znaczenia, których którykolwiek zapis (także poprawiony) brzmi jak podany tekst. */
  lookup(romaji: string): readonly Sense[];
  /** Szukanie po polsku lub w romaji; najlepsze trafienia pierwsze. */
  search(text: string, limit?: number): Sense[];
  relationsOf(id: string): readonly Relation[];
  relations: readonly Relation[];
}

const cleanForm = (romaji: string): string =>
  romaji
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[?!.,…]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const baseOf = (form: string, pos: PartOfSpeech): string =>
  pos === 'na-adjective' || pos === 'i-adjective' ? form.replace(/ (na|no)$/, '') : form;

/** Polski tekst do porównań: bez znaków diakrytycznych i wielkich liter. */
export const foldPolish = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function guess(entry: Entry): { pos: PartOfSpeech; kind: MeaningKind } {
  if (entry.group === 'adj')
    return { pos: / (na|no)$|\(da\)/.test(entry.romaji) ? 'na-adjective' : 'i-adjective', kind: 'property' };
  if (entry.group) return { pos: 'verb', kind: 'action' };
  return { pos: 'noun', kind: 'object' };
}

/** Buduje słownik z aktywnych tomów. Adnotacje innych tomów są pomijane, nawet jeśli je podano. */
export function buildLexicon(curriculum: Curriculum, annotations: readonly AnnotationFile[] = []): Lexicon {
  const active = annotations.filter((a) => curriculum.volumes.includes(a.volume));
  const ids = new Set(curriculum.entries.map((e) => e.id));
  const annotated = new Map(active.flatMap((a) => a.senses).map((s) => [s.id, s]));
  const corrections = new Map(active.flatMap((a) => a.corrections).map((c) => [c.id, c]));
  const relations = active.flatMap((a) => a.relations).filter((r) => ids.has(r.from) && ids.has(r.to));

  const drafts = curriculum.entries.map((entry) => {
    const note = annotated.get(entry.id) ?? { ...guess(entry), tags: [] };
    const correction = corrections.get(entry.id) ?? null;
    const forms = [...new Set(entry.romajiVariants.map(cleanForm).filter(Boolean))];
    const spoken = correction?.applied.usedForSpeech ? cleanForm(correction.proposed) : (forms[0] ?? '');
    return {
      id: entry.id,
      entry,
      volume: entry.volume,
      polish: entry.polish,
      pos: note.pos,
      kind: note.kind,
      tags: note.tags,
      forms,
      base: baseOf(forms[0] ?? '', note.pos),
      verbGroup: entry.group === 'G1' || entry.group === 'G2' || entry.group === 'G3' ? entry.group : null,
      correction,
      speechText: romajiToKana(spoken),
    };
  });

  // Klucz brzmienia (przez kanę) zrównuje zapisy typu „ou”/„oo” tam, gdzie romaji ich nie rozróżnia.
  const bySound = new Map<string, string[]>();
  const add = (form: string, id: string) => {
    const key = romajiKey(form);
    if (!key) return;
    const list = bySound.get(key) ?? [];
    if (!list.includes(id)) list.push(id);
    bySound.set(key, list);
  };
  for (const d of drafts) {
    for (const form of d.forms) {
      add(form, d.id);
      if (baseOf(form, d.pos) !== form) add(baseOf(form, d.pos), d.id);
    }
    if (d.correction?.applied.acceptedInAnswers) add(cleanForm(d.correction.proposed), d.id);
  }

  const polishKey = new Map(drafts.map((d) => [d.id, foldPolish(d.polish.replace(/\([^)]*\)/g, ''))]));
  const senses: Sense[] = drafts.map((d) => {
    const sameSound = new Set(d.forms.flatMap((f) => bySound.get(romajiKey(f)) ?? []));
    sameSound.delete(d.id);
    const duplicates = [...sameSound].filter((other) => polishKey.get(other) === polishKey.get(d.id));
    const homonyms = [...sameSound].filter((other) => !duplicates.includes(other));
    return { ...d, homonyms, duplicates, canonicalId: [d.id, ...duplicates].sort()[0] ?? d.id };
  });

  const byId = new Map(senses.map((s) => [s.id, s]));
  const byRelation = new Map<string, Relation[]>();
  for (const r of relations) for (const end of [r.from, r.to]) byRelation.set(end, [...(byRelation.get(end) ?? []), r]);
  const searchable = senses.map((s) => ({ sense: s, polish: foldPolish(s.polish), romaji: s.forms.join(' | ') }));

  return {
    volumes: curriculum.volumes,
    senses,
    relations,
    get: (id) => byId.get(id),
    lookup: (romaji) => (bySound.get(romajiKey(cleanForm(romaji))) ?? []).flatMap((id) => byId.get(id) ?? []),
    relationsOf: (id) => byRelation.get(id) ?? [],
    search(text, limit = 12) {
      const polish = foldPolish(text);
      const romaji = cleanForm(text);
      if (!polish && !romaji) return [];
      const scored: Array<[number, Sense]> = [];
      for (const row of searchable) {
        let score = 0;
        if (row.sense.forms.includes(romaji) || row.sense.base === romaji) score = 100;
        else if (row.polish === polish) score = 95;
        else if (row.sense.forms.some((f) => f.startsWith(romaji))) score = 70;
        else if (row.polish.split(' ').some((w) => w.startsWith(polish))) score = 65;
        else if (romaji.length > 2 && row.romaji.includes(romaji)) score = 40;
        else if (polish.length > 2 && row.polish.includes(polish)) score = 35;
        if (score) scored.push([score - row.sense.forms[0]!.length / 100, row.sense]);
      }
      return scored
        .sort((a, b) => b[0] - a[0])
        .slice(0, limit)
        .map(([, s]) => s);
    },
  };
}

/**
 * Warstwa adnotacji: z reguł i tabel w tym katalogu buduje data/annotations/tom-{1,2}.json.
 * Dokument autora (data/generated) jest tylko czytany. Każda niezgodność tabel z dokumentem
 * zatrzymuje budowanie, zanim cokolwiek trafi na dysk.
 * Uruchom: npm run data:annotate
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { buildCurriculum } from '../../src/data/curriculum.ts';
import { volumeSchema, type Entry, type Volume, type VolumeNumber } from '../../src/data/schema.ts';
import {
  annotationFileSchema,
  MEANING_KINDS,
  PARTS_OF_SPEECH,
  type AnnotationFile,
  type Correction,
  type MeaningKind,
  type PartOfSpeech,
  type Relation,
  type RelationType,
  type SenseAnnotation,
} from '../../src/lexicon/annotations.ts';
import { buildLexicon, type Lexicon } from '../../src/lexicon/lexicon.ts';
import { CORRECTIONS_1, CORRECTIONS_2 } from './corrections.ts';
import { RELATIONS_1 } from './relations-1.ts';
import { RELATIONS_2 } from './relations-2.ts';
import { TAG_GROUPS, type CorrectionRow, type RelationRow, type SenseRules } from './rules.ts';
import { SENSES_1 } from './senses-1.ts';
import { SENSES_2 } from './senses-2.ts';

const POS = new Set<string>(PARTS_OF_SPEECH);
const KIND = new Set<string>(MEANING_KINDS);
const TAGS = new Set<string>(Object.values(TAG_GROUPS).flat());
/** Relacje działające w obie strony: para w odwrotnej kolejności to powtórzenie. */
const SYMMETRIC = new Set<RelationType>(['antonym', 'converse', 'used-with', 'confusable']);
/**
 * Hasła, które słownik liczy jako powtórkę wcześniejszego, a które niosą osobne znaczenie:
 * sakana „Ryba (zwierz.)” obok sakana „Ryba” z działu jedzenia. Wolno im mieć własne relacje.
 */
const SEPARATE_SENSES = new Set(['t1-w0399']);

const problems: string[] = [];
const fail = (message: string): void => void problems.push(message);

const readVolume = (n: VolumeNumber): Volume =>
  volumeSchema.parse(JSON.parse(readFileSync(`data/generated/tom-${n}.json`, 'utf8')));

/** Znajduje hasło po zapisie „identyfikator romaji” i pilnuje, żeby romaji zgadzało się z dokumentem. */
function entryOf(ref: string, byId: ReadonlyMap<string, Entry>, where: string): Entry | undefined {
  const cut = ref.indexOf(' ');
  const id = cut < 0 ? ref : ref.slice(0, cut);
  const label = cut < 0 ? '' : ref.slice(cut + 1);
  const entry = byId.get(id);
  if (!entry) fail(`${where}: nie ma hasła ${id}`);
  else if (label !== entry.romaji) fail(`${where}: ${id} to w dokumencie „${entry.romaji}”, a tabela mówi „${label}”`);
  else return entry;
  return undefined;
}

// ---------- znaczenia ----------

interface Draft {
  pos: PartOfSpeech | 'adj' | null;
  kind: MeaningKind | null;
  tags: string[];
  /** Czy część mowy lub naturę ustawił wyjątek dla hasła, a nie reguła ogólna. */
  posFixed: boolean;
  kindFixed: boolean;
}

function apply(draft: Draft, spec: string, fromFix: boolean, where: string): void {
  for (const word of spec.split(/\s+/).filter(Boolean)) {
    if (word === '!') draft.tags = [];
    else if (word === 'adj' || POS.has(word)) {
      draft.pos = word as PartOfSpeech | 'adj';
      draft.posFixed = fromFix;
    } else if (KIND.has(word)) {
      draft.kind = word as MeaningKind;
      draft.kindFixed = fromFix;
    } else if (!TAGS.has(word)) fail(`${where}: nieznane słowo „${word}” w specyfikacji „${spec}”`);
    else if (!draft.tags.includes(word)) draft.tags.push(word);
  }
}

function adjectiveByForm(romaji: string): PartOfSpeech | null {
  if (/ (na|no)$|\(da\)$/.test(romaji)) return 'na-adjective';
  if (/^[a-z']+i$/.test(romaji)) return 'i-adjective';
  return null;
}

function senseOf(entry: Entry, rules: SenseRules, fixes: ReadonlyMap<string, string>): SenseAnnotation | undefined {
  const where = `${entry.id} ${entry.romaji}`;
  const base = (entry.topic === null ? undefined : rules.defaults[entry.topic]) ?? rules.defaults[entry.section];
  if (base === undefined) {
    fail(`${where}: brak reguły dla działu ${entry.section} i tematu „${entry.topic ?? ''}”`);
    return undefined;
  }
  const draft: Draft = { pos: null, kind: null, tags: [], posFixed: false, kindFixed: false };
  apply(draft, base, false, where);
  for (const [from, to, spec] of rules.ranges) if (entry.id >= from && entry.id <= to) apply(draft, spec, false, where);
  const fix = fixes.get(entry.id);
  if (fix !== undefined) apply(draft, fix, true, where);

  let { pos, kind } = draft;
  if (entry.group === 'G1' || entry.group === 'G2' || entry.group === 'G3') {
    // Grupa odmiany z dokumentu rozstrzyga: to czasownik, nawet w dziale rzeczowników.
    if (draft.posFixed && pos !== 'verb')
      fail(`${where}: dokument podaje grupę ${entry.group}, a wyjątek mówi „${pos}”`);
    pos = 'verb';
    if (kind !== 'action' && kind !== 'state') {
      if (draft.kindFixed) fail(`${where}: czasownik musi mieć naturę action albo state, a wyjątek mówi „${kind}”`);
      kind = 'action';
    }
  } else if (pos === 'adj' || (entry.group === 'adj' && !draft.posFixed)) {
    pos = adjectiveByForm(entry.romaji);
    if (!pos) fail(`${where}: z formy nie wynika rodzaj przymiotnika; potrzebny wyjątek z częścią mowy`);
  } else if (pos === 'verb' && !draft.posFixed) {
    fail(`${where}: reguła działu mówi „czasownik”, ale dokument nie podaje grupy; potrzebny wyjątek`);
  }
  if (!pos) {
    if (draft.pos === null) fail(`${where}: reguły nie podają części mowy`);
    return undefined;
  }
  if (!kind) {
    fail(`${where}: reguły nie podają natury znaczenia`);
    return undefined;
  }
  const adjective = pos === 'i-adjective' || pos === 'na-adjective';
  if (adjective && kind !== 'property' && kind !== 'inner' && kind !== 'state')
    fail(`${where}: przymiotnik z naturą „${kind}”`);
  if ((pos === 'particle' || pos === 'conjunction') && kind !== 'linguistic')
    fail(`${where}: ${pos} z naturą „${kind}”`);
  if (draft.tags.length > 6) fail(`${where}: ${draft.tags.length} znaczników, schemat dopuszcza 6`);
  return { id: entry.id, pos, kind, tags: draft.tags };
}

function sensesOf(volume: Volume, rules: SenseRules): SenseAnnotation[] {
  const byId = new Map(volume.entries.map((e) => [e.id, e]));
  const fixes = new Map<string, string>();
  for (const [ref, spec] of rules.fixes) {
    const entry = entryOf(ref, byId, `senses-${volume.volume}`);
    if (!entry) continue;
    if (fixes.has(entry.id)) fail(`senses-${volume.volume}: dwa wyjątki dla ${entry.id}`);
    fixes.set(entry.id, spec);
  }
  for (const [from, to] of rules.ranges)
    if (!byId.has(from) || !byId.has(to)) fail(`senses-${volume.volume}: zakres ${from}–${to} wychodzi poza tom`);
  const keys = new Set(volume.entries.flatMap((e) => [String(e.section), ...(e.topic === null ? [] : [e.topic])]));
  for (const key of Object.keys(rules.defaults))
    if (!keys.has(key)) fail(`senses-${volume.volume}: reguła „${key}” nie pasuje do żadnego działu ani tematu`);
  return volume.entries.flatMap((entry) => senseOf(entry, rules, fixes) ?? []);
}

// ---------- relacje ----------

function relationsOf(
  volume: VolumeNumber,
  rows: readonly RelationRow[],
  byId: ReadonlyMap<string, Entry>,
  lexicon: Lexicon,
): Relation[] {
  const seen = new Map<string, number>();
  const out: Relation[] = [];
  rows.forEach(([type, fromRef, toRef, why], index) => {
    const where = `relations-${volume}, wiersz ${index + 1} (${type}: ${fromRef} → ${toRef})`;
    const from = entryOf(fromRef, byId, where);
    const to = entryOf(toRef, byId, where);
    const a = from && lexicon.get(from.id);
    const b = to && lexicon.get(to.id);
    if (!from || !to || !a || !b) return;
    if (volume === 1 && (from.volume !== 1 || to.volume !== 1)) fail(`${where}: plik Tomu I wskazuje Tom II`);
    if (volume === 2 && from.volume !== 2 && to.volume !== 2) fail(`${where}: żaden koniec nie leży w Tomie II`);
    if (from.id === to.id) fail(`${where}: hasło połączone z samym sobą`);
    const ends = SYMMETRIC.has(type) ? [from.id, to.id].sort().join('|') : `${from.id}|${to.id}`;
    const earlier = seen.get(`${type}|${ends}`);
    if (earlier !== undefined) fail(`${where}: powtórzenie wiersza ${earlier}`);
    seen.set(`${type}|${ends}`, index + 1);
    if (a.homonyms.includes(b.id) || a.duplicates.includes(b.id))
      fail(`${where}: to homonimy albo powtórki tego samego hasła; takie pary liczy kod słownika`);
    for (const end of [a, b])
      if (end.canonicalId !== end.id && !SEPARATE_SENSES.has(end.id))
        fail(`${where}: ${end.id} to powtórka hasła ${end.canonicalId}; relację przypina się do pierwszego`);
    if (type === 'acts-on' && a.pos !== 'verb') fail(`${where}: acts-on zaczyna się od czasownika, a to „${a.pos}”`);
    if (type === 'describes' && a.kind !== 'property' && a.kind !== 'inner' && a.kind !== 'state')
      fail(`${where}: describes zaczyna się od cechy, a to „${a.kind}”`);
    if (why !== why.trim() || why.length < 12 || !why.endsWith('.')) fail(`${where}: uzasadnienie nie jest zdaniem`);
    out.push({ type, from: from.id, to: to.id, why });
  });
  return out;
}

// ---------- poprawki ----------

function correctionsOf(volume: Volume, rows: readonly CorrectionRow[]): Correction[] {
  const byId = new Map(volume.entries.map((e) => [e.id, e]));
  const seen = new Set<string>();
  const out: Correction[] = [];
  for (const row of rows) {
    const where = `corrections-${volume.volume} (${row.ref})`;
    const entry = entryOf(row.ref, byId, where);
    if (!entry) continue;
    if (seen.has(entry.id)) fail(`${where}: druga poprawka tego samego hasła`);
    seen.add(entry.id);
    if (row.proposed === entry.romaji) fail(`${where}: propozycja nie różni się od zapisu autora`);
    out.push({
      id: entry.id,
      original: entry.romaji,
      proposed: row.proposed,
      reason: row.reason,
      verification: row.verification,
      exerciseImpact: row.exerciseImpact,
      applied: { shownAsNote: true, acceptedInAnswers: true, usedForSpeech: row.usedForSpeech },
    });
  }
  return out.sort((x, y) => x.id.localeCompare(y.id));
}

// ---------- całość ----------

const tom1 = readVolume(1);
const tom2 = readVolume(2);
const draft = (volume: Volume, rules: SenseRules, corrections: readonly CorrectionRow[]): AnnotationFile => ({
  schemaVersion: 1,
  volume: volume.volume,
  senses: sensesOf(volume, rules),
  relations: [],
  corrections: correctionsOf(volume, corrections),
});
const file1 = draft(tom1, SENSES_1, CORRECTIONS_1);
const file2 = draft(tom2, SENSES_2, CORRECTIONS_2);

// Homonimy, powtórki i identyfikator wiodący liczy ten sam kod, z którego korzysta gra.
// Tom I jest sprawdzany sam, bo tak działa bez DLC; Tom II zawsze razem z Tomem I.
const ids1 = new Map(tom1.entries.map((e) => [e.id, e]));
const idsBoth = new Map([...tom1.entries, ...tom2.entries].map((e) => [e.id, e]));
file1.relations = relationsOf(1, RELATIONS_1, ids1, buildLexicon(buildCurriculum([tom1]), [file1]));
file2.relations = relationsOf(2, RELATIONS_2, idsBoth, buildLexicon(buildCurriculum([tom1, tom2]), [file1, file2]));

const usedTags = new Set([...file1.senses, ...file2.senses].flatMap((s) => s.tags));
const idleTags = [...TAGS].filter((tag) => !usedTags.has(tag));
if (idleTags.length) fail(`rules.ts: znaczniki, których nie używa żadne hasło: ${idleTags.join(', ')}`);

for (const [file, volume] of [
  [file1, tom1],
  [file2, tom2],
] as const) {
  if (file.senses.length !== volume.entries.length)
    fail(`Tom ${volume.volume}: ${file.senses.length} znaczeń na ${volume.entries.length} haseł`);
  const checked = annotationFileSchema.safeParse(file);
  if (!checked.success) fail(`Tom ${volume.volume}: plik nie przechodzi schematu: ${checked.error.message}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\nNie zapisano niczego. Problemów: ${problems.length}`);
  process.exit(1);
}

const tally = (values: readonly string[]): string =>
  [...values.reduce((map, v) => map.set(v, (map.get(v) ?? 0) + 1), new Map<string, number>())]
    .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
    .map(([name, count]) => `${name} ${count}`)
    .join(', ');

mkdirSync('data/annotations', { recursive: true });
for (const file of [file1, file2]) {
  const path = `data/annotations/tom-${file.volume}.json`;
  // Formatowanie tym samym Prettierem co reszta projektu: plik przechodzi `format:check` i nie zmienia się przy powtórce.
  writeFileSync(path, await format(JSON.stringify(file), { ...(await resolveConfig(path)), filepath: path }));
  console.log(
    `\n${path}: ${file.senses.length} znaczeń, ${file.relations.length} relacji, ${file.corrections.length} poprawek`,
  );
  console.log(`  części mowy: ${tally(file.senses.map((s) => s.pos))}`);
  console.log(`  natura:      ${tally(file.senses.map((s) => s.kind))}`);
  console.log(`  relacje:     ${tally(file.relations.map((r) => r.type))}`);
  for (const c of file.corrections)
    console.log(
      `  poprawka ${c.id}: ${c.original} → ${c.proposed} (${c.verification}${c.applied.usedForSpeech ? '' : ', lektor czyta zapis autora'})`,
    );
}

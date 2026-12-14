/**
 * Pokrycie słownictwa przez świat: które hasła Tomu I mają w grze swój obraz (rzecz, miejsce,
 * czynność, stan nieba), a które istnieją na razie tylko w słowniku. Uruchom: npm run report:world
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildManifest, MANIFESTATION_LABEL } from '../../src/content/base/manifest.ts';
import { buildCurriculum } from '../../src/data/curriculum.ts';
import { volumeSchema } from '../../src/data/schema.ts';
import { annotationFileSchema } from '../../src/lexicon/annotations.ts';
import { buildLexicon } from '../../src/lexicon/lexicon.ts';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const tom1 = volumeSchema.parse(read('data/generated/tom-1.json'));
const lexicon = buildLexicon(buildCurriculum([tom1]), [
  annotationFileSchema.parse(read('data/annotations/tom-1.json')),
]);

const how = new Map<string, string>();
for (const [id, list] of buildManifest()) {
  const sense = lexicon.get(id);
  if (sense && !how.has(sense.canonicalId)) how.set(sense.canonicalId, MANIFESTATION_LABEL[list[0]!.kind]);
}

const KINDS = Object.values(MANIFESTATION_LABEL);
const senses = lexicon.senses.filter((sense) => sense.canonicalId === sense.id);
const rows = tom1.sections.map((section, index) => {
  const number = index + 1;
  const inSection = senses.filter((sense) => sense.entry.section === number);
  const shown = inSection.filter((sense) => how.has(sense.id));
  return {
    number,
    title: section.title,
    total: inSection.length,
    shown: shown.length,
    missing: inSection.filter((s) => !how.has(s.id)),
  };
});
const total = senses.length;
const shown = senses.filter((sense) => how.has(sense.id)).length;
const byKind = KINDS.map((kind) => `${kind}: ${[...how.values()].filter((k) => k === kind).length}`).join(', ');

writeFileSync(
  'reports/WORLD_COVERAGE.md',
  [
    '# Pokrycie słownictwa Tomu I przez świat',
    '',
    `Hasła bez powtórek: ${total}. Swój obraz w świecie ma ${shown} (${Math.round((shown / total) * 100)}%): ${byKind}.`,
    'Pozostałe hasła są w słowniku i w silniku zdań, ale nie mają jeszcze rzeczy, miejsca ani czynności w scenie.',
    'Raport liczy sam kod: miejsca z `BASE_PLACES`, rejestr czynności, słowa nieba i cechy. Nie ocenia jakości obrazu.',
    '',
    '| Dział | Hasła | Z obrazem | Bez obrazu |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.number}. ${r.title} | ${r.total} | ${r.shown} | ${r.total - r.shown} |`),
    '',
    '## Hasła bez obrazu',
    '',
    ...rows.flatMap((r) => [
      `### ${r.number}. ${r.title}`,
      '',
      r.missing.length
        ? r.missing.map((s) => `${s.base} (${s.polish.toLowerCase()})`).join(', ')
        : 'Wszystkie mają obraz.',
      '',
    ]),
  ].join('\n'),
);
console.log(`Świat pokazuje ${shown} z ${total} haseł Tomu I (${byKind}).`);

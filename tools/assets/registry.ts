/** Audyt licencji i tabela rejestru. Uruchom: npm run assets:registry */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { registrySchema } from '../../src/data/assets.ts';
import { volumeSchema } from '../../src/data/schema.ts';

const registry = registrySchema.parse(JSON.parse(readFileSync('assets/registry.json', 'utf8')));
const words = new Map(
  [1, 2].flatMap((n) =>
    volumeSchema
      .parse(JSON.parse(readFileSync(`data/generated/tom-${n}.json`, 'utf8')))
      .entries.map((e) => [e.id, e.romaji] as const),
  ),
);
const problems: string[] = [];
const ids = new Set<string>();
for (const a of registry.assets) {
  if (ids.has(a.id)) problems.push(`${a.id}: powtórzony identyfikator`);
  ids.add(a.id);
  if (a.file && !existsSync(a.file)) problems.push(`${a.id}: brak pliku ${a.file}`);
  for (const w of a.vocabulary) if (!words.has(w)) problems.push(`${a.id}: nieznane hasło ${w}`);
}
// Każdy model w aplikacji musi być w rejestrze.
const registered = new Set(registry.assets.map((a) => a.file));
for (const f of readdirSync('public/assets/models'))
  if (!registered.has(`public/assets/models/${f}`)) problems.push(`${f}: model spoza rejestru`);

const size = (b: number | null) =>
  b === null ? 'nie podano' : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1e3).toFixed(0)} kB`;
writeFileSync(
  'docs/ASSET_REGISTER.md',
  [
    '# Rejestr zasobów',
    '',
    `Plik generowany z \`assets/registry.json\`. Licencje sprawdzone na stronach źródłowych ${registry.checkedOn}.`,
    '',
    'Status: **optimized** = gotowe w aplikacji, **candidate** = sprawdzone i wybrane, ale niepobrane.',
    '',
    '| Nazwa | Źródło | Licencja | Rozmiar | Format | Przeznaczenie | Słownictwo | Status |',
    '|---|---|---|---|---|---|---|---|',
    ...registry.assets.map(
      (a) =>
        `| ${a.name} | ${a.url ? `[${a.origin}](${a.url})` : 'własna fabryka'} | ${a.license} | ${size(a.bytes)} | ${a.formats.join(', ')} | ${a.purpose} | ${a.vocabulary.map((w) => words.get(w)).join(', ') || '—'} | ${a.status} |`,
    ),
    '',
    '## Poly Pizza',
    '',
    'Większość japońskich modeli (torii, bonsai, pokój) ma tam licencję CC-BY 3.0, a część wyników nie podaje licencji. Przed użyciem każdy model wymaga osobnego wpisu z autorem; modele bez licencji są wykluczone.',
    '',
  ].join('\n'),
);
console.log(`${registry.assets.length} zasobów, problemy: ${problems.length}`);
problems.forEach((p) => console.error(`✗ ${p}`));
process.exit(problems.length ? 1 : 0);

/**
 * Kontrola gotowych modeli: walidator Khronos na plikach surowych, a na zoptymalizowanych
 * zgodność ze specyfikacją i z oryginałem. Uruchom: npm run assets:validate
 */
import { readFileSync, readdirSync } from 'node:fs';
import { validateBytes } from 'gltf-validator';
import { volumeSchema } from '../../src/data/schema.ts';
import { createIO, measure, type AssetSpec } from './io.ts';

const NAME = /^kt_[a-z]+(_[a-z0-9]+)+$/;
const specs = new Map<string, AssetSpec>();
for (const file of readdirSync('assets/specs'))
  for (const spec of (JSON.parse(readFileSync(`assets/specs/${file}`, 'utf8')) as { assets: AssetSpec[] }).assets)
    specs.set(spec.id, spec);
const vocabulary = new Set(
  [1, 2].flatMap((n) =>
    volumeSchema.parse(JSON.parse(readFileSync(`data/generated/tom-${n}.json`, 'utf8'))).entries.map((e) => e.id),
  ),
);

const io = await createIO();
let failed = false;
for (const [id, spec] of specs) {
  const problems: string[] = [];
  if (!NAME.test(id)) problems.push('nazwa poza standardem');
  for (const word of spec.vocabulary) if (!vocabulary.has(word)) problems.push(`nieznane hasło ${word}`);

  const khronos = await validateBytes(new Uint8Array(readFileSync(`assets/raw/${id}.glb`)));
  if (khronos.issues.numErrors) problems.push(`walidator Khronos: ${khronos.issues.numErrors} błędów`);

  const raw = measure(await io.read(`assets/raw/${id}.glb`));
  const done = measure(await io.read(`public/assets/models/${id}.glb`));
  // Blender: x, y (głębokość), z (wysokość) → glTF: x, y (wysokość), z (głębokość)
  const wanted = [spec.size[0], spec.size[2], spec.size[1]];
  done.size.forEach((value, i) => {
    const target = wanted[i] ?? 0;
    if (Math.abs(value - target) > Math.max(target * 0.06, 0.012))
      problems.push(`wymiar ${'xyz'[i]}: ${value.toFixed(3)} zamiast ${target}`);
    if (Math.abs(value - (raw.size[i] ?? 0)) > 0.002) problems.push('optymalizacja zmieniła wymiary');
  });
  if (Math.abs(done.ground) > 0.002) problems.push(`podstawa na ${done.ground.toFixed(3)} m`);
  if (done.triangles > spec.maxTriangles) problems.push(`${done.triangles} trójkątów > ${spec.maxTriangles}`);
  if (done.parts.join() !== raw.parts.join()) problems.push('zgubione części ruchome');
  if (done.materials.some((m) => !m.startsWith('mat_'))) problems.push('materiał spoza palety');

  failed ||= problems.length > 0;
  console.log(
    `${problems.length ? '✗' : '✓'} ${id} · ${done.triangles} trójkątów · ${done.parts.length} części${problems.length ? ` · ${problems.join('; ')}` : ''}`,
  );
}
process.exit(failed ? 1 : 0);

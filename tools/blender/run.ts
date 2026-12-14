/** Uruchamia fabrykę modeli w Blenderze bez okna. Uruchom: npm run assets:forge [-- plik-specyfikacji.json] */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const blender = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
if (!existsSync(blender)) throw new Error(`Nie ma Blendera w ${blender}. Podaj ścieżkę w zmiennej BLENDER.`);
const spec = process.argv[2] ?? 'assets/specs/starter.json';
const run = spawnSync(
  blender,
  ['-b', '--factory-startup', '--python-exit-code', '1', '-P', 'tools/blender/forge.py', '--', spec],
  { stdio: 'inherit' },
);
process.exit(run.status ?? 1);

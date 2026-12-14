/** Pobiera słownik kontrolny (ok. 11 MB) i sprawdza sumę. Uruchom: npm run data:jmdict */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const TAG = '3.6.2+20261208010459';
const FILE = `jmdict-eng-${TAG}.json.tgz`;
const SHA256 = 'e7c338cdec0beea69fc26d6274a41ad9db1a94719ad9b3285df9f2efd41419d0';
const DIR = '.cache/jmdict';

const response = await fetch(
  `https://github.com/scriptin/jmdict-simplified/releases/download/${encodeURIComponent(TAG)}/${encodeURIComponent(FILE)}`,
);
if (!response.ok) throw new Error(`Pobieranie nie powiodło się: ${response.status}`);
const archive = Buffer.from(await response.arrayBuffer());
const sum = createHash('sha256').update(archive).digest('hex');
if (sum !== SHA256) throw new Error(`Suma się nie zgadza: ${sum}`);
mkdirSync(DIR, { recursive: true });
writeFileSync(`${DIR}/${FILE}`, archive);
execFileSync('tar', ['-xzf', FILE], { cwd: DIR, stdio: 'inherit' });
console.log(`Słownik gotowy w ${DIR}`);

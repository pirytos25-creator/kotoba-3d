/**
 * Test syntezy: głosy Windows → nagranie → lokalny Whisper → porównanie wymowy.
 * Dowodzi zrozumiałości i poprawnych głosek. NIE sprawdza akcentu tonalnego ani naturalności.
 * Uruchom: npm run speech:verify (kilkanaście minut na procesorze; --reuse liczy z ostatniego odsłuchu)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kanaKey } from '../../src/language/romaji.ts';
import { loadTokenizer, readingKey } from '../language/kuromoji.ts';

const CASES = 'tools/speech/cases.json';
const WAV = '.cache/speech/wav';
const HEARD = '.cache/speech/heard.json';
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' });

if (!process.argv.includes('--reuse')) {
  rmSync(WAV, { recursive: true, force: true });
  run('powershell', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    'tools/speech/synthesize.ps1',
    '-Cases',
    resolve(CASES),
    '-Out',
    resolve(WAV),
  ]);
  run('python', ['tools/speech/transcribe.py', WAV, HEARD]);
}

const cases = JSON.parse(readFileSync(CASES, 'utf8')) as { id: string; text: string; kana: string }[];
const heard = JSON.parse(readFileSync(HEARD, 'utf8')) as Record<string, string>;
const tokenizer = await loadTokenizer();
const rows: string[] = [];
const bare = (s: string) => s.replace(/[。、？！?!.,\s]/g, '');
const score: Record<string, { ok: number; sameText: number; different: number }> = {};
for (const [key, text] of Object.entries(heard)) {
  const [voice = '', id = ''] = key.split('--');
  const item = cases.find((c) => c.id === id);
  if (!item) continue;
  const got = readingKey(tokenizer, text);
  const ok = got === kanaKey(item.kana);
  const s = (score[voice] ??= { ok: 0, sameText: 0, different: 0 });
  // Ten sam tekst, ale słownik czyta kanji inaczej (nan/nani, nihon/nippon): z zapisu nie da się rozstrzygnąć.
  const sameText = !ok && bare(text) === bare(item.text);
  s[ok ? 'ok' : sameText ? 'sameText' : 'different']++;
  rows.push(
    `| ${voice} | ${id} | ${item.text} | ${text} | ${ok ? 'zgodne' : sameText ? 'ten sam tekst, czytanie kanji nierozstrzygnięte' : `**usłyszane inaczej**: ${got}`} |`,
  );
}
writeFileSync(
  'reports/SPEECH_VERIFICATION.md',
  [
    '# Test japońskiej syntezy mowy',
    '',
    'Głosy Windows → nagranie → lokalny Whisper large-v3-turbo → porównanie odczytanych głosek.',
    '',
    'Zakres: głoski i zrozumiałość. **Nie sprawdzono akcentu tonalnego** (np. różnicy między „hashi” most i pałeczki) ani naturalności. Do tego potrzebny jest słuchacz znający japoński albo słownik akcentów.',
    '',
    '| Głos | Zgodna wymowa | Ten sam tekst, czytanie nierozstrzygnięte | Usłyszane inaczej |',
    '|---|---|---|---|',
    ...Object.entries(score).map(([v, s]) => `| ${v} | ${s.ok} | ${s.sameText} | ${s.different} |`),
    '',
    '| Głos | Próba | Tekst | Co usłyszał Whisper | Wynik |',
    '|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n'),
);
console.log(score);

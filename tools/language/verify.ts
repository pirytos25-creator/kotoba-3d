/**
 * Weryfikacja haseł słownikiem JMdict. Wynik to osobne metadane i raport:
 * nic nie trafia do ocenianego materiału i nic nie jest w nim zmieniane.
 * Uruchom: npm run data:verify
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { volumeSchema, type Entry } from '../../src/data/schema.ts';
import { kanaKey, romajiKey, romajiToKana, spellingVariants } from '../../src/language/romaji.ts';

interface JmWord {
  id: string;
  kanji: { text: string; common: boolean }[];
  kana: { text: string; common: boolean; appliesToKanji: string[] }[];
  sense: { partOfSpeech: string[]; gloss: { text: string }[] }[];
}

const CACHE = '.cache/jmdict';
const dictFile = existsSync(CACHE) && readdirSync(CACHE).find((f) => /^jmdict-eng-[\d.]+\.json$/.test(f));
if (!dictFile) {
  console.error('Brak słownika. Najpierw: npm run data:jmdict');
  process.exit(1);
}
const dict = JSON.parse(readFileSync(`${CACHE}/${dictFile}`, 'utf8')) as {
  version: string;
  dictDate: string;
  words: JmWord[];
};
const index = new Map<string, JmWord[]>();
for (const w of dict.words)
  for (const key of new Set(w.kana.map((k) => kanaKey(k.text)))) index.set(key, [...(index.get(key) ?? []), w]);

const GROUP_TAG = { G1: /^v5/, G2: /^v1/, G3: /^(vs|vk)/ } as const;
const isCommon = (w: JmWord) => w.kanji.some((k) => k.common) || w.kana.some((k) => k.common);
const tags = (w: JmWord) => [...new Set(w.sense.flatMap((s) => s.partOfSpeech))];

type Status = 'found' | 'found-by-last-word' | 'phrase' | 'not-found';

function lookup(e: Entry) {
  const issues: string[] = [];
  const main = e.romajiVariants[0] ?? e.romaji;
  let status: Status = 'found';
  let words = index.get(romajiKey(main)) ?? [];
  const lastWord = main.split(' ').at(-1) ?? main;
  if (!words.length && / suru$/.test(main)) words = index.get(romajiKey(main.replace(/ suru$/, ''))) ?? [];
  if (!words.length && main.includes(' ')) {
    status = e.group && e.group !== 'adj' && index.has(romajiKey(lastWord)) ? 'found-by-last-word' : 'phrase';
    if (status === 'found-by-last-word') words = index.get(romajiKey(lastWord)) ?? [];
  } else if (!words.length) status = 'not-found';

  if (e.kanjiHint && status === 'found') {
    const hinted = words.filter((w) => w.kanji.some((k) => k.text === e.kanjiHint));
    if (hinted.length) words = hinted;
    else issues.push(`wskazówka „${e.kanjiHint}” nie jest zapisem słowa „${main}” w JMdict`);
  }
  if (e.group && e.group !== 'adj' && words.length) {
    const ok = words.some((w) => tags(w).some((t) => GROUP_TAG[e.group as 'G1'].test(t)));
    if (!ok) issues.push(`grupa ${e.group} niezgodna z JMdict (${[...new Set(words.flatMap(tags))].join(', ')})`);
  }
  if (status === 'not-found' || (status === 'phrase' && !e.group)) {
    const hits = spellingVariants(main).filter((v) =>
      (index.get(romajiKey(v)) ?? []).some((w) => isCommon(w) || main.includes(' ')),
    );
    if (hits.length) issues.push(`brak w JMdict; podobna pisownia: ${hits.join(', ')}`);
    else if (status === 'not-found') issues.push('brak w JMdict');
  }
  words = [...words].sort((a, b) => Number(isCommon(b)) - Number(isCommon(a)));
  return { status, words, issues };
}

const entries = [1, 2].flatMap(
  (n) => volumeSchema.parse(JSON.parse(readFileSync(`data/generated/tom-${n}.json`, 'utf8'))).entries,
);
const metadata: Record<string, unknown> = {};
const counts: Record<string, number> = {};
const suspicious: string[] = [];
const ambiguous: string[] = [];
for (const e of entries) {
  const { status, words, issues } = lookup(e);
  counts[status] = (counts[status] ?? 0) + 1;
  const common = words.filter(isCommon);
  metadata[e.id] = {
    status,
    kanaFromRomaji: romajiToKana(e.romajiVariants[0] ?? e.romaji),
    ambiguous: !e.kanjiHint && status === 'found' && common.length > 1,
    candidates: words.slice(0, 5).map((w) => ({
      jmdictId: w.id,
      kanji: w.kanji[0]?.text ?? null,
      kana: w.kana[0]?.text,
      common: isCommon(w),
      partOfSpeech: tags(w),
      english: w.sense[0]?.gloss.slice(0, 3).map((g) => g.text) ?? [],
    })),
  };
  const label = `${e.id} · ${e.romaji}${e.kanjiHint ? ` (${e.kanjiHint})` : ''} — ${e.polish}`;
  for (const i of issues) suspicious.push(`- ${label}: ${i}`);
  if (!e.kanjiHint && status === 'found' && common.length > 1)
    ambiguous.push(
      `- ${label}: ${common
        .map((w) => `${w.kanji[0]?.text ?? w.kana[0]?.text} = ${w.sense[0]?.gloss[0]?.text}`)
        .slice(0, 6)
        .join('; ')}`,
    );
}

// Romaji Tomu II a kana z listy generatora (autorskie źródło, niezależne od PDF).
const generator = JSON.parse(readFileSync('sources/reference/tom-2-generator.json', 'utf8')) as {
  cards: { pl: string; jp: string; kana?: string; kanji?: string }[];
};
const kanaMismatch = generator.cards
  .filter((c) => c.kana && !/[（(/～~・]/.test(c.kana + c.jp))
  .filter((c) => kanaKey(c.kana ?? '').replace(/[^ぁ-ん]/g, '') !== romajiKey(c.jp));

const license =
  'JMdict © Electronic Dictionary Research and Development Group, CC BY-SA 4.0, przez scriptin/jmdict-simplified';
writeFileSync(
  'data/generated/lexical-metadata.json',
  JSON.stringify({ schemaVersion: 1, license, dictDate: dict.dictDate, entries: metadata }, null, 1) + '\n',
);
writeFileSync(
  'reports/LINGUISTIC_VERIFICATION.md',
  [
    '# Weryfikacja językowa (JMdict)',
    '',
    `Słownik: jmdict-simplified ${dict.version}, stan z ${dict.dictDate}. ${license}.`,
    '',
    'To podejrzenia do przejrzenia, nie wyroki. Materiał źródłowy nie został zmieniony. Zgodność ze słownikiem nie dowodzi poprawności wymowy ani naturalności zdań.',
    '',
    '| Wynik | Hasła |',
    '|---|---|',
    ...Object.entries(counts).map(([k, v]) => `| ${k} | ${v} |`),
    '',
    `Kana z listy generatora niezgodna z romaji: ${kanaMismatch.length}`,
    ...kanaMismatch.map((c) => `- ${c.jp} / ${c.kana} — ${c.pl}`),
    '',
    `## Do sprawdzenia (${suspicious.length})`,
    '',
    ...suspicious,
    '',
    `## Homonimy bez wskazówki kanji (${ambiguous.length})`,
    '',
    'Samo romaji nie wystarcza tu do wyboru zapisu kanji ani akcentu dla syntezy mowy.',
    '',
    ...ambiguous,
    '',
  ].join('\n'),
);
console.log(
  JSON.stringify({
    counts,
    suspicious: suspicious.length,
    ambiguous: ambiguous.length,
    kanaMismatch: kanaMismatch.length,
  }),
);

/**
 * Pokrycie zdań autora przez silnik zdań. Każde zdanie z dokumentu przechodzi przez `parse`
 * (czy silnik je rozumie) i przez `run` na sucho w mieszkaniu (co silnik by z nim zrobił).
 * Wynik: reports/SENTENCE_ENGINE.md. Niczego nie zmienia w danych.
 * Uruchom: node tools/report/sentence-coverage.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BASE_ACTIONS, BASE_SITUATIONAL } from '../../src/content/base/actions.ts';
import { HOME_ARCHETYPES, HOME_SCENE } from '../../src/content/base/home.ts';
import { BASE_PROPERTIES } from '../../src/content/base/properties.ts';
import { BASE_SKY_WORDS } from '../../src/content/base/sky.ts';
import { buildCurriculum } from '../../src/data/curriculum.ts';
import { volumeSchema, type Sentence, type Volume } from '../../src/data/schema.ts';
import { annotationFileSchema, type AnnotationFile } from '../../src/lexicon/annotations.ts';
import { buildLexicon } from '../../src/lexicon/lexicon.ts';
import type { Run, SentenceEngine } from '../../src/semantics/contract.ts';
import { createSentenceEngine } from '../../src/semantics/engine.ts';
import { STRUCTURAL } from '../../src/semantics/structural.ts';
import { createEventBus } from '../../src/sim/events.ts';
import { Simulation } from '../../src/sim/simulation.ts';

const volume = (n: 1 | 2): Volume =>
  volumeSchema.parse(JSON.parse(readFileSync(`data/generated/tom-${n}.json`, 'utf8')));
const annotations = (n: 1 | 2): AnnotationFile[] => {
  const path = `data/annotations/tom-${n}.json`;
  return existsSync(path) ? [annotationFileSchema.parse(JSON.parse(readFileSync(path, 'utf8')))] : [];
};

/**
 * Uwagi do zdań autora, w których silnik widzi słowo bardzo podobne do hasła. To ocena narzędzia,
 * nie człowieka: propozycje do data/review/proposals.json, o każdej decyduje autor. Klucz: identyfikator zdania.
 */
const REMARKS: Readonly<Record<string, string>> = {
  't2-s0168': '„koodo” (kod) to poprawne słowo zapożyczone; raczej brak hasła niż literówka',
  't2-s0183': '„kaado” (karta) to poprawne słowo zapożyczone; raczej brak hasła niż literówka',
  't2-s0222': '„oto” (dźwięk) to poprawne słowo; raczej brak hasła niż literówka',
};

/** Trzy różne powody, dla których silnik zgłasza błąd w zdaniu autora. */
function split(errors: readonly Row[]): { outside: Row[]; similar: Row[]; gaps: Row[] } {
  const kinds = (row: Row): string[] => row.run.parse.issues.map((i) => i.kind);
  const similar = errors.filter((r) => kinds(r).includes('spelling'));
  const outside = errors.filter(
    (r) => !similar.includes(r) && kinds(r).every((k) => k === 'unknown-word' || k === 'other-volume'),
  );
  const gaps = errors.filter((r) => !similar.includes(r) && !outside.includes(r));
  return { outside, similar, gaps };
}

const tom1 = volume(1);
const tom2 = volume(2);
const annotated = existsSync('data/annotations/tom-1.json');
const lexicon1 = buildLexicon(buildCurriculum([tom1]), annotations(1));
const lexiconBoth = buildLexicon(buildCurriculum([tom1, tom2]), [...annotations(1), ...annotations(2)]);
const options = { situational: BASE_SITUATIONAL, properties: BASE_PROPERTIES, sky: BASE_SKY_WORDS };
const engine1 = createSentenceEngine({ lexicon: lexicon1, ...options });
const engineBoth = createSentenceEngine({ lexicon: lexiconBoth, ...options });
const sim = new Simulation({
  scene: HOME_SCENE,
  archetypes: HOME_ARCHETYPES,
  actions: BASE_ACTIONS,
  bus: createEventBus(),
});
const context = { actor: 'resident', selected: null, focusRoom: null, history: [] };

interface Row {
  sentence: Sentence;
  run: Run;
}
const analyse = (engine: SentenceEngine, sentences: readonly Sentence[]): Row[] =>
  sentences.map((sentence) => ({ sentence, run: engine.run(sentence.romaji, sim, context, { dryRun: true }) }));

const count = <T extends string>(rows: readonly Row[], key: (row: Row) => T): Map<T, number> => {
  const out = new Map<T, number>();
  for (const row of rows) out.set(key(row), (out.get(key(row)) ?? 0) + 1);
  return out;
};
const OUTCOME_LABEL: Readonly<Record<Run['outcome']['status'], string>> = {
  executed: 'wykonuje w mieszkaniu',
  already: 'wykonuje (świat już jest w tym stanie)',
  true: 'sprawdza: prawda',
  false: 'sprawdza: fałsz',
  answered: 'odpowiada na pytanie',
  understood: 'rozumie, nic do wykonania',
  situational: 'rozumie, czasownik ma osobną sytuację',
  'not-executable': 'rozumie, w mieszkaniu niewykonalne',
  'language-error': 'zgłasza błąd języka',
  unsupported: 'konstrukcja nieobsługiwana',
};
const cell = (text: string): string => text.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function section(title: string, rows: readonly Row[]): string[] {
  const total = rows.length;
  const parse = count(rows, (r) => r.run.parse.status);
  const outcome = count(rows, (r) => r.run.outcome.status);
  const ok = parse.get('ok') ?? 0;
  const executed = (outcome.get('executed') ?? 0) + (outcome.get('already') ?? 0);
  const checked = (outcome.get('true') ?? 0) + (outcome.get('false') ?? 0) + (outcome.get('answered') ?? 0);
  const out: string[] = [`## ${title}`, ''];
  out.push(
    `Zdań: **${total}**. Zrozumianych (\`parse.status = ok\`): **${ok}** (${((100 * ok) / total).toFixed(1)}%).`,
  );
  out.push(
    `Wykonywanych w mieszkaniu: **${executed}**. Sprawdzanych ze stanem świata albo z odpowiedzią: **${checked}**.`,
    '',
  );
  out.push('| Wynik analizy | Zdań |', '| --- | ---: |');
  for (const status of ['ok', 'unsupported', 'language-error'] as const)
    out.push(`| ${status} | ${parse.get(status) ?? 0} |`);
  const parts = split(rows.filter((r) => r.run.parse.status === 'language-error'));
  out.push(`| w tym: słowo spoza haseł | ${parts.outside.length} |`);
  out.push(`| w tym: słowo bardzo podobne do hasła | ${parts.similar.length} |`);
  out.push(`| w tym: brak w silniku | ${parts.gaps.length} |`);
  out.push('', '| Co silnik robi ze zdaniem | Zdań |', '| --- | ---: |');
  for (const [status, label] of Object.entries(OUTCOME_LABEL) as Array<[Run['outcome']['status'], string]>)
    if (outcome.get(status)) out.push(`| ${label} (\`${status}\`) | ${outcome.get(status)} |`);

  const done = rows.filter((r) => r.run.outcome.status === 'executed' || r.run.outcome.status === 'already');
  if (done.length) {
    out.push('', '### Zdania wykonywane', '', '| Zdanie | Czynność |', '| --- | --- |');
    for (const { sentence, run } of done)
      out.push(
        `| ${cell(sentence.romaji)} | ${run.outcome.status === 'executed' || run.outcome.status === 'already' ? run.outcome.requests.map((q) => [q.action, q.object, q.target, q.room].filter(Boolean).join(' ')).join(' → ') : ''} |`,
      );
  }
  const unsupported = rows.filter((r) => r.run.parse.status === 'unsupported');
  if (unsupported.length) {
    out.push(
      '',
      '### Niezrozumiane: konstrukcja poza obsługiwanym podzbiorem',
      '',
      '| Zdanie | Tłumaczenie autora | Powód |',
      '| --- | --- | --- |',
    );
    for (const { sentence, run } of unsupported)
      out.push(`| ${cell(sentence.romaji)} | ${cell(sentence.polish)} | ${cell(run.parse.reason ?? '')} |`);
  }
  const errors = rows.filter((r) => r.run.parse.status === 'language-error');
  const { outside, similar, gaps } = split(errors);
  const words = (row: Row, kind: string): string =>
    row.run.parse.issues
      .filter((i) => i.kind === kind)
      .map((i) => `«${row.sentence.romaji.slice(i.start, i.end)}»`)
      .join(', ');
  if (outside.length) {
    out.push('', '### Niezrozumiane: słowo spoza haseł', '');
    out.push(
      'Autor użył w zdaniu słowa, którego nie ma wśród haseł aktywnych tomów ani w tabeli słów strukturalnych silnika. Graczowi silnik zgłosiłby tu nieznane słowo. To nie jest błąd gramatyki: do decyzji autora, czy słowo ma zostać hasłem.',
      '',
    );
    out.push('| Zdanie | Tłumaczenie autora | Słowo spoza haseł |', '| --- | --- | --- |');
    for (const row of outside)
      out.push(`| ${cell(row.sentence.romaji)} | ${cell(row.sentence.polish)} | ${cell(words(row, 'unknown-word'))} |`);
  }
  if (similar.length) {
    out.push('', '### Do decyzji autora: słowo bardzo podobne do hasła (propozycje do data/review/proposals.json)', '');
    out.push(
      'Silnik nie zna słowa, ale zna hasło pisane prawie tak samo (różnica długiej samogłoski albo podwójnej spółgłoski). To albo literówka w zdaniu, albo poprawne słowo spoza haseł. Silnik niczego w danych nie zmienia; o każdej pozycji decyduje autor.',
      '',
    );
    out.push('| Id | Zdanie | Słowo w zdaniu | Podobne hasło | Uwaga narzędzia |', '| --- | --- | --- | --- | --- |');
    for (const row of similar)
      out.push(
        `| ${row.sentence.id} | ${cell(row.sentence.romaji)} | ${cell(words(row, 'spelling'))} | ${cell(
          row.run.parse.issues
            .filter((i) => i.kind === 'spelling')
            .map((i) => i.suggestion ?? 'kilka możliwych')
            .join(', '),
        )} | ${cell(REMARKS[row.sentence.id] ?? '')} |`,
      );
  }
  if (gaps.length) {
    out.push('', '### Niezrozumiane: brak w silniku', '');
    out.push(
      'Zdanie autora z definicji nie jest błędne, a silnik zgłasza w nim błąd budowy. Każdy wiersz to usterka silnika do naprawy.',
      '',
    );
    out.push('| Zdanie | Tłumaczenie autora | Co zgłasza silnik |', '| --- | --- | --- |');
    for (const row of gaps)
      out.push(
        `| ${cell(row.sentence.romaji)} | ${cell(row.sentence.polish)} | ${cell(row.run.parse.issues.map((i) => `${i.kind}: ${i.message}`).join('; '))} |`,
      );
  }
  out.push('');
  return out;
}

const rows1 = analyse(engine1, tom1.sentences);
const rows2 = analyse(engineBoth, tom2.sentences);

const helpers = new Map<string, { polish: string; uses: number }>();
for (const { run } of rows1)
  for (const aux of run.auxiliary)
    helpers.set(aux.romaji, { polish: aux.polish, uses: (helpers.get(aux.romaji)?.uses ?? 0) + 1 });
const fromSentences = new Set(STRUCTURAL.filter((word) => word.fromSentences).map((word) => word.romaji));

const report: string[] = [
  '# Silnik zdań: pokrycie zdań autora',
  '',
  'Plik tworzy `node tools/report/sentence-coverage.ts`. Nie edytuj go ręcznie.',
  '',
  `Słownik: ${annotated ? 'z adnotacjami (`data/annotations`)' : 'bez adnotacji (sam dokument)'}. Scena próby: mieszkanie (\`HOME_SCENE\`), postać \`resident\`, nic nie jest zaznaczone, każde zdanie uruchamiane na sucho (\`dryRun\`).`,
  '',
  '„Rozumie” znaczy: analiza zakończona statusem `ok`, czyli silnik zbudował ramę znaczeniową albo rozpoznał zwrot. Nie znaczy to, że ktokolwiek sprawdził naturalność zdania: to umie ocenić tylko człowiek.',
  '',
  ...section('Tom I (słownik: sam Tom I)', rows1),
  ...section('Tom II (słownik: oba tomy)', rows2),
  '## Słowa pomocnicze w zdaniach Tomu I',
  '',
  'Słowa, których nie ma wśród haseł Tomu I, a które silnik zna z własnej tabeli (`src/semantics/structural.ts`). Są pokazywane z tłumaczeniem i nigdy nie są oceniane. Gwiazdka: słowo niestrukturalne, wzięte wprost ze zdań autora.',
  '',
  '| Słowo | Znaczenie | W ilu zdaniach |',
  '| --- | --- | ---: |',
  ...[...helpers]
    .sort((a, b) => b[1].uses - a[1].uses || a[0].localeCompare(b[0]))
    .map(([romaji, h]) => `| ${romaji}${fromSentences.has(romaji) ? ' \\*' : ''} | ${cell(h.polish)} | ${h.uses} |`),
  '',
];

mkdirSync('reports', { recursive: true });
writeFileSync('reports/SENTENCE_ENGINE.md', report.join('\n'));

const summary = (name: string, rows: readonly Row[]): string => {
  const parse = count(rows, (r) => r.run.parse.status);
  const outcome = count(rows, (r) => r.run.outcome.status);
  const { outside, similar, gaps } = split(rows.filter((r) => r.run.parse.status === 'language-error'));
  return `${name}: ${rows.length} zdań; ok ${parse.get('ok') ?? 0}, unsupported ${parse.get('unsupported') ?? 0}, language-error ${parse.get('language-error') ?? 0} (słowo spoza haseł ${outside.length}, słowo podobne do hasła ${similar.length}, brak w silniku ${gaps.length}); wykonywane ${(outcome.get('executed') ?? 0) + (outcome.get('already') ?? 0)}`;
};
console.log(summary('Tom I', rows1));
console.log(summary('Tom II', rows2));
if (process.argv.includes('--list'))
  for (const { sentence, run } of [...rows1, ...(process.argv.includes('--tom2') ? rows2 : [])])
    if (run.parse.status !== 'ok')
      console.log(
        `${sentence.id} ${run.parse.status} | ${sentence.romaji} | ${run.parse.reason ?? run.parse.issues.map((i) => `${i.kind}:${sentence.romaji.slice(i.start, i.end)}`).join(',')}`,
      );
console.log('Zapisano reports/SENTENCE_ENGINE.md');

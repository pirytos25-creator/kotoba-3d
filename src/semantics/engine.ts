import type { EngineOptions, SentenceEngine } from './contract.ts';
import { execute, toParse, type Deps } from './execute.ts';
import { createGenerator } from './generate.ts';
import { analyze } from './grammar.ts';
import { buildIndex } from './lexical.ts';

/**
 * Silnik zdań: romaji → tokeny → rama → czynność w świecie, i z powrotem.
 * Deterministyczny i lokalny. Indeks wszystkich form powstaje raz, tutaj.
 *
 *   tokenizer.ts  tekst → słowa → tokeny (najdłuższe dopasowanie, pisownia)
 *   lexical.ts    indeks form: hasła, odmiana, słowa strukturalne, błędne formy
 *   grammar.ts    tokeny → frazy, orzeczenia, ramy; nazwane błędy języka
 *   execute.ts    rama → scena: wykonanie, sprawdzenie, odpowiedź
 *   time.ts       zegar i niebo: pytania, stwierdzenia i polecenia z porą
 *   generate.ts   świat → zdanie
 */
export function createSentenceEngine(options: EngineOptions): SentenceEngine {
  const index = buildIndex(options.lexicon);
  const inactive = options.inactive ? buildIndex(options.inactive) : null;
  const deps: Deps = {
    index,
    situational: new Map((options.situational ?? []).map((s) => [s.verb, s.shownIn])),
    properties: options.properties ?? [],
    sky: options.sky ?? [],
  };
  const read = (text: string) => analyze(text, index, inactive);
  const generator = createGenerator(deps, read);
  return {
    parse: (text) => toParse(read(text)),
    run: (text, sim, context, runOptions = {}) => execute(read(text), sim, context, runOptions, deps),
    describe: generator.describe,
    describeState: generator.describeState,
    describeSky: generator.describeSky,
    suggest: generator.suggest,
  };
}

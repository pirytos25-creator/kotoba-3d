import kuromoji from 'kuromoji';
import { kanaKey } from '../../src/language/romaji.ts';

type Tokenizer = kuromoji.Tokenizer<kuromoji.IpadicFeatures>;

/** Analizator morfologiczny: tylko narzędzie kontrolne, nie trafia do aplikacji. */
export function loadTokenizer(): Promise<Tokenizer> {
  return new Promise((resolve, reject) =>
    kuromoji
      .builder({ dicPath: 'node_modules/kuromoji/dict' })
      .build((error, tokenizer) => (error ? reject(error) : resolve(tokenizer))),
  );
}

export const readingKey = (tokenizer: Tokenizer, text: string): string =>
  kanaKey(
    tokenizer
      .tokenize(text)
      .map((t) => t.reading ?? t.surface_form)
      .join('')
      .replace(/[。、？！?!.,\s]/g, ''),
  );

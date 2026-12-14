import { kanaKey } from '../language/romaji.ts';
import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import type { Confusion, Memory, Scope } from './contract.ts';
import { inScope } from './scope.ts';
import { particleSenses } from './tables.ts';
import { nearMiss, polishMeanings, romajiAnswers, soundKeys } from './text.ts';

/**
 * Pomyłki gracza policzone z prawdziwych odpowiedzi: pary haseł, które wziął jedno za drugie.
 * Rodzaj pomyłki jest opisem przypuszczalnego powodu, wyprowadzonym z samych haseł; niczego
 * nie ocenia i nie zmienia terminów powtórek.
 */

/** Najmniejsza liczba zmian znaków kana zamieniających jedno słowo w drugie. Służy wyłącznie opisowi pomyłki, nigdy ocenie. */
function kanaDistance(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  let row = y.map((_, at) => at + 1);
  row.unshift(0);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      const swap = (row[j - 1] ?? 0) + (x[i - 1] === y[j - 1] ? 0 : 1);
      next.push(Math.min(swap, (row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1));
    }
    row = next;
  }
  return row[y.length] ?? 0;
}

const isVerb = (s: Sense): boolean => s.pos === 'verb' || s.verbGroup !== null;
const isAdjective = (s: Sense): boolean => s.pos === 'i-adjective' || s.pos === 'na-adjective';
const isParticle = (lexicon: Lexicon, s: Sense): boolean =>
  s.pos === 'particle' || romajiAnswers(s).some((r) => particleSenses(lexicon, r).some((p) => p.id === s.id));

/** Słowa brzmią podobnie: różnią się jednym znakiem kana, a w dłuższych słowach najwyżej dwoma. */
function soundsAlike(a: Sense, b: Sense): boolean {
  return romajiAnswers(a).some((ra) =>
    romajiAnswers(b).some((rb) => {
      const ka = kanaKey(soundKeys(ra).strict);
      const kb = kanaKey(soundKeys(rb).strict);
      if (!ka || !kb) return false;
      const distance = kanaDistance(ka, kb);
      return distance > 0 && distance <= (Math.min([...ka].length, [...kb].length) >= 5 ? 2 : 1);
    }),
  );
}

const overlap = (a: readonly string[], b: readonly string[]): boolean => a.some((x) => b.includes(x));

/** Przypuszczalny powód pomyłki. Kolejność od najmocniejszej przesłanki do najsłabszej. */
export function confusionKind(lexicon: Lexicon, a: Sense, b: Sense): Confusion['kind'] {
  if (isParticle(lexicon, a) && isParticle(lexicon, b)) return 'particle';
  // Ten sam zapis, inne znaczenie: rozróżnia je tylko kontekst.
  if (a.homonyms.includes(b.id) || b.homonyms.includes(a.id)) return 'context';
  // Różnica samej długości głoski (obasan / obaasan) to pomyłka zapisu.
  if (romajiAnswers(a).some((ra) => romajiAnswers(b).some((rb) => nearMiss(ra, rb) !== null))) return 'spelling';
  if (soundsAlike(a, b)) return 'sound';
  const ids = new Set([b.id, ...b.duplicates]);
  const related = [a.id, ...a.duplicates].some((id) =>
    lexicon.relationsOf(id).some((r) => ids.has(r.from) || ids.has(r.to)),
  );
  if (related || overlap(polishMeanings(a.polish), polishMeanings(b.polish))) return 'meaning';
  if (isVerb(a) && isVerb(b)) return 'verb';
  if (isAdjective(a) && isAdjective(b)) return 'adjective';
  // Ta sama podkategoria u autora (dwa owoce, dwa dni tygodnia): pomyłka w obrębie pola znaczeń.
  const sameField = a.volume === b.volume && a.entry.section === b.entry.section && a.entry.topic === b.entry.topic;
  return sameField ? 'meaning' : 'context';
}

export interface ConfusionOptions {
  /** Tylko pary, w których oba hasła należą do zakresu (filtr stanu nauki nie jest brany pod uwagę). */
  scope?: Scope;
  limit?: number;
}

/** Pary mylonych haseł, od najczęstszej. Para A–B i B–A to jedna pomyłka. */
export function findConfusions(memory: Memory, lexicon: Lexicon, options: ConfusionOptions = {}): Confusion[] {
  const pairs = new Map<string, { a: Sense; b: Sense; count: number }>();
  const allowed = (s: Sense): boolean => !options.scope || inScope(s, options.scope);
  for (const [key, record] of Object.entries(memory)) {
    const first = lexicon.get(key);
    if (!first || !allowed(first)) continue;
    for (const [otherKey, count] of Object.entries(record.confusions)) {
      const second = lexicon.get(otherKey);
      if (!second || !allowed(second) || count <= 0 || first.canonicalId === second.canonicalId) continue;
      const [a, b] = first.canonicalId < second.canonicalId ? [first, second] : [second, first];
      const pairKey = `${a.canonicalId}|${b.canonicalId}`;
      const pair = pairs.get(pairKey) ?? { a, b, count: 0 };
      pair.count += count;
      pairs.set(pairKey, pair);
    }
  }
  const sorted = [...pairs.values()].sort(
    (x, y) =>
      y.count - x.count ||
      x.a.canonicalId.localeCompare(y.a.canonicalId) ||
      x.b.canonicalId.localeCompare(y.b.canonicalId),
  );
  return sorted
    .slice(0, options.limit ?? sorted.length)
    .map(({ a, b, count }) => ({ a: a.canonicalId, b: b.canonicalId, count, kind: confusionKind(lexicon, a, b) }));
}

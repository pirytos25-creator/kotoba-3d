import { romajiKey } from '../language/romaji.ts';
import { foldPolish, type Sense } from '../lexicon/lexicon.ts';

/**
 * Tekst odpowiedzi w postaci do porównań. Tu nie ma żadnego liczenia podobieństwa liter:
 * dwa zapisy są równe tylko wtedy, gdy są tym samym słowem.
 */

/** Romaji wpisane przez gracza albo przez autora: małe litery, bez znaków przestankowych. */
export const cleanRomaji = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-zāīūēō' -]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Zapisy, które romaji myli, choć brzmią tak samo: długie „o” pisane „oo” albo „ou”
 * (Tookyoo / Toukyou) i „m” przed b, p, m w starszej transkrypcji (gambatte / ganbatte).
 */
const looseSpelling = (romaji: string): string => romaji.replace(/m(?=[bpm])/g, 'n').replace(/oo/g, 'ou');

/** Sklejenie słów bez gubienia granicy po „n”: „kin en” nie może stać się „kinen”. */
const joinWords = (romaji: string): string =>
  romaji.split(' ').reduce((all, word) => all + (all.endsWith('n') && /^[aiueoy]/.test(word) ? "'" : '') + word, '');

export interface SoundKeys {
  /** Litery bez odstępów: równe znaczy „wpisano dokładnie to”. */
  literal: string;
  /** Klucz brzmienia, ten sam co w słowniku. */
  strict: string;
  /** Klucz po wyrównaniu zapisów długiego „o” i „m/n”. */
  loose: string;
  /** Jak `loose`, ale bez odstępów: „konnichi wa” i „konnichiwa” to jedno. */
  joined: string;
}

// Te same zapisy wracają przy każdej ocenie (lista uznanych odpowiedzi), a klucz brzmienia liczy się długo.
const soundCache = new Map<string, SoundKeys>();
const SOUND_CACHE_LIMIT = 4000;

export function soundKeys(romaji: string): SoundKeys {
  const known = soundCache.get(romaji);
  if (known) return known;
  const clean = cleanRomaji(romaji);
  const keys: SoundKeys = Object.freeze({
    literal: clean.replace(/ /g, ''),
    strict: romajiKey(clean),
    loose: romajiKey(looseSpelling(clean)),
    joined: romajiKey(looseSpelling(joinWords(clean))),
  });
  if (soundCache.size >= SOUND_CACHE_LIMIT) soundCache.clear();
  soundCache.set(romaji, keys);
  return keys;
}

/** Czy dwa zapisy to to samo słowo (różnica najwyżej kosmetyczna). */
export const sameSound = (a: SoundKeys, b: SoundKeys): boolean =>
  a.strict === b.strict || a.loose === b.loose || a.joined === b.joined;

export type NearKind = 'vowel' | 'consonant' | 'n' | 'mixed';

const MACRONS: Record<string, string> = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ee', ō: 'ou' };
const plain = (romaji: string): string =>
  looseSpelling(cleanRomaji(romaji).replace(/[āīūēō]/g, (c) => MACRONS[c] ?? c)).replace(/ /g, '');
const shortVowels = (s: string): string =>
  s
    .replace(/ou/g, 'o')
    .replace(/ei/g, 'e')
    .replace(/([aiueo])\1+/g, '$1');
const singleConsonants = (s: string): string => s.replace(/tch/g, 'ch').replace(/([bcdfghjkmprstwyz])\1/g, '$1');
const plainN = (s: string): string => s.replace(/'/g, '').replace(/nn/g, 'n');

/**
 * Rozpoznaje pomyłkę, która zmienia słowo tylko długością głoski: długa samogłoska, podwojona
 * spółgłoska albo „n” przed samogłoską. To nie jest pobłażliwość: taka odpowiedź pozostaje
 * nieuznana, ale gracz dostaje nazwę tego, co się nie zgadza.
 */
export function nearMiss(answer: string, model: string): { kind: NearKind; shorter: boolean } | null {
  const a = plain(answer);
  const m = plain(model);
  if (!a || !m || a === m) return null;
  const shorter = a.length < m.length;
  if (shortVowels(a) === shortVowels(m)) return { kind: 'vowel', shorter };
  if (singleConsonants(a) === singleConsonants(m)) return { kind: 'consonant', shorter };
  if (plainN(a) === plainN(m)) return { kind: 'n', shorter };
  const all = (s: string): string => plainN(singleConsonants(shortVowels(s)));
  return all(a) === all(m) ? { kind: 'mixed', shorter } : null;
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

/** Zapisy hasła uznawane w odpowiedzi: wszystkie warianty autora, postać bez „na”/„no” i przyjęta poprawka. */
export function romajiAnswers(sense: Sense): string[] {
  const out = [...sense.forms, sense.base];
  if (sense.correction?.applied.acceptedInAnswers) out.push(sense.correction.proposed);
  return unique(out.map(cleanRomaji).filter(Boolean));
}

/** Zapis do pokazania graczowi: wszystkie warianty autora. */
export const displayRomaji = (sense: Sense): string => sense.forms.join(' / ') || sense.entry.romaji;

const withoutBrackets = (polish: string): string => polish.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ');

/**
 * Znaczenia rozdzielone przez autora („Słuchać/Pytać”, „Tak / w ten sposób”), bez treści nawiasów.
 * Służą do wykrywania synonimów: dwa hasła o wspólnym znaczeniu nie mogą być dla siebie błędną odpowiedzią.
 */
export function polishMeanings(polish: string): string[] {
  return unique(withoutBrackets(polish).split(/[/,;]/).map(foldPolish).filter(Boolean));
}

/**
 * Znaczenia razem z dopowiedzeniem w nawiasie. „Być (rzeczy)” i „Być (żywi)” to dla gracza różne
 * pytania, więc tylko hasła o wspólnym znaczeniu w tej postaci są dla siebie inną poprawną odpowiedzią.
 */
export function polishExact(polish: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of polish) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === '/' || ch === ',' || ch === ';')) {
      parts.push(current);
      current = '';
    } else current += ch;
  }
  parts.push(current);
  return unique(parts.map(foldPolish).filter(Boolean));
}

/**
 * Polskie znaczenie do pokazania tam, gdzie pytanie dotyczy japońskiego zapisu. Autor dopisuje
 * czasem zapis w nawiasie („Temat zdania (wa)”, „Niż (yori)”): taki dopisek zdradzałby odpowiedź,
 * więc znika. Pozostałe dopowiedzenia („Być (rzeczy)”) zostają.
 */
export function shownPolish(sense: Sense): string {
  const forms = new Set(
    romajiAnswers(sense).flatMap((a) => [soundKeys(a).strict, ...a.split(' ').map((w) => soundKeys(w).strict)]),
  );
  const reveals = (part: string): boolean =>
    cleanRomaji(part)
      .split(' ')
      .some((word) => word !== '' && forms.has(soundKeys(word).strict));
  const shown = sense.polish
    .replace(/\s*\(([^)]*)\)/g, (whole: string, inner: string) => {
      const kept = inner.split(/[,;]/).filter((part) => !reveals(part));
      return kept.length === inner.split(/[,;]/).length
        ? whole
        : kept.length > 0
          ? ` (${kept.map((k) => k.trim()).join(', ')})`
          : '';
    })
    .trim();
  return shown || sense.polish;
}

/** Odpowiedzi po polsku uznawane za poprawne: każda z alternatyw, całość oraz całość z treścią nawiasów. */
export function polishAnswers(polish: string): string[] {
  return unique([...polishMeanings(polish), foldPolish(withoutBrackets(polish)), foldPolish(polish)].filter(Boolean));
}

/** Skrót („poczt.”, „St. brat”) trudno uczciwie wymagać w odpowiedzi pisanej. */
export const typeablePolish = (polish: string): boolean =>
  !/\p{L}\.(?!\.)/u.test(polish) && polishMeanings(polish).some((m) => m.length >= 2);

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

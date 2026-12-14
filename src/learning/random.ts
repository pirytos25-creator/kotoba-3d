/**
 * Losowość z ziarna. Generator ćwiczeń i plan sesji nie używają Math.random ani zegara:
 * to samo ziarno daje ten sam wynik, więc każde zadanie da się odtworzyć i sprawdzić testem.
 */
export type Rng = () => number;

/** Skrót FNV-1a z dowolnych części: tekst lub liczba → liczba 32-bitowa bez znaku. */
export function hashSeed(...parts: ReadonlyArray<string | number>): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    // Separator części: „ab” + „c” ma dać inny skrót niż „a” + „bc”.
    h ^= 0xff;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: mały generator o dobrym rozkładzie, wystarczający do tasowania opcji. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Liczba całkowita z przedziału domkniętego. */
export const intBetween = (rng: Rng, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));

export const pick = <T>(rng: Rng, items: readonly T[]): T | undefined => items[Math.floor(rng() * items.length)];

/** Tasowanie Fishera–Yatesa na kopii. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

export const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');

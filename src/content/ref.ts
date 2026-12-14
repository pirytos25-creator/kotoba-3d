/**
 * Odwołanie do hasła autora. Treść świata wskazuje hasła wyłącznie identyfikatorem; drugi argument
 * to zapis, którego się spodziewamy, sprawdzany testem z danymi. Dzięki temu pomyłka w numerze
 * (inne słowo pod tym identyfikatorem) wychodzi w `npm test`, a nie w grze.
 */
const expected = new Map<string, string>();

export function w(id: `t${1 | 2}-w${string}`, romaji: string): string {
  const before = expected.get(id);
  if (before !== undefined && before !== romaji)
    throw new Error(`Hasło ${id} opisano raz jako „${before}”, raz jako „${romaji}”`);
  expected.set(id, romaji);
  return id;
}

/** Wszystkie odwołania użyte w załadowanej treści: identyfikator → oczekiwany zapis. */
export const expectedForms = (): ReadonlyMap<string, string> => expected;

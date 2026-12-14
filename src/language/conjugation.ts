export type VerbGroup = 'G1' | 'G2' | 'G3';
export type VerbForm =
  'dictionary' | 'masu' | 'mashita' | 'masen' | 'masenDeshita' | 'te' | 'ta' | 'nai' | 'tai' | 'potential';

interface Stems {
  /** Przed -masu / -tai. */
  i: string;
  te: string;
  ta: string;
  nai: string;
  potential: string;
}

// Końcówka słownikowa → [temat -i, temat -a, temat -e, forma -te, forma -ta]
const GODAN: ReadonlyArray<readonly [string, string, string, string, string, string]> = [
  ['tsu', 'chi', 'ta', 'te', 'tte', 'tta'],
  ['ku', 'ki', 'ka', 'ke', 'ite', 'ita'],
  ['gu', 'gi', 'ga', 'ge', 'ide', 'ida'],
  ['su', 'shi', 'sa', 'se', 'shite', 'shita'],
  ['nu', 'ni', 'na', 'ne', 'nde', 'nda'],
  ['bu', 'bi', 'ba', 'be', 'nde', 'nda'],
  ['mu', 'mi', 'ma', 'me', 'nde', 'nda'],
  ['ru', 'ri', 'ra', 're', 'tte', 'tta'],
  ['u', 'i', 'wa', 'e', 'tte', 'tta'],
];

function stems(verb: string, group: VerbGroup): Stems {
  if (group === 'G3') {
    // 愛する odmienia się jak 愛す: aisanai, aiseru.
    if (verb === 'aisuru') return { i: 'aishi', te: 'aishite', ta: 'aishita', nai: 'aisanai', potential: 'aiseru' };
    if (verb.endsWith('suru')) {
      const p = verb.slice(0, -4);
      return { i: `${p}shi`, te: `${p}shite`, ta: `${p}shita`, nai: `${p}shinai`, potential: `${p}dekiru` };
    }
    if (verb.endsWith('kuru')) {
      const p = verb.slice(0, -4);
      return { i: `${p}ki`, te: `${p}kite`, ta: `${p}kita`, nai: `${p}konai`, potential: `${p}korareru` };
    }
    throw new Error(`G3 wymaga suru albo kuru: ${verb}`);
  }
  if (group === 'G2') {
    if (!/[ie]ru$/.test(verb)) throw new Error(`G2 wymaga -iru/-eru: ${verb}`);
    const p = verb.slice(0, -2);
    return { i: p, te: `${p}te`, ta: `${p}ta`, nai: `${p}nai`, potential: `${p}rareru` };
  }
  const row = GODAN.find(([ending]) => verb.endsWith(ending));
  if (!row) throw new Error(`G1 wymaga końcówki -u: ${verb}`);
  const [ending, i, a, e, te, ta] = row;
  const p = verb.slice(0, -ending.length);
  const regular = { i: p + i, te: p + te, ta: p + ta, nai: `${p}${a}nai`, potential: `${p}${e}ru` };
  // Wyjątki G1: iku ma -itte/-itta, a przeczenie aru to samo „nai”.
  if (/(^|\s)iku$/.test(verb)) return { ...regular, te: `${p}tte`, ta: `${p}tta` };
  if (/(^|\s)aru$/.test(verb)) return { ...regular, nai: `${p.slice(0, -1)}nai` };
  return regular;
}

export function conjugate(verb: string, group: VerbGroup, form: VerbForm): string {
  const s = stems(verb, group);
  switch (form) {
    case 'dictionary':
      return verb;
    case 'masu':
      return `${s.i}masu`;
    case 'mashita':
      return `${s.i}mashita`;
    case 'masen':
      return `${s.i}masen`;
    case 'masenDeshita':
      return `${s.i}masen deshita`;
    case 'tai':
      return `${s.i}tai`;
    case 'te':
    case 'ta':
    case 'nai':
    case 'potential':
      return s[form];
  }
}

export type VerbStems = Readonly<Stems>;

/** Tematy czasownika, z których `src/language/inflection.ts` buduje pozostałe formy. */
export function verbStems(verb: string, group: VerbGroup): VerbStems {
  return stems(verb, group);
}

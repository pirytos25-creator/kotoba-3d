import { describe, expect, it } from 'vitest';
import type { VerbGroup } from '../../src/language/conjugation.ts';
import {
  ADJECTIVE_PATTERNS,
  COPULA_PATTERNS,
  VERB_PATTERNS,
  buildAdjective,
  buildCopula,
  buildVerb,
  inflectAdjective,
  inflectVerb,
  misconjugations,
  verbParadigm,
} from '../../src/language/inflection.ts';
import { tom1, tom2 } from './data.ts';

const grammar = (n: number) => tom1.grammar[n - 1]?.rows ?? [];
const example = (cell: string | undefined) => (cell ?? '').split(' — ')[0]?.replace(/[.?!]/g, '').toLowerCase() ?? '';

describe('formy czasownika z tabel gramatyki Tomu I', () => {
  it('odtwarza ściągawkę form (tabela 4)', () => {
    const rows: Record<number, string> = {
      0: 'masu',
      1: 'mashita',
      2: 'masen',
      3: 'masenDeshita',
      4: 'teKudasai',
      5: 'taiDesu',
      6: 'teImasu',
      7: 'teMiru',
      8: 'ta',
    };
    for (const [row, pattern] of Object.entries(rows))
      expect(buildVerb('taberu', 'G2', pattern), pattern).toBe(example(grammar(4)[Number(row)]?.[2]));
  });

  it('odtwarza chęć, możliwość, pozwolenie, zakaz i obowiązek (tabela 7)', () => {
    expect(buildVerb('iku', 'G1', 'taiDesu')).toBe(example(grammar(7)[0]?.[2]));
    expect(inflectVerb('kaku', 'G1', 'dictionary', true)).toBe(example(grammar(7)[2]?.[2]?.split(' → ')[1]));
    expect(inflectVerb('taberu', 'G2', 'dictionary', true)).toBe(example(grammar(7)[3]?.[2]));
    expect(buildVerb('taberu', 'G2', 'teMoIiDesuKa')).toBe(example(grammar(7)[4]?.[2]));
    expect(buildVerb('taberu', 'G2', 'teWaIkemasen')).toBe(example(grammar(7)[5]?.[2]));
    // Autor zapisał przykład z literówką („Ikanakereeba”); wzór obok podaje -nakereba.
    expect(buildVerb('iku', 'G1', 'nakerebaNarimasen')).toBe('ikanakereba narimasen');
  });

  it('odtwarza -te kara, -nagara i tsumori (tabela 8)', () => {
    expect(`${buildVerb('taberu', 'G2', 'teKara')} benkyou suru`).toBe(example(grammar(8)[3]?.[1]));
    expect(`ongaku wo ${buildVerb('kiku', 'G1', 'nagara')} benkyou suru`).toBe(example(grammar(8)[4]?.[1]));
    expect(`nihon ni ${buildVerb('iku', 'G1', 'tsumoriDesu')}`).toBe(example(grammar(8)[6]?.[1]));
  });

  it.each<[string, VerbGroup, string, string]>([
    ['miru', 'G2', 'teImashita', 'mite imashita'],
    ['miru', 'G2', 'teImasen', 'mite imasen'],
    ['nomu', 'G1', 'teMimasu', 'nonde mimasu'],
    ['iku', 'G1', 'teKudasai', 'itte kudasai'],
    ['kaeru', 'G1', 'teKudasai', 'kaette kudasai'],
    ['kuru', 'G3', 'teKudasai', 'kite kudasai'],
    ['benkyou suru', 'G3', 'teImasu', 'benkyou shite imasu'],
    ['hanasu', 'G1', 'naideKudasai', 'hanasanaide kudasai'],
    ['tatakau', 'G1', 'mashou', 'tatakaimashou'],
    ['kau', 'G1', 'nai', 'kawanai'],
    ['aru', 'G1', 'nai', 'nai'],
  ])('%s (%s) %s → %s', (verb, group, pattern, expected) => expect(buildVerb(verb, group, pattern)).toBe(expected));

  it.each<[string, VerbGroup, string, boolean, string]>([
    ['iku', 'G1', 'nakatta', false, 'ikanakatta'],
    ['taberu', 'G2', 'nakereba', false, 'tabenakereba'],
    ['kuru', 'G3', 'dictionary', true, 'korareru'],
    ['suru', 'G3', 'masu', true, 'dekimasu'],
    ['hanasu', 'G1', 'masu', true, 'hanasemasu'],
    ['yomu', 'G1', 'nagara', false, 'yominagara'],
    ['matsu', 'G1', 'imperative', false, 'mate'],
    ['taberu', 'G2', 'imperative', false, 'tabero'],
    ['kau', 'G1', 'volitional', false, 'kaou'],
    ['nomu', 'G1', 'volitional', false, 'nomou'],
    ['taberu', 'G2', 'volitional', false, 'tabeyou'],
    ['taberu', 'G2', 'takunai', false, 'tabetakunai'],
  ])('%s (%s) %s, potencjalna=%s → %s', (verb, group, inflection, potential, expected) =>
    expect(inflectVerb(verb, group, inflection as Parameters<typeof inflectVerb>[2], potential)).toBe(expected),
  );

  it('każdy wzorzec ma polską nazwę i daje formę dla czasownika każdej grupy', () => {
    expect(VERB_PATTERNS.length).toBeGreaterThan(30);
    for (const pattern of VERB_PATTERNS) {
      expect(pattern.label.length, pattern.id).toBeGreaterThan(3);
      for (const [verb, group] of [
        ['nomu', 'G1'],
        ['taberu', 'G2'],
        ['suru', 'G3'],
        ['kuru', 'G3'],
      ] as const)
        expect(buildVerb(verb, group, pattern.id), `${pattern.id} ${verb}`).toMatch(/^[a-z ]+$/);
    }
    expect(new Set(VERB_PATTERNS.map((p) => p.id)).size).toBe(VERB_PATTERNS.length);
  });

  it('buduje pełny paradygmat każdego czasownika z obu tomów', () => {
    const verbs = [...tom1.entries, ...tom2.entries].filter((e) => e.group && e.group !== 'adj');
    for (const e of verbs) {
      const forms = verbParadigm(e.romajiVariants[0] ?? '', e.group as VerbGroup);
      expect(forms.length, e.id).toBeGreaterThan(30);
      expect(
        forms.every((f) => /^[a-z' ]+$/.test(f.form)),
        e.id,
      ).toBe(true);
    }
  });
});

describe('formy błędne, które wskazują właściwy czasownik', () => {
  it('taberu odmienione jak grupa 1', () => {
    const wrong = misconjugations('taberu', 'G2');
    expect(wrong.find((w) => w.wrong === 'taberimasu')).toMatchObject({ correct: 'tabemasu', inflection: 'masu' });
    expect(wrong.find((w) => w.wrong === 'tabette')).toMatchObject({ correct: 'tabete' });
  });
  it('nomu z formą -te sklejoną z tematu -masu', () => {
    const wrong = misconjugations('nomu', 'G1');
    expect(wrong.find((w) => w.wrong === 'nomite')).toMatchObject({ correct: 'nonde', inflection: 'te' });
    expect(wrong.find((w) => w.wrong === 'nomumasu')).toMatchObject({ correct: 'nomimasu' });
  });
  it('kaeru (grupa 1) odmienione jak grupa 2', () => {
    expect(misconjugations('kaeru', 'G1').find((w) => w.wrong === 'kaemasu')).toMatchObject({ correct: 'kaerimasu' });
  });
  it('nie podaje jako błędu formy, która jest poprawna', () => {
    for (const [verb, group] of [
      ['taberu', 'G2'],
      ['nomu', 'G1'],
      ['hanasu', 'G1'],
      ['suru', 'G3'],
    ] as const) {
      const right = new Set(verbParadigm(verb, group).map((f) => f.form));
      expect(misconjugations(verb, group).filter((w) => right.has(w.wrong))).toEqual([]);
    }
  });
});

describe('przymiotniki i kopuła z tabel gramatyki Tomu I', () => {
  it('przymiotnik-i: takai (tabela 5)', () => {
    expect(buildAdjective('takai', 'i', 'polite')).toBe(example(grammar(5)[0]?.[1]));
    expect(buildAdjective('takai', 'i', 'politePast')).toBe(example(grammar(5)[0]?.[2]));
    expect(buildAdjective('takai', 'i', 'politeNegativeSplit')).toBe(example(grammar(5)[0]?.[3]));
    expect(inflectAdjective('takai', 'negative')).toBe('takakunai');
    expect(inflectAdjective('takai', 'negativePast')).toBe('takakunakatta');
    expect(inflectAdjective('takai', 'adverb')).toBe('takaku');
    expect(inflectAdjective('takai', 'te')).toBe('takakute');
  });

  it('wyjątek ii / yoi (tabela 5)', () => {
    expect(buildAdjective('ii', 'i', 'polite')).toBe(example(grammar(5)[2]?.[1]));
    expect(buildAdjective('ii', 'i', 'politePast')).toBe(example(grammar(5)[2]?.[2]));
    expect(buildAdjective('ii', 'i', 'politeNegativeSplit')).toBe(example(grammar(5)[2]?.[3]));
    expect(inflectAdjective('yoi', 'adverb')).toBe('yoku');
    expect(inflectAdjective('kakkoii', 'past')).toBe('kakkoyokatta');
  });

  it('przymiotnik-na: kirei (tabela 5)', () => {
    expect(buildAdjective('kirei', 'na', 'polite')).toBe(example(grammar(5)[1]?.[1]));
    expect(buildAdjective('kirei', 'na', 'politePast')).toBe(example(grammar(5)[1]?.[2]));
    expect(buildAdjective('kirei', 'na', 'politeNegative')).toBe(example(grammar(5)[1]?.[3]));
    expect(buildAdjective('kirei', 'na', 'attributive')).toBe('kirei na');
    expect(buildAdjective('kirei', 'na', 'plain')).toBe('kirei da');
  });

  it('kopuła (tabela 6)', () => {
    const rows: Record<number, string> = { 0: 'desu', 1: 'deshita', 2: 'jaNaiDesu', 3: 'desu' };
    for (const [row, id] of Object.entries(rows))
      expect(`gakusei ${buildCopula(id)}${row === '3' ? ' ka' : ''}`).toBe(example(grammar(6)[Number(row)]?.[1]));
    expect(`ore wa gakusei ${buildCopula('da')}`).toBe(example(grammar(6)[4]?.[1]));
    expect(COPULA_PATTERNS.every((p) => p.label.length > 3)).toBe(true);
    expect(ADJECTIVE_PATTERNS.every((p) => p.label.length > 3)).toBe(true);
  });
});

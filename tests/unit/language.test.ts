import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { toRomaji } from 'wanakana';
import { describe, expect, it } from 'vitest';
import { conjugate, type VerbForm, type VerbGroup } from '../../src/language/conjugation.ts';
import { kanaKey, romajiKey, romajiToKana } from '../../src/language/romaji.ts';
import { loadTokenizer, readingKey } from '../../tools/language/kuromoji.ts';
import { tom1, tom2 } from './data.ts';

describe('romanizacja', () => {
  it.each([
    ['matcha', 'まっちゃ'],
    ['gakkou', 'がっこう'],
    ['ookii', 'おおきい'],
    ['kin’en'.replace('’', "'"), 'きんえん'],
    ['Watashi wa gakusei desu.', 'わたしはがくせいです'],
    ['Nihon e ikimasu.', 'にほんへいきます'],
    ['Denki wo keshite kudasai.', 'でんきをけしてください'],
  ])('%s → %s', (romaji, kana) => expect(romajiToKana(romaji)).toBe(kana));

  it('„n” na końcu słowa nie łączy się z samogłoską następnego', () => {
    expect(romajiKey('fan aato')).toBe(kanaKey('ファンアート'));
  });

  it('zgadza się z kaną autora we wszystkich 1500 hasłach Tomu II', () => {
    const { cards } = JSON.parse(readFileSync('sources/reference/tom-2-generator.json', 'utf8')) as {
      cards: { jp: string; kana: string }[];
    };
    expect(cards).toHaveLength(1500);
    const wrong = cards.filter(
      (c) => !/[（(/～~・]/.test(c.kana + c.jp) && kanaKey(c.kana).replace(/[^ぁ-ん]/g, '') !== romajiKey(c.jp),
    );
    expect(wrong).toEqual([]);
  });

  it('zamiana kana → romaji → kana niczego nie gubi', () => {
    const syllable = fc.constantFrom(
      ...'かきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわがぎぐげござずぜぞだでどばびぶべぼ',
    );
    fc.assert(
      fc.property(fc.array(syllable, { minLength: 1, maxLength: 8 }), (chars) => {
        const kana = chars.join('');
        expect(romajiToKana(toRomaji(kana))).toBe(kana);
      }),
    );
  });
});

describe('koniugacja', () => {
  const grammar = (n: number) => tom1.grammar[n - 1]?.rows ?? [];

  it('odtwarza tabelę form -masu z Tomu I', () => {
    expect(grammar(3)).toHaveLength(9);
    for (const [verb = '', masu, , group] of grammar(3)) expect(conjugate(verb, group as VerbGroup, 'masu')).toBe(masu);
  });

  it('odtwarza formy taberu z Tomu I', () => {
    const rows: Record<number, VerbForm> = { 0: 'masu', 1: 'mashita', 2: 'masen', 3: 'masenDeshita', 8: 'ta' };
    for (const [row, form] of Object.entries(rows))
      expect(grammar(4)[Number(row)]?.[2]?.split(' — ')[0]).toBe(conjugate('taberu', 'G2', form));
  });

  it.each<[string, VerbGroup, VerbForm, string]>([
    ['kesu', 'G1', 'te', 'keshite'],
    ['iku', 'G1', 'te', 'itte'],
    ['aruku', 'G1', 'te', 'aruite'],
    ['oyogu', 'G1', 'ta', 'oyoida'],
    ['matsu', 'G1', 'te', 'matte'],
    ['kau', 'G1', 'nai', 'kawanai'],
    ['aru', 'G1', 'nai', 'nai'],
    ['kuru', 'G3', 'nai', 'konai'],
    ['benkyou suru', 'G3', 'te', 'benkyou shite'],
    ['kaku', 'G1', 'potential', 'kakeru'],
  ])('%s (%s) %s → %s', (verb, group, form, expected) => expect(conjugate(verb, group, form)).toBe(expected));

  it('odmienia każdy czasownik z obu tomów, a kuru/kiru rozróżnia po grupie', () => {
    const verbs = [...tom1.entries, ...tom2.entries].filter((e) => e.group && e.group !== 'adj');
    expect(verbs.length).toBeGreaterThan(300);
    const failures = verbs.flatMap((e) => {
      try {
        conjugate(e.romajiVariants[0] ?? '', e.group as VerbGroup, 'te');
        return [];
      } catch (error) {
        return [`${e.id} ${String(error)}`];
      }
    });
    expect(failures).toEqual([]);
    expect(conjugate('kiru', 'G2', 'te')).toBe('kite');
    expect(conjugate('kiru', 'G1', 'te')).toBe('kitte');
  });
});

describe('homonimy', () => {
  it('kiru ma w Tomie II dwa osobne hasła rozróżnione kanji i grupą', () => {
    const kiru = tom2.entries.filter((e) => e.romaji === 'kiru');
    expect(kiru.map((e) => [e.kanjiHint, e.group])).toEqual([
      ['着る', 'G2'],
      ['切る', 'G1'],
    ]);
  });

  it('kumo: chmura i pająk to różne hasła', () => {
    const kumo = tom2.entries.filter((e) => e.romaji === 'kumo');
    expect(kumo.map((e) => e.kanjiHint).sort()).toEqual(['蜘蛛', '雲'].sort());
  });

  it('czytania kanji podanych przy homonimach zgadzają się z romaji', async () => {
    const tokenizer = await loadTokenizer();
    const hinted = tom2.entries.filter((e) => e.kanjiHint && /[一-鿿]/.test(e.kanjiHint));
    expect(hinted).toHaveLength(40);
    const wrong = hinted
      .filter((e) => readingKey(tokenizer, e.kanjiHint ?? '') !== romajiKey(e.romajiVariants[0] ?? ''))
      .map((e) => `${e.romaji}=${e.kanjiHint}→${readingKey(tokenizer, e.kanjiHint ?? '')}`);
    // Lista znanych różnic: inne czytanie w słowniku kuromoji albo wskazówka, która nie jest zapisem słowa.
    expect(wrong).toMatchInlineSnapshot(`
      [
        "basu=乗り物→のりもの",
        "kata=方→ほう",
        "itsuka=五日→ごにち",
      ]
    `);
  });
});

describe('wejście spoza zapisu autora', () => {
  it('czyta makrony, w tym złożone z dwóch znaków', () => {
    expect(romajiToKana('Tōkyō')).toBe('とうきょう');
    expect(romajiToKana('tōkyō'.normalize('NFD'))).toBe('とうきょう');
  });
  it('aisuru ma własną odmianę', () => {
    expect(conjugate('aisuru', 'G3', 'potential')).toBe('aiseru');
    expect(conjugate('aisuru', 'G3', 'nai')).toBe('aisanai');
  });
});

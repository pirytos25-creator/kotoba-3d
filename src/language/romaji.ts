import { toHiragana } from 'wanakana';

const VOWEL_OF: Record<string, string> = {};
for (const [vowel, kana] of Object.entries({
  あ: 'あかがさざただなはばぱまやらわぁゃ',
  い: 'いきぎしじちぢにひびぴみりぃ',
  う: 'うくぐすずつづぬふぶぷむゆるぅゅゔ',
  え: 'えけげせぜてでねへべぺめれぇ',
  お: 'おこごそぞとどのほぼぽもよろをぉょ',
})) {
  for (const k of kana) VOWEL_OF[k] = vowel;
}

const MACRONS: Record<string, string> = { ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ee', ō: 'ou' };

/**
 * Romaji (zapis z samogłoskami pisanymi podwójnie) na hiraganę. Spacje znikają, ale wpływają
 * na wynik: samodzielne „wa” i „e” po innym słowie to partykuły は i へ, a „n” na końcu słowa
 * nie łączy się z samogłoską następnego (fan aato → ふぁんああと). Autor pisze „chi” i „ji”, więc
 * „ti” i „di” występują tylko w zapożyczeniach i znaczą てぃ, でぃ (tisshu, supagetti, endingu).
 */
export function romajiToKana(romaji: string): string {
  return romaji
    .normalize('NFC')
    .toLowerCase()
    .replace(/[āīūēō]/g, (c) => MACRONS[c] ?? c)
    .replace(/[^a-z'\s]/g, '')
    .trim()
    .split(/\s+/)
    .map((word, i) => {
      if (i > 0 && word === 'wa') return 'は';
      if (i > 0 && word === 'e') return 'へ';
      return toHiragana(word.replace(/tch/g, 'cch').replace(/ti/g, 'texi').replace(/di/g, 'dexi'));
    })
    .join('');
}

/**
 * Wspólny klucz do porównań: katakana → hiragana, „ー” → samogłoska, a pary, których
 * romaji nie rozróżnia (じ/ぢ, ず/づ, お/を), sprowadzone do jednej postaci.
 */
export function kanaKey(kana: string): string {
  const hiragana = kana.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  let out = '';
  for (const c of hiragana) out += c === 'ー' ? (VOWEL_OF[out.at(-1) ?? ''] ?? '') : c;
  return out
    .replace(/てぃ/g, 'ち')
    .replace(/でぃ/g, 'じ')
    .replace(/うぉ/g, 'お')
    .replace(/ゔ/g, 'ぶ')
    .replace(/ぢ/g, 'じ')
    .replace(/づ/g, 'ず')
    .replace(/を/g, 'お')
    .replace(/[・\s]/g, '');
}

export const romajiKey = (romaji: string): string => kanaKey(romajiToKana(romaji));

/** Pisownie, które mogły zgubić długą samogłoskę, apostrof po „n” albo podwójną spółgłoskę. */
export function spellingVariants(romaji: string): string[] {
  const base = romaji.toLowerCase();
  const out = new Set<string>();
  for (let i = 0; i < base.length; i++) {
    const c = base.charAt(i);
    const next = base.charAt(i + 1);
    const head = base.slice(0, i + 1);
    const tail = base.slice(i + 1);
    if (c === 'o' && !'ou'.includes(next || '-')) out.add(`${head}u${tail}`).add(`${head}o${tail}`);
    if (c === 'u' && next !== 'u') out.add(`${head}u${tail}`);
    if ('aei'.includes(c) && next !== c) out.add(`${head}${c}${tail}`);
    if ('aiue'.includes(c) && next === c) out.add(head + base.slice(i + 2));
    if (c === 'o' && 'ou'.includes(next) && next) out.add(head + base.slice(i + 2));
    if (c === 'n' && 'aiueoy'.includes(next) && next) out.add(`${head}'${tail}`);
    if ('kstp'.includes(c) && next !== c && i > 0 && /[aiueo]/.test(base.charAt(i - 1)))
      out.add(`${base.slice(0, i)}${c}${base.slice(i)}`);
    if (c === next && 'kstp'.includes(c)) out.add(base.slice(0, i) + base.slice(i + 1));
  }
  out.delete(base);
  return [...out];
}

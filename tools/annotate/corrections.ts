import type { CorrectionRow } from './rules.ts';

/**
 * Podejrzenia błędów w zapisie autora. Dwanaście pochodzi z data/review/proposals.json, trzynaste
 * (kukki) dopisano tutaj. Dokument i dane źródłowe zostają bez zmian: to tylko warstwa obok.
 * „narzędzie” znaczy: proponowany zapis jest hasłem JMdict 3.6.2 (sprawdzone lokalnie przez
 * romajiKey), a zapisu autora tam nie ma albo znaczy co innego. Autor żadnej nie potwierdził.
 */
export const CORRECTIONS_1: readonly CorrectionRow[] = [
  {
    ref: 't1-w0149 tameshiru',
    proposed: 'tamesu',
    reason:
      'JMdict nie zna czasownika „tameshiru”; „próbować” to tamesu (試す), czasownik grupy G1, a nie G2 jak w dokumencie.',
    verification: 'narzędzie',
    exerciseImpact:
      'Formy -masu, -te i -ta wychodzą takie same (tameshimasu, tameshite, tameshita), ale przeczenie nie: tameshinai zamiast tamesanai. Ćwiczenia odmiany tego hasła trzeba wstrzymać do decyzji autora, bo grupa w dokumencie zostaje G2.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0166 teburu',
    proposed: 'teeburu',
    reason: 'Stół to teeburu (テーブル) z długim „e”; zapisu „teburu” JMdict nie zna.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „e”.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0177 houcho',
    proposed: 'houchou',
    reason: 'Nóż kuchenny to houchou (包丁) z długim „o” na końcu; zapisu „houcho” JMdict nie zna.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „o”.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0233 menyu',
    proposed: 'menyuu',
    reason:
      'Menu to menyuu (メニュー) z długim „u”; zapisu „menyu” JMdict nie zna. Ten sam zapis jest w zdaniu t1-s0035.',
    verification: 'narzędzie',
    exerciseImpact:
      'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „u”. Zdanie t1-s0035 zawiera ten sam zapis i ta warstwa go nie obejmuje.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0250 kukki',
    proposed: 'kukkii',
    reason:
      'Ciasteczko to kukkii (クッキー) z długim „i”; „kukki” JMdict zna tylko jako rzadkie słowo o innym znaczeniu. Tej propozycji nie ma jeszcze w proposals.json.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „i”.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0311 konshu',
    proposed: 'konshuu',
    reason: 'Ten tydzień to konshuu (今週) z długim „u”; zapisu „konshu” JMdict nie zna.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „u”.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0313 senshu',
    proposed: 'senshuu',
    reason:
      'Zeszły tydzień to senshuu (先週) z długim „u”. Krótkie „senshu” to w JMdict inne słowa, między innymi zawodnik.',
    verification: 'narzędzie',
    exerciseImpact:
      'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „u”, żeby nie uczyć słowa o innym znaczeniu.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0374 uchu',
    proposed: 'uchuu',
    reason: 'Wszechświat to uchuu (宇宙) z długim „u”; zapisu „uchu” JMdict nie zna.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „u”.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0464 kuesto',
    proposed: 'kuesuto',
    reason: 'Quest to kuesuto (クエスト); w zapisie autora brakuje samogłoski po „s”, więc nie da się go zapisać kaną.',
    verification: 'narzędzie',
    exerciseImpact:
      'Odpowiedź jest uznawana w obu zapisach. Bez poprawki lektor dostałby tekst z łacińską literą w środku (くえsと).',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0582 dozo yoroshiku',
    proposed: 'douzo yoroshiku',
    reason: 'Zwrot brzmi douzo yoroshiku (どうぞよろしく) z długim „o”; zapisu „dozo” JMdict nie zna.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta długie „o”.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0602 honto ni',
    proposed: 'hontou ni',
    reason:
      'Pełna forma to hontou ni (本当に). Krótkie „honto ni” JMdict podaje jako drugi odczyt tego samego słowa, częsty w mowie potocznej, więc zapis autora może być zamierzony.',
    verification: 'narzędzie',
    exerciseImpact:
      'Odpowiedź jest uznawana w obu zapisach. Lektor czyta zapis autora, bo to żywa forma potoczna, a nie literówka.',
    usedForSpeech: false,
  },
  {
    ref: 't1-w0603 gambate kudasai',
    proposed: 'ganbatte kudasai',
    reason:
      'Forma -te od ganbaru to ganbatte (頑張って) z podwojonym „t”. JMdict potwierdza samo „ganbatte”; cały zwrot z kudasai nie jest w nim osobnym hasłem.',
    verification: 'narzędzie',
    exerciseImpact:
      'Odpowiedź jest uznawana w obu zapisach. Bez poprawki lektor dostałby tekst z łacińską literą w środku (がmばて) i bez podwojenia.',
    usedForSpeech: true,
  },
  {
    ref: 't1-w0604 matta ne',
    proposed: 'mata ne',
    reason:
      'Pożegnanie to mata ne (またね). „Matta” z podwojonym „t” to czas przeszły od matsu (czekałem); zwrotu „matta ne” JMdict nie zna.',
    verification: 'narzędzie',
    exerciseImpact: 'Odpowiedź jest uznawana w obu zapisach, a lektor czyta bez podwojenia.',
    usedForSpeech: true,
  },
];

/**
 * Tom II: bez poprawek. Osiem haseł, które reports/LINGUISTIC_VERIFICATION.md podaje do sprawdzenia,
 * to formy odmienione (nureta, niatteru, shirimasen), złożenie liczebnika (juugofun) i wskazówki
 * kanji niebędące zapisem słowa, a nie literówki w romaji.
 */
export const CORRECTIONS_2: readonly CorrectionRow[] = [];

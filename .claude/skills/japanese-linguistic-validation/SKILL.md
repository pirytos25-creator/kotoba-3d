---
name: japanese-linguistic-validation
description: 'Sprawdzanie japońskiego w projekcie: romaji, kana, homonimy, odmiana, czytanie przez syntezator. Użyj przed dodaniem zdania, formy czasownika, zapisu kana/kanji lub nagrania oraz po zmianie src/language.'
---

# Kontrola językowa

## Narzędzia

| Pytanie                                 | Narzędzie                                                                             |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| Czy słowo istnieje i jakie ma znaczenia | `npm run data:verify` (JMdict; brak pliku: najpierw `npm run data:jmdict`)            |
| Romaji ↔ kana                           | `romajiToKana`, `kanaKey` w `src/language/romaji.ts`                                  |
| Odmiana                                 | `conjugate` w `src/language/conjugation.ts`; grupa G1/G2/G3 pochodzi z dokumentu      |
| Czytanie kanji                          | kuromoji w `tools/language/kuromoji.ts`; myli się np. przy 方 i 五日                  |
| Czy lektor czyta to, co napisano        | `npm run speech:verify` (kilkanaście minut; `-- --reuse` liczy z ostatniego odsłuchu) |

## Procedura

1. Znajdź hasło po identyfikatorze. Słowa spoza obu tomów nie wchodzą do materiału ocenianego bez zgody autora.
2. Homonim (392 hasła w `reports/LINGUISTIC_VERIFICATION.md`): znaczenie rozstrzyga polskie tłumaczenie z dokumentu, nie pierwszy wynik słownika.
3. Nową formę odmiany dodaj z testem w `tests/unit/language.test.ts`, razem z wyjątkiem (iku→itte, kaeru jako G1).
4. Podejrzenie błędu wpisz do `data/review/proposals.json`.

## Czego nie wolno twierdzić

- „Jest w słowniku” nie znaczy „zdanie brzmi naturalnie”.
- Zgodność Whispera z tekstem nie potwierdza akcentu tonicznego. Akcentu ani naturalności nikt jeszcze nie sprawdził; zrobi to tylko kompetentny człowiek.
- W raporcie rozdziel: sprawdzone narzędziem, sprawdzone przez człowieka, niesprawdzone.

---
name: kotoba-source-import
description: 'Import słownictwa z sources/tom-1.docx i tom-2.pdf do JSON. Użyj przy zmianie dokumentu źródłowego, parsera w tools/extract, schematu haseł albo gdy liczby pozycji się nie zgadzają.'
---

# Import materiału autora

Odpowiada tylko za wierne przeniesienie dokumentu do danych. Ocena poprawności japońskiego należy do `japanese-linguistic-validation`.

## Procedura

1. Nowe wydanie dokumentu: kopia do `sources/`, nowa suma w `sources/SHA256SUMS`. Oryginału poza projektem nie dotykaj.
2. `npm run data:import`. Tom I czyta `import_tom1.py`, Tom II `import_tom2.py` z kontrolą drugim parserem PDF.
3. Przejrzyj `reports/COUNTS.md`, `DUPLICATES.md`, `POTENTIAL_ERRORS.md` i różnicę w `data/generated`.
4. `npm run data:verify`, potem `npm test`.

## Zasady

- Nie dopisuj haseł, żeby dobić do liczby z okładki. Tom I ma 612 haseł, choć tytuł mówi o 1000.
- Nie poprawiaj literówek w imporcie. Propozycja trafia do `data/review/proposals.json` i czeka na autora.
- `data/generated` powstaje wyłącznie z importu; nie edytuj ręcznie.
- Identyfikator (`t1-w0001`) zależy od kolejności w dokumencie. Wstawiony wiersz przesuwa kolejne, a zapisy graczy odwołują się do identyfikatorów: przy takim wydaniu najpierw zaplanuj migrację zapisu.

## Zaliczone, gdy

Import kończy się kodem 0, w raporcie nie ma niewczytanych wierszy, a `tests/unit/import.test.ts` przechodzi. Zmianę oczekiwanych liczb w teście uzasadnij zmianą w dokumencie.

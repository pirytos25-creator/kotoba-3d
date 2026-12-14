---
name: executable-sentence-engine
description: 'Silnik zdań, które zmieniają świat (src/semantics). Użyj przy dodawaniu wzorca zdania, rzeczy z czynnościami lub odpowiedzi na błędne zdanie.'
---

# Zdania wykonywalne

Zdanie przechodzi przez `createSentenceEngine(...)` z `src/semantics/engine.ts`: tokenizacja (`tokenizer.ts`, `lexical.ts`), gramatyka (`grammar.ts`, `structural.ts`, `valency.ts`), wykonanie w symulacji (`execute.ts`) i droga odwrotna, ze świata do zdania (`generate.ts`). Kontrakt jest w `src/semantics/contract.ts`. Silnik jest czystym TypeScriptem: bez Reacta, three.js i przeglądarki. Stan świata zmienia wyłącznie przez `Simulation.request`; aplikacja woła go z `say()` w `src/app/state/store.ts`.

Odmiana czasowników i przymiotników: `src/language/conjugation.ts`, `src/language/inflection.ts`.

## Nowa rzecz lub czynność

1. Rzecz: wpis `thing(id, w('t1-w….', 'romaji'), wzorzec, rozmiar, cechy, { state })` w `src/content/base/home.ts` albo w pliku miasta. Hasło wskazuje się identyfikatorem przez `w(...)`; test sprawdza zgodność z dokumentem autora. W `src/content/base` nie ma żadnego `t2-`: nazwy z Tomu II idą do `src/content/dlc/names.ts`.
2. Czynność: nowy wpis `ActionSpec` w `src/content/base/actions.ts` (rodziny działania są w `src/sim/actions.ts`). Nowy czasownik to nowy wpis, nie nowy kod.
3. Nowe pole stanu świata trafia do zapisu samo (`Simulation.snapshot`); schemat w `src/storage/save.ts` zmienia się tylko przy nowym rodzaju danych i wtedy pole musi mieć wartość domyślną albo migrację.
4. Obraz: wzorzec rzeczy w `src/app/models/`. Bez modelu rzecz nie pojawi się w świecie.

## Nowy wzorzec gramatyczny

Najpierw testy w `tests/unit/semantics.test.ts` i `tests/unit/semantics-world.test.ts`: zdanie poprawne, zła partykuła, zła forma, nieznana rzecz, już wykonane. Wzorzec musi wynikać z tabel gramatyki lub zdań autora. Po zmianie: `node tools/report/sentence-coverage.ts` odświeża `reports/SENTENCE_ENGINE.md` (ile zdań autora silnik rozumie i wykonuje).

## Zaliczone, gdy

- każdy wynik ma osobny rodzaj (`executed`, `already`, `answered`, `true`, `false`, `understood`, `situational`, `not-executable`, `unsupported`, `language-error`) i osobny polski komunikat; poprawnego zdania, którego scena nie umie wykonać, nie wolno zgłosić jako błędu językowego;
- błędne zdanie nie zmienia świata, zapisu ani powtórek;
- żaden tekst nie wywraca silnika (test fast-check);
- słowo z wyłączonego tomu jest nieznane.

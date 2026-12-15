# Architektura Kotoby

Jedna zasada porządkuje całość: **najpierw zmienia się stan świata, potem obraz**. Zdanie, kliknięcie i ćwiczenie
robią to samo: wysyłają czynność do symulacji. Obraz 3D tylko pokazuje stan.

```
sources/ → tools/extract → data/generated/tom-N.json        (hasła i zdania autora, nie edytować)
data/annotations/tom-N.json                                  (to, co dopisaliśmy: część mowy, rodzaj, relacje, poprawki)
        │
src/data      loadCurriculum(tomy)  → Curriculum             jedyne wejście do Tomu II
src/lexicon   buildLexicon          → Lexicon, Sense         hasło autora + adnotacje; homonimy osobno
src/sim       Simulation            → stan świata            rzeczy, pokoje, czynności, zdarzenia, cofanie
src/content   base/*, dlc/*         → dane scen              deklaracje: wzorce rzeczy, sceny, rejestr czynności
src/language  romaji, odmiana                                 czysta japońszczyzna, bez świata
src/semantics SentenceEngine                                  zdanie ↔ rama ↔ czynność (w obie strony)
src/learning  pamięć, ocenianie, ćwiczenia, sesja             dowody z prawdziwych odpowiedzi, FSRS
src/storage   zapis lokalny z wersjami                        stan nauki osobno od stanu świata
src/speech    lektor japoński (kana, nigdy romaji)
src/app       React + three.js                                obraz, kamera, obsługa, narzędzia; sound/ = dźwięk liczony w przeglądarce
```

## Zależności

Strzałka znaczy „może importować”. Wszystko poza `src/app` i `src/speech` jest czystym TypeScriptem
bez Reacta, three.js i przeglądarki (pilnuje ESLint) i daje się testować w Node.

```
data ← lexicon ← semantics ← app
language ← lexicon, semantics, learning
sim ← content, semantics, learning (tylko typy i odczyt), app
learning ← app            storage ← app
```

`src/sim` nie importuje `lexicon` ani `semantics`: świat zna tylko identyfikatory haseł (`t1-w0157`).
`src/content/base` nie zawiera żadnego `t2-`; test `tests/unit/sim.test.ts` tego pilnuje.

## Kontrakty

| Plik                        | Co ustala                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/sim/types.ts`          | `Entity`, `Archetype`, `Room`, `SceneDef`, `ActionRequest`, `Failure`, `WorldState`              |
| `src/sim/actions.ts`        | `ActionSpec` i rodziny działania (`does`): nowy czasownik to nowy wpis, nie nowy kod             |
| `src/sim/events.ts`         | zdarzenia świata i nauki; zdarzenie nie jest jeszcze dowodem znajomości słowa                    |
| `src/sim/spatial.ts`        | relacje przestrzenne: `holds`, `relationsBetween`, `place`                                       |
| `src/sim/messages.ts`       | polskie wyjaśnienia nieudanych czynności                                                         |
| `src/content/ref.ts`        | `w(id, romaji)`: treść wskazuje hasło po identyfikatorze, test sprawdza zgodność z dokumentem    |
| `src/lexicon/lexicon.ts`    | `Sense`, `Lexicon`                                                                               |
| `src/semantics/contract.ts` | `Token`, `Frame`, `Parse`, `Outcome`, `Run`, `SentenceEngine`                                    |
| `src/learning/contract.ts`  | `Scope`, `MemoryRecord`, `Exercise`, `Answer`, `Verdict`, `SceneFacts`, lista 40 rodzin mechanik |

Miejsca łączy pole `gate` w `SceneDef`: która czynność na której rzeczy prowadzi do którego miejsca i w jakim pokoju postać się tam pojawia. Przejście wykonuje `passGate` w `src/app/state/store.ts`, tak samo dla kliknięcia i dla zdania. Opcjonalne `noun` bramy to hasło miejsca po drugiej stronie: „Machi ni itte kudasai” idzie przez próg, a nie do rzeczy w tej scenie o tej samej nazwie.

Niebo i zegar świata są jedne dla wszystkich miejsc (`Environment` w `src/sim/types.ts`). Słowa, które je opisują, leżą w `src/content/base/sky.ts` (`BASE_SKY_WORDS`: `holds` mówi, czy słowo jest teraz prawdą, `patch` ustawia świat). Z nich korzystają przełączniki nieba, silnik zdań (`src/semantics/time.ts`: godzina, dzień, miesiąc, pogoda, polecenia z porą) i zadania o otoczeniu (`src/learning/builders-time.ts`). Zmiana czasu ma własny krok cofania (`checkpointSky`), oddzielny od rzeczy i postaci; polecenie z porą („hachi ji ni okite”) cofa się jednym krokiem razem z czynnością (`leap`). Reżyser otoczenia (`src/content/base/director.ts`) sam przestawia znaki dni i miesięcy, słońce, księżyc i światła, bez wpisu do historii cofania. Czas nauki (powtórki FSRS) liczy prawdziwy zegar, nigdy zegar świata.

## Zasady, których kod sam nie wymusi

- Hasło ocenia się tylko wtedy, gdy należy do aktywnego zakresu (`Scope`). Słowo potrzebne do naturalnego zdania,
  ale spoza zakresu, jest **pomocnicze**: pokazane z tłumaczeniem, `graded: false`, nigdy w statystykach.
- Homonimy (`kiru` ciąć / ubrać) to dwa `Sense` z osobnym stanem nauki. Duplikaty autora mają wspólny `canonicalId`.
- Poprawki pisowni autora żyją w `data/annotations` (`corrections`); oryginał zostaje nietknięty i dalej jest uznawany.
- Silnik zdań rozróżnia: błąd języka · konstrukcję nieobsługiwaną · zdanie poprawne, ale niewykonalne w tej scenie.
  Żadnej z tych sytuacji nie wolno zgłosić jako innej.
- Ocena odpowiedzi nie liczy podobieństwa liter. Uznaje warianty zapisu romaji, które są tym samym słowem
  (`romajiKey`), a literówkę zmieniającą słowo nazywa literówką i nie uznaje.
- Postęp wynika z odpowiedzi, nie z oglądania. Samo kliknięcie rzeczy to „kontakt”, nie „umiem”.
- Wymowa: lektor czyta kanę. Naturalność i akcent tonalny nie są zweryfikowane; zadania zależne od wymowy
  są oznaczone i wyłączają się, gdy nie ma japońskiego głosu.
- Wydajność: karta Intel UHD. Bez łańcucha efektów w ustawieniu domyślnym, cienie na żądanie, geometria łączona,
  do 150 wywołań rysowania w spoczynku. Każdą zmianę obrazu mierzy `npm run perf`.

## Podział pracy między agentami

Każdy agent ma swoje pliki; cudzych nie zmienia, tylko zgłasza potrzebę zmiany.

| Obszar        | Pliki                                                        |
| ------------- | ------------------------------------------------------------ |
| adnotacje     | `data/annotations/**`, `tools/annotate/**`                   |
| silnik zdań   | `src/semantics/**`, `src/language/**`, testy `semantics*`    |
| nauka         | `src/learning/**`, testy `learning*`, `exercise*`, `memory*` |
| świat i obraz | `src/app/**`, `src/content/**`, `src/sim/**`                 |
| zapis         | `src/storage/**`                                             |

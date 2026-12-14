# Kotoba

Gra do nauki japońskiego: jeden żywy świat 3D, w którym słowa z dwóch tomów autora są rzeczami, czynnościami i cechami. Nadrzędną wizją jest konstytucja projektu od użytkownika (Tom I = gra podstawowa, Tom II = rozszerzenie). Stan budowy, to, co naprawdę działa, i lista braków: `reports/STATUS.md`.

Architektura: `docs/ARCHITECTURE.md`. Narzędzia i wersje: `TOOLCHAIN_READINESS.md`. Modele: `docs/ASSET_STANDARD.md`.

## Polecenia

- `npm run dev`: aplikacja na http://127.0.0.1:5199 (`?debug` włącza zaczep `window.__kotoba` dla testów)
- `npm run check`: pełna kontrola (typy, ESLint, format, testy, modele, licencje, przeglądarka)
- `npm run perf`: płynność w prawdziwym Chrome, dla poziomów jakości z menu gry
- `npm run report:world`, `report:mechanics`: raporty liczone z kodu (pokrycie słów przez świat, rodzaje zadań)
- `npm run data:import`, `data:verify`, `data:annotate`, `assets`, `speech:verify`: odtworzenie danych, modeli i kontroli mowy

## Zasady, których nie widać w kodzie

- `sources/` i `data/generated/` nie edytuje się ręcznie. Błędy autora trafiają do `data/review/proposals.json` i czekają na jego decyzję.
- Nie dodawaj słów spoza obu tomów do materiału ocenianego bez zgody autora.
- Tom II to DLC: kod sięga do niego wyłącznie przez `loadCurriculum`, a nazwy rzeczy z Tomu II żyją w `src/content/dlc` i ładują się dopiero po włączeniu rozszerzenia. `src/content/base` nie zawiera żadnego `t2-`.
- `src/language`, `data`, `lexicon`, `semantics`, `sim`, `content`, `learning`, `storage` nie importują Reacta ani three.js (pilnuje ESLint).
- Raporty i ekran Obserwatorium pokazują wyłącznie to, co policzono z kodu albo z zapisanych odpowiedzi gracza. Rodzaj zadania, którego fabryka nie umie ułożyć, nie pojawia się w lekcji ani w statystykach.
- Bez mechanik presji: żadnych serii, kar ani liczenia zaległości.
- Dźwięk i lektor ruszają dopiero po geście gracza. Romaji nigdy nie czyta głos inny niż japoński.
- Obraz: tekst leży bezpośrednio na kadrze (mgiełka bez krawędzi, cień pod literami), bez ramek, kart i paneli.
- TypeScript zostaje na 6.0, a three na 0.187, dopóki typescript-eslint i postprocessing nie obsłużą nowszych.
- Skrypty `.ts` uruchamia sam Node, bez dodatkowego narzędzia; używaj tylko składni, którą da się usunąć (bez `enum`).

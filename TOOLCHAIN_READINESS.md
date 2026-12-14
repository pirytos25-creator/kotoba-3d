# Gotowość warsztatu Kotoba

Stan narzędzi na 13.12.2026, uwagi o grze uaktualnione 14.12.2026. „Próba” oznacza coś, co naprawdę uruchomiono na tym komputerze. Statusy: READY, PARTIAL, UNAVAILABLE, NOT REQUIRED, REQUIRES USER ACTION.

**Ogólnie:** żadnego narzędzia krytycznego nie brakuje. Konstytucja projektu została dostarczona (`docs/KONSTYTUCJA.md`) i budowa świata trwa; jej stan opisuje `reports/STATUS.md`. Ten plik mówi tylko o narzędziach.

## Czeka na użytkownika

| Sprawa                                                                       | Dlaczego                                                                    |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 14 podejrzeń literówek w Tomie I (`data/review/proposals.json`)              | dane są dokładnie takie jak w dokumencie; poprawić może autor               |
| Tom I ma 612 haseł, tytuł mówi o 1000 (i 12 działów zamiast 20)              | niczego nie dopisano                                                        |
| Dodatek MCP w Blenderze jest starszy niż serwer (protokół 16, oczekiwany 19) | aktualizacja dotyczy całego Blendera, nie tylko projektu                    |
| Ocena wymowy                                                                 | akcent i naturalność głosu może potwierdzić tylko człowiek znający japoński |

## Komputer

| Narzędzie            | Wersja                                       | Źródło                      | Funkcja                       | Instalacja                          | Próba                                            | Ograniczenia                                               | Zamiennik                  | Status       |
| -------------------- | -------------------------------------------- | --------------------------- | ----------------------------- | ----------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- | -------------------------- | ------------ |
| Windows 11 Home      | 10.0.26300                                   | Microsoft                   | system                        | jest                                | wszystko poniżej                                 | 49,6 GB wolnego miejsca na C:                              | —                          | READY        |
| Karta graficzna      | Intel UHD + RTX 4050 6 GB (sterownik 617.42) | —                           | obraz                         | jest                                | pomiar w Chrome                                  | Chrome używa słabszej karty Intel                          | ustawienia grafiki Windows | READY        |
| Node / npm           | 24.16.0 / 11.13.0                            | nodejs.org                  | aplikacja i skrypty `.ts`     | jest                                | `npm run check`                                  | —                                                          | —                          | READY        |
| Python + uv          | 3.12.10 + 0.12.17                            | python.org, astral.sh       | import dokumentów             | jest, osobne środowisko w projekcie | `npm run data:import`                            | `py` domyślnie wskazuje 3.14; uv wybiera właściwy          | —                          | READY        |
| Git                  | 2.54.0                                       | git-scm.com                 | historia                      | jest                                | repozytorium założone                            | nic jeszcze nie zapisano w historii                        | —                          | READY        |
| Blender              | 5.2.1 LTS                                    | blender.org                 | modele                        | jest                                | 12 modeli, kod 0                                 | nie ma go w PATH; ścieżkę można podać w zmiennej `BLENDER` | —                          | READY        |
| FFmpeg / ImageMagick | 9.0 / 7.1.2-34                               | ffmpeg.org, imagemagick.org | dźwięk, obrazy                | jest                                | FFmpeg: kontrola mowy; ImageMagick: tylko wersja | —                                                          | sharp                      | READY        |
| Chrome               | 158.0.8127.109                               | Google                      | przeglądarka i testy          | jest                                | 10 testów                                        | testy otwierają okno                                       | Chromium z Playwright      | READY        |
| toktx (KTX2)         | —                                            | Khronos                     | tekstury dla karty graficznej | brak                                | —                                                | WebP zajmuje więcej pamięci karty                          | WebP, używany              | NOT REQUIRED |

Ograniczenia sieci: GitHub, npm, PyPI i Poly Haven działały. Aplikacja słucha tylko na 127.0.0.1 i w testach nie łączy się z żadnym obcym serwerem.

## MCP i wtyczki

| Narzędzie                                       | Wersja               | Źródło            | Funkcja                | Połączenie                      | Próba                                            | Ograniczenia                                                           | Zamiennik                                 | Status       |
| ----------------------------------------------- | -------------------- | ----------------- | ---------------------- | ------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------- | ------------ |
| Blender MCP                                     | dodatek: protokół 16 | mcp-for-blender   | podgląd na żywo        | tak                             | wczytano model, `look` pokazał obraz             | nieaktualny dodatek; płatne generatory wyłączone                       | Blender bez okna (`npm run assets:forge`) | PARTIAL      |
| Playwright MCP                                  | 0.0.86               | Microsoft         | klikanie w stronie     | tak                             | kliknięcie zgasiło lampę, 0 błędów               | —                                                                      | Playwright Test                           | READY        |
| Chrome DevTools MCP                             | 1.15.0               | Google            | konsola, zrzuty        | tak                             | nawigacja, konsola, zrzut                        | —                                                                      | Playwright MCP                            | READY        |
| Context7                                        | serwer zdalny        | Upstash           | dokumentacja bibliotek | tak                             | zapytania zwróciły dokumentację                  | limit darmowy                                                          | strony bibliotek                          | READY        |
| Serena                                          | —                    | Oraios            | nawigacja po kodzie    | wyłączona Twoją decyzją         | nie uruchamiano                                  | —                                                                      | LSP                                       | NOT REQUIRED |
| Exa, Hugging Face                               | serwery zdalne       | —                 | wyszukiwanie           | tak                             | samo połączenie                                  | —                                                                      | —                                         | NOT REQUIRED |
| Wtyczka GitHub MCP                              | —                    | GitHub            | praca z GitHubem       | błąd 400 (nagłówek autoryzacji) | nieudana                                         | —                                                                      | `gh` 2.97.0, użyty                        | UNAVAILABLE  |
| typescript-lsp, pyright-lsp                     | —                    | katalog Anthropic | symbole w kodzie       | tak                             | znalezione symbole w obu językach                | Pyright zgłasza 9 uwag o adnotacjach typów w importerze; import działa | Grep                                      | READY        |
| superpowers, frontend-design, pr-review-toolkit | 7.1.0, 1.1.1, —      | katalog Anthropic | metody pracy, przegląd | wczytane                        | tylko wczytanie                                  | —                                                                      | skille projektu                           | READY        |
| claude-code-setup                               | —                    | katalog Anthropic | porady konfiguracji    | wczytana, tylko w tym projekcie | tylko wczytanie                                  | —                                                                      | —                                         | READY        |
| Skille DOCX, PDF                                | —                    | Anthropic         | praca z dokumentami    | wczytane                        | instrukcje wczytane; import robi własny skrypt   | —                                                                      | python-docx, pdfplumber                   | READY        |
| 12 skilli projektu                              | —                    | `.claude/skills`  | procedury              | tak                             | świeży proces widzi 12; uruchomiono jeden        | pozostałych 11 nie użyto w pracy                                       | —                                         | READY        |
| 12 agentów projektu                             | —                    | `.claude/agents`  | role                   | tak                             | świeży proces widzi 12; uruchomiono `kotoba-dlc` | pozostałych 11 nie uruchamiano                                         | agent ogólny                              | READY        |
| Generatory 3D, obrazów i wideo                  | —                    | —                 | gotowe modele          | wyłączone                       | —                                                | mogą kosztować                                                         | fabryka, CC0                              | NOT REQUIRED |

## Grafika w aplikacji

Wszystko z npm, dokładne wersje w `package-lock.json`, `npm audit`: 0 podatności, jedna kopia three.

| Biblioteka                     | Wersja                        | Za co odpowiada                            | Próba                     | Ograniczenia                                | Status       |
| ------------------------------ | ----------------------------- | ------------------------------------------ | ------------------------- | ------------------------------------------- | ------------ |
| Three.js                       | 0.187.0                       | rysowanie                                  | scena w Chrome            | nie podnosić: postprocessing wymaga < 0.188 | READY        |
| React + React Three Fiber      | 19.3.1 + 9.8.2                | opis sceny                                 | j.w.                      | —                                           | READY        |
| Drei                           | 10.7.9                        | wczytywanie modeli, dobór gęstości pikseli | j.w.                      | —                                           | READY        |
| Rapier (`@react-three/rapier`) | 2.2.0                         | to, co spada i się zderza                  | poduszka spada na podłogę | połowa wagi aplikacji                       | READY        |
| GSAP                           | 3.15.1                        | ruch wyreżyserowany                        | lampa, drzwi, szuflada    | własna licencja bezpłatna                   | READY        |
| React Postprocessing           | 3.2.2 (postprocessing 6.39.6) | poświata, winieta, kolor                   | zrzuty                    | najdroższy element obrazu                   | READY        |
| Zustand                        | 5.1.0                         | stan gry                                   | testy                     | —                                           | READY        |
| Recast Navigation              | 0.44.0                        | drogi postaci                              | test: omija przeszkodę    | jeszcze nie w scenie                        | READY        |
| glTF Transform + Meshoptimizer | 4.5.1 + 1.3.0                 | zmniejszanie modeli                        | 12 modeli, 872 kB         | —                                           | READY        |
| Maath                          | —                             | matematyka ruchu                           | —                         | powiela GSAP; jest tylko wewnątrz Drei      | NOT REQUIRED |
| Yuka                           | —                             | sterowanie postaciami                      | —                         | ostatnie wydanie z 2022; drogi liczy Recast | NOT REQUIRED |

## Japoński

| Narzędzie                                     | Wersja                  | Gdzie działa         | Próba                                                                                      | Ograniczenia                                                                  | Zamiennik     | Status               |
| --------------------------------------------- | ----------------------- | -------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ------------- | -------------------- |
| WanaKana                                      | 5.3.1                   | aplikacja            | 1500 haseł Tomu II: 0 niezgodności z kaną                                                  | partykuły obsługuje własny kod                                                | —             | READY                |
| ts-fsrs                                       | 6.0.1                   | aplikacja            | terminy, zapis i odczyt                                                                    | próba ocenia wszystko jako „dobrze”                                           | —             | READY                |
| JMdict Simplified                             | 3.6.2, stan z 7.12.2026 | tylko kontrola       | 1944 hasła znalezione, 25 podejrzanych                                                     | CC BY-SA 4.0; słownik nie ocenia naturalności zdań                            | —             | READY                |
| Kuromoji                                      | 0.1.2                   | tylko kontrola       | 3 znane błędy czytania                                                                     | nierozwijany od 2023                                                          | JMdict        | PARTIAL              |
| Kuroshiro                                     | —                       | —                    | —                                                                                          | materiał jest już w romaji                                                    | Kuromoji      | NOT REQUIRED         |
| Głosy Windows (Haruka, Ayumi, Ichiro, Sayaka) | Windows                 | aplikacja            | Whisper usłyszał poprawnie 9 z 12 zdań u 3 głosów, 2 nierozstrzygnięte, 1 inaczej (着ます) | Sayaka niesprawdzona; akcent niesprawdzony; inny komputer może nie mieć głosu | VOICEVOX      | PARTIAL              |
| VOICEVOX                                      | 0.26.2 do pobrania      | przygotowanie nagrań | brak silnika, został pusty folder ustawień                                                 | 1,9 GB; wymaga podpisu postaci                                                | głosy Windows | REQUIRES USER ACTION |

VOICEVOX jest opcjonalny.

## Dokumenty, dane i zasoby

| Narzędzie                                 | Wersja  | Próba                                                    | Ograniczenia                                                  | Status  |
| ----------------------------------------- | ------- | -------------------------------------------------------- | ------------------------------------------------------------- | ------- |
| python-docx (Tom I)                       | 1.2.0   | 612 haseł, 110 zdań, 10 tabel gramatyki                  | —                                                             | READY   |
| pdfplumber (Tom II)                       | 0.11.11 | 1500 haseł, 322 zdania, wszystkie liczby działów zgodne  | —                                                             | READY   |
| PyMuPDF                                   | 2.2     | drugi odczyt PDF bez różnic                              | AGPL, tylko lokalnie                                          | READY   |
| Zod                                       | 4.6.7   | odrzuca rekord z cudzego tomu i powtórzony identyfikator | —                                                             | READY   |
| Rejestr zasobów                           | —       | 57 pozycji, 0 problemów                                  | większość to pozycje do wyboru; pobrano tylko teksturę tatami | READY   |
| Poly Haven, Quaternius, Kenney, ambientCG | —       | przejrzane katalogi                                      | CC0                                                           | READY   |
| Poly Pizza                                | —       | przejrzany katalog                                       | część prac CC-BY: sprawdzać każdą                             | PARTIAL |

## Kontrola jakości

| Narzędzie                | Wersja           | Próba                                                                                          | Status |
| ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------- | ------ |
| TypeScript (tryb ścisły) | 6.0.3            | 0 błędów; wersja 7 nie działa jeszcze z typescript-eslint                                      | READY  |
| ESLint / Prettier        | 10.17.0 / 3.10.2 | 0 uwag                                                                                         | READY  |
| Vitest + fast-check      | 5.1.2 + 4.11.0   | 58 z 58                                                                                        | READY  |
| Playwright Test + axe    | 1.66.0 + 4.14.1  | 10 z 10, 0 naruszeń dostępności                                                                | READY  |
| Porównywanie wyglądu     | Playwright       | wykryło celowe zepsucie; 3 powtórki bez fałszywego alarmu. Wzorce są ważne tylko dla tej karty | READY  |
| Pomiar płynności         | `npm run perf`   | 25 → 41 kl./s na karcie Intel; 60 nieosiągnięte                                                | READY  |

## Próby A–M

|     | Próba                        | Wynik     | Dowód                                                                           |
| --- | ---------------------------- | --------- | ------------------------------------------------------------------------------- |
| A   | Tabela z DOCX                | zaliczona | `data/generated/tom-1.json`, `reports/COUNTS.md`                                |
| B   | Wielokolumnowa tabela z PDF  | zaliczona | `data/generated/tom-2.json`, dwa parsery zgodne                                 |
| C   | Słowa i homonimy             | zaliczona | `reports/LINGUISTIC_VERIFICATION.md`: 392 homonimy wskazane, nie rozstrzygnięte |
| D   | Prosty model i GLB           | zaliczona | `assets/raw`, `assets/previews`                                                 |
| E   | Optymalizacja                | zaliczona | `reports/asset-optimize.json`, walidator Khronos: 0 błędów                      |
| F   | Model w scenie three.js      | zaliczona | `tests/e2e/__screenshots__`                                                     |
| G   | Zmiana stanu                 | zaliczona | zdanie gasi lampę, obraz ciemnieje o ponad 20%                                  |
| H   | Aplikacja w przeglądarce     | zaliczona | Chrome, 0 błędów w konsoli                                                      |
| I   | Automatyczny test interakcji | zaliczona | `npm run e2e`                                                                   |
| J   | Zrzut i ocena obrazu         | zaliczona | poprawiono krawędź mgły na telefonie                                            |
| K   | Zapis lokalny                | zaliczona | odświeżenie strony, dwie karty, uszkodzony plik                                 |
| L   | Powtórki FSRS                | zaliczona | testy jednostkowe                                                               |
| M   | Japoński głos                | częściowa | `reports/SPEECH_VERIFICATION.md`; akcentu nikt nie sprawdził                    |

To sprawdzian narzędzi, nie gotowa gra.

## Scena próbna

Scena próbna z etapu przygotowań została zastąpiona właściwym światem. Jej ograniczenia (nieruchomy obraz, każde wykonane zdanie liczone jako „dobrze”, jeden wzorzec zdania) już nie obowiązują; aktualne ograniczenia gry są w `reports/STATUS.md`.

## Odtworzenie od zera

```powershell
npm ci
npm run data:import
npm run data:jmdict
npm run check
```

Modele: `npm run assets`. Płynność: `npm run perf`. Mowa: `npm run speech:verify` (potrzebuje faster-whisper w systemowym Pythonie).

Zmiany poza tym folderem: wtyczka `claude-code-setup` pobrana do pamięci podręcznej Claude Code, włączona tylko tutaj.

# Stan budowy Kotoby

Stan na 15.12.2026. Ten plik jest punktem startu dla każdej kolejnej sesji i każdego modelu: mówi, co naprawdę działa, co sprawdzono, czego brakuje i od czego zacząć. Wizja nadrzędna: `docs/KONSTYTUCJA.md`. Zasady pracy: `CLAUDE.md`. Układ kodu: `docs/ARCHITECTURE.md`.

Ogólny postęp względem konstytucji: około 78% (szacunek, nie pomiar). Fundament (dane, słownik, symulacja, silnik zdań, nauka, zapis) jest zbudowany i przetestowany. Największy brak to sam świat: istnieją 3 miejsca z około 10 zaplanowanych.

## Jak uruchomić

- `npm install` (raz), potem `npm run dev` i http://127.0.0.1:5199 (`&place=clock` otwiera od razu zegar nieba)
- `npm run check`: pełna kontrola. `npm run perf`: pomiar płynności. `npm run report:world`, `npm run report:mechanics`, `node tools/report/sentence-coverage.ts`: raporty liczone z kodu.
- Pierwsza grywalna wersja (mieszkanie i miasto) to commit `202f64c` na `main`. Zegar nieba leży na gałęzi `zegar-nieba`, jeszcze bez commita. Kopia plików sprzed budowy świata: `.cache/przed-konstytucja/`.

## Co działa (sprawdzone uruchomieniem)

| Obszar | Co jest | Jak sprawdzono |
|---|---|---|
| Dane | Tom I: 612 haseł (596 bez powtórek), 110 zdań, 12 działów. Tom II: 1500 haseł, 322 zdania, 13 działów. Źródła nietknięte, poprawki w osobnej warstwie. | testy jednostkowe, `data:verify` |
| Świat | Mieszkanie (8 pomieszczeń, 121 rzeczy), Miasto (11 części, 65 rzeczy) i Zegar nieba (6 części, 69 rzeczy). 53 czynności (dwie, puszczenie i zakręcenie wody, bez słowa japońskiego, bo Tom I go nie ma), 15 czynności sytuacyjnych, 20 cech, 34 słowa nieba (pora dnia, tempo czasu, dni tygodnia, miesiące, pogoda, wiatr, pora roku, niebo). Reżyser otoczenia: latarnie i lampy o zmroku, znaki dni i miesięcy, słońce i księżyc na łuku zegara, światła miniaturowego miasteczka. Cofanie, ustawienie świata od nowa. Progi łączą miejsca: do mieszkania wchodzi się z ogrodu miasta, na zegar przez górę; kliknięciem albo zdaniem (Ie ni haitte / Ie wo dete / Machi ni itte kudasai). | testy w przeglądarce, zrzuty |
| Zegar nieba | Tarcza z miniaturowym miastem, które zapala światła w nocy; wskazówki obracane myszą (minutowa przez dwunastkę zmienia godzinę, godzinowa przez północ zmienia dzień); przewijanie o godzinę i dzień, zatrzymanie czasu, zapamiętanie chwili i porównanie z nią jednym przyciskiem. Krąg dni z latarniami wczoraj–dziś–jutro–pojutrze, krąg miesięcy, ogród liczb ze znakami 1–10 i tacą, na której kładzie się kamienie. Czas świata cofa się osobnym krokiem i nigdy nie miesza się z czasem powtórek. | 41 testów jednostkowych (`tests/unit/clock.test.ts`), 5 testów w przeglądarce (`tests/e2e/clock.spec.ts`), zrzuty dnia, nocy, poranka, tarczy i telefonu |
| Świat → język | Wskazana rzecz pokazuje słowo, cechy i czynności; czynność z listy wykonuje się w świecie i dostaje swoje zdanie po japońsku. Rzeczy da się przenosić ręką. Wskazana postać staje się wykonawcą. Silnik umie powiedzieć, która jest godzina, jaki dzień, miesiąc i pogoda (`describeSky`). | testy w przeglądarce, testy silnika |
| Język → świat | Silnik zdań (bez zewnętrznego modelu): rozumie 106 ze 110 zdań Tomu I, 14 z nich wykonuje w mieszkaniu, 13 sprawdza ze stanem świata; Tom II: 249 z 322. Rozróżnia: wykonane, już tak jest, prawda/fałsz, odpowiedź na pytanie, poprawne ale niewykonalne w tej scenie, konstrukcja nieobsługiwana, błąd językowy. Zdania o czasie: pytania (Ima nanji desu ka? Ashita wa nan youbi desu ka?), stwierdzenia sprawdzane z zegarem i niebem (Kyou wa ka youbi desu. Ame ga futte imasu.), polecenia z porą, które przestawiają zegar (Yoru hachi ji ni suwatte kudasai → 20:00). Każda z 1440 minut doby: gra ją mówi, rozumie i uznaje za prawdę, z Tomem II i bez niego. | testy silnika, w tym 27 z audytu języka (`tests/unit/linguist.test.ts`), testy w przeglądarce, `reports/SENTENCE_ENGINE.md` |
| Nauka | Lekcje 3/5/10/15/30 minut i bez limitu, 6 poziomów wsparcia, zakres po działach i stanie słów. 27 z 40 rodzin zadań, w tym zadania wykonywane w świecie (wskaż, wykonaj polecenie, ustaw rzecz, zegar, kilka poleceń, zdanie jako odpowiedź, połóż na tacy tyle kamieni, wskaż albo ustaw dzień w ogrodzie zegara) i opis otoczenia (jaka pogoda, pora dnia, pora roku). Pamięć osobno dla każdego znaczenia, powtórki FSRS z prawdziwej historii odpowiedzi, zapisywanie mylonych par. Bez serii, kar i liczenia zaległości. | testy nauki, 10 testów lekcji w przeglądarce |
| Uczciwość pytań | W trakcie pytania świat nie pokazuje nazw (karta rzeczy, warstwa nazw, nagłówek, pole zdania), a ostatnie zdanie znika z ekranu. Zegar świata stoi na czas pytania. Przyciski znaków (dzień, liczba kamieni) mówią po polsku, co robią, ale nie zdradzają słowa. Odpowiedź wpisana kaną lub kanji nie jest liczona jako błąd: gra prosi o romaji. | testy w przeglądarce |
| Tom II (DLC) | Przełącznik w grze. Dane i nazwy Tomu II pobierają się dopiero po włączeniu. Po włączeniu rzeczy i miejsca dostają nazwy z Tomu II (kanapa, biurko, przedpokój, peron, tarcza zegara, miesiące od czerwca, zeszły i przyszły miesiąc…), po wyłączeniu znikają. | testy jednostkowe i w przeglądarce (brak żądań tom-2 przed włączeniem) |
| Atlas słów | Niebo wszystkich haseł aktywnych tomów, wyszukiwanie po polsku i w romaji, relacje między słowami, przejście od słowa do rzeczy w świecie, pierścienie pamięci, „ćwicz”, „znam / nie znam”. | testy w przeglądarce |
| Obserwatorium | Wyłącznie dane zapisane: stan słów, trafność umiejętności (dopiero od progu), plan powtórek, działy, mylone pary, liczba rodzin zadań. Archiwum: zapis do pliku, wczytanie, osobne zerowanie świata i pamięci. | test w przeglądarce |
| Zapis | Wersja 2, sam się zapisuje w przeglądarce; świat i nauka osobno; migracja z wersji 1; uszkodzony zapis jest ratowany, kopia zostaje, a gracz od razu widzi komunikat. Stary zapis po przebudowie sceny nie odstawia stałych rzeczy na dawne miejsca, a to, co na nich leży, idzie razem z nimi. | testy zapisu, test w przeglądarce |
| Obraz | Poziomy jakości: sama dobiera, niska, średnia, wysoka, najwyższa, własna (cienie, pogoda, wygładzanie, ostrość). 4–6 wywołań rysowania na klatkę; 60–113 klatek/s na zintegrowanej karcie Intel UHD (zegar nieba 76–113). | test w przeglądarce, `reports/PERFORMANCE.md` |
| Tryb bez obrazu 3D | Ten sam świat jako lista rzeczy; czynności, zdania i lekcje działają. Włącza się sam, gdy przeglądarka nie ma WebGL 2. Bez przenoszenia rzeczy ręką. Pogoda podana słowami. | test w przeglądarce |
| Dźwięk | Deszcz, wiatr i krótkie tony zdarzeń, liczone w przeglądarce. Wyłączony, dopóki gracz go nie włączy. | test w przeglądarce (bez odsłuchu przez człowieka) |
| Lektor | Japoński głos przeglądarki czyta kanę, nigdy romaji. Bez japońskiego głosu gra mówi o tym wprost. | `reports/SPEECH_VERIFICATION.md` |
| Telefon | 390×844 i 844×390: narzędzia u góry, zdanie u dołu, nic się nie nakłada ani nie wychodzi poza ekran; rozwinięty panel nieba przewija się w miejscu. | zrzut z emulacji, nie z prawdziwego telefonu |

## Ostatnia pełna kontrola

15.12.2026, `npm run check`, kod wyjścia 0: typy, ESLint, format, 430 testów jednostkowych (17 plików), kontrola modeli, rejestr licencji (57 zasobów, 0 problemów), 33 z 33 testów w przeglądarce.

## Gotowość miejsc z konstytucji

| Miejsce | Stan |
|---|---|
| Mieszkanie | zbudowane, grywalne |
| Miasto (City of Objects) | zbudowane w pierwszej wersji; znane drobne wady modeli (kolor zamku z piasku, proporcje kilku zwierząt), brak torów, zegar na szkole stoi, mieszkańcy nie reagują na noc |
| Zegar nieba (Celestial Clock) | zbudowany w pierwszej wersji. Brakuje: liczenia pieniędzy, zmiany liczby osób, „han” (wpół do); setki, tysiące i dziesiątki tysięcy stoją jako bryły bez zadań |
| Gastronomic Universe, Human Action Theatre, Social Constellation, Nature Ecosystem, Attribute Garden, Anime & Fantasy Dimension, Hall of Abstract Language | niezbudowane |
| Dzielnice DLC (Tom II) | niezbudowane; Tom II istnieje jako słownik, atlas, zdania, zadania słowne i nazwy rzeczy we wszystkich istniejących miejscach |

Pokrycie: swój obraz w świecie ma 289 z 596 haseł Tomu I (48%), szczegóły w `reports/WORLD_COVERAGE.md`. Dział „Czas, liczby i dni tygodnia” ma obraz dla 40 z 50 haseł. Bez obrazu są prawie całe działy: rodzina, anime, flirt, wyrazy funkcyjne, a z przymiotników 33 z 48.

## Silniki „fizyki języka”

| Silnik | Stan |
|---|---|
| Rzeczowniki jako rzeczy | działa |
| Czasowniki jako czynności + rejestr czynności | działa |
| Relacje przestrzenne (na, w, pod…) | działa |
| Zdania wykonywalne | działa, także z porą dnia i dniem tygodnia |
| Świat → zdanie (Reverse Reality) | działa dla czynności, stanów, godziny i nieba |
| Przymiotniki jako cechy | częściowo: cechy rzeczy, sprawdzanie zdań o cechach, zadanie „zmień cechę”; bez materii zmienianej suwakiem |
| Liczebniki jako ilości | działa w pierwszej wersji: liczenie rzeczy, kamienie na tacy, zegar, kalendarz; bez pieniędzy i liczby osób |
| Laboratorium partykuł | częściowo: role partykuł przy zdaniu, zadanie wyboru partykuły |
| Komory kontrastu, Maszyna czasu gramatycznego | niezbudowane |
| Światy równoległe, piaskownica przyczyn, kreator scen, paleta poleceń, żywa populacja z własnym dniem | niezbudowane |

## Rodziny zadań

Zbudowanych 27 z 40. Niezbudowane (fabryka odpowiada dla nich „niedostępne”, więc nie trafiają do lekcji ani statystyk): wybór postaci-rzeczy-czynności, nazwij cechę, kontrast, forma a przebieg zdarzenia, odpowiedz postaci, zapamiętaj scenę, co się zmieniło, przetłumacz zdanie o scenie, znajdź błąd, zakupy, podróż, zmiana osoby mówiącej, własna scena i zdanie. Liczby dla każdej rodziny i każdego miejsca: `reports/MECHANICS.md` (generator `npm run report:mechanics`, przebieg trwa kilka minut). Przynajmniej jedno zadanie da się ułożyć dla 582 z 596 haseł Tomu I, ale zasięg jest nierówny: przywołanie słowa i tłumaczenie obejmują prawie wszystko, wskazanie i nazwanie rzeczy 150 haseł, a wybór partykuły, opis ustawienia, zmiana cechy, liczenie i opis otoczenia tylko po 3–9 haseł.

## Ograniczenia, o których trzeba pamiętać

- Naturalność wymowy i akcent tonalny nie są zweryfikowane; potrzebny słuchacz znający japoński.
- Progi i liczby w silniku nauki (kiedy słowo jest „dobrze znane”, ile kroków ma lekcja) to założenia, nie pomiary.
- Tabela partykuł-dystraktorów i polskie glosy zdań (dosłowne) nie były sprawdzone przez osobę znającą japoński.
- Silnik zdań nie obsługuje m.in.: wyliczeń to/ya, zdań względnych, trybów warunkowych, -te mo, -takute, -te kureru/shimau, deshou, strony biernej i sprawczej. Zgłasza je jako „nieobsługiwane”, nie jako błąd.
- Zdania o czasie: godzinę sprawdza się z dokładnością do 2 minut; „wczoraj padało” nie da się sprawdzić, bo świat pamięta tylko dzisiejszą pogodę; „han” (wpół do) jest nieznanym słowem, bo nie ma go w tomach.
- 13 haseł z nierozstrzygniętą poprawką pisowni jest domyślnie pomijanych w zadaniach; decyzja autora czeka w `data/review/proposals.json`.
- Własne zdanie wykonane bez podpowiedzi liczy się jako próba dla każdego jego słowa, także partykuł.
- Dźwięk jest skromny (dwie warstwy tła i tony zdarzeń) i nieodsłuchany przez człowieka.
- Płynność i raport rodzin zadań liczono przy pogodzie i porze dnia ze startu gry, na jednym komputerze.
- Sprawdzenie na prawdziwym telefonie nie było możliwe.

## Zegar nieba: co wyszło przy budowie (15.12.2026)

Nowe testy znalazły w silniku zdań błędy, które dotyczyły też starszych miejsc, i wszystkie są poprawione: „yo ji” (czwarta) pisane osobno było błędem językowym; „yon ji”, „shi ji” i „kyuu ji” przechodziły bez uwagi (teraz gra podaje właściwą formę); po włączeniu Tomu II „hachi ji sanjuppun” znaczyło „pół godziny”, jedenasta liczyła się jako zero, a miesięcy od czerwca nie dało się sprawdzić; w zdaniu „yoru hachi ji ni” godzina była czytana bez wieczoru; „Machi ni itte kudasai” na górze prowadziło do miniatury zamiast do miasta. W interfejsie: kliknięcie w tacę trafiało w leżący na niej kamień, którego karta nie miała przycisków tacy; rozwinięty panel nieba wchodził pod pole zdania. Stare zapisy po powiększeniu zegara przywracały wskazówki i domy na dawne miejsca; teraz zapis pamięta położenie tylko rzeczy, które się ruszają.

## Audyty z 14.12.2026

Trzy niezależne przeglądy i to, co z nich wynikło.

**Rozdział tomów.** Żadne hasło Tomu II nie trafia do ocenianego materiału Tomu I. Poprawiono: słowa pomocnicze są oznaczone jako nieoceniane, działy Tomu II znikają z zakresu po jego wyłączeniu, filtr stanu słów działa też w ostatnim kroku lekcji i w zadaniu o kalendarzu.

**Japoński.** Poprawiono: liczenie ludzi, zwierząt i rzeczy oraz odpowiedź „nie ma”; „X wo dete” wyprowadza z X; osoby się pyta (ni kiku) i rozmawia się z nimi (to hanasu); w zeszycie pisze się „ni”; „mado ga akete” i podobne dostają poprawkę partykuły; formy „mogę” i „chcę” nie powstają od czasowników samoistnych; zwykłe słowa nie są brane za liczebniki; lektor czyta „ti” i „di” w zapożyczeniach. Zostało świadomie: dosłowne polskie glosy, „nooto wo kaite” wpisane przez gracza przechodzi bez uwagi, zdania z dwojgiem znaczeń bywają tłumaczone jednym z nich. Cztery uwagi do znaczeń haseł czekają na autora w `data/review/proposals.json` (klucz `meanings`).

**Tester.** Poprawiono: nagłówek i karta słowa nie przejmują kliknięć w rzeczy pod nimi; wejście do domu; opis czynności słowami w trybie bez obrazu; awaria po wklejeniu bardzo długiej odpowiedzi; zdanie na ekranie podpowiadające odpowiedź; niewidoczny komunikat o uszkodzonym zapisie; nakładanie się napisów na telefonie. Próby psucia zapisu (29 uszkodzonych lub obcych zapisów, brak miejsca, zablokowana pamięć przeglądarki, 6 plików do wczytania): żadna nie wywróciła gry. Wyszły z nich dwie poprawki: gra mówi, że nie może się zapisać (wcześniej Archiwum twierdziło, że zapisuje się sama), a przykład w polu zdania znika na czas pytania, bo bywał szukaną odpowiedzią.

## Od czego zacząć następną sesję

1. `npm run check`. Ostatnio przeszło w całości, więc każda porażka jest nowa.
2. Gałąź `zegar-nieba`: przejrzeć zmiany i zapisać je commitem (za zgodą użytkownika), potem połączyć z `main`.
3. Decyzje autora z `data/review/proposals.json`: 13 poprawek pisowni i 4 uwagi do znaczeń. Osobno: tytuły działów Tomu I nie mają w źródle polskich znaków („Najwazniejszych Czasownikow”) i tak są pokazywane w grze.
4. Kolejne miejsce świata, najlepiej takie, które pokryje działy bez obrazu (rodzina: Social Constellation, 34 hasła bez obrazu; przymiotniki: Attribute Garden). Deklaracja w `src/content/base`, modele w `src/app/models`, przejście w polu `gates` sceny (z `noun`, jeśli miejsce ma nazwę), test w `tests/e2e`, zrzut i ocena obrazu, dopisanie miejsca do `tools/perf/measure.ts`, odświeżenie raportów.
5. Brakujące rodziny zadań, potem dzielnice DLC, komory kontrastu i maszyna czasu.
6. Odsłuch lektora i dźwięku przez człowieka oraz próba na prawdziwym telefonie.

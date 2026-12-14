# Silnik zdań: pokrycie zdań autora

Plik tworzy `node tools/report/sentence-coverage.ts`. Nie edytuj go ręcznie.

Słownik: z adnotacjami (`data/annotations`). Scena próby: mieszkanie (`HOME_SCENE`), postać `resident`, nic nie jest zaznaczone, każde zdanie uruchamiane na sucho (`dryRun`).

„Rozumie” znaczy: analiza zakończona statusem `ok`, czyli silnik zbudował ramę znaczeniową albo rozpoznał zwrot. Nie znaczy to, że ktokolwiek sprawdził naturalność zdania: to umie ocenić tylko człowiek.

## Tom I (słownik: sam Tom I)

Zdań: **110**. Zrozumianych (`parse.status = ok`): **106** (96.4%).
Wykonywanych w mieszkaniu: **14**. Sprawdzanych ze stanem świata albo z odpowiedzią: **10**.

| Wynik analizy | Zdań |
| --- | ---: |
| ok | 106 |
| unsupported | 4 |
| language-error | 0 |
| w tym: słowo spoza haseł | 0 |
| w tym: słowo bardzo podobne do hasła | 0 |
| w tym: brak w silniku | 0 |

| Co silnik robi ze zdaniem | Zdań |
| --- | ---: |
| wykonuje w mieszkaniu (`executed`) | 12 |
| wykonuje (świat już jest w tym stanie) (`already`) | 2 |
| sprawdza: prawda (`true`) | 2 |
| sprawdza: fałsz (`false`) | 6 |
| odpowiada na pytanie (`answered`) | 2 |
| rozumie, nic do wykonania (`understood`) | 57 |
| rozumie, czasownik ma osobną sytuację (`situational`) | 5 |
| rozumie, w mieszkaniu niewykonalne (`not-executable`) | 20 |
| konstrukcja nieobsługiwana (`unsupported`) | 4 |

### Zdania wykonywane

| Zdanie | Czynność |
| --- | --- |
| Hon wo yomimasu. | read book |
| Mizu wo nomimasu. | drink water |
| Watashi wa nihongo wo naraimasu. | study |
| Anime wo mimasu. | watch |
| Mainichi benkyou shimasu. | study |
| Heya wo souji shimasu. | tidy study |
| Denki wo keshite kudasai. | turn-off light-kitchen |
| Ofuro ni hairimasu. | enter bath |
| Gohan wo tabemasu. | eat rice |
| Hachi ji ni okimasu. | get-up |
| Mainichi nihongo wo benkyou shimasu. | study |
| Yukkuri hanashite kudasai. | talk |
| Taisetsu na koto wo hanashimasu. | talk |
| Chotto matte kudasai. | wait |

### Niezrozumiane: konstrukcja poza obsługiwanym podzbiorem

| Zdanie | Tłumaczenie autora | Powód |
| --- | --- | --- |
| Haiboku shitemo akiramenai! | Nie poddaję się mimo porażki! | ustępstwo „nawet jeśli” (-te mo) |
| Aitakute tamaranai desu. | Nie mogę wytrzymać bez ciebie. | chęć w formie łączącej (-takute) |
| Me ga au tabi ni tokimekimasu. | Gdy nasze oczy się spotykają, serce mi drżeje. | zdanie określające rzeczownik (na przykład „hon wo yomu hito”) |
| Anime ga suki dakara desu. | Ponieważ lubię anime. | kopuła bez orzecznika |

## Tom II (słownik: oba tomy)

Zdań: **322**. Zrozumianych (`parse.status = ok`): **249** (77.3%).
Wykonywanych w mieszkaniu: **4**. Sprawdzanych ze stanem świata albo z odpowiedzią: **31**.

| Wynik analizy | Zdań |
| --- | ---: |
| ok | 249 |
| unsupported | 15 |
| language-error | 58 |
| w tym: słowo spoza haseł | 55 |
| w tym: słowo bardzo podobne do hasła | 3 |
| w tym: brak w silniku | 0 |

| Co silnik robi ze zdaniem | Zdań |
| --- | ---: |
| wykonuje w mieszkaniu (`executed`) | 3 |
| wykonuje (świat już jest w tym stanie) (`already`) | 1 |
| sprawdza: prawda (`true`) | 2 |
| sprawdza: fałsz (`false`) | 27 |
| odpowiada na pytanie (`answered`) | 2 |
| rozumie, nic do wykonania (`understood`) | 133 |
| rozumie, czasownik ma osobną sytuację (`situational`) | 9 |
| rozumie, w mieszkaniu niewykonalne (`not-executable`) | 72 |
| zgłasza błąd języka (`language-error`) | 58 |
| konstrukcja nieobsługiwana (`unsupported`) | 15 |

### Zdania wykonywane

| Zdanie | Czynność |
| --- | --- |
| Sofa de terebi wo mimasu. | watch tv |
| Juuichi ji ni nemasu. | sleep bed |
| Shichi ji ni okimasu. | get-up |
| Yoku anime wo mimasu. | watch |

### Niezrozumiane: konstrukcja poza obsługiwanym podzbiorem

| Zdanie | Tłumaczenie autora | Powód |
| --- | --- | --- |
| Ginkou to hon'ya no aida ni kissaten ga arimasu. | Między bankiem a księgarnią jest kawiarnia. | wyliczanie „A to B” |
| Kotoba ga wakaranakute komarimashita. | Nie rozumiałem słów i miałem kłopot. | przeczenie w formie łączącej (-nakute) |
| Tetsudatte kureta hito ni orei wo iimashita. | Podziękowałem osobie, która mi pomogła. | ktoś zrobił coś dla mnie (-te kureta) |
| Atama wo utte shimaimashita. | Uderzyłem się w głowę. | czynność dokonana albo niechciana (-te shimaimashita) |
| Beekon to tamago wo yakimasu. | Smażę boczek z jajkiem. | wyliczanie „A to B” |
| Haha ga bentou wo tsukutte kuremashita. | Mama zrobiła mi bento. | ktoś zrobił coś dla mnie (-te kuremashita) |
| Asa to yoru ni neko ni esa wo yarimasu. | Karmię kota rano i wieczorem. | wyliczanie „A to B” |
| Ashita wa hareru deshou. | Jutro pewnie się przejaśni. | przypuszczenie z „deshou” |
| Kono machi wa basu ga nakute fuben desu. | W tym mieście nie ma autobusów, to niewygodne. | przeczenie w formie łączącej (-nakute) |
| Ongaku wo kiku no ga suki desu. | Lubię słuchać muzyki. | partykuła „no” po orzeczeniu |
| Osoku made kaeranai to shinpai da yo. | Martwię się, kiedy wracasz tak późno. | cytat albo warunek z partykułą „to” |
| Pan ya gyuunyuu wo kaimashita. | Kupiłem m.in. chleb i mleko. | wyliczanie z partykułą „ya” |
| Tetsudatte kurete, arigatou gozaimasu. | Dziękuję bardzo za pomoc. | ktoś robi coś dla mnie, forma łącząca (-te kurete) |
| Nodo ga itakute koe ga denai. | Boli mnie gardło i nie mogę mówić. | chęć w formie łączącej (-takute) |
| Kangoshi ga netsu wo hakatte kuremashita. | Pielęgniarka zmierzyła mi temperaturę. | ktoś zrobił coś dla mnie (-te kuremashita) |

### Niezrozumiane: słowo spoza haseł

Autor użył w zdaniu słowa, którego nie ma wśród haseł aktywnych tomów ani w tabeli słów strukturalnych silnika. Graczowi silnik zgłosiłby tu nieznane słowo. To nie jest błąd gramatyki: do decyzji autora, czy słowo ma zostać hasłem.

| Zdanie | Tłumaczenie autora | Słowo spoza haseł |
| --- | --- | --- |
| Shinjuku de densha wo norikaemasu. | Przesiadam się do pociągu w Shinjuku. | «Shinjuku» |
| Ocha no tame ni oyu wo wakashimasu. | Gotuję wodę na herbatę. | «oyu» |
| Kono toori ni wa mise ga ooi desu. | Na tej ulicy jest dużo sklepów. | «ooi» |
| Shingou ga ao ni narimashita. | Światło zmieniło się na zielone. | «ao» |
| Ginkou de okane wo oroshimasu. | Wypłacam pieniądze w banku. | «oroshimasu» |
| Sensei ni shinro wo soudan shimashita. | Poradziłem się nauczyciela co do przyszłości. | «shinro» |
| Shokugo ni osara wo araimasu. | Po jedzeniu zmywam naczynia. | «Shokugo» |
| Yuugata ni gohan wo takimasu. | Wieczorem gotuję ryż. | «Yuugata» |
| Kono peeji wo kopii shite kudasai. | Proszę skopiować tę stronę. | «peeji» |
| Kodomo ga booru wo kerimashita. | Dziecko kopnęło piłkę. | «booru» |
| Kutsu no himo wo musubimasu. | Wiążę sznurówki. | «himo» |
| Sentakumono wo tatande kudasai. | Proszę poskładać pranie. | «Sentakumono» |
| Tana no ue ni shashin wo kazarimasu. | Stawiam zdjęcie na półce. | «kazarimasu» |
| Ano tokei wa susunde imasu. | Tamten zegar się spieszy. | «susunde» |
| Karendaa ni yotei wo kakimasu. | Zapisuję plany w kalendarzu. | «yotei» |
| Posutaa wo teepu de harimasu. | Przyklejam plakat taśmą. | «harimasu» |
| Chawan ni gohan wo yosoimasu. | Nakładam ryż do miseczki. | «yosoimasu» |
| Yakan de oyu wo wakashimasu. | Gotuję wodę w czajniku. | «oyu» |
| Denshi renji de bentou wo atatamemasu. | Podgrzewam bento w mikrofalówce. | «atatamemasu» |
| Hamigakiko ga nakunarimashita. | Skończyła się pasta do zębów. | «nakunarimashita» |
| Kono shanpuu wa ii nioi ga shimasu. | Ten szampon ładnie pachnie. | «nioi» |
| Natsu wa tiishatsu de juubun desu. | Latem wystarczy T-shirt. | «juubun» |
| Kyuujitsu wa jiinzu wo hakimasu. | W wolne dni noszę dżinsy. | «Kyuujitsu» |
| Jagaimo wo yudemasu. | Gotuję ziemniaki. | «yudemasu» |
| Pan ni hamu wo hasamimasu. | Wkładam szynkę do chleba. | «hasamimasu» |
| Oomisoka ni soba wo tabemasu. | W sylwestra je się sobę. | «Oomisoka» |
| Oosaka de takoyaki wo tabemashita. | W Osace jadłem takoyaki. | «Oosaka» |
| Koucha ni miruku wo iremasu ka. | Dodać mleka do czarnej herbaty? | «miruku» |
| Otousan wa ogenki desu ka. | Jak się czuje twój tata? | «ogenki» |
| Ano kata wa donata desu ka. | Kim jest tamta osoba? | «donata» |
| Okyaku-sama, irasshaimase. | Witamy, szanowni klienci. | «Okyaku» |
| Kodomo no koro, pairotto ni naritakatta. | Jako dziecko chciałem zostać pilotem. | «koro» |
| Juuyon sai no toki, anime ni hamarimashita. | Gdy miałem czternaście lat, wciągnąłem się w anime. | «toki», «hamarimashita» |
| Mikka de shukudai wo owarasemashita. | Skończyłem zadanie w trzy dni. | «owarasemashita» |
| Hachi ni sasaremashita. | Użądliła mnie pszczoła. | «sasaremashita» |
| Inu no koudou wo kansatsu shimasu. | Obserwuję zachowanie psa. | «kansatsu» |
| Inu no esa ga nakunarimashita. | Skończyła się karma dla psa. | «nakunarimashita» |
| Tenki yohou ni yoruto, ashita wa ame desu. | Według prognozy pogody jutro będzie padać. | «yoruto» |
| Sora ni shiroi kumo ga ukande imasu. | Na niebie unoszą się białe chmury. | «ukande» |
| Oshougatsu ni matsu wo kazarimasu. | Na Nowy Rok dekoruje się gałązkami sosny. | «kazarimasu» |
| Nihon ni wa kazan ga ooi desu. | W Japonii jest dużo wulkanów. | «ooi» |
| Kodomo wa asai puuru de asobimasu. | Dzieci bawią się w płytkim basenie. | «puuru» |
| Shibuya wa nigiyaka na machi desu. | Shibuya to gwarna dzielnica. | «Shibuya» |
| Kono mondai wa kantan desu. | To zadanie jest proste. | «mondai» |
| Shujinkou wa juugo sai no shounen desu. | Główny bohater to piętnastoletni chłopak. | «shounen» |
| Pooshon de HP wo kaifuku shimasu. | Odnawiam punkty życia miksturą. | «kaifuku» |
| Boukensha no girudo ni touroku shimashita. | Zarejestrowałem się w gildii poszukiwaczy przygód. | «Boukensha» |
| Kimi tte hontou ni omoshiroi ne. | Naprawdę jesteś zabawna. | «Kimi» |
| Shikashi, kekka wa dame deshita. | Jednak wynik był zły. | «kekka», «dame» |
| Pen mata wa enpitsu de kaite kudasai. | Proszę pisać długopisem lub ołówkiem. | «Pen» |
| Kore kara yoroshiku onegaishimasu. | Liczę na dobrą współpracę. | «yoroshiku» |
| Fukuro wa kekkou desu. | Torba niepotrzebna, dziękuję. | «kekkou» |
| Kaze de hana ga tsumatte imasu. | Przez przeziębienie mam zatkany nos. | «tsumatte» |
| Kono byouin ni wa kanja ga ooi desu. | W tym szpitalu jest dużo pacjentów. | «ooi» |
| Sofu wa byouki de nyuuin shite imasu. | Dziadek leży w szpitalu z powodu choroby. | «nyuuin» |

### Do decyzji autora: słowo bardzo podobne do hasła (propozycje do data/review/proposals.json)

Silnik nie zna słowa, ale zna hasło pisane prawie tak samo (różnica długiej samogłoski albo podwójnej spółgłoski). To albo literówka w zdaniu, albo poprawne słowo spoza haseł. Silnik niczego w danych nie zmienia; o każdej pozycji decyduje autor.

| Id | Zdanie | Słowo w zdaniu | Podobne hasło | Uwaga narzędzia |
| --- | --- | --- | --- | --- |
| t2-s0168 | Puroguramaa wa mainichi koodo wo kakimasu. | «koodo» | koudou | „koodo” (kod) to poprawne słowo zapożyczone; raczej brak hasła niż literówka |
| t2-s0183 | Kaado wo mittsu erande kudasai. | «Kaado» | kado | „kaado” (karta) to poprawne słowo zapożyczone; raczej brak hasła niż literówka |
| t2-s0222 | Taki no oto ga kikoemasu. | «oto» | otto | „oto” (dźwięk) to poprawne słowo; raczej brak hasła niż literówka |

## Słowa pomocnicze w zdaniach Tomu I

Słowa, których nie ma wśród haseł Tomu I, a które silnik zna z własnej tabeli (`src/semantics/structural.ts`). Są pokazywane z tłumaczeniem i nigdy nie są oceniane. Gwiazdka: słowo niestrukturalne, wzięte wprost ze zdań autora.

| Słowo | Znaczenie | W ilu zdaniach |
| --- | --- | ---: |
| desu | być (grzecznie) | 36 |
| ga | podmiot | 24 |
| imasu | (czynność trwa) | 7 |
| issho ni \* | razem | 5 |
| no | przynależność | 5 |
| watashi | ja | 4 |
| au \* | spotkać się | 3 |
| akirameru \* | poddać się, porzucić | 2 |
| anata | ty | 2 |
| deshita | był (grzecznie) | 2 |
| furu \* | padać (deszcz, śnieg) | 2 |
| ji | godzina (na zegarze) | 2 |
| kono | ten | 2 |
| koto \* | sprawa, rzecz (niematerialna) | 2 |
| mainichi \* | codziennie | 2 |
| na | (łącznik przymiotnika) | 2 |
| onegaishimasu \* | poproszę | 2 |
| sono | ten (przy tobie) | 2 |
| ano | tamten | 1 |
| chotto \* | chwilę, trochę | 1 |
| dakara \* | dlatego, ponieważ | 1 |
| dokidoki \* | bicie serca | 1 |
| doushite \* | dlaczego | 1 |
| egao \* | uśmiech | 1 |
| fushigi \* | dziwny, tajemniczy | 1 |
| gozaimasu \* | (bardzo grzecznie) | 1 |
| hoshii | (chcę, żeby) | 1 |
| ippai | jeden | 1 |
| kimaru \* | być ustalonym | 1 |
| koko | tutaj | 1 |
| kore | to (przy mnie) | 1 |
| kurau \* | przyjąć (cios) | 1 |
| mune \* | pierś, serce | 1 |
| nan | co | 1 |
| nanji | która godzina | 1 |
| nigate \* | słaba strona, nie odpowiada mi | 1 |
| nijuu | 20 | 1 |
| nin | osób | 1 |
| noboru \* | wspinać się | 1 |
| okaasan \* | mama (grzecznie) | 1 |
| oyogu \* | pływać | 1 |
| sai | lat (wiek) | 1 |
| saku \* | kwitnąć | 1 |
| shiai \* | mecz | 1 |
| shita | dół, pod | 1 |
| sonnani \* | tak bardzo | 1 |
| tabi \* | raz, za każdym razem | 1 |
| tamaranai \* | nie do wytrzymania | 1 |
| taosu \* | pokonać | 1 |
| tokimeku \* | drżeć z emocji | 1 |
| tokui \* | mocna strona, dobrze mi idzie | 1 |
| tsukau \* | używać | 1 |
| tsukiau \* | chodzić z kimś | 1 |
| tsukue \* | biurko | 1 |
| tte | jeśli chodzi o | 1 |
| ue | góra, na | 1 |
| yasumu \* | odpoczywać | 1 |
| yori | niż | 1 |
| yurusu \* | wybaczyć | 1 |
| zutto \* | cały czas, zawsze | 1 |

---
name: dlc-curriculum-isolation
description: 'Rozdzielenie Tomu I (podstawa) i Tomu II (DLC) w danych, paczce, nauce i interfejsie. Użyj przy każdej zmianie ładowania danych, zapisu, ćwiczeń, wyszukiwania lub świata, która dotyka obu tomów.'
---

# Izolacja tomów

## Granice

| Miejsce    | Zabezpieczenie                                                                          |
| ---------- | --------------------------------------------------------------------------------------- |
| Dane       | `volumeSchema` odrzuca rekord z innego tomu; identyfikatory `t1-` i `t2-`               |
| Pobieranie | osobny import w `src/data/curriculum.ts`; plik Tomu II pobiera się dopiero po włączeniu |
| Nauka      | funkcje dostają `Curriculum`, nigdy pliki JSON bezpośrednio                             |
| Świat      | rzecz z hasłem `t2-` istnieje wizualnie, ale jej nazwa jest nieznana bez Tomu II        |

## Sprawdź przy każdej zmianie

1. `grep -rn "tom-2.json" src` zwraca tylko `src/data/curriculum.ts`.
2. `npm run build`: osobny plik `dist/assets/tom-2-*.js`.
3. Testy „Tom II” w `tests/unit/learning.test.ts` i `tests/e2e/workshop.spec.ts`.
4. Wyłączenie tomu nie kasuje postępów, a ponowne włączenie je przywraca.

Powtórka słowa z Tomu I w Tomie II jest dozwolona. W drugą stronę słowo z Tomu II nie może się pojawić przy samym Tomie I: ani w zadaniu, ani w błędnych odpowiedziach, ani w podpowiedzi.

To rozdział treści, nie zabezpieczenie przed kopiowaniem: plik na serwerze może pobrać każdy, kto zna adres.

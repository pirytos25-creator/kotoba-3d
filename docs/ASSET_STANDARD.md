# Standard modeli

| Sprawa        | Zasada                                                                               |
| ------------- | ------------------------------------------------------------------------------------ |
| Jednostka     | 1 jednostka = 1 metr, w Blenderze i w three.js                                       |
| Moduł budynku | 1 ken = 1,82 m; mata tatami 0,91 × 1,82 m                                            |
| Ustawienie    | podstawa na wysokości 0, środek w punkcie zero, przód na −Y w Blenderze (+Z w glTF)  |
| Nazwa modelu  | `kt_<kategoria>_<nazwa>[_wariant]`, małe litery bez polskich znaków                  |
| Część ruchoma | osobny węzeł `part_<nazwa>`, punkt obrotu tam, gdzie zawias                          |
| Materiał      | `mat_<klucz>` wyłącznie z `PALETTE` w `tools/blender/kit.py`                         |
| UV            | 1 jednostka UV = 1 metr, więc tekstura ma ten sam rozmiar na każdym modelu           |
| Wymiary       | specyfikacja podaje metry; odchyłka powyżej 6% (i 1 cm) zatrzymuje fabrykę           |
| Trójkąty      | limit `maxTriangles` w specyfikacji, przekroczenie zatrzymuje fabrykę                |
| Słowa         | `vocabulary` zawiera identyfikatory haseł z `data/generated`, nigdy przepisany tekst |

Droga modelu: `assets/specs/*.json` → `npm run assets:forge` → `assets/raw` i `assets/previews` → `npm run assets:optimize`
→ `public/assets/models` → `npm run assets:validate` → `npm run assets:registry`. Całość: `npm run assets`.

Kompresja: geometria Meshopt, tekstury WebP do 1024 px. KTX2 nie jest używany, bo w systemie nie ma programu `toktx`;
WebP mniej waży przy pobieraniu, ale zajmuje więcej pamięci karty graficznej. Wróć do tej decyzji, gdy tekstur będzie dużo.

Cienie odświeżają się tylko w ruchu. Kod, który porusza modelem inaczej niż przez stan świata, musi wywołać `shadowsMoveFor(ms)`.

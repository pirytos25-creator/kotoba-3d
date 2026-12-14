---
name: blender-diorama-production
description: 'Produkcja modeli 3D projektu skryptami Blendera: generator, specyfikacja, eksport GLB, optymalizacja i kontrola. Użyj przy każdym nowym lub zmienianym modelu.'
---

# Fabryka modeli

Wymiary, nazwy i materiały: `docs/ASSET_STANDARD.md`. Ogólna wiedza o Blenderze: skille użytkownika `blender-core` i `blender-asset-qa`.

## Procedura

1. Zanim zbudujesz: sprawdź `assets/registry.json` i licencje przez `asset-license-audit`. Istniejący model CC0 bywa lepszy niż nowy.
2. Generator w `tools/blender/generators.py` z klocków `Kit` (`box`, `cylinder`); dodaj do `GENERATORS`. Wariant to parametr, nie kopia generatora.
3. Wpis w `assets/specs/*.json`: wymiary, limit trójkątów, hasła.
4. `npm run assets:forge`. Obejrzyj podgląd z `assets/previews`, nie tylko kod wyjścia.
5. `npm run assets:optimize`, `assets:validate`, `assets:registry`.
6. Pokaż model w scenie i zrób zrzut.

## Znane pułapki

- Dwie powierzchnie w jednej płaszczyźnie migoczą. Odsuń je o kilka milimetrów.
- Fazka `profile=0.5`; inna daje schodki na miękkich rzeczach.
- Każda część, którą aplikacja porusza, to osobny węzeł `part_*`.
- MCP Blendera działa, ale dodatek jest starszy niż serwer. Masowa produkcja idzie skryptem bez okna; MCP służy do oglądania.
- Generatorów 3D, obrazów i wideo przez MCP nie używaj bez wyraźnej zgody: mogą kosztować.

## Zaliczone, gdy

Fabryka i walidator kończą się kodem 0, podgląd obejrzany, model wygląda dobrze przy świetle sceny z bliska i z kamery gry.

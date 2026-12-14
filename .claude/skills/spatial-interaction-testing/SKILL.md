---
name: spatial-interaction-testing
description: 'Testy działania sceny 3D w prawdziwej przeglądarce: kliknięcia, zdania, fizyka, zapis, dostępność, zrzuty porównawcze. Użyj po każdej zmianie widocznej lub klikalnej.'
---

# Testy w przeglądarce

`npm run e2e` buduje aplikację i uruchamia prawdziwy Chrome z oknem (port 4197). Wzór testów: `tests/e2e/workshop.spec.ts`.

## Zasady

- Sprawdzaj skutek w świecie, nie sam komunikat. Zgaszona lampa ma zmienić jasność obrazu.
- Czekaj na spoczynek sceny (`waitForRest`), nie na stałą liczbę sekund.
- Stan 3D czytaj przez `window.__kotoba` (tylko z `?debug`). Potrzebny nowy odczyt dodaj w `Stage.tsx`.
- Każdy test automatycznie pada przy błędzie w konsoli i przy połączeniu z obcym serwerem. Nie wyłączaj tego.
- Komputer 1280×720 i telefon 390×844.
- Każda rzecz dostępna myszą ma być dostępna z klawiatury.

## Zrzuty wzorcowe

Różnica: obejrzyj oba obrazy z raportu (`npx playwright show-report`). Dopiero gdy zmiana jest zamierzona, `npm run e2e:update` i ponowne obejrzenie. Wzorce zależą od karty graficznej; na innym komputerze trzeba je utworzyć od nowa.

Do badania na żywo: chrome-devtools MCP (konsola, sieć, zrzuty) i Playwright MCP (klikanie). Znalezisko zamień w test.

## Zaliczone, gdy

Całe `npm run e2e` przechodzi, a nowy test choć raz pokazał, że potrafi nie przejść.

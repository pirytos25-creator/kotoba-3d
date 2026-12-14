---
name: threejs-performance-audit
description: 'Pomiar i poprawa płynności sceny three.js / R3F. Użyj, gdy scena klatkuje, po dodaniu świateł, modeli lub efektów oraz przed zamknięciem etapu.'
---

# Płynność

Komputer użytkownika ma Intel UHD (tej karty używa Chrome) i RTX 4050. Liczy się Intel.

## Procedura

1. Zamknij inne karty ze sceną. `npm run perf` mierzy w prawdziwym oknie Chrome i zapisuje `reports/PERFORMANCE.md`. Chrome bez okna rysuje procesorem, więc jego wynik jest bezwartościowy.
2. Porównaj warianty z wyłączonym elementem; popraw to, co kosztuje najwięcej. Nie zgaduj.
3. Zmieniaj jedną rzecz naraz i mierz ponownie. Wynik waha się o kilka klatek, więc powtórz pomiar przy małej różnicy.
4. Ręcznie: `?debug` daje `__kotoba.stats()`, a `&off=shadows,post,msaa&dpr=1` wyłącza elementy.

## Co już ustalono

- Cienie co klatkę to 156 z 219 wywołań rysowania. Odświeżanie w ruchu (`src/app/shadows.tsx`) podniosło wynik z 25 do 40 kl./s.
- Koszt tworzą piksele (postprocessing, wygładzanie), nie trójkąty.
- Światło punktowe z cieniem to sześć przebiegów. Jedno na scenę.
- Powtarzalne elementy łącz przez instancje, zanim dodasz ich więcej.

## Progi robocze

Intel, okno 1452×732: 30 kl./s to minimum, 60 to cel. Do 150 wywołań rysowania w spoczynku. Gdy próg nie jest spełniony, podaj liczbę, nie „działa płynnie”.

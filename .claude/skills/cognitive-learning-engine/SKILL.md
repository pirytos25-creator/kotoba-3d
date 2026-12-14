---
name: cognitive-learning-engine
description: 'Powtórki FSRS i zasady uczenia się: kiedy powtórzyć słowo, jak ocenić odpowiedź, co wolno nazwać postępem. Użyj przy zmianach w src/learning/scheduler.ts, zapisie kart i ocenianiu.'
---

# Silnik nauki

`src/learning/scheduler.ts` jest jedynym miejscem, które zna bibliotekę ts-fsrs (wersja 6, FSRS-7). Reszta używa `createReviewScheduler`.

## Zasady

- Ocena wynika z tego, co gracz zrobił: samodzielnie, z podpowiedzią, po błędzie, po obejrzeniu odpowiedzi. Podpowiedziane nie jest „good”.
- Rozpoznanie słowa, przypomnienie i użycie w zdaniu to różne umiejętności. Nie zaliczaj jednej za drugą.
- Homonimy mają osobne karty (osobne identyfikatory).
- Błąd ma pokazać, co się nie zgadza, i dać kolejną próbę.
- Bez fałszywego sukcesu, sztucznych serii i presji czasu jako domyślnej.
- Aktywny tom ogranicza nowe karty. Karty wyłączonego tomu zostają w zapisie, ale nie są podawane.

## Stan obecny

Próba warsztatowa ocenia każde wykonane zdanie jako „good”. To zaślepka: przed prawdziwą nauką trzeba wprowadzić ocenianie według zasad powyżej.

## Zaliczone, gdy

`tests/unit/learning.test.ts` przechodzi: lepsza ocena daje późniejszy termin, błąd skraca odstęp, termin nie wypada przed powtórką, zapis i odczyt nie zmieniają obliczeń. Twierdzenie o skuteczności nauki wymaga badania z ludźmi, nie testu jednostkowego.

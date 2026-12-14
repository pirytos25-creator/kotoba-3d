---
name: procedural-exercise-generation
description: 'Generowanie ćwiczeń ze słów i zdań autora. Użyj przy tworzeniu generatora zadań, błędnych odpowiedzi lub wariantów zdań.'
---

# Generowanie ćwiczeń

Generatora jeszcze nie ma. Powstanie w `src/learning/exercises.ts` jako czysta funkcja z ziarnem losowości: to samo ziarno daje to samo ćwiczenie.

## Wejście

`Curriculum` (tylko aktywne tomy), karty do powtórki, stan świata. Nic innego.

## Zasady

1. Każde słowo oceniane ma identyfikator hasła. Odmiana wyłącznie przez `conjugate`.
2. Zdanie powstaje z wzorca autora (sekcja `grammar` i `sentences`), z podmianą w obrębie tego samego rodzaju słowa. Poprawne gramatycznie nie znaczy sensowne: „zjedz lampę” odrzuć listą dozwolonych par rzecz–czynność.
3. Błędna odpowiedź musi być naprawdę błędna. Odrzuć synonimy (61 grup o tym samym polskim znaczeniu) i inne dopuszczalne zapisy (`spellingVariants`).
4. Pytanie po romaji o homonim wymaga kontekstu, który wskazuje jedno znaczenie.
5. Hasła z `data/review/proposals.json` pomijaj, dopóki autor nie zdecyduje.

## Testy wymagane razem z generatorem

fast-check na wielu ziarnach: dokładnie jedna poprawna odpowiedź, brak powtórzonych opcji, zero identyfikatorów z wyłączonego tomu, powtarzalność dla tego samego ziarna, poprawna odpowiedź przechodzi przez `executeSentence`, jeśli zadanie dotyczy świata. Dodatkowo przeczytaj 30 losowych zadań i podaj, ile było bez sensu.

---
name: asset-license-audit
description: 'Licencje i pochodzenie każdego zasobu: modeli, tekstur, dźwięków, fontów, słowników, głosów. Użyj przed pobraniem zasobu i przed wydaniem.'
---

# Licencje

Rejestr: `assets/registry.json`, schemat `registrySchema` w `src/data/assets.ts`, tabela dla człowieka `docs/ASSET_REGISTER.md` (generowana).

## Przed pobraniem

1. Otwórz stronę konkretnego zasobu i zapisz jej adres. Nie polegaj na tym, co „zwykle” daje serwis: na Poly Pizza obok CC0 są prace CC-BY.
2. Dozwolone bez pytania: CC0 oraz CC-BY z autorem. Brak licencji, „tylko niekomercyjnie” lub niejasne warunki: odrzuć.
3. Pobierz pojedynczy zasób lub mały zestaw, nie cały katalog. Nie uruchamiaj plików dołączonych do paczki.
4. Wpisz do rejestru nazwę, adres, licencję, autora, rozmiar, format, cel, powiązane hasła i stan optymalizacji.
5. `npm run assets:registry` musi pokazać 0 problemów.

## Pamiętaj poza modelami

- JMdict: CC BY-SA 4.0, wymaga podania źródła. Teraz służy tylko do kontroli; pokazanie jego treści w grze oznacza obowiązek atrybucji.
- VOICEVOX: warunki zależą od postaci, potrzebny podpis.
- GSAP: bezpłatna licencja własna, nie MIT.
- PyMuPDF: AGPL, tylko narzędzie lokalne, nie trafia do aplikacji.
- Modele z własnych generatorów: źródłem jest ten projekt.

## Przed wydaniem

Każdy plik w `public/` ma wpis w rejestrze, a ekran „Autorzy” zawiera wszystkie wymagane podpisy.

import type { RelationType } from '../../src/lexicon/annotations.ts';

/**
 * Zapis reguł adnotacji. Specyfikacja znaczenia to słowa rozdzielone spacją, czytane po kolei:
 * nazwa części mowy ustawia `pos`, nazwa natury znaczenia ustawia `kind`, „!” kasuje znaczniki
 * odziedziczone z reguły ogólniejszej, każde inne słowo dopisuje znacznik tematyczny.
 * „adj” w regule działu znaczy: przymiotnik, a jego rodzaj wynika z formy („… na”, „… no”,
 * „(da)” to na-przymiotnik; jedno słowo zakończone na „i” to i-przymiotnik).
 */
export interface SenseRules {
  /** Reguła ogólna: klucz to tytuł tematu albo numer działu (temat ma pierwszeństwo). */
  defaults: Readonly<Record<string, string>>;
  /** Zakres identyfikatorów (włącznie) ze specyfikacją nakładaną na regułę ogólną. */
  ranges: readonly (readonly [from: string, to: string, spec: string])[];
  /** Wyjątek dla jednego hasła: „identyfikator romaji” i specyfikacja nakładana na końcu. */
  fixes: readonly (readonly [ref: string, spec: string])[];
}

/** Typ, hasło „od”, hasło „do” (oba jako „identyfikator romaji”), uzasadnienie po polsku. */
export type RelationRow = readonly [type: RelationType, from: string, to: string, why: string];

export interface CorrectionRow {
  /** „identyfikator romaji”; romaji to zarazem zapis autora (`original`). */
  ref: string;
  proposed: string;
  reason: string;
  /** „autor” nie występuje: żadnej poprawki autor jeszcze nie potwierdził. */
  verification: 'narzędzie' | 'niesprawdzone';
  exerciseImpact: string;
  /** false tam, gdzie zapis autora może być zamierzony i lektor ma czytać go bez zmian. */
  usedForSpeech: boolean;
}

/** Zamknięty słownik znaczników. Literówka w regule zatrzymuje budowanie. */
export const TAG_GROUPS = {
  'czynności i codzienność': [
    'istnienie',
    'ruch',
    'zmysly',
    'komunikacja',
    'myslenie',
    'nauka',
    'praca',
    'posiadanie',
    'codziennosc',
    'sen',
    'postawa',
    'zmiana',
    'tworzenie',
    'wysilek',
    'pomoc',
    'umiejetnosc',
    'sprzatanie',
    'predkosc',
    'zycie',
    'stan',
    // gramatyka czasownika: dzieje się samo (bez form „mogę” i „chcę”) albo nie tworzy formy „mogę”
    'samoistne',
    'bez-moge',
  ],
  'dom i rzeczy': [
    'dom',
    'sprzet',
    'meble',
    'kuchnia',
    'lazienka',
    'higiena',
    'sypialnia',
    'salon',
    'naczynia',
    'narzedzie',
    'przedmioty',
    'przybory',
    'material',
    'instalacja',
    'swiatlo',
    'dzwiek',
    'bezpieczenstwo',
    'dokument',
    'uroda',
  ],
  jedzenie: [
    'jedzenie',
    'napoj',
    'owoc',
    'warzywo',
    'mieso',
    'owoce-morza',
    'danie',
    'przyprawa',
    'slodycze',
    'nabial',
    'alkohol',
    'herbata',
    'gotowanie',
    'restauracja',
    'posilek',
    'smak',
  ],
  ludzie: [
    'ludzie',
    'rodzina',
    'relacja',
    'romans',
    'emocje',
    'zawod',
    'charakter',
    'wyglad',
    'cialo',
    'zdrowie',
    'choroba',
    'ubranie',
    'dodatki',
  ],
  miejsca: [
    'miasto',
    'budynek',
    'transport',
    'podroz',
    'poczta',
    'zakupy',
    'pieniadze',
    'szkola',
    'kierunek',
    'polozenie',
    'geografia',
    'japonia',
  ],
  'czas i liczby': [
    'czas',
    'kalendarz',
    'dzien-tygodnia',
    'miesiac',
    'pora-dnia',
    'pora-roku',
    'czestotliwosc',
    'zegar',
    'kolejnosc',
    'liczba',
    'licznik',
    'ilosc',
    'stopien',
    'swieto',
  ],
  natura: [
    'natura',
    'pogoda',
    'zwierze',
    'ptak',
    'owad',
    'ryba',
    'roslina',
    'krajobraz',
    'niebo',
    'woda',
    'ogien',
    'temperatura',
  ],
  'kultura i rozrywka': [
    'hobby',
    'sport',
    'muzyka',
    'sztuka',
    'media',
    'gra',
    'anime',
    'fantasy',
    'magia',
    'walka',
    'bron',
    'sila',
    'religia',
    'technologia',
    'komputer',
    'internet',
  ],
  cechy: ['kolor', 'rozmiar', 'ksztalt', 'ocena', 'porownanie'],
  język: [
    'jezyk',
    'partykula',
    'pytanie',
    'spojnik',
    'zwrot',
    'powitanie',
    'pozegnanie',
    'podziekowanie',
    'przeprosiny',
    'prosba',
    'reakcja',
    'grzecznosc',
    'potoczne',
    'zaimek',
    'wskazujace',
    'przyrostek',
    'przeczenie',
    'pewnosc',
  ],
} as const satisfies Record<string, readonly string[]>;

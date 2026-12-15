/**
 * Model świata: czyste dane, bez grafiki i Reacta. Wszystko, co widać w scenie, jest obrazem tego
 * stanu, a każde zdanie i każde kliknięcie zmienia najpierw stan, dopiero potem obraz.
 * Jednostki: metry, sekundy. Oś X na wschód, Y w górę, Z na południe.
 */

export type Vec3 = [x: number, y: number, z: number];
export type StateValue = boolean | number | string | null;

/** Cecha rzeczy, od której zależy, jakie czynności mają na niej sens. */
export const TRAITS = [
  'actor', // postać: wykonuje czynności
  'animal',
  'openable', // stan open
  'switchable', // stan on
  'light', // świeci, gdy on
  'screen', // pokazuje obraz, gdy on
  'container', // można coś włożyć do środka
  'surface', // można coś położyć na wierzchu
  'seat',
  'bed',
  'bath',
  'edible',
  'drinkable',
  'vessel', // naczynie: stan fill
  'readable',
  'writable',
  'portable', // da się podnieść i przenieść
  'washable', // stan clean
  'breakable', // stan broken
  'tap', // źródło wody: stan on
  'sounding', // gra dźwięk, którego można słuchać
  'stove',
  'mirror',
  'phone',
  'instrument',
  'wearable',
  'cuttable',
  'tool',
  'vehicle',
  'plant',
  'money',
  'ticket',
  'ingredient', // surowy składnik: do gotowania, nie do zjedzenia wprost
  'dusk-light', // światło, które świat sam zapala po zmroku (latarnia)
  'sign', // znak pojęcia (dzień tygodnia, liczba): nazywa czas albo ilość, a nie przedmiot
  'clock-hand', // wskazówka zegara świata: da się nią obrócić
  'tally', // taca do liczenia: leży na niej tyle rzeczy, ile powie gracz
] as const;
export type Trait = (typeof TRAITS)[number];

/** Wzorzec rzeczy: co to jest, jak się nazywa i co potrafi. Egzemplarze w scenie tylko się do niego odwołują. */
export interface Archetype {
  key: string;
  /** Hasło nazywające rzecz. null = rekwizyt tła: gra nigdy o niego nie pyta. */
  noun: string | null;
  /** Inne hasła nazywające tę samą rzecz (drugie słowo autora albo słowo z Tomu II). */
  alsoNouns?: readonly string[];
  /** Klucz modelu w warstwie obrazu. */
  model: string;
  traits: readonly Trait[];
  /** Stan początkowy egzemplarza. */
  state?: Readonly<Record<string, StateValue>>;
  /** Szerokość (X), wysokość (Y), głębokość (Z). */
  size: Vec3;
  /** Wysokość blatu nad podstawą, jeśli jest inna niż wysokość bryły. */
  surfaceY?: number;
  /** Miejsce wewnątrz, względem środka podstawy, od którego układane są rzeczy w środku. */
  inside?: Vec3;
  /** Gdzie staje postać, żeby użyć rzeczy: przesunięcie względem środka podstawy w układzie rzeczy. */
  useFrom?: Vec3;
  /** Polski opis dla czytników ekranu, gdy rzecz nie ma hasła. */
  label?: string;
  /** Parametry wyglądu dla modelu parametrycznego (kolor, zawartość, wariant). */
  look?: Readonly<Record<string, string | number | boolean>>;
}

export interface Anchor {
  relation: 'on' | 'in' | 'held';
  host: string;
}

export interface Entity {
  id: string;
  kind: string;
  room: string;
  pos: Vec3;
  /** Obrót wokół osi Y w radianach; 0 = przód rzeczy patrzy na południe (+Z). */
  yaw: number;
  anchor: Anchor | null;
  state: Record<string, StateValue>;
  /** Zjedzone, wypite do dna albo usunięte ze sceny. Zostaje w danych, żeby dało się cofnąć. */
  gone: boolean;
}

export interface EntityInit {
  id: string;
  kind: string;
  room: string;
  pos?: Vec3;
  yaw?: number;
  on?: string;
  in?: string;
  state?: Record<string, StateValue>;
  /** Rzecz znana scenie, ale na początku nieobecna (kolejne kamienie do liczenia). */
  gone?: boolean;
}

export interface Doorway {
  to: string;
  at: Vec3;
  /** Drzwi, które muszą być otwarte, żeby przejść. */
  door?: string;
}

export interface Room {
  id: string;
  /** Hasło nazywające miejsce. */
  noun: string | null;
  alsoNouns?: readonly string[];
  label: string;
  /** Prostokąt podłogi: [minX, minZ, maxX, maxZ]. */
  floor: [number, number, number, number];
  floorY: number;
  /** Wolny punkt podłogi, przez który prowadzą drogi postaci. */
  hub: Vec3;
  doors: readonly Doorway[];
  /** Egzemplarz oświetlenia, który rozjaśnia pokój. */
  light?: string;
  outdoor?: boolean;
  /** Nawierzchnia: brak oznacza deski. Czyta ją tylko warstwa obrazu. */
  ground?: Ground;
  /** Część miejsca, której nie ma w spisie na ekranie: służy drogom postaci. */
  quiet?: boolean;
  /** Balustrada wokół miejsca na zewnątrz (balkon). */
  railing?: boolean;
}

export const GROUNDS = [
  'planks',
  'tiles',
  'tatami',
  'stone',
  'deck',
  'asphalt',
  'grass',
  'water',
  'sand',
  'paving',
  'soil',
  'gravel',
  'raked', // żwir zagrabiony w równe linie (ogród kamienny)
] as const;
export type Ground = (typeof GROUNDS)[number];

export const WEATHERS = ['clear', 'cloudy', 'rain', 'snow', 'storm', 'fog'] as const;
export type Weather = (typeof WEATHERS)[number];
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

/** Chwila odłożona do porównania. */
export interface Moment {
  minute: number;
  weekday: number;
  month: number;
}

/** Czas i pogoda symulacji. Nie ma nic wspólnego z prawdziwym czasem powtórek. */
export interface Environment {
  /** Minuty od północy, od 0 do 1440 (bez końca przedziału). Ułamek to sekundy. */
  minute: number;
  /** 0 = poniedziałek. */
  weekday: number;
  /** 1–12. */
  month: number;
  weather: Weather;
  /** 0–1. */
  wind: number;
  /** Ile minut świata mija w sekundzie; 0 = czas stoi. */
  flow: number;
  /** Chwila zapamiętana przez gracza: na tarczy widać ją jako blade wskazówki. */
  mark: Moment | null;
}

/** Próg do innego miejsca świata: rzecz, przez którą się przechodzi, i pokój po drugiej stronie. */
export interface Gate {
  entity: string;
  /** Czynność, która prowadzi przez próg. */
  action: string;
  to: string;
  arrive: string;
  label: string;
  /** Hasło miejsca po drugiej stronie progu: „machi ni itte” prowadzi przez ten próg. */
  noun?: string;
}

export interface SceneDef {
  id: string;
  title: string;
  /** Hasło nazywające całe miejsce (machi), jeśli autor je podał. */
  noun?: string | null;
  rooms: readonly Room[];
  entities: readonly EntityInit[];
  env?: Partial<Environment>;
  /** Pokój, w którym „wraca się do domu”. */
  home?: string;
  gates?: readonly Gate[];
  /** Wysokość ścian wnętrza; brak oznacza scenę bez ścian. */
  wallHeight?: number;
  /** Z której strony kamera wita gracza (radiany od południa na wschód); brak = ukos wspólny dla świata. */
  view?: { azimuth: number };
}

export interface ActionRequest {
  action: string;
  actor: string;
  object?: string;
  /** Odbiorca, miejsce docelowe albo rzecz, do której odnosi się czynność. */
  target?: string;
  /** Pokój docelowy przy czynnościach ruchu. */
  room?: string;
  /** Hasło czasownika, którym czynność nazwano (ze zdania albo z koła czynności). */
  verb?: string;
}

export interface Process {
  id: number;
  request: ActionRequest;
  phase: 'approach' | 'act';
  path: Vec3[];
  elapsed: number;
  applied: boolean;
}

export interface WorldState {
  scene: string;
  entities: Record<string, Entity>;
  env: Environment;
  processes: Process[];
  /** Czynności czekające na swoją kolej, osobno dla każdej postaci. */
  queue: ActionRequest[];
  seq: number;
}

export type Failure =
  | { code: 'unknown-action'; action: string }
  | { code: 'no-actor'; actor: string }
  | { code: 'needs-object'; action: string }
  | { code: 'needs-target'; action: string }
  | { code: 'wrong-object'; action: string; object: string }
  | { code: 'wrong-target'; action: string; target: string }
  | { code: 'missing'; what: string }
  | { code: 'closed-inside'; object: string; container: string }
  | { code: 'blocked'; reason: string };

export type RequestResult =
  | { ok: true; outcome: 'started' | 'queued' | 'already'; action: string; request: ActionRequest }
  | { ok: false; failure: Failure; request: ActionRequest };

export const DEFAULT_ENV: Environment = {
  minute: 9 * 60,
  weekday: 1,
  month: 4,
  weather: 'clear',
  wind: 0.2,
  flow: 0,
  mark: null,
};

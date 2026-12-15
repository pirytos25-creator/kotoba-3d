/**
 * Które rodziny zadań gra naprawdę potrafi dziś ułożyć i dla ilu haseł Tomu I. Raport niczego nie
 * deklaruje: dla każdej rodziny i każdego hasła prosi prawdziwą fabrykę zadań o zadanie w każdym
 * miejscu świata i liczy, ile razy je dostał. Uruchom: npm run report:mechanics
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { BASE_ACTIONS, BASE_SITUATIONAL } from '../../src/content/base/actions.ts';
import { BASE_PLACES } from '../../src/content/base/places.ts';
import { BASE_PROPERTIES } from '../../src/content/base/properties.ts';
import { BASE_SKY_WORDS } from '../../src/content/base/sky.ts';
import { buildCurriculum } from '../../src/data/curriculum.ts';
import { volumeSchema } from '../../src/data/schema.ts';
import { MECHANICS, SUPPORT_LEVELS, type Mechanic, type Memory, type Scope } from '../../src/learning/contract.ts';
import { createExerciseFactory, IMPLEMENTED } from '../../src/learning/exercises.ts';
import { sceneFacts } from '../../src/learning/facts.ts';
import { annotationFileSchema } from '../../src/lexicon/annotations.ts';
import { buildLexicon } from '../../src/lexicon/lexicon.ts';
import { createSentenceEngine } from '../../src/semantics/engine.ts';
import { createEventBus } from '../../src/sim/events.ts';
import { Simulation } from '../../src/sim/simulation.ts';

const LABEL: Record<Mechanic, string> = {
  'object-identification': 'wskaż rzecz w świecie',
  'object-naming': 'nazwij rzecz',
  'action-identification': 'rozpoznaj czynność',
  'action-execution': 'wykonaj polecenie w świecie',
  'action-direction': 'wybierz postać, rzecz i czynność',
  'reverse-action': 'zobacz czynność i ją opisz',
  'property-transformation': 'zmień cechę rzeczy',
  'property-recognition': 'nazwij cechę',
  contrast: 'porównaj dwie sceny',
  'spatial-reconstruction': 'ustaw rzeczy według zdania',
  'spatial-description': 'opisz ustawienie',
  'quantity-manifestation': 'utwórz tyle rzeczy',
  'quantity-recognition': 'policz',
  clock: 'ustaw godzinę',
  calendar: 'dzień tygodnia, wczoraj–dziś–jutro',
  'sentence-assembly': 'ułóż zdanie',
  'sentence-execution': 'napisz zdanie, które zmieni świat',
  'particle-selection': 'wybierz partykułę',
  conjugation: 'dobierz formę czasownika',
  'temporal-reconstruction': 'forma a przebieg zdarzenia',
  'dialogue-response': 'odpowiedz postaci',
  'listening-to-reality': 'zrób to, co słyszysz',
  'audio-identification': 'rozpoznaj słowo ze słuchu',
  'scene-memory': 'zapamiętaj scenę',
  'missing-element': 'co się zmieniło',
  'semantic-association': 'połącz słowa',
  homonym: 'które znaczenie',
  'multi-step': 'kilka poleceń po kolei',
  'scene-translation': 'przetłumacz zdanie o scenie',
  'open-recall': 'przywołaj słowo bez listy',
  'reverse-translation': 'romaji → polski',
  'error-correction': 'znajdź błąd',
  shopping: 'zakupy',
  transport: 'podróż',
  perspective: 'zmień osobę mówiącą',
  'environment-description': 'opisz pogodę i miejsce',
  'free-composition': 'własna scena i zdanie',
  'source-sentence': 'odtwórz zdanie autora',
  'context-variation': 'znane słowo w nowym miejscu',
  'adaptive-contrast': 'para z własnych pomyłek',
};

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const curriculum = buildCurriculum([volumeSchema.parse(read('data/generated/tom-1.json'))]);
const lexicon = buildLexicon(curriculum, [annotationFileSchema.parse(read('data/annotations/tom-1.json'))]);
const engine = createSentenceEngine({
  lexicon,
  situational: BASE_SITUATIONAL,
  properties: BASE_PROPERTIES,
  sky: BASE_SKY_WORDS,
});
const factory = createExerciseFactory({ lexicon, curriculum, engine });
const scope: Scope = { volumes: [1], sections: [], topics: [], customSet: null, status: 'all' };
const now = new Date('2026-12-14T09:00:00.000Z');

const places = BASE_PLACES.map((place) => {
  const sim = new Simulation({
    scene: place.scene,
    archetypes: place.archetypes,
    actions: BASE_ACTIONS,
    bus: createEventBus(),
  });
  return {
    id: place.id,
    title: place.scene.title,
    sim,
    facts: sceneFacts(sim, { lexicon, scope, place: place.id, actor: 'resident', sky: BASE_SKY_WORDS }),
    world: { sim, context: { actor: 'resident', selected: null, focusRoom: null, history: [] } },
  };
});

const senses = lexicon.senses.filter((sense) => sense.canonicalId === sense.id);
// Jedna pamięć i pętla „miejsce na zewnątrz”: fabryka przygotowuje sytuację raz na miejsce, nie raz na hasło.
const memory: Memory = {};
const built = new Map<Mechanic, Array<Set<string>>>(
  IMPLEMENTED.map((mechanic) => [mechanic, places.map(() => new Set<string>())]),
);
places.forEach((place, index) => {
  for (const mechanic of IMPLEMENTED)
    for (const sense of senses)
      // Zadanie liczy się, gdy powstaje na którymkolwiek poziomie wsparcia.
      for (const level of SUPPORT_LEVELS) {
        const exercise = factory.generate({
          mechanic,
          target: sense.id,
          level,
          seed: `report:${mechanic}:${sense.id}`,
          scope,
          memory,
          facts: place.facts,
          now,
          speech: true,
          world: place.world,
        });
        // Liczy się tylko zadanie, które naprawdę ćwiczy to hasło: część rodzin, gdy nie umie go użyć,
        // układa zadanie z innych słów.
        if (!exercise?.targets.includes(sense.id)) continue;
        built.get(mechanic)![index]!.add(sense.id);
        break;
      }
});

const rows = IMPLEMENTED.map((mechanic) => {
  const byPlace = built.get(mechanic)!;
  return { mechanic, byPlace: byPlace.map((set) => set.size), built: new Set(byPlace.flatMap((set) => [...set])).size };
});
const missing = MECHANICS.filter((mechanic) => !IMPLEMENTED.includes(mechanic));
const reachable = new Set([...built.values()].flatMap((byPlace) => byPlace.flatMap((set) => [...set])));

const number = (mechanic: Mechanic) => String(MECHANICS.indexOf(mechanic) + 1).padStart(2, '0');
writeFileSync(
  'reports/MECHANICS.md',
  [
    '# Rodziny zadań: co gra naprawdę potrafi ułożyć',
    '',
    `Zaplanowanych rodzin: ${MECHANICS.length}. Zbudowanych: ${IMPLEMENTED.length}. Niezbudowanych: ${missing.length}.`,
    `Haseł Tomu I bez powtórek: ${senses.length}. Przynajmniej jedno zadanie da się ułożyć dla ${reachable.size} z nich.`,
    'Liczby pochodzą z prawdziwej fabryki zadań: dla każdej rodziny i każdego hasła raport prosi o zadanie w każdym',
    'miejscu świata, z włączonym lektorem, przy pogodzie i porze dnia ze startu gry. Fabryka sama odrzuca zadania, które jej kontrola uznała za niespójne',
    '(cel spoza zakresu, brak poprawnej odpowiedzi), więc policzone są tylko zadania spójne. Zadanie liczy się dla',
    'hasła tylko wtedy, gdy to hasło jest jego celem. Pamięć gracza jest w tym pomiarze pusta, dlatego rodziny,',
    'które potrzebują historii (znane słowo w nowym miejscu, para z własnych pomyłek), pokazują tu zero.',
    '',
    '## Zbudowane',
    '',
    `| Nr | Rodzina | Haseł, dla których powstaje zadanie | ${places.map((p) => p.title).join(' | ')} |`,
    `|---|---|---|${places.map(() => '---').join('|')}|`,
    ...rows.map(
      (row) =>
        `| ${number(row.mechanic)} | ${LABEL[row.mechanic]} (\`${row.mechanic}\`) | ${row.built} | ${row.byPlace.join(' | ')} |`,
    ),
    '',
    '## Niezbudowane',
    '',
    'Te rodziny istnieją tylko na liście. Fabryka zawsze odpowiada dla nich „niedostępne”, więc nie pojawiają się',
    'w lekcjach ani w statystykach.',
    '',
    ...missing.map((mechanic) => `- ${number(mechanic)} ${LABEL[mechanic]} (\`${mechanic}\`)`),
    '',
  ].join('\n'),
);
console.log(
  `Rodziny zadań: ${IMPLEMENTED.length} z ${MECHANICS.length}; zadanie da się ułożyć dla ${reachable.size} z ${senses.length} haseł.`,
);

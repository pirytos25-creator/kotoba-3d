import { existsSync, readFileSync } from 'node:fs';
import { BASE_ACTIONS } from '../../src/content/base/actions.ts';
import { BASE_PLACES } from '../../src/content/base/places.ts';
import { DLC_NAMES } from '../../src/content/dlc/names.ts';
import { buildCurriculum, type Curriculum } from '../../src/data/curriculum.ts';
import type { VolumeNumber } from '../../src/data/schema.ts';
import { annotationFileSchema, type AnnotationFile } from '../../src/lexicon/annotations.ts';
import { buildLexicon, type Lexicon } from '../../src/lexicon/lexicon.ts';
import { createEventBus, type EventBus, type KotobaEvent } from '../../src/sim/events.ts';
import { Simulation } from '../../src/sim/simulation.ts';
import { tom1, tom2 } from './data.ts';

/** Wspólne dane testów: słownik z adnotacjami (jeśli już są) i świeże mieszkanie. */
const annotations = (n: VolumeNumber): AnnotationFile[] => {
  const path = `data/annotations/tom-${n}.json`;
  return existsSync(path) ? [annotationFileSchema.parse(JSON.parse(readFileSync(path, 'utf8')))] : [];
};

export const curriculum1: Curriculum = buildCurriculum([tom1]);
export const curriculumBoth: Curriculum = buildCurriculum([tom1, tom2]);
export const lexicon1: Lexicon = buildLexicon(curriculum1, annotations(1));
export const lexiconBoth: Lexicon = buildLexicon(curriculumBoth, [...annotations(1), ...annotations(2)]);

interface World {
  sim: Simulation;
  bus: EventBus;
  events: KotobaEvent[];
}

/** Świeże miejsce świata; `tom2` dokłada nazwy rzeczy z rozszerzenia, tak jak robi to gra. */
function makePlace(id: 'home' | 'town' | 'clock', tom2 = false): World {
  const place = BASE_PLACES.find((p) => p.id === id);
  if (!place) throw new Error(`Brak miejsca ${id}`);
  const bus = createEventBus();
  const events: KotobaEvent[] = [];
  bus.onAny((e) => events.push(e));
  const sim = new Simulation({ scene: place.scene, archetypes: place.archetypes, actions: BASE_ACTIONS, bus });
  if (tom2) sim.setExtraNames(DLC_NAMES[id]);
  return { sim, bus, events };
}
export const makeHome = (tom2 = false): World => makePlace('home', tom2);
export const makeTown = (tom2 = false): World => makePlace('town', tom2);
export const makeClock = (tom2 = false): World => makePlace('clock', tom2);

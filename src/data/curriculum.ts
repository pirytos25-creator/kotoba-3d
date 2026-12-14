import { volumeSchema, type Entry, type Sentence, type Volume, type VolumeNumber } from './schema.ts';

// Każdy tom to osobny plik ładowany dopiero po włączeniu. Tom II (DLC) nie trafia do paczki startowej.
const loaders: Record<VolumeNumber, () => Promise<{ default: unknown }>> = {
  1: () => import('../../data/generated/tom-1.json'),
  2: () => import('../../data/generated/tom-2.json'),
};

/** Dział dokumentu: numer w tomie i tytuł dokładnie tak, jak zapisał go autor. */
export interface Section {
  volume: VolumeNumber;
  number: number;
  title: string;
}

export interface Curriculum {
  volumes: VolumeNumber[];
  sections: Section[];
  entries: Entry[];
  sentences: Sentence[];
}

export function buildCurriculum(volumes: Volume[]): Curriculum {
  return {
    volumes: volumes.map((v) => v.volume),
    sections: volumes.flatMap((v) => v.sections.map((s) => ({ volume: v.volume, number: s.index, title: s.title }))),
    entries: volumes.flatMap((v) => v.entries),
    sentences: volumes.flatMap((v) => v.sentences),
  };
}

export async function loadCurriculum(active: readonly VolumeNumber[]): Promise<Curriculum> {
  const volumes = await Promise.all(
    [...new Set(active)].sort().map(async (n) => volumeSchema.parse((await loaders[n]()).default)),
  );
  return buildCurriculum(volumes);
}

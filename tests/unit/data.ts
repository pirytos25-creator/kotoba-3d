import { readFileSync } from 'node:fs';
import { volumeSchema, type Volume } from '../../src/data/schema.ts';

const read = (n: 1 | 2): Volume => volumeSchema.parse(JSON.parse(readFileSync(`data/generated/tom-${n}.json`, 'utf8')));
export const tom1 = read(1);
export const tom2 = read(2);

export const entry = (romaji: string, volume: Volume = tom1) => {
  const found = volume.entries.find((e) => e.romajiVariants.includes(romaji));
  if (!found) throw new Error(`Brak hasła ${romaji}`);
  return found;
};

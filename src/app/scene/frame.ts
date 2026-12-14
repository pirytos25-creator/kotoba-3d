import type { Camera } from 'three';
import type { WorldView } from '../view/WorldView.ts';

/**
 * Most między sceną 3D a napisami w HTML: po każdej klatce scena podaje widok i kamerę,
 * a napisy same przeliczają, gdzie stanąć. React nie renderuje się przy tym ani razu.
 */
export interface FrameInfo {
  view: WorldView;
  camera: Camera;
  width: number;
  height: number;
  time: number;
}

type Listener = (info: FrameInfo) => void;
const listeners = new Set<Listener>();

export const frame = {
  on(listener: Listener): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  emit(info: FrameInfo): void {
    for (const listener of listeners) listener(info);
  },
};

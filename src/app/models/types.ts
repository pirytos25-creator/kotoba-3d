import type { Color, Euler, Vector3 } from 'three';
import type { StateValue, Vec3 } from '../../sim/types.ts';
import { Shape } from '../kit/shape.ts';

export type Look = Readonly<Record<string, string | number | boolean>>;
export type State = Readonly<Record<string, StateValue>>;

/**
 * Wygładzone wartości stanu: open i on płyną od 0 do 1, zamiast przeskakiwać. Modele zegara świata
 * (`clock: true`) dostają też minute, weekday i month oraz zapamiętaną chwilę: markMinute (−1 = brak).
 */
export type Values = Readonly<Record<string, number>>;

export interface Pose {
  pos: Vector3;
  rot: Euler;
  scale: Vector3;
}

export interface PartDef {
  name: string;
  shape: Shape;
  /** Punkt, wokół którego część się obraca, w układzie rzeczy. */
  pivot?: Vec3;
  /** Czy część jest widoczna przy tym stanie. Brak = zawsze. */
  show?: (state: State) => boolean;
  /** Ruch części: zmienia `pose` na podstawie wygładzonego stanu i czasu. */
  pose?: (v: Values, pose: Pose, time: number) => void;
  /** Kolor mnożony przez kolor bryły (obraz na ekranie, migotanie płomienia). */
  tint?: (v: Values, time: number, out: Color) => void;
}

export interface ModelDef {
  parts: PartDef[];
  /** Skąd unosi się para, gdy naczynie jest pełne. */
  steam?: Vec3;
  /** Ile światła daje rzecz, gdy świeci: kolor i zasięg w metrach. */
  light?: { color: string; reach: number; height: number };
  /** Model pokazuje czas świata, więc przelicza się, gdy wskazówki są w ruchu. */
  clock?: boolean;
  /** Gdzie rzecz naprawdę jest teraz, względem swojego punktu w świecie: koniec wskazówki, słońce na łuku. */
  spot?: (v: Values, out: Vector3) => void;
  /** Rzecz sama znika i wraca (słońce za horyzontem), więc obraz nie gasi jej od razu. */
  lingers?: boolean;
}

export type Builder = (size: Vec3, look: Look) => ModelDef;

export const solid = (shape: Shape, more: Partial<ModelDef> = {}): ModelDef => ({
  parts: [{ name: 'body', shape }],
  ...more,
});

export const str = (look: Look, key: string, fallback: string): string => {
  const value = look[key];
  return typeof value === 'string' ? value : fallback;
};
export const flag = (look: Look, key: string): boolean => look[key] === true;

export const isOn = (state: State): boolean => state.on === true;
export const isOff = (state: State): boolean => state.on !== true;

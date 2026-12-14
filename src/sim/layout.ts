import type { Vec3 } from './types.ts';

/**
 * Układ wnętrza pojemnika (lodówka, regał): te same liczby czyta symulacja, gdy układa rzeczy,
 * i obraz, gdy rysuje półki. Dzięki temu rzecz zawsze stoi na półce, a nie w powietrzu.
 */
export interface ShelfGrid {
  /** Wysokości półek nad podstawą pojemnika. */
  levels: number[];
  columns: number;
  rows: number;
  /** Użyteczna szerokość i odstęp rzędów w głąb. */
  width: number;
  rowGap: number;
}

export function shelfGrid(size: Vec3, inside: Vec3 = [0, 0.1, 0]): ShelfGrid {
  const width = Math.max(size[0] - 0.16, 0.1);
  const columns = Math.max(1, Math.floor(width / 0.17));
  const rows = Math.max(1, Math.min(2, Math.floor((size[2] - 0.2) / 0.2)));
  const span = size[1] - inside[1];
  const count = Math.max(1, Math.min(5, Math.round(span / 0.4)));
  const gap = count > 1 ? (span - 0.3) / (count - 1) : 0;
  return { levels: Array.from({ length: count }, (_, i) => inside[1] + i * gap), columns, rows, width, rowGap: 0.2 };
}

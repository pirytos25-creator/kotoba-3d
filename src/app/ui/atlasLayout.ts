import type { Section } from '../../data/curriculum.ts';
import type { Lexicon, Sense } from '../../lexicon/lexicon.ts';

/**
 * Układ atlasu słów: każde hasło jest gwiazdą, każdy dział dokumentu gwiazdozbiorem.
 * Układ zależy tylko od danych, więc to samo słowo zawsze świeci w tym samym miejscu.
 */
export interface Star {
  sense: Sense;
  /** Środek gwiazdozbioru w układzie atlasu (komórki siatki). */
  cx: number;
  cy: number;
  /** Odsunięcie od środka, w ułamku komórki. */
  ox: number;
  oy: number;
  cluster: number;
}

export interface Cluster {
  section: Section;
  x: number;
  y: number;
  radius: number;
  count: number;
}

export interface AtlasLayout {
  width: number;
  height: number;
  stars: Star[];
  clusters: Cluster[];
  byId: Map<string, Star>;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Rozrzut bez losowości. */
const jitter = (i: number, salt: number): number => {
  const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v) - 0.5;
};

export function layoutAtlas(lexicon: Lexicon, sections: readonly Section[], aspect: number): AtlasLayout {
  const senses = lexicon.senses.filter((sense) => sense.canonicalId === sense.id);
  const groups = sections
    .map((section) => ({
      section,
      senses: senses.filter((s) => s.volume === section.volume && s.entry.section === section.number),
    }))
    .filter((group) => group.senses.length > 0);

  // Siatka o proporcjach ekranu; co drugi rząd przesunięty, żeby gwiazdozbiory nie stały w szeregu.
  const columns = Math.max(1, Math.min(groups.length, Math.round(Math.sqrt(groups.length * Math.max(aspect, 0.3)))));
  const rows = Math.ceil(groups.length / columns);
  const width = columns;
  const height = rows;
  const most = Math.max(...groups.map((group) => group.senses.length), 1);

  const stars: Star[] = [];
  const clusters: Cluster[] = [];
  groups.forEach((group, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const inRow = row === rows - 1 ? groups.length - row * columns : columns;
    const shift = (columns - inRow) / 2 + (row % 2 ? 0.12 : -0.12);
    const cx = column + 0.5 + shift + jitter(index, 1) * 0.16;
    const cy = row + 0.5 + jitter(index, 2) * 0.2;
    const radius = 0.44 * Math.sqrt(group.senses.length / most);
    clusters.push({ section: group.section, x: cx, y: cy, radius, count: group.senses.length });
    group.senses.forEach((sense, i) => {
      const r = radius * Math.sqrt((i + 0.5) / group.senses.length);
      const angle = i * GOLDEN + index;
      stars.push({ sense, cx, cy, ox: Math.cos(angle) * r, oy: Math.sin(angle) * r, cluster: index });
    });
  });
  return { width, height, stars, clusters, byId: new Map(stars.map((star) => [star.sense.id, star])) };
}

export interface AtlasFit {
  /** Szerokość i wysokość komórki siatki w pikselach. */
  sx: number;
  sy: number;
  /** Skala samego gwiazdozbioru: koło zostaje kołem, choć komórki bywają szersze niż wyższe. */
  unit: number;
  dx: number;
  dy: number;
}

/** Przelicza układ atlasu na piksele kadru. Zostawia miejsce na nagłówek i, na szerokim ekranie, na kartę słowa. */
export function fitAtlas(layout: AtlasLayout, width: number, height: number): AtlasFit {
  const wide = width >= 1000;
  const top = Math.min(190, height * 0.24);
  const bottom = Math.min(56, height * 0.08);
  const left = Math.min(40, width * 0.04);
  const right = wide ? 350 : left;
  const sy = (height - top - bottom) / layout.height;
  const sx = Math.min((width - left - right) / layout.width, sy * 1.7);
  return {
    sx,
    sy,
    unit: Math.min(sx, sy),
    dx: left + (width - left - right - layout.width * sx) / 2,
    dy: top,
  };
}

export const starAt = (fit: AtlasFit, star: Star): [number, number] => [
  fit.dx + star.cx * fit.sx + star.ox * fit.unit,
  fit.dy + star.cy * fit.sy + star.oy * fit.unit,
];

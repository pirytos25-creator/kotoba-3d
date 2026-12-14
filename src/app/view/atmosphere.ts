import { Color, Vector3 } from 'three';
import type { Environment, Weather } from '../../sim/types.ts';

/**
 * Światło i niebo z pory dnia i pogody. Wynik jest czystą funkcją stanu świata:
 * ta sama minuta i ta sama pogoda dają zawsze ten sam obraz.
 */
export interface Sky {
  sunDirection: Vector3;
  sunColor: Color;
  sunIntensity: number;
  skyColor: Color;
  groundColor: Color;
  hemiIntensity: number;
  /** Kolory tła: góra i dół gradientu. */
  top: Color;
  bottom: Color;
  /** 0 = dzień, 1 = noc: od tego zależy, jak mocno świecą lampy. */
  night: number;
  /** 0–1: mgła i deszcz zabierają kontrast. */
  haze: number;
  /** 0–1: ile chmur widać na niebie. */
  cloud: number;
}

interface Key {
  at: number;
  sun: string;
  sunI: number;
  sky: string;
  ground: string;
  hemiI: number;
  top: string;
  bottom: string;
  night: number;
}

const KEYS: readonly Key[] = [
  {
    at: 0,
    sun: '#8fa6d9',
    sunI: 0.55,
    sky: '#3a4a78',
    ground: '#1c1a22',
    hemiI: 0.75,
    top: '#070b1c',
    bottom: '#1c2547',
    night: 1,
  },
  {
    at: 4.5,
    sun: '#8fa6d9',
    sunI: 0.55,
    sky: '#3d4d7c',
    ground: '#1c1a22',
    hemiI: 0.78,
    top: '#0a1024',
    bottom: '#27305a',
    night: 1,
  },
  {
    at: 6,
    sun: '#ffb38a',
    sunI: 1.5,
    sky: '#a9a4c8',
    ground: '#5a463c',
    hemiI: 1.0,
    top: '#44508a',
    bottom: '#f2b79a',
    night: 0.45,
  },
  {
    at: 8,
    sun: '#fff0d8',
    sunI: 2.9,
    sky: '#c4dbf2',
    ground: '#8f7f6a',
    hemiI: 1.35,
    top: '#86bfe6',
    bottom: '#eaf2ee',
    night: 0,
  },
  {
    at: 12,
    sun: '#fffaf0',
    sunI: 3.3,
    sky: '#d2e6f7',
    ground: '#9a8a74',
    hemiI: 1.45,
    top: '#78b8e6',
    bottom: '#edf5f2',
    night: 0,
  },
  {
    at: 16,
    sun: '#ffe9c4',
    sunI: 2.9,
    sky: '#cbdcf0',
    ground: '#94826c',
    hemiI: 1.35,
    top: '#7fb4de',
    bottom: '#f3ead8',
    night: 0,
  },
  {
    at: 18,
    sun: '#ff9a62',
    sunI: 1.7,
    sky: '#c09ab0',
    ground: '#5c4638',
    hemiI: 1.0,
    top: '#4b4f8c',
    bottom: '#f6a877',
    night: 0.4,
  },
  {
    at: 19.5,
    sun: '#8fa0d4',
    sunI: 0.6,
    sky: '#46558a',
    ground: '#211d26',
    hemiI: 0.8,
    top: '#111838',
    bottom: '#3a3a6a',
    night: 0.95,
  },
  {
    at: 24,
    sun: '#8fa6d9',
    sunI: 0.55,
    sky: '#3a4a78',
    ground: '#1c1a22',
    hemiI: 0.75,
    top: '#070b1c',
    bottom: '#1c2547',
    night: 1,
  },
];

const WEATHER: Record<Weather, { sun: number; hemi: number; grey: number; haze: number; cloud: number }> = {
  clear: { sun: 1, hemi: 1, grey: 0, haze: 0, cloud: 0.3 },
  cloudy: { sun: 0.5, hemi: 1.08, grey: 0.45, haze: 0.15, cloud: 0.95 },
  rain: { sun: 0.3, hemi: 0.95, grey: 0.65, haze: 0.4, cloud: 1 },
  snow: { sun: 0.55, hemi: 1.2, grey: 0.5, haze: 0.35, cloud: 0.9 },
  storm: { sun: 0.16, hemi: 0.72, grey: 0.8, haze: 0.5, cloud: 1 },
  fog: { sun: 0.35, hemi: 1.05, grey: 0.7, haze: 0.8, cloud: 0.8 },
};

const a = new Color();
const b = new Color();
const GREY = new Color('#8d949c');

export function createSky(): Sky {
  return {
    sunDirection: new Vector3(0.4, 1, 0.5).normalize(),
    sunColor: new Color(),
    sunIntensity: 1,
    skyColor: new Color(),
    groundColor: new Color(),
    hemiIntensity: 1,
    top: new Color(),
    bottom: new Color(),
    night: 0,
    haze: 0,
    cloud: 0.3,
  };
}

export function skyAt(env: Environment, out: Sky): Sky {
  const hour = (((env.minute / 60) % 24) + 24) % 24;
  let i = 0;
  while (i + 2 < KEYS.length && KEYS[i + 1]!.at <= hour) i++;
  const from = KEYS[i]!;
  const to = KEYS[i + 1]!;
  const t = Math.min(1, Math.max(0, (hour - from.at) / Math.max(to.at - from.at, 1e-6)));
  const k = t * t * (3 - 2 * t);
  const mix = (x: string, y: string, target: Color) => target.copy(a.set(x)).lerp(b.set(y), k);
  const weather = WEATHER[env.weather];

  mix(from.sun, to.sun, out.sunColor).lerp(GREY, weather.grey * 0.5);
  out.sunIntensity = (from.sunI + (to.sunI - from.sunI) * k) * weather.sun;
  mix(from.sky, to.sky, out.skyColor).lerp(GREY, weather.grey * 0.5);
  mix(from.ground, to.ground, out.groundColor);
  out.hemiIntensity = (from.hemiI + (to.hemiI - from.hemiI) * k) * weather.hemi;
  mix(from.top, to.top, out.top).lerp(GREY, weather.grey * 0.75);
  mix(from.bottom, to.bottom, out.bottom).lerp(GREY, weather.grey * 0.55);
  out.night = from.night + (to.night - from.night) * k;
  out.haze = weather.haze;
  out.cloud = weather.cloud;

  // Słońce wędruje ze wschodu przez południe na zachód; nocą to samo światło udaje księżyc.
  const day = hour >= 5.5 && hour <= 18.5;
  const span = day ? (hour - 5.5) / 13 : ((hour + 24 - 18.5) % 24) / 11;
  const azimuth = Math.PI * (-0.12 + span * 1.24);
  const elevation = Math.sin(span * Math.PI) * (day ? 1.02 : 0.8) + 0.16;
  out.sunDirection
    .set(
      Math.cos(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.sin(azimuth) * Math.cos(elevation) * 0.75 + 0.42,
    )
    .normalize();
  return out;
}

const pad = (n: number): string => String(Math.floor(n)).padStart(2, '0');
export const clockText = (minute: number): string => `${pad(minute / 60)}:${pad(minute % 60)}`;

/** Przesuwa pokazywane niebo w stronę docelowego o ułamek k. Zwraca, ile jeszcze brakuje (0 = to samo). */
export function blendSky(shown: Sky, target: Sky, k: number): number {
  shown.sunColor.lerp(target.sunColor, k);
  shown.skyColor.lerp(target.skyColor, k);
  shown.groundColor.lerp(target.groundColor, k);
  shown.top.lerp(target.top, k);
  shown.bottom.lerp(target.bottom, k);
  shown.sunDirection.lerp(target.sunDirection, k).normalize();
  shown.sunIntensity += (target.sunIntensity - shown.sunIntensity) * k;
  shown.hemiIntensity += (target.hemiIntensity - shown.hemiIntensity) * k;
  shown.night += (target.night - shown.night) * k;
  shown.haze += (target.haze - shown.haze) * k;
  shown.cloud += (target.cloud - shown.cloud) * k;
  return (
    Math.abs(target.night - shown.night) +
    Math.abs(target.cloud - shown.cloud) +
    Math.abs(target.sunIntensity - shown.sunIntensity) +
    shown.sunDirection.distanceTo(target.sunDirection) +
    Math.abs(target.top.r - shown.top.r) +
    Math.abs(target.top.b - shown.top.b)
  );
}

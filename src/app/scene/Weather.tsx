import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  NormalBlending,
  Points,
  PointsMaterial,
  type Vector3,
} from 'three';
import { seasonOf } from '../../content/base/sky.ts';
import type { Simulation } from '../../sim/simulation.ts';
import { useApp } from '../state/store.ts';
import type { WorldView } from '../view/WorldView.ts';

/**
 * To, co unosi się w powietrzu: deszcz, śnieg, płatki wiosną, liście jesienią, a w zwykły dzień
 * drobiny kurzu w świetle. Jedno wywołanie rysowania, kilkaset punktów, ruch liczony na procesorze.
 */
type Mode = 'dust' | 'rain' | 'snow' | 'petals' | 'leaves';

/** Drobin na metr kwadratowy sceny i górna granica dla dużych miejsc. */
const DENSITY = 3.4;
const MOST = 1600;
const LOOK: Record<
  Mode,
  { color: string; size: number; fall: number; drift: number; sway: number; share: number; glow: boolean }
> = {
  dust: { color: '#fff3d6', size: 0.035, fall: 0.03, drift: 0.05, sway: 0.12, share: 0.17, glow: true },
  rain: { color: '#c9def2', size: 0.06, fall: 9, drift: 0.9, sway: 0, share: 1, glow: false },
  snow: { color: '#ffffff', size: 0.075, fall: 0.75, drift: 0.25, sway: 0.35, share: 0.73, glow: false },
  petals: { color: '#ffc4d6', size: 0.07, fall: 0.42, drift: 0.5, sway: 0.5, share: 0.23, glow: false },
  leaves: { color: '#e08a3c', size: 0.085, fall: 0.6, drift: 0.7, sway: 0.6, share: 0.17, glow: false },
};

function modeOf(sim: Simulation): Mode {
  const env = sim.world.env;
  if (env.weather === 'rain' || env.weather === 'storm') return 'rain';
  if (env.weather === 'snow') return 'snow';
  if (env.weather !== 'clear') return 'dust';
  const season = seasonOf(env);
  return season === 0 ? 'petals' : season === 2 ? 'leaves' : 'dust';
}

export function Weather({ sim, bounds }: { sim: Simulation; bounds: [number, number, number, number] }) {
  const points = useRef<Points>(null);
  const mode = useRef<Mode | null>(null);
  const { geometry, material, seeds, count } = useMemo(() => {
    const geometry = new BufferGeometry();
    const count = Math.min(MOST, Math.round(DENSITY * (bounds[2] - bounds[0] + 3) * (bounds[3] - bounds[1] + 3)));
    const position = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    // Stałe ziarno: ten sam układ drobin przy każdym uruchomieniu.
    let state = 20241;
    const random = () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
    const [x0, z0, x1, z1] = bounds;
    for (let i = 0; i < count; i++) {
      position[i * 3] = x0 - 1.5 + random() * (x1 - x0 + 3);
      position[i * 3 + 1] = random() * 6;
      position[i * 3 + 2] = z0 - 1.5 + random() * (z1 - z0 + 3);
      seeds[i] = random() * 100;
    }
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    const material = new PointsMaterial({
      size: 0.05,
      map: softDot(),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      sizeAttenuation: true,
    });
    return { geometry, material, seeds, count };
  }, [bounds]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state, delta) => {
    const cloud = points.current;
    if (!cloud) return;
    const still = useApp.getState().motion === 'reduced';
    const next = modeOf(sim);
    if (next !== mode.current) {
      mode.current = next;
      const look = LOOK[next];
      material.color = new Color(look.color);
      material.size = look.size;
      material.blending = look.glow ? AdditiveBlending : NormalBlending;
      material.opacity = next === 'dust' ? 0.5 : next === 'rain' ? 0.7 : 0.9;
      material.needsUpdate = true;
      // Przy ograniczonym ruchu opad zostaje jako nieruchomy obraz, tylko rzadszy.
      const shown = Math.floor(count * look.share);
      geometry.setDrawRange(0, still ? Math.floor(shown / 2) : shown);
    }
    if (still) return;
    const look = LOOK[mode.current];
    const dt = Math.min(delta, 0.1);
    const t = state.clock.elapsedTime;
    const wind = 0.4 + sim.world.env.wind;
    const position = geometry.getAttribute('position') as BufferAttribute;
    const array = position.array as Float32Array;
    const [x0, , x1] = bounds;
    const shown = Math.floor(count * look.share);
    for (let i = 0; i < shown; i++) {
      const seed = seeds[i]!;
      const k = i * 3;
      let x = array[k]! + (look.drift * wind + Math.sin(t * 0.9 + seed) * look.sway) * dt;
      let y = array[k + 1]! - look.fall * (0.75 + (seed % 1) * 0.5) * dt;
      if (mode.current === 'dust') y += Math.sin(t * 0.5 + seed) * 0.04 * dt + look.fall * dt * 1.6;
      if (y < 0.02) y += 6;
      if (y > 6.2) y -= 6;
      if (x > x1 + 1.5) x -= x1 - x0 + 3;
      array[k] = x;
      array[k + 1] = y;
      array[k + 2] = array[k + 2]! + Math.cos(t * 0.7 + seed) * look.sway * 0.6 * dt;
    }
    position.needsUpdate = true;
  });

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}

/** Miękka okrągła plamka: bez niej punkt jest kwadratem. */
let dot: CanvasTexture | null = null;
function softDot(): CanvasTexture {
  if (dot) return dot;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgb(255 255 255 / 1)');
  gradient.addColorStop(0.45, 'rgb(255 255 255 / 0.55)');
  gradient.addColorStop(1, 'rgb(255 255 255 / 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  dot = new CanvasTexture(canvas);
  return dot;
}

const PUFFS = 7;
const SOURCES = 8;
const RISE = 0.2;

/**
 * Para nad gorącym napojem i jedzeniem: „atsui” widać, zanim się je przeczyta.
 * Kłęby gasną ku górze; przy ograniczonym ruchu stoją nieruchomo.
 */
export function Steam({ view }: { view: WorldView }) {
  const sources = useRef<Vector3[]>([]);
  const tick = useRef(0);
  const { geometry, material } = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(PUFFS * SOURCES * 3), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(PUFFS * SOURCES * 4).fill(1), 4));
    geometry.setDrawRange(0, 0);
    const material = new PointsMaterial({
      size: 0.085,
      map: softDot(),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      sizeAttenuation: true,
      // Czwarta składowa koloru to przezroczystość kłębu: para gaśnie ku górze.
      vertexColors: true,
    });
    return { geometry, material };
  }, []);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    if (tick.current++ % 12 === 0) view.steamSources(sources.current);
    const list = sources.current;
    const used = Math.min(list.length, SOURCES);
    geometry.setDrawRange(0, used * PUFFS);
    if (!used) return;
    const t = useApp.getState().motion === 'reduced' ? 0 : state.clock.elapsedTime;
    const position = geometry.getAttribute('position') as BufferAttribute;
    const color = geometry.getAttribute('color') as BufferAttribute;
    for (let s = 0; s < used; s++) {
      const from = list[s]!;
      for (let p = 0; p < PUFFS; p++) {
        const life = (t * 0.45 + p / PUFFS + s * 0.37) % 1;
        const fade = Math.sin(life * Math.PI) * 0.55;
        const i = s * PUFFS + p;
        position.setXYZ(
          i,
          from.x + Math.sin(life * 5 + p * 2.1 + s) * 0.022 * (0.4 + life),
          from.y + life * RISE,
          from.z + Math.cos(life * 4 + p * 1.7 + s) * 0.022 * (0.4 + life),
        );
        color.setW(i, fade);
      }
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { CameraControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Color,
  NeutralToneMapping,
  Raycaster,
  Vector2,
  Vector3,
  type DirectionalLight,
  type HemisphereLight,
  type PointLight,
} from 'three';
import type { Simulation } from '../../sim/simulation.ts';
import type { ModelDef } from '../models/types.ts';
import { useLearning } from '../state/learning.ts';
import { useApp, type Drop } from '../state/store.ts';
import { blendSky, createSky, skyAt } from '../view/atmosphere.ts';
import { WorldView, type LightSource } from '../view/WorldView.ts';
import { frame } from './frame.ts';
import { Steam, Weather } from './Weather.tsx';

declare global {
  interface Window {
    /** Podgląd diagnostyczny dla testów i pomiarów (?debug). */
    __kotoba?: {
      stats(): {
        calls: number;
        triangles: number;
        geometries: number;
        textures: number;
        renderer: string;
        instances: number;
        fps: number;
      };
      /** Stan nauki: pamięć słów i bieżąca lekcja. */
      learning: typeof useLearning;
      /** Stan aplikacji: testy czytają z niego i wydają polecenia jak gracz. */
      app: typeof useApp;
      /** Miejsce rzeczy na ekranie w pikselach CSS albo null, gdy jej nie widać. */
      screen(id: string): [number, number] | null;
      /** Punkt świata (metry) na ekranie w pikselach CSS. */
      project(point: [number, number, number]): [number, number];
      /** Przesuwa czas świata o podaną liczbę sekund, niezależnie od zegara przeglądarki. */
      advance(seconds: number): void;
    };
  }
}

const params = new URLSearchParams(location.search);
const off = new Set(params.get('off')?.split(','));
const fixedDpr = params.has('dpr') ? Number(params.get('dpr')) : null;
const LAMPS = 3;
const FOV = 28;
const START = { azimuth: 0.66, polar: 0.93 };

interface Props {
  sim: Simulation;
  models: Map<string, ModelDef>;
}

function World({ sim, models }: Props) {
  const view = useMemo(() => new WorldView(sim, models), [sim, models]);
  const sky = useMemo(() => createSky(), []);
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const sun = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const lamps = useRef<Array<PointLight | null>>([]);
  const target = useMemo(() => createSky(), []);
  const seen = useRef({
    shadow: -1,
    minute: -1,
    weather: '',
    month: -1,
    skySettled: false,
    fpsAt: 0,
    frames: 0,
    fps: 0,
  });
  const sources = useRef<LightSource[]>([]);
  const centre = useMemo(
    () => new Vector3((view.bounds[0] + view.bounds[2]) / 2, 0, (view.bounds[1] + view.bounds[3]) / 2),
    [view],
  );
  /** Zasięg cienia: połowa przekątnej miejsca z zapasem. */
  const reach = Math.hypot(view.bounds[2] - view.bounds[0], view.bounds[3] - view.bounds[1]) / 2 + 1.5;
  const tint = useMemo(() => new Color(), []);
  const render = useApp((s) => s.render);
  const shadows = render.shadows && !off.has('shadows');
  const weather = render.weather && !off.has('weather');
  const mapSize = render.shadowMap === 'large' || (render.shadowMap === 'fit' && reach > 11) ? 2048 : 1024;

  // Włączone na nowo cienie trzeba raz przeliczyć: mapa cienia odświeża się tylko na żądanie.
  useEffect(() => {
    if (shadows) gl.shadowMap.needsUpdate = true;
  }, [gl, shadows, mapSize]);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    gl.toneMapping = NeutralToneMapping;
    gl.toneMappingExposure = 1.02;
    return () => view.dispose();
  }, [gl, view]);

  useEffect(() => {
    if (!params.has('debug')) return;
    const context = gl.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const hook: NonNullable<typeof window.__kotoba> = {
      stats: () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        renderer: String(info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'nieznany'),
        instances: view.stats().instances,
        fps: seen.current.fps,
      }),
      app: useApp,
      learning: useLearning,
      screen: (id) => {
        const point = new Vector3();
        if (!view.isVisible(id) || !view.focusOf(id, point)) return null;
        const { camera, size } = get();
        point.project(camera);
        if (point.z > 1) return null;
        const rect = gl.domElement.getBoundingClientRect();
        return [rect.left + (point.x * 0.5 + 0.5) * size.width, rect.top + (-point.y * 0.5 + 0.5) * size.height];
      },
      project: (at) => {
        const { camera, size } = get();
        const point = new Vector3(...at).project(camera);
        const rect = gl.domElement.getBoundingClientRect();
        return [rect.left + (point.x * 0.5 + 0.5) * size.width, rect.top + (-point.y * 0.5 + 0.5) * size.height];
      },
      advance: (seconds) => {
        const { camera } = get();
        for (let t = 0; t < seconds; t += 1 / 60) {
          sim.step(1 / 60);
          view.update(1 / 60, camera);
        }
      },
    };
    window.__kotoba = hook;
    // Stara scena sprząta z opóźnieniem; nie może zabrać zaczepu nowej scenie ani trybowi tekstowemu.
    return () => {
      if (window.__kotoba === hook) delete window.__kotoba;
    };
  }, [gl, view, get, sim]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const app = useApp.getState();
    sim.step(dt);
    view.focusRoom = app.room;
    view.selected = app.selected;
    view.hovered = app.hovered;
    view.marked = app.marked;
    view.motion = app.motion === 'full' ? 1 : 0;
    view.update(dt, state.camera);

    const env = sim.world.env;
    const now = seen.current;
    if (Math.floor(env.minute) !== now.minute || env.weather !== now.weather || env.month !== now.month) {
      const first = now.minute < 0;
      now.minute = Math.floor(env.minute);
      now.weather = env.weather;
      now.month = env.month;
      skyAt(env, target);
      now.skySettled = false;
      if (first) blendSky(sky, target, 1);
      document.documentElement.dataset.weather = env.weather;
    }
    if (!now.skySettled) {
      // Zmiana pory dnia albo pogody rozlewa się po scenie przez chwilę, zamiast przeskakiwać.
      const left = blendSky(sky, target, app.motion === 'full' ? 1 - Math.exp(-dt * 2.4) : 1);
      if (left < 0.004) {
        blendSky(sky, target, 1);
        now.skySettled = true;
      }
      if (sun.current) {
        sun.current.color.copy(sky.sunColor);
        sun.current.intensity = sky.sunIntensity;
        sun.current.position.copy(centre).addScaledVector(sky.sunDirection, 22);
        sun.current.target.position.copy(centre);
        sun.current.target.updateMatrixWorld();
      }
      if (hemi.current) {
        hemi.current.color.copy(sky.skyColor);
        hemi.current.groundColor.copy(sky.groundColor);
        hemi.current.intensity = sky.hemiIntensity;
      }
      const style = document.documentElement.style;
      style.setProperty('--sky-top', `#${sky.top.getHexString()}`);
      style.setProperty('--sky-bottom', `#${sky.bottom.getHexString()}`);
      style.setProperty('--night', sky.night.toFixed(3));
      style.setProperty('--cloud', sky.cloud.toFixed(3));
      style.setProperty('--haze', sky.haze.toFixed(3));
      // Słońce i księżyc wędrują łukiem po niebie za dioramą; chmury je przysłaniają.
      const hour = env.minute / 60;
      const day = hour >= 6 && hour < 18;
      const along = day ? (hour - 6) / 12 : ((hour + 6) % 24) / 12;
      const veil = 1 - Math.min(1, Math.max(0, sky.cloud - 0.3) * 1.4);
      style.setProperty('--orb-x', `${(12 + along * 76).toFixed(1)}%`);
      style.setProperty('--orb-y', `${(58 - Math.sin(along * Math.PI) * 46).toFixed(1)}%`);
      style.setProperty('--sun-on', (day ? Math.max(0, 1 - sky.night * 1.5) * veil : 0).toFixed(3));
      style.setProperty('--moon-on', (day ? 0 : sky.night * veil).toFixed(3));
      gl.shadowMap.needsUpdate = true;
    }

    // Lampy: prawdziwe światło dostają trzy najbliższe miejsca, na które patrzy kamera.
    const controls = state.controls as unknown as { getTarget?: (out: Vector3) => Vector3 } | null;
    const focus = controls?.getTarget?.(new Vector3()) ?? centre;
    const lit = view
      .lights(sources.current)
      .sort((a, b) => a.position.distanceToSquared(focus) - b.position.distanceToSquared(focus));
    for (let i = 0; i < LAMPS; i++) {
      const lamp = lamps.current[i];
      if (!lamp) continue;
      const source = lit[i];
      if (source) {
        lamp.position.copy(source.position);
        lamp.color.copy(tint.set(source.color));
        lamp.distance = source.reach;
        lamp.intensity = source.reach * (0.55 + sky.night * 2.6);
      } else lamp.intensity = 0;
    }

    if (view.shadowVersion !== now.shadow && shadows) {
      now.shadow = view.shadowVersion;
      gl.shadowMap.needsUpdate = true;
    }
    now.frames++;
    if (state.clock.elapsedTime - now.fpsAt >= 1) {
      now.fps = now.frames / (state.clock.elapsedTime - now.fpsAt);
      now.frames = 0;
      now.fpsAt = state.clock.elapsedTime;
    }
    frame.emit({
      view,
      camera: state.camera,
      width: state.size.width,
      height: state.size.height,
      time: state.clock.elapsedTime,
    });
  });

  return (
    <>
      <primitive object={view.root} />
      <hemisphereLight ref={hemi} />
      <directionalLight
        ref={sun}
        key={mapSize}
        castShadow={shadows}
        shadow-mapSize={[mapSize, mapSize]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={2}
        shadow-camera-far={48}
      />
      {Array.from({ length: LAMPS }, (_, i) => (
        <pointLight key={i} ref={(light) => void (lamps.current[i] = light)} intensity={0} decay={1.6} />
      ))}
      {weather && <Weather sim={sim} bounds={view.bounds} />}
      {weather && <Steam view={view} />}
      <CameraRig view={view} centre={centre} />
      <Pointer view={view} />
    </>
  );
}

function CameraRig({ view, centre }: { view: WorldView; centre: Vector3 }) {
  const controls = useRef<CameraControls>(null);
  const nonce = useApp((s) => s.cameraNonce);
  const size = useThree((s) => s.size);
  const started = useRef(false);
  // Lekcja zajmuje prawy brzeg kadru, więc świat odsuwa się w lewo i trochę oddala.
  const lesson = useLearning((s) => s.stage !== 'closed');

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const app = useApp.getState();
    const smooth = app.motion === 'full' && started.current;
    const aspect = size.width / Math.max(size.height, 1);
    const half = Math.tan((FOV * Math.PI) / 360);
    const fit = (halfWidth: number, halfHeight: number) =>
      Math.max(halfWidth / (half * aspect), halfHeight / half) * 1.08;
    const target = app.cameraTarget;
    const point = new Vector3();
    const aside = lesson && aspect > 1.25;
    // Na wąskim ekranie tekst lekcji stoi u góry, więc diorama zjeżdża niżej.
    const below = lesson && !aside;
    let distance: number;
    if (target.kind === 'room') {
      const room = app.sim?.room(target.id);
      if (!room) return;
      const [x0, z0, x1, z1] = room.floor;
      point.set((x0 + x1) / 2, room.floorY + 0.7, (z0 + z1) / 2);
      const r = Math.hypot(x1 - x0, z1 - z0) / 2;
      distance = fit(r * 0.95, r * 0.72 + 0.8);
    } else if (target.kind === 'entity') {
      const r = view.focusOf(target.id, point);
      if (!r) return;
      distance = Math.min(Math.max(fit(r * 2.4 + 0.5, r * 2 + 0.6), 2.2), 9);
    } else {
      const w = (view.bounds[2] - view.bounds[0]) / 2;
      const d = (view.bounds[3] - view.bounds[1]) / 2;
      // Głębokie miejsce ma bliższy brzeg dużo większy od dalszego, więc kamera celuje trochę przed środek.
      const deep = Math.max(0, d - w);
      point.copy(centre).setY(0.5);
      point.z += deep * 0.45;
      // Szerokie miejsce leży w kadrze ukosem, więc potrzebuje więcej wysokości niż sama głębokość.
      distance = fit(Math.hypot(w, d) * 0.9, d * 0.75 + 1.6 + Math.max(0, w - d) * 0.25 + deep * 0.2);
    }
    if (aside && target.kind !== 'entity') distance *= 1.12;
    if (below) distance *= 1.15;
    void c.setFocalOffset(aside ? distance * half * aspect * 0.27 : 0, below ? -distance * half * 0.22 : 0, 0, smooth);
    if (!started.current) {
      started.current = true;
      const sinPolar = Math.sin(START.polar);
      const azimuth = app.sim?.scene.view?.azimuth ?? START.azimuth;
      void c.setLookAt(
        point.x + distance * sinPolar * Math.sin(azimuth),
        point.y + distance * Math.cos(START.polar),
        point.z + distance * sinPolar * Math.cos(azimuth),
        point.x,
        point.y,
        point.z,
        false,
      );
      return;
    }
    void c.moveTo(point.x, point.y, point.z, smooth);
    void c.dollyTo(distance, smooth);
  }, [nonce, size.width, size.height, view, centre, lesson]);

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minPolarAngle={0.3}
      maxPolarAngle={1.36}
      minDistance={1.4}
      maxDistance={60}
      smoothTime={0.32}
      draggingSmoothTime={0.1}
      dollySpeed={0.7}
    />
  );
}

/**
 * Wskaźnik: najechanie podświetla rzecz, kliknięcie ją zaznacza, dwuklik przybliża,
 * a przeciągnięcie rzeczy, którą da się podnieść, przenosi ją w inne miejsce.
 */
function Pointer({ view }: { view: WorldView }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  const state = useRef({
    ndc: new Vector2(),
    dirty: false,
    downX: 0,
    downY: 0,
    downAt: 0,
    inside: false,
    pressed: false,
    /** Rzecz pod wskaźnikiem w chwili naciśnięcia, jeśli da się ją przenieść. */
    candidate: null as string | null,
    dragging: null as string | null,
    /** Niesiona rzecz jest wskazówką: zamiast się przenosić, obraca czas. */
    turning: false,
    turned: false,
    drop: null as Drop | null,
    /** Wskaźnik przytrzymany na czas niesienia rzeczy. */
    held: null as number | null,
  });
  const raycaster = useMemo(() => new Raycaster(), []);

  useEffect(() => {
    const element = gl.domElement;
    const s = state.current;
    const controls = () => get().controls as unknown as { enabled: boolean } | null;
    const toNdc = (event: PointerEvent | MouseEvent) => {
      const rect = element.getBoundingClientRect();
      s.ndc.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
    };
    const pickNow = (ignore: string | null = null) => {
      raycaster.setFromCamera(s.ndc, camera);
      return view.pick(raycaster, camera, ignore);
    };
    const release = () => {
      s.pressed = false;
      s.candidate = null;
      s.dragging = null;
      s.turning = false;
      s.drop = null;
      view.ghost = null;
      if (s.held !== null && element.hasPointerCapture(s.held)) element.releasePointerCapture(s.held);
      s.held = null;
      const c = controls();
      if (c) c.enabled = true;
    };
    const move = (event: PointerEvent) => {
      toNdc(event);
      s.inside = true;
      if (s.pressed && s.candidate && !s.dragging && Math.hypot(event.clientX - s.downX, event.clientY - s.downY) > 6) {
        s.dragging = s.candidate;
        useApp.getState().select(s.candidate);
        element.style.cursor = 'grabbing';
      }
      s.dirty = event.pointerType === 'mouse' || s.dragging !== null;
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      toNdc(event);
      s.pressed = true;
      s.downX = event.clientX;
      s.downY = event.clientY;
      s.downAt = performance.now();
      const app = useApp.getState();
      const hit = pickNow();
      const entity = app.sim?.entity(hit?.entity ?? undefined);
      s.turning = Boolean(entity && app.sim?.has(entity, 'clock-hand') && !app.sim.clockHeld);
      const portable = entity && app.sim?.has(entity, 'portable') && entity.anchor?.relation !== 'held';
      s.candidate = entity && (portable || s.turning) ? entity.id : null;
      s.turned = false;
      // Kamera nie może się obracać, kiedy gracz trzyma rzecz.
      const c = controls();
      if (s.candidate && c) c.enabled = false;
      // Niesiona rzecz należy do sceny, także gdy wskaźnik przejdzie nad kartą słowa albo napisem:
      // bez tego puszczenie rzeczy nad tekstem gubiło ją w pół drogi.
      if (s.candidate) {
        element.setPointerCapture(event.pointerId);
        s.held = event.pointerId;
      }
    };
    const up = (event: PointerEvent) => {
      const dragged = s.dragging;
      const drop = s.drop;
      const turning = s.turning;
      const quick =
        Math.hypot(event.clientX - s.downX, event.clientY - s.downY) <= 6 && performance.now() - s.downAt <= 600;
      release();
      if (dragged && turning) return;
      if (dragged) {
        useApp.getState().drop(dragged, drop);
        return;
      }
      if (!quick) return;
      toNdc(event);
      const hit = pickNow();
      useApp.getState().select(hit?.entity ?? null);
    };
    const twice = (event: MouseEvent) => {
      toNdc(event);
      const hit = pickNow();
      const app = useApp.getState();
      if (hit?.entity) app.lookAt({ kind: 'entity', id: hit.entity });
      else if (hit?.room) app.lookAt({ kind: 'room', id: hit.room });
      else app.lookAt({ kind: 'home' });
    };
    const leave = () => {
      s.inside = false;
      useApp.getState().hover(null);
    };
    // Faza przechwytywania: ten kod musi zdążyć wyłączyć kamerę, zanim ona sama zobaczy naciśnięcie.
    element.addEventListener('pointerdown', down, { capture: true });
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', release);
    element.addEventListener('dblclick', twice);
    element.addEventListener('pointerleave', leave);
    return () => {
      element.removeEventListener('pointerdown', down, { capture: true });
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', release);
      element.removeEventListener('dblclick', twice);
      element.removeEventListener('pointerleave', leave);
      release();
    };
  }, [gl, camera, raycaster, view, get]);

  useFrame(() => {
    const s = state.current;
    if (!s.dirty || !s.inside) return;
    s.dirty = false;
    raycaster.setFromCamera(s.ndc, camera);
    const app = useApp.getState();
    const sim = app.sim;
    if (s.dragging && s.turning && sim) {
      // Wskaźnik pokazuje miejsce na tarczy, a wskazówka obraca się w jego stronę.
      const axis = sim.entity(s.dragging)?.pos;
      const { origin, direction } = raycaster.ray;
      const reach = axis && direction.y < -0.01 ? (axis[1] - origin.y) / direction.y : 0;
      if (!axis || reach <= 0) return;
      const x = origin.x + direction.x * reach - axis[0];
      const z = origin.z + direction.z * reach - axis[2];
      // Tuż przy osi najmniejszy ruch obracałby zegar o pół doby.
      if (Math.hypot(x, z) < 0.25) return;
      app.turnHand(s.dragging, (Math.atan2(x, -z) / (2 * Math.PI) + 1) % 1, !s.turned);
      s.turned = true;
      return;
    }
    if (s.dragging && sim) {
      const hit = view.pick(raycaster, camera, s.dragging);
      s.drop = hit ? dropAt(sim, hit) : null;
      const at = s.drop?.pos ?? hit?.point;
      if (at)
        view.ghost = {
          id: s.dragging,
          pos: (view.ghost?.pos ?? new Vector3()).set(at[0], at[1] + (s.drop?.ok ? 0.04 : 0.1), at[2]),
        };
      app.hover(s.drop?.host ?? null);
      return;
    }
    const hit = view.pick(raycaster, camera);
    app.hover(hit?.entity ?? null);
    const entity = sim?.entity(hit?.entity ?? undefined);
    const movable = !entity || sim?.has(entity, 'portable') || sim?.has(entity, 'clock-hand');
    gl.domElement.style.cursor = movable ? 'grab' : 'pointer';
  });
  return null;
}

/** Co stanie się z niesioną rzeczą, jeśli gracz puści ją w tym miejscu. */
function dropAt(
  sim: Simulation,
  hit: { entity: string | null; room: string | null; point: [number, number, number] },
): Drop {
  const host = sim.entity(hit.entity ?? undefined);
  const [x, y, z] = hit.point;
  if (host) {
    // Blat: rzecz ląduje tam, gdzie wskazał gracz. Wnętrze: symulacja sama znajduje wolne miejsce.
    const top = sim.topOf(host);
    if (sim.has(host, 'surface') && Math.abs(y - top) < 0.12)
      return { ok: true, host: host.id, relation: 'on', pos: [x, top, z] };
    if (sim.has(host, 'container')) return { ok: true, host: host.id, relation: 'in', pos: [x, y, z] };
    if (sim.has(host, 'surface'))
      return { ok: true, host: host.id, relation: 'on', pos: [host.pos[0], top, host.pos[2]] };
    // Rzecz leżąca na blacie: celem jest blat pod nią.
    const under = host.anchor?.relation === 'on' ? sim.entity(host.anchor.host) : null;
    if (under && sim.has(under, 'surface'))
      return { ok: true, host: under.id, relation: 'on', pos: [x, sim.topOf(under), z] };
    return { ok: false, host: host.id, relation: null, pos: [x, y, z] };
  }
  const room = sim.room(hit.room ?? undefined);
  if (room && y - room.floorY < 0.12) return { ok: true, host: null, relation: null, pos: [x, room.floorY, z] };
  return { ok: false, host: null, relation: null, pos: [x, y, z] };
}

export function Scene({ sim, models }: Props) {
  const render = useApp((s) => s.render);
  // Ostrość, do której gra sama zeszła na słabszej karcie; liczy się tylko przy jakości dobieranej samodzielnie.
  const [dpr, setDpr] = useState(Math.min(devicePixelRatio, 1.5));
  const msaa = render.msaa && !off.has('msaa');
  // Pod atlasem słów świata nie widać, więc nie ma po co go rysować.
  const atlas = useApp((s) => s.atlas);
  const observatory = useLearning((s) => s.observatory);
  const covered = atlas || observatory;
  return (
    <Canvas
      // Wygładzanie krawędzi ustala się przy tworzeniu obrazu, więc jego zmiana stawia scenę od nowa.
      key={msaa ? 'smooth' : 'plain'}
      frameloop={covered ? 'never' : 'always'}
      shadows={off.has('shadows') ? false : 'percentage'}
      dpr={fixedDpr ?? (render.adaptive ? Math.min(dpr, render.dpr) : render.dpr)}
      gl={{ antialias: msaa, alpha: true, powerPreference: 'high-performance' }}
      camera={{ fov: FOV, near: 0.3, far: 140, position: [12, 12, 14] }}
      role="img"
      aria-label={`Diorama: ${sim.scene.title}. Rzeczy można wskazywać i poruszać nimi zdaniami po japońsku.`}
    >
      {/* Słabsza karta dostaje mniej pikseli, zamiast klatkować. W górę nie wraca, żeby obraz nie migał. */}
      {render.adaptive && <PerformanceMonitor onDecline={() => setDpr((d) => Math.max(0.75, d - 0.25))} />}
      <World sim={sim} models={models} />
    </Canvas>
  );
}

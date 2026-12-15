import {
  BatchedMesh,
  Color,
  DataTexture,
  DoubleSide,
  Euler,
  Group,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  MeshToonMaterial,
  Quaternion,
  RedFormat,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
  type Raycaster,
} from 'three';
import type { Simulation } from '../../sim/simulation.ts';
import type { Entity, Vec3 } from '../../sim/types.ts';
import { LAYERS, type Layer, type Shape } from '../kit/shape.ts';
import { JOINTS, type RiggedModel } from '../models/people.ts';
import type { ModelDef, PartDef, Pose } from '../models/types.ts';
import { buildShell, segmentCentre, type WallSegment } from './walls.ts';

/**
 * Obraz świata: czyta stan symulacji i ustawia bryły. Cała zawartość sceny mieści się w trzech
 * wywołaniach rysowania (oświetlone, świecące, szkło), bo każda rzecz jest egzemplarzem we
 * wspólnej siatce. Ten plik niczego nie zmienia w symulacji.
 */

interface Batch {
  mesh: BatchedMesh;
  geometries: Map<string, number>;
  /** Egzemplarz → identyfikator rzeczy; ściany i podłogi mają null. */
  owner: Map<number, string | null>;
}

interface PartView {
  def: PartDef;
  /** Egzemplarze części, po jednym na warstwę, w której część ma geometrię. */
  instances: Array<{ layer: Layer; id: number }>;
  shown: boolean;
}

interface EntityView {
  id: string;
  model: ModelDef;
  parts: PartView[];
  /** Położenie i obrót pokazywane teraz (wygładzone względem symulacji). */
  pos: Vector3;
  yaw: number;
  /** Wygładzone wartości stanu: open, on. */
  values: Record<string, number>;
  joints: Float32Array | null;
  jointTarget: Float32Array | null;
  rigOut: Matrix4[] | null;
  wall: WallView | null;
  visible: boolean;
  /** Rzecz wymaga przeliczania w każdej klatce (rusza się, ma animację części). */
  live: boolean;
  settled: boolean;
  highlight: number;
  seed: number;
}

interface WallView {
  segment: WallSegment;
  instances: Array<{ layer: Layer; id: number }>;
  /** 1 = pełna wysokość, 0 = opuszczona do progu. */
  factor: number;
  target: number;
}

export interface Pick {
  entity: string | null;
  room: string | null;
  point: Vec3;
}

export interface LightSource {
  entity: string;
  position: Vector3;
  color: string;
  reach: number;
}

const LOW = 0.05;
const m = new Matrix4();
const partM = new Matrix4();
const entityM = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const s = new Vector3();
const pivot = new Matrix4();
const unpivot = new Matrix4();
const color = new Color();
const white = new Color(1, 1, 1);
const spot = new Vector3();
/** Najkrótsza droga po tarczy o obwodzie `round`. */
const around = (delta: number, round: number): number => delta - round * Math.round(delta / round);
const UP = new Vector3(0, 1, 0);
const pose: Pose = { pos: new Vector3(), rot: new Euler(), scale: new Vector3(1, 1, 1) };

function toonRamp(): DataTexture {
  // Miękkie cieniowanie komiksowe: trzy plany światła z łagodnym przejściem zamiast ostrych pasów.
  const stops = [0.42, 0.44, 0.5, 0.62, 0.7, 0.72, 0.76, 0.86, 0.94, 0.97, 1, 1];
  const texture = new DataTexture(new Uint8Array(stops.map((v) => Math.round(v * 255))), stops.length, 1, RedFormat);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class WorldView {
  readonly root = new Group();
  /** Rośnie, gdy coś się przesunęło i mapa cieni wymaga odświeżenia. */
  shadowVersion = 0;
  /** Pokój, którego tylne ściany mają stać w pełnej wysokości; null = widok całości. */
  focusRoom: string | null = null;
  /** 0 = animacje części wyłączone (ograniczony ruch), 1 = pełne. */
  motion = 1;
  selected: string | null = null;
  hovered: string | null = null;
  /** Rzecz wskazana przez lekcję: świeci jak zaznaczona. */
  marked: string | null = null;
  /** Rzecz niesiona właśnie przez gracza: obraz pokazuje ją w tym miejscu, zanim trafi tam w symulacji. */
  ghost: { id: string; pos: Vector3 } | null = null;

  private readonly sim: Simulation;
  private readonly batches: Record<Layer, Batch>;
  private readonly views = new Map<string, EntityView>();
  private readonly walls: WallView[] = [];
  private readonly materials: Material[] = [];
  private seenVersion = -1;
  /** Wskazania zegara świata pokazywane teraz, wygładzone względem symulacji. */
  private readonly clock = { minute: 0, weekday: 0, month: 1, markMinute: -1 };
  private time = 0;
  readonly bounds: [number, number, number, number];

  constructor(sim: Simulation, models: ReadonlyMap<string, ModelDef>) {
    this.sim = sim;
    const shell = buildShell(sim);
    this.bounds = shell.bounds;

    // Policz z góry, ile miejsca potrzeba, żeby siatki nie rosły w trakcie gry.
    const sizes: Record<Layer, { vertices: number; indices: number; instances: number }> = {
      lit: { vertices: 0, indices: 0, instances: 0 },
      glow: { vertices: 0, indices: 0, instances: 0 },
      glass: { vertices: 0, indices: 0, instances: 0 },
    };
    const geometries: Array<{ key: string; layer: Layer; geometry: BufferGeometry }> = [];
    const collect = (key: string, shape: Shape) => {
      for (const layer of LAYERS) {
        const geometry = shape.geometry(layer);
        if (!geometry) continue;
        geometries.push({ key: `${key}/${layer}`, layer, geometry });
        sizes[layer].vertices += geometry.getAttribute('position').count;
        sizes[layer].indices += geometry.getIndex()?.count ?? 0;
      }
    };
    collect('shell/floor', shell.floor);
    collect('shell/beams', shell.beams);
    for (const segment of shell.segments) collect(`wall/${segment.id}`, segment.shape);
    for (const [key, model] of models) for (const part of model.parts) collect(`${key}/${part.name}`, part.shape);
    const entityCount = Object.keys(sim.world.entities).length;
    for (const layer of LAYERS) sizes[layer].instances = entityCount * 6 + shell.segments.length + 64;

    const ramp = toonRamp();
    const lit = new MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
    const glow = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const glass = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: DoubleSide,
    });
    this.materials.push(lit, glow, glass);
    const make = (layer: Layer, material: Material): Batch => {
      const size = sizes[layer];
      const mesh = new BatchedMesh(
        Math.max(size.instances, 16),
        Math.max(size.vertices, 64) + 2048,
        Math.max(size.indices, 64) + 4096,
        material,
      );
      mesh.name = `kotoba-${layer}`;
      mesh.castShadow = layer === 'lit';
      mesh.receiveShadow = layer === 'lit';
      mesh.sortObjects = layer === 'glass';
      this.root.add(mesh);
      return { mesh, geometries: new Map(), owner: new Map() };
    };
    this.batches = { lit: make('lit', lit), glow: make('glow', glow), glass: make('glass', glass) };
    this.batches.glass.mesh.renderOrder = 2;
    for (const { key, layer, geometry } of geometries) {
      this.batches[layer].geometries.set(key, this.batches[layer].mesh.addGeometry(geometry));
      geometry.dispose();
    }

    const place = (key: string, owner: string | null): Array<{ layer: Layer; id: number }> => {
      const out: Array<{ layer: Layer; id: number }> = [];
      for (const layer of LAYERS) {
        const geometryId = this.batches[layer].geometries.get(`${key}/${layer}`);
        if (geometryId === undefined) continue;
        const id = this.batches[layer].mesh.addInstance(geometryId);
        this.batches[layer].owner.set(id, owner);
        this.batches[layer].mesh.setMatrixAt(id, m.identity());
        out.push({ layer, id });
      }
      return out;
    };
    place('shell/floor', null);
    place('shell/beams', null);
    for (const segment of shell.segments)
      this.walls.push({ segment, instances: place(`wall/${segment.id}`, null), factor: 1, target: 1 });

    for (const entity of Object.values(sim.world.entities)) {
      const model = models.get(entity.kind);
      if (!model) throw new Error(`Brak modelu dla wzorca ${entity.kind}`);
      const rig = (model as Partial<RiggedModel>).rig;
      const view: EntityView = {
        id: entity.id,
        model,
        parts: model.parts.map((def) => ({
          def,
          instances: place(`${entity.kind}/${def.name}`, entity.id),
          shown: true,
        })),
        pos: new Vector3(...entity.pos),
        yaw: entity.yaw,
        values: model.clock ? { ...this.clock } : {},
        joints: rig ? new Float32Array(JOINTS) : null,
        jointTarget: rig ? new Float32Array(JOINTS) : null,
        rigOut: rig ? model.parts.map(() => new Matrix4()) : null,
        wall: this.walls.find((w) => w.segment.attached.includes(entity.id)) ?? null,
        visible: true,
        // Zegar świata rusza się tylko razem z czasem; reszta części ruchomych oddycha w każdej klatce.
        live: Boolean(rig) || (!model.clock && model.parts.some((part) => part.pose || part.tint)),
        settled: false,
        highlight: 0,
        seed: hash(entity.id),
      };
      if (rig && view.joints && view.jointTarget) {
        rig.target(entity.state, view.seed, this.seatHeight(entity), view.jointTarget);
        view.joints.set(view.jointTarget);
      }
      this.views.set(entity.id, view);
    }
    this.update(0, null);
  }

  private seatHeight(entity: Entity): number {
    const seat = this.sim.entity(typeof entity.state.seat === 'string' ? entity.state.seat : undefined);
    const floorY = this.sim.room(entity.room)?.floorY ?? 0;
    return seat ? entity.pos[1] - floorY : 1;
  }

  /** Wskazania zegara świata doganiają symulację najkrótszą drogą po tarczy. Zwraca true, gdy są w ruchu. */
  private turnClock(dt: number): boolean {
    const { minute, weekday, month, mark, flow } = this.sim.world.env;
    const now = this.clock;
    const before = { ...now };
    const left = around(minute - now.minute, 1440);
    if (dt === 0 || !this.motion || Math.abs(left) < Math.max(0.004, flow * 0.05)) now.minute = minute;
    else now.minute = (now.minute + left * (1 - Math.exp(-dt * 5)) + 1440) % 1440;
    now.weekday = weekday;
    now.month = month;
    now.markMinute = mark ? mark.minute : -1;
    return (Object.keys(before) as Array<keyof typeof before>).some((key) => before[key] !== now[key]);
  }

  /** Przelicza obraz na chwilę późniejszą o `dt` sekund. */
  update(dt: number, camera: Camera | null): void {
    this.time += dt;
    const sim = this.sim;
    const ticking = this.turnClock(dt);
    const changed = sim.version !== this.seenVersion;
    this.seenVersion = sim.version;
    const ease = (rate: number) => (dt <= 0 ? 1 : 1 - Math.exp(-dt * rate));
    let moved = false;

    // ── ściany: opuszczają się te, które zasłaniają widok ──
    if (camera) {
      for (const wall of this.walls) wall.target = this.wallTarget(wall.segment, camera.position);
    }
    for (const wall of this.walls) {
      const before = wall.factor;
      wall.factor += (wall.target - wall.factor) * ease(this.motion ? 7 : 1000);
      if (Math.abs(wall.target - wall.factor) < 0.002) wall.factor = wall.target;
      if (wall.factor !== before || dt === 0) {
        m.makeScale(1, LOW + (1 - LOW) * wall.factor, 1);
        for (const instance of wall.instances) this.batches[instance.layer].mesh.setMatrixAt(instance.id, m);
        moved = true;
      }
    }

    const ghostHost = this.ghost ? sim.entity(this.ghost.id) : null;
    for (const view of this.views.values()) {
      const entity = sim.world.entities[view.id];
      if (!entity) continue;
      const carried = ghostHost !== null && this.rides(entity, ghostHost.id);
      const wallMoving = view.wall !== null && view.wall.factor !== view.wall.target;
      const highlightTarget =
        view.id === this.selected || view.id === this.marked ? 1 : view.id === this.hovered ? 0.55 : 0;
      const highlighting = Math.abs(view.highlight - highlightTarget) > 0.001;
      const held = entity.anchor?.relation === 'held';
      const ticks = ticking && view.model.clock === true;
      if (ticks) {
        Object.assign(view.values, this.clock);
        moved = true;
      }
      const still = view.settled && !view.live && !ticks && !wallMoving && !highlighting && !held && !carried;
      if (still && !changed && dt !== 0) continue;

      // widoczność
      const visible = !entity.gone && (sim.visible(entity) || view.model.lingers === true);
      if (visible !== view.visible || changed || dt === 0) {
        view.visible = visible;
        for (const part of view.parts) {
          const shown = visible && (part.def.show?.(entity.state) ?? true);
          if (shown !== part.shown || dt === 0) {
            part.shown = shown;
            for (const instance of part.instances) this.batches[instance.layer].mesh.setVisibleAt(instance.id, shown);
            moved = true;
          }
        }
      }
      if (!visible) {
        view.settled = true;
        view.pos.set(...entity.pos);
        view.yaw = entity.yaw;
        continue;
      }

      // położenie: postacie i rzeczy w ręku idą dokładnie za symulacją, reszta dolatuje miękko
      const direct = view.joints !== null || entity.anchor?.relation === 'held' || dt === 0 || !this.motion;
      p.set(...entity.pos);
      if (carried && this.ghost && ghostHost) p.add(this.ghost.pos).sub(s.set(...ghostHost.pos));
      const gap = view.pos.distanceTo(p);
      // Latarnia dnia przechodzi do sąsiedniego dnia po łuku kręgu; dalsze przenosiny są skokiem.
      if (direct || gap > 4 || gap < 0.0008) view.pos.copy(p);
      else view.pos.lerp(p, ease(11));
      const turn = wrap(entity.yaw - view.yaw);
      if (dt === 0 || !this.motion || Math.abs(turn) < 0.002) view.yaw = entity.yaw;
      else view.yaw += turn * ease(view.joints ? 9 : 12);
      let settled = !carried && view.pos.distanceToSquared(p) < 1e-7 && view.yaw === entity.yaw;
      if (!settled) moved = true;

      // wygładzone wartości stanu
      for (const key of ['open', 'on'] as const) {
        const raw = entity.state[key];
        if (raw === undefined) continue;
        const goal = raw === true ? 1 : 0;
        const now = view.values[key] ?? goal;
        const next =
          Math.abs(goal - now) < 0.004 || dt === 0 || !this.motion
            ? goal
            : now + (goal - now) * ease(key === 'open' ? 6 : 14);
        view.values[key] = next;
        if (next !== goal) {
          settled = false;
          moved = true;
        }
      }

      view.highlight += (highlightTarget - view.highlight) * ease(14);
      if (!highlighting) view.highlight = highlightTarget;

      // macierz rzeczy
      entityM.compose(view.pos, q.setFromAxisAngle(UP, view.yaw), s.set(1, 1, 1));
      if (view.wall) {
        const f = LOW + (1 - LOW) * view.wall.factor;
        if (f < 0.999) entityM.premultiply(m.makeScale(1, f, 1));
        if (view.wall.factor < 0.35) {
          for (const part of view.parts) {
            if (!part.shown) continue;
            part.shown = false;
            for (const instance of part.instances) this.batches[instance.layer].mesh.setVisibleAt(instance.id, false);
          }
        } else {
          for (const part of view.parts) {
            const shown = part.def.show?.(entity.state) ?? true;
            if (shown === part.shown) continue;
            part.shown = shown;
            for (const instance of part.instances) this.batches[instance.layer].mesh.setVisibleAt(instance.id, shown);
          }
        }
      }

      const rig = (view.model as Partial<RiggedModel>).rig;
      if (rig && view.joints && view.jointTarget && view.rigOut) {
        rig.target(entity.state, this.time + view.seed, this.seatHeight(entity), view.jointTarget);
        const k = dt === 0 || !this.motion ? 1 : ease(13);
        for (let i = 0; i < JOINTS; i++)
          view.joints[i] = view.joints[i]! + (view.jointTarget[i]! - view.joints[i]!) * k;
        rig.solve(view.joints, view.rigOut);
        moved = moved || entity.state.gait != null || entity.state.act != null;
      }

      const tintBase = 1 + view.highlight * (0.22 + Math.sin(this.time * 4.2) * 0.06);
      view.parts.forEach((part, index) => {
        if (!part.shown) return;
        if (view.rigOut) partM.copy(entityM).multiply(view.rigOut[index]!);
        else if (part.def.pose || part.def.pivot) {
          pose.pos.set(0, 0, 0);
          pose.rot.set(0, 0, 0);
          pose.scale.set(1, 1, 1);
          part.def.pose?.(view.values, pose, this.motion ? this.time + view.seed : 0);
          const pv = part.def.pivot ?? [0, 0, 0];
          pivot.makeTranslation(pv[0] + pose.pos.x, pv[1] + pose.pos.y, pv[2] + pose.pos.z);
          unpivot.makeTranslation(-pv[0], -pv[1], -pv[2]);
          m.compose(p.set(0, 0, 0), q.setFromEuler(e.copy(pose.rot)), pose.scale);
          partM.copy(entityM).multiply(pivot).multiply(m).multiply(unpivot);
        } else partM.copy(entityM);
        for (const instance of part.instances) this.batches[instance.layer].mesh.setMatrixAt(instance.id, partM);
        if (part.def.tint) {
          part.def.tint(view.values, this.motion ? this.time + view.seed : 0, color.copy(white));
          for (const instance of part.instances) this.batches[instance.layer].mesh.setColorAt(instance.id, color);
        } else if (highlighting || dt === 0 || view.highlight > 0) {
          color.setRGB(tintBase, tintBase * 0.985, tintBase * 0.93);
          for (const instance of part.instances) this.batches[instance.layer].mesh.setColorAt(instance.id, color);
        }
      });
      view.settled = settled;
    }
    if (moved || changed) this.shadowVersion++;
  }

  /** Czy ściana ma stać (1), czy się opuścić (0), patrząc z miejsca kamery. */
  private wallTarget(segment: WallSegment, eye: Vector3): number {
    const centre = segmentCentre(segment);
    const side = segment.axis === 'x' ? eye.z - centre[2] : eye.x - centre[0];
    const exterior = !segment.negative || !segment.positive;
    if (exterior) {
      // Pokój leży po jednej stronie; ściana stoi, gdy kamera patrzy na nią od środka domu.
      const roomIsPositive = segment.positive !== null;
      return roomIsPositive === side > 0 ? 1 : 0;
    }
    if (!this.focusRoom) return 0;
    if (segment.negative === this.focusRoom) return side < 0 ? 1 : 0;
    if (segment.positive === this.focusRoom) return side > 0 ? 1 : 0;
    return 0;
  }

  /** Czy rzecz jest daną rzeczą albo leży na niej lub w niej (także pośrednio). */
  private rides(entity: Entity, hostId: string): boolean {
    let current: Entity | null = entity;
    for (let depth = 0; current && depth < 6; depth++) {
      if (current.id === hostId) return true;
      current = current.anchor ? this.sim.entity(current.anchor.host) : null;
    }
    return false;
  }

  /**
   * Rzecz pod wskaźnikiem. Drobiazgi leżące blisko trafionego miejsca mają pierwszeństwo przed meblem.
   * `ignore` pomija rzecz niesioną przez gracza razem z tym, co na niej leży.
   */
  pick(raycaster: Raycaster, camera: Camera, ignore: string | null = null): Pick | null {
    type Hit = { distance: number; entity: string | null; point: Vector3 };
    const nearest = (layer: Layer): Hit | null => {
      const batch = this.batches[layer];
      for (const hit of raycaster.intersectObject(batch.mesh, false)) {
        if (hit.batchId === undefined) continue;
        const owner = batch.owner.get(hit.batchId) ?? null;
        const ownerEntity = ignore && owner ? this.sim.entity(owner) : null;
        if (ownerEntity && ignore && this.rides(ownerEntity, ignore)) continue;
        return { distance: hit.distance, entity: owner, point: hit.point.clone() };
      }
      return null;
    };
    const lit = nearest('lit');
    const glow = nearest('glow');
    const solid = lit && glow ? (lit.distance <= glow.distance ? lit : glow) : (lit ?? glow);
    const glass = nearest('glass');
    // Przez szybę widać, więc przez szybę da się też wskazać: szkło wygrywa tylko wtedy,
    // gdy za nim nie ma żadnej innej rzeczy (albo jest to ta sama rzecz).
    const throughGlass =
      glass && solid && glass.distance < solid.distance && solid.entity !== null && solid.entity !== glass.entity;
    const best = glass && (!solid || glass.distance < solid.distance) && !throughGlass ? glass : solid;
    if (!best) return null;
    let chosen = best.entity;
    const hitEntity = chosen ? this.sim.entity(chosen) : null;
    const hostLike = !hitEntity || this.sim.has(hitEntity, 'surface') || this.sim.has(hitEntity, 'container');
    if (hostLike && !ignore) {
      // „Magnes”: klucz albo widelec ma kilka pikseli. Wystarczy trafić tuż obok.
      const origin = raycaster.ray.origin;
      let bestScore = 0.0009;
      for (const view of this.views.values()) {
        if (!view.visible || view.id === chosen) continue;
        const entity = this.sim.entity(view.id);
        if (!entity || !entity.anchor || (chosen && entity.anchor.host !== chosen)) continue;
        const size = this.sim.archetype(entity).size;
        if (Math.max(size[0], size[2]) > 0.34) continue;
        p.copy(view.pos).setY(view.pos.y + size[1] / 2);
        const d2 = raycaster.ray.distanceSqToPoint(p);
        const reach = p.distanceTo(origin);
        const score = d2 / (reach * reach);
        if (score < bestScore && p.distanceTo(best.point) < 0.3) {
          bestScore = score;
          chosen = view.id;
        }
      }
    }
    chosen = this.handNear(best.point, chosen) ?? chosen;
    void camera;
    const point: Vec3 = [best.point.x, best.point.y, best.point.z];
    return { entity: chosen, room: this.sim.roomAt(point)?.id ?? null, point };
  }

  /** Punkt nad rzeczą, przy którym staje jej podpis. */
  labelPoint(id: string, out: Vector3): boolean {
    const view = this.views.get(id);
    const entity = this.sim.entity(id);
    if (!view || !entity || !this.isVisible(id)) return false;
    const size = this.sim.archetype(entity).size;
    const lying = entity.state.posture === 'lie';
    const sitting = entity.state.posture === 'sit';
    out.copy(view.pos);
    if (view.model.spot) {
      view.model.spot(view.values, spot.set(0, 0, 0));
      out.add(spot);
    }
    out.y += view.joints ? (lying ? 0.45 : sitting ? size[1] * 0.62 : size[1]) + 0.12 : size[1] + 0.06;
    return true;
  }

  /** Środek rzeczy i jej promień: dla kamery. */
  focusOf(id: string, out: Vector3): number {
    const view = this.views.get(id);
    const entity = this.sim.entity(id);
    if (!view || !entity) return 0;
    const size = this.sim.archetype(entity).size;
    out.copy(view.pos);
    if (view.model.spot) {
      view.model.spot(view.values, spot.set(0, 0, 0));
      out.add(spot);
    }
    out.y += size[1] / 2;
    return Math.max(size[0], size[1], size[2]) / 2;
  }

  positionOf(id: string): Vector3 | null {
    return this.views.get(id)?.pos ?? null;
  }

  isVisible(id: string): boolean {
    const view = this.views.get(id);
    const entity = this.sim.entity(id);
    // Zachodzące słońce jeszcze widać, ale w świecie już go nie ma: nie da się go nazwać ani wskazać.
    if (!view?.visible || !entity || (view.model.lingers && !this.sim.visible(entity))) return false;
    return view.wall ? view.wall.factor > 0.35 : true;
  }

  /** Wskazówka jest wąska jak patyczek: na telefonie łapie się ją także tuż obok, na tarczy. */
  private handNear(point: Vector3, chosen: string | null): string | null {
    const hit = chosen ? this.sim.entity(chosen) : null;
    if (!hit || this.sim.has(hit, 'clock-hand')) return null;
    let near = 0.17;
    let found: string | null = null;
    for (const view of this.views.values()) {
      const entity = view.model.spot ? this.sim.entity(view.id) : null;
      if (!entity || !this.sim.has(entity, 'clock-hand') || Math.abs(point.y - view.pos.y) > 0.4) continue;
      view.model.spot?.(view.values, spot.set(0, 0, 0));
      const x = point.x - view.pos.x;
      const z = point.z - view.pos.z;
      const t = Math.min(1, Math.max(0, (x * spot.x + z * spot.z) / (spot.x ** 2 + spot.z ** 2)));
      const away = Math.hypot(x - spot.x * t, z - spot.z * t);
      if (away >= near) continue;
      near = away;
      found = view.id;
    }
    return found;
  }

  /** Rzeczy, które teraz świecą: z nich obraz wybiera kilka najbliższych na prawdziwe światła. */
  lights(out: LightSource[]): LightSource[] {
    out.length = 0;
    for (const view of this.views.values()) {
      const light = view.model.light;
      if (!light || !view.visible) continue;
      const entity = this.sim.entity(view.id);
      if (!entity || entity.state.on !== true) continue;
      out.push({
        entity: view.id,
        position: new Vector3(view.pos.x, view.pos.y + light.height, view.pos.z),
        color: light.color,
        reach: light.reach,
      });
    }
    return out;
  }

  /** Naczynia, z których unosi się para. */
  steamSources(out: Vector3[]): Vector3[] {
    out.length = 0;
    for (const view of this.views.values()) {
      const steam = view.model.steam;
      if (!steam || !view.visible) continue;
      const entity = this.sim.entity(view.id);
      // Para tylko nad tym, co gorące i niepuste.
      if (!entity || entity.state.temp !== 'hot' || Number(entity.state.amount ?? 1) <= 0) continue;
      out.push(new Vector3(view.pos.x + steam[0], view.pos.y + steam[1], view.pos.z + steam[2]));
    }
    return out;
  }

  stats(): { instances: number; walls: number; entities: number } {
    return {
      instances: LAYERS.reduce((sum, layer) => sum + this.batches[layer].owner.size, 0),
      walls: this.walls.length,
      entities: this.views.size,
    };
  }

  dispose(): void {
    for (const layer of LAYERS) this.batches[layer].mesh.dispose();
    for (const material of this.materials) material.dispose();
    this.root.clear();
  }
}

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 100;
}

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Bryły z kolorem zapisanym w wierzchołkach. Cały świat rysuje się trzema materiałami:
 * lit (oświetlony), glow (świeci sam: ekrany, klosze, płomień) i glass (przezroczysty).
 * Dzięki temu setki rzeczy mieszczą się w kilku wywołaniach rysowania.
 */
export type Layer = 'lit' | 'glow' | 'glass';
export const LAYERS: readonly Layer[] = ['lit', 'glow', 'glass'];

type V3 = readonly [number, number, number];

export interface Opt {
  /** Obrót wokół środka podstawy bryły (radiany, kolejność XYZ). */
  rot?: V3;
  layer?: Layer;
  /** Promień zaokrąglenia krawędzi pudełka; 0 = ostre. */
  round?: number;
  /** Liczba ścianek obwodu brył obrotowych. */
  seg?: number;
  /** Przyciemnienie u dołu bryły (udawany cień własny): 0 = brak, 1 = mocne. */
  shade?: number;
  /** Rozciągnięcie bryły wzdłuż jej osi (po obrocie liczy się układ bryły). */
  scale?: V3;
  /** Jaką część obwodu ma pierścień (radiany); brak = cały. */
  arc?: number;
}

interface Buffers {
  pos: number[];
  nor: number[];
  col: number[];
  idx: number[];
}

const empty = (): Buffers => ({ pos: [], nor: [], col: [], idx: [] });
const color = new Color();
const matrix = new Matrix4();
const lift = new Matrix4();
const quat = new Quaternion();
const euler = new Euler();
const v = new Vector3();
const n = new Vector3();
const ONE = new Vector3(1, 1, 1);

export class Shape {
  private readonly data: Record<Layer, Buffers> = { lit: empty(), glow: empty(), glass: empty() };

  /** Dokleja gotową geometrię. `transform` ustawia ją w układzie rzeczy. */
  add(geometry: BufferGeometry, hex: string, transform: Matrix4, layer: Layer = 'lit', shade = 0.14): this {
    const out = this.data[layer];
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const tint = geometry.getAttribute('color');
    const base = out.pos.length / 3;
    color.set(hex);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const minY = box?.min.y ?? 0;
    const spanY = Math.max((box?.max.y ?? 1) - minY, 1e-5);
    const normalMatrix = matrix.copy(transform).invert().transpose();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      const t = (v.y - minY) / spanY;
      v.applyMatrix4(transform);
      out.pos.push(v.x, v.y, v.z);
      if (normal) n.fromBufferAttribute(normal, i).transformDirection(normalMatrix);
      else n.set(0, 1, 0);
      out.nor.push(n.x, n.y, n.z);
      const k = layer === 'lit' ? 1 - shade * (1 - t) * (1 - t) : 1;
      if (tint) out.col.push(tint.getX(i) * k, tint.getY(i) * k, tint.getZ(i) * k);
      else out.col.push(color.r * k, color.g * k, color.b * k);
    }
    const index = geometry.getIndex();
    if (index) for (let i = 0; i < index.count; i++) out.idx.push(base + index.getX(i));
    else for (let i = 0; i < position.count; i++) out.idx.push(base + i);
    return this;
  }

  /** Dokleja inną bryłę w całości (wszystkie warstwy), przesuniętą i obróconą. */
  merge(other: Shape, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale = 1): this {
    matrix.compose(
      v.set(at[0], at[1], at[2]),
      quat.setFromEuler(euler.set(rot[0], rot[1], rot[2])),
      ONE.clone().multiplyScalar(scale),
    );
    const m = matrix.clone();
    const nm = m.clone().invert().transpose();
    for (const layer of LAYERS) {
      const from = other.data[layer];
      const out = this.data[layer];
      const base = out.pos.length / 3;
      for (let i = 0; i < from.pos.length; i += 3) {
        v.set(from.pos[i]!, from.pos[i + 1]!, from.pos[i + 2]).applyMatrix4(m);
        out.pos.push(v.x, v.y, v.z);
        n.set(from.nor[i]!, from.nor[i + 1]!, from.nor[i + 2]).transformDirection(nm);
        out.nor.push(n.x, n.y, n.z);
        out.col.push(from.col[i]!, from.col[i + 1]!, from.col[i + 2]!);
      }
      for (const i of from.idx) out.idx.push(base + i);
    }
    return this;
  }

  private place(height: number, at: V3, opt: Opt): Matrix4 {
    lift.makeTranslation(0, height / 2, 0);
    const s = opt.scale ?? [1, 1, 1];
    matrix.compose(
      v.set(at[0], at[1], at[2]),
      quat.setFromEuler(euler.set(opt.rot?.[0] ?? 0, opt.rot?.[1] ?? 0, opt.rot?.[2] ?? 0)),
      n.set(s[0], s[1], s[2]),
    );
    return matrix.clone().multiply(lift);
  }

  /** Pudełko: `at` to środek podstawy. */
  box(size: V3, hex: string, at: V3 = [0, 0, 0], opt: Opt = {}): this {
    const [w, h, d] = size;
    const limit = Math.min(w, h, d) / 2;
    const radius = Math.min(opt.round ?? Math.min(0.012, limit * 0.5), limit * 0.98);
    const geometry = radius > 0.002 ? new RoundedBoxGeometry(w, h, d, 1, radius) : new BoxGeometry(w, h, d);
    return this.add(geometry, hex, this.place(h, at, opt), opt.layer, opt.shade);
  }

  /** Walec albo stożek ścięty: promień góry, promień dołu, wysokość. */
  cyl(top: number, bottom: number, height: number, hex: string, at: V3 = [0, 0, 0], opt: Opt = {}): this {
    const geometry = new CylinderGeometry(top, bottom, height, opt.seg ?? 14);
    return this.add(geometry, hex, this.place(height, at, opt), opt.layer, opt.shade);
  }

  cone(radius: number, height: number, hex: string, at: V3 = [0, 0, 0], opt: Opt = {}): this {
    return this.add(
      new ConeGeometry(radius, height, opt.seg ?? 12),
      hex,
      this.place(height, at, opt),
      opt.layer,
      opt.shade,
    );
  }

  /** Kula albo elipsoida: `at` to środek. */
  ball(radius: number, hex: string, at: V3 = [0, 0, 0], opt: Opt = {}): this {
    const seg = opt.seg ?? 12;
    const geometry = new SphereGeometry(radius, seg, Math.max(6, Math.round(seg * 0.7)));
    const s = opt.scale ?? [1, 1, 1];
    matrix.compose(
      v.set(at[0], at[1], at[2]),
      quat.setFromEuler(euler.set(opt.rot?.[0] ?? 0, opt.rot?.[1] ?? 0, opt.rot?.[2] ?? 0)),
      n.set(s[0], s[1], s[2]),
    );
    return this.add(geometry, hex, matrix.clone(), opt.layer, opt.shade);
  }

  /** Pierścień leżący poziomo: `at` to środek. */
  ring(radius: number, tube: number, hex: string, at: V3 = [0, 0, 0], opt: Opt = {}): this {
    const geometry = new TorusGeometry(radius, tube, 6, opt.seg ?? 16, opt.arc ?? Math.PI * 2);
    matrix.compose(
      v.set(at[0], at[1], at[2]),
      quat.setFromEuler(euler.set((opt.rot?.[0] ?? 0) + Math.PI / 2, opt.rot?.[1] ?? 0, opt.rot?.[2] ?? 0)),
      ONE,
    );
    return this.add(geometry, hex, matrix.clone(), opt.layer, opt.shade);
  }

  /** Bryła obrotowa z profilu [promień, wysokość]; `at` to środek podstawy. */
  lathe(profile: ReadonlyArray<readonly [number, number]>, hex: string, at: V3 = [0, 0, 0], opt: Opt = {}): this {
    const geometry = new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r, y)),
      opt.seg ?? 14,
    );
    return this.add(geometry, hex, this.place(0, at, opt), opt.layer, opt.shade);
  }

  has(layer: Layer): boolean {
    return this.data[layer].idx.length > 0;
  }

  /** Geometria jednej warstwy albo null, gdy bryła nic w niej nie ma. */
  geometry(layer: Layer): BufferGeometry | null {
    const d = this.data[layer];
    if (!d.idx.length) return null;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(d.pos), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(d.nor), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(d.col), 3));
    geometry.setIndex(
      new BufferAttribute(d.pos.length / 3 > 65535 ? new Uint32Array(d.idx) : new Uint16Array(d.idx), 1),
    );
    return geometry;
  }

  get vertexCount(): number {
    return LAYERS.reduce((sum, layer) => sum + this.data[layer].pos.length / 3, 0);
  }
}

export const shape = (): Shape => new Shape();

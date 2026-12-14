import {
  Color,
  Matrix4,
  Mesh,
  type BufferGeometry,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { P } from '../kit/palette.ts';
import { shape, type Shape } from '../kit/shape.ts';
import { isOff, isOn, type ModelDef, type PartDef } from './types.ts';

/**
 * Modele z Blendera (public/assets/models). Kolor materiału trafia do wierzchołków, więc model
 * rysuje się tą samą siatką co bryły z kodu. Węzły `part_*` zostają osobnymi częściami ruchomymi.
 */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<ModelDef>>();

const partName = (object: Object3D): string | null => {
  for (let node: Object3D | null = object; node; node = node.parent)
    if (node.name.startsWith('part_')) return node.name;
  return null;
};

async function load(id: string): Promise<ModelDef> {
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/models/${id}.glb`);
  gltf.scene.updateMatrixWorld(true);
  const shapes = new Map<string, Shape>();
  const tint = new Color();
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const name = partName(object) ?? 'body';
    const target = shapes.get(name) ?? shape();
    shapes.set(name, target);
    const material = (Array.isArray(object.material) ? object.material[0] : object.material) as Material | undefined;
    const base = (material as MeshStandardMaterial | undefined)?.color;
    tint.copy(base ?? tint.set('#cccccc'));
    target.add((object as Mesh<BufferGeometry>).geometry, `#${tint.getHexString()}`, object.matrixWorld.clone());
  });
  const parts: PartDef[] = [];
  const body = shapes.get('body');
  if (body) parts.push({ name: 'body', shape: body });
  let drawer = 0;
  for (const [name, part] of shapes) {
    if (name === 'body') continue;
    if (name.startsWith('part_drawer')) {
      const order = drawer++;
      // Szuflady wysuwają się jedna po drugiej, górna najdalej.
      parts.push({
        name,
        shape: part,
        pose: (v, pose) => void (pose.pos.z = Math.max(0, Math.min(1, (v.open ?? 0) * 1.6 - order * 0.3)) * 0.2),
      });
    } else if (name === 'part_shade') {
      parts.push({ name, shape: part, show: isOff });
      const glow = shape();
      const geometry = part.geometry('lit');
      if (geometry) {
        geometry.deleteAttribute('color');
        glow.add(geometry, P.lampWarm, new Matrix4(), 'glow');
        parts.push({ name: `${name}_glow`, shape: glow, show: isOn });
      }
    } else parts.push({ name, shape: part });
  }
  const model: ModelDef = { parts };
  if (shapes.has('part_shade')) model.light = { color: '#ffc98a', reach: 3.4, height: 0.4 };
  for (const part of gltf.scene.children) part.removeFromParent();
  return model;
}

export function loadGlb(id: string): Promise<ModelDef> {
  let pending = cache.get(id);
  if (!pending) {
    pending = load(id);
    cache.set(id, pending);
  }
  return pending;
}

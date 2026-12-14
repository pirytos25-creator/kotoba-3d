import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

export interface AssetSpec {
  id: string;
  size: [number, number, number];
  maxTriangles: number;
  vocabulary: string[];
}

export async function createIO(): Promise<NodeIO> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

export interface Measurement {
  size: number[];
  ground: number;
  triangles: number;
  parts: string[];
  materials: string[];
}

export function measure(document: Document): Measurement {
  const root = document.getRoot();
  const scene = root.listScenes()[0];
  if (!scene) throw new Error('Brak sceny w pliku');
  const { min, max } = getBounds(scene);
  // Po węzłach, nie po siatkach: siatka użyta sto razy rysuje się sto razy.
  const triangles = root
    .listNodes()
    .flatMap((n) => n.getMesh()?.listPrimitives() ?? [])
    .reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION'))!.getCount() / 3, 0);
  return {
    size: [0, 1, 2].map((i) => (max[i] ?? 0) - (min[i] ?? 0)),
    ground: min[1] ?? 0,
    triangles,
    parts: root
      .listNodes()
      .map((n: Node) => n.getName())
      .filter((n) => n.startsWith('part_'))
      .sort(),
    materials: root
      .listMaterials()
      .map((m) => m.getName())
      .sort(),
  };
}

import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BASE_PLACES } from '../../src/content/base/places.ts';
import { BUILDERS } from '../../src/app/models/index.ts';
import { LAYERS } from '../../src/app/kit/shape.ts';

describe.each(BASE_PLACES.map((place) => [place.scene.title, place] as const))('modele miejsca: %s', (_, place) => {
  const coded = place.archetypes.filter((kind) => !kind.model.startsWith('glb:'));

  it('każdy wzorzec rzeczy ma model, a każda rzecz w scenie ma wzorzec', () => {
    const missing = coded.filter((kind) => !BUILDERS[kind.model]).map((kind) => `${kind.key} → ${kind.model}`);
    expect(missing).toEqual([]);
    const kinds = new Set(place.archetypes.map((kind) => kind.key));
    expect(place.scene.entities.filter((entity) => !kinds.has(entity.kind)).map((entity) => entity.id)).toEqual([]);
  });

  it('model ma geometrię i mieści się w zadeklarowanych wymiarach rzeczy', () => {
    const problems: string[] = [];
    const box = new Box3();
    const size = new Vector3();
    for (const kind of coded) {
      const model = BUILDERS[kind.model]!(kind.size, kind.look ?? {});
      box.makeEmpty();
      let vertices = 0;
      for (const part of model.parts) {
        for (const layer of LAYERS) {
          const geometry = part.shape.geometry(layer);
          if (!geometry) continue;
          const position = geometry.getAttribute('position');
          vertices += position.count;
          for (let i = 0; i < position.count * 3; i++) {
            if (!Number.isFinite(position.array[i]))
              problems.push(`${kind.key}/${part.name}: współrzędna nie jest liczbą`);
          }
          geometry.computeBoundingBox();
          // Części ruchome liczone w pozycji spoczynkowej, razem z przesunięciem osi obrotu.
          box.union(geometry.boundingBox!);
        }
      }
      if (vertices === 0) {
        problems.push(`${kind.key}: pusty model`);
        continue;
      }
      box.getSize(size);
      // Model może lekko wystawać (klamka, liść, cień), ale nie może być innej skali niż rzecz w symulacji.
      const limit = (declared: number) => declared * 1.6 + 0.35;
      if (size.x > limit(kind.size[0]) || size.y > limit(kind.size[1]) || size.z > limit(kind.size[2]))
        problems.push(
          `${kind.key}: model ${size
            .toArray()
            .map((n) => n.toFixed(2))
            .join(' × ')} a rzecz ${kind.size.join(' × ')}`,
        );
      if (size.y < kind.size[1] * 0.25 && kind.size[1] > 0.1) problems.push(`${kind.key}: model dużo niższy niż rzecz`);
    }
    expect(problems).toEqual([]);
  });

  it('cała scena mieści się w budżecie trójkątów słabej karty', () => {
    const perKind = new Map<string, number>();
    for (const kind of coded) {
      const model = BUILDERS[kind.model]!(kind.size, kind.look ?? {});
      let triangles = 0;
      for (const part of model.parts)
        for (const layer of LAYERS) triangles += (part.shape.geometry(layer)?.getIndex()?.count ?? 0) / 3;
      perKind.set(kind.key, triangles);
    }
    const total = place.scene.entities.reduce((sum, entity) => sum + (perKind.get(entity.kind) ?? 0), 0);
    expect(total).toBeLessThan(120_000);
    const heaviest = [...perKind.entries()].sort((a, b) => b[1] - a[1])[0]!;
    expect(heaviest[1]).toBeLessThan(6_000);
  });
});

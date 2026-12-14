import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registrySchema } from '../../src/data/assets.ts';

describe('biblioteki przestrzenne', () => {
  it('Recast wyznacza drogę dookoła przeszkody', async () => {
    const { init, NavMeshQuery } = await import('recast-navigation');
    const { generateSoloNavMesh } = await import('recast-navigation/generators');
    await init();
    // Podłoga 6 × 6 m z dziurą pośrodku (przeszkoda 2 × 2 m).
    const positions: number[] = [];
    const indices: number[] = [];
    for (let x = -3; x < 3; x++)
      for (let z = -3; z < 3; z++) {
        if (Math.abs(x + 0.5) < 1 && Math.abs(z + 0.5) < 1) continue;
        const i = positions.length / 3;
        positions.push(x, 0, z, x, 0, z + 1, x + 1, 0, z + 1, x + 1, 0, z);
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
      }
    const { success, navMesh } = generateSoloNavMesh(positions, indices, {
      cs: 0.1,
      ch: 0.1,
      walkableRadius: 2,
      walkableHeight: 18,
    });
    if (!success) throw new Error('Recast nie zbudował siatki');
    const { path } = new NavMeshQuery(navMesh).computePath({ x: -2.5, y: 0, z: 0 }, { x: 2.5, y: 0, z: 0 });
    expect(path.length).toBeGreaterThan(2);
    expect(Math.max(...path.map((p) => Math.abs(p.z)))).toBeGreaterThan(1);
  });
});

describe('rejestr zasobów', () => {
  const registry = JSON.parse(readFileSync('assets/registry.json', 'utf8')) as { assets: Record<string, unknown>[] };

  it('jest poprawny', () => expect(registrySchema.safeParse(registry).success).toBe(true));

  it('odrzuca CC-BY bez autora i licencje spoza listy', () => {
    const broken = (patch: object) =>
      registrySchema.safeParse({ ...registry, assets: [{ ...registry.assets[0], ...patch }] }).success;
    expect(broken({ license: 'CC-BY-3.0', attribution: null })).toBe(false);
    expect(broken({ license: 'nieznana' })).toBe(false);
  });
});

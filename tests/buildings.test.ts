// @ts-expect-error the game itself has no need of Node's types
import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { addBuilding, BuildingMeshes, inside, roofAt } from '../src/world/buildings';
import { loadWorld, type BuildingData, type World } from '../src/world/data';
import { CampusGround } from '../src/world/ground';
import { addLandmark } from '../src/world/landmarks';
import { MeshBuilder } from '../src/world/geometry';

let world: World, ground: CampusGround, plain: BuildingData[];
const model = (b: BuildingData, far = false) => { const m = new BuildingMeshes(far); addBuilding(m, b, ground); return m; };
beforeAll(async () => {
  world = await loadWorld(async (name) => new Uint8Array(await readFile(new URL(`../src/world/data/${name}`, import.meta.url))).buffer);
  ground = new CampusGround(world);
  const none = () => ({ shade: new MeshBuilder(), meshes: [], rails: [] });
  plain = world.campus.buildings.filter((b) => !addLandmark(b, ground, new BuildingMeshes(), new BuildingMeshes(true), none()));
}, 120_000);

describe('ordinary buildings', () => {
  it('keeps every window on a wall: under the roof, above the ground, not inside another wing', () => {
    let panes = 0;
    const bad: string[] = [];
    for (const b of plain) {
      const m = model(b), dormers = b.look?.features.includes('dormers');
      for (const kind of ['sash', 'glass'] as const) {
        const g = m.parts.get(kind);
        if (!g) continue;
        for (let i = 0; i < g.positions.length; i += 3) {
          panes++;
          const [x, y, z] = g.positions.slice(i, i + 3), [nx, , nz] = g.normals.slice(i, i + 3);
          const on = b.parts.some((q) => inside(q.p, x - nx * 0.3, z - nz * 0.3) && roofAt(q, x - nx * 0.3, z - nz * 0.3) > y - 0.25);
          const free = !b.parts.some((q) => inside(q.p, x + nx * 0.1, z + nz * 0.1) && roofAt(q, x + nx * 0.1, z + nz * 0.1) > y + 0.3 && // porches are open
            roofAt(q, x + nx * 0.1, z + nz * 0.1) > b.ground + (b.look?.porch === 'open' ? 6.5 : 5.1));
          if ((!on && !dormers) || (!free && !dormers) || y < ground.heightAt(x + nx * 0.2, z + nz * 0.2) - 0.05) bad.push(`${b.id} ${b.name} ${kind} ${[x, y - b.ground, z].map((v) => v.toFixed(1))} ${on} ${free}`);
        }
      }
    }
    expect(panes).toBeGreaterThan(40_000);
    expect(bad.length / panes, bad.slice(0, 5).join('; ')).toBeLessThan(0.0001);
  }, 60_000);

  it('gives the walls the lidar height and one solid shell', () => {
    for (const b of plain) {
      const s = model(b).shell, top = Math.max(...s.positions.filter((_, i) => i % 3 === 1));
      expect(Math.abs(top - b.ground - b.height), `${b.id} ${b.name}`).toBeLessThan(0.9); // parapets stand 0.4 m above the roof
    }
  });

  it('stays light', () => {
    const count = (m: MeshBuilder) => m.indices.length / 3;
    let near = 0, far = 0;
    for (const b of plain) {
      const n = [...model(b).parts.values()].reduce((s, m) => s + count(m), 0);
      expect(n, `${b.id} ${b.name}`).toBeLessThan(11_000);
      near += n;
      far += count(model(b, true).one);
    }
    expect(near / plain.length).toBeLessThan(1100);
    expect(far / plain.length).toBeLessThan(190);
  });

  it('knows the college buildings and leaves out what is gone', () => {
    const by = (n: string) => plain.find((b) => b.name === n);
    expect(by('Lambert House')).toBeUndefined(); // a bare lot in the 2025 photograph
    expect(by('Bryant House')!.look!.style).toBe('greylock');
    expect(by('Perry House')!.wall).toBe('brickWall');
    // A roof colour from the photograph for nearly every building
    expect(plain.filter((b) => b.parts.some((q) => q.c)).length / plain.length).toBeGreaterThan(0.95);
  });
});

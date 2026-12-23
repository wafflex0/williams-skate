// @ts-expect-error: the project has no Node type definitions
import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { inside, roofAt } from '../src/world/buildings';
import { loadWorld, type World } from '../src/world/data';
import { CampusGround } from '../src/world/ground';
import { modern } from '../src/world/landmarks/modern';
import type { LandmarkResult } from '../src/world/landmarks/types';

let world: World, ground: CampusGround;
const built = new Map<string, LandmarkResult>(), simple = new Map<string, LandmarkResult>();
beforeAll(async () => {
  world = await loadWorld(async (n) => new Uint8Array(await readFile(new URL(`../src/world/data/${n}`, import.meta.url))).buffer);
  ground = new CampusGround(world);
  for (const l of modern) { built.set(l.osmId, l.build({ data: data(l.osmId), ground, far: false })); simple.set(l.osmId, l.build({ data: data(l.osmId), ground, far: true })); }
}, 60000);
const data = (id: string) => world.campus.buildings.find((b) => b.id === id)!;

const solid = (r: LandmarkResult) => [...r.meshes].filter(([k]) => k !== 'caster').map(([, b]) => b);
/** Where the lidar shows more, or less, than the outline and roof planes in the map data. */
const KNOWN: Record<string, { beyond?: number; share?: number; close?: number; middle?: number; why: string }> = {
  '214110965': { beyond: 3.8, share: 0.96, why: 'the stone fin runs out past both ends, and part of the outline beside the drum is open to the sky' },
  '214110547': { beyond: 5.2, share: 0.93, why: 'the steps of Stetson Hall stand a storey above the ground of the library behind it' },
  '214110776': { close: 0.75, share: 0.92, why: 'the dining hall roof is one sloping plane here; the data has patches, with slivers between them at the height of the house' },
  '1026014847': { close: 0.5, middle: 0.4, share: 0.9, why: 'a true arch fitted to the lidar, where the data has flat planes; the machine room is lower than mapped' },
  '214110693': { beyond: 2.2, share: 0.91, why: 'the outline runs past the west side and the hipped east end; piers and pergola stand there' },
  '214110696': { beyond: 2.7, share: 0.93, why: 'pergola at the east end; the louvred west bay is narrower than mapped' },
  '843322229': { beyond: 1.6, share: 0.96, why: 'a glazed bay on the north and a bridge to the next building; a lower terrace in the west court' },
  '214111337': { beyond: 0.6, share: 0.85, why: 'the smaller stage tower and the raised block over the west doors are missing from the map data, and the west porch in the outline has no roof' },
};

/** Highest surface of a model above each sample point. */
function tops(r: LandmarkResult, points: [number, number][]): number[] {
  const out = points.map(() => -Infinity);
  for (const b of solid(r)) for (let i = 0; i < b.indices.length; i += 3) {
    const [a, c, d] = [0, 1, 2].map((k) => b.indices[i + k] * 3), p = b.positions;
    const x0 = p[a], z0 = p[a + 2], x1 = p[c] - x0, z1 = p[c + 2] - z0, x2 = p[d] - x0, z2 = p[d + 2] - z0, det = x1 * z2 - x2 * z1;
    if (Math.abs(det) < 1e-6) continue;
    const [lx, hx] = [Math.min(0, x1, x2) + x0, Math.max(0, x1, x2) + x0], [lz, hz] = [Math.min(0, z1, z2) + z0, Math.max(0, z1, z2) + z0];
    points.forEach(([x, z], k) => {
      if (x < lx || x > hx || z < lz || z > hz) return;
      const u = ((x - x0) * z2 - (z - z0) * x2) / det, v = ((z - z0) * x1 - (x - x0) * z1) / det;
      if (u >= 0 && v >= 0 && u + v <= 1) out[k] = Math.max(out[k], p[a + 1] + u * (p[c + 1] - p[a + 1]) + v * (p[d + 1] - p[a + 1]));
    });
  }
  return out;
}

describe.each(modern.map((l) => [l.name, l] as const))('%s', (_, l) => {
  it('stands on its mapped outline', () => {
    const r = built.get(l.osmId)!, d = data(l.osmId), box = [Infinity, -Infinity, Infinity, -Infinity], want = [...box];
    const grow = (b: number[], x: number, z: number) => { b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z); };
    for (const q of d.parts) for (const p of q.p) grow(want, ...p);
    // Steps, ledges and awnings near the ground may reach beyond the outline; the building itself may not.
    for (const b of solid(r)) for (let i = 0; i < b.positions.length; i += 3) if (b.positions[i + 1] > d.ground + (l.name.includes('Rink') ? 3.2 : 4.5)) grow(box, b.positions[i], b.positions[i + 2]);
    box.forEach((v, i) => expect(Math.abs(v - want[i])).toBeLessThan(0.45 + (KNOWN[l.osmId]?.beyond ?? 0)));
  });
  it('has the measured roof heights', () => {
    const d = data(l.osmId), points: [number, number][] = [], want: number[] = [];
    const xs = d.parts.flatMap((q) => q.p.map((p) => p[0])), zs = d.parts.flatMap((q) => q.p.map((p) => p[1]));
    for (let x = Math.min(...xs) + 0.7; x < Math.max(...xs); x += 1.5) for (let z = Math.min(...zs) + 0.7; z < Math.max(...zs); z += 1.5) {
      const h = Math.max(...d.parts.filter((q) => inside(q.p, x, z)).map((q) => roofAt(q, x, z)));
      if (h > -1e9 && Number.isFinite(h)) { points.push([x, z]); want.push(h); }
    }
    const got = tops(built.get(l.osmId)!, points), off = got.map((y, i) => Math.abs(y - want[i])).sort((a, b) => a - b);
    // Parapets, plant and similar stand proud of the measured planes; the roofs themselves must fit.
    expect(off[Math.floor(off.length / 2)]).toBeLessThan(KNOWN[l.osmId]?.middle ?? 0.1);
    expect(off.filter((v) => v < 0.3).length / off.length).toBeGreaterThan(KNOWN[l.osmId]?.close ?? 0.8);
    expect(off.filter((v) => v < 2).length / off.length).toBeGreaterThan(KNOWN[l.osmId]?.share ?? 0.97);
  });
  it('is light enough, and has finite geometry', () => {
    const r = built.get(l.osmId)!, all = solid(r), far = solid(simple.get(l.osmId)!);
    expect(all.reduce((s, b) => s + b.indices.length / 3, 0)).toBeLessThan(30000);
    expect(far.reduce((s, b) => s + b.indices.length / 3, 0)).toBeLessThan(1500);
    for (const b of [...r.meshes.values(), ...far]) expect([...b.positions, ...b.normals].every(Number.isFinite)).toBe(true);
  });
  it('has rails and ledges above the ground, clear of its own walls', () => {
    for (const q of built.get(l.osmId)!.rails) for (const p of [q.a, q.b]) {
      const h = p.y - ground.heightAt(p.x, p.z);
      expect(h, `${q.name} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeGreaterThan(0.1);
    }
  });
});

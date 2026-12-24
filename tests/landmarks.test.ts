// @ts-expect-error The project has no Node typings; only the tests read files.
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Physics } from '../src/physics';
import { loadWorld, type BuildingData, type World } from '../src/world/data';
import { CampusGround } from '../src/world/ground';
import { landmarkCover } from '../src/world/landmarks';
import { historic } from '../src/world/landmarks/historic';
import { spring } from '../src/world/landmarks/spring';
import { presidentsYard } from '../src/world/landmarks/presidents-yard';
import type { LandmarkResult } from '../src/world/landmarks/types';
import { treesOf } from '../src/world/trees';
import survey from './landmark_survey.json';

let world: World, ground: CampusGround;
beforeAll(async () => {
  world = await loadWorld(async (name) => { const b = await readFile(new URL(`../src/world/data/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
  ground = new CampusGround(world);
});

/** Highest surface of the model above a point, or null. */
function tops(r: LandmarkResult) {
  const cells = new Map<string, number[][]>();
  for (const [kind, b] of r.meshes) if (kind !== 'caster') for (let i = 0; i < b.indices.length; i += 3) {
    const t = [0, 1, 2].flatMap((k) => b.positions.slice(b.indices[i + k] * 3, b.indices[i + k] * 3 + 3));
    const xs = [t[0], t[3], t[6]].map(Math.floor), zs = [t[2], t[5], t[8]].map(Math.floor);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let z = Math.min(...zs); z <= Math.max(...zs); z++) { const k = `${x},${z}`, l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
  }
  return (x: number, z: number) => {
    let best: number | null = null;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of cells.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) {
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = u * ay + v * by + (1 - u - v) * cy;
      if (best === null || y > best) best = y;
    }
    return best;
  };
}

describe.each([...historic, ...spring].map((l) => [l.name, l] as const))('%s', (_, l) => {
  const lidar = (survey as Record<string, { roof: number[][]; open: number[][] }>)[l.osmId];
  let data: BuildingData, near: LandmarkResult, far: LandmarkResult;
  beforeAll(() => {
    data = world.campus.buildings.find((b) => b.id === l.osmId)!;
    near = l.build({ data, ground, far: false });
    far = l.build({ data, ground, far: true });
  });

  it('has the measured roof heights', () => {
    // Points on trees and neighbours have nothing of the model under them and are left out.
    const top = tops(near), on = lidar.roof.map(([x, y, z]) => [y, top(x, z), x, z] as const).filter((p) => p[1] !== null) as [number, number, number, number][];
    const off = on.map(([y, m]) => Math.abs(m - y)).sort((a, b) => a - b), at = (q: number) => off[Math.floor(off.length * q)];
    const worst = on.filter(([y, m]) => Math.abs(m - y) > 0.3).map(([y, m, x, z]) => `${x},${z}: lidar ${(y - data.ground).toFixed(1)} model ${(m - data.ground).toFixed(1)}`);
    if (at(0.85) >= 0.3 || at(0.5) >= 0.15) console.log(l.name, on.length, off.length, at(0.5), at(0.85), '\n' + worst.join('\n'));
    expect(on.length).toBeGreaterThan(lidar.roof.length * 0.45);
    expect(at(0.5)).toBeLessThan(0.15);
    expect(at(0.85)).toBeLessThan(0.3);
  });
  it('stands on the measured footprint', () => {
    const top = tops(near), wrong = lidar.open.filter(([x, y, z]) => (top(x, z) ?? -99) > y + 0.6);
    if (wrong.length >= lidar.open.length * 0.035) console.log(l.name, wrong.map(([x, , z]) => `${x},${z}`).join(' '));
    expect(wrong.length).toBeLessThan(lidar.open.length * 0.035);
  });
  it('keeps to its triangle budget and has sound numbers', () => {
    const count = (r: LandmarkResult) => [...r.meshes].reduce((s, [k, b]) => (k === 'caster' ? s : s + b.indices.length / 3), 0);
    expect(count(near)).toBeLessThan(40000);
    expect(count(far)).toBeLessThan(1500);
    for (const r of [near, far]) for (const b of r.meshes.values()) {
      expect([b.positions, b.normals, b.uvs].every((a) => a.every(Number.isFinite))).toBe(true);
      if (b.colors.length) expect(b.colors.length).toBe(b.positions.length);
    }
  });
});

it('clears trees that were really towers, and keeps the ones beside the walls', () => {
  const cover = landmarkCover(world.campus.buildings, ground), trees = world.tiles.flatMap((_, i) => treesOf(world, i));
  const gone = trees.filter((t) => cover(t.x, t.z));
  expect(cover(83.2, 34.8)).toBe(true); // the chapel tower, 38 m tall to the lidar
  expect(gone.length).toBeGreaterThan(5);
  expect(gone.length).toBeLessThan(60);
});
it('gives the chapel door a platform and steps to skate on', async () => {
  const l = historic[0], data = world.campus.buildings.find((b) => b.id === l.osmId)!, r = l.build({ data, ground, far: false });
  const physics = await Physics.create({ id: 't', title: '', hint: '', spawn: { pos: new Vector3(), yaw: 0 }, solids: [], rails: r.rails, gaps: [], ground, meshes: r.collision });
  const down = (x: number, z: number) => physics.ray(new Vector3(x, data.ground + 3.2, z), new Vector3(0, -1, 0), 6)!;
  const top = down(83.3, 36.5), step = down(82.98, 38.05);
  expect(top.surface).toBe('concrete');
  expect(top.point.y - data.ground).toBeCloseTo(1.8, 2);
  expect(step.surface).toBe('stairs');
  expect(step.point.y).toBeLessThan(top.point.y - 0.1);
  expect(r.rails.some((q) => q.kind === 'rail') && r.rails.some((q) => q.kind === 'ledge')).toBe(true);
});
it("shows the President's House from Main Street", () => {
  const height = (x: number, z: number) => ground.heightAt(x, z), all = world.tiles.flatMap((_, i) => treesOf(world, i));
  const yard = (t: { x: number; z: number }) => t.x > -158 && t.x < -140 && t.z > -14 && t.z < 0;
  const left = all.flatMap((t) => presidentsYard(t, height) ?? []);
  expect(left.filter(yard).length).toBe(2); // one tree on each side of the front path
  expect(all.length - left.length).toBeLessThan(8);
});

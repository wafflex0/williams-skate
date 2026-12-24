// @ts-expect-error The project has no Node typings; only the tests read files.
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Physics } from '../src/physics';
import { loadWorld, type World } from '../src/world/data';
import { CampusGround } from '../src/world/ground';
import { spring } from '../src/world/landmarks/spring';
import type { LandmarkResult } from '../src/world/landmarks/types';

let world: World, ground: CampusGround;
beforeAll(async () => {
  world = await loadWorld(async (name) => { const b = await readFile(new URL(`../src/world/data/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
  ground = new CampusGround(world);
});
const build = (id: string, far = false) => { const data = world.campus.buildings.find((b) => b.id === id)!; return { data, r: spring.find((l) => l.osmId === id)!.build({ data, ground, far }) }; };
const physicsOf = (r: LandmarkResult) => Physics.create({ id: 't', title: '', hint: '', spawn: { pos: new Vector3(), yaw: 0 }, solids: [], rails: r.rails, gaps: [], ground, meshes: r.collision });
/** Game position of a point given in a building's own axes. */
const place = (x: number, z: number, degrees: number) => (a: number, b: number): [number, number] => { const c = Math.cos((degrees * Math.PI) / 180), s = Math.sin((degrees * Math.PI) / 180); return [x + a * c - b * s, z + a * s + b * c]; };

describe('Spring Street', () => {
  it.each(spring.map((l) => [l.name, l.osmId] as const))('%s keeps to its triangle budget', (_, id) => {
    const count = (r: LandmarkResult) => [...r.meshes].reduce((s, [k, b]) => (k === 'caster' ? s : s + b.indices.length / 3), 0);
    expect(count(build(id).r)).toBeLessThan(15500);
    expect(count(build(id, true).r)).toBeLessThan(700);
  });
  it('lets the skater ride into the arcade, between the piers, but not into the shops', async () => {
    const { data, r } = build('843340559'), at = place(-37.33, 165.89, 17), physics = await physicsOf(r), y = data.ground + 2;
    const hit = (b: number) => { const [x, z] = at(-1.5, b), [u, v] = at(0, b), d = new Vector3(u - x, 0, v - z).normalize(); return physics.ray(new Vector3(x, y, z), d, 8)?.point; };
    const depth = (b: number) => { const p = hit(b), [x, z] = at(-1.5, b); return p ? Math.hypot(p.x - x, p.z - z) - 1.5 : 9; };
    expect(depth(0.7)).toBeLessThan(0.1); // the corner pier
    expect(depth(2.2)).toBeGreaterThan(5); // past it, along the open side
    expect(depth(7)).toBeCloseTo(2.6, 1); // the shop wall at the back of the arcade
  });
  it('gives the side door of 18 steps and a rail', async () => {
    const { r } = build('214110783'), at = place(-25.33, 133.17, 15.4), physics = await physicsOf(r), data = world.campus.buildings.find((b) => b.id === '214110783')!;
    const down = (a: number) => { const [x, z] = at(a, 16); return physics.ray(new Vector3(x, data.ground + 2.5, z), new Vector3(0, -1, 0), 6)!; };
    expect(down(5).point.y - data.ground).toBeCloseTo(0.85, 2);
    expect(down(3).surface).toBe('stairs');
    expect(down(3).point.y).toBeLessThan(down(3.5).point.y);
    expect(r.rails.some((q) => q.kind === 'rail') && r.rails.some((q) => q.kind === 'ledge')).toBe(true);
  });
  it('gives The Log a terrace above the lane, with a wall to grind', async () => {
    const { data, r } = build('214110838'), at = place(-68.77, 309.21, 12.7), physics = await physicsOf(r), [x, z] = at(5.3, 16);
    expect(physics.ray(new Vector3(x, data.ground + 3, z), new Vector3(0, -1, 0), 6)!.point.y - data.ground).toBeCloseTo(0.7, 2);
    expect(r.rails.filter((q) => q.name === 'Terrace wall').length).toBeGreaterThan(0);
  });
});

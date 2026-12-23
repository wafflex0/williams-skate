// @ts-expect-error the game itself has no need of Node's types
import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { flights, fly } from '../src/home/flight';
import { Places } from '../src/home/places';
import { SafeStart } from '../src/home/safe';
import { Physics } from '../src/physics';
import { idleInput, Skater } from '../src/skater';
import { loadCampus, type CampusLevel } from '../src/world/campus';

let level: CampusLevel, physics: Physics, places: Places, safe: SafeStart;
beforeAll(async () => {
  level = await loadCampus(async (name) => new Uint8Array(await readFile(new URL(`../src/world/data/${name}`, import.meta.url))).buffer);
  physics = await Physics.create(level);
  places = new Places(level);
  safe = new SafeStart(places, physics);
}, 120_000);

describe('map picking', () => {
  it('finds the building under a point', () => {
    for (const n of ['Hopkins Hall', 'Thompson Memorial Chapel', 'Chapin Hall', 'Griffin Hall', 'Mission Park']) {
      const b = level.campus.buildings.find((q) => q.name === n)!;
      const [p] = b.parts[0].p.length ? [b.parts[0].o] : [[b.x, b.z]];
      expect(places.buildingAt(p[0], p[1])?.name, n).toBe(n);
    }
    const s = level.spots![0].pos;
    expect(places.buildingAt(s.x, s.z)).toBeNull();
  });
  it('searches by name', () => {
    expect((places.search('hopk')[0] as { name: string }).name).toBe('Hopkins Hall');
    expect(places.search('sawyer').map((r) => r.name).join()).toContain('Sawyer Library');
    expect(places.search('zzz')).toEqual([]);
    expect(places.search('  ')).toEqual([]);
  });
  it('marks spots, stairs, rails, ledges and hills', () => {
    const count = (k: string) => places.features.filter((f) => f.kinds.includes(k as never)).length;
    console.log(Object.fromEntries(['spot', 'stairs', 'rail', 'ledge', 'hill'].map((k) => [k, count(k)])));
    if (level) for (const f of places.features.filter((q) => ['spot', 'hill', 'ledge'].includes(q.kind))) console.log(f.kind, f.name, '|', f.fact, Math.round(f.x), Math.round(f.z));
    expect(count('spot')).toBe(8);
    for (const k of ['stairs', 'rail', 'ledge', 'hill']) expect(count(k), k).toBeGreaterThan(5);
  });
});

describe('camera flights', () => {
  it('see their building all the way', () => {
    const camera = new PerspectiveCamera(), shots = flights(places), blocked: string[] = [];
    expect(shots.length).toBe(5);
    shots.forEach((o, i) => {
      for (let t = 0; t <= 1; t += 0.1) {
        fly(camera, places, o, t, 1.6);
        const to = o.at.clone().sub(camera.position), far = to.length(), hit = physics.ray(camera.position, to.normalize(), far);
        if (hit && Math.hypot(hit.point.x - o.at.x, hit.point.z - o.at.z) > o.radius * 0.62) blocked.push(`${i} at ${t.toFixed(1)}: ${hit.dist.toFixed(0)} of ${far.toFixed(0)} m`);
      }
    });
    expect(blocked).toEqual([]);
  });
});

describe('safe start', () => {
  const check = (x: number, z: number, yaw?: number) => {
    const s = safe.find(x, z, yaw), at = `${x.toFixed(1)}, ${z.toFixed(1)}`;
    expect(s, at).not.toBeNull();
    const { ground } = level, kind = level.campus.kinds[ground.kindAt(s!.x, s!.z)];
    expect(kind, at).not.toBe('water');
    for (const b of level.campus.buildings) if (Math.hypot(b.x - s!.x, b.z - s!.z) < 150) expect(places.buildingAt(s!.x, s!.z), at).toBeNull();
    for (const t of level.posts!) if (Math.abs(t.x - s!.x) < 2 && Math.abs(t.z - s!.z) < 2) expect(Math.hypot(t.x - s!.x, t.z - s!.z), at).toBeGreaterThan(t.radius + 0.5);
    const hit = physics.ray(new Vector3(s!.x, s!.y + 1.5, s!.z), new Vector3(0, -1, 0), 4)!;
    expect(Math.abs(hit.point.y - s!.y), at).toBeLessThan(0.15);
    expect(hit.normal.y, at).toBeGreaterThan(0.95);
    return s!;
  };
  it('never starts in a building, tree, water or on a steep wall', () => {
    let seed = 11, slow = 0, far = 0;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 700; i++) {
      const [tx, tz] = level.campus.tiles[Math.floor(rnd() * level.campus.tiles.length)], t = performance.now();
      const s = check((tx + rnd()) * 256, (tz + rnd()) * 256);
      slow = Math.max(slow, performance.now() - t); far = Math.max(far, s.moved);
    }
    console.log('slowest', slow.toFixed(0), 'ms, farthest', far.toFixed(0), 'm');
  }, 120_000);
  it('works from the middle of every named building, and off the map', () => {
    for (const b of places.named) check(b.x, b.z);
    for (const p of [[-5000, 0], [5000, 5000], [0, -4000]]) check(p[0], p[1]);
  }, 60_000);
  it('lets the skater roll away from each marked place', () => {
    const bad: string[] = [];
    for (const f of places.features) {
      const s = check(f.start.x, f.start.z, f.start.yaw), k = new Skater(physics);
      k.place(new Vector3(s.x, s.y, s.z), s.yaw);
      for (let i = 0; i < 90; i++) k.step(1 / 120, { ...idleInput(), push: true });
      if (k.mode === 'bail' || k.pos.y < s.y - 6) bad.push(`${f.name} ${k.mode}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);
});

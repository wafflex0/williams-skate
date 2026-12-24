// @ts-expect-error the game itself has no need of Node's types
import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Physics } from '../src/physics';
import { idleInput, Skater, type SkateInput } from '../src/skater';
import { loadCampus, type CampusLevel } from '../src/world/campus';
import type { StepData } from '../src/world/data';
import fixture from './campus.fixture.json';

const DISTANCES = fixture.distances as [string, string, number][], SAMPLES = fixture.heights as [number, number, number][];

let level: CampusLevel, physics: Physics;
beforeAll(async () => {
  level = await loadCampus(async (name) => new Uint8Array(await readFile(new URL(`../src/world/data/${name}`, import.meta.url))).buffer);
  physics = await Physics.create(level);
}, 120_000);

const DT = 1 / 120;
const down = new Vector3(0, -1, 0);
const dropRay = (x: number, z: number, from: number) => physics.ray(new Vector3(x, from, z), down, 400);
const named = (n: string) => { const b = level.campus.buildings.find((q) => q.name === n); if (!b) throw new Error(`${n} is missing`); return b; };
function skater(x: number, y: number, z: number, yaw: number, speed: number) {
  const s = new Skater(physics);
  s.place(new Vector3(x, y, z), yaw);
  s.vel.copy(s.forward()).multiplyScalar(speed);
  return s;
}
const along = (s: StepData) => {
  const run = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), d = [(s.b[0] - s.a[0]) / run, (s.b[1] - s.a[1]) / run];
  return { run, at: (t: number): [number, number] => [s.a[0] + d[0] * t, s.a[1] + d[1] * t], yaw: Math.atan2(d[0], d[1]) };
};

describe('campus data', () => {
  it('puts well-known buildings at their real distances', () => {
    // Ellipsoid distances between building centres, straight from OpenStreetMap coordinates.
    expect(DISTANCES.length).toBeGreaterThan(4);
    const lonlat = level.campus.origin.lonlat;
    expect(lonlat[0]).toBeCloseTo(-73.2, 1);
    expect(lonlat[1]).toBeCloseTo(42.71, 1);
    const d = (a: string, b: string) => Math.hypot(named(a).x - named(b).x, named(a).z - named(b).z);
    for (const [a, b, metres] of DISTANCES) expect(Math.abs(d(a, b) - metres), `${a} to ${b}`).toBeLessThan(5); // outlines are each fitted to the lidar
  });
  it('has every campus building, with a height', () => {
    const own = level.campus.buildings.filter((b) => b.campus);
    expect(own.length).toBeGreaterThanOrEqual(140);
    for (const b of level.campus.buildings) {
      expect(b.height, b.name ?? b.id).toBeGreaterThan(1.5);
      expect(b.height).toBeLessThan(60);
      expect(b.parts.length).toBeGreaterThan(0);
    }
    for (const n of ['Thompson Memorial Chapel', 'Hopkins Hall', 'Griffin Hall', 'Chapin Hall', 'Paresky Student Center', 'Mission Park', 'Lawrence Hall (Williams College Museum of Art)', 'Hopkins Observatory']) named(n);
  });
  it('gives every flight and wall a confidence and its evidence', () => {
    for (const s of level.campus.steps) {
      expect(['measured', 'partly']).toContain(s.confidence);
      expect(s.why.length).toBeGreaterThan(20);
      expect((s.hi - s.lo) / s.n).toBeGreaterThan(0.1);
      expect((s.hi - s.lo) / s.n).toBeLessThan(0.2);
    }
    expect(level.rails.some((r) => r.name === 'Handrail' && r.guess)).toBe(true); // the landmark models bring some known ones
  });
});

describe('campus ground', () => {
  it('matches the lidar ground', () => {
    const t = level.campus.terrain;
    expect(t.all.median).toBeLessThan(0.05);
    expect(t.all.p95).toBeLessThan(0.15);
    expect(t.steep.p95).toBeLessThan(0.15);
    // Survey-grade samples of the unsmoothed lidar, spread over the map.
    const off = SAMPLES.map(([x, z, y]) => Math.abs(level.ground.heightAt(x, z) - y)).sort((a, b) => a - b);
    expect(off[Math.floor(off.length / 2)]).toBeLessThan(0.05);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThan(0.15);
  });
  it('has no holes, and what you see is what you hit', () => {
    const { tile, tiles } = level.campus;
    let worst = 0;
    for (const [tx, tz] of tiles) for (let i = 0; i < 60; i++) {
      const x = (tx + (i * 0.618034) % 1) * tile, z = (tz + (i * 0.754878 + 0.1) % 1) * tile, y = level.ground.heightAt(x, z);
      if (!level.contains!(new Vector3(x, y, z))) continue;
      const hit = dropRay(x, z, y + 0.3);
      expect(hit, `${x},${z}`).not.toBeNull();
      worst = Math.max(worst, Math.abs(hit!.point.y - y));
    }
    expect(worst).toBeLessThan(0.32);
  });
  it('meets every flight of steps at the top and the bottom', () => {
    const bad: string[] = [];
    let worst = 0;
    for (const s of level.campus.steps) {
      const { run, at } = along(s);
      for (const [t, y] of [[-0.12, s.lo], [run + 0.12, s.hi]]) {
        const [x, z] = at(t), h = dropRay(x, z, y + 0.6);
        worst = Math.max(worst, h ? Math.abs(h.point.y - y) : 9);
        if (!h || Math.abs(h.point.y - y) > 0.05) bad.push(`${s.id} ${s.near} ${t < 0 ? 'bottom' : 'top'} ${h ? (h.point.y - y).toFixed(2) : 'nothing'}`);
      }
    }
    // A few ends sit against a wall, where one metre of grid cannot show both.
    expect(bad.length, bad.join('; ')).toBeLessThan(level.campus.steps.length * 2 * 0.06); // landmark forecourts cover a few
    expect(worst, bad.join('; ')).toBeLessThan(0.45);
  });
});

describe('starting out', () => {
  it('starts on real pavement, facing a clear and gentle run', () => {
    expect(level.spots!.map((s) => s.name)).toEqual(['Thompson Chapel', 'Berkshire Quad', 'Paresky and Chapin', 'Science Quad', 'Spring Street', 'Hopkins Hall', 'Mission Park hill', 'Sawyer']);
    for (const s of level.spots!) {
      expect(['asphalt', 'concrete', 'brick'], s.name).toContain(level.ground.surfaceAt(s.pos.x, s.pos.z));
      const k = skater(s.pos.x, s.pos.y, s.pos.z, s.yaw, 3);
      const bails: string[] = [];
      for (let t = 0; t < 4; t += DT) { k.step(DT, { ...idleInput(), push: t < 1.5 }); for (const e of k.events.splice(0)) if (e.type === 'bail') bails.push(e.reason); }
      expect(bails, s.name).toEqual([]);
      expect(k.pos.distanceTo(s.pos), s.name).toBeGreaterThan(9);
    }
  });
});

describe('planting', () => {
  it('is marked as invented, ranked, and leaves pavement and steps clear', () => {
    const d = level.planting!;
    expect(d.artistic).toBe(true);
    const all = Object.values(d.tiles).flatMap((t) => t.areas);
    expect(new Set(all.map((a) => a.class))).toEqual(new Set(['verge', 'foundation', 'bed', 'hedge']));
    let onPaving = 0;
    for (const a of all) {
      expect([1, 2, 3]).toContain(a.rank);
      const x = a.p.reduce((s, p) => s + p[0], 0) / a.p.length, z = a.p.reduce((s, p) => s + p[1], 0) / a.p.length;
      if (a.class === 'hedge' && level.ground.surfaceAt(x, z) !== 'grass') onPaving++;
    }
    expect(onPaving).toBeLessThan(5);
    for (const t of level.extraTrees) expect(level.ground.surfaceAt(t.x, t.z)).toBe('grass');
  });
});

/** Follows a mapped way with simple steering. */
function ride(line: [number, number][], seconds: number, push: boolean) {
  const [a, b] = line;
  const s = skater(a[0], level.ground.heightAt(...a), a[1], Math.atan2(a[0] - b[0], a[1] - b[1]), 3);
  let i = 1, far = 0;
  const bails: string[] = [], from = s.pos.clone();
  for (let t = 0; t < seconds && i < line.length; t += DT) {
    while (i < line.length && Math.hypot(line[i][0] - s.pos.x, line[i][1] - s.pos.z) < 2.5) i++;
    if (i >= line.length) break;
    const want = Math.atan2(s.pos.x - line[i][0], s.pos.z - line[i][1]);
    const off = Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw));
    const input: SkateInput = { ...idleInput(), steer: Math.max(-1, Math.min(1, off * 3)), push: push && s.speed < 4, brake: s.speed > 6 };
    s.step(DT, input);
    for (const e of s.events.splice(0)) if (e.type === 'bail') bails.push(`${e.reason} at ${s.pos.x.toFixed(0)},${s.pos.z.toFixed(0)}`);
    if (bails.length) break;
    far = Math.max(far, s.pos.y < level.ground.heightAt(s.pos.x, s.pos.z) - 0.4 ? 99 : 0);
  }
  return { bails, done: i / line.length, length: from.distanceTo(s.pos), fell: far > 0 };
}

describe('riding the campus', () => {
  it('rolls long real streets without a bail or a fall', () => {
    const streets = level.campus.ways.filter((w) => ['primary', 'secondary', 'tertiary', 'residential'].includes(w.c) && w.p.every((p) => level.contains!(new Vector3(p[0], level.ground.heightAt(...p), p[1]))));
    const length = (p: [number, number][]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    const long = streets.filter((w) => length(w.p) > 120).sort((a, b) => length(b.p) - length(a.p)).slice(0, 8);
    expect(long.length).toBeGreaterThan(4);
    for (const w of long) {
      const r = ride(w.p, 90, true);
      expect(r, w.n ?? w.id).toMatchObject({ bails: [], fell: false });
      expect(r.done, w.n ?? w.id).toBeGreaterThan(0.5);
    }
  }, 60_000);
  it('rides down stairs: roll them and you bail, ollie them and you land', () => {
    const tried = level.campus.steps.filter((s) => s.confidence === 'measured' && s.n >= 4 && s.n <= 7);
    let bailed = 0, cleared = 0;
    for (const s of tried) {
      const { run, at, yaw } = along(s);
      const go = (pop: boolean, easy = false) => {
        const [x, z] = at(run + 1.6), k = skater(x, s.hi + 0.02, z, yaw, pop ? 6 : 2.5), seen: string[] = [];
        k.easy = easy;
        for (let t = 0; t < 2.4; t += DT) {
          k.step(DT, { ...idleInput(), pop: pop && t < 0.2 });
          for (const e of k.events.splice(0)) seen.push(e.type === 'bail' ? `bail ${e.reason}` : e.type === 'trick' ? e.name : e.type);
          expect(k.pos.y).toBeGreaterThan(s.lo - 3);
        }
        return seen;
      };
      if (go(false).some((e) => e.startsWith('bail'))) bailed++;
      if (go(true).some((e) => e.endsWith('Stair'))) cleared++;
      expect([...go(false, true), ...go(true, true)].filter((e) => e.startsWith('bail') && !/wall/.test(e)), 'easy landings').toEqual([]);
    }
    expect(tried.length).toBeGreaterThan(5);
    expect(bailed).toBeGreaterThan(tried.length / 2);
    expect(cleared).toBeGreaterThan(2);
  }, 60_000);
});

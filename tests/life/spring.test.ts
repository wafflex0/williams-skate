import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Physics } from '../../src/physics';
import { idleInput, Skater } from '../../src/skater';
import { Blocks, walkGraph } from '../../src/life/paths';
import { counted, stalls } from '../../src/life/parking';
import { Line, spot } from '../../src/life/network';
import { Random } from '../../src/life/random';
import { roadGraph, type RoadGraph } from '../../src/life/roads';
import { SHAPES, Traffic } from '../../src/life/traffic';
import { probes } from '../../src/life/probe';
import { View } from '../../src/life/view';
import type { CampusLevel } from '../../src/world/campus';
import { fromMiddle } from '../../src/world/street';
import spring from '../../src/world/street/spring.json';
import { campus } from './campus';

let level: CampusLevel, physics: Physics, roads: RoadGraph, traffic: Traffic;
beforeAll(async () => {
  level = await campus();
  physics = await Physics.create(level);
  const blocks = new Blocks(level.campus, level.ground), { heightAt, walled } = probes(level.ground, physics);
  const walks = walkGraph(level.campus, level.ground, level.posts!, blocks, heightAt, walled);
  roads = roadGraph(level.campus, level.ground, walks);
  traffic = new Traffic(roads, level.ground, stalls(level.campus, level.ground, blocks, walks), new Random(4));
}, 180000);

describe('Spring Street', { timeout: 120000 }, () => {
  it('has both kerbs lined with cars that stand on the road, clear of walls, posts and each other', () => {
    const near = counted.filter((c) => fromMiddle(c.x, c.z) < 6);
    expect(near.length).toBeGreaterThan(50);
    const bad: string[] = [];
    for (const c of near) {
      const { length, width } = SHAPES[c.shape!], s = Math.sin(c.yaw), k = Math.cos(c.yaw), where = `${c.x}, ${c.z}`;
      for (const f of [-1, 0, 1]) for (const r of [-1, 1]) { const x = c.x + (s * f * length + k * r * width) / 2, z = c.z + (k * f * length - s * r * width) / 2; if ((level.ground.kerbs!.near(x, z)?.d ?? -1) > 0.02) bad.push(`on the kerb ${where}`); }
      if (near.some((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < (length + SHAPES[o.shape!].length) / 2 + 0.1)) bad.push(`touching ${where}`);
      if (level.posts!.some((q) => Math.abs((q.x - c.x) * s + (q.z - c.z) * k) < length / 2 && Math.abs((q.x - c.x) * k - (q.z - c.z) * s) < width / 2)) bad.push(`post ${where}`);
      const l = roads.lanes.filter((q) => !q.turn), at = spot();
      const gap = Math.min(...l.map((q) => { q.line.nearest(c.x, c.z, at); return Math.hypot(at.x - c.x, at.z - c.z); }));
      if (gap < width / 2 + 1.35) bad.push(`in the lane ${where} ${gap.toFixed(2)}`);
    }
    expect(bad, bad.join('; ')).toEqual([]);
  });
  it('keeps its traffic moving for five minutes', () => {
    const g = { pos: { x: -60, y: level.ground.heightAt(-60, 150), z: 150 }, vel: { x: 0, y: 0, z: 0 }, mode: 'ground', bail() {}, blocked() {} }, v = new View(null);
    let through = 0, stuck = 0, hit = 0;
    const was = new Map<object, number>();
    for (let i = 0; i < 60 * 300; i++) {
      traffic.update(1 / 60, g, [], v);
      if (i % 30) continue;
      for (const c of traffic.cars) {
        if (!c.alive || fromMiddle(c.x, c.z) > 4) { was.delete(c); continue; }
        if (!was.has(c)) through++;
        was.set(c, c.z);
        stuck = Math.max(stuck, c.wait);
        for (const p of traffic.parked) if (Math.abs(p.x - c.x) < 6 && Math.abs(p.z - c.z) < 6) for (const e of [-0.5, 0, 0.5]) {
          const x = c.x + Math.sin(c.yaw) * e * 4, z = c.z + Math.cos(c.yaw) * e * 4, dx = x - p.x, dz = z - p.z, s = Math.sin(p.yaw), k = Math.cos(p.yaw);
          if (Math.abs(dx * s + dz * k) < SHAPES[p.shape].length / 2 && Math.abs(dx * k - dz * s) < SHAPES[p.shape].width / 2 + 0.85) hit++;
        }
      }
    }
    expect(through).toBeGreaterThan(4);
    expect(stuck).toBeLessThan(60);
    expect(hit).toBe(0);
  });
  /** Follows a line at a steady push; returns the slowest speed after the start. */
  const follow = (line: Line, side: number, from: number, to: number) => {
    const s = new Skater(physics), a = spot(), ahead = spot(), bails: string[] = [];
    line.sample(from, a);
    const x = a.x - a.dz * side, z = a.z + a.dx * side;
    s.place(new Vector3(x, physics.ray(new Vector3(x, level.ground.heightAt(x, z) + 1, z), new Vector3(0, -1, 0), 3)!.point.y, z), Math.atan2(-a.dx, -a.dz));
    s.vel.copy(s.forward()).multiplyScalar(4);
    let least = 9, where = '', d = from;
    for (let t = 0; t < 120 && d < to; t += 1 / 120) {
      d = line.nearest(s.pos.x, s.pos.z, a);
      line.sample(Math.min(line.length, d + 1.6), ahead);
      const yaw = Math.atan2(-(ahead.x - ahead.dz * side - s.pos.x), -(ahead.z + ahead.dx * side - s.pos.z)), off = Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw));
      s.step(1 / 120, { ...idleInput(), push: true, steer: Math.max(-1, Math.min(1, off * 3)) });
      for (const e of s.events.splice(0)) if (e.type === 'bail') bails.push(`${e.reason} at ${s.pos.x.toFixed(0)}, ${s.pos.z.toFixed(0)}`);
      const v = Math.hypot(s.vel.x, s.vel.z);
      if (v < least) { least = v; where = `${s.pos.x.toFixed(1)}, ${s.pos.z.toFixed(1)}`; }
    }
    return { least, where, bails, done: d >= to };
  };
  it('can be skated from end to end in the middle and on both sidewalks without a snag', () => {
    const bad: string[] = [];
    const note = (what: string, r: ReturnType<typeof follow>) => { if (r.least < 2.5 || r.bails.length || !r.done) bad.push(`${what}: ${r.least.toFixed(1)} at ${r.where} ${r.bails} ${r.done}`); };
    note('middle', follow(Line.of(spring.axis as [number, number][]), 0, 18, 340));
    // the mapped walks along both sides, the way people take them
    for (const [id, from, to] of [['566106790', 72, 344], ['565544738', 80, 342]] as const) {
      const p = level.campus.ways.find((w) => w.id === id)!.p.filter((q) => q[1] > from && q[1] < to && fromMiddle(q[0], q[1]) < 12);
      const l = Line.of(p[0][1] < p[p.length - 1][1] ? p : p.reverse());
      note(id, follow(l, 0, 6, l.length - 4));
    }
    expect(bad, bad.join('; ')).toEqual([]);
  });
  it('starts him at the top of the street, looking down it', () => {
    const s = level.spots!.find((q) => q.name === 'Spring Street')!;
    expect(Math.hypot(s.pos.x + 23.4, s.pos.z - 75.4)).toBeLessThan(0.1);
    expect(-Math.cos(s.yaw)).toBeGreaterThan(0.9);
  });
});

// @ts-expect-error the project has no Node types; only tests read files
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Physics } from '../src/physics';
import { idleInput, Skater, type SkateInput } from '../src/skater';
import { loadCampus, type CampusLevel } from '../src/world/campus';
import spring from '../src/world/street/spring.json';

const read = async (name: string) => { const b = readFileSync(`src/world/data/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const DT = 1 / 120;
let level: CampusLevel, physics: Physics;
beforeAll(async () => { level = await loadCampus(read); physics = await Physics.create(level); straight = clearPlaces(); }, 180000);

/** Point `s` metres along a kerb, `d` metres onto the sidewalk (negative: on the road), and the direction there. */
function at(k: number, s: number, d: number) {
  const p = spring.kerbs[k].p as [number, number][];
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dz);
    if (s > l && i < p.length - 1) { s -= l; continue; }
    return { x: p[i - 1][0] + (dx * s) / l - (dz / l) * d, z: p[i - 1][1] + (dz * s) / l + (dx / l) * d, dx: dx / l, dz: dz / l };
  }
  throw new Error('no such kerb');
}
const floor = (x: number, z: number) => physics.ray(new Vector3(x, level.ground.heightAt(x, z) + 1, z), new Vector3(0, -1, 0), 3)!.point.y;
function rider(x: number, z: number, dx: number, dz: number, speed: number, easy = true) {
  const s = new Skater(physics);
  s.easy = easy;
  s.place(new Vector3(x, floor(x, z), z), Math.atan2(-dx, -dz));
  s.vel.copy(s.forward()).multiplyScalar(speed);
  return s;
}
/** Rides on until the time is up or `each` says it is enough. */
const go = (s: Skater, seconds: number, input: Partial<SkateInput> = {}, each?: () => boolean | void) => {
  for (let t = 0; t < seconds; t += DT) { s.step(DT, { ...idleInput(), ...input }); if (each?.()) return; }
};
/** Straight stretches of full height with nothing else in the way, as kerb and metres along it. */
let straight: [number, number][];
function clearPlaces() {
  const out: [number, number][] = [];
  spring.kerbs.forEach((_, k) => { for (let s = 8, last = -99; s < length(k) - 8; s += 1.5) {
    const m = at(k, s, 0);
    if (s - last < 10 || level.posts!.some((q) => Math.hypot(q.x - m.x, q.z - m.z) < 5.6 && Math.abs(level.ground.kerbs!.near(q.x, q.z)?.d ?? 9) < 2.5)) continue;
    let ok = [-5, -2, 0, 2, 5].every((e) => [0.4, 1.2].every((d) => { const p = at(k, s + e, d); return level.ground.surfaceAt(p.x, p.z) === 'concrete'; })); // grass brakes him
    for (let e = -5; e <= 5 && ok; e += 0.7) {
      const p = at(k, s + e, 0), side = { x: -m.dz, z: m.dx }, q = level.ground.kerbs!.near(p.x + side.x, p.z + side.z)!;
      if (Math.abs((p.x - m.x) * side.x + (p.z - m.z) * side.z) > 0.12 || Math.abs(q.high - 0.13) > 0.001 || q.k < 1) ok = false;
      for (const h of [0.2, 0.6, 1.1]) if (physics.ray(new Vector3(p.x + side.x * 0.1, level.ground.heightAt(p.x + side.x * 0.1, p.z + side.z * 0.1) + h, p.z + side.z * 0.1), new Vector3(side.x, 0, side.z), 1.5)) ok = false;
    }
    if (ok) { out.push([k, s]); last = s; }
  } });
  return out;
}

describe('the granite kerb of Spring Street', { timeout: 120000 }, () => {
  it('stands 13 cm above the road, meets the sidewalk flush, and sinks at crosswalks and ends', () => {
    expect(straight.length).toBeGreaterThan(5);
    for (const [k, s] of straight) {
      const a = at(k, s, -0.05), b = at(k, s, 0.05), c = at(k, s, 0.4), e = at(k, s, -0.5);
      expect(floor(b.x, b.z) - floor(a.x, a.z), `kerb ${k} at ${s}`).toBeCloseTo(0.13, 1);
      expect(Math.abs(floor(c.x, c.z) - floor(b.x, b.z))).toBeLessThan(0.035);
      expect(Math.abs(floor(e.x, e.z) - floor(a.x, a.z))).toBeLessThan(0.05);
    }
    spring.kerbs.forEach((line, k) => { for (const [from, to] of line.drops) { const m = (from + to) / 2, a = at(k, m, -0.05), b = at(k, m, 0.05); expect(floor(b.x, b.z) - floor(a.x, a.z)).toBeLessThan(0.03); } });
  });
  it('is solid ground everywhere behind the line: what you see, what you roll on and what the map says agree', () => {
    let worst = 0, where = '';
    spring.kerbs.forEach((line, k) => { for (let s = 1; s < 120; s += 1.7) for (const d of [0.03, 0.3, 0.8, 1.4, 2, 2.6, 3.2]) {
      if (s > length(k) - 1) break;
      const p = at(k, s, d), q = level.ground.kerbs!.near(p.x, p.z);
      if (!q || q.d < 0.02 || level.campus.steps.some((f) => Math.hypot(f.a[0] - p.x, f.a[1] - p.z) < 6)) continue;
      const hit = physics.ray(new Vector3(p.x, level.ground.heightAt(p.x, p.z) + 0.5, p.z), new Vector3(0, -1, 0), 3)!;
      if (!hit.kerb && (hit.surface !== level.ground.surfaceAt(p.x, p.z) || [...spring.planters, ...spring.benches, ...spring.boxes].some((o) => Math.hypot(o[0] - p.x, o[1] - p.z) < 1.6))) continue; // a doorstep, a planter, a bench
      if (!hit.kerb && hit.point.y > level.ground.heightAt(p.x, p.z) && hit.point.y > level.ground.gridAt(p.x, p.z) + 0.01) continue; // steps and sills of the houses, not the grid
      const off = Math.abs(hit.point.y - level.ground.heightAt(p.x, p.z));
      if (off > worst) { worst = off; where = `${line.name} ${s} ${d}`; }
    } });
    expect(worst, where).toBeLessThan(0.035);
  });
  it('never catches him when he rolls beside it, on either side', () => {
    const bad: string[] = [];
    for (const easy of [true, false]) for (const [k, s] of straight) for (const d of [0.1, 0.2, 0.3, 0.5, -0.1, -0.2, -0.3, -0.5]) for (const way of [1, -1]) for (const v of [2, 6]) {
      const p = at(k, s - way * 5, d), r = rider(p.x, p.z, p.dx * way, p.dz * way, v, easy);
      let least = v;
      go(r, 1.2, {}, () => { least = Math.min(least, Math.hypot(r.vel.x, r.vel.z)); });
      if (least < v - 1.3 || r.mode === 'bail') bad.push(`${easy} kerb ${k} ${d} m way ${way} at ${v}: ${least.toFixed(1)} ${r.mode}`);
    }
    expect(bad, bad.join('; ')).toEqual([]);
  });
  it('lets him roll down it at any angle and speed', () => {
    const bad: string[] = [];
    for (const easy of [true, false]) for (const [k, s] of straight) for (const angle of [10, 30, 60, 90, 120, 160]) for (const v of [1, 3, 7, 12]) {
      const a = (angle * Math.PI) / 180, p = at(k, s, 0.7), dx = p.dx * Math.cos(a) + p.dz * Math.sin(a), dz = p.dz * Math.cos(a) - p.dx * Math.sin(a); // towards the road
      const r = rider(p.x, p.z, dx, dz, v, easy);
      let least = v;
      go(r, Math.min(3, 1.6 / (v * Math.sin(a)) + 0.3), { push: v < 5 }, () => { least = Math.min(least, Math.hypot(r.vel.x, r.vel.z)); return r.mode === 'ground' && (level.ground.kerbs!.near(r.pos.x, r.pos.z)?.d ?? -9) < -0.3; });
      const q = level.ground.kerbs!.near(r.pos.x, r.pos.z);
      if (r.mode === 'bail' || least < Math.min(v * 0.5, v - 1.3) - 0.3 || Math.abs(r.pos.y - floor(r.pos.x, r.pos.z)) > 0.25 && r.mode === 'ground') bad.push(`${easy} kerb ${k} ${angle} at ${v}: ${least.toFixed(1)} ${r.mode} ${q?.d.toFixed(2)}`);
    }
    expect(bad, bad.join('; ')).toEqual([]);
  });
  it('easy riding hops up it at any angle and speed; at a flat angle he runs along it', () => {
    const bad: string[] = [];
    for (const [k, s] of straight) for (const angle of [3, 20, 45, 90, 135]) for (const v of [1.5, 3, 7, 12]) {
      const a = (angle * Math.PI) / 180, p = at(k, s, -1), dx = p.dx * Math.cos(a) - p.dz * Math.sin(a), dz = p.dz * Math.cos(a) + p.dx * Math.sin(a);
      const r = rider(p.x, p.z, dx, dz, v);
      let least = v, d = -1;
      // until he stands on the sidewalk: what lies beyond is not the kerb's business
      go(r, angle < 5 ? 1.5 : 3, { push: v < 5 }, () => { if ((d > 0.5 && (r.mode === 'ground' || d > 1)) || r.mode === 'bail') return true; d = level.ground.kerbs!.near(r.pos.x, r.pos.z)?.d ?? 9; least = Math.min(least, Math.hypot(r.vel.x, r.vel.z)); });
      if (r.mode === 'bail' || least < v * 0.6 || (angle > 5 && d < 0.1)) bad.push(`kerb ${k} ${angle} at ${v}: ${least.toFixed(1)} ${r.mode} ${d.toFixed(2)}`);
    }
    expect(bad, bad.join('; ')).toEqual([]);
  });
  it('stops him with easy riding off, unless he ollies', () => {
    const p = at(...straight[0], -3), n = { dx: -p.dz, dz: p.dx };
    const roll = rider(p.x, p.z, n.dx, n.dz, 3, false);
    go(roll, 2.5);
    expect(level.ground.kerbs!.near(roll.pos.x, roll.pos.z)!.d).toBeLessThan(0);
    const jump = rider(p.x, p.z, n.dx, n.dz, 5, false);
    go(jump, 0.4, { pop: true });
    go(jump, 0.75, {}, () => (level.ground.kerbs!.near(jump.pos.x, jump.pos.z)?.d ?? 9) > 0.4 && jump.mode === 'ground');
    expect(jump.mode).not.toBe('bail');
    const q = level.ground.kerbs!.near(jump.pos.x, jump.pos.z);
    expect(!q || q.d > 0.2).toBe(true);
  });
  it('can be ground along its edge, over more than one piece', () => {
    const p = at(straight[0][0], straight[0][1] - 6, -0.35), r = rider(p.x, p.z, p.dx + p.dz * -0.03, p.dz + p.dx * 0.03, 6);
    go(r, 0.4, { pop: true });
    let ground = 0, x = NaN, z = 0;
    go(r, 1.5, { grind: true }, () => { if (r.mode === 'grind') { if (Number.isNaN(x)) { x = r.pos.x; z = r.pos.z; } ground = Math.hypot(r.pos.x - x, r.pos.z - z); } });
    expect(ground, `${straight[0]}`).toBeGreaterThan(5);
    expect(r.mode, r.events.map((e) => JSON.stringify(e)).join()).not.toBe('bail');
  });
});
function length(k: number) { const p = spring.kerbs[k].p; let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; }

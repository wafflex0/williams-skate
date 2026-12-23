// @ts-expect-error the project has no Node types; only tests read files
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ChaseCamera } from '../src/camera';
import { Physics } from '../src/physics';
import { idleInput, Skater, type SkateInput } from '../src/skater';
import { inside } from '../src/world/buildings';
import { loadCampus, type CampusLevel } from '../src/world/campus';

const read = async (name: string) => { const b = readFileSync(`src/world/data/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const DT = 1 / 120;
let level: CampusLevel, physics: Physics;
beforeAll(async () => { level = await loadCampus(read); physics = await Physics.create(level); }, 90000);

function ride(x: number, z: number, yaw: number, seconds: number, input: (t: number) => Partial<SkateInput>, speed = 3) {
  const s = new Skater(physics), chase = new ChaseCamera(physics), bails: string[] = [];
  s.place(new Vector3(x, level.ground.heightAt(x, z), z), yaw);
  s.vel.copy(s.forward()).multiplyScalar(speed);
  chase.snap(s);
  let sunk = 0, low = 9, buried = 0, up = 0;
  for (let t = 0; t < seconds; t += DT) {
    s.step(DT, { ...idleInput(), ...input(t) });
    for (const e of s.events.splice(0)) if (e.type === 'bail') bails.push(e.reason);
    chase.update(s, s.pos, DT);
    if (s.mode === 'ground') { sunk = Math.max(sunk, level.ground.heightAt(s.pos.x, s.pos.z) - s.pos.y); if (bails.length && !up) up = t; }
    const c = chase.camera.position;
    low = Math.min(low, c.y - level.ground.heightAt(c.x, c.z));
    if (near(c).some((b) => b.parts.some((q) => inside(q.p, c.x, c.z)) && c.y < b.ground + b.mainHeight * 0.6)) buried++;
  }
  return { s, bails, sunk, low, buried, up };
}
const near = (p: Vector3) => level.campus.buildings.filter((b) => Math.hypot(b.x - p.x, b.z - p.z) < 20 + Math.sqrt(b.area));

// These rides take several seconds each when the machine is busy; the default limit of five made them fail then.
describe('riding the campus', { timeout: 120000 }, () => {
  it('rolls along real paths and hills without sinking, and the camera stays above ground and outside buildings', () => {
    const bad: string[] = [];
    let rides = 0, far = 0;
    for (const w of level.campus.ways) for (let i = 1; i < w.p.length; i += 3) {
      const [a, b] = [w.p[i - 1], w.p[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 20 || Math.hypot(a[0] + 80, a[1]) > 520 || level.ground.isGreen(a[0], a[1]) || rides >= 60) continue;
      const r = ride(a[0], a[1], Math.atan2(a[0] - b[0], a[1] - b[1]), 5, () => ({ push: true }));
      rides++;
      far += r.s.pos.distanceTo(new Vector3(a[0], r.s.pos.y, a[1]));
      if (r.sunk > 0.12 || r.low < 0.15 || r.buried > 30 || !Number.isFinite(r.s.pos.y)) bad.push(`${w.n ?? w.c} ${a.map(Math.round)} sunk ${r.sunk.toFixed(2)} camera ${r.low.toFixed(2)} inside ${r.buried} ${r.bails}`);
    }
    expect(rides).toBeGreaterThan(30);
    expect(far / rides).toBeGreaterThan(12);
    expect(bad.length, bad.join('; ')).toBeLessThan(4);
  });
  it('falls against a wall and gets up again, on a slope too', () => {
    const b = level.campus.buildings.find((q) => q.name === 'Williams Hall')!;
    for (const [dx, dz, yaw] of [[-30, 0, -Math.PI / 2], [30, 0, Math.PI / 2], [0, 30, 0]]) {
      const r = ride(b.x + dx, b.z + dz, yaw, 14, () => ({ push: false }), 9);
      if (r.bails.length) expect(r.up).toBeLessThan(9);
      expect(r.s.mode === 'bail').toBe(false);
      expect(r.sunk).toBeLessThan(0.15);
    }
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Level } from '../src/level';
import { park } from '../src/park';
import { Physics } from '../src/physics';
import { idleInput, Skater, type SkateInput } from '../src/skater';

const DT = 1 / 120, MPH = 0.44704, WALK = 3 * MPH;
const slopes = new Map<Physics, number>();
/** A 600 m plane that falls away toward -z, the way he rolls. */
async function plane(slope: number) {
  const n = 7, cell = 100, x0 = -300, z0 = -300;
  const heights = new Float32Array(n * n).map((_, i) => (z0 + Math.floor(i / n) * cell) * slope);
  const ground = { x0, z0, cell, cols: n, rows: n, heights, surfaceAt: (x: number) => (x > 50 ? 'grass' : 'asphalt') };
  const p = await Physics.create({ ...park, solids: [], rails: [], gaps: [], meshes: [], posts: [], contains: undefined, ground } as unknown as Level);
  slopes.set(p, slope);
  return p;
}
let flat: Physics, down: Physics, steep: Physics, up: Physics;
beforeAll(async () => { flat = await plane(0); down = await plane(0.03); steep = await plane(0.12); up = await plane(-0.05); });

function start(p: Physics, mph: number, x = 0) {
  const s = new Skater(p), z = 250, k = slopes.get(p)!;
  s.place(new Vector3(x, k * z, z), 0);
  const n = new Vector3(0, 1, -k).normalize();
  s.vel.copy(s.forward(n)).multiplyScalar(mph * MPH);
  return s;
}
/** Seconds and metres until he is slower than `below`. */
function until(s: Skater, below: number, input: Partial<SkateInput> = {}, max = 30) {
  const from = s.pos.clone();
  let t = 0;
  while (s.speed > below && t < max) { s.step(DT, { ...idleInput(), ...input }); t += DT; }
  return { t, m: s.pos.distanceTo(from) };
}
const ride = (s: Skater, seconds: number, input: Partial<SkateInput> = {}) => { for (let t = 0; t < seconds; t += DT) s.step(DT, { ...idleInput(), ...input }); return s; };

describe('stopping', () => {
  it('brakes from 12 mph in about a second, from 28 mph in about two', () => {
    const slow = until(start(flat, 12), 0.01, { brake: true }), fast = until(start(flat, 28), 0.01, { brake: true });
    expect(slow.t).toBeGreaterThan(0.8); expect(slow.t).toBeLessThan(1.15); expect(slow.m).toBeLessThan(3.2);
    expect(fast.t).toBeGreaterThan(1.6); expect(fast.t).toBeLessThan(2.2); expect(fast.m).toBeLessThan(13.5);
  });
  it('never rolls back or away once stopped, on a hill either way, until he sets off', () => {
    for (const p of [flat, down, steep, up]) {
      const s = start(p, 12);
      until(s, 0.01, { brake: true });
      const at = s.pos.clone();
      ride(s, 1, { brake: true }); ride(s, 3);
      expect(s.pos.distanceTo(at)).toBeLessThan(0.02);
      ride(s, 2, { push: true });
      expect(s.pos.distanceTo(at)).toBeGreaterThan(1);
    }
  });
  it('slows to a walk in 4 to 5 seconds when he does nothing', () => {
    const c = until(start(flat, 12), WALK);
    expect(c.t).toBeGreaterThan(4); expect(c.t).toBeLessThan(5);
    expect(until(start(flat, 12, 60), WALK).t).toBeLessThan(c.t * 0.6); // grass
  });
  it('still rolls and speeds up downhill, and holds a push speed', () => {
    expect(ride(start(down, 8), 6).speed / MPH).toBeGreaterThan(9);
    expect(ride(start(steep, 8), 6).speed / MPH).toBeGreaterThan(18);
    expect(ride(start(flat, 12), 8, { push: true }).speed / MPH).toBeGreaterThan(11);
  });
  it('carries a boost and keeps a line going after a landing', () => {
    expect(ride(start(flat, 28), 4).speed / MPH).toBeGreaterThan(17);
    const s = start(flat, 12);
    ride(s, 0.4, { pop: true }); while (s.landings === 0 && s.pos.y > -5) ride(s, DT);
    expect(ride(s, 1).speed / MPH).toBeGreaterThan(10.8);
  });
});

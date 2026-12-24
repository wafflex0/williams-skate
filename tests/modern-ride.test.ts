// @ts-expect-error: the project has no Node type definitions
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Physics } from '../src/physics';
import { idleInput, Skater } from '../src/skater';
import { loadCampus, type CampusLevel } from '../src/world/campus';

let level: CampusLevel, physics: Physics;
beforeAll(async () => {
  level = await loadCampus(async (n) => new Uint8Array(await readFile(new URL(`../src/world/data/${n}`, import.meta.url))).buffer);
  physics = await Physics.create(level);
}, 120000);
const floor = (x: number, z: number, from = 1.5) => physics.ray(new Vector3(x, level.ground.heightAt(x, z) + from, z), new Vector3(0, -1, 0), 10);

/** Rolls from a towards b, with an ollie after `pop` seconds if given, and returns the skater. */
function roll(a: [number, number], b: [number, number], seconds: number, speed = 4, pop = Infinity) {
  const s = new Skater(physics), y = floor(...a)!.point.y;
  s.place(new Vector3(a[0], y, a[1]), Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])));
  s.vel.copy(s.forward()).multiplyScalar(speed);
  s.easy = false;
  let low = Infinity;
  for (let t = 0; t < seconds; t += 1 / 120) { s.step(1 / 120, { ...idleInput(), pop: t > pop - 0.35 && t < pop }); low = Math.min(low, s.pos.y - level.ground.heightAt(s.pos.x, s.pos.z)); }
  return { s, low, start: y };
}

describe('skating around the modern landmarks', () => {
  it('can ride the covered porches: they are open, level and paved', () => {
    for (const [x, z] of [[-100.5, -112], [-307, -69], [33, 340]] as [number, number][]) {
      const hit = floor(x, z);
      expect(hit, `${x}, ${z}`).not.toBeNull();
      expect(hit!.surface).toBe('concrete');
      expect(hit!.point.y - level.ground.heightAt(x, z)).toBeGreaterThanOrEqual(-0.01);
      expect(hit!.normal.y).toBeGreaterThan(0.97);
    }
  });
  it('has stairs that must be jumped: rolling onto them fails, an ollie clears them', () => {
    const rolled = roll([-103, -104], [-93, -101.5], 2.5);
    expect(rolled.s.mode).toBe('bail');
    const jumped = roll([-104, -104.3], [-93, -101.5], 2.5, 7, 0.45);
    expect(jumped.s.mode).toBe('ground');
    expect(jumped.s.pos.x).toBeGreaterThan(-97);
    expect(jumped.s.pos.y).toBeLessThan(jumped.start - 0.4);
    expect(jumped.low).toBeGreaterThan(-0.05);
  });
  it('stops at walls instead of passing through', () => {
    // Straight at the glass front of Paresky, the brick of Hollander and the arch of the rink.
    for (const [a, b] of [[[-100, -110], [-112, -113]], [[10, -132], [6, -150]], [[66, 300], [40, 292]]] as [[number, number], [number, number]][]) {
      const { s } = roll(a, b, 5), gone = Math.hypot(s.pos.x - a[0], s.pos.z - a[1]);
      expect(gone, `from ${a}`).toBeLessThan(Math.hypot(b[0] - a[0], b[1] - a[1]) - 1);
    }
  });
  it('has plenty of new handrails and ledges, none too short to grind', () => {
    const own = level.rails.filter((r) => r.unseen && r.name !== 'Curb');
    expect(own.length).toBeGreaterThan(60);
    for (const r of own) expect(r.a.distanceTo(r.b), r.name).toBeGreaterThan(0.5);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { ChaseCamera, lens } from '../src/camera';
import { LookPad } from '../src/input';
import { park, type Solid } from '../src/park';
import { Physics } from '../src/physics';
import { Skater, idleInput } from '../src/skater';

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Solid => ({ profile: [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], x0, x1, surface: 'asphalt' });
let physics: Physics, town: Physics;
beforeAll(async () => {
  physics = await Physics.create();
  // tall houses: a wall, an inner corner, an alley 3 m wide, a bank, and a roof 3 m up
  town = await Physics.create({ ...park, rails: [], solids: [box(-60, 60, -1, 0, -60, 60), box(-20, 0, 0, 12, 2, 10), box(0, 8, 0, 12, -10, 10), box(11, 30, 0, 12, -10, 10),
    box(-40, -30, 3, 3.4, 0, 12), { profile: [[20, 0], [35, 4], [60, 4], [60, 0]], x0: -30, x1: 30, surface: 'asphalt' }] });
});

function set(x = -20, z = 10, speed = 0, yaw = 0, y = 0, physics_ = physics) {
  const s = new Skater(physics_), c = new ChaseCamera(physics_);
  s.place(new Vector3(x, y, z), yaw);
  s.vel.copy(s.forward()).multiplyScalar(speed);
  c.camera.aspect = 16 / 9;
  c.snap(s);
  return { s, c };
}
const hold = (c: ChaseCamera, s: Skater, seconds: number, dt = 1 / 60) => { for (let t = 0; t < seconds - 1e-9; t += dt) c.update(s, s.pos, dt); };
/** Angle of the camera round the skater, 0 is straight behind, and its height angle. */
const round = (c: ChaseCamera, s: Skater) => {
  const d = c.camera.position.clone().sub(s.pos), a = Math.atan2(d.x, d.z) - s.yaw;
  return { turn: Math.atan2(Math.sin(a), Math.cos(a)), tilt: Math.atan2(d.y - lens.pivot, Math.hypot(d.x, d.z)), dist: Math.hypot(d.x, d.y - lens.pivot, d.z) };
};
let clock = 1000;
const wheel = (x: number, y: number, more: object = {}, gap = 16) => ({ deltaX: x, deltaY: y, deltaMode: 0, ctrlKey: false, wheelDeltaY: -3 * y, timeStamp: (clock += gap), ...more });
/** A swipe: total movement in pixels over some events, like macOS sends it. */
function swipe(pad: LookPad, x: number, y: number, more = {}, n = 20) {
  for (let i = 0; i < n; i++) pad.wheel(wheel(x / n, y / n, more, i ? 16 : 400), true);
  return pad.take();
}
const turn = (c: ChaseCamera, t: { left: number; higher: number; zoom: number }) => c.turn(t.left, t.higher, t.zoom);

describe('two fingers on the trackpad', () => {
  it('sideways turns the view round him, all the way and either way', () => {
    const { s, c } = set(), pad = new LookPad();
    turn(c, swipe(pad, -350, 0)); hold(c, s, 1);
    expect(round(c, s).turn).toBeCloseTo(350 * 0.0045, 1);
    for (let i = 0; i < 6; i++) { turn(c, swipe(pad, -350, 0)); hold(c, s, 0.5); }
    expect(c.facing - c.heading).toBeGreaterThan(Math.PI * 2);
    for (let i = 0; i < 7; i++) { turn(c, swipe(pad, 350, 0)); hold(c, s, 0.5); }
    expect(round(c, s).turn).toBeCloseTo(0, 1);
  });
  it('up and down tilts it, never upside down or under the ground', () => {
    const { s, c } = set(), pad = new LookPad();
    for (let i = 0; i < 9; i++) { turn(c, swipe(pad, 0, 600)); hold(c, s, 0.3); }
    expect(round(c, s).tilt).toBeCloseTo(lens.tiltHigh, 1);
    turn(c, swipe(pad, 0, -100)); hold(c, s, 0.5);
    expect(round(c, s).tilt).toBeLessThan(lens.tiltHigh - 0.2); // answers at once: nothing was wound up beyond the end
    for (let i = 0; i < 9; i++) { turn(c, swipe(pad, 0, -600)); hold(c, s, 0.3); expect(c.camera.position.y).toBeGreaterThan(0.4); }
    expect(round(c, s).tilt).toBeLessThan(0);
  });
  it('pinching and a mouse wheel zoom, within limits, and leave the angle alone', () => {
    const { s, c } = set(), pad = new LookPad(), at = round(c, s).dist;
    turn(c, swipe(pad, 0, -40, { ctrlKey: true })); hold(c, s, 1.5);
    expect(round(c, s).dist).toBeLessThan(at * 0.75);
    for (let i = 0; i < 9; i++) turn(c, swipe(pad, 0, -200, { ctrlKey: true }));
    hold(c, s, 2); expect(round(c, s).dist).toBeGreaterThan(lens.nearest - 0.05);
    for (let i = 0; i < 9; i++) turn(c, swipe(pad, 0, 200, { ctrlKey: true }));
    hold(c, s, 4); expect(round(c, s).dist).toBeLessThan(lens.farthest + 0.05);
    for (const notch of [{ wheelDeltaY: -120 }, { deltaMode: 1, deltaY: 3, wheelDeltaY: -120 }]) {
      pad.wheel(wheel(0, 100, notch, 400), true);
      const t = pad.take();
      expect([t.left, t.higher]).toEqual([0, 0]); expect(t.zoom).toBeGreaterThan(1.05); expect(t.zoom).toBeLessThan(1.15);
    }
  });
  it('does nothing for a resting finger, and keeps a slightly crooked swipe straight', () => {
    const pad = new LookPad();
    for (let i = 0; i < 9; i++) pad.wheel(wheel(1, i % 2 ? 1 : -1, {}, 300), true);
    expect(pad.take()).toEqual({ left: 0, higher: 0, zoom: 1 });
    expect(swipe(pad, 300, 40).higher).toBe(0);
    expect(swipe(pad, 300, 280).higher).toBeGreaterThan(0.5);
  });
  it('leaves menus alone, and ignores what glides on after one closes', () => {
    const pad = new LookPad();
    expect(pad.wheel(wheel(50, 50), false)).toBe(false);
    expect(pad.wheel(wheel(50, 50), true)).toBe(true);
    expect(pad.take()).toEqual({ left: 0, higher: 0, zoom: 1 });
    expect(pad.wheel(wheel(50, 0, {}, 400), true)).toBe(true);
    expect(pad.take().left).not.toBe(0);
  });
  it('speed and direction follow the settings', () => {
    const { s, c } = set();
    c.lookSpeed = 2; c.invert = true;
    c.turn(0.4, 0.1); hold(c, s, 1);
    expect(round(c, s).turn).toBeCloseTo(-0.8, 1);
  });
});

describe('the view', () => {
  it('moves the same at 30 and 120 pictures a second, without passing the mark', () => {
    const at = [30, 60, 120].map((f) => {
      const { s, c } = set();
      let most = 0, before = 0;
      for (let i = 0; i < f; i++) {
        if (i < f / 2) c.turn(2 / f, 0);
        c.update(s, s.pos, 1 / f);
        const a = c.facing - c.heading;
        expect(a).toBeGreaterThanOrEqual(before - 1e-9); before = a; most = Math.max(most, a);
      }
      return most;
    });
    for (const a of at) { expect(a).toBeCloseTo(1, 3); }
  });
  it('stays while he stands or the player keeps turning, goes back when he rides on', () => {
    const { s, c } = set(-20, 36);
    c.turn(1.5, 0.4); hold(c, s, 8);
    expect(c.facing - c.heading).toBeCloseTo(1.5, 2);
    s.vel.set(0, 0, -5); hold(c, s, 2.3);
    expect(c.facing - c.heading).toBeCloseTo(1.5, 1);
    c.turn(0.1, 0); hold(c, s, 2.3);
    expect(c.facing - c.heading).toBeCloseTo(1.6, 1);
    hold(c, s, 3.5);
    expect(Math.abs(c.facing - c.heading)).toBeLessThan(0.05);
  });
  it('goes back the short way after several turns, and at once with V', () => {
    const { s, c } = set(-20, 36, 5);
    c.turn(Math.PI * 4 + 1, 0); hold(c, s, 2.4);
    let last = Infinity;
    for (let i = 0; i < 240; i++) { hold(c, s, 1 / 60); const a = Math.cos(c.facing - c.heading); if (i > 20) expect(a).toBeGreaterThanOrEqual(last - 1e-6); last = a; }
    expect(last).toBeGreaterThan(0.999);
    c.turn(2, 1, 1.5); hold(c, s, 1); c.recentre(); hold(c, s, 0.9);
    expect(Math.abs(round(c, s).turn)).toBeLessThan(0.05);
  });
  it('steering does not care where the view is', () => {
    const go = (view: number) => { const { s, c } = set(-20, 30, 5); for (let i = 0; i < 60; i++) { if (!i) c.turn(view, 0); s.step(1 / 120, { ...idleInput(), steer: 1 }); c.update(s, s.pos, 1 / 120); } return s.yaw; };
    expect(go(2)).toBe(go(0));
  });
  it('never goes through a wall or the ground, and keeps him in the picture, at any angle', () => {
    // in the open, along a wall, in the corner, in the alley, under the roof, at the foot of the bank
    const places: [number, number, number, number][] = [[-40, -20, 0, 0], [-10, 1.5, 0, 1.5], [-0.5, 1.5, 0, 1], [9.4, 0, 0, 0], [-35, 6, 0, 2], [0, 19.5, 0, 0]];
    let tests = 0;
    for (const [x, z, y, yaw] of places) for (const zoom of [0.5, 1, 2.5]) for (const tilt of [-1, 0, 0.5, 2]) {
      const { s, c } = set(x, z, 0, yaw, y, town);
      c.turn(0, tilt, zoom); hold(c, s, 1);
      for (let a = 0; a < 24; a++) {
        c.turn(Math.PI / 12, 0); hold(c, s, 0.4);
        const eye = c.camera.position, where = `${[x, z, zoom, tilt, a]}`;
        const chest = s.pos.clone().setY(s.pos.y + 1.1), way = eye.clone().sub(chest), len = way.length();
        expect(town.ray(chest, way.normalize(), len), `wall ${where}`).toBeNull();
        const floor = town.ray(eye.clone(), new Vector3(0, -1, 0), 30);
        expect(floor ? floor.dist : -9, `floor ${eye.toArray().map((v) => v.toFixed(2))} from ${where}`).toBeGreaterThan(0.25);
        c.camera.updateMatrixWorld();
        for (const h of [0.6, 1.2]) {
          const p = s.pos.clone().setY(s.pos.y + h).project(c.camera);
          expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `picture ${where}`).toBeLessThan(1);
          expect(p.z).toBeLessThan(1);
        }
        tests++;
      }
    }
    expect(tests).toBe(1728);
  });
  it('uses a lens that does not stretch distances, and opens a little with speed', () => {
    const at = (speed: number, boosting = false) => { const { s, c } = set(-20, 30, speed); s.boosting = boosting; c.snap(s); return c.camera.fov; };
    expect(at(0)).toBeLessThanOrEqual(48);
    expect(at(5.4) - at(0)).toBeGreaterThan(2);
    expect(at(12.5, true)).toBeLessThanOrEqual(58);
    const { s, c } = set(); // eyes at the height of a standing grown-up
    expect(c.camera.position.y - s.pos.y).toBeGreaterThan(1.5);
    expect(c.camera.position.y - s.pos.y).toBeLessThan(1.85);
  });
});

// @ts-expect-error the game itself has no need of Node's types
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { Animator } from '../src/motion/animator';
import { Physics } from '../src/physics';
import { idleInput, Skater, type SkateInput } from '../src/skater';

const DT = 1 / 120;
let physics: Physics;
let bones: { name: string; rest: Vector3 }[];
beforeAll(async () => {
  physics = await Physics.create();
  const b = readFileSync('public/assets/skater.bin'), n = b.readUInt32LE(0);
  bones = JSON.parse(b.subarray(4, 4 + n).toString()).bones.map((x: { name: string; rest: number[] }) => ({ name: x.name, rest: new Vector3(...(x.rest as [number, number, number])) }));
});

type Steps = (t: number, s: Skater) => Partial<SkateInput>;
interface Move { from: [number, number, number, number, number?]; seconds: number; steps: Steps; goofy?: boolean; fakie?: boolean }
const pop = (hold: number, then: (t: number) => Partial<SkateInput> = () => ({})): Steps => (t) => (t < hold ? { pop: true } : then(t - hold));
const balance = (s: Skater) => ({ steer: Math.max(-1, Math.min(1, s.balance * 3)) });
const S: Move['from'] = [-20, 0, 30, 5];
const moves: Record<string, Move> = {
  'push from standing': { from: [-20, 0, 36, 0], seconds: 5, steps: () => ({ push: true }) },
  'one tap of push': { from: [-20, 0, 34, 2], seconds: 2, steps: (t) => ({ push: t < 0.05 }) },
  'push fakie': { from: [-20, 0, 10, 2], seconds: 3, steps: () => ({ push: true }), fakie: true },
  'push goofy': { from: [-20, 0, 36, 1], seconds: 3, steps: () => ({ push: true }), goofy: true },
  'push while turning': { from: [-20, 0, 30, 3], seconds: 2, steps: (t) => ({ push: true, steer: t > 0.5 ? 0.6 : 0 }) },
  'carve both ways': { from: [-20, 0, 34, 5], seconds: 3, steps: (t) => ({ steer: t < 1 ? 1 : t < 2.2 ? -1 : 0 }) },
  'kick turns': { from: [-20, 0, 30, 0], seconds: 2.5, steps: (t) => ({ steer: t < 1.6 ? 1 : 0 }) },
  ollie: { from: S, seconds: 2.2, steps: pop(0.5) },
  'tapped ollie': { from: S, seconds: 1.5, steps: pop(0.05) },
  'ollie in the middle of a push': { from: S, seconds: 2.4, steps: (t) => (t < 0.45 ? { push: true } : t < 0.8 ? { pop: true } : {}) },
  kickflip: { from: S, seconds: 2, steps: pop(0.5, (t) => ({ flip: t < DT ? 'Kickflip' : null })) },
  heelflip: { from: S, seconds: 2, steps: pop(0.5, (t) => ({ flip: t < DT ? 'Heelflip' : null })) },
  shove: { from: S, seconds: 2, steps: pop(0.5, (t) => ({ flip: t < DT ? 'Pop Shove-it' : null })) },
  '180': { from: S, seconds: 2.5, steps: pop(0.5, (t) => ({ steer: t < 0.45 ? 1 : 0 })) },
  indy: { from: S, seconds: 2, steps: pop(0.5, (t) => ({ grab: t > 0.1 && t < 0.55 ? 'Indy' : null })) },
  melon: { from: S, seconds: 2, steps: pop(0.5, (t) => ({ grab: t > 0.1 && t < 0.55 ? 'Melon' : null })) },
  'five stair': { from: [-2, 0.9, 13.2, 6], seconds: 2.5, steps: pop(0.45) },
  '50-50': { from: [-6, 0, 1.6, 5], seconds: 3.2, steps: (t, s) => (t < 0.45 ? { pop: true } : s.mode === 'grind' ? balance(s) : { grind: true }) },
  boardslide: { from: [-6, 0, 1.6, 5], seconds: 2.9, steps: (t, s) => (t < 0.45 ? { pop: true } : s.mode === 'grind' ? balance(s) : { grind: true, steer: t < 0.9 ? 1 : 0 }) },
  manual: { from: S, seconds: 2, steps: (_, s) => ({ manual: true, lean: Math.max(-1, Math.min(1, -s.balance * 4)) }) },
  brake: { from: S, seconds: 2.5, steps: () => ({ brake: true }) },
  'quarter pipe': { from: [4, 0, -20, 4.5], seconds: 4, steps: () => ({}) },
  kicker: { from: [0, 0, -2, 6.8], seconds: 2, steps: () => ({}) },
};

interface Seen { s: Skater; a: Animator; t: number; at(name: string): Vector3 }
/** Plays a move at 60 pictures a second and shows every picture to `each`. */
function play(m: Move, each: (f: Seen) => void) {
  const s = new Skater(physics), a = new Animator(bones);
  a.goofy = !!m.goofy;
  const [x, y, z, speed, yaw = 0] = m.from;
  s.place(new Vector3(x, y, z), yaw);
  s.vel.copy(s.forward()).multiplyScalar(speed * (m.fakie ? -1 : 1));
  if (m.fakie) s.dir = -1;
  const world = new Vector3();
  const at = (name: string) => world.copy(a.body.pos[a.body.bone(name)]).applyQuaternion(a.rot).add(a.pos).clone();
  for (let i = 0; i < 40; i++) a.update(s, 1 / 60);
  for (let t = 0; t < m.seconds; t += 2 * DT) {
    for (let k = 0; k < 2; k++) { s.step(DT, { ...idleInput(), ...m.steps(t + k * DT, s) }); s.events.length = 0; }
    a.update(s, 2 * DT);
    each({ s, a, t, at });
  }
  return s;
}
const parts = ['Pelvis', 'Spine2', 'Head', 'L_Calf', 'R_Calf', 'L_Foot', 'R_Foot', 'L_Forearm', 'R_Forearm', 'L_Hand', 'R_Hand'];

describe('feet', () => {
  for (const name of ['push from standing', 'push fakie', 'push while turning', 'push goofy']) it(`does not slide the planted foot: ${name}`, () => {
    let planted: Vector3 | null = null, worst = 0, gap = 0, pushes = 0;
    play(moves[name], ({ s, a, at }) => {
      const side = s.dir === 1 ? 'R' : 'L';
      if (!s.footDown || !a.feet[side === 'R' ? 1 : 0].firm) { planted = null; return; }
      const f = a.feet[side === 'R' ? 1 : 0], ball = f.ball.clone();
      if (a.goofy) ball.x = -ball.x;
      ball.applyQuaternion(a.rot).add(a.pos);
      if (!planted) { planted = ball.clone(); pushes++; }
      worst = Math.max(worst, ball.distanceTo(planted));
      gap = Math.max(gap, a.body.pos[a.body.bone(`${side}_Toe0`)].distanceTo(f.ball));
      void at;
    });
    expect(pushes).toBeGreaterThan(1);
    expect(worst).toBeLessThan(0.002);
    expect(gap).toBeLessThan(0.012);
  });
  it('keeps both shoes on the deck while rolling, carving and in an ollie', () => {
    for (const name of ['carve both ways', 'ollie', 'manual']) {
      let worst = 0;
      play(moves[name], ({ a, t }) => {
        if (t < 0.1) return;
        ['L', 'R'].forEach((l, i) => {
          const f = a.feet[i], ankle = a.body.ankleOf(i, f, new Vector3());
          worst = Math.max(worst, a.body.pos[a.body.bone(`${l}_Foot`)].distanceTo(ankle));
          // and the ball of the foot is on the grip
          const p = f.ball.clone().sub(a.boardPos).applyQuaternion(a.boardRot.clone().invert());
          worst = Math.max(worst, Math.abs(p.y - 0.011) - 0.045, Math.abs(p.x) - 0.105);
        });
      });
      expect(worst, name).toBeLessThan(0.012);
    }
  });
});

describe('body', () => {
  for (const name in moves) it(`never pops or bends the wrong way: ${name}`, () => {
    const last = new Map<string, Vector3>(), before = new Map<string, Vector3>();
    let step = 0, jerk = 0, turn = 0, who = '', knee = 1, elbow = 1;
    const q = a4();
    play(moves[name], ({ s, a, t, at }) => {
      const hip = a.body.pos[a.body.bone('Pelvis')];
      for (const p of parts) {
        // hips in the world, the rest against the hips
        const v = p === 'Pelvis' ? at(p) : a.body.pos[a.body.bone(p)].clone().sub(hip).applyQuaternion(a.rot);
        const l = last.get(p), b = before.get(p);
        if (l && p !== 'Pelvis') step = Math.max(step, v.distanceTo(l));
        if (l && b) { const j = v.clone().add(b).addScaledVector(l, -2).length(); if (j > jerk) { jerk = j; who = `${p} at ${t.toFixed(2)} ${s.mode}`; } before.set(p, l); } else if (l) before.set(p, l);
        last.set(p, v);
      }
      for (const p of ['Pelvis', 'Spine2', 'Head']) {
        const r = a.rot.clone().multiply(a.body.rot[a.body.bone(p)]), o = q.get(p);
        if (o) turn = Math.max(turn, r.angleTo(o));
        q.set(p, r);
      }
      const pos = (n: string) => a.body.pos[a.body.bone(n)];
      for (const [i, l] of ['L_', 'R_'].entries()) {
        const toe = new Vector3(0, 0, 1).applyQuaternion(a.feet[i].turn).add(new Vector3(0, 0, 1).applyQuaternion(a.body.rot[a.body.bone('Pelvis')]));
        knee = Math.min(knee, pos(`${l}Calf`).clone().addScaledVector(pos(`${l}Thigh`), -0.5).addScaledVector(pos(`${l}Foot`), -0.5).dot(toe));
        const front = new Vector3(0, 0, 1).applyQuaternion(a.body.rot[a.body.bone(`${l}UpperArm`)]);
        elbow = Math.min(elbow, -pos(`${l}Forearm`).clone().addScaledVector(pos(`${l}UpperArm`), -0.5).addScaledVector(pos(`${l}Hand`), -0.5).dot(front) + 0.02);
      }
    });
    expect(step).toBeLessThan(0.17);
    expect(jerk, who).toBeLessThan(0.1);
    expect(turn).toBeLessThan(0.30);
    expect(knee).toBeGreaterThan(0);
    expect(elbow).toBeGreaterThan(0);
  });
});
const a4 = () => new Map<string, Quaternion>();

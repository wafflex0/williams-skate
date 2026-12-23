import { Quaternion, Vector3 } from 'three';
import type { Physics } from '../physics';
import type { Skater } from '../skater';
import { tuning as T } from '../tuning';

/** A hard fall: points held together by rods, which never end up on the two sides of a wall. */
export const joints = ['hip', 'chest', 'neck', 'head', 'hipL', 'hipR', 'kneeL', 'kneeR', 'footL', 'footR', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR'] as const;
export type Joint = (typeof joints)[number];
export type Joints = Record<Joint, Vector3>;
const rods: [Joint, Joint][] = [
  ['hip', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['hip', 'hipL'], ['hip', 'hipR'], ['hipL', 'hipR'], ['shL', 'shR'], ['chest', 'shL'], ['chest', 'shR'],
  ['hip', 'shL'], ['hip', 'shR'], ['neck', 'shL'], ['neck', 'shR'], ['hipL', 'shL'], ['hipR', 'shR'], ['hip', 'neck'],
  ['hipL', 'kneeL'], ['hipR', 'kneeR'], ['kneeL', 'footL'], ['kneeR', 'footR'], ['shL', 'elL'], ['shR', 'elR'], ['elL', 'haL'], ['elR', 'haR'],
];
/** Pairs that must not come closer than this: the body has thickness. */
const apart: [Joint, Joint, number][] = [['kneeL', 'kneeR', 0.13], ['footL', 'footR', 0.13], ['hip', 'footL', 0.32], ['hip', 'footR', 0.32], ['head', 'hip', 0.42], ['haL', 'hip', 0.16], ['haR', 'hip', 0.16], ['kneeL', 'chest', 0.26], ['kneeR', 'chest', 0.26]];
/** Distances the body settles to when it can. */
const curl: [Joint, Joint, number][] = [['hipL', 'footL', 0.58], ['hipR', 'footR', 0.70], ['chest', 'kneeL', 0.50], ['chest', 'kneeR', 0.62], ['shL', 'haL', 0.40], ['shR', 'haR', 0.44]];
/** Whose side of a wall each joint has to share. */
const holds: [Joint, Joint][] = [
  ['chest', 'hip'], ['neck', 'chest'], ['head', 'neck'], ['hipL', 'hip'], ['hipR', 'hip'], ['kneeL', 'hip'], ['kneeR', 'hip'], ['footL', 'kneeL'], ['footR', 'kneeR'],
  ['shL', 'chest'], ['shR', 'chest'], ['elL', 'chest'], ['elR', 'chest'], ['haL', 'elL'], ['haR', 'elR'],
];
const radius = (j: Joint) => (j === 'head' ? 0.13 : j === 'hip' || j === 'chest' || j === 'neck' ? 0.13 : j.startsWith('hip') || j.startsWith('sh') ? 0.09 : 0.06);
const DOWN = new Vector3(0, -1, 0), H = 1 / 120;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), front = new Vector3();

export class Ragdoll {
  on = false;
  readonly p = Object.fromEntries(joints.map((j) => [j, new Vector3()])) as Joints;
  private prev = Object.fromEntries(joints.map((j) => [j, new Vector3()])) as Joints;
  private rest = new Float32Array(rods.length);
  private time = 0;
  private age = 0;
  readonly board = new Vector3();
  readonly boardTurn = new Quaternion();
  private boardVel = new Vector3();
  private flat = new Quaternion();
  private go = new Vector3();

  constructor(private physics: Physics) {}

  /** p must hold the joints of the last pose, in the world. */
  start(s: Skater, board: Vector3, turn: Quaternion) {
    this.on = true;
    this.time = this.age = 0;
    // Everything starts on the skater's own side of whatever he hit.
    a.copy(s.pos).addScaledVector(s.up, 0.5);
    this.keep(a, this.p.hip, 0.13);
    this.sameSide();
    rods.forEach(([i, j], k) => { this.rest[k] = this.p[i].distanceTo(this.p[j]); });
    // Against a wall the speed is gone: he slaps into it, bounces a little and slumps.
    a.copy(s.vel).setY(0);
    const v = a.length();
    this.go.copy(s.vel);
    if (v > 0.1) for (const h of [0.15, 0.6, 1.1]) {
      const wall = this.physics.ray(b.copy(s.pos).setY(s.pos.y + h), a.copy(s.vel).setY(0).divideScalar(v), 0.8);
      if (!wall || Math.abs(wall.normal.y) > 0.5) continue;
      this.go.addScaledVector(wall.normal, -1.22 * Math.min(0, s.vel.dot(wall.normal)));
      break;
    }
    for (const j of joints) {
      const height = this.p[j].y - s.pos.y; // the feet stop, the head keeps going
      a.copy(this.go).multiplyScalar(0.55 + Math.min(1.7, height) * 0.28);
      a.y = Math.min(a.y, 0) * 0.4 + 0.7;
      this.prev[j].copy(this.p[j]).addScaledVector(a, -H);
    }
    this.board.copy(board);
    this.boardTurn.copy(turn);
    this.flat.setFromAxisAngle(b.set(0, 1, 0), s.yaw);
    this.boardVel.copy(this.go).multiplyScalar(0.6);
    this.boardVel.y = 1.4;
    this.boardVel.addScaledVector(a.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw)), 0.8);
  }

  private keep(from: Vector3, p: Vector3, r: number) {
    b.copy(p).sub(from);
    const d = b.length();
    if (d < 1e-4) return;
    const hit = this.physics.ray(from, b.divideScalar(d), d + r * 0.6);
    if (hit && Math.abs(hit.normal.y) < 0.6) p.copy(from).addScaledVector(b, Math.max(0, hit.dist - r * 0.6));
  }
  private sameSide() { for (const [j, by] of holds) this.keep(this.p[by], this.p[j], radius(j)); }

  /** Knees bend forward, elbows back. */
  private hinge(top: Joint, mid: Joint, end: Joint, sign: number) {
    const p = this.p;
    a.copy(p[top]).add(p[end]).multiplyScalar(0.5);
    const out = b.copy(p[mid]).sub(a).dot(front) * sign;
    if (out >= 0.03) return;
    const by = sign * (0.03 - out) * 0.25; // push and counter-push, so that nothing gains speed from it
    p[mid].addScaledVector(front, by); p[top].addScaledVector(front, -by / 2); p[end].addScaledVector(front, -by / 2);
  }

  step(dt: number) {
    const p = this.p;
    this.time = Math.min(this.time + dt, 0.1);
    while (this.time >= H) {
      this.time -= H;
      this.age += H;
      // Flesh is not springy: limbs lose their own movement, and after a second he lies still.
      c.set(0, 0, 0);
      for (const j of joints) c.add(p[j]).sub(this.prev[j]);
      c.divideScalar(joints.length);
      const keep = 1 - 0.035 - 0.05 * Math.min(1, this.age);
      for (const j of joints) {
        const at = p[j], old = this.prev[j];
        a.copy(at).sub(old).sub(c).multiplyScalar(keep).addScaledVector(c, 0.997);
        old.copy(at);
        at.add(a);
        at.y -= T.gravity * H * H;
      }
      for (let k = 0; k < 7; k++) {
        for (let i = 0; i < rods.length; i++) {
          const m = p[rods[i][0]], n = p[rods[i][1]];
          a.copy(n).sub(m);
          const len = a.length() || 1e-6;
          a.multiplyScalar(((len - this.rest[i]) / len) * 0.5);
          m.add(a); n.sub(a);
        }
        for (const [i, j, min] of apart) {
          a.copy(p[j]).sub(p[i]);
          const len = a.length() || 1e-6;
          if (len >= min) continue;
          a.multiplyScalar(((len - min) / len) * 0.4);
          p[i].add(a); p[j].sub(a);
        }
      }
      // Muscles: he curls up rather than going stiff as a plank
      for (const [i, j, want] of curl) {
        a.copy(p[j]).sub(p[i]);
        const len = a.length() || 1e-6;
        a.multiplyScalar(((len - want) / len) * 0.010 * Math.max(0, 1 - this.age));
        p[i].add(a); p[j].sub(a);
      }
      front.copy(p.hipL).sub(p.hipR).cross(c.copy(p.neck).sub(p.hip)).normalize();
      this.hinge('hipL', 'kneeL', 'footL', 1); this.hinge('hipR', 'kneeR', 'footR', 1);
      this.hinge('shL', 'elL', 'haL', -1); this.hinge('shR', 'elR', 'haR', -1);
      // walls: the hips may not pass one, and nothing may be on the other side from the hips
      a.copy(this.prev.hip);
      const before = c.copy(p.hip);
      this.keep(a, p.hip, 0.13);
      if (before.distanceToSquared(p.hip) > 1e-8) this.prev.hip.lerp(p.hip, 0.8);
      for (const [j, by] of holds) {
        c.copy(p[j]);
        this.keep(p[by], p[j], radius(j));
        if (c.distanceToSquared(p[j]) > 1e-8) this.prev[j].lerp(p[j], 0.7);
      }
      for (const j of joints) {
        const r = radius(j);
        const g = this.physics.ray(a.copy(p[j]).setY(p[j].y + 0.5), DOWN, 0.5 + r);
        if (!g || g.normal.y < 0.3) continue;
        p[j].y = g.point.y + r;
        this.prev[j].lerp(p[j], 0.10); // sliding friction
        this.prev[j].y = p[j].y;
      }
      this.rollBoard();
    }
  }

  private rollBoard() {
    this.boardVel.y -= T.gravity * H;
    const v = Math.hypot(this.boardVel.x, this.boardVel.z);
    if (v > 0.1) {
      const wall = this.physics.ray(this.board, a.set(this.boardVel.x / v, 0, this.boardVel.z / v), 0.4);
      if (wall && Math.abs(wall.normal.y) < 0.5) this.boardVel.addScaledVector(wall.normal, -1.4 * this.boardVel.dot(wall.normal));
    }
    this.board.addScaledVector(this.boardVel, H);
    const g = this.physics.ray(a.copy(this.board).setY(this.board.y + 0.5), DOWN, 0.572);
    if (g && this.boardVel.y < 0) {
      this.board.y = g.point.y + 0.072;
      this.boardVel.y *= -0.25;
      this.boardVel.x *= 0.992; this.boardVel.z *= 0.992;
      this.boardTurn.slerp(this.flat, 0.12);
    } else this.boardTurn.multiply(tumble);
  }
}
const tumble = new Quaternion().setFromAxisAngle(new Vector3(0.35, 0.35, 0.87).normalize(), 5 * H);

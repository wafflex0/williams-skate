import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { C, type Channels } from './channels';
import { clamp } from './springs';

/**
 * Turns channels and foot placements into bones. All bones have an identity rest rotation (left +x, up +y,
 * front +z) and hang directly from one group, so each gets its place and turn in the group's space.
 * No memory is allocated after construction.
 */
export interface RestBone { name: string; rest: Vector3 }

export class Foot {
  /** Ball of the foot, the point that holds on to deck or ground. */
  readonly ball = new Vector3();
  readonly turn = new Quaternion();
  /** Heel lift, already part of `turn`; the toes bend back by this much to stay flat. */
  bend = 0;
  /** 1: the hips must come to it. 0: it gives way if the leg is too short. */
  firm = 1;
}

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const q0 = new Quaternion(), q1 = new Quaternion(), q3 = new Quaternion();
const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3();
const e0 = new Euler(0, 0, 0, 'YXZ'), m0 = new Matrix4();

/** Rotation whose x runs along d with s in its xy plane. */
function frame(d: Vector3, s: Vector3, out: Quaternion) {
  v3.copy(d).normalize();
  v4.crossVectors(v3, s).normalize();
  v5.crossVectors(v4, v3);
  return out.setFromRotationMatrix(m0.makeBasis(v3, v5, v4));
}

interface Limb { a: number; b: number; e: number; l1: number; l2: number; d1: Vector3; d2: Vector3; f1: Quaternion; f2: Quaternion }

export class Body {
  readonly pos: Vector3[];
  readonly rot: Quaternion[];
  private rest: Vector3[];
  private id: Record<string, number> = {};
  private parent: number[];
  private other: number[];
  private legs: Limb[];
  private arms: Limb[];
  private fingers: { bone: number; parent: number; base: number; mid: number; thumb: boolean; axis: Vector3 }[][] = [[], []];
  /** From the ball of the foot to the ankle, and how far the rest foot points outward. */
  private ankle: Vector3[] = [];
  readonly splay: number[] = [];
  readonly legLength: number;
  readonly hipHeight: number;
  /** Set by the caller: hands that must reach a point (group space), and how much. */
  readonly grab = [new Vector3(), new Vector3()];
  readonly grabW = [0, 0];
  curl = 0.3;
  readonly wrist = [0, 0];
  /** Pelvis centre from the last solve. */
  readonly hip = new Vector3();

  constructor(bones: RestBone[]) {
    this.rest = bones.map((b) => b.rest.clone());
    bones.forEach((b, i) => { this.id[b.name] = i; });
    this.pos = bones.map((b) => b.rest.clone());
    this.rot = bones.map(() => new Quaternion());
    const up = (n: string) => {
      const s = n.slice(0, 2), t = n.slice(2);
      const m: Record<string, string> = { Spine: 'Pelvis', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck' };
      if (m[n]) return m[n];
      const l: Record<string, string> = { Clavicle: 'Spine2', UpperArm: `${s}Clavicle`, Forearm: `${s}UpperArm`, Hand: `${s}Forearm`, Thigh: 'Pelvis', Calf: `${s}Thigh`, Foot: `${s}Calf`, Toe0: `${s}Foot` };
      if (l[t]) return l[t];
      const f = /^Finger(\d)(\d?)$/.exec(t);
      if (f) return f[2] === '' ? `${s}Hand` : f[2] === '1' ? `${s}Finger${f[1]}` : `${s}Finger${f[1]}1`;
      return '';
    };
    this.parent = bones.map((b) => this.id[up(b.name)] ?? -1);
    this.other = bones.map((b) => this.id[b.name.startsWith('L_') ? `R_${b.name.slice(2)}` : b.name.startsWith('R_') ? `L_${b.name.slice(2)}` : b.name]);
    const limb = (a: string, b: string, e: string, pole: Vector3): Limb => {
      const [ia, ib, ie] = [this.id[a], this.id[b], this.id[e]];
      const d1 = this.rest[ib].clone().sub(this.rest[ia]), d2 = this.rest[ie].clone().sub(this.rest[ib]);
      return { a: ia, b: ib, e: ie, l1: d1.length(), l2: d2.length(), d1, d2, f1: frame(d1, pole, new Quaternion()).invert(), f2: frame(d2, pole, new Quaternion()).invert() };
    };
    this.legs = ['L_', 'R_'].map((s, i) => limb(`${s}Thigh`, `${s}Calf`, `${s}Foot`, new Vector3((i ? -1 : 1) * 0.08, 0, 1)));
    this.arms = ['L_', 'R_'].map((s, i) => limb(`${s}UpperArm`, `${s}Forearm`, `${s}Hand`, new Vector3((i ? -1 : 1) * 0.25, 0, -1)));
    this.solid = ['L_', 'R_'].flatMap((s): [number, number][] => [[this.id[`${s}Calf`], 0.06], [this.id[`${s}Foot`], 0.085], [this.id[`${s}Toe0`], 0.0], [this.id[`${s}Hand`], 0.04], [this.id[`${s}Forearm`], 0.05]]);
    this.legLength = this.legs[0].l1 + this.legs[0].l2;
    this.hipHeight = this.rest[this.id.L_Thigh].y;
    ['L_', 'R_'].forEach((s, i) => {
      const foot = this.rest[this.id[`${s}Foot`]], toe = this.rest[this.id[`${s}Toe0`]];
      this.ankle.push(foot.clone().sub(toe).setY(foot.y)); // the ball is on the sole, right under the toe joint
      this.splay.push(Math.atan2(toe.x - foot.x, toe.z - foot.z));
      const R = (n: string) => this.rest[this.id[`${s}${n}`]];
      const across = R('Finger1').clone().sub(R('Finger4')).normalize();
      const way = across.clone().cross(R('Finger21').clone().sub(R('Finger2'))).x * (i ? -1 : 1) < 0 ? 1 : -1;
      for (let f = 0; f < 5; f++) for (const part of ['', '1', '2']) {
        const bone = this.id[`${s}Finger${f}${part}`];
        this.fingers[i].push({
          bone, parent: this.parent[bone], thumb: f === 0, axis: across.clone().multiplyScalar(way),
          base: f === 0 ? 0.12 : (part === '' ? 0.18 : 0.30) + (f - 1) * 0.05, mid: f === 0 ? 0.25 : part === '' ? 0.7 : 0.9,
        });
      }
    });
  }

  private hang(i: number) {
    const p = this.parent[i];
    return this.pos[i].copy(this.rest[i]).sub(this.rest[p]).applyQuaternion(this.rot[p]).add(this.pos[p]);
  }
  bone(name: string) { return this.id[name]; }

  /** Turn for a foot on a surface: toes at `yaw` (0 = toe side, + = -z), heel lifted by `heel`, `edge` tips it sideways. */
  footTurn(side: number, surface: Quaternion, yaw: number, heel: number, edge: number, out: Quaternion) {
    q0.setFromEuler(e0.set(0, Math.PI / 2 + yaw - this.splay[side], 0));
    out.copy(surface).multiply(q0);
    if (heel || edge) {
      // about the line across the ball, which the splay has turned a little
      v0.set(Math.cos(this.splay[side]), 0, -Math.sin(this.splay[side]));
      out.multiply(q1.setFromAxisAngle(v0, heel));
      v0.set(Math.sin(this.splay[side]), 0, Math.cos(this.splay[side]));
      out.multiply(q1.setFromAxisAngle(v0, edge));
    }
    return out;
  }
  ankleOf(side: number, f: Foot, out: Vector3) { return out.copy(this.ankle[side]).applyQuaternion(f.turn).add(f.ball); }

  private limb(l: Limb, target: Vector3, pole: Vector3) {
    const a = this.pos[l.a];
    v0.copy(target).sub(a);
    const len = clamp(v0.length(), Math.abs(l.l1 - l.l2) + 0.12, (l.l1 + l.l2) * 0.9985);
    v0.normalize();
    const x = (l.l1 * l.l1 - l.l2 * l.l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l.l1 * l.l1 - x * x));
    v1.copy(pole).addScaledVector(v0, -pole.dot(v0)).normalize();
    const joint = this.pos[l.b].copy(a).addScaledVector(v0, x).addScaledVector(v1, h);
    this.pos[l.e].copy(a).addScaledVector(v0, len);
    v2.copy(joint).sub(a);
    this.rot[l.a].copy(frame(v2, v1, q3)).multiply(l.f1);
    v2.copy(this.pos[l.e]).sub(joint);
    this.rot[l.b].copy(frame(v2, v1, q3)).multiply(l.f2);
  }

  private readonly chestQ = new Quaternion();
  private readonly headQ = new Quaternion();
  private readonly pole = new Vector3();
  private readonly aim = new Vector3();
  private readonly elbow = new Vector3();
  private readonly up = new Vector3();
  private readonly ank = [new Vector3(), new Vector3()];

  /**
   * p: channels, F = left bones. `at`: hips in group space before they give way to the legs. `lean`: turns the
   * whole body. feet: left, right.
   */
  solve(p: Channels, at: Vector3, lean: Quaternion, feet: Foot[]) {
    const id = this.id, pel = id.Pelvis;
    // ---- pelvis
    q0.setFromEuler(e0.set(p[C.pPitch], Math.PI / 2 + p[C.pYaw], p[C.pRoll]));
    this.rot[pel].copy(q1.identity().slerp(lean, 0.85)).multiply(q0);
    this.pos[pel].copy(at);
    for (let i = 0; i < 2; i++) this.ankleOf(i, feet[i], this.ank[i]);
    const most = this.legLength * 0.992, least = this.legLength * 0.40;
    // Hips come down to a foot that must stay put, and are pushed up by one that is too close.
    for (let k = 0; k < 4; k++) for (let i = 0; i < 2; i++) {
      if (feet[i].firm <= 0) continue;
      const j = this.hang(this.legs[i].a);
      v0.copy(this.ank[i]).sub(j);
      const d = v0.length(), over = d > most ? d - most : d < least ? d - least : 0;
      if (over) { this.pos[pel].addScaledVector(v0, (over / d) * feet[i].firm); }
    }
    this.hip.copy(this.pos[pel]);

    // ---- spine: the chest's turn is shared out over three joints
    for (let k = 0; k < 3; k++) {
      const i = k === 0 ? id.Spine : k === 1 ? id.Spine1 : id.Spine2, w = k === 0 ? 0.3 : k === 1 ? 0.68 : 1;
      q0.setFromEuler(e0.set(p[C.cPitch] * w, p[C.cYaw] * w, p[C.cRoll] * w));
      this.rot[i].copy(this.rot[pel]).multiply(q0);
      this.hang(i);
    }
    const chest = this.chestQ.copy(this.rot[id.Spine2]);
    // ---- head: keeps looking where it wants, level, as far as the neck allows
    this.headQ.copy(q1.identity().slerp(lean, 0.3)).multiply(q0.setFromEuler(e0.set(p[C.lPitch], Math.PI / 2 + p[C.lYaw], p[C.lRoll])));
    q1.copy(chest).invert().multiply(this.headQ);
    e0.setFromQuaternion(q1);
    e0.y = 1.25 * Math.tanh(e0.y / 1.25); e0.x = clamp(e0.x, -0.7, 0.7); e0.z = clamp(e0.z, -0.4, 0.4);
    q1.setFromEuler(e0);
    this.headQ.copy(chest).multiply(q1);
    this.rot[id.Neck].copy(chest).slerp(this.headQ, 0.42);
    this.hang(id.Neck);
    this.rot[id.Head].copy(this.headQ);
    this.hang(id.Head);

    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, l = i ? 'R_' : 'L_', o = i ? 4 : 0;
      // ---- arms: shoulder and elbow angles, pulled onto a target for grabs
      const ab = p[C.abF + o], fl = p[C.flF + o], el = clamp(p[C.elF + o], 0.08, 2.4), tw = p[C.twF + o];
      const clav = id[`${l}Clavicle`], arm = this.arms[i];
      this.rot[clav].copy(chest).multiply(q0.setFromEuler(e0.set(0, -s * clamp(fl, -0.6, 1) * 0.12, s * clamp((ab - 0.5) * 0.3, 0, 0.3))));
      this.hang(clav);
      this.hang(arm.a);
      q0.setFromAxisAngle(X, -fl); q0.multiply(q1.setFromAxisAngle(v0.set(0, 0, 1), s * ab)); q0.premultiply(chest);
      this.up.set(0, -1, 0).applyQuaternion(q0);
      this.elbow.copy(this.pos[arm.a]).addScaledVector(this.up, arm.l1);
      this.aim.set(-s * Math.sin(el) * Math.sin(tw), -Math.cos(el), Math.sin(el) * Math.cos(tw)).applyQuaternion(q0).multiplyScalar(arm.l2).add(this.elbow);
      this.pole.copy(this.elbow).addScaledVector(this.pos[arm.a], -0.5).addScaledVector(this.aim, -0.5);
      if (this.pole.lengthSq() < 1e-6) this.pole.set(0, 0, -1).applyQuaternion(q0);
      const w = this.grabW[i];
      if (w > 0) {
        this.aim.lerp(this.grab[i], w);
        // lower the shoulders if the arm cannot reach
        v0.copy(this.aim).sub(this.pos[arm.a]);
      }
      this.limb(arm, this.aim, this.pole);
      this.rot[arm.e].copy(this.rot[arm.b]).multiply(q0.setFromEuler(e0.set(this.wrist[i], 0, s * -0.12)));
      const bend = this.curl + (1 - this.curl) * w;
      for (const f of this.fingers[i]) {
        this.rot[f.bone].copy(this.rot[f.parent]).multiply(q0.setFromAxisAngle(f.axis, f.base + bend * f.mid));
        this.hang(f.bone);
      }
      // ---- legs: the knee goes over the toes
      const leg = this.legs[i], foot = feet[i];
      this.hang(leg.a);
      this.pole.set(Math.sin(this.splay[i]), 0, Math.cos(this.splay[i])).applyQuaternion(foot.turn);
      v0.set(s * 0.28, 0.1, 1).applyQuaternion(this.rot[pel]);
      this.pole.lerp(v0, 0.45);
      this.limb(leg, this.ank[i], this.pole);
      this.rot[leg.e].copy(foot.turn);
      const toe = id[`${l}Toe0`];
      this.rot[toe].copy(foot.turn).multiply(q0.setFromAxisAngle(X, -foot.bend));
      this.hang(toe);
    }
  }

  /** Blend toward another set of bones by turning each joint, so that no bone changes length. */
  blend(from: Pose, w: number) {
    if (w <= 0) return;
    this.join(from, w);
    // half way, straight legs would poke through the ground at y = 0
    let low = 0;
    for (const [i, r] of this.solid) low = Math.min(low, this.pos[i].y - r);
    if (low < 0) for (const p of this.pos) p.y -= low;
  }
  private solid: [number, number][] = [];
  private join(from: Pose, w: number) {
    const pel = this.id.Pelvis;
    this.pos[pel].lerp(from.pos[pel], w);
    for (let i = 0; i < this.rot.length; i++) this.rot[i].slerp(from.rot[i], w);
    for (let i = 0; i < this.rot.length; i++) if (i !== pel) this.hang(i);
  }

  /** Hand the result to the drawn bones; `mirror` swaps left and right for a goofy rider. */
  write(bones: Object3D[], mirror: boolean) {
    for (let i = 0; i < bones.length; i++) {
      const b = bones[mirror ? this.other[i] : i], p = this.pos[i], q = this.rot[i];
      if (mirror) { b.position.set(-p.x, p.y, p.z); b.quaternion.set(q.x, -q.y, -q.z, q.w); }
      else { b.position.copy(p); b.quaternion.copy(q); }
    }
  }
  /** The reverse of write, for taking over a pose something else has made. */
  read(bones: Object3D[], mirror: boolean, to: Pose) {
    for (let i = 0; i < bones.length; i++) {
      const b = bones[mirror ? this.other[i] : i], p = to.pos[i], q = to.rot[i];
      p.copy(b.position); q.copy(b.quaternion);
      if (mirror) { p.x = -p.x; q.y = -q.y; q.z = -q.z; }
    }
  }
}

export class Pose {
  readonly pos: Vector3[];
  readonly rot: Quaternion[];
  constructor(count: number) {
    this.pos = Array.from({ length: count }, () => new Vector3());
    this.rot = Array.from({ length: count }, () => new Quaternion());
  }
}
export { Y as UP };

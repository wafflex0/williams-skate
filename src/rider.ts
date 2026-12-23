import * as THREE from 'three';
import type { Physics } from './physics';
import type { Skater } from './skater';
import { BoardModel } from './art/boardModel';
import { SkaterModel } from './art/skaterModel';
import { Animator } from './motion/animator';
import { Pose } from './motion/body';
import { Ragdoll } from './motion/ragdoll';
import { ramp } from './motion/springs';

const STANCE_KEY = 'williams-skate-stance';
const drawn = {
  hip: 'Pelvis', chest: 'Spine2', neck: 'Neck', head: 'Head', hipL: 'L_Thigh', hipR: 'R_Thigh', kneeL: 'L_Calf', kneeR: 'R_Calf', footL: 'L_Foot', footR: 'R_Foot',
  shL: 'L_UpperArm', shR: 'R_UpperArm', elL: 'L_Forearm', elR: 'R_Forearm', haL: 'L_Hand', haR: 'R_Hand',
} as const;
const v = new THREE.Vector3(), q = new THREE.Quaternion();

/** The visible skater and board: motion/ works out how they move, this puts it into the scene. */
export class Rider {
  readonly group = new THREE.Group();
  readonly motion: Animator;
  private boardModel = new BoardModel();
  private board = this.boardModel.group;
  private body = new SkaterModel();
  private bones = this.body.mesh.skeleton.bones;
  private rag: Ragdoll;
  private lying = new Pose(this.bones.length);
  private rising = false;
  private wheels: { o: THREE.Object3D; x: number; y: number }[];
  private wheelSpin = 0;
  private watch = new THREE.Vector3();
  private from = new THREE.Vector3();

  constructor(physics: Physics) {
    this.group.add(this.board, this.body.group);
    this.motion = new Animator(this.bones.map((b) => ({ name: b.name, rest: b.position })));
    this.rag = new Ragdoll(physics);
    this.wheels = this.boardModel.wheels.map((o) => { o.rotation.order = 'ZYX'; return { o, x: o.position.x, y: o.position.y }; });
    let stance: string | null = null;
    try { stance = new URLSearchParams(location.search).get('stance') ?? localStorage.getItem(STANCE_KEY); } catch { /* storage blocked */ }
    this.motion.goofy = stance === 'goofy';
  }

  /** Regular: left foot in front. Goofy: right foot in front. Remembered for the next visit. */
  get stance(): 'regular' | 'goofy' { return this.motion.goofy ? 'goofy' : 'regular'; }
  set stance(to: 'regular' | 'goofy') {
    this.motion.goofy = to === 'goofy';
    this.motion.cut();
    try { localStorage.setItem(STANCE_KEY, to); } catch { /* storage blocked */ }
  }

  /** Point the camera should watch. */
  focus(s: Skater): THREE.Vector3 {
    if (!this.rag.on) return this.watch.copy(s.pos);
    this.watch.copy(this.rag.p.hip);
    this.watch.y -= 0.25;
    return this.rising ? this.watch.lerp(s.pos, ramp(s.rise, 0, 0.8)) : this.watch;
  }

  update(s: Skater, dt: number) {
    if (s.mode === 'bail' && !s.runOut) return this.fall(s, dt);
    if (this.rag.on) { this.rag.on = this.rising = false; if (s.mode !== 'ground' || s.speed > 0.5) this.motion.cut(); }
    this.motion.update(s, dt);
    this.stand();
    this.motion.write(this.bones);
    this.showBoard(s, dt);
  }

  private stand() {
    this.group.position.copy(this.motion.pos);
    this.group.quaternion.copy(this.motion.rot);
  }

  private showBoard(s: Skater, dt: number) {
    const m = this.motion, side = m.goofy ? -1 : 1;
    this.board.position.copy(m.boardPos);
    this.board.quaternion.copy(m.boardRot);
    if (m.goofy) { this.board.position.x *= -1; this.board.quaternion.y *= -1; this.board.quaternion.z *= -1; }
    const flying = s.mode === 'air' || s.mode === 'bail';
    const along = -(s.vel.x * Math.sin(s.yaw) + s.vel.z * Math.cos(s.yaw));
    this.wheelSpin -= s.mode === 'grind' ? 0 : (along / 0.027) * dt * (flying ? 0.35 : 1);
    // Wheels stay on the ground while the deck tips over them, and the axles steer into the turn.
    const roll = s.mode === 'ground' ? -Math.asin(THREE.MathUtils.clamp(2 * (this.board.quaternion.z * this.board.quaternion.w), -0.4, 0.4)) : 0;
    const c = Math.cos(roll), n = Math.sin(roll);
    for (const w of this.wheels) {
      w.o.position.x = w.x * c - w.y * n;
      w.o.position.y = w.x * n + w.y * c;
      w.o.rotation.set(this.wheelSpin, m.tilt * side * (w.o.position.z < 0 ? 1 : -1), roll);
    }
  }

  // ---------------------------------------------------------------- falling

  private fall(s: Skater, dt: number) {
    const r = this.rag;
    if (!r.on) {
      this.group.updateMatrixWorld(true);
      for (const k in drawn) r.p[k as keyof typeof drawn].copy(this.bone(drawn[k as keyof typeof drawn]).position).applyMatrix4(this.group.matrixWorld);
      this.board.getWorldPosition(v);
      this.board.getWorldQuaternion(q);
      r.start(s, v, q);
      this.rising = false;
    }
    if (s.rise > 0) return this.getUp(s, dt);
    r.step(dt);
    s.fallenAt.copy(r.p.hip);
    s.fallen = true;
    this.group.position.set(0, 0, 0);
    this.group.quaternion.identity();
    this.body.apply(r.p, { feet: null, look: null, curl: 0.35 });
    this.board.position.copy(r.board);
    this.board.quaternion.copy(r.boardTurn);
  }
  private bone(name: string) { return this.bones[this.motion.body.bone(name)]; }

  /** From lying to crouching to standing on the board, which rolls back to him. */
  private getUp(s: Skater, dt: number) {
    const m = this.motion;
    if (!this.rising) {
      this.rising = true;
      m.cut();
      m.update(s, 0);
      this.stand();
      // the lying pose, seen from where he will stand
      q.copy(m.rot).invert();
      for (const b of this.bones) { b.position.sub(m.pos).applyQuaternion(q); b.quaternion.premultiply(q); }
      m.body.read(this.bones, m.goofy, this.lying);
      this.from.copy(this.rag.board).sub(m.pos).applyQuaternion(q);
      if (m.goofy) this.from.x *= -1;
    }
    m.rise(s, dt, s.rise);
    this.stand();
    m.body.blend(this.lying, 1 - ramp(s.rise, 0, 0.62));
    m.write(this.bones);
    m.boardPos.lerp(this.from, 1 - ramp(s.rise, 0.05, 0.55));
    this.showBoard(s, dt);
  }
}

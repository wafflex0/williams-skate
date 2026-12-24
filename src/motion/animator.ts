import { Quaternion, Vector3, type Object3D } from 'three';
import type { Skater } from '../skater';
import { tuning } from '../tuning';
import { Body, Foot, Pose, type RestBone } from './body';
import { add, C, mix, N, reverse, type Channels } from './channels';
import * as P from './poses';
import { clamp, Continuity, damp, lerp, PointOffset, ramp, smooth, Spring } from './springs';

const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);
/** Deck top above the wheels' contact, back wheels behind the middle, and ankle above the sole. */
export const DECK = 0.083;
const BOARD = 0.072, TRUCK = 0.215, SOLE = 0.1016;

/** Height of the grip above the flat middle, along the board: nose and tail turn up. */
export const kick = (z: number) => {
  const k = Math.max(0, Math.abs(z) - 0.265);
  return k < 0.05 ? ((k * k) / 0.1) * 0.4 : 0.01 + (k - 0.05) * 0.4;
};

const v0 = new Vector3(), v1 = new Vector3(), q0 = new Quaternion(), q1 = new Quaternion();

/**
 * Animates the skater from the state of the board controller: picks and mixes poses, keeps them continuous,
 * lets arms, chest and head follow through, holds the feet to deck or ground and solves the body.
 *
 * Everything is worked out for a regular rider in the board's own frame (nose -z). A goofy rider is the
 * mirror image.
 */
export class Animator {
  goofy = false;
  readonly body: Body;
  /** Board frame in the world, and the board's own movement in it (mirrored for goofy). */
  readonly pos = new Vector3();
  readonly rot = new Quaternion();
  readonly boardPos = new Vector3();
  readonly boardRot = new Quaternion();
  /** Steering of the trucks, for the wheels. */
  tilt = 0;
  readonly feet = [new Foot(), new Foot()];
  /** 0 on the deck, 1 clear of it. */
  readonly off = [0, 0];

  private T: Channels = new Float32Array(N);
  private A: Channels = new Float32Array(N);
  private flow = new Continuity();
  private follow: Spring[] = [];
  private leanS = new Spring(13, 0.85);
  private leanZ = new Spring(11, 0.8);
  private legs = new Spring(8.2, 0.62);
  private fold = new Spring(24, 0.9);
  private sway = new Spring(3.2, 0.35);
  private hand = [new Spring(20, 0.98), new Spring(20, 0.98)];
  private slip = [new PointOffset(), new PointOffset()];
  private ball = [new Vector3(), new Vector3()];
  private yaw = [0, 0];
  private heel = [0, 0];
  private yawOff = [0, 0];
  private heelOff = [0, 0];
  private free = [false, false];
  private started = false;
  private time = 0;
  private landings = 0;
  private lastVy = 0;
  private still = 0;
  private wobble = 0;
  // the pushing foot
  private side = 1;
  private phase = 0;
  private wasPushing = false;
  private chained = 0;
  private from = new Vector3();
  private fromYaw = 0;
  private plantTo = new Vector3();
  private planted = new Vector3();
  private down = false;
  private corr = new Vector3();
  private lifted = 1;
  private clipFoot = { x: 0, y: 0, z: 0 };
  private rest = 0;
  private brakeW = 0;
  private lean = new Quaternion();
  private at = new Vector3();
  private lastYaw = 0;
  private flipped = false;
  private yawSlip = 0;
  private yawSlipV = 0;
  /** Balls of the feet in the world, so that they survive a turn of the board's frame. */
  private ballWorld = [new Vector3(), new Vector3()];
  /** How fast each foot moves against the board. */
  private footGo = [new Vector3(), new Vector3()];
  // stepping off
  private stride = 0;
  private standing = [true, true];
  private boardAt = new Vector3();
  private boardGo = new Vector3();
  private apart = false;

  constructor(bones: RestBone[]) {
    this.body = new Body(bones);
    for (let i = 0; i < N; i++) this.follow.push(new Spring(0, 1));
    const set = (n: (keyof typeof C)[], f: number, d: number) => n.forEach((k) => { this.follow[C[k]] = new Spring(f, d); });
    set(['abF', 'flF', 'abB', 'flB'], 19, 0.62);
    set(['elF', 'elB', 'twF', 'twB'], 16, 0.60);
    set(['cYaw', 'cPitch', 'cRoll'], 30, 0.80);
    set(['lYaw', 'lPitch', 'lRoll'], 22, 0.90);
  }

  /** Forget the past: the skater was put somewhere else. */
  cut() { this.started = false; }

  private local(world: Vector3, out: Vector3) {
    out.copy(world).sub(this.pos).applyQuaternion(q1.copy(this.rot).invert());
    if (this.goofy) out.x = -out.x;
    return out;
  }
  private world(local: Vector3, out: Vector3) {
    out.copy(local);
    if (this.goofy) out.x = -out.x;
    return out.applyQuaternion(this.rot).add(this.pos);
  }

  update(s: Skater, dt: number) {
    const T = this.T;
    this.place(s, dt);
    const jumped = !this.started;
    if (jumped) {
      this.flow.reset();
      for (const f of [this.leanS, this.leanZ, this.legs, this.fold, this.sway, ...this.hand]) f.reset();
      this.landings = s.landings; this.lastVy = s.vel.y; this.wasPushing = false; this.phase = 0; this.chained = 0; this.rest = this.brakeW = this.still = 0;
      this.free[0] = this.free[1] = false;
      for (let i = 0; i < 2; i++) { this.slip[i].catch(0, 0, 0); this.yawOff[i] = this.heelOff[i] = 0; }
    }
    this.time += dt;
    const m = this.goofy ? -1 : 1, d = s.dir, speed = s.speed, air = s.mode === 'air';
    /** Turning seen by the rider: + opens toward the travel. */
    const spin = (air ? s.spinRate : s.turnRate) * d * m;

    if (s.mode === 'bail' && s.runOut) return this.stepOff(s, T, dt);
    if (this.apart) { this.apart = false; this.free[0] = this.free[1] = true; }
    this.target(s, T, spin, speed, dt);
    if (d === -1) reverse(T);
    this.look(s, T);
    this.flow.apply(T, air || s.snap > 0 ? 19 : 12.5, dt);
    for (let i = 0; i < N; i++) {
      const f = this.follow[i];
      if (f.freq === 0) continue;
      if (jumped) f.reset(T[i]); else if (dt > 0) f.step(T[i], dt);
      T[i] = f.x;
    }

    this.giveWay(s, T, dt);
    this.balance(s, T, spin, dt);
    this.moveBoard(s, T);
    for (let i = 0; i < 2; i++) this.placeFoot(i, s, T, dt, jumped);
    this.at.set(T[C.hx], T[C.hy] + DECK + SOLE + T[C.bLift] * 0.45, T[C.hz]);
    this.at.applyQuaternion(this.lean);
    this.reach(s, dt);
    this.body.solve(T, this.at, this.lean, this.feet);
    this.lastVy = s.vel.y;
    this.started = true;
  }

  /** Standing up from a crouch over the board; the caller blends in from the ground. */
  rise(s: Skater, dt: number, t: number) {
    this.rising = 1 - ramp(t, 0.42, 1);
    this.update(s, dt);
    this.rising = 0;
  }
  private rising = 0;
  private upright = 0;

  private place(s: Skater, dt: number) {
    if (this.started && this.pos.distanceToSquared(s.pos) > 2.2 * 2.2) this.started = false;
    // The controller squares the board up at once when it lands or leaves a slide; the eye should see it turn.
    const turned = Math.atan2(Math.sin(s.yaw - this.lastYaw), Math.cos(s.yaw - this.lastYaw));
    this.lastYaw = s.yaw;
    if (!this.started) this.yawSlip = this.yawSlipV = 0;
    this.flipped = this.started && Math.abs(turned) > 2;
    if (this.flipped) { this.flow.shift(C.pYaw, turned > 0 ? 2 * Math.PI - turned : -turned); this.follow[C.lYaw].x -= turned; }
    else if (this.started && Math.abs(turned) > Math.max(0.05, 13 * dt)) { this.yawSlip -= turned; this.yawSlipV = 0; }
    const e = Math.exp(-12 * dt), k = this.yawSlipV + 12 * this.yawSlip;
    this.yawSlip = (this.yawSlip + k * dt) * e; this.yawSlipV = (this.yawSlipV - 12 * k * dt) * e;
    const yaw = s.yaw + this.yawSlip;
    v0.set(-Math.sin(yaw), 0, -Math.cos(yaw)).addScaledVector(s.up, Math.sin(yaw) * s.up.x + Math.cos(yaw) * s.up.z).normalize();
    v1.crossVectors(v0, s.up); // right
    this.pos.copy(s.pos);
    basis(v1, s.up, v0.negate(), this.rot);
  }

  // ---------------------------------------------------------------- which pose

  private target(s: Skater, T: Channels, spin: number, speed: number, dt: number) {
    const A = this.A, t = this.time;
    if (s.mode === 'air') return this.airTarget(s, T, spin);
    T.set(P.ROLL);
    if (s.mode === 'grind') {
      T.set(s.slide ? P.SLIDE : P.GRIND);
      const b = s.balance * (this.goofy ? -1 : 1) * (s.slide ? 1 : s.dir);
      T[C.abF] += b * 0.45; T[C.abB] -= b * 0.45; T[C.cRoll] += b * 0.18; T[C.hx] += s.slide ? 0 : b * 0.05;
      const w1 = Math.sin(t * 5.1) * 0.6 + Math.sin(t * 8.3 + 1) * 0.4, w2 = Math.sin(t * 4.3 + 1) * 0.6 + Math.sin(t * 7.1) * 0.4;
      T[C.flF] += w1 * 0.16; T[C.flB] += w2 * 0.16; T[C.abF] += w2 * 0.10; T[C.abB] -= w2 * 0.10; T[C.hy] += w1 * 0.012; T[C.cRoll] += w1 * 0.03; T[C.hz] += w2 * 0.012;
      T[C.bLift] = s.slide ? 0.002 - BOARD : -0.013;
      T[C.bRoll] = s.slide ? 0 : b * 0.05;
      if (s.slide) T[C.bPitch] = -b * 0.05;
      mix(T, P.CROUCH, smooth(s.charge) * 0.7);
      T[C.szF] = lerp(P.SLIDE[C.szF], P.CROUCH[C.szF], smooth(s.charge) * 0.7);
      return;
    }
    mix(T, P.TALL, 1 - ramp(speed, 0.4, 3.2));
    mix(T, P.FAST, ramp(speed, 5.6, 11) * 0.95);

    // carving
    const g = Math.atan2(spin * speed, tuning.gravity) / 0.56;
    add(T, P.HEELSIDE, smooth(g) * (s.pushing ? 0.4 : 1));
    add(T, P.TOESIDE, smooth(-g) * (s.pushing ? 0.4 : 1));
    T[C.cYaw] += clamp(spin * 0.05, -0.16, 0.16);

    // small, never repeating corrections, breathing, and the odd shift of weight
    const calm = (1 - s.charge * 0.8) * (1.5 + 0.7 * ramp(speed, 4, 10));
    const n1 = Math.sin(t * 1.31) * 0.6 + Math.sin(t * 2.17 + 1.3) * 0.4, n2 = Math.sin(t * 1.73 + 0.7) * 0.6 + Math.sin(t * 0.83 + 2.1) * 0.4;
    T[C.hz] += n2 * 0.012 * calm; T[C.hx] += n1 * 0.010 * calm; T[C.hy] += n2 * 0.006 * calm;
    T[C.cPitch] += Math.sin(t * 1.7) * 0.014 + n1 * 0.02 * calm; T[C.cYaw] += n2 * 0.05 * calm; T[C.cRoll] += n1 * 0.025 * calm;
    T[C.abF] += (n1 * 0.06 + 0.03) * calm; T[C.abB] -= (n1 * 0.06 - 0.03) * calm; T[C.flF] += n2 * 0.08 * calm; T[C.flB] -= Math.sin(t * 1.9) * 0.07 * calm;
    T[C.lYaw] += Math.sin(t * 0.47) * 0.06; T[C.bRoll] = n1 * 0.012;

    if (s.kickTurn > 0) {
      const k = Math.sin(s.kickTurn * Math.PI);
      T[C.bPitch] = 0.25 * smooth(k * 1.4); T[C.hz] += 0.085 * k; T[C.hy] -= 0.05 * k; T[C.szB] += 0.06; T[C.cYaw] += Math.sign(spin) * 0.35 * Math.cos(s.kickTurn * Math.PI * 0.9);
      T[C.abF] += 0.45 * k; T[C.abB] += 0.4 * k; T[C.flF] += Math.sign(spin) * -0.3 * k;
    }
    if (s.manual) {
      const b = s.balance;
      T.set(P.MANUAL);
      T[C.bPitch] = 0.25 - b * 0.13; T[C.hz] -= b * 0.07; T[C.cPitch] += b * 0.10; T[C.flF] -= b * 0.5; T[C.flB] += b * 0.4;
      T[C.abF] += Math.sin(t * 6.1) * 0.07; T[C.abB] += Math.sin(t * 5.3 + 2) * 0.07;
      add(T, P.HEELSIDE, smooth(g) * 0.4); add(T, P.TOESIDE, smooth(-g) * 0.4);
    }

    // foot on the ground: braking, or waiting
    this.brakeW = damp(this.brakeW, s.braking && (speed > 0.25 || this.brakeW > 0.3) ? 1 : 0, s.braking ? 11 : 9, dt);
    this.still = speed < 0.2 && !s.pushing && s.charge === 0 && s.snap === 0 && s.kickTurn === 0 ? this.still + dt : 0;
    this.rest = damp(this.rest, this.still > (s.braking ? 0.05 : 2.5) ? 1 : 0, this.still > 0 ? 6 : 14, dt);
    mix(T, P.BRAKE, smooth(this.brakeW));
    mix(T, P.REST, smooth(this.rest) * (speed < 0.3 ? 1 : 0));

    mix(T, P.SQUAT, this.rising);

    this.push(s, T, A);

    // wind-up and release
    if (s.charge > 0 || s.snap > 0) {
      mix(T, P.CROUCH, smooth(s.charge) * (1 - 0.1 * Math.sin(Math.min(1, s.charge) * Math.PI)));
      if (s.charge >= 1) T[C.hy] += Math.sin(t * 5) * 0.004;
      if (s.snap > 0) {
        if (s.charge < 0.5) mix(T, P.CROUCH, Math.sin(s.snap * Math.PI) * 0.45);
        mix(T, P.SNAP, smooth(s.snap));
        T[C.szB] = lerp(T[C.szB], P.CROUCH[C.szB], smooth(s.snap * 2));
        T[C.bPitch] = 0.50 * s.snap * s.snap;
      }
    }
  }

  private airTarget(s: Skater, T: Channels, spin: number) {
    const a = s.airTime, whole = Math.max(0.12, a + s.airLeft), u = a / whole, high = clamp(whole / 0.62, 0.45, 1);
    if (s.popped) {
      T.set(P.SNAP);
      const up = smooth(a / (0.38 * whole));
      mix(T, P.TUCK, up);
      if (high < 1) T[C.hy] += (1 - high) * 0.16 * up;
      // Tail down, nose up; then the front foot drags forward and levels the board.
      const rise = 0.50 + 0.17 * ramp(a, 0, 0.035), level = ramp(a, 0.045, Math.max(0.16, 0.40 * whole));
      T[C.bPitch] = rise * (1 - level) * (0.7 + 0.3 * high) - 0.07 * Math.sin(clamp((u - 0.38) / 0.4, 0, 1) * Math.PI);
      T[C.bLift] = 0.085 * high * ramp(u, 0.08, 0.42) * (1 - ramp(u, 0.62, 0.97));
      T[C.syF] = 0;
      // the front knee pulls up first, then the back foot follows the tail
      T[C.pRoll] += 0.14 * (1 - level) * ramp(a, 0, 0.05);
    } else {
      T.set(P.ROLL);
      mix(T, P.FLOAT, ramp(a, 0.02, 0.22));
      T[C.bPitch] = 0.05 * ramp(a, 0.05, 0.25);
    }
    mix(T, P.REACH, ramp(u, 0.55, 0.96) * (s.grab ? 0 : 1));

    if (s.flip) {
      const f = s.flip.t, on = Math.sin(clamp(f / 0.95, 0, 1) * Math.PI), first = Math.sin(clamp(f / 0.6, 0, 1) * Math.PI);
      T[C.hy] += 0.03 * on;
      T[C.syB] = 0.118 * smooth(on * 1.6); T[C.syF] = 0.118 * smooth(on * 1.6); T[C.bLift] += 0.05 * on;
      T[C.abF] += 0.12 * on; T[C.abB] += 0.12 * on;
      if (s.flip.name === 'Pop Shove-it') { T[C.szB] += 0.02 * on; T[C.sxB] -= 0.09 * first; T[C.srB] += 0.25 * first; T[C.syF] += 0.02 * on; }
      else {
        const w = s.flip.name === 'Kickflip' ? -1 : 1; // off the heel edge, or out over the toe edge
        T[C.sxF] += (w < 0 ? -0.17 : 0.12) * first; T[C.szF] -= 0.075 * first; T[C.syF] += 0.05 * first; T[C.srF] += (w < 0 ? 0.35 : -0.25) * first;
        T[C.hx] += 0.015 * on;
      }
      T[C.lPitch] += 0.1 * on;
    }
    if (s.grab) {
      T.set(s.grab === 'Indy' ? P.INDY : P.MELON);
      T[C.bLift] = 0.10; T[C.bRoll] = s.grab === 'Indy' ? -0.10 : 0.14; T[C.bPitch] = 0.10;
    }
    // the shoulders start a spin, the legs catch up
    T[C.cYaw] += clamp(spin * 0.10, -0.55, 0.55) * (1 - 0.5 * u);
    T[C.pYaw] += clamp(spin * 0.03, -0.2, 0.2);
  }

  /** Eyes on where he is going, whichever way the board points. */
  private look(s: Skater, T: Channels) {
    v0.set(s.vel.x, 0, s.vel.z);
    const sp = v0.length();
    let to = T[C.lYaw];
    if (sp > 0.5) {
      v0.applyQuaternion(q0.copy(this.rot).invert());
      let yaw = Math.atan2(-v0.z, this.goofy ? -v0.x : v0.x);
      const mid = T[C.pYaw] + T[C.cYaw];
      yaw = mid + clamp(Math.atan2(Math.sin(yaw - mid), Math.cos(yaw - mid)), -1.15, 1.15);
      to = lerp(to, yaw, ramp(sp, 0.5, 1.8) * 0.8);
    }
    to += clamp((s.mode === 'air' ? s.spinRate * 0.09 : s.turnRate * 0.20) * (this.goofy ? -1 : 1), -0.5, 0.5);
    T[C.lYaw] = to;
  }

  // ---------------------------------------------------------------- weight

  /** Legs as a spring: landings, bumps and dips push into them; hips, waist and arms fold along. */
  private giveWay(s: Skater, T: Channels, dt: number) {
    if (s.landings !== this.landings) {
      this.landings = s.landings;
      this.legs.v -= clamp(s.impact, 0, 7.5) * 0.98;
      this.wobble = clamp((s.crooked - 8) / 40, 0, 1);
      this.sway.v += this.wobble * 2.6 * (s.landings % 2 ? 1 : -1);
    } else if (s.mode === 'ground' && dt > 0) {
      const kick = s.vel.y - this.lastVy;
      if (Math.abs(kick) > 0.02 && Math.abs(kick) < 3) this.legs.v -= kick * 0.45;
    }
    if (dt > 0) this.legs.step(0, dt);
    const lowest = 0.34 - T[C.hy];
    const x = Math.max(Math.min(0, lowest), this.legs.x);
    T[C.hy] += x;
    // the trunk folds a moment after the knees
    add(T, P.ABSORB, -(dt > 0 ? this.fold.step(x, dt) : this.fold.x));
    T[C.hy] = Math.max(0.30, T[C.hy]);
    const w = this.sway.step(0, Math.max(dt, 1e-6));
    T[C.cRoll] += w * 0.35; T[C.abF] += w * 0.8; T[C.abB] -= w * 0.8;
  }

  /** The whole body leans from the ankles against the pull of the curve, and stands up toward true vertical on slopes. */
  private balance(s: Skater, T: Channels, spin: number, dt: number) {
    const m = this.goofy ? -1 : 1, ground = s.mode === 'ground';
    let to = ground ? Math.atan2(spin * s.speed, tuning.gravity) * 0.95 : s.mode === 'air' ? clamp(spin * 0.02, -0.12, 0.12) : 0;
    let fore = 0;
    if (s.mode === 'grind') {
      const b = -s.balance * m;
      if (s.slide) fore = b * 0.30; else to = b * 0.32;
    }
    if (s.mode === 'ground' && s.braking && s.speed > 0.3) fore = (0.12 + 0.012 * Math.min(s.speed, 12)) * s.dir;
    if (dt > 0) { this.leanS.step(to, dt); this.leanZ.step(fore, dt); }
    const l = this.leanS.x + Math.sin(this.time * 1.31) * 0.008;
    this.lean.setFromAxisAngle(Z, l).multiply(q0.setFromAxisAngle(X, this.leanZ.x));
    // uphill of the slope: part of the way from the ground's normal to the vertical
    v0.copy(UP).applyQuaternion(q0.copy(this.rot).invert());
    if (this.goofy) v0.x = -v0.x;
    // (rolling freely down a ramp, balance is square to the ramp)
    const share = (s.pushing ? 0.7 : lerp(0.7, 0.2, ramp(s.speed, 0.4, 4))) * (1 - ramp(1 - v0.y, 0.03, 0.18));
    this.upright = dt > 0 ? damp(this.upright, share, 8, dt) : share;
    q0.setFromUnitVectors(UP, v0);
    this.lean.premultiply(q1.identity().slerp(q0, this.upright));
    // the deck tips on its trucks into the turn
    if (ground) T[C.bRoll] += clamp(l * 0.30, -0.15, 0.15);
    this.tilt = damp(this.tilt, ground ? clamp(l * 0.22, -0.11, 0.11) : 0, 20, dt);
    this.hipsAcross(T, l);
  }
  /** In a hard lean the hips go further in than the head. */
  private hipsAcross(T: Channels, l: number) { T[C.cRoll] += l * 0.28; T[C.hx] -= Math.sin(l) * 0.03; }

  // ---------------------------------------------------------------- board

  private moveBoard(s: Skater, T: Channels) {
    const pitch = T[C.bPitch];
    // the board tips about the wheels at the end that stays down
    this.boardPos.set(0, BOARD + T[C.bLift] + Math.abs(Math.sin(pitch)) * TRUCK, 0);
    this.boardRot.setFromAxisAngle(X, pitch);
    let roll = T[C.bRoll], shove = 0;
    if (s.flip) {
      const f = ramp(s.flip.t, s.flip.name === 'Pop Shove-it' ? 0.02 : 0.10, 0.90);
      if (s.flip.name === 'Pop Shove-it') shove = f * Math.PI;
      else roll += f * Math.PI * 2 * (s.flip.name === 'Kickflip' ? 1 : -1);
    }
    if (shove) this.boardRot.multiply(q0.setFromAxisAngle(UP, shove));
    this.boardRot.multiply(q0.setFromAxisAngle(Z, roll));
  }

  // ---------------------------------------------------------------- feet

  /** Pose for the push, and the phase bookkeeping. */
  private push(s: Skater, T: Channels, A: Channels) {
    if (s.pushing && (!this.wasPushing || s.pushPhase < this.phase - 0.3)) {
      this.chained = this.wasPushing ? 1 : 0;
      this.side = s.dir === 1 ? 1 : 0;
      this.from.copy(this.ball[this.side]);
      this.fromYaw = this.yaw[this.side];
      this.lifted = 1;
      const gain = tuning.pushKick * Math.max(0, 1 - (s.speed / tuning.pushTopSpeed) ** 1.6);
      const stay = clamp(tuning.pushSweep / (s.speed + gain / 2 + 0.01), 0.15, 0.34);
      const sweep = (s.speed + gain / 2) * stay;
      this.plantTo.set(0.178, 0, clamp(0.50 - sweep, -0.40, 0.08) * s.dir);
    }
    this.wasPushing = s.pushing;
    this.phase = s.pushPhase;
    if (!s.pushing) return;
    const p = s.pushPhase, t = this.warp(s);
    samplePushInto(t, A, this.clipFoot);
    A[C.abF] *= 1.1; A[C.flB] *= 1.12; A[C.hy] -= 0.045 * ramp(s.speed, 2.5, 5.5) * Math.sin(clamp(t / 0.8, 0, 1) * Math.PI);
    // straight into another push: glide on the front leg, arm coming back
    if (s.pushChain) { samplePushInto(0.02, this.B, this.spare); mix(A, this.B, ramp(t, 0.60, 0.95)); }
    A[C.szB] = T[C.szB]; A[C.sxB] = T[C.sxB]; A[C.srB] = T[C.srB]; A[C.bPitch] = 0; A[C.bLift] = 0; A[C.bRoll] = T[C.bRoll];
    A[C.syF] = A[C.syB] = 0;
    const w = (this.chained ? 1 : ramp(p, 0, 0.12)) * (s.pushChain ? 1 : 1 - ramp(t, 0.80, 1));
    mix(T, A, w);
  }
  private B: Channels = new Float32Array(N);
  private spare = { x: 0, y: 0, z: 0 };
  /** Clip time for the push phase: the ground contact of the clip lasts from 0.2 to 0.47. */
  private warp(s: Skater) {
    const p = s.pushPhase, c = s.pushContact;
    return p < 0.2 ? p : p < 0.2 + c ? 0.2 + ((p - 0.2) / c) * 0.27 : 0.47 + ((p - 0.2 - c) / (0.8 - c)) * 0.53;
  }

  private placeFoot(i: number, s: Skater, T: Channels, dt: number, jumped: boolean) {
    const f = this.feet[i], ball = this.ball[i], o = i ? C.sxB - C.sxF : 0;
    const x = T[C.sxF + o], z = T[C.szF + o], y = T[C.syF + o], trailing = i === (s.dir === 1 ? 1 : 0);
    if (this.flipped) this.local(this.ballWorld[i], v0); else v0.copy(ball);
    const lead = v0.x, leadY = v0.y, leadZ = v0.z, yawWas = this.yaw[i], heelWas = this.heel[i];

    this.slip[i].step(24, dt);
    // ---- on the deck
    const flat = q1.setFromAxisAngle(X, T[C.bPitch]); // the board without its spin
    const deckQ = q0.copy(s.flip ? flat : this.boardRot);
    const slope = -Math.sign(z) * 0.36 * ramp(Math.abs(z), 0.26, 0.35);
    v0.set(x, 0.011 + kick(z) + y, z).applyQuaternion(deckQ).add(this.boardPos);
    let on = 1, yaw = T[C.srF + o], heel = 0, free = false;
    ball.copy(v0);
    v1.copy(v0); // deck spot

    // ---- on the ground or on its way there
    if (s.pushing && i === this.side && s.mode === 'ground') {
      free = true;
      on = this.pushFoot(s, ball, dt);
      yaw = lerp(this.pushYaw * s.dir, yaw, on); heel = this.pushHeel * (1 - on);
    } else if (trailing && s.mode === 'ground' && (this.brakeW > 0.01 || this.rest > 0.01)) {
      const w = smooth(Math.max(this.brakeW, this.rest)), back = s.dir;
      v0.set(0.185, 0.004 + 0.012 * this.brakeW * Math.abs(Math.sin(this.time * 31)) * ramp(s.speed, 0.3, 2), lerp(0.02, 0.05, this.brakeW) * back);
      ball.lerp(v0, w);
      ball.y += Math.sin(w * Math.PI) * 0.055;
      yaw = lerp(yaw, 1.15 * back, w); on = 1 - w; heel = 0.10 * this.brakeW;
    }
    if ((free !== this.free[i] || (free && this.turned)) && !jumped) {
      // changed what it follows: carry on from where it was
      this.slip[i].catch(lead - ball.x, leadY - ball.y, leadZ - ball.z);
      const v = this.footGo[i];
      this.slip[i].push(v.x, v.y, v.z);
      this.yawOff[i] = yawWas - yaw; this.heelOff[i] = heelWas - heel;
    }
    this.free[i] = free;
    if (free) this.turned = false;
    const fade = Math.exp(-16 * dt);
    this.yawOff[i] *= fade; this.heelOff[i] *= fade;
    if (!(free && this.down)) { ball.x += this.slip[i].x; ball.y += this.slip[i].y; ball.z += this.slip[i].z; }
    yaw += this.yawOff[i]; heel += this.heelOff[i];
    this.yaw[i] = yaw; this.heel[i] = heel;
    this.off[i] = 1 - on;

    q1.identity().slerp(deckQ, on);
    if (slope && on > 0) q1.multiply(q0.setFromAxisAngle(X, slope * on * clamp(1 - y / 0.05, 0, 1)));
    f.ball.copy(ball);
    if (dt > 0) this.footGo[i].set(ball.x - lead, ball.y - leadY, ball.z - leadZ).divideScalar(dt).clampLength(0, 7);
    this.world(ball, this.ballWorld[i]);
    let edge = 0;
    if (s.mode === 'air' && s.popped && i === (s.dir === 1 ? 0 : 1)) edge = 0.30 * Math.sin(clamp(s.airTime / 0.26, 0, 1) * Math.PI); // drags on the side of the shoe
    this.body.footTurn(i, q2.copy(q1), yaw, heel, i ? -edge : edge, f.turn);
    f.bend = Math.max(0, heel) * (this.down && free ? 1 : 0.55);
    f.firm = free && !this.down ? 0 : on > 0.5 || (free && this.down) ? 1 : 0;
  }
  private swingChain = false;
  private turned = false;
  private pushYaw = 0;
  private pushHeel = 0;

  /** Moves the pushing foot; returns how far it is back on the deck. */
  private pushFoot(s: Skater, ball: Vector3, dt: number): number {
    const p = s.pushPhase, t = this.warp(s), d = s.dir;
    if (p < 0.2) {
      this.down = false;
      const u = p / 0.2, a = smooth(u);
      ball.set(lerp(this.from.x, this.plantTo.x, smooth(u * 1.35)), 0, 0);
      // comes back already moving with the ground, so it does not skid when it touches
      const u2 = u * u, u3 = u2 * u;
      ball.z = lerp(this.from.z, this.plantTo.z, a) + (u3 - u2) * s.speed * 0.2 * tuning.pushCycle * d;
      ball.y = lerp(this.from.y, 0, a) + Math.sin(u * Math.PI) * 0.035;
      this.pushYaw = lerp(this.fromYaw * d, 1.42, smooth(u * 1.2));
      this.pushHeel = -0.10 * Math.sin(u * Math.PI);
      this.lifted = 1;
      return 0;
    }
    const u = (p - 0.2) / s.pushContact;
    if (u < 1) {
      if (!this.down) { this.down = true; ball.set(this.plantTo.x, 0, this.plantTo.z); this.world(ball, this.planted); }
      this.local(this.planted, ball);
      this.pushYaw = 1.42;
      this.pushHeel = 0.95 * smooth((u - 0.25) / 0.75);
      this.lifted = 0;
      return 0;
    }
    // swing: the clip's path, joined on where the foot left the ground
    const toe = 0.134, cz = this.clipFoot.z - toe * 0.75, cy = Math.max(0.0, this.clipFoot.y + DECK + 0.03);
    if (this.down) {
      this.down = false;
      this.local(this.planted, v0);
      this.corr.set(v0.x - this.clipFoot.x, v0.y - cy, v0.z * d - cz);
      this.slip[this.side].catch(0, 0, 0);
      this.slip[this.side].push(0, 0, (s.speed - 0.8) * d);
      this.swingChain = s.pushChain;
    }
    if (s.pushChain !== this.swingChain) { this.swingChain = s.pushChain; this.turned = true; }
    this.lifted = Math.min(1, this.lifted + dt / 0.26);
    const k = 1 - smooth(this.lifted);
    ball.set(this.clipFoot.x + this.corr.x * k, cy + this.corr.y * k, (cz + this.corr.z * k) * d);
    this.pushHeel = lerp(0.95, 0, smooth((t - 0.50) / 0.32)) + 0.18 * Math.sin(clamp((t - 0.47) / 0.2, 0, 1) * Math.PI);
    this.pushYaw = 1.42;
    if (s.pushChain) {
      // hangs beside the board, ready to reach again
      const w = smooth((t - 0.62) / 0.34);
      v0.set(0.165, 0.075, -0.02 * d);
      ball.lerp(v0, w);
      return 0;
    }
    const w = smooth((t - 0.60) / 0.24);
    v0.copy(v1); v0.y += 0.07 * Math.sin(w * Math.PI);
    ball.lerp(v0, w);
    ball.y = Math.max(ball.y, w > 0.3 ? v1.y : 0);
    return w;
  }

  // ---------------------------------------------------------------- stepping off

  /** Too slow to fall: jumps off, runs it out, and steps back on when the board has rolled back. */
  private stepOff(s: Skater, T: Channels, dt: number) {
    const t = s.bailT, speed = Math.hypot(s.vel.x, s.vel.z), shock = 1 - ramp(t, 0.05, 0.75), run = ramp(speed, 0.2, 2.2);
    if (!this.apart) {
      this.apart = true;
      this.world(this.boardPos, this.boardAt);
      this.boardGo.copy(s.vel).setY(0).multiplyScalar(1.15);
      // he goes off over the toe edge, the board shoots out the other way
      v0.set(this.goofy ? 1 : -1, 0, 0).applyQuaternion(this.rot);
      this.boardGo.addScaledVector(v0, 1.3);
      this.stride = 0;
      const first = s.dir === 1 ? 1 : 0;
      this.standing[first] = false; this.standing[1 - first] = true;
      this.planted2[first].copy(this.ballWorld[first]);
    }
    // ---- gait: each foot is down for half of its cycle
    const rate = lerp(1.15, 1.75, run);
    this.stride += rate * dt * (speed > 0.25 || !this.standing[0] || !this.standing[1] ? 1 : 0);
    const swingArm = Math.sin(this.stride * Math.PI * 2) * run;
    T.set(P.TALL);
    T[C.pYaw] = 1.40; T[C.cYaw] = 0.05 + swingArm * 0.18; T[C.lYaw] = 1.5; T[C.lPitch] = 0.25 * shock;
    T[C.hx] = 0; T[C.hz] = -0.06 * run; T[C.hy] = 0.70 - DECK - 0.09 * shock + Math.abs(swingArm) * 0.03;
    T[C.pPitch] = 0.10 + 0.34 * shock + 0.08 * run; T[C.cPitch] = 0.10 + 0.24 * shock;
    T[C.abF] = 0.18 + 0.95 * shock + 0.2 * shock * Math.sin(t * 17); T[C.abB] = 0.18 + 0.85 * shock + 0.25 * shock * Math.sin(t * 15 + 2);
    T[C.flF] = -swingArm * 0.7 + 0.4 * shock; T[C.flB] = swingArm * 0.7 + 0.3 * shock; T[C.elF] = T[C.elB] = 0.5 + 0.5 * run;
    if (s.dir === -1) reverse(T);
    this.flow.apply(T, 13, dt);
    for (let i = 0; i < N; i++) if (this.follow[i].freq) { if (dt > 0) this.follow[i].step(T[i], dt); T[i] = this.follow[i].x; }
    this.giveWay(s, T, dt);
    this.leanS.step(0, dt); this.leanZ.step(0, dt);
    this.lean.setFromAxisAngle(Z, this.leanS.x).multiply(q0.setFromAxisAngle(X, this.leanZ.x));

    // ---- feet
    const go = -s.dir; // travel along the board's z
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], ball = this.ball[i], c = this.stride + (i === (s.dir === 1 ? 1 : 0) ? 0 : 0.5), ph = c - Math.floor(c), across = (i ? 1 : -1) * 0.09 * s.dir;
      let heel = 0;
      if (ph < 0.5 && !this.standing[i]) {
        const u = ph / 0.5, a = smooth(u);
        const ahead = go * (speed * 0.25 / rate + 0.10 * run + 0.08) - 0.134 * go * 0.5;
        this.local(this.planted2[i], v0);
        ball.set(lerp(v0.x, across, a), lerp(v0.y, 0, a) + Math.sin(u * Math.PI) * (0.07 + 0.12 * run), lerp(v0.z, ahead, a));
        heel = 0.7 * Math.sin(clamp(u * 1.4, 0, 1) * Math.PI) * run;
        if (u > 0.96) this.standing[i] = true;
        this.world(ball, this.ballWorld[i]);
        if (this.standing[i]) { v0.copy(ball).setY(0); this.world(v0, this.ballWorld[i]); }
      } else {
        this.local(this.ballWorld[i], ball);
        ball.y = damp(ball.y, 0, 14, dt);
        this.world(ball, this.ballWorld[i]);
        heel = 0.8 * ramp(ph, 0.72, 1) * run;
        if (ph > 0.96 && speed > 0.25) { this.standing[i] = false; this.planted2[i].copy(this.ballWorld[i]); this.stride += 0.0; }
      }
      const k = Math.exp(-14 * dt);
      this.yaw[i] = lerp(1.45 * s.dir, this.yaw[i], k); this.heel[i] = lerp(heel, this.heel[i], Math.exp(-30 * dt));
      this.free[i] = true; this.off[i] = 1;
      f.ball.copy(ball); f.bend = this.heel[i] * 0.8; f.firm = this.standing[i] ? 0.6 : 0;
      this.body.footTurn(i, q2.identity(), this.yaw[i], this.heel[i], 0, f.turn);
    }
    // ---- the board rolls on alone, then comes back
    const back = ramp(t, tuning.runOutTime - 0.5, tuning.runOutTime - 0.02);
    this.boardGo.multiplyScalar(Math.exp(-1.6 * dt));
    this.boardAt.addScaledVector(this.boardGo, dt);
    this.boardAt.y = damp(this.boardAt.y, s.pos.y + BOARD, 14, dt);
    this.local(this.boardAt, this.boardPos);
    v0.set(0, BOARD, 0);
    this.boardPos.lerp(v0, back);
    this.boardRot.slerp(q0.identity(), 1 - Math.exp(-10 * dt));
    this.tilt = damp(this.tilt, 0, 10, dt);

    this.at.set(T[C.hx], T[C.hy] + DECK + SOLE, T[C.hz]).applyQuaternion(this.lean);
    this.reach(s, dt);
    this.body.solve(T, this.at, this.lean, this.feet);
    this.lastVy = 0;
    this.started = true;
  }
  private planted2 = [new Vector3(), new Vector3()];

  // ---------------------------------------------------------------- hands

  private reach(s: Skater, dt: number) {
    const b = this.body, nose = s.dir === 1;
    // Indy: trailing hand on the toe edge between the feet. Melon: leading hand on the heel edge.
    const hands = this.hand, which = s.grab === 'Indy' ? (nose ? 1 : 0) : s.grab === 'Melon' ? (nose ? 0 : 1) : -1;
    for (let i = 0; i < 2; i++) {
      hands[i].step(which === i ? 1 : 0, dt);
      b.grabW[i] = clamp(hands[i].x, 0, 1);
      if (which === i) this.edge[i] = s.grab === 'Indy' ? 1 : -1;
      if (b.grabW[i] <= 0) continue;
      const e = this.edge[i];
      // the wrist sits a hand's length outside the rail
      b.grab[i].set(e * 0.155, 0.055, (e > 0 ? 0.03 : -0.02) * s.dir).applyQuaternion(this.boardRot).add(this.boardPos);
    }
    b.curl = 0.40 + 0.05 * Math.sin(this.time * 0.9);
    for (let i = 0; i < 2; i++) b.wrist[i] = -0.12 + clamp(this.follow[C.flF + i * 4].v * -0.05, -0.35, 0.35);
  }
  private edge = [1, -1];

  write(bones: Object3D[]) { this.body.write(bones, this.goofy); }
}

const samplePushInto = P.samplePush;
const q2 = new Quaternion();
/** Rotation from three axes, without a matrix object per call. */
function basis(x: Vector3, y: Vector3, z: Vector3, out: Quaternion) {
  const t = x.x + y.y + z.z;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    out.set((y.z - z.y) * s, (z.x - x.z) * s, (x.y - y.x) * s, 0.25 / s);
  } else if (x.x > y.y && x.x > z.z) {
    const s = 2 * Math.sqrt(1 + x.x - y.y - z.z);
    out.set(0.25 * s, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s);
  } else if (y.y > z.z) {
    const s = 2 * Math.sqrt(1 + y.y - x.x - z.z);
    out.set((y.x + x.y) / s, 0.25 * s, (z.y + y.z) / s, (z.x - x.z) / s);
  } else {
    const s = 2 * Math.sqrt(1 + z.z - x.x - y.y);
    out.set((z.x + x.z) / s, (z.y + y.z) / s, 0.25 * s, (x.y - y.x) / s);
  }
  return out.normalize();
}
export { Pose };

import { Vector3 } from 'three';
import type { Rail } from './park';
import type { Level } from './level';
import type { Hit, Physics } from './physics';
import { surfaceDrag, tuning as T, type Surface } from './tuning';

export type Mode = 'ground' | 'air' | 'grind' | 'bail';
export type FlipName = 'Kickflip' | 'Heelflip' | 'Pop Shove-it';
export type GrabName = 'Indy' | 'Melon';

/** What the player is asking for this step. Steer: +1 is left. */
export interface SkateInput {
  push: boolean;
  brake: boolean;
  steer: number;
  /** Forward (+1) / back (-1), used to balance manuals. */
  lean: number;
  pop: boolean;
  grind: boolean;
  manual: boolean;
  grab: GrabName | null;
  /** Set for one step when a flip button goes down. */
  flip: FlipName | null;
}
export const idleInput = (): SkateInput => ({
  push: false, brake: false, steer: 0, lean: 0, pop: false, grind: false, manual: false, grab: null, flip: null,
});

export type SkateEvent =
  | { type: 'pop' }
  | { type: 'trick'; name: string; points: number }
  | { type: 'hold'; name: string; points: number }
  | { type: 'land'; clean: boolean }
  | { type: 'bail'; reason: string }
  | { type: 'respawn' };

const UP = new Vector3(0, 1, 0);
const DEG = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const approach = (x: number, to: number, step: number) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const flips: Record<FlipName, { points: number; time: () => number }> = {
  Kickflip: { points: 150, time: () => T.flipTime },
  Heelflip: { points: 150, time: () => T.flipTime },
  'Pop Shove-it': { points: 120, time: () => T.shoveTime },
};

/**
 * Custom board controller. Rapier answers "what is under and ahead of the board?";
 * the forces are ours, which keeps skating stable and tunable.
 */
export class Skater {
  mode: Mode = 'ground';
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  /** Surface normal under the board, smoothed for the visuals and camera. */
  readonly up = new Vector3(0, 1, 0);
  yaw = 0;
  /** +1 rolling nose first, -1 rolling tail first (fakie). */
  dir: 1 | -1 = 1;
  lean = 0;
  charge = 0;
  pushPhase = 0;
  pushing = false;
  surface: Surface = 'asphalt';

  airTime = 0;
  spin = 0;
  spinRate = 0;
  flip: { name: FlipName; t: number } | null = null;
  grab: GrabName | null = null;
  grabTime = 0;

  rail: Rail | null = null;
  slide = false;
  manual = false;
  balance = 0;
  bailT = 0;

  events: SkateEvent[] = [];

  private normal = new Vector3(0, 1, 0);
  private balanceVel = 0;
  private holdTime = 0;
  private popHeld = false;
  private popped = false;
  private queued: FlipName | null = null;
  private airTricks: { name: string; points: number }[] = [];
  private launch = new Vector3();
  private grabRelease = 0;
  private regrind = 0;
  private safePos = new Vector3();
  private safeYaw = 0;
  private safeTimer = 0;
  private seed = 7;
  private readonly level: Level;

  constructor(private physics: Physics) {
    this.level = physics.level;
    this.place(this.level.spawn.pos, this.level.spawn.yaw);
  }

  get speed() { return this.vel.length(); }

  place(pos: Vector3, yaw: number) {
    this.mode = 'ground';
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.up.copy(UP);
    this.normal.copy(UP);
    this.dir = 1;
    this.lean = this.charge = this.balance = this.balanceVel = this.bailT = 0;
    this.manual = this.pushing = this.popHeld = this.popped = false;
    this.rail = this.flip = this.grab = this.queued = null;
    this.airTricks = [];
    this.safePos.copy(pos);
    this.safeYaw = yaw;
    this.safeTimer = 0;
  }

  reset(toStart = false) {
    if (toStart) this.place(this.level.spawn.pos, this.level.spawn.yaw);
    else this.place(this.safePos.clone(), this.safeYaw);
    this.events.push({ type: 'respawn' });
  }

  /** Rolled off the map: turn round at the last good spot, or start again if that is off the map too. */
  private leaveMap() {
    const back = !!this.level.ground && this.level.contains!(this.safePos);
    if (back) this.safeYaw += Math.PI;
    this.reset(!back);
  }

  /** Nose direction, flattened onto the plane with normal n. */
  forward(n: Vector3 = this.normal): Vector3 {
    const f = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return f.addScaledVector(n, -f.dot(n)).normalize();
  }

  step(dt: number, input: SkateInput) {
    if (this.level.contains && !this.level.contains(this.pos)) this.leaveMap();
    this.regrind = Math.max(0, this.regrind - dt);
    if (this.mode === 'ground') this.stepGround(dt, input);
    else if (this.mode === 'air') this.stepAir(dt, input);
    else if (this.mode === 'grind') this.stepGrind(dt, input);
    else this.stepBail(dt);
    this.popHeld = input.pop;
  }

  // ---------------------------------------------------------------- ground

  private stepGround(dt: number, input: SkateInput) {
    const n = this.normal;
    let fwd = this.forward();
    let along = this.vel.dot(fwd);
    if (Math.abs(along) > 0.3) this.dir = along > 0 ? 1 : -1;
    const speed = Math.abs(along);

    // Steering: lean first, then carve. Tight at low speed, wide at high speed.
    this.lean = approach(this.lean, input.steer, T.leanRate * dt);
    const rate = Math.min(T.maxYawRate, Math.max(T.pivotRate * Math.max(0, 1 - speed / 2), Math.min(speed / 1.3, T.cornerGrip / Math.max(speed, 0.1))));
    const turn = this.lean * rate * dt * (this.manual ? 0.5 : 1);
    this.yaw += turn;
    this.vel.applyAxisAngle(n, turn);
    fwd = this.forward();
    along = this.vel.dot(fwd);

    // Gravity along the slope, rolling resistance, air drag
    const g = new Vector3(0, -T.gravity, 0);
    g.addScaledVector(n, -g.dot(n));
    this.vel.addScaledVector(g, dt);
    const resist = surfaceDrag[this.surface] * T.gravity + T.airDrag * speed * speed + (input.brake && !this.manual ? T.brake : 0);
    along = this.vel.dot(fwd);
    const side = this.vel.clone().addScaledVector(fwd, -along);
    side.addScaledVector(n, -side.dot(n));
    this.vel.addScaledVector(side, -Math.min(1, T.sideGrip * dt));
    this.vel.addScaledVector(fwd, approach(along, 0, resist * dt) - along);

    // Pushing comes in strides: foot down, drive, foot back on the board
    const crouching = input.pop;
    if (input.push && !crouching && !input.manual) {
      this.pushing = true;
    } else if (this.pushPhase === 0 || crouching || input.manual) {
      this.pushing = false;
    }
    if (this.pushing) {
      this.pushPhase += dt / T.pushCycle;
      if (this.pushPhase > 0.2 && this.pushPhase < 0.6) {
        const power = clamp(1 - this.vel.length() / T.pushTopSpeed, 0, 1);
        const boost = 1 / 0.4; // the drive is 40% of the stride
        this.vel.addScaledVector(fwd, this.dir * T.pushAccel * Math.min(1, power * 1.6) * boost * 0.55 * dt);
      }
      if (this.pushPhase >= 1) { this.pushPhase = 0; this.pushing = input.push; }
    } else this.pushPhase = 0;

    this.stepManual(dt, input);
    if (this.mode !== 'ground') return;

    // Crouch while held, pop on release
    if (input.flip) this.queued = input.flip;
    if (input.pop) this.charge = Math.min(1, this.charge + dt / T.popChargeTime);
    else if (this.popHeld && this.charge > 0) return this.pop(input);
    else { this.charge = 0; this.queued = null; }

    if (this.hitWall(dt, false)) return;
    this.pos.addScaledVector(this.vel, dt);
    this.followGround(dt);

    this.safeTimer += dt;
    if (this.mode === 'ground' && this.safeTimer > 0.6 && n.y > 0.99 && this.surface !== 'stairs' && !this.manual) {
      this.safeTimer = 0;
      this.safePos.copy(this.pos);
      this.safeYaw = this.dir === 1 ? this.yaw : this.yaw + Math.PI;
    }
  }

  private probe(offset: Vector3, reach: number): Hit | null {
    const o = this.pos.clone().add(offset).addScaledVector(this.normal, 0.45);
    return this.physics.ray(o, this.normal.clone().negate(), 0.45 + reach);
  }

  private followGround(dt: number) {
    const fwd = this.forward();
    const front = this.probe(fwd.clone().multiplyScalar(0.38), 0.13);
    const rear = this.probe(fwd.clone().multiplyScalar(-0.38), 0.13);
    const mid = this.probe(new Vector3(), 0.13);
    const usable = [front, rear, mid].filter((h): h is Hit => !!h && h.normal.dot(this.normal) > 0.6);
    if (!mid || usable.length === 0 || !usable.includes(mid)) return this.leaveGround();

    const next = usable.reduce((s, h) => s.add(h.normal), new Vector3()).normalize();
    if (front && rear) {
      // Over a crest the ground curves away faster than gravity can follow: launch.
      const bend = (front.normal.clone().sub(rear.normal).dot(fwd)) / 0.76;
      if (bend > 0 && this.vel.lengthSq() * bend > T.gravity * Math.max(0.2, next.y)) return this.leaveGround();
    }
    const v = this.vel.length();
    this.vel.addScaledVector(next, -this.vel.dot(next));
    if (v > 0.01 && this.vel.length() > v * 0.85) this.vel.setLength(v);
    this.normal.copy(next);
    this.up.lerp(next, Math.min(1, 18 * dt)).normalize();
    this.pos.copy(mid.point);
    if (mid.surface !== 'rail') this.surface = mid.surface;
    if (this.surface === 'stairs' && this.speed > 1.5) this.bail('Ollie the stairs!');
  }

  private leaveGround() {
    this.mode = 'air';
    this.airTime = 0;
    this.spin = 0;
    this.spinRate = this.lean * 1.2;
    this.airTricks = [];
    this.flip = null;
    this.grab = null;
    this.grabTime = 0;
    this.popped = false;
    this.endManual();
    this.pushing = false;
    this.pushPhase = 0;
    this.launch.copy(this.pos);
  }

  private pop(input: SkateInput) {
    const power = T.popMin + (T.popMax - T.popMin) * this.charge;
    const queued = this.queued;
    this.charge = 0;
    this.queued = null;
    const kick = this.mode === 'grind' ? UP : this.normal.clone().lerp(UP, 0.6).normalize();
    this.vel.addScaledVector(kick, power);
    this.pos.addScaledVector(UP, 0.02);
    this.leaveGround();
    this.popped = true;
    this.spinRate = input.steer * 2.6;
    if (queued) this.startFlip(queued);
    this.events.push({ type: 'pop' });
  }

  private stepManual(dt: number, input: SkateInput) {
    if (!input.manual || this.speed < 1) {
      if (this.manual) this.endManual();
      return;
    }
    if (!this.manual) {
      this.manual = true;
      this.holdTime = 0;
      this.startBalance();
    }
    this.holdTime += dt;
    this.stepBalance(dt, input.lean);
    this.events.push({ type: 'hold', name: 'Manual', points: 60 * dt });
    // Too far back loops out; too far forward just sets the front wheels down.
    if (this.balance < -1) this.bail('Looped the manual');
    else if (this.balance > 1) this.endManual();
  }

  private endManual() { this.manual = false; }

  // ---------------------------------------------------------------- balance

  private random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  private startBalance() {
    this.balance = (this.random() - 0.5) * 0.25;
    this.balanceVel = 0;
  }
  private stepBalance(dt: number, control: number) {
    const harder = 1 + this.holdTime * 0.25;
    this.balanceVel += (this.balance * T.balanceFall * harder + (this.random() - 0.5) * T.balanceNoise * 8 + control * T.balanceControl - this.balanceVel * T.balanceDamp) * dt;
    this.balance += this.balanceVel * dt;
  }

  // ---------------------------------------------------------------- air

  private startFlip(name: FlipName) {
    if (this.flip) return;
    this.flip = { name, t: 0 };
  }

  private stepAir(dt: number, input: SkateInput) {
    this.airTime += dt;
    this.vel.y -= T.gravity * dt;

    this.spinRate = approach(this.spinRate, input.steer * T.spinRate, T.spinAccel * dt * (input.steer === 0 ? 0.9 : 1));
    let turn = this.spinRate * dt;
    const below = this.physics.ray(this.pos.clone().addScaledVector(UP, 0.2), new Vector3(0, -1, 0), 4);
    if (input.steer === 0 && this.speed > 1) {
      // A little help squaring up the board, never enough to save a bad spin.
      const off = this.misalignment();
      if (Math.abs(off) < 40 * DEG) turn += clamp(off, -T.landingAssist * dt, T.landingAssist * dt);
    }
    this.yaw += turn;
    this.spin += turn;
    this.lean = approach(this.lean, input.steer * 0.5, T.leanRate * dt);
    if (below) this.up.lerp(below.normal, Math.min(1, (below.dist < 0.8 ? 9 : 2.5) * dt)).normalize();

    if (input.flip && !this.grab) this.startFlip(input.flip);
    if (this.flip) {
      const def = flips[this.flip.name];
      this.flip.t += dt / def.time();
      if (this.flip.t >= 1) {
        this.airTricks.push({ name: this.flip.name, points: def.points });
        this.flip = null;
      }
    }
    if (input.grab && !this.flip) {
      if (!this.grab) { this.grab = input.grab; this.grabTime = 0; }
      this.grabTime += dt;
      this.grabRelease = 0;
    } else if (this.grab) {
      this.grabRelease += dt;
      if (this.grabTime > 0.12) this.airTricks.push({ name: this.grab, points: Math.round(80 + this.grabTime * 220) });
      this.grab = null;
    }

    if (input.grind && !this.flip && this.tryGrind()) return;
    if (this.hitWall(dt, !input.grind)) return;

    const prevY = this.pos.y;
    this.pos.addScaledVector(this.vel, dt);
    const o = this.pos.clone().addScaledVector(UP, 0.5);
    const hit = this.physics.ray(o, new Vector3(0, -1, 0), 0.5);
    if (hit && hit.normal.y > 0.3 && this.vel.dot(hit.normal) < 0.2 && prevY > hit.point.y - 0.25) this.land(hit, input);
  }

  /** Signed angle from the board's nearest rolling direction to its travel direction. */
  private misalignment(): number {
    const travel = Math.atan2(-this.vel.x, -this.vel.z);
    const nose = wrap(travel - this.yaw);
    return Math.abs(nose) <= Math.PI / 2 ? nose : wrap(nose + Math.PI);
  }

  private commitAir(extra?: string) {
    const turns = Math.floor((Math.abs(this.spin) + 55 * DEG) / Math.PI);
    const spin = turns * 180;
    const names = this.airTricks.map((t) => t.name);
    let points = this.airTricks.reduce((s, t) => s + t.points, 0);
    if (this.popped || names.length || spin) {
      points += spin * 0.8 + (this.popped ? 50 : 0) + Math.round(Math.max(0, this.airTime - 0.7) * 200);
      const base = names.length ? names.join(' + ') : this.popped ? 'Ollie' : 'Air';
      this.events.push({ type: 'trick', name: (spin ? `${spin} ` : '') + base, points: Math.round(points) });
    }
    if (extra) this.events.push({ type: 'trick', name: extra, points: 0 });
    this.airTricks = [];
  }

  private land(hit: Hit, input: SkateInput) {
    const n = hit.normal;
    this.pos.copy(hit.point);
    const impact = -this.vel.dot(n);
    if (hit.surface === 'stairs') return this.bail('Landed on the stairs');
    if (impact > T.maxImpact) return this.bail('Too much impact');
    if (this.flip && this.flip.t < 0.85) return this.bail(`${this.flip.name} not finished`);
    if (this.flip) this.airTricks.push({ name: this.flip.name, points: flips[this.flip.name].points });
    this.flip = null;
    if (this.grab && input.grab && this.airTime > 0.3) return this.bail('Let go of the grab before landing');
    this.grab = null;

    this.vel.addScaledVector(n, impact);
    this.normal.copy(n);
    const off = this.speed > T.bailMinSpeed ? Math.abs(this.misalignment()) / DEG : 0;
    if (off > T.bailAngle) return this.bail('Landed sideways');

    this.mode = 'ground';
    if (hit.surface !== 'rail') this.surface = hit.surface;
    const clean = off <= T.cleanAngle;
    if (!clean) this.vel.multiplyScalar(0.7);
    if (this.speed > T.bailMinSpeed) {
      this.yaw += this.misalignment();
      const along = this.vel.dot(this.forward());
      this.dir = along >= 0 ? 1 : -1;
      this.vel.copy(this.forward()).multiplyScalar(along);
    }
    const counted = this.airTime > 0.25;
    if (counted) {
      this.commitAir();
      for (const g of this.level.gaps) {
        if (g.from.containsPoint(this.launch) && g.to.containsPoint(this.pos)) this.events.push({ type: 'trick', name: g.name, points: g.points });
      }
      this.events.push({ type: 'land', clean });
    }
    this.lean *= 0.5;
  }

  // ---------------------------------------------------------------- grind

  private tryGrind(): boolean {
    if (this.regrind > 0) return false;
    for (const r of this.level.rails) {
      const axis = r.b.clone().sub(r.a);
      const len = axis.length();
      axis.divideScalar(len);
      const t = this.pos.clone().sub(r.a).dot(axis);
      if (t < -0.1 || t > len - 0.3) { if (t < 0.3 || t > len + 0.1) continue; }
      const on = r.a.clone().addScaledVector(axis, clamp(t, 0, len));
      const dy = this.pos.y - on.y;
      const side = Math.hypot(this.pos.x - on.x, this.pos.z - on.z);
      const along = this.vel.dot(axis);
      if (side > T.grindSnapSide || dy > T.grindSnapUp || dy < -T.grindSnapDown || Math.abs(along) < T.grindMinSpeed) continue;
      if (this.vel.y > 1.2) continue;
      const railYaw = Math.atan2(-axis.x, -axis.z);
      const angle = Math.abs(wrap(railYaw - this.yaw));
      this.slide = Math.min(angle, Math.PI - angle) > 40 * DEG;
      this.commitAir(this.slide ? 'Boardslide' : '50-50');
      this.mode = 'grind';
      this.rail = r;
      this.grab = null;
      this.vel.copy(axis).multiplyScalar(along);
      this.holdTime = 0;
      this.startBalance();
      this.charge = 0;
      return true;
    }
    return false;
  }

  private stepGrind(dt: number, input: SkateInput) {
    const r = this.rail!;
    const axis = r.b.clone().sub(r.a);
    const len = axis.length();
    axis.divideScalar(len);
    let along = this.vel.dot(axis);
    along += -T.gravity * axis.y * dt;
    along = approach(along, 0, T.grindFriction * dt);
    this.vel.copy(axis).multiplyScalar(along);
    this.holdTime += dt;

    let t = this.pos.clone().sub(r.a).dot(axis) + along * dt;
    const target = r.a.clone().addScaledVector(axis, clamp(t, 0, len));
    // Ease onto the rail instead of teleporting
    const keep = Math.exp(-22 * dt);
    this.pos.addScaledVector(axis, along * dt);
    this.pos.lerp(target, 1 - keep);
    this.up.lerp(UP.clone().addScaledVector(axis, -axis.y).normalize(), 1 - keep).normalize();

    const railYaw = Math.atan2(-axis.x, -axis.z);
    let off = wrap(railYaw + (this.slide ? Math.PI / 2 : 0) - this.yaw);
    if (Math.abs(off) > Math.PI / 2) off = wrap(off + Math.PI);
    this.yaw += off * (1 - Math.exp(-14 * dt));

    this.stepBalance(dt, -input.steer);
    this.events.push({ type: 'hold', name: this.slide ? 'Boardslide' : '50-50', points: (90 + Math.abs(along) * 14) * dt });
    if (Math.abs(this.balance) > 1) return this.bail('Lost balance');

    if (input.pop) this.charge = Math.min(1, this.charge + dt / T.popChargeTime);
    if (input.flip) this.queued = input.flip;
    const off2 = t <= 0.02 || t >= len - 0.02;
    if (this.popHeld && !input.pop) { this.exitGrind(); return this.pop(input); }
    if (off2) { this.exitGrind(); this.leaveGround(); this.charge = 0; return; }
    if (Math.abs(along) < 0.25) { this.exitGrind(); this.leaveGround(); }
  }

  private exitGrind() {
    this.rail = null;
    this.regrind = 0.35;
    this.normal.copy(UP);
    if (this.slide) this.yaw += this.misalignment(); // turn out of the slide
    this.slide = false;
    this.balance = 0;
  }

  // ---------------------------------------------------------------- crashes

  /** Looks ahead for walls. Returns true if the step was consumed by a bail. */
  private hitWall(dt: number, rail: boolean): boolean {
    const v = this.vel.length();
    if (v < 0.05) return false;
    const travel = this.vel.clone().divideScalar(v);
    const right = travel.clone().cross(UP).normalize();
    const reach = v * dt + 0.32;
    const ground = this.mode === 'ground';
    for (const h of [0.09, 0.5, 1.1]) {
      for (const s of [0, -0.18, 0.18]) {
        const o = this.pos.clone().addScaledVector(ground ? this.normal : UP, h).addScaledVector(right, s);
        const hit = this.physics.ray(o, travel, reach, rail || ground);
        if (!hit || hit.normal.dot(ground ? this.normal : UP) > 0.5 || hit.normal.y < -0.5) continue;
        const into = -this.vel.dot(hit.normal);
        if (into <= 0) continue;
        if (into > T.wallBailSpeed) { this.bail(hit.surface === 'rail' ? 'Hit the rail' : 'Hit a wall'); return true; }
        this.vel.addScaledVector(hit.normal, into * 1.1);
      }
    }
    return false;
  }

  /** Something that moves (a person, a car) is in the way: step back along (nx, nz) and lose the speed into it. */
  blocked(nx: number, nz: number, depth: number) {
    if (this.mode === 'bail') return;
    const into = -(this.vel.x * nx + this.vel.z * nz);
    this.pos.x += nx * depth;
    this.pos.z += nz * depth;
    if (into > 0) { this.vel.x += nx * into; this.vel.z += nz * into; }
  }

  bail(reason: string) {
    if (this.mode === 'bail') return;
    this.mode = 'bail';
    this.bailT = 0;
    this.rail = null;
    this.flip = null;
    this.grab = null;
    this.charge = 0;
    this.pushing = false;
    this.endManual();
    this.airTricks = [];
    this.events.push({ type: 'bail', reason });
  }

  private stepBail(dt: number) {
    this.bailT += dt;
    this.vel.multiplyScalar(Math.exp(-2.5 * dt));
    if (this.bailT > T.bailTime) this.reset();
  }
}

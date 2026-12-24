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
  boost: boolean;
  manual: boolean;
  grab: GrabName | null;
  /** Set for one step when a flip button goes down. */
  flip: FlipName | null;
}
export const idleInput = (): SkateInput => ({
  push: false, brake: false, steer: 0, lean: 0, pop: false, grind: false, boost: false, manual: false, grab: null, flip: null,
});

export type SkateEvent =
  | { type: 'pop' }
  | { type: 'trick'; name: string; points: number }
  | { type: 'hold'; name: string; points: number }
  | { type: 'land'; clean: boolean }
  | { type: 'bail'; reason: string }
  | { type: 'respawn' }
  | { type: 'boost' | 'boost-empty' | 'boost-ready' };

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
  /** One push, 0..1: reach, foot down from 0.2, swing back, recover. */
  pushPhase = 0;
  pushing = false;
  /** The pushing foot is on the ground right now. */
  footDown = false;
  /** Share of the cycle the foot stays down in this push; fast pushes are short. */
  pushContact = 0.25;
  /** The foot stays off the board and goes straight into the next push. */
  pushChain = false;
  braking = false;
  /** Stopped with the brake: the foot stays down, so he does not roll away again until he sets off. */
  private parked = false;
  /** Seconds since he last did anything to keep his speed; below 0 just after landing. */
  private idle = 0;
  /** Easy landings: tricks finish themselves and balance holds. Only a hard crash puts him down. */
  easy = true;
  /** What is left in the boost, 1 full to 0 empty. */
  boost = 1;
  boosting = false;
  /** Ran dry: no boost until it has cooled down and is full again. */
  boostHot = false;
  /** Yaw rate of the carve, rad/s. */
  turnRate = 0;
  /** Lifting the nose round at a crawl: 0 when not, else progress to 1. */
  kickTurn = 0;
  /** Release to take-off, 0..1: the legs extend and the tail comes down. */
  snap = 0;
  surface: Surface = 'asphalt';

  airTime = 0;
  /** Seconds until the ground, as far as we can see. */
  airLeft = 0;
  popped = false;
  /** Goes up by one with every landing; how hard and how crooked the last one was. */
  landings = 0;
  impact = 0;
  crooked = 0;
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
  /** Stumbles off and keeps his feet, instead of falling. */
  runOut = false;
  /** Where the fallen skater lies, told by whoever animates the fall. */
  readonly fallenAt = new Vector3();
  fallen = false;
  /** Getting up again, 0..1. */
  rise = 0;
  private canRise = true;

  events: SkateEvent[] = [];

  private normal = new Vector3(0, 1, 0);
  private balanceVel = 0;
  private holdTime = 0;
  private popHeld = false;
  private leanVel = 0;
  private kickSide = 1;
  private kickRest = 0;
  private pushGain = 0;
  private resting = false;
  private snapFor = 0;
  private queued: FlipName | null = null;
  private airTricks: { name: string; points: number }[] = [];
  private launch = new Vector3();
  private grabRelease = 0;
  private regrind = 0;
  private boostRest = 0;
  private boostWas = false;
  private boostArmed = false;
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
    this.lean = this.leanVel = this.charge = this.balance = this.balanceVel = this.bailT = 0;
    this.snap = this.snapFor = this.turnRate = this.kickTurn = this.kickRest = this.airTime = this.rise = 0;
    this.manual = this.popHeld = this.popped = this.resting = this.braking = this.fallen = this.runOut = this.parked = false;
    this.idle = 0;
    this.stopPush();
    this.rail = this.flip = this.grab = this.queued = null;
    this.boosting = this.boostArmed = false;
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
    this.stepBoost(dt, input);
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
    this.settleLean(dt, input.steer * (this.pushing ? 0.65 : 1)); // on one leg he cannot lean as far
    const carve = Math.min(T.maxYawRate, speed / T.tightRadius, T.cornerGrip / Math.max(speed, 0.1));
    let rate = this.lean * carve * (this.manual ? 0.5 : 1);
    rate += this.stepKickTurn(dt, input, speed, fwd);
    this.turnRate = rate;
    const turn = rate * dt;
    this.yaw += turn;
    this.vel.applyAxisAngle(n, turn);
    fwd = this.forward();
    along = this.vel.dot(fwd);

    // Gravity along the slope, rolling resistance, air drag
    const g = new Vector3(0, -T.gravity, 0);
    g.addScaledVector(n, -g.dot(n));
    this.vel.addScaledVector(g, dt);
    if (input.push || input.pop || input.manual || this.boosting || speed > 0.6) this.parked = false;
    else if (input.brake && speed < 0.05) this.parked = true;
    this.braking = (input.brake || this.parked) && !this.manual && this.snapFor === 0;
    const resist = surfaceDrag[this.surface] * T.gravity + T.airDrag * speed * speed + T.carveDrag * Math.abs(rate) * speed
      + (this.braking ? T.brake + T.brakeSpeed * speed : this.coasting(dt, input, g.dot(fwd) * this.dir, speed));
    along = this.vel.dot(fwd);
    const side = this.vel.clone().addScaledVector(fwd, -along);
    side.addScaledVector(n, -side.dot(n));
    this.vel.addScaledVector(side, -Math.min(1, T.sideGrip * dt));
    this.vel.addScaledVector(fwd, approach(along, 0, resist * dt) - along);

    if (this.boosting && along * this.dir < T.boostTopSpeed) {
      const room = 1 - (Math.max(0, along * this.dir) / T.boostTopSpeed) ** 4; // eases off towards the top
      this.vel.addScaledVector(fwd, this.dir * T.boostAccel * room * dt);
    }

    this.stepPush(dt, input, fwd, speed);
    this.stepManual(dt, input);
    if (this.mode !== 'ground') return;

    // Crouch while held; on release the legs extend for a moment, then the board leaves the ground
    if (input.flip) this.queued = input.flip;
    if (this.snapFor > 0) {
      this.snap = Math.min(1, this.snap + dt / this.snapFor);
      if (this.snap >= 1) return this.pop(input);
    } else if (input.pop) this.charge = Math.min(1, this.charge + dt / T.popChargeTime);
    else if (this.popHeld && this.charge > 0) this.snapFor = T.snapTime * (1.5 - 0.5 * Math.min(1, this.charge * 2));
    else { this.charge = 0; this.queued = null; }

    if (this.easy && this.hopKerb(input)) return;
    if (this.hitWall(dt, false)) return;
    this.pos.addScaledVector(this.vel, dt);
    this.followGround(dt);
    // Rolled off an edge in the middle of the snap: it still counts.
    if ((this.mode as Mode) === 'air' && this.snapFor > 0) return this.pop(input);

    this.safeTimer += dt;
    if (this.mode === 'ground' && this.safeTimer > 0.6 && n.y > 0.99 && this.surface !== 'stairs' && !this.manual) {
      this.safeTimer = 0;
      this.safePos.copy(this.pos);
      this.safeYaw = this.dir === 1 ? this.yaw : this.yaw + Math.PI;
    }
  }

  /**
   * He scrubs speed when he stops trying. Not while winding up a trick, in a push, or just after a landing; a hill takes
   * the place of it, up or down, so slopes roll as they should; and little of it above pushing speed, so a boost carries.
   * Carving keeps more of it.
   */
  private coasting(dt: number, input: SkateInput, downhill: number, speed: number) {
    if (input.push || input.pop || this.manual || this.boosting || this.pushing || this.snapFor > 0) { this.idle = Math.min(this.idle, 0); return 0; }
    this.idle += dt;
    const hill = downhill > 0 ? 1 - downhill / 0.15 : 1 + downhill / T.coast;
    const fast = clamp((speed - T.pushTopSpeed) / 3, 0, 1);
    return T.coast * clamp(this.idle / T.coastAfter - 1, 0, 1) * clamp(hill, 0, 1) * (1 - 0.6 * fast) * (1 - 0.6 * Math.abs(input.steer));
  }

  /**
   * Shift is also the grind button, so a boost only starts from a press made on the ground: holding on after a grind
   * does not waste it. Once started it lasts through jumps, and costs nothing in the air.
   */
  private stepBoost(dt: number, input: SkateInput) {
    if (!input.boost || this.mode === 'bail') this.boostArmed = false;
    else if (!this.boostWas && this.mode === 'ground' && !this.boostHot && this.boost > 0) this.boostArmed = true;
    this.boostWas = input.boost;
    const was = this.boosting;
    this.boosting = this.boostArmed && this.mode === 'ground' && !input.brake && !this.manual;
    if (this.boosting) {
      if (!was) this.events.push({ type: 'boost' });
      this.boostRest = T.boostRest;
      this.boost = Math.max(0, this.boost - dt / T.boostTime);
      if (this.boost === 0) { this.boostHot = true; this.boosting = this.boostArmed = false; this.events.push({ type: 'boost-empty' }); }
      return;
    }
    this.boostRest = Math.max(0, this.boostRest - dt);
    if (this.boostRest > 0 || this.boost === 1) return;
    this.boost = Math.min(1, this.boost + dt / T.boostRefill);
    if (this.boost === 1) { if (this.boostHot) this.events.push({ type: 'boost-ready' }); this.boostHot = false; }
  }

  /** The lean chases the stick like a body does: quickly, but never in one jump. */
  private settleLean(dt: number, to: number) {
    const w = T.leanRate;
    this.leanVel += (w * w * (to - this.lean) - 2 * w * this.leanVel) * dt;
    this.lean += this.leanVel * dt;
  }

  /** Nearly standing still there is no carve: weight on the tail, swing the nose round, set it down, again. */
  private stepKickTurn(dt: number, input: SkateInput, speed: number, fwd: Vector3): number {
    this.kickRest = Math.max(0, this.kickRest - dt);
    const free = !this.manual && !input.pop && this.snapFor === 0 && !this.footDown;
    if (this.kickTurn === 0) {
      if (!free || Math.abs(input.steer) < 0.35 || speed > T.kickTurnSpeed || this.kickRest > 0 || (this.pushing && speed > 0.5)) return 0;
      this.kickSide = Math.sign(input.steer) * Math.max(0.5, Math.abs(input.steer));
    }
    this.kickTurn += dt / T.kickTurnTime;
    if (this.kickTurn >= 1 || !free) { this.kickTurn = 0; this.kickRest = 0.1; return 0; }
    const rate = (this.kickSide * T.kickTurnAngle / T.kickTurnTime) * 2 * Math.sin(this.kickTurn * Math.PI) ** 2;
    // The board swings about its back wheels
    const arm = 0.215 * this.dir * rate * dt;
    this.pos.x -= fwd.z * -arm;
    this.pos.z -= fwd.x * arm;
    return rate;
  }

  private stopPush() {
    this.pushing = this.footDown = this.pushChain = false;
    this.pushPhase = 0;
  }

  /** Reach, plant, sweep back, recover. Speed only comes while the foot is on the ground. */
  private stepPush(dt: number, input: SkateInput, fwd: Vector3, speed: number) {
    if (input.pop || input.manual || this.snapFor > 0 || this.braking) return this.stopPush();
    const push = input.push || this.boosting; // a boost from standstill starts with a push
    if (speed > T.cruiseHigh) this.resting = true;
    else if (speed < T.cruiseLow || !push) this.resting = false;
    const again = push && !this.resting;
    if (!this.pushing) {
      if (!again || this.kickTurn > 0) return;
      this.pushing = true;
      this.pushPhase = 0;
    }
    const before = this.pushPhase;
    this.pushPhase += dt / T.pushCycle;
    if (before < 0.2 && this.pushPhase >= 0.2) {
      this.pushGain = T.pushKick * Math.max(0, 1 - (speed / T.pushTopSpeed) ** 1.6);
      this.pushContact = clamp(T.pushSweep / (speed + this.pushGain / 2 + 0.01), 0.15, 0.34) / T.pushCycle;
    }
    const u = (this.pushPhase - 0.2) / this.pushContact;
    this.footDown = u >= 0 && u < 1;
    if (this.footDown) this.vel.addScaledVector(fwd, this.dir * this.pushGain * 2 * Math.sin(Math.PI * u) ** 2 * (dt / T.pushCycle / this.pushContact));
    const settled = 0.21 + this.pushContact; // foot just off the ground: on into the next push, or back on the board?
    if (before < settled && this.pushPhase >= settled) this.pushChain = again;
    if (this.pushPhase > settled && !again) this.pushChain = false;
    if (this.pushPhase >= (this.pushChain ? 0.94 : 1)) {
      if (this.pushChain) this.pushPhase = 0;
      else this.stopPush();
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
    // Off a kerb he drops; he is not set down on the road at once.
    if (mid.dist > 0.45 + 0.055 && this.speed > 0.3) return this.leaveGround();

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
    if (this.surface === 'stairs' && this.speed > 1.5 && !this.easy) this.bail('Ollie the stairs!');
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
    this.airLeft = 0.3;
    this.endManual();
    this.stopPush();
    this.braking = false;
    this.kickTurn = this.turnRate = 0;
    this.launch.copy(this.pos);
  }

  private pop(input: SkateInput) {
    const power = T.popMin + (T.popMax - T.popMin) * this.charge;
    const queued = this.queued;
    this.charge = this.snap = this.snapFor = 0;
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
    if (this.easy && Math.abs(this.balance) > 0.8) { this.balance = clamp(this.balance, -0.8, 0.8); this.balanceVel *= 0.5; } // wobbles, never tips over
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
    if (this.easy && this.airLeft < 0.22 && this.vel.y < 0 && this.speed > 1) {
      // About to land: stop spinning and square up, onwards rather than back if it is a close call.
      let off = this.misalignment();
      if (Math.abs(off) > 65 * DEG && this.spin * off < 0) off += Math.sign(this.spin) * Math.PI;
      turn = clamp(off, -T.easySquare * dt, T.easySquare * dt);
      this.spinRate = approach(this.spinRate, 0, 60 * dt);
    }
    this.yaw += turn;
    this.spin += turn;
    this.settleLean(dt, input.steer * 0.5);
    if (below) {
      const h = Math.max(0, below.dist - 0.2), v = this.vel.y;
      this.airLeft = (v + Math.sqrt(Math.max(0, v * v + 2 * T.gravity * h))) / T.gravity;
    } else this.airLeft = 1;
    if (below) this.up.lerp(below.normal, Math.min(1, (below.dist < 0.8 ? 9 : 2.5) * dt)).normalize();

    if (input.flip && !this.grab) this.startFlip(input.flip);
    if (this.flip) {
      const def = flips[this.flip.name];
      let rate = 1 / def.time();
      if (this.easy && this.vel.y < 0) rate = clamp((1 - this.flip.t) / Math.max(this.airLeft - 0.04, 0.01), rate, rate * T.easyFlip); // hurry up, the ground is coming
      this.flip.t += dt * rate;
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
    if (hit.surface === 'stairs' && !this.easy) return this.bail('Landed on the stairs');
    if (impact > T.maxImpact && !this.easy) return this.bail('Too much impact');
    if (this.flip && this.flip.t < 0.85 && !this.easy) return this.bail(`${this.flip.name} not finished`);
    if (this.flip) this.airTricks.push({ name: this.flip.name, points: flips[this.flip.name].points });
    this.flip = null;
    if (this.grab && this.easy && this.grabTime > 0.12) this.airTricks.push({ name: this.grab, points: Math.round(80 + this.grabTime * 220) }); // lets go by himself
    else if (this.grab && input.grab && this.airTime > 0.3 && !this.easy) return this.bail('Let go of the grab before landing');
    this.grab = null;

    this.vel.addScaledVector(n, impact);
    this.normal.copy(n);
    const off = this.speed > T.bailMinSpeed ? Math.abs(this.misalignment()) / DEG : 0;
    if (off > T.bailAngle && !this.easy) return this.bail('Landed sideways');

    this.mode = 'ground';
    this.landings++;
    this.idle = -T.coastLanding;
    this.impact = impact;
    this.crooked = off;
    if (hit.surface !== 'rail') this.surface = hit.surface;
    const clean = off <= T.cleanAngle;
    if (!clean) this.vel.multiplyScalar(this.easy ? 0.9 : 0.7);
    if (this.speed > T.bailMinSpeed) {
      const fix = this.misalignment();
      this.yaw += fix;
      if (this.easy) this.spin += fix;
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
    this.leanVel *= 0.5;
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
    if (off2) {
      // A long edge is made of straight pieces: on to the next one.
      const end = t <= 0.02 ? r.a : r.b, way = axis.clone().multiplyScalar(Math.sign(along));
      for (const q of this.level.rails) {
        if (q === r || q.name !== r.name) continue;
        const near = q.a.distanceToSquared(end) < 0.04, far = !near && q.b.distanceToSquared(end) < 0.04;
        if (!near && !far) continue;
        const on = q.b.clone().sub(q.a).normalize().multiplyScalar(near ? 1 : -1);
        if (on.dot(way) < 0.93) continue;
        this.rail = q;
        this.vel.copy(on).multiplyScalar(Math.abs(along));
        this.pos.copy(end).addScaledVector(on, 0.03);
        return;
      }
    }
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

  /** Height of the sidewalk just behind a kerb he has met, or null when it is too high to roll or hop onto. */
  private kerbTop(hit: Hit, travel: Vector3): number | null {
    const over = this.physics.ray(hit.point.clone().addScaledVector(travel, 0.1).addScaledVector(UP, 0.3), new Vector3(0, -1, 0), 0.5);
    return over && over.normal.y > 0.8 && over.point.y - this.pos.y < 0.2 ? Math.max(over.point.y, this.pos.y) : null;
  }

  /** Easy riding: straight at a kerb he lifts the board over it by himself. At a flat angle he only runs along it. */
  private hopKerb(input: SkateInput): boolean {
    const v = this.vel.length();
    if (v < 0.05 || this.braking || this.snapFor > 0) return false;
    const travel = this.vel.clone().divideScalar(v), right = travel.clone().cross(UP).normalize(), reach = Math.max(0.4, v * 0.16);
    let hit: Hit | null = null;
    for (const s of [0, -0.18, 0.18]) {
      const h = this.physics.ray(this.pos.clone().addScaledVector(this.normal, 0.05).addScaledVector(right, s), travel, reach);
      if (h && h.kerb && !h.behind && (!hit || h.dist < hit.dist)) hit = h;
    }
    if (!hit || hit.normal.y > 0.5 || (input.pop && hit.dist > 0.4)) return false; // he may still ollie
    const into = -this.vel.dot(hit.normal);
    if (into < Math.max(0.6, 0.17 * v) && !(input.push && into > 0.5 * v)) return false;
    const top = this.kerbTop(hit, travel);
    if (top === null) return false;
    const pace = Math.max(v, 1.4), time = Math.max(0.06, (hit.dist - 0.05) / pace), rise = top - this.pos.y + 0.04;
    this.vel.copy(travel).multiplyScalar(pace);
    this.charge = 0;
    this.leaveGround();
    this.vel.y = clamp(rise / time + (T.gravity * time) / 2, Math.sqrt(2 * T.gravity * rise) * 1.05, 2.3);
    this.spinRate = 0;
    return true;
  }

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
        if (into <= 0 || hit.behind) continue;
        if (hit.kerb && this.easy) {
          // Almost up: the wheels take the last few centimetres. On the ground he scrapes along, or `hopKerb` has him.
          const top = ground ? null : this.kerbTop(hit, travel);
          if (top !== null) { this.pos.y = top + 0.005; this.vel.y = Math.max(0, this.vel.y); return false; }
          this.vel.addScaledVector(hit.normal, into * 1.05);
          if (ground) this.yaw += clamp(this.misalignment(), -5 * dt, 5 * dt); // the board turns along it, or it would brake him
          continue;
        }
        if (this.easy ? ground && hit.surface !== 'rail' && into > T.easyCrash : into > T.wallBailSpeed) { this.bail(hit.surface === 'rail' ? 'Hit the rail' : hit.kerb ? 'Hit the curb' : 'Hit a wall'); return true; }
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
    // Slow enough to step off and run a few paces; walls and hard landings put him down.
    this.runOut = this.mode !== 'grind' && Math.hypot(this.vel.x, this.vel.z) < T.runOutSpeed && this.vel.y > -4.5 && !/wall|rail|impact/i.test(reason);
    this.mode = 'bail';
    this.bailT = 0;
    this.fallen = false;
    this.canRise = true;
    this.rail = null;
    this.flip = null;
    this.grab = null;
    this.charge = this.snap = this.snapFor = this.kickTurn = this.turnRate = 0;
    this.braking = false;
    this.stopPush();
    this.endManual();
    this.airTricks = [];
    this.events.push({ type: 'bail', reason });
  }

  private stepBail(dt: number) {
    this.bailT += dt;
    if (this.runOut) {
      // Runs with what speed is left, slowing down
      this.vel.y = 0;
      this.vel.setLength(Math.max(0, this.vel.length() - 2.6 * dt));
      if (this.vel.lengthSq() > 0.01 && this.wallAhead(this.pos, this.vel, 0.45)) this.vel.set(0, 0, 0);
      this.pos.addScaledVector(this.vel, dt);
      const g = this.physics.ray(this.pos.clone().addScaledVector(UP, 0.6), new Vector3(0, -1, 0), 1.6);
      if (g) this.pos.y += clamp(g.point.y - this.pos.y, -3 * dt, 3 * dt);
      this.up.lerp(UP, Math.min(1, 6 * dt)).normalize();
      if (this.bailT < T.runOutTime) return;
      if (this.standAt(this.pos)) this.place(this.pos.clone(), this.yaw);
      else this.reset();
      return;
    }
    this.vel.multiplyScalar(Math.exp(-2.5 * dt));
    if (this.rise === 0 && this.fallen && this.canRise && this.bailT > T.bailTime - T.riseTime) this.canRise = this.standAt(this.fallenAt);
    if (this.fallen && this.canRise) this.rise = clamp((this.bailT - T.bailTime + T.riseTime) / T.riseTime, 0, 1);
    if (this.bailT <= T.bailTime) return;
    if (this.rise > 0) this.place(this.pos.clone(), this.yaw);
    else this.reset();
  }

  private wallAhead(from: Vector3, dir: Vector3, reach: number): boolean {
    const d = new Vector3(dir.x, 0, dir.z).normalize();
    const h = this.physics.ray(from.clone().addScaledVector(UP, 0.5), d, reach);
    return !!h && h.normal.y < 0.5;
  }

  /** Moves to where he ended up, facing a clear way. False if one cannot stand there. */
  private standAt(at: Vector3): boolean {
    const g = this.physics.ray(at.clone().addScaledVector(UP, 0.6), new Vector3(0, -1, 0), 1.8);
    const room = g && g.normal.y > 0.97 && g.surface !== 'stairs' && g.surface !== 'rail' && (!this.level.contains || this.level.contains(g.point));
    if (!room) return false;
    const yaw = this.dir === 1 ? this.yaw : this.yaw + Math.PI;
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const y = yaw + (turn * Math.PI) / 4;
      const d = new Vector3(-Math.sin(y), 0, -Math.cos(y));
      if (this.wallAhead(g.point, d, 2.5) || this.wallAhead(g.point, d.clone().negate(), 0.5)) continue;
      this.pos.copy(g.point);
      this.vel.set(0, 0, 0);
      this.up.copy(UP);
      this.yaw = y;
      this.dir = 1;
      return true;
    }
    return false;
  }
}

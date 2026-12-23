import type { Vector3 } from 'three';
import type { Mode } from '../skater';
import { tuning, type Surface } from '../tuning';
import { REF, type SoundName } from './bank';
import { Loop, type Mixer } from './mixer';

/** What the board sounds need to know of the skater. The game's `Skater` fits. */
export interface Rider {
  readonly mode: Mode;
  readonly pos: Vector3;
  readonly vel: Vector3;
  readonly up: Vector3;
  readonly lean: number;
  readonly pushPhase: number;
  readonly surface: Surface;
  readonly flip: { t: number } | null;
  readonly rail: { kind: 'rail' | 'ledge' } | null;
  readonly slide: boolean;
  readonly manual: boolean;
  readonly balance: number;
  readonly bailT: number;
  // Told by some skaters and guessed for the others:
  readonly braking?: boolean;
  /** The pushing foot is on the ground, and for what share of the push. */
  readonly footDown?: boolean;
  readonly pushContact?: number;
  /** The foot goes straight into the next push without stepping on the board. */
  readonly pushChain?: boolean;
  /** Swinging the nose round at a crawl, 0 to 1. */
  readonly kickTurn?: number;
  /** Runs off a lost board instead of falling. */
  readonly runOut?: boolean;
  /** Getting up again, 0 to 1. */
  readonly rise?: number;
  /** From letting go of the crouch to take-off, 0 to 1. The tail meets the ground just before the end. */
  readonly snap?: number;
  /** Speed into the ground at the last landing. */
  readonly impact?: number;
}
/** The parts of the skater's own events that change the sound. */
export interface EventData { type?: string; clean?: boolean; reason?: string }
export type Ground = Surface | 'gravel';

interface Road {
  loop: SoundName;
  /** Loudness at REF metres a second. */
  loud: number;
  /** How the board answers: a low ring and a mid one, [hertz, decibels]. */
  low: [number, number]; mid: [number, number];
  /** Tread hiss, truck rattle. */
  hiss: number; rattle: number;
  /** Metres between joints and how far that varies, and how hard they hit. */
  joint: [number, number, number] | null;
  land: SoundName;
}
/** Metres from axle to axle. */
export const AXLES = 0.36;
/** Pavement slabs are poured five feet long, as in Williamstown; plywood comes in eight-foot sheets. */
export const roads: Record<Ground, Road> = {
  asphalt: { loop: 'asphalt', loud: 1.25, low: [178, 6], mid: [900, 4], hiss: 0.3, rattle: 0.05, joint: [9, 5, 0.3], land: 'land' },
  concrete: { loop: 'concrete', loud: 0.62, low: [190, 6], mid: [620, 2], hiss: 0.12, rattle: 0.025, joint: [1.524, 0.012, 1], land: 'land' },
  brick: { loop: 'brick', loud: 1.35, low: [170, 5], mid: [760, 4], hiss: 0.14, rattle: 0.28, joint: null, land: 'land' },
  wood: { loop: 'wood', loud: 0.85, low: [128, 8], mid: [330, 9], hiss: 0.05, rattle: 0.03, joint: [2.44, 0.01, 0.8], land: 'landWood' },
  grass: { loop: 'grass', loud: 1.0, low: [150, 0], mid: [700, -4], hiss: 0, rattle: 0.03, joint: null, land: 'landSoft' },
  stairs: { loop: 'brick', loud: 0.9, low: [170, 6], mid: [760, 5], hiss: 0.05, rattle: 0.5, joint: [0.32, 0.03, 1], land: 'land' },
  gravel: { loop: 'gravel', loud: 1.15, low: [150, 2], mid: [900, 0], hiss: 0, rattle: 0.25, joint: null, land: 'landSoft' },
};
/** Share of the snap after which the tail touches. */
const TAIL = 0.93;
const RANK = { small: 1, step: 2, hit: 4, big: 6 };

/** Wheels, trucks, deck and shoes. */
export class BoardSounds {
  private readonly rolls: Loop[];
  private readonly low: BiquadFilterNode; private readonly mid: BiquadFilterNode;
  private readonly hiss: Loop; private readonly rattle: Loop; private readonly leaves: Loop; private readonly whir: Loop;
  private readonly grind: Loop; private readonly slide: Loop; private readonly foot: Loop;
  private which = 0;
  private ground: Ground | null = null;
  /** Metres to the next joint. */
  private toJoint = 0.8;
  private mode: Mode = 'ground';
  private flipT = -1;
  private phase = 0; private planted = false; private kick = 0;
  private speed = 0;
  /** Speed towards the ground a moment ago, and how fast the wheels turn. */
  private fall = 0; private spin = 0;
  private toSqueak = 0.5; private leaned = 0;
  private sloppy = false;
  private up = false;
  /** Why the skater fell, until the next frame makes it heard. */
  private snap = 0; private struck = false;
  private fell: string | null = null;
  private toStep = 0; private steps = 0;
  /** When the tumbling board next hits something, and how often it still will. */
  private toKnock = 0; private knocks = 0;
  /** Joints crossed so far, for the tests. */
  crossed = 0;

  constructor(private readonly m: Mixer) {
    const c = m.ctx, out = m.bus.board;
    this.low = c.createBiquadFilter(); this.mid = c.createBiquadFilter();
    this.low.type = this.mid.type = 'peaking'; this.low.Q.value = 2; this.mid.Q.value = 0.9;
    this.low.connect(this.mid).connect(out);
    this.rolls = [0, 1, 2].map(() => new Loop(m, 'asphalt', this.low)); // more than one, to blend from surface to surface
    this.hiss = new Loop(m, 'hiss', out, false, 'bandpass');
    this.rattle = new Loop(m, 'rattle', out);
    this.leaves = new Loop(m, 'leaves', out);
    this.whir = new Loop(m, 'whir', out);
    this.grind = new Loop(m, 'metalGrind', out);
    this.slide = new Loop(m, 'powerslide', out);
    this.foot = new Loop(m, 'drag', out);
  }

  event(name: string, data?: EventData) {
    const m = this.m;
    if (name === 'pop') {
      if (!this.struck) this.tail(m.ctx.currentTime);
      this.struck = false; this.snap = 0;
    } else if (name === 'land') this.sloppy = data?.clean === false;
    else if (name === 'bail') {
      this.fell = data?.reason ?? '';
    } else if (name === 'respawn') { // the board is put down and stepped on
      m.play('land', 'board', 0.13, { cut: 5000, rank: RANK.step });
      m.play('foot', 'board', 0.2, { at: m.ctx.currentTime + 0.14, rank: RANK.step });
      this.mode = 'ground'; this.speed = this.fall = this.spin = this.knocks = this.steps = 0;
    }
  }

  /** `ground` tells gravel from brick. `leaves` 0..1 lie under the wheels. `brake` is the player's brake. */
  update(dt: number, k: Rider, ground: Ground, leaves: number, brake: boolean) {
    const m = this.m, now = m.ctx.currentTime, speed = k.vel.length(), rolling = k.mode === 'ground', road = roads[ground], v = speed / REF;

    if (this.fell !== null) { this.falls(this.fell, !!k.runOut); this.fell = null; }
    // ---- the tail strikes: worked out ahead, to the thousandth of a second
    const snap = k.snap ?? 0;
    if (rolling && snap > this.snap && !this.struck) {
      const left = ((TAIL - snap) / (snap - this.snap)) * dt;
      if (left < dt) { this.tail(now + Math.max(0, left)); this.struck = true; }
    } else if (!snap) this.struck = false;
    this.snap = snap;
    // ---- arriving and leaving
    if (k.mode !== this.mode) {
      if (k.mode === 'ground' && this.mode === 'air') { this.fall = k.impact ?? this.fall; this.landed(road, ground); }
      else if (k.mode === 'ground' && this.mode === 'bail') this.event('respawn'); // up again where they fell
      else if (k.mode === 'grind') {
        const steel = k.rail?.kind === 'rail';
        m.play(steel ? 'metalHit' : 'stoneHit', 'board', 0.5 + Math.min(0.25, this.fall * 0.07), { rank: RANK.big });
        if (k.slide) m.play('knock', 'board', 0.35, { rank: RANK.hit });
        this.grind.use(k.slide ? 'boardSlide' : steel ? 'metalGrind' : 'stoneGrind');
      } else if (k.mode === 'air' && this.mode === 'ground') { // the back wheels drop off an edge
        if (speed > 1) m.play('joint', 'board', 0.16, { rank: RANK.small });
      }
      this.mode = k.mode;
    }
    if (ground !== this.ground) {
      if (this.ground && rolling && speed > 0.8 && road.land !== 'landSoft') m.play('joint', 'board', 0.2 + 0.05 * v, { rank: RANK.step }); // the lip between the two
      this.ground = ground;
      if (this.rolls[this.which].plays !== road.loop) {
        let to = -1;
        for (let i = 0; i < this.rolls.length; i++) if (i !== this.which && (to < 0 || !this.rolls[i].on || this.rolls[i].plays === road.loop)) to = i;
        for (let i = 0; i < this.rolls.length; i++) if (this.rolls[i].on && this.rolls[i].plays === road.loop) to = i;
        this.which = to;
        this.rolls[to].use(road.loop);
      }
      this.low.frequency.setTargetAtTime(road.low[0], now, 0.03); this.low.gain.setTargetAtTime(road.low[1], now, 0.03);
      this.mid.frequency.setTargetAtTime(road.mid[0], now, 0.03); this.mid.gain.setTargetAtTime(road.mid[1], now, 0.03);
      if (road.joint) this.toJoint = Math.min(this.toJoint, road.joint[0]);
    }

    // ---- rolling: the road is played at the speed it passes
    const two = k.manual ? 0.62 : 1, press = 1 + 0.25 * Math.abs(k.lean) * Math.min(1, v), on = rolling ? Math.min(1, speed / 0.5) : 0;
    const loud = road.loud * (0.065 + 0.43 * v ** 0.9) * two * press * on;
    const rate = Math.max(0.12, Math.min(3, v ** 0.8));
    const swift = rolling ? 0.03 : 0.007;
    for (let i = 0; i < this.rolls.length; i++) {
      const it = this.rolls[i], mine = i === this.which;
      it.set(dt, mine ? loud : 0, rate, (1100 + 1900 * v) * (road.land === 'landSoft' && ground === 'grass' ? 0.5 : 1), 0, swift);
    }
    this.hiss.set(dt, 0.75 * road.hiss * Math.min(1.8, v * v * 0.45 + v * 0.12) * two * on, 1, 2300 + 900 * v, 0, swift);
    this.rattle.set(dt, road.rattle * Math.min(2, v) * on, 0.8 + 0.2 * v, 9000, 0, swift);
    this.leaves.set(dt, leaves * Math.min(1.4, 0.25 + v * 0.7) * Math.min(1, speed / 0.4) * (rolling ? 1 : 0), 0.7 + 0.35 * v, 9000, 0, 0.05);
    // joints, on time to the sample: first the front wheels, then the back
    if (rolling && road.joint && speed > 0.4) {
      this.toJoint -= speed * dt;
      while (this.toJoint < 0) {
        const at = now + Math.max(0, dt + this.toJoint / speed), hit = road.joint[2] * Math.min(0.5, 0.1 + 0.065 * speed);
        this.crossed++;
        if (!k.manual) m.play('joint', 'board', hit, { at, cut: 2600 + 1500 * v, rank: RANK.step, vary: 0.07 });
        m.play('joint', 'board', hit * 0.82, { at: at + AXLES / speed, rate: 0.93, cut: 2300 + 1500 * v, rank: RANK.step, vary: 0.07 });
        this.toJoint += road.joint[0] * (1 + (Math.random() * 2 - 1) * road.joint[1] / (road.joint[1] > 1 ? road.joint[0] : 1));
      }
    }

    // ---- wheels spinning free
    if (rolling) this.spin = Math.min(1, v * 0.7); else this.spin *= Math.exp(-dt * (k.mode === 'grind' ? 3 : 0.9));
    this.whir.set(dt, k.mode === 'air' || k.mode === 'grind' ? this.spin * 0.16 : 0, 0.75 + this.spin * 0.45, 9000, 0, 0.03);

    // ---- grinds and slides
    const on2 = k.mode === 'grind';
    this.grind.set(dt, on2 ? (this.grind.plays === 'metalGrind' ? 0.95 : 1.25) * Math.min(1.6, 0.35 + 0.55 * v) * (1 + 0.25 * Math.abs(k.balance)) : 0, 0.82 + 0.13 * v, 3500 + 5000 * v, 0, on2 ? 0.012 : 0.01);
    // braking: a powerslide when fast, a shoe on the ground when slow; and the tail when a manual leans too far back
    const soft = ground === 'grass' || ground === 'gravel', stop = rolling && (k.braking ?? brake) && !k.manual && speed > 0.25;
    const tail = rolling && k.manual ? Math.max(0, (-k.balance - 0.62) / 0.38) : 0;
    if (!this.slide.on) this.slide.use(tail ? 'scrape' : 'powerslide');
    this.slide.set(dt, tail ? Math.min(1, tail) * (0.4 + 0.5 * v) : stop && !soft ? Math.max(0, Math.min(1, (speed - 2.6) / 1.5)) * (0.65 + 0.4 * v) : 0, 0.8 + 0.12 * v, 2500 + 3200 * v, 0, 0.035);
    this.foot.set(dt, stop ? (soft ? 0.5 : 0.75) * Math.min(1, speed / 1.5) * (soft ? 1 : 1 - 0.6 * Math.min(1, Math.max(0, (speed - 2.6) / 1.5))) : 0, 0.75 + 0.15 * v, soft ? 1200 : 5500, 0, 0.03);

    // ---- trucks creak when the lean is deep, or thrown over
    const lean = Math.abs(k.lean);
    if (rolling && speed > 1.8 && lean > 0.72) this.toSqueak -= dt * (lean + Math.min(1, Math.abs(k.lean - this.leaned) / Math.max(dt, 1e-3) / 5));
    if (this.toSqueak < 0) { this.toSqueak = 0.5 + Math.random() * 1.5; m.play('squeak', 'board', 0.05 + 0.05 * Math.random(), { rate: 0.9 + 0.25 * Math.random(), rank: RANK.small }); }
    this.leaned = k.lean;

    // ---- shoes
    const p = k.pushPhase, was = this.phase, plant = k.footDown ?? (p > 0.17 && p < 0.6);
    if (rolling && plant && !this.planted) m.play(soft ? 'pushSoft' : 'push', 'board', 0.3 + 0.03 * speed, { rate: 0.95 + 0.03 * speed, cut: soft ? 6000 : 13000, rank: RANK.hit, length: k.pushContact ? 0.12 + k.pushContact * tuning.pushCycle : undefined });
    this.planted = plant;
    if (k.pushChain) { /* the foot never comes back to the board */ }
    else if (rolling && was > 0.4 && was < 0.88 && p >= 0.88) m.play('foot', 'board', 0.24, { rank: RANK.step });
    else if (rolling && was > 0.3 && p < 0.1 && was < 0.88) m.play('foot', 'board', 0.2, { rank: RANK.step }); // cut short
    this.phase = p;
    const turn = k.kickTurn ?? 0;
    if (rolling && turn < this.kick && this.kick > 0.3) m.play(road.land, 'board', 0.13, { cut: 6000, rate: 1.1, rank: RANK.step }); // the front wheels come down
    this.kick = turn;
    if (k.mode === 'air') {
      if (k.flip && this.flipT < 0) m.play('flick', 'board', 0.24, { rank: RANK.step });
      if (!k.flip && this.flipT > 0.6) m.play('catch', 'board', 0.44, { rank: RANK.hit });
    }
    this.flipT = k.flip ? k.flip.t : -1;

    // ---- a wall met too gently to fall
    if (rolling && this.speed - speed > 1.1 && !brake && !this.sloppy && dt < 0.08) m.play('knock', 'board', Math.min(0.5, 0.14 * (this.speed - speed)), { rank: RANK.hit });

    // ---- a fall
    if (k.mode === 'bail') {
      this.toKnock -= dt;
      if (this.knocks > 0 && this.toKnock < 0) {
        const fade = Math.min(1, this.knocks / 5);
        m.play('knock', 'board', (0.16 + 0.36 * Math.random()) * fade, { cut: ground === 'grass' ? 1400 : 5000 + 9000 * Math.random(), rate: 0.88 + 0.3 * Math.random(), rank: RANK.step });
        this.knocks--;
        this.toKnock = 0.07 + Math.random() * 0.17;
      }
      if ((this.steps > 0) && (this.toStep -= dt) < 0) { // running it off
        this.steps--; this.toStep = 0.2 + 0.03 * (5 - this.steps);
        m.play(soft ? 'pushSoft' : 'foot', 'board', 0.3, { rate: 0.8, length: 0.16, rank: RANK.step });
      }
      if (!this.up && (k.rise === undefined ? k.bailT > tuning.bailTime - 0.85 : k.rise > 0)) { // getting up
        this.up = true;
        m.play('cloth', 'board', 0.13, { rate: 0.9, rank: RANK.step });
        m.play(soft ? 'pushSoft' : 'push', 'board', 0.1, { rate: 0.85, at: now + 0.3, rank: RANK.step });
        m.play('foot', 'board', 0.13, { rate: 0.8, at: now + 0.58, rank: RANK.step });
      }
    }
    this.sloppy = false;
    this.speed = speed;
    this.fall = k.mode === 'air' ? Math.max(0, -k.vel.dot(k.up)) : 0;
  }

  private tail(at: number) {
    const soft = this.ground === 'grass' || this.ground === 'gravel';
    this.m.play('pop', 'board', 0.85, { at, cut: soft ? 1600 : this.ground === 'wood' ? 7000 : 17000, rank: RANK.big });
    if (this.ground === 'wood') this.m.play('landWood', 'board', 0.16, { at, rank: RANK.small });
  }
  private falls(reason: string, onFoot: boolean) {
    const m = this.m, hard = Math.min(1, 0.45 + this.speed / 12 + this.fall / 14), soft = this.ground === 'grass';
    if (!onFoot) {
      m.play('body', 'board', 0.75 * hard, { cut: soft ? 700 : 5000, rank: RANK.big });
      m.play('cloth', 'board', 0.2 * hard, { rank: RANK.step });
    }
    m.play('knock', 'board', 0.6 * hard, { cut: soft ? 1500 : 15000, rank: RANK.hit });
    if (/rail/i.test(reason)) m.play('metalHit', 'board', 0.4, { rank: RANK.hit });
    this.knocks = /stairs/i.test(reason) ? 9 : 5;
    this.toKnock = 0.1;
    this.steps = onFoot ? 5 : 0; this.toStep = 0.04;
    this.up = onFoot; // no getting up when nobody lay down
  }
  private landed(road: Road, ground: Ground) {
    const m = this.m, hard = Math.min(1, this.fall / 6.5);
    if (hard < 0.06) return;
    m.play(road.land, 'board', 0.2 + 0.78 * hard, { cut: 3500 + 13000 * hard, rate: 1.06 - 0.1 * hard, rank: RANK.big });
    if (ground === 'brick' || ground === 'gravel') m.play('knock', 'board', 0.12 + 0.2 * hard, { at: m.ctx.currentTime + 0.03, cut: 6000, rank: RANK.step });
    if (hard > 0.75) m.play('body', 'board', 0.22 * hard, { cut: 500, rank: RANK.step }); // knees and shoes
    if (this.sloppy) { m.play('push', 'board', 0.42, { rate: 1.15, rank: RANK.hit }); m.play('squeak', 'board', 0.16, { rank: RANK.step }); }
    this.toJoint = Math.max(this.toJoint, 0.25);
  }
}

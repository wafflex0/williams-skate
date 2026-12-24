import type { CampusGround } from '../world/ground';
import { fromMiddle } from '../world/street';
import { AIR, CROUCH, LANDING, STEP_FAR, STEP_TIME, stepped, STUMBLE, stumbled, TURN_TIME, turned, type Leap } from './leap';
import { spot } from './network';
import { limit, liftAt, type Blocks, type Crossing, type Walk, type WalkGraph } from './paths';
import { approach, clamp, Random, wrap } from './random';
import type { View } from './view';

/** The part of the skater that life looks at and may act on. */
export interface Rolling {
  readonly pos: { x: number; y: number; z: number };
  readonly vel: { x: number; y: number; z: number };
  readonly mode: string;
  /** Easy landings: running into someone does not end in a fall. */
  readonly easy?: boolean;
  bail(reason: string): void;
  blocked(nx: number, nz: number, depth: number): void;
}
export interface Bench { x: number; y: number; z: number; yaw: number }
export type Doing = 'walk' | 'stand' | 'sit' | 'stumble' | 'leap';
/** The parts of getting out of the way: the jump or the quick step, turning to look after him, a word about it, turning back. */
export type Act = 'jump' | 'step' | 'turn' | 'gawk' | 'return';
export const CLIPS = ['walkM', 'walkF', 'walkCool', 'walkFast', 'idleM', 'idleF', 'look', 'talk', 'listen', 'phone', 'sitM', 'sitF', 'stagger', 'dust', 'shrug'] as const;
export type Clip = (typeof CLIPS)[number] | Leap;
/** Ground speed of each walking clip, metres per second. */
const stride: Partial<Record<Clip, number>> = { walkM: 1.25, walkF: 1.24, walkCool: 1.05, walkFast: 1.6 };

/** Radius that is kept populated, and how far away people are still drawn. */
export const PEOPLE_RADIUS = 285, PEOPLE_DRAWN = 240;
export const CROWD = 240;
const PER_KM = 56;
const BODIES = 7;
/** The first bodies are women. */
export const FEMALE = 3;
/** Closer than this between middles and it would have been a bump; nearer than `SCARE` and they jump. */
export const TOUCH = 0.5;
const SCARE = 0.8, SIT_SCARE = 1.25;
/** His way is looked at this many steps of this many seconds ahead. */
const STEPS = 22, TICK = 0.05;
/** At a slow roll they only step aside. */
const SLOW = 1.5;
const GRAVITY = 9.81;
/** Metres from the start of a jump, `t` seconds after the fright. */
const carried = (t: number, far: number, air: number, size: number) => (t < CROUCH ? 0 : t < CROUCH + air ? (far * (t - CROUCH)) / air : far + stumbled(t - CROUCH - air) * size);

export class Person {
  alive = false;
  doing: Doing = 'walk';
  // ---- where: a distance along a walk and an offset to its right
  walk = 0;
  s = 0;
  dir: 1 | -1 = 1;
  lat = 0;
  x = 0; y = 0; z = 0;
  /** Facing, 0 looks to +z. */
  yaw = 0;
  v = 0;
  // ---- who
  body = 0;
  pace = 1.3;
  scale = 1;
  girth = 1;
  bag = -1;
  top = 0; bottom = 0; skin = 0; hair = 0;
  gait: Clip = 'walkM';
  rest: Clip = 'idleM';
  // ---- with whom: a companion follows its leader
  leader: Person | null = null;
  side = 1;
  bench = -1; seat = 0;
  // ---- moment to moment
  prefer = 0.4;
  dodge = 0;
  alert = 0;
  head = 0;
  timer = 0;
  waiting = 0;
  onRoad = false;
  /** Seconds a car has been in the way; after a moment they wave it on, and in the end they turn round. */
  held = 0;
  near = false;
  pushX = 0; pushZ = 0;
  spin = 0;
  tiltX = 0; tiltZ = 0;
  hop = 0;
  /** The hop, and the bounce of the backpack, now and in the last frame. */
  phop = 0; jolt = 0; pjolt = 0;
  // ---- out of the way: what they are at, its clock, how long it takes, and the jump from here to there
  act: Act = 'jump';
  clock = 0;
  span = 0;
  fromX = 0; fromY = 0; fromZ = 0;
  toX = 0; toY = 0; toZ = 0;
  yaw0 = 0; turning = 0;
  /** How early this one jumps, in seconds before the skater is there. */
  nerve = 0.5;
  /** What they call out while jumping, for the sound; `Students.shouts` counts up with each. */
  said: '' | 'whoa' | 'hey' = '';
  /** Height above the path, while they come back from where they landed. */
  above = 0;
  // ---- animation: a clip, its clock, and the clip it fades from
  clip: Clip = 'walkM';
  time = 0;
  old: Clip = 'walkM';
  oldTime = 0;
  fade = 1;
  /** Position last frame, for motion blur and checks. */
  px = 0; py = 0; pz = 0; pyaw = 0;
  /** The drawn pose of the last picture and its number, kept by the view. */
  readonly was = new Float32Array(4);
  seen = -1;

  play(c: Clip, at = 0) {
    if (c === this.clip) return;
    this.old = this.clip; this.oldTime = this.time;
    this.clip = c; this.time = at; this.fade = 0;
  }
}

const tops = [0x6b4f8c, 0x4b2a75, 0x2d3440, 0x23272e, 0x7d1f2b, 0x1f3f66, 0xb9b4a6, 0xd8d5cc, 0x5c6b4a, 0x9a5b2c, 0x3f5f5a, 0x8b8f96, 0xc2a14a, 0x506a8c, 0xa7473a, 0xe4dfd2, 0x6d3b52, 0x33533c];
const bottoms = [0x2c3a52, 0x3c4c66, 0x5b7391, 0x25282e, 0x6f6450, 0x8d7f63, 0x3b3f45, 0x46556d, 0x4d4436];
const skins = [0xc9987c, 0xbf8c70, 0xb58062, 0xa36d4b, 0x8c5839, 0x724529, 0x563321, 0x432718];
const hairs = [0x17120f, 0x241a14, 0x3a2719, 0x5a3b22, 0x7b522e, 0xa87b45, 0xc9a266, 0x7a3b1e];
const bags = [0x23272e, 0x2d3b55, 0x5a2e35, 0x4b5a3a, 0x6b6f76, 0x7a5a34, 0x3b2a59];
const naturalSkin = [0, 0, 1, 4, 2, 6, 0]; // what each body's own face suits: index into skins

export class Students {
  readonly people: Person[];
  readonly bySeat: (Person | null)[][];
  /** Set by a test or by the traffic: may a person step onto this crossing now? */
  mayCross: (c: Crossing) => boolean = () => true;
  /** Set by the traffic: is a car standing or rolling over this point? */
  carAt: (x: number, y: number, z: number) => boolean = () => false;
  /** How many students were knocked off balance; the sound listens to this. */
  bumps = 0;
  /** How many have jumped, and how many of them called out: see `Person.said`. */
  leaps = 0;
  shouts = 0;
  /** Set by the traffic: is a car standing here, or about to come by? */
  carNear: (x: number, z: number) => boolean = () => false;
  /** Where the skater will be, step by step, and how fast he is turning. */
  private readonly trail = new Float32Array(STEPS * 2);
  private heading = 0; private swing = 0; private speed = 0;
  private blocker: Person | null = null;
  private readonly spots: { walk: number; s: number; x: number; z: number; wide: number }[] = [];
  private readonly s0 = spot();
  private readonly near: Person[] = [];
  private sx = 0; private sz = 0;
  private lastX = NaN; private lastZ = NaN;
  private census = 0;
  private wanted = CROWD;

  constructor(readonly graph: WalkGraph, private readonly ground: CampusGround, _blocks: Blocks, readonly benches: Bench[], private readonly random = new Random(), count = CROWD) {
    this.people = Array.from({ length: count }, () => new Person());
    this.people.forEach((p, i) => this.dress(p, i));
    this.bySeat = benches.map(() => [null, null]);
    for (const w of graph.walks) {
      if (w.drive) continue;
      // Shops draw three times as many people as a campus path.
      const n = Math.max(1, Math.round(w.line.length / 7)) * 3;
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.5) / n) * w.line.length;
        if (graph.crossingsOf[w.id].some((c) => s > c.from - 1.5 && s < c.to + 1.5)) continue;
        w.line.sample(s, this.s0);
        if (i % 3 !== 1 && !(w.way.c === 'footway' && fromMiddle(this.s0.x, this.s0.z) < 10)) continue;
        this.spots.push({ walk: w.id, s, x: this.s0.x, z: this.s0.z, wide: limit(w.right, w, s) - limit(w.left, w, s) });
      }
    }
  }

  private dress(p: Person, i: number) {
    const r = this.random, pick = (l: number[]) => l[r.int(l.length)];
    p.body = i % BODIES;
    const female = p.body < FEMALE;
    p.gait = female ? (r.chance(0.7) ? 'walkF' : 'walkFast') : r.chance(0.65) ? 'walkM' : 'walkCool';
    p.rest = female ? 'idleF' : 'idleM';
    p.scale = r.range(0.94, 1.05);
    p.girth = r.range(0.93, 1.14);
    p.pace = p.gait === 'walkFast' ? r.range(1.5, 1.8) : r.range(1.1, 1.5);
    p.bag = r.chance(0.6) ? pick(bags) : -1;
    p.top = r.chance(0.1) ? -1 : pick(tops);
    p.bottom = pick(bottoms);
    const own = naturalSkin[p.body];
    p.skin = skins[p.body === 5 ? 5 + r.int(3) : p.body === 3 ? 3 + r.int(4) : clamp(own + r.int(6), 0, 6)];
    p.hair = skins.indexOf(p.skin) > 3 ? hairs[r.int(3)] : pick(hairs);
    p.prefer = r.range(0.2, 0.7);
    p.nerve = r.range(0.5, 0.58);
  }

  /** Everyone within the populated radius is alive; a big jump of the skater refills the place at once. */
  private populate(x: number, z: number, view: View, dt: number) {
    const jump = !(Math.hypot(x - this.lastX, z - this.lastZ) < 30);
    this.lastX = x; this.lastZ = z;
    this.census -= dt;
    if (jump || this.census <= 0) {
      this.census = 1;
      let n = 0;
      for (const q of this.spots) if (Math.hypot(q.x - x, q.z - z) < PEOPLE_RADIUS) n++;
      this.wanted = Math.min(this.people.length, Math.round((n * 7 * PER_KM) / 1000));
    }
    let alive = 0;
    for (const p of this.people) {
      if (p.alive && (jump || p.leader === null) && Math.hypot(p.x - x, p.z - z) > PEOPLE_RADIUS + 25 && (jump || view.distance(p.x, p.z) > PEOPLE_DRAWN + 5 || !view.exposed(p.x, p.y, p.z))) this.release(p);
      if (p.alive) alive++;
    }
    if (!this.spots.length) return;
    for (let tries = jump ? 6000 : 10; tries > 0 && alive < this.wanted; tries--) alive += this.arrive(x, z, view, jump);
  }

  private release(p: Person) {
    p.alive = false;
    if (p.bench >= 0) { this.bySeat[p.bench][p.seat] = null; p.bench = -1; }
    for (const q of this.people) if (q.leader === p) { q.leader = null; }
    p.leader = null;
  }
  private free(): Person | null {
    const n = this.people.length, k = this.random.int(n);
    for (let i = 0; i < n; i++) if (!this.people[(k + i) % n].alive) return this.people[(k + i) % n];
    return null;
  }

  private arrive(x: number, z: number, view: View, cut: boolean): number {
    const r = this.random;
    // `cut` is a jump to another place: everything is new to the eye, but nobody lands on the skater.
    const allowed = (px: number, py: number, pz: number) => (cut ? Math.hypot(px - x, pz - z) > 5 : view.distance(px, pz) > PEOPLE_DRAWN + 5 || !view.exposed(px, py, pz));
    if (this.benches.length && r.chance(0.16)) {
      const b = r.int(this.benches.length), bench = this.benches[b], seat = r.int(2);
      if (this.bySeat[b][seat] || Math.hypot(bench.x - x, bench.z - z) > PEOPLE_RADIUS || !allowed(bench.x, bench.y, bench.z)) return 0;
      const p = this.free();
      if (!p) return 0;
      this.born(p);
      p.doing = 'sit'; p.bench = b; p.seat = seat; p.yaw = bench.yaw; p.v = 0;
      const off = seat ? 0.42 : -0.42;
      p.x = bench.x + Math.cos(bench.yaw) * off; p.z = bench.z - Math.sin(bench.yaw) * off; p.y = bench.y;
      p.clip = p.old = p.body < FEMALE ? 'sitF' : 'sitM';
      p.time = r.range(0, 5);
      this.bySeat[b][seat] = p;
      this.settle(p);
      return 1;
    }
    const q = this.spots[r.int(this.spots.length)];
    if (Math.hypot(q.x - x, q.z - z) > PEOPLE_RADIUS || !allowed(q.x, this.ground.heightAt(q.x, q.z), q.z)) return 0;
    for (const o of this.people) if (o.alive && Math.abs(o.x - q.x) < 3 && Math.abs(o.z - q.z) < 3) return 0;
    const p = this.free();
    if (!p) return 0;
    this.born(p);
    p.walk = q.walk; p.s = q.s; p.dir = r.chance(0.5) ? 1 : -1;
    const w = this.graph.walks[q.walk];
    const chat = q.wide > 1 && r.chance(0.16);
    if (chat) {
      p.doing = 'stand';
      p.timer = r.range(25, 90);
      p.lat = p.dir * 9; // as far to the side as the path allows
      p.clip = p.old = r.chance(0.4) ? 'phone' : r.chance(0.5) ? 'look' : p.rest;
    } else { p.doing = 'walk'; p.v = p.pace; p.lat = p.dir * p.prefer; p.clip = p.old = p.gait; }
    p.time = r.range(0, 3);
    this.place(p, w);
    if (!allowed(p.x, p.y, p.z)) { p.alive = false; return 0; }
    if (chat) p.yaw = Math.atan2(this.s0.x - p.x, this.s0.z - p.z) + r.range(-0.5, 0.5) + (fromMiddle(p.x, p.z) < 11 && r.chance(0.6) ? Math.PI : 0); // some look into the shop windows
    this.settle(p);
    if (!r.chance(chat ? 0.6 : 0.34)) return 1;
    // ---- somebody comes along
    const m = this.free();
    if (!m) return 1;
    this.born(m);
    m.walk = p.walk; m.s = clamp(p.s + (chat ? 0.95 : 0), 0, w.line.length); m.dir = p.dir; m.lat = chat ? p.lat : p.lat + p.dir * 0.7;
    m.time = r.range(0, 3);
    if (chat) {
      m.doing = 'stand'; m.timer = p.timer;
      this.place(m, w);
      if (!allowed(m.x, m.y, m.z)) { m.alive = false; return 1; }
      p.clip = p.old = 'talk'; m.clip = m.old = r.chance(0.5) ? 'listen' : 'talk';
      p.yaw = Math.atan2(m.x - p.x, m.z - p.z); m.yaw = p.yaw + Math.PI;
    } else {
      m.doing = 'walk'; m.leader = p; m.side = r.chance(0.5) ? 1 : -1; m.v = p.v; m.clip = m.old = m.gait;
      m.lat = clamp(p.lat + m.side * p.dir * 0.7, limit(w.left, w, m.s), limit(w.right, w, m.s));
      this.place(m, w);
      if (!allowed(m.x, m.y, m.z)) { this.release(m); return 1; }
    }
    this.settle(m);
    return 2;
  }
  private born(p: Person) {
    p.alive = true;
    p.leader = null; p.bench = -1;
    p.dodge = p.alert = p.head = p.waiting = p.held = p.spin = p.tiltX = p.tiltZ = p.hop = p.phop = p.jolt = p.pjolt = p.timer = p.above = 0;
    p.onRoad = false;
    p.fade = 1;
  }
  private settle(p: Person) { p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw; }

  /** Puts a person exactly at their distance and offset. */
  private place(p: Person, w: Walk) {
    p.lat = clamp(p.lat, limit(w.left, w, p.s), limit(w.right, w, p.s));
    const s = w.line.sample(p.s, this.s0);
    p.x = s.x - s.dz * p.lat; p.z = s.z + s.dx * p.lat;
    p.y = this.ground.heightAt(p.x, p.z) + liftAt(w, p.s);
    p.yaw = Math.atan2(s.dx * p.dir, s.dz * p.dir);
  }

  update(dt: number, skater: Rolling, view: View) {
    const sx = skater.pos.x, sz = skater.pos.z;
    const px = this.lastX, pz = this.lastZ, jumped = !(Math.hypot(sx - px, sz - pz) < 30);
    this.sx = sx; this.sz = sz;
    this.populate(sx, sz, view, dt);
    for (const c of this.graph.crossings) c.waiting = c.walking = 0;
    const near = this.near;
    near.length = 0;
    for (const p of this.people) {
      if (!p.alive) continue;
      p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw; p.phop = p.hop; p.pjolt = p.jolt;
      p.near = Math.abs(p.x - sx) < 60 && Math.abs(p.z - sz) < 60;
      if (p.near) near.push(p);
    }
    this.foresee(skater, dt, jumped);
    for (const p of near) this.react(p, skater, dt);
    for (const p of this.people) if (p.alive) {
      if (p.doing === 'walk') this.stroll(p, dt);
      else if (p.doing === 'stand') this.linger(p, dt);
      else if (p.doing === 'stumble') this.recover(p, dt);
      else if (p.doing === 'leap') this.evade(p, skater, dt);
      this.animate(p, dt);
    }
    this.separate();
    if (!jumped) this.collide(skater, px, pz);
  }

  // ---------------------------------------------------------------- the skater and other people

  /** Where he will be if he keeps riding and turning as he does now. */
  private foresee(k: Rolling, dt: number, jumped: boolean) {
    const v = Math.hypot(k.vel.x, k.vel.z), h = v > 0.2 ? Math.atan2(k.vel.x, k.vel.z) : this.heading;
    const rate = jumped || this.speed < 0.5 ? 0 : clamp(wrap(h - this.heading) / dt, -3, 3);
    this.swing = jumped ? 0 : this.swing + (rate - this.swing) * Math.min(1, dt * 14);
    this.heading = h;
    this.speed = v;
    let x = k.pos.x, z = k.pos.z, a = h;
    for (let i = 0; i < STEPS; i++) {
      this.trail[i * 2] = x; this.trail[i * 2 + 1] = z;
      a += this.swing * TICK * 0.5;
      x += Math.sin(a) * v * TICK; z += Math.cos(a) * v * TICK;
      a += this.swing * TICK * 0.5;
    }
  }

  /** Looks up when he is close; at the last moment, if he really is going to hit them, gets out of the way. */
  private react(p: Person, k: Rolling, dt: number) {
    const dx = p.x - k.pos.x, dz = p.z - k.pos.z, d = Math.hypot(dx, dz), v = this.speed;
    p.alert = Math.max(0, p.alert - dt);
    const level = Math.abs(k.pos.y - p.y) < 2.5 && k.mode !== 'bail';
    // still on their feet after a jump: he may be coming back
    const ready = p.doing === 'walk' || p.doing === 'stand' || (p.doing === 'leap' && (p.act === 'jump' ? p.clock > CROUCH + p.span + 0.5 : p.act !== 'step' || p.clock > STEP_TIME * 0.8));
    if (level && v > 0.3 && d < 2 + v * 1.2 && (ready || (p.doing === 'sit' && p.clip !== 'flinch'))) {
      const fx = Math.sin(p.yaw) * p.v, fz = Math.cos(p.yaw) * p.v, scare = p.doing === 'sit' ? SIT_SCARE : SCARE;
      let miss = Infinity, when = 0, pace = v;
      for (let i = 0; i < STEPS - 1; i++) {
        // the nearest point of each piece of his way
        const ax = this.trail[i * 2] - p.x - fx * i * TICK, az = this.trail[i * 2 + 1] - p.z - fz * i * TICK;
        const bx = this.trail[i * 2 + 2] - p.x - fx * (i + 1) * TICK - ax, bz = this.trail[i * 2 + 3] - p.z - fz * (i + 1) * TICK - az;
        const l = bx * bx + bz * bz, u = l > 1e-9 ? clamp(-(ax * bx + az * bz) / l, 0, 1) : 0, m = Math.hypot(ax + bx * u, az + bz * u);
        if (m < miss - 1e-4) { miss = m; when = (i + u) * TICK; pace = Math.sqrt(l) / TICK; }
      }
      if (v < SLOW) {
        const f = -(dx * -k.vel.x + dz * -k.vel.z) / v, r = Math.abs(dx * k.vel.z - dz * k.vel.x) / v;
        if (f > 0 && d < 1.3 && r < 0.62 && p.doing !== 'sit') this.flee(p, k, true);
      } else if (miss < scare) {
        const contact = when - Math.sqrt(Math.max(0, TOUCH * TOUCH - miss * miss)) / Math.max(pace, 0.5);
        // too late, and he only brushes past: nothing to jump for
        if (contact < p.nerve && (contact > 0.3 || miss < 0.62)) { if (p.doing === 'sit') this.startle(p); else this.flee(p, k, false); }
      }
    }
    const to = wrap(Math.atan2(-dx, -dz) - p.yaw);
    // walking into him while he stands about: round him
    if (level && v <= 0.3 && d < 1 && p.doing === 'walk' && Math.abs(to) < 0.6) this.flee(p, k, true);
    // a glance when he is a second and a half away, never behind their back
    const comes = level && d < 14 && v > 2 && dx * k.vel.x + dz * k.vel.z > 0 && d < v * 1.6 && Math.abs(to) < 1.9;
    const looks = p.alert > 0 || comes || (d < 12 && k.mode === 'bail' && Math.abs(to) < 2.2);
    p.head = approach(p.head, looks ? clamp(to, -1.25, 1.25) : 0, 5 * dt);
  }

  /** A sitting one pulls up the legs and leans back. */
  private startle(p: Person) {
    if (p.clip === 'flinch') return;
    p.play('flinch');
    p.alert = 1.8;
    this.leaps++;
  }

  /** Picks the freer side and jumps, or takes two quick steps when he only rolls. */
  private flee(p: Person, k: Rolling, slow: boolean, again = false): void {
    const r = this.random, v = Math.max(this.speed, 0.3), still = this.speed <= 0.3, hx = still ? -Math.sin(p.yaw) : k.vel.x / v, hz = still ? -Math.cos(p.yaw) : k.vel.z / v, air = r.range(0.37, 0.48);
    const size = p.scale * p.girth, slide = slow ? 0 : STUMBLE * size;
    this.blocker = null;
    let best = -Infinity, bx = 0, bz = 0, bd = 0;
    for (const side of [1, -1]) for (const slant of [0, 0.5, -0.4, 1]) for (const far of slow ? [STEP_FAR * size] : [r.range(1.3, 1.8), 1.2, 0.8, 0.45]) {
      const c = Math.cos(slant), s = Math.sin(slant), x = hz * side * c + hx * s, z = -hx * side * c + hz * s;
      const reach = far + slide, ex = p.x + x * reach, ez = p.z + z * reach;
      if (!this.graph.open(ex, ez) || !this.graph.open(p.x + x * reach * 0.5, p.z + z * reach * 0.5) || this.carNear(p.x + x * far, p.z + z * far)) continue;
      const y = this.graph.heightAt(p.x + x * far, p.z + z * far);
      if (Math.abs(y - p.y) > 0.45 || Math.abs(this.graph.heightAt(ex, ez) - y) > 0.2 || this.graph.walled(p.x, p.z, ex, ez)) continue;
      if (this.crowded(p, ex, ez, slow ? 0 : far, air)) continue;
      // how close does he come on the way?
      let clear = 9;
      for (let i = 0; i < STEPS; i++) {
        const t = i * TICK, gone = slow ? stepped(t) * size : carried(t, far, air, size);
        clear = Math.min(clear, Math.hypot(p.x + x * gone - this.trail[i * 2], p.z + z * gone - this.trail[i * 2 + 1]));
      }
      const score = Math.min(clear, 1.2) * 2 - Math.max(0, 0.65 - clear) * 8 - Math.abs(slant) * 0.35 + r.range(0, 0.45) - (far < 1.2 ? 0.2 : 0) - (far < 0.8 ? 0.3 : 0) - (this.graph.road(ex, ez) ? 0.6 : 0);
      if (score > best) { best = score; bx = x; bz = z; bd = far; }
    }
    // A friend is in the way: the friend jumps first, then there is room.
    const f = this.blocker as Person | null;
    this.blocker = null;
    if (best < 0.9 && !again && f && (f.doing === 'walk' || f.doing === 'stand')) {
      this.flee(f, k, slow, true);
      return this.flee(p, k, slow, true);
    }
    for (const q of this.people) if (q.leader === p) q.leader = null;
    p.leader = null;
    p.doing = 'leap'; p.act = slow ? 'step' : 'jump';
    p.clock = 0; p.v = 0; p.dodge = 0;
    p.alert = 3;
    p.span = air;
    p.fromX = p.x; p.fromY = p.y; p.fromZ = p.z;
    p.toX = p.x + bx * bd; p.toZ = p.z + bz * bd;
    p.toY = bd ? this.graph.heightAt(p.toX, p.toZ) : p.y;
    // The jump is drawn to four sides of the body; in the air they turn the little that is left.
    const a = bd ? wrap(Math.atan2(bx, bz) - p.yaw) : Math.PI, quarter = slow ? (a > 0 ? 1 : -1) : Math.round(a / (Math.PI / 2));
    p.yaw0 = p.yaw;
    p.turning = wrap(a - quarter * (Math.PI / 2));
    if (!slow && quarter && r.chance(0.12) && air > 0.42) p.turning += Math.PI * 2 * Math.sign(quarter); // all the way round
    // two at once do not jump alike
    const twin = this.near.find((o) => o !== p && o.doing === 'leap' && o.act === 'jump' && o.clock < 0.4 && Math.hypot(o.x - p.x, o.z - p.z) < 2.5);
    const star = twin ? twin.clip.startsWith('tuck') : r.chance(0.45);
    p.play(slow ? (quarter > 0 ? 'stepL' : 'stepR') : quarter === 0 ? 'leapF' : Math.abs(quarter) === 2 ? 'leapB' : quarter > 0 ? (star ? 'starL' : 'tuckL') : star ? 'starR' : 'tuckR');
    if (slow) { p.said = ''; return; }
    this.leaps++;
    p.said = r.chance(0.5) ? 'whoa' : r.chance(0.4) ? 'hey' : '';
    if (p.said) this.shouts++;
  }
  /** Would a jump that ends here run into somebody or a bench? */
  private crowded(p: Person, ex: number, ez: number, far: number, air: number): boolean {
    const lx = ex - p.x, lz = ez - p.z, l = lx * lx + lz * lz || 1;
    const hits = (ox: number, oz: number, room: number) => {
      if (Math.hypot(ox - p.x, oz - p.z) < room && (ox - p.x) * lx + (oz - p.z) * lz <= 0) return false; // already this close, and going away
      const u = clamp(((ox - p.x) * lx + (oz - p.z) * lz) / l, 0, 1);
      return Math.hypot(p.x + lx * u - ox, p.z + lz * u - oz) < room;
    };
    for (const o of this.near) {
      if (o === p || Math.abs(o.x - ex) > 6 || Math.abs(o.z - ez) > 6) continue;
      if (o.doing === 'leap' && o.act === 'jump') { // both on the way at once
        const ax = o.toX - o.fromX, az = o.toZ - o.fromZ, al = Math.hypot(ax, az) || 1, L = Math.sqrt(l), now = Math.hypot(o.x - p.x, o.z - p.z);
        for (let t = 0.1; t < 1.5; t += 0.1) {
          const u = carried(o.clock + t, al, o.span, o.scale * o.girth) / al, w = far ? carried(t, far, air, p.scale * p.girth) / L : stepped(t) / STEP_FAR;
          if (Math.hypot(o.fromX + ax * u - p.x - lx * w, o.fromZ + az * u - p.z - lz * w) < Math.min(0.62, now - 0.02)) { this.blocker = o; return true; }
        }
        continue;
      }
      if (hits(o.x, o.z, 0.62)) { this.blocker = o; return true; }
      if (o.v > 0.3 && hits(o.x + Math.sin(o.yaw) * o.v * 0.6, o.z + Math.cos(o.yaw) * o.v * 0.6, 0.6)) return true;
    }
    for (const b of this.benches) if (Math.abs(b.x - ex) < 5 && Math.abs(b.z - ez) < 5 && hits(b.x, b.z, 1.05)) return true;
    return false;
  }

  /** The jump itself, looking after him, and turning back to the path. */
  private evade(p: Person, k: Rolling, dt: number) {
    p.clock += dt;
    const t = p.clock, size = p.scale * p.girth, lx = p.toX - p.fromX, lz = p.toZ - p.fromZ, l = Math.hypot(lx, lz);
    p.fade = Math.min(1, p.fade + dt * (p.act === 'jump' || p.act === 'step' ? 12 : 5));
    if (p.act === 'jump') {
      const land = CROUCH + p.span, u = clamp((t - CROUCH) / p.span, 0, 1), after = t - land, on = after > 0 && l ? (stumbled(after) * size) / l : 0;
      p.x = p.fromX + lx * (u + on); p.z = p.fromZ + lz * (u + on);
      p.y = after > 0 ? this.graph.heightAt(p.x, p.z) : p.fromY + (p.toY - p.fromY) * u;
      p.hop = 0.5 * GRAVITY * p.span * p.span * u * (1 - u);
      p.yaw = p.yaw0 + p.turning * u * u * (3 - 2 * u);
      // the pack comes up late and drops late
      const b = clamp((t - CROUCH - 0.12) / p.span, 0, 1), c = clamp((after - 0.1) / 0.35, 0, 1);
      p.jolt = 0.05 * Math.sin(b * Math.PI) - 0.02 * Math.sin(c * Math.PI);
      p.time = t < CROUCH ? t : after < 0 ? CROUCH + u * AIR : CROUCH + AIR + after;
      if (after > LANDING) this.next(p, k);
    } else if (p.act === 'step') {
      const u = l ? Math.min(1, stepped(t) / STEP_FAR) : 0;
      p.x = p.fromX + lx * u; p.z = p.fromZ + lz * u;
      p.y = p.fromY + (p.toY - p.fromY) * u;
      p.yaw = p.yaw0 + p.turning * u;
      p.time = t;
      if (t > STEP_TIME) this.next(p, k);
    } else if (p.act === 'gawk') {
      p.time += dt;
      if (t > p.span) this.next(p, k);
    } else {
      p.yaw = p.yaw0 + p.turning * turned(t / p.span);
      p.time = (t / p.span) * TURN_TIME;
      if (t > p.span) this.next(p, k);
    }
  }
  /** Turns on the spot by real steps; small angles are left to the head. */
  private pivot(p: Person, to: number, act: 'turn' | 'return', slack: number): boolean {
    const a = wrap(to - p.yaw);
    if (Math.abs(a) < slack) return false;
    p.act = act; p.clock = 0;
    p.yaw0 = p.yaw; p.turning = a - Math.sign(a) * slack * 0.5;
    p.span = TURN_TIME * (0.75 + 0.3 * Math.abs(p.turning));
    p.play(a > 0 ? 'turnL' : 'turnR');
    return true;
  }
  private next(p: Person, k: Rolling) {
    const r = this.random, was = p.act;
    p.yaw = wrap(p.yaw); p.pyaw = p.yaw; p.hop = p.jolt = 0;
    if (was === 'jump' && r.chance(0.85) && this.pivot(p, Math.atan2(k.pos.x - p.x, k.pos.z - p.z), 'turn', 0.9)) return;
    if ((was === 'jump' || was === 'turn') && r.chance(0.85)) {
      p.act = 'gawk'; p.clock = 0; p.alert = 2;
      const c: Clip = r.chance(0.4) ? 'huff' : r.chance(0.5) ? 'shrug' : p.rest;
      p.span = c === 'huff' ? 1.5 : c === 'shrug' ? 1.7 : r.range(0.6, 1.2);
      p.play(c);
      return;
    }
    if (was !== 'return') {
      this.join(p);
      p.alert = Math.min(p.alert, 0.4);
      const s = this.graph.walks[p.walk].line.sample(p.s, this.s0);
      if (this.pivot(p, Math.atan2(s.dx * p.dir, s.dz * p.dir), 'return', 0.5)) return;
    }
    p.doing = 'walk'; p.v = 0;
    this.join(p);
  }
  /** Where they are now, told as a place along their path. */
  private join(p: Person) {
    const w = this.graph.walks[p.walk], s = w.line.sample(p.s, this.s0);
    for (let i = 0; i < 2; i++) { p.s = clamp(p.s + (p.x - s.x) * s.dx + (p.z - s.z) * s.dz, 0, w.line.length); w.line.sample(p.s, s); }
    p.lat = -(p.x - s.x) * s.dz + (p.z - s.z) * s.dx;
    p.above = p.y - this.ground.heightAt(p.x, p.z) - liftAt(w, p.s);
  }

  private stroll(p: Person, dt: number) {
    const g = this.graph;
    const was = p.lat;
    let w = g.walks[p.walk], want = p.pace;
    const L = p.leader;
    if (L && (!L.alive || L.doing !== 'walk')) p.leader = null;

    // ---- keep out of each other's way
    let dodge = 0;
    if (p.near) {
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      for (const o of this.near) {
        if (o === p || o === L || o.leader === p) continue;
        const dx = (o.doing === 'leap' ? o.toX : o.x) - p.x, dz = (o.doing === 'leap' ? o.toZ : o.z) - p.z, f = dx * fx + dz * fz;
        if (f < 0.1 || f > 4) continue;
        const r = -dx * fz + dz * fx; // to my right
        if (Math.abs(r) > 0.75) continue;
        if (o.doing === 'leap' && f < 0.75) { want = 0; p.v = Math.min(p.v, 0.3); } // lets them find their feet
        const facing = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz, still = o.v < 0.3;
        if (facing < -0.2 && !still) dodge = 0.55;                       // both keep right
        else if (still || o.v < p.v - 0.1) { dodge = r > 0 ? -0.8 + r : 0.8 + r; if (f < 1.1) want = Math.min(want, Math.max(0.35, o.v)); }
        else if (f < 1.2) want = Math.min(want, o.v * 0.95);
      }
      // round a skater who stands about
      const dx = this.sx - p.x, dz = this.sz - p.z, f = dx * fx + dz * fz, r = -dx * fz + dz * fx;
      if (this.speed < 0.4 && f > 0 && f < 3.5 && Math.abs(r) < 0.85) { dodge = r > 0 ? -0.9 + r : 0.9 + r; if (f < 0.8) want = Math.min(want, 0.3); }
    }
    p.dodge = approach(p.dodge, dodge, (dodge ? 1.4 : 0.7) * dt);

    // ---- roads: wait at the curb until it is clear
    p.onRoad = false;
    for (const c of g.crossingsOf[p.walk]) {
      const enter = p.dir > 0 ? c.from : c.to, leave = p.dir > 0 ? c.to : c.from;
      const until = (enter - p.s) * p.dir, left = (leave - p.s) * p.dir;
      if (until > 0 && until < 1.2) {
        if (!(L && L.onRoad) && !this.mayCross(c)) {
          want = Math.min(want, Math.max(0, (until - 0.25) * 1.5));
          if (until < 0.5) want = 0;
        }
        c.waiting++;
        p.waiting += dt;
      } else if (until <= 0 && left > 0) {
        if (p.held < 1.5) c.walking++;
        p.onRoad = true;
        p.waiting = 0;
        want = Math.max(want, 1.35);
      }
    }
    if (p.onRoad) { // never into the side of a car
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      if (this.carAt(p.x + fx * 1.2, p.y, p.z + fz * 1.2) || this.carAt(p.x + fx * 0.5, p.y, p.z + fz * 0.5)) {
        want = 0; p.v = Math.min(p.v, 0.3); p.held += dt;
        if (p.held > 6 && !L) { p.dir = -p.dir as 1 | -1; p.held = 0; }
      } else p.held = Math.max(0, p.held - 0.5 * dt);
    } else p.held = 0;

    if (L) {
      // Beside the leader where there is room, behind on narrow paths.
      const lw = g.walks[L.walk], room = limit(lw.right, lw, L.s) - limit(lw.left, lw, L.s), beside = room > 0.95;
      const lag = beside ? 0 : 0.9;
      p.walk = L.walk; p.dir = L.dir; w = lw;
      const target = clamp(L.s - L.dir * lag, 0, lw.line.length);
      let lat = beside ? L.lat + p.side * 0.72 : L.lat;
      if (beside && (lat > limit(lw.right, lw, L.s) || lat < limit(lw.left, lw, L.s))) { p.side = -p.side; lat = L.lat + p.side * 0.72; }
      p.s = target;
      p.lat = approach(p.lat, lat + p.dodge * p.dir, Math.min(1.4, 0.1 + 0.8 * p.v) * dt);
      p.v = approach(p.v, L.v, 3 * dt);
      p.onRoad ||= L.onRoad;
    } else {
      p.v = approach(p.v, want, (want < p.v ? 4 : 1.6) * dt);
      p.s += p.dir * p.v * dt;
      if (p.s < 0 || p.s > w.line.length) w = this.turnOff(p, w);
      const wide = p.dir > 0 ? limit(w.right, w, p.s) : -limit(w.left, w, p.s);
      const lat = p.dir * (Math.min(p.prefer, wide) + p.dodge);
      p.lat = approach(p.lat, lat, Math.min(0.8, 0.6 * p.v) * dt); // sideways only while walking on
    }
    // may be on the grass, on the way back from a jump
    p.lat = clamp(p.lat, Math.min(was, limit(w.left, w, p.s)), Math.max(was, limit(w.right, w, p.s)));

    // ---- walk toward that point, so corners are cut smoothly
    const s = w.line.sample(p.s, this.s0), tx = s.x - s.dz * p.lat - p.x, tz = s.z + s.dx * p.lat - p.z, d = Math.hypot(tx, tz);
    const step = Math.min(d, (p.v * 1.4 + 0.05) * dt);
    if (d > 1e-5) { p.x += (tx / d) * step; p.z += (tz / d) * step; }
    p.above = approach(p.above, 0, 0.6 * dt);
    p.y = this.ground.heightAt(p.x, p.z) + liftAt(w, p.s) + p.above;
    let face = Math.atan2(s.dx * p.dir, s.dz * p.dir);
    // look where they are going, also on the way back to the path
    if (p.v > 0.4 && (d > 0.35 || step > 0.6 * p.v * dt)) face += clamp(wrap(Math.atan2(tx, tz) - face), -0.9, 0.9);
    p.yaw += clamp(wrap(face - p.yaw) * Math.min(1, 7 * dt), -4 * dt, 4 * dt);
  }

  /** At the end of a walk: on to another one, mostly straight ahead, rarely onto a drive, back only from a door. */
  private turnOff(p: Person, w: Walk): Walk {
    const g = this.graph, over = p.s < 0 ? -p.s : p.s - w.line.length, node = p.s < 0 ? w.a : w.b, edges = g.nodes[node].edges;
    const side = p.lat * p.dir;
    w.line.sample(p.s < 0 ? 0 : w.line.length, this.s0);
    const hx = this.s0.dx * p.dir, hz = this.s0.dz * p.dir;
    let total = 0, pick = -1, back = false;
    for (const e of edges) {
      const q = g.walks[e];
      for (const start of [true, false]) {
        if ((start ? q.a : q.b) !== node || (e === w.id && start === p.s < 0)) continue;
        q.line.sample(start ? 0 : q.line.length, this.s0);
        const f = (hx * this.s0.dx + hz * this.s0.dz) * (start ? 1 : -1);
        // A short spur is a door: few turn in.
        const door = g.nodes[start ? q.b : q.a].edges.length === 1 ? 0.12 : 1;
        const weight = (q.drive ? 0.06 : 1) * door * (0.25 + Math.max(0, f + 0.6));
        total += weight;
        if (this.random.next() * total < weight) { pick = e; back = !start; }
      }
    }
    if (pick < 0) { pick = w.id; back = p.s > 0; }
    const q = g.walks[pick];
    // The next walk may begin at the curb: look before stepping out, unless already on the road.
    const atEnd = p.s > 0, onIt = g.crossingsOf[w.id].some((c) => (atEnd ? c.to >= w.line.length - 0.5 : c.from <= 0.5));
    if (!onIt) for (const c of g.crossingsOf[pick]) if ((back ? c.to >= q.line.length - 0.5 : c.from <= 0.5) && !this.mayCross(c)) {
      p.s = atEnd ? w.line.length : 0;
      p.v = 0;
      p.waiting += 0.02;
      c.waiting++;
      return w;
    }
    p.walk = pick;
    p.dir = back ? -1 : 1;
    p.s = clamp(back ? q.line.length - over : over, 0, q.line.length);
    p.lat = side * p.dir;
    for (const m of this.people) if (m.leader === p) { m.lat = m.lat * m.dir * p.dir; m.walk = p.walk; m.dir = p.dir; }
    return q;
  }

  private linger(p: Person, dt: number) {
    p.v = 0;
    p.timer -= dt;
    if (p.timer < 0) { p.doing = 'walk'; p.play(p.gait); }
  }

  // ---------------------------------------------------------------- bumps

  /** Whirls round once, arms out, dusts off, shrugs, walks on. */
  stumble(p: Person, vx: number, vz: number) {
    if (p.doing === 'sit' || p.doing === 'stumble') return;
    p.hop = p.jolt = 0;
    for (const q of this.people) if (q.leader === p) q.leader = null;
    p.leader = null;
    p.doing = 'stumble';
    p.timer = 0;
    const l = Math.hypot(vx, vz) || 1, k = Math.min(1.9, 0.6 + l * 0.2);
    p.pushX = (vx / l) * k; p.pushZ = (vz / l) * k;
    p.spin = this.random.chance(0.5) ? 1 : -1;
    p.play('stagger', this.random.range(0, 1));
    p.fade = 0.4;
    this.bumps++;
  }
  private recover(p: Person, dt: number) {
    p.timer += dt;
    const t = p.timer, w = this.graph.walks[p.walk];
    const slow = Math.exp(-2.4 * dt);
    p.pushX *= slow; p.pushZ *= slow;
    p.x += p.pushX * dt; p.z += p.pushZ * dt;
    // stay on the path
    const s = w.line.sample(p.s, this.s0);
    p.s = clamp(p.s + (p.x - s.x) * s.dx + (p.z - s.z) * s.dz, 0, w.line.length);
    w.line.sample(p.s, s);
    p.lat = clamp(-(p.x - s.x) * s.dz + (p.z - s.z) * s.dx, limit(w.left, w, p.s), limit(w.right, w, p.s));
    p.x += (s.x - s.dz * p.lat - p.x) * Math.min(1, 6 * dt); p.z += (s.z + s.dx * p.lat - p.z) * Math.min(1, 6 * dt);
    const spun = Math.min(1, t / 1.15), rate = 2 * Math.PI * 2 * (1 - spun) / 1.15; // eases out after one full turn
    if (t < 1.15) p.yaw += p.spin * rate * dt;
    const sway = Math.exp(-1.5 * t) * 0.42;
    p.tiltX = Math.sin(t * 6.5) * sway; p.tiltZ = Math.cos(t * 5.2) * sway * 0.9;
    p.hop = t < 0.34 ? Math.sin((t / 0.34) * Math.PI) * 0.16 : 0;
    p.y = this.ground.heightAt(p.x, p.z) + liftAt(w, p.s);
    if (t > 1.7 && p.clip === 'stagger') p.play('dust');
    if (t > 4.4 && p.clip === 'dust') p.play('shrug');
    if (t > 5.9) { p.doing = 'walk'; p.v = 0; p.tiltX = p.tiltZ = 0; p.spin = 0; p.play(p.gait); }
  }

  private separate() {
    const near = this.near;
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const a = near[i], b = near[j], dx = b.x - a.x, dz = b.z - a.z;
      if (Math.abs(dx) > 0.52 || Math.abs(dz) > 0.52) continue;
      const d = Math.hypot(dx, dz) || 1e-3;
      if (d >= 0.52) continue;
      // only who is walking gives way: nobody slides while standing or jumping
      const k = Math.min(0.03, (0.52 - d) / (a.doing === 'walk' && b.doing === 'walk' ? 2 : 1)) / d;
      if (a.doing === 'walk') this.shift(a, -dx * k, -dz * k);
      if (b.doing === 'walk') this.shift(b, dx * k, dz * k);
    }
  }
  /** A small shove that never leads off the path. */
  private shift(p: Person, dx: number, dz: number) {
    const w = this.graph.walks[p.walk], s = w.line.sample(p.s, this.s0);
    const off = -(p.x + dx - s.x) * s.dz + (p.z + dz - s.z) * s.dx;
    const hi = limit(w.right, w, p.s) + 0.1, lo = limit(w.left, w, p.s) - 0.1;
    // who is out there already, back from a jump, may be moved either way
    if ((off > hi && off > p.lat && p.lat <= hi) || (off < lo && off < p.lat && p.lat >= lo) || !this.graph.open(p.x + dx, p.z + dz)) return;
    p.x += dx; p.z += dz;
    p.lat = off;
  }
  private shove(p: Person, dx: number, dz: number) {
    if (!this.graph.open(p.x + dx, p.z + dz)) return;
    p.x += dx; p.z += dz;
    if (p.doing === 'leap') { p.fromX += dx; p.fromZ += dz; p.toX += dx; p.toZ += dz; } else this.join(p);
  }

  /** The skater's way since the last frame against everyone near it. */
  private collide(k: Rolling, px: number, pz: number) {
    if (k.mode === 'bail') return;
    const mx = k.pos.x - px, mz = k.pos.z - pz, m2 = mx * mx + mz * mz;
    for (const p of this.near) {
      if (p.doing === 'stumble') continue;
      const h = k.pos.y - p.y;
      if (h > 1.55 * p.scale || h < -1.6) continue;
      const t = m2 ? clamp(((p.x - px) * mx + (p.z - pz) * mz) / m2, 0, 1) : 1;
      const dx = px + mx * t - p.x, dz = pz + mz * t - p.z, d = Math.hypot(dx, dz);
      if (d > 0.5) continue;
      const speed = Math.hypot(k.vel.x, k.vel.z);
      // Were they in front of the board, or is it only a brush of the shoulder?
      const qx = p.x - px, qz = p.z - pz, ahead = (qx * k.vel.x + qz * k.vel.z) / ((Math.hypot(qx, qz) || 1) * (speed || 1));
      if (k.easy && p.doing !== 'sit' && speed > 0.3) {
        // They could not get away in time: out of his line at once, without costing him any speed.
        const side = Math.sign((p.x - k.pos.x) * k.vel.z - (p.z - k.pos.z) * k.vel.x) || 1, v = speed, room = 0.55 - d;
        this.shove(p, (k.vel.z / v) * side * room, (-k.vel.x / v) * side * room);
        p.alert = 0.9;
        continue;
      }
      if (k.easy && p.doing !== 'sit') { if (p.act !== 'step' || p.doing !== 'leap') this.shove(p, (-dx / (d || 1)) * 0.02, (-dz / (d || 1)) * 0.02); continue; }
      if (k.easy && p.doing === 'sit' && speed > 2) { this.startle(p); continue; }
      if (speed > 2 && ahead > 0.4 && !k.easy) {
        k.bail(p.doing === 'sit' ? 'Bumped into a bench' : 'Bumped into a student');
        this.stumble(p, k.vel.x, k.vel.z);
        p.alert = 1;
        return;
      }
      const l = d || 1;
      k.blocked(d ? dx / l : 1, d ? dz / l : 0, 0.5 - d);
      p.alert = Math.max(p.alert, 0.5);
    }
  }

  // ---------------------------------------------------------------- animation

  private animate(p: Person, dt: number) {
    if (p.doing === 'leap') return; // keeps its own time
    if (p.doing === 'walk') p.play(p.v > 0.25 ? p.gait : p.rest);
    if (p.clip === 'flinch' && p.time > 1.85) p.play(p.body < FEMALE ? 'sitF' : 'sitM');
    const g = stride[p.clip];
    p.time += g && p.doing === 'walk' ? (dt * Math.max(p.v, 0.3)) / (g * p.scale) : dt;
    p.fade = Math.min(1, p.fade + dt * 4);
    if (p.doing === 'sit' && p.near && p.alert > 0) p.head = clamp(p.head, -1.1, 1.1);
  }
}

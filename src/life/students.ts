import type { CampusGround } from '../world/ground';
import { spot } from './network';
import { limit, liftAt, type Blocks, type Crossing, type Walk, type WalkGraph } from './paths';
import { approach, clamp, Random, wrap } from './random';
import type { View } from './view';

/** The part of the skater that life looks at and may act on. */
export interface Rolling {
  readonly pos: { x: number; y: number; z: number };
  readonly vel: { x: number; y: number; z: number };
  readonly mode: string;
  bail(reason: string): void;
  blocked(nx: number, nz: number, depth: number): void;
}
export interface Bench { x: number; y: number; z: number; yaw: number }
export type Doing = 'walk' | 'stand' | 'sit' | 'stumble';
export const CLIPS = ['walkM', 'walkF', 'walkCool', 'walkFast', 'idleM', 'idleF', 'look', 'talk', 'listen', 'phone', 'sitM', 'sitF', 'stagger', 'dust', 'shrug'] as const;
export type Clip = (typeof CLIPS)[number];
/** Ground speed of each walking clip, metres per second. */
const stride: Partial<Record<Clip, number>> = { walkM: 1.25, walkF: 1.24, walkCool: 1.05, walkFast: 1.6 };

/** Radius that is kept populated, and how far away people are still drawn. */
export const PEOPLE_RADIUS = 285, PEOPLE_DRAWN = 240;
export const CROWD = 240;
const PER_KM = 56;
const BODIES = 7, FEMALE = 3;
const STEP_ASIDE = 1.15;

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
  // ---- animation: a clip, its clock, and the clip it fades from
  clip: Clip = 'walkM';
  time = 0;
  old: Clip = 'walkM';
  oldTime = 0;
  fade = 1;
  /** Position last frame, for motion blur and checks. */
  px = 0; py = 0; pz = 0; pyaw = 0;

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
  private readonly spots: { walk: number; s: number; x: number; z: number; wide: number }[] = [];
  private readonly s0 = spot();
  private readonly near: Person[] = [];
  private lastX = NaN; private lastZ = NaN;
  private census = 0;
  private wanted = CROWD;

  constructor(readonly graph: WalkGraph, private readonly ground: CampusGround, private readonly blocks: Blocks, readonly benches: Bench[], private readonly random = new Random(), count = CROWD) {
    this.people = Array.from({ length: count }, () => new Person());
    this.people.forEach((p, i) => this.dress(p, i));
    this.bySeat = benches.map(() => [null, null]);
    for (const w of graph.walks) {
      if (w.drive) continue;
      const n = Math.max(1, Math.round(w.line.length / 7));
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.5) / n) * w.line.length;
        if (graph.crossingsOf[w.id].some((c) => s > c.from - 1.5 && s < c.to + 1.5)) continue;
        w.line.sample(s, this.s0);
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
    if (this.benches.length && r.chance(0.12)) {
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
    if (chat) p.yaw = Math.atan2(this.s0.x - p.x, this.s0.z - p.z) + r.range(-0.5, 0.5);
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
    p.dodge = p.alert = p.head = p.waiting = p.held = p.spin = p.tiltX = p.tiltZ = p.hop = p.timer = 0;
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
    this.populate(sx, sz, view, dt);
    for (const c of this.graph.crossings) c.waiting = c.walking = 0;
    const near = this.near;
    near.length = 0;
    for (const p of this.people) {
      if (!p.alive) continue;
      p.px = p.x; p.py = p.y; p.pz = p.z; p.pyaw = p.yaw;
      p.near = Math.abs(p.x - sx) < 60 && Math.abs(p.z - sz) < 60;
      if (p.near) near.push(p);
    }
    for (const p of near) this.react(p, skater, dt);
    for (const p of this.people) if (p.alive) {
      if (p.doing === 'walk') this.stroll(p, dt);
      else if (p.doing === 'stand') this.linger(p, dt);
      else if (p.doing === 'stumble') this.recover(p, dt);
      this.animate(p, dt);
    }
    this.separate();
    if (!jumped) this.collide(skater, px, pz);
  }

  // ---------------------------------------------------------------- the skater and other people

  /** Sees the skater coming: looks up, and steps out of the line they are riding. */
  private react(p: Person, k: Rolling, dt: number) {
    const dx = p.x - k.pos.x, dz = p.z - k.pos.z, d = Math.hypot(dx, dz);
    const v2 = k.vel.x * k.vel.x + k.vel.z * k.vel.z;
    p.alert = Math.max(0, p.alert - dt);
    let aside = 0;
    if (v2 > 1 && d < 16 && Math.abs(k.pos.y - p.y) < 2.5 && k.mode !== 'bail') {
      const t = (dx * k.vel.x + dz * k.vel.z) / v2;
      if (t > 0 && t < 2) {
        const mx = dx - k.vel.x * t, mz = dz - k.vel.z * t, miss = Math.hypot(mx, mz);
        if (miss < STEP_ASIDE) {
          p.alert = 0.9;
          if (p.doing === 'walk' || p.doing === 'stand') {
            // to the right of the way they face, or to the left, whichever leads away from the skater's line
            const w = this.graph.walks[p.walk], s = w.line.sample(p.s, this.s0), rx = -s.dz * p.dir, rz = s.dx * p.dir;
            let away = miss > 0.15 ? Math.sign(mx * rx + mz * rz) || 1 : Math.sign(p.lat * p.dir) || 1;
            const room = away * p.dir > 0 ? limit(w.vergeRight, w, p.s) - p.lat : p.lat - limit(w.vergeLeft, w, p.s);
            if (room < STEP_ASIDE - miss - 0.3) away = -away; // no room on that side
            aside = away * (STEP_ASIDE - miss + 0.15);
            if (p.doing === 'walk') aside += p.lat * p.dir - Math.min(p.prefer, p.dir > 0 ? limit(w.right, w, p.s) : -limit(w.left, w, p.s));
          }
        }
      }
    }
    if (aside) p.dodge = approach(p.dodge, aside, 9 * dt);
    const looks = p.alert > 0 || (d < 8 && v2 > 4) || (d < 12 && k.mode === 'bail');
    let turn = looks ? clamp(wrap(Math.atan2(-dx, -dz) - p.yaw), -1.25, 1.25) : 0;
    if (looks && Math.abs(wrap(Math.atan2(-dx, -dz) - p.yaw)) > 2.2 && p.alert <= 0) turn = 0; // does not see behind
    p.head = approach(p.head, turn, 5 * dt);
  }

  private stroll(p: Person, dt: number) {
    const g = this.graph;
    let w = g.walks[p.walk], want = p.pace;
    const L = p.leader;
    if (L && (!L.alive || L.doing !== 'walk')) p.leader = null;

    // ---- keep out of each other's way
    let dodge = 0;
    if (p.near) {
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      for (const o of this.near) {
        if (o === p || o === L || o.leader === p) continue;
        const dx = o.x - p.x, dz = o.z - p.z, f = dx * fx + dz * fz;
        if (f < 0.1 || f > 4) continue;
        const r = -dx * fz + dz * fx; // to my right
        if (Math.abs(r) > 0.75) continue;
        const facing = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz, still = o.v < 0.3;
        if (facing < -0.2 && !still) dodge = 0.55;                       // both keep right
        else if (still || o.v < p.v - 0.1) { dodge = r > 0 ? -0.8 + r : 0.8 + r; if (f < 1.1) want = Math.min(want, Math.max(0.35, o.v)); }
        else if (f < 1.2) want = Math.min(want, o.v * 0.95);
      }
    }
    if (p.alert > 0) want = Math.min(want, 0.4);
    else p.dodge = approach(p.dodge, dodge, (dodge ? 1.4 : 0.7) * dt);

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
      p.lat = approach(p.lat, lat + p.dodge * p.dir, 1.4 * dt);
      p.v = approach(p.v, L.v, 3 * dt);
      p.onRoad ||= L.onRoad;
    } else {
      p.v = approach(p.v, want, (want < p.v ? 4 : 1.6) * dt);
      p.s += p.dir * p.v * dt;
      if (p.s < 0 || p.s > w.line.length) w = this.turnOff(p, w);
      const wide = p.dir > 0 ? limit(w.right, w, p.s) : -limit(w.left, w, p.s);
      const lat = p.dir * (Math.min(p.prefer, wide) + p.dodge);
      p.lat = approach(p.lat, lat, (p.alert > 0 ? 2.4 : 0.8) * dt);
    }
    const off = p.alert > 0 || p.lat > limit(w.right, w, p.s) || p.lat < limit(w.left, w, p.s); // may be on the grass, stepping aside or on the way back
    p.lat = clamp(p.lat, limit(off ? w.vergeLeft : w.left, w, p.s), limit(off ? w.vergeRight : w.right, w, p.s));

    // ---- walk toward that point, so corners are cut smoothly
    const s = w.line.sample(p.s, this.s0), tx = s.x - s.dz * p.lat - p.x, tz = s.z + s.dx * p.lat - p.z, d = Math.hypot(tx, tz);
    const step = Math.min(d, (p.v + (p.alert > 0 ? 2 : 1)) * dt);
    if (d > 1e-5) { p.x += (tx / d) * step; p.z += (tz / d) * step; }
    p.y = this.ground.heightAt(p.x, p.z) + liftAt(w, p.s);
    let face = Math.atan2(s.dx * p.dir, s.dz * p.dir);
    if (d > 0.35 && p.v > 0.4) face = Math.atan2(tx, tz);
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
    const w = this.graph.walks[p.walk];
    if (p.alert > 0 && p.dodge) {
      const s = w.line.sample(p.s, this.s0), was = p.lat;
      p.lat = clamp(approach(p.lat, p.lat + p.dodge * p.dir, 2.4 * dt), limit(w.vergeLeft, w, p.s), limit(w.vergeRight, w, p.s));
      p.x -= s.dz * (p.lat - was); p.z += s.dx * (p.lat - was);
      p.y = this.ground.heightAt(p.x, p.z) + liftAt(w, p.s);
    } else p.dodge = 0;
    if (p.timer < 0) { p.doing = 'walk'; p.play(p.gait); }
  }

  // ---------------------------------------------------------------- bumps

  /** Whirls round once, arms out, dusts off, shrugs, walks on. */
  stumble(p: Person, vx: number, vz: number) {
    if (p.doing === 'sit' || p.doing === 'stumble') return;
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
      const k = Math.min(0.03, (0.52 - d) / 2) / d;
      if (a.doing !== 'sit') this.shift(a, -dx * k, -dz * k);
      if (b.doing !== 'sit') this.shift(b, dx * k, dz * k);
    }
  }
  /** A small shove that never leaves the path. */
  private shift(p: Person, dx: number, dz: number) {
    const w = this.graph.walks[p.walk], s = w.line.sample(p.s, this.s0);
    const off = -(p.x + dx - s.x) * s.dz + (p.z + dz - s.z) * s.dx;
    if (off > limit(w.right, w, p.s) + 0.1 || off < limit(w.left, w, p.s) - 0.1 || this.blocks.solid(p.x + dx, p.z + dz, 0.2)) return;
    p.x += dx; p.z += dz;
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
      if (speed > 2 && ahead > 0.4) {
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
    if (p.doing === 'walk') p.play(p.v > 0.25 ? p.gait : p.rest);
    const g = stride[p.clip];
    p.time += g && p.doing === 'walk' ? (dt * Math.max(p.v, 0.3)) / (g * p.scale) : dt;
    p.fade = Math.min(1, p.fade + dt * 4);
    if (p.doing === 'sit' && p.near && p.alert > 0) p.head = clamp(p.head, -1.1, 1.1);
  }
}

/** The few benches that are on the map, and some beside the wider campus paths. */
export function benchesFor(graph: WalkGraph, ground: CampusGround, blocks: Blocks, posts: readonly { x: number; z: number; radius: number }[], mapped: [number, number][], on: (x: number, z: number) => boolean, count = 26): Bench[] {
  const out: Bench[] = [], s = spot(), r = new Random(4242);
  const free = (x: number, z: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!ground.has(x + i, z + j) || blocks.solid(x + i * 0.9, z + j * 0.9, 0.3)) return false;
    return !posts.some((t) => Math.hypot(t.x - x, t.z - z) < t.radius + 1.2) && !out.some((b) => Math.hypot(b.x - x, b.z - z) < 25);
  };
  const clear = (x: number, z: number, gap: number) => graph.walks.every((w) => { w.line.nearest(x, z, s); return Math.hypot(s.x - x, s.z - z) > w.way.w / 2 + gap; });
  const add = (x: number, z: number, fx: number, fz: number) => out.push({ x, z, y: ground.heightAt(x, z), yaw: Math.atan2(fx - x, fz - z) });
  for (const [x, z] of mapped) {
    if (!free(x, z)) continue;
    let best = 30, bx = x, bz = z + 1;
    for (const w of graph.walks) { w.line.nearest(x, z, s); const d = Math.hypot(s.x - x, s.z - z); if (d < best) { best = d; bx = s.x; bz = s.z; } }
    if (best < 30 && best > 0.8) add(x, z, bx, bz);
  }
  const campus = graph.walks.filter((w) => !w.drive && w.line.length > 18 && w.way.w >= 2);
  for (let tries = 0; tries < 4000 && out.length < count + 6; tries++) {
    const w = campus[r.int(campus.length)], at = r.range(6, w.line.length - 6), side = r.chance(0.5) ? 1 : -1;
    w.line.sample(at, s);
    const off = (w.way.w / 2 + 0.75) * side, fx = s.x, fz = s.z, x = s.x - s.dz * off, z = s.z + s.dx * off;
    if (on(x, z) && free(x, z) && ground.kindAt(x, z) === 0 && clear(x, z, 0.5)) add(x, z, fx, fz);
  }
  return out;
}

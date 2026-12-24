import type { CampusGround } from '../world/ground';
import { spot } from './network';
import type { Blocks, Crossing } from './paths';
import { clamp, Random } from './random';
import type { Lane, RoadGraph } from './roads';
import type { Stall } from './parking';
import type { Person, Rolling } from './students';
import type { View } from './view';

export interface CarShape { length: number; width: number; height: number; axle: number }
/** Generic shapes, in the order carModel.ts builds them. */
export const SHAPES: CarShape[] = [
  { length: 4.6, width: 1.82, height: 1.45, axle: 2.72 }, // sedan
  { length: 4.65, width: 1.88, height: 1.68, axle: 2.7 }, // small SUV
  { length: 4.2, width: 1.78, height: 1.5, axle: 2.58 },  // hatchback
  { length: 5.6, width: 1.98, height: 1.86, axle: 3.5 },  // pickup
];
export const CARS = 30, CAR_RADIUS = 430, CAR_DRAWN = 390;
const PER_KM = 4.6;
const paints = [0xe8e8e6, 0xc9ccd0, 0x8f959b, 0x3a3e44, 0x15171a, 0x7c1b1f, 0x1f3a63, 0x4a6377, 0x2f4a3c, 0x8a7a62, 0xb44a2a, 0xdedbd2, 0x5d6268];

export class Car {
  alive = false;
  shape = 0;
  paint = 0xffffff;
  lane = 0;
  /** The turn before this lane and the one after it. */
  before = -1;
  turn = -1;
  /** Middle of the car along the lane. */
  s = 0;
  v = 0;
  x = 0; y = 0; z = 0;
  yaw = 0; pitch = 0; roll = 0;
  /** Has the right to go through the coming junction. */
  go = false;
  stopped = false;
  wait = 0;
  /** Seconds left standing after a bump. */
  hold = 0;
  brake = 0;
  wheel = 0;
  steer = 0;
  /** Stopped or about to stop for someone at a crosswalk. */
  yielding = false;
  /** Zero for a parked car. */
  parked = false;
  px = 0; py = 0; pz = 0; pyaw = 0;
}

export class Traffic {
  readonly cars: Car[];
  readonly parked: Car[];
  /** Seconds since a car last hit the skater, for the horn. */
  horn = 0;
  private readonly s0 = spot();
  private readonly s1 = spot();
  private lastX = NaN; private lastZ = NaN;
  private wanted = CARS;
  private census = 0;
  private readonly starts: { lane: number; s: number; x: number; z: number }[] = [];

  constructor(readonly roads: RoadGraph, private readonly ground: CampusGround, stalls: Stall[], private readonly random = new Random(99), count = CARS) {
    const dress = (c: Car, i: number) => { c.shape = [0, 1, 1, 2, 0, 1, 3, 1][(i * 5) % 8]; c.paint = paints[random.int(paints.length)]; return c; };
    this.cars = Array.from({ length: count }, (_, i) => dress(new Car(), i));
    this.parked = stalls.map((q, i) => {
      const c = dress(new Car(), i + 3);
      c.alive = c.parked = true;
      c.shape = q.shape ?? c.shape; c.paint = q.paint ?? c.paint;
      c.x = c.px = q.x; c.z = c.pz = q.z; c.yaw = c.pyaw = q.yaw;
      this.stand(c, SHAPES[c.shape].axle / 2);
      c.py = c.y;
      return c;
    });
    for (const l of roads.lanes) if (!l.turn) for (let s = 6; s < l.line.length - 8; s += 14) { l.line.sample(s, this.s0); this.starts.push({ lane: l.id, s, x: this.s0.x, z: this.s0.z }); }
  }

  /** Height, pitch and roll from the ground under the wheels. */
  private stand(c: Car, half: number) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), g = this.ground, w = 0.8;
    const f = g.heightAt(c.x + fx * half, c.z + fz * half), b = g.heightAt(c.x - fx * half, c.z - fz * half);
    const l = g.heightAt(c.x + fz * w, c.z - fx * w), r = g.heightAt(c.x - fz * w, c.z + fx * w);
    c.y = (f + b) / 2;
    c.pitch = Math.atan2(f - b, half * 2);
    c.roll = Math.atan2(l - r, w * 2);
  }

  /** The point `d` metres ahead of (or behind) the car's middle, along the way it takes. */
  private along(c: Car, d: number, out = this.s0) {
    const lanes = this.roads.lanes;
    let l = lanes[c.lane], s = c.s + d;
    if (s < 0 && c.before >= 0) {
      l = lanes[c.before]; s += l.line.length;
      if (s < 0) { if (l.turn) { l = lanes[l.from]; s += l.line.length; } s = Math.max(0, s); }
    } else if (s > l.line.length) {
      s -= l.line.length;
      const n = l.turn ? l.next[0] : c.turn;
      l = lanes[n];
      if (s > l.line.length && l.turn) { s -= l.line.length; l = lanes[l.next[0]]; }
    }
    return l.line.sample(Math.min(s, l.line.length), out);
  }
  private pose(c: Car) {
    const half = SHAPES[c.shape].axle / 2, f = this.along(c, half, this.s1), b = this.along(c, -half, this.s0);
    c.x = (f.x + b.x) / 2; c.z = (f.z + b.z) / 2;
    c.yaw = Math.atan2(f.x - b.x, f.z - b.z);
    c.steer = clamp(Math.atan2(f.dx * Math.cos(c.yaw) - f.dz * Math.sin(c.yaw), f.dx * Math.sin(c.yaw) + f.dz * Math.cos(c.yaw)) * 1.4, -0.6, 0.6);
    this.stand(c, half);
  }
  private chooseTurn(l: Lane): number {
    const r = this.random;
    let total = 0, pick = l.next[0];
    for (const t of l.next) {
      const to = this.roads.lanes[this.roads.lanes[t].next[0]], weight = 0.4 + to.rank + (this.roads.lanes[t].rank === l.rank ? 1.5 : 0);
      total += weight;
      if (r.next() * total < weight) pick = t;
    }
    return pick;
  }

  private populate(x: number, z: number, view: View, dt: number) {
    const jump = !(Math.hypot(x - this.lastX, z - this.lastZ) < 30);
    this.lastX = x; this.lastZ = z;
    this.census -= dt;
    if (jump || this.census < 0) {
      this.census = 1;
      let n = 0;
      for (const q of this.starts) if (Math.hypot(q.x - x, q.z - z) < CAR_RADIUS) n++;
      this.wanted = Math.min(this.cars.length, Math.round((n * 14 * PER_KM) / 1000));
    }
    let alive = 0;
    for (const c of this.cars) {
      if (c.alive && Math.hypot(c.x - x, c.z - z) > CAR_RADIUS + 25 && (jump || view.distance(c.x, c.z) > CAR_DRAWN + 8 || !view.exposed(c.x, c.y, c.z))) c.alive = false;
      if (c.alive) alive++;
    }
    for (let tries = jump ? 900 : 6; tries > 0 && alive < this.wanted; tries--) {
      const q = this.starts[this.random.int(this.starts.length)];
      if (Math.hypot(q.x - x, q.z - z) > CAR_RADIUS) continue;
      const y = this.ground.heightAt(q.x, q.z);
      if (jump ? Math.hypot(q.x - x, q.z - z) < 25 : view.distance(q.x, q.z) < CAR_DRAWN + 8 && (view.exposed(q.x, y, q.z) || view.distance(q.x, q.z) < 60)) continue;
      if (this.cars.some((o) => o.alive && Math.hypot(o.x - q.x, o.z - q.z) < 26)) continue;
      const c = this.cars.find((o) => !o.alive)!;
      const l = this.roads.lanes[q.lane];
      Object.assign(c, { alive: true, lane: q.lane, s: q.s, before: -1, turn: this.chooseTurn(l), go: false, stopped: false, wait: 0, hold: 0, brake: 0, yielding: false });
      c.v = this.speedAt(l, q.s);
      this.pose(c);
      c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw;
      alive++;
    }
  }
  private speedAt(l: Lane, s: number) { return l.cap[Math.min(l.line.n - 1, l.line.piece(clamp(s, 0, l.line.length)) + 1)]; }

  /** May someone step off the curb? Yes when every car is far enough away, or is standing still. */
  clear(c: Crossing): boolean {
    const time = (c.to - c.from + 0.6) / 1.35 + 0.8;
    for (const car of this.cars) {
      if (!car.alive || Math.abs(car.x - c.x) > 70 || Math.abs(car.z - c.z) > 70) continue;
      const d = this.distanceTo(car, c);
      if (d === Infinity) continue;
      const front = d - SHAPES[car.shape].length / 2;
      if (front < -SHAPES[car.shape].length - 0.5) continue;       // already over it
      if (car.v < 0.7 ? front < 0.7 : front < car.v * time) return false;
    }
    return true;
  }
  /** Distance from the middle of a car to a crossing on its way, or Infinity. */
  private distanceTo(car: Car, c: Crossing): number {
    const lanes = this.roads.lanes;
    let l = lanes[car.lane], base = -car.s;
    for (let hop = 0; hop < 3 && base < 60; hop++) {
      for (const q of l.crossings) if (q.crossing === c && base + q.s > -4) return base + q.s;
      base += l.line.length;
      const n = l.turn ? l.next[0] : hop === 0 ? car.turn : -1;
      if (n < 0) break;
      l = lanes[n];
    }
    return Infinity;
  }

  /** Right of way into a turn: nobody in the way, and nobody coming who goes first. */
  private mayTurn(car: Car, t: Lane): boolean {
    const lanes = this.roads.lanes;
    for (const o of this.cars) {
      if (!o.alive || o === car) continue;
      const ol = lanes[o.lane];
      if (t.conflicts.includes(o.lane)) return false;
      // turning round sweeps over the end of the other lanes here
      if (t.around && !ol.turn && ol.node === t.node && o.lane !== t.from && ol.line.length - o.s < 9) return false;
      if (o.lane === t.next[0] && o.s < SHAPES[o.shape].length + (t.around ? 6 : 3) && (o.v < 2 || t.around)) return false; // no room beyond
      if (ol.turn || o.turn < 0 || !t.conflicts.includes(o.turn)) {
        // still leaving the junction
        if (!ol.turn && o.before >= 0 && t.conflicts.includes(o.before) && o.s < SHAPES[o.shape].length / 2 + 0.5) return false;
        continue;
      }
      if (o.go) return false;
      const d = ol.line.length - o.s, ot = lanes[o.turn];
      if (o.v < 0.4 && o.wait > 0.6 && (o.yielding || o.hold > 0)) continue; // held up by someone crossing
      const first = ot.rank > t.rank || (ot.rank === t.rank && (o.wait > car.wait || (o.wait === car.wait && ol.id < car.lane)));
      if (first && car.wait < 9 && d < Math.max(9, o.v * 4.2)) return false;
    }
    return true;
  }

  private room = 0;
  private lead = 0;
  /** Keeps the obstacle that asks for the lowest speed: `d` metres of free road, then something moving at `v`. */
  private block(d: number, v = 0) {
    if (v * v + 5 * Math.max(0, d) < this.lead * this.lead + 5 * Math.max(0, this.room)) { this.room = d; this.lead = v; }
  }

  update(dt: number, skater: Rolling, people: readonly Person[], view: View) {
    const sx = skater.pos.x, sz = skater.pos.z;
    this.populate(sx, sz, view, dt);
    this.horn = Math.max(0, this.horn - dt);
    const lanes = this.roads.lanes;
    for (const c of this.cars) {
      if (!c.alive) continue;
      c.px = c.x; c.py = c.y; c.pz = c.z; c.pyaw = c.yaw;
      const shape = SHAPES[c.shape], nose = shape.length / 2;
      const l = lanes[c.lane];
      const want = Math.min(this.speedAt(l, c.s), l.limit);
      this.room = 200; this.lead = 0;
      c.hold = Math.max(0, c.hold - dt);
      if (c.hold > 0) this.block(0);

      // ---- cars ahead on the same way
      let base = -c.s, seg = l;
      const look = Math.max(18, c.v * 5);
      let near: Lane | null = null, toEnd = Infinity;
      c.yielding = false;
      for (let hop = 0; hop < 4 && base < look; hop++) {
        for (const o of this.cars) {
          if (!o.alive || o === c) continue;
          const d = base + o.s;
          if (o.lane !== seg.id) {
            // turning off another way from the same lane: still ahead until the paths part
            if (!seg.turn || !lanes[o.lane].turn || lanes[o.lane].from !== seg.from || d > 45) continue;
            const q = this.along(c, Math.max(0, d));
            if (Math.hypot(q.x - o.x, q.z - o.z) > 2.4) continue;
          }
          if (d > 0.01 || (d === 0 && o.s > c.s)) this.block(d - nose - SHAPES[o.shape].length / 2 - 1.6, o.v);
        }
        // ---- people at crosswalks go first
        for (const q of seg.crossings) {
          const d = base + q.s - nose;
          if (d < -0.8 || d > look) continue;
          const x = q.crossing;
          if (x.walking > 0 || (x.waiting > 0 && c.wait < 14 && d > (c.v * c.v) / 9 + 1)) {
            this.block(d - 2);
            c.yielding = true;
          }
        }
        base += seg.line.length;
        if (!seg.turn) {
          if (hop > 1) break;
          const n = hop === 0 ? c.turn : -1;
          if (n < 0) break;
          if (hop === 0) { near = lanes[n]; toEnd = base; }
          seg = lanes[n];
        } else seg = lanes[seg.next[0]];
      }
      // ---- junction ahead
      if (near && !c.go) {
        const d = toEnd - nose - near.back;
        if (d < (c.v * c.v) / 4 + 6) {
          if (!near.conflicts.length) c.go = true;
          else {
            if (near.stop && !c.stopped) { if (c.v < 0.35 && d < 2.6) c.stopped = true; }
            if ((!near.stop || c.stopped) && this.mayTurn(c, near)) c.go = true;
          }
        }
        if (!c.go && near.conflicts.length) this.block(d - 0.4);
      }
      // ---- people on the road outside crosswalks, and the skater anywhere
      const rideX = sx + skater.vel.x * 0.5, rideZ = sz + skater.vel.z * 0.5;
      if (Math.abs(sx - c.x) < 45 && Math.abs(sz - c.z) < 45 && Math.abs(skater.pos.y - c.y) < 3) this.watch(c, sx, sz, rideX, rideZ, look, nose, shape.width / 2 + 0.75);
      for (const p of people) if (p.alive && Math.abs(p.x - c.x) < 32 && Math.abs(p.z - c.z) < 32) this.watch(c, p.x, p.z, p.x + (p.onRoad ? Math.sin(p.yaw) * p.v * 0.9 : 0), p.z + (p.onRoad ? Math.cos(p.yaw) * p.v * 0.9 : 0), look, nose, shape.width / 2 + ((p.onRoad && p.held < 1.5) || p.doing === 'stumble' ? 0.45 : 0.1));

      // ---- drive
      const room = this.room, lead = this.lead;
      const safe = Math.sqrt(lead * lead + 2 * 1.9 * Math.max(0, room - 0.5));
      const to = Math.min(want, room < 0.4 && lead < 0.5 ? 0 : safe);
      const was = c.v;
      if (to >= c.v) c.v = Math.min(to, c.v + 1.7 * dt);
      else c.v = Math.max(to, c.v - clamp((c.v * c.v - lead * lead) / (2 * Math.max(room, 0.25)), c.v > want ? 2.6 : 1.2, 8) * dt * (room > 100 ? 1 : 1.05));
      if (c.v < 0.05 && to < 0.05) c.v = 0;
      c.brake = c.v < was - 0.4 * dt || c.v < 0.05 ? 1 : 0;
      c.wait = c.v < 0.4 ? c.wait + dt : 0;
      c.s += c.v * dt;
      c.wheel += (c.v * dt) / 0.33;
      if (c.s > l.line.length) {
        c.s -= l.line.length;
        c.before = c.lane;
        if (l.turn) { c.lane = l.next[0]; c.turn = this.chooseTurn(lanes[c.lane]); }
        else { c.lane = c.turn; c.turn = -1; c.go = c.stopped = false; }
      }
      this.pose(c);
    }
    this.collide(skater);
  }

  /** Brakes for a point near the way ahead, now or in half a second. */
  private watch(c: Car, x: number, z: number, x2: number, z2: number, look: number, nose: number, wide: number) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), far = Math.hypot(x - c.x, z - c.z);
    if (far > look + 6 || (x - c.x) * fx + (z - c.z) * fz < 0) return;
    for (let d = nose; d < Math.min(look, far + 3); d += 1.2) {
      const q = this.along(c, d);
      if (Math.hypot(q.x - x, q.z - z) < wide || (d > nose + 1 && Math.hypot(q.x - x2, q.z - z2) < wide)) { this.block(d - nose - 1.4); return; }
    }
  }

  private touch(c: Car, x: number, y: number, z: number): number {
    const q = SHAPES[c.shape], fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z;
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4 || y - c.y > q.height - 0.1 || y - c.y < -1.7) return -1;
    const f = Math.abs(dx * fx + dz * fz) - q.length / 2 - 0.22, r = Math.abs(dx * fz - dz * fx) - q.width / 2 - 0.22;
    return f < 0 && r < 0 ? Math.min(-f, -r) : -1;
  }
  /** The car that covers a point, if any. */
  covering(x: number, y: number, z: number, driving = false): Car | null {
    for (const c of this.cars) if (c.alive && this.touch(c, x, y, z) >= 0) return c;
    if (!driving) for (const c of this.parked) if (this.touch(c, x, y, z) >= 0) return c;
    return null;
  }

  private collide(k: Rolling) {
    if (k.mode === 'bail') return;
    const c = this.covering(k.pos.x, k.pos.y, k.pos.z);
    if (!c) return;
    const q = SHAPES[c.shape], fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), dx = k.pos.x - c.x, dz = k.pos.z - c.z;
    const f = dx * fx + dz * fz, r = dx * fz - dz * fx, outF = q.length / 2 + 0.22 - Math.abs(f), outR = q.width / 2 + 0.22 - Math.abs(r);
    // nearest side of the car
    const nx = outF < outR ? fx * Math.sign(f || 1) : fz * Math.sign(r || 1), nz = outF < outR ? fz * Math.sign(f || 1) : -fx * Math.sign(r || 1);
    const into = -((k.vel.x - fx * c.v) * nx + (k.vel.z - fz * c.v) * nz);
    k.blocked(nx, nz, Math.min(outF, outR));
    if (!c.parked) c.hold = Math.max(c.hold, into > 2 ? 3 : 0.8);
    if (into > (k.easy ? 6.5 : 2)) {
      // a shove from the bumper, then the tumble
      if (!c.parked && c.v > 1) { k.vel.x += fx * c.v * 0.5; k.vel.z += fz * c.v * 0.5; }
      c.v = 0;
      this.horn = 1.2;
      k.bail(c.parked ? 'Hit a parked car' : 'Hit a car');
    }
  }
}
export type { Blocks };

import type { Level } from '../level';
import type { CampusLevel } from '../world/campus';
import { Ears, Loop, type Mixer } from './mixer';

/** Someone walking about, or a car. Only these fields are read. */
export interface Somebody { readonly alive: boolean; readonly x: number; readonly z: number; readonly clip?: string; readonly leader?: unknown }
export interface Vehicle { readonly alive: boolean; readonly x: number; readonly z: number; readonly v: number }

const CARS = 3, CELL = 24, SOUND = 340;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Points sorted into squares, to find those nearby quickly. Flat arrays, nothing made while searching. */
class Near {
  private readonly cells = new Map<number, number[]>();
  constructor(at: Float32Array) {
    for (let i = 0; i < at.length; i += 3) {
      const k = this.key(Math.floor(at[i] / CELL), Math.floor(at[i + 2] / CELL)), c = this.cells.get(k);
      if (c) c.push(i); else this.cells.set(k, [i]);
    }
  }
  private key(a: number, b: number) { return (a + 4096) * 8192 + b + 4096; }
  each(x: number, z: number, reach: number, f: (i: number) => void) {
    const a0 = Math.floor((x - reach) / CELL), a1 = Math.floor((x + reach) / CELL), b0 = Math.floor((z - reach) / CELL), b1 = Math.floor((z + reach) / CELL);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
      const c = this.cells.get(this.key(a, b));
      if (c) for (let i = 0; i < c.length; i++) f(c[i]);
    }
  }
}
const isCampus = (l: Level): l is CampusLevel => 'campus' in l;

/** The nearest point of a kind, looked for now and then. */
class Closest {
  x = 0; y = 0; z = 0; d = Infinity;
  private fromX = 0; private fromZ = 0;
  constructor(private readonly at: Float32Array, private readonly near: Near) {}
  private readonly look = (i: number) => {
    const d = Math.hypot(this.at[i] - this.fromX, this.at[i + 2] - this.fromZ);
    if (d < this.d) { this.d = d; this.x = this.at[i]; this.y = this.at[i + 1]; this.z = this.at[i + 2]; }
  };
  find(x: number, z: number, reach: number) { this.fromX = x; this.fromZ = z; this.d = Infinity; this.near.each(x, z, reach, this.look); return this.d; }
}

/** What the campus sounds like around the camera. */
export class PlaceSounds {
  private readonly wind: Loop; private readonly breeze: Loop; private readonly crown: Loop;
  private readonly talk: Loop; private readonly town: Loop; private readonly water: Loop;
  private readonly cars: Loop[] = [];
  private readonly nearest: (Vehicle | null)[] = new Array(CARS).fill(null);
  private readonly carWas = new Float64Array(CARS); private readonly carRate = new Float64Array(CARS).fill(1);
  private readonly trees: Float32Array; private readonly treesNear: Near;
  private readonly streets: Closest; private readonly pools: Closest;
  /** Middle x, z and half size of each building. */
  private readonly houses: Float32Array; private readonly housesNear: Near;
  /** Where people gather, when nobody is told to be anywhere. */
  private readonly haunts: number[] = [];
  readonly bell: { x: number; y: number; z: number } | null = null;

  private slow = 0; private time = 0; private toBird = 2.5; private toBell = 45; private strokes = 0; private toStroke = 0; private rang = 0;
  // gathered by the slow look round
  private wood = 0; private woodX = 0; private woodZ = 0; private weight = 0; private shade = 0; private closed = 0;
  private perch = -1; private seen = 0;
  private crowd = 0; private crowdX = 0; private crowdZ = 0;

  constructor(private readonly m: Mixer, private readonly ears: Ears, level: Level) {
    const out = m.bus.world, trees: number[] = [], streets: number[] = [], pools: number[] = [], houses: number[] = [];
    if (isCampus(level)) {
      const { campus, ground } = level;
      for (const t of level.trees) trees.push(t.x, t.y + t.height * 0.7, t.z);
      for (const w of campus.ways) if (/^(trunk|primary|secondary|tertiary)/.test(w.c)) for (let i = 1; i < w.p.length; i++) {
        const [a, b] = [w.p[i - 1], w.p[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 20);
        for (let k = 0; k < n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n; streets.push(x, ground.heightAt(x, z) + 1, z); }
      }
      const wet = campus.kinds.indexOf('water');
      ground.eachTile((tx, tz, fine) => { // one listening point for every 8 metres of water
        const n = campus.tile * 2, step = 16;
        for (let r = 0; r < n; r += step) for (let c = 0; c < n; c += step) {
          let k = 0;
          for (let i = 0; i < step; i += 3) for (let j = 0; j < step; j += 3) if (fine[(r + i) * n + c + j] === wet) k++;
          if (k > 3) { const x = tx * campus.tile + c / 2 + 4, z = tz * campus.tile + r / 2 + 4; pools.push(x, ground.heightAt(x, z), z); }
        }
      });
      for (const b of campus.buildings) houses.push(b.x, Math.sqrt(b.area) / 2, b.z);
      for (const n of ['Paresky Student Center', 'Chapin Hall', 'Hopper Science Center', 'Lasell Gymnasium and Simon Squash Center', 'Prospect House', 'Mission Park']) {
        const b = campus.buildings.find((q) => q.name === n);
        if (b) this.haunts.push(b.x, b.z);
      }
      const c = campus.buildings.find((b) => b.name === 'Thompson Memorial Chapel'), tower = c?.spikes[0];
      if (c) this.bell = { x: tower?.[0] ?? c.x, y: c.base + (tower?.[3] ?? c.height) - 4, z: tower?.[1] ?? c.z };
    } else for (const s of level.solids) houses.push((s.x0 + s.x1) / 2, 0, s.profile[0][0]);
    const f = (a: number[]) => Float32Array.from(a);
    this.trees = f(trees); this.treesNear = new Near(this.trees);
    this.houses = f(houses); this.housesNear = new Near(this.houses);
    const st = f(streets), po = f(pools);
    this.streets = new Closest(st, new Near(st)); this.pools = new Closest(po, new Near(po));
    this.wind = new Loop(m, 'wind', out); this.breeze = new Loop(m, 'breeze', out); this.crown = new Loop(m, 'breeze', out, true);
    this.talk = new Loop(m, 'talk', out, true); this.town = new Loop(m, 'town', out, true); this.water = new Loop(m, 'water', out, true);
    for (let i = 0; i < CARS; i++) this.cars.push(new Loop(m, 'car', out, true));
  }

  private readonly atTree = (i: number) => {
    const dx = this.trees[i] - this.ears.x, dz = this.trees[i + 2] - this.ears.z, d2 = dx * dx + dz * dz, w = 1 / (1 + d2 / 60);
    this.weight += w; this.woodX += dx * w; this.woodZ += dz * w;
    // any tree some way off may hold the next bird: each seen has the same chance
    if (d2 > 80 && Math.random() * ++this.seen < 1) this.perch = i;
  };
  private readonly atHouse = (i: number) => {
    const d = Math.max(0, Math.hypot(this.houses[i] - this.ears.x, this.houses[i + 2] - this.ears.z) - this.houses[i + 1]);
    this.shade += 1 / (1 + (d / 9) ** 2);
  };

  private askX = 0; private askZ = 0; private ask: (d: number) => void = () => {};
  private readonly tell = (i: number) => { const d = Math.hypot(this.trees[i] - this.askX, this.trees[i + 2] - this.askZ); if (d < 8) this.ask(d); };
  /** The distance to every trunk within 8 metres. */
  trunks(x: number, z: number, f: (distance: number) => void) { this.askX = x; this.askZ = z; this.ask = f; this.treesNear.each(x, z, 8, this.tell); }

  /** Rings now: for the tests, or a special moment. */
  ring(strokes: number) { this.strokes = strokes; this.toStroke = 0; }

  /** `speed` and height are the skater's; wind in the ears belongs to them. */
  update(dt: number, speed: number, air: boolean, people: readonly Somebody[] | undefined, cars: readonly Vehicle[] | undefined) {
    const e = this.ears, t = (this.time += dt);
    if ((this.slow -= dt) <= 0) { this.slow = 0.15; this.look(people, cars); }
    // ---- air
    const gust = 0.5 + 0.28 * Math.sin(t * 0.23) + 0.2 * Math.sin(t * 0.61 + 1.3) + 0.08 * Math.sin(t * 1.7), rush = Math.min(1.7, speed / 8);
    this.wind.set(dt, 0.07 + 0.07 * gust + 0.72 * rush * rush * (air ? 1.2 : 1), 0.9 + 0.25 * rush, 260 + 150 * gust + 950 * rush, 0, 0.25);
    this.breeze.set(dt, 0.018 + 0.1 * this.wood * gust * gust, 1, 7000, 0, 0.4);
    const pan = clamp((this.woodX * e.rx + this.woodZ * e.rz) / 14, -0.8, 0.8);
    this.crown.set(dt, 0.34 * this.wood * (0.25 + gust * gust), 0.95, 5200, pan, 0.4);
    // ---- people, streets, water
    if (this.crowd > 0.002) {
      const h = e.hear(this.crowdX, e.y, this.crowdZ, 7);
      this.talk.set(dt, Math.min(0.55, this.crowd), 1, Math.min(2600, h.cut * 0.3), h.pan * 0.8, 0.4);
    } else this.talk.set(dt, 0, 1, 1500, 0, 0.4);
    const s = this.streets, w = this.pools;
    if (s.d < 400) { const h = e.hear(s.x, s.y, s.z, 14); this.town.set(dt, 0.05 + 0.2 * h.gain * (0.6 + 0.4 * Math.sin(t * 0.19)), 1, 300 + 900 * h.gain, h.pan * 0.7, 0.5); } else this.town.set(dt, 0.045, 1, 260, 0, 0.5);
    if (w.d < 90) { const h = e.hear(w.x, w.y, w.z, 5); this.water.set(dt, 0.75 * h.gain * h.gain ** 0.3, 1, h.cut * 0.7, h.pan, 0.15); } else this.water.set(dt, 0);
    // ---- cars, higher coming than going
    for (let i = 0; i < CARS; i++) {
      const c = this.nearest[i], l = this.cars[i];
      if (!c || !c.alive) { l.set(dt, 0, 1, 1000, 0, 0.2); this.carWas[i] = 0; continue; }
      const h = e.hear(c.x, e.y - 1, c.z, 4), was = this.carWas[i];
      if (was && dt > 0) {
        const away = clamp((h.distance - was) / dt, -32, 32);
        this.carRate[i] += (clamp(SOUND / (SOUND + away * 1.4), 0.85, 1.18) - this.carRate[i]) * Math.min(1, dt * 9);
      } else this.carRate[i] = 1;
      this.carWas[i] = h.distance;
      const fade = clamp((150 - h.distance) / 50, 0, 1);
      l.set(dt, (0.12 + Math.min(1, c.v / 13)) * 1.5 * h.gain ** 1.25 * fade, (0.72 + 0.028 * Math.min(c.v, 16)) * this.carRate[i], Math.min(h.cut, 500 + c.v * 230) * (h.distance > 60 ? 0.6 : 1), h.pan, 0.07);
    }
    // ---- birds: one calls, another may answer
    if ((this.toBird -= dt) < 0) {
      this.toBird = Math.random() < 0.3 ? 0.9 + Math.random() : 2.5 + Math.random() * 8;
      const i = this.perch;
      if (i >= 0) {
        const take = Math.floor(Math.random() * 10), loud = take > 3 && take < 8 ? 0.12 : 0.17;
        this.m.playAt('bird', e, this.trees[i], this.trees[i + 1], this.trees[i + 2], 9, loud * (0.5 + Math.random() * 0.5), { take, vary: 0.04 });
      }
    }
    // ---- the chapel: one to four strokes every few minutes
    if (!this.bell) return;
    if ((this.toBell -= dt) < 0) { this.toBell = 210 + Math.random() * 90; this.ring((this.rang++ % 4) + 1); }
    if (this.strokes && (this.toStroke -= dt) <= 0) {
      this.strokes--; this.toStroke = 2.7;
      const d = Math.hypot(this.bell.x - e.x, this.bell.z - e.z);
      this.m.playAt('bell', e, this.bell.x, this.bell.y, this.bell.z, 60, 0.26, { vary: 0, rank: 3, cut: d > 150 ? 1500 : 3200 });
    }
  }

  private look(people: readonly Somebody[] | undefined, cars: readonly Vehicle[] | undefined) {
    const e = this.ears;
    this.weight = this.woodX = this.woodZ = this.shade = 0; this.seen = 0; this.perch = -1;
    this.treesNear.each(e.x, e.z, 45, this.atTree);
    if (this.weight) { this.woodX /= this.weight; this.woodZ /= this.weight; }
    this.wood = 1 - Math.exp(-this.weight * 0.55);
    this.housesNear.each(e.x, e.z, 60, this.atHouse);
    this.closed += (Math.min(1, this.shade * 0.4) - this.closed) * 0.3;
    this.m.room(this.closed);
    this.streets.find(e.x, e.z, 200); this.pools.find(e.x, e.z, 90);

    let near = 0, x = 0, z = 0;
    if (people) for (let i = 0; i < people.length; i++) {
      const p = people[i];
      if (!p.alive) continue;
      const d2 = (p.x - e.x) ** 2 + (p.z - e.z) ** 2, w = (p.clip === 'talk' || p.leader ? 0.13 : 0.035) / (1 + d2 / 110);
      near += w; x += p.x * w; z += p.z * w;
    } else for (let i = 0; i < this.haunts.length; i += 2) {
      const d2 = (this.haunts[i] - e.x) ** 2 + (this.haunts[i + 1] - e.z) ** 2, w = 0.16 / (1 + d2 / 1500);
      near += w; x += this.haunts[i] * w; z += this.haunts[i + 1] * w;
    }
    this.crowd = near;
    if (near) { this.crowdX = x / near; this.crowdZ = z / near; }

    // the three nearest moving cars; one already heard keeps its player
    const n = this.nearest;
    for (let i = 0; i < CARS; i++) if (n[i] && (!cars || !n[i]!.alive || this.far(n[i]!) > 155)) n[i] = null;
    if (cars) for (let j = 0; j < cars.length; j++) {
      const c = cars[j];
      if (!c.alive || c.v < 0.3 || n.includes(c)) continue;
      const d = this.far(c);
      if (d > 140) continue;
      let slot = -1, worst = d;
      for (let i = 0; i < CARS; i++) { if (!n[i]) { slot = i; break; } const q = this.far(n[i]!) - 8; if (q > worst) { worst = q; slot = i; } }
      if (slot >= 0) { n[slot] = c; this.carWas[slot] = 0; }
    }
  }
  private far(c: Vehicle) { return Math.hypot(c.x - this.ears.x, c.z - this.ears.z); }
}

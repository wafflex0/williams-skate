import type { Post } from '../level';
import { inside } from '../world/buildings';
import type { CampusData, WayData } from '../world/data';
import type { CampusGround } from '../world/ground';
import { connect, Line, spot, type Node, type P, type Spot } from './network';
import rules from './traffic.json';

export interface WayRule { oneway?: number; mph?: number; service?: string; footway?: string; closed?: number; covered?: number }
export const ruleOf = (w: WayData): WayRule => (rules.ways as Record<string, WayRule>)[w.id] ?? {};
export const roadClasses = new Set(['trunk', 'primary', 'primary_link', 'secondary', 'tertiary', 'residential']);
const footClasses = new Set(['footway', 'path', 'steps', 'cycleway']);

/** Which way a building blocks: footprints and tops on a one-metre grid. */
export class Blocks {
  private readonly top: Float32Array;
  private readonly cols: number;
  constructor(campus: CampusData, private readonly ground: CampusGround) {
    this.cols = (ground.cols - 1) * ground.cell;
    this.top = new Float32Array(this.cols * (ground.rows - 1) * ground.cell).fill(-1e9);
    for (const b of campus.buildings) for (const part of b.parts) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of part.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let z = Math.floor(z0); z <= z1; z++) for (let x = Math.floor(x0); x <= x1; x++) {
        const i = this.index(x + 0.5, z + 0.5);
        if (i < 0 || !(inside(part.p, x + 0.5, z + 0.5) || part.p.some(([a, c]) => Math.floor(a) === x && Math.floor(c) === z))) continue;
        this.top[i] = Math.max(this.top[i], b.ground + Math.min(b.mainHeight, 60));
      }
    }
  }
  private index(x: number, z: number): number {
    const c = Math.floor(x - this.ground.x0), r = Math.floor(z - this.ground.z0);
    return c < 0 || r < 0 || c >= this.cols || r * this.cols + c >= this.top.length ? -1 : r * this.cols + c;
  }
  /** Inside a building, or within about `pad` metres of one. */
  solid(x: number, z: number, pad = 0): boolean {
    for (let i = 0; i < 9; i++) {
      const a = this.index(x + ((i % 3) - 1) * pad, z + (Math.floor(i / 3) - 1) * pad);
      if (a >= 0 && this.top[a] > -1e8) return true;
    }
    return false;
  }
  /** True when a building stands between an eye and a point. */
  hides(ex: number, ey: number, ez: number, x: number, y: number, z: number): boolean {
    const d = Math.hypot(x - ex, z - ez), n = Math.ceil(d / 1.5);
    for (let i = 1; i < n; i++) {
      const t = i / n, a = this.index(ex + (x - ex) * t, ez + (z - ez) * t);
      if (a >= 0 && this.top[a] > ey + (y - ey) * t + 0.3) return true;
    }
    return false;
  }
}

export interface Walk {
  id: number;
  a: number;
  b: number;
  line: Line;
  way: WayData;
  /** How far a walker may stray to the left (negative) and right of the line, for every metre along it. */
  left: Float32Array;
  right: Float32Array;
  /** The same with one step onto the grass, to let someone by. */
  vergeLeft: Float32Array;
  vergeRight: Float32Array;
  /** Height above the ground grid along the way: stairs and ramps built on top of it. */
  lift: Float32Array;
  /** A drive shared with cars: used to link paths, not to stroll on. */
  drive: boolean;
}
/** Where a path meets a road. The same crossing appears once per road it crosses. */
export interface Crossing {
  id: number;
  walk: number;
  /** Along the walk: curb, middle, far curb. */
  from: number;
  mid: number;
  to: number;
  x: number;
  z: number;
  /** The road's own direction here and half its width. */
  dx: number;
  dz: number;
  half: number;
  road: string;
  /** Kept up to date by the students: how many stand waiting at the curb, how many are on the road. */
  waiting: number;
  walking: number;
}
export interface WalkGraph { nodes: Node[]; walks: Walk[]; crossings: Crossing[]; crossingsOf: Crossing[][]; length: number;
  /** Room for a person here: on the map, clear of buildings, trunks, posts and water. */
  open(x: number, z: number): boolean;
  /** Out in a road? */
  road(x: number, z: number): boolean;
  /** Height of the ground people stand on, steps included. */
  heightAt(x: number, z: number): number;
  /** Is there a wall between two points? */
  walled(x0: number, z0: number, x1: number, z1: number): boolean }

/** One step off the path. */
export const VERGE = 0.8;
const SHOULDER = 0.3; // how much of a person fits beside the line they walk on

export function walkGraph(campus: CampusData, ground: CampusGround, posts: readonly Post[], blocks: Blocks, heightAt?: (x: number, z: number) => number, walled?: (x0: number, z0: number, x1: number, z1: number) => boolean): WalkGraph {
  const usable = campus.ways.filter((w) => {
    const r = ruleOf(w);
    if (r.closed || r.covered) return false;
    return footClasses.has(w.c) || (w.c === 'service' && r.service !== 'parking_aisle');
  });
  const net = connect(usable, (w) => Math.max(1.6, w.w / 2 + 1));
  const trunks = new Map<string, Post[]>();
  for (const t of posts) { const k = `${Math.floor(t.x / 4)},${Math.floor(t.z / 4)}`; (trunks.get(k) ?? trunks.set(k, []).get(k)!).push(t); }
  const trunkNear = (x: number, z: number) => {
    const X = Math.floor(x / 4), Z = Math.floor(z / 4);
    for (let i = X - 1; i <= X + 1; i++) for (let j = Z - 1; j <= Z + 1; j++) for (const t of trunks.get(`${i},${j}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < t.radius + 0.34) return true;
    return false;
  };
  const free = (x: number, z: number) => ground.has(x, z) && !blocks.solid(x, z, 0.4) && !trunkNear(x, z);
  const s0 = spot();
  const water = campus.kinds.indexOf('water');
  const soft = (x: number, z: number) => { const k = ground.kindAt(x, z); return k === 0 || k === water; };

  const roads = campus.ways.filter((r) => roadClasses.has(r.c)).map((r) => {
    const xs = r.p.map((p) => p[0]), zs = r.p.map((p) => p[1]), h = r.w / 2;
    return { half: h, line: Line.of(r.p), x0: Math.min(...xs) - h, x1: Math.max(...xs) + h, z0: Math.min(...zs) - h, z1: Math.max(...zs) + h };
  });
  // Which side of which road's middle a point is on, if it is well out in the road: +-(road + 1), else 0.
  const inRoad = (x: number, z: number): number => {
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
      r.line.nearest(x, z, s0);
      if (Math.hypot(s0.x - x, s0.z - z) < r.half - 0.4) return (i + 1) * ((x - s0.x) * -s0.dz + (z - s0.z) * s0.dx > 0 ? 1 : -1);
    }
    return 0;
  };

  // Walk outward from the line on both sides until something is in the way.
  const walks: Omit<Walk, 'id'>[] = [];
  for (const e of net.edges) {
    const n = Math.max(1, Math.ceil(e.line.length)), left = new Float32Array(n + 1), right = new Float32Array(n + 1), lift = new Float32Array(n + 1), vergeLeft = new Float32Array(n + 1), vergeRight = new Float32Array(n + 1), ok: boolean[] = [];
    const reach = Math.max(0.2, e.way.w / 2 - SHOULDER);
    let wasX = 0, wasZ = 0;
    for (let i = 0; i <= n; i++) {
      e.line.sample((i / n) * e.line.length, s0);
      ok[i] = free(s0.x, s0.z) && ground.kindAt(s0.x, s0.z) !== water && !(i && walled?.(wasX, wasZ, s0.x, s0.z));
      wasX = s0.x; wasZ = s0.z;
      const grass = soft(s0.x, s0.z);
      for (const side of [-1, 1]) {
        let d = 0;
        while (d + 0.2 <= reach) {
          const x = s0.x - s0.dz * side * (d + 0.2), z = s0.z + s0.dx * side * (d + 0.2);
          if (!free(x, z) || (!grass && soft(x, z))) break;
          d += 0.2;
        }
        (side < 0 ? left : right)[i] = d * side;
        const step = d + (ok[i] ? VERGE : 0);
        while (d + 0.2 <= step + 1e-6 && free(s0.x - s0.dz * side * (d + 0.2), s0.z + s0.dx * side * (d + 0.2)) && ground.kindAt(s0.x - s0.dz * side * (d + 0.2), s0.z + s0.dx * side * (d + 0.2)) !== water) d += 0.2;
        (side < 0 ? vergeLeft : vergeRight)[i] = d * side;
      }
      if (heightAt && ok[i]) { const y = heightAt(s0.x, s0.z) - ground.heightAt(s0.x, s0.z); lift[i] = Math.abs(y) < 0.03 || Math.abs(y) > 1.2 ? 0 : y; }
    }
    // A path drawn along the inside of a road for a long way is really beside it: nobody walks there.
    for (let i = 0; i <= n; ) {
      e.line.sample((i / n) * e.line.length, s0);
      const road = inRoad(s0.x, s0.z);
      let j = i + 1;
      while (road && j <= n && (e.line.sample((j / n) * e.line.length, s0), inRoad(s0.x, s0.z) === road)) j++;
      if (road && j - i > 16) ok.fill(false, i, j);
      i = j;
    }
    // Paths that run through a building or a tree lose that part.
    for (let i = 0; i <= n; ) {
      if (!ok[i]) { i++; continue; }
      let j = i;
      while (j < n && ok[j + 1]) j++;
      if (j - i >= 1) {
        const whole = i === 0 && j === n;
        const pts: P[] = [];
        if (whole) for (let k = 0; k < e.line.n; k++) pts.push([e.line.xz[k * 2], e.line.xz[k * 2 + 1]]);
        else for (let k = i; k <= j; k++) { e.line.sample((k / n) * e.line.length, s0); pts.push([s0.x, s0.z]); }
        const end = (at: number, node: number) => (at === 0 || at === n ? node : net.nodes.push({ x: pts[at === i ? 0 : pts.length - 1][0], z: pts[at === i ? 0 : pts.length - 1][1], edges: [] }) - 1);
        const a = end(i, e.a), b = end(j, e.b);
        walks.push({ a, b, line: Line.of(pts), way: e.way, left: left.slice(i, j + 1), right: right.slice(i, j + 1), vergeLeft: vergeLeft.slice(i, j + 1), vergeRight: vergeRight.slice(i, j + 1), lift: lift.slice(i, j + 1), drive: e.way.c === 'service' });
      }
      i = j + 1;
    }
  }
  // A path drawn to the middle of a road stops at the curb instead, unless it carries on across.
  const degree = net.nodes.map(() => 0);
  for (const w of walks) { degree[w.a]++; degree[w.b]++; }
  const onRoad = (x: number, z: number) => roads.some((r) => { r.line.nearest(x, z, s0); return Math.hypot(s0.x - x, s0.z - z) < r.half + 0.5; });
  const cut = spot();
  for (let i = walks.length - 1; i >= 0; i--) {
    const w = walks[i], n = w.left.length - 1;
    let from = 0, to = n;
    const at = (k: number) => { w.line.sample((k / n) * w.line.length, cut); return onRoad(cut.x, cut.z); };
    if (degree[w.a] === 1) while (from < n && at(from)) from++;
    if (degree[w.b] === 1) while (to > from && at(to)) to--;
    if (!from && to === n) continue;
    if (to - from < 2) { walks.splice(i, 1); continue; }
    const pts: P[] = [];
    for (let k = from; k <= to; k++) { w.line.sample((k / n) * w.line.length, cut); pts.push([cut.x, cut.z]); }
    if (from) net.nodes[w.a] = { x: pts[0][0], z: pts[0][1], edges: [] };
    if (to < n) net.nodes[w.b] = { x: pts[pts.length - 1][0], z: pts[pts.length - 1][1], edges: [] };
    Object.assign(w, { line: Line.of(pts), left: w.left.slice(from, to + 1), right: w.right.slice(from, to + 1), vergeLeft: w.vergeLeft.slice(from, to + 1), vergeRight: w.vergeRight.slice(from, to + 1), lift: w.lift.slice(from, to + 1) });
  }
  // Keep the parts worth walking: islands of the network under 120 m go.
  const root = net.nodes.map((_, i) => i);
  const find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (const w of walks) root[find(w.a)] = find(w.b);
  const size = new Map<number, number>();
  for (const w of walks) if (!w.drive) size.set(find(w.a), (size.get(find(w.a)) ?? 0) + w.line.length);
  const kept = walks.filter((w) => (size.get(find(w.a)) ?? 0) > 120).map((w, id): Walk => ({ ...w, id }));
  for (const n of net.nodes) n.edges = [];
  for (const w of kept) { net.nodes[w.a].edges.push(w.id); net.nodes[w.b].edges.push(w.id); }

  const crossings: Crossing[] = [], crossingsOf: Crossing[][] = kept.map(() => []);
  // Wherever a walk lies on a road: straight over it, or cutting a corner of it.
  for (const r of campus.ways) {
    if (!roadClasses.has(r.c)) continue;
    const road = Line.of(r.p), half = r.w / 2, near = spot(), here = spot();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of r.p) { x0 = Math.min(x0, x - half - 1); x1 = Math.max(x1, x + half + 1); z0 = Math.min(z0, z - half - 1); z1 = Math.max(z1, z + half + 1); }
    for (const w of kept) {
      const q = w.line.xz;
      let ax = Infinity, bx = -Infinity, az = Infinity, bz = -Infinity;
      for (let i = 0; i < w.line.n; i++) { ax = Math.min(ax, q[i * 2]); bx = Math.max(bx, q[i * 2]); az = Math.min(az, q[i * 2 + 1]); bz = Math.max(bz, q[i * 2 + 1]); }
      if (w.drive || bx < x0 || ax > x1 || bz < z0 || az > z1) continue;
      const n = Math.max(2, Math.ceil(w.line.length / 0.4));
      let from = -1, over = false, side = 0;
      for (let i = 0; i <= n + 1; i++) {
        const at = (Math.min(i, n) / n) * w.line.length;
        w.line.sample(at, here);
        road.nearest(here.x, here.z, near);
        const on = i <= n && Math.hypot(near.x - here.x, near.z - here.z) < half + 0.35;
        if (on) {
          const which = Math.sign((here.x - near.x) * -near.dz + (here.z - near.z) * near.dx);
          if (from < 0) { from = at; over = false; side = which; } else if (which !== side) over = true;
          continue;
        }
        if (from < 0) continue;
        const to = i > n ? w.line.length : at, mid = (from + to) / 2;
        // A long stretch that never crosses is a walk along the edge of the road, not a crossing.
        if (to - from > 0.4 && (over || to - from < 22)) {
          w.line.sample(mid, here);
          road.nearest(here.x, here.z, near);
          const c: Crossing = { id: crossings.length, walk: w.id, from, mid, to, x: here.x, z: here.z, dx: near.dx, dz: near.dz, half, road: r.id, waiting: 0, walking: 0 };
          crossings.push(c);
          crossingsOf[w.id].push(c);
        }
        from = -1;
      }
    }
  }
  const open = (x: number, z: number) => free(x, z) && ground.kindAt(x, z) !== water;
  return { open, road: (x, z) => inRoad(x, z) !== 0, heightAt: heightAt ?? ((x, z) => ground.heightAt(x, z)), walled: walled ?? (() => false), nodes: net.nodes, walks: kept, crossings, crossingsOf, length: kept.reduce((s, w) => s + (w.drive ? 0 : w.line.length), 0) };
}

/** Limits at distance s along a walk. */
export const limit = (side: Float32Array, w: Walk, s: number) => {
  const u = Math.min(side.length - 1.001, Math.max(0, (s / w.line.length) * (side.length - 1))), i = Math.floor(u);
  return Math.abs(side[i]) < Math.abs(side[i + 1]) ? side[i] : side[i + 1];
};
export const liftAt = (w: Walk, s: number) => {
  const u = Math.min(w.lift.length - 1.001, Math.max(0, (s / w.line.length) * (w.lift.length - 1))), i = Math.floor(u);
  return w.lift[i] + (w.lift[i + 1] - w.lift[i]) * (u - i);
};
export type { Spot };

import type { CampusData, WayData } from '../world/data';
import type { CampusGround } from '../world/ground';
import { connect, Line, spot, type P } from './network';
import { roadClasses, ruleOf, type Crossing, type WalkGraph } from './paths';

const MPH = 0.447;
/** A lane between junctions, or a turn through one. Cars follow its line. */
export interface Lane {
  id: number;
  line: Line;
  /** Top speed at every point of the line, slower into bends. */
  cap: Float32Array;
  limit: number;
  turn: boolean;
  /** Turns that leave a lane; the one lane a turn leads to. */
  next: number[];
  /** Junction this lane ends at, or this turn goes through. */
  node: number;
  /** Bigger roads go first: 0 for a side street up to 4 for Main Street. For a turn, minus a little for turning. */
  rank: number;
  /** A side road that meets a bigger one: stop first. */
  stop: boolean;
  /** Turns whose paths cross or join this one. */
  conflicts: number[];
  from: number;
  crossings: { s: number; crossing: Crossing }[];
  /** Reversing at the edge of the map. */
  around: boolean;
  /** Extra room to leave before this turn, where others swing round. */
  back: number;
}
export interface RoadGraph { lanes: Lane[]; lengths: number }


const rankOf: Record<string, number> = { trunk: 4, primary: 4, primary_link: 3, secondary: 3, tertiary: 2, residential: 1 };
/** Route 2 is about 25 mph through campus; everything else is slower. */
export function speedLimit(w: WayData): number {
  const mph = ruleOf(w).mph ?? 20;
  if (w.c === 'trunk' || w.c === 'primary' || w.c === 'primary_link') return 25 * MPH;
  return Math.min(mph, w.c === 'residential' ? (w.w < 6 ? 14 : 18) : 20) * MPH;
}

function caps(line: Line, limit: number): Float32Array {
  const n = line.n, p = line.xz, cap = new Float32Array(n).fill(limit);
  for (let i = 2; i < n - 2; i++) {
    const a = Math.atan2(p[i * 2 + 1] - p[i * 2 - 3], p[i * 2] - p[i * 2 - 4]), b = Math.atan2(p[i * 2 + 5] - p[i * 2 + 1], p[i * 2 + 4] - p[i * 2]);
    const bend = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / Math.max(0.5, (line.at[i + 2] - line.at[i - 2]) / 2);
    cap[i] = Math.min(limit, Math.max(2.4, Math.sqrt(2.2 / Math.max(bend, 1e-3))));
  }
  for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] ** 2 + 2 * 1.8 * (line.at[i + 1] - line.at[i])));
  return cap;
}

/**
 * One lane of a road between two distances, as evenly spaced points. `side` is 1 for a lane on the right of
 * the line, -1 for the other way, 0 for the middle. The lane is fitted to the pavement that is really there,
 * because some drives are narrower than their mapped width or lie a little beside their line.
 */
function laneOf(l: Line, width: number, side: number, from: number, to: number, back: boolean, paved: (x: number, z: number) => boolean): Line {
  const n = Math.max(2, Math.ceil((to - from) / 2)), s = spot(), a = spot(), b = spot(), reach = width / 2 + 1;
  const mid = new Float32Array(n + 1), half = new Float32Array(n + 1), x = new Float32Array(n + 1), z = new Float32Array(n + 1), nx = new Float32Array(n + 1), nz = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const at = from + ((to - from) * i) / n;
    l.sample(at, s);
    l.sample(Math.max(0, at - 2.5), a);
    l.sample(Math.min(l.length, at + 2.5), b);
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1;
    x[i] = s.x; z[i] = s.z; nx[i] = -dz / d; nz[i] = dx / d;
    const on = (o: number) => paved(s.x + nx[i] * o, s.z + nz[i] * o);
    let c = 0;
    while (c < 5 && !on(c) && !on(-c)) c += 0.25;
    if (c >= 5) { half[i] = width / 2; continue; } // no pavement drawn here at all: trust the line
    if (!on(c)) c = -c;
    let left = c, right = c;
    while (left - 0.25 > -reach && on(left - 0.25)) left -= 0.25;
    while (right + 0.25 < reach && on(right + 0.25)) right += 0.25;
    mid[i] = (left + right) / 2; half[i] = (right - left) / 2;
  }
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    let m = 0, h = Infinity, w = 0;
    for (let j = Math.max(0, i - 3); j <= Math.min(n, i + 3); j++) { const k = 4 - Math.abs(i - j); m += mid[j] * k; w += k; h = Math.min(h, half[j]); }
    const off = m / w + side * Math.min(width / 4, Math.max(1.05, h / 2));
    out.push([x[i] + nx[i] * off, z[i] + nz[i] * off]);
  }
  return Line.of(back ? out.reverse() : out);
}

export function roadGraph(campus: CampusData, ground: CampusGround, walks: WalkGraph): RoadGraph {
  const net = connect(campus.ways.filter((w) => roadClasses.has(w.c)), (w) => w.w / 2 + 1.5);
  const alive = net.edges.map(() => true), degree = (n: number) => net.nodes[n].edges.filter((e) => alive[e]).length;
  const atEdge = (x: number, z: number) => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => !ground.has(x + i * 45, z + j * 45)));
  // Cars keep out of dead ends, unless the road really goes on beyond the map.
  for (let more = true; more; ) {
    more = false;
    for (const e of net.edges) if (alive[e.id]) for (const n of [e.a, e.b]) if (degree(n) === 1 && !atEdge(net.nodes[n].x, net.nodes[n].z)) { alive[e.id] = false; more = true; break; }
  }
  // Asphalt only: the pavement beside it is for walking.
  const asphalt = campus.kinds.indexOf('asphalt'), paved = (x: number, z: number) => ground.has(x, z) && ground.kindAt(x, z) === asphalt;
  const lanes: Lane[] = [], into: number[][] = net.nodes.map(() => []), out: number[][] = net.nodes.map(() => []);
  const radius = net.nodes.map((n, i) => (degree(i) > 2 ? Math.max(...n.edges.filter((e) => alive[e]).map((e) => net.edges[e].way.w / 2)) * 1.1 + 2.5 : 1));
  const add = (line: Line, l: Omit<Lane, 'id' | 'line' | 'cap' | 'next' | 'conflicts' | 'crossings' | 'back'>) => {
    lanes.push({ ...l, id: lanes.length, line, cap: caps(line, l.limit), next: [], conflicts: [], crossings: [], back: 0 });
    return lanes.length - 1;
  };
  for (const e of net.edges) {
    if (!alive[e.id]) continue;
    const one = ruleOf(e.way).oneway ?? 0, L = e.line.length;
    const ra = Math.min(radius[e.a], L * 0.36), rb = Math.min(radius[e.b], L * 0.36);
    for (const back of [false, true]) {
      if (one && back === one > 0) continue;
      const node = back ? e.a : e.b;
      const i = add(laneOf(e.line, e.way.w, one ? 0 : back ? -1 : 1, ra, L - rb, back, paved), { limit: speedLimit(e.way), turn: false, node, rank: rankOf[e.way.c], stop: false, from: -1, around: false });
      into[node].push(i);
      out[back ? e.b : e.a].push(i);
    }
  }
  const s0 = spot(), s1 = spot();
  net.nodes.forEach((_, n) => {
    const top = Math.max(0, ...into[n].map((i) => lanes[i].rank));
    for (const i of into[n]) {
      const a = lanes[i];
      a.line.sample(a.line.length, s0);
      const straight = out[n].some((o) => { lanes[o].line.sample(0, s1); return s0.dx * s1.dx + s0.dz * s1.dz > 0.75; });
      a.stop = into[n].length > 2 && (a.rank < top || !straight);
      const choice = out[n].filter((o) => { lanes[o].line.sample(0, s1); return s0.dx * s1.dx + s0.dz * s1.dz > -0.8; });
      const around = !choice.length;
      for (const o of around ? out[n] : choice) {
        const b = lanes[o];
        b.line.sample(0, s1);
        const d = Math.hypot(s1.x - s0.x, s1.z - s0.z), k = around ? 6 : d * 0.42, pts: P[] = [], m = Math.max(3, Math.ceil(d / 1.2) + (around ? 8 : 0));
        for (let q = 0; q <= m; q++) {
          const t = q / m, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t;
          pts.push([c0 * s0.x + c1 * (s0.x + s0.dx * k) + c2 * (s1.x - s1.dx * k) + c3 * s1.x, c0 * s0.z + c1 * (s0.z + s0.dz * k) + c2 * (s1.z - s1.dz * k) + c3 * s1.z]);
        }
        const bend = s0.dx * s1.dz - s0.dz * s1.dx; // positive turns right
        const t = add(Line.of(pts), { limit: around ? 2.4 : Math.min(a.limit, b.limit), turn: true, node: n, rank: a.rank - (bend < -0.5 ? 0.4 : bend > 0.5 ? 0.2 : 0), stop: a.stop, from: i, around });
        lanes[t].next.push(o);
        a.next.push(t);
      }
    }
  });
  // Slow down in time for whatever comes next: bends, turns, a stop, a slower street.
  for (let round = 0; round < 8; round++) for (const l of lanes) {
    const n = l.line.n, last = Math.min(l.cap[n - 1], ...l.next.map((i) => lanes[i].cap[0]), l.stop && !l.turn ? 2.6 : 99);
    l.cap[n - 1] = Math.max(2.4, last);
    for (let j = n - 2; j >= 0; j--) l.cap[j] = Math.min(l.cap[j], Math.sqrt(l.cap[j + 1] ** 2 + 2 * 1.8 * (l.line.at[j + 1] - l.line.at[j])));
  }
  const byNode = new Map<number, Lane[]>();
  for (const l of lanes) if (l.turn) (byNode.get(l.node) ?? byNode.set(l.node, []).get(l.node)!).push(l);
  for (const list of byNode.values()) {
    // Where cars turn round at the edge of the map, one at a time.
    if (list.some((l) => l.around)) { for (const a of list) { a.conflicts = list.map((l) => l.id); if (!a.around || list.some((l) => l.around && l.from !== a.from)) a.back = 8; } continue; }
    for (const a of list) for (const b of list) {
      if (a.id >= b.id || a.from === b.from) continue;
      let near = Infinity;
      for (let i = 0; i < a.line.n; i++) for (let j = 0; j < b.line.n; j++) near = Math.min(near, Math.hypot(a.line.xz[i * 2] - b.line.xz[j * 2], a.line.xz[i * 2 + 1] - b.line.xz[j * 2 + 1]));
      if (near < 2.1) { a.conflicts.push(b.id); b.conflicts.push(a.id); }
    }
  }
  // Where people cross.
  for (const c of walks.crossings) {
    const w = walks.walks[c.walk].line;
    for (const l of lanes) {
      l.line.nearest(c.x, c.z, s0);
      if (Math.hypot(s0.x - c.x, s0.z - c.z) > c.half + 1) continue;
      let best = 0.7, at = -1;
      for (let s = Math.max(0, c.from); s <= Math.min(w.length, c.to); s += 0.4) {
        w.sample(s, s1);
        const q = l.line.nearest(s1.x, s1.z, s0), d = Math.hypot(s0.x - s1.x, s0.z - s1.z);
        if (d < best) { best = d; at = q; }
      }
      if (at >= 0) l.crossings.push({ s: at, crossing: c });
    }
  }
  return { lanes, lengths: lanes.reduce((s, l) => s + (l.turn ? 0 : l.line.length), 0) };
}

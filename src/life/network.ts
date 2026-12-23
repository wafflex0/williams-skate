import type { WayData } from '../world/data';

export type P = [number, number];

/** A polyline measured along its length. Points are x, z pairs. */
export class Line {
  readonly n: number;
  readonly at: Float32Array;
  readonly length: number;
  constructor(readonly xz: Float32Array) {
    this.n = xz.length / 2;
    this.at = new Float32Array(this.n);
    for (let i = 1; i < this.n; i++) this.at[i] = this.at[i - 1] + Math.hypot(xz[i * 2] - xz[i * 2 - 2], xz[i * 2 + 1] - xz[i * 2 - 1]);
    this.length = this.at[this.n - 1];
  }
  static of(p: P[]) { return new Line(new Float32Array(p.flat())); }

  /** Index of the piece that holds distance s. */
  piece(s: number): number {
    let lo = 0, hi = this.n - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.at[m] <= s) lo = m; else hi = m - 1;
    }
    return lo;
  }
  /** Writes x, z and the unit direction at distance s into `out`. */
  sample(s: number, out: Spot): Spot {
    const i = this.piece(s), p = this.xz, l = this.at[i + 1] - this.at[i] || 1e-6;
    const dx = p[i * 2 + 2] - p[i * 2], dz = p[i * 2 + 3] - p[i * 2 + 1];
    const t = Math.min(1, Math.max(0, (s - this.at[i]) / l));
    out.x = p[i * 2] + dx * t; out.z = p[i * 2 + 1] + dz * t;
    out.dx = dx / l; out.dz = dz / l;
    return out;
  }
  /** Nearest distance along the line to a point; `out` gets the spot. */
  nearest(x: number, z: number, out: Spot): number {
    let best = Infinity, at = 0;
    const p = this.xz;
    for (let i = 0; i < this.n - 1; i++) {
      const dx = p[i * 2 + 2] - p[i * 2], dz = p[i * 2 + 3] - p[i * 2 + 1], l = this.at[i + 1] - this.at[i] || 1e-6;
      const t = Math.min(1, Math.max(0, ((x - p[i * 2]) * dx + (z - p[i * 2 + 1]) * dz) / (l * l)));
      const d = Math.hypot(x - p[i * 2] - dx * t, z - p[i * 2 + 1] - dz * t);
      if (d < best) { best = d; at = this.at[i] + t * l; }
    }
    this.sample(at, out);
    return at;
  }
}
export interface Spot { x: number; z: number; dx: number; dz: number }
export const spot = (): Spot => ({ x: 0, z: 0, dx: 1, dz: 0 });

export interface Edge { id: number; a: number; b: number; line: Line; way: WayData }
export interface Node { x: number; z: number; edges: number[] }
export interface Network { nodes: Node[]; edges: Edge[] }

/**
 * Turns separate map lines into a graph: lines that cross, touch or end within `reach(way)` metres
 * of another line share a node there.
 */
export function connect(ways: WayData[], reach: (w: WayData) => number): Network {
  const cell = 24, grid = new Map<string, [number, number][]>();
  const each = (a: P, b: P, pad: number, f: (k: string) => void) => {
    for (let x = Math.floor((Math.min(a[0], b[0]) - pad) / cell); x <= Math.floor((Math.max(a[0], b[0]) + pad) / cell); x++)
      for (let z = Math.floor((Math.min(a[1], b[1]) - pad) / cell); z <= Math.floor((Math.max(a[1], b[1]) + pad) / cell); z++) f(`${x},${z}`);
  };
  ways.forEach((w, i) => { for (let k = 1; k < w.p.length; k++) each(w.p[k - 1], w.p[k], 0, (c) => { const l = grid.get(c); if (l) l.push([i, k]); else grid.set(c, [[i, k]]); }); });

  // Every place a way has to be cut: distance along it and the point where the node goes.
  const lines = ways.map((w) => Line.of(w.p));
  const cuts: { s: number; x: number; z: number }[][] = lines.map((l) => [{ s: 0, x: l.xz[0], z: l.xz[1] }, { s: l.length, x: l.xz[l.n * 2 - 2], z: l.xz[l.n * 2 - 1] }]);
  const tmp = spot();
  ways.forEach((w, i) => {
    for (const end of [0, 1]) { // an end that stops at the side of another way joins it
      const p = w.p[end ? w.p.length - 1 : 0], near = new Set<number>();
      let bestS = 0, bestD = Infinity, bestJ = -1;
      each(p, p, 8, (c) => grid.get(c)?.forEach(([j]) => near.add(j)));
      for (const j of near) {
        if (j === i) continue;
        const s = lines[j].nearest(p[0], p[1], tmp), d = Math.hypot(tmp.x - p[0], tmp.z - p[1]);
        if (d < Math.max(reach(ways[j]), reach(w)) && d < bestD) { bestD = d; bestS = s; bestJ = j; }
      }
      if (bestJ >= 0) { lines[bestJ].sample(bestS, tmp); cuts[bestJ].push({ s: bestS, x: tmp.x, z: tmp.z }); }
    }
    for (let k = 1; k < w.p.length; k++) {
      const a = w.p[k - 1], b = w.p[k], seen = new Set<string>();
      each(a, b, 0, (c) => grid.get(c)?.forEach(([j, m]) => {
        if (j <= i || seen.has(`${j},${m}`)) return;
        seen.add(`${j},${m}`);
        const c0 = ways[j].p[m - 1], d0 = ways[j].p[m];
        const rx = b[0] - a[0], rz = b[1] - a[1], sx = d0[0] - c0[0], sz = d0[1] - c0[1], q = rx * sz - rz * sx;
        if (Math.abs(q) < 1e-9) return;
        const t = ((c0[0] - a[0]) * sz - (c0[1] - a[1]) * sx) / q, u = ((c0[0] - a[0]) * rz - (c0[1] - a[1]) * rx) / q;
        if (t < 0 || t > 1 || u < 0 || u > 1) return;
        const x = a[0] + rx * t, z = a[1] + rz * t;
        cuts[i].push({ s: lines[i].at[k - 1] + t * Math.hypot(rx, rz), x, z });
        cuts[j].push({ s: lines[j].at[m - 1] + u * Math.hypot(sx, sz), x, z });
      }));
    }
  });

  const nodes: Node[] = [], edges: Edge[] = [], places = new Map<string, number[]>();
  const node = (x: number, z: number, r: number): number => {
    const X = Math.floor(x / 8), Z = Math.floor(z / 8);
    let best = -1, bd = r;
    for (let i = X - 1; i <= X + 1; i++) for (let j = Z - 1; j <= Z + 1; j++) for (const n of places.get(`${i},${j}`) ?? []) {
      const d = Math.hypot(nodes[n].x - x, nodes[n].z - z);
      if (d < bd) { bd = d; best = n; }
    }
    if (best >= 0) return best;
    const k = `${X},${Z}`;
    (places.get(k) ?? places.set(k, []).get(k)!).push(nodes.length);
    return nodes.push({ x, z, edges: [] }) - 1;
  };
  ways.forEach((w, i) => {
    const l = lines[i], c = cuts[i].sort((a, b) => a.s - b.s), r = Math.min(4, reach(w));
    let from = c[0], a = node(from.x, from.z, r);
    for (let k = 1; k < c.length; k++) {
      const to = c[k];
      if (to.s - from.s < 0.4 && k < c.length - 1) continue;
      const b = node(to.x, to.z, r);
      if (b === a && to.s - from.s < 12) continue;
      const p: P[] = [[nodes[a].x, nodes[a].z]];
      for (let j = 0; j < l.n; j++) if (l.at[j] > from.s + 0.3 && l.at[j] < to.s - 0.3) p.push([l.xz[j * 2], l.xz[j * 2 + 1]]);
      p.push([nodes[b].x, nodes[b].z]);
      const line = Line.of(p);
      if (line.length > 0.2) {
        nodes[a].edges.push(edges.length);
        nodes[b].edges.push(edges.length);
        edges.push({ id: edges.length, a, b, line, way: w });
      }
      from = to; a = b;
    }
  });
  return { nodes, edges };
}

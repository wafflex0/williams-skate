import { Vector3 } from 'three';
import type { Rail } from '../../park';
import { MeshBuilder } from '../geometry';

/**
 * UPRIGHT KERBS
 * =============
 *
 * The height grid has a point every metre, so it can only slope from a street up to its sidewalk. Along each line
 * given here the grid is laid level with the street on both sides, and a deck of triangles carries the sidewalk right
 * up to a stone edge. The deck eases back to the measured ground within `EASE` metres, so nothing behind it moves.
 *
 *   ground.setKerbs(new Kerbs(lines, ground))     // once, before anything is built on the ground
 *
 * It works for any street: `lines` are outlines of the road with the sidewalk on the right-hand side of the way they
 * run (x east, z south). A line sinks to road level at both ends and in its `drops`, for crosswalks and driveways.
 */
export interface KerbLine { p: [number, number][]; drops?: [from: number, to: number][] }

export const KERB = 0.13;
/** Width of the granite, and how far it stands out from the line. */
export const STONE = 0.16;
const LIP = 0.015, LOW = 0.012, EASE = 1.8, BAND = 2.9, CELLS = 2, STEP = 0.5;

/** What the kerbs ask of the ground, before they change it. */
export interface Bare { x0: number; z0: number; cell: number; cols: number; rows: number; heights: Float32Array; heightAt(x: number, z: number): number }
export interface Near { /** Metres from the line, sidewalk side positive. */ d: number; road: number; high: number; /** 0 at the ends of the line, 1 along it. */ k: number; }

interface Run { n: number; x: Float64Array; z: Float64Array; s: Float64Array; nx: Float64Array; nz: Float64Array; road: Float64Array; high: Float64Array }
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Kerbs {
  readonly runs: Run[] = [];
  /** Pieces of the lines by 2 m cell: run and first station. */
  private readonly cells = new Map<number, number[]>();
  /** Grid heights as they were, by place in the grid. */
  private readonly was = new Map<number, number>();
  /** Everything lies within these: most of the map can be turned away at once. */
  private x0 = 1e9; private x1 = -1e9; private z0 = 1e9; private z1 = -1e9;
  private readonly out: Near = { d: 0, road: 0, high: 0, k: 0 };
  /** High ground beside steps and walls stays where it was. */
  private readonly before: (x: number, z: number) => number;

  constructor(lines: KerbLine[], private readonly g: Bare, cover: (x: number, z: number) => number | null = () => null) {
    this.before = (x, z) => cover(x, z) ?? this.grid(x, z);
    for (const l of lines) this.runs.push(this.survey(l));
    this.runs.forEach((r, i) => {
      for (let j = 0; j < r.n; j++) { this.x0 = Math.min(this.x0, r.x[j] - BAND); this.x1 = Math.max(this.x1, r.x[j] + BAND); this.z0 = Math.min(this.z0, r.z[j] - BAND); this.z1 = Math.max(this.z1, r.z[j] + BAND); }
      for (let j = 0; j + 1 < r.n; j++) {
        const a = Math.floor((Math.min(r.x[j], r.x[j + 1]) - BAND) / CELLS), b = Math.floor((Math.max(r.x[j], r.x[j + 1]) + BAND) / CELLS);
        const c = Math.floor((Math.min(r.z[j], r.z[j + 1]) - BAND) / CELLS), e = Math.floor((Math.max(r.z[j], r.z[j + 1]) + BAND) / CELLS);
        for (let u = a; u <= b; u++) for (let v = c; v <= e; v++) { const k = this.key(u, v), list = this.cells.get(k); if (list) list.push(i, j); else this.cells.set(k, [i, j]); }
      }
    });
    this.lay();
  }

  private key(u: number, v: number) { return u * 65536 + v; }

  /** Stations every half metre, the height of the road beside each, and of the stone. */
  private survey(l: KerbLine): Run {
    const x: number[] = [], z: number[] = [], s: number[] = [];
    let at = 0, next = 0;
    // Evenly spaced, however closely the points of a bend lie.
    const whole = l.p.reduce((v, q, i) => v + (i ? Math.hypot(q[0] - l.p[i - 1][0], q[1] - l.p[i - 1][1]) : 0), 0), gap = whole / Math.ceil(whole / STEP);
    l.p.forEach((q, i) => {
      if (!i) return;
      const [ax, az] = l.p[i - 1], len = Math.hypot(q[0] - ax, q[1] - az);
      for (; next < at + len || (i === l.p.length - 1 && next < whole + gap / 2); next += gap) { const k = Math.min(1, (next - at) / len); x.push(ax + (q[0] - ax) * k); z.push(az + (q[1] - az) * k); s.push(Math.min(next, whole)); }
      at += len;
    });
    const n = x.length, nx = new Float64Array(n), nz = new Float64Array(n), raw = new Float64Array(n), road = new Float64Array(n), high = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), d = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
      nx[i] = -(z[b] - z[a]) / d; nz[i] = (x[b] - x[a]) / d;
      // The measured ground slopes up over the last metre; carry the road on under it instead.
      const y1 = this.g.heightAt(x[i] - nx[i] * 1.2, z[i] - nz[i] * 1.2), y2 = this.g.heightAt(x[i] - nx[i] * 2.4, z[i] - nz[i] * 2.4);
      raw[i] = y1 + clamp(y1 - y2, -0.05, 0.05);
    }
    for (let i = 0; i < n; i++) {
      let v = 0, w = 0;
      for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++) { const q = 2.5 - Math.abs(s[j] - s[i]); if (q > 0) { v += raw[j] * q; w += q; } }
      road[i] = v / w;
      let h = KERB * clamp((Math.min(s[i], at - s[i]) - 0.2) / 1.2, 0, 1);
      for (const [a, b] of l.drops ?? []) h = Math.min(h, LOW + (KERB - LOW) * clamp(Math.max(a - s[i], s[i] - b) / 0.9, 0, 1));
      high[i] = h;
    }
    return { n, x: Float64Array.from(x), z: Float64Array.from(z), s: Float64Array.from(s), nx, nz, road, high };
  }

  /** The grid as measured, the same two triangles per cell as the ground's own. */
  private grid(x: number, z: number): number {
    const g = this.g, u = clamp((x - g.x0) / g.cell, 0, g.cols - 1.0001), v = clamp((z - g.z0) / g.cell, 0, g.rows - 1.0001), c = Math.floor(u), r = Math.floor(v), fx = u - c, fz = v - r, i = r * g.cols + c;
    const h = (k: number) => this.was.get(k) ?? g.heights[k], ne = h(i + 1), sw = h(i + g.cols);
    if (fx + fz <= 1) { const nw = h(i); return nw + (ne - nw) * fx + (sw - nw) * fz; }
    const se = h(i + g.cols + 1);
    return se + (sw - se) * (1 - fx) + (ne - se) * (1 - fz);
  }

  /** The nearest kerb within reach, or null. The answer is reused by the next call. */
  near(x: number, z: number): Near | null {
    if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) return null;
    const list = this.cells.get(this.key(Math.floor(x / CELLS), Math.floor(z / CELLS)));
    if (!list) return null;
    let best = BAND * BAND, br = -1, bj = 0, bt = 0;
    for (let q = 0; q < list.length; q += 2) {
      const r = this.runs[list[q]], j = list[q + 1], dx = r.x[j + 1] - r.x[j], dz = r.z[j + 1] - r.z[j];
      const t = ((x - r.x[j]) * dx + (z - r.z[j]) * dz) / (dx * dx + dz * dz);
      if ((t < 0 && j === 0) || (t > 1 && j === r.n - 2)) continue; // past the end
      const u = clamp(t, 0, 1), d = (x - r.x[j] - dx * u) ** 2 + (z - r.z[j] - dz * u) ** 2;
      if (d < best) { best = d; br = list[q]; bj = j; bt = u; }
    }
    if (br < 0) return null;
    const r = this.runs[br], mix = (a: Float64Array) => a[bj] + (a[bj + 1] - a[bj]) * bt, o = this.out, s = mix(r.s);
    o.d = Math.sqrt(best) * ((x - r.x[bj]) * mix(r.nx) + (z - r.z[bj]) * mix(r.nz) - (mix(r.x) - r.x[bj]) * mix(r.nx) - (mix(r.z) - r.z[bj]) * mix(r.nz) >= 0 ? 1 : -1);
    o.road = mix(r.road); o.high = mix(r.high);
    o.k = clamp(Math.min(s, r.s[r.n - 1] - s) / 1.2, 0, 1);
    return o;
  }

  private top(q: Near, x: number, z: number): number {
    const d = Math.max(0, q.d), w = smooth(0.25, EASE, d), old = this.before(x, z), y = (q.road + q.high) * (1 - w) + old * w;
    return old + (y - old) * q.k;
  }
  /** Height of the sidewalk behind a kerb, or null elsewhere. With `always`, also just in front of the line. */
  deck(x: number, z: number, always = false): number | null {
    const q = this.near(x, z);
    return q && q.d >= (always ? -0.25 : 0) && q.d < BAND ? this.top(q, x, z) : null;
  }

  /** Levels the grid with the road under the sidewalk, and takes the slope out of the last metre of road. */
  private lay() {
    const g = this.g, seen = new Set<number>(), set: [number, number][] = [];
    for (const k of this.cells.keys()) {
      const v = (((k % 65536) + 65536 + 32768) % 65536) - 32768, u = (k - v) / 65536;
      for (let a = 0; a <= CELLS; a++) for (let b = 0; b <= CELLS; b++) {
        const x = u * CELLS + a, z = v * CELLS + b, i = Math.round((z - g.z0) / g.cell) * g.cols + Math.round((x - g.x0) / g.cell);
        if (seen.has(i)) continue;
        seen.add(i);
        const q = this.near(x, z);
        if (!q || q.d < -1.3 || q.d > 1.5) continue;
        const old = g.heights[i];
        if (q.d < 0) { const f = smooth(-1.3, -0.7, q.d) * q.k; set.push([i, old + (q.road - old) * f]); } else {
          const under = Math.min(q.road, this.top(q, x, z) - 0.005);
          set.push([i, q.k < 1 ? Math.min(old, under + (1 - q.k) * 0.2) : under]);
        }
      }
    }
    for (const [i, y] of set) { this.was.set(i, g.heights[i]); g.heights[i] = y; }
  }

  /** How far the deck reaches behind each station before another kerb, or another part of this one, is nearer. */
  private reach(r: Run, i: number): number {
    for (let d = 0.2; d < BAND; d += 0.2) { const q = this.near(r.x[i] + r.nx[i] * d, r.z[i] + r.nz[i] * d); if (!q || q.d < d - 0.06) return q && q.d > 0.1 ? d : d - 0.2; } // a little overlap, so that no gap is left between two sides
    return BAND;
  }

  /** The stone to draw, the solid to skate on, and its edges to grind. */
  build(): { stone: MeshBuilder; shell: MeshBuilder; rails: Rail[] } {
    const stone = new MeshBuilder(), shell = new MeshBuilder(), rails: Rail[] = [];
    const across = [0, 0.1, 0.25, 0.55, 0.9, 1.3, 1.8, 2.3, BAND - 0.02];
    this.runs.forEach((r, n) => {
      const y = (i: number) => r.road[i] + r.high[i];
      // ---- the solid: a face, and the deck behind it as far as it is the nearest
      const far = Array.from({ length: r.n }, (_, i) => this.reach(r, i));
      let last = -1;
      for (let i = 0; i < r.n; i++) {
        const first = shell.vertex(r.x[i], r.road[i] - 0.3, r.z[i], -r.nx[i], 0, -r.nz[i], 0, 0);
        for (const a of across) {
          const d = Math.min(a, far[i]), x = r.x[i] + r.nx[i] * d, z = r.z[i] + r.nz[i] * d;
          shell.vertex(x, d ? this.deck(x, z, true) ?? this.before(x, z) : y(i), z, 0, 1, 0, 0, 0);
        }
        if (last >= 0) for (let a = 0; a < across.length; a++) { const p = last + a, q = first + a; shell.indices.push(p, p + 1, q, q, p + 1, q + 1); }
        last = first;
      }
      // ---- the stones, about 1.8 m each, every one a little different
      const prof: [number, number, number, number][] = [[-LIP, -0.2, -1, 0], [-LIP, 0, -1, 0], [-LIP, 0, -0.7, 0.7], [0.005, 0.018, -0.7, 0.7], [0.005, 0.018, 0, 1], [STONE, 0.012, 0, 1], [STONE, -0.05, 0, 1]];
      for (let i = 0; i + 1 < r.n; i++) {
        const k = Math.floor(r.s[i] / 1.8), v = 0.42 + 0.09 * Math.abs(Math.sin(k * 12.9 + n * 4.1)), joint = Math.floor(r.s[i + 1] / 1.8) !== k;
        for (let p = 0; p + 1 < prof.length; p++) {
          if (prof[p][0] === prof[p + 1][0] && prof[p][1] === prof[p + 1][1]) continue;
          const f = stone.positions.length / 3;
          for (const [j, dark] of [[i, 1], [i + 1, joint ? 0.45 : 1]] as const) for (const [o, h, a, b] of [prof[p], prof[p + 1]]) {
            stone.tint = [v * dark, v * dark * 0.985, v * dark * 0.95];
            stone.vertex(r.x[j] + r.nx[j] * o, (h < -0.1 ? r.road[j] : y(j) - 0.014) + h, r.z[j] + r.nz[j] * o, r.nx[j] * a, b, r.nz[j] * a, 0, 0);
          }
          stone.indices.push(f, f + 1, f + 2, f + 2, f + 1, f + 3);
        }
      }
      rails.push(...ledges(r));
    });
    return { stone, shell, rails };
  }
}

/** Long pieces of edge that are straight to within 3 cm and stand high enough to grind. */
function ledges(r: Run): Rail[] {
  const at = (i: number) => new Vector3(r.x[i] + r.nx[i] * 0.03, r.road[i] + r.high[i], r.z[i] + r.nz[i] * 0.03), out: Rail[] = [], tall = (i: number) => r.high[i] > KERB * 0.75;
  for (let i = 0; i < r.n - 1;) {
    if (!tall(i)) { i++; continue; }
    const a = at(i), fits = (e: number) => {
      const d = at(e).sub(a), l = d.length();
      d.divideScalar(l);
      for (let k = i + 1; k < e; k += Math.max(1, Math.floor((e - i) / 12))) { const q = at(k).sub(a); if (q.addScaledVector(d, -q.dot(d)).length() > 0.03) return false; }
      return true;
    };
    let j = i + 1;
    while (j + 1 < r.n && tall(j + 1) && r.s[j + 1] - r.s[i] < 60 && fits(j + 1)) j++;
    if (tall(j) && r.s[j] - r.s[i] > 0.6) out.push({ name: 'Curb', kind: 'ledge', unseen: true, a, b: at(j) });
    i = j;
  }
  return out;
}

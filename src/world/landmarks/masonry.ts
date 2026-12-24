import { Color, ShapeUtils, Vector2, Vector3 } from 'three';
import type { TriMesh } from '../../level';
import type { Rail } from '../../park';
import type { Surface } from '../../tuning';
import { MeshBuilder } from '../geometry';
import { painted, type WorldKind } from '../materials';
import type { LandmarkContext, LandmarkResult } from './types';

/** Plan point: a runs along the building (roughly east), b across it (roughly south). */
export type P = [number, number];
/** Building point: a, height above the building's ground level, b. */
export type V = [number, number, number];
export interface Mat { kind: WorldKind; tint: [number, number, number] | null }

const linear = (hex: string): [number, number, number] => { const k = new Color(hex); return [k.r, k.g, k.b]; };
export const mat = (kind: WorldKind, hex?: string): Mat => ({ kind, tint: hex ? linear(hex) : null });
export const GLASS = mat('glass');
const FAR_GLASS: [number, number, number] = [0.03, 0.055, 0.08];

/** Collects one building's geometry, given in the building's own axes. */
export class Kit {
  readonly far: boolean;
  /** Set to false while adding things too small to throw a shadow. */
  casts = true;
  private readonly meshes = new Map<WorldKind, MeshBuilder>();
  private readonly touch = new Map<Surface, MeshBuilder>();
  private readonly rails: Rail[] = [];
  private readonly c: number;
  private readonly s: number;
  private readonly y0: number;

  constructor(readonly ctx: LandmarkContext, private readonly ox: number, private readonly oz: number, degrees: number) {
    this.far = ctx.far;
    this.c = Math.cos((degrees * Math.PI) / 180);
    this.s = Math.sin((degrees * Math.PI) / 180);
    this.y0 = ctx.data.ground;
  }

  xz(a: number, b: number): P { return [this.ox + a * this.c - b * this.s, this.oz + a * this.s + b * this.c]; }
  world(p: V): V { const [x, z] = this.xz(p[0], p[2]); return [x, p[1] + this.y0, z]; }
  /** Terrain height at a plan point, above the building's ground level. */
  ground(a: number, b: number): number { return this.ctx.ground.heightAt(...this.xz(a, b)) - this.y0; }

  private mesh(m: Mat): MeshBuilder {
    let b = this.meshes.get(m.kind);
    if (!b) this.meshes.set(m.kind, (b = new MeshBuilder()));
    b.tint = this.far ? (m.kind === 'glass' ? FAR_GLASS : m.tint ?? [0.5, 0.5, 0.5]) : painted.has(m.kind) ? m.tint ?? [1, 1, 1] : null;
    return b;
  }

  /**
   * Flat polygon, counter-clockwise from its visible side. `toward` turns it to face that way instead.
   * UVs are metres along and up a wall, along and down a roof, or x and z on level faces.
   */
  poly(m: Mat, pts: V[], toward?: V, holes: V[][] = []) {
    const n: V = [0, 0, 0];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]);
    });
    const l = Math.hypot(...n);
    if (l < 1e-7) return;
    const flip = !!toward && n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0;
    const k = (flip ? -1 : 1) / l;
    const nl: V = [n[0] * k, n[1] * k, n[2] * k];
    const nw: V = [nl[0] * this.c - nl[2] * this.s, nl[1], nl[0] * this.s + nl[2] * this.c];
    const h = Math.hypot(nw[0], nw[2]);
    const uv = (w: V): P => {
      if (Math.abs(nw[1]) > 0.985) return [w[0], w[2]];
      const u = (w[0] * nw[2] - w[2] * nw[0]) / h;
      return [u, Math.abs(nw[1]) < 0.35 ? w[1] - this.y0 : -((w[0] * nw[0] + w[2] * nw[2]) / h) / Math.max(0.2, Math.abs(nw[1]))];
    };
    const tris: [number, number, number][] = [];
    const all = [...pts, ...holes.flat()];
    if (pts.length < 5 && !holes.length) for (let i = 2; i < pts.length; i++) tris.push(flip ? [0, i, i - 1] : [0, i - 1, i]);
    else {
      // Work in the plane of the face.
      const t: V = Math.abs(nl[1]) > 0.9 ? [1, 0, 0] : [nl[2] / Math.hypot(nl[0], nl[2]), 0, -nl[0] / Math.hypot(nl[0], nl[2])];
      const w: V = [nl[1] * t[2] - nl[2] * t[1], nl[2] * t[0] - nl[0] * t[2], nl[0] * t[1] - nl[1] * t[0]];
      const flat = (p: V) => new Vector2(p[0] * t[0] + p[1] * t[1] + p[2] * t[2], p[0] * w[0] + p[1] * w[1] + p[2] * w[2]);
      const f = all.map(flat);
      for (const [i, j, e] of ShapeUtils.triangulateShape(pts.map(flat), holes.map((q) => q.map(flat)))) {
        const turn = (f[j].x - f[i].x) * (f[e].y - f[i].y) - (f[e].x - f[i].x) * (f[j].y - f[i].y);
        if (Math.abs(turn) > 1e-9) tris.push(turn > 0 ? [i, j, e] : [i, e, j]);
      }
    }
    const put = (b: MeshBuilder) => {
      const first = b.positions.length / 3;
      for (const p of all) { const w = this.world(p); b.vertex(...w, ...nw, ...uv(w)); }
      for (const q of tris) b.indices.push(first + q[0], first + q[1], first + q[2]);
    };
    put(this.mesh(m));
    if (this.casts && !this.far && m.kind !== 'glass') put(this.mesh({ kind: 'caster', tint: null }));
  }

  /** Convex face with its own texture coordinates, for windows that their material draws (`sash`, `shopGlass`). Give it counter-clockwise. */
  decal(kind: WorldKind, pts: V[], uv: P[]) {
    const b = this.mesh(this.far ? GLASS : { kind, tint: null }), w = pts.map((p) => this.world(p)), [p, q, r] = w;
    const n: V = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])], l = Math.hypot(...n) || 1;
    const first = b.positions.length / 3;
    w.forEach((v, i) => b.vertex(...v, n[0] / l, n[1] / l, n[2] / l, ...uv[i]));
    for (let i = 2; i < w.length; i++) b.indices.push(first, first + i - 1, first + i);
  }

  /** Upright prism over a plan outline. */
  prism(m: Mat, outline: P[], y0: number, y1: number, opt: { top?: Mat | false; bottom?: boolean; solid?: Surface } = {}) {
    const out = turn(outline);
    out.forEach((p, i) => { const q = out[(i + 1) % out.length]; this.poly(m, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); });
    if (opt.top !== false) this.poly(opt.top ?? m, out.map((p): V => [p[0], y1, p[1]]), [0, 1, 0]);
    if (opt.bottom) this.poly(m, out.map((p): V => [p[0], y0, p[1]]), [0, -1, 0]);
    if (opt.solid) this.block(outline, y0, y1, opt.solid);
  }
  box(m: Mat, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, opt: { top?: Mat | false; bottom?: boolean; solid?: Surface } = {}) {
    this.prism(m, rect(a0, b0, a1, b1), y0, y1, opt);
  }

  /** Round or many-sided upright shape from rings of [radius, height]. */
  lathe(m: Mat, a: number, b: number, rings: P[], sides: number, smooth = true, turned = 0) {
    if (this.far) sides = Math.min(sides, 6);
    const mesh = this.mesh(m), targets = this.casts && !this.far ? [mesh, this.mesh({ kind: 'caster', tint: null })] : [mesh];
    for (let j = 1; j < rings.length; j++) {
      const [r0, y0] = rings[j - 1], [r1, y1] = rings[j], len = Math.hypot(r1 - r0, y1 - y0);
      if (len < 1e-5) continue;
      const up = (r0 - r1) / len, side = (y1 - y0) / len;
      for (let i = 0; i < sides; i++) {
        const t = [i, i + 1].map((k) => turned + (k / sides) * Math.PI * 2);
        if (!smooth) {
          const at = (r: number, y: number, q: number): V => [a + Math.cos(t[q]) * r, y, b + Math.sin(t[q]) * r];
          const mid = (t[0] + t[1]) / 2;
          this.poly(m, (r1 < 1e-4 ? [at(r0, y0, 1), at(r0, y0, 0), at(0, y1, 0)] : r0 < 1e-4 ? [at(0, y0, 0), at(r1, y1, 0), at(r1, y1, 1)] : [at(r0, y0, 1), at(r0, y0, 0), at(r1, y1, 0), at(r1, y1, 1)]), [Math.cos(mid) * side, up, Math.sin(mid) * side]);
          continue;
        }
        for (const g of targets) {
          const ids = [[r0, y0, 0], [r0, y0, 1], [r1, y1, 1], [r1, y1, 0]].map(([r, y, q]) => {
            const c = Math.cos(t[q]), s = Math.sin(t[q]), w = this.world([a + c * r, y, b + s * r]);
            const nx = c * side, nz = s * side;
            return g.vertex(...w, nx * this.c - nz * this.s, up, nx * this.s + nz * this.c, t[q] * Math.max(r0, r1), y);
          });
          if (r0 > 1e-4) g.indices.push(ids[0], ids[2], ids[1]);
          if (r1 > 1e-4) g.indices.push(ids[0], ids[3], ids[2]);
        }
      }
    }
  }

  /** Rounded clump, for clipped bushes. `bump` is how uneven it is. */
  mound(m: Mat, a: number, b: number, y: number, r: number, high: number, bump = 0.06) {
    const mesh = this.mesh(m), targets = this.casts && !this.far ? [mesh, this.mesh({ kind: 'caster', tint: null })] : [mesh], across = this.far ? 6 : 16, up = this.far ? 2 : 7;
    const size = (i: number, j: number) => 1 + bump * (Math.sin(i * 2.4 + a * 3) * Math.cos(j * 1.9 + b) + 0.6 * Math.sin(i * 5.03 + j * 2.7 + b * 2));
    for (const g of targets) {
      const first = g.positions.length / 3;
      for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) {
        const t = ((i % across) * 2 * Math.PI) / across, e = -0.45 + (j / up) * (Math.PI / 2 + 0.45), q = size(i % across, j), c = Math.max(0, Math.cos(e)) ** 0.7, v = Math.sin(e);
        const w = this.world([a + Math.cos(t) * r * c * q, y + high * (0.32 + 0.68 * v * (0.9 + q * 0.1)), b + Math.sin(t) * r * c * q]), x = Math.cos(t) * Math.cos(e), z = Math.sin(t) * Math.cos(e);
        g.vertex(...w, x * this.c - z * this.s, v, x * this.s + z * this.c, t * r, y + high * v);
      }
      for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) { const p = first + j * (across + 1) + i, q = p + across + 1; g.indices.push(p, q + 1, p + 1, p, q, q + 1); }
    }
  }

  /**
   * Runs a profile of [out, height] points along a plan path, with mitred corners: cornices, string courses,
   * plinths, copings. The path runs left to right as seen from outside.
   */
  sweep(m: Mat, path: P[], closed: boolean, profile: P[], lift = 0) {
    if (this.far) return;
    const n = path.length, dir = (i: number): P => { const p = path[i], q = path[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
    const at = (i: number, [d, y]: P): V => {
      const u = closed || i > 0 ? dir((i + n - 1) % n) : dir(i), v = closed || i < n - 1 ? dir(i) : u;
      const k = d / Math.max(0.3, 1 + u[0] * v[0] + u[1] * v[1]);
      return [path[i][0] + (-u[1] - v[1]) * k, y + lift, path[i][1] + (u[0] + v[0]) * k];
    };
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 1; j < profile.length; j++) {
      const e = (i + 1) % n;
      this.poly(m, [at(i, profile[j - 1]), at(e, profile[j - 1]), at(e, profile[j]), at(i, profile[j])]);
    }
    if (!closed) for (const i of [0, n - 1]) {
      const u = dir(i ? n - 2 : 0);
      this.poly(m, profile.map((p) => at(i, p)), i ? [u[0], 0, u[1]] : [-u[0], 0, -u[1]]);
    }
  }

  /** A wall face from its left end to its right end, as seen from outside. */
  wall(left: P, right: P): Elevation { return new Elevation(this, left, right); }
  /** One of four faces of a square tower: 0 south, 1 east, 2 north, 3 west. */
  side(a: number, b: number, dist: number, half: number, face: number): Elevation {
    const r = [[1, 0], [0, -1], [-1, 0], [0, 1]][face], o = [[0, 1], [1, 0], [0, -1], [-1, 0]][face];
    const c: P = [a + o[0] * dist, b + o[1] * dist];
    return this.wall([c[0] - r[0] * half, c[1] - r[1] * half], [c[0] + r[0] * half, c[1] + r[1] * half]);
  }

  // Collision ---------------------------------------------------------------------------------------------

  touchPoly(surface: Surface, pts: V[], toward?: V) {
    if (this.far) return;
    let b = this.touch.get(surface);
    if (!b) this.touch.set(surface, (b = new MeshBuilder()));
    const first = b.positions.length / 3, w = pts.map((p) => this.world(p));
    for (const p of w) b.vertex(...p, 0, 1, 0, 0, 0);
    const [p, q, r] = pts, n: V = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])];
    const flip = toward && n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0;
    for (let i = 2; i < pts.length; i++) b.indices.push(first, first + (flip ? i : i - 1), first + (flip ? i - 1 : i));
  }
  /** Solid upright block. The outline must be convex, or `top` left to a separate roof. */
  block(outline: P[], y0: number, y1: number | ((p: P) => number), surface: Surface = 'concrete', top = true) {
    const out = turn(outline), h = typeof y1 === 'number' ? () => y1 : y1;
    out.forEach((p, i) => { const q = out[(i + 1) % out.length]; this.touchPoly(surface, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], h(q), q[1]], [p[0], h(p), p[1]]]); });
    if (top) this.touchPoly(surface, out.map((p): V => [p[0], h(p), p[1]]), [0, 1, 0]);
  }
  ledge(name: string, a: V, b: V) { this.rail_(name, 'ledge', a, b); }
  private rail_(name: string, kind: 'rail' | 'ledge', a: V, b: V) {
    if (!this.far) this.rails.push({ name, kind, unseen: true, a: new Vector3(...this.world(a)), b: new Vector3(...this.world(b)) });
  }

  /** Low wall with a coping, solid, with both top edges marked as ledges. Follows a straight line from p to q. */
  parapet(m: Mat, cap: Mat, p: P, q: P, thick: number, y0: number, y1: number, name = 'Ledge') {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n: P = [(-(q[1] - p[1]) / l) * thick / 2, ((q[0] - p[0]) / l) * thick / 2];
    const ring = (k: number): P[] => [[p[0] + n[0] * k, p[1] + n[1] * k], [q[0] + n[0] * k, q[1] + n[1] * k], [q[0] - n[0] * k, q[1] - n[1] * k], [p[0] - n[0] * k, p[1] - n[1] * k]];
    this.prism(m, ring(1), y0, y1 - 0.12, { top: false });
    this.prism(cap, ring(1 + 0.1 / thick), y1 - 0.12, y1, { bottom: true });
    const e = ring(1 + 0.1 / thick);
    this.block(e, y0, y1);
    if (l > 1) { this.ledge(name, [...insert(e[0], y1)], [...insert(e[1], y1)]); if (thick > 0.25) this.ledge(name, insert(e[3], y1), insert(e[2], y1)); }
  }

  /** Metal handrail through the given points, standing on posts down to `foot`. */
  handrail(m: Mat, pts: V[], foot: (p: V) => number, posts = 1.6, name = 'Handrail') {
    if (this.far) return;
    const r = 0.025;
    const tube = (p: V, q: V) => {
      const d = new Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(), s = new Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize(), t = new Vector3().crossVectors(s, d);
      const at = (o: V, i: number): V => { const c = Math.cos((i * Math.PI) / 3) * r, w = Math.sin((i * Math.PI) / 3) * r; return [o[0] + s.x * c + t.x * w, o[1] + s.y * c + t.y * w, o[2] + s.z * c + t.z * w]; };
      for (let i = 0; i < 6; i++) { const c = Math.cos(((i + 0.5) * Math.PI) / 3), w = Math.sin(((i + 0.5) * Math.PI) / 3); this.poly(m, [at(p, i), at(p, i + 1), at(q, i + 1), at(q, i)], [s.x * c + t.x * w, s.y * c + t.y * w, s.z * c + t.z * w]); }
    };
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], l = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.round(l / posts));
      tube(p, q);
      this.rail_(name, 'rail', p, q);
      for (let j = i === 1 ? 0 : 1; j <= n; j++) { const e = p.map((v, k) => v + ((q[k] - v) * j) / n) as V; tube([e[0], foot(e), e[2]], e); }
    }
  }

  /**
   * Straight flight going down from a landing. `at` is the middle of the landing's front edge and `out` the
   * unit direction down the steps. Returns the plan distance the flight covers.
   */
  steps(m: Mat, at: P, out: P, width: number, top: number, count: number, rise: number, tread: number, below = 0.5): number {
    const side: P = [-out[1], out[0]], w = width / 2;
    const p = (d: number, s: number, y: number): V => [at[0] + out[0] * d + side[0] * s, y, at[1] + out[1] * d + side[1] * s];
    for (let i = 0; i < count; i++) {
      const y = top - rise * (i + 1), d0 = i * tread, d1 = d0 + tread;
      if (this.far && i) continue;
      const faces: [V[], V][] = [
        [[p(d0, -w, y), p(d0, w, y), p(d0, w, y + rise), p(d0, -w, y + rise)], [out[0], 0, out[1]]],
        ...(i < count - 1 ? [[[p(d0, -w, y), p(d1, -w, y), p(d1, w, y), p(d0, w, y)], [0, 1, 0]],
          [[p(d0, w, top - rise * count - below), p(d1, w, top - rise * count - below), p(d1, w, y), p(d0, w, y)], [side[0], 0, side[1]]],
          [[p(d0, -w, top - rise * count - below), p(d1, -w, top - rise * count - below), p(d1, -w, y), p(d0, -w, y)], [-side[0], 0, -side[1]]]] as [V[], V][] : []),
      ];
      for (const [f, n] of faces) { this.poly(m, f, n); this.touchPoly('stairs', f, n); }
    }
    return tread * (count - 1);
  }

  finish(): LandmarkResult {
    const collision: TriMesh[] = [...this.touch].map(([surface, b]) => ({ positions: new Float32Array(b.positions), indices: new Uint32Array(b.indices), surface }));
    return { meshes: this.meshes, collision, rails: this.rails };
  }
}

/** Adds more geometry of one material to a result. */
export function addTo(r: LandmarkResult, kind: WorldKind, b: MeshBuilder) {
  let to = r.meshes.get(kind);
  if (!to) r.meshes.set(kind, (to = new MeshBuilder()));
  const first = to.positions.length / 3;
  for (const q of ['positions', 'normals', 'uvs', 'colors'] as const) for (const v of b[q]) to[q].push(v);
  for (const i of b.indices) to.indices.push(first + i);
}
/** Joins parts of a building that were drawn in different directions. */
export function join(first: LandmarkResult, ...more: LandmarkResult[]): LandmarkResult {
  for (const r of more) { for (const [kind, b] of r.meshes) addTo(first, kind, b); first.collision.push(...r.collision); first.rails.push(...r.rails); }
  return first;
}

const insert = (p: P, y: number): V => [p[0], y, p[1]];
export const rect = (a0: number, b0: number, a1: number, b1: number): P[] => [[a0, b0], [a0, b1], [a1, b1], [a1, b0]];
/** Orders an outline so each edge runs left to right as seen from outside. */
export function turn(p: P[]): P[] {
  const s = p.reduce((v, a, i) => { const b = p[(i + 1) % p.length]; return v + a[0] * b[1] - b[0] * a[1]; }, 0);
  return s < 0 ? p : [...p].reverse();
}

// Shapes on a wall: s runs left to right, y up. All loops are counter-clockwise ----------------------------

export const quad = (s0: number, y0: number, s1: number, y1: number): P[] => [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
export type Head = 'flat' | 'round' | 'segment' | 'pointed' | 'tudor';
/** Curve of an arch from its right springing over to its left one. */
export function archCurve(c: number, w: number, spring: number, rise: number, head: Head, n = 6): P[] {
  const h = w / 2, out: P[] = [];
  if (head === 'flat') return [[c + h, spring], [c - h, spring]];
  if (head === 'pointed' || head === 'tudor') {
    const R = (h * h + rise * rise) / (2 * h), end = Math.atan2(rise, R - h);
    for (let i = 0; i <= n; i++) { const t = (end * i) / n; out.push([c + h - R + R * Math.cos(t), spring + R * Math.sin(t)]); }
    if (R < h) out.splice(0, out.length, ...ellipse(c, h, spring, rise, n));
    return [...out, ...out.slice(0, -1).reverse().map(([s, y]): P => [2 * c - s, y])];
  }
  if (head === 'round') return ellipse(c, h, spring, rise, n * 2);
  const R = (h * h + rise * rise) / (2 * rise), a = Math.asin(h / R);
  for (let i = 0; i <= n; i++) { const t = a - (2 * a * i) / n; out.push([c + R * Math.sin(t), spring + rise - R + R * Math.cos(t)]); }
  return out;
}
const ellipse = (c: number, h: number, y: number, rise: number, n: number) => Array.from({ length: n + 1 }, (_, i): P => [c + h * Math.cos((Math.PI * i) / n), y + rise * Math.sin((Math.PI * i) / n)]);
export const arched = (c: number, w: number, y0: number, spring: number, rise: number, head: Head, n = 6): P[] => [[c - w / 2, y0], [c + w / 2, y0], ...archCurve(c, w, spring, rise, head, n)];
/** The band between two arches standing on the same line. */
export const between = (outer: P[], inner: P[]): P[] => [...outer.slice(1), outer[0], inner[0], ...inner.slice(1).reverse()];
/** Height of an arch above a point, or null outside it. */
export function archTop(curve: P[], s: number): number | null {
  for (let i = 1; i < curve.length; i++) {
    const [p, q] = [curve[i - 1], curve[i]];
    if ((p[0] - s) * (q[0] - s) <= 0 && Math.abs(p[0] - q[0]) > 1e-9) return p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0]);
  }
  return null;
}

export interface SashOptions {
  frame: Mat;
  /** Panes across and up, for the whole window. */
  panes?: P;
  /** Depth of the brick or stone reveal. */
  deep?: number;
  sill?: Mat;
  /** Flat stone or brick arch over the opening; `key` adds a keystone. */
  lintel?: { mat: Mat; high: number; splay?: number; key?: boolean; proud?: number };
  head?: Head;
  rise?: number;
  /** Flat frame round the outside. */
  casing?: { mat: Mat; wide: number };
  reveal: Mat;
  /** Double-hung: a heavier rail at mid height. */
  meet?: boolean;
  shutters?: Mat;
}

/** One wall face. Openings are collected first, then `sheet` lays the wall around them. */
export class Elevation {
  readonly length: number;
  readonly holes: P[][] = [];
  readonly dir: P;
  readonly out: P;
  constructor(readonly kit: Kit, readonly left: P, readonly right: P) {
    this.length = Math.hypot(right[0] - left[0], right[1] - left[1]);
    this.dir = [(right[0] - left[0]) / this.length, (right[1] - left[1]) / this.length];
    this.out = [-this.dir[1], this.dir[0]];
  }
  at(s: number, y: number, d = 0): V { return [this.left[0] + this.dir[0] * s + this.out[0] * d, y, this.left[1] + this.dir[1] * s + this.out[1] * d]; }
  plan(s: number, d: number): P { const p = this.at(s, 0, d); return [p[0], p[2]]; }
  /** Turns (along, up, out) into a building direction. */
  way(s: number, y: number, d: number): V { return [this.dir[0] * s + this.out[0] * d, y, this.dir[1] * s + this.out[1] * d]; }

  sheet(m: Mat, outline: P[], d = 0, holes: P[][] = this.holes) {
    this.kit.poly(m, outline.map((p) => this.at(p[0], p[1], d)), this.way(0, 0, 1), this.kit.far ? [] : holes.map((h) => h.map((p) => this.at(p[0], p[1], d))));
    if (holes === this.holes) this.holes.length = 0;
  }
  /** Sides of a loop between two depths: facing into it, or outwards with `outer`. */
  band(m: Mat, loop: P[], d0: number, d1: number, outer = false, closed = true, to: P[] = loop) {
    if (this.kit.far) return;
    for (let i = 0; i < loop.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % loop.length, p = loop[i], q = loop[j], k = outer ? 1 : -1;
      this.kit.poly(m, [this.at(...p, d0), this.at(...q, d0), this.at(...to[j], d1), this.at(...to[i], d1)], this.way(k * (q[1] - p[1]), -k * (q[0] - p[0]), to === loop ? 0 : 1e-3));
    }
  }
  /** Solid shape standing out from d0 to d1, with openings through its face. */
  relief(m: Mat, loop: P[], d0: number, d1: number, holes: P[][] = []) {
    if (this.kit.far && Math.abs(d1 - d0) < 0.3) return;
    this.sheet(m, loop, d1, [...holes]);
    this.band(m, loop, d0, d1, true);
    for (const h of holes) this.band(m, h, d1, d0);
    if (this.kit.far) this.rim(m, loop, d0, d1);
  }
  private rim(m: Mat, loop: P[], d0: number, d1: number) {
    loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; this.kit.poly(m, [this.at(...p, d0), this.at(...q, d0), this.at(...q, d1), this.at(...p, d1)], this.way(q[1] - p[1], -(q[0] - p[0]), 0)); });
  }
  bar(m: Mat, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) { this.relief(m, quad(s0, y0, s1, y1), d0, d1); }
  /** Flat strip along a line, for tracery and mouldings. */
  strip(m: Mat, path: P[], width: number, d0: number, d1: number, sides = true) {
    if (this.kit.far || path.length < 2) return;
    const h = width / 2, n = path.length;
    const nor = path.map((_, i): P => {
      const a = path[Math.max(0, i - 1)], b = path[i], c = path[Math.min(n - 1, i + 1)];
      const u = i ? unit(a, b) : unit(b, c), v = i < n - 1 ? unit(b, c) : u, k = 1 / Math.max(0.35, 1 + u[0] * v[0] + u[1] * v[1]);
      return [-(u[1] + v[1]) * k, (u[0] + v[0]) * k];
    });
    const L = path.map((p, i): P => [p[0] + nor[i][0] * h, p[1] + nor[i][1] * h]), R = path.map((p, i): P => [p[0] - nor[i][0] * h, p[1] - nor[i][1] * h]);
    for (let i = 1; i < n; i++) {
      this.kit.poly(m, [this.at(...R[i - 1], d1), this.at(...R[i], d1), this.at(...L[i], d1), this.at(...L[i - 1], d1)], this.way(0, 0, 1));
      if (sides) for (const [e, k] of [[L, 1], [R, -1]] as const) this.kit.poly(m, [this.at(...e[i - 1], d0), this.at(...e[i], d0), this.at(...e[i], d1), this.at(...e[i - 1], d1)], this.way(nor[i][0] * k, nor[i][1] * k, 0));
    }
  }
  /** Horizontal moulding: profile of [out, height] from the bottom up. */
  mould(m: Mat, s0: number, s1: number, profile: P[]) { this.kit.sweep(m, [this.plan(s0, 0), this.plan(s1, 0)], false, profile); }

  /** Rectangular or arched window with glazing bars. */
  sash(c: number, y: number, w: number, h: number, o: SashOptions) {
    const k = this.kit, head = o.head ?? 'flat', rise = head === 'flat' ? 0 : o.rise ?? w / 2, n = 4;
    const loop = head === 'flat' ? quad(c - w / 2, y, c + w / 2, y + h) : arched(c, w, y, y + h, rise, head, n);
    if (k.far) { this.sheet(GLASS, head === 'flat' ? loop : quad(c - w / 2, y, c + w / 2, y + h + rise * 0.7), 0.03, []); return; }
    const deep = o.deep ?? 0.14, f = 0.07;
    this.holes.push(loop);
    this.band(o.reveal, loop, 0, -deep);
    const casts = k.casts;
    k.casts = false;
    const iw = w - 2 * f, inner = head === 'flat' ? quad(c - iw / 2, y + f, c + iw / 2, y + h - f) : arched(c, iw, y + f, y + h, rise - f, head, n);
    this.sheet(o.frame, loop, -deep, [inner]);
    this.band(o.frame, inner, -deep, -deep - 0.05);
    this.sheet(GLASS, inner, -deep - 0.05, []);
    const [px, py] = o.panes ?? [2, 2], g = -deep - 0.02, top = y + h + (head === 'flat' ? -f : 0), curve = head === 'flat' ? null : archCurve(c, iw, y + h, rise - f, head, n);
    for (let i = 1; i < px; i++) { const s = c - iw / 2 + (iw * i) / px; this.sheet(o.frame, quad(s - 0.013, y + f, s + 0.013, curve ? archTop(curve, s) ?? top : top), g, []); }
    for (let i = 1; i < py; i++) { const v = y + f + ((top - y - f) * i) / py, b = o.meet !== false && i * 2 === py ? 0.03 : 0.013; this.sheet(o.frame, quad(c - iw / 2, v - b, c + iw / 2, v + b), g + (b > 0.02 ? 0.015 : 0.001), []); }
    if (curve) this.sheet(o.frame, quad(c - iw / 2, y + h - 0.02, c + iw / 2, y + h + 0.02), g + 0.002, []);
    k.casts = casts;
    if (o.sill) this.sill(o.sill, c, y, w);
    if (o.lintel) {
      const { mat: m, high, splay = 0, key, proud = 0.025 } = o.lintel, t = y + h, a = w / 2;
      if (head === 'flat') this.relief(m, [[c - a, t], [c + a, t], [c + a + splay, t + high], [c - a - splay, t + high]], 0, proud);
      else {
        const lo = archCurve(c, w, t, rise, head, n), hi = archCurve(c, w + high * 2, t, rise + high, head, n);
        this.relief(m, [...hi, ...[...lo].reverse()], 0, proud);
      }
      if (key) this.relief(m, [[c - 0.09, t + rise], [c + 0.09, t + rise], [c + 0.15, t + rise + high + 0.06], [c - 0.15, t + rise + high + 0.06]], 0, proud + 0.05);
    }
    if (o.casing) {
      const b = o.casing.wide, big = head === 'flat' ? quad(c - w / 2 - b, y - b * 0.4, c + w / 2 + b, y + h + b) : arched(c, w + 2 * b, y, y + h, rise + b, head, n);
      this.relief(o.casing.mat, big, 0, 0.04, [loop]);
    }
    if (o.shutters) for (const s of [-1, 1]) this.bar(o.shutters, c + s * (w / 2 + 0.05 + w / 4) - w / 4, c + s * (w / 2 + 0.05 + w / 4) + w / 4, y, y + h, 0, 0.05);
  }
  sill(m: Mat, c: number, y: number, w: number, over = 0.1) { this.mould(m, c - w / 2 - over, c + w / 2 + over, [[0, y - 0.16], [0.07, y - 0.16], [0.07, y - 0.04], [0, y]]); }

  /**
   * Gothic window: splayed stone surround, mullions, cusped-looking heads and upper lights.
   * `spring` is where the arch starts, `rise` its height.
   */
  gothic(c: number, y: number, w: number, spring: number, rise: number, o: { stone: Mat; frame?: Mat; lights: number; splay?: number; deep?: number; hood?: boolean; louvre?: Mat; circle?: boolean; transom?: number; bar?: number; band?: number; }) {
    const k = this.kit, n = w > 2.5 ? 7 : 4, deep = o.deep ?? 0.35, sp = o.splay ?? 0.18;
    const back = o.louvre ?? GLASS, fr = o.frame ?? o.stone;
    if (k.far) { this.sheet(back, arched(c, w, y, spring, rise, 'pointed', 2), 0.03, []); return; }
    const outer = arched(c, w + 2 * sp, y - sp, spring, rise + sp * 1.2, 'pointed', n), inner = arched(c, w, y, spring, rise, 'pointed', n);
    this.holes.push(outer);
    // Dressed stone round the opening, then a slope in to the glass.
    const band = o.band ?? 0.16;
    this.relief(o.stone, between(arched(c, w + 2 * sp + 2 * band, y - sp, spring, rise + sp * 1.2 + band * 1.2, 'pointed', n), outer), 0, 0.03);
    this.band(o.stone, outer, 0, -deep, false, true, inner);
    this.sheet(back, inner, -deep - 0.02, []);
    const bar = o.bar ?? 0.09, d0 = -deep - 0.02, d1 = -deep + 0.09, curve = archCurve(c, w, spring, rise, 'pointed', n), lw = w / o.lights, top = (s: number) => archTop(curve, s) ?? spring;
    for (let i = 1; i < o.lights; i++) { const s = c - w / 2 + lw * i; this.strip(fr, [[s, y], [s, o.circle && o.lights === 2 ? spring : top(s)]], bar, d0, d1); }
    for (let i = 0; i < o.lights; i++) {
      const s = c - w / 2 + lw * (i + 0.5), h = lw * 0.75, mid = Math.abs(i + 0.5 - o.lights / 2) / o.lights;
      const from = o.circle ? spring : Math.min(spring + rise * (0.32 - mid * 0.5), top(s - Math.sign(s - c || 1) * -lw / 2 * 0.98) - 0.02, top(s) - h - 0.1);
      for (const e of o.transom ? [from, o.transom] : [from]) {
        const a = archCurve(s, lw, e, h, 'pointed', 4);
        this.strip(fr, a.filter((p) => p[1] <= (archTop(curve, p[0]) ?? (p[1] <= spring + 0.01 ? 1e9 : -1e9)) + 0.01), bar * 0.8, d0, d1 - 0.02);
        if (!(o.circle && e === from)) this.strip(fr, [[s, e + h], [s, e === from ? top(s) : e + h + 0.01]], bar * 0.6, d0, d1 - 0.03);
      }
      if (o.transom) this.strip(fr, [[s - lw / 2, o.transom + h + 0.06], [s + lw / 2, o.transom + h + 0.06]], bar * 0.9, d0, d1 - 0.01);
    }
    if (o.circle) {
      const r = Math.min(lw * 0.42, rise * 0.24), v = spring + rise - r * 1.75;
      this.strip(fr, Array.from({ length: 13 }, (_, i): P => [c + r * Math.cos((i * Math.PI) / 6), v + r * Math.sin((i * Math.PI) / 6)]), bar * 0.8, d0, d1 - 0.02);
      for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2 + Math.PI / 4; this.strip(fr, [[c + r * Math.cos(t), v + r * Math.sin(t)], [c + r * 0.45 * Math.cos(t), v + r * 0.45 * Math.sin(t)]], bar * 0.8, d0, d1 - 0.03); }
    }
    if (o.louvre) for (let v = y + 0.25; v < spring + rise - 0.3; v += 0.32) { const hw = v < spring ? w / 2 : Math.max(0, w / 2 * (1 - ((v - spring) / rise) ** 1.6)); if (hw > 0.1) k.poly(fr, [this.at(c - hw, v, d0 + 0.03), this.at(c + hw, v, d0 + 0.03), this.at(c + hw, v + 0.2, d0 - 0.0), this.at(c - hw, v + 0.2, d0)], this.way(0, 0.4, 1)); }
    if (o.hood !== false) {
      const p = 0.12, hi = archCurve(c, w + 2 * (sp + band + p), spring, rise + (sp + band + p) * 1.2, 'pointed', n), lo = archCurve(c, w + 2 * (sp + band), spring, rise + (sp + band) * 1.2, 'pointed', n);
      this.relief(o.stone, [...hi, ...[...lo].reverse()], 0, 0.12);
      for (const e of [-1, 1]) this.bar(o.stone, c + e * (w / 2 + sp + band + 0.06) - 0.12, c + e * (w / 2 + sp + band + 0.06) + 0.12, spring - 0.18, spring, 0, 0.15);
    }
    this.mould(o.stone, c - w / 2 - sp - band, c + w / 2 + sp + band, [[0, y - sp - 0.2], [0.1, y - sp - 0.14], [0.1, y - sp - 0.06], [0, y - sp + 0.02]]);
  }

  /** Alternating corner stones up an edge at s, reaching inward by `long` or `short`. `inward` is +1 or -1. */
  quoins(m: Mat, s: number, inward: 1 | -1, y0: number, y1: number, long: number, short: number, high = 0.42, d = 0, proud = 0.025) {
    if (this.kit.far) return;
    const casts = this.kit.casts;
    this.kit.casts = false;
    const n = Math.max(1, Math.round((y1 - y0) / high)), h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) { const w = i % 2 ? short : long; this.sheet(m, quad(Math.min(s, s + inward * w), y0 + i * h, Math.max(s, s + inward * w), y0 + (i + 1) * h), d + proud, []); }
    this.kit.casts = casts;
  }

  /**
   * Stepped buttress centred on s. Each stage is [top of its upright face, how far it stands out]; the slope
   * above it falls back to the next stage over `slope` metres.
   */
  buttress(m: Mat, cap: Mat, s: number, w: number, y0: number, stages: P[], o: { quoin?: number; slope?: number; high?: number } = {}) {
    const k = this.kit, a = s - w / 2, b = s + w / 2, slope = o.slope ?? 1.3;
    if (k.far && stages.length > 2) stages = stages.filter((_, i) => i % 2 === (stages.length + 1) % 2);
    let y = y0;
    stages.forEach(([top, d], i) => {
      const next = i + 1 < stages.length ? stages[i + 1][1] : 0, up = top + (d - next) * slope;
      this.sheet(m, quad(a, y, b, top), d, []);
      for (const [e, dir] of [[a, -1], [b, 1]] as const) {
        k.poly(m, [this.at(e, y, 0), this.at(e, y, d), this.at(e, top, d), this.at(e, up, next), this.at(e, up, 0)], this.way(dir, 0, 0));
      }
      k.poly(cap, [this.at(a - 0.04, top - 0.03, d + 0.06), this.at(b + 0.04, top - 0.03, d + 0.06), this.at(b + 0.04, up, next), this.at(a - 0.04, up, next)], this.way(0, 1, 0.5));
      if (!k.far) {
        this.sheet(cap, quad(a - 0.04, top - 0.16, b + 0.04, top - 0.03), d + 0.06, []);
        for (const e of [-1, 1]) this.kit.poly(cap, [this.at(s + e * (w / 2 + 0.04), top - 0.16, 0), this.at(s + e * (w / 2 + 0.04), top - 0.16, d + 0.06), this.at(s + e * (w / 2 + 0.04), top - 0.03, d + 0.06), this.at(s + e * (w / 2 + 0.04), up, next), this.at(s + e * (w / 2 + 0.04), up - 0.12, next)], this.way(e, 0, 0));
        const q = o.quoin ?? 0;
        if (q) {
          const hi = o.high ?? 0.42;
          this.quoins(cap, a, 1, y, top - 0.16, q, q * 0.5, hi, d);
          this.quoins(cap, b, -1, y, top - 0.16, q, q * 0.5, hi, d);
          const deep = d - 0.02, c0 = k.casts;
          k.casts = false;
          const n = Math.max(1, Math.round((top - 0.16 - y) / hi)), h = (top - 0.16 - y) / n;
          for (let j = 0; j < n; j++) { const l = Math.min(deep, j % 2 ? q * 0.5 : q); for (const e of [-1, 1]) k.poly(cap, [this.at(s + e * (w / 2 + 0.025), y + j * h, d + 0.025), this.at(s + e * (w / 2 + 0.025), y + (j + 1) * h, d + 0.025), this.at(s + e * (w / 2 + 0.025), y + (j + 1) * h, d - l), this.at(s + e * (w / 2 + 0.025), y + j * h, d - l)], this.way(e, 0, 0)); }
          k.casts = c0;
        }
      }
      y = top;
    });
    k.block([this.plan(a, -0.1), this.plan(b, -0.1), this.plan(b, stages[0][1]), this.plan(a, stages[0][1])], y0, stages[0][0]);
  }
  /** Battlements: a solid base with raised blocks, both capped. */
  battlement(m: Mat, cap: Mat, s0: number, s1: number, y0: number, base: number, top: number, count: number, thick = 0.35, gap = 0.45) {
    const k = this.kit, w = (s1 - s0) / (count + (count - 1) * gap);
    const piece = (a: number, b: number, lo: number, hi: number) => {
      k.prism(m, [this.plan(a, 0), this.plan(b, 0), this.plan(b, -thick), this.plan(a, -thick)], lo, hi - 0.1, { top: false });
      if (k.far) return k.poly(cap, [this.at(a, hi - 0.1, 0), this.at(b, hi - 0.1, 0), this.at(b, hi - 0.1, -thick), this.at(a, hi - 0.1, -thick)], [0, 1, 0]);
      const e = 0.05, q = (s: number, d: number, y: number) => this.at(s, y, d);
      k.prism(cap, [this.plan(a - e, e), this.plan(b + e, e), this.plan(b + e, -thick - e), this.plan(a - e, -thick - e)], hi - 0.1, hi - 0.04, { top: false, bottom: true });
      const r = hi + 0.06, m2 = -thick / 2;
      k.poly(cap, [q(a - e, e, hi - 0.04), q(b + e, e, hi - 0.04), q(b + e, m2, r), q(a - e, m2, r)], this.way(0, 1, 1));
      k.poly(cap, [q(a - e, -thick - e, hi - 0.04), q(b + e, -thick - e, hi - 0.04), q(b + e, m2, r), q(a - e, m2, r)], this.way(0, 1, -1));
      for (const [s, d] of [[a - e, -1], [b + e, 1]] as const) k.poly(cap, [q(s, e, hi - 0.04), q(s, m2, r), q(s, -thick - e, hi - 0.04)], this.way(d, 0, 0));
    };
    piece(s0, s1, y0, base);
    if (!k.far) for (let i = 0; i < count; i++) { const a = s0 + i * w * (1 + gap); piece(a, a + w, base - 0.02, top); }
    else piece(s0, s1, base, (base + top) / 2);
  }
}
const unit = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

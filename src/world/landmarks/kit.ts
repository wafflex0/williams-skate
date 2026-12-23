import { Color, ShapeUtils, Vector2, Vector3 } from 'three';
import type { TriMesh } from '../../level';
import type { Rail } from '../../park';
import type { Surface } from '../../tuning';
import type { RoofPart } from '../data';
import { MeshBuilder } from '../geometry';
import type { WorldKind } from '../materials';
import type { LandmarkResult } from './types';

export type P2 = [number, number];
export type V3 = [number, number, number];
/** Material and paint. Kinds that are not painted ignore the colour up close and use it from afar. */
export type Paint = readonly [WorldKind, string];
export type Height = number | ((x: number, z: number) => number);

const linear = new Map<string, V3>();
const rgb = (hex: string): V3 => {
  let c = linear.get(hex);
  if (!c) { const k = new Color(hex); linear.set(hex, (c = [k.r, k.g, k.b])); }
  return c;
};
const PLAIN: ReadonlySet<WorldKind> = new Set<WorldKind>(['glass', 'concrete', 'brickPaving', 'asphalt', 'grass', 'gravel', 'water', 'curb', 'leaf', 'needle', 'bark']);

export const area = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
/** Outline order used here: walking along it, the outside is on the left as seen on a map (positive area, z down). */
export const wound = (p: P2[]) => (area(p) < 0 ? [...p].reverse() : p);
/** Moves every edge outward, or inward if d is negative, with mitred corners. */
export function offset(poly: P2[], d: number | ((edge: number) => number)): P2[] {
  const p = wound(poly), n = p.length, by = typeof d === 'number' ? () => d : d;
  const normal = (a: P2, b: P2): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  return p.map((b, i) => {
    const e0 = (i + n - 1) % n, m = normal(p[e0], b), k = normal(b, p[(i + 1) % n]), d0 = by(e0), d1 = by(i);
    const det = m[0] * k[1] - m[1] * k[0];
    if (Math.abs(det) < 0.05) return [b[0] + m[0] * d0, b[1] + m[1] * d0];
    return [b[0] + (d0 * k[1] - d1 * m[1]) / det, b[1] + (m[0] * d1 - k[0] * d0) / det];
  });
}
export const roofOf = (part: RoofPart) => (x: number, z: number) => Math.min(...part.h.map((h) => h[2] + h[0] * (x - part.o[0]) + h[1] * (z - part.o[1])));

/** A drawing board standing in the world: s runs to the right, y up, d towards the viewer. */
export class Frame {
  constructor(readonly ox: number, readonly oz: number, readonly ux: number, readonly uz: number, readonly len = 0) {}
  /** The wall from left to right as seen from outside. */
  static wall(left: P2, right: P2): Frame {
    const l = Math.hypot(right[0] - left[0], right[1] - left[1]);
    return new Frame(left[0], left[1], (right[0] - left[0]) / l, (right[1] - left[1]) / l, l);
  }
  /** Wall `i` of an outline. */
  static edge(poly: P2[], i: number): Frame { const p = wound(poly); return Frame.wall(p[(i + 1) % p.length], p[i]); }
  at(s: number, y: number, d: number): V3 { return [this.ox + this.ux * s - this.uz * d, y, this.oz + this.uz * s + this.ux * d]; }
  flat(s: number, d: number): P2 { return [this.ox + this.ux * s - this.uz * d, this.oz + this.uz * s + this.ux * d]; }
  /** Where a map point lies on this board: [s, d]. */
  local(p: P2): P2 { const x = p[0] - this.ox, z = p[1] - this.oz; return [x * this.ux + z * this.uz, -x * this.uz + z * this.ux]; }
  move(s: number, d: number, len = this.len): Frame { const [x, z] = this.flat(s, d); return new Frame(x, z, this.ux, this.uz, len); }
  /** Turned to face the left (-1) or right (1) side, or the back (2). */
  turn(q: 1 | -1 | 2): Frame {
    const [x, z] = q === 1 ? [this.uz, -this.ux] : q === -1 ? [-this.uz, this.ux] : [-this.ux, -this.uz];
    return new Frame(this.ox, this.oz, x, z, this.len);
  }
}

export interface BlockOptions {
  /** Faces to leave out: l, r, t, u (underside), f, b. */
  skip?: string;
  /** Throws a shadow. */
  cast?: boolean;
  /** Can be hit, and how it rolls. */
  hit?: Surface;
}
export interface Opening {
  s0: number; s1: number; y0: number; y1: number;
  /** How far the glass sits behind the wall face. */
  deep?: number;
  cols?: number; rows?: number;
  /** Heights of cross bars, instead of even rows. */
  bars?: number[];
  /** Left open: no glass. */
  empty?: boolean;
  sill?: boolean;
}

export class Model {
  readonly meshes = new Map<WorldKind, MeshBuilder>();
  private readonly caster = new MeshBuilder();
  private readonly one: MeshBuilder | null;
  readonly rails: Rail[] = [];
  private readonly hits = new Map<Surface, MeshBuilder>();
  /** In far mode everything is painted into one mesh. */
  constructor(far = false) { this.one = far ? new MeshBuilder() : null; }

  private into([kind, hex]: Paint): MeshBuilder {
    let b: MeshBuilder | null | undefined = this.one;
    if (!b) { b = this.meshes.get(kind); if (!b) this.meshes.set(kind, (b = new MeshBuilder())); }
    if (this.one || !PLAIN.has(kind)) b.tint = rgb(hex);
    return b;
  }
  private hitMesh(s: Surface) { let b = this.hits.get(s); if (!b) this.hits.set(s, (b = new MeshBuilder())); return b; }

  /** Flat convex polygon, anticlockwise from outside. Texture runs level and up the slope, in metres. */
  private static put(b: MeshBuilder, p: V3[], normals?: V3[]) {
    let n: V3 = [0, 0, 0];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 1) % p.length];
      n[0] += (a[1] - c[1]) * (a[2] + c[2]); n[1] += (a[2] - c[2]) * (a[0] + c[0]); n[2] += (a[0] - c[0]) * (a[1] + c[1]);
    }
    const l = Math.hypot(...n);
    if (l < 1e-7) return;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const h = Math.hypot(n[0], n[2]);
    const t: V3 = h > 0.02 ? [n[2] / h, 0, -n[0] / h] : [1, 0, 0];
    const u: V3 = h > 0.02 ? [n[1] * t[2], n[2] * t[0] - n[0] * t[2], -n[1] * t[0]] : [0, 0, 1];
    const first = b.positions.length / 3;
    p.forEach((q, i) => b.vertex(...q, ...(normals ? normals[i] : n), q[0] * t[0] + q[2] * t[2], q[0] * u[0] + q[1] * u[1] + q[2] * u[2]));
    for (let i = 2; i < p.length; i++) b.indices.push(first, first + i - 1, first + i);
  }
  face(paint: Paint, p: V3[], normals?: V3[]) { Model.put(this.into(paint), p, normals); }
  /** Seen from both sides. */
  sheet(paint: Paint, p: V3[]) { this.face(paint, p); this.face(paint, [...p].reverse()); }
  /** Face that only throws a shadow. */
  shade(p: V3[]) { if (!this.one) Model.put(this.caster, p); }
  hit(surface: Surface, p: V3[]) { if (!this.one) Model.put(this.hitMesh(surface), p); }

  block(f: Frame, paint: Paint | null, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, o: BlockOptions = {}) {
    // From afar, thin bars are left out.
    if (this.one && [s1 - s0, y1 - y0, d1 - d0].sort((a, b) => a - b)[1] < 0.35) return;
    const q = (s: number, y: number, d: number) => f.at(s, y, d);
    const faces: [string, V3[]][] = [
      ['f', [q(s0, y0, d1), q(s1, y0, d1), q(s1, y1, d1), q(s0, y1, d1)]],
      ['b', [q(s1, y0, d0), q(s0, y0, d0), q(s0, y1, d0), q(s1, y1, d0)]],
      ['l', [q(s0, y0, d0), q(s0, y0, d1), q(s0, y1, d1), q(s0, y1, d0)]],
      ['r', [q(s1, y0, d1), q(s1, y0, d0), q(s1, y1, d0), q(s1, y1, d1)]],
      ['t', [q(s0, y1, d1), q(s1, y1, d1), q(s1, y1, d0), q(s0, y1, d0)]],
      ['u', [q(s0, y0, d0), q(s1, y0, d0), q(s1, y0, d1), q(s0, y0, d1)]],
    ];
    for (const [k, p] of faces) {
      if (paint && !o.skip?.includes(k)) this.face(paint, p);
      if (o.cast) this.shade(p);
      if (o.hit) this.hit(o.hit, p);
    }
  }

  /** Outline pulled up between two heights. `walls` picks the visible sides; shadow and collision use all of them. */
  prism(wall: Paint | null, top: Paint | null, poly: P2[], lo: Height, hi: Height, o: BlockOptions & { walls?: (edge: number) => boolean } = {}) {
    const p = wound(poly), n = p.length;
    const y = (h: Height, q: P2) => (typeof h === 'number' ? h : h(...q));
    for (let i = 0; i < n; i++) {
      const a = p[(i + 1) % n], b = p[i];
      const q: V3[] = [[a[0], y(lo, a), a[1]], [b[0], y(lo, b), b[1]], [b[0], y(hi, b), b[1]], [a[0], y(hi, a), a[1]]];
      if (wall && (!o.walls || o.walls(i))) this.face(wall, q);
      if (o.cast) this.shade(q);
      if (o.hit) this.hit(o.hit, q);
    }
    this.cap(top, p, hi, true, o);
    if (o.cast || (wall && !o.skip?.includes('u'))) this.cap(o.skip?.includes('u') ? null : wall, p, lo, false, { cast: o.cast });
  }
  /** Level or sloping lid over an outline. */
  cap(paint: Paint | null, poly: P2[], h: Height, up: boolean, o: BlockOptions = {}, holes: P2[][] = []) {
    const y = (q: P2) => (typeof h === 'number' ? h : h(...q));
    const rings = [poly, ...holes], all = rings.flat();
    for (const t of ShapeUtils.triangulateShape(poly.map((q) => new Vector2(...q)), holes.map((r) => r.map((q) => new Vector2(...q))))) {
      const [a, b, c] = t.map((i) => all[i]);
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) < 0;
      const v = (turn === up ? [a, b, c] : [a, c, b]).map((q): V3 => [q[0], y(q), q[1]]);
      if (paint) this.face(paint, v);
      if (o.cast) this.shade(v);
      if (o.hit) this.hit(o.hit, v);
    }
  }
  /** Paving laid over the ground, following its slope in one-metre pieces, with a kerb round the edge. */
  paved(paint: Paint, poly: P2[], f: Frame, h: Plane, surface: Surface = 'concrete') {
    const local = poly.map((p) => f.local(p)), lo = (k: 0 | 1) => Math.min(...local.map((p) => p[k])), hi = (k: 0 | 1) => Math.max(...local.map((p) => p[k])), size = this.one ? 6 : 1;
    for (let s = Math.floor(lo(0)); s < hi(0); s += size) for (let d = Math.floor(lo(1)); d < hi(1); d += size) {
      let c = wound(poly);
      for (const side of [(p: P2) => s - f.local(p)[0], (p: P2) => f.local(p)[0] - s - size, (p: P2) => d - f.local(p)[1], (p: P2) => f.local(p)[1] - d - size]) c = clip(c, side);
      if (c.length > 2 && Math.abs(area(c)) > 1e-3) this.cap(paint, c, h, true, { hit: surface });
    }
    const p = wound(poly);
    p.forEach((_, i) => {
      const e = Frame.edge(p, i), n = Math.max(1, Math.ceil(e.len));
      for (let k = 0; k < n; k++) {
        const a = e.flat((e.len * k) / n, 0), b = e.flat((e.len * (k + 1)) / n, 0), q: V3[] = [[a[0], h(...a) - 0.7, a[1]], [b[0], h(...b) - 0.7, b[1]], [b[0], h(...b), b[1]], [a[0], h(...a), a[1]]];
        this.face(paint, q); this.hit(surface, q);
      }
    });
  }
  /** What stops the skater and throws the shadow, without being drawn. */
  mass(poly: P2[], lo: number, hi: Height, hit: Surface | null = 'concrete') { this.prism(null, null, poly, lo, hi, { cast: true, hit: hit ?? undefined }); }

  /** Wall with real holes: reveals, panes set back, frames and glazing bars. `round` gives normals for walls that are part of a curve; `cuts` are places where a sloping top changes direction. */
  wall(f: Frame, paint: Paint, s0: number, s1: number, y0: number, y1: number | ((s: number) => number), openings: Opening[] = [], o: { d?: number; frame?: Paint; glass?: Paint; bar?: number; reveal?: Paint; sill?: Paint; round?: (p: V3) => V3; cuts?: number[] } = {}) {
    const d = o.d ?? 0, top = typeof y1 === 'number' ? () => y1 : y1, frame = o.frame ?? ['trim', '#4b4f52'];
    const put = (p: V3[]) => this.face(paint, p, o.round && p.map(o.round));
    const cuts = [...new Set([s0, s1, ...(o.cuts ?? []), ...openings.flatMap((q) => [q.s0, q.s1])])].filter((s) => s >= s0 - 1e-6 && s <= s1 + 1e-6).sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i];
      if (b - a < 1e-4) continue;
      let y = y0;
      for (const q of openings.filter((k) => k.s0 < b - 1e-5 && k.s1 > a + 1e-5).sort((m, n) => m.y0 - n.y0)) {
        if (q.y0 > y + 1e-4) put([f.at(a, y, d), f.at(b, y, d), f.at(b, q.y0, d), f.at(a, q.y0, d)]);
        y = Math.max(y, q.y1);
      }
      if (Math.max(top(a), top(b)) > y + 1e-4) put([f.at(a, y, d), f.at(b, y, d), f.at(b, Math.max(y, top(b)), d), f.at(a, Math.max(y, top(a)), d)]);
    }
    for (const q of openings) {
      const deep = q.deep ?? 0.22, e = d - deep, side = o.reveal ?? paint;
      const reveals: V3[][] = [
        [f.at(q.s0, q.y0, d), f.at(q.s1, q.y0, d), f.at(q.s1, q.y0, e), f.at(q.s0, q.y0, e)],
        [f.at(q.s0, q.y1, e), f.at(q.s1, q.y1, e), f.at(q.s1, q.y1, d), f.at(q.s0, q.y1, d)],
        [f.at(q.s0, q.y0, e), f.at(q.s0, q.y1, e), f.at(q.s0, q.y1, d), f.at(q.s0, q.y0, d)],
        [f.at(q.s1, q.y0, d), f.at(q.s1, q.y1, d), f.at(q.s1, q.y1, e), f.at(q.s1, q.y0, e)],
      ];
      for (const r of reveals) { this.face(side, r); this.shade(r); }
      if (q.sill) this.block(f, o.sill ?? ['cutStone', '#c9c5b6'], q.s0 - 0.08, q.s1 + 0.08, q.y0 - 0.14, q.y0 + 0.02, d - 0.05, d + 0.06, { skip: 'bu' });
      if (!q.empty) this.glazing(f, q.s0, q.s1, q.y0, q.y1, e, { cols: q.cols ?? 1, bars: q.bars, rows: q.rows, frame, glass: o.glass, bar: o.bar ?? 0.06 });
    }
  }

  /** Glass in a grid of bars. `bars` are the heights of the cross bars; `solid` bands are closed panels. */
  glazing(f: Frame, s0: number, s1: number, y0: number, y1: number, d: number, o: {
    cols?: number; module?: number; rows?: number; bars?: number[]; frame?: Paint; glass?: Paint; bar?: number; out?: number;
    solid?: [number, number, Paint][]; ends?: boolean;
  } = {}) {
    const frame: Paint = o.frame ?? ['trim', '#4b4f52'], w = (o.bar ?? 0.06) / 2, out = o.out ?? 0.07;
    const cols = o.cols ?? Math.max(1, Math.round((s1 - s0) / (o.module ?? 1.5)));
    const bars = o.bars ?? Array.from({ length: Math.max(0, (o.rows ?? 1) - 1) }, (_, i) => y0 + ((y1 - y0) * (i + 1)) / o.rows!);
    let y = y0;
    const pane = (a: number, b: number) => { if (b - a > 1e-3) this.face(o.glass ?? ['glass', '#2c3a44'], [f.at(s0, a, d), f.at(s1, a, d), f.at(s1, b, d), f.at(s0, b, d)]); };
    for (const [a, b, p] of [...(o.solid ?? [])].sort((m, n) => m[0] - n[0])) {
      pane(y, a);
      this.face(p, [f.at(s0, a, d + 0.02), f.at(s1, a, d + 0.02), f.at(s1, b, d + 0.02), f.at(s0, b, d + 0.02)]);
      y = b;
    }
    pane(y, y1);
    for (let i = 0; i <= cols; i++) {
      const s = s0 + ((s1 - s0) * i) / cols, a = i === 0 ? s0 : s - w, b = i === cols ? s1 : s + w;
      this.block(f, frame, a - (i === cols ? 2 * w : 0), b + (i === 0 ? 2 * w : 0), y0, y1, d, d + out, { skip: 'btu' + (i === 0 && !o.ends ? 'l' : '') + (i === cols && !o.ends ? 'r' : '') });
    }
    for (const [a, b] of [[y0, y0 + 2 * w], [y1 - 2 * w, y1], ...bars.map((v) => [v - w, v + w])]) this.block(f, frame, s0, s1, a, b, d, d + out * 0.85, { skip: 'blr' });
  }

  /** Stone facing in courses, with a real groove at every joint. */
  coursed(f: Frame, [kind, hex]: Paint, s0: number, s1: number, y0: number, y1: number, d: number, course = 0.45) {
    if (this.one) { this.face([kind, hex], [f.at(s0, y0, d), f.at(s1, y0, d), f.at(s1, y1, d), f.at(s0, y1, d)]); return; }
    const gap = 0.018, back = d - 0.02;
    this.face([kind, '#7d7a72'], [f.at(s0, y0, back), f.at(s1, y0, back), f.at(s1, y1, back), f.at(s0, y1, back)]);
    for (let y = y1; y > y0 + 0.02; y -= course) {
      const a = Math.max(y0, y - course + gap);
      this.face([kind, hex], [f.at(s0, a, d), f.at(s1, a, d), f.at(s1, y, d), f.at(s0, y, d)]);
      if (a > y0) this.face([kind, hex], [f.at(s0, a, back), f.at(s1, a, back), f.at(s1, a, d), f.at(s0, a, d)]);
    }
  }
  /** Straight stroke of a raised letter, `w` wide. */
  stroke(f: Frame, paint: Paint, a: P2, b: P2, w: number, d: number, thick = 0.03) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * (w / 2), ny = ((b[0] - a[0]) / l) * (w / 2);
    const c: P2[] = [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]];
    this.face(paint, c.map(([s, y]) => f.at(s, y, d + thick)));
    c.forEach((p, i) => { const q = c[(i + 1) % 4]; this.face(paint, [f.at(p[0], p[1], d), f.at(q[0], q[1], d), f.at(q[0], q[1], d + thick), f.at(p[0], p[1], d + thick)]); });
  }

  /** Two glazed door leaves with a rail and pulls. */
  doors(f: Frame, s: number, y: number, d: number, leaves: number, frame: Paint, w = 0.95, h = 2.2) {
    const left = s - (leaves * w) / 2;
    for (let i = 0; i < leaves; i++) {
      const a = left + i * w;
      this.face(['glass', '#26323b'], [f.at(a, y, d + 0.01), f.at(a + w, y, d + 0.01), f.at(a + w, y + h, d + 0.01), f.at(a, y + h, d + 0.01)]);
      for (const [p, q, r, t] of [[a, a + 0.1, y, y + h], [a + w - 0.1, a + w, y, y + h], [a, a + w, y, y + 0.22], [a, a + w, y + h - 0.1, y + h]]) this.block(f, frame, p, q, r, t, d, d + 0.09, { skip: 'b' });
      const pull = i % 2 ? a + 0.14 : a + w - 0.17;
      this.block(f, ['trim', '#b9bcbe'], pull, pull + 0.03, y + 0.85, y + 1.35, d + 0.13, d + 0.16);
    }
  }

  /** Round bar between two points. */
  tube(paint: Paint, a: V3, b: V3, r: number, sides = 6, o: BlockOptions = {}) {
    const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize(), w = new Vector3().crossVectors(dir, u);
    const ring = Array.from({ length: sides }, (_, i) => { const t = (i / sides) * Math.PI * 2; return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t)); });
    const p = (c: V3, k: Vector3): V3 => [c[0] + k.x * r, c[1] + k.y * r, c[2] + k.z * r];
    for (let i = 0; i < sides; i++) {
      const m = ring[i], n = ring[(i + 1) % sides], q = [p(a, m), p(a, n), p(b, n), p(b, m)];
      this.face(paint, q, [m, n, n, m].map((k): V3 => [k.x, k.y, k.z]));
      if (o.cast) this.shade(q);
      if (o.hit) this.hit(o.hit, q);
    }
    if (o.cast) { this.shade(ring.map((k) => p(b, k))); this.shade(ring.map((k) => p(a, k)).reverse()); }
  }

  /**
   * Handrail through the given top points, on posts that reach down by `drop`.
   * The top bar can be ground; the posts and lower bars are only for show.
   */
  handrail(points: V3[], o: { drop?: number; paint?: Paint; mid?: number[]; every?: number; name?: string; grind?: boolean } = {}) {
    const paint = o.paint ?? ['trim', '#5a5d60'], drop = o.drop ?? 0.9;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const under = (p: V3, k: number): V3 => [p[0], p[1] - k, p[2]];
      this.tube(paint, under(a, 0.022), under(b, 0.022), 0.022, 6, { cast: true });
      for (const m of o.mid ?? []) this.tube(paint, under(a, m), under(b, m), 0.012, 4);
      const n = Math.max(1, Math.round(len / (o.every ?? 1.8)));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const t = k / n, p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        this.tube(paint, under(p, drop), under(p, 0.03), 0.018, 5, { cast: true });
      }
      if (o.grind !== false && len > 0.8 && !this.one) this.rails.push({ name: o.name ?? 'Handrail', kind: 'rail', unseen: true, a: new Vector3(...a), b: new Vector3(...b) });
    }
  }
  ledge(a: V3, b: V3, name = 'Ledge') { if (!this.one) this.rails.push({ name, kind: 'ledge', unseen: true, a: new Vector3(...a), b: new Vector3(...b) }); }

  /** Low wall, planter edge or bench: solid, with its long top edges grindable. */
  curbWall(f: Frame, paint: Paint, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, name = 'Ledge', edges = 'fb', surface: Surface = 'concrete') {
    this.block(f, paint, s0, s1, y0, y1, d0, d1, { skip: 'u', cast: true, hit: surface });
    const along = s1 - s0 >= d1 - d0;
    if (edges.includes('f')) along ? this.ledge(f.at(s0, y1, d1), f.at(s1, y1, d1), name) : this.ledge(f.at(s1, y1, d0), f.at(s1, y1, d1), name);
    if (edges.includes('b')) along ? this.ledge(f.at(s0, y1, d0), f.at(s1, y1, d0), name) : this.ledge(f.at(s0, y1, d0), f.at(s0, y1, d1), name);
  }

  /** Steps going down towards the viewer from a floor whose edge is at d. */
  steps(f: Frame, paint: Paint, s0: number, s1: number, top: number, low: number, d: number, tread = 0.33, rise = 0.155) {
    const n = Math.max(1, Math.round((top - low) / rise)), r = (top - low) / n;
    for (let i = 1; i < n; i++) this.block(f, paint, s0, s1, low - 0.5, top - i * r, d + (i - 1) * tread, d + i * tread, { skip: 'bu', cast: true, hit: 'stairs' });
    return { n, run: (n - 1) * tread, rise: r };
  }
  /** Sloping walk towards the viewer, from height `top` at d0 to `low` at d1. */
  ramp(f: Frame, paint: Paint, s0: number, s1: number, top: number, low: number, d0: number, d1: number) {
    const base = Math.min(top, low) - 0.5;
    const q: V3[][] = [
      [f.at(s0, low, d1), f.at(s1, low, d1), f.at(s1, top, d0), f.at(s0, top, d0)],
      [f.at(s0, base, d0), f.at(s0, base, d1), f.at(s0, low, d1), f.at(s0, top, d0)],
      [f.at(s1, base, d1), f.at(s1, base, d0), f.at(s1, top, d0), f.at(s1, low, d1)],
      [f.at(s0, base, d1), f.at(s1, base, d1), f.at(s1, low, d1), f.at(s0, low, d1)],
    ];
    for (const p of q) { this.face(paint, p); this.shade(p); this.hit('concrete', p); }
  }

  /** Low wall around the edge of a flat roof. */
  parapet(wall: Paint, coping: Paint, poly: P2[], y: Height, h: number, thick = 0.3, edges: (i: number) => boolean = () => true) {
    const p = wound(poly), inner = offset(p, -thick), n = p.length, at = (q: P2) => (typeof y === 'number' ? y : y(...q));
    for (let i = 0; i < n; i++) {
      if (!edges(i)) continue;
      const j = (i + 1) % n, [a, b, c, e] = [p[i], p[j], inner[j], inner[i]];
      this.face(coping, [[b[0], at(b) + h, b[1]], [a[0], at(a) + h, a[1]], [e[0], at(e) + h, e[1]], [c[0], at(c) + h, c[1]]]);
      this.face(wall, [[e[0], at(e) - 0.05, e[1]], [c[0], at(c) - 0.05, c[1]], [c[0], at(c) + h, c[1]], [e[0], at(e) + h, e[1]]]);
    }
  }

  result(): LandmarkResult {
    if (this.one) return { meshes: new Map([['farBuilding', this.one]]), collision: [], rails: [] };
    const collision: TriMesh[] = [...this.hits].map(([surface, b]) => ({ positions: new Float32Array(b.positions), indices: new Uint32Array(b.indices), surface }));
    return { meshes: new Map([...this.meshes, ['caster', this.caster]]), collision, rails: this.rails };
  }
}

/** Points on an arc, from angle a0 to a1 in radians, measured from +x towards +z. */
export const arc = (x: number, z: number, r: number, a0: number, a1: number, n: number): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [x + Math.cos(t) * r, z + Math.sin(t) * r]; });

const same = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
/** The number of the outline edge that joins two corners, in the order `offset` and `Frame.edge` use. */
export function edgeIndex(poly: P2[], a: P2, b: P2): number {
  const p = wound(poly);
  return p.findIndex((q, i) => { const r = p[(i + 1) % p.length]; return (same(q, a) && same(r, b)) || (same(q, b) && same(r, a)); });
}
/** An outline pulled in below its roof edge along the named edges: [corner, corner, distance]. */
export function pulledIn(poly: P2[], edges: [P2, P2, number][]): { body: P2[]; wall(a: P2, b: P2): Frame } {
  const by = new Map(edges.map(([a, b, d]) => [edgeIndex(poly, a, b), d]));
  const body = offset(poly, (i) => -(by.get(i) ?? 0));
  return { body, wall: (a, b) => Frame.edge(body, edgeIndex(poly, a, b)) };
}
export function append(to: MeshBuilder, from: MeshBuilder) {
  const first = to.positions.length / 3;
  for (const k of ['positions', 'normals', 'uvs', 'colors'] as const) for (const v of from[k]) to[k].push(v);
  for (const i of from.indices) to.indices.push(first + i);
}

/** Whether a wall faces open air: nothing of the building stands just in front of it. */
export function outside(polys: P2[][], f: Frame, c: P2 = f.flat(f.len / 2, 0)): boolean {
  const x = c[0] - f.uz * 0.4, z = c[1] + f.ux * 0.4;
  return !polys.some((p) => { let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit; });
}

/** Evenly spaced windows in rows, left out where the ground or another opening is in the way. Rows are [sill, head]. */
export function windows(f: Frame, rows: [number, number][], step: number, wide: number, o: { from?: number; to?: number; floor?: (s: number) => number; clear?: Opening[]; cols?: number; bar?: number; deep?: number; sill?: boolean } = {}): Opening[] {
  const a = o.from ?? 0, b = o.to ?? f.len, n = Math.floor((b - a - 0.6 - wide) / step) + 1, out: Opening[] = [];
  for (let i = 0; i < n; i++) for (const [y0, y1] of rows) {
    const s = (a + b) / 2 + (i - (n - 1) / 2) * step, w: Opening = { s0: s - wide / 2, s1: s + wide / 2, y0, y1, cols: o.cols ?? 1, bars: o.bar ? [y1 - o.bar] : undefined, deep: o.deep ?? 0.25, sill: o.sill };
    if (o.floor && y0 < o.floor(s) + 0.25) continue;
    if (o.clear?.some((k) => k.s0 < w.s1 + 0.25 && k.s1 > w.s0 - 0.25 && k.y0 < y1 && k.y1 > y0)) continue;
    out.push(w);
  }
  return out;
}
/** Flat stand-ins for windows, for the distant version. */
export function painted(m: Model, f: Frame, list: Opening[], paint: Paint = ['glass', '#33404a'], d = 0.03) {
  for (const k of list) m.face(paint, [f.at(k.s0, k.y0, d), f.at(k.s1, k.y0, d), f.at(k.s1, k.y1, d), f.at(k.s0, k.y1, d)]);
}
/** Runs `each` along every wall of an outline that faces open air. */
export function openEdges(poly: P2[], all: P2[][], each: (f: Frame, i: number) => void) {
  const p = wound(poly);
  p.forEach((_, i) => { const f = Frame.edge(p, i); if (f.len > 0.05 && outside(all, f)) each(f, i); });
}
/** A free-standing wall along a line of points: drawn, solid and shadow-casting, with an even top. */
export function lineWall(m: Model, paint: Paint, pts: P2[], low: number, top: number, thick: number, ledge?: string) {
  for (let i = 1; i < pts.length; i++) {
    const f = Frame.wall(pts[i - 1], pts[i]), t = thick / 2;
    m.block(f, paint, i > 1 ? -t : 0, f.len + (i < pts.length - 1 ? t : 0), low, top, -t, t, { skip: 'u', cast: true, hit: 'concrete' });
    if (ledge) for (const d of [t, -t]) m.ledge(f.at(0, top, d), f.at(f.len, top, d), ledge);
  }
}

/** Keeps the side of the outline where f <= 0; f is linear. */
export function clip(poly: P2[], f: (p: P2) => number): P2[] {
  const out: P2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa <= 0) out.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}
export type Plane = (x: number, z: number) => number;
export const planeOf = (part: RoofPart, i: number): Plane => (x, z) => part.h[i][2] + part.h[i][0] * (x - part.o[0]) + part.h[i][1] * (z - part.o[1]);
/** A pitched roof plate: the lowest of its planes, with standing seams on top, a lined underside and a slim edge. */
export function pitched(m: Model, poly: P2[], planes: Plane[], o: { top: Paint; under: Paint; edge: Paint; thick: number; seams?: Paint; every?: number }) {
  const whole = wound(poly), h: Plane = (x, z) => Math.min(...planes.map((p) => p(x, z)));
  const inner = (x: number, z: number) => { let hit = false; for (let i = 0, j = whole.length - 1; i < whole.length; j = i++) if (whole[i][1] > z !== whole[j][1] > z && x < ((whole[j][0] - whole[i][0]) * (z - whole[i][1])) / (whole[j][1] - whole[i][1]) + whole[i][0]) hit = !hit; return hit; };
  planes.forEach((p, i) => {
    const area2 = planes.reduce((q, k, j) => (j === i ? q : clip(q, (v) => p(...v) - k(...v) + (j < i ? 1e-7 : 0))), whole);
    if (area2.length < 3) return;
    m.cap(o.top, area2, p, true, { cast: true });
    m.cap(o.under, area2, (x, z) => p(x, z) - o.thick, false, { cast: true });
    const g: P2 = [p(1, 0) - p(0, 0), p(0, 1) - p(0, 0)], l = Math.hypot(...g);
    if (!o.seams || l < 0.02) return;
    const e: P2 = [-g[1] / l, g[0] / l], along = area2.map((v) => v[0] * e[0] + v[1] * e[1]);
    for (let k = Math.min(...along) + 0.4; k < Math.max(...along) - 0.05; k += o.every ?? 0.9) {
      const cut: P2[] = [];
      area2.forEach((a, j) => { const b = area2[(j + 1) % area2.length], fa = along[j] - k, fb = along[(j + 1) % area2.length] - k; if (fa * fb < 0) { const t = fa / (fa - fb); cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
      if (cut.length < 2) continue;
      const [a, b] = p(...cut[0]) < p(...cut[1]) ? cut : [cut[1], cut[0]], w = 0.025, q = (v: P2, s: number): V3 => [v[0] + e[0] * w * s, p(...v) + 0.025, v[1] + e[1] * w * s];
      const quad = [q(a, 1), q(a, -1), q(b, -1), q(b, 1)], up = (quad[1][0] - quad[0][0]) * (quad[2][2] - quad[0][2]) - (quad[2][0] - quad[0][0]) * (quad[1][2] - quad[0][2]) < 0;
      m.face(o.seams, up ? quad : quad.reverse());
    }
  });
  planes.forEach((p, i) => {
    const part = wound(planes.reduce((q, k, j) => (j === i ? q : clip(q, (v) => p(...v) - k(...v) + (j < i ? 1e-7 : 0))), whole));
    if (part.length < 3) return;
    part.forEach((_, j) => {
      const f = Frame.edge(part, j), c = f.flat(f.len / 2, 0.05);
      if (f.len < 0.02 || inner(...c)) return;
      const a = f.flat(0, 0), b = f.flat(f.len, 0), q: V3[] = [f.at(0, h(...a) - o.thick, 0), f.at(f.len, h(...b) - o.thick, 0), f.at(f.len, h(...b) + 0.03, 0), f.at(0, h(...a) + 0.03, 0)];
      m.face(o.edge, q); m.shade(q);
    });
  });
}

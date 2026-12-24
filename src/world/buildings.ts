import { Color, ShapeUtils, Vector2 } from 'three';
import type { BuildingData, Look, RoofPart } from './data';
import { MeshBuilder } from './geometry';
import type { CampusGround } from './ground';
import type { WorldKind } from './materials';

type P = [number, number];
type Plane = [number, number, number];
const EAVE = 0.4;
const FASCIA = 0.22;
const PARAPET = 0.4;
const FLAT = 0.08;

/**
 * Builders by material, plus one plain shell for collision and shadows. In far mode every material goes
 * into one painted mesh and trim is thrown away, so a distant tile's buildings are a single draw.
 */
export class BuildingMeshes {
  readonly parts = new Map<WorldKind, MeshBuilder>();
  readonly shell = new MeshBuilder();
  /** Eaves, porch roofs, awnings: they throw shadows but nobody touches them. */
  readonly shade = new MeshBuilder();
  readonly one = new MeshBuilder();
  constructor(readonly far = false) {}
  get(kind: WorldKind): MeshBuilder {
    let b = this.parts.get(kind);
    if (!b) this.parts.set(kind, (b = this.far && kind !== 'trim' ? new MeshBuilder(this.one) : new MeshBuilder()));
    if (this.far && (kind === 'glass' || kind === 'sash')) b.tint = [0.03, 0.055, 0.08];
    return b;
  }
}

const at = (part: RoofPart, h: Plane, x: number, z: number) => h[2] + h[0] * (x - part.o[0]) + h[1] * (z - part.o[1]);
export const roofAt = (part: RoofPart, x: number, z: number) => Math.min(...part.h.map((h) => at(part, h, x, z)));

export function inside(poly: P[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

const area = (p: P[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/** Moves every edge outward (or inward if negative), with mitred corners. `p` must have positive area. */
function offset(p: P[], d: number | number[]): P[] {
  const n = p.length, by = (i: number) => (typeof d === 'number' ? d : d[i]);
  const normal = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  return p.map((b, i) => {
    const j = (i + n - 1) % n, m = normal(p[j], b), k = normal(b, p[(i + 1) % n]), dj = by(j), di = by(i), x = m[0] * k[1] - m[1] * k[0];
    if (Math.abs(x) < 0.3) { const s = Math.min(dj, di); return [b[0] + ((m[0] + k[0]) / 2) * s, b[1] + ((m[1] + k[1]) / 2) * s]; }
    return [b[0] + (dj * k[1] - di * m[1]) / x, b[1] + (di * m[0] - dj * k[0]) / x];
  });
}

/** Keeps the side of the polygon where f <= 0; f is linear. */
function clip(poly: P[], f: (p: P) => number): P[] {
  const out: P[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa <= 0) out.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}

/** Where along a-b (0..1) the lowest plane changes. */
function breaks(part: RoofPart, a: P, b: P): number[] {
  const t = [0, 1];
  for (let i = 0; i < part.h.length; i++) for (let j = 0; j < i; j++) {
    const d0 = at(part, part.h[i], ...a) - at(part, part.h[j], ...a), d1 = at(part, part.h[i], ...b) - at(part, part.h[j], ...b);
    if (d0 * d1 < 0) t.push(d0 / (d0 - d1));
  }
  return t.sort((x, y) => x - y).filter((v, i, l) => !i || v - l[i - 1] > 1e-4);
}

function face(b: MeshBuilder, poly: P[], y: (p: P) => number, n: [number, number, number], uv: (p: P) => P) {
  if (poly.length < 3) return;
  const pts = poly.map((p) => new Vector2(...p));
  const first = b.positions.length / 3;
  for (const p of poly) b.vertex(p[0], y(p), p[1], ...n, ...uv(p));
  for (const [i, j, k] of ShapeUtils.triangulateShape(pts, [])) {
    // Seen from above, x right and z down, a clockwise turn faces up.
    const c = (pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[k].x - pts[i].x) * (pts[j].y - pts[i].y);
    if (c > 0 === n[1] < 0) b.indices.push(first + i, first + j, first + k);
    else b.indices.push(first + i, first + k, first + j);
  }
}

/** Upright quad from a to b; seen from outside, a is on the right for positive-area outlines. */
function upright(b: MeshBuilder, a: P, c: P, ya0: number, ya1: number, yc0: number, yc1: number, u0: number, v0: number, flip = false) {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
  if (l < 1e-4) return;
  const s = flip ? -1 : 1, nx = (s * (c[1] - a[1])) / l, nz = (-s * (c[0] - a[0])) / l;
  const i = b.vertex(a[0], ya0, a[1], nx, 0, nz, u0, ya0 - v0);
  b.vertex(c[0], yc0, c[1], nx, 0, nz, u0 + l, yc0 - v0);
  b.vertex(c[0], yc1, c[1], nx, 0, nz, u0 + l, yc1 - v0);
  b.vertex(a[0], ya1, a[1], nx, 0, nz, u0, ya1 - v0);
  if (flip) b.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  else b.indices.push(i, i + 2, i + 1, i, i + 3, i + 2);
}

type Style = NonNullable<Look['style']>;
/** One straight stretch of outside wall at one spot: where it is, how high it goes, and what hides its foot. */
interface Piece { s0: number; s1: number; part: RoofPart; t0: number; t1: number; low0: number; low1: number; open: boolean }
/** All pieces of wall that lie in one plane, so that windows line up however the roof was cut into parts. */
interface Facade { a: P; u: P; o: P; len: number; pieces: Piece[]; doors: { s: number; half: number; y: number }[] }
/** Sizes in metres. `pitch` is the usual distance between window centres. */
interface Rhythm { pitch: number; edge: number; w: number; h: number; sill: number; storey: number; plinth: number; panes: number; frame: number }
const rhythms: Record<Style, Rhythm> = {
  house: { pitch: 2.5, edge: 0.55, w: 0.92, h: 1.5, sill: 0.72, storey: 2.85, plinth: 0.5, panes: 0, frame: 0.12 },
  dorm: { pitch: 2.9, edge: 0.8, w: 1.12, h: 1.75, sill: 0.8, storey: 3.2, plinth: 0.75, panes: 1, frame: 0.07 },
  greylock: { pitch: 2.75, edge: 1.5, w: 2.2, h: 1.75, sill: 0.75, storey: 2.95, plinth: 0.3, panes: 3, frame: 0.05 },
  modern: { pitch: 3.3, edge: 0.8, w: 1.9, h: 1.95, sill: 0.7, storey: 3.5, plinth: 0.3, panes: 3, frame: 0.07 },
  shop: { pitch: 2.6, edge: 0.9, w: 1.05, h: 1.75, sill: 0.8, storey: 3.5, plinth: 0.3, panes: 0, frame: 0.07 },
  stone: { pitch: 3.6, edge: 1.0, w: 1.7, h: 1.6, sill: 0.8, storey: 3.3, plinth: 0.5, panes: 2, frame: 0.16 },
  drum: { pitch: 2, edge: 0, w: 1, h: 1, sill: 0, storey: 4, plinth: 0.2, panes: 3, frame: 0.05 },
  plain: { pitch: 4.2, edge: 1.2, w: 1.2, h: 0.9, sill: 1.1, storey: 3.6, plinth: 0.2, panes: 3, frame: 0.06 },
};
/** Sash windows are told how many panes they have by a shift of the texture coordinate; see sashWindow(). */
const PANES = 100;
const shutters = ['#23302a', '#20262c', '#3a2320', '#1f2d3d', '#2d3328'];
const doors = ['#3a4a3c', '#5a2b25', '#2f3a4a', '#7a2a22', '#e6e2d8'];
const awnings = ['#2f4a3a', '#6b2b2b', '#2c3a52', '#8a7a5c', '#4a4a4c'];
const signs = ['#23302a', '#1f2733', '#3c2a20', '#54201d', '#2b2b2d'];

/** What kind of building it is: from the evidence file, otherwise from its walls and size. */
export function styleOf(d: BuildingData): Style {
  if (d.look?.style) return d.look.style;
  const words = d.look?.features.join(', ') ?? '';
  if (d.area <= 45 || d.mainHeight < 3.1) return 'plain';
  if (d.wall === 'stoneWall') return 'stone';
  if (d.wall === 'concrete' || d.wall === 'glass' || /glass|bands|solar/.test(words)) return 'modern';
  if (d.wall === 'clapboard') return d.area > 700 && !d.look ? 'plain' : 'house';
  return 'dorm';
}

/** Adds one building: walls to below ground, eaves or parapets, roof faces, windows, doors and porches. */
export function addBuilding(out: BuildingMeshes, d: BuildingData, ground: CampusGround) {
  const parts = d.parts.map((q) => (area(q.p) < 0 ? { ...q, p: [...q.p].reverse() } : q));
  const base = d.base - 0.6, near = !out.far;
  const c = palette(d), look = d.look, words = look?.features.join(', ') ?? '';
  const paint = (kind: WorldKind, hex: string) => { const b = out.get(kind); b.tint = linear(hex); return b; };
  // Pale concrete is a painted material of its own: plain `concrete` belongs to the ground.
  const trim = paint('trim', c.trim), glass = out.get('glass'), sash = out.get('sash');
  const style = styleOf(d), size = rhythms[style], brick = d.wall === 'brickWall', seed = Math.abs(Math.round(d.x * 3 + d.z * 5));
  const pointed = /pointed windows/.test(words);

  const eaveOf = (q: RoofPart) => Math.min(...q.p.map((p) => roofAt(q, ...p)));
  const isFlat = (q: RoofPart) => q.h.every((h) => Math.hypot(h[0], h[1]) < FLAT);
  const liftOf = (q: RoofPart) => (isFlat(q) && area(q.p) > 40 && style !== 'house' ? PARAPET : 0);
  const main = parts.reduce((m, q) => (area(q.p) * (eaveOf(q) - d.ground) > area(m.p) * (eaveOf(m) - d.ground) ? q : m));
  const eave = eaveOf(main) - d.ground;
  const porches = new Set((style === 'house' && look?.porch !== 'none') || look?.porch === 'open' ? parts.filter((q) => q !== main && porchLike(q)) : []);
  const solid = parts.filter((q) => !porches.has(q));

  // Storeys: as many as known, or as many as fit under the eaves of the main part.
  const room = Math.max(2.2, eave - size.plinth);
  let storeys = look?.storeys ? Math.max(1, Math.floor(look.storeys)) : Math.max(1, Math.round((room - 0.2) / size.storey));
  while (storeys > 1 && room / storeys < 2.45) storeys--;
  while (room / storeys > (pointed ? 7 : style === 'shop' ? 5.2 : 4.7)) storeys++;
  const floor = pointed ? 6 : Math.min(room / storeys, size.storey * 1.35);
  const h = pointed ? 2.6 : Math.min(look?.window?.[1] ?? size.h, floor - 1.05), w = pointed ? 1.1 : look?.window?.[0] ?? size.w;
  const sill = Math.min(size.sill, floor - h - 0.3);

  /** Wings may have walls of their own. */
  const wallsOf = (q: RoofPart) => { const k = look?.also?.find((a) => Math.hypot(q.o[0] - a.at[0], q.o[1] - a.at[1]) < a.r); return k ? paint(k.wall, k.wallColour) : paint(d.wall === 'concrete' || d.wall === 'glass' ? 'boardConcrete' : d.wall, c.wall); };

  const facades = outside();
  if (near && d.area > 45 && style !== 'drum') entrances();
  for (const f of facades) {
    for (const q of f.pieces) {
      const a = on(f, q.s0), b = on(f, q.s1);
      upright(wallsOf(q.part), a, b, q.low0, q.t0, q.low1, q.t1, q.s0, d.ground);
    }
    if (style === 'drum') { drum(f); continue; }
    if (/decks/.test(words)) { decks(f); continue; }
    if (d.wall !== 'glass' && d.area > 26 && !/\bstand\b/.test(words)) windows(f);
    if (near) dress(f);
  }
  for (const part of parts) {
    const p = part.p, n = p.length, flat = isFlat(part), lift = liftOf(part);
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.02) continue;
      const ts = breaks(part, a, b);
      for (let j = 1; j < ts.length; j++) {
        const k = lerp(a, b, ts[j - 1]), q = lerp(a, b, ts[j]);
        upright(out.shell, k, q, base, roofAt(part, ...k) + lift, base, roofAt(part, ...q) + lift, 0, 0);
      }
    }
    roof(part, flat, lift);
    if (porches.has(part) && near) porch(part);
    if (near && /dormers/.test(words)) dormers(part);
  }
  onRoof(out, d, c);

  /** Low, narrow and leaning on the house: a porch. */
  function porchLike(q: RoofPart): boolean {
    const top = eaveOf(q) - d.ground, known = look?.porch === 'open';
    if (known && top > 2.1 && top < 5.4 && eave > top + 0.9 && area(q.p) < 90 && q.p.every((p) => roofAt(q, ...p) < d.ground + 6.4)) return true;
    if (top > 4.4 || top < 2.1 || eave < top + 0.9 || area(q.p) > 75 || q.p.some((p) => roofAt(q, ...p) > d.ground + 5.1)) return false;
    const long = Math.max(...q.p.map((a, i) => { const b = q.p[(i + 1) % q.p.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }));
    if (area(q.p) / long > 3.7) return false;
    // Enclosed at the back, open to the street: a porch looks onto a street or path within a few strides.
    return look?.porch !== undefined || /porch/.test(words) || q.p.some((a, i) => {
      const b = q.p[(i + 1) % q.p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 2.2) return false;
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, o: P = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      if (parts.some((r) => r !== q && inside(r.p, x + o[0] * 0.4, z + o[1] * 0.4))) return false;
      for (let s = 1; s < 16; s += 1.5) { const k = ground.kindAt(x + o[0] * s, z + o[1] * s); if (k > 0 && k < 4) return true; }
      return false;
    });
  }

  /** The walls one can see, joined into planes. */
  function outside(): Facade[] {
    const list: Facade[] = [];
    for (const part of solid) {
      const n = part.p.length, lift = liftOf(part);
      for (let i = 0; i < n; i++) {
        const a = part.p[i], b = part.p[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.05) continue;
        const u: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], o: P = [u[1], -u[0]];
        // Cut the wall wherever a neighbouring part begins or ends just outside it.
        const cuts = breaks(part, a, b), a1: P = [a[0] + o[0] * 0.2, a[1] + o[1] * 0.2];
        for (const q of solid) if (q !== part) for (let k = 0; k < q.p.length; k++) {
          const e = q.p[k], g = q.p[(k + 1) % q.p.length], side = (p: P) => (p[0] - a1[0]) * o[0] + (p[1] - a1[1]) * o[1], se = side(e), sg = side(g);
          if (se > 0 === sg > 0) continue;
          const x = lerp(e, g, se / (se - sg)), t = ((x[0] - a[0]) * u[0] + (x[1] - a[1]) * u[1]) / len;
          if (t > 0.002 && t < 0.998) cuts.push(t);
        }
        cuts.sort((x, y) => x - y);
        const pieces: Piece[] = [];
        for (let j = 1; j < cuts.length; j++) {
          if ((cuts[j] - cuts[j - 1]) * len < 0.04) { cuts[j] = cuts[j - 1]; continue; }
          const p = lerp(a, b, cuts[j - 1]), q = lerp(a, b, cuts[j]), m = lerp(p, q, 0.5), y0 = roofAt(part, ...p) + lift, y1 = roofAt(part, ...q) + lift;
          const by = solid.filter((r) => r !== part && inside(r.p, m[0] + o[0] * 0.2, m[1] + o[1] * 0.2));
          const top = (x: P) => Math.max(...by.map((r) => roofAt(r, ...x) + liftOf(r)));
          if (by.length && top(m) > (y0 + y1) / 2 - 0.05) continue;
          const low = (x: P, y: number) => (by.length ? Math.min(y, top(x) - 0.12) : base);
          pieces.push({ s0: cuts[j - 1] * len, s1: cuts[j] * len, part, t0: y0, t1: y1, low0: low(p, y0), low1: low(q, y1), open: !by.length });
        }
        if (pieces.length) join(a, u, o, len, pieces);
      }
    }
    return list;
    function join(a: P, u: P, o: P, len: number, pieces: Piece[]) {
      for (const f of list) {
        if (f.u[0] * u[0] + f.u[1] * u[1] < 0.9995) continue;
        const dx = a[0] - f.a[0], dz = a[1] - f.a[1], s = dx * f.u[0] + dz * f.u[1];
        const off = dx * f.o[0] + dz * f.o[1], turn = (u[0] * f.o[0] + u[1] * f.o[1]) * len;
        if (Math.abs(off) > 0.035 || Math.abs(off + turn) > 0.035 || s > f.len + 0.1 || s + len < -0.1) continue;
        if (s < 0) { f.a = [f.a[0] + f.u[0] * s, f.a[1] + f.u[1] * s]; for (const q of f.pieces) { q.s0 -= s; q.s1 -= s; } f.len -= s; }
        const from = Math.max(0, s);
        for (const q of pieces) f.pieces.push({ ...q, s0: q.s0 + from, s1: q.s1 + from });
        f.len = Math.max(f.len, from + len);
        return;
      }
      list.push({ a, u, o, len, pieces, doors: [] });
    }
  }

  function on(f: Facade, s: number, far = 0): P { return [f.a[0] + f.u[0] * s + f.o[0] * far, f.a[1] + f.u[1] * s + f.o[1] * far]; }
  /** Highest wall at one place, and the height below which something hides it. Null where there is no wall. */
  function wallAt(f: Facade, s: number): { top: number; low: number; open: boolean } | null {
    let best: { top: number; low: number; open: boolean } | null = null;
    for (const q of f.pieces) if (s >= q.s0 - 0.01 && s <= q.s1 + 0.01) {
      const t = Math.min(1, Math.max(0, (s - q.s0) / (q.s1 - q.s0))), top = q.t0 + (q.t1 - q.t0) * t - liftOf(q.part), low = q.low0 + (q.low1 - q.low0) * t;
      if (!best || top > best.top) best = { top, low, open: q.open };
    }
    return best;
  }
  /** Is there bare wall behind a rectangle, with a hand's breadth round it? */
  function fits(f: Facade, s: number, half: number, lo: number, hi: number): boolean {
    for (const x of [s - half, s, s + half]) {
      const q = wallAt(f, x);
      if (!q || hi > q.top - 0.06 || lo < q.low + 0.1) return false;
      const e = on(f, x, 0.16), p = on(f, x, 0.35);
      if (solid.some((r) => inside(r.p, ...e) && roofAt(r, ...e) > lo - 0.1)) return false;
      for (const r of porches) if (inside(r.p, ...p)) { const y = roofAt(r, ...p); if (lo < y + 0.12 && hi > y - 0.4) return false; }
    }
    // Pieces are straight, but a peak or a step may hide between the three places looked at.
    return !f.pieces.some((q) => q.s0 > s - half && q.s0 < s + half && Math.min(q.t0, wallAt(f, q.s0)?.top ?? 0) < hi);
  }

  function box(m: MeshBuilder, f: Facade, s0: number, s1: number, y0: number, y1: number, deep: number, from = 0, faces = 'fslrtb') {
    const q = (s: number, k: number, y: number): [number, number, number] => { const p = on(f, s, k); return [p[0], y, p[1]]; };
    if (faces.includes('f')) flatFace(m, [q(s0, deep, y0), q(s1, deep, y0), q(s1, deep, y1), q(s0, deep, y1)], [f.o[0], 0, f.o[1]]);
    if (faces.includes('l')) flatFace(m, [q(s0, from, y0), q(s0, deep, y0), q(s0, deep, y1), q(s0, from, y1)], [-f.u[0], 0, -f.u[1]]);
    if (faces.includes('r')) flatFace(m, [q(s1, from, y0), q(s1, deep, y0), q(s1, deep, y1), q(s1, from, y1)], [f.u[0], 0, f.u[1]]);
    if (faces.includes('t')) flatFace(m, [q(s0, from, y1), q(s1, from, y1), q(s1, deep, y1), q(s0, deep, y1)], [0, 1, 0]);
    if (faces.includes('b')) flatFace(m, [q(s0, from, y0), q(s1, from, y0), q(s1, deep, y0), q(s0, deep, y0)], [0, -1, 0]);
  }

  function bays(f: Facade): number[] {
    const long = facades.reduce((m, g) => Math.max(m, g.len), 0);
    const n = look?.bays && f.len > long * 0.9 ? look.bays : Math.max(f.len > w + 0.9 ? 1 : 0, Math.floor((f.len - 2 * size.edge) / size.pitch + 0.3));
    const step = (f.len - 2 * size.edge) / Math.max(1, n);
    return Array.from({ length: n }, (_, i) => size.edge + step * (i + 0.5));
  }

  function windows(f: Facade) {
    const at = bays(f), foot = d.ground + size.plinth;
    if (style === 'greylock') bands(f);
    const shop = near && style === 'shop' && faces(f);
    if (shop) shopfront(f);
    for (let k = -1; k < storeys + (pointed ? 0 : 2); k++) {
      const y = foot + k * floor + sill;
      if (k >= storeys) {
        // Under a gable: one window, or a pair, below the peak.
        let peak = 0, s = 0;
        for (const q of f.pieces) for (const [t, x] of [[q.t0 - liftOf(q.part), q.s0], [q.t1 - liftOf(q.part), q.s1]]) if (t > peak) { peak = t; s = x; }
        if (s < 1 || s > f.len - 1) continue;
        const small = Math.min(h, 1.3), pair = fits(f, s, w * 1.35, y, y + small);
        for (const x of pair ? [s - w * 0.75, s + w * 0.75] : [s]) if (fits(f, x, w / 2 + 0.12, y, y + small)) pane(f, x, y, w * 0.9, small);
        continue;
      }
      if (shop && k <= 0) continue;
      at.forEach((s, i) => {
        if (style === 'greylock' && !glazed(at.length, i)) return;
        const p = on(f, s, 0.3);
        if (y < ground.heightAt(...p) + 0.35) return;
        if (f.doors.some((q) => Math.abs(q.s - s) < w / 2 + q.half + 0.3 && y < q.y + 3 && y + h > q.y - 1.2)) return;
        const free = (v: number) => fits(f, s, w / 2 + size.frame, v - 0.12, v + h + (pointed ? 1.1 : 0.1));
        if (free(y)) return pane(f, s, y, w, h, k < 2);
        // Above a porch or a lower wing the sills sit on its roof.
        if (k < 1 || pointed) return;
        const roofs = [...porches].filter((r) => inside(r.p, ...on(f, s, 0.35))).map((r) => roofAt(r, ...on(f, s, 0.35))), up = Math.max(wallAt(f, s)?.low ?? 0, ...roofs) + 0.3;
        if (up > y && up < y + 1.1 && free(up)) pane(f, s, up, w, h, k < 2);
      });
    }
  }
  /** Greylock houses: solid brick at the ends of a wall and between pairs of windows. */
  function glazed(n: number, i: number) { return n < 3 || (i > 0 || n < 5) && (i + 1) % 5 !== 0; }

  /** One window with its frame, sill and lintel. */
  function pane(f: Facade, s: number, y: number, wide: number, high: number, low = true) {
    const quad = (m: MeshBuilder, half: number, lo: number, hi: number, deep: number, shift = 0) => {
      const a = on(f, s - half, deep), b = on(f, s + half, deep);
      upright(m, a, b, lo, hi, lo, hi, shift - half, (lo + hi) / 2);
    };
    const shaped = style === 'modern' || style === 'greylock' || style === 'plain' || wide >= 2;
    quad(pointed || shaped ? glass : sash, wide / 2, y, y + high, 0.05, pointed || shaped ? 0 : (look?.panes ?? size.panes) * PANES);
    if (pointed) flatFace(glass, [[...on(f, s - wide / 2, 0.05)], [...on(f, s + wide / 2, 0.05)], [...on(f, s, 0.05)]].map(([x, z], i) => [x, y + high + (i === 2 ? 0.95 : 0), z]), [f.o[0], 0, f.o[1]]);
    if (!near) return;
    const e = size.frame, half = wide / 2;
    if (pointed) {
      flatFace(trim, [[-half - 0.1, y - 0.1], [half + 0.1, y - 0.1], [half + 0.1, y + high], [0, y + high + 1.15], [-half - 0.1, y + high]].map(([x, v]) => { const p = on(f, s + x, 0.025); return [p[0], v, p[1]]; }), [f.o[0], 0, f.o[1]]);
      return;
    }
    // A frame that stands proud, so the low sun picks out one side of it.
    box(trim, f, s - half - e, s + half + e, y - 0.02, y + high + e, 0.035, 0, low ? 'flr' : 'f');
    if (shaped) for (const x of wide > 1.5 ? [-half / 3, half / 3] : [0]) box(trim, f, s + x - 0.025, s + x + 0.025, y, y + high, 0.07, 0.05, 'f');
    const stone = brick || style === 'stone';
    box(trim, f, s - half - e - 0.05, s + half + e + 0.05, y - 0.13, y, 0.1, 0, low ? 'ft' : 'fb');
    if (stone) box(trim, f, s - half - 0.12, s + half + 0.12, y + high, y + high + 0.24, 0.05, 0, 'fb');
    else if (style === 'house') {
      box(trim, f, s - half - e - 0.03, s + half + e + 0.03, y + high + e, y + high + e + 0.07, 0.1, 0, 'fb');
      if (shuttered() && fits(f, s, half + e + 0.55, y, y + high)) {
        const m = paint('trim', shutters[seed % shutters.length]);
        for (const k of [-1, 1]) { const x = s + k * (half + e + 0.25); box(m, f, x - 0.22, x + 0.22, y, y + high, 0.05, 0, 'flr'); }
        paint('trim', c.trim);
      }
    }
  }
  function shuttered() { return look?.shutters ?? (style === 'house' && !look && seed % 5 < 2); }

  /** Foundation, corner boards, cornice and belt courses. */
  function dress(f: Facade) {
    const plinth = d.ground + size.plinth - (style === 'house' ? 0.12 : 0.05);
    if (d.area < 26) return;
    const rough = style === 'house' || style === 'dorm' || style === 'stone';
    for (const q of f.pieces) {
      if (q.open && rough) {
        const m = paint(brick ? 'trim' : 'stoneWall', brick ? c.trim : '#8f8c86');
        box(m, f, q.s0, q.s1, base, plinth, 0.05, 0, 'ft');
        paint('trim', c.trim);
        if (style === 'house') box(trim, f, q.s0, q.s1, plinth, plinth + 0.2, 0.035, 0, 'ft');
      }
      if (style === 'house' && isFlat(q.part) && Math.min(q.t0, q.t1) > q.low0 + 0.4) box(trim, f, q.s0, q.s1, q.t0 - 0.28, q.t0 + 0.03, 0.18, 0, 'fblrt');
      if (liftOf(q.part) && q.s1 - q.s0 > 0.3) {
        // Under the parapet of a flat roof: a cornice, or on modern walls a plain band.
        const y = Math.min(q.t0, q.t1), tall = style === 'greylock' ? 0.95 : style === 'shop' ? 0.45 : 0.3;
        if (y - tall > q.low0) box(trim, f, q.s0, q.s1, y - tall, y, style === 'greylock' ? 0.12 : style === 'shop' ? 0.22 : 0.14, 0, 'fblr');
      }
    }
    if (style === 'house') for (const [s, k] of [[0, 1], [f.len, -1]] as const) {
      const q = wallAt(f, s + k * 0.08), p = on(f, s - k * 0.12, -0.1);
      if (!q || solid.some((r) => inside(r.p, ...p) && roofAt(r, ...p) > q.low + 1)) continue;
      box(trim, f, Math.min(s, s + k * 0.15), Math.max(s, s + k * 0.15), Math.max(q.low, plinth), q.top - 0.05, 0.035, 0, k > 0 ? 'fr' : 'fl');
    }
  }

  /** Greylock: long concrete beams at every floor, with brick between. */
  function bands(f: Facade) {
    if (!near) return;
    for (const q of f.pieces) for (let k = 1; k < storeys; k++) {
      const y = d.ground + size.plinth + k * floor;
      if (q.s1 - q.s0 > 2.5 && y + 0.4 < Math.min(q.t0, q.t1) - 1 && y > Math.max(q.low0, q.low1) + 0.5) box(trim, f, q.s0, q.s1, y - 0.12, y + 0.24, 0.07, 0, 'ftb');
    }
  }

  /** Open parking decks: dark gaps between brick parapets. */
  function decks(f: Facade) {
    const dark = near ? paint('trim', '#23211f') : glass;
    for (const q of f.pieces) for (let y = d.ground - floor * 2 + 1.1; y < Math.min(q.t0, q.t1); y += 3.2) {
      const a = on(f, q.s0, 0.03), b = on(f, q.s1, 0.03), lo = Math.max(y, q.low0 + 0.2, q.low1 + 0.2, ground.heightAt(...on(f, (q.s0 + q.s1) / 2, 0.4)) + 0.3), hi = Math.min(y + 1.5, Math.min(q.t0, q.t1) - 1);
      if (hi > lo + 0.4 && q.s1 - q.s0 > 0.6) upright(dark, a, b, lo, hi, lo, hi, 0, 0);
    }
    paint('trim', c.trim);
  }

  /** Round dining hall: glass from floor to a dark roof edge, or fieldstone where the wall is short or tall. */
  function drum(f: Facade) {
    for (const q of f.pieces) {
      const top = Math.min(q.t0, q.t1), foot = Math.max(d.ground, ...[q.s0, q.s1].map((s) => ground.heightAt(...on(f, s, 0.3)))), l = q.s1 - q.s0;
      if (near && top > q.low0 + 0.6) box(paint('trim', c.trim), f, q.s0, q.s1, top - 0.55, top + 0.02, 0.12, 0, 'fb');
      const mid = on(f, (q.s0 + q.s1) / 2), rough = look?.also?.some((k) => Math.hypot(mid[0] - k.at[0], mid[1] - k.at[1]) < k.r);
      if (q.open && !rough && l > 0.5 && top - foot > 2.2) {
        const y0 = Math.max(foot + 0.45, top - 3.4), a = on(f, q.s0 + 0.05, 0.04), b = on(f, q.s1 - 0.05, 0.04);
        upright(glass, a, b, y0, top - 0.55, y0, top - 0.55, 0, 0);
        if (near) for (let s = q.s0 + 0.04; s < q.s1; s += Math.max(1.2, l / Math.round(Math.max(1, l / 1.6)))) box(trim, f, s - 0.04, s + 0.04, y0 - 0.1, top - 0.5, 0.1, 0, 'flr');
      }
    }
  }

  /** Does this wall look the way the front of the building does? */
  function faces(f: Facade): boolean {
    if (f.len < 3) return false;
    if (look?.front) { const a = compass[look.front]; return f.o[0] * a[0] + f.o[1] * a[1] > 0.8; }
    for (let s = 1; s < 9; s++) if (ground.kindAt(...on(f, f.len / 2, s)) === 1) return true;
    return false;
  }

  /** Doors stand where a path or street comes nearest, on the known front if there is one. Exact places are a guess. */
  function entrances() {
    if (/decks/.test(words) || style === 'plain' && d.area < 60) return;
    let best = 30, pick: [Facade, number] | null = null;
    const usable = (f: Facade, s: number) => { const p = on(f, s, 0.4), y = ground.heightAt(...p), q = wallAt(f, s); const t = threshold(y); return !!q && q.open && Math.abs(y - d.ground) < 4.6 && fits(f, s, 0.75, t, t + 2.65); };
    for (const f of facades) {
      if (f.len < 2.6 || look?.front && !faces(f)) continue;
      const spots = bays(f);
      for (const s of spots.length ? spots : [f.len / 2]) {
        if (!usable(f, s)) continue;
        let far = 24;
        for (let k = 0.6; k < 24; k += 1.2) { const g = ground.kindAt(...on(f, s, k)); if (g > 0 && g < 4) { far = k; break; } }
        const covered = [...porches].some((r) => inside(r.p, ...on(f, s, 0.8)));
        const score = far - Math.min(8, f.len * 0.3) + Math.abs(s - f.len / 2) * 0.35 - (covered ? 6 : 0);
        if (score < best) { best = score; pick = [f, s]; }
      }
    }
    if (!pick) return;
    const [f, s] = pick as [Facade, number], n = look?.doors ?? 1;
    const all = n > 1 ? Array.from({ length: n }, (_, i) => bays(f).reduce((m, b) => (Math.abs(b - f.len * (i + 0.5) / n) < Math.abs(m - f.len * (i + 0.5) / n) ? b : m), -99)).filter((x) => x > 0 && usable(f, x)) : [s];
    for (const x of all) entrance(f, x);
  }

  /** Door sill: level with the ground floor where the steps up to it stay short. */
  function threshold(y: number) { return Math.max(y + 0.04, Math.min(d.ground + size.plinth, y + 1.1)); }

  function entrance(f: Facade, s: number) {
    const p = on(f, s, 0.6), y = ground.heightAt(...p), wide = brick || style === 'modern' || style === 'stone' || style === 'greylock', half = wide ? 0.95 : 0.48;
    const covered = [...porches].some((r) => inside(r.p, ...p));
    const step = threshold(y), tall = 2.15;
    f.doors.push({ s, half, y: step });
    // Frame, leaf, and a light above the door
    box(trim, f, s - half - 0.17, s + half + 0.17, step, step + tall + 0.5, 0.06, 0, 'flr');
    const leaf = paint('trim', wide ? (style === 'dorm' ? '#e8e4d8' : '#33363a') : doors[seed % doors.length]);
    box(leaf, f, s - half, s + half, step, step + tall, 0.085, 0, 'f');
    paint('trim', c.trim);
    const pn = (a: number, b: number, lo: number, hi: number) => upright(glass, on(f, s + a, 0.1), on(f, s + b, 0.1), step + lo, step + hi, step + lo, step + hi, 0, 0);
    pn(-half, half, tall + 0.08, tall + 0.36);
    if (wide) { pn(-half + 0.12, -0.08, 0.3, tall - 0.15); pn(0.08, half - 0.12, 0.3, tall - 0.15); } else pn(-half + 0.14, half - 0.14, 1.15, tall - 0.18);
    // Steps down to the ground
    if (!covered) {
      const n = Math.min(6, Math.max(1, Math.round((step - y) / 0.17))), rise = (step - y) / n, m = paint('stoneWall', '#a3a098');
      for (let i = 0; i < n; i++) box(m, f, s - half - 0.35, s + half + 0.35, y - 0.3, step - i * rise - 0.02, (style === 'house' ? 0.75 : 1.2) + i * 0.3, 0, 'flrt');
      box(out.shell, f, s - half - 0.35, s + half + 0.35, y - 0.3, step - 0.02, style === 'house' ? 0.75 : 1.2, 0, 'flrt');
      if (/portico/.test(words)) return portico(f, s, step);
      const top = step + tall + 0.62;
      if (style === 'house') {
        // A small gabled hood on brackets
        const q = (x: number, k: number, v: number): [number, number, number] => { const e = on(f, s + x, k); return [e[0], v, e[1]]; }, r = half + 0.45, e = 0.95, m2 = paint('slateRoof', c.roof);
        if (!fits(f, s, r, top - 0.1, top + 0.75)) return;
        flatFace(trim, [q(-r, e, top), q(r, e, top), q(0, e, top + 0.6)], [f.o[0], 0, f.o[1]]);
        flatFace(trim, [q(-r, 0, top), q(r, 0, top), q(r, e, top), q(-r, e, top)], [0, -1, 0]);
        flatFace(out.shade, [q(-r, 0, top), q(r, 0, top), q(r, e, top), q(-r, e, top)], [0, -1, 0]);
        for (const k of [-1, 1]) {
          flatFace(m2, [q(k * (r + 0.1), 0, top - 0.02), q(k * (r + 0.1), e + 0.1, top - 0.02), q(0, e + 0.1, top + 0.68), q(0, 0, top + 0.68)], [f.u[0] * k * 0.6, 0.8, f.u[1] * k * 0.6]);
          box(trim, f, s + k * (r - 0.1) - 0.05, s + k * (r - 0.1) + 0.05, top - 0.45, top, 0.7, 0, 'flr');
        }
      } else {
        const deep = style === 'greylock' || style === 'modern' ? 1.8 : 1.1;
        box(trim, f, s - half - 0.5, s + half + 0.5, top, top + 0.22, deep);
        box(out.shade, f, s - half - 0.5, s + half + 0.5, top, top + 0.22, deep, 0, 'flrb');
      }
    }
  }

  /** Columns, beam and pediment. Known to be there from photographs; the exact size is not measured. */
  function portico(f: Facade, s: number, step: number) {
    const q = wallAt(f, s)!, tall = Math.min(8.5, Math.max(3.4, (q.top - step) * 0.86)), r = Math.min(f.len / 2, Math.max(2.4, tall * 0.68)), deep = 2.6;
    const at3 = (x: number, k: number, v: number): [number, number, number] => { const e = on(f, s + x, k); return [e[0], v, e[1]]; };
    for (const x of [-1, -0.36, 0.36, 1]) { const [cx, , cz] = at3(x * (r - 0.4), deep - 0.4, 0); lathe(trim, cx, cz, [[0.34, step - 1], [0.34, step + 0.15], [0.28, step + 0.2], [0.23, step + tall - 0.3], [0.33, step + tall - 0.1], [0.33, step + tall]], 10, 0); }
    box(paint('stoneWall', '#a3a098'), f, s - r - 0.1, s + r + 0.1, base, step, deep + 0.1, 0, 'flrt');
    box(trim, f, s - r, s + r, step + tall, step + tall + 0.6, deep);
    box(out.shade, f, s - r, s + r, step + tall, step + tall + 0.6, deep, 0, 'flrb');
    const y = step + tall + 0.6, up = r * 0.4, m = paint('slateRoof', c.roof);
    flatFace(trim, [at3(-r, deep, y), at3(r, deep, y), at3(0, deep, y + up)], [f.o[0], 0, f.o[1]]);
    for (const k of [-1, 1]) flatFace(m, [at3(k * (r + 0.2), deep + 0.15, y - 0.08), at3(k * (r + 0.2), -0.3, y - 0.08), at3(0, -0.3, y + up + 0.08), at3(0, deep + 0.15, y + up + 0.08)], [f.u[0] * k * 0.4, 0.9, f.u[1] * k * 0.4]);
  }

  /** Glazed ground floor of a shop: stall riser, big panes, a painted board above and here and there an awning. No names. */
  function shopfront(f: Facade) {
    const n = Math.max(1, Math.round(f.len / 5.2)), step = (f.len - 0.8) / n;
    for (let i = 0; i < n; i++) {
      const s0 = 0.4 + i * step + 0.3, s1 = 0.4 + (i + 1) * step - 0.3, y = Math.max(ground.heightAt(...on(f, s0, 0.4)), ground.heightAt(...on(f, s1, 0.4))), hue = (seed + i * 2) % 5, m = (s0 + s1) / 2;
      if (!fits(f, m, (s1 - s0) / 2, y + 0.3, y + 3.5) || !wallAt(f, m)!.open) continue;
      box(paint('trim', signs[hue]), f, s0 - 0.12, s1 + 0.12, y - 0.1, y + 0.5, 0.1, 0, 'flrt');
      box(trim, f, s0 - 0.12, s1 + 0.12, y + 0.5, y + 2.85, 0.03, 0, 'f');
      const door = s0 + (s1 - s0) * (i % 2 ? 0.12 : 0.88), panes: [number, number, number][] = [[Math.max(s0, door - 0.45), Math.min(s1, door + 0.45), 0.12]];
      const left = door > m ? s0 : door + 0.55, right = door > m ? door - 0.55 : s1;
      for (let k = 0, c2 = Math.max(1, Math.round((right - left) / 1.5)); k < c2; k++) panes.push([left + ((right - left) * k) / c2 + 0.04, left + ((right - left) * (k + 1)) / c2 - 0.04, 0.55]);
      for (const [a, b, lo] of panes) upright(glass, on(f, a, 0.115), on(f, b, 0.115), y + lo, y + 2.75, y + lo, y + 2.75, 0, 0);
      box(paint('trim', signs[hue]), f, s0 - 0.12, s1 + 0.12, y + 2.85, y + 3.45, 0.14, 0, 'flrb');
      box(paint('trim', c.trim), f, s0 - 0.2, s1 + 0.2, y + 3.45, y + 3.6, 0.26, 0, 'flrtb');
      if ((seed + i) % 2 === 0) {
        const q = (x: number, k: number, v: number): [number, number, number] => { const e = on(f, x, k); return [e[0], v, e[1]]; }, cloth = paint('trim', awnings[hue]);
        const [a, b] = [s0 + 0.1, s1 - 0.1], sheet: [number, number, number][] = [q(a, 0.15, y + 2.9), q(b, 0.15, y + 2.9), q(b, 1.25, y + 2.45), q(a, 1.25, y + 2.45)];
        flatFace(cloth, sheet, [f.o[0] * 0.4, 0.9, f.o[1] * 0.4]);
        flatFace(cloth, sheet.map((p) => [p[0], p[1] - 0.02, p[2]]), [0, -1, 0]);
        flatFace(out.shade, sheet, [0, -1, 0]);
        box(cloth, f, a, b, y + 2.22, y + 2.45, 1.25, 1.25, 'f');
        paint('trim', c.trim);
      }
    }
  }

  /** Open porch under a low roof: deck, posts, beam and rail. */
  function porch(part: RoofPart) {
    const p = part.p, n = p.length, deck = d.ground + Math.max(0.25, size.plinth - 0.12), y = eaveOf(part) - 0.04, boards = paint('trim', '#8f918d');
    face(boards, p, () => deck, [0, 1, 0], (q) => q);
    paint('trim', c.trim);
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.5) continue;
      const u: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], o: P = [u[1], -u[0]], m = lerp(a, b, 0.5);
      if (solid.some((q) => inside(q.p, m[0] + o[0] * 0.25, m[1] + o[1] * 0.25))) continue;
      const f: Facade = { a, u, o, len, pieces: [], doors: [] }, bay = Math.max(1, Math.round(len / 2.3));
      const way = facades.flatMap((g) => g.doors.map((e) => { const q = on(g, e.s, 0.5); return (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]; }));
      box(trim, f, 0, len, y - 0.3, y, 0, -0.2, 'fb');
      box(paint('trim', '#6f6c66'), f, 0, len, base, deck - 0.12, -0.05, -0.05, 'f');
      box(paint('trim', c.trim), f, 0, len, deck - 0.12, deck + 0.02, 0.04, -0.1, 'ftb');
      for (let k = 0; k <= bay; k++) { const s = 0.1 + ((len - 0.2) * k) / bay; box(trim, f, s - 0.08, s + 0.08, deck, y - 0.3, -0.02, -0.18, 'flr'); }
      if (len > 1.6) for (let k = 0; k < bay; k++) {
        const s0 = 0.18 + ((len - 0.2) * k) / bay, s1 = 0.02 + ((len - 0.2) * (k + 1)) / bay;
        if (way.some((s) => s > s0 - 0.4 && s < s1 + 0.4)) {
          const g = ground.heightAt(...on(f, (s0 + s1) / 2, 0.5)), stairs = Math.min(5, Math.max(1, Math.round((deck - g) / 0.18)));
          for (let q = 0; q < stairs; q++) box(trim, f, s0, s1, g - 0.2, deck - ((q + 1) * (deck - g)) / (stairs + 1), 0.3 + q * 0.3, 0, 'flrt');
          continue;
        }
        box(trim, f, s0, s1, deck + 0.82, deck + 0.9, -0.06, -0.14, 'ftb');
        box(trim, f, s0, s1, deck + 0.12, deck + 0.18, -0.08, -0.12, 'ft');
        for (let s = s0 + 0.16; s < s1 - 0.08; s += 0.36) box(trim, f, s - 0.02, s + 0.02, deck + 0.18, deck + 0.82, -0.09, -0.09, 'f');
      }
    }
  }

  function roof(part: RoofPart, flat: boolean, lift: number) {
    const p = part.p, n = p.length;
    if (lift && near) {
      const inner = offset(p, -0.28), y = part.h[0], ring = (q: P) => roofAt(part, ...q) + lift;
      paint('trim', c.trim);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        face(trim, [p[i], p[j], inner[j], inner[i]], ring, [0, 1, 0], (q) => q);
        upright(wallsOf(part), inner[i], inner[j], at(part, y, ...inner[i]) - 0.05, roofAt(part, ...inner[i]) + lift, at(part, y, ...inner[j]) - 0.05, roofAt(part, ...inner[j]) + lift, 0, d.ground, true);
      }
    }
    // Eaves hang over open air only, not over a neighbouring part of the same roof.
    const reach = flat ? 0 : d.area > 30 ? EAVE : 0.15;
    const free = p.map((a, i) => {
      const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = lerp(a, b, 0.5), q: P = [m[0] + ((b[1] - a[1]) / l) * 0.3, m[1] - ((b[0] - a[0]) / l) * 0.3];
      return parts.some((r) => r !== part && inside(r.p, ...q) && roofAt(r, ...q) > roofAt(part, ...m) - 0.7) ? 0 : reach;
    });
    const cover = flat ? p : offset(p, free);
    const pitched = part.m === 'metal' ? 'metalRoof' : 'slateRoof', colour = part.c ?? (flat && !look ? '#a3a29d' : c.roof);
    part.h.forEach((h, i) => {
      const lowest = (poly: P[]) => part.h.reduce((q, k, j) => (j === i ? q : clip(q, (x) => at(part, h, ...x) - at(part, k, ...x) + (j < i ? 1e-6 : 0))), poly);
      const g = Math.hypot(h[0], h[1]), l = Math.hypot(g, 1), dir: P = g > 1e-3 ? [h[0] / g, h[1] / g] : [0, 1];
      const nor: [number, number, number] = [-h[0] / l, 1 / l, -h[1] / l], y = (q: P) => at(part, h, ...q);
      const uv = (q: P): P => [q[0] * dir[1] - q[1] * dir[0], (q[0] * dir[0] + q[1] * dir[1]) * l], sheet = lowest(cover);
      face(paint(g < FLAT ? 'flatRoof' : pitched, colour), sheet, y, nor, uv);
      face(out.shell, lowest(p), y, nor, uv);
      if (flat || !near) return;
      const under = (m: MeshBuilder) => face(m, sheet, (q) => y(q) - FASCIA, [-nor[0], -nor[1], -nor[2]], uv);
      under(paint('trim', c.trim));
      under(out.shade);
    });
    if (!flat && near) for (let i = 0; i < n; i++) {
      if (!free[i]) continue;
      const a = cover[i], b = cover[(i + 1) % n], ts = breaks(part, a, b);
      for (let j = 1; j < ts.length; j++) {
        const q = lerp(a, b, ts[j - 1]), r = lerp(a, b, ts[j]), y0 = roofAt(part, ...q), y1 = roofAt(part, ...r);
        upright(trim, q, r, y0 - FASCIA, y0, y1 - FASCIA, y1, 0, 0);
      }
    }
  }

  /** Dormer windows along the eaves of steep roofs. Which buildings have them is known; the spacing is typical. */
  function dormers(part: RoofPart) {
    const n = part.p.length, gap = Math.max(3, look?.bays ? 4.2 : 4.2);
    for (let i = 0; i < n; i++) {
      const a = part.p[i], b = part.p[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 6) continue;
      const u: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], count = Math.floor((len - 3) / gap);
      for (let k = 0; k < count; k++) {
        const s = len / 2 + (k - (count - 1) / 2) * gap;
        dormer(part, [a[0] + u[0] * s - u[1] * 1.1, a[1] + u[1] * s + u[0] * 1.1], u, 1.5);
      }
    }
  }
  function dormer(part: RoofPart, f: P, u: P, tall: number) {
    const into: P = [-u[1], u[0]], half = 0.75, slate = paint('slateRoof', part.c ?? c.roof);
    const y = roofAt(part, ...f), g = roofAt(part, f[0] + into[0], f[1] + into[1]) - y, deep = (tall + 0.6) / g;
    if (g < 0.5 || Math.abs(roofAt(part, f[0] + u[0], f[1] + u[1]) - y) > 0.1 || !inside(part.p, f[0] + into[0] * deep, f[1] + into[1] * deep)) return;
    if (Math.abs(roofAt(part, f[0] + into[0] * deep, f[1] + into[1] * deep) - y - g * deep) > 0.2 || parts.some((q) => q !== part && inside(q.p, ...f) && roofAt(q, ...f) > y + tall)) return;
    const at3 = (side: number, back: number, up: number): [number, number, number] => [f[0] + u[0] * side + into[0] * back, y + up, f[1] + u[1] * side + into[1] * back];
    const L = at3(-half, 0, tall), R = at3(half, 0, tall), top = at3(0, 0, tall + 0.6), front: [number, number, number] = [-into[0], 0, -into[1]];
    flatFace(trim, [at3(-half, 0, 0), L, top, R, at3(half, 0, 0)], front);
    flatFace(slate, [at3(-half, 0, 0), at3(-half, tall / g, tall), L], [-u[0], 0, -u[1]]);
    flatFace(slate, [at3(half, 0, 0), at3(half, tall / g, tall), R], [u[0], 0, u[1]]);
    const e = 0.18, lip = (side: number) => at3(side * (half + e), -e, tall - e * 0.8), crest = at3(0, -e, tall + 0.6), end = at3(0, deep, tall + 0.6);
    for (const k of [-1, 1]) flatFace(slate, [lip(k), crest, end, at3(k * (half + e), (tall - e * 0.8) / g, tall - e * 0.8)], [u[0] * 0.6 * k, 0.8, u[1] * 0.6 * k]);
    const q = (x: number): P => { const v = at3(x, -0.05, 0); return [v[0], v[2]]; };
    upright(sash, q(-0.42), q(0.42), y + 0.3, y + tall - 0.05, y + 0.3, y + tall - 0.05, (look?.panes ?? size.panes) * PANES - 0.42, y + 0.3 + (tall - 0.35) / 2);
  }
}

const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const compass: Record<NonNullable<Look['front']>, P> = { n: [0, -1], ne: [0.71, -0.71], e: [1, 0], se: [0.71, 0.71], s: [0, 1], sw: [-0.71, 0.71], w: [-1, 0], nw: [-0.71, -0.71] };

const linear = (hex: string): [number, number, number] => { const k = new Color(hex); return [k.r, k.g, k.b]; };
const houseWalls = ['#f1eee6', '#e9dfc6', '#cfd3cf', '#a8b3a4', '#c9b99a', '#e4e0d4', '#b9c3cb', '#efe6cf'];
const houseRoofs = ['#4b4f56', '#5a5048', '#3c3e43', '#5f5a55'];
/** Colours from the evidence file, or for ordinary houses an assumed one that never changes between visits. */
function palette(d: BuildingData) {
  if (d.look) return { wall: d.look.wallColour, roof: d.look.roofColour, trim: d.look.trimColour };
  const k = Math.abs(Math.round(d.x * 7 + d.z * 13));
  return { wall: d.wall === 'clapboard' ? houseWalls[k % 8] : '#9a5240', roof: houseRoofs[k % 4], trim: '#ece8de' };
}

/** Flat polygon given in 3D, turned to face `n`. */
function flatFace(b: MeshBuilder, p: [number, number, number][], n: [number, number, number]) {
  const [a, c, e] = p;
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
  const dot = (v[1] * w[2] - v[2] * w[1]) * n[0] + (v[2] * w[0] - v[0] * w[2]) * n[1] + (v[0] * w[1] - v[1] * w[0]) * n[2];
  const q = dot > 0 ? p : [...p].reverse();
  const first = b.positions.length / 3;
  for (const k of q) b.vertex(...k, ...n, Math.hypot(k[0] - a[0], k[2] - a[2]), k[1]);
  for (let i = 2; i < q.length; i++) b.indices.push(first, first + i - 1, first + i);
}

/** Stack of rings: [radius, y] from the bottom up. Smooth for round things, faceted for few sides. */
function lathe(b: MeshBuilder, x: number, z: number, rings: P[], sides: number, turn: number) {
  for (let i = 0; i < sides; i++) {
    const a0 = turn + (i / sides) * Math.PI * 2, a1 = turn + ((i + 1) / sides) * Math.PI * 2, m = (a0 + a1) / 2;
    for (let j = 1; j < rings.length; j++) {
      const [r0, y0] = rings[j - 1], [r1, y1] = rings[j];
      const slope = (r0 - r1) / (Math.hypot(r0 - r1, y1 - y0) || 1), flat = Math.sqrt(1 - slope * slope);
      const pts: [number, number, number][] = [[x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0], [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0], [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1], [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1]];
      flatFace(b, r1 < 1e-3 ? pts.slice(0, 3) : r0 < 1e-3 ? [pts[0], pts[2], pts[3]] : pts, [Math.cos(m) * flat, slope, Math.sin(m) * flat]);
    }
  }
}

/** Chimneys, cupolas, steeples and domes, standing where the lidar measured something on the roof. */
function onRoof(out: BuildingMeshes, d: BuildingData, c: { wall: string; roof: string; trim: string }) {
  const words = d.look?.features.join(', ') ?? '';
  const put = (kind: WorldKind, hex: string) => { const b = out.get(kind); b.tint = linear(hex); return b; };
  const long = d.parts.flatMap((q) => q.p.map((a, i) => { const b = q.p[(i + 1) % q.p.length]; return [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])]; })).sort((a, b) => b[0] - a[0])[0][1];
  const left = [...d.spikes];
  // A slim part much taller than the rest is a tower: pinnacles, belfries and domes belong on it.
  const peak = (q: RoofPart) => Math.min(...q.h.map((h) => h[2]));
  const tower = [...d.parts].filter((q) => Math.abs(area(q.p)) < 120 && peak(q) - d.ground > d.mainHeight * 1.3).sort((a, b) => peak(b) - peak(a))[0];
  if (tower && /pinnacles/.test(words)) {
    const stone = put('stoneWall', c.wall), q = tower.p;
    const mid: P = [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length];
    for (let k = 0; k < 4; k++) {
      // The outline corner farthest out along each diagonal.
      const a = long + Math.PI / 4 + (k * Math.PI) / 2, out_ = (p: P) => (p[0] - mid[0]) * Math.cos(a) + (p[1] - mid[1]) * Math.sin(a);
      const [x, z] = q.reduce((m, p) => (out_(p) > out_(m) ? p : m));
      const y = roofAt(tower, x, z);
      lathe(stone, x + (mid[0] - x) * 0.12, z + (mid[1] - z) * 0.12, [[1.05, y - 6], [1.05, y + 1.6], [1.2, y + 1.7], [0.95, y + 1.9], [0, y + 6.2]], 4, long + Math.PI / 4);
    }
  }
  if (tower && /red dome|cupola|steeple/.test(words) && !left.some((s) => s[2] > 1.2)) left.unshift([tower.o[0], tower.o[1], Math.sqrt(Math.abs(area(tower.p))) * 0.9, peak(tower) + 5, 5]);
  if (/cupola|steeple|lantern/.test(words) && left.length) {
    const i = left.findIndex((s) => s[2] > 1.2);
    const [s] = left.splice(Math.max(0, i), 1);
    const [x, z, w, top, rise] = s, y = top - rise, r = Math.min(2.6, Math.max(0.9, w / 2));
    const steeple = /steeple/.test(words), gold = /gold/.test(words);
    lathe(put('clapboard', '#f4f1ea'), x, z, [[r * 1.3, y - 2], [r * 1.3, y + rise * 0.3], [r * 1.45, y + rise * 0.32], [r, y + rise * 0.36]], 4, long + Math.PI / 4);
    lathe(put('clapboard', '#f4f1ea'), x, z, [[r * 0.8, y + rise * 0.34], [r * 0.8, y + rise * 0.66], [r * 0.95, y + rise * 0.68], [r * 0.85, y + rise * 0.7]], 8, long);
    if (steeple) lathe(put('slateRoof', '#e9e6de'), x, z, [[r * 0.85, y + rise * 0.7], [0, top]], 8, long);
    else lathe(put('slateRoof', gold ? '#d8a830' : c.roof), x, z, [[r * 0.85, y + rise * 0.7], [r * 0.75, y + rise * 0.8], [r * 0.5, y + rise * 0.89], [0.08, y + rise * 0.94], [0.05, top + 0.8]], 12, long);
  } else if (/\bdome\b/.test(words) && left.length) {
    const [[x, z, w, top, rise]] = left.splice(0, 1), r = Math.max(1.5, w / 2), y = top - rise;
    lathe(put('trim', c.trim), x, z, [[r, y - 1], [r, y + rise * 0.35]], 12, 0);
    const hex = /red dome/.test(words) ? '#b3402c' : '#8d9a94';
    lathe(put('slateRoof', hex), x, z, [0, 0.25, 0.5, 0.75, 0.93, 1].map((t): P => [r * Math.sqrt(1 - t * t), y + rise * (0.35 + 0.65 * t)]), 14, 0);
  }
  const brick = put('brickWall', /red chimney/.test(words) || d.wall !== 'brickWall' || linear(c.wall)[1] > 0.2 ? '#934a3a' : c.wall);
  const flat = d.roof === 'flat';
  for (const [x, z, w, top, rise] of left.slice(0, flat ? 8 : 4)) {
    const host = d.parts.find((q) => inside(q.p, x, z));
    if (host && (d.wall !== 'clapboard' || (flat && d.area > 300)) && Math.abs(area(host.p)) > 40 && host.h.every((h) => Math.hypot(h[0], h[1]) < FLAT) && w > 1.2 && rise > 0.8 && rise < 7 && (flat || !/dormers/.test(words)) && !(w < 2.4 && /chimney/.test(words))) lathe(put('flatRoof', '#a9aaa8'), x, z, [[w * 0.62, top - rise - 0.3], [w * 0.62, top], [0, top]], 4, long + Math.PI / 4);
    else if ((!flat || /chimney/.test(words)) && w < 2.6 && rise < 5) {
      // What does not reach the ridge is a dormer or a branch, unless chimneys are known to be there.
      if (host && !/chimney/.test(words) && top < peak(host) - 0.3) continue;
      const r = Math.min(0.85, Math.max(0.55, w * 0.42));
      lathe(brick, x, z, [[r, top - rise - 1.6], [r, top - 0.3], [r + 0.1, top - 0.24], [r + 0.1, top - 0.08], [r - 0.12, top], [0, top]], 4, long + Math.PI / 4);
    }
  }
}

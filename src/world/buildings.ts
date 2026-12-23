import { Color, ShapeUtils, Vector2 } from 'three';
import type { BuildingData, RoofPart } from './data';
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

/** Moves every edge outward (or inward if d < 0), with mitred corners. `p` must have positive area. */
function offset(p: P[], d: number): P[] {
  const n = p.length;
  const normal = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  return p.map((b, i) => {
    const m = normal(p[(i + n - 1) % n], b), k = normal(b, p[(i + 1) % n]);
    const s = d / Math.max(0.35, 1 + m[0] * k[0] + m[1] * k[1]);
    return [b[0] + (m[0] + k[0]) * s, b[1] + (m[1] + k[1]) * s];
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

/** Adds one building: walls to below ground, eaves or parapets, roof faces, and a generic window rhythm. */
export function addBuilding(out: BuildingMeshes, d: BuildingData, ground: CampusGround) {
  const parts = d.parts.map((q) => (area(q.p) < 0 ? { ...q, p: [...q.p].reverse() } : q));
  const base = d.base - 0.6;
  const c = palette(d);
  const paint = (kind: WorldKind, hex: string) => { const b = out.get(kind); b.tint = linear(hex); return b; };
  // Pale concrete buildings share the stone wall, painted: plain `concrete` belongs to the ground.
  const walls = paint(d.wall === 'concrete' || d.wall === 'glass' ? 'stoneWall' : d.wall, c.wall), trim = paint('trim', c.trim), glass = out.get('glass'), sash = out.get('sash');
  const slate = paint('slateRoof', c.roof), tar = paint('flatRoof', d.look && d.roof === 'flat' ? c.roof : '#a3a29d');
  const storeys = d.look?.storeys ? Math.max(1, Math.floor(d.look.storeys)) : 0;
  const buried = (self: RoofPart, x: number, z: number, y: number) => parts.some((q) => q !== self && inside(q.p, x, z) && roofAt(q, x, z) > y);
  const words = d.look?.features.join(', ') ?? '';
  const pointed = /pointed windows/.test(words), bands = /bands/.test(words);
  const edges = parts.flatMap((q) => q.p.map((a, i): [number, P, P, RoofPart] => { const b = q.p[(i + 1) % q.p.length]; return [Math.hypot(b[0] - a[0], b[1] - a[1]), a, b, q]; }));
  const longest = [...edges].sort((a, b) => b[0] - a[0]);
  const glazed = new Set(/glass/.test(words) ? longest.slice(0, 2).map((e) => e[1]) : []);
  const door = out.far ? null : entrance();
  for (const part of parts) {
    const flat = part.h.every((h) => Math.hypot(h[0], h[1]) < FLAT);
    const big = Math.abs(area(part.p)) > 40;
    const lift = flat && big ? PARAPET : 0;
    const n = part.p.length;
    let along = 0;
    for (let i = 0; i < n; i++) {
      const a = part.p[i], b = part.p[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.02) continue;
      const on = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const ts = breaks(part, a, b);
      const o: P = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
      for (let j = 1; j < ts.length; j++) {
        const p = on(ts[j - 1]), q = on(ts[j]);
        const y0 = roofAt(part, ...p), y1 = roofAt(part, ...q);
        upright(out.shell, p, q, base, y0 + lift, base, y1 + lift, 0, 0);
        const mid = on((ts[j - 1] + ts[j]) / 2);
        // Leave out walls that lie wholly inside a taller part of the same building.
        if (buried(part, mid[0] + o[0] * 0.3, mid[1] + o[1] * 0.3, Math.max(y0, y1) + lift + 0.05)) continue;
        upright(walls, p, q, base, y0 + lift, base, y1 + lift, along + ts[j - 1] * len, d.ground);
      }
      if (d.area > 45 && d.wall !== 'glass') windows(part, a, b, len, o);
      along += len;
    }

    if (lift && !out.far) {
      const inner = offset(part.p, -0.28);
      const y = part.h[0];
      const ring = (h: number) => (p: P) => roofAt(part, ...p) + h;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        face(trim, [part.p[i], part.p[j], inner[j], inner[i]], ring(lift), [0, 1, 0], (p) => p);
        upright(walls, inner[i], inner[j], at(part, y, ...inner[i]) - 0.05, roofAt(part, ...inner[i]) + lift, at(part, y, ...inner[j]) - 0.05, roofAt(part, ...inner[j]) + lift, 0, d.ground, true);
      }
    }
    const cover = flat ? part.p : offset(part.p, d.area > 30 ? EAVE : 0.15);
    part.h.forEach((h, i) => {
      const lowest = (poly: P[]) => part.h.reduce((q, k, j) => (j === i ? q : clip(q, (p) => at(part, h, ...p) - at(part, k, ...p) + (j < i ? 1e-6 : 0))), poly);
      const g = Math.hypot(h[0], h[1]);
      const l = Math.hypot(g, 1);
      const dir: P = g > 1e-3 ? [h[0] / g, h[1] / g] : [0, 1];
      const nor: [number, number, number] = [-h[0] / l, 1 / l, -h[1] / l];
      const y = (p: P) => at(part, h, ...p);
      const uv = (p: P): P => [p[0] * dir[1] - p[1] * dir[0], (p[0] * dir[0] + p[1] * dir[1]) * l];
      face(g < FLAT ? tar : slate, lowest(cover), y, nor, uv);
      face(out.shell, lowest(part.p), y, nor, uv);
      if (!flat) face(trim, lowest(cover), (p) => y(p) - FASCIA, [-nor[0], -nor[1], -nor[2]], uv);
    });
    if (!flat) for (let i = 0; i < n; i++) {
      const a = cover[i], b = cover[(i + 1) % n], ts = breaks(part, a, b);
      for (let j = 1; j < ts.length; j++) {
        const p: P = [a[0] + (b[0] - a[0]) * ts[j - 1], a[1] + (b[1] - a[1]) * ts[j - 1]], q: P = [a[0] + (b[0] - a[0]) * ts[j], a[1] + (b[1] - a[1]) * ts[j]];
        const y0 = roofAt(part, ...p), y1 = roofAt(part, ...q);
        upright(trim, p, q, y0 - FASCIA, y0, y1 - FASCIA, y1, 0, 0);
      }
    }
    if (!out.far && d.look?.features.includes('dormers')) dormers(part);
  }
  onRoof(out, d, c);

  /** Dormer windows along the eaves of steep roofs. Which buildings have them is known; the spacing is typical. */
  function dormers(part: RoofPart) {
    const n = part.p.length, w = 0.75, tall = 1.5;
    for (let i = 0; i < n; i++) {
      const a = part.p[i], b = part.p[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 6) continue;
      const u: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], into: P = [-u[1], u[0]];
      const count = Math.floor((len - 3) / 4.2);
      for (let k = 0; k < count; k++) {
        const s = len / 2 + (k - (count - 1) / 2) * 4.2;
        const f: P = [a[0] + u[0] * s + into[0] * 1.1, a[1] + u[1] * s + into[1] * 1.1];
        const y = roofAt(part, ...f), g = (roofAt(part, f[0] + into[0], f[1] + into[1]) - y);
        const deep = (tall + 0.6) / g;
        if (g < 0.5 || Math.abs(roofAt(part, f[0] + u[0], f[1] + u[1]) - y) > 0.1 || !inside(part.p, f[0] + into[0] * deep, f[1] + into[1] * deep)) continue;
        if (Math.abs(roofAt(part, f[0] + into[0] * deep, f[1] + into[1] * deep) - y - g * deep) > 0.2 || buried(part, ...f, y + tall)) continue;
        const at3 = (side: number, back: number, up: number): [number, number, number] => [f[0] + u[0] * side + into[0] * back, y + up, f[1] + u[1] * side + into[1] * back];
        const L = at3(-w, 0, tall), R = at3(w, 0, tall), top = at3(0, 0, tall + 0.6);
        flatFace(trim, [at3(-w, 0, 0), L, top, R, at3(w, 0, 0)], [-into[0], 0, -into[1]]);
        flatFace(slate, [at3(-w, 0, 0), at3(-w, tall / g, tall), L], [-u[0], 0, -u[1]]);
        flatFace(slate, [at3(w, 0, 0), at3(w, tall / g, tall), R], [u[0], 0, u[1]]);
        const e = 0.18, lip = (side: number) => at3(side * (w + e), -e, tall - e * 0.8), crest = at3(0, -e, tall + 0.6), end = at3(0, deep, tall + 0.6);
        flatFace(slate, [lip(-1), crest, end, at3(-w - e, (tall - e * 0.8) / g, tall - e * 0.8)], [-u[0] * 0.6, 0.8, -u[1] * 0.6]);
        flatFace(slate, [lip(1), crest, end, at3(w + e, (tall - e * 0.8) / g, tall - e * 0.8)], [u[0] * 0.6, 0.8, u[1] * 0.6]);
        flatFace(glass, [at3(-0.42, -0.05, 0.3), at3(-0.42, -0.05, tall - 0.05), at3(0.42, -0.05, tall - 0.05), at3(0.42, -0.05, 0.3)], [-into[0], 0, -into[1]]);
      }
    }
  }

  /** The front door goes on the wall nearest a path or street. That is a guess: no source gives real doors. */
  function entrance() {
    if (d.area < 60 || /decks/.test(words)) return null;
    let best = 26, pick: { x: number; z: number; o: P; u: P; half: number } | null = null;
    for (const [len, a, b, q] of edges) {
      if (len < 3.2) continue;
      const u: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], o: P = [u[1], -u[0]];
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, y = ground.heightAt(x + o[0], z + o[1]);
      if (roofAt(q, x, z) < y + 2.9 || buried(q, x + o[0] * 0.5, z + o[1] * 0.5, y + 1)) continue;
      for (let s = 0.5; s < 26; s += 0.75) {
        const k = ground.kindAt(x + o[0] * s, z + o[1] * s);
        if (k === 0) continue;
        const score = s - Math.min(8, len * 0.25);
        if (k < 4 && score < best) { best = score; pick = { x, z, o, u, half: d.wall === 'clapboard' ? 0.5 : 0.95 }; }
        break;
      }
    }
    if (!pick) return null;
    const { x, z, o, u, half } = pick as { x: number; z: number; o: P; u: P; half: number };
    const y = ground.heightAt(x + o[0] * 0.4, z + o[1] * 0.4);
    const p = (side: number, out_: number, up: number): [number, number, number] => [x + u[0] * side + o[0] * out_, y + up, z + u[1] * side + o[1] * out_];
    const board = (m: MeshBuilder, half_: number, hi: number, out_: number) => flatFace(m, [p(-half_, out_, -0.2), p(half_, out_, -0.2), p(half_, out_, hi), p(-half_, out_, hi)], [o[0], 0, o[1]]);
    board(trim, half + 0.18, 2.55, 0.07);
    board(paint('trim', half > 0.6 ? '#3c2a20' : ['#3a4a3c', '#5a2b25', '#2f3a4a'][Math.abs(Math.round(d.x)) % 3]), half, 2.3, 0.1);
    paint('trim', c.trim);
    const slab = (w: number, deep: number, y0: number, y1: number) => {
      const s = [[-w, 0], [-w, deep], [w, deep], [w, 0]] as const, n = [[-u[0], 0, -u[1]], [o[0], 0, o[1]], [u[0], 0, u[1]]] as [number, number, number][];
      for (let i = 0; i < 3; i++) flatFace(trim, [p(s[i][0], s[i][1], y0), p(s[i + 1][0], s[i + 1][1], y0), p(s[i + 1][0], s[i + 1][1], y1), p(s[i][0], s[i][1], y1)], n[i]);
      for (const [h, dir] of [[y1, 1], [y0, -1]]) flatFace(trim, s.map(([a, b]) => p(a, b, h)), [0, dir, 0]);
    };
    if (/portico/.test(words)) {
      // Columns, beam and pediment. Known to be there from photographs; the exact size is not measured.
      const tall = Math.min(8.5, Math.max(3.4, (d.mainHeight || 8) * 0.55)), w = Math.max(2.2, tall * 0.62), deep = 2.4;
      for (const s of [-1, -0.36, 0.36, 1]) { const [cx, , cz] = p(s * (w - 0.35), deep - 0.35, 0); lathe(trim, cx, cz, [[0.36, y - 0.4], [0.3, y + tall]], 10, 0); }
      slab(w, deep, tall, tall + 0.6);
      flatFace(trim, [p(-w, deep, tall + 0.6), p(w, deep, tall + 0.6), p(0, deep, tall + 0.6 + w * 0.42)], [o[0], 0, o[1]]);
      for (const s of [-1, 1]) flatFace(slate, [p(s * (w + 0.2), deep + 0.15, tall + 0.52), p(s * (w + 0.2), -0.3, tall + 0.52), p(0, -0.3, tall + 0.66 + w * 0.42), p(0, deep + 0.15, tall + 0.66 + w * 0.42)], [u[0] * s * 0.4, 0.9, u[1] * s * 0.4]);
    } else slab(half + 0.45, 0.9, 2.65, 2.8);
    return pick as { x: number; z: number; half: number };
  }

  /** Evenly spaced windows. The spacing is typical, not surveyed: no source gives real window positions. */
  function windows(part: RoofPart, a: P, b: P, len: number, o: P) {
    const house = d.wall === 'clapboard';
    const step = house ? 2.7 : 3.4;
    let w = house ? 0.95 : 1.35;
    const eave = Math.min(...part.p.map((p) => roofAt(part, ...p))) - d.ground;
    // With a known storey count, share the wall height between the storeys.
    let floor = storeys && eave / storeys > 2.5 && eave / storeys < 6 ? eave / storeys : house ? 2.9 : 3.7;
    let h = Math.min(house ? 1.45 : 1.9, floor * 0.55), sill = 0.45;
    if (bands) w = step * 0.92;
    if (glazed.has(a)) { w = step * 0.94; h = floor * 0.82; sill = 0.1; }
    if (pointed) { w = 1.1; h = 2.6; floor = 5.2; sill = 1.2; }
    const count = Math.floor((len - 0.8) / step);
    if (count < 1) return;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const foot = Math.max(d.ground, ground.heightAt(a[0] + o[0], a[1] + o[1]), ground.heightAt(b[0] + o[0], b[1] + o[1])) + (house ? 0.5 : 0.7);
    for (let i = 0; i < count; i++) {
      const s = len / 2 + (i - (count - 1) / 2) * step;
      const x = a[0] + dx * s, z = a[1] + dz * s;
      const top = Math.min(roofAt(part, x - dx * w * 0.6, z - dz * w * 0.6), roofAt(part, x + dx * w * 0.6, z + dz * w * 0.6)) - 0.3;
      for (let y = foot + sill; y + h < top; y += floor) {
        if (door && y < foot + 2.4 && Math.hypot(x - door.x, z - door.z) < door.half + w) continue;
        if (buried(part, x + o[0] * 0.4, z + o[1] * 0.4, y)) continue;
        const quad = (m: MeshBuilder, half: number, lo: number, hi: number, d0: number) =>
          upright(m, [x - dx * half + o[0] * d0, z - dz * half + o[1] * d0], [x + dx * half + o[0] * d0, z + dz * half + o[1] * d0], lo, hi, lo, hi, -half, (lo + hi) / 2);
        quad(trim, w / 2 + 0.11, y - 0.14, y + h + 0.11, 0.03);
        quad(w < 2 && !pointed ? sash : glass, w / 2, y, y + h, 0.06);
        if (pointed) for (const [m, half, lo, hi, d0] of [[trim, w / 2 + 0.11, y + h, y + h + 1.15, 0.03], [glass, w / 2, y + h, y + h + 0.95, 0.06]] as const)
          flatFace(m, [[x - dx * half + o[0] * d0, lo, z - dz * half + o[1] * d0], [x + dx * half + o[0] * d0, lo, z + dz * half + o[1] * d0], [x + o[0] * d0, hi, z + o[1] * d0]], [o[0], 0, o[1]]);
      }
    }
  }
}

const linear = (hex: string): [number, number, number] => { const k = new Color(hex); return [k.r, k.g, k.b]; };
const houseWalls = ['#f1eee6', '#e9dfc6', '#cfd3cf', '#a8b3a4', '#c9b99a', '#e4e0d4', '#b9c3cb', '#efe6cf'];
const houseRoofs = ['#4b4f56', '#5a5048', '#3c3e43', '#5f5a55'];
/** Colours from the evidence file, or for ordinary houses an assumed one that never changes between visits. */
function palette(d: BuildingData) {
  // Tan brick, as photographed (loc.gov/item/2019690369); the map drawing shows it too red.
  if (d.name === 'Hopkins Hall') return { wall: '#ae7447', roof: '#50565c', trim: '#c9c0ae' };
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
  const brick = put('brickWall', /red chimney/.test(words) || d.wall !== 'brickWall' ? '#934a3a' : c.wall);
  const flat = d.roof === 'flat';
  for (const [x, z, w, top, rise] of left.slice(0, flat ? 8 : 4)) {
    if (flat && d.campus && rise > 1 && rise < 7) lathe(put('flatRoof', '#b4b3ad'), x, z, [[w * 0.62, top - rise - 0.3], [w * 0.62, top], [0, top]], 4, long + Math.PI / 4);
    else if (!flat && w < 2.6 && rise < 5) lathe(brick, x, z, [[0.75, top - rise - 1.2], [0.75, top - 0.25], [0.88, top - 0.22], [0.88, top], [0, top]], 4, long + Math.PI / 4);
  }
}

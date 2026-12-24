import { archCurve, arched, Elevation, GLASS, Kit, mat, quad, type Mat, type P, type V } from './masonry';

/** Parts shared by the shops and houses of Spring Street. */

export const WHITE = mat('trim', '#ebe8df'), CREAM = mat('trim', '#e2dac4'), STONE = mat('trim', '#cfc8b8'), DARK = mat('trim', '#26282a'), BRONZE = mat('trim', '#3b342d'), SOFFIT = mat('trim', '#8d8a82');
export const TAR = mat('flatRoof', '#4a5254'), MEMBRANE = mat('flatRoof', '#e6e5df'), STEEL = mat('metalPanel', '#c3c6c6'), GALV = mat('metalPanel', '#8f9596'), PANEL = mat('tintGlass', '#1a2536');

/** Things too small to throw a shadow. */
export const small = (k: Kit, draw: () => void) => { const c = k.casts; k.casts = false; draw(); k.casts = c; };
export const dirs = { west: (a: number, n: number, s: number): [P, P] => [[a, n], [a, s]], east: (a: number, n: number, s: number): [P, P] => [[a, s], [a, n]], north: (b: number, w: number, e: number): [P, P] => [[e, b], [w, b]], south: (b: number, w: number, e: number): [P, P] => [[w, b], [e, b]] };
/** Wall facing one way, between two places along it. */
export const face = (k: Kit, way: keyof typeof dirs, at: number, from: number, to: number): Elevation => k.wall(...dirs[way](at, from, to));
/** Evenly spaced places. */
export const spread = (from: number, to: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n);

export interface WindowLook {
  frame: Mat;
  reveal?: Mat;
  sill?: Mat;
  /** Flat stone or brick over the opening. */
  head?: Mat;
  headHigh?: number;
  /** Board frame, for clapboard walls. */
  casing?: Mat;
  /** 0 two over two, 1 six over six, 2 three lights under a transom, 3 one pane. */
  panes?: 0 | 1 | 2 | 3;
  /** Rise of an arched top. */
  arch?: number;
  deep?: number;
}
/** Double-hung window: the frame is modelled, the panes are drawn by the `sash` material. */
export function win(f: Elevation, c: number, y: number, w: number, h: number, o: WindowLook) {
  const k = f.kit, a = c - w / 2, b = c + w / 2, arch = o.arch ?? 0;
  if (k.far) return f.sheet(GLASS, quad(a, y, b, y + h + arch * 0.6), 0.04, []);
  const deep = o.deep ?? 0.13, loop = arch ? arched(c, w, y, y + h, arch, 'segment', 4) : quad(a, y, b, y + h), t = 0.06;
  f.holes.push(loop);
  if (o.casing) {
    const e = 0.11;
    f.relief(o.casing, quad(a - e, y - 0.05, b + e, y + h + e * 1.3), 0, 0.035, [loop]);
    small(k, () => f.bar(o.casing!, a - e - 0.03, b + e + 0.03, y - 0.11, y - 0.05, 0, 0.09));
  }
  f.band(o.reveal ?? o.casing ?? o.frame, loop, o.casing ? 0.035 : 0, -deep);
  small(k, () => {
    const inner = arch ? arched(c, w - 2 * t, y + t, y + h, arch - t * 0.6, 'segment', 4) : quad(a + t, y + t, b - t, y + h - t), mid = y + (h + arch) / 2;
    f.sheet(o.frame, loop, -deep, [inner]);
    f.band(o.frame, inner, -deep, -deep - 0.04);
    k.decal('sash', inner.map((p) => f.at(p[0], p[1], -deep - 0.04)), inner.map((p): P => [p[0] - c + 100 * (o.panes ?? 0), p[1] - mid]));
    if ((o.panes ?? 0) < 2) f.sheet(o.frame, quad(a + t, mid - 0.035, b - t, mid + 0.03), -deep - 0.012, []);
    if (o.sill) f.bar(o.sill, a - 0.09, b + 0.09, y - 0.13, y, 0, 0.07);
    if (o.head) {
      const g = o.headHigh ?? 0.24;
      if (!arch) f.bar(o.head, a - 0.1, b + 0.1, y + h, y + h + g, 0, 0.025);
      else f.relief(o.head, [...archCurve(c, w + g * 1.4, y + h, arch + g, 'segment', 4), ...archCurve(c, w, y + h, arch, 'segment', 4).reverse()], 0, 0.03);
    }
  });
}
/** A few windows side by side in one opening, with posts between. */
export function group(f: Elevation, c: number, y: number, w: number, h: number, n: number, o: WindowLook & { post?: number }) {
  const k = f.kit, post = o.post ?? 0.16, a = c - w / 2, b = c + w / 2, deep = o.deep ?? 0.13;
  if (k.far) return f.sheet(GLASS, quad(a, y, b, y + h), 0.04, []);
  const loop = quad(a, y, b, y + h), each = (w - post * (n - 1) - 0.16) / n;
  f.holes.push(loop);
  if (o.casing) f.relief(o.casing, quad(a - 0.12, y - 0.08, b + 0.12, y + h + 0.15), 0, 0.035, [loop]);
  f.band(o.reveal ?? o.frame, loop, o.casing ? 0.035 : 0, -deep);
  small(k, () => {
    f.sheet(o.frame, loop, -deep, Array.from({ length: n }, (_, i) => quad(a + 0.08 + i * (each + post), y + 0.07, a + 0.08 + i * (each + post) + each, y + h - 0.07)));
    for (let i = 0; i < n; i++) {
      const s = a + 0.08 + i * (each + post), u = each / 2, v = h / 2 - 0.07, m = y + h / 2, q = quad(s, y + 0.07, s + each, y + h - 0.07);
      f.band(o.frame, q, -deep, -deep - 0.04);
      k.decal('sash', q.map((p) => f.at(p[0], p[1], -deep - 0.04)), quad(-u, -v, u, v).map((p): P => [p[0] + 100 * (o.panes ?? 0), p[1]]));
      if ((o.panes ?? 0) < 2) f.sheet(o.frame, quad(s, m - 0.035, s + each, m + 0.03), -deep - 0.012, []);
    }
    if (o.sill) f.bar(o.sill, a - 0.09, b + 0.09, y - 0.13, y, 0, 0.07);
    if (o.head) f.bar(o.head, a - 0.1, b + 0.1, y + h, y + h + (o.headHigh ?? 0.24), 0, 0.025);
  });
}

/** Sheet of shop glass `d` in front of (or behind) the wall, showing the room of shop number `shop`. */
export function plate(f: Elevation, s0: number, s1: number, y0: number, y1: number, d: number, floor: number, shop: number) {
  const q = quad(s0, y0, s1, y1);
  f.kit.decal('shopGlass', q.map((p) => f.at(p[0], p[1], d)), q.map((p): P => [((p[0] % 48) + 100 * shop), p[1] - floor]));
}
export interface Front {
  frame: Mat;
  /** Wall below the glass. */
  base: Mat;
  baseHigh?: number;
  /** Shop number: which room is seen behind the glass. */
  shop: number;
  /** Doors that stand back from the street: place and width. */
  doors?: P[];
  doorDeep?: number;
  /** Width of one pane. */
  pane?: number;
  /** Height of the cross bar above the floor. */
  transom?: number;
  door?: Mat;
}
/** Glazed bays with posts, a cross bar and a panel below, between two places on a wall `d` in front of it. */
export function glazed(f: Elevation, s0: number, s1: number, floor: number, top: number, d: number, o: Front) {
  const k = f.kit, base = floor + (o.baseHigh ?? 0.5), n = Math.max(1, Math.round((s1 - s0) / (o.pane ?? 1.7))), bar = 0.07;
  plate(f, s0, s1, base, top, d, floor, o.shop);
  if (k.far) return;
  f.bar(o.base, s0, s1, floor - 0.4, base, d - 0.05, d + 0.05);
  small(k, () => {
    f.bar(o.frame, s0, s1, base, base + 0.06, d, d + 0.09);
    f.bar(o.frame, s0, s1, top - 0.08, top, d, d + 0.06);
    if (o.transom && floor + o.transom < top - 0.15) f.bar(o.frame, s0, s1, floor + o.transom, floor + o.transom + bar, d, d + 0.05);
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0 - bar) * i) / n; f.bar(o.frame, s, s + bar, base, top, d, d + 0.06); }
  });
}
/** Glass door leaf standing at depth `d`. */
export function leaf(f: Elevation, c: number, w: number, y: number, h: number, d: number, frame: Mat, shop: number) {
  const k = f.kit, a = c - w / 2, b = c + w / 2, r = 0.11;
  plate(f, a, b, y + 0.25, y + h, d, y, shop);
  if (k.far) return;
  small(k, () => {
    f.bar(frame, a, b, y, y + 0.27, d, d + 0.05);
    f.bar(frame, a, b, y + h - r, y + h, d, d + 0.05);
    for (const s of [a, b - r]) f.bar(frame, s, s + r, y + 0.27, y + h - r, d, d + 0.05);
    f.bar(STEEL, b - r - 0.07, b - r - 0.04, y + 0.85, y + 1.3, d + 0.07, d + 0.1);
  });
}
/** Closed door with panels. */
export function solid(f: Elevation, c: number, w: number, y: number, h: number, o: { paint: Mat; casing: Mat; light?: boolean; deep?: number }) {
  const k = f.kit, a = c - w / 2, b = c + w / 2, d = -(o.deep ?? 0.12);
  if (k.far) return f.sheet(o.paint, quad(a, y, b, y + h), 0.03, []);
  const loop = quad(a, y, b, y + h);
  f.holes.push(loop);
  f.relief(o.casing, quad(a - 0.12, y - 0.02, b + 0.12, y + h + 0.16), 0, 0.04, [loop]);
  f.band(o.casing, loop, 0.04, d);
  f.sheet(o.paint, loop, d, []);
  small(k, () => {
    if (o.light) { f.sheet(GLASS, quad(a + 0.16, y + 1.0, b - 0.16, y + h - 0.16), d + 0.01, []); f.bar(o.paint, a + 0.14, b - 0.14, y + 0.2, y + 0.85, d, d + 0.025); }
    else for (const [u, v] of [[0.18, 0.9], [1.05, h - 0.18]]) for (const s of [-1, 1]) f.bar(o.paint, c + s * w * 0.23 - w * 0.17, c + s * w * 0.23 + w * 0.17, y + u, y + v, d, d + 0.025);
    f.bar(STEEL, b - 0.12, b - 0.07, y + 1.0, y + 1.06, d, d + 0.06);
  });
}

/**
 * A shopfront in a wall: big panes above a low panel, and doors set back between glass sides.
 * Returns the door bays as [from, to, depth], to be left out of the solid mass by `ground`.
 */
export function shopfront(f: Elevation, s0: number, s1: number, floor: number, top: number, o: Front & { reveal: Mat }): [number, number, number][] {
  const k = f.kit, d = -0.16, deep = o.doorDeep ?? 1.15, doors = (o.doors ?? []).map(([c, w]): P => [c - w / 2, c + w / 2]).sort((a, b) => a[0] - b[0]);
  if (k.far) { plate(f, s0, s1, floor + 0.3, top, 0.04, floor, o.shop); return []; }
  const loop = quad(s0, floor - 0.4, s1, top);
  f.holes.push(loop);
  f.band(o.reveal, loop, 0, d);
  const edges = [s0, ...doors.flat(), s1];
  for (let i = 0; i < edges.length; i += 2) if (edges[i + 1] - edges[i] > 0.1) glazed(f, edges[i], edges[i + 1], floor, top, d, o);
  const door = o.door ?? o.frame, high = Math.min(2.25, top - floor - 0.1);
  for (const [a, b] of doors) {
    // Glass cheeks, narrowing towards the door.
    const c = (a + b) / 2, w = Math.min(1.05, b - a - 0.1), back = f.kit.wall(f.plan(a, d - deep), f.plan(b, d - deep)), m = (b - a) / 2;
    for (const [p, q] of [[f.plan(a, d), f.plan(c - w / 2 - 0.12, d - deep)], [f.plan(c + w / 2 + 0.12, d - deep), f.plan(b, d)]] as [P, P][]) { const g = k.wall(p, q); glazed(g, 0, g.length, floor, top, 0, { ...o, pane: 9 }); }
    leaf(back, m, w, floor, high, 0, door, o.shop);
    small(k, () => { back.bar(o.frame, m - w / 2 - 0.12, m - w / 2, floor, top, -0.05, 0.05); back.bar(o.frame, m + w / 2, m + w / 2 + 0.12, floor, top, -0.05, 0.05); plate(back, m - w / 2, m + w / 2, floor + high, top, 0, floor, o.shop); back.bar(o.frame, m - w / 2, m + w / 2, floor + high, floor + high + 0.07, 0, 0.05); });
    k.poly(STONE, [f.at(a, floor, d + 0.16), f.at(b, floor, d + 0.16), f.at(b, floor, d - deep), f.at(a, floor, d - deep)], [0, 1, 0]);
    k.touchPoly('concrete', [f.at(a, floor, d + 0.16), f.at(b, floor, d + 0.16), f.at(b, floor, d - deep), f.at(a, floor, d - deep)], [0, 1, 0]);
    k.poly(SOFFIT, [f.at(a, top, d), f.at(b, top, d), f.at(b, top, d - deep), f.at(a, top, d - deep)], [0, -1, 0]);
  }
  return doors.map(([a, b]) => [a, b, deep - d]);
}
/** Upright walls that stop the skater, following the outline but stepping back into door bays of one wall. `rest` closes the outline from the right end of that wall round to its left end. */
export function ground(k: Kit, f: Elevation, bays: [number, number, number][], rest: P[], y0: number, y1: number) {
  if (k.far) return;
  const line = [f.left, ...[...bays].sort((a, b) => a[0] - b[0]).flatMap(([a, b, d]) => [f.plan(a, 0), f.plan(a, -d), f.plan(b, -d), f.plan(b, 0)]), f.right, ...rest];
  k.block(line, y0, y1, 'concrete', false);
}

/** Cloth awning: straight, or `round` like a quarter barrel. `y` is where it meets the wall. */
export function awning(f: Elevation, s0: number, s1: number, y: number, out: number, drop: number, cloth: Mat, o: { round?: boolean; valance?: number } = {}) {
  const k = f.kit, v = o.valance ?? 0.24, n = o.round ? (k.far ? 2 : 6) : 1;
  const line = Array.from({ length: n + 1 }, (_, i): P => { const t = (i / n) * (Math.PI / 2); return o.round ? [out * Math.sin(t), y - drop + drop * Math.cos(t)] : [(out * i) / n, y - (drop * i) / n]; });
  for (let i = 0; i < n; i++) {
    const [p, q] = [line[i], line[i + 1]], pts = [f.at(s0, q[1], q[0]), f.at(s1, q[1], q[0]), f.at(s1, p[1], p[0]), f.at(s0, p[1], p[0])];
    k.poly(cloth, pts, f.way(0, 1, 0.3));
    if (!k.far) small(k, () => k.poly(cloth, pts.map((e): V => [e[0], e[1] - 0.02, e[2]]), f.way(0, -1, -0.3)));
  }
  const end = line[n];
  for (const dir of [1, -1]) k.poly(cloth, [f.at(s0, end[1] - v, end[0]), f.at(s1, end[1] - v, end[0]), f.at(s1, end[1], end[0]), f.at(s0, end[1], end[0])], f.way(0, 0, dir));
  if (k.far) return;
  for (const s of [s0, s1]) for (const dir of [1, -1]) k.poly(cloth, [f.at(s, end[1], 0), ...line.map((p) => f.at(s, p[1], p[0]))].filter((_, i) => i || o.round || drop > 0.01), f.way(dir, 0, 0));
}

/** Projecting cornice along a line of plan points, left to right as seen from outside. `tall` is its height, `out` how far it stands out. */
export function cornice(k: Kit, m: Mat, path: P[], closed: boolean, y: number, tall: number, out: number) {
  k.sweep(m, path, closed, [[0, y], [out * 0.18, y + tall * 0.04], [out * 0.2, y + tall * 0.34], [out * 0.55, y + tall * 0.42], [out * 0.62, y + tall * 0.6], [out * 0.92, y + tall * 0.68], [out, y + tall * 0.95], [out * 0.96, y + tall], [0, y + tall + 0.02]]);
}
export function brackets(f: Elevation, s0: number, s1: number, y: number, high: number, out: number, every: number, m: Mat, wide = 0.12) {
  const k = f.kit, n = Math.max(1, Math.round((s1 - s0) / every));
  if (k.far) return;
  small(k, () => { for (let i = 0; i <= n; i++) { const s = s0 + wide / 2 + ((s1 - s0 - wide) * i) / n; f.bar(m, s - wide / 2, s + wide / 2, y, y + high, 0, out * 0.7); f.bar(m, s - wide / 2, s + wide / 2, y + high * 0.45, y + high, 0, out); } });
}
/** Row of small brick teeth. */
export function teeth(f: Elevation, s0: number, s1: number, y: number, m: Mat, high = 0.16, out = 0.07, every = 0.48) {
  if (!f.kit.far) small(f.kit, () => { const n = Math.round((s1 - s0) / every); for (let i = 0; i < n; i++) { const s = s0 + ((s1 - s0) * (i + 0.25)) / n; f.bar(m, s, s + (s1 - s0) / n / 2, y, y + high, 0, out); } });
}

/** Sloping plate: a roof seen from above and below, with a board round its edge. */
export function slab(k: Kit, m: Mat, edge: Mat, pts: V[], thick = 0.16) {
  k.poly(m, pts, [0, 1, 0]);
  if (k.far) return;
  const low = pts.map((p): V => [p[0], p[1] - thick, p[2]]), c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[2] / pts.length], [0, 0]);
  k.poly(edge, low, [0, -1, 0]);
  small(k, () => pts.forEach((p, i) => { const j = (i + 1) % pts.length, q = pts[j]; k.poly(edge, [low[i], low[j], q, p], [(p[0] + q[0]) / 2 - c[0], 0, (p[2] + q[2]) / 2 - c[1]]); }));
}
/** Gabled roof with its ridge along `b` or `a`: `at` is the ridge line, each side is [distance to the eave edge, height there]. */
export function gable(k: Kit, m: Mat, edge: Mat, ridge: 'a' | 'b', from: number, to: number, at: number, top: number, less: P, more: P, thick = 0.16) {
  const q = (u: number, v: number, y: number): V => (ridge === 'a' ? [u, y, v] : [v, y, u]);
  for (const [s, [d, y]] of [[-1, less], [1, more]] as [number, P][]) slab(k, m, edge, [q(from, at, top), q(to, at, top), q(to, at + s * d, y), q(from, at + s * d, y)], thick);
}
/** Level roof with a low wall round it. */
export function flat(k: Kit, roof: Mat, wall: Mat, cap: Mat, outline: P[], y: number | ((p: P) => number), up = 0.4, open: number[] = []) {
  const at = typeof y === 'number' ? () => y : y;
  k.poly(roof, outline.map((p): V => [p[0], at(p), p[1]]), [0, 1, 0]);
  if (k.far || !up) return;
  const n = outline.length, inner = inset(outline, 0.28);
  outline.forEach((p, i) => {
    if (open.includes(i)) return;
    const j = (i + 1) % n, q = outline[j], pi = inner[i], qi = inner[j], c: V = [(p[0] + q[0]) / 2 - (pi[0] + qi[0]) / 2, 0, (p[1] + q[1]) / 2 - (pi[1] + qi[1]) / 2];
    k.poly(cap, [[p[0], at(p) + up, p[1]], [q[0], at(q) + up, q[1]], [qi[0], at(q) + up, qi[1]], [pi[0], at(p) + up, pi[1]]], [0, 1, 0]);
    k.poly(wall, [[pi[0], at(p) - 0.02, pi[1]], [qi[0], at(q) - 0.02, qi[1]], [qi[0], at(q) + up, qi[1]], [pi[0], at(p) + up, pi[1]]], [-c[0], 0, -c[2]]);
  });
}
/** Outline moved inward by `d`, for square corners. */
export function inset(p: P[], d: number): P[] {
  const n = p.length, s = Math.sign(p.reduce((t, a, i) => { const b = p[(i + 1) % n]; return t + a[0] * b[1] - b[0] * a[1]; }, 0));
  const nor = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-(b[1] - a[1]) / l) * s, ((b[0] - a[0]) / l) * s]; };
  return p.map((b, i) => { const u = nor(p[(i + n - 1) % n], b), v = nor(b, p[(i + 1) % n]), k = d / Math.max(0.3, 1 + u[0] * v[0] + u[1] * v[1]); return [b[0] + (u[0] + v[0]) * k, b[1] + (u[1] + v[1]) * k]; });
}

/** Row of solar panels: `n` side by side from one plan point along a unit direction, rising towards its left. */
export function solar(k: Kit, from: P, dir: P, n: number, wide: number, deep: number, y: number, rise: number) {
  const up: P = [dir[1], -dir[0]], at = (s: number, d: number, h: number): V => [from[0] + dir[0] * s + up[0] * d, y + h, from[1] + dir[1] * s + up[1] * d], len = n * wide;
  k.poly(PANEL, [at(0, 0, 0), at(len, 0, 0), at(len, deep, rise), at(0, deep, rise)], [0, 1, 0]);
  if (k.far) return;
  k.poly(GALV, [at(0, 0, -0.02), at(len, 0, -0.02), at(len, deep, rise - 0.02), at(0, deep, rise - 0.02)], [0, -1, 0]);
  small(k, () => {
    const e = 0.02, line = (s0: number, s1: number, d0: number, d1: number) => k.poly(STEEL, [at(s0, d0, (rise * d0) / deep + e), at(s1, d0, (rise * d0) / deep + e), at(s1, d1, (rise * d1) / deep + e), at(s0, d1, (rise * d1) / deep + e)], [0, 1, 0]);
    for (let i = 0; i <= n; i++) line(Math.max(0, i * wide - 0.02), Math.min(len, i * wide + 0.02), 0, deep);
    line(0, len, 0, 0.04); line(0, len, deep - 0.04, deep); line(0, len, deep / 2 - 0.012, deep / 2 + 0.012);
  });
}
/** Rooftop air unit with a fan on top. */
export function unit(k: Kit, a: number, b: number, wa: number, wb: number, y: number, h: number, m: Mat = STEEL) {
  k.box(m, a - wa / 2, a + wa / 2, b - wb / 2, b + wb / 2, y + 0.15, y + h);
  if (k.far) return;
  small(k, () => {
    k.box(GALV, a - wa / 2 + 0.1, a + wa / 2 - 0.1, b - wb / 2 + 0.1, b + wb / 2 - 0.1, y, y + 0.15, { top: false });
    k.lathe(DARK, a, b, [[Math.min(wa, wb) * 0.36, y + h], [Math.min(wa, wb) * 0.36, y + h + 0.06], [0, y + h + 0.06]], 10, false);
    for (const [f, l] of [[face(k, 'south', b + wb / 2, a - wa / 2, a + wa / 2), wa], [face(k, 'west', a - wa / 2, b - wb / 2, b + wb / 2), wb]] as [Elevation, number][]) for (let i = 0; i < 3; i++) f.bar(GALV, l * 0.15, l * 0.85, y + h * (0.35 + i * 0.18), y + h * (0.35 + i * 0.18) + 0.06, 0, 0.02);
  });
}
export function vent(k: Kit, a: number, b: number, y: number, h = 0.6, r = 0.09) { if (!k.far) small(k, () => k.lathe(GALV, a, b, [[r, y], [r, y + h], [r * 1.7, y + h], [r * 1.7, y + h + 0.1], [0, y + h + 0.14]], 7)); }
export function chimney(k: Kit, m: Mat, cap: Mat, a: number, b: number, wa: number, wb: number, y0: number, y1: number) {
  k.box(m, a - wa / 2, a + wa / 2, b - wb / 2, b + wb / 2, y0, y1 - 0.15, { top: k.far ? cap : false });
  if (!k.far) { k.box(cap, a - wa / 2 - 0.06, a + wa / 2 + 0.06, b - wb / 2 - 0.06, b + wb / 2 + 0.06, y1 - 0.15, y1, { bottom: true }); small(k, () => k.lathe(DARK, a, b, [[0.13, y1], [0.13, y1 + 0.01], [0, y1 + 0.01]], 6)); }
}
/** Small lamp on the wall over a shop sign. */
export function lamp(f: Elevation, s: number, y: number) {
  if (!f.kit.far) small(f.kit, () => { f.bar(DARK, s - 0.02, s + 0.02, y, y + 0.04, 0, 0.42); f.kit.lathe(DARK, ...f.plan(s, 0.42), [[0.13, y - 0.12], [0.03, y + 0.05], [0, y + 0.06]], 7); });
}
/** Long sign board with a raised edge. No lettering. */
export function board(f: Elevation, s0: number, s1: number, y0: number, y1: number, m: Mat, edge: Mat) {
  if (f.kit.far) return f.sheet(m, quad(s0, y0, s1, y1), 0.05, []);
  f.bar(m, s0, s1, y0, y1, 0, 0.06);
  small(f.kit, () => { const e = 0.05; for (const [a, b, c, d] of [[s0, s1, y0, y0 + e], [s0, s1, y1 - e, y1], [s0, s0 + e, y0, y1], [s1 - e, s1, y0, y1]]) f.bar(edge, a, b, c, d, 0.06, 0.085); });
}
export const downpipe = (f: Elevation, s: number, y0: number, y1: number, m: Mat = GALV) => { if (!f.kit.far) small(f.kit, () => f.kit.lathe(m, ...f.plan(s, 0.09), [[0.05, y0], [0.05, y1]], 6)); };
/** Corner boards for clapboard walls. */
export const corners = (f: Elevation, y0: number, y1: number, m: Mat, wide = 0.14) => { if (!f.kit.far) small(f.kit, () => { f.bar(m, 0, wide, y0, y1, 0, 0.03); f.bar(m, f.length - wide, f.length, y0, y1, 0, 0.03); }); };

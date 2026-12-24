import { arched, Elevation, GLASS, Kit, mat, quad, type P } from './masonry';
import type { Landmark } from './types';

const STONE = mat('stoneWall', '#cfccc2'), DRESSED = mat('trim', '#cbc8be'), SLATE = mat('slateRoof', '#6b737c'), WOOD = mat('trim', '#8d877b'), DARK = mat('trim', '#33302c'), LEAD = mat('flatRoof', '#8f9396');

const FOOT = -5.2, EAVE = 11.65;
/** Main range, and the outer walls of the two wings that reach towards Main Street. */
const N = -5.25, S = 5.1, W = -0.55, E = 46.4, NN = -9.75;
const WEST: P = [W, 9.55], EAST: P = [36.5, E], RIDGE = 0.1;
/** Sills of the three main rows of windows. */
const ROWS = [3.0, 5.95, 8.98];

/** Morgan Hall (1882): pale rock-faced stone with curved gables. */
export const morgan: Landmark = {
  osmId: '214110800', name: 'Morgan Hall',
  build(ctx) {
    const k = new Kit(ctx, -91.08, 89.32, 15);
    north(k);
    ends(k);
    south(k);
    roofs(k);
    chimneys(k);
    k.block([[W, N], [E, N], [E, S], [W, S]], FOOT, EAVE);
    for (const [a, b] of [WEST, EAST]) k.block([[a, NN], [b, NN], [b, N], [a, N]], FOOT, EAVE);
    return k.finish();
  },
};

const small = (k: Kit, draw: () => void) => { const c = k.casts; k.casts = false; draw(); k.casts = c; };

/** Curved gable above the eaves: half its outline from the foot (at `half` from the middle) to the crown. */
function curve(half: number, y0: number, top: number, n: number): P[] {
  const u = half / 5.15, v = (top - y0) / 6.05, at = (d: number, y: number): P => [d * u, y0 + y * v], out: P[] = [at(5.15, 0), at(5.15, 0.3)];
  for (let i = 0; i <= n; i++) { const t = (i * Math.PI) / 2 / n; out.push(at(3.5 + 1.45 * Math.cos(t), 0.35 + 1.75 * Math.sin(t))); }
  out.push(at(3.5, 2.32), at(3.3, 2.32));
  for (let i = 1; i <= 2 * n; i++) { const t = i / (2 * n), e = t * Math.PI; out.push(at(3.3 - 1.75 * (t + Math.sin(2 * e) / 9), 2.32 + 2.3 * ((1 - Math.cos(e)) / 2))); }
  out.push(at(1.55, 4.85), at(1.2, 4.85));
  for (let i = 1; i <= n; i++) { const t = (i * Math.PI) / 2 / n; out.push(at(1.2 * Math.cos(t), 4.85 + 1.2 * Math.sin(t))); }
  return out;
}
/** Outline of a wall that ends in a curved gable centred on `c`. */
function gable(f: Elevation, c: number, half: number, top: number, foot = FOOT) {
  const k = f.kit, right = curve(half, EAVE, top, k.far ? 1 : 5), left = [...right].slice(0, -1).reverse().map(([d, y]): P => [-d, y]), line = [...right, ...left].map(([d, y]): P => [c + d, y]);
  f.sheet(STONE, [[c - half, foot], [c + half, foot], ...line]);
  // The back of the gable and its thick coping.
  k.poly(STONE, line.map((p) => f.at(p[0], p[1], -0.45)), f.way(0, 0, -1));
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i];
    k.poly(DRESSED, [f.at(p[0], p[1], 0.1), f.at(q[0], q[1], 0.1), f.at(q[0], q[1], -0.5), f.at(p[0], p[1], -0.5)], f.way(q[1] - p[1], p[0] - q[0] + 1e-4, 0));
  }
  f.strip(DRESSED, line.map(([s, y]): P => [s + (s > c ? -0.12 : s < c ? 0.12 : 0), y - 0.09]), 0.24, 0, 0.1);
  if (!k.far) for (const s of [-1, 1]) f.bar(DRESSED, Math.min(c + s * (half + 0.1), c + s * (half - 0.45)), Math.max(c + s * (half + 0.1), c + s * (half - 0.45)), EAVE - 0.35, EAVE + 0.02, 0, 0.14);
}

/** Window of dark wood behind a stone reveal, in upright lights under a row of short ones. */
function lights(f: Elevation, c: number, y: number, w: number, h: number, n: number, cross = true) {
  const k = f.kit;
  if (k.far) return f.sheet(GLASS, quad(c - w / 2, y, c + w / 2, y + h), 0.04, []);
  const hole = quad(c - w / 2, y, c + w / 2, y + h);
  f.holes.push(hole);
  f.band(DRESSED, hole, 0, -0.24);
  f.sheet(GLASS, hole, -0.24, []);
  const bar = (a: number, b: number, u: number, v: number) => f.bar(WOOD, a, b, u, v, -0.24, -0.15);
  small(k, () => {
    for (let i = 0; i <= n; i++) { const s = c - w / 2 + (w * i) / n, e = i === 0 ? 0 : i === n ? -0.09 : -0.045; bar(s + e, s + e + 0.09, y, y + h); }
    for (const v of [y, y + h - 0.08, ...(cross ? [y + h * 0.66] : [y + h * 0.5])]) bar(c - w / 2 + 0.09, c + w / 2 - 0.09, v, v + 0.08);
  });
  f.bar(DRESSED, c - w / 2 - 0.15, c + w / 2 + 0.15, y - 0.17, y, 0, 0.09);
  f.bar(DRESSED, c - w / 2 - 0.2, c + w / 2 + 0.2, y + h, y + h + 0.26, 0, 0.03);
}
function bands(f: Elevation) { if (!f.kit.far) for (const y of [8.2, 8.75]) f.mould(DRESSED, 0, f.length, [[0, y - 0.02], [0.05, y], [0.09, y + 0.08], [0, y + 0.13]]); }
/** Arched cellar window, left out where the ground stands too high. */
function cellar(f: Elevation, c: number) {
  const k = f.kit, g = k.ground(...f.plan(c, 0.3)), y = Math.max(g + 0.15, 0);
  if (k.far || y > 1.4) return;
  const loop = arched(c, 0.8, y, y + 0.6, 0.35, 'round', 4);
  f.holes.push(loop); f.band(DRESSED, loop, 0, -0.2); f.sheet(GLASS, loop, -0.2, []);
}

function north(k: Kit) {
  // West wing: two broad windows on each floor, one in the gable and a slot above it.
  for (const [a0, a1] of [WEST, EAST]) {
    const west = a0 === W, f = k.wall([a1, NN], [a0, NN]), c = f.length / 2;
    if (west) { for (const y of ROWS) for (const q of [-1.75, 1.0]) lights(f, c + q, y, 1.55, 1.75, 3); lights(f, c, 12.0, 1.5, 1.35, 2); lights(f, c, 14.9, 0.3, 1.2, 1, false); }
    else {
      for (const y of ROWS) for (const q of [-2.9, -2.0, 2.0, 2.9]) if (y > 8 || Math.abs(q) < 2.5) lights(f, c + q, y, y > 8 ? 0.6 : 0.8, 1.7, 1);
      for (const q of [-1.9, 1.9]) { lights(f, c + q, 12.0, 0.6, 1.35, 1, false); cellar(f, c + q); }
      // A chimney runs up the middle of this gable.
      k.prism(STONE, [f.plan(c - 0.75, 0.5), f.plan(c + 0.75, 0.5), f.plan(c + 0.75, -0.7), f.plan(c - 0.75, -0.7)], FOOT, 19.2);
      k.prism(DRESSED, [f.plan(c - 0.85, 0.6), f.plan(c + 0.85, 0.6), f.plan(c + 0.85, -0.8), f.plan(c - 0.85, -0.8)], 19.2, 19.42, { bottom: true });
    }
    gable(f, c, f.length / 2, 17.75);
    if (!k.far) bands(f);
    // Sides of the wing that look into the court.
    const g = west ? k.wall([a1, N], [a1, NN]) : k.wall([a0, NN], [a0, N]);
    for (const y of ROWS) lights(g, g.length / 2, y, 1.5, 1.75, 3);
    cellar(g, g.length / 2);
    g.sheet(STONE, quad(0, FOOT, g.length, EAVE));
    bands(g);
  }
  // The court: a middle gable between two doorways.
  const x0 = WEST[1], x1 = EAST[0], f = k.wall([x1, N], [x0, N]), at = (a: number) => x1 - a, c = at(22.6), half = 4.9;
  for (const y of ROWS) { for (const a of [10.75, 16.3, 29.2, 32.7, 35.2]) lights(f, at(a), y, 1.15, 1.7, 2); for (const q of [-1.65, 1.65]) lights(f, c + q, y, 1.4, 1.7, 3); }
  for (const q of [-1.65, 1.65]) { lights(f, c + q, 12.2, 0.65, 1.5, 1, false); cellar(f, c + q); }
  for (const a of [32.7, 35.2, 16.3]) cellar(f, at(a));
  for (const [a, y] of [[13.6, 0.75], [27.6, 0.05]] as P[]) doorway(k, f, at(a), y);
  if (!k.far) for (const a of [13.6, 27.6]) { const o = Array.from({ length: 14 }, (_, i): P => [at(a) + 0.3 * Math.cos((i * Math.PI) / 7), 10.2 + 0.45 * Math.sin((i * Math.PI) / 7)]); f.holes.push(o); f.band(DRESSED, o, 0, -0.2); f.sheet(GLASS, o, -0.2, []); }
  const all = f.holes.splice(0), split = [c - half, c + half], part = (a: number, b: number) => { f.holes.push(...all.filter((h) => h[0][0] > a && h[0][0] < b)); };
  part(0, split[0]); f.sheet(STONE, quad(0, FOOT, split[0], EAVE));
  part(...(split as P)); gable(f, c, half, 17.2);
  part(split[1], f.length); f.sheet(STONE, quad(split[1], FOOT, f.length, EAVE));
  bands(f);
}

function doorway(k: Kit, f: Elevation, c: number, y: number) {
  if (k.far) return f.sheet(DARK, quad(c - 0.6, y, c + 0.6, y + 2.6), 0.04, []);
  const hole = quad(c - 0.62, y, c + 0.62, y + 2.6);
  f.holes.push(hole);
  f.band(DRESSED, hole, 0, -0.4);
  f.sheet(DARK, hole, -0.4, []);
  small(k, () => { for (const s of [-1, 1]) for (const [a, b] of [[0.2, 1.1], [1.25, 2.4]]) f.bar(WOOD, c + s * 0.3 - 0.22, c + s * 0.3 + 0.22, y + a, y + b, -0.4, -0.36); });
  f.bar(DRESSED, c - 1.0, c + 1.0, y + 2.6, y + 3.0, 0, 0.1);
  f.bar(DRESSED, c - 1.15, c + 1.15, y + 3.0, y + 3.2, 0, 0.24);
  // Stair window: slim lights between little columns.
  for (const q of [-0.42, 0, 0.42]) { const l = arched(c + q, 0.28, 4.7, 6.2, 0.14, 'round', 4); f.holes.push(l); f.band(DRESSED, l, 0, -0.24); f.sheet(GLASS, l, -0.24, []); }
  const [a, b] = f.plan(c, 0), g = Math.min(k.ground(a, b - 1.4), y - 0.17), n = Math.max(1, Math.round((y - g) / 0.17));
  k.box(DRESSED, a - 1.1, a + 1.1, b - 0.9, b, FOOT, y, { solid: 'concrete' });
  k.steps(DRESSED, [a, b - 0.9], [0, -1], 2.2, y, n, (y - g) / n, 0.32);
}

function ends(k: Kit) {
  for (const west of [true, false]) {
    const f = west ? k.wall([W, NN], [W, S]) : k.wall([E, S], [E, NN]), at = (b: number) => (west ? b - NN : S - b), c = at(-0.1), half = 5.15;
    for (const y of ROWS) {
      for (const b of [-7.9, -6.4]) lights(f, at(b), y, west ? 0.62 : 0.8, 1.75, 1, !west);
      // Towards Spring Street: three lights, a broad window and a small one set higher.
      if (!west) { lights(f, at(-1.5), y, 1.0, 1.75, 1); lights(f, at(-3.7), y + 0.45, 0.6, 1.15, 1, false); lights(f, at(1.9), y, 1.6, 1.75, 3); continue; }
      if (y > 4) lights(f, at(-1.8), y, 0.68, 1.75, 1, false);
      lights(f, at(1.9), y, 1.1, 1.75, 2);
    }
    for (const b of [-1.8, 1.9]) lights(f, at(b), 11.7, 0.62, 1.45, 1, false);
    { const d = west ? -1.8 : -1.5, g = k.ground(west ? W - 0.3 : E + 0.3, d) + 0.12; if (!k.far) { const h = quad(at(d) - 0.5, g, at(d) + 0.5, Math.min(g + 2.3, 2.6)); f.holes.push(h); f.band(DRESSED, h, 0, -0.35); f.sheet(DARK, h, -0.35, []); } }
    if (!west) for (const b of [-7.9, -6.4, 1.9]) cellar(f, at(b));
    const all = f.holes.splice(0), low = west ? [0, c - half] : [c + half, f.length];
    f.holes.push(...all.filter((h) => h[0][0] > low[0] && h[0][0] < low[1])); f.sheet(STONE, quad(low[0], FOOT, low[1], EAVE));
    f.holes.push(...all.filter((h) => !(h[0][0] > low[0] && h[0][0] < low[1]))); gable(f, c, half, 17);
    bands(f);
    if (!k.far) { f.bar(DARK, low[0], low[1], EAVE - 0.12, EAVE + 0.05, 0, 0.32); k.lathe(west ? DRESSED : mat('trim', '#4a3029'), ...f.plan(west ? low[1] - 0.05 : low[0] + 0.05, 0.1), [[0.06, 0], [0.06, 11.4]], 6); }
  }
}

/** Peaks of the hipped dormers on the south slope: place, height, half width. */
const PEAKS: [number, number, number][] = [[4.6, 14.75, 1.4], [9.1, 14.8, 1.4], [14.4, 14.85, 1.4], [18.6, 15.55, 2], [25.6, 15.55, 2], [30.3, 14.85, 1.4], [34.6, 14.85, 1.4], [38.9, 14.8, 1.4]];
function south(k: Kit) {
  const f = k.wall([W, S], [E, S]);
  for (let i = 0; i < 16; i++) { const a = 1.4 + i * 2.88; if (a > 10 && a < 13.6) continue; for (const y of ROWS) lights(f, a - W, y, 1.1, 1.7, 2); if (i % 2) cellar(f, a - W); }
  f.sheet(STONE, quad(0, FOOT, f.length, EAVE));
  bands(f);
  for (const [a, y, h] of PEAKS) {
    const g = k.wall([a - h + 0.2, S - 0.05], [a + h - 0.2, S - 0.05]), w = g.length, m = w / 2, e = 13.95, out = S + 0.3, tip = out - h * 1.45, back = 0.4;
    if (!k.far) lights(g, m, 11.95, w - 0.7, 1.6, h > 1.5 ? 3 : 2, false);
    g.sheet(SLATE, quad(0, EAVE - 0.1, w, e));
    k.poly(SLATE, [[a - h, e, out], [a + h, e, out], [a, y, tip]], [0, 1, 1]);
    k.poly(DARK, [[a - h, e - 0.18, out], [a + h, e - 0.18, out], [a + h, e, out], [a - h, e, out]], [0, 0, 1]);
    for (const s of [-1, 1]) {
      const x = a + s * h, r = a + s * (h - 0.2);
      k.poly(SLATE, [[a, y, tip], [x, e, out], [x, e, 1.9], [a, y, back]], [s, 1, 0]);
      k.poly(DARK, [[x, e - 0.18, out], [x, e, out], [x, e, 2.2], [x, e - 0.18, 2.2]], [s, 0, 0]);
      k.poly(SLATE, [[r, EAVE, S - 0.05], [r, e, S - 0.05], [r, e, 2.2]], [s, 0, 0]);
    }
  }
}

function roofs(k: Kit) {
  const top = 15.75, bn = N - 0.42, bs = S + 0.45, half = 0.35, low = 11.72, x0 = W + 0.4, x1 = E - 0.4;
  k.poly(SLATE, [[x0, low, bn], [x1, low, bn], [x1, top, RIDGE - half], [x0, top, RIDGE - half]], [0, 1, -1]);
  k.poly(SLATE, [[x0, low, bs], [x1, low, bs], [x1, top, RIDGE + half], [x0, top, RIDGE + half]], [0, 1, 1]);
  k.poly(LEAD, [[x0, top, RIDGE - half], [x1, top, RIDGE - half], [x1, top, RIDGE + half], [x0, top, RIDGE + half]], [0, 1, 0]);
  for (const [y, b, s] of [[low, bn, -1], [low, bs, 1]]) k.poly(DARK, [[x0, y - 0.24, b], [x1, y - 0.24, b], [x1, y, b], [x0, y, b]], [0, 0, s]);
  for (const [a0, a1] of [WEST, EAST]) {
    const c = a0 === W ? 4.5 : 41.17, ry = a0 === W ? 15.9 : 16.05;
    for (const s of [-1, 1]) {
      const e = (s < 0 ? c - a0 : a1 - c) + 0.38, y = ry - 0.81 * e;
      k.poly(SLATE, [[c, ry, NN + 0.4], [c, ry, 0], [c + s * e, y, 0], [c + s * e, y, NN + 0.4]], [s, 1, 0]);
      k.poly(DARK, [[c + s * e, y, NN + 0.4], [c + s * e, y, N], [c + s * e, y - 0.22, N], [c + s * e, y - 0.22, NN + 0.4]], [s, 0, 0]);
    }
  }
  // Dormers on the north slope.
  for (const a of [11.2, 14.8, 30.6, 34.6]) {
    const h = 0.85, y = 13.85, front = N + 0.35, f = k.wall([a + h, front], [a - h, front]);
    lights(f, h, 12.25, 1.0, 1.35, 1, false);
    f.sheet(SLATE, quad(0, 11.8, 2 * h, y));
    for (const s of [-1, 1]) k.poly(SLATE, [[a + s * h, 11.9, front], [a + s * h, y, front], [a + s * h, y, -2.4]], [s, 0, 0]);
    k.poly(SLATE, [[a - h - 0.2, y - 0.05, front - 0.3], [a + h + 0.2, y - 0.05, front - 0.3], [a + 0.35, 14.82, -3.2], [a - 0.35, 14.82, -3.2]], [0, 1, -1]);
    k.poly(SLATE, [[a - 0.35, 14.82, -3.2], [a + 0.35, 14.82, -3.2], [a + 0.35, 14.85, -1], [a - 0.35, 14.85, -1]], [0, 1, 0]);
    for (const s of [-1, 1]) k.poly(SLATE, [[a + s * (h + 0.2), y - 0.05, front - 0.3], [a + s * 0.35, 14.82, -3.2], [a + s * 0.35, 14.85, -1], [a + s * (h + 0.2), y - 0.05, -2.2]], [s, 1, 0]);
  }
  // Round-headed dormers on the outer slopes of the wings, each with half a cone for a roof.
  for (const s of [-1, 1]) {
    const x = s < 0 ? 1.0 : 44.9, b = -7.1, r = 1.35, f = s < 0 ? k.wall([x - 1.25, b - 0.45], [x - 1.25, b + 0.45]) : k.wall([x + 1.25, b + 0.45], [x + 1.25, b - 0.45]);
    k.lathe(SLATE, x, b, [[1.25, 11.8], [1.25, 13.75]], k.far ? 6 : 14);
    k.lathe(SLATE, x, b, [[1.2, 13.7], [r + 0.3, 13.7], [r - 0.35, 14.3], [0.5, 14.8], [0, 14.98]], 14);
    k.poly(SLATE, [[x, 14.95, b], [x - s * 1.6, 14.95, b], [x - s * 1.6, 13.7, b - r], [x, 13.7, b - r]], [0, 1, -1]);
    k.poly(SLATE, [[x, 14.95, b], [x - s * 1.6, 14.95, b], [x - s * 1.6, 13.7, b + r], [x, 13.7, b + r]], [0, 1, 1]);
    if (!k.far) { f.sheet(GLASS, quad(0, 12.2, 0.9, 13.55), 0.03, []); small(k, () => { for (const [p, q, u, v] of [[0, 0.07, 12.2, 13.55], [0.83, 0.9, 12.2, 13.55], [0, 0.9, 12.85, 12.92], [0, 0.9, 13.48, 13.55]]) f.bar(WOOD, p, q, u, v, 0.03, 0.08); }); k.lathe(DRESSED, x, b, [[0.05, 14.9], [0.05, 15.3], [0.12, 15.4], [0, 15.52]], 8); }
  }
}

function chimneys(k: Kit) {
  const stack = (a0: number, a1: number, b0: number, b1: number, y0: number, y1: number) => {
    k.box(STONE, a0, a1, b0, b1, y0, y1 - 0.22, { top: false });
    k.box(DRESSED, a0 - 0.1, a1 + 0.1, b0 - 0.1, b1 + 0.1, y1 - 0.22, y1, { bottom: true });
  };
  for (const [a, b] of [[11.6, -0.2], [22.8, 0.1], [33.7, 0]]) stack(a - 0.55, a + 0.55, b - 1.75, b + 1.75, 13, 18.55);
  // The broad stack that stands against the south wall, and two slim ones.
  stack(10.9, 13.0, 3.9, 6.5, FOOT, 18.45);
  k.block([[10.9, 5], [13, 5], [13, 6.5], [10.9, 6.5]], FOOT, 18.4);
  stack(2.0, 3.6, 4.0, 5.3, 11, 16.0);
  stack(41.2, 42.8, 4.0, 5.3, 11, 16.0);
  stack(8.2, 9.2, -7.0, -5.4, 12, 16.0);
}

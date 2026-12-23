import { Elevation, Kit, mat, quad, type Mat, type P, type V } from './masonry';
import type { Landmark } from './types';

const BRICK = mat('brickWall', '#7d4a41'), STONE = mat('trim', '#d2c9b6'), SLATE = mat('slateRoof', '#5c5d5a'), LEAD = mat('flatRoof', '#93928c'), COPPER = mat('trim', '#789a8b');
const SASH = mat('trim', '#9fb0a6'), OAK = mat('trim', '#a56a2e'), DARK = mat('trim', '#2b2b2a'), IRON = mat('trim', '#1d1f20'), GRANITE = mat('trim', '#c3bdb0');
const CUT = mat('trim', '#978c78'), MARBLE = mat('trim', '#e4e4e0'), POLE = mat('trim', '#dcdedd'), GOLD = mat('trim', '#c99b3a'), RED = mat('trim', '#a02734'), BLUE = mat('trim', '#27315c'), CLOTH = mat('trim', '#ece9e4');

const FOOT = -2.4, FLOOR = 1.63, MID = -9.45;
/** Half widths: hall, corner pavilions, portico columns. */
const HALL = 9.4, PAV = 11.75;
const EAVE = 13.45;

/** Chapin Hall, 1912: brick concert hall behind a six-columned portico that faces south. */
export const chapin: Landmark = {
  osmId: '214110791', name: 'Chapin Hall',
  build(ctx) {
    const k = new Kit(ctx, -45.5, -151, 14.928);
    portico(k);
    front(k);
    sides(k);
    roof(k);
    forecourt(k);
    return k.finish();
  },
};

const cornice: P[] = [[0, 12.35], [0.06, 12.4], [0.06, 12.85], [0.16, 12.95], [0.22, 13.12], [0.78, 13.16], [0.8, 13.32], [0.95, 13.48], [0.95, 13.58], [0, 13.62]];
const plinth: P[] = [[0.14, FOOT], [0.14, 1.35], [0.08, 1.5], [0, 1.6]];
const course = (y: number): P[] => [[0, y - 0.18], [0.07, y - 0.18], [0.07, y + 0.12], [0, y + 0.18]];

/** Corinthian column: attic base, slightly swelling shaft, two rows of leaves and a square top slab. */
function column(k: Kit, a: number, b: number, y0: number, y1: number, r = 0.47) {
  if (k.far) return k.lathe(STONE, a, b, [[r, y0], [r * 0.86, y1]], 6);
  const cap = y1 - 1.1;
  k.box(STONE, a - r * 1.42, a + r * 1.42, b - r * 1.42, b + r * 1.42, y0, y0 + 0.2);
  k.lathe(STONE, a, b, [[r * 1.36, y0 + 0.2], [r * 1.42, y0 + 0.28], [r * 1.34, y0 + 0.36], [r * 1.16, y0 + 0.4], [r * 1.14, y0 + 0.47], [r * 1.24, y0 + 0.53], [r * 1.2, y0 + 0.6], [r, y0 + 0.66], [r, y0 + 3.2], [r * 0.955, y0 + 5.6], [r * 0.86, cap - 0.1], [r * 0.96, cap - 0.06], [r * 0.96, cap], [r * 0.84, cap], [r * 0.88, cap + 0.6], [r * 1.14, y1 - 0.14]], 18);
  const w = r * 1.26;
  k.box(STONE, a - w, a + w, b - w, b + w, y1 - 0.14, y1, { bottom: true });
  k.casts = false;
  for (const [n, turn, y, h, s] of [[8, 0, cap + 0.02, 0.42, 0.17], [8, Math.PI / 8, cap + 0.05, 0.72, 0.16]] as const) for (let i = 0; i < n; i++) {
    const t = turn + (i * Math.PI * 2) / n, d: P = [Math.cos(t), Math.sin(t)], u: P = [-d[1], d[0]];
    const at = (o: number, e: number, v: number): V => [a + d[0] * o + u[0] * e, v, b + d[1] * o + u[1] * e], q = r * 0.93;
    k.poly(STONE, [at(q, -s, y), at(q, s, y), at(q + 0.05, s, y + h * 0.8), at(q + 0.05, -s, y + h * 0.8)], [d[0], 0, d[1]]);
    k.poly(STONE, [at(q + 0.05, -s, y + h * 0.8), at(q + 0.05, s, y + h * 0.8), at(q + 0.19, s * 0.6, y + h), at(q + 0.19, -s * 0.6, y + h)], [d[0], -0.6, d[1]]);
    k.poly(STONE, [at(q + 0.05, -s, y + h * 0.8), at(q + 0.05, s, y + h * 0.8), at(q + 0.19, s * 0.6, y + h), at(q + 0.19, -s * 0.6, y + h)], [-d[0], 0.6, -d[1]]);
  }
  for (let i = 0; i < 4; i++) { const t = Math.PI / 4 + (i * Math.PI) / 2; k.lathe(STONE, a + Math.cos(t) * r * 1.5, b + Math.sin(t) * r * 1.5, [[0, y1 - 0.4], [0.12, y1 - 0.3], [0.13, y1 - 0.2], [0.05, y1 - 0.13]], 6); }
  k.casts = true;
}

function portico(k: Kit) {
  const span = 7.95, z = -0.75, back = -4.3, top = 11.25;
  for (let i = 0; i < 6; i++) column(k, MID - span + (i * 2 * span) / 5, z, FLOOR, top);
  for (const s of [-1, 1]) column(k, MID + s * span, -3.35, FLOOR, top);
  const o = 0.47, ring: P[] = [[MID - span - o, back], [MID - span - o, z + o], [MID + span + o, z + o], [MID + span + o, back]];
  // Beam: three stepped bands, plain frieze, cornice with small blocks.
  const beam = (path: P[]) => { for (let i = 1; i < path.length; i++) { const f = k.wall(path[i - 1], path[i]); f.sheet(STONE, quad(0, top, f.length, EAVE)); } };
  beam(ring);
  const inner: P[] = [[MID + span - o, back], [MID + span - o, z - o], [MID - span + o, z - o], [MID - span + o, back]];
  if (!k.far) {
    beam(inner);
    k.poly(STONE, [[MID - span - o, top, z + o], [MID + span + o, top, z + o], [MID + span + o, top, z - o], [MID - span - o, top, z - o]], [0, -1, 0]);
    for (const s of [-1, 1]) k.poly(STONE, [[MID + s * (span - o), top, z - o], [MID + s * (span + o), top, z - o], [MID + s * (span + o), top, back], [MID + s * (span - o), top, back]], [0, -1, 0]);
    k.poly(STONE, [[MID - span, 12.2, back], [MID + span, 12.2, back], [MID + span, 12.2, z], [MID - span, 12.2, z]], [0, -1, 0]);
  }
  for (const [y, d] of [[11.55, 0.04], [11.88, 0.08]]) k.sweep(STONE, ring, false, [[d - 0.04, y], [d, y], [d, y + 0.33]]);
  k.sweep(STONE, ring, false, [[0.08, 12.2], [0.16, 12.26], [0.18, 12.36], [0, 12.38]]);
  k.sweep(STONE, ring, false, cornice.slice(3).map(([d, y]): P => [d, y]));
  dentils(k, ring);
  if (!k.far) carve(k.wall(ring[1], ring[2]), 'CHAPIN HALL', 12.43, 0.4);
  // Pediment.
  const f = k.wall([MID - 9.4, z + o], [MID + 9.4, z + o]), c = 9.4, half = 9.35, y0 = 13.55, y1 = 17.05;
  f.sheet(STONE, [[c - half, y0], [c + half, y0], [c, y1 - 0.15]], 0.02);
  if (!k.far) for (const s of [-1, 1]) for (const [lo, hi, d] of [[-0.62, -0.28, 0.3], [-0.32, -0.02, 0.92]]) { const p: P[] = [[c + s * (half + 0.45), y0 + lo + 0.1], [c + s * (half + 0.45), y0 + hi + 0.1], [c, y1 + 0.12 + hi], [c, y1 + 0.12 + lo]]; f.relief(STONE, s > 0 ? p : [...p].reverse(), 0, d); }
  for (const s of [-1, 1]) k.poly(SLATE, [[MID, y1 + 0.1, z + o + 0.95], [MID, y1 + 0.1, -5.2], [MID + s * (half + 0.5), y0 + 0.08, -5.2], [MID + s * (half + 0.5), y0 + 0.08, z + o + 0.95]], [s, 2, 0]);
  if (!k.far) for (const [a, y] of [[MID, y1 + 0.05], [MID - half, y0 + 0.1], [MID + half, y0 + 0.1]]) k.lathe(COPPER, a, z + o + 0.7, [[0.2, y], [0.2, y + 0.2], [0.05, y + 0.35], [0.16, y + 0.6], [0, y + 0.95]], 6, false);

  // Floor, and broad steps on three sides.
  const n = 8, rise = 0.172, tread = 0.36, w0 = span + 0.95, d0 = 0.35;
  for (let i = 0; i <= n; i++) {
    if (k.far && i % 4) continue;
    const g = i * tread, y = FLOOR - i * rise, out: P[] = [[MID - w0 - g, back], [MID - w0 - g, d0 + g], [MID + w0 + g, d0 + g], [MID + w0 + g, back]];
    if (i === n) break;
    k.prism(GRANITE, out, i === n - 1 ? -0.6 : y - rise - 0.02, y);
    k.block(out, y - rise, y, i ? 'stairs' : 'concrete');
  }
  if (!k.far) for (const x of [-4.77, -1.59, 1.59, 4.77]) k.handrail(IRON, [[MID + x, FLOOR + 0.9, d0 - 0.1], [MID + x, 1.15, d0 + 2.75]], (p) => (p[2] < d0 + 0.3 ? FLOOR : 0.2));
  if (!k.far) { k.ledge('Chapin step', [MID - w0, FLOOR, d0], [MID + w0, FLOOR, d0]); for (const s of [-1, 1]) k.ledge('Chapin step', [MID + s * w0, FLOOR, d0], [MID + s * w0, FLOOR, back]); }
  for (let i = 0; i < 6; i++) { const a = MID - span + (i * 2 * span) / 5; k.block([[a - 0.5, z - 0.5], [a - 0.5, z + 0.5], [a + 0.5, z + 0.5], [a + 0.5, z - 0.5]], FLOOR, top); }
}

/** Strokes of the letters carved in the frieze, on a grid one wide and two high. */
const LETTERS: Record<string, P[][]> = {
  C: [[[1, 1.65], [0.7, 2], [0.3, 2], [0, 1.6], [0, 0.4], [0.3, 0], [0.7, 0], [1, 0.35]]], H: [[[0, 0], [0, 2]], [[1, 0], [1, 2]], [[0, 1], [1, 1]]], A: [[[0, 0], [0.5, 2], [1, 0]], [[0.2, 0.7], [0.8, 0.7]]],
  P: [[[0, 0], [0, 2], [0.7, 2], [1, 1.75], [1, 1.3], [0.7, 1], [0, 1]]], I: [[[0.5, 0], [0.5, 2]]], N: [[[0, 0], [0, 2], [1, 0], [1, 2]]], L: [[[0, 2], [0, 0], [0.9, 0]]],
};
function carve(f: Elevation, text: string, y: number, high: number) {
  const step = high * 1.05, x0 = f.length / 2 - (text.length * step) / 2 + step * 0.2;
  f.kit.casts = false;
  [...text].forEach((ch, i) => { for (const line of LETTERS[ch] ?? []) f.strip(CUT, line.map(([a, b]): P => [x0 + i * step + a * high * 0.5, y + (b * high) / 2]), 0.05, 0.005, 0.01, false); });
  f.kit.casts = true;
}

/** Marble blocks south-east of the steps: middle of each end, taken from the lidar. */
const BLOCKS: [number, number, number, number][] = [
  [6.05, 7.2, 6.5, 9.9], [6.5, 10.3, 6.55, 14.2], [9.4, 10.2, 12.0, 9.4], [13.4, 8.7, 15.2, 9.0], [15.9, 8.4, 16.9, 12.4], [18.2, 15.1, 20.1, 14.0], [6.6, 16.9, 6.7, 21.0],
  [17.9, 23.4, 18.6, 20.4], [20.3, 24.3, 21.0, 21.6], [23.5, 17.6, 24.1, 16.0], [27.1, 17.6, 30.6, 15.2], [31.2, 10.7, 31.4, 13.3], [10.9, 26.0, 11.9, 23.4],
];
/** Flagpole and marble block seats in front. Positions and the pole's height are measured. */
function forecourt(k: Kit) {
  const a = -25.95, b = 32, g = k.ground(a, b), top = 19.1;
  k.lathe(POLE, a, b, [[0.1, g - 0.3], [0.1, g + 1], [0.09, 8], [0.045, top]], 10);
  if (k.far) return;
  k.lathe(GOLD, a, b, [[0, top - 0.02], [0.13, top + 0.1], [0, top + 0.24]], 8);
  k.lathe(STONE, a, b, [[0.4, g - 0.3], [0.4, g + 0.08], [0.1, g + 0.16]], 10);
  k.block([[a - 0.1, b - 0.1], [a - 0.1, b + 0.1], [a + 0.1, b + 0.1], [a + 0.1, b - 0.1]], g, 5);
  // The flag streams away from the pole and droops, in the direction the lidar caught it.
  const n = 9, at = (s: number, v: number): V => { const q = 0.5 * Math.sin(s * 2.2) * (s / 4), d: P = [0.74, 0.67]; return [a + d[0] * s * 0.95 - d[1] * q, top - 0.5 - v - s * 0.3, b + d[1] * s * 0.95 + d[0] * q]; };
  const cloth = (m: Mat, s0: number, s1: number, v0: number, v1: number) => { for (const side of [-1, 1]) k.poly(m, [at(s0, v1), at(s1, v1), at(s1, v0), at(s0, v0)], [0.67 * side, 0, -0.74 * side]); };
  for (let i = 0; i < n; i++) for (let j = 0; j < 13; j++) { const w = 3.8 / n, h = 2.2 / 13, blue = j < 7 && i < 4; cloth(blue ? BLUE : j % 2 ? CLOTH : RED, i * w, (i + 1) * w, j * h, (j + 1) * h); }
  for (const [x0, z0, x1, z1] of BLOCKS) {
    const l = Math.hypot(x1 - x0, z1 - z0), d: P = [(x1 - x0) / l, (z1 - z0) / l], h = 0.38, count = Math.max(1, Math.round(l / 2));
    for (let i = 0; i < count; i++) {
      const p = (i / count) * l + 0.04, q = ((i + 1) / count) * l - 0.04, e = (s: number, w: number): P => [x0 + d[0] * s - d[1] * w, z0 + d[1] * s + d[0] * w];
      const out = [e(p, h), e(q, h), e(q, -h), e(p, -h)], y = Math.max(...out.map((v) => k.ground(...v))) + 0.45;
      k.prism(MARBLE, out, y - 1, y, { solid: 'concrete' });
      for (const w of [h, -h]) k.ledge('Marble block', [e(p, w)[0], y, e(p, w)[1]], [e(q, w)[0], y, e(q, w)[1]]);
    }
  }
}

function dentils(k: Kit, path: P[]) {
  if (k.far) return;
  k.casts = false;
  for (let i = 1; i < path.length; i++) { const f = k.wall(path[i - 1], path[i]); for (let s = 0.12; s < f.length - 0.1; s += 0.44) { f.sheet(STONE, quad(s, 12.9, s + 0.22, 13.13), 0.34, []); k.poly(STONE, [f.at(s, 12.9, 0), f.at(s + 0.22, 12.9, 0), f.at(s + 0.22, 12.9, 0.34), f.at(s, 12.9, 0.34)], [0, -1, 0]); } }
  k.casts = true;
}

/** Wall behind the columns: three doors with arched windows over them in a stone frame, brick to either side. */
function front(k: Kit) {
  const z = -4.3, f = k.wall([MID - PAV, z], [MID + PAV, z]), c = PAV, w = 4.65;
  for (const q of [-3.18, 0, 3.18]) {
    const s = c + q;
    f.sash(s, 7.75, 1.45, 2.05, { frame: SASH, reveal: STONE, deep: 0.3, panes: [5, 6], meet: false, head: 'round', rise: 0.72, lintel: { mat: STONE, high: 0.3, proud: 0.09, key: true } });
    if (k.far) f.sheet(OAK, quad(s - 0.9, FLOOR, s + 0.9, 5.4), 0.04, []);
    else {
      const hole = quad(s - 0.92, FLOOR, s + 0.92, 5.45);
      f.holes.push(hole);
      f.band(STONE, hole, 0, -0.35);
      f.sheet(OAK, hole, -0.35, []);
      k.casts = false;
      f.sheet(DARK, quad(s - 0.88, 4.72, s + 0.88, 5.38), -0.33, []);
      for (let i = 0; i < 6; i++) { const x = s - 0.73 + i * 0.29; f.strip(STONE, [[x - 0.13, 4.76], [x + 0.13, 5.34]], 0.025, -0.33, -0.31, false); f.strip(STONE, [[x + 0.13, 4.76], [x - 0.13, 5.34]], 0.025, -0.33, -0.31, false); }
      f.bar(OAK, s - 0.92, s + 0.92, 4.58, 4.72, -0.35, -0.2);
      for (const e of [-0.46, 0.46]) for (const [a, b] of [[0.15, 0.75], [0.9, 1.75], [1.9, 2.85]]) f.relief(OAK, quad(s + e - 0.32, FLOOR + a, s + e + 0.32, FLOOR + b), -0.35, -0.3);
      f.sheet(DARK, quad(s - 0.012, FLOOR, s + 0.012, 4.58), -0.34, []);
      k.casts = true;
      // Moulded door frame.
      f.relief(STONE, [[s + 1.2, FLOOR], [s + 1.2, 5.78], [s - 1.2, 5.78], [s - 1.2, FLOOR], [s - 0.92, FLOOR], [s - 0.92, 5.45], [s + 0.92, 5.45], [s + 0.92, FLOOR]], 0, 0.09);
    }
  }
  if (k.far) f.sheet(BRICK, quad(0, FOOT, 2 * PAV, 13.4));
  else {
    f.sheet(STONE, quad(c - w, FOOT, c + w, 12.4));
    f.sheet(BRICK, quad(0, FOOT, c - w, 13.4));
    f.sheet(BRICK, quad(c + w, FOOT, 2 * PAV, 13.4));
  }
  f.mould(STONE, 0, c - 8.9, plinth);
  f.mould(STONE, c + 8.9, 2 * PAV, plinth);
  f.mould(STONE, 0, 2 * PAV, course(6.95));
  f.mould(STONE, c - w, c + w, [[0, 6.0], [0.05, 6.02], [0.22, 6.2], [0.24, 6.36], [0, 6.42]]);
  f.mould(STONE, c - w, c + w, [[0, 7.4], [0.12, 7.45], [0.12, 7.6], [0, 7.66]]);
  if (!k.far) {
    for (const q of [-4.77, -1.59, 1.59, 4.77]) {
      const [a, b] = f.plan(c + q, 0.32);
      f.bar(IRON, c + q - 0.04, c + q + 0.04, 3.7, 3.76, 0, 0.3);
      f.bar(IRON, c + q - 0.06, c + q + 0.06, 3.5, 3.95, 0, 0.05);
      k.lathe(IRON, a, b, [[0, 3.72], [0.1, 3.82], [0.17, 4.35], [0.2, 4.38], [0.08, 4.55], [0, 4.7]], 6, false);
    }
    // Shield over the middle door, and flat pilasters answering the end columns.
    f.relief(STONE, [[c - 0.42, 6.75], [c, 6.45], [c + 0.42, 6.75], [c + 0.5, 7.5], [c + 0.35, 7.95], [c, 8.1], [c - 0.35, 7.95], [c - 0.5, 7.5]], 0, 0.2);
    f.relief(STONE, [[c - 0.24, 6.95], [c, 6.75], [c + 0.24, 6.95], [c + 0.26, 7.6], [c, 7.8], [c - 0.26, 7.6]], 0.2, 0.28);
    for (const s of [-1, 1]) { f.bar(STONE, c + s * 7.95 - 0.42, c + s * 7.95 + 0.42, FLOOR, 10.2, 0, 0.16); f.relief(STONE, [[c + s * 7.95 - 0.42, 10.2], [c + s * 7.95 + 0.42, 10.2], [c + s * 7.95 + 0.62, 11.25], [c + s * 7.95 - 0.62, 11.25]], 0, 0.22); }
  }
  f.quoins(STONE, 0, 1, 1.6, 12.3, 0.62, 0.42, 0.5);
  f.quoins(STONE, 2 * PAV, -1, 1.6, 12.3, 0.62, 0.42, 0.5);
}

/** Tall round-headed window over a square one: the hall's side rhythm. No photograph shows it, so it is a likely one. */
function bay(f: Elevation, s: number) {
  f.sash(s, 7.75, 1.45, 2.05, { frame: SASH, reveal: BRICK, deep: 0.22, panes: [4, 6], meet: false, head: 'round', rise: 0.72, sill: STONE, lintel: { mat: STONE, high: 0.28, proud: 0.05, key: true } });
  f.sash(s, 3.1, 1.45, 2.5, { frame: SASH, reveal: BRICK, deep: 0.22, panes: [4, 6], sill: STONE, lintel: { mat: STONE, high: 0.4, splay: 0.14, key: true, proud: 0.03 } });
}

function sides(k: Kit) {
  const s0 = -4.3, s1 = -10.75, n0 = -40.55, n1 = -46.6;
  for (const e of [-1, 1]) {
    const at = (h: number) => MID + e * h, run = (p: P, q: P) => (e < 0 ? k.wall(q, p) : k.wall(p, q));
    const main = run([at(HALL), s1], [at(HALL), n0]);
    for (let i = 0; i < 7; i++) {
      const s = (main.length * (i + 0.5)) / 7, door = e < 0 && i === 3;
      if (door) {
        main.sash(s, 7.75, 1.45, 2.05, { frame: SASH, reveal: BRICK, deep: 0.22, panes: [4, 6], meet: false, head: 'round', rise: 0.72, sill: STONE, lintel: { mat: STONE, high: 0.28, proud: 0.05, key: true } });
        main.sash(s, 1.65, 1.7, 3.1, { frame: OAK, reveal: STONE, deep: 0.3, panes: [2, 4], casing: { mat: STONE, wide: 0.28 } });
      } else bay(main, s);
    }
    const walls: Elevation[] = [main];
    for (const [a, b] of [[s0, s1], [n0, n1]]) { const f = run([at(PAV), a], [at(PAV), b]); bay(f, f.length / 2); f.quoins(STONE, 0, 1, 1.6, 12.3, 0.62, 0.42, 0.5); f.quoins(STONE, f.length, -1, 1.6, 12.3, 0.62, 0.42, 0.5); walls.push(f); }
    walls.push(run([at(PAV), s1], [at(HALL), s1]), run([at(HALL), n0], [at(PAV), n0]), run([at(PAV), n1], [at(7.6), n1]), run([at(7.6), n1], [at(7.6), -48.4]), run([at(7.6), -48.4], [at(5.6), -48.4]), run([at(5.6), -48.4], [at(5.6), -54.9]));
    const last = walls[walls.length - 1];
    for (const y of [3.1, 7.75]) for (const s of [1.8, 4.6]) last.sash(s, y, 1.1, 1.9, { frame: SASH, reveal: BRICK, panes: [3, 4], sill: STONE, lintel: { mat: STONE, high: 0.32, splay: 0.1, proud: 0.03 } });
    for (const f of walls) f.sheet(BRICK, quad(0, FOOT, f.length, 13.4));
    let path: P[] = [[at(PAV), s0], [at(PAV), s1], [at(HALL), s1], [at(HALL), n0], [at(PAV), n0], [at(PAV), n1], [at(7.6), n1], [at(7.6), -48.4], [at(5.6), -48.4], [at(5.6), -54.9]];
    if (e < 0) path = path.reverse();
    k.sweep(STONE, path, false, plinth);
    k.sweep(STONE, path, false, course(6.95));
    const upper = e < 0 ? path.slice(2) : path.slice(0, 8);
    k.sweep(STONE, upper, false, cornice);
    dentils(k, upper);
    const rim: P[] = [[at(8.9), s0], [at(PAV), s0], [at(PAV), s1], [at(HALL), s1], [at(HALL), n0], [at(PAV), n0], [at(PAV), n1], [at(7.7), n1]];
    parapet(k, e < 0 ? rim.reverse() : rim);
    for (const [a, b] of [[s0, s1], [n0, n1]]) k.poly(LEAD, [[at(PAV - 0.1), 14.05, a], [at(HALL - 0.7), 14.05, a], [at(HALL - 0.7), 14.05, b], [at(PAV - 0.1), 14.05, b]], [0, 1, 0]);
    k.poly(LEAD, [[at(HALL + 0.1), 13.6, s1], [at(HALL - 0.8), 13.6, s1], [at(HALL - 0.8), 13.6, n0], [at(HALL + 0.1), 13.6, n0]], [0, 1, 0]);
    // Chimney slabs near the back, with copper hoods.
    k.box(BRICK, at(5.05) - 0.75, at(5.05) + 0.75, -46.5, -40.6, 14, 18.2, { top: false });
    if (!k.far) { k.box(STONE, at(5.05) - 0.85, at(5.05) + 0.85, -46.6, -40.5, 18.0, 18.35, { bottom: true }); for (const z of [-45.4, -43.55, -41.7]) k.box(COPPER, at(5.05) - 0.5, at(5.05) + 0.5, z - 0.6, z + 0.6, 18.35, 18.72); }
    else k.box(COPPER, at(5.05) - 0.75, at(5.05) + 0.75, -46.5, -40.6, 18.2, 18.7);
    k.block([[at(PAV), s0], [at(PAV), s1], [at(HALL), s1], [at(HALL), s0]], FOOT, 14);
    k.block([[at(PAV), n0], [at(PAV), n1], [at(HALL), n1], [at(HALL), n0]], FOOT, 14);
  }
  const north = k.wall([MID + 5.6, -54.9], [MID - 5.6, -54.9]);
  for (const y of [3.1, 7.75]) for (const s of [2.2, 5.6, 9]) north.sash(s, y, 1.2, 2.0, { frame: SASH, reveal: BRICK, panes: [3, 4], sill: STONE, lintel: { mat: STONE, high: 0.32, splay: 0.1, proud: 0.03 } });
  north.sheet(BRICK, [[0, FOOT], [11.2, FOOT], [11.2, 13.5], [5.6, 15.75], [0, 13.5]]);
  north.mould(STONE, 0, 11.2, plinth);
  north.mould(STONE, 0, 11.2, course(6.95));
  k.block([[MID - HALL, s0], [MID - HALL, n1], [MID + HALL, n1], [MID + HALL, s0]], FOOT, 14);
  k.block([[MID - 5.6, n1], [MID - 5.6, -54.9], [MID + 5.6, -54.9], [MID + 5.6, n1]], FOOT, 13.6);
  // West side stoop: its size and height are measured.
  const a = MID - HALL, b = -25.6;
  k.box(GRANITE, a - 1.45, a, b - 1.9, b + 1.9, -1, 1.62, { solid: 'concrete' });
  k.steps(GRANITE, [a - 1.45, b], [-1, 0], 3.8, 1.62, 9, 0.155, 0.32);
  if (!k.far) for (const s of [-1, 1]) { k.handrail(IRON, [[a - 0.1, 2.55, b + s * 1.75], [a - 1.45, 2.55, b + s * 1.75], [a - 4.1, 1.15, b + s * 1.75]], (p) => (p[0] > a - 1.6 ? 1.62 : 0.2)); k.ledge('Chapin stoop', [a - 0.1, 1.62, b + s * 1.9], [a - 1.45, 1.62, b + s * 1.9]); }
}

/** Balustrade above the cornice. */
function parapet(k: Kit, path: P[]) {
  const y0 = 13.6, y1 = 15.05;
  if (k.far) { for (let i = 1; i < path.length; i++) { const f = k.wall(path[i - 1], path[i]); f.sheet(STONE, quad(0, y0, f.length, y1), -0.1, []); } return; }
  k.sweep(STONE, path, false, [[0.02, y0], [0.02, y0 + 0.35], [-0.32, y0 + 0.35], [-0.32, y0]]);
  k.sweep(STONE, path, false, [[-0.34, y1 - 0.2], [0.04, y1 - 0.2], [0.08, y1 - 0.12], [0.08, y1], [-0.38, y1], [-0.38, y1 - 0.2]]);
  for (let i = 1; i < path.length; i++) {
    const f = k.wall(path[i - 1], path[i]), n = Math.max(1, Math.round(f.length / 3));
    for (let j = 0; j <= n; j++) { const s = Math.max(0.25, Math.min(f.length - 0.25, (f.length * j) / n)); k.prism(STONE, [f.plan(s - 0.25, 0.02), f.plan(s + 0.25, 0.02), f.plan(s + 0.25, -0.32), f.plan(s - 0.25, -0.32)], y0 + 0.35, y1 - 0.2, { top: false }); }
    k.casts = false;
    for (let s = 0.7; s < f.length - 0.6; s += 0.34) if (Math.abs((((s / f.length) * n + 0.5) % 1) - 0.5) * (f.length / n) > 0.36) for (const d of [-0.05, -0.25]) f.kit.poly(STONE, [f.at(s - 0.07, y0 + 0.35, d), f.at(s + 0.07, y0 + 0.35, d), f.at(s + 0.07, y1 - 0.2, d), f.at(s - 0.07, y1 - 0.2, d)], f.way(0, 0, d > -0.1 ? 1 : -1));
    k.casts = true;
  }
}

function roof(k: Kit) {
  const ridge = 17.35, pitch = 0.366;
  for (const s of [-1, 1]) {
    k.poly(SLATE, [[MID, ridge, -4.6], [MID, ridge, -48.6], [MID + s * 8.75, ridge - pitch * 8.75, -48.6], [MID + s * 8.75, ridge - pitch * 8.75, -4.6]], [s, 2, 0]);
    k.poly(SLATE, [[MID, 16.0, -48.4], [MID, 16.0, -55.3], [MID + s * 6.1, 13.6, -55.3], [MID + s * 6.1, 13.6, -48.4]], [s, 2, 0]);
    k.poly(BRICK, [[MID + s * 8.75, 13.4, s < 0 ? -4.6 : -48.6], [MID + s * 8.75, ridge - pitch * 8.75, s < 0 ? -4.6 : -48.6], [MID + s * 8.75, ridge - pitch * 8.75, s < 0 ? -48.6 : -4.6], [MID + s * 8.75, 13.4, s < 0 ? -48.6 : -4.6]], [s, 0, 0]);
  }
  const n = k.wall([MID + 8.75, -48.45], [MID - 8.75, -48.45]);
  n.sheet(BRICK, [[0, 13.4], [17.5, 13.4], [17.5, ridge - pitch * 8.75 - 0.05], [8.75, ridge - 0.05], [0, ridge - pitch * 8.75 - 0.05]]);
  const s = k.wall([MID - 8.75, -4.65], [MID + 8.75, -4.65]);
  s.sheet(BRICK, [[0, 13.4], [17.5, 13.4], [17.5, ridge - pitch * 8.75 - 0.05], [8.75, ridge - 0.05], [0, ridge - pitch * 8.75 - 0.05]]);
}

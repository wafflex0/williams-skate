import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type Mat, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BOARDS = mat('clapboard', '#f3f1ea'), WHITE = mat('trim', '#f3f1ea'), SHADE = mat('trim', '#d9d6cc'), ROOF = mat('slateRoof', '#79808a'), PALE = mat('flatRoof', '#dedcd6');
const DARK = mat('trim', '#1f2624'), LOUVRE = mat('trim', '#2b3431'), GOLD = mat('trim', '#dba531'), STONE = mat('trim', '#b3ada2');

const FOOT = -3.2;
/** The hall: its walls, and the line of the ridge. */
const W = -0.4, E = 18.35, S = -0.35, N = -26.35, MID = 8.97, FLOOR = 0.75;
/** Centre of the tower. */
const TB = -1.45;

/** First Congregational Church, rebuilt in white clapboard in 1914 after the church at Old Lyme. */
export const church: Landmark = {
  osmId: '214110807', name: 'First Congregational Church',
  build(ctx) {
    const k = new Kit(ctx, -66.8, -0.81, 14.24);
    hall(k);
    portico(k);
    tower(k);
    rear(k);
    return k.finish();
  },
};

const light: SashOptions = { frame: WHITE, reveal: WHITE, deep: 0.08, panes: [4, 6], casing: { mat: WHITE, wide: 0.16 }, sill: WHITE };
const small = (k: Kit, draw: () => void) => { const c = k.casts; k.casts = false; draw(); k.casts = c; };
function cap(f: Elevation, c: number, y: number, w: number) { if (!f.kit.far) f.mould(WHITE, c - w / 2, c + w / 2, [[0, y], [0.06, y + 0.02], [0.08, y + 0.1], [0.17, y + 0.15], [0.18, y + 0.22], [0, y + 0.25]]); }

/** Two roof slopes over a line along b, or along a when `cross`, with a white edge. Heights fall by `slope` per metre from the ridge. */
function slopes(k: Kit, m: Mat, ridge: number, y: number, slope: number, half: P, from: number, to: number, cross = false) {
  const v = (across: number, h: number, along: number): V => (cross ? [along, h, across] : [across, h, along]);
  half.forEach((h, i) => {
    const s = i ? 1 : -1, e = ridge + s * h, low = y - slope * h;
    k.poly(m, [v(ridge, y, from), v(ridge, y, to), v(e, low, to), v(e, low, from)], [0, 1, 0]);
    k.poly(WHITE, [v(e, low - 0.24, from), v(e, low - 0.24, to), v(e, low, to), v(e, low, from)], cross ? [0, 0, s] : [s, 0, 0]);
    if (k.far) return;
    k.poly(WHITE, [v(e, low - 0.24, from), v(e, low - 0.24, to), v(e - s * 0.6, low - 0.24, to), v(e - s * 0.6, low - 0.24, from)], [0, -1, 0]);
    for (const [end, out] of [[from, Math.sign(from - to)], [to, Math.sign(to - from)]]) k.poly(WHITE, [v(ridge, y, end), v(ridge, y - 0.34, end), v(e, low - 0.34, end), v(e, low, end)], cross ? [out, 0, 0] : [0, 0, out]);
  });
}

function hall(k: Kit) {
  const eave = 9.92, top = 14.2, f = k.wall([W, S], [E, S]), w = f.length;
  const five: P[] = [[0, FOOT], [w, FOOT], [w, eave + 0.2], [MID - W, top - 0.1], [0, eave + 0.2]];
  for (const s of [-1, 1]) {
    const c = MID - W + s * 7.4;
    f.sash(c, 1.7, 1.15, 2.4, light); cap(f, c, 4.26, 1.7);
    f.sash(c, 5.5, 1.15, 2.5, light); cap(f, c, 8.16, 1.7);
    // Doors under the portico, the middle one with a fan light.
    f.sash(MID - W + s * 3.3, FLOOR, 1.2, 2.5, { ...light, panes: [2, 4], meet: false, sill: undefined }); cap(f, MID - W + s * 3.3, 3.42, 1.8);
    f.sash(MID - W + s * 3.3, 5.5, 1.15, 2.5, light);
  }
  const c = MID - W, door = arched(c, 1.7, FLOOR, 3.35, 0.8, 'round', 8);
  if (k.far) f.sheet(DARK, quad(c - 0.8, FLOOR, c + 0.8, 3.9), 0.04, []);
  else {
    f.holes.push(door);
    f.band(WHITE, door, 0, -0.15);
    f.sheet(GLASS, arched(c, 1.7, 3.4, 3.4, 0.75, 'round', 8).slice(1), -0.14, []);
    f.sheet(WHITE, quad(c - 0.85, FLOOR, c + 0.85, 3.4), -0.15, []);
    small(k, () => {
      for (const s of [-1, 1]) for (const [a, b] of [[1.0, 1.75], [1.9, 2.6], [2.75, 3.2]]) f.sheet(SHADE, quad(c + s * 0.42 - 0.27, a, c + s * 0.42 + 0.27, b), -0.145, []);
      f.sheet(DARK, quad(c - 0.012, FLOOR, c + 0.012, 3.36), -0.14, []);
      for (let i = 1; i < 7; i++) { const t = (i * Math.PI) / 7; f.strip(WHITE, [[c + 0.2 * Math.cos(t), 3.4 + 0.18 * Math.sin(t)], [c + 0.85 * Math.cos(t), 3.4 + 0.75 * Math.sin(t)]], 0.03, -0.14, -0.1, false); }
      f.strip(WHITE, archCurve(c, 0.4, 3.4, 0.18, 'round', 8), 0.04, -0.14, -0.09, false);
    });
    f.relief(WHITE, between(arched(c, 2.1, 3.35, 3.35, 1.0, 'round', 8), arched(c, 1.7, 3.35, 3.35, 0.8, 'round', 8)), 0, 0.07);
    for (const s of [-1, 1]) f.bar(WHITE, c + s * 0.97 - 0.12, c + s * 0.97 + 0.12, FLOOR, 3.35, 0, 0.1);
  }
  f.sash(c, 5.5, 1.3, 2.5, { ...light, head: 'round', rise: 0.65 });
  f.sheet(BOARDS, five);
  const back = k.wall([E, N], [W, N]);
  back.sheet(BOARDS, five);
  for (const g of [k.wall([W, N], [W, S]), k.wall([E, S], [E, N])]) {
    for (let i = 0; i < 6; i++) { const s = 2.6 + i * 4.16; g.sash(s, 1.7, 1.3, 2.4, light); cap(g, s, 4.26, 1.9); g.sash(s, 5.5, 1.3, 2.9, light); cap(g, s, 8.56, 1.9); }
    g.sheet(BOARDS, quad(0, FOOT, g.length, eave));
    // Frieze and corner boards.
    g.bar(WHITE, 0, g.length, 9.1, 9.7, 0, 0.06);
    if (!k.far) for (const [a, b] of [[0, 0.55], [g.length - 0.55, g.length]]) g.bar(WHITE, a, b, 0.2, 9.1, 0, 0.09);
  }
  if (!k.far) for (const g of [f, back]) for (const [a, b] of [[0, 0.55], [w - 0.55, w]]) g.bar(WHITE, a, b, 0.2, eave - 0.1, 0, 0.09);
  slopes(k, ROOF, MID, top, 0.4335, [9.9, 9.9], S + 0.4, N - 0.3);
  for (const a of [4.4, 13.6]) { k.box(WHITE, a - 0.5, a + 0.5, -22, -21, 11.5, 14.75, { top: false }); k.box(STONE, a - 0.56, a + 0.56, -22.06, -20.94, 14.75, 14.92, { bottom: true }); }
  k.block([[W, S], [E, S], [E, N], [W, N]], FOOT, eave);
}

function portico(k: Kit) {
  const a0 = 3.65, a1 = 14.3, out = 1.72, y0 = 8.75, half = (a1 - a0) / 2, ring: P[] = [[a0, S], [a0, out], [a1, out], [a1, S]];
  k.box(STONE, a0 - 0.15, a1 + 0.15, S, out + 0.35, FOOT + 1.5, FLOOR, { solid: 'concrete' });
  k.steps(STONE, [MID, out + 0.35], [0, 1], 10.4, FLOOR, 4, 0.17, 0.36);
  const h = y0 - 0.42;
  for (const a of [a0 + 0.42, MID - 1.72, MID + 1.72, a1 - 0.42]) {
    k.box(WHITE, a - 0.52, a + 0.52, out - 0.94, out + 0.1, FLOOR, FLOOR + 0.16);
    k.lathe(WHITE, a, out - 0.42, [[0.5, FLOOR + 0.16], [0.5, FLOOR + 0.26], [0.43, FLOOR + 0.34], [0.4, FLOOR + 0.42], [0.4, 3.4], [0.33, h], [0.38, h + 0.05], [0.36, h + 0.2]], 18);
    k.box(WHITE, a - 0.45, a + 0.45, out - 0.87, out + 0.03, y0 - 0.14, y0);
    k.block([[a - 0.4, out - 0.8], [a - 0.4, out], [a + 0.4, out], [a + 0.4, out - 0.8]], FLOOR, y0);
    if (k.far) continue;
    const f = k.wall([a - 1, out - 0.42], [a + 1, out - 0.42]);
    for (const s of [-1, 1]) f.relief(WHITE, Array.from({ length: 12 }, (_, i): P => [1 + s * 0.37 + 0.16 * Math.cos((i * Math.PI) / 6), h + 0.16 + 0.16 * Math.sin((i * Math.PI) / 6)]), -0.4, 0.42);
    small(k, () => { for (const s of [-1, 1]) f.relief(SHADE, Array.from({ length: 8 }, (_, i): P => [1 + s * 0.37 + 0.07 * Math.cos((i * Math.PI) / 4), h + 0.16 + 0.07 * Math.sin((i * Math.PI) / 4)]), 0.42, 0.45); });
  }
  // Entablature, dentils and pediment.
  k.box(WHITE, a0, a1, S, out, y0, 9.75, { bottom: true, top: false });
  k.sweep(WHITE, ring, false, [[0, 9.2], [0.05, 9.22], [0.05, 9.3], [0.02, 9.32], [0.02, 9.55], [0.12, 9.6], [0.14, 9.72], [0.4, 9.76], [0.42, 9.9], [0.5, 9.98], [0, 10.02]]);
  if (!k.far) small(k, () => ring.slice(1).forEach((q, i) => { const f = k.wall(ring[i], q), n = Math.round(f.length / 0.3); for (let j = 0; j < n; j++) { const s = (f.length * (j + 0.5)) / n; f.bar(WHITE, s - 0.075, s + 0.075, 9.42, 9.58, 0.02, 0.11); } }));
  const f = k.wall([a0, out - 0.06], [a1, out - 0.06]), rise = 12.58, base = 9.95;
  if (!k.far) {
    const hole = arched(half, 1.5, 10.55, 10.55, 0.72, 'round', 8).slice(1);
    f.holes.push(hole);
    f.band(WHITE, hole, 0, -0.1);
    f.sheet(GLASS, hole, -0.1, []);
    small(k, () => { for (let i = 1; i < 6; i++) { const t = (i * Math.PI) / 6; f.strip(WHITE, [[half, 10.57], [half + 0.75 * Math.cos(t), 10.55 + 0.72 * Math.sin(t)]], 0.035, -0.1, -0.06, false); } });
    f.relief(WHITE, between(arched(half, 1.8, 10.55, 10.55, 0.86, 'round', 8), arched(half, 1.5, 10.55, 10.55, 0.72, 'round', 8)), 0, 0.05);
  }
  f.sheet(BOARDS, [[0, base], [2 * half, base], [2 * half, 10.15], [half, rise - 0.1], [0, 10.15]]);
  slopes(k, ROOF, MID, rise, 0.435, [half + 0.42, half + 0.42], out + 0.45, S - 0.6);
}

function tower(k: Kit) {
  const o = Math.PI / 8, q = Math.PI / 4, faces = (h: number) => [0, 1, 2, 3].map((i) => k.side(MID, TB, h, h, i));
  const lip = (r: number, y: number, out: number, n: number, t: number) => k.lathe(WHITE, MID, TB, [[r, y - 0.55], [r + 0.05, y - 0.5], [r + 0.05, y - 0.24], [r + out * 0.8, y - 0.18], [r + out, y], [r + out - 0.05, y + 0.04], [0, y + 0.07]], n, false, t);
  // Clock stage.
  const h1 = 2.42;
  faces(h1).forEach((f, i) => {
    f.sheet(BOARDS, quad(0, 9.5, 2 * h1, 17.1));
    if (!k.far) for (const [a, b] of [[0, 0.35], [2 * h1 - 0.35, 2 * h1]]) f.bar(WHITE, a, b, 9.5, 16.8, 0, 0.05);
    if (i === 2) return;
    const disc = (r: number, n = 20): P[] => Array.from({ length: k.far ? 8 : n }, (_, j): P => [h1 + r * Math.cos((j * 2 * Math.PI) / (k.far ? 8 : n)), 15.2 + r * Math.sin((j * 2 * Math.PI) / (k.far ? 8 : n))]);
    f.relief(WHITE, disc(1.06), 0, 0.06);
    f.sheet(DARK, disc(0.96), 0.07, []);
    if (!k.far) small(k, () => {
      for (let j = 0; j < 12; j++) { const t = (j * Math.PI) / 6; f.strip(GOLD, [[h1 + 0.7 * Math.sin(t), 15.2 + 0.7 * Math.cos(t)], [h1 + 0.88 * Math.sin(t), 15.2 + 0.88 * Math.cos(t)]], j % 3 ? 0.05 : 0.09, 0.07, 0.085, false); }
      // Ten past three.
      for (const [t, l, w] of [[1.66, 0.45, 0.07], [Math.PI / 3, 0.72, 0.05]]) f.strip(GOLD, [[h1 - 0.12 * Math.sin(t), 15.2 - 0.12 * Math.cos(t)], [h1 + l * Math.sin(t), 15.2 + l * Math.cos(t)]], w, 0.07, 0.095, false);
    });
  });
  const m = Math.SQRT2;
  lip(h1 * m, 17.35, 0.42, 4, q);
  // Stage with louvred arches.
  const h2 = 2.08;
  for (const f of faces(h2)) {
    louvre(f, h2, 18.7, 1.3, 2.0);
    if (!k.far) for (const [a, b] of [[0, 0.42], [2 * h2 - 0.42, 2 * h2]]) f.bar(WHITE, a, b, 17.4, 22.1, 0, 0.08);
    f.sheet(BOARDS, quad(0, 17.3, 2 * h2, 22.2));
  }
  lip(h2 * m, 22.6, 0.42, 4, q);
  // Eight-sided belfry.
  const oct = (r: number): P[] => Array.from({ length: 8 }, (_, i): P => { const t = o + Math.PI / 2 - i * q; return [MID + (Math.cos(t) * r) / Math.cos(o), TB + (Math.sin(t) * r) / Math.cos(o)]; });
  k.lathe(WHITE, MID, TB, [[1.95 / Math.cos(o), 22.6], [1.95 / Math.cos(o), 23.35], [1.75 / Math.cos(o), 23.45]], 8, false, o);
  const ring = oct(1.68);
  ring.forEach((p, i) => {
    const f = k.wall(p, ring[(i + 1) % 8]), c = f.length / 2;
    louvre(f, c, 23.9, 0.76, 1.75);
    f.sheet(WHITE, quad(0, 23.4, f.length, 27.0));
    if (!k.far) k.lathe(WHITE, p[0], p[1], [[0.17, 23.45], [0.17, 23.6], [0.12, 23.68], [0.1, 26.5], [0.16, 26.6], [0.16, 26.72]], 8);
  });
  lip(1.72 / Math.cos(o), 27.35, 0.36, 8, o);
  k.lathe(WHITE, MID, TB, [[1.72, 27.35], [1.72, 28.05], [1.8, 28.08], [1.8, 28.16], [1.42, 28.2]], 8, false, o);
  // Spire, ball and vane.
  k.lathe(WHITE, MID, TB, [[1.4, 28.15], [0.98, 30.2], [0.05, 35.7]], 8, false, o);
  if (k.far) return;
  k.lathe(GOLD, MID, TB, [[0.05, 35.6], [0.17, 35.75], [0.2, 35.9], [0.15, 36.05], [0.03, 36.15], [0.025, 37], [0, 37.05]], 10);
}
function louvre(f: Elevation, c: number, y: number, w: number, h: number) {
  const k = f.kit, loop = arched(c, w, y, y + h, w / 2, 'round', 7);
  if (k.far) return f.sheet(LOUVRE, quad(c - w / 2, y, c + w / 2, y + h + w * 0.35), 0.03, []);
  f.holes.push(loop);
  f.band(WHITE, loop, 0, -0.14);
  f.sheet(DARK, loop, -0.14, []);
  small(k, () => { for (let v = y + 0.03; v < y + h + w / 2 - 0.12; v += 0.15) { const e = v + 0.12 - y - h, half = e > 0 ? Math.sqrt(Math.max(0, w * w / 4 - e * e)) : w / 2; k.poly(LOUVRE, [f.at(c - half, v, -0.05), f.at(c + half, v, -0.05), f.at(c + half, v + 0.12, -0.12), f.at(c - half, v + 0.12, -0.12)], f.way(0, 0.5, 1)); } });
  f.relief(WHITE, between(arched(c, w + 0.3, y, y + h, w / 2 + 0.15, 'round', 7), loop), 0, 0.05);
  f.bar(WHITE, c - w / 2 - 0.22, c + w / 2 + 0.22, y - 0.14, y, 0, 0.12);
}

/** Lower hall behind the church, its flat-roofed aisle, a gabled bay to the east and the cross wing at the north end. */
function rear(k: Kit) {
  const y = 9.88, one = (f: Elevation, from: number, step: number, n: number, sill: number, h = 2.1) => { for (let i = 0; i < n; i++) f.sash(from + i * step, sill, 1.1, h, { ...light, panes: [3, 4] }); };
  const cb = -50.6, ct = 9.72, cs = 0.565, x0 = -2.55, x1 = 25.35, bn = -56.6, bs = -44.25;
  const w0 = 0.35, w1 = 21.0, west = k.wall([w0, bs], [w0, N]);
  one(west, 2, 3.5, 5, 1.3, 2.4);
  west.sheet(BOARDS, quad(0, FOOT, west.length, 6.1));
  slopes(k, ROOF, MID, y, 0.443, [8.95, 7.55], N, cb);
  const aisle = k.wall([w1, -30.6], [w1, bs]);
  one(aisle, 2, 3.2, 4, 1.4);
  aisle.sheet(BOARDS, quad(0, FOOT, aisle.length, 6.35));
  k.poly(PALE, [[16.4, 6.42, -30.4], [w1 + 0.2, 6.36, -30.4], [w1 + 0.2, 6.36, bs], [16.4, 6.42, bs]], [0, 1, 0]);
  aisle.bar(WHITE, 0, aisle.length, 6.05, 6.36, 0, 0.2);
  k.block([[w0, N], [w1, N], [w1, bs], [w0, bs]], FOOT, 6.3);
  // East bay.
  const b0 = -30.65, b1 = -24.45, mid = -27.55, e = k.wall([22.2, b1], [22.2, b0]), top = 9.2;
  one(e, 1.6, 3, 2, 1.4);
  const g = 0.385, he = (b1 - b0) / 2;
  e.sheet(BOARDS, [[0, FOOT], [2 * he, FOOT], [2 * he, top - g * he], [he, top - 0.05], [0, top - g * he]]);
  k.wall([E, b1], [22.2, b1]).sheet(BOARDS, quad(0, FOOT, 22.2 - E, top - g * he));
  k.wall([22.2, b0], [15, b0]).sheet(BOARDS, quad(0, FOOT, 7.2, top - g * he));
  slopes(k, ROOF, mid, top, g, [he + 0.35, he + 0.35], 22.5, 10.5, true);
  k.block([[E, b0], [22.2, b0], [22.2, b1], [E, b1]], FOOT, 7.9);
  // Cross wing.
  const low = 6.0, ends: P[] = [[0, FOOT], [bs - bn, FOOT], [bs - bn, low + 0.2], [(bs - bn) / 2, ct - 0.05], [0, low + 0.2]];
  const nw = k.wall([x1, bn], [x0, bn]), ew = k.wall([x1, bs], [x1, bn]), ww = k.wall([x0, bn], [x0, bs]), s1 = k.wall([x0, bs], [w0, bs]), s2 = k.wall([w1, bs], [x1, bs]);
  one(nw, 2.2, 3.35, 8, 2.2, 2.3);
  for (const f of [ew, ww]) { one(f, 2.6, 3.6, 3, 1.4); f.sheet(BOARDS, ends); }
  one(s2, 2.2, 3, 1, 1.4);
  for (const f of [nw, s1, s2]) f.sheet(BOARDS, quad(0, FOOT, f.length, low + 0.1));
  slopes(k, ROOF, cb, ct, cs, [6.4, 6.7], x0 - 0.35, x1 + 0.35, true);
  k.block([[x0, bn], [x1, bn], [x1, bs], [x0, bs]], FOOT, low);
}

import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type Mat, type P, type V } from './masonry';
import type { Landmark } from './types';

const TAN = mat('brickWall', '#b4794e'), RED = mat('trim', '#74493b'), MARBLE = mat('stoneWall', '#d9d5c9'), PALE = mat('brickWall', '#c68f62');
const NEW = mat('brickWall', '#b07a67'), BAND = mat('trim', '#c9c0ae'), SLATE = mat('slateRoof', '#50565c'), FLAT = mat('flatRoof', '#9a9a96');
const FRAME = mat('trim', '#33241d'), DOOR = mat('trim', '#8a5a34'), COPPER = mat('trim', '#7fa392'), GRANITE = mat('trim', '#b9b4aa'), IRON = mat('trim', '#1d1f20');

const FOOT = -1.4;
/** Old building: plan lines, eaves and ridge from the lidar. */
const OLD = { w: -21.3, e: -1.9, n: -28.5, s: -1.2, eave: 15.35, ridge: 22.9, mid: -11.7 };
const PITCH = 0.765;
/** Heights of the stone bands that run round the building, and of its window rows, scaled from a photograph. */
const BANDS = [2.75, 6.45, 11.0];

/** Hopkins Hall, 1890, with the north addition of 1989. */
export const hopkins: Landmark = {
  osmId: '214110692', name: 'Hopkins Hall',
  build(ctx) {
    const k = new Kit(ctx, 35.87, 18.61, 13.638);
    old(k);
    turret(k);
    entrance(k);
    addition(k);
    return k.finish();
  },
};

const sashes = { frame: FRAME, deep: 0.2, meet: false } as const;

/** Tall window with a stone transom two thirds up. */
function tall(f: Elevation, c: number, y: number, w = 1.2, h = 2.6, reveal: Mat = TAN) {
  f.sash(c, y, w, h, { ...sashes, reveal, panes: [1, 1] });
  f.bar(RED, c - w / 2, c + w / 2, y + h * 0.7, y + h * 0.7 + 0.13, -0.2, -0.02);
}
/** Row of tall windows under one flat brick arch with stone wedges between. */
function row(f: Elevation, centres: number[], y: number, w = 1.2, h = 2.6) {
  for (const c of centres) tall(f, c, y, w, h);
  if (f.kit.far) return;
  const t = y + h, a = centres[0] - w / 2 - 0.3, b = centres[centres.length - 1] + w / 2 + 0.3;
  f.relief(PALE, [[a, t], [b, t], [b + 0.12, t + 0.68], [a - 0.12, t + 0.68]], 0, 0.03);
  for (const s of [a - 0.06, ...centres.slice(1).map((c, i) => (c + centres[i]) / 2), b + 0.06]) f.relief(RED, [[s - 0.17, t - 0.05], [s + 0.17, t - 0.05], [s + 0.2, t + 0.45], [s, t + 0.85], [s - 0.2, t + 0.45]], 0, 0.07);
  // Reeded brick piers between the windows.
  f.kit.casts = false;
  for (let i = 1; i < centres.length; i++) for (const d of [-0.18, 0, 0.18]) { const s = (centres[i] + centres[i - 1]) / 2 + d; f.strip(PALE, [[s, y], [s, t - 0.05]], 0.1, 0, 0.05); }
  f.kit.casts = true;
}
/** Round-headed ground-floor window under a heavy ring of red stone. */
function round(f: Elevation, c: number, w = 1.15) {
  const y = 2.87, spring = 4.75;
  f.sash(c, y, w, spring - y, { ...sashes, reveal: RED, head: 'round', rise: w / 2, panes: [1, 1] });
  f.bar(RED, c - w / 2, c + w / 2, spring - 0.3, spring - 0.16, -0.2, -0.02);
  if (!f.kit.far) f.relief(RED, between(arched(c, w + 1.08, spring - 0.25, spring, w / 2 + 0.54, 'round', 5), arched(c, w, spring - 0.25, spring, w / 2, 'round', 5)), 0, 0.07);
}
function cellar(f: Elevation, c: number, w = 1.1) { f.sash(c, 0.75, w, 1.0, { ...sashes, reveal: MARBLE, panes: [2, 1], lintel: { mat: MARBLE, high: 0.3, splay: 0.1, proud: 0.05 } }); }
/** Checkerboard of dark stone in tan brick. */
function checks(f: Elevation, s0: number, s1: number, y0: number, rows: number, keep: (s: number, y: number) => boolean = () => true, size = 0.27) {
  if (f.kit.far) return;
  f.kit.casts = false;
  const n = Math.max(1, Math.round((s1 - s0) / size)), w = (s1 - s0) / n;
  for (let r = 0; r < rows; r++) for (let i = r % 2; i < n; i += 2) if (keep(s0 + (i + 0.5) * w, y0 + (r + 0.5) * size)) f.sheet(RED, quad(s0 + i * w, y0 + r * size, s0 + (i + 1) * w, y0 + (r + 1) * size), 0.02, []);
  f.kit.casts = true;
}

const band = (y: number): P[] => [[0, y - 0.14], [0.1, y - 0.1], [0.12, y + 0.08], [0, y + 0.18]];
const cornice: P[] = [[0, 14.35], [0.05, 14.35], [0.05, 14.72], [0.16, 14.8], [0.16, 15.0], [0.42, 15.12], [0.5, 15.35], [0.3, 15.42]];

function old(k: Kit) {
  const { w, e, n, s, eave, ridge, mid } = OLD;
  const west = k.wall([w, n], [w, -4.2]), south = k.wall([-18, s], [e, s]), east = k.wall([e, s], [e, n]), north = k.wall([e, n], [w, n]);
  const lay = (f: Elevation, low: () => void, high: () => void) => {
    low();
    f.sheet(MARBLE, quad(0, FOOT, f.length, BANDS[1]));
    high();
    f.sheet(TAN, quad(0, BANDS[1], f.length, 14.4));
    f.sheet(RED, quad(0, 14.4, f.length, eave + 0.05));
  };
  // West front, window for window from the photograph.
  const W = (x: number) => (x - 40) / 41.8;
  lay(west, () => {
    for (const x of [133, 204, 336, 407, 822, 892]) round(west, W(x));
    for (const x of [133, 204, 336, 407, 822, 892]) cellar(west, W(x));
    if (k.far) west.sheet(FRAME, arched(W(607), 3.9, 1.9, 3.7, 1.6, 'round', 3), 0.42, []);
    else west.holes.push(portal(W(607), 0));
  }, () => {
    for (const y of [6.6, 11.15]) { row(west, [145, 227, 308, 390].map(W), y); row(west, [829, 914].map(W), y); }
    const c = W(607);
    for (const d of [-1.57, 0, 1.6]) {
      tall(west, c + d, 6.75, 1.0, 2.45);
      west.sash(c + d, 11.2, 1.05, 1.85, { ...sashes, reveal: PALE, head: 'round', rise: 0.52, panes: [1, 1] });
      west.bar(RED, c + d - 0.52, c + d + 0.52, 12.95, 13.08, -0.2, 0);
      if (!k.far) west.relief(PALE, between(arched(c + d, 2.05, 13.05, 13.05, 1.15, 'round', 6), arched(c + d, 1.05, 13.05, 13.05, 0.52, 'round', 6)), 0, 0.06);
    }
    west.relief(RED, quad(c - 2.15, 9.3, c + 2.15, 10.75), 0, 0.09);
    if (!k.far) west.relief(RED, quad(c - 1.95, 9.55, c + 1.95, 10.5), 0.09, 0.12);
    checks(west, 0.1, 0.95, 13.35, 3);
    checks(west, W(432), W(490), 13.35, 4);
    checks(west, W(722), W(784), 13.35, 4);
    checks(west, W(955), west.length, 13.35, 4);
  });
  const S = (a: number) => a + 18;
  lay(south, () => {
    for (const a of [-16.1, -14.7, -13.3, -5.5, -4.0]) round(south, S(a), 1.05);
    for (const a of [-15.4, -13.6, -11.4, -4.8]) cellar(south, S(a));
    // Side door beside the triple window, up a stoop.
    south.sash(S(-8.6), 1.55, 1.3, 3.2, { ...sashes, reveal: RED, frame: DOOR, panes: [2, 4], casing: { mat: RED, wide: 0.22 } });
  }, () => { for (const y of [6.6, 11.15]) { row(south, [-15.9, -14.2].map(S), y); row(south, [-11.0, -9.4, -7.8].map(S), y); row(south, [-5.2, -3.5].map(S), y); } });
  const E = (b: number) => -1.2 - b;
  lay(east, () => { for (const b of [-3.6, -5.2, -8, -9.6, -12.4, -14.0, -15.6, -19.8, -21.4, -24.6, -26.2]) { round(east, E(b)); cellar(east, E(b)); } },
    () => { for (const y of [6.6, 11.15]) for (const g of [[-3.4, -5.0], [-7.7, -9.3], [-12.9, -14.5, -16.1], [-19.9, -21.5], [-24.6, -26.2]]) row(east, g.map(E), y); });
  north.sheet(TAN, quad(0, FOOT, north.length, eave));
  k.sweep(MARBLE, [[e, s], [e, n]], false, [[0.12, FOOT], [0.12, 0.35], [0, 0.5]]);
  for (const f of [west, south, east]) {
    for (const y of BANDS) f.mould(RED, 0, f.length, band(y));
    if (f !== east) f.mould(MARBLE, 0, f.length, [[0.12, FOOT], [0.12, 0.35], [0, 0.5]]);
  }
  const g0 = n + W(607);
  for (const path of [[[-18, s], [e, s], [e, -5.4]], [[e, -11.6], [e, -17.5]], [[e, -23.7], [e, n], [w, n], [w, g0 - 3.75]], [[w, g0 + 3.75], [w, -4.2]]] as P[][]) k.sweep(RED, path, false, cornice);
  // Brick dentils under the eaves.
  if (!k.far) { k.casts = false; for (const f of [west, south, east]) for (let q = 0.2; q < f.length; q += 0.42) { const p = quad(q, 14.72, q + 0.2, 14.95); f.sheet(TAN, p, 0.2, []); k.poly(TAN, [f.at(q, 14.72, 0.05), f.at(q + 0.2, 14.72, 0.05), f.at(q + 0.2, 14.72, 0.2), f.at(q, 14.72, 0.2)], [0, -1, 0]); } k.casts = true; }

  // Hipped roof.
  const o = 0.42, y0 = eave, x0 = w - o, x1 = e + o, z0 = n + 0.4, z1 = s + o, run = (ridge - y0) / PITCH, a: V = [mid, ridge, z0 + run], b: V = [mid, ridge, z1 - run];
  // The slates stop short of the wall gables, which rise through the eaves.
  const slope = (x: number, d: number, gaps: P[]) => {
    const pts: V[] = [[x, y0, z0]];
    if (!k.far) for (const [c, h] of gaps) pts.push([x, y0, c - h], [x + d * 1.5, y0 + 1.5 * PITCH, c - h], [x + d * 1.5, y0 + 1.5 * PITCH, c + h], [x, y0, c + h]);
    k.poly(SLATE, [...pts, [x, y0, z1], b, a], [-d, 1, 0]);
  };
  slope(x0, 1, [[n + W(607), 3.6]]);
  slope(x1, -1, [[-20.6, 3.1], [-8.5, 3.1]]);
  k.poly(SLATE, [[x0, y0, z1], [x1, y0, z1], b], [0, 1, 1]);
  k.poly(SLATE, [[x0, y0, z0], [x1, y0, z0], a], [0, 1, -1]);
  // Lift housing and flat piece behind the ridge, and the skylight beside the west gable.
  k.box(NEW, -8.2, -5.9, -16.2, -13.1, 18, 24.05, { top: FLAT });
  k.box(FLAT, -11.7, -8.1, -15.9, -13.3, 20, 22.95);
  if (!k.far) {
    const at = (r: number, c: number, up: number): V => [w - o + r, y0 + r * PITCH + up, c];
    k.poly(GLASS, [at(2.6, -11.2, 0.22), at(2.6, -8.2, 0.22), at(4.0, -8.2, 0.22), at(4.0, -11.2, 0.22)], [-1, 1, 0]);
    for (const c of [-11.2, -10.2, -9.2, -8.2]) k.poly(COPPER, [at(2.5, c - 0.06, 0.26), at(2.5, c + 0.06, 0.26), at(4.1, c + 0.06, 0.26), at(4.1, c - 0.06, 0.26)], [-1, 1, 0]);
    for (const r of [2.5, 3.25, 4.0]) k.poly(COPPER, [at(r, -11.25, 0.25), at(r, -8.15, 0.25), at(r + 0.1, -8.15, 0.25), at(r + 0.1, -11.25, 0.25)], [-1, 1, 0]);
    for (const c of [-11.25, -8.15]) k.poly(COPPER, [at(2.5, c, 0), at(4.1, c, 0), at(4.1, c, 0.26), at(2.5, c, 0.26)], [0, 0, c < -10 ? -1 : 1]);
    k.poly(COPPER, [at(2.5, -11.25, 0), at(2.5, -8.15, 0), at(2.5, -8.15, 0.26), at(2.5, -11.25, 0.26)], [-1, 0, 0]);
    k.poly(COPPER, [at(4.1, -11.25, 0), at(4.1, -8.15, 0), at(4.1, -8.15, 0.26), at(4.1, -11.25, 0.26)], [1, 0.1, 0]);
    k.lathe(IRON, -12.5, -14.6, [[0.05, 21], [0.02, 29.5]], 5);
  }
  gable(k, west, W(607), 3.55, 18.95, true);
  gable(k, east, E(-20.6), 3.0, 19.85, false);
  gable(k, east, E(-8.5), 3.0, 19.85, false);
  shed(k, south, S(-13.6), S(-7.0));
  k.block([[w, n], [w, s], [e, s], [e, n]], FOOT, eave);
}

/** Wall gable breaking through the eaves, with arched windows and a slated roof running back. */
function gable(k: Kit, wall: Elevation, c: number, half: number, ridge: number, front: boolean) {
  const f = k.wall(wall.plan(0, 0.12), wall.plan(wall.length, 0.12)), y0 = 14.4, side = 17.45, apex = ridge + 0.45, split = 16.98;
  for (const q of front ? [-1.88, -0.94, 0, 0.94, 1.88] : [-1, 0, 1]) f.sash(c + q, 15.5, 0.62, 1.03, { ...sashes, reveal: TAN, head: 'round', rise: 0.31, panes: [1, 2], casing: { mat: PALE, wide: 0.1 } });
  f.sheet(RED, quad(c - half, y0, c + half, split));
  f.sheet(TAN, [[c - half, split], [c + half, split], [c + half, side], [c, apex], [c - half, side]]);
  if (!k.far) {
    const slope = (apex - side) / half;
    checks(f, c - half + 0.1, c + half - 0.1, split, 11, (s, y) => y + 0.45 < apex - Math.abs(s - c) * slope);
    for (const s of [-1, 1]) {
      const p: P[] = [[c + s * (half + 0.1), side - 0.05], [c, apex], [c, apex - 0.42], [c + s * (half + 0.1), side - 0.47]];
      f.relief(RED, s > 0 ? p : [...p].reverse(), -0.5, 0.12);
      const [a, b] = f.plan(c + s * (half + 0.18), 0);
      if (front) k.lathe(RED, a, b, [[0.05, 13.9], [0.2, 14.2], [0.3, 14.6], [0.3, 17.9], [0.24, 18.15], [0, 18.3]], 10);
      else f.bar(RED, Math.min(c + s * half, c + s * (half + 0.3)), Math.max(c + s * half, c + s * (half + 0.3)), 14.4, side + 0.1, -0.5, 0.08);
    }
    f.relief(RED, [[c - 0.75, apex - 1.2], [c + 0.75, apex - 1.2], [c, apex - 0.35]], 0, 0.14);
    k.lathe(RED, ...f.plan(c, -0.07), [[0.16, apex - 0.1], [0.12, apex + 0.15], [0, apex + 0.45]], 6);
  }
  for (const s of [-1, 1]) {
    k.poly(SLATE, [f.at(c, ridge, -0.2), f.at(c, ridge, -5.6), f.at(c + s * half, side - 0.35, -5.6), f.at(c + s * half, side - 0.35, -0.2)], f.way(s, 1, 0));
    k.poly(TAN, [f.at(c + s * half, y0, 0), f.at(c + s * half, y0, -3.1), f.at(c + s * half, side - 0.35, -3.1), f.at(c + s * half, side - 0.35, 0)], f.way(s, 0, 0));
  }
}

/** Wide dormer with a hipped roof over the south wall. */
function shed(k: Kit, f: Elevation, s0: number, s1: number) {
  const top = 17.95, c = (s0 + s1) / 2, h = (s1 - s0) / 2 + 0.3, hi = top + h * 0.7;
  for (let i = 0; i < 5; i++) f.sash(s0 + ((s1 - s0) * (i + 0.5)) / 5, 15.85, 0.85, 1.55, { ...sashes, reveal: RED, panes: [1, 2] });
  f.sheet(RED, quad(s0, 14.4, s1, top));
  for (const s of [s0, s1]) k.poly(RED, [f.at(s, 15.2, 0), f.at(s, top, 0), f.at(s, top, -4), f.at(s, 18.2, -4)], f.way(s === s0 ? -1 : 1, 0, 0));
  k.sweep(RED, [f.plan(s0, -3.6), f.plan(s0, 0), f.plan(s1, 0), f.plan(s1, -3.6)], false, [[0, 17.5], [0.26, 17.75], [0.3, 17.95], [0, 18.0]]);
  k.poly(SLATE, [f.at(c - h, top, 0.3), f.at(c + h, top, 0.3), f.at(c, hi, 0.3 - h)], f.way(0, 1, 1));
  for (const q of [-1, 1]) k.poly(SLATE, [f.at(c + q * h, top, 0.3), f.at(c, hi, 0.3 - h), f.at(c, hi, -8), f.at(c + q * h, top, -8)], f.way(q, 1, 0));
}

/** Round corner tower, drawn with sixteen flat sides, and its cone. */
function turret(k: Kit) {
  const a = -20.05, b = -2.15, r = 2.38, N = 16, step = (Math.PI * 2) / N, side = 2 * r * Math.tan(step / 2), R = r / Math.cos(step / 2);
  const ring = Array.from({ length: N + 1 }, (_, i): P => { const t = Math.PI * 1.25 + step / 2 - i * step; return [a + Math.cos(t) * R, b + Math.sin(t) * R]; });
  const faces = 11;
  for (let i = 0; i < faces; i++) {
    const f = k.wall(ring[i], ring[i + 1]), c = f.length / 2;
    const t = 225 - i * 22.5, open = [180, 135, 90].includes(t);
    if (open) {
      f.sash(c, 0.6, 0.78, 1.1, { ...sashes, reveal: MARBLE, panes: [2, 1] });
      tall(f, c, 2.87, 0.78, 2.6, MARBLE);
      f.bar(RED, 0, f.length, 5.5, 6.0, 0, 0.05);
    }
    f.sheet(MARBLE, quad(0, FOOT, side, BANDS[1]));
    if (open) { tall(f, c, 6.85, 0.78, 2.75); f.bar(RED, 0, f.length, 9.65, 10.25, 0, 0.05); tall(f, c, 11.65, 0.78, 2.6); }
    f.sheet(TAN, quad(0, BANDS[1], side, 14.4));
    f.sheet(RED, quad(0, 14.4, side, 15.4));
    if (!open) checks(f, 0, side, 13.35, 4, undefined, 0.24);
  }
  const path = ring.slice(0, faces + 1);
  for (const p of [[[0.12, FOOT], [0.12, 0.35], [0, 0.5]], ...BANDS.map(band), cornice] as P[][]) k.sweep(p[0][1] === FOOT ? MARBLE : RED, path, false, p);
  k.lathe(SLATE, a, b, [[2.86, 15.32], [1.5, 17.7], [0.16, 19.75]], N, false, step / 2);
  k.lathe(COPPER, a, b, [[0.24, 19.55], [0.17, 19.85], [0.1, 20.0], [0.2, 20.15], [0.06, 20.35], [0, 20.75]], 8);
  k.block(ring.slice(0, N), FOOT, 15.4);
}

const portal = (c: number, grow: number) => arched(c, 3.9 + 2 * grow, 1.9, 3.75, 1.62 + grow, 'round', 9);

/** Deep round-arched porch in red stone, its balcony, steps and side walls. */
function entrance(k: Kit) {
  const c = (607 - 40) / 41.8, f = k.wall([OLD.w, OLD.n], [OLD.w, -4.2]), d = 0.4, w = 3.2;
  const loop = portal(c, 0);
  if (!k.far) {
    // Red stone frame standing forward of the marble.
    f.sheet(RED, [[c + w, 0], [c + w, 6.3], [c - w, 6.3], [c - w, 0], [c - 1.95, 0], [c - 1.95, 1.9], ...loop.slice(2).reverse(), [c + 1.95, 1.9], [c + 1.95, 0]], d, []);
    f.band(RED, [[c + w, 0], [c + w, 6.3], [c - w, 6.3], [c - w, 0]], 0, d, true, false);
    f.band(RED, loop, d, -1.5);
    for (const [g, out] of [[0.12, 0.09], [0.62, 0.12]]) f.strip(RED, archCurve(c, 3.9 + 2 * g, 3.75, 1.62 + g, 'round', 10), g < 0.2 ? 0.18 : 0.14, d, d + out);
    for (const s of [-1, 1]) f.bar(RED, c + s * 2.35 - 0.45, c + s * 2.35 + 0.45, 3.45, 3.8, d, d + 0.14);
    // Wooden screen at the back of the porch.
    f.sheet(DOOR, loop, -1.5, []);
    k.casts = false;
    for (const s of [-1.35, 1.35]) for (const y of [2.2, 3.0, 3.75, 4.35]) f.sheet(GLASS, quad(c + s - 0.36, y, c + s + 0.36, y + (y < 3 ? 0.65 : 0.5)), -1.47, []);
    for (const s of [-0.42, 0.42]) f.sheet(GLASS, quad(c + s - 0.3, 2.15, c + s + 0.3, 4.05), -1.47, []);
    f.sheet(GLASS, quad(c - 0.78, 4.35, c + 0.78, 4.9), -1.47, []);
    k.casts = true;
    // Balcony on brackets.
    f.bar(RED, c - 3.25, c + 3.25, 6.3, 6.62, 0, 0.95);
    k.poly(RED, [f.at(c - 3.25, 6.3, 0), f.at(c + 3.25, 6.3, 0), f.at(c + 3.25, 6.3, 0.95), f.at(c - 3.25, 6.3, 0.95)], [0, -1, 0]);
    for (const s of [-3, 0, 3]) { f.bar(RED, c + s - 0.2, c + s + 0.2, 5.85, 6.3, 0, 0.75); k.lathe(RED, ...f.plan(c + s, 0.7), [[0, 5.75], [0.15, 5.9], [0.15, 6.1], [0, 6.3]], 6); }
    const rail = (p: P, q: P) => { const g = k.wall(p, q); g.bar(RED, 0, g.length, 6.62, 6.74, -0.06, 0.06); g.bar(RED, 0, g.length, 7.22, 7.36, -0.08, 0.08); k.casts = false; const n = Math.round(g.length / 0.2); for (let i = 0; i <= n; i++) g.bar(RED, (g.length * i) / n - 0.04, (g.length * i) / n + 0.04, 6.74, 7.22, -0.04, 0.04); k.casts = true; };
    rail(f.plan(c - 3.1, 0.85), f.plan(c + 3.1, 0.85));
    for (const s of [-1, 1]) { rail(f.plan(c + s * 3.1, s < 0 ? 0.05 : 0.8), f.plan(c + s * 3.1, s < 0 ? 0.8 : 0.05)); k.lathe(RED, ...f.plan(c + s * 3.1, 0.85), [[0.15 * 1.4, 6.6], [0.15 * 1.4, 7.55], [0, 7.8]], 4, false, Math.PI / 4); }
  } else f.bar(RED, c - w, c + w, 0, 7.2, 0, d);
  // Porch floor, two flights and square side walls.
  const m = OLD.n + c, front = OLD.w - d;
  k.box(GRANITE, front, OLD.w + 1.5, m - 1.95, m + 1.95, FOOT, 1.9);
  k.block([[front, m - 1.95], [front, m + 1.95], [OLD.w + 1.5, m + 1.95], [OLD.w + 1.5, m - 1.95]], 0, 1.9);
  const g = k.steps(GRANITE, [front, m], [-1, 0], 3.9, 1.9, 6, 0.16, 0.34);
  const x = front - g - 0.34;
  k.box(RED, x, front, m - w, m + w, FOOT, 0.93, { solid: 'brick' });
  k.steps(RED, [x, m], [-1, 0], 2 * w, 0.93, 6, 0.16, 0.34);
  for (const s of [-1, 1]) {
    const b = m + s * 2.6;
    k.box(RED, x + 0.15, front, b - 0.58, b + 0.58, 0.8, 1.8, { top: false });
    k.box(RED, x + 0.08, front, b - 0.65, b + 0.65, 1.8, 1.98, { bottom: true, solid: 'concrete' });
    k.block([[x + 0.08, b - 0.65], [x + 0.08, b + 0.65], [front, b + 0.65], [front, b - 0.65]], 0, 1.98);
    for (const e of [-1, 1]) k.ledge('Hopkins block', [x + 0.08, 1.98, b + e * 0.65], [front - 0.1, 1.98, b + e * 0.65]);
    k.handrail(IRON, [[front - 0.1, 2.8, m + s * 1.1], [x + 0.25, 1.85, m + s * 1.1], [x - 1.75, 0.95, m + s * 1.1]], (p) => (p[0] > front - 0.4 ? 1.74 : p[0] > x ? 0.93 : 0.05));
  }
  // South stoop. Its height is measured, its layout is a plausible one.
  const q = -8.6, z = OLD.s;
  k.box(MARBLE, q - 1.2, q + 1.2, z, z + 1.5, FOOT, 1.45, { solid: 'concrete' });
  k.steps(MARBLE, [q, z + 1.5], [0, 1], 2.4, 1.45, 9, 0.16, 0.3);
  if (!k.far) for (const s of [-1, 1]) k.handrail(IRON, [[q + s * 1.1, 2.4, z + 0.1], [q + s * 1.1, 2.4, z + 1.5], [q + s * 1.1, 1.0, z + 4.1]], (p) => (p[2] < z + 1.6 ? 1.45 : 0));
}

/** North addition: brick wings with three gables a side and a taller middle. */
function addition(k: Kit) {
  const n = -44.3, s = -29, w = -22.7, e = 0;
  const wing = (left: P, right: P, spots: number[]) => {
    const f = k.wall(left, right), L = f.length, tops: P[] = [];
    for (const c of spots) {
      for (const d of [-0.78, 0, 0.78]) f.sash(c + d, 2.7, 0.76, 2.4, { ...sashes, reveal: NEW, panes: [1, 2] });
      for (const d of [-0.42, 0.42]) { f.sash(c + d, 7.1, 0.82, 2.3, { ...sashes, reveal: NEW, panes: [1, 2] }); f.sash(c + d, 11.4, 0.78, 1.45, { ...sashes, reveal: NEW, head: 'round', rise: 0.39, panes: [1, 2] }); }
      if (!k.far) f.relief(BAND, between(arched(c, 2.2, 12.85, 12.85, 0.95, 'segment', 5), arched(c, 1.9, 12.85, 12.85, 0.75, 'segment', 5)), 0, 0.04);
    }
    for (let i = 0; i <= spots.length; i++) { const c = i === 0 ? spots[0] - 2.35 : i === spots.length ? spots[i - 1] + 2.35 : (spots[i - 1] + spots[i]) / 2; f.sash(c, 7.1, 0.82, 2.3, { ...sashes, reveal: NEW, panes: [1, 2] }); }
    for (const c of [...spots].reverse()) tops.push([c + 1.75, 12.35], [c, 15.75], [c - 1.75, 12.35]);
    const wall: P[] = [[0, FOOT], [L, FOOT], [L, 10.5]];
    for (const c of [...spots].reverse()) wall.push([c + 1.75, 10.5], [c + 1.75, 12.35], [c, 15.75], [c - 1.75, 12.35], [c - 1.75, 10.5]);
    f.sheet(NEW, [...wall, [0, 10.5]]);
    for (const y of [2.55, 5.3, 6.95, 9.6]) f.mould(BAND, 0, L, [[0, y - 0.1], [0.05, y - 0.1], [0.05, y + 0.1], [0, y + 0.1]]);
    for (const c of spots) for (const q of [-1, 1]) {
      const p: P[] = [[c + q * 1.85, 12.15], [c, 15.75], [c, 15.45], [c + q * 1.85, 11.85]];
      if (!k.far) f.relief(BAND, q > 0 ? p : [...p].reverse(), -0.3, 0.07);
      // Slate cheeks and roof of each gable.
      k.poly(NEW, [f.at(c + q * 1.75, 10.4, 0), f.at(c + q * 1.75, 12.35, 0), f.at(c + q * 1.75, 12.35, -1.9), f.at(c + q * 1.75, 10.4, -0.4)], f.way(q, 0, 0));
      k.poly(SLATE, [f.at(c, 15.4, -0.2), f.at(c, 15.4, -3.6), f.at(c + q * 2.36, 11.2, -3.6), f.at(c + q * 2.36, 11.2, -0.2)], f.way(q, 1, 0));
    }
    // Main slope behind the gables.
    k.poly(SLATE, [f.at(-0.1, 10.5, 0.25), f.at(L + 0.1, 10.5, 0.25), f.at(L + 0.1, 15.4, -3.45), f.at(-0.1, 15.4, -3.45)], f.way(0, 1, 1));
    f.mould(BAND, 0, L, [[0, 10.2], [0.22, 10.35], [0.25, 10.52]]);
    return f;
  };
  wing([w, n], [w, s], [3.3, 7.9, 12.2]);
  wing([e, s], [e, n], [3.1, 7.4, 12.0]);
  for (const [a0, a1] of [[w, -14.5], [-8.2, e]] as const) {
    const f = k.wall([a1, n], [a0, n]), L = f.length, c = L / 2;
    for (const d of [-1.6, 1.6]) for (const q of [-0.42, 0.42]) { f.sash(c + d + q, 2.7, 0.8, 2.4, { ...sashes, reveal: NEW, panes: [1, 2] }); f.sash(c + d + q, 7.1, 0.8, 2.3, { ...sashes, reveal: NEW, panes: [1, 2] }); }
    const west = a0 === w, lo = west ? L : 0, hi = (q: number) => (west ? L - q : q);
    f.sash(hi(3.6) - 0.42, 11.3, 0.78, 1.5, { ...sashes, reveal: NEW, panes: [1, 2] });
    f.sash(hi(3.6) + 0.42, 11.3, 0.78, 1.5, { ...sashes, reveal: NEW, panes: [1, 2] });
    f.sheet(NEW, west ? [[0, FOOT], [L, FOOT], [L, 10.5], [hi(3.4), 15.4], [hi(3.95), 15.4], [0, 10.9]] : [[0, FOOT], [L, FOOT], [L, 10.9], [3.95, 15.4], [3.4, 15.4], [lo, 10.5]]);
    for (const y of [2.55, 5.3, 6.95, 9.6]) f.mould(BAND, 0, L, [[0, y - 0.1], [0.05, y - 0.1], [0.05, y + 0.1], [0, y + 0.1]]);
    // Roof behind: a level strip, then the slope down toward the taller middle at the north end.
    const x0 = west ? a0 + 3.4 : a1 - 3.4, x1 = west ? -15.4 : -7.7, xm = west ? a0 + 3.95 : a1 - 3.95;
    k.poly(SLATE, [[x0, 15.38, n], [xm, 15.38, n], [xm, 15.38, -31], [x0, 15.38, -31]], [0, 1, 0]);
    k.poly(SLATE, [[xm, 15.4, -32.1], [x1, 15.4, -32.1], [x1, 15.4, -31.7], [xm, 15.4, -31.7]], [0, 1, 0]);
    k.poly(SLATE, [[xm, 15.4, -41.3], [x1, 15.4, -41.3], [x1, 15.4, -40.9], [xm, 15.4, -40.9]], [0, 1, 0]);
    k.poly(NEW, [[xm, 14.3, -40.9], [x1, 14.3, -40.9], [x1, 15.4, -40.9], [xm, 15.4, -40.9]], [0, 0, 1]);
    k.poly(FLAT, [[xm, 14.4, -40.9], [x1, 14.4, -40.9], [x1, 14.4, -32], [xm, 14.4, -32]], [0, 1, 0]);
    k.poly(SLATE, [[xm, 15.38, n], [west ? -14.4 : -8.3, 10.9, n], [west ? -14.4 : -8.3, 10.9, -40.9], [xm, 15.38, -40.9]], [west ? 1 : -1, 1, 0]);
    k.poly(NEW, [[xm, 14.3, -40.9], [xm, 15.38, -40.9], [xm, 15.38, -31], [xm, 14.3, -31]], [west ? 1 : -1, 0, 0]);
    k.poly(SLATE, [[x0 - (west ? 1.6 : -1.6), 15.4, -31.7], [x1, 15.4, -31.7], [x1, 12.95, -30.2], [x0 - (west ? 1.6 : -1.6), 12.95, -30.2]], [0, 1, 1]);
    k.poly(NEW, [[xm, 14.3, -32.1], [x1, 14.3, -32.1], [x1, 15.4, -32.1], [xm, 15.4, -32.1]], [0, 0, -1]);
    k.poly(FLAT, [[west ? a0 : a1, 12.95, -30], [x1, 12.95, -30], [x1, 12.95, OLD.n], [west ? a0 : a1, 12.95, OLD.n]], [0, 1, 0]);
  }
  // Short end walls where the wings step out past the old building.
  k.wall([w, -29], [w, OLD.n]).sheet(NEW, quad(0, FOOT, 0.5, 12.95));
  k.wall([e, OLD.n], [e, -29]).sheet(NEW, quad(0, FOOT, 0.5, 12.95));
  k.wall([w, OLD.n], [OLD.w, OLD.n]).sheet(NEW, quad(0, FOOT, OLD.w - w, 12.95));
  k.wall([OLD.e, OLD.n], [e, OLD.n]).sheet(NEW, quad(0, FOOT, -OLD.e, 12.95));
  middle(k);
  k.block([[w, n], [w, OLD.n], [-14.5, OLD.n], [-14.5, n]], FOOT, 12.9);
  k.block([[-8.2, n], [-8.2, OLD.n], [e, OLD.n], [e, n]], FOOT, 12.9);
}

/** Taller middle of the addition and its north terrace with a ramp at each end. */
function middle(k: Kit) {
  const w = -15.4, e = -7.7, n = -42.7, top = 19.4;
  const f = k.wall([e, n], [w, n]), c = f.length / 2;
  for (const d of [-2.4, -1.4, 1.4, 2.4]) f.sash(c + d, 2.9, 0.85, 2.3, { ...sashes, reveal: NEW, panes: [1, 2] });
  f.sash(c, 1.85, 1.9, 2.9, { ...sashes, reveal: BAND, frame: DOOR, panes: [2, 3] });
  for (const y of [7.1, 11.4]) for (const d of [-2.4, -1.4, 0, 1.4, 2.4]) f.sash(c + d, y, 0.85, 2.2, { ...sashes, reveal: NEW, panes: [1, 2] });
  for (const d of [-0.45, 0.45]) f.sash(c + d, 15.6, 0.8, 1.3, { ...sashes, reveal: NEW, head: 'round', rise: 0.4, panes: [1, 2] });
  f.sheet(NEW, [[0, FOOT], [f.length, FOOT], [f.length, 16.9], [c + 1.3, 19.4], [c, 19.95], [c - 1.3, 19.4], [0, 16.9]]);
  for (const y of [5.4, 6.95, 9.6, 11.25]) f.mould(BAND, 0, f.length, [[0, y - 0.1], [0.05, y - 0.1], [0.05, y + 0.1], [0, y + 0.1]]);
  // Two cross gables on each side.
  for (const [p, q, d] of [[[w, n], [w, OLD.n], -1], [[e, OLD.n], [e, n], 1]] as [P, P, number][]) {
    const g = k.wall(p, q), at = (b: number) => (d < 0 ? b - n : OLD.n - b), spots = [at(-39.2), at(-33.4)].sort((a, b) => a - b), L = g.length;
    if (d < 0) for (const s of spots) for (const t of [-0.42, 0.42]) g.sash(s + t, 15.9, 0.78, 1.5, { ...sashes, reveal: NEW, head: 'round', rise: 0.39, panes: [1, 2] });
    else for (const s of spots) for (const t of [-0.42, 0.42]) g.sash(s + t, 15.9, 0.78, 1.5, { ...sashes, reveal: NEW, panes: [1, 2] });
    const out: P[] = [[0, 8], [L, 8], [L, 17]];
    for (const s of [...spots].reverse()) out.push([s + 2.2, 17], [s, 19.95], [s - 2.2, 17]);
    g.sheet(NEW, [...out, [0, 17]]);
    for (const s of spots) for (const t of [-1, 1]) {
      const r: P[] = [[s + t * 2.3, 16.85], [s, 19.95], [s, 19.65], [s + t * 2.3, 16.55]];
      if (!k.far) g.relief(BAND, t > 0 ? r : [...r].reverse(), -0.3, 0.07);
      k.poly(SLATE, [g.at(s, 19.6, -0.2), g.at(s, 19.6, -3.8), g.at(s + t * 2.0, 17, -3.8), g.at(s + t * 2.0, 17, -0.2)], g.way(t, 1, 0));
    }
    k.poly(SLATE, [g.at(0, 17, 0.15), g.at(L, 17, 0.15), g.at(L, top, -1.9), g.at(0, top, -1.9)], g.way(0, 1, 1));
  }
  k.poly(FLAT, [[w + 1.85, top, n + 0.2], [e - 1.85, top, n + 0.2], [e - 1.85, top, -26], [w + 1.85, top, -26]], [0, 1, 0]);
  k.block([[w, n], [w, OLD.n], [e, OLD.n], [e, n]], FOOT, 17);

  // Terrace: heights from the lidar.
  const y = 1.8, a0 = -14.2, a1 = -8.4, z0 = -46.9;
  k.box(NEW, a0, a1, z0, n, -1.6, y, { top: GRANITE, solid: 'brick' });
  for (const [from, to] of [[a0, -18.2], [a1, -4.3]]) {
    const lo = 0.0, z1 = -44.45, pts: V[] = [[from, y, z0], [to, lo, z0], [to, lo, z1], [from, y, z1]];
    k.poly(GRANITE, pts, [0, 1, 0]);
    k.touchPoly('concrete', pts, [0, 1, 0]);
    for (const [z, d] of [[z0, -1], [z1, 1]]) { const v: V[] = [[from, -1.6, z], [to, -1.6, z], [to, lo, z], [from, y, z]]; k.poly(NEW, v, [0, 0, d]); k.touchPoly('brick', v, [0, 0, d]); }
    if (!k.far) k.handrail(IRON, [[from, y + 0.95, z0 + 0.12], [to, lo + 0.95, z0 + 0.12]], (p) => p[1] - 0.95);
  }
  k.parapet(NEW, BAND, [a0, z0], [a1, z0], 0.4, -1.6, y + 0.55, 'Hopkins terrace');
}

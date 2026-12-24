import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type P, type V } from './masonry';
import type { Landmark } from './types';

const STONE = mat('stoneWall', '#cccac4'), BUFF = mat('trim', '#c8bfac'), SLATE = mat('slateRoof', '#74787b'), DOME = mat('slateRoof', '#7a2c25');
const SHINGLE = mat('slateRoof', '#a5987f'), COPPER = mat('trim', '#6f9b86'), LEAD = mat('flatRoof', '#8e9091'), WHITE = mat('trim', '#eceae2'), FRAME = mat('trim', '#dcd9cf');
const BLACK = mat('trim', '#17181a'), GOLD = mat('trim', '#d2a13a'), IRON = mat('trim', '#1d1f20'), GRANITE = mat('trim', '#bdb8ac'), GUTTER = mat('trim', '#4d5650'), ACORN = mat('trim', '#8e3b2c');

const FOOT = -4.3;
const TOWER = { a: -13.2, b: -23.1, half: 2.8, cut: 1.1 };

/** Lasell Gymnasium, 1886, its long rear wing, and the squash centre joined on behind. */
export const lasell: Landmark = {
  osmId: '843340560', name: 'Lasell Gymnasium and Simon Squash Center',
  build(ctx) {
    const k = new Kit(ctx, 0, 120, 15.5);
    hall(k);
    northSide(k);
    porch(k);
    tower(k);
    wing(k);
    squash(k);
    return k.finish();
  },
};

const plain = (k: { deep?: number } = {}) => ({ frame: FRAME, reveal: STONE, deep: k.deep ?? 0.22, sill: BUFF });
/** Plain rectangular sash with a stone lintel. */
const box = (f: Elevation, c: number, y: number, w = 0.9, h = 1.5, panes: P = [3, 4]) => f.sash(c, y, w, h, { ...plain(), panes, lintel: { mat: BUFF, high: 0.24, splay: 0.12, proud: 0.02 } });
/** Round-headed sash. */
const round = (f: Elevation, c: number, y: number, w: number, h: number, panes: P = [2, 2]) => f.sash(c, y, w, h - w / 2, { ...plain(), panes, head: 'round', rise: w / 2, lintel: { mat: GRANITE, high: 0.18, proud: 0.015 } });
/** Two arched windows under one blind arch with a round stone between their heads. */
function twin(f: Elevation, c: number, y: number) {
  for (const s of [-0.83, 0.83]) round(f, c + s, y, 0.95, 1.75);
  if (f.kit.far) return;
  f.relief(BUFF, between(arched(c, 3.7, y, y + 1.35, 1.75, 'round', 8), arched(c, 3.1, y, y + 1.35, 1.45, 'round', 8)), 0, 0.09);
  f.relief(BUFF, Array.from({ length: 10 }, (_, i): P => [c + 0.26 * Math.cos((i * Math.PI) / 5), y + 2.25 + 0.26 * Math.sin((i * Math.PI) / 5)]), 0, 0.1);
}
const course = (y: number): P[] => [[0, y - 0.12], [0.08, y - 0.1], [0.08, y + 0.06], [0, y + 0.14]];
const base: P[] = [[0, 2.18], [0.1, 2.22], [0.1, 2.36], [0, 2.48]];
const gutter = (y: number): P[] => [[0.35, y - 0.12], [0.55, y - 0.08], [0.58, y + 0.08], [0.45, y + 0.1]];
/** Curved brackets that carry the gutters. */
function brackets(f: Elevation, y: number, step = 2.2) {
  if (f.kit.far) return;
  f.kit.casts = false;
  for (let s = step / 2; s < f.length; s += step) f.kit.poly(IRON, [f.at(s - 0.03, y - 0.65, 0.02), f.at(s + 0.03, y - 0.65, 0.02), f.at(s + 0.03, y - 0.1, 0.42), f.at(s - 0.03, y - 0.1, 0.42)], f.way(0, -0.5, 1));
  f.kit.casts = true;
}

/** Curly gable: shoulders, a hollow curve, then a round head. Returned from right to left. */
function scroll(c: number, half: number, shoulder: number, top: number, n = 7): P[] {
  const r = 1.2, neck = top - r, a = half - 0.75, right: P[] = [[c + half, shoulder - 0.45], [c + half, shoulder], [c + a, shoulder]];
  for (let i = 1; i <= n; i++) { const t = (Math.PI / 2) * (i / n); right.push([c + r + 0.3 + (a - r - 0.3) * (1 - Math.sin(t)), shoulder + (neck - 0.1 - shoulder) * (1 - Math.cos(t))]); }
  right.push([c + r + 0.05, neck]);
  for (let i = 1; i <= n; i++) { const t = (Math.PI / 2) * (i / n); right.push([c + r * Math.cos(t), neck + r * Math.sin(t)]); }
  return [...right, ...right.slice(0, -1).reverse().map(([s, y]): P => [2 * c - s, y])];
}
/** Lays a bay wall ending in a curly gable, with its coping and a slit window. */
function curly(f: Elevation, c: number, half: number, shoulder: number, top: number, thick = 0.55, ends?: [number, number, number]) {
  const k = f.kit, edge = k.far ? scroll(c, half, shoulder, top, 2) : scroll(c, half, shoulder, top);
  if (!k.far) { f.sash(c, top - 2.3, 0.22, 0.95, { ...plain(), panes: [1, 1] }); f.strip(BUFF, archCurve(c, 0.5, top - 1.4, 0.25, 'round', 4), 0.12, 0, 0.07); }
  f.sheet(STONE, ends ? [[ends[0], FOOT], [ends[1], FOOT], [ends[1], ends[2]], [c + half, ends[2]], ...edge, [c - half, ends[2]], [ends[0], ends[2]]] : [[c - half, FOOT], [c + half, FOOT], ...edge]);
  const back = f.kit.wall(f.plan(f.length, -thick), f.plan(0, -thick));
  back.sheet(STONE, [[f.length - c - half, shoulder - 2.5], [f.length - c + half, shoulder - 2.5], ...edge.map(([s, y]): P => [f.length - s, y]).reverse()]);
  for (let i = 1; i < edge.length; i++) {
    const p = edge[i - 1], q = edge[i], n: P = [q[1] - p[1], -(q[0] - p[0])];
    k.poly(BUFF, [f.at(...p, 0.1), f.at(...q, 0.1), f.at(...q, -thick - 0.06), f.at(...p, -thick - 0.06)], f.way(n[0], n[1], 0));
    if (k.far) continue;
    const m: P = [(c - (p[0] + q[0]) / 2) * 0.02, -0.26];
    for (const [d, w] of [[0.1, 1], [-thick - 0.06, -1]] as const) k.poly(BUFF, [f.at(...p, d), f.at(...q, d), f.at(q[0] + m[0], q[1] + m[1], d), f.at(p[0] + m[0], p[1] + m[1], d)], f.way(0, 0, w));
  }
  if (!k.far) for (const e of [-1, 1]) k.lathe(BUFF, ...f.plan(c + e * (half - 0.38), -thick / 2), [[0.12, shoulder], [0.3, shoulder + 0.2], [0.3, shoulder + 0.45], [0.12, shoulder + 0.65], [0, shoulder + 0.75]], 8);
}

/** Front hall: ridge runs east from Spring Street, with a sloping skirt across the west end. */
function hall(k: Kit) {
  const w = -20.3, n = -21.2, s = -0.25, bay = -20.9, c0 = -14.15, c1 = -6.5;
  // West front, window for window from the photograph.
  const at = (x: number) => (x - 190) / 30.1;
  const f = k.wall([w, n], [w, s]);
  for (const x of [278, 316, 361, 662, 708, 751]) box(f, at(x), 0.25, 0.9, 1.45);
  for (const x of [313, 712]) box(f, at(x), 2.95, 0.95, 1.55, [3, 4]);
  for (const x of [295, 326, 700, 730]) round(f, at(x), 7.15, 0.55, 1.1);
  f.sheet(STONE, quad(0, FOOT, f.length, 9.6));
  f.mould(BUFF, 0, f.length, base);
  f.mould(BUFF, 0, f.length, course(6.35));
  brackets(f, 9.6);
  const g = k.wall([bay, c0], [bay, c1]), c = g.length / 2;
  for (const d of [-1.55, 0, 1.55]) box(g, c + d, 0.25, 0.95, 1.45);
  twin(g, c, 3.0);
  for (const d of [-0.72, 0.72]) round(g, c + d, 7.2, 0.8, 1.65);
  curly(g, c, c, 10.75, 13.65);
  k.sweep(BUFF, [[w, c0], [bay, c0], [bay, c1], [w, c1]], false, base);
  k.sweep(BUFF, [[w, c0], [bay, c0], [bay, c1], [w, c1]], false, course(6.35));
  for (const [p, q] of [[[w, c0], [bay, c0]], [[bay, c1], [w, c1]]] as [P, P][]) k.wall(p, q).sheet(STONE, quad(0, FOOT, 0.6, 10.9));
  const N = k.wall([-15.5, n], [w, n]);
  for (const x of [1.9, 2.75]) round(N, x, 7.75, 0.5, 0.95);
  N.sheet(STONE, quad(0, 7, N.length, 9.9));
  brackets(N, 9.55, 1.4);
  // South side. No photograph shows it whole; the college map drawing has three rows of windows.
  const S = k.wall([w, s], [4.5, s]);
  for (let i = 0; i < 9; i++) { const x = 1.6 + i * 2.6; box(S, x, 0.25, 0.9, 1.45); box(S, x, 2.95, 0.95, 1.7); round(S, x - 0.45, 7.15, 0.6, 1.3); round(S, x + 0.45, 7.15, 0.6, 1.3); }
  S.sheet(STONE, quad(0, FOOT, S.length, 9.6));
  S.mould(BUFF, 0, S.length, base);
  S.mould(BUFF, 0, S.length, course(6.35));
  brackets(S, 9.6);
  // East end.
  const E = k.wall([24.3, -10.8], [24.3, -21.9]);
  for (const x of [2, 4.6, 7.2, 9.6]) box(E, x, 6.4, 0.95, 1.7);
  E.sheet(STONE, [[0, FOOT], [E.length, FOOT], [E.length, 9.6], [0, 16.5]]);

  const mid = -10.8, ridge = 16.75, pitch = 0.66, x0 = -17, eS = 0.3, y0 = ridge - pitch * (eS - mid), eN = -21.75, yN = ridge - pitch * (mid - eN) - 0.25, wx = -20.9, yW = 9.55;
  k.poly(SLATE, [[x0, ridge, mid], [24.6, ridge, mid], [24.6, y0, eS], [x0, y0, eS]], [0, 1, 1]);
  k.poly(SLATE, [[x0, ridge, mid], [24.6, ridge, mid], [24.6, yN, eN], [x0, yN, eN]], [0, 1, -1]);
  // West skirt with the shingled gable standing above it.
  const y1 = 12.05, half = (ridge - y1) / pitch;
  k.poly(SLATE, [[x0, y1, mid - half], [x0, y1, mid + half], [wx, yW, eS], [wx, yW, eN]], [-1, 1, 0]);
  k.poly(SLATE, [[x0, y1, mid + half], [x0, y0, eS], [wx, yW, eS]], [0, 1, 1]);
  k.poly(SLATE, [[x0, y1, mid - half], [x0, yN, eN], [wx, yW, eN]], [0, 1, -1]);
  const G = k.wall([x0 + 0.05, mid - half], [x0 + 0.05, mid + half]), gc = half, r = 1.95;
  if (!k.far) {
    const lun = [[gc - r, y1 + 0.55], [gc + r, y1 + 0.55], ...archCurve(gc, 2 * r, y1 + 0.55, r - 0.1, 'round', 8)] as P[];
    G.holes.push(lun);
    G.band(FRAME, lun, 0, -0.2);
    G.sheet(GLASS, lun, -0.2, []);
    for (const s of [gc - 0.75, gc + 0.75]) G.sheet(STONE, quad(s - 0.14, y1 + 0.55, s + 0.14, y1 + 2.2), -0.05, []);
    for (const s of [-1.55, -1.15, -0.37, 0, 0.37, 1.15, 1.55]) G.sheet(FRAME, quad(gc + s - 0.02, y1 + 0.55, gc + s + 0.02, y1 + 0.55 + (r - 0.1) * Math.sqrt(1 - (s / r) ** 2)), -0.17, []);
    for (const v of [0.45, 0.9, 1.3]) { const h = r * Math.sqrt(1 - (v / (r - 0.1)) ** 2); G.sheet(FRAME, quad(gc - h, y1 + 0.55 + v - 0.02, gc + h, y1 + 0.55 + v + 0.02), -0.165, []); }
    G.strip(BUFF, archCurve(gc, 2 * r + 0.2, y1 + 0.55, r, 'round', 8), 0.2, 0, 0.08);
  }
  G.sheet(SHINGLE, [[0, y1 - 0.05], [2 * half, y1 - 0.05], [half, ridge - 0.05]]);
  if (!k.far) {
    for (const s of [-1, 1]) { const p: P[] = [[gc + s * (half + 0.3), y1 - 0.2], [gc, ridge + 0.05], [gc, ridge - 0.25], [gc + s * (half + 0.3), y1 - 0.45]]; G.relief(BUFF, s > 0 ? p : [...p].reverse(), 0, 0.14); }
    k.sweep(GUTTER, [[-15.8, n], [w, n], [w, -14.4]], false, gutter(9.55));
    k.sweep(GUTTER, [[w, -6.3], [w, s], [4.0, s]], false, gutter(9.55));
  }
  k.block([[w, n], [w, s], [24.3, s], [24.3, n]], FOOT, 9.6);
  k.block([[bay, c0], [bay, c1], [w, c1], [w, c0]], FOOT, 10.7);
}

/** North side: two bays with curly gables, seen from Main Street. */
function northSide(k: Kit) {
  const b = -26.3, roof = (c: number, h: number, y: number, half: number) => {
    for (const s of [-1, 1]) k.poly(SLATE, [[c, y, b + 0.3], [c, y, -17], [c + s * half, y - half * h, -17], [c + s * half, y - half * h, b + 0.3]], [s, 1, 0]);
  };
  // Bay beside the tower.
  const f = k.wall([-2.35, b], [-10.7, b]), c = f.length - 3.85, a = -2.35 - c;
  for (const d of [-0.72, 0.72]) round(f, c + d, 7.2, 0.75, 1.5);
  twin(f, c, 3.55);
  curly(f, c, 3.6, 11.1, 13.85, 0.55, [0, f.length, 9.6]);
  const e = k.wall([-2.35, -21.3], [-2.35, b]);
  for (const s of [1.3, 3.4]) { round(e, s, 7.15, 0.6, 1.2); box(e, s, 3.6, 0.9, 1.6); }
  e.sheet(STONE, quad(0, FOOT, e.length, 9.3));
  roof(a, 0.6, 12.15, 4.75);
  k.block([[-10.7, b], [-10.7, -21], [-2.35, -21], [-2.35, b]], FOOT, 9.6);
  // Wall of the hall between the bays.
  const m = k.wall([8.4, -21.3], [-2.35, -21.3]);
  for (const s of [1.8, 4.2, 6.6, 9]) { round(m, s, 7.15, 0.6, 1.3); box(m, s, 3.6, 0.95, 1.7); }
  m.sheet(STONE, quad(0, FOOT, m.length, 9.9));
  // East bay with a small flat-roofed entry.
  const g = k.wall([18.6, b - 0.55], [8.4, b - 0.55]), q = 18.6 - 13.5;
  for (const d of [-0.72, 0.72]) round(g, q + d, 8.1, 0.75, 1.5);
  for (const d of [-3.6, 3.6]) { round(g, q + d - 0.4, 7.15, 0.55, 1.2); round(g, q + d + 0.4, 7.15, 0.55, 1.2); box(g, q + d, 4.1, 0.95, 1.6); }
  curly(g, q, 3.0, 11.3, 13.95, 0.55, [0, g.length, 9.5]);
  for (const [p, r] of [[[8.4, b - 0.55], [8.4, -21.3]], [[18.6, -21.3], [18.6, b - 0.55]]] as [P, P][]) { const h = k.wall(p, r); for (const s of [1.4, 3.8]) { round(h, s, 7.15, 0.6, 1.2); box(h, s, 4.1, 0.9, 1.6); } h.sheet(STONE, quad(0, FOOT, h.length, 9.4)); }
  for (const s of [-1, 1]) k.poly(SLATE, [[13.5, 12.1, b], [13.5, 12.1, -17], [13.5 + s * 5.4, 9.05, -17], [13.5 + s * 5.4, 9.05, b]], [s, 1, 0]);
  k.box(LEAD, 12.8, 14.2, -24.3, -22.4, 10, 13, { top: LEAD });
  const y = 7.4;
  const p = k.wall([15.9, -29.0], [11.2, -29.0]);
  round(p, p.length / 2, 3.0, 1.9, 2.9, [4, 3]);
  p.sheet(STONE, quad(0, FOOT, p.length, y));
  for (const [i, j] of [[[11.2, -29.0], [11.2, -26.8]], [[15.9, -26.8], [15.9, -29.0]]] as [P, P][]) k.wall(i, j).sheet(STONE, quad(0, FOOT, 2.2, y));
  k.poly(LEAD, [[11.2, y + 0.1, -29.0], [11.2, y + 0.1, -26.8], [15.9, y + 0.1, -26.8], [15.9, y + 0.1, -29.0]], [0, 1, 0]);
  k.sweep(BUFF, [[15.9, -26.85], [15.9, -29.0], [11.2, -29.0], [11.2, -26.85]], false, [[0, y - 0.35], [0.18, y - 0.1], [0.2, y + 0.1], [0, y + 0.12]]);
  k.block([[11.2, -29.0], [11.2, -26.8], [15.9, -26.8], [15.9, -29.0]], FOOT, y);
  k.block([[8.4, b - 0.55], [8.4, -21], [18.6, -21], [18.6, b - 0.55]], FOOT, 9.6);
  // Low corner by Goodrich Hall.
  k.box(STONE, 18.6, 21.6, -24.2, -21.3, FOOT, 7.3, { top: LEAD, solid: 'concrete' });
  const h = k.wall([24.3, -21.9], [18.6, -21.9]);
  h.sheet(STONE, quad(0, FOOT, h.length, 9.6));
}

/** Entrance at the corner of Main and Spring Streets: arched doorway, flat roof, steps and side walls. */
function porch(k: Kit) {
  const w = -20.55, e = -16, n = -25.3, y = 7.3, floor = 2.75;
  const f = k.wall([e, n], [w, n]), c = 2.25;
  if (k.far) f.sheet(BLACK, arched(c, 2.1, floor, floor + 1.6, 1.05, 'round', 3), 0.03, []);
  else {
    const loop = arched(c, 2.15, floor, floor + 1.65, 1.08, 'round', 8);
    f.holes.push(loop);
    f.band(STONE, loop, 0, -0.45);
    f.sheet(BLACK, loop, -0.45, []);
    k.casts = false;
    for (const s of [-0.5, 0.5]) for (const [a, b] of [[0.2, 1.0], [1.1, 2.0]]) f.sheet(GLASS, quad(c + s - 0.38, floor + a, c + s + 0.38, floor + b), -0.43, []);
    f.sheet(GLASS, [[c - 0.92, floor + 2.15], [c + 0.92, floor + 2.15], [c + 0.6, floor + 2.55], [c, floor + 2.66], [c - 0.6, floor + 2.55]], -0.43, []);
    k.casts = true;
    f.strip(BUFF, [[c + 1.36, floor + 0.9], [c + 1.36, floor + 1.65], ...archCurve(c, 2.72, floor + 1.65, 1.36, 'round', 10), [c - 1.36, floor + 1.65], [c - 1.36, floor + 0.9]].filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 0.01) as P[], 0.52, 0, 0.06);
  }
  f.sheet(STONE, quad(0, FOOT, f.length, y));
  const g = k.wall([w, n], [w, -21.2]);
  for (const s of [1.75, 2.9]) round(g, s, 4.25, 0.6, 1.2);
  g.sheet(STONE, quad(0, FOOT, g.length, y));
  k.poly(LEAD, [[w, y + 0.05, n], [w, y + 0.05, -21], [e, y + 0.05, -21], [e, y + 0.05, n]], [0, 1, 0]);
  k.sweep(BUFF, [[e, n], [w, n], [w, -21.2]], false, [[0, y - 0.45], [0.14, y - 0.3], [0.24, y - 0.1], [0.24, y + 0.05], [-0.2, y + 0.1]]);
  k.sweep(BUFF, [[e, n], [w, n], [w, -21.2]], false, course(6.35));
  k.sweep(BUFF, [[w, n], [w, -21.2]], false, base);
  // Round pier where the porch meets the tower.
  k.lathe(STONE, e + 0.05, n - 0.1, [[0.5, FOOT], [0.5, 6.9]], 10);
  k.lathe(BUFF, e + 0.05, n - 0.1, [[0.56, 6.85], [0.56, 7.0], [0.42, 7.3], [0, 7.5]], 10);
  k.block([[w, n], [w, -21.2], [e, -21.2], [e, n]], FOOT, y);

  // Lower flight, broad landing, upper flight. All levels are from the lidar.
  const m = -18.2, low = 2.05, W = 3.4;
  k.box(GRANITE, m - W / 2, m + W / 2, n - 0.35, n + 0.5, 1, floor, { solid: 'concrete' });
  k.steps(GRANITE, [m, n - 0.35], [0, -1], W, floor, 4, 0.175, 0.33);
  k.box(GRANITE, m - W / 2, m + W / 2, -29.35, n - 1.2, 1, low, { solid: 'concrete' });
  k.steps(GRANITE, [m, -29.35], [0, -1], W, low, 4, 0.16, 0.36);
  for (const s of [-1, 1]) {
    const a = m + s * (W / 2 + 0.26);
    k.parapet(STONE, BUFF, [a, n - 0.02], [a, -30.7], 0.5, 0.2, 2.95, 'Lasell wall');
    const r = m + s * (W / 2 - 0.12);
    k.handrail(IRON, [[r, 3.6, n - 0.1], [r, 2.95, n - 1.6]], (p) => (p[2] > n - 0.4 ? floor : low));
    k.handrail(IRON, [[r, 2.95, -29.1], [r, 2.25, -30.6]], (p) => (p[2] > -29.4 ? low : 1.4));
  }
}

/** Square clock tower with cut corners under a red dome. */
function tower(k: Kit) {
  const { a, b, half: h, cut } = TOWER, y0 = 20.0;
  const ring: P[] = [[a - h + cut, b + h], [a + h - cut, b + h], [a + h, b + h - cut], [a + h, b - h + cut], [a + h - cut, b - h], [a - h + cut, b - h], [a - h, b - h + cut], [a - h, b + h - cut]];
  for (let i = 0; i < 8; i++) {
    const f = k.wall(ring[i], ring[(i + 1) % 8]), c = f.length / 2, main = i % 2 === 0;
    if (main) {
      // The openings step up the tower on the two street sides.
      if (i === 4) { box(f, c, 4.6, 0.7, 1.25, [2, 4]); round(f, c, 7.6, 0.65, 1.5); f.sash(c, 11.4, 0.26, 1.1, { ...plain(), panes: [1, 1] }); }
      if (i === 6) { round(f, c - 0.5, 7.6, 0.6, 1.3); f.sash(c, 11.4, 0.26, 1.1, { ...plain(), panes: [1, 1] }); }
      if (i === 0 || i === 2) f.sash(c, 12.6, 0.26, 1.1, { ...plain(), panes: [1, 1] });
      clock(k, f, c);
    }
    f.sheet(STONE, quad(0, FOOT, f.length, 18.75));
    f.sheet(BUFF, quad(0, 18.75, f.length, y0));
    if (!k.far) { const n = main ? 9 : 4; for (let j = 0; j < n; j++) f.sheet(STONE, arched((f.length * (j + 0.5)) / n, 0.2, 18.9, 19.18, 0.1, 'round', 3), 0.012, []); }
    // Slim corner shafts on the clock stage.
    f.quoins(BUFF, 0, 1, 15.7, 18.75, 0.14, 0.14, 3.05, 0, 0.05);
    f.quoins(BUFF, f.length, -1, 15.7, 18.75, 0.14, 0.14, 3.05, 0, 0.05);
  }
  const path = ring;
  k.sweep(BUFF, path, true, course(14.35));
  k.sweep(BUFF, path, true, [[0, 15.1], [0.14, 15.25], [0.22, 15.45], [0.22, 15.6], [0, 15.75]]);
  k.sweep(BUFF, path, true, [[0, 18.65], [0.06, 18.7], [0.06, 18.82], [0, 18.85]]);
  k.sweep(BUFF, path, true, [[0, 19.4], [0.1, 19.5], [0.14, 19.7], [0.4, 19.95], [0.44, 20.12], [0.1, 20.2]]);
  k.sweep(BUFF, path, true, course(6.35));
  k.sweep(BUFF, path, true, base);
  // Dome: the plan keeps its cut corners all the way up.
  const scale = [[3.22, 20.12], [2.92, 20.75], [2.72, 21.4], [2.42, 22.25], [2.0, 23.05], [1.45, 23.75], [0.8, 24.25], [0.22, 24.5]] as P[], use = k.far ? [scale[0], scale[3], scale[7]] : scale;
  const loop = (r: number): P[] => ring.map(([x, z]) => [a + ((x - a) * r) / h, b + ((z - b) * r) / h]);
  for (let j = 1; j < use.length; j++) {
    const lo = loop(use[j - 1][0]), hi = loop(use[j][0]);
    for (let i = 0; i < 8; i++) { const q = (i + 1) % 8; k.poly(DOME, [[lo[i][0], use[j - 1][1], lo[i][1]], [lo[q][0], use[j - 1][1], lo[q][1]], [hi[q][0], use[j][1], hi[q][1]], [hi[i][0], use[j][1], hi[i][1]]], [lo[i][0] + lo[q][0] - 2 * a, 1, lo[i][1] + lo[q][1] - 2 * b]); }
  }
  k.lathe(ACORN, a, b, [[0.3, 24.35], [0.3, 24.55], [0.17, 24.7], [0.17, 25.3], [0.27, 25.4], [0.29, 25.7], [0.2, 25.95], [0, 26.15]], 10);
  k.block(ring, FOOT, 20);
}
/** Black dial with gold hour marks and hands, in an arched opening. */
function clock(k: Kit, f: Elevation, c: number) {
  const y = 15.75, r = 1.02, m = y + 1.28;
  const loop = arched(c, 2 * r + 0.06, y, m, r + 0.03, 'round', 10);
  if (k.far) { f.sheet(BLACK, arched(c, 2 * r, y, m, r, 'round', 4), 0.03, []); return; }
  f.holes.push(loop);
  f.band(STONE, loop, 0, -0.28);
  f.sheet(BLACK, loop, -0.28, []);
  f.relief(BUFF, between(arched(c, 2 * r + 0.85, m - 0.2, m, r + 0.42, 'round', 10), arched(c, 2 * r + 0.06, m - 0.2, m, r + 0.03, 'round', 10)), 0, 0.07);
  k.casts = false;
  const mark = (t: number, r0: number, r1: number, w: number, d: number) => { const s = Math.sin(t), v = Math.cos(t), p = (q: number, e: number): P => [c + s * q + v * e, m + v * q - s * e]; f.sheet(GOLD, [p(r0, w), p(r1, w), p(r1, -w), p(r0, -w)], d, []); };
  for (let i = 0; i < 12; i++) { const t = (i * Math.PI) / 6; if (i % 3 === 0) for (const e of [-0.05, 0.05]) mark(t + e, 0.7, 0.95, 0.018, -0.26); else mark(t, 0.7, 0.95, 0.026, -0.26); }
  mark(4.83 * (Math.PI / 6), -0.12, 0.55, 0.035, -0.235);
  mark(1.35, -0.18, 0.86, 0.025, -0.225);
  k.casts = true;
}

/** Long wing: slated hall rising out of flat-roofed side ranges, with a gabled bay and a cupola. */
function wing(k: Kit) {
  const m = 17.1, ridge = 17.1, pitch = 0.62, w = 3.9, e = 29.3, s = 27.15, W = 9.6, E = 24.5, flat = 10.42;
  for (const q of [-1, 1]) k.poly(SLATE, [[m, ridge, -10.8], [m, ridge, s + 0.3], [m + q * 7.95, ridge - pitch * 7.95, s + 0.3], [m + q * 7.95, ridge - pitch * 7.95, -10.8]], [q, 1, 0]);
  // Rows of small windows under the eaves.
  const clear = (f: Elevation) => { for (let x = 1.6; x < f.length - 1; x += 3.3) f.sash(x, 10.75, 2.1, 0.85, { frame: FRAME, reveal: WHITE, deep: 0.08, panes: [6, 2], meet: false }); f.sheet(STONE, quad(0, 10, f.length, 12.2)); };
  clear(k.wall([W, -0.2], [W, 8.9]));
  clear(k.wall([W, 17.1], [W, s]));
  clear(k.wall([E, s], [E, -8]));
  k.poly(LEAD, [[w, flat, -0.2], [w, flat, s], [W + 0.4, flat, s], [W + 0.4, flat, -0.2]], [0, 1, 0]);
  k.poly(LEAD, [[E - 0.4, flat, -8], [E - 0.4, flat, s], [e, flat, s], [e, flat, -8]], [0, 1, 0]);
  const rows = (f: Elevation, from: number, to: number, step: number) => { for (let x = from; x <= to; x += step) { box(f, x, 8.1, 0.95, 1.55); round(f, x, 4.9, 0.95, 1.85, [2, 4]); box(f, x, 1.9, 0.95, 1.6); if (f.out[1] === 0 || f.out[0] < 0) box(f, x, -0.6, 0.95, 1.2); } };
  const lay = (f: Elevation) => { f.sheet(STONE, quad(0, FOOT, f.length, 10.75)); f.mould(BUFF, 0, f.length, course(1.4)); f.mould(BUFF, 0, f.length, course(7.6)); f.mould(BUFF, 0, f.length, [[0, 10.6], [0.08, 10.65], [0.08, 10.85], [-0.35, 10.92], [-0.35, 10.4]]); };
  const west = k.wall([w, -0.2], [w, 8.9]), west2 = k.wall([w, 17.1], [w, s]), east = k.wall([e, s], [e, -8]), south = k.wall([w, s], [e, s]);
  rows(west, 1.7, 8.2, 2.5); lay(west);
  rows(west2, 1.8, 9, 2.6); lay(west2);
  for (let x = 1.8; x < 34; x += 2.9) { box(east, x, 8.1, 0.95, 1.55); round(east, x, 4.9, 0.95, 1.85, [2, 4]); }
  lay(east);
  rows(south, 1.4, 4.5, 2.6);
  south.sheet(STONE, [[0, FOOT], [south.length, FOOT], [south.length, 10.75], [E + 0.35 - w, 10.75], [E + 0.35 - w, 12.1], [m - w, ridge - 0.05], [W - 0.35 - w, 12.1], [W - 0.35 - w, 10.75], [0, 10.75]]);
  k.wall([e, -8], [24.3, -8]).sheet(STONE, quad(0, FOOT, e - 24.3, 10.75));

  // Projecting bay with the great arched window.
  const bay = -0.9, b0 = 8.95, b1 = 17.05, f = k.wall([bay, b0], [bay, b1]), c = f.length / 2;
  f.sash(c, 8.2, 1.7, 3.5, { ...plain({ deep: 0.35 }), panes: [5, 7], head: 'round', rise: 0.85, meet: false, lintel: { mat: BUFF, high: 0.4, proud: 0.1, key: true } });
  for (const d of [-2.6, 2.6]) { box(f, c + d, 8.1, 0.9, 1.5); round(f, c + d, 4.9, 0.95, 1.85, [2, 4]); }
  f.sash(c, 1.35, 1.8, 2.6, { ...plain(), frame: BLACK, panes: [4, 4], head: 'round', rise: 0.9, lintel: { mat: BUFF, high: 0.4, proud: 0.08 } });
  curly(f, c, c, 13.1, 16.2);
  if (!k.far) {
    for (const d of [-1.05, 1.05]) f.bar(BUFF, c + d - 0.18, c + d + 0.18, 8.2, 11.7, 0, 0.14);
    f.bar(BUFF, c - 1.2, c + 1.2, 7.7, 7.9, 0, 0.75);
    k.poly(BUFF, [f.at(c - 1.2, 7.7, 0), f.at(c + 1.2, 7.7, 0), f.at(c + 1.2, 7.7, 0.75), f.at(c - 1.2, 7.7, 0.75)], [0, -1, 0]);
    k.casts = false;
    for (const [p, q] of [[f.plan(c - 1.15, 0.7), f.plan(c + 1.15, 0.7)], [f.plan(c - 1.15, 0.02), f.plan(c - 1.15, 0.7)], [f.plan(c + 1.15, 0.7), f.plan(c + 1.15, 0.02)]]) { const g = k.wall(p, q); g.bar(IRON, 0, g.length, 8.75, 8.8, -0.02, 0.02); for (let x = 0; x <= g.length + 0.01; x += 0.16) g.bar(IRON, x - 0.01, x + 0.01, 7.9, 8.75, -0.01, 0.01); }
    k.casts = true;
    f.mould(BUFF, 0, f.length, course(1.1));
  }
  for (const [p, q] of [[[w, b0], [bay, b0]], [[bay, b1], [W + 1, b1]]] as [P, P][]) { const g = k.wall(p[0] === w ? [W + 1, b0] : p, q); for (const x of p[0] === w ? [g.length - 2.4] : [2.4]) { box(g, x, 8.1, 0.9, 1.5); round(g, x, 4.9, 0.95, 1.85, [2, 4]); } g.sheet(STONE, quad(0, FOOT, g.length, 12.1)); }
  const mid = (b0 + b1) / 2;
  for (const q of [-1, 1]) k.poly(SLATE, [[bay + 0.4, 14.6, mid], [14, 14.6, mid], [14, 11.95, mid + q * 4.4], [bay + 0.4, 11.95, mid + q * 4.4]], [0, 1, q]);
  k.block([[w, -0.2], [w, s], [e, s], [e, -8], [24.3, -8], [24.3, -0.2]], FOOT, 10.8, 'concrete', false);
  k.block([[bay, b0], [bay, b1], [w, b1], [w, b0]], FOOT, 12);
  cupola(k, 16.95, 12.3, 23.6, 1.35);
}

/** White louvred lantern with a copper cap and a gold vane. */
function cupola(k: Kit, a: number, b: number, top: number, r: number) {
  const base = top - 5.4, o = Math.PI / 8;
  k.lathe(LEAD, a, b, [[r * 1.42, base - 2.4], [r * 1.42, base]], 4, false, Math.PI / 4);
  k.lathe(WHITE, a, b, [[r * 1.12, base - 0.1], [r * 1.18, base + 0.05], [r * 1.18, base + 0.7], [r, base + 0.8], [r, top - 2.0], [r * 1.16, top - 1.85], [r * 1.2, top - 1.6], [r * 0.9, top - 1.55]], 8, false, o);
  k.lathe(COPPER, a, b, k.far ? [[r * 1.12, top - 1.6], [r * 0.8, top - 0.7], [0, top]] : [[r * 1.12, top - 1.6], [r * 1.1, top - 1.2], [r * 0.95, top - 0.8], [r * 0.65, top - 0.45], [r * 0.25, top - 0.2], [0.1, top + 0.1], [0.05, top + 0.8], [0, top + 0.85]], 8, false, o);
  if (k.far) return;
  k.casts = false;
  const ap = r * Math.cos(o), side = 2 * r * Math.sin(o);
  for (let i = 0; i < 8; i++) {
    const t = (i * Math.PI) / 4, d: P = [Math.cos(t), Math.sin(t)], u: P = [-d[1], d[0]], q = side / 2 - 0.14;
    const f = k.wall([a + d[0] * ap + u[0] * q, b + d[1] * ap + u[1] * q], [a + d[0] * ap - u[0] * q, b + d[1] * ap - u[1] * q]);
    for (let y = base + 1.0; y < top - 2.25; y += 0.17) k.poly(WHITE, [f.at(0, y, 0.07), f.at(f.length, y, 0.07), f.at(f.length, y + 0.15, 0.005), f.at(0, y + 0.15, 0.005)], f.way(0, 0.4, 1));
  }
  k.lathe(IRON, a, b, [[0.025, top + 0.7], [0.02, top + 2.3], [0, top + 2.35]], 5);
  for (const z of [0, 1]) k.poly(GOLD, [[a - 0.55, top + 1.75, b], [a + 0.5, top + 1.75, b], [a + 0.6, top + 2.05, b], [a - 0.3, top + 2.0, b]], [0, 0, z ? 1 : -1]);
  k.casts = true;
}

/**
 * The squash centre and links behind. The masses and roof heights are measured; no photograph shows the walls,
 * so the pale stone and windows follow the college map drawing.
 */
function squash(k: Kit) {
  const n = 33.0, s = 55.4, w = 7.2, e = 25.6, y0 = 11.85, top = 16.4, run = 7.35;
  const ring: P[] = [[w, n], [w, s], [e, s], [e, n]];
  for (let i = 0; i < 4; i++) {
    const f = k.wall(ring[i], ring[(i + 1) % 4]);
    if (i !== 2) for (let x = 2; x < f.length - 1.2; x += 2.9) if (i || x < 4.5 || x > 14.5) { box(f, x, 8.8, 1.1, 1.8); box(f, x, 5.2, 1.1, 1.9); box(f, x, 1.6, 1.1, 1.9); }
    f.sheet(STONE, quad(0, FOOT, f.length, y0));
    f.mould(BUFF, 0, f.length, course(4.4));
  }
  k.sweep(BUFF, ring, true, [[0, 11.4], [0.3, 11.7], [0.4, 11.9], [0, 12.0]]);
  const o = 0.4, A: V[] = [[w - o, y0, n - o], [w - o, y0, s + o], [e + o, y0, s + o], [e + o, y0, n - o]], B: V[] = [[w - o + run, top, n - o + run], [w - o + run, top, s + o - run], [e + o - run, top, s + o - run], [e + o - run, top, n - o + run]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.poly(SLATE, [A[i], A[j], B[j], B[i]], [A[i][0] + A[j][0] - w - e, 1, A[i][2] + A[j][2] - n - s]); }
  k.poly(LEAD, B, [0, 1, 0]);
  // Flat-topped dormers on the north and south slopes.
  for (const [z, d] of [[n, -1], [s - 1.4, 1]] as const) {
    const f = d < 0 ? k.wall([20.3, z], [12.4, z]) : k.wall([12.4, z], [20.3, z]);
    for (const x of [1.4, 3.1, 4.8, 6.5]) f.sash(x, 12.9, 1.0, 1.1, { ...plain(), panes: [2, 2] });
    f.sheet(STONE, quad(0, 12, f.length, 14.5));
    k.box(LEAD, 12.3, 20.4, d < 0 ? z + 0.4 : z - 4, d < 0 ? z + 4 : z - 0.4, 12.4, 14.62, { top: LEAD });
  }
  // West gabled bay.
  const g = k.wall([4.1, 38.7], [4.1, 47.7]), c = g.length / 2;
  for (const d of [-2.6, 0, 2.6]) { box(g, c + d, 8.8, 1.1, 1.8); box(g, c + d, 5.2, 1.1, 1.9); }
  g.sash(c, 1.0, 1.9, 2.7, { ...plain(), frame: BLACK, panes: [4, 4] });
  g.sheet(STONE, [[0, FOOT], [g.length, FOOT], [g.length, 12.35], [c, 15.15], [0, 12.35]]);
  g.mould(BUFF, 0, g.length, course(4.4));
  for (const [p, q] of [[[w, 38.7], [4.1, 38.7]], [[4.1, 47.7], [w, 47.7]]] as [P, P][]) k.wall(p, q).sheet(STONE, quad(0, FOOT, 3.1, 12.3));
  for (const q of [-1, 1]) k.poly(SLATE, [[3.8, 15.1, 43.2], [13, 15.1, 43.2], [13, 12.25, 43.2 + q * 4.75], [3.8, 12.25, 43.2 + q * 4.75]], [0, 1, q]);
  cupola(k, 16.5, 44.1, 20.6, 1.0);
  // Link to the gymnasium, stair tower, courts and low range.
  k.box(STONE, 21, 24.7, 27.15, 33, FOOT, 9.7, { top: LEAD });
  k.box(STONE, 10, 24.7, 27.15, 33, FOOT, 8.7, { top: LEAD, solid: 'concrete' });
  k.box(STONE, 24.7, 30.1, 26.1, 31.2, FOOT, 12.85, { top: LEAD, solid: 'concrete' });
  const E = k.wall([48.4, 46.4], [48.4, 34]);
  for (const x of [2.4, 6.2, 10]) box(E, x, 9, 1.6, 2);
  E.sheet(STONE, quad(0, FOOT, E.length, 13.4));
  k.wall([48.4, 34], [25.6, 34]).sheet(STONE, quad(0, FOOT, 22.8, 13.4));
  const S = k.wall([25.6, 47.7], [48.4, 47.7]);
  S.sheet(STONE, quad(0, FOOT, S.length, 10.9));
  k.poly(LEAD, [[25.6, 13.3, 34], [25.6, 13.3, 45], [48.4, 13.3, 45], [48.4, 13.3, 34]], [0, 1, 0]);
  k.poly(SLATE, [[25.6, 13.45, 44.6], [48.4, 13.45, 44.6], [48.4, 10.7, 47.9], [25.6, 10.7, 47.9]], [0, 1, 1]);
  k.poly(STONE, [[48.4, 13.45, 46.4], [48.4, 13.45, 44.6], [48.4, 10.7, 47.7], [48.4, FOOT, 47.7], [48.4, FOOT, 46.4]], [1, 0, 0]);
  const L = k.wall([25.6, 55.3], [44.8, 55.3]);
  for (let x = 2.2; x < 18; x += 3) box(L, x, 1.6, 1.5, 2.2);
  L.sheet(STONE, quad(0, FOOT, L.length, 6.7));
  k.wall([44.8, 55.3], [44.8, 47.7]).sheet(STONE, quad(0, FOOT, 7.6, 6.7));
  k.poly(LEAD, [[25.6, 6.6, 47.7], [25.6, 6.6, 55.3], [44.8, 6.6, 55.3], [44.8, 6.6, 47.7]], [0, 1, 0]);
  if (!k.far) k.sweep(BUFF, [[25.6, 55.3], [44.8, 55.3], [44.8, 47.7]], false, [[0, 6.45], [0.1, 6.5], [0.1, 6.75], [-0.25, 6.8], [-0.25, 6.5]]);
  k.block(ring, FOOT, 12.4);
  k.block([[4.1, 38.7], [4.1, 47.7], [w, 47.7], [w, 38.7]], FOOT, 12.4);
  k.block([[25.6, 34], [25.6, 47.7], [48.4, 47.7], [48.4, 34]], FOOT, 13.3);
  k.block([[25.6, 47.7], [25.6, 55.3], [44.8, 55.3], [44.8, 47.7]], FOOT, 6.7);
}

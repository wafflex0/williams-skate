import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type Mat, type P, type V } from './masonry';
import type { Landmark } from './types';

const RUBBLE = mat('stoneWall', '#817f79'), STONE = mat('trim', '#cfc3aa'), SLATE = mat('slateRoof', '#4c5257'), COPPER = mat('trim', '#86a593');
const LEAD = mat('flatRoof', '#8f908c'), DOOR = mat('trim', '#3f2a1d'), IRON = mat('trim', '#1d1f20'), PAVE = mat('trim', '#b9b2a3');

/** Heights and plan lines are read from the 2024 lidar, in metres from the building's ground level. */
const FOOT = -3.7;
const NAVE = { w: -16.6, e: 0.5, s: -4.9, n: -23.2, mid: -8.05, ridge: 21.5 };
const CROSS = { w: -21.3, e: 5.2, s: -23.2, n: -35.9, mid: -29.55 };
const TOWER = { a: 2.45, b: -1.5 };

/** Thompson Memorial Chapel, 1905: a cross-shaped church with a tall south-east tower. */
export const thompson: Landmark = {
  osmId: '214110565', name: 'Thompson Memorial Chapel',
  build(ctx) {
    const k = new Kit(ctx, 82, 32.2, 14.028);
    body(k);
    narthex(k);
    porch(k);
    tower(k);
    return k.finish();
  },
};

/** Gable wall with a stone coping standing above the roof. */
function gable(k: Kit, e: Elevation, half: number, apex: number, knee: number, slopeTo: number) {
  const c = e.length / 2;
  const edge: P[] = [[c + half, knee], [c + slopeTo, knee + 0.35], [c, apex], [c - slopeTo, knee + 0.35], [c - half, knee]];
  e.sheet(RUBBLE, [[c - half, FOOT], [c + half, FOOT], ...edge]);
  // Back of the gable where it rises above the slates.
  k.poly(RUBBLE, [e.at(c - half, knee, -0.45), e.at(c - slopeTo, knee + 0.35, -0.45), e.at(c, apex, -0.45), e.at(c + slopeTo, knee + 0.35, -0.45), e.at(c + half, knee, -0.45), e.at(c, apex - 6, -0.45)], e.way(0, 0, -1));
  for (const s of [-1, 1]) k.poly(RUBBLE, [e.at(c + s * half, 12.4, 0), e.at(c + s * half, 12.4, -0.5), e.at(c + s * half, knee, -0.5), e.at(c + s * half, knee, 0)], e.way(s, 0, 0));
  for (let i = 1; i < edge.length; i++) {
    const p = edge[i - 1], q = edge[i];
    k.poly(STONE, [e.at(...p, 0.08), e.at(...q, 0.08), e.at(...q, -0.5), e.at(...p, -0.5)], e.way(p[1] === q[1] ? 0 : Math.sign(p[0] - c + q[0] - c), 1.5, 0));
    if (!k.far) for (const [d, w] of [[0.08, 1], [-0.5, -1]] as const) k.poly(STONE, [e.at(...p, d), e.at(...q, d), e.at(q[0], q[1] - 0.28, d), e.at(p[0], p[1] - 0.28, d)], e.way(0, 0, w));
  }
  if (!k.far) {
    e.relief(STONE, [[c - 0.28, apex - 0.2], [c + 0.28, apex - 0.2], [c + 0.16, apex + 0.35], [c, apex + 0.6], [c - 0.16, apex + 0.35]], -0.45, 0.05);
    e.mould(STONE, c - half, c + half, [[0, 1.9], [0.14, 1.9], [0.14, 2.02], [0, 2.2]]);
  }
}

function body(k: Kit) {
  const { w, e, s, n, mid, ridge } = NAVE, eave = 12.55;
  // Side walls with four bays between buttresses.
  for (const [left, right, west] of [[[w, n], [w, s], true], [[e, s], [e, n], false]] as [P, P, boolean][]) {
    const f = k.wall(left, right), L = f.length, along = (v: number) => (west ? v - n : s - v);
    const joints = [-19.3, -14.75, -10.3];
    const marks = [n, ...joints, s - 0.8];
    for (let i = 0; i < 4; i++) {
      const v = (marks[i] + marks[i + 1]) / 2;
      if (!west && v > -7.2) continue;
      f.gothic(along(v), 4.5, 1.9, 7.9, 1.85, { stone: STONE, lights: 2, circle: true });
    }
    f.sheet(RUBBLE, quad(0, FOOT, L, eave));
    f.mould(STONE, 0, L, [[0.14, FOOT], [0.14, 1.95], [0, 2.2]]);
    f.mould(STONE, 0, L, [[0, 11.55], [0.12, 11.65], [0.12, 11.8], [0, 11.95]]);
    f.mould(STONE, 0, L, [[0, 12.1], [0.3, 12.45], [0.34, 12.8], [0.1, 12.95], [-0.2, 13.0]]);
    for (const v of [...joints, ...(west ? [s - 0.45] : [])]) f.buttress(RUBBLE, STONE, along(v), 0.85, FOOT, [[2.1, 1.15], [5.1, 0.95], [8.3, 0.6]], { quoin: 0.32 });
  }
  // South gable, seen above the narthex.
  const south = k.wall([w, s], [e, s]);
  south.gothic(mid - w, 9.1, 4.3, 11.4, 3.5, { stone: STONE, lights: 5, splay: 0.3, bar: 0.13, deep: 0.45 });
  south.gothic(mid - w, 18.3, 0.34, 19.2, 0.3, { stone: STONE, lights: 1, hood: false, splay: 0.08, band: 0.12, deep: 0.25 });
  gable(k, south, mid - w, 22.4, 13.6, 6.25);
  south.mould(STONE, mid - w - 4.4, mid - w + 4.4, [[0, 16.6], [0.12, 16.68], [0.12, 16.8], [0, 16.95]]);
  if (!k.far) {
    south.buttress(RUBBLE, STONE, 0.5, 1, 8, [[12.2, 0.55]], { quoin: 0.35 });
  }

  // Slates. Nave: steep above, easier near the eaves.
  const cut = [[0, ridge], [4.95, 14.95], [8.45, 13.25], [8.9, 12.75]] as P[];
  const run = (side: number, b0: number, b1: number) => { for (let i = 1; i < cut.length; i++) { const [r0, y0] = cut[i - 1], [r1, y1] = cut[i]; k.poly(SLATE, [[mid + side * r0, y0, b0], [mid + side * r1, y1, b0], [mid + side * r1, y1, b1], [mid + side * r0, y0, b1]], [side, 1, 0]); } };
  for (const side of [-1, 1]) run(side, s - 0.3, n);
  for (const side of [-1, 1]) k.poly(SLATE, [[mid, ridge, n], [mid + side * 6.3, 12.9, n], [mid + side * 6.3, 12.9, CROSS.n], [mid, ridge, CROSS.n]], [side, 1, 0]);
  // Crossing arms.
  for (const side of [-1, 1]) k.poly(SLATE, [[CROSS.w + 0.3, ridge, CROSS.mid], [CROSS.e - 0.3, ridge, CROSS.mid], [CROSS.e - 0.3, 12.75, CROSS.mid + side * 6.5], [CROSS.w + 0.3, 12.75, CROSS.mid + side * 6.5]], [0, 1, side]);
  if (!k.far) {
    k.box(COPPER, mid - 0.14, mid + 0.14, CROSS.n, s - 0.4, ridge - 0.12, ridge + 0.12);
    k.box(COPPER, CROSS.w + 0.4, CROSS.e - 0.4, CROSS.mid - 0.14, CROSS.mid + 0.14, ridge - 0.12, ridge + 0.12);
  }
  for (const [e2, west] of [[k.wall([CROSS.w, CROSS.n], [CROSS.w, CROSS.s]), true], [k.wall([CROSS.e, CROSS.s], [CROSS.e, CROSS.n]), false]] as [Elevation, boolean][]) {
    const c = e2.length / 2;
    e2.gothic(c, 4.4, 4.2, 9.1, 4.0, { stone: STONE, lights: 4, splay: 0.3, bar: 0.14, deep: 0.45, transom: 6.4 });
    e2.gothic(c, 17.6, 0.36, 18.6, 0.32, { stone: STONE, lights: 1, hood: false, splay: 0.08, band: 0.12, deep: 0.25 });
    gable(k, e2, c, 22.3, 14.7, 5.6);
    e2.mould(STONE, c - 4.3, c + 4.3, [[0, 15.9], [0.12, 15.98], [0.12, 16.1], [0, 16.25]]);
    for (const q of [0.55, e2.length - 0.55]) e2.buttress(RUBBLE, STONE, q, 1, FOOT, [[2.1, 1.3], [6.6, 1.05], [10.8, 0.65]], { quoin: 0.36 });
    // Short side walls of the arms.
    const a0 = west ? CROSS.w : NAVE.e, a1 = west ? NAVE.w : CROSS.e;
    const sw = k.wall([a0, CROSS.s], [a1, CROSS.s]), nw = west ? k.wall([mid - 4.95, CROSS.n], [a0, CROSS.n]) : k.wall([a1, CROSS.n], [mid + 4.95, CROSS.n]);
    sw.gothic(sw.length / 2 + (west ? 0.25 : -0.25), 4.4, 2, 7.7, 1.9, { stone: STONE, lights: 2, circle: true });
    for (const f of [sw, nw]) {
      f.sheet(RUBBLE, quad(0, FOOT, f.length, 12.6));
      f.mould(STONE, 0, f.length, [[0.14, FOOT], [0.14, 1.95], [0, 2.2]]);
      f.mould(STONE, 0, f.length, [[0, 12.0], [0.3, 12.35], [0.34, 12.7], [0.1, 12.85], [-0.2, 12.9]]);
      const corner = (f === sw) === west ? 0.55 : f.length - 0.55;
      f.buttress(RUBBLE, STONE, corner, 1, FOOT, [[2.1, 1.3], [6.6, 1.05], [10.8, 0.65]], { quoin: 0.36 });
    }
  }
  chancel(k);
  k.block([[w, n], [w, s], [e, s], [e, n]], FOOT, 13);
  k.block([[CROSS.w, CROSS.n], [CROSS.w, CROSS.s], [CROSS.e, CROSS.s], [CROSS.e, CROSS.n]], FOOT, 13);
}

/** Five-sided east end (it faces north here) with flat-roofed rooms on each side. */
function chancel(k: Kit) {
  const m = NAVE.mid, top = 13.7, ring: P[] = [[m + 5, CROSS.n], [m + 5, -41.2], [m + 2.45, -44.4], [m - 2.45, -44.4], [m - 5, -41.2], [m - 5, CROSS.n]];
  for (let i = 1; i < ring.length; i++) {
    const f = k.wall(ring[i - 1], ring[i]), L = f.length;
    if (i === 3) f.gothic(L / 2, 4.2, 2.9, 9.0, 2.6, { stone: STONE, lights: 3, splay: 0.25 });
    else if (i === 2 || i === 4) f.gothic(L / 2, 4.2, 1.9, 9.0, 2.0, { stone: STONE, lights: 2, circle: true });
    f.sheet(RUBBLE, quad(0, FOOT, L, top));
  }
  const course = (p: P[]) => k.sweep(STONE, ring, false, p);
  course([[0.16, FOOT], [0.16, -1.8], [0, -1.5]]);
  course([[0, 2.3], [0.13, 2.4], [0.13, 2.55], [0, 2.75]]);
  course([[0, 13.1], [0.3, 13.4], [0.34, 13.75], [0.1, 13.9], [-0.2, 13.95]]);
  for (const c of [ring[2], ring[3]]) {
    // Buttresses on the two outer corners point along the diagonal.
    const d = Math.sign(c[0] - m), o: P = [d * 0.4, -0.917], r: P = [-o[1], o[0]];
    const f = k.wall([c[0] + r[0] * 0.5, c[1] + r[1] * 0.5], [c[0] - r[0] * 0.5, c[1] - r[1] * 0.5]);
    f.buttress(RUBBLE, STONE, 0.5, 0.9, FOOT, [[-1.6, 1.1], [3, 0.9], [8.4, 0.6]], { quoin: 0.34 });
  }
  const end: V = [m, 21.2, -39.2], q = ring.map(([a, b]): V => [m + (a - m) * 1.07, top + 0.1, b - (b < -44 ? 0.35 : b < -41 ? 0.2 : 0)]), start: V = [m, 21.2, CROSS.n];
  k.poly(SLATE, [start, end, q[1], q[0]], [1, 1, 0]);
  k.poly(SLATE, [start, end, q[4], q[5]], [-1, 1, 0]);
  k.poly(SLATE, [end, q[1], q[2]], [1, 1, -1]);
  k.poly(SLATE, [end, q[2], q[3]], [0, 1, -1]);
  k.poly(SLATE, [end, q[3], q[4]], [-1, 1, -1]);
  if (!k.far) k.box(COPPER, m - 0.14, m + 0.14, -39.3, CROSS.n, 21.08, 21.32);
  // Stone gable between the crossing and the lower chancel roof.
  if (!k.far) for (const s of [-1, 1]) {
    const a = m + s * 5.4, p: V[] = [[m, 22.4, -35.7], [a, 14.9, -35.7], [a, 13.6, -35.7], [m, 20.9, -35.7]];
    for (const [b, d] of [[-35.45, 1], [-35.95, -1]]) k.poly(STONE, p.map((v): V => [v[0], v[1], b]), [0, 0, d]);
    k.poly(STONE, [[m, 22.4, -35.45], [a, 14.9, -35.45], [a, 14.9, -35.95], [m, 22.4, -35.95]], [s, 1, 0]);
  }
  k.block(ring, FOOT, top);
  // Vestries.
  for (const [a0, a1, y] of [[-21.4, -16.6, 6.5], [-16.6, m - 5, 9], [m + 5, 0.7, 9], [0.7, 5.4, 6.5]]) {
    const outline: P[] = [[a0, CROSS.n], [a0, -41.1], [a1, -41.1], [a1, CROSS.n]], low = y < 7, west = a0 < m;
    const back = k.wall([a1, -41.1], [a0, -41.1]);
    for (const t of low ? [0.3, 0.7] : [0.5]) for (const v of low ? [-1.3, 2.6] : [-1.3, 2.6, 6]) back.sash(back.length * t, v, 0.85, 1.7, { frame: DOOR, reveal: STONE, panes: [2, 3], deep: 0.22, casing: { mat: STONE, wide: 0.18 } });
    back.sheet(RUBBLE, quad(0, FOOT, back.length, y));
    const outer = west ? k.wall([a0, -41.1], [a0, CROSS.n]) : k.wall([a1, CROSS.n], [a1, -41.1]);
    if (low) for (const t of [0.3, 0.7]) for (const v of [-1.3, 2.6]) outer.sash(outer.length * t, v, 0.85, 1.7, { frame: DOOR, reveal: STONE, panes: [2, 3], deep: 0.22, casing: { mat: STONE, wide: 0.18 } });
    outer.sheet(RUBBLE, quad(0, FOOT, outer.length, y));
    k.poly(LEAD, outline.map(([a, b]): V => [a, y + 0.1, b]), [0, 1, 0]);
    const ringed = west ? [[a1, -41.1], [a0, -41.1], [a0, CROSS.n]] as P[] : [[a1, CROSS.n], [a1, -41.1], [a0, -41.1]] as P[];
    k.sweep(STONE, ringed, false, [[0, y - 0.55], [0.12, y - 0.45], [0.12, y - 0.3], [0, y - 0.2]]);
    k.sweep(STONE, ringed, false, [[0, y - 0.12], [0.07, y - 0.12], [0.07, y + 0.1], [-0.3, y + 0.2], [-0.3, y]]);
    k.sweep(STONE, ringed, false, [[0.14, FOOT], [0.14, -1.9], [0, -1.65]]);
    k.block(outline, FOOT, y);
  }
}

/** Low battlemented aisle across the south front. */
function narthex(k: Kit) {
  const b = 0.5, a0 = -15.1, a1 = -1.9, f = k.wall([a0, b], [a1, b]), at = (a: number) => a - a0;
  for (const a of [-12.5, -8.15, -4.0]) f.gothic(at(a), 2.75, 2.2, 4.5, 1.6, { stone: STONE, lights: 3 });
  f.sheet(RUBBLE, quad(0, FOOT, f.length, 7.0));
  const w = k.wall([a0, -4.9], [a0, b]);
  w.sheet(RUBBLE, quad(0, FOOT, w.length, 7.0));
  k.sweep(STONE, [[a0, -4.9], [a0, b], [a1, b]], false, [[0.16, FOOT], [0.16, 1.95], [0, 2.25]]);
  k.sweep(STONE, [[a0, -4.9], [a0, b], [a1, b]], false, [[0, 6.85], [0.16, 7.0], [0.16, 7.16], [0, 7.3]]);
  k.box(LEAD, a0, a1, -4.9, b - 0.3, 6.6, 7.55, { top: LEAD });
  f.battlement(STONE, STONE, 0, f.length, 7.0, 7.85, 8.25, 13, 0.35);
  w.battlement(STONE, STONE, 0, w.length - 0.36, 7.0, 7.85, 8.25, 5, 0.35);
  for (const a of [-14.55, -10.3, -6.0]) {
    f.buttress(RUBBLE, STONE, at(a), 0.8, FOOT, [[2.1, 1.0], [5.6, 0.72]], { quoin: 0.34 });
    pier(k, f, at(a), 0.7, 6.3, 8.55, 0.22);
  }
  k.block([[a0, -4.9], [a0, b], [a1, b], [a1, -4.9]], FOOT, 8);
}
/** Small gabled pier that carries a buttress up through a parapet. */
function pier(k: Kit, f: Elevation, s: number, w: number, y0: number, y1: number, d: number) {
  if (k.far) return;
  const h = w / 2;
  f.relief(STONE, [[s - h, y0], [s + h, y0], [s + h, y1 - 0.25], [s, y1 + 0.2], [s - h, y1 - 0.25]], 0, d);
  k.poly(STONE, [f.at(s - h, 7, -0.36), f.at(s + h, 7, -0.36), f.at(s + h, y1 - 0.25, -0.36), f.at(s, y1 + 0.2, -0.36), f.at(s - h, y1 - 0.25, -0.36)], f.way(0, 0, -1));
  for (const e of [-1, 1]) {
    k.poly(STONE, [f.at(s + e * h, 7, 0), f.at(s + e * h, 7, -0.36), f.at(s + e * h, y1 - 0.25, -0.36), f.at(s + e * h, y1 - 0.25, 0)], f.way(e, 0, 0));
    k.poly(STONE, [f.at(s + e * h, y1 - 0.25, 0), f.at(s, y1 + 0.2, 0), f.at(s, y1 + 0.2, -0.36), f.at(s + e * h, y1 - 0.25, -0.36)], f.way(e, 1, 0));
  }
}

/** Gabled west porch, its steps and the walls beside them. */
function porch(k: Kit) {
  const a0 = -20.3, a1 = -15.1, b0 = -4.4, b1 = 0.0, mid = -2.2, floor = 1.66;
  const f = k.wall([a0, b0], [a0, b1]), c = f.length / 2;
  // Doorway: three arched orders stepping in to a wooden door.
  doorway(k, f, c, floor, 1.75, 1.35, 1.35, 3);
  const top: P[] = [[f.length, 6.3], [c + 1.9, 6.45], [c, 7.75], [c - 1.9, 6.45], [0, 6.3]];
  f.sheet(RUBBLE, [[0, FOOT], [f.length, FOOT], ...top]);
  for (let i = 1; i < top.length; i++) {
    const p = top[i - 1], q = top[i];
    k.poly(STONE, [f.at(...p, 0.1), f.at(...q, 0.1), f.at(...q, -0.45), f.at(...p, -0.45)], f.way(Math.sign((p[0] + q[0]) / 2 - c) * 0.8, 1, 0));
    if (!k.far) for (const [d, w] of [[0.1, 1], [-0.45, -1]] as const) k.poly(STONE, [f.at(...p, d), f.at(...q, d), f.at(q[0], q[1] - 0.24, d), f.at(p[0], p[1] - 0.24, d)], f.way(0, 0, w));
  }
  const south = k.wall([a0, b1], [a1, b1]);
  south.gothic(2.5, 2.75, 1.05, 3.9, 0.85, { stone: STONE, lights: 2, circle: true, bar: 0.07 });
  south.sheet(RUBBLE, quad(0, FOOT, south.length, 5.95));
  k.wall([a1, b0], [a0, b0]).sheet(RUBBLE, quad(0, FOOT, a1 - a0, 5.95));
  k.sweep(STONE, [[a1, b0], [a0, b0], [a0, b1], [a1, b1]], false, [[0.16, FOOT], [0.16, 1.95], [0, 2.25]]);
  for (const s of [-1, 1]) {
    const e = mid + s * 2.45;
    k.poly(COPPER, [[a0 + 0.3, 7.12, mid], [a1, 7.12, mid], [a1, 5.9, e], [a0 + 0.3, 5.9, e]], [0, 1, s]);
    if (!k.far) k.sweep(STONE, s > 0 ? [[a0, b1], [a1, b1]] : [[a1, b0], [a0, b0]], false, [[0, 5.5], [0.2, 5.75], [0.24, 5.98], [0, 6.02]]);
  }
  for (const [s, t] of [[0.45, 0], [f.length - 0.45, 0]]) f.buttress(RUBBLE, STONE, s, 0.8, FOOT, [[2.1, 0.75 + t], [4.4, 0.5]], { quoin: 0.32 });
  k.block([[a0, b0], [a0, b1], [a1, b1], [a1, b0]], FOOT, 7);

  // Two short flights with a landing between, as the lidar shows, and low walls either side.
  const w = 3.1, m2 = mid;
  const slab = (x0: number, x1: number, y: number) => k.box(PAVE, x0, x1, m2 - w / 2, m2 + w / 2, y - 0.6, y, { solid: 'concrete' });
  slab(-21.6, a0 + 0.4, floor);
  k.steps(PAVE, [-21.6, m2], [-1, 0], w, floor, 4, 0.155, 0.33);
  slab(-23.9, -22.55, 1.04);
  k.steps(PAVE, [-23.9, m2], [-1, 0], w, 1.04, 5, 0.155, 0.34);
  for (const s of [-1, 1]) {
    const b = m2 + s * (w / 2 + 0.22);
    k.parapet(RUBBLE, STONE, [-22.5, b], [a0 - 0.75, b], 0.4, -0.6, floor + 0.55, 'Chapel wall');
    k.parapet(RUBBLE, STONE, [-25.4, b], [-22.5, b], 0.4, -0.8, 1.5, 'Chapel wall');
    const h = m2 + s * (w / 2 - 0.25);
    k.handrail(IRON, [[-25.4, 1.15, h], [-23.7, 1.92, h], [-22.55, 1.92, h], [-21.4, 2.55, h]], (p) => (p[0] < -24.9 ? 0.2 : p[0] < -23.6 ? 1.0 : p[0] < -22.4 ? 1.03 : 1.6));
  }
}

/** Pointed doorway in stepped orders with a panelled double door. Cuts its hole in `f`. */
function doorway(k: Kit, f: Elevation, c: number, y: number, w: number, spring: number, rise: number, orders: number, step = 0.2, deep = 0.28) {
  const ys = y + spring, loop = (i: number) => arched(c, w + 2 * step * i, y, ys, rise + step * 1.15 * i, 'pointed', k.far ? 2 : 7);
  if (k.far) { f.sheet(DOOR, loop(0), 0.04, []); return; }
  f.holes.push(loop(orders));
  for (let i = orders; i > 0; i--) {
    const d = -(orders - i) * deep;
    f.band(STONE, loop(i), d, d - deep);
    f.sheet(STONE, between(loop(i), loop(i - 1)), d - deep, []);
    // A round shaft in each angle.
    for (const e of [-1, 1]) {
      const p = f.plan(c + e * (w / 2 + step * i - 0.07), d - deep + 0.07);
      k.lathe(STONE, p[0], p[1], [[0.1, y], [0.1, y + 0.3], [0.065, y + 0.36], [0.065, ys - 0.14], [0.11, ys - 0.02], [0.11, ys + 0.06]], 7);
    }
    f.strip(STONE, archCurve(c, w + 2 * step * i - 0.12, ys, rise + step * 1.15 * i - 0.07, 'pointed', 7), 0.11, d - deep, d - deep + 0.1);
  }
  const d = -orders * deep;
  f.band(STONE, loop(0), d, d - 0.15);
  f.sheet(DOOR, loop(0), d - 0.15, []);
  k.casts = false;
  const top = ys + rise, h = w / 2;
  for (let i = -4; i <= 4; i++) { const s = c + (i * h) / 4.5, t = Math.abs(s - c) / h, e = i === 0 ? top : ys + rise * Math.sqrt(Math.max(0, 1 - t * t * 1.15)) * 0.98; f.sheet(IRON, quad(s - (i ? 0.012 : 0.025), y, s + (i ? 0.012 : 0.025), e), d - 0.14, []); }
  for (const v of [0.35, spring - 0.1]) for (const e of [-1, 1]) f.sheet(IRON, quad(Math.min(c + e * h * 0.12, c + e * h), y + v, Math.max(c + e * h * 0.12, c + e * h), y + v + 0.08), d - 0.135, []);
  k.casts = true;
  const hi = archCurve(c, w + 2 * step * orders + 0.34, ys, rise + step * 1.15 * orders + 0.2, 'pointed', 7), lo = archCurve(c, w + 2 * step * orders, ys, rise + step * 1.15 * orders, 'pointed', 7);
  f.relief(STONE, [...hi, ...[...lo].reverse()], 0, 0.14);
}

/** The tower: 4.45 m from its centre to each face, 37.6 m to the deck and 46.4 m to the tips of its pinnacles. */
function tower(k: Kit) {
  const { a, b } = TOWER, B = 3.5, W = 1.25, floor = 1.8;
  for (let i = 0; i < 4; i++) {
    const front = i === 0, inner = i > 1;
    // Lower wall.
    const f = k.side(a, b, 4.45, 4.45, i), c = 4.45;
    if (front) {
      doorway(k, f, c, floor, 2.15, 1.75, 1.6, 4, 0.24, 0.3);
      // Carved stone frame round the arch, cornice and small battlements.
      f.relief(STONE, [[c - 2.8, floor], [c - 2.12, floor], ...arched(c, 4.24, floor, floor + 1.75, 2.75, 'pointed', 7).slice(2).reverse(), [c + 2.12, floor], [c + 2.8, floor], [c + 2.8, 7.3], [c - 2.8, 7.3]], 0, 0.4);
      for (const e of [-1, 1]) {
        for (const v of [0, 1]) f.strip(STONE, arched(c + e * (2.32 + v * 0.27), 0.2, 4.3, 5.6, 0.22, 'pointed', 3), 0.045, 0.4, 0.46);
        f.strip(STONE, Array.from({ length: 13 }, (_, j): P => [c + e * 1.6 + 0.42 * Math.cos((j * Math.PI) / 6), 6.55 + 0.42 * Math.sin((j * Math.PI) / 6)]), 0.08, 0.4, 0.47);
        for (let j = 0; j < 4; j++) { const t = (j * Math.PI) / 2; f.strip(STONE, Array.from({ length: 7 }, (_, q): P => [c + e * 1.6 + 0.17 * Math.cos(t) + 0.16 * Math.cos(t - 1.9 + q * 0.63), 6.55 + 0.17 * Math.sin(t) + 0.16 * Math.sin(t - 1.9 + q * 0.63)]), 0.05, 0.4, 0.45); }
      }
      f.mould(STONE, c - 2.8, c + 2.8, [[0.4, 7.05], [0.55, 7.12], [0.62, 7.3], [0.62, 7.45], [0, 7.5]]);
      f.mould(STONE, c - 2.8, c + 2.8, [[0.44, 7.5], [0.44, 7.85], [0.2, 7.95], [0, 7.95]]);
      if (!k.far) for (let j = 0; j < 7; j++) f.bar(STONE, c - 2.72 + j * 0.84, c - 2.72 + j * 0.84 + 0.42, 7.9, 8.2, 0.16, 0.46);
      for (const e of [-1, 1]) f.gothic(c + e * 1.55, 8.75, 0.72, 9.75, 0.75, { stone: STONE, lights: 1, splay: 0.38, deep: 0.55, band: 0.05 });
      statue(k, f, c, 8.35);
    } else if (i === 1) {
      f.gothic(c, 2.9, 1.1, 4.6, 0.95, { stone: STONE, lights: 2, circle: true });
      for (const e of [-1, 1]) f.gothic(c + e * 1.35, 8.4, 0.7, 9.6, 0.7, { stone: STONE, lights: 1, splay: 0.3, deep: 0.45, band: 0.1 });
    }
    f.sheet(RUBBLE, quad(0, FOOT, 8.9, 11.35));
    f.mould(STONE, 0, 8.9, [[0.16, FOOT], [0.16, 1.95], [0, 2.25]]);
    f.mould(STONE, 0, 8.9, [[0, 11.2], [0.14, 11.3], [0.14, 11.42], [-0.3, 11.9]]);
    // Middle wall.
    const g = k.side(a, b, 4.15, 4.15, i), gc = 4.15;
    if (i === 0) g.gothic(gc, 17.0, 0.75, 18.6, 0.8, { stone: STONE, lights: 1, splay: 0.3, deep: 0.45, band: 0.1 });
    if (i === 3) for (const e of [-1, 1]) g.gothic(gc + e * 0.75, 14.0, 0.6, 15.2, 0.6, { stone: STONE, lights: 1, splay: 0.26, deep: 0.4, band: 0.1 });
    if (i === 1) g.gothic(gc, 15.2, 0.6, 16.5, 0.6, { stone: STONE, lights: 1, splay: 0.26, deep: 0.4, band: 0.1 });
    g.sheet(RUBBLE, quad(0, 11.35, 8.3, 21.35));
    g.mould(STONE, 1.5, 6.8, [[0, 21.2], [0.16, 21.3], [0.16, 21.42], [0.05, 21.55]]);
    belfry(k, i);
    // Paired buttresses close to each corner.
    for (const e of [-1, 1]) {
      f.buttress(RUBBLE, STONE, c + e * B, W, FOOT, [[2.15, 1.42], [11.3, 1.22], [21.35, 1.0], [28.1, 0.72], [32.6, 0.42]], { quoin: 0.42, slope: 1.5, high: 0.46 });
    }
    if (!k.far) for (const e of [-1, 1] as const) {
      f.quoins(STONE, e < 0 ? 0 : 8.9, e < 0 ? 1 : -1, 2.3, 11.1, 0.3, 0.16, 0.46);
      g.quoins(STONE, e < 0 ? 0 : 8.3, e < 0 ? 1 : -1, 12, 21.2, 0.26, 0.14, 0.46);
      if (!inner) f.quoins(STONE, c + e * 2.87, e < 0 ? 1 : -1, 8.4, 11.1, 0.3, 0.15, 0.46);
    }
  }
  // Deck, parapet and pinnacles.
  const D = 4.0;
  k.poly(LEAD, [[a - D, 37.6, b - D], [a - D, 37.6, b + D], [a + D, 37.6, b + D], [a + D, 37.6, b - D]], [0, 1, 0]);
  const ring: P[] = [[a - D, b - D], [a - D, b + D], [a + D, b + D], [a + D, b - D]];
  k.sweep(STONE, ring, true, [[0, 36.35], [0.12, 36.5], [0.3, 36.75], [0.3, 36.95], [0.05, 37.1]]);
  for (let i = 0; i < 4; i++) {
    const f = k.side(a, b, D, D, i);
    f.sheet(STONE, quad(0, 36.3, 8, 38.4));
    f.battlement(STONE, STONE, 1.5, 6.5, 37.6, 38.6, 39.15, 4, 0.36, 0.55);
    // Blind panels under the battlements, and the taller middle piece.
    if (!k.far) {
      for (let j = 0; j < 8; j++) f.strip(STONE, arched(1.85 + j * 0.615, 0.42, 37.3, 37.95, 0.3, 'pointed', 3), 0.05, 0, 0.05, false);
      f.relief(STONE, [[3.72, 38.6], [4.28, 38.6], [4.28, 39.5], [4, 39.95], [3.72, 39.5]], -0.3, 0.08);
      k.lathe(STONE, ...f.plan(4, -0.1), [[0.1, 39.7], [0.2, 39.95], [0.08, 40.1], [0.12, 40.2], [0, 40.45]], 6, false);
    }
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) pinnacle(k, a + s * 3.6, b + t * 3.6);
  k.block([[a - 4.45, b - 4.45], [a - 4.45, b + 4.45], [a + 4.45, b + 4.45], [a + 4.45, b - 4.45]], FOOT, 38);
  // South steps. The platform and foot heights are measured.
  const at: P = [a, b + 6.05];
  k.box(PAVE, a - 2.85, a + 2.85, b + 2.8, at[1], 0.4, floor, { solid: 'concrete' });
  k.steps(PAVE, at, [0, 1], 5.7, floor, 4, 0.16, 0.36);
  if (!k.far) {
    for (const s of [-1, 1]) k.handrail(IRON, [[a + s * 1.5, 2.75, b + 5.6], [a + s * 1.5, 2.08, b + 7.35]], (p) => (p[2] < b + 6 ? floor : 1.17));
    for (const s of [-1, 1]) k.ledge('Chapel step', [a + s * 2.85, floor, b + 5.9], [a + s * 2.85, floor, b + 4.6]);
  }
}

function belfry(k: Kit, i: number) {
  const { a, b } = TOWER, f = k.side(a, b, 4.0, 4.0, i), c = 4, y0 = 22.75, hi = 36.35;
  // Deep stone panel holding two tall louvred lights.
  if (k.far) { f.sheet(STONE, quad(0, 21.35, 8, hi)); for (const e of [-1, 1]) f.sheet(GLASS, arched(c + e * 1.17, 1.15, 27.2, 33.6, 2.2, 'pointed', 2), 0.04, []); return; }
  const outer = [[c - 2.45, y0], [c + 2.45, y0], [c + 2.45, 36.3], [c - 2.45, 36.3]] as P[];
  f.sheet(RUBBLE, quad(0, 21.35, 8, hi), 0, [outer]);
  k.poly(STONE, [f.at(c - 2.7, 21.55, 0.2), f.at(c + 2.7, 21.55, 0.2), f.at(c + 2.45, y0, -0.45), f.at(c - 2.45, y0, -0.45)], f.way(0, 1, 1));
  f.band(STONE, outer, 0, -0.5);
  const light = (t: number) => arched(t, 0.5, 28.2, 33.6, 0.75, 'pointed', 4);
  const frames = [-1, 1].map((e) => arched(c + e * 1.17, 2.05, y0, 33.5, 2.65, 'pointed', 7)), slots = [-1, 1].map((e) => arched(c + e * 1.17, 1.25, y0 + 0.4, 33.6, 2.0, 'pointed', 7));
  f.sheet(STONE, outer, -0.15, frames);
  frames.forEach((loop, j) => {
    const s = c + (j ? 1.17 : -1.17), slot = slots[j];
    f.band(STONE, loop, -0.15, -0.72, false, true, slot);
    f.sheet(STONE, slot, -0.72, [light(s - 0.3), light(s + 0.3)]);
    f.strip(STONE, archCurve(s, 2.05, 33.5, 2.65, 'pointed', 7), 0.12, -0.15, -0.02);
    for (const e of [-1, 1]) {
      const t = s + e * 0.3;
      f.band(STONE, light(t), -0.72, -0.95);
      f.sheet(GLASS, light(t), -0.95, []);
      // Pierced stone louvres read as rows of small openings.
      for (let v = 0; v < 11; v++) f.sheet(STONE, quad(t - 0.25, 28.6 + v * 0.47, t + 0.25, 28.76 + v * 0.47), -0.8, []);
      f.strip(STONE, archCurve(t, 0.56, 33.6, 0.85, 'pointed', 4), 0.07, -0.72, -0.6);
      f.sheet(COPPER, quad(t - 0.25, 27.5, t + 0.25, 28.15), -0.68, []);
      f.sheet(GLASS, quad(t - 0.05, 23.9, t + 0.05, 25.0), -0.7, []);
      f.strip(STONE, [[t + e * 0.29, y0 + 0.5], [t + e * 0.29, 33.6]], 0.07, -0.72, -0.62);
    }
    f.strip(STONE, [[s, y0 + 0.5], [s, 35.4]], 0.09, -0.72, -0.56);
  });
  f.strip(STONE, [[c, y0], [c, 36.3]], 0.22, -0.15, 0.03);
}

function pinnacle(k: Kit, a: number, b: number) {
  const r = Math.SQRT2, q = Math.PI / 4;
  if (!k.far) k.lathe(STONE, a, b, [[0.98 * r, 32.8], [0.98 * r, 36.9], [1.08 * r, 37.05], [0.92 * r, 37.35], [0.88 * r, 41.0], [0.72 * r, 41.2]], 4, false, q);
  else { k.lathe(STONE, a, b, [[0.93 * r, 32.8], [0.93 * r, 41.9], [0.68 * r, 42], [0, 46.45]], 4, false, q); return; }
  k.lathe(STONE, a, b, [[0.8 * r, 40.9], [0.6 * r, 42.9], [0.06, 46.0], [0.16, 46.1], [0.16, 46.2], [0, 46.45]], 4, false, q);
  for (let i = 0; i < 4; i++) {
    const f = k.side(a, b, 0.88, 0.88, i), c = 0.88;
    // Panelled faces with little gables at the foot of the spire.
    for (const e of [-1, 1]) f.strip(STONE, arched(c + e * 0.36, 0.54, 37.7, 40.1, 0.55, 'pointed', 4), 0.11, 0, 0.1);
    f.strip(STONE, [[c - 0.88, 38.95], [c + 0.88, 38.95]], 0.14, 0, 0.11);
    f.relief(STONE, [[c - 0.8, 40.75], [c + 0.8, 40.75], [c, 42.9]], -0.4, 0.2);
    k.lathe(STONE, ...f.plan(c, 0.08), [[0.12, 42.8], [0.18, 42.95], [0, 43.3]], 4, false);
    const t = (i * Math.PI) / 2 + q, d: P = [Math.cos(t), Math.sin(t)];
    k.lathe(STONE, a + d[0] * 1.2, b + d[1] * 1.2, [[0.05, 39.9], [0.19, 40.2], [0.19, 41.7], [0.26, 41.8], [0, 43.1]], 4, false, t + q);
    k.casts = false;
    for (let j = 0; j < 9; j++) {
      const y = 42.3 + j * 0.42, g = (0.6 * r * (46 - y)) / 3.1, z = 0.13 - j * 0.006;
      k.lathe(STONE, a + d[0] * (g + 0.03), b + d[1] * (g + 0.03), [[0, y - 0.1], [z, y + 0.03], [0, y + 0.16]], 4, false, t);
    }
    k.casts = true;
  }
}

/** Canopied figure between the two windows over the south door. */
function statue(k: Kit, f: Elevation, c: number, y: number) {
  if (k.far) return;
  const [a, b] = f.plan(c, 0.22), m: Mat = STONE;
  f.bar(m, c - 0.42, c + 0.42, y + 0.1, y + 2.7, 0, 0.08);
  k.lathe(m, a, b, [[0.04, y - 0.35], [0.34, y], [0.34, y + 0.1], [0, y + 0.12]], 6, false);
  k.lathe(m, a, b, [[0.2, y + 0.1], [0.17, y + 0.6], [0.2, y + 0.95], [0.1, y + 1.12], [0.1, y + 1.3], [0, y + 1.38]], 8);
  k.lathe(m, a, b, [[0.3, y + 1.55], [0.32, y + 1.95], [0.36, y + 2.0], [0.18, y + 2.2], [0.2, y + 2.35], [0, y + 2.65]], 6, false);
  for (const e of [-1, 1]) k.lathe(m, ...f.plan(c + e * 0.42, 0.14), [[0.07, y - 0.1], [0.07, y + 2.2], [0.1, y + 2.25], [0, y + 2.75]], 4, false);
}

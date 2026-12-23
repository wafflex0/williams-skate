import { arched, between, Elevation, GLASS, Kit, mat, quad, type P, type V } from './masonry';
import type { Landmark } from './types';

const STONE = mat('stoneWall', '#c9c8c1'), PALE = mat('trim', '#d6d3c8'), BROWN = mat('trim', '#4b3634'), LOUVRE = mat('trim', '#5b2f31'), DOOR = mat('trim', '#54382f');
const MAUVE = mat('slateRoof', '#8d7a80'), MOSS = mat('slateRoof', '#93a094'), COPPER = mat('trim', '#86a58f'), LEAD = mat('flatRoof', '#8f908d'), IRON = mat('trim', '#1f2122'), FRAME = mat('trim', '#e4e2da');

const FOOT = -4.4;
/** Nave runs north to south; the wing crosses its south end; all from the lidar. */
const NAVE = { w: -11.3, e: 1.5, n: -13.6, s: 6, mid: -4.9, ridge: 13.75, pitch: 1.27, eave: 5.35 };
const WING = { w: -12.6, e: 4.35, n: 4.6, s: 15.6, mid: 10.1, ridge: 14.85, pitch: 1.14, eave: 8.35 };

/** Goodrich Hall, 1859: the old college chapel in pale local stone, with striped slates and a corner tower. */
export const goodrich: Landmark = {
  osmId: '214110684', name: 'Goodrich Hall',
  build(ctx) {
    const k = new Kit(ctx, 48, 122, 15.403);
    nave(k);
    porch(k);
    wing(k);
    westSide(k);
    tower(k);
    return k.finish();
  },
};

/** Roof slope in level stripes of two slates. `a` and `b` are the ends of the ridge; `down` leads to the eave. */
function striped(k: Kit, a: V, b: V, down: V, stripe = 1.28, first = 0) {
  const l = Math.hypot(...down), n = k.far ? Math.max(1, Math.round(l / stripe / 2)) : Math.max(1, Math.round(l / stripe)), at = (p: V, t: number): V => [p[0] + down[0] * t, p[1] + down[1] * t, p[2] + down[2] * t];
  for (let i = 0; i < n; i++) k.poly((i + first) % 2 ? MOSS : MAUVE, [at(a, i / n), at(b, i / n), at(b, (i + 1) / n), at(a, (i + 1) / n)], [down[0], 5, down[2]]);
}
/** Dark timber edge under a gable roof, with the blocks that carry it. */
function barge(k: Kit, f: Elevation, c: number, half: number, apex: number, pitch: number, out = 0.45, blocks = true) {
  if (k.far) return;
  for (const s of [-1, 1]) {
    const p: P[] = [[c + s * half, apex - half * pitch], [c, apex], [c, apex - 0.42], [c + s * half, apex - half * pitch - 0.42]];
    f.relief(BROWN, s > 0 ? p : [...p].reverse(), out - 0.12, out + 0.06);
    if (blocks) for (let x = 0.7; x < half - 0.1; x += 0.95) f.bar(BROWN, c + s * x - 0.1, c + s * x + 0.1, apex - x * pitch - 0.72, apex - x * pitch - 0.34, 0, out);
  }
}
const light = { stone: PALE, frame: BROWN, hood: false, splay: 0.1, band: 0.26, deep: 0.24, bar: 0.1 } as const;
const plinth: P[] = [[0.1, FOOT], [0.1, 0.35], [0, 0.5]];
/** Square-headed window in a dark frame. */
const square = (f: Elevation, c: number, y: number, w: number, h: number, panes: P) => f.sash(c, y, w, h, { frame: BROWN, reveal: STONE, deep: 0.24, panes, meet: false, sill: PALE, lintel: { mat: PALE, high: 0.34, splay: 0.12, proud: 0.03 } });

function nave(k: Kit) {
  const { w, e, n, s, mid, ridge, pitch, eave } = NAVE, reach = 7.12, drop = reach * pitch;
  const east = k.wall([e, s], [e, n]), west = k.wall([w, n], [w, s]), north = k.wall([e, n], [w, n]);
  for (const b of [-0.95, -4.25, -7.65, -11.05]) east.gothic(s - b, 0.75, 1.15, 2.85, 1.15, { ...light, lights: 2, circle: true });
  for (const b of [-11.4]) west.gothic(b - n, 0.75, 1.15, 2.85, 1.15, { ...light, lights: 2, circle: true });
  for (const f of [east, west]) { f.sheet(STONE, quad(0, FOOT, f.length, eave)); f.mould(PALE, 0, f.length, plinth); }
  // North gable: a round window over two lancets.
  const c = north.length / 2, y = 9.75, r = 0.92;
  if (k.far) north.sheet(GLASS, Array.from({ length: 8 }, (_, i): P => [c + r * Math.cos((i * Math.PI) / 4), y + r * Math.sin((i * Math.PI) / 4)]), 0.03, []);
  else {
    const ring = (q: number, m = 16): P[] => Array.from({ length: m }, (_, i): P => [c + q * Math.cos((i * 2 * Math.PI) / m), y + q * Math.sin((i * 2 * Math.PI) / m)]);
    north.holes.push(ring(r));
    north.band(BROWN, ring(r), 0, -0.24);
    north.sheet(GLASS, ring(r), -0.24, []);
    north.relief(PALE, ring(r + 0.3), 0, 0.03, [ring(r)]);
    for (let i = 0; i < 3; i++) { const t = Math.PI / 2 + (i * 2 * Math.PI) / 3, a = c + 0.42 * Math.cos(t), b = y + 0.42 * Math.sin(t); north.strip(BROWN, Array.from({ length: 11 }, (_, j): P => [a + 0.4 * Math.cos(t - 2.2 + j * 0.44), b + 0.4 * Math.sin(t - 2.2 + j * 0.44)]), 0.11, -0.24, -0.1); }
    north.strip(BROWN, [...ring(r - 0.05), ring(r - 0.05)[0]], 0.12, -0.24, -0.08);
  }
  for (const d of [-0.75, 0.75]) north.gothic(c + d, 6.4, 0.42, 7.2, 0.5, { ...light, lights: 1, band: 0.16 });
  north.sheet(STONE, [[0, FOOT], [2 * c, FOOT], [2 * c, eave], [c, ridge - 0.2], [0, eave]]);
  north.mould(PALE, 0, 2 * c, plinth);
  barge(k, north, c, reach, ridge + 0.02, pitch);
  for (const d of [-1, 1]) striped(k, [mid, ridge, n - 0.5], [mid, ridge, s + 4], [d * reach, -drop, 0]);
  if (!k.far) {
    for (const d of [-1, 1]) { const f = d > 0 ? k.wall([mid + reach, s], [mid + reach, n - 0.5]) : k.wall([mid - reach, n - 0.5], [mid - reach, s]); f.bar(BROWN, 0, f.length, ridge - drop - 0.16, ridge - drop, -0.02, 0.05); k.poly(BROWN, [f.at(0, ridge - drop - 0.1, 0), f.at(f.length, ridge - drop - 0.1, 0), f.at(f.length, eave - 0.05, -reach + 6.4), f.at(0, eave - 0.05, -reach + 6.4)], [0, -1, 0]); }
    // Two roof lights in the east slope, one under a copper strip, and copper sheet by the tower.
    const at = (t: number, b: number, up = 0): V => [mid + t * reach + up * 0.78, ridge - t * drop + up * 0.62, b];
    const pane = (t0: number, t1: number, b0: number, b1: number, m: number) => {
      k.poly(GLASS, [at(t0, b0, 0.2), at(t0, b1, 0.2), at(t1, b1, 0.2), at(t1, b0, 0.2)], [1, 1, 0]);
      for (let i = 0; i <= m; i++) { const b = b0 + ((b1 - b0) * i) / m; k.poly(FRAME, [at(t0 - 0.005, b - 0.035, 0.24), at(t0 - 0.005, b + 0.035, 0.24), at(t1 + 0.005, b + 0.035, 0.24), at(t1 + 0.005, b - 0.035, 0.24)], [1, 1, 0]); }
      for (const t of [t0, (t0 + t1) / 2, t1]) k.poly(FRAME, [at(t - 0.005, b0, 0.235), at(t - 0.005, b1, 0.235), at(t + 0.005, b1, 0.235), at(t + 0.005, b0, 0.235)], [1, 1, 0]);
      for (const b of [b0, b1]) k.poly(FRAME, [at(t0, b), at(t1, b), at(t1, b, 0.24), at(t0, b, 0.24)], [0, 0, b === Math.min(b0, b1) ? -1 : 1]);
      k.poly(FRAME, [at(t1, b0), at(t1, b1), at(t1, b1, 0.24), at(t1, b0, 0.24)], [1, -0.5, 0]);
    };
    pane(0.2, 0.44, -4.0, -0.9, 7);
    pane(0.02, 0.17, -12.0, -9.2, 5);
    k.poly(COPPER, [at(0.01, -3.7, 0.03), at(0.01, -1.1, 0.03), at(0.19, -1.1, 0.03), at(0.19, -3.7, 0.03)], [1, 1, 0]);
    k.poly(COPPER, [at(0.5, 0.2, 0.03), at(0.98, 0.2, 0.03), at(0.98, -1.6, 0.03)], [1, 1, 0]);
  }
  k.block([[w, n], [w, s], [e, s], [e, n]], FOOT, eave);
}

/** Twin-gabled north porch: a pointed door in each gable and two slits between them. */
function porch(k: Kit) {
  const n = -17.3, a0 = -9.75, a1 = -0.05, top = 5.75, pitch = 1.13, f = k.wall([a1, n], [a0, n]), L = f.length, c = [L / 2 - 2.2, L / 2 + 2.2];
  for (const s of c) {
    if (k.far) f.sheet(DOOR, arched(s, 1.2, 0.1, 1.7, 1.1, 'pointed', 2), 0.03, []);
    else {
      const loop = arched(s, 1.25, 0.12, 1.65, 1.2, 'pointed', 6);
      f.holes.push(loop);
      f.band(STONE, loop, 0, -0.35);
      f.sheet(DOOR, loop, -0.35, []);
      f.relief(PALE, between(arched(s, 1.95, 0.12, 1.65, 1.62, 'pointed', 6), loop), 0, 0.05);
      k.casts = false;
      for (const d of [-0.42, -0.21, 0, 0.21, 0.42]) f.sheet(IRON, quad(s + d - 0.008, 0.12, s + d + 0.008, 2.75 - Math.abs(d) * 1.6), -0.34, []);
      k.casts = true;
      k.lathe(IRON, ...f.plan(s + 0.12, -0.32), [[0, 1.05], [0.04, 1.1], [0, 1.15]], 6);
    }
  }
  for (const d of [-0.32, 0.32]) f.gothic(L / 2 + d, 0.75, 0.26, 2.0, 0.32, { ...light, lights: 1, band: 0.1, splay: 0.05 });
  const low = 2.72;
  f.sheet(STONE, [[0, FOOT], [L, FOOT], [L, low], [c[1], top - 0.12], [L / 2, 3.2], [c[0], top - 0.12], [0, low]]);
  for (const [p, q] of [[[a1, NAVE.n], [a1, n]], [[a0, n], [a0, NAVE.n]]] as [P, P][]) k.wall(p, q).sheet(STONE, quad(0, FOOT, NAVE.n - n, low));
  k.sweep(PALE, [[a1, NAVE.n], [a1, n], [a0, n], [a0, NAVE.n]], false, plinth);
  for (const s of c) {
    const a = a1 - s;
    for (const d of [-1, 1]) striped(k, [a, top, n - 0.35], [a, top, NAVE.n], [d * (d * (s - L / 2) < 0 ? 2.94 : 2.2), -(d * (s - L / 2) < 0 ? 2.94 : 2.2) * pitch, 0], 1.28, 1);
    barge(k, f, s, 2.6, top + 0.02, pitch, 0.32, false);
  }
  k.block([[a0, n], [a0, NAVE.n], [a1, NAVE.n], [a1, n]], FOOT, 4);
  // Doorstep, and the grid rail on the wall beside the walk.
  k.box(PALE, a0, a1, n - 1.1, n, -0.6, 0.1, { solid: 'concrete' });
  k.ledge('Goodrich doorstep', [a0, 0.1, n - 1.1], [a1, 0.1, n - 1.1]);
  if (k.far) return;
  const u = 4.75, y = 0.05, line: V[] = [[u, y + 1.0, -1.6], [u, y + 1.0, -15.4], [2.9, y + 1.0, -15.4]];
  k.handrail(IRON, line, () => y - 0.1, 1.75, 'Goodrich railing');
  k.casts = false;
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i], g = k.wall([p[0], p[2]], [q[0], q[2]]), bar = (s0: number, y0: number, s1: number, y1: number) => { for (const d of [-0.012, 0.012]) k.poly(IRON, [g.at(s0, y0, d), g.at(s1, y0, d), g.at(s1, y1, d), g.at(s0, y1, d)], g.way(0, 0, d)); };
    for (const h of [0.15, 0.36, 0.57, 0.78]) bar(0, y + h, g.length, y + h + 0.02);
    for (let s = 0.22; s < g.length; s += 0.22) bar(s, y + 0.15, s + 0.02, y + 0.8);
  }
  k.casts = true;
}

function wing(k: Kit) {
  const { w, e, n, s, mid, ridge, pitch, eave } = WING, reach = 6.05, drop = reach * pitch;
  for (const east of [true, false]) {
    const f = east ? k.wall([e, s], [e, n]) : k.wall([w, n], [w, s]), c = f.length / 2;
    f.gothic(c, 9.7, 0.95, 10.6, 0.85, { ...light, lights: 1, louvre: LOUVRE });
    square(f, c, 4.2, 2.7, 2.6, [4, 4]);
    square(f, c, 0.95, 2.4, 1.5, [4, 2]);
    f.sheet(STONE, [[0, FOOT], [2 * c, FOOT], [2 * c, eave], [c, ridge - 0.2], [0, eave]]);
    f.mould(PALE, 0, 2 * c, plinth);
    barge(k, f, c, reach, ridge + 0.02, pitch);
  }
  const south = k.wall([w, s], [e, s]), north = k.wall([e, n], [w, n]);
  // The college map drawing shows two rows of windows here; four to a row is a likely number.
  for (let i = 0; i < 4; i++) { const x = 2.4 + i * 4.05; square(south, x, 4.4, 1.5, 2.1, [3, 4]); square(south, x, 1.1, 1.5, 1.9, [3, 3]); }
  for (const f of [south, north]) { f.sheet(STONE, quad(0, FOOT, f.length, eave)); f.mould(PALE, 0, f.length, plinth); }
  for (const d of [-1, 1]) striped(k, [w - 0.5, ridge, mid], [e + 0.5, ridge, mid], [0, -drop, d * reach]);
  if (!k.far) { south.bar(BROWN, -0.5, south.length + 0.5, ridge - drop - 0.16, ridge - drop, 0.3, 0.4); k.poly(BROWN, [south.at(-0.5, ridge - drop - 0.1, 0.36), south.at(south.length + 0.5, ridge - drop - 0.1, 0.36), south.at(south.length + 0.5, eave - 0.05, 0), south.at(-0.5, eave - 0.05, 0)], [0, -1, 0]); }
  // Low roof that closes the gap between the tower and the wing.
  const link = (b: number) => 11.24 + 0.29 * (b - 5.46), z = 0.65;
  k.poly(LEAD, [[-3.6, link(z), z], [WING.e - 0.05, link(z), z], [WING.e - 0.05, link(7.6), 7.6], [-3.6, link(7.6), 7.6]], [0, 1, 0]);
  k.poly(STONE, [[-3.6, 6, z], [1.4, 6, z], [1.4, link(z), z], [-3.6, link(z), z]], [0, 0, -1]);
  k.wall([WING.e - 0.1, 7.6], [WING.e - 0.1, 5.4]).sheet(STONE, [[0, 8], [2.2, 8], [2.2, link(5.4)], [0, link(7.6)]]);
  k.block([[w, n], [w, s], [e, s], [e, n]], FOOT, eave);
}

/** Smaller parts on the west side. Their outlines and roofs are measured; no photograph shows their walls. */
function westSide(k: Kit) {
  const a0 = -14.95, b0 = -8.25, b1 = 0.05, m = -4.1, ridge = 10.7, half = (b1 - b0) / 2, f = k.wall([a0, b0], [a0, b1]);
  f.gothic(half, 3.2, 1.7, 5.4, 1.5, { ...light, lights: 2, circle: true });
  f.sheet(STONE, [[0, FOOT], [2 * half, FOOT], [2 * half, 6.05], [half, ridge - 0.2], [0, 6.05]]);
  barge(k, f, half, half + 0.3, ridge + 0.02, 1.08, 0.3);
  for (const [z, p, q] of [[b0, NAVE.w, a0], [b1, a0, NAVE.w]] as const) k.wall([p, z], [q, z]).sheet(STONE, quad(0, FOOT, Math.abs(p - q), 6.05));
  for (const d of [-1, 1]) striped(k, [a0 - 0.35, ridge, m], [-8, ridge, m], [0, -(half + 0.3) * 1.08, d * (half + 0.3)]);
  for (const d of [-1, 1]) striped(k, [-10.0, 13.2, m], [-5, 13.2, m], [0, -4.2, d * 2.9]);
  k.poly(STONE, [[-9.95, 13.1, m], [-9.95, 9, m - 2.85], [-9.95, 9, m + 2.85]], [-1, 0, 0]);
  k.box(STONE, -14.8, NAVE.w, b1, 2.8, FOOT, 4.35, { top: LEAD });
  k.box(STONE, -14.8, -9.3, 2.8, 5.4, FOOT, 7.6, { top: LEAD });
  const g = k.wall([-19.35, 2.8], [-19.35, 8.7]), h = k.wall([-19.35, 8.7], [-13, 8.7]), i = k.wall([-13, 2.8], [-19.35, 2.8]);
  for (const y of [-1.6, 2, 5.6]) { square(g, 2.95, y, 1.6, 1.8, [3, 3]); square(h, 2.4, y, 1.4, 1.8, [3, 3]); }
  for (const q of [g, h, i]) { q.sheet(STONE, quad(0, FOOT, q.length, 8.95)); q.mould(PALE, 0, q.length, [[0, 8.7], [0.12, 8.8], [0.12, 9.0], [0, 9.02]]); }
  k.poly(LEAD, [[-19.35, 8.92, 2.8], [-19.35, 8.92, 8.7], [-12.9, 8.92, 8.7], [-12.9, 8.92, 2.8]], [0, 1, 0]);
  k.block([[a0, b0], [a0, b1], [NAVE.w, b1], [NAVE.w, b0]], FOOT, 6);
  k.block([[-14.8, b1], [-14.8, 5.4], [NAVE.w, 5.4], [NAVE.w, b1]], FOOT, 4.4);
  k.block([[-19.35, 2.8], [-19.35, 8.7], [-12.6, 8.7], [-12.6, 2.8]], FOOT, 8.9);
}

function tower(k: Kit) {
  const a = 3.78, b = 3.05, h = 2.5, top = 14.05;
  for (let i = 0; i < 4; i++) {
    const f = k.side(a, b, h, h, i), c = h;
    // Belfry openings with dark red louvres.
    f.gothic(c, 10.3, 1.15, 12.0, 1.1, { ...light, lights: 2, louvre: LOUVRE, bar: 0.12 });
    if (i !== 3) {
      for (const d of [-0.42, 0.42]) f.sash(c + d, 7.6, 0.66, 1.25, { frame: BROWN, reveal: STONE, deep: 0.24, panes: [1, 2], head: 'round', rise: 0.2, sill: PALE });
      if (!k.far) f.relief(PALE, between(arched(c, 2.2, 8.7, 8.85, 0.72, 'segment', 6), arched(c, 1.75, 8.7, 8.85, 0.42, 'segment', 6)), 0, 0.03);
      if (i === 1) { square(f, c, 4.4, 0.85, 1.5, [2, 3]); square(f, c, 1.1, 0.85, 1.7, [2, 4]); }
      if (i === 2) {
        square(f, c, 4.4, 0.85, 1.5, [2, 3]);
        if (k.far) f.sheet(DOOR, arched(c, 1.6, 0.1, 1.9, 1.2, 'pointed', 2), 0.03, []);
        else {
          const loop = arched(c, 1.7, 0.1, 1.9, 1.25, 'pointed', 6);
          f.holes.push(loop);
          f.band(STONE, loop, 0, -0.4);
          f.sheet(DOOR, loop, -0.4, []);
          f.relief(PALE, between(arched(c, 2.5, 0.1, 1.9, 1.72, 'pointed', 6), loop), 0, 0.05);
          f.strip(IRON, [[c, 0.1], [c, 3.1]], 0.03, -0.4, -0.38, false);
        }
      }
    }
    f.sheet(STONE, quad(0, FOOT, 2 * h, top + 0.1));
    f.quoins(PALE, 0, 1, 0.6, top - 0.4, 0.55, 0.32, 0.5);
    f.quoins(PALE, 2 * h, -1, 0.6, top - 0.4, 0.55, 0.32, 0.5);
  }
  const ring: P[] = [[a - h, b + h], [a + h, b + h], [a + h, b - h], [a - h, b - h]];
  k.sweep(PALE, ring, true, plinth);
  k.sweep(BROWN, ring, true, [[0, 13.75], [0.1, 13.85], [0.16, 14.0], [0.32, 14.05], [0.34, 14.3], [0.3, 14.34]]);
  const o = h + 0.32, y = 14.3;
  for (let i = 0; i < 4; i++) { const p = ring[i], q = ring[(i + 1) % 4], e = (v: P): V => [a + ((v[0] - a) * o) / h, y, b + ((v[1] - b) * o) / h]; k.poly(LEAD, [e(p), e(q), [a, 15.8, b]], [p[0] + q[0] - 2 * a, 6, p[1] + q[1] - 2 * b]); }
  k.box(STONE, a - h, a - h + 0.75, b - h, b - h + 0.75, 14, 15.05, { top: PALE });
  k.block(ring, FOOT, 14.3);
}

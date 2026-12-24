import { arched, between, Elevation, GLASS, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BRICK = mat('brickWall', '#d9c9a0'), PLAIN = mat('trim', '#dccfaa'), STONE = mat('trim', '#e6dfce'), WOOD = mat('trim', '#e8e2d2'), SLATE = mat('slateRoof', '#5d6a66'), SHINGLE = mat('slateRoof', '#75807a'), PALE = mat('flatRoof', '#e3e2dd'), GREY = mat('flatRoof', '#9a9d9b'), DARK = mat('trim', '#2c302f'), IRON = mat('trim', '#24282a');

const FOOT = -4, W = 0, E = 15.1, N = 0.15, S = 31, EAVE = 11.5, MID = 15.6;
/** Sill and height of the rows of windows. */
const ONE: P = [2.6, 1.6], TWO: P = [6.2, 1.6], THREE: P = [9.35, 1.1], BASE: P = [-0.35, 0.95];

/** Jesup Hall (1899): pale painted brick under a broad hipped roof. */
export const jesup: Landmark = {
  osmId: '214110942', name: 'Jesup Hall',
  build(ctx) {
    const k = new Kit(ctx, -105.32, 110.16, 14.4);
    walls(k);
    roof(k);
    additions(k);
    k.block([[W, S], [E, S], [E, N], [W, N]], FOOT, EAVE);
    return k.finish();
  },
};

const small = (k: Kit, draw: () => void) => { const c = k.casts; k.casts = false; draw(); k.casts = c; };
const sash: SashOptions = { frame: WOOD, reveal: PLAIN, deep: 0.14, panes: [2, 2] };
function pane(f: Elevation, c: number, [y, h]: P, w = 0.95) {
  const head = y > 2 && y < 9;
  f.sash(c, y, w, h, { ...sash, sill: head ? STONE : undefined, lintel: head ? { mat: STONE, high: 0.32, splay: 0.12, key: true } : undefined });
}
function basement(f: Elevation, c: number) { if (f.kit.ground(...f.plan(c, 0.3)) < BASE[0] - 0.05) pane(f, c, BASE, 0.9); }

function walls(k: Kit) {
  const west = k.wall([W, N], [W, S]), east = k.wall([E, S], [E, N]), north = k.wall([E, N], [W, N]), south = k.wall([W, S], [E, S]), pairs = [2.6, 7.6, 23.3, 28.3];
  for (const f of [west, east]) for (const c of pairs) for (const q of [-0.68, 0.68]) { for (const r of [ONE, TWO, THREE]) pane(f, c + q, r); basement(f, c + q); }
  for (const q of [-2.1, 2.1]) for (const r of [TWO, THREE]) pane(west, MID - N + q, r);
  for (const q of [-2.4, 0, 2.4]) { for (const r of [ONE, TWO, THREE]) pane(east, S - MID + q, r); basement(east, S - MID + q); }
  // Carved panel over the entrance.
  if (!k.far) { const c = MID - N; west.bar(STONE, c - 0.95, c + 0.95, 6.2, 7.9, 0, 0.1); small(k, () => { west.relief(STONE, Array.from({ length: 16 }, (_, i): P => [c + 0.55 * Math.cos((i * Math.PI) / 8), 7.05 + 0.62 * Math.sin((i * Math.PI) / 8)]), 0.1, 0.17); west.relief(PLAIN, Array.from({ length: 16 }, (_, i): P => [c + 0.38 * Math.cos((i * Math.PI) / 8), 7.05 + 0.44 * Math.sin((i * Math.PI) / 8)]), 0.17, 0.2); }); }
  for (const f of [north, south]) for (const c of [1.4, 3.6, 11.6, 13.7]) { for (const r of [ONE, TWO, THREE]) pane(f, c, r); basement(f, c); }
  for (const f of [west, east, north, south]) {
    f.bar(STONE, 0, f.length, 1.55, 1.75, 0, 0.05);
    f.sheet(BRICK, quad(0, FOOT, f.length, EAVE));
  }
  for (const c of [5.1, 25.9]) if (!k.far) k.lathe(IRON, ...west.plan(c, 0.08), [[0.055, 0.2], [0.055, 10.3], [0.11, 10.4], [0.11, 10.6]], 6);
}

/** Slopes fitted to the lidar: rise of 0.7 on every side, with the ridge along the building. */
const slope = 0.7, lowW = (a: number) => 12.05 + slope * a, lowE = (a: number) => 22.55 - slope * a;
function roof(k: Kit) {
  const y = 11.52, x0 = (y - 12.05) / slope, x1 = (22.55 - y) / slope, z0 = (y - 11.68) / slope, z1 = (33.6 - y) / slope, r = 7.5, top = lowW(r), n = (top - 11.68) / slope, s = (33.6 - top) / slope;
  const A: V = [x0, y, z1], B: V = [x1, y, z1], C: V = [x1, y, z0], D: V = [x0, y, z0], p: V = [r, top, n], q: V = [r, top, s];
  k.poly(SLATE, [D, A, q, p], [-1, 1, 0]);
  k.poly(SLATE, [C, B, q, p], [1, 1, 0]);
  k.poly(SLATE, [D, C, p], [0, 1, -1]);
  k.poly(SLATE, [A, B, q], [0, 1, 1]);
  const ring: P[] = [[W, S], [E, S], [E, N], [W, N]];
  k.sweep(PLAIN, ring, true, [[0, 10.55], [0.06, 10.58], [0.06, 10.75], [0.14, 10.8], [0.14, 11.0], [0.2, 11.05], [0.24, 11.18], [0.55, 11.24], [0.6, 11.42], [0.66, 11.5], [0.5, 11.54]]);
  if (k.far) for (const [a, b] of [[A, B], [B, C], [C, D], [D, A]]) k.poly(PLAIN, [[a[0], y - 0.4, a[2]], [b[0], y - 0.4, b[2]], b, a], [(a[0] + b[0]) / 2 - r, 0, (a[2] + b[2]) / 2 - MID]);
  else small(k, () => ring.forEach((a, i) => { const f = k.wall(a, ring[(i + 1) % 4]), m = Math.round(f.length / 0.34); for (let j = 0; j < m; j++) { const c = (f.length * (j + 0.5)) / m; f.bar(PLAIN, c - 0.08, c + 0.08, 10.82, 11.02, 0.14, 0.24); } }));
  // Shingled dormers.
  for (const [b0, b1, top_] of [[4.1, 9.5, 15.05], [12.3, 14.7, 15.1], [16.1, 18.9, 15.0], [21.6, 26.9, 15.05]]) dormer(k, -1, 0.95, b0, b1, top_);
  dormer(k, 1, 14.6, 16.0, 26.9, 14.72);
  box(k, SHINGLE, GREY, 9, 12.3, 20, 23.8, 14, 16.2);
}
function box(k: Kit, wall: typeof BRICK, top: typeof BRICK, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number) { k.box(wall, a0, a1, b0, b1, y0, y1 - 0.12, { top: false }); k.box(top, a0 - 0.15, a1 + 0.15, b0 - 0.15, b1 + 0.15, y1 - 0.12, y1, { bottom: true }); }
/** Dormer with a nearly level roof that runs back into the slope. */
function dormer(k: Kit, s: 1 | -1, face: number, b0: number, b1: number, top: number) {
  const roofAt = s < 0 ? lowW : lowE, back = s < 0 ? (top + 0.1 - 12.05) / slope : (22.55 - top - 0.1) / slope, f = s < 0 ? k.wall([face, b0], [face, b1]) : k.wall([face, b1], [face, b0]), l = f.length, n = Math.max(1, Math.round(l / 2.2));
  for (let i = 0; i < n; i++) f.sash((l * (i + 0.5)) / n, 13.15, 0.95, 1.3, sash);
  f.sheet(SHINGLE, quad(0, roofAt(face) - 0.15, l, top - 0.1));
  for (const [b, e] of [[b0, -1], [b1, 1]]) k.poly(SHINGLE, [[face, roofAt(face) - 0.15, b], [face, top - 0.1, b], [back, top - 0.1, b]], [0, 0, e]);
  const a = face + s * 0.3;
  k.poly(GREY, [[a, top, b0 - 0.25], [a, top, b1 + 0.25], [back, top + 0.1, b1 + 0.25], [back, top + 0.1, b0 - 0.25]], [0, 1, 0]);
  k.wall(...(s < 0 ? [[a, b0 - 0.25], [a, b1 + 0.25]] : [[a, b1 + 0.25], [a, b0 - 0.25]]) as [P, P]).bar(WOOD, 0, l + 0.5, top - 0.2, top, -0.3, 0);
}

function additions(k: Kit) {
  // Stair towers at both ends.
  const tall = (a0: number, a1: number, b0: number, b1: number, y: number, open: 1 | -1) => {
    for (const [p, q] of [[[a0, b0], [a0, b1]], [[a1, b1], [a1, b0]], open > 0 ? [[a0, b1], [a1, b1]] : [[a1, b0], [a0, b0]]] as [P, P][]) {
      const f = k.wall(p, q);
      if (f.length > 3) for (const v of [2.6, 6.2, 9.6]) for (const c of f.length > 5 ? [f.length * 0.3, f.length * 0.7] : [f.length / 2]) f.sash(c, v, 1.0, 1.5, sash);
      f.bar(STONE, 0, f.length, y - 0.22, y, 0, 0.1);
      f.sheet(BRICK, quad(0, FOOT, f.length, y));
    }
    k.poly(PALE, [[a0, y - 0.05, b0], [a1, y - 0.05, b0], [a1, y - 0.05, b1], [a0, y - 0.05, b1]], [0, 1, 0]);
    k.block([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], FOOT, y);
  };
  tall(4.0, 10.1, 24.6, 34.5, 14.85, 1);
  tall(0.8, 6.0, -4.75, N, 11.5, -1);
  tall(6.0, 9.2, -4.75, N, 12.9, -1);
  // Entrance: flat-roofed vestibule with three arches, between two raised terraces.
  const x = -5.85, b0 = 10.75, b1 = 20.25, y = 5.72, floor = 1.35, f = k.wall([x, b0], [x, b1]), c = f.length / 2;
  for (const q of [-3, 0, 3]) {
    const loop = arched(c + q, 2.0, floor, 3.3, 1.0, 'round', 8);
    if (k.far) { f.sheet(GLASS, quad(c + q - 1, floor, c + q + 1, 4), 0.04, []); continue; }
    f.holes.push(loop);
    f.band(STONE, loop, 0, -0.35);
    f.sheet(GLASS, loop, -0.35, []);
    f.relief(STONE, between(arched(c + q, 2.6, 3.3, 3.3, 1.3, 'round', 8), arched(c + q, 2.0, 3.3, 3.3, 1.0, 'round', 8)), 0, 0.06);
    small(k, () => { for (const s of [-0.96, -0.02, 0.92]) f.bar(DARK, c + q + s, c + q + s + 0.05, floor, 3.3, -0.35, -0.28); f.bar(DARK, c + q - 0.98, c + q + 0.98, 3.26, 3.34, -0.35, -0.28); });
  }
  f.sheet(BRICK, quad(0, FOOT, f.length, y));
  for (const [p, q] of [[[W, b0], [x, b0]], [[x, b1], [W, b1]]] as [P, P][]) { const g = k.wall(p, q); g.sheet(BRICK, quad(0, FOOT, g.length, y)); }
  k.sweep(STONE, [[W, b0], [x, b0], [x, b1], [W, b1]], false, [[0, y - 0.5], [0.08, y - 0.46], [0.1, y - 0.2], [0.25, y - 0.12], [0.27, y], [0, y + 0.02]]);
  k.poly(GREY, [[x, y, b0], [W, y, b0], [W, y, b1], [x, y, b1]], [0, 1, 0]);
  k.block([[x, b0], [W, b0], [W, b1], [x, b1]], FOOT, y);
  k.box(STONE, x - 1.4, x, 13, 18, -1, floor, { solid: 'concrete' });
  const g = k.ground(x - 2.6, MID), n = Math.max(3, Math.round((floor - g) / 0.165));
  k.steps(STONE, [x - 1.4, 15.5], [-1, 0], 5, floor, n, (floor - g) / n, 0.34);
  for (const b of [13, 18]) k.ledge('Jesup Hall step', [x - 0.1, floor, b], [x - 1.4, floor, b]);
}

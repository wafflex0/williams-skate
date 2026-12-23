import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BRICK = mat('brickWall', '#985b4a'), WHITE = mat('trim', '#efece4'), STONE = mat('trim', '#cfc8ba'), SLATE = mat('slateRoof', '#6a655f'), BOARDS = mat('clapboard', '#efece4');
const GREEN = mat('trim', '#1f4a38'), GOLD = mat('trim', '#dba531'), IRON = mat('trim', '#24272a'), DOOR = mat('trim', '#e4e0d6'), LEAD = mat('flatRoof', '#a5a6a4');

const FOOT = -3.4;
const W = -1.2, E = 27.0, S = -0.5, N = -12.6, EAVE = 14.3, MID = 13.0;
/** Sills of the three rows of windows. */
const ROWS = [3.95, 7.75, 11.45];

/** Griffin Hall, 1828. */
export const griffin: Landmark = {
  osmId: '214110482', name: 'Griffin Hall',
  build(ctx) {
    const k = new Kit(ctx, 112.8, 37.7, 14.923);
    walls(k);
    roof(k);
    cupola(k, 12.9, -6.55);
    porch(k);
    return k.finish();
  },
};

const six: SashOptions = { frame: WHITE, reveal: WHITE, deep: 0.1, panes: [3, 4], casing: { mat: WHITE, wide: 0.1 }, sill: WHITE };
function pane(f: Elevation, c: number, y: number, w = 0.94, h = 1.85) {
  f.sash(c, y, w, h, six);
  f.bar(STONE, c - w / 2 - 0.2, c + w / 2 + 0.2, y + h + 0.1, y + h + 0.3, 0, 0.03);
}

function walls(k: Kit) {
  const p0 = 6.4, p1 = 19.6, d = 0.12;
  const south = [k.wall([W, S], [p0, S]), k.wall([p0, S + d], [p1, S + d]), k.wall([p1, S], [E, S])];
  for (const y of ROWS) {
    for (const a of [0.7, 2.85, 5.0]) { pane(south[0], a - W, y); pane(south[2], E - (a - W) - p1, y); }
    for (const q of [-4.75, -2.35, 0, 2.35, 4.75]) if (y > 5 || q) pane(south[1], MID + q - p0, y);
  }
  const c = MID - p0;
  south[1].sash(c, 3.6, 1.15, 2.3, { frame: DOOR, reveal: WHITE, deep: 0.2, panes: [2, 4], meet: false, casing: { mat: WHITE, wide: 0.14 } });
  for (const f of south) f.sheet(BRICK, quad(0, FOOT, f.length, EAVE));
  for (const [a, b] of [[[p0, S], [p0, S + d]], [[p1, S + d], [p1, S]]] as [P, P][]) k.wall(a, b).sheet(BRICK, quad(0, FOOT, d, EAVE), 0, []);

  // West end: a tall three-part window with an arched middle light, between plain ones.
  for (const west of [true, false]) {
    const f = west ? k.wall([W, N], [W, S]) : k.wall([E, S], [E, N]), m = f.length / 2;
    for (const y of ROWS) for (const q of [-4.55, 4.55]) pane(f, m + q, y);
    pane(f, m, ROWS[2]);
    if (west) {
      f.sash(m, 4.5, 1.05, 3.5, { ...six, panes: [3, 7], head: 'round', rise: 0.52, meet: false, casing: { mat: WHITE, wide: 0.16 } });
      for (const q of [-1.12, 1.12]) f.sash(m + q, 4.5, 0.42, 2.85, { ...six, panes: [2, 7], meet: false });
      f.relief(WHITE, quad(m - 1.5, 7.4, m - 0.7, 7.62), 0, 0.12);
      f.relief(WHITE, quad(m + 0.7, 7.4, m + 1.5, 7.62), 0, 0.12);
      f.relief(BRICK, between(arched(m, 3.3, 7.62, 7.62, 1.6, 'round', 8), arched(m, 3.0, 7.62, 7.62, 1.45, 'round', 8)), 0, 0.05);
      f.mould(WHITE, m - 1.6, m + 1.6, [[0, 4.22], [0.12, 4.25], [0.12, 4.38], [0, 4.42]]);
    } else for (const y of ROWS.slice(0, 2)) pane(f, m, y);
    f.sheet(BRICK, quad(0, FOOT, f.length, EAVE));
  }
  // The ground drops away behind, which leaves a basement storey in view.
  const f = k.wall([E, N], [W, N]);
  for (let i = 0; i < 11; i++) { const s = 1.9 + i * 2.44; for (const y of ROWS) pane(f, s, y); if (s < 24) pane(f, s, 0.35, 1.0, 1.5); }
  f.sheet(BRICK, quad(0, FOOT, f.length, EAVE));
  k.block([[W, S], [W, N], [E, N], [E, S]], FOOT, EAVE);
}

function roof(k: Kit) {
  const o = 0.72, x0 = W - o, x1 = E + o, z0 = N - o, z1 = S + o + 0.1, slope = 0.478, m = (z0 + z1) / 2, r = (z1 - z0) / 2, y = 14.25, top = y + r * slope;
  const a: V = [x0 + r, top, m], b: V = [x1 - r, top, m];
  k.poly(SLATE, [[x0, y, z1], [x1, y, z1], b, a], [0, 1, 1]);
  k.poly(SLATE, [[x0, y, z0], [x1, y, z0], b, a], [0, 1, -1]);
  k.poly(SLATE, [[x0, y, z0], [x0, y, z1], a], [-1, 1, 0]);
  k.poly(SLATE, [[x1, y, z0], [x1, y, z1], b], [1, 1, 0]);
  const ring: P[] = [[W, S], [E, S], [E, N], [W, N]];
  k.sweep(WHITE, ring, true, [[0, 13.62], [0.05, 13.65], [0.05, 13.85], [0.16, 13.95], [0.62, 13.98], [0.66, 14.1], [0.76, 14.2], [0.78, 14.3], [0.6, 14.32]]);
  // Pediment over the five middle bays, with a fan window.
  const f = k.wall([6, S + 0.12], [20, S + 0.12]), c = 7, half = 6.95, y0 = 14.2, y1 = 17.55, fan = 1.45, sill = 14.75;
  if (k.far) f.sheet(GLASS, arched(c, 2 * fan, sill, sill, 1.35, 'round', 3), 0.04, []);
  else {
    const loop = arched(c, 2 * fan, sill, sill, 1.35, 'round', 8).slice(1);
    f.holes.push(loop);
    f.band(WHITE, loop, 0, -0.12);
    f.sheet(GLASS, loop, -0.12, []);
    k.casts = false;
    for (let i = 1; i < 8; i++) { const t = (i * Math.PI) / 8; f.strip(WHITE, [[c + 0.35 * Math.cos(t), sill + 0.33 * Math.sin(t)], [c + fan * Math.cos(t), sill + 1.35 * Math.sin(t)]], 0.045, -0.12, -0.08, false); }
    for (const g of [0.35, 0.9]) f.strip(WHITE, archCurve(c, 2 * g, sill, g * 0.93, 'round', 8), 0.05, -0.12, -0.07, false);
    k.casts = true;
    f.relief(WHITE, between(arched(c, 2 * fan + 0.3, sill, sill, 1.5, 'round', 8), arched(c, 2 * fan, sill, sill, 1.35, 'round', 8)), 0, 0.06);
    f.bar(WHITE, c - fan - 0.25, c + fan + 0.25, sill - 0.14, sill, 0, 0.09);
  }
  f.sheet(BRICK, [[c - half, y0], [c + half, y0], [c, y1 - 0.2]]);
  if (!k.far) for (const s of [-1, 1]) {
    // Raking cornice in two steps.
    for (const [lo, hi, d] of [[-0.5, -0.2, 0.25], [-0.24, 0.02, 0.55]]) { const p: P[] = [[c + s * (half + 0.5), y0 + lo], [c + s * (half + 0.5), y0 + hi], [c, y1 + 0.1 + hi], [c, y1 + 0.1 + lo]]; f.relief(WHITE, s > 0 ? p : [...p].reverse(), 0, d); }
  }
  for (const s of [-1, 1]) k.poly(SLATE, [f.at(c, y1 + 0.13, 0.6), f.at(c + s * (half + 0.55), y0 - 0.05, 0.6), f.at(c + s * (half + 0.55), y0 - 0.05, -6.5), f.at(c, y1 + 0.13, -6.5)], f.way(s, 2, 0));
}

function balusters(k: Kit, ring: P[], y0: number, y1: number, gap = 0.2) {
  if (k.far) { ring.forEach((p, i) => k.wall(p, ring[(i + 1) % ring.length]).sheet(WHITE, quad(0, y0, Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1]), y1))); return; }
  ring.forEach((p, i) => {
    const f = k.wall(p, ring[(i + 1) % ring.length]), n = Math.max(2, Math.round(f.length / gap));
    f.bar(WHITE, 0, f.length, y1 - 0.09, y1, -0.05, 0.05);
    f.bar(WHITE, 0, f.length, y0 + 0.05, y0 + 0.13, -0.04, 0.04);
    k.poly(WHITE, [f.at(0, y1, 0.05), f.at(f.length, y1, 0.05), f.at(f.length, y1, -0.05), f.at(0, y1, -0.05)], [0, 1, 0]);
    k.casts = false;
    for (let j = 1; j < n; j++) { const s = (f.length * j) / n; for (const q of [-1, 1]) k.poly(WHITE, [f.at(s - 0.025, y0 + 0.13, q * 0.025), f.at(s + 0.025, y0 + 0.13, q * 0.025), f.at(s + 0.025, y1 - 0.09, q * 0.025), f.at(s - 0.025, y1 - 0.09, q * 0.025)], f.way(0, 0, q)); }
    k.casts = true;
    k.lathe(WHITE, p[0], p[1], [[0.12, y0], [0.12, y1 + 0.03], [0.15, y1 + 0.06], [0.05, y1 + 0.12], [0.08, y1 + 0.2], [0, y1 + 0.28]], 4, false, Math.PI / 4);
  });
}

/** White lantern in two eight-sided stages on a boarded base, with a gilded dome and weathervane. */
function cupola(k: Kit, a: number, b: number) {
  const q = Math.PI / 4, o = Math.PI / 8, sq = (h: number): P[] => [[a - h, b + h], [a + h, b + h], [a + h, b - h], [a - h, b - h]];
  const oct = (r: number): P[] => Array.from({ length: 8 }, (_, i): P => { const t = o + Math.PI / 2 - i * q; return [a + Math.cos(t) * r, b + Math.sin(t) * r]; });
  k.prism(BOARDS, sq(2.42), 15, 18.5, { top: false });
  k.lathe(WHITE, a, b, [[2.42 * Math.SQRT2, 18.3], [2.5 * Math.SQRT2, 18.35], [2.5 * Math.SQRT2, 18.5], [2.74 * Math.SQRT2, 18.62], [2.74 * Math.SQRT2, 18.74], [0, 18.8]], 4, false, q);
  balusters(k, sq(2.45), 18.76, 19.72);
  const stage = (r: number, y0: number, y1: number, open: [number, number], blind: boolean) => {
    const ring = oct(r);
    ring.forEach((p, i) => {
      const f = k.wall(p, ring[(i + 1) % 8]), w = f.length - 0.42, c = f.length / 2;
      if (k.far) f.sheet(blind ? GREEN : GLASS, quad(c - w / 2, open[0], c + w / 2, open[1]), 0.03, []);
      else if (blind) {
        const hole = quad(c - w / 2, open[0], c + w / 2, open[1]);
        f.holes.push(hole);
        f.band(WHITE, hole, 0, -0.1);
        f.sheet(GREEN, hole, -0.1, []);
        k.casts = false;
        for (let y = open[0] + 0.05; y < open[1] - 0.1; y += 0.14) k.poly(GREEN, [f.at(c - w / 2, y, -0.03), f.at(c + w / 2, y, -0.03), f.at(c + w / 2, y + 0.11, -0.09), f.at(c - w / 2, y + 0.11, -0.09)], f.way(0, 0.5, 1));
        k.casts = true;
      } else f.sash(c, open[0], w, open[1] - open[0], { frame: WHITE, reveal: WHITE, deep: 0.08, panes: [3, 5], meet: false });
      f.sheet(WHITE, quad(0, y0, f.length, y1));
      // Slim columns at the corners.
      if (!k.far) k.lathe(WHITE, p[0], p[1], [[0.13, y0], [0.13, y0 + 0.12], [0.09, y0 + 0.18], [0.08, y1 - 0.2], [0.13, y1 - 0.1], [0.13, y1]], 8);
    });
  };
  const lip = (r: number, y: number) => k.lathe(WHITE, a, b, [[r, y - 0.32], [r + 0.06, y - 0.3], [r + 0.08, y - 0.14], [r + 0.26, y - 0.06], [r + 0.28, y + 0.06], [0, y + 0.1]], 8, false, o);
  stage(1.72, 18.76, 22.3, [19.35, 21.85], true);
  lip(1.74, 22.5);
  balusters(k, oct(1.66), 22.58, 23.45, 0.17);
  stage(1.24, 22.58, 25.35, [23.5, 24.95], false);
  lip(1.42, 25.6);
  k.lathe(GOLD, a, b, k.far ? [[1.22, 25.65], [0.95, 26.5], [0, 27.05]] : [[1.22, 25.65], [1.24, 25.8], [1.18, 26.1], [1.02, 26.45], [0.78, 26.73], [0.45, 26.94], [0.12, 27.05], [0.06, 27.25]], 20);
  if (k.far) return;
  k.lathe(GOLD, a, b, [[0.06, 27.2], [0.19, 27.32], [0.24, 27.5], [0.19, 27.68], [0, 27.78]], 10);
  k.lathe(IRON, a, b, [[0.035, 27.7], [0.03, 30.9], [0, 31.0]], 6);
  k.casts = false;
  for (const t of [0, 1]) { const f = k.wall([a - 0.7, b], [a + 0.7, b]), g = t ? k.wall([a, b - 0.7], [a, b + 0.7]) : f; for (const s of [-1, 1]) g.strip(IRON, Array.from({ length: 8 }, (_, i): P => [0.7 + s * (0.05 + i * 0.09), 28.45 + 0.17 * Math.sin(i * 0.9)]), 0.045, -0.02, 0.02); }
  for (const y of [29.55, 30.05]) k.lathe(GOLD, a, b, [[0, y - 0.09], [0.1, y], [0, y + 0.09]], 8);
  for (const z of [-1, 1]) k.poly(GOLD, [[a - 0.45, 30.3, b], [a + 0.15, 30.22, b], [a + 0.95, 30.26, b], [a + 0.85, 30.42, b], [a + 0.1, 30.42, b]], [0, 0, z]);
  k.casts = true;
}

/** Entrance porch: paired columns, a flat roof with a balustrade, and three broad steps. */
function porch(k: Kit) {
  const a = MID, h = 1.85, front = 0.85, wall = S + 0.12, floor = 3.6, top = 7.6;
  for (const s of [-1, 1]) for (const [q, z] of [[1.55, 0.55], [1.05, 0.55], [1.55, wall + 0.12]]) k.lathe(WHITE, a + s * q, z, [[0.24, floor], [0.24, floor + 0.08], [0.18, floor + 0.16], [0.17, floor + 1.2], [0.145, 6.6], [0.2, 6.68], [0.22, 6.8], [0.22, 6.86]], 12);
  k.box(WHITE, a - h + 0.05, a + h - 0.05, wall, front - 0.05, 6.86, 7.3, { bottom: true, top: false });
  const ring: P[] = [[a - h + 0.05, wall], [a - h + 0.05, front - 0.05], [a + h - 0.05, front - 0.05], [a + h - 0.05, wall]];
  k.sweep(WHITE, ring, false, [[0, 7.25], [0.06, 7.28], [0.1, 7.42], [0.24, 7.48], [0.26, 7.6]]);
  k.poly(LEAD, [[a - h - 0.2, top, wall], [a - h - 0.2, top, front + 0.2], [a + h + 0.2, top, front + 0.2], [a + h + 0.2, top, wall]], [0, 1, 0]);
  if (!k.far) {
    for (const [p, q] of [[ring[0], ring[1]], [ring[1], ring[2]], [ring[2], ring[3]]] as [P, P][]) {
      const f = k.wall(p, q);
      f.bar(WHITE, 0, f.length, 8.14, 8.24, -0.05, 0.05);
      f.bar(WHITE, 0, f.length, 7.66, 7.74, -0.04, 0.04);
      const n = Math.round(f.length / 0.15);
      k.casts = false;
      for (let i = 1; i < n; i++) for (const e of [-1, 1]) { const s = (f.length * i) / n; k.poly(WHITE, [f.at(s - 0.03, 7.74, e * 0.03), f.at(s + 0.03, 7.74, e * 0.03), f.at(s + 0.03, 8.14, e * 0.03), f.at(s - 0.03, 8.14, e * 0.03)], f.way(0, 0, e)); }
      k.casts = true;
    }
    for (const p of ring) k.lathe(WHITE, p[0], p[1], [[0.15, top], [0.15, 8.28], [0.19, 8.32], [0, 8.4]], 4, false, Math.PI / 4);
  }
  k.box(STONE, a - 2.0, a + 2.0, wall, front + 0.12, 2, floor, { solid: 'concrete' });
  k.steps(STONE, [a, front + 0.12], [0, 1], 4.0, floor, 4, 0.16, 0.34);
  for (const s of [-1, 1]) k.ledge('Griffin step', [a + s * 2, floor, wall + 0.1], [a + s * 2, floor, front + 0.12]);
  for (const s of [-1, 1]) for (const z of [0.55]) k.block([[a + s * 1.3 - 0.45, z - 0.18], [a + s * 1.3 - 0.45, z + 0.18], [a + s * 1.3 + 0.45, z + 0.18], [a + s * 1.3 + 0.45, z - 0.18]], floor, 6.9);
}

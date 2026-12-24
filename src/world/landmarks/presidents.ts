import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type Mat, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BOARDS = mat('clapboard', '#f3f0e8'), WHITE = mat('trim', '#f3f0e8'), SHUT = mat('trim', '#1d2726'), STONE = mat('trim', '#b9b4a8'), IRON = mat('trim', '#24272a');
const YEW = mat('needle', '#26351f'), GROOVE = mat('trim', '#cdc9bd');
const SLATE = mat('slateRoof', '#59626c'), REAR = mat('slateRoof', '#8b857c'), PALE = mat('flatRoof', '#e6e4df'), LEAD = mat('flatRoof', '#90959a'), PAVED = mat('flatRoof', '#c4b3a2'), BRICK = mat('brickWall', '#93604f');

const FOOT = -2.6;
/** Walls of the main block. */
const W = -0.1, E = 14.95, S = -0.45, N = -13.3, MID = (W + E) / 2;
const EAVE = 8.78, OVER = 0.66, FLOOR = 1.2;
/** Sills and heights of the two rows of windows. */
const LOW: P = [2.1, 1.85], HIGH: P = [5.6, 1.7];

/** President's House (Samuel Sloane's house, 1801). The entrance front faces Main Street. */
export const presidents: Landmark = {
  osmId: '214111018', name: "President's House",
  build(ctx) {
    const k = new Kit(ctx, -154.03, -23.55, 14.9);
    front(k);
    sides(k);
    mainRoof(k);
    rearWing(k);
    lowWings(k);
    shrubs(k);
    return k.finish();
  },
};

const twelve: SashOptions = { frame: WHITE, reveal: WHITE, deep: 0.07, panes: [3, 4], casing: { mat: WHITE, wide: 0.1 } };
const small = (k: Kit, draw: () => void) => { const c = k.casts; k.casts = false; draw(); k.casts = c; };

function shutter(f: Elevation, s0: number, s1: number, y0: number, y1: number, d = 0.05) {
  const k = f.kit;
  if (k.far) return f.sheet(SHUT, quad(s0, y0, s1, y1), d, []);
  f.bar(SHUT, s0, s1, y0, y1, 0, d);
  small(k, () => {
    const mid = y0 + (y1 - y0) * 0.45, rows: P[] = [[y0 + 0.07, mid - 0.03], [mid + 0.03, y1 - 0.06]];
    for (const s of [s0, s1 - 0.05]) f.bar(SHUT, s, s + 0.05, y0, y1, d, d + 0.02);
    for (const [a, b] of [[y0, y0 + 0.07], [mid - 0.03, mid + 0.03], [y1 - 0.06, y1]]) f.bar(SHUT, s0 + 0.05, s1 - 0.05, a, b, d, d + 0.02);
    for (const [a, b] of rows) for (let y = a; y < b - 0.04; y += 0.085) k.poly(SHUT, [f.at(s0 + 0.05, y, d + 0.02), f.at(s1 - 0.05, y, d + 0.02), f.at(s1 - 0.05, y + 0.07, d + 0.002), f.at(s0 + 0.05, y + 0.07, d + 0.002)], f.way(0, 0.4, 1));
  });
}

interface PaneOptions { w?: number; hood?: boolean; shutters?: boolean; panes?: P }
function pane(f: Elevation, c: number, [y, h]: P, o: PaneOptions = {}) {
  const w = o.w ?? 0.98, k = f.kit;
  f.sash(c, y, w, h, { ...twelve, panes: o.panes ?? [3, 4] });
  if (o.shutters !== false) for (const s of [-1, 1]) { const a = c + s * (w / 2 + 0.1), b = a + s * w * 0.52; shutter(f, Math.min(a, b), Math.max(a, b), y - 0.02, y + h + 0.02); }
  if (k.far) return;
  f.bar(WHITE, c - w / 2 - 0.16, c + w / 2 + 0.16, y - 0.1, y - 0.03, 0, 0.09);
  if (o.hood === false) return;
  const t = y + h;
  f.bar(WHITE, c - w / 2 - 0.1, c + w / 2 + 0.1, t + 0.1, t + 0.32, 0, 0.05);
  small(k, () => { for (let i = 0; i < 5; i++) f.bar(WHITE, c - 0.42 + i * 0.19, c - 0.34 + i * 0.19, t + 0.15, t + 0.26, 0.05, 0.07); });
  f.mould(WHITE, c - w / 2 - 0.12, c + w / 2 + 0.12, [[0, t + 0.3], [0.07, t + 0.31], [0.09, t + 0.36], [0.17, t + 0.4], [0.19, t + 0.46], [0, t + 0.5]]);
}

/** Narrow light with crossing curved bars. */
function lattice(f: Elevation, c: number, y: number, w: number, h: number, loops: number): P[] {
  f.sash(c, y, w, h, { frame: WHITE, reveal: WHITE, deep: 0.06, panes: [1, 1], meet: false });
  if (!f.kit.far) small(f.kit, () => { for (const s of [-1, 1]) f.strip(WHITE, Array.from({ length: loops * 6 + 1 }, (_, i): P => [c + s * (w / 2 - 0.07) * Math.cos((i * Math.PI) / 6), y + 0.07 + ((h - 0.14) * i) / (loops * 6)]), 0.022, -0.11, -0.075, false); });
  return quad(c - w / 2, y, c + w / 2, y + h);
}

/** Tall fluted pilaster with a scrolled capital and a block up to the cornice. */
function pilaster(f: Elevation, c: number) {
  const w = 0.46, y0 = 1.05, y1 = 7.12, k = f.kit;
  if (k.far) return f.bar(WHITE, c - w / 2, c + w / 2, 0.6, 8.0, 0, 0.12);
  f.bar(WHITE, c - w / 2 - 0.07, c + w / 2 + 0.07, 0.4, y0 - 0.12, 0, 0.27);
  f.bar(WHITE, c - w / 2 - 0.04, c + w / 2 + 0.04, y0 - 0.12, y0, 0, 0.25);
  f.bar(WHITE, c - w / 2, c + w / 2, y0, y1, 0, 0.15);
  small(k, () => {
    f.sheet(GROOVE, quad(c - w / 2 + 0.02, y0 + 0.1, c + w / 2 - 0.02, y1 - 0.08), 0.152, []);
    for (let i = 0; i < 6; i++) { const s = c - w / 2 + 0.019 + (i * (w - 0.038)) / 5; f.bar(WHITE, s - 0.019, s + 0.019, y0 + 0.1, y1 - 0.08, 0.15, 0.21); }
    for (const y of [y0, y1 - 0.08]) f.bar(WHITE, c - w / 2, c + w / 2, y, y + 0.1, 0.15, 0.21);
  });
  f.bar(WHITE, c - w / 2 - 0.02, c + w / 2 + 0.02, y1, y1 + 0.14, 0, 0.23);
  for (const s of [-1, 1]) {
    const e = c + s * (w / 2 - 0.03), ring = (r: number): P[] => Array.from({ length: 10 }, (_, i): P => [e + r * Math.cos((i * Math.PI) / 5), y1 + 0.17 + r * Math.sin((i * Math.PI) / 5)]);
    f.relief(WHITE, ring(0.1), 0, 0.26);
    small(k, () => f.relief(WHITE, ring(0.045), 0.26, 0.29));
  }
  f.bar(WHITE, c - w / 2 - 0.08, c + w / 2 + 0.08, y1 + 0.25, y1 + 0.32, 0, 0.29);
  f.bar(WHITE, c - w / 2, c + w / 2, y1 + 0.32, 8.3, 0, 0.21);
  small(k, () => f.relief(WHITE, [[c, 7.62], [c + 0.13, 7.77], [c, 7.92], [c - 0.13, 7.77]], 0.21, 0.23));
}

/** Boards cut to look like corner stones, up both sides of a corner. */
function corner(f: Elevation, s: number, inward: 1 | -1, y1 = 8.0) {
  if (f.kit.far) return;
  const n = 18, h = (y1 - 0.5) / n;
  for (let i = 0; i < n; i++) { const w = i % 2 ? 0.44 : 0.52, a = s - inward * 0.045, b = s + inward * w; f.bar(WHITE, Math.min(a, b), Math.max(a, b), 0.5 + i * h + 0.02, 0.5 + (i + 1) * h - 0.02, 0, 0.045); }
}

function front(k: Kit) {
  const f = k.wall([W, S], [E, S]), c = f.length / 2;
  for (const s of [-1, 1]) {
    for (const q of [3.0, 5.42]) { pane(f, c + s * q, LOW); pane(f, c + s * q, HIGH, { hood: false }); }
    for (const q of [1.8, 4.22, 6.64]) pilaster(f, c + s * q);
  }
  corner(f, 0, 1);
  corner(f, f.length, -1);
  doorway(k, f, c);
  palladian(k, f, c);
  f.sheet(BOARDS, quad(0, FOOT, f.length, EAVE));
}

function doorway(k: Kit, f: Elevation, c: number) {
  const holes = [lattice(f, c - 1.0, 2.05, 0.34, 1.85, 4), lattice(f, c + 1.0, 2.05, 0.34, 1.85, 4)], top = 3.6, half = 0.6, rise = 0.56;
  // Louvred double doors under a fan-shaped light.
  if (k.far) { f.sheet(SHUT, quad(c - half, FLOOR, c + half, top), 0.06, []); f.sheet(GLASS, arched(c, 2 * half, top + 0.03, top + 0.03, rise, 'round', 3), 0.06, []); }
  else {
    const door = arched(c, 2 * half, FLOOR, top, rise, 'round', 7), fan = arched(c, 2 * half, top + 0.05, top + 0.05, rise - 0.05, 'round', 7).slice(1);
    f.holes.push(door);
    holes.push(door);
    f.band(WHITE, door, 0.03, -0.1);
    f.sheet(GLASS, fan, -0.09, []);
    f.bar(WHITE, c - half, c + half, top - 0.02, top + 0.06, -0.1, 0);
    f.sheet(SHUT, quad(c - half, FLOOR, c + half, top), -0.1, []);
    small(k, () => {
      for (const s of [-1, 1]) { const a = c + s * 0.012, b = c + s * half; const [p, q] = [Math.min(a, b), Math.max(a, b)]; for (const e of [p, q - 0.08]) f.bar(SHUT, e, e + 0.08, FLOOR, top, -0.1, -0.06); for (const [u, v] of [[FLOOR, FLOOR + 0.22], [2.15, 2.27], [top - 0.1, top]]) f.bar(SHUT, p + 0.08, q - 0.08, u, v, -0.1, -0.06); for (const [u, v] of [[FLOOR + 0.22, 2.15], [2.27, top - 0.1]]) for (let y = u; y < v - 0.04; y += 0.09) k.poly(SHUT, [f.at(p + 0.08, y, -0.065), f.at(q - 0.08, y, -0.065), f.at(q - 0.08, y + 0.08, -0.09), f.at(p + 0.08, y + 0.08, -0.09)], f.way(0, 0.4, 1)); }
      for (let i = 1; i < 6; i++) { const t = (i * Math.PI) / 6; f.strip(WHITE, [[c + 0.16 * Math.cos(t), top + 0.05 + 0.15 * Math.sin(t)], [c + half * Math.cos(t), top + 0.05 + (rise - 0.05) * Math.sin(t)]], 0.03, -0.09, -0.05, false); }
      f.strip(WHITE, archCurve(c, 0.32, top + 0.05, 0.15, 'round', 6), 0.04, -0.09, -0.045, false);
    });
    f.relief(WHITE, between(arched(c, 2 * half + 0.2, top, top, rise + 0.1, 'round', 7), arched(c, 2 * half, top, top, rise, 'round', 7)), 0.03, 0.07);
    f.relief(WHITE, quad(c - 1.5, FLOOR, c + 1.5, 4.4), 0, 0.03, holes);
    f.sheet(WHITE, quad(c - 1.5, FLOOR, c + 1.5, 4.4), 0.03, holes);
  }
  // Paired columns, entablature and lead cover.
  const out = 0.42, y = 4.28;
  for (const s of [-1, 1]) {
    for (const q of [0.74, 1.27]) {
      const [a, b] = f.plan(c + s * q, out);
      k.box(WHITE, a - 0.17, a + 0.17, b - 0.17, b + 0.17, FLOOR, FLOOR + 0.24, { top: WHITE });
      k.lathe(WHITE, a, b, [[0.17, FLOOR + 0.24], [0.17, FLOOR + 0.3], [0.13, FLOOR + 0.36], [0.128, 2.4], [0.105, y - 0.18], [0.12, y - 0.17], [0.12, y - 0.1]], 12);
      f.bar(WHITE, c + s * q - 0.19, c + s * q + 0.19, y - 0.1, y, out - 0.15, out + 0.17);
      if (!k.far) for (const e of [-1, 1]) f.relief(WHITE, Array.from({ length: 8 }, (_, i): P => [c + s * q + e * 0.14 + 0.055 * Math.cos((i * Math.PI) / 4), y - 0.12 + 0.055 * Math.sin((i * Math.PI) / 4)]), out - 0.14, out + 0.19);
    }
    const [a, b] = f.plan(c + s, out);
    k.block([[a - 0.45, b - 0.18], [a - 0.45, b + 0.18], [a + 0.45, b + 0.18], [a + 0.45, b - 0.18]], FLOOR, y);
  }
  const l = c - 1.46, r = c + 1.46, d = out + 0.16, at = (s: number, e: number) => f.plan(s, e);
  k.prism(WHITE, [at(l, 0), at(l, d), at(r, d), at(r, 0)], y, y + 0.44, { bottom: true, top: false });
  k.sweep(WHITE, [at(l, 0), at(l, d), at(r, d), at(r, 0)], false, [[0, y + 0.36], [0.05, y + 0.38], [0.07, y + 0.46], [0.15, y + 0.5], [0.17, y + 0.58], [0, y + 0.6]]);
  k.poly(LEAD, [f.at(l - 0.15, y + 0.58, d + 0.15), f.at(r + 0.15, y + 0.58, d + 0.15), f.at(r + 0.15, y + 0.66, 0), f.at(l - 0.15, y + 0.66, 0)], f.way(0, 1, 0.1));
  if (!k.far) small(k, () => { for (let i = 0; i < 9; i++) f.bar(WHITE, l + 0.2 + i * 0.3, l + 0.32 + i * 0.3, y + 0.12, y + 0.3, d, d + 0.02); });
  // Stone landing and three steps.
  const [a, b] = f.plan(c, 0.95);
  k.box(STONE, a - 1.6, a + 1.6, S, b, -0.4, FLOOR, { solid: 'concrete' });
  k.steps(STONE, [a, b], [0, 1], 3.3, FLOOR, 3, 0.17, 0.36);
  for (const s of [-1, 1]) k.ledge("President's House step", [a + s * 1.6, FLOOR, S + 0.6], [a + s * 1.6, FLOOR, b]);
}

function palladian(k: Kit, f: Elevation, c: number) {
  const y = 5.78, spring = 7.36, w = 0.84;
  f.sash(c, y, w, spring - y, { ...twelve, panes: [3, 4], head: 'round', rise: w / 2, casing: undefined });
  for (const s of [-1, 1]) lattice(f, c + s * 0.83, y, 0.44, 1.24, 2);
  if (k.far) return;
  f.relief(WHITE, between(arched(c, w + 0.3, spring, spring, w / 2 + 0.15, 'round', 8), arched(c, w, spring, spring, w / 2, 'round', 8)), 0, 0.09);
  for (const s of [-1, 1]) {
    for (const [q, r] of [[0.44, 0.6], [1.06, 1.22]]) { const a = c + s * q, b = c + s * r; f.bar(WHITE, Math.min(a, b), Math.max(a, b), y, 7.04, 0, 0.05); f.bar(WHITE, Math.min(a, b) - 0.03, Math.max(a, b) + 0.03, 6.95, 7.04, 0.05, 0.09); }
    const a = c + s * 0.42, b = c + s * 1.24, p = Math.min(a, b), q = Math.max(a, b);
    f.bar(WHITE, p, q, 7.04, 7.3, 0, 0.11);
    f.mould(WHITE, p, q, [[0.1, 7.26], [0.15, 7.28], [0.21, 7.34], [0.22, 7.4], [0, 7.44]]);
  }
  // Panel below, with a diamond between two groups of balusters.
  f.bar(WHITE, c - 1.3, c + 1.3, y - 0.12, y, 0, 0.17);
  f.bar(WHITE, c - 1.24, c + 1.24, 4.98, y - 0.12, 0, 0.05);
  f.bar(WHITE, c - 1.3, c + 1.3, 4.9, 4.98, 0, 0.1);
  f.sheet(GROOVE, quad(c - 1.06, 4.98, c + 1.06, y - 0.12), 0.052, []);
  for (const [a, b] of [[-1.24, -1.06], [-0.6, -0.42], [0.42, 0.6], [1.06, 1.24]]) f.bar(WHITE, c + a, c + b, 4.98, y - 0.12, 0.05, 0.1);
  small(k, () => {
    f.strip(WHITE, [[c - 0.36, 5.32], [c, 5.12], [c + 0.36, 5.32], [c, 5.52], [c - 0.36, 5.32], [c, 5.12]], 0.045, 0.05, 0.1);
    f.relief(WHITE, Array.from({ length: 8 }, (_, i): P => [c + 0.07 * Math.cos((i * Math.PI) / 4), 5.32 + 0.07 * Math.sin((i * Math.PI) / 4)]), 0.05, 0.08);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const e = c + s * (0.67 + i * 0.08); f.bar(WHITE, e - 0.02, e + 0.02, 5.0, y - 0.14, 0.05, 0.1); }
  });
}

/** Distances of the west side's four bays from the south corner. */
const BAYS = [1.85, 4.2, 6.95, 10.45];
function sides(k: Kit) {
  const west = k.wall([W, N], [W, S]), n = west.length, door = n - BAYS[2];
  for (const q of BAYS) { if (q !== BAYS[2]) pane(west, n - q, LOW); pane(west, n - q, HIGH, { hood: false }); }
  corner(west, n, -1);
  corner(west, 0, 1);
  sideDoor(k, west, door);
  west.sheet(BOARDS, quad(0, FOOT, n, EAVE));
  const east = k.wall([E, S], [E, N]);
  for (const q of BAYS) pane(east, q, HIGH, { hood: false });
  corner(east, 0, 1);
  corner(east, n, -1);
  east.sheet(BOARDS, quad(0, FOOT, n, EAVE));
  const back = k.wall([E, N], [W, N]);
  pane(back, back.length - 2.4, HIGH, { hood: false });
  back.sheet(BOARDS, quad(0, FOOT, back.length, EAVE));
  k.block([[W, S], [E, S], [E, N], [W, N]], FOOT, EAVE);
}

/** Side door towards the drive: arched head, slim columns, a small pediment and stone steps. */
function sideDoor(k: Kit, f: Elevation, c: number) {
  const w = 0.9, spring = 3.2, y = 3.72;
  if (k.far) f.sheet(WHITE, quad(c - 0.75, FLOOR, c + 0.75, y), 0.05, []);
  else {
    const hole = arched(c, w, FLOOR, spring, w / 2, 'round', 6);
    f.holes.push(hole);
    f.band(WHITE, hole, 0.04, -0.12);
    f.sheet(WHITE, quad(c - w / 2, FLOOR, c + w / 2, spring), -0.12, []);
    f.sheet(GLASS, arched(c, w, spring, spring, w / 2, 'round', 6).slice(1), -0.1, []);
    small(k, () => {
      for (const s of [-1, 1]) for (const [a, b] of [[1.4, 1.95], [2.05, 2.6], [2.7, 3.08]]) f.bar(WHITE, c + s * 0.2 - 0.13, c + s * 0.2 + 0.13, a, b, -0.12, -0.095);
      for (let i = 1; i < 5; i++) { const t = (i * Math.PI) / 5; f.strip(WHITE, [[c, spring], [c + 0.45 * Math.cos(t), spring + 0.45 * Math.sin(t)]], 0.025, -0.1, -0.07, false); }
    });
    f.relief(WHITE, quad(c - 0.82, FLOOR, c + 0.82, y), 0, 0.04, [hole]);
    for (const s of [-1, 1]) { const [a, b] = f.plan(c + s * 0.66, 0.24); k.lathe(WHITE, a, b, [[0.15, FLOOR], [0.15, FLOOR + 0.12], [0.11, FLOOR + 0.18], [0.09, y - 0.14], [0.14, y - 0.06], [0.14, y]], 10); f.bar(WHITE, c + s * 0.66 - 0.17, c + s * 0.66 + 0.17, y, y + 0.16, 0, 0.42); }
  }
  // Open-bottomed pediment.
  const half = 0.95, y0 = y + 0.16, y1 = y0 + 0.62, d = 0.5;
  for (const s of [-1, 1]) {
    const p: P[] = [[c + s * half, y0], [c + s * half, y0 + 0.12], [c, y1 + 0.12], [c, y1]];
    f.relief(WHITE, s > 0 ? p : [...p].reverse(), 0, d);
  }
  f.sheet(WHITE, [[c - half + 0.1, y0], [c + half - 0.1, y0], [c, y1]], 0.3, []);
  const [a, b] = f.plan(c, 0.85);
  k.box(STONE, a, W, b - 0.85, b + 0.85, -0.6, FLOOR, { solid: 'concrete' });
  k.steps(STONE, [a, b], [-1, 0], 1.7, FLOOR, 5, 0.17, 0.3);
}

/** Turned balusters between square posts, some of them carrying urns. The path runs left to right from outside. */
function balustrade(k: Kit, p: P, q: P, y0: number, y1: number, posts: number[], urns: boolean, gap = 0.2) {
  const f = k.wall(p, q), n = Math.max(2, Math.round(f.length / gap));
  if (k.far) return f.sheet(WHITE, quad(0, y0 + 0.1, f.length, y1), 0, []);
  f.bar(WHITE, 0, f.length, y1 - 0.09, y1, -0.07, 0.07);
  k.poly(WHITE, [f.at(0, y1, 0.07), f.at(f.length, y1, 0.07), f.at(f.length, y1, -0.07), f.at(0, y1, -0.07)], [0, 1, 0]);
  f.bar(WHITE, 0, f.length, y0, y0 + 0.12, -0.06, 0.06);
  for (let j = 1; j < n; j++) {
    const s = (f.length * j) / n, r = 0.038;
    if (posts.some((e) => Math.abs(e - s) < 0.22)) continue;
    k.lathe(WHITE, ...f.plan(s, 0), [[r * 0.7, y0 + 0.12], [r * 1.25, y0 + (y1 - y0) * 0.36], [r * 0.7, y1 - 0.09]], 4, true, Math.PI / 4 + 0.26);
  }
  for (const s of posts) post(k, f.plan(s, 0), y0, y1, urns);
}
function post(k: Kit, [a, b]: P, y0: number, y1: number, urn: boolean) {
  const q = Math.PI / 4, m = Math.SQRT2;
  k.lathe(WHITE, a, b, [[0.16 * m, y0 - 0.1], [0.16 * m, y1 + 0.05], [0.2 * m, y1 + 0.07], [0.2 * m, y1 + 0.13], [0, y1 + 0.15]], 4, false, q);
  if (urn && !k.far) k.lathe(WHITE, a, b, [[0.11, y1 + 0.13], [0.05, y1 + 0.2], [0.05, y1 + 0.24], [0.13, y1 + 0.32], [0.16, y1 + 0.46], [0.15, y1 + 0.52], [0.17, y1 + 0.54], [0.09, y1 + 0.6], [0.03, y1 + 0.66], [0.035, y1 + 0.72], [0, y1 + 0.78]], 10);
}

function mainRoof(k: Kit) {
  const w0 = W, e0 = E + 0.25, s0 = S, n0 = N - 0.3;
  // Four planes fitted to the lidar, meeting in a short ridge.
  const r = -6.77, y = 11.03, p: V = [6.9, y, r], q: V = [8.6, y, r], A: V = [w0, EAVE, s0], B: V = [e0, EAVE, s0], C: V = [e0, EAVE, n0], D: V = [w0, EAVE, n0];
  k.poly(SLATE, [A, B, q, p], [0, 1, 1]);
  k.poly(SLATE, [D, C, q, p], [0, 1, -1]);
  k.poly(SLATE, [A, D, p], [-1, 1, 0]);
  k.poly(SLATE, [B, C, q], [1, 1, 0]);
  const ring: P[] = [[W, S], [E, S], [E, N], [W, N]], out: P[] = [[W - OVER, S + OVER], [E + OVER, S + OVER], [E + OVER, N - OVER], [W - OVER, N - OVER]];
  k.poly(LEAD, out.map((o): V => [o[0], EAVE - 0.02, o[1]]), [0, 1, 0], [[A, D, C, B].map((v): V => [v[0], EAVE - 0.02, v[2]])]);
  if (k.far) for (let i = 0; i < 4; i++) { const f = k.wall(out[i], out[(i + 1) % 4]); f.sheet(WHITE, quad(0, EAVE - 0.3, f.length, EAVE), 0, []); }
  // Frieze, bed mould, soffit, gutter.
  k.sweep(WHITE, ring, true, [[0, 7.94], [0.05, 7.96], [0.05, 8.2], [0.12, 8.26], [0.12, 8.34], [0.14, 8.42], [0.5, 8.44], [0.52, 8.56], [0.6, 8.62], [OVER, 8.76], [OVER - 0.08, EAVE - 0.01]]);
  if (!k.far) small(k, () => ring.forEach((a, i) => {
    const f = k.wall(a, ring[(i + 1) % 4]), n = Math.round(f.length / 0.36);
    for (let j = 0; j <= n; j++) { const s = (f.length * j) / n; f.bar(WHITE, s - 0.07, s + 0.07, 8.32, 8.44, 0.13, 0.43); }
    const m = Math.round(f.length / 0.14);
    for (let j = 0; j < m; j++) { const s = (f.length * (j + 0.5)) / m; f.bar(WHITE, s - 0.035, s + 0.035, 8.12, 8.2, 0.05, 0.09); }
  }));
  // Balustrade over the walls, broken by a panel with a low gable above the entrance.
  const lo = 8.84, hi = 9.72, a0 = W + 0.06, a1 = E - 0.06, b0 = S - 0.1, b1 = N + 0.12, c = MID, side = Math.abs(b1 - b0);
  balustrade(k, [a0, b0], [c - 1.28, b0], lo, hi, [0, 3.2, c - 1.5 - a0], true);
  balustrade(k, [c + 1.28, b0], [a1, b0], lo, hi, [0.22, a1 - c - 1.28 - 3.2, a1 - c - 1.28], true);
  const quarters = [0.25, 0.5, 0.75].map((t) => t * side);
  balustrade(k, [a0, b1], [a0, b0], lo, hi, [0, ...quarters], true);
  balustrade(k, [a1, b0], [a1, b1], lo, hi, [...quarters, side], true);
  balustrade(k, [5.4, b1], [a0, b1], lo, hi, [0, 2.6], true);
  const f = k.wall([a0, b0 + 0.09], [a1, b0 + 0.09]), m = c - a0;
  k.box(WHITE, c - 1.28, c + 1.28, b0 - 0.09, b0 + 0.09, lo - 0.1, 9.8);
  f.relief(WHITE, [[m - 1.4, 9.8], [m + 1.4, 9.8], [m + 1.4, 9.86], [m, 10.16], [m - 1.4, 9.86]], -0.24, 0.06);
  if (!k.far) small(k, () => {
    f.strip(WHITE, [[m - 1.15, 9.1], [m + 1.15, 9.1], [m + 1.15, 9.62], [m - 1.15, 9.62], [m - 1.15, 9.1], [m + 1.15, 9.1]], 0.035, 0, 0.025);
    for (const s of [-1, 1]) f.strip(WHITE, [[m + s * 0.85 - 0.19, 9.36], [m + s * 0.85, 9.24], [m + s * 0.85 + 0.19, 9.36], [m + s * 0.85, 9.48], [m + s * 0.85 - 0.19, 9.36], [m + s * 0.85, 9.24]], 0.025, 0, 0.025);
    f.strip(WHITE, Array.from({ length: 11 }, (_, i): P => [m - 0.5 + i * 0.1, 9.5 - 0.2 * Math.sin((i * Math.PI) / 10)]), 0.05, 0, 0.03);
  });
  chimney(k, 2.5, 3.5, -7.6, -6.3, 13.0);
  chimney(k, 9.9, 11.4, -7.6, -6.3, 13.0);
}
function chimney(k: Kit, a0: number, a1: number, b0: number, b1: number, top: number) {
  k.box(WHITE, a0, a1, b0, b1, 8.8, top - 0.25, { top: false });
  k.box(WHITE, a0 - 0.08, a1 + 0.08, b0 - 0.08, b1 + 0.08, top - 0.25, top - 0.08, { bottom: true });
  k.box(IRON, a0 + 0.12, a1 - 0.12, b0 + 0.12, b1 - 0.12, top - 0.08, top);
}

/** Service wing: gabled, with flat-topped dormers on both slopes. */
const RW = 5.25, RE = 15.1, RN = -32.7, RY = 7.74, CAP = 10.74, SLOPE = 0.61;
const west = (a: number) => 4.63 + SLOPE * a, east = (a: number) => 17.33 - SLOPE * a;
function rearWing(k: Kit) {
  const a0 = RW - 0.3, a1 = RE + 0.42, b0 = RN - 0.25, b1 = -9.3, aw = (CAP - 4.63) / SLOPE, ae = (17.33 - CAP) / SLOPE;
  k.poly(REAR, [[a0, west(a0), b1], [a0, west(a0), b0], [aw, CAP, b0], [aw, CAP, b1]], [-1, 1, 0]);
  k.poly(REAR, [[a1, east(a1), b1], [a1, east(a1), b0], [ae, CAP, b0], [ae, CAP, b1]], [1, 1, 0]);
  k.poly(REAR, [[aw, CAP, b1], [aw, CAP, b0], [ae, CAP, b0], [ae, CAP, b1]], [0, 1, 0]);
  k.poly(REAR, [[aw - 1.5, west(aw - 1.5), b1], [aw, CAP, b1], [ae, CAP, b1], [ae + 1.5, east(ae + 1.5), b1]], [0, 0, 1]);
  const w = k.wall([RW, RN], [RW, N]), e = k.wall([RE, N], [RE, RN]), n = k.wall([RE, RN], [RW, RN]), L = w.length;
  for (let i = 0; i < 7; i++) { const s = 1.6 + i * 2.55; if (k.far && i % 2) continue; pane(w, s, [5.35, 1.6], { hood: false, w: 0.9 }); if (s < 9) pane(w, s, [2.1, 1.7], { hood: false, w: 0.9 }); pane(e, L - s, [5.35, 1.6], { hood: false, w: 0.9 }); if (i < 4) pane(e, L - s, [1.6, 1.7], { hood: false, w: 0.9 }); }
  for (const s of [2.2, 4.92, 7.65]) pane(n, s, [5.75, 1.45], { hood: false, w: 0.9 });
  pane(n, 4.92, [8.5, 1.3], { hood: false, w: 0.9, shutters: false });
  w.sheet(BOARDS, quad(0, FOOT, L, RY));
  e.sheet(BOARDS, quad(0, FOOT, L, RY));
  n.sheet(BOARDS, [[0, FOOT], [n.length, FOOT], [n.length, west(RW)], [RE - aw, CAP], [RE - ae, CAP], [0, east(RE)]]);
  for (const [f, y] of [[w, west(a0)], [e, east(a1)]] as [Elevation, number][]) f.bar(WHITE, 0, L, y - 0.3, y - 0.02, 0, f === w ? 0.3 : 0.42);
  if (!k.far) for (const s of [-1, 1]) {
    // Raking boards on the north gable.
    const p: P[] = s > 0 ? [[RE - aw, CAP - 0.26], [RE - a0, west(a0) - 0.26], [RE - a0, west(a0) - 0.01], [RE - aw, CAP - 0.01]] : [[RE - a1, east(a1) - 0.26], [RE - ae, CAP - 0.26], [RE - ae, CAP - 0.01], [RE - a1, east(a1) - 0.01]];
    n.relief(WHITE, p, 0, 0.24);
  }
  for (const c of [-29.3, -22.1, -14.9]) dormer(k, -1, c, 1.12);
  for (const c of [-25.8, -21.9, -18.1]) dormer(k, 1, c, 1.22);
  chimney(k, 8.6, 9.5, -18.6, -16.3, 13.1);
  k.block([[RW, N], [RE, N], [RE, RN], [RW, RN]], FOOT, RY);
  // Lean-to across the north end.
  const x0 = 6.1, x1 = 14.9, z = -34.9, t = 5.55, u = 4.75, f = k.wall([x1, z], [x0, z]);
  k.poly(REAR, [[x0 - 0.15, t, RN], [x1 + 0.15, t, RN], [x1 + 0.15, u, z - 0.2], [x0 - 0.15, u, z - 0.2]], [0, 1, -0.3]);
  for (const s of [1.6, 4.4, 7.2]) pane(f, s, [2.0, 1.7], { hood: false, w: 0.9, shutters: false });
  f.bar(WHITE, -0.15, x1 - x0 + 0.15, u - 0.24, u - 0.02, 0, 0.18);
  f.sheet(BOARDS, quad(0, FOOT, x1 - x0, u));
  for (const [p, q] of [[[x0, z], [x0, RN]], [[x1, RN], [x1, z]]] as [P, P][]) { const g = k.wall(p, q); g.sheet(BOARDS, [[0, FOOT], [g.length, FOOT], [g.length, q[1] === RN ? t : u], [0, q[1] === RN ? u : t]]); }
  k.block([[x0, RN], [x1, RN], [x1, z], [x0, z]], FOOT, u);
}
/** Dormer with an almost flat white roof running back to the ridge. */
function dormer(k: Kit, s: 1 | -1, c: number, half: number) {
  const face = s < 0 ? 6.3 : 14.0, back = s < 0 ? 10 : 10.8, top = 10.36, roof = s < 0 ? west : east;
  const f = s < 0 ? k.wall([face, c - half + 0.12], [face, c + half - 0.12]) : k.wall([face, c + half - 0.12], [face, c - half + 0.12]), m = f.length / 2;
  pane(f, m, [8.62, 1.38], { hood: false, w: 1.0, shutters: false });
  f.sheet(BOARDS, quad(0, roof(face) - 0.1, f.length, top - 0.05));
  for (const e of [-1, 1]) { const b = c + e * (half - 0.12); k.poly(BOARDS, [[face, roof(face) - 0.1, b], [face, top - 0.05, b], [back, top - 0.05, b]], [0, 0, e]); }
  k.box(PALE, Math.min(face - 0.22 * -s, back), Math.max(face + 0.22 * s, back), c - half, c + half, top - 0.14, top, { bottom: true });
}

/** The flat-roofed additions: porch and wing by the drive, terrace behind them, east wing, bow on the east side. */
function lowWings(k: Kit) {
  const top = 4.78;
  const cornice = (path: P[]) => k.sweep(WHITE, path, false, [[0, top - 0.42], [0.04, top - 0.4], [0.04, top - 0.2], [0.18, top - 0.14], [0.2, top - 0.02], [0, top]]);
  const box = (a0: number, a1: number, b0: number, b1: number, y: number, roof: Mat) => k.poly(roof, [[a0, y, b0], [a1, y, b0], [a1, y, b1], [a0, y, b1]], [0, 1, 0]);
  // Porch: two columns and steps down to the drive.
  const pw = 0.05, back = 1.45, pn = -16.2, mid = (pn + N) / 2;
  box(pw, RW, pn, N, top, PALE);
  k.box(WHITE, pw, RW, pn, N, 4.2, top - 0.02, { bottom: true, top: false });
  cornice([[RW, pn], [pw, pn], [pw, N]]);
  for (const b of [pn + 0.2, N - 0.25]) k.lathe(WHITE, pw + 0.22, b, [[0.2, FLOOR], [0.2, FLOOR + 0.12], [0.15, FLOOR + 0.2], [0.12, 4.0], [0.18, 4.1], [0.18, 4.2]], 12);
  k.box(STONE, pw, back, pn, N, FOOT, FLOOR, { solid: 'concrete' });
  const inner = k.wall([back, pn], [back, N]);
  inner.sash(1.45, FLOOR, 1.0, 2.35, { ...twelve, panes: [2, 4], meet: false });
  inner.sheet(BOARDS, quad(0, FLOOR, inner.length, 4.2));
  k.wall([RW, pn], [back, pn]).sheet(BOARDS, quad(0, FOOT, RW - back, 4.2));
  k.steps(STONE, [pw, mid], [-1, 0], 1.8, FLOOR, 8, 0.17, 0.29);
  for (const s of [-1, 1]) {
    const b = mid + s * 0.95, at = (a: number): V => [a, FLOOR + 0.85 + Math.min(0, (a - pw) * 0.586), b];
    if (!k.far) { const f = s > 0 ? k.wall([pw - 2.1, b], [pw, b]) : k.wall([pw, b], [pw - 2.1, b]), y = (t: number) => at(s > 0 ? pw - 2.1 + t : pw - t)[1]; f.strip(WHITE, [[0, y(0)], [2.1, y(2.1)]], 0.09, -0.05, 0.05); f.strip(WHITE, [[0, y(0) - 0.7], [2.1, y(2.1) - 0.7]], 0.07, -0.04, 0.04); for (let i = 1; i < 11; i++) { const t = i * 0.19; f.bar(WHITE, t - 0.02, t + 0.02, y(t) - 0.68, y(t) - 0.03, -0.02, 0.02); } }
    post(k, [pw - 2.1, b], -0.1, at(pw - 2.1)[1], false);
    k.block([[pw - 2.15, b - 0.06], [pw, b - 0.06], [pw, b + 0.06], [pw - 2.15, b + 0.06]], -0.6, (p) => at(p[0])[1]);
  }
  k.block([[back, pn], [RW, pn], [RW, N], [back, N]], FOOT, top);
  // Wing behind the porch.
  const ww = 1.15, wn = -23.1, f = k.wall([ww, wn], [ww, pn]);
  for (const s of [1.2, 3.45, 5.7]) pane(f, s, LOW, { hood: false });
  f.sheet(BOARDS, quad(0, FOOT, f.length, top));
  const g = k.wall([RW, wn], [ww, wn]);
  pane(g, 2, LOW, { hood: false });
  g.sheet(BOARDS, quad(0, FOOT, g.length, top));
  box(ww, RW, wn, pn, top, PALE);
  cornice([[RW, wn], [ww, wn], [ww, pn]]);
  k.block([[ww, wn], [RW, wn], [RW, pn], [ww, pn]], FOOT, top);
  balustrade(k, [pw + 0.12, pn], [pw + 0.12, N], top, 5.6, [0, 2.75], false);
  balustrade(k, [ww + 0.12, wn + 0.12], [ww + 0.12, pn], top, 5.6, [0, 3.4], false);
  balustrade(k, [RW, wn + 0.12], [ww + 0.12, wn + 0.12], top, 5.6, [2], false);
  // Raised terrace.
  const tw = -0.85, tn = -30.9, y = 1.75;
  k.box(BRICK, tw, RW, tn, wn, FOOT, y - 0.12, { top: false });
  k.box(PAVED, tw - 0.05, RW, tn - 0.05, wn, y - 0.12, y);
  k.block([[tw, tn], [RW, tn], [RW, wn], [tw, wn]], FOOT, y);
  balustrade(k, [tw + 0.1, tn + 0.1], [tw + 0.1, wn], y, 2.68, [0, 2.55, 5.1, 7.6], false);
  balustrade(k, [RW, tn + 0.1], [tw + 0.1, tn + 0.1], y, 2.68, [0.2, 3], false);
  balustrade(k, [tw + 0.1, wn], [ww, wn], y, 2.68, [], false);
  // East wing.
  const xe = 18.85, xs = -1.7, xn = -12.6, v = 4.72;
  const south = k.wall([E, xs], [xe, xs]), side = k.wall([xe, xs], [xe, xn]), north = k.wall([xe, xn], [E, xn]);
  pane(south, 1.95, LOW, { hood: false });
  for (const s of [1.6, 3.6, 7.6, 9.4]) pane(side, s, LOW, { hood: false, w: 0.9 });
  side.sash(5.6, FLOOR, 1.0, 2.35, { ...twelve, panes: [2, 4], meet: false });
  for (const w of [south, side, north]) w.sheet(BOARDS, quad(0, FOOT, w.length, v));
  box(E, xe, xn, xs, v, LEAD);
  k.sweep(WHITE, [[E, xs], [xe, xs], [xe, xn], [E, xn]], false, [[0, v - 0.42], [0.04, v - 0.4], [0.04, v - 0.2], [0.2, v - 0.14], [0.24, v - 0.02], [0, v]]);
  balustrade(k, [E, xs - 0.1], [xe - 0.1, xs - 0.1], v, 5.3, [3.75], false);
  balustrade(k, [xe - 0.1, xs - 0.1], [xe - 0.1, xn + 0.1], v, 5.3, [3.5, 7, 10.7], false);
  k.block([[E, xs], [xe, xs], [xe, xn], [E, xn]], FOOT, v);
  k.box(STONE, xe, xe + 1.2, -8.2, -6.4, -0.4, FLOOR, { solid: 'concrete' });
  k.steps(STONE, [xe + 1.2, -7.3], [1, 0], 1.8, FLOOR, 4, 0.17, 0.3);
  // Shallow bow facing the garden.
  const bow = Array.from({ length: 6 }, (_, i): P => { const t = (i / 5) * Math.PI; return [RE + 1.5 * Math.sin(t) ** 0.7, -18 + 3 * Math.cos(t)]; });
  bow.slice(1).forEach((q, i) => { const w = k.wall(bow[i], q); if (w.length > 1) w.sash(w.length / 2, 1.5, Math.min(1.0, w.length - 0.4), 2.3, { ...twelve, panes: [3, 4] }); w.sheet(WHITE, quad(0, FOOT, w.length, 4.6)); });
  k.poly(PALE, bow.map((p): V => [p[0], 4.6, p[1]]), [0, 1, 0]);
  k.block(bow, FOOT, 4.6);
}

/** Round evergreen shrubs at the two front corners. */
function shrubs(k: Kit) {
  for (const [a, b, r, h] of [[-2.3, 3.7, 1.45, 3.7], [-1.2, 2.9, 0.95, 2.5], [-3.0, 2.6, 0.95, 2.2], [16.3, 3.0, 1.35, 4.0], [15.5, 3.9, 0.9, 2.6], [17.2, 2.4, 0.9, 2.3]].filter((q) => !k.far || q[3] > 3)) k.mound(YEW, a, b, k.ground(a, b) - 0.1, r, h, 0.16);
  for (const [a, b, h] of [[-2.2, 3.3, 2.6], [16.3, 3.1, 2.8]]) k.block([[a - 0.9, b - 0.9], [a - 0.9, b + 0.9], [a + 0.9, b + 0.9], [a + 0.9, b - 0.9]], -1, h);
}

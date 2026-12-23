import { addBuilding, BuildingMeshes } from '../buildings';
import { MeshBuilder } from '../geometry';
import type { WorldKind } from '../materials';
import { arched, archCurve, between, Elevation, GLASS, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark, LandmarkContext, LandmarkResult } from './types';

const BRICK = mat('brickWall', '#925144'), STONE = mat('trim', '#d3c9b8'), WHITE = mat('trim', '#efece5'), SLATE = mat('slateRoof', '#67666a'), LEAD = mat('flatRoof', '#77787a');
const GREEN = mat('trim', '#3c5247'), OAK = mat('trim', '#6b4329'), IRON = mat('trim', '#1f2122'), DARK = mat('trim', '#2a2c2f');

/** Plan of the old hall: two cross wings joined by a middle range. From the lidar, metres. */
const W = -4.7, E = 19.0, S = 0.05, N = -38.55, IN_W = -0.8, IN_E = 17.6, S1 = -10.7, N1 = -28.4;
const FOOT = -1.6, GROUND = 7.55, EAVE = 20.45, BELT = 11.85;

/** Stetson Hall, 1923, on its own. Its outline shares an id with the newer Sawyer Library behind it. */
export function buildStetson(ctx: LandmarkContext): LandmarkResult {
  const k = new Kit(ctx, 65.5, -77, 14.2);
  south(k);
  west(k);
  plainSides(k);
  roofs(k);
  k.block([[W, S], [W, S1], [E, S1], [E, S]], FOOT, EAVE);
  k.block([[W, N1], [W, N], [E, N], [E, N1]], FOOT, EAVE);
  k.block([[IN_W, S1], [IN_W, N1], [IN_E, N1], [IN_E, S1]], FOOT, EAVE);
  return k.finish();
}

/** The whole outline: old hall in detail, library as the plain building. */
export const stetson: Landmark = {
  osmId: '214110547', name: 'Stetson Hall',
  build(ctx) {
    const r = buildStetson(ctx), rest = new BuildingMeshes(ctx.far), d = ctx.data;
    addBuilding(rest, { ...d, parts: d.parts.filter((_, i) => [3, 4, 5, 6, 11, 12, 13].includes(i)), spikes: d.spikes.filter((s) => s[0] > 95), look: d.look && { ...d.look, wallColour: '#8d8e90', features: d.look.features.filter((f) => f === 'glass wall') } }, ctx.ground);
    const put = (kind: WorldKind, b: MeshBuilder) => {
      let to = r.meshes.get(kind);
      if (!to) r.meshes.set(kind, (to = new MeshBuilder()));
      const first = to.positions.length / 3;
      for (const q of ['positions', 'normals', 'uvs', 'colors'] as const) for (const v of b[q]) to[q].push(v);
      for (const i of b.indices) to.indices.push(first + i);
    };
    if (ctx.far) put('stoneWall', rest.one);
    else {
      for (const [kind, b] of rest.parts) put(kind, b);
      put('caster', rest.shell);
      r.collision.push({ positions: new Float32Array(rest.shell.positions), indices: new Uint32Array(rest.shell.indices), surface: 'concrete' });
    }
    return r;
  },
};

const plain: SashOptions = { frame: WHITE, reveal: WHITE, deep: 0.14, panes: [4, 4], casing: { mat: WHITE, wide: 0.08 }, sill: STONE };
const win = (f: Elevation, c: number, y: number, w: number, h: number, panes: P = [4, 4], key = true) => { f.sash(c, y, w, h, { ...plain, panes, lintel: key ? { mat: BRICK, high: 0.36, splay: 0.14, proud: 0.03 } : undefined }); if (key && !f.kit.far) f.relief(STONE, [[c - 0.09, y + h + 0.08], [c + 0.09, y + h + 0.08], [c + 0.14, y + h + 0.46], [c - 0.14, y + h + 0.46]], 0, 0.09); };
const belt = (y: number): P[] => [[0, y - 0.16], [0.07, y - 0.16], [0.07, y + 0.1], [0, y + 0.16]];
const base: P[] = [[0.12, FOOT], [0.12, GROUND + 0.45], [0.06, GROUND + 0.55], [0, GROUND + 0.62]];
const cornice: P[] = [[0, 19.15], [0.05, 19.2], [0.05, 19.42], [0.14, 19.5], [0.16, 19.72], [0.6, 19.76], [0.62, 19.95], [0.72, 20.08], [0.74, 20.3], [0.4, 20.4]];
const quoins = (f: Elevation, left = true, right = true) => { if (left) f.quoins(STONE, 0, 1, GROUND + 0.62, 19.1, 0.95, 0.62, 0.46, 0, 0.05); if (right) f.quoins(STONE, f.length, -1, GROUND + 0.62, 19.1, 0.95, 0.62, 0.46, 0, 0.05); };
/** Small brackets under the eaves. */
function brackets(f: Elevation, s0 = 0, s1 = f.length) {
  if (f.kit.far) return;
  f.kit.casts = false;
  const n = Math.round((s1 - s0) / 0.52);
  for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; f.sheet(STONE, quad(s - 0.1, 19.55, s + 0.1, 19.74), 0.5, []); f.kit.poly(STONE, [f.at(s - 0.1, 19.55, 0.15), f.at(s + 0.1, 19.55, 0.15), f.at(s + 0.1, 19.55, 0.5), f.at(s - 0.1, 19.55, 0.5)], [0, -1, 0]); }
  f.kit.casts = true;
}
/** Flat pilaster with a leafy capital. */
function pilaster(f: Elevation, c: number, y0: number, y1: number, w = 0.62, d = 0.16) {
  if (f.kit.far) return;
  const h = w / 2;
  f.bar(STONE, c - h - 0.08, c + h + 0.08, y0, y0 + 0.3, 0, d + 0.06);
  f.bar(STONE, c - h, c + h, y0 + 0.3, y1 - 0.75, 0, d);
  f.relief(STONE, [[c - h, y1 - 0.75], [c + h, y1 - 0.75], [c + h + 0.13, y1 - 0.14], [c - h - 0.13, y1 - 0.14]], 0, d + 0.05);
  f.bar(STONE, c - h - 0.16, c + h + 0.16, y1 - 0.14, y1, 0, d + 0.1);
  f.kit.casts = false;
  for (const [y, n] of [[y1 - 0.72, 3], [y1 - 0.45, 4]] as const) for (let i = 0; i < n; i++) { const s = c + ((i - (n - 1) / 2) * w) / n; f.relief(STONE, [[s - 0.07, y], [s + 0.07, y], [s + 0.05, y + 0.26], [s, y + 0.32], [s - 0.05, y + 0.26]], d + 0.04, d + 0.11); }
  f.kit.casts = true;
}

/** Front towards the chapel: five tall windows between stone pilasters, and the arched door. */
function south(k: Kit) {
  const f = k.wall([W, S], [E, S]), c = f.length / 2, bay = 2.75;
  for (let i = -2; i <= 2; i++) {
    win(f, c + i * bay, 15.25, 1.5, 3.2, [4, 6]);
    if (!k.far) { f.relief(STONE, quad(c + i * bay - 0.72, 14.05, c + i * bay + 0.72, 14.72), 0, 0.05); f.relief(STONE, quad(c + i * bay - 0.55, 14.18, c + i * bay + 0.55, 14.59), 0.05, 0.08); }
    if (i) win(f, c + i * bay, 9.0, 1.2, 2.1);
  }
  for (const s of [-9.4, 9.4]) {
    win(f, c + s, 9.0, 1.2, 2.1);
    if (!k.far) {
      const disc = (r: number): P[] => Array.from({ length: 14 }, (_, i): P => [c + s + r * Math.cos((i * Math.PI) / 7), 17 + r * Math.sin((i * Math.PI) / 7)]);
      f.relief(STONE, disc(0.62), 0, 0.09);
      f.strip(STONE, [...disc(0.52), disc(0.52)[0]], 0.08, 0.09, 0.14);
      for (const t of [0, 1, 2]) { const a = (t * 2 * Math.PI) / 3 + 0.5; f.relief(STONE, Array.from({ length: 6 }, (_, i): P => [c + s + 0.2 * Math.cos(a) + 0.15 * Math.cos((i * Math.PI) / 3), 17 + 0.2 * Math.sin(a) + 0.15 * Math.sin((i * Math.PI) / 3)]), 0.09, 0.15); }
    }
  }
  // Door: stone surround with a bowed hood.
  const y = 8.05;
  if (k.far) f.sheet(OAK, quad(c - 0.75, y, c + 0.75, y + 2.6), 0.04, []);
  else {
    const hole = arched(c, 1.5, y, y + 2.35, 0.2, 'segment', 4);
    f.holes.push(hole);
    f.band(STONE, hole, 0, -0.35);
    f.sheet(OAK, hole, -0.35, []);
    k.casts = false;
    for (const s of [-0.36, 0.36]) for (let i = 0; i < 4; i++) f.sheet(GLASS, quad(c + s - 0.24, y + 0.5 + i * 0.47, c + s + 0.24, y + 0.9 + i * 0.47), -0.33, []);
    k.casts = true;
    f.relief(STONE, [[c + 1.55, y - 0.5], [c + 1.55, 11.25], [c - 1.55, 11.25], [c - 1.55, y - 0.5], [c - 0.75, y - 0.5], ...[...hole].slice(2).reverse(), [c + 0.75, y - 0.5]] as P[], 0, 0.2);
    for (const s of [-1, 1]) f.bar(STONE, c + s * 1.15 - 0.24, c + s * 1.15 + 0.24, y, 10.7, 0.2, 0.32);
    f.bar(STONE, c - 1.65, c + 1.65, 11.0, 11.3, 0, 0.5);
    const hood = archCurve(c, 3.5, 11.3, 0.85, 'segment', 8);
    f.relief(STONE, [...hood], 0, 0.22);
    f.strip(STONE, hood, 0.22, 0, 0.62);
    f.relief(STONE, [[c - 0.3, 10.55], [c + 0.3, 10.55], [c + 0.38, 11.5], [c - 0.38, 11.5]], 0.2, 0.42);
  }
  f.sheet(BRICK, quad(0, FOOT, f.length, EAVE - 0.1));
  f.mould(STONE, 0, f.length, base);
  f.mould(STONE, 0, f.length, belt(BELT));
  f.mould(STONE, c - 7.4, c + 7.4, [[0, 12.75], [0.16, 12.78], [0.18, 13.0], [0, 13.08]]);
  for (let i = 0; i < 6; i++) pilaster(f, c + (i - 2.5) * bay, 13.05, 19.1);
  quoins(f);
  brackets(f);
  // Doorstep and low side walls.
  const a = W + c;
  k.box(STONE, a - 1.7, a + 1.7, S, S + 1.5, 6, y, { solid: 'concrete' });
  k.steps(STONE, [a, S + 1.5], [0, 1], 3.4, y, 3, 0.17, 0.36);
  for (const s of [-1, 1]) { k.parapet(STONE, STONE, [a + s * 1.95, S + 0.12], [a + s * 1.95, S + 2.4], 0.42, 6.5, y + 0.28, 'Stetson step wall'); k.lathe(IRON, a + s * 1.95, S + 0.02 + 0.35, [[0.04, y + 0.28], [0.04, y + 2.2], [0.16, y + 2.3], [0.2, y + 2.85], [0, y + 3.05]], 6, false); }
}

/** West side: three-storey ends of the cross wings and an open upper gallery between them. */
function west(k: Kit) {
  for (const [a, b] of [[S1, S], [N, N1]]) {
    const f = k.wall([W, a], [W, b]);
    for (const c of [3.1, 7.45]) { win(f, c, 9.0, 1.15, 2.1); win(f, c, 12.75, 1.15, 2.25); win(f, c, 16.55, 1.15, 2.15, [4, 4], false); }
    f.sheet(BRICK, quad(0, FOOT, f.length, EAVE - 0.1));
    quoins(f);
    f.mould(STONE, 0, f.length, base);
    f.mould(STONE, 0, f.length, belt(BELT));
    brackets(f);
  }
  for (const [p, q] of [[[IN_W, S1], [W, S1]], [[W, N1], [IN_W, N1]]] as [P, P][]) {
    const f = k.wall(p, q);
    f.sheet(BRICK, quad(0, FOOT, f.length, EAVE - 0.1));
    quoins(f, p[0] === W, p[0] !== W);
    f.mould(STONE, 0, f.length, base);
    f.mould(STONE, 0, f.length, belt(BELT));
    brackets(f);
  }
  const f = k.wall([IN_W, N1], [IN_W, S1]), L = f.length, bay = 3.3, c = L / 2, floor = 12.05, deep = 2.4;
  for (let i = -2; i <= 2; i++) {
    const s = c + i * bay, open = arched(s, 2.15, floor + 0.95, 17.05, 1.08, 'round', k.far ? 3 : 8);
    if (i) win(f, s, 9.0, 1.2, 2.1);
    if (k.far) { f.sheet(DARK, open, 0.03, []); continue; }
    f.holes.push(arched(s, 2.15, floor, 17.05, 1.08, 'round', 8));
    f.band(BRICK, arched(s, 2.15, floor, 17.05, 1.08, 'round', 8), 0, -0.55);
    f.relief(STONE, between(arched(s, 2.45, 16.85, 17.05, 1.23, 'round', 8), arched(s, 2.15, 16.85, 17.05, 1.08, 'round', 8)), 0, 0.05);
    f.relief(STONE, [[s - 0.13, 18.08], [s + 0.13, 18.08], [s + 0.2, 18.55], [s - 0.2, 18.55]], 0, 0.12);
    // Balustrade in the opening.
    f.bar(STONE, s - 1.075, s + 1.075, floor, floor + 0.2, -0.45, -0.08);
    f.bar(STONE, s - 1.075, s + 1.075, floor + 0.85, floor + 1.05, -0.45, -0.05);
    for (let j = 0; j < 7; j++) k.lathe(STONE, ...f.plan(s - 0.9 + j * 0.3, -0.26), [[0.07, floor + 0.2], [0.1, floor + 0.42], [0.05, floor + 0.68], [0.08, floor + 0.85]], 6);
    // Room behind.
    const g = k.wall(f.plan(s - bay / 2, -deep), f.plan(s + bay / 2, -deep));
    g.sash(bay / 2, floor + 0.05, 1.3, 3.4, { ...plain, panes: [4, 6], head: 'round', rise: 0.65 });
    g.sheet(BRICK, quad(0, floor, bay, 18.7));
  }
  if (!k.far) {
    k.poly(STONE, [f.at(0.2, floor, -0.5), f.at(L - 0.2, floor, -0.5), f.at(L - 0.2, floor, -deep), f.at(0.2, floor, -deep)], [0, 1, 0]);
    k.poly(WHITE, [f.at(0.2, 18.7, -0.5), f.at(L - 0.2, 18.7, -0.5), f.at(L - 0.2, 18.7, -deep), f.at(0.2, 18.7, -deep)], [0, -1, 0]);
    for (const s of [0.2, L - 0.2]) k.poly(BRICK, [f.at(s, floor, -0.5), f.at(s, floor, -deep - 0.05), f.at(s, 18.7, -deep - 0.05), f.at(s, 18.7, -0.5)], f.way(s < 1 ? 1 : -1, 0, 0));
    for (const [p, q] of [[0.2, c - 2.5 * bay], [c + 2.5 * bay, L - 0.2]]) k.poly(BRICK, [f.at(p, floor, -deep), f.at(q, floor, -deep), f.at(q, 18.7, -deep), f.at(p, 18.7, -deep)], f.way(0, 0, 1));
    f.sheet(BRICK, quad(0.2, floor, L - 0.2, 18.7), -0.55, Array.from({ length: 5 }, (_, i) => arched(c + (i - 2) * bay, 2.15, floor + 0.001, 17.05, 1.08, 'round', 8)));
    // Doorway under a broken, carved hood.
    const y = GROUND + 0.35, hole = quad(c - 0.8, y, c + 0.8, y + 2.55);
    f.holes.push(hole);
    f.band(STONE, hole, 0, -0.4);
    f.sheet(OAK, hole, -0.4, []);
    for (const s of [-0.38, 0.38]) f.sheet(GLASS, quad(c + s - 0.26, y + 0.9, c + s + 0.26, y + 2.3), -0.38, []);
  }
  f.sheet(BRICK, quad(0, FOOT, L, EAVE - 0.1));
  if (!k.far) {
    const y = GROUND + 0.35;
    for (const s of [-1, 1]) { f.bar(STONE, c + s * 1.15 - 0.35, c + s * 1.15 + 0.35, y - 0.4, y + 2.9, 0, 0.35); f.strip(STONE, Array.from({ length: 8 }, (_, i): P => { const t = i / 7; return [c + s * (1.75 - 1.05 * t), y + 3.2 + 0.75 * Math.sin((t * Math.PI) / 2)]; }), 0.24, 0, 0.6); }
    f.bar(STONE, c - 1.7, c + 1.7, y + 2.9, y + 3.15, 0, 0.55);
    f.bar(STONE, c - 0.8, c + 0.8, y + 2.55, y + 2.9, 0, 0.3);
    f.relief(STONE, [[c - 0.4, y + 3.3], [c, y + 3.12], [c + 0.4, y + 3.3], [c + 0.45, y + 4.0], [c, y + 4.25], [c - 0.45, y + 4.0]], 0, 0.4);
  }
  f.mould(STONE, 0, L, base);
  f.mould(STONE, 0, c - 1.7, belt(BELT));
  f.mould(STONE, c + 1.7, L, belt(BELT));
  for (let i = 0; i < 6; i++) pilaster(f, c + (i - 2.5) * bay, floor + 0.05, 19.1, 0.6);
  brackets(f);
  const b = N1 + c;
  k.box(STONE, IN_W - 1.6, IN_W, b - 1.8, b + 1.8, 6.5, GROUND + 0.35, { solid: 'concrete' });
  k.steps(STONE, [IN_W - 1.6, b], [-1, 0], 3.6, GROUND + 0.35, 2, 0.17, 0.36);
}

/** North and east sides. No photograph shows them; windows follow the rhythm of the west ends. */
function plainSides(k: Kit) {
  const n = k.wall([E, N], [W, N]);
  for (let i = 0; i < 7; i++) { const s = 2.1 + i * ((n.length - 4.2) / 6); win(n, s, 9.0, 1.15, 2.1); win(n, s, 12.75, 1.15, 2.25); win(n, s, 16.55, 1.15, 2.15, [4, 4], false); win(n, s, 4.6, 1.15, 1.9); }
  const walls: [Elevation, number[]][] = [[k.wall([E, S], [E, S1]), [3.2, 7.4]], [k.wall([E, N1], [E, N]), [2.8, 7.2]], [k.wall([IN_E, S1], [IN_E, N1]), [2.4, 5.6, 8.8, 12, 15.2]]];
  for (const [f, at] of walls) for (const s of at) { win(f, s, 9.0, 1.15, 2.1); win(f, s, 12.75, 1.15, 2.25); win(f, s, 16.55, 1.15, 2.15, [4, 4], false); }
  for (const f of [n, ...walls.map((q) => q[0])]) {
    f.sheet(BRICK, quad(0, FOOT, f.length, EAVE - 0.1));
    f.mould(STONE, 0, f.length, belt(BELT));
    brackets(f);
  }
  for (const f of [n, walls[0][0], walls[1][0]]) quoins(f);
  for (const b of [S1, N1]) k.wall(b === S1 ? [E, b] : [IN_E, b], b === S1 ? [IN_E, b] : [E, b]).sheet(BRICK, quad(0, FOOT, E - IN_E, EAVE - 0.1));
}

function roofs(k: Kit) {
  k.sweep(STONE, [[W, S], [E, S], [E, S1], [IN_E, S1], [IN_E, N1], [E, N1], [E, N], [W, N], [W, N1], [IN_W, N1], [IN_W, S1], [W, S1]], true, cornice);
  // Two-pitch roof over a rectangle, flat on top where the middle is wide enough.
  const hip = (a0: number, a1: number, b0: number, b1: number) => {
    const rows: P[] = [[-0.74, 20.32], [0.35, 20.55], [2.95, 23.72], [5.3, 24.95]];
    const ring = (d: number): P[] => { const e = Math.min(d, (b1 - b0) / 2); return [[a0 + d, b1 - e], [a1 - d, b1 - e], [a1 - d, b0 + e], [a0 + d, b0 + e]]; };
    for (let i = 1; i < 4; i++) { const p = ring(rows[i - 1][0]), q = ring(rows[i][0]); for (let j = 0; j < 4; j++) { const m = (j + 1) % 4; k.poly(SLATE, [[p[j][0], rows[i - 1][1], p[j][1]], [p[m][0], rows[i - 1][1], p[m][1]], [q[m][0], rows[i][1], q[m][1]], [q[j][0], rows[i][1], q[j][1]]], [[0, 1, 1], [1, 1, 0], [0, 1, -1], [-1, 1, 0]][j] as V); } }
    const t = ring(5.3);
    k.poly(LEAD, t.map((p): V => [p[0], 24.95, p[1]]), [0, 1, 0]);
  };
  hip(W, E, S1, S);
  hip(W, E, N, N1);
  hip(IN_W, IN_E, N + 0.05, S - 0.05);
  // Long roof light and plant room on the flat.
  k.poly(LEAD, [[4.6, 25.05, -28], [4.6, 25.05, -11.4], [8, 26.1, -11.4], [8, 26.1, -28]], [-0.3, 1, 0]);
  k.poly(LEAD, [[8, 24.9, -28], [8, 24.9, -11.4], [8, 26.1, -11.4], [8, 26.1, -28]], [1, 0, 0]);
  for (const b of [-28, -11.4]) k.poly(LEAD, [[4.6, 24.9, b], [8, 24.9, b], [8, 26.1, b], [4.6, 25.05, b]], [0, 0, b < -20 ? -1 : 1]);
  k.box(LEAD, 11.2, 14.2, -25, -21.8, 23, 26.0);
  for (const a of [-4.0, 18.35]) for (const b of [-5.6, -33.7]) {
    k.box(BRICK, a - 0.72, a + 0.72, b - 1.3, b + 1.3, 19.4, 25.1, { top: false });
    if (k.far) { k.box(STONE, a - 0.8, a + 0.8, b - 1.38, b + 1.38, 25.1, 25.65); continue; }
    // Panelled brick shaft and a spreading stone cap.
    for (let i = 0; i < 4; i++) { const f = i % 2 ? k.side(a, b, 0.72, 1.3, i) : k.side(a, b, 1.3, 0.72, i), n = i % 2 ? 3 : 2; for (let j = 0; j < n; j++) { const w = f.length / n; f.bar(BRICK, j * w + 0.1, (j + 1) * w - 0.1, 21.5, 24.7, 0, 0.07); } }
    const r: P[] = [[a - 0.72, b + 1.3], [a + 0.72, b + 1.3], [a + 0.72, b - 1.3], [a - 0.72, b - 1.3]];
    k.sweep(STONE, r, true, [[0, 24.8], [0.08, 24.84], [0.08, 25.0], [0.14, 25.1], [0.26, 25.35], [0.28, 25.55], [0.24, 25.65], [-0.3, 25.68]]);
    k.poly(DARK, r.map((p): V => [p[0], 25.6, p[1]]), [0, 1, 0]);
  }
  for (const s of [-5.45, 0, 5.45]) { dormer(k, k.wall([W, S], [E, S]), 11.85 + s); dormer(k, k.wall([E, N], [W, N]), 11.85 + s); }
  for (const s of [1.55, 8.85, 16.15]) dormer(k, k.wall([IN_W, N1], [IN_W, S1]), s);
}

/** Dormer with a small pediment, standing on the steep lower slope. */
function dormer(k: Kit, f: Elevation, c: number) {
  const g = k.wall(f.plan(0, -0.55), f.plan(f.length, -0.55)), h = 0.82, y0 = 20.8, y1 = 22.75, deep = 2.6;
  g.sash(c, 21.05, 1.0, 1.55, { ...plain, casing: undefined, sill: WHITE });
  g.sheet(GREEN, [[c - h, y0], [c + h, y0], [c + h, y1], [c - h, y1]]);
  for (const s of [-1, 1]) {
    k.poly(GREEN, [g.at(c + s * h, y0, 0), g.at(c + s * h, y1, 0), g.at(c + s * h, y1, -deep), g.at(c + s * h, y0, -deep)], g.way(s, 0, 0));
    k.poly(SLATE, [g.at(c, y1 + 0.72, 0.22), g.at(c + s * (h + 0.22), y1 + 0.08, 0.22), g.at(c + s * (h + 0.22), y1 + 0.08, -deep), g.at(c, y1 + 0.72, -deep)], g.way(s, 1.4, 0));
  }
  if (k.far) return;
  g.relief(GREEN, [[c - h - 0.16, y1], [c + h + 0.16, y1], [c + h + 0.2, y1 + 0.1], [c, y1 + 0.7], [c - h - 0.2, y1 + 0.1]], -0.05, 0.08);
  g.bar(GREEN, c - h - 0.2, c + h + 0.2, y1 - 0.02, y1 + 0.1, 0, 0.2);
  for (const s of [-1, 1]) { const p: P[] = [[c + s * (h + 0.24), y1 + 0.02], [c, y1 + 0.7], [c, y1 + 0.56], [c + s * (h + 0.24), y1 - 0.1]]; g.relief(GREEN, s > 0 ? p : [...p].reverse(), 0, 0.2); }
}

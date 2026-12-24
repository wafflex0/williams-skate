import { arched, between, Elevation, GLASS, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const BRICK = mat('brickWall', '#a35a42'), WHITE = mat('trim', '#efece2'), SLATE = mat('slateRoof', '#9ba39c'), DECK = mat('flatRoof', '#6f7674'), IRON = mat('trim', '#202325'), STONE = mat('trim', '#cbc2ae');
const COPPER = mat('trim', '#7fa392'), LOUVRE = mat('trim', '#30383a'), DOOR = mat('trim', '#e6dfcf'), LAMP = mat('trim', '#f3dfae');

const FOOT = -3.6, W = -4.1, E = 22.9, S = 14.3, N = -0.3, EAVE = 10.9, MID = (W + E) / 2;
/** Sill and height of each row of windows. */
const G: P = [0.55, 2.1], ONE: P = [4.0, 2.2], TWO: P = [7.4, 1.35];

/** Clark Hall (1908): brick under a low slate roof, with a small round cupola. */
export const clark: Landmark = {
  osmId: '214111192', name: 'Clark Hall',
  build(ctx) {
    const k = new Kit(ctx, -213.03, 45.99, 15.24);
    walls(k);
    roof(k);
    entrance(k);
    k.block([[W, S], [E, S], [E, N], [W, N]], FOOT, EAVE);
    return k.finish();
  },
};

const sash: SashOptions = { frame: WHITE, reveal: BRICK, deep: 0.12, panes: [3, 4], sill: STONE };
const small = (k: Kit, draw: () => void) => { const c = k.casts; k.casts = false; draw(); k.casts = c; };

/** Three-part window with an arched middle. */
function venetian(f: Elevation, c: number) {
  const y = 7.0, h = 1.35, w = 0.84;
  f.sash(c, y, w, h, { ...sash, reveal: WHITE, deep: 0.08, head: 'round', rise: w / 2, sill: undefined });
  for (const s of [-1, 1]) f.sash(c + s * 0.77, y, 0.44, h, { ...sash, reveal: WHITE, deep: 0.08, panes: [1, 4], sill: undefined });
  if (f.kit.far) return;
  f.relief(WHITE, between(arched(c, w + 0.24, y + h, y + h, w / 2 + 0.12, 'round', 8), arched(c, w, y + h, y + h, w / 2, 'round', 8)), 0, 0.05);
  for (const s of [-1, 1]) { f.bar(WHITE, Math.min(c + s * 0.42, c + s * 0.55), Math.max(c + s * 0.42, c + s * 0.55), y, y + h, 0, 0.06); f.bar(WHITE, Math.min(c + s * 0.99, c + s * 1.1), Math.max(c + s * 0.99, c + s * 1.1), y, y + h, 0, 0.06); f.bar(WHITE, Math.min(c + s * 0.42, c + s * 1.14), Math.max(c + s * 0.42, c + s * 1.14), y + h, y + h + 0.1, 0, 0.09); }
  f.bar(WHITE, c - 1.16, c + 1.16, y - 0.12, y, 0, 0.1);
}
/** Shallow wrought-iron balcony. */
function balcony(f: Elevation, c: number, y: number, half: number, d: number) {
  const k = f.kit;
  if (k.far) return;
  f.bar(IRON, c - half, c + half, y - 0.05, y, 0, d);
  const p = [f.plan(c - half, 0), f.plan(c - half, d), f.plan(c + half, d), f.plan(c + half, 0)];
  small(k, () => { for (let i = 1; i < 4; i++) {
    const g = k.wall(p[i - 1], p[i]), n = Math.max(2, Math.round(g.length / 0.14));
    for (const v of [y + 0.08, y + 0.9]) g.bar(IRON, 0, g.length, v, v + 0.035, -0.02, 0.02);
    for (let j = 0; j <= n; j++) { const s = (g.length * j) / n; g.bar(IRON, s - 0.009, s + 0.009, y, y + 0.9, -0.009, 0.009); }
    for (let j = 0; j < n; j += 2) { const s = (g.length * (j + 1)) / n; if (s < g.length) g.strip(IRON, Array.from({ length: 9 }, (_, q): P => [s + 0.11 * Math.cos((q * Math.PI) / 4), y + 0.5 + 0.16 * Math.sin((q * Math.PI) / 4)]), 0.022, -0.008, 0.012, false); }
  } });
}

function walls(k: Kit) {
  const end = 4.3, d = 0.12, L = E - W, five = [-1, -0.5, 0, 0.5, 1].map((t) => t * 7.1);
  for (const south of [true, false]) {
    const at = (s: number, o: number): P => (south ? [W + s, S + o] : [E - s, N - o]);
    const bays: Elevation[] = [k.wall(at(0, 0), at(end, 0)), k.wall(at(end, -d), at(L - end, -d)), k.wall(at(L - end, 0), at(L, 0))];
    for (const q of five) {
      const c = L / 2 - end + q;
      if (south && q) bays[1].sash(c, G[0], 1.05, G[1], sash);
      bays[1].sash(c, ONE[0], 1.05, ONE[1], sash);
      bays[1].sash(c, TWO[0], 1.0, TWO[1], { ...sash, panes: [3, 2] });
    }
    for (const f of [bays[0], bays[2]]) {
      const c = end / 2;
      if (south) f.sash(c, G[0], 1.1, G[1], sash);
      f.sash(c, ONE[0], 1.1, ONE[1], sash);
      f.sash(c, 7.0, 1.15, 1.5, { ...sash, reveal: WHITE, head: 'round', rise: 0.57 });
      if (!k.far) f.relief(WHITE, between(arched(c, 1.45, 7.0, 8.5, 0.72, 'round', 8), arched(c, 1.15, 7.0, 8.5, 0.57, 'round', 8)), 0, 0.04);
      if (south) balcony(f, c, 6.95, 0.95, 0.42);
    }
    for (const f of bays) { f.bar(BRICK, 0, f.length, 3.15, 3.42, 0, 0.07); f.sheet(BRICK, quad(0, FOOT, f.length, EAVE)); }
    if (!k.far) for (const s of [end, L - end]) { const o = s === end ? 1 : -1; k.wall(at(s, o > 0 ? 0 : -d), at(s, o > 0 ? -d : 0)).sheet(BRICK, quad(0, FOOT, d, EAVE), 0, []); if (south) k.lathe(IRON, ...at(s + o * 0.12, 0), [[0.05, -1.6], [0.05, 9.7], [0.1, 9.75], [0.1, 9.95]], 6); }
    if (south) balcony(bays[1], L / 2 - end, 3.5, 1.15, 0.75);
  }
  for (const east of [true, false]) {
    const f = east ? k.wall([E, S], [E, N]) : k.wall([W, N], [W, S]), l = f.length;
    for (const q of [0.31, 0.71]) { venetian(f, l * q); f.sash(l * q, ONE[0], 1.35, ONE[1], sash); }
    // Two windows by the corner; the rest of the ground floor has bricked-up panels and then runs into the hill.
    for (const s of [2.6, 4.7]) f.sash(east ? s : l - s, 0.2, 1.25, 2.4, { ...sash, panes: [4, 4] });
    f.bar(BRICK, 0, l, 3.15, 3.42, 0, 0.07);
    if (!k.far) { for (const s of [7.0, 9.0, 11.1]) { const c = east ? s : l - s; f.strip(BRICK, [[c - 0.65, 1.1], [c + 0.65, 1.1], [c + 0.65, 2.5], [c - 0.65, 2.5], [c - 0.65, 1.1], [c + 0.65, 1.1]], 0.1, 0, 0.05); } }
    f.sheet(BRICK, quad(0, FOOT, l, EAVE));
  }
  if (!k.far) { const f = k.wall([E, S], [E, N]); f.bar(IRON, 0.35, 0.4, 3.9, 3.96, 0, 0.45); const [a, b] = f.plan(0.38, 0.45); k.lathe(LAMP, a, b, [[0.09, 3.9], [0.15, 4.3]], 4, false); k.lathe(IRON, a, b, [[0.17, 4.3], [0.06, 4.5], [0, 4.62]], 4, false); }
}

function roof(k: Kit) {
  const o = 0.68, y = EAVE, top = 14.08, w: P[] = [[W, S], [E, S], [E, N], [W, N]], ring: V[] = [[W - 0.1, y, S + 0.1], [E + 0.1, y, S + 0.1], [E + 0.1, y, N - 0.1], [W - 0.1, y, N - 0.1]];
  // Hipped roof cut off level round a sunken deck.
  const a0 = 1.55, a1 = 17.25, b0 = 5.12, b1 = 8.9, inner: V[] = [[a0, top, b1], [a1, top, b1], [a1, top, b0], [a0, top, b0]], out: V[] = [[0, 1, 1], [1, 1, 0], [0, 1, -1], [-1, 1, 0]];
  const edge = ring.map((p, i): V => [p[0] + (i === 1 || i === 2 ? o : -o), 10.72, p[2] + (i < 2 ? o : -o)]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.poly(SLATE, [ring[i], ring[j], inner[j], inner[i]], out[i]); k.poly(SLATE, [edge[i], edge[j], ring[j], ring[i]], [out[i][0] * 0.2, 1, out[i][2] * 0.2]); if (k.far) k.poly(WHITE, [[edge[i][0], 10.0, edge[i][2]], [edge[j][0], 10.0, edge[j][2]], edge[j], edge[i]], [out[i][0], 0, out[i][2]]); }
  const lip = 0.35, deck = 12.25, pit: P[] = [[a0 + lip, b1 - lip], [a1 - lip, b1 - lip], [a1 - lip, b0 + lip], [a0 + lip, b0 + lip]];
  if (k.far) k.poly(DECK, inner, [0, 1, 0]);
  else {
    k.poly(DECK, inner.map((p): V => [p[0], top, p[2]]), [0, 1, 0], [pit.map((p): V => [p[0], top, p[1]])]);
    k.poly(DECK, pit.map((p): V => [p[0], deck, p[1]]), [0, 1, 0]);
    pit.forEach((p, i) => { const q = pit[(i + 1) % 4]; k.poly(DECK, [[p[0], deck, p[1]], [q[0], deck, q[1]], [q[0], top, q[1]], [p[0], top, p[1]]], [(MID - (p[0] + q[0]) / 2), 0, 7 - (p[1] + q[1]) / 2]); });
  }
  k.sweep(WHITE, w, true, [[0, 9.55], [0.05, 9.57], [0.05, 9.95], [0.12, 10.02], [0.14, 10.2], [0.5, 10.24], [0.52, 10.42], [0.66, 10.55], [0.78, 10.72], [0.6, 10.76]]);
  if (!k.far) small(k, () => w.forEach((p, i) => { const f = k.wall(p, w[(i + 1) % 4]), n = Math.round(f.length / 0.45); for (let j = 0; j <= n; j++) { const s = (f.length * j) / n; f.bar(WHITE, s - 0.09, s + 0.09, 10.06, 10.22, 0.13, 0.46); } }));
  // Cupola.
  const a = 9.4, b = 7;
  k.prism(DECK, [[a - 1.9, b - 1.9], [a - 1.9, b + 1.9], [a + 1.9, b + 1.9], [a + 1.9, b - 1.9]], 12.3, 15.25);
  k.lathe(WHITE, a, b, [[0.98, 15.2], [0.98, 15.75], [0.9, 15.8], [0.76, 15.82], [0.76, 17.3], [0.9, 17.35], [1.02, 17.5], [1.02, 17.6]], 16);
  if (!k.far) for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4, c: P = [a + Math.cos(t) * 0.72, b + Math.sin(t) * 0.72], e: P = [-Math.sin(t) * 0.19, Math.cos(t) * 0.19], f = k.wall([c[0] + e[0], c[1] + e[1]], [c[0] - e[0], c[1] - e[1]]); f.bar(LOUVRE, 0, f.length, 15.95, 17.15, 0, 0.055); }
  k.lathe(COPPER, a, b, [[1.06, 17.58], [0.92, 17.75], [0.62, 18.1], [0.3, 18.32], [0.16, 18.42], [0.13, 18.6]], 16);
  if (!k.far) k.lathe(COPPER, a, b, [[0.13, 18.6], [0.17, 18.68], [0.07, 18.8], [0.05, 19.1], [0.1, 19.16], [0.03, 19.3], [0, 19.5]], 8);
}

/** Stone doorway with paired columns, its landing and the long flight down to the lawn. */
function entrance(k: Kit) {
  const f = k.wall([MID - 3, S - 0.12], [MID + 3, S - 0.12]), c = 3, y = 0.05, top = 2.75;
  if (k.far) f.sheet(DOOR, quad(c - 0.75, y, c + 0.75, 2.5), 0.05, []);
  else {
    f.bar(STONE, c - 1.35, c + 1.35, y, 2.95, 0, 0.12);
    f.sheet(DOOR, quad(c - 0.62, y, c + 0.62, 2.4), 0.13, []);
    f.sheet(GLASS, quad(c - 0.42, 0.95, c - 0.06, 2.2), 0.135, []);
    f.sheet(GLASS, quad(c + 0.06, 0.95, c + 0.42, 2.2), 0.135, []);
    f.bar(IRON, c - 0.01, c + 0.01, y, 2.4, 0.13, 0.14);
  }
  for (const s of [-1, 1]) for (const q of [0.82, 1.14]) { const [a, b] = f.plan(c + s * q, 0.62); k.lathe(STONE, a, b, [[0.17, y], [0.17, y + 0.14], [0.135, y + 0.2], [0.115, top - 0.16], [0.16, top - 0.08], [0.16, top]], 10); }
  const [m, b] = f.plan(c, 0);
  k.box(STONE, m - 1.42, m + 1.42, b, b + 0.86, top, 3.18, { bottom: true });
  k.sweep(STONE, [[m - 1.42, b], [m - 1.42, b + 0.86], [m + 1.42, b + 0.86], [m + 1.42, b]], false, [[0, 3.1], [0.08, 3.12], [0.16, 3.24], [0.18, 3.36], [0, 3.42]]);
  k.poly(STONE, [[m - 1.55, 3.4, b], [m + 1.55, 3.4, b], [m + 1.55, 3.4, b + 0.98], [m - 1.55, 3.4, b + 0.98]], [0, 1, 0]);
  for (const s of [-1, 1]) k.block([[m + s - 0.35, b + 0.45], [m + s - 0.35, b + 0.8], [m + s + 0.35, b + 0.8], [m + s + 0.35, b + 0.45]], y, top);
  k.box(STONE, m - 1.6, m + 1.6, b, b + 2.0, FOOT, y, { solid: 'concrete' });
  const g = k.ground(m, b + 4.2), n = Math.max(3, Math.round((y - g) / 0.165)), rise = (y - g) / n, run = k.steps(STONE, [m, b + 2], [0, 1], 2.6, y, n, rise, 0.32);
  for (const s of [-1, 1]) k.handrail(IRON, [[m + s * 1.22, y + 0.9, b + 1.2], [m + s * 1.22, y + 0.9, b + 2], [m + s * 1.22, g + 0.9, b + 2 + run + 0.2]], (p) => p[1] - 0.95, 1.2, 'Clark Hall rail');
}

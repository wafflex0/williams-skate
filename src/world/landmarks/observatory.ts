import { Elevation, Kit, mat, quad, type P, type V } from './masonry';
import type { Landmark } from './types';

const MORTAR = mat('stoneWall', '#94835f'), QUOIN = mat('stoneWall', '#c6b793'), WHITE = mat('trim', '#f1f0eb'), BOARDS = mat('clapboard', '#f1f0eb'), SEAM = mat('trim', '#b9babb');
const PALE = mat('trim', '#ddd3b2'), PLAQUE = mat('trim', '#d2bd92'), VERDIGRIS = mat('trim', '#a5b07c'), LEAD = mat('flatRoof', '#85868a'), IRON = mat('trim', '#e6e8e8'), DARK = mat('trim', '#23272b');
const STONE = mat('trim', '#b5ada0'), YEW = mat('needle', '#26351f'), PATH = mat('concrete', '#bdb8ab');
/** Colours of the rubble: tans and ochres, with some rust, brown and grey. */
const RUBBLE = ['#b79d72', '#c0a77c', '#a98d63', '#c9b48b', '#b39468', '#bda985', '#a08762', '#b8a07a', '#c4ae86', '#a57d54', '#93694a', '#7f6b56', '#6f6052', '#8f8677', '#a39c8c', '#cfc0a0'].map((c) => mat('stoneWall', c));

const FOOT = -1.4;
/** Six-sided middle and upper storeys share a centre; the wings run east and west. All sizes from the lidar. */
const A = 0.03, B = 0.22, LOW = 3.87, HIGH = 2.76, DECK = 5.42, WING = { far: 7.35, n: -2.2, s: 2.7, top: 4.72 };
const hex = (apothem: number): P[] => Array.from({ length: 6 }, (_, i): P => { const t = ((120 - i * 60) * Math.PI) / 180, r = apothem / Math.cos(Math.PI / 6); return [A + Math.cos(t) * r, B + Math.sin(t) * r]; });

/** Hopkins Observatory, 1838: rubble stone below, a white boarded storey and a white drum above. */
export const observatory: Landmark = {
  osmId: '214110500', name: 'Hopkins Observatory',
  build(ctx) {
    const k = new Kit(ctx, 142.3, 134.7, 15.4), dice = random(1838);
    stonework(k, dice);
    upper(k);
    porch(k, true);
    porch(k, false);
    if (!k.far) { spiral(k); garden(k); }
    return k.finish();
  },
};

/** Same numbers every time, so the wall never changes between visits. */
function random(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

type Box = [number, number, number, number];
/** Coursed rubble: a mortar wall faced with stones of mixed size and colour, left out round the openings. */
function rubble(f: Elevation, dice: () => number, y1: number, openings: Box[] = []) {
  f.sheet(MORTAR, quad(0, FOOT, f.length, y1));
  if (f.kit.far) return;
  f.kit.casts = false;
  for (let y = -0.75; y < y1 - 0.02;) {
    const h = Math.min(y1 - y, 0.085 + dice() * dice() * 0.2 + dice() * 0.04);
    for (let s = -dice() * 0.3; s < f.length;) {
      const w = 0.16 + dice() * dice() * 0.62 + h * 0.9, a = Math.max(0.01, s), b = Math.min(f.length - 0.01, s + w), gap = 0.016;
      const spans: P[] = [[a, b]];
      for (const [o0, o1, lo, hi] of openings) if (y + h > lo && y < hi) for (const p of spans.splice(0)) { if (p[0] < o0) spans.push([p[0], Math.min(p[1], o0)]); if (p[1] > o1) spans.push([Math.max(p[0], o1), p[1]]); }
      const m = RUBBLE[Math.floor(dice() * RUBBLE.length)], d = 0.012 + dice() * 0.03, slant = (dice() - 0.5) * 0.025;
      for (const [p, q] of spans) if (q - p > 0.05) f.sheet(m, [[p + gap / 2, y + gap / 2], [q - gap / 2, y + gap / 2 + slant * 0.4], [q - gap / 2 - slant, y + h - gap / 2], [p + gap / 2 + slant, y + h - gap / 2 - slant * 0.4]], d, []);
      s += w;
    }
    y += h;
  }
  f.kit.casts = true;
}

/** White-painted panelled leaf set in an opening: doors, and the tall shutters of the wings. */
function leaf(f: Elevation, c: number, y0: number, y1: number, w: number, rows: number[], cols = 1, deep = 0.1) {
  const hole = quad(c - w / 2, y0, c + w / 2, y1);
  if (f.kit.far) { f.sheet(WHITE, hole, 0.03, []); return; }
  f.holes.push(hole);
  f.band(WHITE, hole, 0, -deep);
  f.sheet(WHITE, hole, -deep, []);
  let y = y0 + 0.08;
  const total = rows.reduce((a, b) => a + b, 0), free = y1 - y0 - 0.16 - (rows.length - 1) * 0.08;
  for (const r of rows) {
    const h = (free * r) / total, pw = (w - 0.12 - (cols - 1) * 0.07) / cols;
    for (let i = 0; i < cols; i++) { const s = c - w / 2 + 0.06 + i * (pw + 0.07); f.strip(SEAM, [[s, y], [s + pw, y], [s + pw, y + h], [s, y + h], [s, y]], 0.018, -deep, -deep + 0.012, false); }
    y += h + 0.08;
  }
}

function stonework(k: Kit, dice: () => number) {
  const ring = hex(LOW), r = WING;
  ring.forEach((p, i) => {
    const f = k.wall(p, ring[(i + 1) % 6]), c = f.length / 2, door = i === 0 || i === 3;
    // The door hole itself belongs to the porch; the stones stop round it.
    if (door) { leaf(f, c, 0.2, 2.42, 0.8, [1, 1.7, 1.2], 2, 0.14); f.bar(WHITE, c - 0.55, c - 0.4, 0.12, 2.55, 0, 0.06); f.bar(WHITE, c + 0.4, c + 0.55, 0.12, 2.55, 0, 0.06); f.bar(WHITE, c - 0.55, c + 0.55, 2.42, 2.57, 0, 0.07); if (!k.far) f.relief(PLAQUE, quad(c - 0.4, 3.78, c + 0.4, 4.24), 0, 0.055); }
    rubble(f, dice, DECK - 0.35, door ? [[c - 0.57, c + 0.57, -1, 2.6], [c - 0.42, c + 0.42, 3.76, 4.26]] : []);
    f.quoins(QUOIN, 0, 1, -0.6, DECK - 0.36, 0.56, 0.34, 0.33, 0, 0.045);
    f.quoins(QUOIN, f.length, -1, -0.6, DECK - 0.36, 0.56, 0.34, 0.33, 0, 0.045);
  });
  // White moulded eaves, the deck, and its low panelled edge.
  k.sweep(WHITE, ring, true, [[0.03, DECK - 0.38], [0.08, DECK - 0.34], [0.1, DECK - 0.22], [0.24, DECK - 0.14], [0.34, DECK - 0.05], [0.36, DECK], [0.2, DECK + 0.02]]);
  k.poly(LEAD, hex(LOW + 0.3).map((p): V => [p[0], DECK + 0.01, p[1]]), [0, 1, 0]);
  if (k.far) k.lathe(WHITE, A, B, [[4.55, DECK - 0.35], [4.6, DECK + 0.02]], 6, false);
  k.block(ring, FOOT, DECK);

  for (const d of [-1, 1]) {
    const inner = A + d * 2.95, outer = d * r.far, run = (p: P, q: P) => (d < 0 ? k.wall(q, p) : k.wall(p, q));
    const south = run([inner, r.s], [outer, r.s]), north = run([outer, r.n], [inner, r.n]), end = d < 0 ? k.wall([outer, r.n], [outer, r.s]) : k.wall([outer, r.s], [outer, r.n]);
    for (const f of [south, north]) {
      // The tall shutter covers the slit through which transits of stars were timed.
      const fromOuter = r.far - 5.15, c = (f === south) === (d < 0) ? fromOuter : f.length - fromOuter;
      leaf(f, c, 0.95, 4.42, 0.78, [1.1, 1.5, 1.5, 0.9], 1, 0.08);
      for (const s of [-1, 1]) f.bar(WHITE, c + s * 0.45 - 0.06, c + s * 0.45 + 0.06, 0.88, 4.42, 0, 0.07);
      f.bar(WHITE, c - 0.54, c + 0.54, 0.82, 0.92, 0, 0.12);
      rubble(f, dice, r.top - 0.3, [[c - 0.51, c + 0.51, 0.82, 9]]);
      const atOuter = (f === south) === (d < 0);
      f.quoins(QUOIN, atOuter ? 0 : f.length, atOuter ? 1 : -1, -0.6, r.top - 0.3, 0.55, 0.32, 0.36, 0, 0.05);
      // Little pitched cap where the slit runs over the roof.
      if (!k.far) { f.relief(WHITE, [[c - 0.55, r.top + 0.28], [c + 0.55, r.top + 0.28], [c, r.top + 0.46]], -0.35, 0.36); for (const s of [-1, 1]) k.poly(LEAD, [f.at(c, r.top + 0.46, 0.36), f.at(c + s * 0.55, r.top + 0.28, 0.36), f.at(c + s * 0.55, r.top + 0.28, -0.35), f.at(c, r.top + 0.46, -0.35)], f.way(s * 0.4, 1, 0)); }
    }
    // End window behind white bars.
    const c = end.length / 2;
    if (k.far) end.sheet(DARK, quad(c - 0.5, 1.2, c + 0.5, 3.6), 0.03, []);
    else {
      end.sash(c, 1.2, 1.05, 2.4, { frame: WHITE, reveal: WHITE, deep: 0.24, panes: [3, 6], casing: { mat: WHITE, wide: 0.09 }, sill: WHITE });
      k.casts = false;
      for (let i = 1; i < 7; i++) end.bar(WHITE, c - 0.525 + i * 0.15 - 0.011, c - 0.525 + i * 0.15 + 0.011, 1.2, 3.6, -0.06, -0.035);
      for (const y of [1.6, 2.4, 3.2]) end.bar(WHITE, c - 0.525, c + 0.525, y, y + 0.03, -0.06, -0.03);
      k.casts = true;
    }
    rubble(end, dice, r.top - 0.3, [[c - 0.63, c + 0.63, 1.02, 3.7]]);
    end.quoins(QUOIN, 0, 1, -0.6, r.top - 0.3, 0.55, 0.32, 0.36, 0, 0.05);
    end.quoins(QUOIN, end.length, -1, -0.6, r.top - 0.3, 0.55, 0.32, 0.36, 0, 0.05);
    const path: P[] = d < 0 ? [[inner, r.n], [outer, r.n], [outer, r.s], [inner, r.s]] : [[inner, r.s], [outer, r.s], [outer, r.n], [inner, r.n]];
    k.sweep(WHITE, path, false, [[0.03, r.top - 0.32], [0.07, r.top - 0.3], [0.09, r.top - 0.18], [0.22, r.top - 0.1], [0.3, r.top], [0.3, r.top + 0.05], [0.1, r.top + 0.07]]);
    lowRail(k, path, r.top + 0.05, 0.33);
    k.poly(LEAD, [[A, r.top + 0.12, r.n], [A, r.top + 0.12, r.s], [outer, r.top + 0.12, r.s], [outer, r.top + 0.12, r.n]], [0, 1, 0]);
    k.block([[inner, r.n], [inner, r.s], [outer, r.s], [outer, r.n]], FOOT, r.top + 0.1);
  }
  lowRail(k, [...ring, ring[0]], DECK + 0.02, 0.34);
}

/** Low white panelled board that edges the flat roofs. */
function lowRail(k: Kit, path: P[], y: number, h: number) {
  if (k.far) return;
  for (let i = 1; i < path.length; i++) {
    const f = k.wall(path[i - 1], path[i]), n = Math.max(1, Math.round(f.length / 1.6));
    f.bar(WHITE, 0, f.length, y, y + h, 0.02, 0.08);
    k.poly(WHITE, [f.at(0, y + h, 0.08), f.at(f.length, y + h, 0.08), f.at(f.length, y + h, -0.02), f.at(0, y + h, -0.02)], [0, 1, 0]);
    k.poly(WHITE, [f.at(0, y, -0.02), f.at(f.length, y, -0.02), f.at(f.length, y + h, -0.02), f.at(0, y + h, -0.02)], f.way(0, 0, -1));
    k.casts = false;
    for (let j = 0; j < n; j++) { const a = (f.length * j) / n + 0.09, b = (f.length * (j + 1)) / n - 0.09; f.strip(SEAM, [[a, y + 0.08], [b, y + 0.08], [b, y + h - 0.07], [a, y + h - 0.07], [a, y + 0.08]], 0.014, 0.08, 0.09, false); }
    for (let j = 0; j <= n; j++) { const s = Math.min(f.length - 0.05, Math.max(0.05, (f.length * j) / n)); f.bar(WHITE, s - 0.05, s + 0.05, y - 0.02, y + h + 0.03, 0.08, 0.11); }
    k.casts = true;
  }
}

/** Boarded storey with narrow windows and one door on to the roof, then the round drum with its balustrade. */
function upper(k: Kit) {
  const ring = hex(HIGH), y0 = DECK, y1 = 8.4;
  ring.forEach((p, i) => {
    const f = k.wall(p, ring[(i + 1) % 6]), c = f.length / 2;
    if (i === 0) {
      leaf(f, c + 0.05, 6.0, 8.0, 0.72, [1.3, 1.5, 0.5], 2, 0.06);
      for (const s of [-1, 1]) f.bar(WHITE, c + 0.05 + s * 0.41 - 0.05, c + 0.05 + s * 0.41 + 0.05, 5.95, 8.05, 0, 0.05);
      f.bar(WHITE, c - 0.41, c + 0.51, 8.0, 8.1, 0, 0.06);
      // Wooden step up to the door.
      if (!k.far) { f.bar(PALE, c - 0.42, c + 0.52, 5.7, 5.78, 0, 0.42); k.poly(PALE, [f.at(c - 0.42, 5.78, 0), f.at(c + 0.52, 5.78, 0), f.at(c + 0.52, 5.78, 0.42), f.at(c - 0.42, 5.78, 0.42)], [0, 1, 0]); for (const s of [c - 0.34, c + 0.44]) f.bar(PALE, s - 0.04, s + 0.04, DECK, 5.7, 0.05, 0.38); }
    } else if (k.far) f.sheet(DARK, quad(c - 0.22, 6.35, c + 0.22, 7.95), 0.03, []);
    else f.sash(c, 6.35, 0.52, 1.6, { frame: WHITE, reveal: WHITE, deep: 0.08, panes: [2, 6], casing: { mat: WHITE, wide: 0.08 }, sill: WHITE });
    f.sheet(BOARDS, quad(0, y0, f.length, y1));
    if (k.far) return;
    k.casts = false;
    const open: Box = i === 0 ? [c - 0.42, c + 0.52, 5.9, 8.12] : [c - 0.32, c + 0.32, 6.15, 8.05];
    for (let y = y0 + 0.27; y < y1 - 0.35; y += 0.27) for (const [a, b] of y > open[2] && y < open[3] ? [[0.1, open[0]], [open[1], f.length - 0.1]] : [[0.1, f.length - 0.1]]) f.sheet(SEAM, quad(a, y, b, y + 0.012), 0.008, []);
    k.casts = true;
    for (const s of [0.05, f.length - 0.05]) f.bar(WHITE, s - 0.05, s + 0.05, y0, y1 - 0.25, 0, 0.03);
  });
  k.sweep(WHITE, ring, true, [[0, y1 - 0.34], [0.04, y1 - 0.33], [0.04, y1 - 0.2], [0.1, y1 - 0.16], [0.12, y1 - 0.1], [0.27, y1 - 0.08], [0.32, y1], [0.32, y1 + 0.06], [0, y1 + 0.1]]);
  if (!k.far) { k.casts = false; ring.forEach((p, i) => { const f = k.wall(p, ring[(i + 1) % 6]); for (let s = 0; s < f.length; s += 0.17) f.sheet(WHITE, quad(s, y1 - 0.17, s + 0.09, y1 - 0.09), 0.18, []); }); k.casts = true; }
  k.poly(LEAD, hex(HIGH + 0.3).map((p): V => [p[0], y1 + 0.08, p[1]]), [0, 1, 0]);
  if (k.far) k.lathe(WHITE, A, B, [[3.5, y1 - 0.15], [3.55, y1 + 0.08]], 6, false);

  const r = 2.24, top = 10.42, n = k.far ? 8 : 36;
  k.lathe(LEAD, A, B, [[r + 0.07, y1 + 0.05], [r + 0.02, y1 + 0.2]], n);
  k.lathe(WHITE, A, B, [[r, y1 + 0.18], [r, top - 0.06], [r + 0.07, top - 0.02], [r + 0.09, top + 0.05], [r - 0.1, top + 0.06]], n);
  k.lathe(LEAD, A, B, [[r - 0.02, top + 0.02], [0, top + 0.05]], n);
  if (k.far) k.lathe(WHITE, A, B, [[r + 0.05, top], [r + 0.05, 10.92]], 8);
  else {
    k.casts = false;
    for (let i = 0; i < 48; i++) { const t = (i * Math.PI) / 24, e = 0.0035, at = (u: number, y: number): V => [A + Math.cos(t + u) * (r + 0.008), y, B + Math.sin(t + u) * (r + 0.008)]; k.poly(SEAM, [at(-e, y1 + 0.22), at(e, y1 + 0.22), at(e, top - 0.06), at(-e, top - 0.06)], [Math.cos(t), 0, Math.sin(t)]); }
    k.casts = true;
    for (const [lo, hi] of [[top + 0.09, top + 0.13], [10.86, 10.92]]) k.lathe(WHITE, A, B, [[r - 0.03, lo], [r + 0.08, lo], [r + 0.08, hi], [r - 0.03, hi], [r - 0.03, lo]], 36);
    for (let i = 0; i < 64; i++) { const t = (i * Math.PI) / 32, post = i % 8 === 0; k.lathe(WHITE, A + Math.cos(t) * (r + 0.025), B + Math.sin(t) * (r + 0.025), post ? [[0.055, top + 0.05], [0.055, 10.95]] : [[0.022, top + 0.13], [0.034, top + 0.24], [0.018, 10.86]], 4, false, t + Math.PI / 4); }
  }
  k.block(ring, y0, y1);
  k.block(Array.from({ length: 10 }, (_, i): P => [A + Math.cos((i * Math.PI) / 5) * r, B + Math.sin((i * Math.PI) / 5) * r]), y1, 10.9);
}

/** Small white porch: twin round columns to a side, deeper in front than at the back. */
function porch(k: Kit, south: boolean) {
  const d = south ? 1 : -1, wall = B + d * LOW, deep = south ? 0.95 : 0.6, front = wall + d * deep, half = 1.32, sill = 0.17, head = 2.62;
  const b0 = Math.min(wall, front), b1 = Math.max(wall, front);
  k.box(PALE, A - half - 0.06, A + half + 0.06, b0 - (south ? 0 : 0.08), b1 + (south ? 0.08 : 0), -0.6, sill, { solid: 'concrete' });
  k.ledge('Observatory step', [A - half, sill, front + d * 0.08], [A + half, sill, front + d * 0.08]);
  const spots: P[] = south ? [[1.16, 0.78], [0.84, 0.78]] : [[1.16, 0.44], [0.84, 0.44]];
  for (const s of [-1, 1]) {
    // The photograph shows a third column on the west side only, close to the door.
    for (const [a, z] of south && s < 0 ? [...spots, [0.53, 0.78] as P] : spots) k.lathe(WHITE, A + s * a, wall + d * z, k.far ? [[0.11, sill], [0.1, head]] : [[0.15, sill], [0.15, sill + 0.05], [0.115, sill + 0.09], [0.115, sill + 0.7], [0.095, head - 0.14], [0.13, head - 0.09], [0.14, head]], k.far ? 4 : 12);
    k.block([[A + s * 0.99 - 0.3, b0 + 0.15], [A + s * 0.99 - 0.3, b1 - 0.02], [A + s * 0.99 + 0.3, b1 - 0.02], [A + s * 0.99 + 0.3, b0 + 0.15]], sill, head);
  }
  k.box(WHITE, A - half + 0.02, A + half - 0.02, b0, b1, head, head + 0.3, { bottom: true });
  const e = half + 0.16, z = front + d * 0.16, y = head + 0.38, ring: P[] = south ? [[A - half + 0.02, wall], [A - half + 0.02, front], [A + half - 0.02, front], [A + half - 0.02, wall]] : [[A + half - 0.02, wall], [A + half - 0.02, front], [A - half + 0.02, front], [A - half + 0.02, wall]];
  k.sweep(WHITE, ring, false, [[0, head + 0.12], [0.03, head + 0.13], [0.03, head + 0.2], [0.14, head + 0.28], [0.17, head + 0.36], [0, head + 0.38]]);
  if (!k.far) { k.casts = false; const f = south ? k.wall([A - half, front], [A + half, front]) : k.wall([A + half, front], [A - half, front]); for (let s = 0.06; s < f.length; s += 0.2) f.sheet(WHITE, quad(s, head + 0.19, s + 0.1, head + 0.28), 0.09, []); k.casts = true; }
  if (south) {
    // Shallow copper roof gone green.
    const t = y + 0.32, i = 0.42;
    k.poly(VERDIGRIS, [[A - e, y, z], [A + e, y, z], [A + e - i, t, wall], [A - e + i, t, wall]], [0, 1, 1]);
    for (const s of [-1, 1]) k.poly(VERDIGRIS, [[A + s * e, y, z], [A + s * (e - i), t, wall], [A + s * e, y, wall]], [s, 1, 0]);
  } else k.poly(LEAD, [[A - e, y, z], [A + e, y, z], [A + e, y + 0.06, wall], [A - e, y + 0.06, wall]], [0, 1, 0]);
}

/** White iron spiral stair from the grass to the roof deck, and the open rails round the deck. */
function spiral(k: Kit) {
  const a = -3.72, b = 3.62, r = 0.78, n = 25, g = k.ground(a, b), top = DECK + 0.06, rise = (top - g) / n, turn = (26.5 * Math.PI) / 180, last = -0.52;
  k.lathe(IRON, a, b, [[0.055, g - 0.2], [0.055, top + 0.98], [0.075, top + 1.0], [0, top + 1.06]], 8);
  k.block(Array.from({ length: 6 }, (_, i): P => [a + 0.08 * Math.cos((i * Math.PI) / 3), b + 0.08 * Math.sin((i * Math.PI) / 3)]), g, top + 1);
  const at = (t: number, q: number, y: number): V => [a + Math.cos(t) * q, y, b + Math.sin(t) * q];
  const thin = (p: V, q: V, w = 0.012) => { for (const [x, z] of [[w, 0], [0, w]] as P[]) for (const s of [-1, 1]) k.poly(IRON, [[p[0] - x, p[1], p[2] - z], [p[0] + x, p[1], p[2] + z], [q[0] + x, q[1], q[2] + z], [q[0] - x, q[1], q[2] - z]], [z * s, 0.0001 * s, -x * s]); };
  let rail: V | null = null;
  for (let i = 0; i < n; i++) {
    const t = last - (n - 1 - i) * turn, y = g + (i + 1) * rise, h = turn * 0.56;
    const tread = [at(t - h, 0.06, y), at(t - h, r, y), at(t, r + 0.02, y), at(t + h, r, y), at(t + h, 0.06, y)];
    k.poly(IRON, tread, [0, 1, 0]);
    k.poly(IRON, tread, [0, -1, 0]);
    k.touchPoly('stairs', [tread[0], tread[1], tread[3], tread[4]], [0, 1, 0]);
    // Turned-down front and outer lips; the backs stay open.
    k.poly(IRON, [tread[0], tread[1], [tread[1][0], y - 0.045, tread[1][2]], [tread[0][0], y - 0.045, tread[0][2]]], [Math.sin(t), 0, -Math.cos(t)]);
    k.poly(IRON, [tread[1], tread[3], [tread[3][0], y - 0.045, tread[3][2]], [tread[1][0], y - 0.045, tread[1][2]]], [Math.cos(t), 0, Math.sin(t)]);
    k.casts = false;
    const foot = at(t, r - 0.01, y), hand = at(t, r - 0.01, y + 0.92);
    thin(foot, hand);
    if (rail) { thin(rail, hand, 0.016); for (const [u, v] of [[[0, 0.016], [0, -0.016]]] as [P, P][]) k.poly(IRON, [[rail[0], rail[1] + u[1], rail[2]], [hand[0], hand[1] + u[1], hand[2]], [hand[0], hand[1] + v[1], hand[2]], [rail[0], rail[1] + v[1], rail[2]]], [Math.cos(t), 0, Math.sin(t)]); }
    rail = hand;
    k.casts = true;
  }
  // Rails run from the stair head along two sides of the deck and turn in to the wall.
  const ring = hex(LOW - 0.02), on = (p: P, q: P, t: number): V => [p[0] + (q[0] - p[0]) * t, DECK + 1.2, p[1] + (q[1] - p[1]) * t], sw = ring[0], se = ring[1];
  const w = ring[5], line: V[] = [on(sw, w, 0.3), on(sw, w, 0), on(sw, se, 0.5), on(sw, se, 1)], inward: V = [A + 2.0, DECK + 1.2, B + 2.2];
  for (const [p, q] of [[line[0], line[1]], [line[1], line[2]], [line[2], line[3]], [line[3], inward]] as [V, V][]) {
    const f = k.wall([p[0], p[2]], [q[0], q[2]]);
    for (const y of [DECK + 1.16, DECK + 0.76]) f.bar(WHITE, 0, f.length, y, y + 0.06, -0.025, 0.025);
    k.lathe(WHITE, p[0], p[2], [[0.06, DECK], [0.06, DECK + 1.25], [0, DECK + 1.27]], 4, false, Math.PI / 4);
    const m = f.plan(f.length / 2, 0);
    if (f.length > 1.9) k.lathe(WHITE, m[0], m[1], [[0.05, DECK], [0.05, DECK + 1.22]], 4, false, Math.PI / 4);
  }
}

/** Clipped yews, the sundial and the path to the door. Bush positions and heights are from the lidar. */
function garden(k: Kit) {
  const yews: [number, number, number, number][] = [[3.5, 4.35, 1.15, 1.3], [5.0, 4.45, 1.3, 1.45], [6.6, 4.3, 1.25, 1.4], [8.4, 3.2, 1.35, 1.45], [9.1, 0.9, 1.25, 1.4], [8.7, -1.5, 1.25, 1.35], [7.0, -3.5, 1.2, 1.25], [1.95, -5.15, 1.3, 1.9], [-1.95, -5.1, 1.3, 1.9], [-8.6, -1.0, 1.25, 1.4], [-8.3, -3.0, 1.2, 1.35]];
  for (const [a, b, r, h] of yews) {
    const g = k.ground(a, b);
    k.mound(YEW, a, b, g - 0.05, r, h, 0.08);
    k.block(Array.from({ length: 6 }, (_, i): P => [a + r * 0.75 * Math.cos((i * Math.PI) / 3), b + r * 0.75 * Math.sin((i * Math.PI) / 3)]), g - 0.2, g + h * 0.8);
  }
  const a = 5.7, b = 6.15, g = k.ground(a, b);
  k.box(STONE, a - 0.3, a + 0.3, b - 0.3, b + 0.3, g - 0.2, g + 0.1, { solid: 'concrete' });
  k.lathe(STONE, a, b, [[0.21, g + 0.1], [0.17, g + 0.2], [0.155, g + 0.6], [0.17, g + 0.85], [0.24, g + 0.92]], 8, false, Math.PI / 8);
  k.box(STONE, a - 0.36, a + 0.36, b - 0.36, b + 0.36, g + 0.92, g + 1.01, { bottom: true, solid: 'concrete' });
  k.block([[a - 0.2, b - 0.2], [a - 0.2, b + 0.2], [a + 0.2, b + 0.2], [a + 0.2, b - 0.2]], g, g + 0.95);
  k.lathe(DARK, a, b, [[0.13, g + 1.01], [0.13, g + 1.03], [0, g + 1.035]], 12);
  k.poly(DARK, [[a - 0.1, g + 1.03, b], [a + 0.1, g + 1.03, b], [a + 0.1, g + 1.13, b]], [0, 0, 1]);
  k.poly(DARK, [[a - 0.1, g + 1.03, b], [a + 0.1, g + 1.03, b], [a + 0.1, g + 1.13, b]], [0, 0, -1]);
  // Path, laid a finger's width over the lawn.
  k.casts = false;
  const n = 9, y = (p: P) => k.ground(...p) + 0.025, edge = (i: number, s: number): P => { const t = i / n; return [A + s * (1.5 + 0.9 * t * t), B + LOW + 0.9 + t * 5.6]; };
  for (let i = 0; i < n; i++) { const p = [edge(i, -1), edge(i, 0), edge(i, 1)], q = [edge(i + 1, -1), edge(i + 1, 0), edge(i + 1, 1)]; for (const j of [0, 1]) for (const t of [[p[j], q[j], q[j + 1]], [p[j], q[j + 1], p[j + 1]]]) k.poly(PATH, t.map((v): V => [v[0], y(v), v[1]]), [0, 1, 0]); }
  k.casts = true;
}

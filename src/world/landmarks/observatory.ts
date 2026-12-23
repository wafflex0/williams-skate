import { arched, Elevation, Kit, mat, quad, type P, type SashOptions, type V } from './masonry';
import type { Landmark } from './types';

const STONE = mat('stoneWall', '#c3bcab'), TRIM = mat('trim', '#d8d2c3'), WHITE = mat('trim', '#efece4'), LEAD = mat('flatRoof', '#8c8d8a'), DRUM = mat('clapboard', '#dfddd4');
const SHUTTER = mat('trim', '#4f5a52'), DOOR = mat('trim', '#3f5247'), IRON = mat('trim', '#24272a');

const FOOT = -1.2;
/** Middle block, side rooms, eight-sided storey and turning drum: all measured by lidar. */
const MIDDLE = { w: -2.7, e: 2.5, n: -3.72, s: 4.08, top: 5.35 }, SIDE = { far: 7.35, n: -2.2, s: 2.7, top: 4.9 };

/** Hopkins Observatory, 1838. No photograph was at hand: masses are measured, the small details are plausible for its date. */
export const observatory: Landmark = {
  osmId: '214110500', name: 'Hopkins Observatory',
  build(ctx) {
    const k = new Kit(ctx, 142.3, 134.7, 15.4);
    base(k);
    upper(k);
    return k.finish();
  },
};

const plain: SashOptions = { frame: WHITE, reveal: STONE, deep: 0.26, panes: [3, 4], sill: TRIM, lintel: { mat: TRIM, high: 0.3, splay: 0, proud: 0.03 } };
const cap = (y: number, out = 0.26): P[] => [[0, y - 0.42], [0.06, y - 0.4], [0.06, y - 0.2], [out * 0.7, y - 0.12], [out, y - 0.06], [out, y + 0.05], [0, y + 0.1]];

function base(k: Kit) {
  const m = MIDDLE, r = SIDE;
  const south = k.wall([m.w, m.s], [m.e, m.s]), north = k.wall([m.e, m.n], [m.w, m.n]), c = south.length / 2;
  // South door between flat pilasters under a slab hood.
  if (k.far) south.sheet(DOOR, quad(c - 0.55, 0.2, c + 0.55, 2.6), 0.03, []);
  else {
    const hole = quad(c - 0.55, 0.22, c + 0.55, 2.62);
    south.holes.push(hole);
    south.band(TRIM, hole, 0, -0.3);
    south.sheet(DOOR, hole, -0.3, []);
    for (const s of [-0.26, 0.26]) for (const [a, b] of [[0.4, 1.15], [1.3, 2.4]]) south.relief(DOOR, quad(c + s - 0.18, a, c + s + 0.18, b), -0.3, -0.26);
    for (const s of [-0.88, 0.88]) south.bar(TRIM, c + s - 0.2, c + s + 0.2, 0.1, 2.75, 0, 0.16);
    south.bar(TRIM, c - 1.2, c + 1.2, 2.75, 3.1, 0, 0.2);
    south.mould(TRIM, c - 1.25, c + 1.25, [[0.2, 3.08], [0.6, 3.14], [0.8, 3.18], [0.8, 3.3], [0, 3.34]]);
    south.relief(TRIM, quad(c - 0.75, 3.75, c + 0.75, 4.5), 0, 0.05);
  }
  for (const s of [c - 1.55, c + 1.55]) if (k.far) south.sheet(IRON, quad(s - 0.25, 1.2, s + 0.25, 2.6), 0.03, []); else south.sash(s, 1.2, 0.45, 1.45, { ...plain, panes: [1, 4] });
  north.sash(c, 1.0, 1.05, 1.8, plain);
  const parts: Elevation[] = [south, north];
  for (const d of [-1, 1]) {
    const inner = d < 0 ? m.w : m.e, outer = d * r.far, run = (p: P, q: P) => (d < 0 ? k.wall(q, p) : k.wall(p, q));
    const s = run([inner, r.s], [outer, r.s]), n = run([outer, r.n], [inner, r.n]), e = d < 0 ? k.wall([outer, r.n], [outer, r.s]) : k.wall([outer, r.s], [outer, r.n]);
    // Tall shuttered slits face north and south for the instruments that watched the meridian.
    for (const f of [s, n]) {
      const x = f.length / 2;
      if (k.far) f.sheet(SHUTTER, quad(x - 0.3, 1, x + 0.3, 4.4), 0.03, []);
      else {
        const hole = quad(x - 0.32, 0.9, x + 0.32, 4.35);
        f.holes.push(hole);
        f.band(TRIM, hole, 0, -0.2);
        f.sheet(SHUTTER, hole, -0.2, []);
        k.casts = false;
        for (let y = 1.05; y < 4.25; y += 0.2) k.poly(SHUTTER, [f.at(x - 0.27, y, -0.12), f.at(x + 0.27, y, -0.12), f.at(x + 0.27, y + 0.16, -0.19), f.at(x - 0.27, y + 0.16, -0.19)], f.way(0, 0.5, 1));
        k.casts = true;
        f.sill(TRIM, x, 0.9, 0.64);
        f.bar(TRIM, x - 0.55, x + 0.55, 4.35, 4.5, 0, 0.04);
      }
    }
    e.sash(e.length / 2, 1.1, 1.05, 1.85, plain);
    parts.push(s, n, e);
    const path: P[] = d < 0 ? [[inner, r.n], [outer, r.n], [outer, r.s], [inner, r.s]] : [[inner, r.s], [outer, r.s], [outer, r.n], [inner, r.n]];
    k.sweep(TRIM, path, false, cap(r.top));
    k.poly(LEAD, [[inner, r.top, r.n], [inner, r.top, r.s], [outer, r.top, r.s], [outer, r.top, r.n]], [0, 1, 0]);
    // Hatch over the slit.
    k.box(LEAD, (inner + outer) / 2 - 0.36, (inner + outer) / 2 + 0.36, r.n + 0.1, r.s - 0.1, r.top, r.top + 0.09);
    k.block([[inner, r.n], [inner, r.s], [outer, r.s], [outer, r.n]], FOOT, r.top);
  }
  for (const x of [m.w, m.e]) for (const [a, b] of [[r.s, m.s], [m.n, r.n]]) parts.push(x < 0 ? k.wall([x, a], [x, b]) : k.wall([x, b], [x, a]));
  parts.forEach((f, i) => f.sheet(STONE, quad(0, FOOT, f.length, i > 1 && i < 8 ? SIDE.top : m.top)));
  const ring: P[] = [[m.w, m.s], [m.e, m.s], [m.e, m.n], [m.w, m.n]], sides: P[] = [[-r.far, r.s], [m.w, r.s], [m.w, m.s], [m.e, m.s], [m.e, r.s], [r.far, r.s], [r.far, r.n], [m.e, r.n], [m.e, m.n], [m.w, m.n], [m.w, r.n], [-r.far, r.n]];
  k.sweep(TRIM, ring, true, cap(m.top, 0.32));
  k.sweep(TRIM, sides, true, [[0.1, FOOT], [0.1, 0.42], [0, 0.52]]);
  k.poly(LEAD, ring.map((p): V => [p[0], m.top + 0.05, p[1]]), [0, 1, 0]);
  k.block(ring, FOOT, m.top);
  const a = (m.w + m.e) / 2;
  k.box(TRIM, a - 1.2, a + 1.2, m.s, m.s + 1.0, -0.4, 0.22, { solid: 'concrete' });
  k.ledge('Observatory step', [a - 1.2, 0.22, m.s + 1.0], [a + 1.2, 0.22, m.s + 1.0]);
}

function upper(k: Kit) {
  const a = 0.05, b = 0.32, ap = 2.92, y0 = 5.3, y1 = 8.42, o = Math.PI / 8, R = ap / Math.cos(o);
  const ring = Array.from({ length: 8 }, (_, i): P => { const t = o + Math.PI / 2 - (i * Math.PI) / 4; return [a + Math.cos(t) * R, b + Math.sin(t) * R]; });
  ring.forEach((p, i) => {
    const f = k.wall(p, ring[(i + 1) % 8]), c = f.length / 2;
    if (i % 2) f.sash(c, 6.0, 0.72, 1.35, plain);
    else if (!k.far) f.relief(TRIM, arched(c, 0.9, 6.0, 6.9, 0.45, 'round', 5), 0, 0.03);
    f.sheet(STONE, quad(0, y0, f.length, y1));
  });
  k.sweep(TRIM, ring, true, cap(y1, 0.42));
  k.poly(LEAD, ring.map((p): V => [p[0], y1 + 0.03, p[1]]), [0, 1, 0]);
  // Turning drum of boards with a raised rim, a shuttered opening and a ring of rollers under it.
  const r = 2.12, top = 10.45;
  k.lathe(IRON, a, b, [[r + 0.05, y1], [r + 0.05, y1 + 0.12]], 24);
  k.lathe(DRUM, a, b, [[r, y1 + 0.12], [r, top + 0.05]], k.far ? 8 : 28);
  k.lathe(WHITE, a, b, k.far ? [[r + 0.1, top], [r + 0.1, 10.8], [r - 0.12, 10.8], [r - 0.12, top]] : [[r, 10.3], [r + 0.12, 10.36], [r + 0.14, 10.82], [r - 0.08, 10.84], [r - 0.08, top]], k.far ? 8 : 28);
  k.lathe(LEAD, a, b, [[r - 0.05, top], [0, top + 0.02]], k.far ? 8 : 28);
  if (!k.far) {
    for (let i = 0; i < 16; i++) { const t = (i * Math.PI) / 8, d: P = [Math.cos(t), Math.sin(t)], u: P = [-d[1] * 0.045, d[0] * 0.045]; const f = k.wall([a + d[0] * (r - 0.01) + u[0], b + d[1] * (r - 0.01) + u[1]], [a + d[0] * (r - 0.01) - u[0], b + d[1] * (r - 0.01) - u[1]]); f.bar(WHITE, 0, f.length, y1 + 0.12, 10.3, 0, 0.05); }
    const f = k.side(a, b, r - 0.02, 0.45, 0);
    f.bar(SHUTTER, 0.05, 0.85, y1 + 0.2, 10.25, 0, 0.14);
    k.box(SHUTTER, a - 0.4, a + 0.4, b + 0.1, b + r - 0.14, top, top + 0.42);
  }
  k.block(ring, y0, y1);
  k.block(Array.from({ length: 10 }, (_, i): P => [a + Math.cos((i * Math.PI) / 5) * r, b + Math.sin((i * Math.PI) / 5) * r]), y1, 10.8);
}

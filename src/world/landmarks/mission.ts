import { Frame, Model, openEdges, painted, windows, wound, type Opening, type P2, type Paint, type V3 } from './kit';
import type { Landmark, LandmarkContext } from './types';

const CAST: Paint = ['boardConcrete', '#b5ad9d'], DEEP: Paint = ['boardConcrete', '#9d9a8e'], SMOOTH: Paint = ['boardConcrete', '#c0b9aa'], WHITE: Paint = ['trim', '#c9ccca'], DARK: Paint = ['trim', '#4a4d4e'];
const ROOF: Paint = ['flatRoof', '#a39d90'], CLEAR: Paint = ['tintGlass', '#566260'], PAVE: Paint = ['concrete', '#bdb8ab'], WOOD: Paint = ['timber', '#8b7358'];

export const mission: Landmark = {
  osmId: '214110776', name: 'Mission Park',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, P1, , , P4] = data.parts, low = data.base - 0.8, q = P0.p, roof = P0.h[0][2], top = roof + 0.55;
  const g = (f: Frame, s: number, d = 0.7) => ground.heightAt(...f.flat(s, d));

  // ---- the long folded house: four floors of cast concrete, windows set deep between angled fins
  const house = q.slice(9, 57), all = [house];
  m.cap(ROOF, wound(house), roof, true); m.mass(house, low, roof);
  const base = [-3.55, -6.3, -9.05, -11.8, -14.55], rows = base.map((y): [number, number] => [y + 0.95, y + 2.4]), step = 3.35;
  openEdges(house, all, (f) => {
    const slim = f.len < 4.2;
    // Short returns at the folds hold the stairs: one tall dark window each.
    const foot = Math.max(g(f, 0.2), g(f, f.len - 0.2)) + 1;
    const o: Opening[] = slim ? (f.len > 1.4 ? [{ s0: f.len / 2 - Math.min(0.9, f.len / 2 - 0.3), s1: f.len / 2 + Math.min(0.9, f.len / 2 - 0.3), y0: foot, y1: roof - 0.6, cols: 1, bars: rows.map((r) => r[0] - 0.4).filter((y) => y > foot + 0.4), deep: 0.35 }] : [])
      : windows(f, rows, step, 2.15, { floor: (s) => g(f, s) + 0.3, cols: 2, deep: 0.42 });
    m.wall(f, CAST, 0, f.len, low, top, fine ? o : [], { frame: slim ? DARK : WHITE, glass: CLEAR, bar: 0.05 });
    if (!fine) painted(m, f, o, CLEAR);
    m.block(f, SMOOTH, -0.03, f.len + 0.03, top, top + 0.1, -0.35, 0.05, { skip: fine ? 'lr' : 'ulrb' });
    if (!fine) return;
    m.face(CAST, [f.at(f.len, roof - 0.02, -0.3), f.at(0, roof - 0.02, -0.3), f.at(0, top, -0.3), f.at(f.len, top, -0.3)]);
    if (slim) return;
    // Wedge-shaped fins from the second floor to the parapet.
    const n = Math.floor((f.len - 0.6 - 2.15) / step) + 1, start = f.len / 2 - ((n - 1) / 2) * step - step / 2;
    for (let i = 0; i <= n; i++) {
      const s = start + i * step, a = s - 0.52, b = s + 0.52, y0 = -9.0, y1 = roof - 0.35, d = 0.5;
      if (a < 0 || b > f.len) continue;
      if (y0 < g(f, s) + 1.6) continue;
      const faces: V3[][] = [[f.at(a, y0, 0), f.at(b, y0, d), f.at(b, y1, d), f.at(a, y1, 0)], [f.at(b, y0, d), f.at(b, y0, 0), f.at(b, y1, 0), f.at(b, y1, d)], [f.at(a, y1, 0), f.at(b, y1, d), f.at(b, y1, 0)], [f.at(a, y0, 0), f.at(b, y0, 0), f.at(b, y0, d)]];
      for (const p of faces) { m.face(SMOOTH, p); m.shade(p); }
    }
    for (const r of base.slice(0, 4)) if (r > g(f, f.len / 2) + 1) m.block(f, DEEP, 0, f.len, r - 0.02, r + 0.02, 0, 0.012, { skip: 'blrtu' });
  });
  if (fine) for (const [x, z, w, y, l] of data.spikes) if (l < 3) m.block(new Frame(x, z, 0.97, 0.24), ['metalPanel', '#a7a9a6'], -w, w, y - l - 0.1, y, -w, w, { cast: true, skip: 'u' });

  // ---- dining hall: a fan of glass under a deep concrete beam, its roof falling gently towards the house
  const F = Frame.wall(P1.p[0], q[1]), L = F.len, plane = (x: number, z: number) => -6.05 + 0.085 * F.local([x, z])[1];
  const fan: P2[] = [P1.p[0], q[1], q[0], P4.p[3], P4.p[2], q[55], q[56], q[8]];
  m.cap(ROOF, wound(fan), plane, true);
  m.cap(DEEP, wound(fan), (x, z) => plane(x, z) - 0.6, false);
  const beam = 2.65, back = -2.3, sill = -13.35;
  m.block(F, DEEP, 0, L, -5.95 - beam, -5.95, back, 0, { cast: true });
  m.mass([F.flat(1.2, back), F.flat(L - 2, back), q[0], P4.p[3], P4.p[2], q[55], q[56], q[8]], low, (x, z) => plane(x, z) - 0.1);
  // Heavy piers close both ends.
  for (const [a, b] of [[0.2, 2.2], [L - 3, L - 0.2]]) {
    m.block(F, DEEP, a, b, low, -5.95, back - 0.6, 0.02, { skip: 'u', cast: true, hit: 'concrete' });
  }
  // Entrance side: a glass screen with doors, set between plain concrete panels.
  const d0 = 17.1, d1 = 20.3, deck = -11.68, up = -5.95 - beam;
  m.block(F, SMOOTH, 3.6, 13.4, -12.4, -9.45, back - 0.1, back + 1.3, { cast: true });
  m.glazing(F, 2.2, 13.6, -9.45, up, back, { cols: fine ? 8 : 1, frame: WHITE, glass: CLEAR, out: 0.1 });
  m.wall(F, DEEP, 2.2, 23.4, low, deck, [], { d: back });
  m.wall(F, DEEP, 2.2, 13.6, deck, -9.45, [], { d: back });
  m.glazing(F, 13.6, 23.4, deck, up, back, { cols: fine ? 7 : 1, bars: fine ? [-9.3] : [], frame: WHITE, glass: CLEAR, out: 0.12 });
  if (fine) m.doors(F, (d0 + d1) / 2, deck, back + 0.12, 2, WHITE, 1, 2.3);
  // Dining room: tall panes above a sloping concrete apron.
  const e0 = 23.4, e1 = L - 3, groundLine = (s: number) => ground.heightAt(...F.flat(s, 0.1));
  m.glazing(F, e0, e1, sill, up, back, { cols: fine ? 19 : 2, frame: WHITE, glass: CLEAR, bar: 0.07, out: 0.16 });
  const n = fine ? 10 : 2;
  for (let i = 0; i < n; i++) {
    const a = e0 + ((e1 - e0) * i) / n, b = e0 + ((e1 - e0) * (i + 1)) / n, ya = Math.min(groundLine(a) + 0.3, sill - 0.1), yb = Math.min(groundLine(b) + 0.3, sill - 0.1), out = -0.25;
    const p: V3[] = [F.at(a, ya, out), F.at(b, yb, out), F.at(b, sill, back + 0.05), F.at(a, sill, back + 0.05)], w: V3[] = [F.at(a, low, out), F.at(b, low, out), F.at(b, yb, out), F.at(a, ya, out)];
    for (const r of [p, w]) { m.face(DEEP, r); m.shade(r); m.hit('concrete', r); }
    m.ledge(F.at(a, ya, out), F.at(b, yb, out), 'Dining hall apron');
  }
  // Glass towards the sunken courts on the other sides.
  for (const [a, b] of [[q[8], P1.p[0]], [q[1], q[0]], [q[0], P4.p[3]]] as [P2, P2][]) {
    const f = Frame.wall(a, b), y0 = Math.max(g(f, 0.5), g(f, f.len - 0.5)) + 0.5, y1 = Math.min(plane(...a), plane(...b)) - 1.35;
    m.wall(f, DEEP, 0, f.len, low, y0);
    m.glazing(f, 0, f.len, y0, y1, -0.12, { cols: fine ? Math.max(1, Math.round(f.len / 1.6)) : 1, bars: fine ? [y0 + 2.6] : [], frame: WHITE, glass: CLEAR, out: 0.16, ends: true });
    m.wall(f, DEEP, 0, f.len, y1, (s) => plane(...f.flat(s, 0)) + 0.1);
    m.face(DEEP, [f.at(0, y1, -0.12), f.at(f.len, y1, -0.12), f.at(f.len, y1, 0), f.at(0, y1, 0)]);
  }
  const rear = Frame.wall(q[8], q[56]);
  m.wall(rear.turn(2).move(-rear.len, 0), DEEP, 0, rear.len, low, -8);

  // ---- footbridge to the doors, between thick concrete walls with tops made for grinding
  const reach = 9.4, land = Math.max(ground.heightAt(...F.flat(18.7, reach)), deck - 0.4) + 0.02;
  m.block(F, PAVE, d0 - 1, d1 + 1, deck - 0.45, deck, back, 0.4, { cast: true, hit: 'concrete' });
  m.ramp(F, PAVE, d0, d1, deck, land, 0.4, reach);
  for (const [a, b] of [[d0 - 0.42, d0], [d1, d1 + 0.42]]) {
    const f = F.move((a + b) / 2, 0.2), h = deck + 0.78;
    m.block(f, CAST, -0.21, 0.21, low, h, 0, 5.2, { skip: 'u', cast: true, hit: 'concrete' });
    for (const s of [-0.21, 0.21]) m.ledge(f.at(s, h, 0), f.at(s, h, 5.2), 'Bridge wall');
  }
  // Long bench beside the paved circle.
  const bench = F.move(25.5, 7.2), y = Math.max(g(bench, 0, 0), g(bench, 4.2, 0)) + 0.45;
  m.curbWall(bench, WOOD, 0, 4.2, y - 0.1, y, 0, 0.5, 'Bench', 'fb', 'wood');
  m.block(bench, CAST, 0.3, 3.9, low, y - 0.1, 0.08, 0.42, { skip: 'u', cast: true, hit: 'concrete' });
}

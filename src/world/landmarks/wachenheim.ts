import { edgeIndex, Frame, Model, openEdges, painted, wound, type Opening, type P2, type Paint } from './kit';
import type { Landmark, LandmarkContext } from './types';

const BRICK: Paint = ['brickWall', '#8a5a4c'], BASE: Paint = ['cutStone', '#a5a39c'], CAP: Paint = ['metalPanel', '#8d8c88'], FRAME: Paint = ['trim', '#3e4143'], PANEL: Paint = ['metalPanel', '#8a8580'], SLATE: Paint = ['cutStone', '#4d5154'];
const ROOF: Paint = ['flatRoof', '#b5aa98'], CLEAR: Paint = ['tintGlass', '#4c5c60'], DARK: Paint = ['metalPanel', '#4a4d4f'], PAVE: Paint = ['cutStone', '#77787a'], WOOD: Paint = ['timber', '#9a5c38'], FIN: Paint = ['timber', '#a5764a'];
/** Floors, taken from the photographs and the wall height. */
const ROW3: [number, number] = [7.2, 9.8], ROW2: [number, number] = [3.1, 5.7], ROW1: [number, number] = [-0.75, 1.4], ROW0: [number, number] = [-3.7, -1.6];

export const wachenheim: Landmark = {
  osmId: '843322229', name: 'Wachenheim Science Center',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

/** Window from a to b on a floor. Wide ones have a metal panel between the panes. */
const win = (a: number, b: number, [y0, y1]: [number, number]): Opening => ({ s0: a, s1: b, y0, y1, cols: b - a > 3 ? 3 : b - a > 1.6 ? 2 : 1, bars: [y0 + 0.65], deep: 0.28 });

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, P1, P2] = data.parts, low = data.base - 0.6, roof = P0.h[0][2], top = roof + 0.6, q = P0.p;
  // The lidar shows a lower terrace along the west court, inside the mapped line.
  const court = Frame.wall(q[28], q[27]), t0 = court.flat(0, -2.9), t1 = court.flat(court.len, -2.9), terrace = 3.7;
  const main: P2[] = [q[0], q[1], q[2], q[3], q[9], q[10], q[11], q[12], q[13], q[14], q[15], q[21], q[22], q[23], q[24], q[25], q[26], t1, t0];
  const g = (f: Frame, s: number, d = 0.8) => ground.heightAt(...f.flat(s, d));
  m.cap(ROOF, wound(main), roof, true); m.mass(main, low, roof);
  m.prism(BRICK, ROOF, [q[28], q[27], t1, t0], low, terrace, { cast: true, hit: 'brick', skip: 'u' });
  if (fine) m.parapet(BRICK, CAP, [q[28], q[27], t1, t0], terrace, 0.5, 0.25);

  // ---- windows read from the photographs, wall by wall
  const known = new Map<number, Opening[]>(), at = (a: number, b: number) => edgeIndex(main, q[a], q[b]);
  known.set(at(10, 11), [win(2.6, 5.9, ROW3), win(7.6, 10.6, ROW3), win(1.4, 2.5, ROW2), win(3.6, 6.9, ROW2), win(9.8, 11.4, ROW2), { s0: 0.45, s1: 7.7, y0: -0.75, y1: 1.4, cols: 5, deep: 0.35 }, win(13.1, 15.7, ROW1), win(16.7, 18, ROW1), win(19.2, 20, ROW1),
    { s0: 14, s1: 20.5, y0: 3.4, y1: 10.2, cols: 6, bars: [6.75], deep: 0.4 }]);
  known.set(at(9, 10), [{ s0: 2.4, s1: 8.1, y0: 3.4, y1: 10.2, cols: 5, bars: [6.75], deep: 0.4 }, win(1.6, 4.7, ROW1)]);
  known.set(at(2, 3), [win(0.4, 3.2, ROW3), win(5.3, 9, ROW3), win(11, 12.3, ROW3), win(14.3, 16.5, ROW3), win(0.4, 1.5, ROW2), win(4.5, 10.1, ROW2), win(15.9, 17.2, ROW2), win(1.6, 3.4, ROW1), win(4.4, 6.6, ROW1), win(12.7, 15.3, ROW1)]);
  known.set(at(11, 12), [win(0.5, 1.7, ROW3), win(6.2, 7.3, ROW3), win(0.5, 1.7, ROW2), win(6.2, 7.3, ROW2)]);
  known.set(at(12, 13), [win(0.3, 2.3, ROW3), win(6.1, 7.2, ROW3), win(0.3, 1.4, ROW2), win(3.9, 6.1, ROW2), win(4.6, 6.7, ROW1), win(9.2, 10.2, ROW3), win(11.3, 14.6, ROW3), win(9.9, 11.8, ROW2), win(13, 14, ROW2), win(14.8, 15.8, ROW2),
    { s0: 8.7, s1: 16.2, y0: -0.62, y1: 1.75, empty: true, deep: 3 }]);
  // Elsewhere the same loose rhythm: wide and narrow windows that shift from floor to floor.
  const loose = (f: Frame): Opening[] => {
    const out: Opening[] = [], mix = [2.6, 1.1, 3.4, 1.8, 1.1, 2.6];
    [ROW3, ROW2, ROW1, ROW0].forEach((r, k) => {
      let s = 1.2 + ((k * 1.7) % 2.6), i = k * 2 + Math.round(f.len);
      while (s + mix[i % 6] < f.len - 0.9) { if (r[0] > Math.max(g(f, s), g(f, s + mix[i % 6])) + 0.35) out.push(win(s, s + mix[i % 6], r)); s += mix[i % 6] + 1.7 + ((i * 7) % 5) * 0.35; i++; }
    });
    return out;
  };
  openEdges(main, [main], (f, i) => {
    const o = known.get(i) ?? (f.len > 3.5 ? loose(f) : []);
    m.wall(f, BRICK, 0, f.len, low, top, fine ? o : [], { frame: FRAME, glass: CLEAR, bar: 0.07 });
    if (!fine) painted(m, f, o, CLEAR);
    m.block(f, CAP, -0.03, f.len + 0.03, top, top + 0.12, -0.35, 0.05, { skip: 'lr' });
    if (!fine) return;
    m.face(BRICK, [f.at(f.len, roof - 0.02, -0.3), f.at(0, roof - 0.02, -0.3), f.at(0, top, -0.3), f.at(f.len, top, -0.3)]);
    const foot = Math.max(g(f, 0.2), g(f, f.len - 0.2)) + 0.25;
    if (i !== at(12, 13)) m.block(f, BASE, 0, f.len, low, foot, -0.05, 0.05, { skip: 'bu' }); else m.block(f, BASE, 0, 8.7, low, -0.35, -0.05, 0.05, { skip: 'bu' });
    for (const w of o) {
      if (!w.empty && w.y1 - w.y0 < 4 && w.s1 - w.s0 > 2.5 && w.s1 - w.s0 < 5) { const c = w.s0 + (w.s1 - w.s0) * 0.48; m.block(f, PANEL, c, c + 0.5, w.y0, w.y1, -0.26, -0.12, { skip: 'btu' }); }
    }
  });

  // ---- entrance, set back under the building at the inner corner
  const E = Frame.edge(main, at(12, 13)), floor = -0.6;
  m.block(E, null, 8.7, 16.2, low, floor, -3, 0, { hit: 'concrete' });
  if (fine) {
    m.glazing(E, 8.7, 16.2, floor, 1.75, -2.98, { cols: 6, bars: [0.05], frame: FRAME, glass: CLEAR, out: 0.1 });
    m.doors(E, 12, floor, -2.84, 2, FRAME, 1, 2.25);
    m.tube(BASE, E.at(10.3, floor, -0.5), E.at(10.3, 1.75, -0.5), 0.16, 12, { cast: true, hit: 'concrete' });
  }
  const plaza = Math.max(g(E, 9, 1.5), g(E, 15, 1.5), floor - 0.05);
  m.block(E, PAVE, 8.2, 16.4, low, Math.min(floor, plaza), 0, 2.6, { skip: 'ub', hit: 'concrete' });
  // A slab of dark stone leads round the corner into the entrance.
  m.block(E, SLATE, 15.9, 16.35, low, 1.7, -0.5, 1.9, { skip: 'u', cast: true, hit: 'concrete' });

  // ---- bay on the north side, seen in the lidar just beyond the mapped wall
  const N = Frame.edge(main, at(1, 2)), n0 = 5.4, n1 = 18.8, ny = 11.3, nd = 1.25;
  m.mass([N.flat(n0, 0), N.flat(n1, 0), N.flat(n1, nd), N.flat(n0, nd)], low, ny);
  m.glazing(N, n0, n1, 3, ny - 0.3, nd, { cols: fine ? 10 : 2, bars: fine ? [3.75, 6.2, 7, 7.8] : [6.6], frame: FRAME, glass: CLEAR, out: 0.12, ends: true, solid: fine ? [[6.2, 7, DARK]] : [] });
  for (const [f, a] of [[N.turn(1), n1], [N.turn(-1), -n0]] as [Frame, number][]) m.wall(f, DARK, a > 0 ? -nd : 0, a > 0 ? 0 : nd, 3, ny, [], { d: a });
  m.block(N, DARK, n0 - 0.05, n1 + 0.05, ny - 0.3, ny, -0.1, nd + 0.12, { cast: true });
  m.block(N, DARK, n0, n1, 2.75, 3, 0, nd + 0.05, {});
  m.wall(N, BASE, n0 + 0.4, n1 - 0.4, low, 2.75, [], { d: nd - 0.6 });

  // ---- roof: plant enclosure, long skylight box, small units
  const PL = wound(P1.p), y1 = P1.h[0][2];
  m.cap(ROOF, PL, y1 - 0.02, true);
  PL.forEach((_, i) => {
    const f = Frame.edge(PL, i);
    m.wall(f, PANEL, 0, f.len, roof - 0.1, y1);
    m.block(f, CAP, -0.03, f.len + 0.03, y1, y1 + 0.1, -0.25, 0.05, { skip: fine ? 'lr' : 'ulrb' });
    if (fine) for (let s = 0.5; s < f.len; s += 0.6) m.block(f, PANEL, s, s + 0.07, roof, y1, 0, 0.07, { skip: 'btu' });
  });
  m.prism(null, null, P1.p, roof - 0.3, y1, { cast: true });
  const sky = P2.h[0][2];
  m.prism(PANEL, ROOF, P2.p, roof - 0.1, sky, { cast: true, skip: 'u' });
  wound(P2.p).forEach((_, i) => { const f = Frame.edge(P2.p, i); if (f.len > 6) m.glazing(f, 0.3, f.len - 0.3, roof + 0.7, sky - 0.35, 0.02, { cols: fine ? 12 : 1, frame: FRAME, glass: CLEAR, ends: true }); m.block(f, CAP, -0.1, f.len + 0.1, sky, sky + 0.1, -0.4, 0.12, { skip: 'u' }); });
  if (fine) {
    const f = Frame.edge(PL, edgeIndex(P1.p, P1.p[2], P1.p[3])).turn(2).move(-17.5, 0);
    for (const s of [2.4, 9]) { m.block(f, CAP, s, s + 4.6, y1 - 0.02, y1 + 1.4, 7.4, 11, { skip: 'u', cast: true }); }
    m.block(N, ['metalPanel', '#b5b8b6'], 5.5, 13.5, roof, roof + 1.9, -6.4, -3.6, { skip: 'u', cast: true });
  }

  // ---- glazed bridge to Thompson Biology, two floors up over the walk
  const br = Frame.wall([-244.6, 121.6], [-226.9, 126.4]), by0 = 3.3, by1 = 11.35, wide = 3.1;
  m.block(br, DARK, 0, br.len, by0, by0 + 0.35, -wide, 0, { cast: true });
  m.block(br, CAP, 0, br.len, by1 - 0.4, by1, -wide - 0.1, 0.1, { cast: true });
  m.mass([br.flat(0, 0), br.flat(br.len, 0), br.flat(br.len, -wide), br.flat(0, -wide)], by0, by1);
  for (const f of [br, br.turn(2).move(-br.len, wide)]) {
    m.glazing(f, 0, br.len, by0 + 0.35, by1 - 0.4, 0, { cols: fine ? 13 : 1, bars: fine ? [7.1, 7.5] : [7.3], frame: FRAME, glass: ['tintGlass', '#6f6a55'], out: 0.1, ends: true });
    if (fine) for (let s = 0.7; s < br.len; s += 0.68) m.block(f, FIN, s, s + 0.06, by0 + 0.4, by1 - 0.45, 0.1, 0.3, { skip: 'btu' });
  }

  // ---- timber-edged planters by the entrance walk, bench height
  const F = Frame.edge(main, at(10, 11));
  for (const [s, d, l] of [[1.6, 7.4, 4.4], [-4.6, 5.6, 3.4]]) {
    const f = F.move(s, d), y = Math.max(ground.heightAt(...f.flat(0, 0)), ground.heightAt(...f.flat(l, 0)), ground.heightAt(...f.flat(l, 1.8))) + 0.42;
    m.block(f, SLATE, 0.12, l - 0.12, low, y - 0.12, 0.12, 1.68, { skip: 'u', cast: true, hit: 'concrete' });
    m.curbWall(f, WOOD, 0, l, y - 0.12, y, 0, 1.8, 'Timber planter', 'fb', 'wood');
    if (fine) m.block(f, SLATE, 0.6, l - 0.6, y, y + 0.02, 0.5, 1.3, { skip: 'u' });
  }
}

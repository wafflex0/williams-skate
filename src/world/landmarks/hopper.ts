import { edgeIndex, Frame, lineWall, Model, openEdges, outside, painted, roofOf, windows, wound, type Opening, type P2, type Paint } from './kit';
import { shutter } from './sawyer';
import type { Landmark, LandmarkContext } from './types';

const STONE: Paint = ['cutStone', '#cdc8bb'], BOARD: Paint = ['clapboard', '#b0968a'], METAL: Paint = ['metalPanel', '#9da1a3'], FRAME: Paint = ['trim', '#565b5e'], DARK: Paint = ['metalPanel', '#4d5254'];
const ROOF: Paint = ['flatRoof', '#aeaaa3'], CLEAR: Paint = ['tintGlass', '#55666f'], SPANDREL: Paint = ['metalPanel', '#66717a'], SOLAR: Paint = ['tintGlass', '#161c2c'], PAVE: Paint = ['cutStone', '#b8b4aa'], WOOD: Paint = ['timber', '#8d7257'];

export const hopper: Landmark = {
  osmId: '843322230', name: 'Hopper Science Center',
  build(ctx) { const m = new Model(ctx.far); shape(m, ctx, !ctx.far); return m.result(); },
};

function shape(m: Model, { data, ground }: LandmarkContext, fine: boolean) {
  const [P0, P1, P2] = data.parts, low = data.base - 0.6, all = data.parts.map((p) => p.p);
  const h0 = P0.h[0][2], h1 = P1.h[0][2], h2 = roofOf(P2), n = P2.p, rim = 0.85;
  const g = (f: Frame, s: number, d = 0.8) => ground.heightAt(...f.flat(s, d));
  m.cap(ROOF, wound(P0.p), h0, true); m.cap(ROOF, wound(n), h2, true); m.cap(ROOF, wound(P1.p), h1, true);
  m.mass(P0.p, low, h0); m.mass(n, low, h2); m.mass(P1.p, low, h1);
  const coping = (f: Frame, y: number) => {
    m.block(f, METAL, -0.04, f.len + 0.04, y, y + 0.12, -0.35, 0.05, { skip: fine ? 'lr' : 'ulrb' });
    if (fine) m.face(METAL, [f.at(f.len, y - rim - 0.05, -0.3), f.at(0, y - rim - 0.05, -0.3), f.at(0, y, -0.3), f.at(f.len, y, -0.3)]);
  };

  // ---- laboratory block: pale stone with a grid of square windows on the south, glass towards the west
  const floors = [-7.9, -3.75, 0.95, 5.65], top0 = h0 + rim;
  const south = Frame.edge(P0.p, edgeIndex(P0.p, P0.p[14], P0.p[15]));
  const glassy = [[17, 18], [15, 16]].map(([a, b]) => edgeIndex(P0.p, P0.p[a], P0.p[b]));
  openEdges(P0.p, all, (f, i) => {
    if (Math.abs(f.ox - south.ox) + Math.abs(f.oz - south.oz) < 0.01) {
      const o = windows(f, floors.map((y): [number, number] => [y + 1.35, y + 3.1]), 3.35, 1.55, { floor: (s) => g(f, s), cols: 2, deep: 0.3 });
      m.wall(f, STONE, 0, f.len, low, top0, fine ? o : [], { frame: FRAME });
      if (!fine) painted(m, f, o);
    } else if (glassy.includes(i)) {
      const y0 = Math.max(g(f, 0.2), g(f, f.len - 0.2)) + 0.3;
      m.wall(f, STONE, 0, f.len, low, y0);
      m.glazing(f, 0, f.len, y0, top0 - 0.1, 0, { module: fine ? 1.4 : 10, bars: fine ? floors.slice(1).map((y) => y + 0.95) : [], frame: FRAME, glass: CLEAR, out: 0.12, ends: true, solid: floors.slice(1).map((y): [number, number, Paint] => [y - 0.8, y, SPANDREL]) });
    } else {
      const west = f.uz > 0.8 && f.len > 9;
      const gate: Opening[] = west ? [{ s0: 1.2, s1: 4.6, y0: g(f, 3) + 0.04, y1: g(f, 3) + 3.6, empty: true, deep: 0.35 }] : [];
      const o = f.len > 3 ? windows(f, floors.map((y): [number, number] => [y + 1, y + 3.4]), 3.4, 1.9, { floor: (s) => g(f, s), clear: gate, cols: 2, bar: 0.8 }) : [];
      m.wall(f, BOARD, 0, f.len, low, top0, fine ? [...o, ...gate] : [], { frame: FRAME });
      if (!fine) painted(m, f, o);
      for (const q of gate) shutter(m, f, q, fine);
    }
    coping(f, top0);
  });
  // Plant storey: ribbed metal with louvres, set back from the long sides.
  wound(P1.p).forEach((_, i) => {
    const f = Frame.edge(P1.p, i);
    // Between the two wings this storey stands on walls of its own.
    if (outside(all, f)) {
      const o = f.len > 5 ? windows(f, floors.map((y): [number, number] => [y + 1, y + 3.4]), 3.4, 1.9, { floor: (s) => g(f, s), cols: 2, bar: 0.8 }) : [];
      m.wall(f, BOARD, 0, f.len, low, h0, fine ? o : [], { frame: FRAME });
      if (!fine) painted(m, f, o);
    }
    m.wall(f, METAL, 0, f.len, h0 - 0.4, h1 + 0.25);
    m.block(f, DARK, -0.03, f.len + 0.03, h1 + 0.25, h1 + 0.35, -0.3, 0.05, { skip: fine ? 'lr' : 'ulrb' });
    if (!fine || f.len < 4) return;
    for (let s = 0.6; s < f.len - 0.2; s += 1.2) m.block(f, METAL, s, s + 0.06, h0 + 0.2, h1 + 0.25, 0, 0.06, { skip: 'btu' });
    for (let k = 0; k < Math.floor(f.len / 9); k++) for (let y = 0; y < 7; y++) m.block(f, DARK, 2.5 + k * 9, 6.5 + k * 9, h0 + 2 + y * 0.42, h0 + 2.12 + y * 0.42, 0.02, 0.18, { skip: 'blr' });
  });
  // Tall exhaust pipes stand on the plant roof in pairs.
  for (const [x, z, w, y, l] of data.spikes) if (l > 2 && l < 5) for (const d of [-0.75, 0.75])
    m.tube(METAL, [x + d * 0.3, y - l - 0.1, z - d], [x + d * 0.3, y, z - d], Math.min(0.55, w * 0.25), fine ? 14 : 6, { cast: true });

  // ---- glass front of the north wing, facing the science lawn
  const step = [-3.75, 0.95, 5.65], topG = h2(-200, 220) + 0.55, foot = -3.72, bayLow = 4.55, boxLow = -1.3;
  const glass = (a: P2, b: P2, y0: number): Frame => {
    const f = Frame.wall(a, b);
    if (y0 <= foot) m.wall(f, DARK, 0, f.len, low, y0);
    // Wide and narrow panes take turns, as in the photographs.
    const unit = f.len < 1.5 || !fine ? 1 : Math.max(1, Math.round(f.len / 3.1)), wide = (f.len / unit) * 0.66, bars = fine ? step.flatMap((y) => [y + 0.95, y + 3.55]).filter((y) => y > y0 + 0.3) : [];
    for (let k = 0; k < unit; k++) {
      const s = (k * f.len) / unit, e = ((k + 1) * f.len) / unit;
      for (const [p, q] of unit > 1 || (fine && f.len > 1.5) ? [[s, s + wide], [s + wide, e]] : [[s, e]]) m.glazing(f, p, q, y0, topG, 0, { cols: 1, bars, frame: FRAME, glass: CLEAR, bar: 0.055, out: 0.1, ends: true, solid: [[Math.max(y0, 9.2), topG, SPANDREL]] });
    }
    m.block(f, DARK, -0.03, f.len + 0.03, topG, topG + 0.14, -0.35, 0.08, { skip: fine ? '' : 'ulrb' });
    return f;
  };
  const left = glass(n[8], n[7], foot);
  glass(n[4], n[3], foot);
  // A large bay hangs from the upper floors, a smaller one nearly reaches the ground.
  for (const [a, b, y] of [[n[10], n[9], bayLow], [n[9], n[8], bayLow], [n[11], n[10], bayLow], [n[6], n[5], boxLow], [n[7], n[6], boxLow], [n[5], n[4], boxLow]] as [P2, P2, number][]) glass(a, b, y);
  m.cap(DARK, wound([n[10], n[9], n[8], n[11]]), bayLow, false);
  m.cap(DARK, wound([n[6], n[5], n[4], n[7]]), boxLow, false);
  for (const [a, b, d, y] of [[n[10], n[9], -0.88, bayLow], [n[6], n[5], -0.62, boxLow]] as [P2, P2, number, number][]) {
    const f = Frame.wall(a, b).move(0, d);
    m.wall(f, DARK, 0, f.len, low, foot);
    m.glazing(f, 0, f.len, foot, y, 0, { module: fine ? 1.55 : 20, bars: fine ? [-2.8, -0.2, 0.95, 1.9].filter((v) => v < y - 0.3) : [], frame: FRAME, glass: CLEAR, bar: 0.055, out: 0.1, ends: true });
  }
  // Doorway in a deep dark frame.
  if (fine) {
    m.block(left, DARK, 0.2, 3.7, foot + 2.75, foot + 3.65, 0.05, 0.75, { cast: true });
    for (const s of [0.2, 3.58]) m.block(left, DARK, s, s + 0.12, foot - 0.2, foot + 2.75, 0.05, 0.75, { cast: true });
    m.doors(left, 1.45, foot, 0.12, 2, FRAME, 0.95, 2.35);
  }
  m.block(left, PAVE, -0.6, 5, low, foot - 0.02, 0, 2.6, { skip: 'ub', hit: 'concrete' });

  // ---- the boarded sides of the north wing
  const gable = Frame.edge(n, edgeIndex(n, n[2], n[3]));
  for (const f of [gable, Frame.edge(n, edgeIndex(n, n[1], n[2]))]) {
    const y = h2(...f.flat(1, 0)) + rim, o = windows(f, step.map((v): [number, number] => [v + 1, v + 3.4]), 3.5, 2, { floor: (s) => g(f, s), cols: 2, bar: 0.8 });
    m.wall(f, BOARD, 0, f.len, low, y, fine ? o : [], { frame: FRAME });
    if (!fine) painted(m, f, o);
    coping(f, y);
  }
  // A blade of boarding closes the glass at the north end.
  const blade = Frame.wall(n[4], n[3]);
  m.block(blade, BOARD, blade.len - 0.55, blade.len, low, topG + 0.7, -3, 0.4, { skip: 'u', cast: true, hit: 'wood' });

  // ---- solar panels on the lower roofs
  if (fine) {
    const array = (f: Frame, s0: number, d0: number, cols: number, rows: number, y: number, hole: (i: number, k: number) => boolean) => {
      for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) if (!hole(i, k)) {
        const s = s0 + i * 1.72, d = d0 - k * 1.05;
        m.face(SOLAR, [f.at(s, y + 0.18, d), f.at(s + 1.66, y + 0.18, d), f.at(s + 1.66, y + 0.36, d - 0.98), f.at(s, y + 0.36, d - 0.98)]);
      }
    };
    array(south, 6, -2.4, 21, 5, h0, (i, k) => (i % 6 === 2 && k > 0 && k < 3) || (k === 4 && i % 7 === 5));
    array(gable.turn(2).move(-gable.len, 0), 3.5, 18, 6, 14, h2(-203, 212), (i, k) => i === 3 && (k === 2 || k === 9));
  }

  // ---- round the building: walls of the sunken delivery court, a timber-topped seat wall, bollards
  lineWall(m, STONE, [[-239.2, 203], [-241, 211.4], [-229, 214.6], [-230.2, 224.2]], low, -2.55, 0.35);
  const seat = left.move(4, 10.5, 4.4), y = Math.max(g(seat, 0.2, 0), g(seat, 4.2, 0)) + 0.44;
  m.block(seat, STONE, 0, seat.len, low, y - 0.08, 0.05, 0.75, { skip: 'u', cast: true, hit: 'concrete' });
  m.curbWall(seat, WOOD, -0.03, seat.len + 0.03, y - 0.08, y, 0, 0.8, 'Seat wall', 'fb', 'wood');
  if (fine) for (let i = 0; i < 6; i++) {
    const p = left.flat(-5 + i * 3.2, 5.2), b = ground.heightAt(...p);
    m.tube(['trim', '#a9adaf'], [p[0], b - 0.2, p[1]], [p[0], b + 0.95, p[1]], 0.09, 10, { cast: true, hit: 'concrete' });
    m.cap(['trim', '#a9adaf'], Array.from({ length: 8 }, (_, k): P2 => [p[0] + Math.cos((k * Math.PI) / 4) * 0.09, p[1] + Math.sin((k * Math.PI) / 4) * 0.09]), b + 0.95, true);
  }
}

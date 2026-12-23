import { Frame, Model, windows, painted, type Opening, type P2, type Paint, type V3 } from './kit';

/** Shared pieces of Schapiro and Hollander Halls, which were built together: brick walls under a ribbon of windows and a wide metal roof. */
export const BRICK: Paint = ['brickWall', '#8c4636'], STONE: Paint = ['cutStone', '#cfc4ac'], PANEL: Paint = ['metalPanel', '#a9b0b0'], SILL: Paint = ['cutStone', '#d8d2c4'];
export const WHITE: Paint = ['trim', '#dcdedb'], STEEL: Paint = ['trim', '#59605f'], SEAM: Paint = ['metalRoof', '#4a4a4b'], ZINC: Paint = ['metalRoof', '#66676a'], SOFFIT: Paint = ['metalPanel', '#cfcabc'], EDGE: Paint = ['metalPanel', '#5b5a57'];
export const CLEAR: Paint = ['tintGlass', '#5a6d68'], DIM: Paint = ['glass', '#2f3d42'], ROOF: Paint = ['flatRoof', '#b9b7af'];

export interface Facade {
  low: number;
  /** Top of the brick, where the ribbon windows start. */
  brick: number;
  /** Underside of the roof along the wall. */
  under(s: number): number;
  ground(s: number): number;
  rows: [number, number][];
  step: number; wide: number; shades?: boolean; from?: number; to?: number; clear?: Opening[]; stone?: number;
  ribbon?: boolean;
}
export function facade(m: Model, f: Frame, fine: boolean, o: Facade) {
  const a = o.from ?? 0, b = o.to ?? f.len, clear = o.clear ?? [];
  const list = windows(f, o.rows, o.step, o.wide, { from: a, to: b, floor: o.ground, clear, cols: 2, bar: 0.55, deep: 0.2 });
  m.wall(f, BRICK, a, b, o.low, o.brick, fine ? [...list, ...clear] : clear, { frame: WHITE });
  if (o.stone !== undefined) m.block(f, STONE, a, b, o.low, o.stone, -0.1, 0.06, { skip: 'bu' });
  if (!fine) painted(m, f, list, ['glass', '#4a5a60']);
  for (const w of fine ? list : []) {
    m.block(f, SILL, w.s0 - 0.08, w.s1 + 0.08, w.y0 - 0.16, w.y0 + 0.01, -0.05, 0.07, { skip: 'bu' });
    if (o.shades) shade(m, f, w.s0 - 0.25, w.s1 + 0.25, w.y1 + 0.12);
  }
  m.block(f, SILL, a, b, o.brick, o.brick + 0.14, -0.12, 0.07, { skip: 'bu' });
  if (o.ribbon === false) return;
  // Ribbon windows between metal panels, right up to the roof.
  const y0 = o.brick + 0.14, y1 = Math.min(o.under(a), o.under(b)) - 0.02, unit = 5.4, n = Math.max(1, Math.round((b - a) / unit));
  m.wall(f, PANEL, a, b, y0, (s) => o.under(s), [], { d: -0.12 });
  for (let i = 0; i < n; i++) {
    const s0 = a + ((b - a) * i) / n + 0.35, s1 = a + ((b - a) * (i + 1)) / n - 0.35;
    if (s1 - s0 > 1) m.glazing(f, s0, s1, y0, y1 - 0.12, -0.1, { cols: fine ? Math.round((s1 - s0) / 1.2) : 1, frame: STEEL, glass: CLEAR, out: 0.08, ends: true });
  }
}
/** Slatted sunshade over a window. */
export function shade(m: Model, f: Frame, s0: number, s1: number, y: number, out = 0.75) {
  for (let d = 0.08; d < out; d += 0.165) m.block(f, WHITE, s0, s1, y, y + 0.05, d, d + 0.09, { skip: 'lrb' });
  for (const s of [s0 + 0.12, s1 - 0.17]) m.block(f, WHITE, s, s + 0.05, y - 0.07, y, 0, out + 0.05, { skip: 'bt' });
  m.block(f, null, s0, s1, y, y + 0.05, 0.05, out, { cast: true });
}
/** Glass behind a screen of thin horizontal blades. */
export function louvred(m: Model, f: Frame, s0: number, s1: number, y0: number, y1: number, d: number, fine: boolean, every = 0.42) {
  m.glazing(f, s0, s1, y0, y1, d, { module: fine ? 1.3 : 20, rows: fine ? 3 : 1, frame: STEEL, glass: CLEAR, out: 0.08, ends: true });
  if (fine) for (let y = y0 + 0.3; y < y1 - 0.05; y += every) m.block(f, STEEL, s0 - 0.03, s1 + 0.03, y, y + 0.06, d + 0.12, d + 0.36, { skip: 'b', cast: true });
}
/** Brick piers standing in front of a wall of narrow windows, joined to it by a white steel pergola. */
export function colonnade(m: Model, f: Frame, fine: boolean, o: { from: number; pitch: number; count: number; low: number; foot: number; top: number; wall: number; reach: number; width: number }) {
  const w = o.width / 2, slot: Opening[] = [];
  for (let i = 0; i < o.count - 1; i++) slot.push({ s0: o.from + i * o.pitch + w + 0.25, s1: o.from + (i + 1) * o.pitch - w - 0.25, y0: o.foot + 0.15, y1: o.top - 0.35, cols: 1, bars: [o.foot + 1.2, o.foot + 2.6, o.foot + 4.1, o.foot + 5.6], deep: 0.4 });
  m.wall(f, BRICK, 0, f.len, o.low, o.wall, fine ? slot : [], { frame: STEEL });
  if (!fine) painted(m, f, slot, ['glass', '#42544f']);
  for (let i = 0; i < o.count; i++) {
    const c = o.from + i * o.pitch;
    m.block(f, BRICK, c - w, c + w, o.low, o.top, 0, 0.55, { skip: 'bu', cast: true });
    m.block(f, BRICK, c - w, c + w, o.low, o.top, o.reach - 1.1, o.reach, { skip: 'u', cast: true, hit: 'brick' });
    m.block(f, null, c - w, c + w, o.low, o.top, 0, 0.55, { hit: 'brick' });
    if (fine) for (const [a, b] of [[0, 0.6], [o.reach - 1.15, o.reach + 0.05]]) {
      m.block(f, STONE, c - w - 0.05, c + w + 0.05, o.low, o.foot + 0.5, a, b, { skip: 'u' });
      m.block(f, STONE, c - w - 0.05, c + w + 0.05, o.top, o.top + 0.16, a, b, { skip: '' });
    }
    m.block(f, WHITE, c - 0.09, c + 0.09, o.top + 0.16, o.top + 0.6, 0, o.reach + 0.55, { cast: true });
  }
  const s0 = o.from - 1.1, s1 = o.from + (o.count - 1) * o.pitch + 1.1;
  if (fine) for (let d = 0.35; d < o.reach + 0.6; d += 0.42) m.block(f, WHITE, s0, s1, o.top + 0.6, o.top + 0.72, d, d + 0.12, { cast: true });
  else m.block(f, WHITE, s0, s1, o.top + 0.6, o.top + 0.72, 0.3, o.reach + 0.5);
}
/** End wall under a gable: metal cladding with a tall window beside the middle. */
export function gable(m: Model, f: Frame, fine: boolean, y0: number, under: (s: number) => number, ridge: number) {
  const w: Opening = { s0: ridge - 0.4, s1: ridge + 1.2, y0: y0 + 0.3, y1: under(ridge) - 1, cols: 1, bars: [y0 + 2], deep: 0.12 };
  m.wall(f, PANEL, 0, f.len, y0, under, fine ? [w] : [], { cuts: [ridge], frame: STEEL });
  if (!fine) painted(m, f, [w]);
  else for (let y = y0 + 0.9; y < under(ridge) - 0.4; y += 0.9) {
    // Lapped joints in the cladding, as far as the slope allows.
    let a = 0, b = f.len;
    while (a < ridge && under(a) < y + 0.05) a += 0.1;
    while (b > ridge && under(b) < y + 0.05) b -= 0.1;
    for (const [s, e] of [[a, w.s0], [w.s1, b]]) if (e - s > 0.3 && y < w.y1) m.block(f, STEEL, s, e, y, y + 0.02, 0, 0.02, { skip: 'blru' }); else if (e - s > 0.3 && s === a) { m.block(f, STEEL, a, b, y, y + 0.02, 0, 0.02, { skip: 'blru' }); break; }
  }
}
/** Glazed lantern standing on a ridge. */
export function lantern(m: Model, a: P2, b: P2, width: number, y0: (x: number, z: number) => number, y1: number, fine: boolean) {
  const f = Frame.wall(a, b), t = width / 2, low = Math.min(y0(...f.flat(0, 0)), y0(...f.flat(f.len, 0))) - 1.2;
  for (const [g, len] of [[f.move(0, t), f.len], [f.turn(2).move(-f.len, t), f.len], [f.move(f.len, t).turn(1), width], [f.move(0, -t).turn(-1), width]] as [Frame, number][]) {
    const base = Math.max(y0(...g.flat(0, 0)), y0(...g.flat(len, 0))) + 0.15;
    m.wall(g, PANEL, 0, len, low, base);
    m.glazing(g, 0, len, base, y1 - 0.15, -0.02, { cols: fine ? Math.max(1, Math.round(len / 1.5)) : 1, frame: WHITE, glass: ['tintGlass', '#7f9a99'], out: 0.06, ends: true });
  }
  m.block(f, WHITE, -0.12, f.len + 0.12, y1 - 0.15, y1, -t - 0.12, t + 0.12, { skip: 't', cast: true });
  m.face(ROOF, [f.at(-0.12, y1, t + 0.12), f.at(f.len + 0.12, y1, t + 0.12), f.at(f.len + 0.12, y1, -t - 0.12), f.at(-0.12, y1, -t - 0.12)] as V3[]);
}

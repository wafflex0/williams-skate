import { Box3, Vector3 } from 'three';
import type { Level } from './level';
import type { Surface } from './tuning';

/**
 * The test park as plain data. Physics and graphics are both built from this,
 * so what you see is exactly what you hit. Travel "down" the park is -Z.
 */
export interface Solid {
  /** Side profile as [z, y] points, counter-clockwise or clockwise, extruded along x. */
  profile: [number, number][];
  x0: number;
  x1: number;
  surface: Surface;
  tint?: number;
}
export interface Rail {
  name: string;
  kind: 'rail' | 'ledge';
  a: Vector3;
  b: Vector3;
  /** True when the level's own scenery already shows it. */
  unseen?: boolean;
  /** True when nothing shows it is really there. */
  guess?: boolean;
}
export interface Gap {
  name: string;
  points: number;
  from: Box3;
  to: Box3;
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const zone = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  new Box3(v(x0, y0, z0), v(x1, y1, z1));
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, surface: Surface, tint?: number): Solid => ({
  profile: [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], x0, x1, surface, tint,
});

/** Quarter pipe whose curve starts at zBase and rises in direction dir. */
function quarter(x0: number, x1: number, zBase: number, y: number, dir: 1 | -1, radius: number, height: number, deck: number): Solid {
  const end = Math.acos(1 - height / radius);
  const pts: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const t = (end * i) / 16;
    pts.push([zBase + dir * radius * Math.sin(t), y + radius * (1 - Math.cos(t))]);
  }
  const back = pts[pts.length - 1][0] + dir * deck;
  pts.push([back, y + height], [back, y - 0.2], [zBase, y - 0.2]);
  return { profile: pts, x0, x1, surface: 'wood' };
}

export const DECK = 0.9;
const STEPS = 5;
const TREAD = 0.36;
const RISE = DECK / STEPS;
const DECK_EDGE = 10;
const STAIR_END = DECK_EDGE - STEPS * TREAD;

const stairs: Solid[] = [];
for (let i = 1; i < STEPS; i++) {
  const top = DECK - i * RISE;
  stairs.push(box(-4, 4, 0, top, DECK_EDGE - i * TREAD, DECK_EDGE - (i - 1) * TREAD, 'stairs'));
}

export const solids: Solid[] = [
  box(-30, 22, -1, 0, -40, 40, 'asphalt'),
  box(22, 34, -1, 0, -40, 40, 'grass'),
  box(-14, 14, 0, DECK, DECK_EDGE, 34, 'brick'),
  ...stairs,
  // Banks beside the stairs, to ride back up
  { profile: [[4.6, 0], [DECK_EDGE, 0], [DECK_EDGE, DECK]], x0: -13, x1: -7, surface: 'concrete' },
  { profile: [[4.6, 0], [DECK_EDGE, 0], [DECK_EDGE, DECK]], x0: 7, x1: 13, surface: 'concrete' },
  // Kicker gap
  { profile: [[-6, 0], [-8.6, 0], [-8.6, 0.78]], x0: -1.6, x1: 1.6, surface: 'wood' },
  { profile: [[-10.2, 0], [-13.8, 0], [-10.2, 0.78]], x0: -1.6, x1: 1.6, surface: 'wood' },
  // Ledges
  box(6, 7, 0, 0.42, -10, -3, 'concrete', 0xb9b4a8),
  box(-9, -5.5, 0, 0.3, -20, -14, 'concrete', 0xb9b4a8),
  // Quarter pipes at each end
  quarter(-10, 10, -26, 0, -1, 3, 1.5, 3),
  quarter(-8, 8, 28.2, DECK, 1, 3, 1.5, 3.1),
  // Outer walls
  box(-30.4, -30, 0, 1.1, -40, 40, 'brick'),
  box(34, 34.4, 0, 1.1, -40, 40, 'brick'),
  box(-30.4, 34.4, 0, 1.1, -40.4, -40, 'brick'),
  box(-30.4, 34.4, 0, 1.1, 40, 40.4, 'brick'),
];

const RAIL_H = 0.62;
export const rails: Rail[] = [
  { name: 'Handrail', kind: 'rail', a: v(2, DECK + RAIL_H, DECK_EDGE + 0.4), b: v(2, RAIL_H - 0.1, STAIR_END - 0.4) },
  { name: 'Flat rail', kind: 'rail', a: v(-6, 0.38, -2), b: v(-6, 0.38, -9) },
  { name: 'Ledge', kind: 'ledge', a: v(6, 0.42, -3), b: v(6, 0.42, -10) },
  { name: 'Ledge', kind: 'ledge', a: v(7, 0.42, -3), b: v(7, 0.42, -10) },
  { name: 'Manual pad', kind: 'ledge', a: v(-9, 0.3, -14), b: v(-9, 0.3, -20) },
  { name: 'Manual pad', kind: 'ledge', a: v(-5.5, 0.3, -14), b: v(-5.5, 0.3, -20) },
];

export const gaps: Gap[] = [
  { name: 'Five Stair', points: 400, from: zone(-4, 4, 0.7, 1.2, DECK_EDGE - 0.3, 16), to: zone(-5, 5, -0.2, 0.15, -8, STAIR_END) },
  { name: 'Kicker Gap', points: 300, from: zone(-2, 2, 0.4, 1.1, -9, -7), to: zone(-2, 2, -0.2, 0.9, -24, -10.1) },
];

export const spawn = { pos: v(0, DECK, 25), yaw: 0 };

export const park: Level = {
  id: 'park', title: 'Test park', hint: 'Ollie the stairs, grind a rail, link tricks before the combo banks.',
  spawn, solids, rails, gaps,
  contains: (p) => p.y > -5,
};

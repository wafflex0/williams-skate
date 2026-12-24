import { crownRadius, reachBelow, type TreeKind, type TreeSpec } from '../art/trees';
import { inside } from '../world/buildings';
import type { CampusData, TileData } from '../world/data';
import type { CampusGround } from '../world/ground';

/** No leaf, needle or branch hangs lower than this over a path, street, square, car park or flight of steps... */
export const HEADROOM = 3.2;
/** ...nor this close beside one. */
export const BESIDE = 0.4;
const CELL = 0.5, SLACK = 0.36; // an edge can be this much nearer than the middle of its half-metre cell

export interface Cleared { lifted: number; narrowed: number; moved: number; removed: number; total: number }
export interface Hard {
  /** Middle of a half-metre cell: something one skates on? */
  at(x: number, z: number): boolean;
  heightAt(x: number, z: number): number;
}

/** Everything one skates on, looked up on the map's half-metre grid, with the steps and porches of the landmark models. */
export function hardGround(campus: CampusData, tiles: TileData[], ground: CampusGround, steps: (x: number, z: number) => boolean): Hard {
  const T = campus.tile, n = T / CELL, soft = new Set(['grass', 'water', 'mulch'].map((k) => campus.kinds.indexOf(k))), by = new Map(tiles.map((t) => [t.tx * 1024 + t.tz, t.fine]));
  let last = NaN, f: Uint8Array | undefined; // neighbours are asked for one after the other
  return {
    at(x, z) {
      const tx = Math.floor(x / T), tz = Math.floor(z / T), key = tx * 1024 + tz;
      if (key !== last) { last = key; f = by.get(key); }
      if (!f) return false;
      const k = f[Math.floor((z - tz * T) / CELL) * n + Math.floor((x - tx * T) / CELL)];
      return !soft.has(k) || steps(x, z);
    },
    heightAt: (x, z) => ground.heightAt(x, z),
  };
}

interface Near { x: number; z: number; y: number }
function cells(hard: Hard, x: number, z: number, r: number): Near[] {
  const out: Near[] = [];
  for (let j = Math.floor((z - r) / CELL); j * CELL <= z + r; j++) for (let i = Math.floor((x - r) / CELL); i * CELL <= x + r; i++) {
    const px = (i + 0.5) * CELL, pz = (j + 0.5) * CELL;
    if ((px - x) ** 2 + (pz - z) ** 2 < r * r && hard.at(px, pz)) out.push({ x: px, z: pz, y: hard.heightAt(px, pz) });
  }
  return out;
}

/** Does this tree, standing at x, z, leave every one of the hard cells free? */
function clear(t: TreeSpec, near: Near[]): boolean {
  const trunk = (0.35 * t.height) / 12 + 0.25;
  for (const c of near) {
    const d = Math.hypot(c.x - t.x, c.z - t.z) - SLACK;
    if (d < trunk + 0.1 || d < reachBelow(t.kind ?? 'maple', t.height, HEADROOM + c.y - t.y, t.width) + BESIDE) return false;
  }
  return true;
}

/** The same tree with its low branches off: 1 up to about a third of its height, 2 up to half. Its crown gets no wider. */
function lifted(kind: TreeKind, height: number, lift: number): { kind: TreeKind; width: number } {
  const to = lift === 0 ? kind : kind === 'conifer' ? 'pine' : lift === 1 ? 'street' : 'raised';
  return { kind: to, width: Math.min(1, crownRadius(kind, height) / crownRadius(to, height)) };
}
/** Light cures first: a narrower crown, low branches taken off, both, and for young trees some height as well. */
const cures: [lift: number, width: number, grow: number][] = [
  [0, 1, 1], [1, 1, 1], [0, 0.82, 1], [2, 1, 1], [2, 0.82, 1], [2, 0.9, 1.2], [2, 0.7, 1], [2, 0.75, 1.35],
];
const moves: [number, number][] = [[0, 0]];
for (const r of [0.5, 1, 1.5, 2]) for (let a = 0; a < 16; a++) moves.push([Math.cos((a * Math.PI) / 8) * r, Math.sin((a * Math.PI) / 8) * r]);

/**
 * Gives every tree that hangs into the way the lightest cure that frees it, and returns null for those nothing helps.
 * Big conifers that would stand over more than a third of their ground in paving go too.
 */
export function clearWays(trees: TreeSpec[], hard: Hard, campus: CampusData): { trees: (TreeSpec | null)[]; count: Cleared } {
  const count: Cleared = { lifted: 0, narrowed: 0, moved: 0, removed: 0, total: 0 };
  const walls = campus.buildings.map((b) => ({ b, r: Math.sqrt(b.area) * 1.6 + 4 }));
  const out = trees.map((t): TreeSpec | null => {
    const kind = t.kind ?? 'maple', wide = crownRadius(kind, t.height);
    const reach = Math.max(reachBelow(kind, t.height, 99), 1) + BESIDE + SLACK + 0.1;
    let near = cells(hard, t.x, t.z, reach);
    if (!near.length) return t;
    if (kind === 'conifer' && t.height > 9) {
      const under = near.reduce((n, c) => n + (Math.hypot(c.x - t.x, c.z - t.z) < wide ? 1 : 0), 0) * CELL * CELL;
      if (under > (Math.PI * wide * wide) / 3) { count.total++; count.removed++; return null; }
    }
    if (clear(t, near)) return t;
    count.total++;
    near = cells(hard, t.x, t.z, reach + 2.2);
    const houses = walls.filter(({ b, r }) => Math.hypot(b.x - t.x, b.z - t.z) < r);
    for (const [dx, dz] of moves) {
      const x = t.x + dx, z = t.z + dz;
      if (dx || dz) {
        if (houses.some(({ b }) => b.parts.some((p) => inside(p.p, x + Math.sign(dx) * 0.8, z + Math.sign(dz) * 0.8)))) continue;
      }
      for (const [lift, width, grow] of cures) {
        if (grow > 1 && t.height > 9) continue;
        const as = lifted(kind, t.height, lift);
        if (as.width * width < (lift === 1 ? 0.62 : 0.5)) continue; // leaves would look stretched
        const q = { ...t, x, z, y: dx || dz ? hard.heightAt(x, z) : t.y, kind: as.kind, width: width * as.width, height: t.height * grow };
        if (!clear(q, near)) continue;
        if (dx || dz) count.moved++; else if (lift) count.lifted++; else count.narrowed++;
        return q;
      }
    }
    count.removed++;
    return null;
  });
  return { trees: out, count };
}

/** Bushes keep off the paving too: smaller where that is enough, otherwise gone. */
export function clearShrubs(shrubs: TreeSpec[], hard: Hard): TreeSpec[] {
  return shrubs.flatMap((s) => {
    const near = cells(hard, s.x, s.z, reachBelow(s.kind!, s.height, HEADROOM) + BESIDE + SLACK);
    if (!near.length) return [s];
    const room = Math.min(...near.map((c) => Math.hypot(c.x - s.x, c.z - s.z))) - SLACK - BESIDE, full = reachBelow(s.kind!, s.height, HEADROOM);
    if (s.kind === 'hedge') return room > 0.2 ? [{ ...s, width: Math.min(1, room / full) }] : [];
    const height = (s.height * room) / full;
    return height > 0.4 ? [{ ...s, height }] : [];
  });
}

/** Is there no paving within r + BESIDE of a small plant? */
export function roomFor(hard: Hard, x: number, z: number, r: number): boolean {
  for (let a = 0; a < 12; a++) for (const k of [0.5, 1]) if (hard.at(x + Math.cos(a * 0.5236) * (r + BESIDE) * k, z + Math.sin(a * 0.5236) * (r + BESIDE) * k)) return false;
  return true;
}

import type { Ground, GroundAt } from './scatter';

/**
 * Ground cover for a whole site, from outlines: what Scatter and Planting need to know.
 *
 *   const ground = groundCover({
 *     height: (x, z) => metres,                       // the terrain, any slope
 *     lawns: [outline, ...],                          // [x, z][] each, metres; mown grass inside
 *     bare: [outline, ...],                           // buildings, paths, steps: nothing grows (wins over lawns)
 *     paths: [outline, ...],                          // optional: bare, but fallen leaves gather there
 *     shade: canopy(trees),                           // optional: more leaves under trees
 *     elsewhere: 'lawn' | 'none',                     // outside every outline (default 'none')
 *   });
 *   const scatter = new Scatter(planting.over(ground));
 *
 * Slopes are measured from `height`, so grass and leaves lie on hillsides correctly.
 */
export type Outline = [number, number][];
export interface Cover {
  height: (x: number, z: number) => number;
  lawns: Outline[];
  bare?: Outline[];
  paths?: Outline[];
  shade?: (x: number, z: number) => number;
  elsewhere?: 'lawn' | 'none';
}

/** Is a point inside any of the outlines? Indexed, so thousands of outlines stay quick. */
export function inside(outlines: Outline[], cell = 16): (x: number, z: number) => boolean {
  const cells = new Map<number, Outline[]>(), key = (i: number, j: number) => i * 73856 + j;
  for (const o of outlines) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of o) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
      const k = key(i, j), list = cells.get(k);
      if (list) list.push(o); else cells.set(k, [o]);
    }
  }
  return (x, z) => {
    const list = cells.get(key(Math.floor(x / cell), Math.floor(z / cell)));
    if (!list) return false;
    for (const o of list) {
      let hit = false;
      for (let i = 0, j = o.length - 1; i < o.length; j = i++)
        if (o[i][1] > z !== o[j][1] > z && x < ((o[j][0] - o[i][0]) * (z - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) hit = !hit;
      if (hit) return true;
    }
    return false;
  };
}

export function groundCover(c: Cover): GroundAt {
  const lawn = inside(c.lawns), bare = inside(c.bare ?? []), path = inside(c.paths ?? []), D = 0.4;
  return (x, z): Ground | null => {
    const onPath = path(x, z);
    if (!onPath && (bare(x, z) || (c.elsewhere !== 'lawn' && !lawn(x, z)))) return null;
    const y = c.height(x, z), under = c.shade?.(x, z) ?? 0;
    return {
      y, sx: (c.height(x + D, z) - c.height(x - D, z)) / (2 * D), sz: (c.height(x, z + D) - c.height(x, z - D)) / (2 * D),
      grass: onPath ? 0 : 1, leaves: onPath ? 0.03 + under * 0.2 : 0.04 + under * 0.4,
    };
  };
}

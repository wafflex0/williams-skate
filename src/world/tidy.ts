import type { World } from './data';

const LIMIT = 60; // square metres
/**
 * Scraps of paving or bare earth that join nothing, under 60 square metres in all, become lawn. The sources have
 * them (a pad, a worn patch, a stretch of path cut off by a building outline), but from the ground they look like
 * mistakes. Changes the surface kinds in place, before anything is built from them.
 */
export function tidyGround(world: World): number {
  const { tile, square, kinds } = world.campus, n = tile * 2, curb = kinds.indexOf('curb'), ids = world.tiles;
  const tx0 = Math.min(...ids.map((t) => t.tx)), tz0 = Math.min(...ids.map((t) => t.tz)), across = Math.max(...ids.map((t) => t.tx)) - tx0 + 1, down = Math.max(...ids.map((t) => t.tz)) - tz0 + 1;
  const W = across * n, H = down * n, at = new Map(ids.map((t) => [(t.tz - tz0) * across + t.tx - tx0, t]));
  const hard = new Uint8Array(W * H);
  for (const [k, t] of at) {
    const c0 = (k % across) * n, r0 = Math.floor(k / across) * n;
    for (let r = 0; r < n; r++) hard.set(t.fine.subarray(r * n, (r + 1) * n), (r0 + r) * W + c0);
  }
  const gone = new Uint8Array(W * H), queue = new Int32Array(W * H);
  let changed = 0;
  for (let s = 0; s < hard.length; s++) {
    if (!hard[s] || hard[s] === 255) continue;
    let head = 0, tail = 0, scrap = true;
    queue[tail++] = s;
    if (hard[s] === kinds.indexOf('water')) scrap = false;
    hard[s] = 0;
    while (head < tail) {
      const i = queue[head++], c = i % W;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const j = i + dr * W + dc;
        if (j < 0 || j >= hard.length || c + dc < 0 || c + dc >= W || !hard[j]) continue;
        if (hard[j] === kinds.indexOf('water') || hard[j] === curb) scrap = false; // ponds and islands stay
        hard[j] = 0;
        queue[tail++] = j;
      }
    }
    if (!scrap || tail / 4 >= LIMIT) continue;
    for (let q = 0; q < tail; q++) gone[queue[q]] = 1;
    changed += tail / 4;
  }
  for (const [k, t] of at) {
    const c0 = (k % across) * n, r0 = Math.floor(k / across) * n, m = tile / square, per = square * 2;
    let touched = false;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (gone[(r0 + r) * W + c0 + c]) {
      touched = true;
      t.fine[r * n + c] = 0;
      t.green[(r >> 1) * tile + (c >> 1)] = 0;
    }
    if (!touched) continue;
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      const code = t.codes[r * m + c];
      if (code < 254 && (code & 127) && gone[(r0 + r * per + 1) * W + c0 + c * per + 1]) t.codes[r * m + c] = code & 128;
    }
    // Edge triangles whose middle lies on, or within a cell of, a scrap
    const near = (x: number, z: number) => { const c = c0 + Math.floor(x / 64), r = r0 + Math.floor(z / 64); for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (gone[(r + dr) * W + c + dc]) return true; return false; };
    const v: number[] = [], idx: number[] = [];
    for (const [kind, cut] of t.cuts) {
      if (kind === 0) continue;
      const keep: number[] = [];
      for (let i = 0; i < cut.i.length; i += 3) {
        const p = [cut.i[i], cut.i[i + 1], cut.i[i + 2]].map((q) => [cut.v[q * 2], cut.v[q * 2 + 1]]);
        if (!near((p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3)) { keep.push(cut.i[i], cut.i[i + 1], cut.i[i + 2]); continue; }
        for (const q of p) { idx.push(v.length / 2); v.push(...q); }
      }
      if (keep.length < cut.i.length) t.cuts.set(kind, { v: cut.v, i: new Uint32Array(keep) });
    }
    const grass = t.cuts.get(0) ?? { v: new Uint16Array(0), i: new Uint32Array(0) }, first = grass.v.length / 2;
    t.cuts.set(0, { v: Uint16Array.from([...grass.v, ...v]), i: Uint32Array.from([...grass.i, ...idx.map((q) => q + first)]) });
  }
  return changed;
}

/**
 * Chapin Hall Drive by the lane to Schapiro Hall: the survey's top of the bank and a guessed flight of steps (s41)
 * put a 0.35 m hump in the edge of the road. The road runs level there, so the bank starts at road height.
 */
export function levelChapinDrive(world: World) {
  const t = world.tiles.find((q) => q.tx === -1 && q.tz === -1), { tile, cell, steps } = world.campus;
  if (!t || cell !== 1) return;
  const road = (z: number) => -1.55 - ((z + 113) / 9) * 0.17;
  for (let z = -114; z <= -103; z++) for (let x = -52; x <= -46; x++) {
    const i = (z + tile) * (tile + 1) + x + tile;
    if (t.heights[i] > road(z) - 0.02) t.heights[i] = Math.min(t.heights[i], road(z) - Math.max(0, x + 48) * 0.06);
  }
  const s = steps.find((q) => q.id === 's41');
  if (s) { s.hi = road(s.b[1]) - 0.05; s.n = 4; }
}

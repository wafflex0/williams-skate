// @ts-expect-error the project has no Node types; only tests read files
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { crownRadius, reachBelow } from '../src/art/trees';
import { Planting, type Zone } from '../src/art/planting';
import { clearShrubs } from '../src/campus/clearance';
import { loadCampus, type CampusLevel } from '../src/world/campus';

const read = async (name: string) => { const b = readFileSync(`src/world/data/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
let level: CampusLevel;
const S = 16, near = new Map<string, CampusLevel['treeModels']>();
const trees = (x: number, z: number) => near.get(`${Math.floor(x / S)},${Math.floor(z / S)}`) ?? [];
beforeAll(async () => {
  level = await loadCampus(read);
  for (const t of level.treeModels) {
    const r = crownRadius(t.kind!, t.height) * 1.3 + 1;
    for (let i = Math.floor((t.x - r) / S); i <= Math.floor((t.x + r) / S); i++) for (let j = Math.floor((t.z - r) / S); j <= Math.floor((t.z + r) / S); j++) {
      const k = `${i},${j}`;
      near.set(k, [...(near.get(k) ?? []), t]);
    }
  }
}, 90000);

/** Every half metre of every path and street: the point, the way ahead and whether it is paved in the game. */
function* rides() {
  for (const w of level.campus.ways) for (let i = 1; i < w.p.length; i++) {
    const [a, b] = [w.p[i - 1], w.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    for (let t = 0; t < l; t += 0.5) {
      const x = a[0] + dx * t, z = a[1] + dz * t;
      if (level.ground.has(x, z) && !level.ground.isGreen(x, z) && level.ground.surfaceAt(x, z) !== 'grass') yield { x, z, dx, dz, y: level.ground.heightAt(x, z), way: w.n ?? w.c };
    }
  }
}

describe('trees leave the ways free', () => {
  it('no branch, leaf or trunk in reach of a skater or the camera on any path or street', () => {
    const bad = new Set<string>();
    let n = 0;
    for (const q of rides()) for (const side of [-1.2, 0, 1.2]) {
      const x = q.x - q.dz * side, z = q.z + q.dx * side;
      if (side && level.ground.surfaceAt(x, z) === 'grass') continue;
      n++;
      for (const t of trees(x, z)) {
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < reachBelow(t.kind!, t.height, 2.6 + q.y - t.y, t.width)) bad.add(`${t.kind} ${t.height.toFixed(0)} m at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} over ${q.way}`);
      }
    }
    expect(n).toBeGreaterThan(100000);
    expect([...bad].slice(0, 10), `${bad.size}`).toEqual([]);
  });
  it('bushes and hedges stay beside the paving', () => {
    const zones = Object.values(level.planting!.tiles).flatMap((t) => t.areas.map((a): Zone => ({ kind: a.class, outline: a.p, height: 0.95 })));
    const all = new Planting(zones, (x, z) => level.ground.heightAt(x, z)).shrubs, kept = clearShrubs(all, level.hard);
    expect(kept.length).toBeGreaterThan(all.length * 0.6);
    let over = 0; const at: string[] = [];
    for (const s of kept) for (let a = 0; a < 8; a++) {
      const r = reachBelow(s.kind!, s.height, 3, s.width), x = s.x + Math.cos(a * 0.785) * r, z = s.z + Math.sin(a * 0.785) * r;
      if (!level.ground.isGreenExact(x, z) && !['water', 'mulch'].includes(level.campus.kinds[level.ground.kindAt(x, z)]) && [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([i, j]) => level.hard.at(x + i, z + j))) { over++; at.push([s.kind, x.toFixed(1), z.toFixed(1), level.ground.kindAt(x, z), level.hard.at(x, z), r.toFixed(2)].join(' ')); }
    }
    expect(over, at.join('; ')).toBeLessThan(5); // slivers of paving narrower than the half-metre grid
  });
  it('the camera behind the skater is seldom inside a crown', () => {
    let n = 0, inside = 0;
    for (const q of rides()) for (const back of [3.3, 4.2]) {
      const x = q.x - q.dx * back, z = q.z - q.dz * back, y = q.y + 1.5;
      n++;
      if (trees(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < reachBelow(t.kind!, t.height, y - t.y, t.width))) inside++;
    }
    expect(inside / n).toBeLessThan(0.002);
  });
  it('keeps nearly all trees', () => {
    const { cleared: c } = level, kept = level.treeModels.length;
    expect(kept).toBe(level.trees.length + level.extraTrees.length);
    expect(c.removed / (kept + c.removed), JSON.stringify(c)).toBeLessThan(0.05);
    expect(level.trees.some((t) => new Vector3(t.x + 78.2, 0, t.z + 124.8).length() < 1)).toBe(false); // the flagpole
  });
});

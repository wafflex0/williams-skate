// @ts-expect-error the project has no Node types; only tests read files
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Cover } from '../src/campus/cover';
import { Physics } from '../src/physics';
import { idleInput, Skater } from '../src/skater';
import { loadCampus, type CampusLevel } from '../src/world/campus';

const read = async (name: string) => { const b = readFileSync(`src/world/data/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
let level: CampusLevel, cover: Cover;
beforeAll(async () => { level = await loadCampus(read); cover = new Cover(level); }, 60000);

describe('ground cover', () => {
  it('leaves streets, paths and buildings bare', () => {
    for (const w of level.campus.ways) for (const [x, z] of w.p) {
      if (level.ground.has(x, z) && !level.ground.isGreen(x, z) && !level.ground.isGreenExact(x, z)) expect(cover.at(x, z)?.grass ?? 0).toBe(0);
    }
    for (const b of level.campus.buildings.filter((q) => q.campus)) for (const q of b.parts) for (const [x, z] of q.p) expect(cover.grows(x, z)).toBe(0);
  });
  it('follows the slope of the hills', () => {
    let steep = 0, seen = 0;
    for (let x = -300; x < 200; x += 7) for (let z = -300; z < 200; z += 7) {
      const g = cover.at(x, z);
      if (!g?.grass) continue;
      seen++;
      expect(g.y).toBeCloseTo(level.ground.heightAt(x, z), 5);
      expect(g.y + g.sx! * 0.2).toBeCloseTo(level.ground.heightAt(x + 0.2, z), 0);
      steep = Math.max(steep, Math.abs(g.sx!));
    }
    expect(seen).toBeGreaterThan(1500);
    expect(steep).toBeGreaterThan(0.15);
  });
  it('grows long grass only in planted or wild areas', () => {
    const tall = Object.values(level.planting!.tiles).flatMap((q) => q.areas).filter((q) => q.class === 'verge');
    let found = 0;
    for (const q of tall) { const [x, z] = q.p.reduce((s, p) => [s[0] + p[0] / q.p.length, s[1] + p[1] / q.p.length], [0, 0]); if ((cover.at(x, z)?.verge ?? 0) > 0.3) found++; }
    expect(found).toBeGreaterThan(tall.length * 0.6);
  });
});

it('the start is on hard ground and one can push away from it', async () => {
  const s = new Skater(await Physics.create(level));
  s.reset(true);
  const from = new Vector3().copy(s.pos);
  expect(level.ground.surfaceAt(from.x, from.z)).not.toBe('grass');
  for (let i = 0; i < 480; i++) s.step(1 / 120, { ...idleInput(), push: true });
  expect(s.mode).toBe('ground');
  expect(s.pos.distanceTo(from)).toBeGreaterThan(8);
});

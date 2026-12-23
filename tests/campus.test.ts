// @ts-expect-error the project has no Node types; only tests read files
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Cover } from '../src/campus/cover';
import { plantingZones } from '../src/campus/zones';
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
  it('keeps junctions and sports fields mown', () => {
    const corner = level.campus.ways.map((w) => w.p[0]).filter(([x, z]) => Math.hypot(x, z) < 400);
    for (const [x, z] of corner) for (let a = 0; a < 6; a++) {
      const px = x + Math.cos(a) * 3, pz = z + Math.sin(a) * 3;
      if (level.ground.greenAt(px, pz) === 'lawn') expect(cover.grows(px, pz)).toBeLessThan(2);
    }
  });
  it('plants verges and beds only on open green ground', () => {
    const zones = plantingZones(level, cover);
    expect(zones.length).toBeGreaterThan(500);
    let planted = 0;
    for (const z of zones) for (const [x, y] of z.outline) if (z.where!(x, y)) { planted++; expect(level.ground.isGreenExact(x, y)).toBe(true); expect(cover.grows(x, y)).toBeGreaterThan(0); }
    expect(planted).toBeGreaterThan(100);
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

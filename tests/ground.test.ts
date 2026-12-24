// @ts-expect-error the project has no Node types; only tests read files
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Physics } from '../src/physics';
import { idleInput, Skater, type SkateInput } from '../src/skater';
import { loadCampus, type CampusLevel } from '../src/world/campus';

const read = async (name: string) => { const b = readFileSync(`src/world/data/${name}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
let level: CampusLevel, physics: Physics;
beforeAll(async () => { level = await loadCampus(read); physics = await Physics.create(level); }, 90000);
const kind = (x: number, z: number) => level.campus.kinds[level.ground.kindAt(x, z)];

describe('ground as in the 2025 aerial photo', () => {
  it('has the places that were wrong or missing', () => {
    for (const [what, x, z, want] of [
      ['ring round the garden by Hopper', -190.5, 232, ['concrete']], ['garden inside that ring', -171, 214, ['grass', 'mulch']], ['white stone walk of the rock garden', -36.2, -129.6, ['concrete']],
      ['bark mulch in the rock garden', -38, -145, ['mulch']], ['lot behind the church', -30, -80, ['asphalt']], ['strip beside that lot', -53, -85, ['mulch', 'grass']],
      ['running track', 12, 675, ['track']], ['turf inside the track', -40, 680, ['grass']], ['tennis court', 179.4, -455.8, ['courtInner']], ['court surround', 182.2, -454, ['court']],
      ['baseball infield', 860, -858, ['gravel']], ['bike path', 902.3, -950, ['asphalt', 'concrete']], ['woods where the old map drew it', 130, -1170, ['grass']], ['middle of Currier Quad', -100, -190, ['grass']],
      ['pond south of Cole Field', 250, -845, ['water']],
    ] as [string, number, number, string[]][]) expect(want, `${what}: ${kind(x, z)}`).toContain(kind(x, z));
  });
  it('paints bays nine feet apart and centre lines on the street', () => {
    const { marks } = level.campus, bays = marks.filter((m) => m.kind === 'bay' && m.width < 0.2);
    expect(bays.length).toBeGreaterThan(700);
    for (const m of marks) if (m.kind === 'bay' || m.kind === 'centre') { const p = m.line[m.line.length >> 1]; if (level.ground.has(...p)) expect(['asphalt', 'curb', 'concrete'], `${m.kind} ${p}`).toContain(kind(...p)); }
    expect(marks.filter((m) => m.style === 'blocks').length).toBeGreaterThan(5);
  });
  it('lets you roll over every edge between surfaces, and grind the marble', () => {
    const ride = (x: number, z: number, yaw: number, seconds: number, input: Partial<SkateInput>, speed = 5) => {
      const s = new Skater(physics), bails: string[] = [];
      s.place(new Vector3(x, level.ground.heightAt(x, z), z), yaw);
      s.vel.copy(s.forward()).multiplyScalar(speed);
      for (let t = 0; t < seconds; t += 1 / 120) { s.step(1 / 120, { ...idleInput(), ...input }); for (const e of s.events.splice(0)) if (e.type === 'bail') bails.push(e.reason); }
      return { s, bails };
    };
    // Straight across Chapin Hall Drive, lawn, walks and the Hopper ring.
    for (const [x, z, dx, dz] of [[-100, -95, 1, 0.25], [-60, -60, -1, 0], [-200, 236, 1, 0], [-160, 262, 0.2, -1], [-120, 640, 1, 0.1]]) {
      const r = ride(x, z, Math.atan2(-dx, -dz), 4, { push: true });
      expect(r.bails, `${x}, ${z}`).toEqual([]);
      expect(r.s.pos.distanceTo(new Vector3(x, r.s.pos.y, z))).toBeGreaterThan(4);
    }
    const marble = level.rails.filter((r) => r.name === 'Marble block');
    expect(marble.length).toBeGreaterThan(20);
    // From the ground beside it, with a run-up of some four metres: can he jump on and grind?
    const done = new Set<number>(), last = new Skater(physics);
    marble.forEach((r, i) => {
      if (r.a.distanceTo(r.b) < 1.8) return;
      for (const [a, b] of [[r.a, r.b], [r.b, r.a]]) for (const side of [0.35, -0.35]) {
        if (done.has(i >> 1)) return;
        const d = b.clone().sub(a).setY(0).normalize(), x = a.x - d.x * 4 - d.z * side, z = a.z - d.z * 4 + d.x * side;
        last.place(new Vector3(x, level.ground.heightAt(x, z), z), Math.atan2(-d.x, -d.z));
        last.vel.copy(last.forward()).multiplyScalar(5.5);
        for (let t = 0; t < 1.5; t += 1 / 120) { last.step(1 / 120, { ...idleInput(), ...(t < 0.42 ? { pop: true } : { grind: true }) }); if (last.mode === 'grind') { done.add(i >> 1); break; } }
      }
    });
    expect(done.size, `${[...done]}`).toBeGreaterThan(18);
    for (const r of marble) expect(r.a.y - level.ground.heightAt(r.a.x, r.a.z)).toBeGreaterThan(0.1);
  });
});

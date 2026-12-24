import { beforeAll, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { Physics } from '../../src/physics';
import { AIR, CROUCH, framesOf, LANDING, LEAPS, pose, stumbled } from '../../src/life/leap';
import { spot } from '../../src/life/network';
import { Blocks, walkGraph, limit, type Walk, type WalkGraph } from '../../src/life/paths';
import { probes } from '../../src/life/probe';
import { Random } from '../../src/life/random';
import { Students, type Person, type Rolling } from '../../src/life/students';
import { View } from '../../src/life/view';
import type { CampusLevel } from '../../src/world/campus';
import { campus } from './campus';

let level: CampusLevel, blocks: Blocks, walks: WalkGraph;
beforeAll(async () => {
  level = await campus();
  blocks = new Blocks(level.campus, level.ground);
  const { heightAt, walled } = probes(level.ground, await Physics.create(level));
  walks = walkGraph(level.campus, level.ground, level.posts!, blocks, heightAt, walled);
}, 180000);

const DT = 1 / 60;
class Ghost implements Rolling {
  pos = { x: 0, y: 0, z: 0 }; vel = { x: 0, y: 0, z: 0 }; mode = 'ground'; easy = true; falls = 0; pushed = 0;
  bail() { this.falls++; }
  blocked() { this.pushed++; }
}
const paths = (room = 0) => walks.walks.filter((w) => { const m = w.line.length / 2; return !w.drive && w.line.length > 50 && !walks.crossingsOf[w.id].length && [-9, 0, 9].every((d) => limit(w.right, w, m + d) >= room && limit(w.left, w, m + d) <= -room); });
type Kind = 'walk' | 'stand' | 'pair' | 'chat';
/** One person, or two, on a path with nobody else about. */
function stage(w: Walk, kind: Kind, seed: number) {
  const crowd = new Students(walks, level.ground, blocks, [], new Random(seed)), g = new Ghost(), v = new View(null), s = spot();
  w.line.sample(w.line.length / 2, s);
  g.pos = { x: s.x, y: level.ground.heightAt(s.x, s.z), z: s.z };
  crowd.update(DT, g, v);
  for (const p of crowd.people) { p.alive = false; p.leader = null; }
  Object.assign(crowd as unknown as { census: number; wanted: number }, { census: 1e9, wanted: 0 });
  const put = (p: Person, lat: number, back = 0) => {
    p.alive = true; p.walk = w.id; p.s = w.line.length / 2 + back; p.dir = 1; p.lat = lat; p.bench = -1;
    w.line.sample(p.s, s);
    p.x = s.x - s.dz * lat; p.z = s.z + s.dx * lat; p.y = level.ground.heightAt(p.x, p.z); p.yaw = Math.atan2(s.dx, s.dz);
    p.doing = kind === 'walk' || kind === 'pair' ? 'walk' : 'stand'; p.v = p.doing === 'walk' ? p.pace : 0; p.timer = 60;
    p.clip = p.old = p.doing === 'walk' ? p.gait : p.rest;
    return p;
  };
  const who = [put(crowd.people[0], kind === 'pair' ? -0.36 : 0.1)];
  if (kind === 'pair' || kind === 'chat') { who.push(put(crowd.people[1], kind === 'pair' ? 0.36 : 0.1, kind === 'chat' ? 0.95 : 0)); if (kind === 'pair') { who[1].leader = who[0]; who[1].side = 1; } }
  return { crowd, g, v, who };
}
/** Aims at the first one from `from` seconds away and rides straight on. */
function charge(w: Walk, kind: Kind, speed: number, angle: number, seed: number, swerve = 0) {
  const { crowd, g, v, who } = stage(w, kind, seed), p = who[0], h = p.yaw + angle, lead = 1.6;
  const tx = p.x + Math.sin(p.yaw) * p.v * lead, tz = p.z + Math.cos(p.yaw) * p.v * lead;
  let a = h, near = 9, left = NaN, slid = 0, hop = 0, apart = 9;
  g.pos.x = tx - Math.sin(h) * speed * lead; g.pos.z = tz - Math.cos(h) * speed * lead;
  Object.assign(crowd as unknown as { lastX: number; lastZ: number }, { lastX: g.pos.x, lastZ: g.pos.z });
  for (let i = 0; i < 60 * 7; i++) {
    const t = i * DT;
    if (t > lead - 1 && t < lead - 0.4) a += swerve * DT;
    const now = t < lead + 2 ? speed : 0;
    g.vel.x = Math.sin(a) * now; g.vel.z = Math.cos(a) * now;
    g.pos.x += g.vel.x * DT; g.pos.z += g.vel.z * DT; g.pos.y = p.y;
    crowd.update(DT, g, v);
    for (const q of who) {
      if (q === p && t < lead - 0.3 && q.doing === 'leap' && Number.isNaN(left)) left = lead - t;
      if (t < lead + 1.5) near = Math.min(near, Math.hypot(q.x - g.pos.x, q.z - g.pos.z));
      // on the ground nobody moves faster than feet can carry them
      const m = Math.hypot(q.x - q.px, q.z - q.pz) / DT;
      if (q.hop === 0 && q.phop === 0 && q.doing === 'leap' && q.act !== 'step' && Math.hypot(q.x - g.pos.x, q.z - g.pos.z) > 0.6) slid = Math.max(slid, m);
      hop = Math.max(hop, q.hop);
    }
    if (who[1]) {
      // strolling back past a friend they may come a little nearer than while jumping, but never into them
      const jumping = who.some((q) => q.doing === 'leap' && q.act === 'jump');
      apart = Math.min(apart, Math.hypot(who[0].x - who[1].x, who[0].z - who[1].z) + (jumping ? 0 : 0.1));
    }
  }
  return { g, v, who, crowd, near, left, slid, hop, apart };
}

describe('jumping out of the way', () => {
  it.each(['walk', 'stand', 'pair', 'chat'] as const)('%s: a straight charge never comes closer than 45 cm, and they jump at the last moment', (kind) => {
    // brushed at the last instant or passed by without a jump: not counted among the times
    const all: number[] = [], when: number[] = [];
    let close = 0;
    for (const w of paths(kind === 'pair' ? 0.8 : 0).slice(0, 14)) for (const speed of [3, 6, 12]) for (const angle of [0, Math.PI, Math.PI / 2, 0.7]) {
      const r = charge(w, kind, speed, angle, 7 + all.length);
      expect(r.g.falls + r.g.pushed).toBe(0);
      if (kind === 'pair' || kind === 'chat') { if (r.apart < 0.42) close++; }
      all.push(r.near); if (r.left) when.push(r.left);
      expect(r.slid).toBeLessThan(1.4);
      expect(r.hop).toBeLessThan(0.35);
      for (const q of r.who) expect(['walk', 'stand', 'leap']).toContain(q.doing);
    }
    all.sort((a, b) => a - b); when.sort((a, b) => a - b);
    console.log(kind, 'nearest', all.slice(0, 5).map((x) => x.toFixed(2)).join(' '), 'median', all[all.length >> 1].toFixed(2), 'left', when[0].toFixed(2), when[when.length - 1].toFixed(2), 'pairs close', close);
    expect(all[0]).toBeGreaterThan(0.45);
    expect(close).toBe(0);
    expect(when[0]).toBeGreaterThan(0.3);
    expect(when[when.length >> 1]).toBeLessThan(0.75);
    expect(when[when.length - 1]).toBeLessThan(1.2); // from behind, where a walker nearly keeps up
  }, 60000);
  it('nobody jumps when he turns away in time, and only steps aside from a slow roll', () => {
    for (const w of paths().slice(0, 10)) {
      expect(charge(w, 'walk', 6, 0, 3, 1.2).crowd.leaps).toBe(0);
      const slow = charge(w, 'stand', 1.2, 0.3, 4);
      expect(slow.crowd.leaps).toBe(0);
      expect(slow.near).toBeGreaterThan(0.45);
    }
  });
  it('lands on open ground, comes back to the path and walks on', () => {
    for (const w of paths().slice(0, 14)) {
      const { crowd, who: [p], g, v } = charge(w, 'walk', 8, 0, 11);
      expect(crowd.leaps).toBe(1);
      for (let i = 0; i < 60 * 8; i++) { crowd.update(DT, Object.assign(g, { vel: { x: 0, y: 0, z: 0 } }), v); expect(blocks.solid(p.x, p.z)).toBe(false); }
      expect(p.doing).toBe('walk');
      expect(Math.abs(p.above)).toBe(0);
      expect(Math.abs(p.lat)).toBeLessThan(w.way.w / 2 + 0.6);
    }
  });
});

describe('the jump as drawn', () => {
  const rest = [[0, 0.9233, 0], [0, 1.0436, -0.0016], [0, 1.1676, -0.0044], [0, 1.2888, -0.0176], [0, 1.4538, -0.0717], [0, 1.5224, -0.0561], [0.0765, 1.4028, -0.0562], [0.1721, 1.38, -0.0605], [0.3589, 1.2098, -0.0628], [0.5244, 1.0631, 0.0306], [-0.0765, 1.4028, -0.0562], [-0.1721, 1.38, -0.0605], [-0.3589, 1.2098, -0.0628], [-0.5244, 1.0631, 0.0306], [0.0884, 0.9233, 0], [0.1039, 0.4987, -0.032], [0.1184, 0.0997, -0.0625], [0.152, 0.0024, 0.0687], [-0.0884, 0.9233, 0], [-0.1039, 0.4987, -0.032], [-0.1184, 0.0997, -0.0625], [-0.152, 0.0024, 0.0687]] as [number, number, number][];
  const parent = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
  const solve = (clip: (typeof LEAPS)[number], t: number) => {
    const Q = rest.map(() => new Quaternion()), P = rest.map(() => new Vector3());
    pose(clip, t, rest, Q, P[0]);
    for (let b = 1; b < rest.length; b++) P[b].set(rest[b][0] - rest[parent[b]][0], rest[b][1] - rest[parent[b]][1], rest[b][2] - rest[parent[b]][2]).applyQuaternion(Q[parent[b]]).add(P[parent[b]]);
    return { Q, P };
  };
  it('has no broken bones, and no toe goes through the ground', () => {
    for (const clip of LEAPS) if (clip !== 'flinch') for (let i = 0; i < framesOf(clip); i++) {
      const { Q, P } = solve(clip, i / 30);
      for (const q of Q) { expect(q.length()).toBeCloseTo(1, 3); }
      for (const p of P) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      for (const b of [16, 20]) expect(P[b].y).toBeGreaterThan(0.06);
      for (const b of [17, 21]) expect(P[b].y).toBeGreaterThan(-0.02);
    }
  });
  it('a foot that carries stays put, also while the body stumbles on', () => {
    // the far foot after the landing: its toes do not move over the ground until it lifts
    const T = CROUCH + AIR, was = solve('tuckL', T + 0.14).P[21];
    for (const t of [0.17, 0.2, 0.24, 0.3]) {
      const p = solve('tuckL', T + t).P[21];
      expect(Math.abs(p.x + stumbled(t) - was.x - stumbled(0.14))).toBeLessThan(0.02);
      expect(Math.abs(p.z - was.z)).toBeLessThan(0.02);
    }
    expect(framesOf('tuckL')).toBe(Math.round((T + LANDING) * 30) + 1);
  });
});

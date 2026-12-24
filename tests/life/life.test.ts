import { beforeAll, describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { Physics } from '../../src/physics';
import { idleInput, Skater } from '../../src/skater';
import { CROWD, PEOPLE_DRAWN, Students, type Person, type Rolling } from '../../src/life/students';
import { Blocks, liftAt, limit, ruleOf, walkGraph, type WalkGraph } from '../../src/life/paths';
import { roadGraph, type RoadGraph } from '../../src/life/roads';
import { stalls } from '../../src/life/parking';
import { CAR_DRAWN, SHAPES, Traffic } from '../../src/life/traffic';
import { spot } from '../../src/life/network';
import { Random } from '../../src/life/random';
import { probes } from '../../src/life/probe';
import { View } from '../../src/life/view';
import type { CampusLevel } from '../../src/world/campus';
import { campus } from './campus';

let physics: Physics, level: CampusLevel, blocks: Blocks, walks: WalkGraph, roads: RoadGraph;
beforeAll(async () => {
  level = await campus();
  blocks = new Blocks(level.campus, level.ground);
  physics = await Physics.create(level);
  const { heightAt, walled } = probes(level.ground, physics);
  walks = walkGraph(level.campus, level.ground, level.posts!, blocks, heightAt, walled);
  roads = roadGraph(level.campus, level.ground, walks);
}, 180000);

/** A stand-in skater: a point that moves as told and remembers why it fell. */
class Ghost implements Rolling {
  pos = { x: 0, y: 0, z: 0 };
  vel = { x: 0, y: 0, z: 0 };
  mode = 'ground';
  bails: string[] = [];
  bail(reason: string) { this.bails.push(reason); this.mode = 'bail'; }
  blocked(nx: number, nz: number, d: number) { this.pos.x += nx * d; this.pos.z += nz * d; }
  put(x: number, z: number, vx = 0, vz = 0) { this.pos = { x, y: level.ground.heightAt(x, z), z }; this.vel = { x: vx, y: 0, z: vz }; this.mode = 'ground'; }
}
/** A dozen benches beside the longer paths. */
const benches = () => walks.walks.filter((w) => !w.drive && w.line.length > 60).slice(0, 12).map((w) => {
  const s = spot(), off = w.way.w / 2 + 0.95;
  w.line.sample(25, s);
  const x = s.x - s.dz * off, z = s.z + s.dx * off;
  return { x, z, y: level.ground.heightAt(x, z), yaw: Math.atan2(s.x - x, s.z - z) };
});
const crowd = (seed = 5) => new Students(walks, level.ground, blocks, benches(), new Random(seed));
const cars = (seed = 9) => new Traffic(roads, level.ground, stalls(level.campus, level.ground, blocks, walks), new Random(seed));
const follow = (camera: PerspectiveCamera, g: Ghost, fx: number, fz: number) => {
  camera.position.set(g.pos.x - fx * 4, g.pos.y + 2, g.pos.z - fz * 4);
  camera.lookAt(g.pos.x, g.pos.y + 1, g.pos.z);
};
const DT = 1 / 60;

describe('walking graph', () => {
  it('covers the campus in one piece', () => {
    expect(walks.length).toBeGreaterThan(12000);
    const seen = new Set<number>(), s = spot();
    // the walk nearest to the start of the game
    const off = walks.walks.map((w) => { w.line.nearest(0, 0, s); return Math.hypot(s.x, s.z); }), queue = [walks.walks[off.indexOf(Math.min(...off))].a];
    let metres = 0;
    const counted = new Set<number>();
    while (queue.length) {
      const n = queue.pop()!;
      if (seen.has(n)) continue;
      seen.add(n);
      for (const e of walks.nodes[n].edges) {
        const w = walks.walks[e];
        if (!counted.has(e)) { counted.add(e); if (!w.drive) metres += w.line.length; }
        queue.push(w.a, w.b);
      }
    }
    expect(metres / walks.length).toBeGreaterThan(0.6);
  });
  it('joins where lines meet and never enters a building', () => {
    const s = spot();
    for (const w of walks.walks) {
      for (const [n, at] of [[w.a, 0], [w.b, w.line.length]] as const) {
        w.line.sample(at, s);
        expect(Math.hypot(s.x - walks.nodes[n].x, s.z - walks.nodes[n].z)).toBeLessThan(0.05);
      }
      for (let d = 0; d <= w.line.length; d += 0.5) { w.line.sample(d, s); if (blocks.solid(s.x, s.z)) throw new Error(`walk ${w.id} is inside a building at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`); }
    }
  });
  it('goes round walls and up the real steps', () => {
    const { heightAt, walled } = probes(level.ground, physics), a = spot(), b = spot();
    let metres = 0, off = 0;
    for (const w of walks.walks) for (let d = 0; d + 1 < w.line.length; d++) {
      w.line.sample(d, a); w.line.sample(d + 1, b);
      if (walled(a.x, a.z, b.x, b.z)) throw new Error(`walk ${w.id} runs into a wall at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`);
      metres++;
      if (Math.abs(level.ground.heightAt(a.x, a.z) + liftAt(w, d) - heightAt(a.x, a.z)) > 0.25) off++;
    }
    expect(off / metres).toBeLessThan(0.002); // feet on the ground
  });
  it('has a place to wait on both sides of a road', () => {
    expect(walks.crossings.length).toBeGreaterThan(40);
    for (const c of walks.crossings) { expect(c.from).toBeLessThan(c.mid); expect(c.to).toBeGreaterThan(c.mid); }
  });
});

describe('car lanes', () => {
  it('keep to the right: oncoming traffic is always on the left, and both stay on the pavement', () => {
    const s = spot(), o = spot();
    let met = 0, wheels = 0, grass = 0;
    for (const l of roads.lanes) {
      if (l.turn) continue;
      for (let d = 8; d < l.line.length - 8; d += 4) { // junctions, where one-way arms meet at a sharp angle, are the turns' business
        l.line.sample(d, s);
        if (!level.ground.has(s.x, s.z)) continue;
        for (const side of [-0.8, 0.8]) { wheels++; if (level.ground.kindAt(s.x - s.dz * side, s.z + s.dx * side) === 0) grass++; }
        for (const q of roads.lanes) {
          if (q.turn || q === l) continue;
          const at = q.line.nearest(s.x, s.z, o), gap = Math.hypot(o.x - s.x, o.z - s.z);
          if (at < 8 || at > q.line.length - 8 || gap > 5 || o.dx * s.dx + o.dz * s.dz > -0.9) continue;
          expect((o.x - s.x) * -s.dz + (o.z - s.z) * s.dx).toBeLessThan(-1.7); // right of travel is (-dz, dx)
          met++;
        }
      }
    }
    expect(met).toBeGreaterThan(1000);
    expect(grass / wheels).toBeLessThan(0.01);
  }, 60000);
  it('lead somewhere, stay on the map, and slow for bends', () => {
    for (const l of roads.lanes) {
      expect(l.next.length).toBeGreaterThan(0);
      for (const n of l.next) expect(Math.hypot(roads.lanes[n].line.xz[0] - l.line.xz[l.line.n * 2 - 2], roads.lanes[n].line.xz[1] - l.line.xz[l.line.n * 2 - 1])).toBeLessThan(0.1);
      expect(Math.max(...l.cap)).toBeLessThanOrEqual(25 * 0.447 + 1e-3);
    }
    expect(roads.lanes.some((l) => l.limit > 11)).toBe(true);
  });
  it('one-way streets have one lane', () => {
    const one = level.campus.ways.find((w) => ruleOf(w).oneway && w.p.length > 3)!, s = spot(), [x, z] = one.p[Math.floor(one.p.length / 2)];
    expect(roads.lanes.filter((l) => !l.turn && (l.line.nearest(x, z, s), Math.hypot(s.x - x, s.z - z) < 2.5)).length).toBeLessThanOrEqual(1);
  });
});

describe('crosswalks', () => {
  /** One car on its way to a crossing, one student who wants over. */
  const scene = () => {
    const t = cars(), v = new View(null), g = new Ghost();
    const lane = roads.lanes.find((l) => !l.turn && l.limit > 7 && l.crossings.some((c) => c.s > 45 && c.crossing.from > 1 && c.crossing.to - c.crossing.from < 14))!;
    const c = lane.crossings.find((q) => q.s > 45 && q.crossing.from > 1 && q.crossing.to - q.crossing.from < 14)!;
    g.put(c.crossing.x + 200, c.crossing.z);
    t.update(DT, g, [], v);
    for (const o of t.cars) o.alive = false;
    const car = t.cars[0];
    Object.assign(car, { alive: true, lane: lane.id, s: c.s - 40, v: 8, before: -1, turn: lane.next[0], shape: 0 });
    (t as unknown as { wanted: number }).wanted = 0;
    (t as unknown as { census: number }).census = 1e9;
    return { t, v, g, c, car };
  };
  it('a car stops for someone waiting, and does not touch the crossing', () => {
    const { t, v, g, c, car } = scene();
    for (let i = 0; i < 60 * 8; i++) { c.crossing.waiting = 1; t.update(DT, g, [], v); }
    expect(car.v).toBe(0);
    expect(c.s - car.s).toBeGreaterThan(SHAPES[0].length / 2 + 0.8);
    expect(t.clear(c.crossing)).toBe(true);
    c.crossing.waiting = 0;
    for (let i = 0; i < 60 * 8; i++) t.update(DT, g, [], v);
    expect(car.v).toBeGreaterThan(2);
    c.crossing.waiting = 0;
  });
  it('nobody steps out in front of a moving car', () => {
    const { t, v, g, c, car } = scene();
    car.s = c.s - 15; car.v = 8;
    t.update(DT, g, [], v);
    expect(t.clear(c.crossing)).toBe(false);
    car.s = c.s - 39; car.v = 1;
    expect(t.clear(c.crossing)).toBe(true);
  });
  it('a car brakes for the skater in the road', () => {
    const { t, v, g, c, car } = scene(), s = spot();
    roads.lanes[car.lane].line.sample(c.s - 8, s);
    g.put(s.x, s.z);
    for (let i = 0; i < 60 * 8; i++) t.update(DT, g, [], v);
    expect(car.v).toBe(0);
    expect(g.bails).toEqual([]);
  });
});

describe('junctions', () => {
  it('cars from a side street stop first, and keep to the speed limit', () => {
    const t = cars(12), v = new View(null), g = new Ghost(), slow = new Map<number, number>();
    g.put(-250, 30);
    let entered = 0, rolled = 0, fast = 0;
    for (let i = 0; i < 60 * 240; i++) {
      const from = t.cars.map((c) => c.lane);
      t.update(DT, g, [], v);
      t.cars.forEach((c, k) => {
        if (!c.alive) return;
        const l = roads.lanes[c.lane];
        if (c.v > l.limit * 1.12 + 0.5) fast++;
        if (!l.turn) { if (l.line.length - c.s < 8) slow.set(k, Math.min(slow.get(k) ?? 99, c.v)); }
        else if (from[k] !== c.lane) { if (l.stop && l.conflicts.length && slow.has(k)) { entered++; if (slow.get(k)! > 0.5) rolled++; } slow.delete(k); }
      });
    }
    expect(entered).toBeGreaterThan(10);
    expect(rolled).toBe(0);
    expect(fast).toBe(0);
  }, 30000);
});

describe('bumping into things', () => {
  it('a student hit at speed makes the skater bail, stumbles, and walks on', () => {
    const p = crowd(), g = new Ghost(), v = new View(null), s = spot();
    const w = walks.walks.find((q) => q.line.length > 60 && !q.drive)!;
    w.line.sample(30, s);
    g.put(s.x + 9, s.z);
    p.update(DT, g, v);
    const who = p.people.find((q) => q.alive && q.doing === 'walk')!;
    for (const o of p.people) if (o !== who) o.alive = false;
    Object.assign(p as unknown as { census: number; wanted: number }, { census: 1e9, wanted: 0 });
    g.put(who.x - 1, who.z, 6, 0);
    p.update(DT, g, v);
    g.put(who.x + 0.4, who.z, 6, 0); // passes right through between two frames
    p.update(DT, g, v);
    expect(g.bails).toEqual(['Bumped into a student']);
    expect(who.doing).toBe('stumble');
    for (let i = 0; i < 60 * 8; i++) p.update(DT, g, v);
    expect(who.doing).toBe('walk');
    expect(who.tiltX).toBe(0);
  });
  it('people get out of the way of a fast skater, and nobody is knocked over', () => {
    let runs = 0, touched = 0;
    const walksUsed = walks.walks.filter((q) => q.line.length > 90 && !q.drive).slice(0, 14);
    for (const w of walksUsed) for (const speed of [5, 12]) {
      const p = crowd(), g = Object.assign(new Ghost(), { easy: true }), v = new View(null), a = spot(), b = spot();
      w.line.sample(2, a);
      g.put(a.x, a.z);
      p.update(DT, g, v);
      const close = new Set<object>();
      for (let s = 2; s < w.line.length - 2; s += speed * DT) { // rides along the middle of the path, where they walk
        w.line.sample(s, b);
        g.put(b.x, b.z, b.dx * speed, b.dz * speed);
        p.update(DT, g, v);
        for (const q of p.people) if (q.alive && q.doing !== 'sit' && Math.hypot(q.x - b.x, q.z - b.z) < 0.42) close.add(q);
      }
      expect(g.bails).toEqual([]);
      expect(p.people.some((q) => q.alive && q.doing === 'stumble')).toBe(false);
      runs++; touched += close.size;
    }
    console.log(`rides ${runs}, people brushed ${touched}`);
    expect(touched).toBeLessThan(runs * 0.35);
  }, 60000);
  it('a parked car makes a real skater bail at speed and only stops a slow one', () => {
    const run = (speed: number) => {
      const t = cars(), v = new View(null), c = t.parked[0], k = new Skater(physics);
      k.easy = false;
      const x = c.x - Math.cos(c.yaw) * 3, z = c.z + Math.sin(c.yaw) * 3;
      const pos = k.pos.clone().set(x, level.ground.heightAt(x, z), z);
      k.place(pos, Math.atan2(-Math.cos(c.yaw), Math.sin(c.yaw)));
      k.vel.copy(k.forward()).multiplyScalar(speed);
      for (const o of t.cars) o.alive = false;
      let fell = '';
      for (let i = 0; i < 60; i++) {
        for (let n = 0; n < 2; n++) k.step(1 / 120, idleInput());
        for (const e of k.events.splice(0)) if (e.type === 'bail') fell = e.reason;
        t.update(DT, k, [], v);
        if (fell) break;
      }
      return { fell, away: Math.hypot(k.pos.x - c.x, k.pos.z - c.z) };
    };
    expect(run(5).fell).toBe('Hit a parked car');
    const slow = run(1.4);
    expect(slow.fell).toBe('');
    expect(slow.away).toBeGreaterThan(0.9);
  }, 60000);
});

describe('a long run', () => {
  it('nobody leaves the paths, enters a building, or comes or goes in view; cars keep apart', () => {
    const seed = 3, p = crowd(seed), t = cars(seed + 1), v = new View(blocks), g = new Ghost(), camera = new PerspectiveCamera(60, 16 / 9, 0.05, 3000), s = spot();
    p.mayCross = (c) => t.clear(c);
    p.carAt = (x, y, z) => t.covering(x, y, z, true) !== null;
    // The skater rides path after path across the campus.
    const long = walks.walks.filter((w) => !w.drive && w.line.length > 90).slice(0, 14);
    let frames = 0, offPath = 0, inside = 0, popped = 0, close = 0, pairs = 0, crash = 0, struck = 0, most = 0, waited = 0, checked = 0;
    const was = new Map<Person, boolean>(), leapt = new Map<Person, number>();
    for (const w of long) {
      for (let d = 1; d < w.line.length - 1; d += 5.5 * DT) {
        w.line.sample(d, s);
        const fx = s.dx, fz = s.dz;
        g.put(s.x, s.z, fx * 5.5, fz * 5.5);
        follow(camera, g, fx, fz);
        v.look(camera);
        const jump = d === 1;
        p.update(DT, g, v);
        t.update(DT, g, p.people, v);
        frames++;
        for (const q of p.people) {
          const before = was.get(q) ?? false;
          was.set(q, q.alive);
          if (q.doing === 'leap') leapt.set(q, frames);
          if (!q.alive && !before) continue;
          const moved = Math.hypot(q.x - q.px, q.z - q.pz), x = q.alive ? q.x : q.px, z = q.alive ? q.z : q.pz; // gone: where they were
          if (!jump && (before !== q.alive || moved > 0.3) && v.distance(x, z) < PEOPLE_DRAWN && v.exposed(x, q.y, z)) popped++;
        }
        if (frames % 30) continue;
        let near = 0;
        const list = p.people.filter((q) => q.alive);
        for (const q of list) {
          if (Math.hypot(q.x - g.pos.x, q.z - g.pos.z) < 140) near++;
          if (q.doing === 'sit') continue;
          checked++;
          if (blocks.solid(q.x, q.z)) inside++;
          if (frames - (leapt.get(q) ?? -1e9) < 60 * 8) continue; // on the way back from a jump
          const own = walks.walks[q.walk];
          own.line.nearest(q.x, q.z, s);
          if (Math.hypot(s.x - q.x, s.z - q.z) > own.way.w / 2 + 0.55 && !walks.walks.some((o) => { o.line.nearest(q.x, q.z, s); return Math.hypot(s.x - q.x, s.z - q.z) < o.way.w / 2 + 0.55; })) offPath++;
        }
        most = Math.max(most, near);
        const about = list.filter((q) => q.near);
        for (let i = 0; i < about.length; i++) for (let j = i + 1; j < about.length; j++) { pairs++; if (Math.hypot(about[i].x - about[j].x, about[i].z - about[j].z) < 0.3) close++; }
        const on = t.cars.filter((c) => c.alive);
        for (let i = 0; i < on.length; i++) {
          if (on[i].wait > 50) waited++;
          for (let j = i + 1; j < on.length; j++) if (Math.hypot(on[i].x - on[j].x, on[i].z - on[j].z) < 1.7) crash++;
          for (const q of list) if (q.doing === 'walk' && Math.hypot(q.x - on[i].x, q.z - on[i].z) < 0.8 && on[i].v > 1) struck++;
        }
      }
    }
    expect(inside).toBe(0);
    expect(offPath / checked).toBeLessThan(0.002);
    expect(popped).toBe(0);
    expect(close / pairs).toBeLessThan(0.002);
    expect(crash).toBe(0);
    expect(struck).toBe(0);
    expect(waited).toBe(0);           // no car stands still for more than 50 seconds
    expect(g.bails.filter((b) => b.includes('student')).length).toBeLessThan(5); // people step aside for a skater who rides straight on
    expect(most).toBeGreaterThan(40);
    expect(p.people.length).toBe(CROWD);
    expect(CAR_DRAWN).toBeGreaterThan(300);
    expect(limit(long[0].right, long[0], 1)).toBeGreaterThanOrEqual(0);
  }, 120000);
});

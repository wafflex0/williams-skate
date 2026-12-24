import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { extrude, Physics } from '../src/physics';
import { solids } from '../src/park';
import { Scoring } from '../src/scoring';
import { idleInput, Skater, type SkateEvent, type SkateInput } from '../src/skater';

let physics: Physics;
beforeAll(async () => { physics = await Physics.create(); });
const DT = 1 / 120;

function run(s: Skater, seconds: number, input: Partial<SkateInput> | ((t: number) => Partial<SkateInput>) = {}): SkateEvent[] {
  const out: SkateEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    s.step(DT, { ...idleInput(), ...(typeof input === 'function' ? input(t) : input) });
    out.push(...s.events.splice(0));
  }
  return out;
}
function at(x: number, y: number, z: number, speed: number, yaw = 0) {
  const s = new Skater(physics);
  s.easy = false; // the strict rules; easy landings have their own tests below
  s.place(new Vector3(x, y, z), yaw);
  s.vel.copy(s.forward()).multiplyScalar(speed);
  return s;
}
const names = (e: SkateEvent[]) => e.flatMap((x) => (x.type === 'trick' ? [x.name] : []));
const bails = (e: SkateEvent[]) => e.flatMap((x) => (x.type === 'bail' ? [x.reason] : []));

describe('geometry', () => {
  it('is closed with outward faces (positive volume)', () => {
    for (const s of solids) {
      const { positions: p, indices: ix } = extrude(s);
      let vol = 0;
      for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(p, ix[i + k] * 3));
        vol += a.dot(b.cross(c)) / 6;
      }
      let area = 0;
      s.profile.forEach(([z, y], i) => { const [z1, y1] = s.profile[(i + 1) % s.profile.length]; area += (z * y1 - z1 * y) / 2; });
      expect(vol).toBeCloseTo(Math.abs(area) * (s.x1 - s.x0), 3);
    }
  });
});

describe('rolling', () => {
  it('pushes up to a sensible speed and stays on the ground', () => {
    const s = at(-20, 0, 30, 0);
    run(s, 6, { push: true });
    expect(s.mode).toBe('ground');
    expect(s.speed).toBeGreaterThan(5);
    expect(s.speed).toBeLessThan(7.6);
    expect(s.pos.y).toBeCloseTo(0, 2);
  });
  it('coasts, brakes to a stop, and stays stopped', () => {
    const s = at(-20, 0, 30, 6);
    run(s, 0.4);
    expect(s.speed).toBeGreaterThan(5.7);
    run(s, 1.4, { brake: true });
    expect(s.speed).toBeLessThan(0.01);
  });
  it('steers left without losing much speed', () => {
    const s = at(-20, 0, 10, 5);
    run(s, 0.8, { steer: 1 });
    expect(s.yaw).toBeGreaterThan(0.7);
    expect(s.pos.x).toBeLessThan(-20.5);
    expect(s.speed).toBeGreaterThan(4.5);
  });
  it('grass is much slower than asphalt', () => {
    const s = at(28, 0, 30, 6);
    run(s, 2);
    expect(s.speed).toBeLessThan(3);
  });
  it('rolls up a bank to the upper deck', () => {
    const s = at(-10, 0, 0, 6.5, Math.PI);
    run(s, 2.2);
    expect(s.mode).not.toBe('bail');
    expect(s.pos.y).toBeCloseTo(0.9, 1);
  });
  it('goes up a quarter pipe and rolls back fakie', () => {
    const s = at(4, 0, -20, 4.5);
    let top = 0;
    run(s, 4, () => { top = Math.max(top, s.pos.y); return {}; });
    expect(top).toBeGreaterThan(0.5);
    expect(s.mode).toBe('ground');
    expect(s.dir).toBe(-1);
    expect(s.pos.z).toBeGreaterThan(-24);
  });
  it('bails on walls at speed, stops softly when slow', () => {
    expect(bails(run(at(-20, 0, 35, 6, Math.PI), 2))).toContain('Hit a wall');
    expect(bails(run(at(-20, 0, 38, 2, Math.PI), 2))).toEqual([]);
  });
});

describe('feel', () => {
  it('gains speed only while the pushing foot is down, about one push a second', () => {
    const s = at(-20, 0, 36, 0);
    let was = 0, pushes = 0, down = false, stray = 0;
    run(s, 3, () => {
      if (!s.footDown && !down) stray = Math.max(stray, s.speed - was);
      if (s.footDown && !down) pushes++;
      down = s.footDown; was = s.speed;
      return { push: true };
    });
    expect(stray).toBeLessThan(1e-6);
    expect(pushes).toBe(3);
  });
  it('rolls some way on smooth ground, then comes to rest', () => {
    const s = at(-20, 0, 38, 5.5);
    run(s, 2);
    expect(s.speed).toBeGreaterThan(3.5);
    run(s, 8);
    expect(38 - s.pos.z).toBeGreaterThan(14);
    expect(s.speed).toBeLessThan(0.05);
  });
  it('turns wider the faster he goes, and reacts within a tenth of a second', () => {
    const radius = (v: number) => {
      const s = at(-10, 0, -32, v, -Math.PI / 2);
      run(s, 0.5, { steer: 1 });
      const yaw = s.yaw;
      run(s, 0.3, { steer: 1 });
      return s.speed / ((s.yaw - yaw) / 0.3);
    };
    expect(radius(3)).toBeLessThan(2);
    expect(radius(5)).toBeGreaterThan(2.8);
    expect(radius(5)).toBeLessThan(4.5);
    expect(radius(8)).toBeGreaterThan(radius(5) * 1.8);
    const s = at(-20, 0, 30, 5);
    run(s, 0.1, { steer: 1 });
    expect(s.lean).toBeGreaterThan(0.45);
  });
});

/** Hold pop for `hold` seconds, release, then apply `air` input. */
const popThen = (hold: number, air: (t: number) => Partial<SkateInput>) => (t: number) => (t < hold ? { pop: true } : air(t - hold));

describe('tricks', () => {
  it('ollies to a realistic height', () => {
    const s = at(-20, 0, 30, 5);
    let top = 0;
    const e = run(s, 1.8, popThen(0.5, () => { top = Math.max(top, s.pos.y); return {}; }));
    expect(top).toBeGreaterThan(0.5);
    expect(top).toBeLessThan(0.7);
    expect(names(e)).toEqual(['Ollie']);
    expect(bails(e)).toEqual([]);
  });
  for (const flip of ['Kickflip', 'Heelflip', 'Pop Shove-it'] as const) {
    it(`lands a ${flip}`, () => {
      const e = run(at(-20, 0, 30, 5), 1.8, popThen(0.5, (t) => ({ flip: t < DT ? flip : null })));
      expect(names(e)).toEqual([flip]);
    });
  }
  it('bails a flip started too late', () => {
    const e = run(at(-20, 0, 30, 5), 1.8, popThen(0.5, (t) => ({ flip: Math.abs(t - 0.6) < DT ? 'Kickflip' : null })));
    expect(bails(e)).toEqual(['Kickflip not finished']);
  });
  it('spins a 180 and rolls away fakie', () => {
    const s = at(-20, 0, 30, 5);
    const e = run(s, 1.8, popThen(0.5, (t) => ({ steer: t < 0.45 ? 1 : 0 })));
    expect(names(e)).toEqual(['180 Ollie']);
    expect(s.dir).toBe(-1);
  });
  it('bails a landing at 90 degrees', () => {
    const e = run(at(-20, 0, 30, 5), 1.8, popThen(0.5, (t) => ({ steer: t < 0.22 ? 1 : 0 })));
    expect(bails(e)).toEqual(['Landed sideways']);
  });
  it('scores a grab when released, bails when held', () => {
    const ok = run(at(-20, 0, 30, 5), 1.8, popThen(0.5, (t) => ({ grab: t > 0.1 && t < 0.6 ? 'Indy' : null })));
    expect(names(ok)).toEqual(['Indy']);
    expect(bails(run(at(-20, 0, 30, 5), 1.8, popThen(0.5, () => ({ grab: 'Indy' }))))).toHaveLength(1);
  });
  it('clears the five stair and names the gap; rolling down it bails', () => {
    const e = run(at(-2, 0.9, 13.2, 6), 2, popThen(0.45, () => ({})));
    expect(names(e)).toEqual(['Ollie', 'Five Stair']);
    expect(bails(run(at(-2, 0.9, 13, 3), 3))).toHaveLength(1);
  });
  it('clears the kicker gap', () => {
    const e = run(at(0, 0, -2, 6.8), 2);
    expect(bails(e)).toEqual([]);
    expect(names(e)).toContain('Kicker Gap');
  });
});

describe('grinds and manuals', () => {
  const steerBalance = (s: Skater) => ({ steer: Math.max(-1, Math.min(1, s.balance * 3)) });
  it('50-50s the flat rail end to end', () => {
    const s = at(-6, 0, 1.6, 5);
    const e = run(s, 2.6, (t) => (t < 0.45 ? { pop: true } : s.mode === 'grind' ? steerBalance(s) : { grind: true }));
    expect(bails(e)).toEqual([]);
    expect(names(e)).toEqual(['Ollie', '50-50']);
    expect(s.pos.z).toBeLessThan(-9);
  });
  it('grinds the handrail down the stairs', () => {
    const s = at(2, 0.9, 14.2, 6);
    const e = run(s, 2.6, (t) => (t < 0.45 ? { pop: true } : s.mode === 'grind' ? steerBalance(s) : { grind: true }));
    expect(bails(e)).toEqual([]);
    expect(names(e)).toContain('50-50');
  });
  it('boardslides when turned across the rail', () => {
    const s = at(-6, 0, 1.6, 5);
    const e = run(s, 1, (t) => (t < 0.45 ? { pop: true } : { grind: true, steer: 1 }));
    expect(names(e)).toEqual(['Ollie', 'Boardslide']);
  });
  it('manuals earn points and end if you never balance', () => {
    const s = at(-20, 0, 30, 5);
    let first = 0;
    const e = run(s, 4, (t) => { if (!first && t > 0.1 && !s.manual) first = t; return { manual: true }; });
    expect(e.some((x) => x.type === 'hold')).toBe(true);
    expect(first).toBeGreaterThan(0.6);
    expect(first).toBeLessThan(3.5);
  });
});

describe('scoring', () => {
  it('multiplies, devalues repeats, banks after a pause, loses on bail', () => {
    const s = new Scoring();
    s.handle({ type: 'trick', name: 'Kickflip', points: 200 });
    s.handle({ type: 'trick', name: 'Ollie', points: 50 });
    expect(s.comboScore).toBe(500);
    for (let i = 0; i < 150; i++) s.step(DT, true);
    expect(s.total).toBe(500);
    s.handle({ type: 'trick', name: 'Kickflip', points: 200 });
    expect(s.comboScore).toBe(150);
    s.handle({ type: 'bail', reason: 'x' });
    for (let i = 0; i < 150; i++) s.step(DT, true);
    expect(s.total).toBe(500);
  });
});

describe('boost', () => {
  it('is much faster than pushing, up to its top speed', () => {
    const plain = at(-20, 0, 30, 5.5), fast = at(-20, 0, 30, 5.5);
    run(plain, 2, { push: true });
    const e = run(fast, 2, { push: true, boost: true });
    expect(fast.speed).toBeGreaterThan(plain.speed + 4);
    expect(fast.speed).toBeLessThan(12.5);
    expect(e.filter((x) => x.type === 'boost')).toHaveLength(1);
  });
  it('gets going from standstill', () => {
    const s = at(-20, 0, 30, 0);
    run(s, 1, { boost: true });
    expect(s.speed).toBeGreaterThan(4);
  });
  it('runs dry, cools down fully, and only then works again', () => {
    const s = at(-20, 0, 30, 0);
    const drive = (t: number, boost: boolean) => { let out: SkateEvent[] = []; for (let k = 0; k < t; k += 0.1) { s.place(new Vector3(-20, 0, 30), 0); out = out.concat(run(s, 0.1, { boost })); } return out; };
    s.step(DT, { ...idleInput(), boost: true });
    let used = 0;
    const saw: SkateEvent[] = [];
    while (!s.boostHot && used < 6) { s.pos.set(-20, 0, 30); s.step(DT, { ...idleInput(), boost: true }); saw.push(...s.events.splice(0)); used += DT; }
    expect(used).toBeCloseTo(3, 1);
    expect(saw.some((x) => x.type === 'boost-empty')).toBe(true);
    drive(3, false); // still cooling
    expect(s.boostHot).toBe(true);
    run(s, 0.2, { boost: true });
    expect(s.boosting).toBe(false);
    const ready = drive(3.2, false);
    expect(ready.some((x) => x.type === 'boost-ready')).toBe(true);
    expect(s.boost).toBe(1);
    expect(s.boostHot).toBe(false);
  });
  it('refills after a short use without cooling down first', () => {
    const s = at(-20, 0, 30, 3);
    run(s, 0.5, { boost: true });
    expect(s.boost).toBeCloseTo(1 - 0.5 / 3, 1);
    run(s, 0.1);
    run(s, 0.2, { boost: true });
    expect(s.boosting).toBe(true);
    run(s, 2.5, { brake: true });
    expect(s.boost).toBe(1);
  });
  it('does not start by itself when Shift is still held after a grind or jump', () => {
    const s = at(-20, 0, 30, 5);
    run(s, 0.3, { pop: true });
    for (let t = 0; t < 0.3 && s.mode !== 'air'; t += DT) s.step(DT, idleInput());
    expect(s.mode).toBe('air');
    run(s, 1.2, { grind: true, boost: true });
    expect(s.mode).toBe('ground');
    expect(s.boosting).toBe(false);
    expect(s.boost).toBe(1);
  });
});

describe('easy landings', () => {
  const easy = (...a: Parameters<typeof at>) => { const s = at(...a); s.easy = true; return s; };
  it('saves a late flip, a sideways spin and a held grab, and still scores them', () => {
    const late = run(easy(-20, 0, 30, 5), 1.8, popThen(0.5, (t) => ({ flip: Math.abs(t - 0.5) < DT ? 'Kickflip' : null })));
    expect(bails(late)).toEqual([]);
    expect(names(late)).toEqual(['Kickflip']);
    const across = easy(-20, 0, 30, 5), e = run(across, 1.8, popThen(0.5, (t) => ({ steer: t < 0.22 ? 1 : 0 })));
    expect(bails(e)).toEqual([]);
    expect(across.speed).toBeGreaterThan(3.5);
    const held = run(easy(-20, 0, 30, 5), 1.8, popThen(0.5, () => ({ grab: 'Indy' })));
    expect(bails(held)).toEqual([]);
    expect(names(held)).toEqual(['Indy']);
  });
  it('holds a manual and a grind without any balancing', () => {
    const m = easy(-20, 0, 34, 6), e = run(m, 3, { manual: true });
    expect(bails(e)).toEqual([]);
    expect(m.manual).toBe(true);
    const g = easy(-6, 0, 1.6, 5), f = run(g, 2.6, (t) => (t < 0.45 ? { pop: true } : { grind: true }));
    expect(bails(f)).toEqual([]);
    expect(names(f)).toEqual(['Ollie', '50-50']);
    expect(g.pos.z).toBeLessThan(-9);
  });
  it('rolls down stairs and lands on them', () => {
    const s = easy(-2, 0.9, 13, 3);
    expect(bails(run(s, 3))).toEqual([]);
    expect(s.pos.y).toBeLessThan(0.05);
    expect(bails(run(easy(-2, 0.9, 13, 3), 3, (t) => ({ pop: t < 0.2 })))).toEqual([]);
  });
  it('still falls after a hard crash into a wall, and only then', () => {
    expect(bails(run(at(-20, 0, 35, 6, Math.PI), 2))).toContain('Hit a wall');
    expect(bails(run(easy(-20, 0, 35, 6, Math.PI), 2))).toEqual([]);
    expect(bails(run(easy(-20, 0, 35, 11, Math.PI), 2))).toEqual(['Hit a wall']);
  });
  it('lands anything: 400 jumps with random buttons', () => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const flipsOf = ['Kickflip', 'Heelflip', 'Pop Shove-it'] as const, bad: string[] = [];
    let turned = 0;
    for (let n = 0; n < 400; n++) {
      const s = easy(-20, 0, 36, 2 + rnd() * 10), hold = 0.05 + rnd() * 0.45, steer = Math.round(rnd() * 2 - 1), stop = rnd() * 0.9;
      const when = rnd() * 0.6, flip = flipsOf[Math.floor(rnd() * 3)], grab = rnd() < 0.3 ? 'Melon' as const : null, again = rnd() * 0.6;
      let was = s.yaw;
      const e = run(s, 1.9, (t) => {
        const u = t - hold;
        if (s.mode === 'ground' && t > hold + 0.3) turned = Math.max(turned, Math.abs(Math.sin(s.yaw - was)));
        was = s.yaw;
        return u < 0 ? { pop: true } : { steer: u < stop ? steer : 0, flip: Math.abs(u - when) < DT || Math.abs(u - again) < DT ? flip : null, grab: u > when ? grab : null };
      });
      if (bails(e).length || s.mode === 'bail' || !Number.isFinite(s.pos.y)) bad.push(`${n} ${bails(e)}`);
    }
    expect(bad).toEqual([]);
    expect(turned).toBeLessThan(0.9); // never more than about 65 degrees of snap at touchdown
  });
});

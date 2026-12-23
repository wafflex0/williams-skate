import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { park } from '../../src/park';
import { Physics } from '../../src/physics';
import { idleInput, Skater } from '../../src/skater';

describe('a moving obstacle', () => {
  it('pushes the skater out and takes only the speed into it', async () => {
    const s = new Skater(await Physics.create(park));
    s.place(new Vector3(-20, 0, 30), 0);
    s.vel.set(1, 0, -3);
    s.blocked(0, 1, 0.2);
    expect(s.vel.toArray()).toEqual([1, 0, 0]);
    expect(s.pos.z).toBeCloseTo(30.2);
    s.vel.set(0, 0, 2);
    s.blocked(0, 1, 0);
    expect(s.vel.z).toBe(2); // already moving away
    s.step(1 / 120, idleInput());
    expect(s.mode).toBe('ground');
    s.bail('x');
    s.blocked(1, 0, 1);
    expect(s.pos.x).toBeCloseTo(-20, 0);
  });
});

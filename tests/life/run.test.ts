import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { clock, recallSound, remember, Run, RUN_SECONDS } from '../../src/life/run';
import { Sound, type Heard } from '../../src/life/sound';
import { Scoring } from '../../src/scoring';

const tick = (r: Run, s: Scoring, seconds: number) => { let over = false; for (let t = 0; t < seconds - 1e-9; t += 0.1) over = r.update(0.1, s) || over; return over; };

describe('timed run', () => {
  it('counts only what is scored in the two minutes and keeps the best', () => {
    const r = new Run(), s = new Scoring();
    s.total = 700;
    r.start(s);
    s.total += 300;
    expect(tick(r, s, RUN_SECONDS - 1)).toBe(false);
    expect(r.score).toBe(300);
    expect(tick(r, s, 2)).toBe(true);
    expect([r.state, r.best, r.record]).toEqual(['over', 300, true]);
    r.start(s);
    s.total += 100;
    tick(r, s, RUN_SECONDS + 1);
    expect([r.score, r.best, r.record]).toEqual([100, 300, false]);
  });
  it('lets the last combo finish, but not for ever', () => {
    const r = new Run(), s = new Scoring();
    r.start(s);
    s.handle({ type: 'trick', name: 'Ollie', points: 50 });
    expect(tick(r, s, RUN_SECONDS + 1)).toBe(false);
    expect(r.state).toBe('last');
    for (let i = 0; i < 130; i++) s.step(0.01, true);
    expect(tick(r, s, 0.3)).toBe(true);
    expect(r.score).toBe(50);
    r.start(s);
    s.handle({ type: 'trick', name: 'Ollie', points: 50 });
    expect(tick(r, s, RUN_SECONDS + 11)).toBe(true);
  });
  it('a bail scores nothing', () => {
    const r = new Run(), s = new Scoring();
    r.start(s);
    s.handle({ type: 'trick', name: 'Kickflip', points: 150 });
    s.handle({ type: 'bail', reason: 'Bumped into a student' });
    tick(r, s, RUN_SECONDS + 1);
    expect(r.score).toBe(0);
  });
  it('survives storage that is missing, blocked or full of rubbish', () => {
    expect(() => remember('a', 'b')).not.toThrow(); // no localStorage in this test at all
    const g = globalThis as { localStorage?: unknown }, old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const use = (v: unknown) => Object.defineProperty(globalThis, 'localStorage', { value: v, configurable: true });
    use({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } });
    expect(new Run().best).toBe(0);
    expect(() => remember('a', 'b')).not.toThrow();
    expect(recallSound()).toEqual({});
    use({ getItem: () => '{"volume":7,"muted":"x"', setItem() {} });
    expect(new Run().best).toBe(0);
    expect(recallSound()).toEqual({});
    if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete g.localStorage;
  });
  it('shows the time', () => { expect([clock(120), clock(59.2), clock(0)]).toEqual(['2:00', '1:00', '0:00']); });
});

describe('sound', () => {
  it('makes nothing before a click', () => {
    const s = new Sound(null), k = { pos: new Vector3(), vel: new Vector3(), mode: 'ground', surface: 'asphalt', pushPhase: 0, rail: null } as unknown as Heard;
    expect(() => { s.event({ type: 'pop' }, k); s.update(0.02, k, [], [], 0, { x: 0, z: 0, rx: 1, rz: 0 }); s.toll(3, { x: 0, z: 0, rx: 1, rz: 0 }); s.unlock(); }).not.toThrow();
    expect(s.started).toBe(false);
  });
});

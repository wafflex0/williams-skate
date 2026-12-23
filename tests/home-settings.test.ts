import { beforeEach, describe, expect, it } from 'vitest';
import { clock, Run, RUN_SECONDS } from '../src/home/run';
import { DEFAULTS, loadSettings, saveSettings, volumesOf } from '../src/home/store';
import { Scoring } from '../src/scoring';

const store = new Map<string, string>();
let blocked = false;
const guard = <T>(f: () => T) => { if (blocked) throw new Error('storage blocked'); return f(); };
Object.assign(globalThis, { localStorage: { getItem: (k: string) => guard(() => store.get(k) ?? null), setItem: (k: string, v: string) => guard(() => { store.set(k, v); }) } });
beforeEach(() => { store.clear(); blocked = false; });

describe('saved settings', () => {
  it('come back as they were left', () => {
    saveSettings({ camera: 1.3, stance: 'goofy', speed: false });
    expect(loadSettings()).toEqual({ camera: 1.3, stance: 'goofy', speed: false });
  });
  it('fall back when missing, broken, out of range or blocked', () => {
    expect(loadSettings()).toEqual(DEFAULTS);
    for (const bad of ['{', 'null', '7', '{"camera":99,"stance":1,"speed":"yes"}']) { store.set('williams-skate-settings', bad); expect(loadSettings(), bad).toEqual(DEFAULTS); }
    blocked = true;
    expect(() => saveSettings(DEFAULTS)).not.toThrow();
    expect(loadSettings()).toEqual(DEFAULTS);
  });
  it('offers the volumes the sound part has, and none without it', () => {
    expect(volumesOf(undefined)).toEqual([]);
    const v: Record<string, number> = { master: 0.8, music: 0.3 };
    const list = volumesOf({ names: ['master', 'music'], ranges: { music: [0, 0.5] }, get: (n) => v[n], set: (n, x) => { v[n] = x; } });
    expect(list.map((q) => [q.label, q.min, q.max, q.get()])).toEqual([['Master', 0, 1, 0.8], ['Music', 0, 0.5, 0.3]]);
    list[0].set(0.1);
    expect(v.master).toBe(0.1);
  });
});

describe('timed run', () => {
  const tally = { total: 500, multiplier: 0 };
  it('counts only its own points and keeps the best', () => {
    const r = new Run(), t = { ...tally };
    r.start(t);
    r.update(60, t);
    t.total += 900;
    expect(r.update(59, t)).toBe(false);
    expect(r.update(2, t)).toBe(true);
    expect([r.state, r.score, r.record, r.best]).toEqual(['over', 900, true, 900]);
    expect(new Run().best).toBe(900);
    r.start(t);
    expect(r.update(RUN_SECONDS + 1, t)).toBe(true);
    expect([r.score, r.record, r.best]).toEqual([0, false, 900]);
  });
  it('lets the last combo finish, but not for ever', () => {
    const r = new Run(), t = { total: 0, multiplier: 2 };
    r.start(t);
    expect(r.update(RUN_SECONDS, t)).toBe(false);
    expect(r.state).toBe('last');
    t.multiplier = 0; t.total = 300;
    expect(r.update(0.1, t)).toBe(true);
    expect(r.score).toBe(300);
    t.multiplier = 1; r.start(t); r.update(RUN_SECONDS, t);
    expect(r.update(11, t)).toBe(true);
  });
  it('starts each game with fresh tricks', () => {
    const s = new Scoring(), land = () => { s.handle({ type: 'trick', name: 'Kickflip', points: 200 }); s.step(2, true); };
    land(); land();
    expect(s.total).toBe(350);
    s.fresh(); land();
    expect([s.total, s.best]).toEqual([200, 200]);
  });
  it('shows the time', () => { expect([clock(120), clock(59.2), clock(0)]).toEqual(['2:00', '1:00', '0:00']); });
});

import { describe, expect, it } from 'vitest';
import { LOOP_LEVEL, recipes, render, soundNames } from '../src/sound/bank';
import { peak, rms } from '../src/sound/dsp';
import { Ears } from '../src/sound/mixer';
import { sane, soundSettings } from '../src/sound/settings';

const mean = (d: Float32Array) => d.reduce((a, x) => a + x, 0) / d.length;

describe('sound bank', () => {
  it('makes every sound clean: finite, level, no offset', () => {
    for (const n of soundNames) for (let v = 0; v < recipes[n].n; v++) {
      const t = render(n, v);
      for (const d of t.channels) {
        expect(d.every(Number.isFinite), n).toBe(true);
        expect(peak(d), n).toBeLessThanOrEqual(1);
        expect(Math.abs(mean(d)), n).toBeLessThan(0.01);
        if (t.loop) expect(rms(d), n).toBeGreaterThan(LOOP_LEVEL * 0.85);
        else {
          expect(peak(d), n).toBeCloseTo(0.9, 3);
          expect(Math.abs(d[0]), n).toBeLessThan(0.01);
          expect(Math.abs(d[d.length - 1]), n).toBeLessThan(0.01);
        }
      }
    }
  }, 60_000);
  it('loops without a click: the join is no rougher than the rest', () => {
    for (const n of soundNames) {
      const t = render(n);
      if (!t.loop) continue;
      for (const d of t.channels) {
        const at = (i: number) => d[(i + d.length) % d.length];
        const bend = (i: number) => Math.abs(at(i + 1) - 2 * at(i) + at(i - 1));
        let all = 0;
        for (let i = 0; i < d.length; i++) all = Math.max(all, bend(i));
        expect(Math.max(bend(-1), bend(0)), n).toBeLessThan(all * 0.8);
        // and no dip or bump in loudness around it
        const w = Math.round(t.rate * 0.2);
        let s = 0;
        for (let i = -w; i < w; i++) s += at(i) ** 2;
        const here = Math.sqrt(s / (2 * w));
        expect(here, n).toBeGreaterThan(LOOP_LEVEL * 0.2);
        expect(here, n).toBeLessThan(LOOP_LEVEL * 2.2);
      }
    }
  }, 60_000);
  it('has several different takes of what is heard often', () => {
    for (const n of ['pop', 'land', 'catch', 'push', 'joint', 'knock', 'foot'] as const) {
      expect(recipes[n].n).toBeGreaterThan(3);
      expect(render(n, 0).channels[0]).not.toEqual(render(n, 1).channels[0]);
      expect(render(n, 1).channels[0]).toEqual(render(n, 1).channels[0]); // the same at every visit
    }
  });
});

describe('ears', () => {
  const e = new Ears();
  // a camera at 10, 2, 5 that looks along -x: its right is -z
  e.from([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 10, 2, 5, 1]);
  it('hears sides, distance and what is behind', () => {
    expect(e.hear(10, 2, -5, 4).pan).toBeGreaterThan(0.4);
    expect(e.hear(10, 2, 15, 4).pan).toBeLessThan(-0.4);
    const ahead = { ...e.hear(-10, 2, 5, 4) }, behind = { ...e.hear(30, 2, 5, 4) };
    expect(ahead.pan).toBeCloseTo(0);
    expect(ahead.gain).toBeCloseTo(0.2);
    expect(behind.gain).toBeLessThan(ahead.gain);
    expect(behind.cut).toBeLessThan(ahead.cut);
    expect(e.hear(9, 2, 5, 4).gain).toBe(1);
  });
});

describe('sound settings', () => {
  it('ignores nonsense from storage', () => {
    expect(sane(null)).toEqual(soundSettings.defaults);
    expect(sane({ master: 7, board: -1, world: 'loud', music: NaN, muted: 1, other: 2 })).toEqual({ ...soundSettings.defaults, master: 1, board: 0 });
  });
  it('tells listeners, and music is off to begin with', () => {
    let seen = 0;
    const stop = soundSettings.onChange((v) => { seen = v.board; });
    expect(soundSettings.get('musicOn')).toBe(false);
    soundSettings.set('board', 0.3);
    expect(seen).toBe(0.3);
    expect(soundSettings.toggleMute()).toBe(true);
    expect(soundSettings.toggleMute()).toBe(false);
    stop();
    soundSettings.set('board', soundSettings.defaults.board);
    expect(seen).toBe(0.3);
  });
});

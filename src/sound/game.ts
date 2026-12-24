import type { Mixer } from './mixer';

/** Steps of a five-note scale, so that anything after anything sounds right. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const pitch = (steps: number) => 2 ** (steps / 12);

/** Scores as the game keeps them. `Scoring` fits. */
export interface Score { readonly total: number; readonly combo: { readonly length: number } }

/** Small wooden and plucked sounds for tricks, menus and the timed run. */
export class GameSounds {
  private combo = 0; private total = -1; private left: number | null = null; private ended = -9;
  constructor(private readonly m: Mixer) {}

  private pluck(step: number, gain: number, after = 0, cut = 3200) {
    this.m.play('pluck', 'game', gain, { rate: pitch(SCALE[Math.min(step, SCALE.length - 1)] - 5), at: this.m.ctx.currentTime + after, cut, rank: 3, vary: 0.003 });
  }

  /** Follows the score. Each trick added to a combo is a step higher; banking it settles back down. */
  score(s: Score) {
    const n = s.combo.length;
    if (n > this.combo) this.pluck(n - 1, 0.055, 0.05);
    if (this.total >= 0 && s.total > this.total) {
      const big = Math.min(3, Math.floor(Math.log10(1 + (s.total - this.total) / 100))); // more notes for more points
      for (let i = 0; i <= 1 + big; i++) this.pluck(i * 2, 0.075, i * 0.075);
    }
    this.total = s.total; this.combo = n;
  }
  /** Seconds left in a timed run, or null outside one. Counts down the last ten. */
  clock(left: number | null) {
    const was = this.left;
    this.left = left;
    if (left === null) return;
    if (was === null) { if (left > 0) this.event('run-start'); return; }
    const s = Math.ceil(left);
    if (s <= 10 && s > 0 && s < Math.ceil(was)) this.m.play('block', 'game', 0.09 + (10 - s) * 0.009, { rate: s <= 3 ? 1.19 : 1, take: s % 2, vary: 0.004, rank: 4 });
    if (left <= 0 && was > 0) this.event('run-end');
  }
  event(name: string) {
    const m = this.m, now = m.ctx.currentTime;
    if (name === 'bail') { if (this.combo) { this.pluck(2, 0.05, 0.25, 900); this.pluck(0, 0.05, 0.4, 700); } } // the combo slips away
    else if (name === 'menu' || name === 'click') m.play('tap', 'game', 0.16, { rank: 3 });
    else if (name === 'hover') m.play('tap', 'game', 0.05, { rate: 1.3, cut: 3000, rank: 2 });
    else if (name === 'back') m.play('tap', 'game', 0.13, { rate: 0.8, rank: 3 });
    else if (name === 'boost') { this.pluck(3, 0.05, 0, 2200); this.pluck(5, 0.06, 0.06, 2600); }
    else if (name === 'boost-empty') { this.pluck(2, 0.05, 0, 1100); this.pluck(0, 0.05, 0.1, 800); }
    else if (name === 'boost-ready') this.pluck(7, 0.06, 0, 3000);
    else if (name === 'run-start') { // counted in
      for (let i = 0; i < 3; i++) m.play('block', 'game', 0.13, { at: now + i * 0.16, take: 0, rate: i === 2 ? 1.34 : 1, vary: 0, rank: 4 });
      this.pluck(5, 0.08, 0.34);
    } else if (name === 'run-end' && now - this.ended > 1) {
      this.ended = now;
      for (let i = 0; i < 4; i++) this.pluck([0, 2, 3, 5][i], 0.1, i * 0.05, 2600);
      m.play('bell', 'game', 0.06, { rate: 1, cut: 1800, length: 4, rank: 4, vary: 0 });
    }
  }
}

import type { SkateEvent } from './skater';

export interface ComboLine { name: string; points: number }

const BANK_DELAY = 1.1;
const repeatScale = [1, 0.75, 0.5, 0.25, 0.1];

/** Combo rules: (sum of trick points) x (number of tricks). A bail loses it all. */
export class Scoring {
  total = 0;
  best = 0;
  combo: ComboLine[] = [];
  message = '';
  private hold: ComboLine | null = null;
  private quiet = 0;
  private used = new Map<string, number>();

  get base() { return Math.round(this.combo.reduce((s, c) => s + c.points, 0)); }
  get multiplier() { return this.combo.length; }
  get comboScore() { return this.base * this.multiplier; }

  handle(e: SkateEvent) {
    if (e.type === 'trick') {
      this.quiet = 0;
      this.hold = null;
      const line = { name: e.name, points: e.points * this.repeat(e.name) };
      this.combo.push(line);
      // 50-50s and boardslides arrive as a zero-point trick, then earn while held
      if (e.points === 0) this.hold = line;
    } else if (e.type === 'hold') {
      this.quiet = 0;
      if (!this.hold || this.hold.name !== e.name) {
        this.hold = { name: e.name, points: 40 * this.repeat(e.name) };
        this.combo.push(this.hold);
      }
      this.hold.points += e.points;
    } else if (e.type === 'land') {
      this.quiet = 0;
      this.hold = null;
      this.message = e.clean ? '' : 'Sketchy';
    } else if (e.type === 'bail') {
      this.combo = [];
      this.hold = null;
      this.message = e.reason;
    } else if (e.type === 'respawn') {
      this.combo = [];
      this.hold = null;
      this.message = '';
    } else if (e.type === 'pop') this.hold = null;
  }

  /** Call every step. `rolling` is true when just riding, with no trick in progress. */
  step(dt: number, rolling: boolean) {
    if (!rolling || !this.combo.length) { if (!rolling) this.quiet = 0; return; }
    this.quiet += dt;
    if (this.quiet < BANK_DELAY) return;
    const score = this.comboScore;
    this.total += score;
    this.best = Math.max(this.best, score);
    this.combo = [];
    this.hold = null;
    this.message = `Landed +${score.toLocaleString('en-US')}`;
  }

  /** A new game: no points, and no trick has been done yet. The best combo stays. */
  fresh() { this.total = 0; this.combo = []; this.hold = null; this.message = ''; this.used.clear(); }

  private repeat(name: string) {
    const n = this.used.get(name) ?? 0;
    this.used.set(name, n + 1);
    return repeatScale[Math.min(n, repeatScale.length - 1)];
  }
}

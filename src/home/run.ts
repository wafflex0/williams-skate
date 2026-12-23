import { recall, remember } from './store';

export const RUN_SECONDS = 120;
const KEY = 'williams-skate-run-best', OVERTIME = 10;
/** What a run needs to know from the scoring. */
export interface Tally { total: number; readonly multiplier: number }

/** Two minutes on the clock. A combo still going when time runs out may finish, for ten seconds at most. */
export class Run {
  state: 'free' | 'running' | 'last' | 'over' = 'free';
  left = RUN_SECONDS;
  score = 0;
  best = Math.max(0, Number(recall(KEY)) || 0);
  /** The last run beat the best. */
  record = false;
  private from = 0;
  private extra = 0;

  get on() { return this.state === 'running' || this.state === 'last'; }
  start(t: Tally) { this.state = 'running'; this.left = RUN_SECONDS; this.score = this.extra = 0; this.from = t.total; this.record = false; }
  stop() { this.state = 'free'; }
  /** Returns true in the moment the run ends. */
  update(dt: number, t: Tally): boolean {
    if (!this.on) return false;
    this.score = t.total - this.from;
    if (this.state === 'running') {
      this.left = Math.max(0, this.left - dt);
      if (this.left > 0) return false;
      this.state = 'last';
      dt = 0;
    }
    this.extra += dt;
    if (t.multiplier > 0 && this.extra < OVERTIME) return false;
    this.state = 'over';
    this.record = this.score > this.best;
    if (this.record) { this.best = this.score; remember(KEY, String(this.best)); }
    return true;
  }
}
export const clock = (s: number) => { const n = Math.ceil(s); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

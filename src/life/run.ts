export const RUN_SECONDS = 120;
const KEY = 'williams-skate-run-best', SETTINGS = 'williams-skate-sound';

/** Browser storage that may be blocked or full; the game goes on without it. */
export function remember(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }
export function recall(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
export const recallSound = (): { volume?: number; muted?: boolean } => {
  try {
    const s = JSON.parse(recall(SETTINGS) ?? '{}') as { volume?: unknown; muted?: unknown };
    return { ...(typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? { volume: s.volume } : {}), ...(typeof s.muted === 'boolean' ? { muted: s.muted } : {}) };
  } catch { return {}; }
};
export const rememberSound = (s: { volume: number; muted: boolean }) => remember(SETTINGS, JSON.stringify(s));

/** What a run needs from the scoring. */
export interface Tally { total: number; readonly multiplier: number }

/**
 * Two minutes on the clock. A combo still going when time runs out may finish, as long as it lasts
 * no more than ten seconds; then the run is over and the best score is kept.
 */
export class Run {
  state: 'free' | 'running' | 'last' | 'over' = 'free';
  left = RUN_SECONDS;
  score = 0;
  best = Math.max(0, Number(recall(KEY)) || 0);
  record = false;
  private from = 0;
  private extra = 0;

  start(t: Tally) { this.state = 'running'; this.left = RUN_SECONDS; this.score = 0; this.from = t.total; this.extra = 0; this.record = false; }
  stop() { this.state = 'free'; }
  /** Returns true in the moment the run ends. */
  update(dt: number, t: Tally): boolean {
    if (this.state !== 'running' && this.state !== 'last') return false;
    this.score = t.total - this.from;
    if (this.state === 'running') {
      this.left = Math.max(0, this.left - dt);
      if (this.left > 0) return false;
      this.state = 'last';
    }
    this.extra += dt;
    if (t.multiplier > 0 && this.extra < 10) return false;
    this.state = 'over';
    this.record = this.score > this.best;
    if (this.record) { this.best = this.score; remember(KEY, String(this.best)); }
    return true;
  }
}
export const clock = (s: number) => { const n = Math.ceil(s); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

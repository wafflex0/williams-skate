/** Small repeatable random numbers, so a run can be replayed in a test. */
export class Random {
  constructor(private seed = 20231) {}
  next(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  chance(p: number) { return this.next() < p; }
  int(n: number) { return Math.min(n - 1, Math.floor(this.next() * n)); }
}
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const approach = (x: number, to: number, step: number) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

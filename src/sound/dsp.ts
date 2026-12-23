/** Small signal tools used to make every sound of the game before play starts. Plain arrays, no browser needed. */

export type Signal = Float32Array;
export type Kind = 'low' | 'high' | 'band' | 'peak';

/** Repeatable random numbers. */
export class Rng {
  constructor(private s = 1) {}
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  /** `x`, give or take this share of it. */
  near(x: number, share: number) { return x * this.range(1 - share, 1 + share); }
  int(n: number) { return Math.floor(this.next() * n); }
}

export const silence = (seconds: number, rate: number): Signal => new Float32Array(Math.round(seconds * rate));
export function noise(seconds: number, rate: number, r: Rng): Signal {
  const d = silence(seconds, rate);
  for (let i = 0; i < d.length; i++) d[i] = r.next() * 2 - 1;
  return d;
}

/** Second-order filter, in place. `db` is only for 'peak'. */
export function filter(d: Signal, rate: number, kind: Kind, hz: number, q = 0.707, db = 0): Signal {
  const w = (2 * Math.PI * Math.min(hz, rate * 0.47)) / rate, c = Math.cos(w), a = Math.sin(w) / (2 * q), g = 10 ** (db / 40);
  let b0: number, b1: number, b2: number, a0 = 1 + a, a2 = 1 - a;
  if (kind === 'low') { b1 = 1 - c; b0 = b2 = b1 / 2; }
  else if (kind === 'high') { b1 = -1 - c; b0 = b2 = -b1 / 2; }
  else if (kind === 'band') { b0 = a; b1 = 0; b2 = -a; }
  else { b0 = 1 + a * g; b1 = -2 * c; b2 = 1 - a * g; a0 = 1 + a / g; a2 = 1 - a / g; }
  const a1 = (-2 * c) / a0;
  b0 /= a0; b1 /= a0; b2 /= a0; a2 /= a0;
  for (let i = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; i < d.length; i++) {
    const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    d[i] = y;
  }
  return d;
}

export function mix(into: Signal, from: Signal, gain = 1, at = 0): Signal {
  for (let i = 0, n = Math.min(from.length, into.length - at); i < n; i++) into[at + i] += from[i] * gain;
  return into;
}
/** Multiplies by a function of time in seconds. */
export function shape(d: Signal, rate: number, f: (t: number) => number): Signal {
  for (let i = 0; i < d.length; i++) d[i] *= f(i / rate);
  return d;
}
/** Slow wandering between 0 and 1, about `hz` changes a second. */
export function wander(seconds: number, rate: number, hz: number, r: Rng): Signal {
  const d = silence(seconds, rate), step = rate / hz;
  let a = r.next(), b = r.next();
  for (let i = 0, t = 0; i < d.length; i++) {
    d[i] = a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * t));
    if ((t += 1 / step) >= 1) { t -= 1; a = b; b = r.next(); }
  }
  return d;
}
export function times(d: Signal, by: Signal, floor = 0, power = 1): Signal {
  for (let i = 0; i < d.length; i++) d[i] *= floor + (1 - floor) * (power === 1 ? by[i] : by[i] ** power);
  return d;
}

/** Hertz, seconds to fall to a third, loudness. */
export type Mode = readonly [number, number, number];
/** Something struck: its ways of ringing, each a dying sine. `spread` makes every strike a little different. */
export function strike(d: Signal, rate: number, at: number, loud: number, modes: readonly Mode[], r: Rng, spread = 0.05) {
  const from = Math.round(at * rate);
  for (const [hz, tau, amp] of modes) {
    const w = (2 * Math.PI * r.near(hz, spread)) / rate, fall = Math.exp(-1 / (r.near(tau, 0.2) * rate)), rise = 1 - Math.exp(-1 / (0.00025 * rate));
    const n = Math.min(d.length - from, Math.round(tau * rate * 8));
    let e = loud * amp * r.range(0.6, 1.3), up = 0, p = r.range(0, 0.6);
    for (let i = 0; i < n; i++) { up += (1 - up) * rise; d[from + i] += Math.sin(p) * e * up; p += w; e *= fall; }
  }
}
/** A short burst of filtered noise: a scrape, a crack, a slap. */
export function burst(d: Signal, rate: number, at: number, loud: number, tau: number, kind: Kind, hz: number, q: number, r: Rng) {
  const n = noise(tau * 7, rate, r);
  filter(n, rate, kind, hz, q);
  let e = loud;
  const fall = Math.exp(-1 / (tau * rate)), rise = rate * 0.0004;
  for (let i = 0; i < n.length; i++) { n[i] *= e * Math.min(1, i / rise); e *= fall; }
  mix(d, n, 1, Math.round(at * rate));
}
/** Random grains, about `density` a second, some much stronger than others. The grit in a rough surface. */
export function grains(seconds: number, rate: number, density: number, r: Rng, tail = 3): Signal {
  const d = silence(seconds, rate), chance = density / rate;
  for (let i = 0; i < d.length; i++) if (r.next() < chance) d[i] = (r.next() < 0.5 ? -1 : 1) * r.next() ** tail;
  return d;
}

/** Cuts to `seconds`, folding what comes after over the beginning, so that the end runs on into the start. */
export function seamless(d: Signal, rate: number, seconds: number): Signal {
  const n = Math.round(seconds * rate), fade = d.length - n, out = d.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const a = ((i + 0.5) / fade) * Math.PI / 2;
    out[i] = d[i] * Math.sin(a) + d[n + i] * Math.cos(a);
  }
  return out;
}
export const rms = (d: Signal) => { let s = 0; for (const x of d) s += x * x; return Math.sqrt(s / d.length); };
export const peak = (d: Signal) => { let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); return m; };
export function scale(d: Signal, by: number): Signal { for (let i = 0; i < d.length; i++) d[i] *= by; return d; }
/** Gently flattens peaks above about 0.7 of full scale. */
export function soften(d: Signal): Signal {
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > 0.7) d[i] = Math.sign(d[i]) * (0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); }
  return d;
}

import { burst, filter, grains, mix, noise, peak, Rng, rms, scale, seamless, shape, silence, soften, strike, times, wander, type Mode, type Signal } from './dsp';

/**
 * Every sound, made from scratch: bodies that ring when struck, grit, and filtered noise.
 * Rolling loops are recordings of the *road*: eight seconds at REF metres a second. Played faster or
 * slower they give the wheel what it would feel at that speed; the board's own ring is added live.
 */
export const REF = 4;
/** How loud a loop is on average, before the mixer. Single sounds instead peak at 0.9. */
export const LOOP_LEVEL = 0.1;

interface Recipe {
  /** Samples a second. */
  rate: number;
  /** How many different versions. */
  n: number;
  /** Loops are this many seconds long. */
  loop?: number;
  /** Pressed against a soft ceiling this hard, which gives a blow its weight. */
  drive?: number;
  make(r: Rng, rate: number, version: number): Signal | [Signal, Signal];
}
const HI = 44100, LO = 22050, EDGE = 0.35;

// ---- what things are made of
/** A maple deck held by two trucks. */
const DECK: Mode[] = [[165, 0.05, 0.7], [305, 0.04, 0.85], [480, 0.034, 0.8], [770, 0.025, 0.65], [1190, 0.018, 0.5], [1760, 0.013, 0.4], [2650, 0.009, 0.28]];
/** Aluminium trucks, axle nuts and bearings. */
const TRUCK: Mode[] = [[1480, 0.02, 0.22], [2360, 0.026, 0.36], [3450, 0.022, 0.34], [4720, 0.018, 0.22], [6350, 0.012, 0.14]];
const URETHANE: Mode[] = [[108, 0.03, 1], [215, 0.022, 0.6], [390, 0.014, 0.35]];
/** A steel tube on posts: a free bar's overtones. */
const TUBE: Mode[] = [[395, 0.2, 0.32], [1089, 0.16, 0.5], [2134, 0.11, 0.45], [3528, 0.07, 0.3], [5270, 0.045, 0.18]];
const STONE: Mode[] = [[230, 0.02, 0.6], [640, 0.012, 0.6], [1420, 0.008, 0.4]];
const HOLLOW: Mode[] = [[92, 0.09, 1], [148, 0.08, 0.8], [236, 0.055, 0.55], [410, 0.03, 0.3]];
const BODY: Mode[] = [[62, 0.06, 1], [104, 0.045, 0.7], [170, 0.03, 0.35]];

const loopOf = (seconds: number, f: (s: number, r: Rng, rate: number) => Signal) => (r: Rng, rate: number) => seamless(f(seconds + EDGE, r, rate), rate, seconds);

/** Wheels meeting the ground: two axles, a moment apart. */
function wheelsDown(d: Signal, rate: number, r: Rng, body: readonly Mode[], hard: number) {
  const first = 0.002, second = first + r.range(0.007, 0.026);
  for (const [at, k] of [[first, 1], [second, r.range(0.6, 0.95)]]) {
    burst(d, rate, at, 1.5 * k * hard, 0.006, 'low', 2100, 0.7, r);
    burst(d, rate, at, 0.5 * k * hard, 0.0025, 'high', 2600, 0.7, r);
    strike(d, rate, at, 0.5 * k, URETHANE, r, 0.08);
    strike(d, rate, at, 0.3 * k, body, r);
    strike(d, rate, at, 0.24 * k * hard, TRUCK, r);
  }
  // the trucks settle
  for (let i = 0, t = second + 0.02; i < 5; i++, t += r.range(0.009, 0.026)) strike(d, rate, t, (0.11 * hard) / (1 + i), TRUCK, r, 0.1);
}
/** A shoe dragged over something rough. */
function scuff(seconds: number, rate: number, r: Rng, lo: number, hi: number, grit: number): Signal {
  const d = mix(noise(seconds, rate, r), grains(seconds, rate, 1400, r), grit);
  const low = filter(d.slice(), rate, 'band', lo, 0.8), top = filter(d, rate, 'band', hi, 0.7);
  mix(low, top, 0.55);
  times(low, wander(seconds, rate, 75, r), 0.25);
  const up = r.range(0.1, 0.22);
  return shape(low, rate, (t) => { const x = t / seconds; return x < up ? (x / up) ** 1.4 : ((1 - x) / (1 - up)) ** 1.7; });
}
/** Noise through narrow resonances that come and go on their own: something sliding on something that rings. */
function slide(seconds: number, rate: number, r: Rng, rings: readonly (readonly [number, number, number])[], chatter: number, floor: number): Signal {
  const out = silence(seconds, rate), src = mix(noise(seconds, rate, r), grains(seconds, rate, 900, r), 2.2);
  times(src, wander(seconds, rate, chatter, r), floor, 1.5);
  for (const [hz, q, amp] of rings) {
    const v = filter(src.slice(), rate, 'band', hz, q);
    times(v, wander(seconds, rate, r.range(5, 13), r), 0.35);
    mix(out, v, amp * Math.sqrt(q));
  }
  return out;
}
/** A whistled note that moves between pitches, for birds. `pts` are [seconds, hertz, loudness]. */
function whistle(d: Signal, rate: number, at: number, pts: readonly (readonly [number, number, number])[], overtone = 0.06) {
  let p = 0;
  const end = pts[pts.length - 1][0], from = Math.round(at * rate);
  for (let i = 0, k = 0; i < end * rate && from + i < d.length; i++) {
    const t = i / rate;
    while (k < pts.length - 2 && t > pts[k + 1][0]) k++;
    const [t0, f0, a0] = pts[k], [t1, f1, a1] = pts[k + 1], u = Math.min(1, (t - t0) / (t1 - t0)), s = u * u * (3 - 2 * u);
    p += (2 * Math.PI * (f0 + (f1 - f0) * s)) / rate;
    d[from + i] += (Math.sin(p) + overtone * Math.sin(2 * p)) * (a0 + (a1 - a0) * s);
  }
}
/** A rough voice: many overtones shaped by the throat. For jays and crows. */
function croak(d: Signal, rate: number, at: number, seconds: number, f0: number, f1: number, throat: number, q: number, rough: number, r: Rng) {
  const v = silence(seconds, rate), w = wander(seconds, rate, 90, r);
  let p = 0;
  for (let i = 0; i < v.length; i++) {
    const u = i / v.length;
    p += (f0 + (f1 - f0) * u) * (1 + (w[i] - 0.5) * rough) / rate;
    v[i] = ((p % 1) * 2 - 1) * Math.sin(Math.PI * u ** 0.6) + (r.next() - 0.5) * rough * 1.5 * Math.sin(Math.PI * u);
  }
  mix(d, filter(filter(v.slice(), rate, 'band', throat, q), rate, 'high', f0), 1, Math.round(at * rate));
  mix(d, filter(v, rate, 'band', throat * 1.75, q * 1.4), 0.5, Math.round(at * rate));
}
/** Soft keys for the music: a tine and its tone bar. */
function keys(hz: number, seconds: number, rate: number): Signal {
  const d = silence(seconds, rate);
  for (let i = 0; i < d.length; i++) {
    const t = i / rate, w = 2 * Math.PI * hz * t, bark = 1.5 * Math.exp(-t * 3.2) + 0.12;
    d[i] = (Math.sin(w + bark * Math.sin(w)) * 0.8 + Math.sin(w * 7.01) * 0.09 * Math.exp(-t * 14)) * Math.exp(-t * 1.25) * Math.min(1, t / 0.004) * Math.min(1, (seconds - t) / 0.2);
  }
  return d;
}

const VOICES = 8;
/** Talk too far off to follow: buzzing pitch through two vowel-like resonances, in syllables and pauses. */
function talk(seconds: number, r: Rng, rate: number): Signal {
  const out = silence(seconds, rate);
  for (let v = 0; v < VOICES; v++) {
    const base = v % 2 ? r.range(170, 225) : r.range(98, 138);
    let p = 0, loud = 0, want = 0, next = 0, k1 = 0, k2 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0, pitch = base, now = base, on = r.next() < 0.5;
    const near = r.range(0.35, 1);
    for (let i = 0; i < out.length; i++) {
      if (i >= next) {
        next = i + rate * r.range(0.08, 0.23);
        if (r.next() < (on ? 0.07 : 0.05)) on = !on;
        want = on && r.next() > 0.22 ? r.range(0.4, 1) : 0;
        k1 = 2 * Math.cos((2 * Math.PI * r.range(320, 760)) / rate) * 0.985;
        k2 = 2 * Math.cos((2 * Math.PI * r.range(950, 1900)) / rate) * 0.978;
        pitch = base * r.range(0.86, 1.2);
      }
      loud += (want - loud) * 0.0012; now += (pitch - now) * 0.0006;
      p = (p + now / rate) % 1;
      const x = ((p * 2 - 1) * 0.8 + (r.next() - 0.5) * 0.5) * loud * near;
      const y1 = x + k1 * a1 - 0.97 * b1; b1 = a1; a1 = y1;
      const y2 = x + k2 * a2 - 0.956 * b2; b2 = a2; a2 = y2;
      out[i] += y1 + y2 * 0.55;
    }
  }
  return filter(out, rate, 'low', 2400);
}

export const recipes = {
  // ---- the road under the wheels
  asphalt: { rate: HI, n: 1, loop: 8, make: loopOf(8, (s, r, rate) => {
    const d = filter(grains(s, rate, 2200, r, 4), rate, 'low', 2300, 0.6);
    mix(d, filter(noise(s, rate, r), rate, 'low', 3600, 0.5), 0.05);
    mix(d, filter(grains(s, rate, 60, r, 2), rate, 'low', 700, 0.8), 1.1); // loose stones
    return times(filter(d, rate, 'peak', 520, 0.8, 5), wander(s, rate, 7, r), 0.5); // worn and rough patches
  }) },
  concrete: { rate: HI, n: 1, loop: 8, make: loopOf(8, (s, r, rate) => {
    const d = filter(noise(s, rate, r), rate, 'low', 850, 0.5);
    mix(d, filter(noise(s, rate, r), rate, 'band', 2600, 0.6), 0.16);
    return times(mix(d, filter(grains(s, rate, 14, r, 2), rate, 'low', 1200, 0.7), 0.7), wander(s, rate, 4, r), 0.7);
  }) },
  brick: { rate: HI, n: 1, loop: 8, make: loopOf(8, (s, r, rate) => {
    const d = filter(grains(s, rate, 2600, r, 4), rate, 'low', 1500, 0.6);
    scale(d, 0.45);
    // a brick every ten centimetres, felt by each axle, none quite level
    for (let x = 0.02; x < s - 0.05; x += r.range(0.092, 0.108) / REF) for (const late of [0, 0.0115]) {
      const k = 0.35 + r.next() ** 2;
      burst(d, rate, x + late, 0.75 * k, 0.0022, 'low', 1900, 0.7, r);
      strike(d, rate, x + late, 0.16 * k, [[150, 0.012, 1], [420, 0.006, 0.6]], r, 0.15);
    }
    return d;
  }) },
  wood: { rate: HI, n: 1, loop: 8, make: loopOf(8, (s, r, rate) => {
    const d = filter(filter(noise(s, rate, r), rate, 'low', 620, 0.6), rate, 'high', 95);
    mix(d, filter(noise(s, rate, r), rate, 'band', 1300, 0.7), 0.1);
    return mix(d, filter(grains(s, rate, 18, r, 2), rate, 'low', 600, 0.8), 1.2);
  }) },
  grass: { rate: LO, n: 1, loop: 6, make: loopOf(6, (s, r, rate) => {
    const d = filter(noise(s, rate, r), rate, 'low', 190, 0.6);
    times(d, wander(s, rate, 14, r), 0.3);
    const blades = times(filter(noise(s, rate, r), rate, 'band', 3600, 0.5), wander(s, rate, 38, r), 0.1, 2);
    return mix(scale(d, 1.6), blades, 0.2);
  }) },
  gravel: { rate: HI, n: 1, loop: 6, make: loopOf(6, (s, r, rate) => {
    const d = filter(grains(s, rate, 420, r, 3), rate, 'band', 1500, 0.5);
    mix(d, filter(grains(s, rate, 160, r, 2), rate, 'band', 3400, 1), 1);
    return times(mix(d, filter(noise(s, rate, r), rate, 'low', 260), 0.09), wander(s, rate, 25, r), 0.4);
  }) },
  /** Rolled steadily into the air at any speed: the hiss of the tread. */
  hiss: { rate: HI, n: 1, loop: 5, make: loopOf(5, (s, r, rate) => times(filter(noise(s, rate, r), rate, 'high', 1200, 0.5), wander(s, rate, 9, r), 0.7)) },
  rattle: { rate: HI, n: 1, loop: 5, make: loopOf(5, (s, r, rate) => {
    const d = silence(s, rate);
    for (let t = 0; t < s - 0.15; t += r.range(0.004, 0.05)) strike(d, rate, t, r.next() ** 2, TRUCK, r, 0.12);
    return d;
  }) },
  leaves: { rate: HI, n: 1, loop: 5, make: loopOf(5, (s, r, rate) => {
    const d = times(filter(noise(s, rate, r), rate, 'high', 2600, 0.6), wander(s, rate, 30, r), 0.05, 2.5);
    const crisp = filter(grains(s, rate, 320, r, 2.5), rate, 'band', 3300, 0.7);
    return mix(scale(d, 0.25), crisp, 2.4);
  }) },
  /** Wheels turning free in the air. */
  whir: { rate: HI, n: 1, loop: 3, make: loopOf(3, (s, r, rate) => {
    const d = mix(filter(noise(s, rate, r), rate, 'band', 3300, 5), filter(noise(s, rate, r), rate, 'band', 5200, 7), 0.8);
    return shape(d, rate, (t) => 0.55 + 0.25 * Math.sin(2 * Math.PI * 23 * t) + 0.2 * Math.sin(2 * Math.PI * 31.3 * t + 1));
  }) },

  // ---- sliding
  metalGrind: { rate: HI, n: 1, loop: 4, make: loopOf(4, (s, r, rate) => mix(
    slide(s, rate, r, [[840, 9, 0.6], [1530, 14, 0.75], [2440, 17, 0.8], [3620, 18, 0.6], [5150, 14, 0.4], [7300, 8, 0.25]], 110, 0.25),
    times(filter(noise(s, rate, r), rate, 'band', 260, 0.9), wander(s, rate, 60, r), 0.2, 2), 0.8)) },
  stoneGrind: { rate: HI, n: 1, loop: 4, make: loopOf(4, (s, r, rate) => {
    const d = filter(grains(s, rate, 1500, r, 3), rate, 'band', 820, 0.6);
    mix(d, filter(grains(s, rate, 700, r, 3), rate, 'band', 2300, 0.9), 0.8);
    mix(d, filter(noise(s, rate, r), rate, 'low', 210, 0.9), 0.16);
    return times(d, wander(s, rate, 55, r), 0.35);
  }) },
  boardSlide: { rate: HI, n: 1, loop: 4, make: loopOf(4, (s, r, rate) => slide(s, rate, r, [[300, 2.5, 0.7], [640, 2, 1], [1250, 3, 0.65], [2500, 1.2, 0.3]], 42, 0.4)) },
  powerslide: { rate: HI, n: 1, loop: 4, make: loopOf(4, (s, r, rate) => mix(
    slide(s, rate, r, [[930, 7, 0.9], [1390, 9, 0.8], [2080, 6, 0.45]], 85, 0.12),
    times(filter(noise(s, rate, r), rate, 'band', 1700, 0.5), wander(s, rate, 70, r), 0.3), 0.9)) },
  scrape: { rate: HI, n: 1, loop: 4, make: loopOf(4, (s, r, rate) => {
    const d = filter(grains(s, rate, 2600, r, 3), rate, 'band', 1500, 0.5);
    filter(filter(d, rate, 'peak', 310, 3, 10), rate, 'peak', 490, 3, 8);
    return times(d, wander(s, rate, 48, r), 0.3);
  }) },
  /** The sole of a shoe held against the ground. */
  drag: { rate: HI, n: 1, loop: 4, make: loopOf(4, (s, r, rate) => {
    const d = mix(filter(noise(s, rate, r), rate, 'band', 1050, 0.7), filter(grains(s, rate, 1800, r), rate, 'band', 2700, 0.8), 1);
    return times(d, wander(s, rate, 60, r), 0.3);
  }) },

  // ---- single sounds of the board
  pop: { rate: HI, n: 5, drive: 3, make: (r, rate) => {
    const d = silence(0.42, rate);
    burst(d, rate, 0.001, 2.4, 0.0035, 'high', 850, 0.7, r);
    burst(d, rate, 0.001, 1.1, 0.013, 'band', 1900, 0.8, r);
    strike(d, rate, 0.001, 0.62, DECK, r, 0.06);
    strike(d, rate, 0.001, 0.4, URETHANE, r);
    strike(d, rate, r.range(0.003, 0.008), 0.24, TRUCK, r);
    mix(d, scuff(r.range(0.11, 0.17), rate, r, 1700, 3800, 1), 0.16, Math.round(0.035 * rate)); // the front shoe slides up
    return d;
  } },
  flick: { rate: HI, n: 4, make: (r, rate) => {
    const d = silence(0.25, rate);
    mix(d, scuff(r.range(0.06, 0.1), rate, r, 2300, 4600, 1.5), 0.5);
    strike(d, rate, 0.05, 0.1, DECK, r);
    return d;
  } },
  catch: { rate: HI, n: 5, drive: 2, make: (r, rate) => {
    const d = silence(0.3, rate);
    for (const [at, k] of [[0.001, 1], [r.range(0.018, 0.05), 0.75]]) {
      burst(d, rate, at, 1.4 * k, 0.009, 'low', 1100, 0.7, r);
      burst(d, rate, at, 0.3 * k, 0.012, 'band', 3600, 0.8, r);
      strike(d, rate, at, 0.4 * k, DECK.slice(0, 5), r);
      strike(d, rate, at + 0.004, 0.08 * k, TRUCK, r);
    }
    return d;
  } },
  land: { rate: HI, n: 6, drive: 2.6, make: (r, rate) => { const d = silence(0.4, rate); wheelsDown(d, rate, r, DECK, 1); return d; } },
  landWood: { rate: HI, n: 4, drive: 2.2, make: (r, rate) => {
    const d = silence(0.55, rate);
    wheelsDown(d, rate, r, DECK, 0.55);
    strike(d, rate, 0.002, 0.75, HOLLOW, r);
    return d;
  } },
  landSoft: { rate: HI, n: 3, make: (r, rate) => {
    const d = silence(0.4, rate);
    burst(d, rate, 0.001, 2.4, 0.02, 'low', 260, 0.8, r);
    strike(d, rate, 0.001, 0.7, BODY, r);
    mix(d, scuff(0.16, rate, r, 2600, 4600, 0.3), 0.14, 60);
    strike(d, rate, 0.012, 0.12, DECK, r);
    return d;
  } },
  /** One axle over a joint. */
  joint: { rate: HI, n: 7, drive: 1.8, make: (r, rate) => {
    const d = silence(0.11, rate);
    burst(d, rate, 0.0005, 1.3, 0.0032, 'low', 3400, 0.7, r);
    strike(d, rate, 0.0005, 0.5, [[172, 0.018, 0.9], [335, 0.015, 0.8], [735, 0.011, 0.7], [1520, 0.008, 0.45], [2700, 0.005, 0.25]], r, 0.1);
    strike(d, rate, 0.003, 0.09, TRUCK, r, 0.1);
    return d;
  } },
  /** The loose board knocking about. */
  knock: { rate: HI, n: 7, drive: 2, make: (r, rate) => {
    const d = silence(0.35, rate);
    burst(d, rate, 0.001, 1.3, 0.004, 'band', r.range(900, 2400), 0.7, r);
    strike(d, rate, 0.001, 0.6, DECK, r, 0.12);
    strike(d, rate, r.range(0.002, 0.03), r.range(0.12, 0.45), TRUCK, r, 0.12);
    if (r.next() < 0.6) burst(d, rate, r.range(0.04, 0.09), 0.7, 0.004, 'low', 1700, 0.7, r);
    return d;
  } },
  metalHit: { rate: HI, n: 4, drive: 2.2, make: (r, rate) => {
    const d = silence(0.9, rate);
    for (const [at, k] of [[0.001, 1], [r.range(0.012, 0.03), 0.6]]) {
      burst(d, rate, at, 1.1 * k, 0.003, 'high', 1500, 0.7, r);
      strike(d, rate, at, 0.42 * k, TUBE, r, 0.03);
      strike(d, rate, at, 0.45 * k, TRUCK, r);
      strike(d, rate, at, 0.25 * k, DECK, r);
    }
    return d;
  } },
  stoneHit: { rate: HI, n: 4, drive: 2.4, make: (r, rate) => {
    const d = silence(0.35, rate);
    for (const [at, k] of [[0.001, 1], [r.range(0.01, 0.028), 0.7]]) {
      burst(d, rate, at, 1.6 * k, 0.006, 'low', 3200, 0.7, r);
      strike(d, rate, at, 0.5 * k, STONE, r, 0.1);
      strike(d, rate, at, 0.35 * k, TRUCK, r);
      strike(d, rate, at, 0.3 * k, DECK, r);
    }
    return d;
  } },
  /** Truck bushings under a hard lean: rubber that sticks and slips. */
  squeak: { rate: HI, n: 5, make: (r, rate) => {
    const s = r.range(0.09, 0.2), d = silence(s + 0.05, rate), f0 = r.range(430, 640), f1 = f0 * r.range(0.75, 1.35), w = wander(s, rate, 60, r);
    let p = 0;
    for (let i = 0; i < s * rate; i++) {
      const u = i / (s * rate);
      p += (f0 + (f1 - f0) * u) * (0.9 + 0.2 * w[i]) / rate;
      if (p >= 1) { p -= 1; d[i] += (0.4 + 0.6 * r.next()) * Math.sin(Math.PI * u) ** 0.7; }
      d[i] += (r.next() - 0.5) * 0.05 * Math.sin(Math.PI * u);
    }
    const body = filter(d.slice(), rate, 'band', r.range(1300, 1700), 3);
    return mix(body, filter(d, rate, 'band', r.range(2600, 3300), 4), 0.7);
  } },
  push: { rate: HI, n: 6, drive: 1.5, make: (r, rate) => {
    const d = silence(0.42, rate);
    burst(d, rate, 0.001, 0.8, 0.008, 'low', 1300, 0.7, r);
    strike(d, rate, 0.001, 0.18, [[125, 0.018, 1], [260, 0.01, 0.4]], r);
    mix(d, scuff(r.range(0.22, 0.32), rate, r, r.range(800, 1100), r.range(2400, 3200), 1.5), 0.6, Math.round(0.015 * rate));
    return d;
  } },
  pushSoft: { rate: HI, n: 4, make: (r, rate) => {
    const d = silence(0.42, rate);
    burst(d, rate, 0.001, 1.4, 0.018, 'low', 300, 0.7, r);
    mix(d, scuff(r.range(0.2, 0.3), rate, r, 2300, 4800, 0.5), 0.35, 200);
    return d;
  } },
  /** The pushing foot steps back on the grip tape. */
  foot: { rate: HI, n: 5, drive: 1.5, make: (r, rate) => {
    const d = silence(0.22, rate);
    burst(d, rate, 0.001, 1.5, 0.008, 'low', 900, 0.7, r);
    strike(d, rate, 0.001, 0.34, DECK.slice(0, 4), r);
    mix(d, scuff(0.07, rate, r, 2400, 4800, 1), 0.14, Math.round(0.01 * rate));
    return d;
  } },
  body: { rate: HI, n: 3, drive: 1.6, make: (r, rate) => {
    const d = silence(0.6, rate);
    for (const [at, k] of [[0.001, 1], [r.range(0.09, 0.16), 0.6]]) {
      burst(d, rate, at, 2.2 * k, 0.026, 'low', 330, 0.8, r);
      strike(d, rate, at, 0.8 * k, BODY, r);
      burst(d, rate, at, 0.35 * k, 0.03, 'band', 1300, 0.6, r);
    }
    return d;
  } },
  cloth: { rate: HI, n: 4, make: (r, rate) => {
    const s = r.range(0.35, 0.55), d = filter(noise(s, rate, r), rate, 'band', 1500, 0.5);
    mix(d, filter(noise(s, rate, r), rate, 'band', 4200, 0.7), 0.5);
    times(d, wander(s, rate, 16, r), 0, 2.2);
    return shape(d, rate, (t) => Math.sin((Math.PI * t) / s) ** 0.6);
  } },

  // ---- the place
  wind: { rate: LO, n: 1, loop: 9, make: (r, rate) => [0, 1].map(() => {
    const d = filter(filter(noise(9 + EDGE, rate, r), rate, 'low', 500, 0.5), rate, 'low', 1500, 0.5);
    mix(d, filter(noise(9 + EDGE, rate, r), rate, 'low', 130, 0.7), 1.4);
    return seamless(times(d, wander(9 + EDGE, rate, 3.5, r), 0.45), rate, 9);
  }) as [Signal, Signal] },
  breeze: { rate: LO, n: 1, loop: 9, make: (r, rate) => [0, 1].map(() => {
    const d = times(filter(noise(9 + EDGE, rate, r), rate, 'high', 2300, 0.5), wander(9 + EDGE, rate, 22, r), 0.35);
    mix(d, filter(grains(9 + EDGE, rate, 170, r, 3), rate, 'band', 3900, 0.9), 0.9);
    return seamless(times(filter(d, rate, 'low', 7500), wander(9 + EDGE, rate, 0.9, r), 0.3), rate, 9);
  }) as [Signal, Signal] },
  talk: { rate: LO, n: 1, loop: 11, make: loopOf(11, talk) },
  car: { rate: LO, n: 1, loop: 5, make: (r, rate) => {
    // tyres on the road, and an engine that turns a whole number of times in the loop
    const d = seamless(mix(filter(noise(5 + EDGE, rate, r), rate, 'band', 850, 0.45), filter(noise(5 + EDGE, rate, r), rate, 'low', 130, 0.7), 1.2), rate, 5);
    for (let i = 0; i < d.length; i++) {
      const w = (2 * Math.PI * i) / d.length;
      const wob = 0.7 * Math.sin(w * 3) + 0.4 * Math.sin(w * 7 + 1);
      d[i] += 0.05 * Math.sin(w * 190 + wob) + 0.045 * Math.sin(w * 380 + 2 * wob + 1) + 0.022 * Math.sin(w * 570 + 3 * wob) + 0.014 * Math.sin(w * 950 + 5 * wob);
    }
    return d;
  } },
  /** Streets out of sight. */
  town: { rate: LO, n: 1, loop: 10, make: loopOf(10, (s, r, rate) => times(filter(filter(noise(s, rate, r), rate, 'low', 420, 0.5), rate, 'high', 70), wander(s, rate, 0.7, r), 0.45)) },
  water: { rate: LO, n: 1, loop: 8, make: loopOf(8, (s, r, rate) => {
    const d = scale(filter(noise(s, rate, r), rate, 'band', 1000, 0.4), 0.16);
    // bubbles: each rings, rising a little as it closes
    for (let t = 0; t < s - 0.1; t += r.range(0.001, 0.02)) {
      const hz = 420 * 7 ** r.next(), tau = r.range(4, 11) / hz, a = 0.4 * r.next() ** 2, n = Math.round(tau * 6 * rate), from = Math.round(t * rate);
      let p = 0;
      for (let i = 0; i < n && from + i < d.length; i++) { const u = i / rate; p += (2 * Math.PI * hz * (1 + (0.12 * u) / tau)) / rate; d[from + i] += a * Math.sin(p) * Math.exp(-u / tau) * Math.min(1, i / 12); }
    }
    return d;
  }) },
  /** A tower bell. Each partial is a close pair, which makes the slow beating. */
  bell: { rate: LO, n: 1, make: (_r, rate) => {
    const d = silence(9, rate), hz = 293;
    for (const [ratio, amp, tau] of [[0.5, 0.42, 4.2], [1, 0.62, 2.6], [1.19, 0.5, 2.1], [1.5, 0.2, 1.5], [2, 0.62, 1.3], [2.52, 0.16, 0.8], [2.67, 0.16, 0.7], [3.01, 0.2, 0.55], [4.17, 0.12, 0.35], [5.43, 0.08, 0.2]]) {
      for (const off of [-0.21, 0.24]) {
        const w = (2 * Math.PI * (hz * ratio + off * (1 + ratio * 0.4))) / rate, fall = Math.exp(-1 / (tau * rate));
        for (let i = 0, e = amp / 2; i < d.length; i++) { d[i] += Math.sin(w * i) * e * Math.min(1, i / 60); e *= fall; }
      }
    }
    return shape(d, rate, (t) => Math.min(1, (9 - t) / 1.5));
  } },
  /** Autumn birds of the Berkshires: chickadee, junco, jay, crow, sparrow, robin. */
  bird: { rate: HI, n: 10, make: (r, rate, v) => {
    const d = silence(1.9, rate), k = r.range(0.95, 1.05);
    if (v < 2) { // chick-a-dee-dee
      whistle(d, rate, 0.01, [[0, 7300 * k, 0], [0.012, 6600 * k, 0.7], [0.05, 5200 * k, 0]]);
      whistle(d, rate, 0.11, [[0, 6200 * k, 0], [0.012, 6700 * k, 0.5], [0.05, 5800 * k, 0]]);
      for (let i = 0; i < 3 + v; i++) for (let h = 0; h < 5; h++) whistle(d, rate, 0.22 + i * 0.19, [[0, (2900 + h * 420) * k, 0], [0.02, (2960 + h * 420) * k, [0.12, 0.24, 0.3, 0.2, 0.1][h]], [0.12, (2900 + h * 410) * k, 0.12], [0.15, (2850 + h * 410) * k, 0]], 0);
    } else if (v === 2) { // fee-bee
      whistle(d, rate, 0.01, [[0, 3950 * k, 0], [0.05, 4000 * k, 0.8], [0.33, 3930 * k, 0.8], [0.4, 3900 * k, 0]], 0.03);
      whistle(d, rate, 0.5, [[0, 3400 * k, 0], [0.04, 3440 * k, 0.8], [0.2, 3420 * k, 0.5], [0.24, 3440 * k, 0.8], [0.42, 3400 * k, 0]], 0.03);
    } else if (v === 3) for (let i = 0; i < 15; i++) whistle(d, rate, 0.01 + i * 0.077, [[0, 5300 * k, 0], [0.01, 5000 * k, 0.35 + 0.4 * Math.sin((Math.PI * i) / 15)], [0.045, 3900 * k, 0]]); // junco trill
    else if (v < 6) for (let i = 0; i < 1 + (v - 4) * 1; i++) croak(d, rate, 0.01 + i * 0.5, r.range(0.3, 0.4), 1050 * k, 820 * k, 2900, 1.6, 0.16, r); // jay
    else if (v < 8) for (let i = 0; i < v - 4; i++) croak(d, rate, 0.01 + i * r.range(0.52, 0.6), r.range(0.26, 0.34), 560 * k, 480 * k, 1350, 1.3, 0.4, r); // crow
    else if (v === 8) for (let i = 0; i < 4; i++) { const f = r.range(3400, 4300); whistle(d, rate, 0.01 + i * r.range(0.3, 0.42), [[0, f, 0], [0.02, f * 1.25, 0.6], [0.05, f * 0.9, 0.5], [0.09, f * 1.1, 0]], 0.2); } // sparrow
    else for (let i = 0, t = 0.01; i < 4; i++) { // robin phrase
      const f = r.range(2100, 2900);
      whistle(d, rate, t, [[0, f, 0], [0.04, f * 1.2, 0.7], [0.11, f * 0.92, 0.6], [0.18, f * 1.28, 0.7], [0.25, f, 0]], 0.1);
      t += r.range(0.32, 0.46);
    }
    return d;
  } },

  // ---- the game: quiet, wooden, warm
  pluck: { rate: HI, n: 2, make: (r, rate) => {
    const d = silence(1.1, rate);
    strike(d, rate, 0.001, 0.8, [[440, 0.2, 1], [880.8, 0.09, 0.18], [2744, 0.03, 0.14], [5300, 0.01, 0.05]], r, 0);
    burst(d, rate, 0.001, 0.22, 0.004, 'low', 1600, 0.7, r);
    return shape(d, rate, (t) => Math.min(1, (1.1 - t) / 0.2));
  } },
  tap: { rate: HI, n: 4, make: (r, rate) => {
    const d = silence(0.14, rate);
    burst(d, rate, 0.001, 0.7, 0.003, 'low', 2200, 0.7, r);
    strike(d, rate, 0.001, 0.6, [[340, 0.012, 1], [760, 0.009, 0.7], [1480, 0.005, 0.35]], r, 0.03);
    return d;
  } },
  block: { rate: HI, n: 2, make: (r, rate) => {
    const d = silence(0.25, rate);
    burst(d, rate, 0.001, 0.4, 0.002, 'high', 1500, 0.7, r);
    strike(d, rate, 0.001, 0.8, [[870, 0.028, 1], [1390, 0.018, 0.5], [2650, 0.008, 0.25]], r, 0);
    return d;
  } },

  // ---- the band
  keys: { rate: LO, n: 1, make: (_r, rate) => keys(220, 4, rate) },
  bass: { rate: LO, n: 1, make: (_r, rate) => {
    const d = silence(1.6, rate);
    return shape(d.map((_, i) => { const w = (2 * Math.PI * 55 * i) / rate; return Math.sin(w + 0.5 * Math.sin(w) * Math.exp(-i / rate * 5)); }), rate, (t) => Math.min(1, t / 0.008) * Math.exp(-t * 2) * Math.min(1, (1.6 - t) / 0.2));
  } },
  kick: { rate: LO, n: 1, make: (r, rate) => {
    const d = silence(0.35, rate);
    for (let i = 0, p = 0; i < d.length; i++) { const t = i / rate; p += (2 * Math.PI * (46 + 70 * Math.exp(-t * 38))) / rate; d[i] = Math.sin(p) * Math.exp(-t * 13) * Math.min(1, t / 0.002); }
    burst(d, rate, 0, 0.18, 0.004, 'low', 1500, 0.7, r);
    return shape(d, rate, (t) => Math.min(1, (0.35 - t) / 0.05));
  } },
  brush: { rate: HI, n: 3, make: (r, rate) => {
    const d = silence(0.3, rate);
    burst(d, rate, 0.001, 0.9, 0.032, 'band', 2300, 0.5, r);
    strike(d, rate, 0.001, 0.35, [[188, 0.04, 1], [334, 0.02, 0.5]], r, 0.02);
    return d;
  } },
  hat: { rate: HI, n: 4, make: (r, rate) => { const d = silence(0.12, rate); burst(d, rate, 0.0005, 1, r.range(0.008, 0.015), 'high', 6500, 0.8, r); return d; } },
  dust: { rate: LO, n: 1, loop: 7, make: loopOf(7, (s, r, rate) => mix(filter(noise(s, rate, r), rate, 'band', 1800, 0.4), filter(grains(s, rate, 7, r, 3), rate, 'band', 2400, 0.8), 14)) },
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof recipes;
export interface Take { rate: number; loop: boolean; channels: Signal[] }
export const soundNames = Object.keys(recipes) as SoundName[];

/** Makes one version of one sound: level set, no offset, starting and ending at rest unless it loops. */
export function render(name: SoundName, version = 0): Take {
  const o: Recipe = recipes[name], r = new Rng(version * 7919 + [...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 1e6);
  const made = o.make(r, o.rate, version), channels = made instanceof Float32Array ? [made] : made;
  for (let c = 0; c < channels.length; c++) {
    let d = channels[c];
    if (o.loop) {
      let sum = 0;
      for (const x of d) sum += x;
      for (let i = 0; i < d.length; i++) d[i] -= sum / d.length;
      soften(scale(d, LOOP_LEVEL / rms(d)));
    } else {
      filter(d, o.rate, 'high', 28);
      const out = Math.round(0.012 * o.rate);
      for (let i = 0; i < out; i++) d[d.length - 1 - i] *= i / out;
      d[0] = 0;
      scale(d, 1 / peak(d));
      if (o.drive) for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * o.drive);
      scale(d, 0.9 / peak(d));
    }
    channels[c] = d;
  }
  return { rate: o.rate, loop: !!o.loop, channels };
}

/** Everything, a little at a time so the page stays responsive. */
export async function renderAll(done?: (share: number) => void): Promise<Map<SoundName, Take[]>> {
  const out = new Map<SoundName, Take[]>();
  let rest = performance.now();
  for (const name of soundNames) {
    const takes: Take[] = [];
    for (let v = 0; v < recipes[name].n; v++) {
      takes.push(render(name, v));
      if (performance.now() - rest > 14) { await new Promise((f) => setTimeout(f)); rest = performance.now(); }
    }
    out.set(name, takes);
    done?.(out.size / soundNames.length);
  }
  return out;
}

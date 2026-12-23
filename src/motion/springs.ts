import { N, type Channels, type Name, names } from './channels';

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** 0 below a, 1 above b, soft in between. */
export const ramp = (x: number, a: number, b: number) => smooth((x - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);

/** A weight on a spring. Exact for any step length, so a slow frame never blows it up. */
export class Spring {
  x = 0;
  v = 0;
  constructor(public freq: number, public damping: number) {}
  step(to: number, dt: number) {
    const w = this.freq, z = Math.min(this.damping, 0.9999);
    const d = this.x - to, wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt);
    const c = Math.cos(wd * dt), s = Math.sin(wd * dt), k = (this.v + z * w * d) / wd;
    this.x = to + e * (d * c + k * s);
    this.v = e * (this.v * c - (z * w * k + d * wd) * s);
    return this.x;
  }
  reset(x = 0) { this.x = x; this.v = 0; }
}

/** How suddenly a channel may change its speed (per s2) before we treat it as a cut to a new pose. */
const limit = (n: Name) => (n === 'bPitch' ? 1300 : /^h[xyz]$|^s[xyz][FB]$|bLift/.test(n) ? 45 : 190);

/**
 * Keeps the body continuous when its orders change at once. The jump is stored as an offset that dies away
 * with the speed the body already had; between jumps the pose is followed with no lag at all.
 */
export class Continuity {
  private last = new Float32Array(N);
  private speed = new Float32Array(N);
  private off = new Float32Array(N);
  private offV = new Float32Array(N);
  private limits = Float32Array.from(names, limit);
  private settled = new Uint8Array(N);
  private fresh = true;

  reset() { this.fresh = true; }
  /** The frame a channel is measured in has turned: same place in the world, new number. */
  shift(i: number, by: number) { this.off[i] += by; }

  /** Changes `p` in place. */
  apply(p: Channels, rate: number, dt: number) {
    const { last, speed, off, offV, limits, settled } = this;
    if (this.fresh) { last.set(p); speed.fill(0); off.fill(0); offV.fill(0); this.settled.fill(1); this.fresh = false; return; }
    if (dt <= 0) { for (let i = 0; i < N; i++) p[i] += off[i]; return; }
    const e = Math.exp(-rate * dt);
    for (let i = 0; i < N; i++) {
      const jump = p[i] - last[i];
      if (settled[i] && Math.abs(jump - speed[i] * dt) > limits[i] * dt * Math.max(dt, 0.008)) {
        off[i] -= jump;
        offV[i] += speed[i];
        speed[i] = 0;
        settled[i] = 0;
      } else {
        // the new pose's own speed arrives through the offset, too
        const v = jump / dt;
        if (!settled[i]) { offV[i] -= v; settled[i] = 1; }
        speed[i] = v;
      }
      last[i] = p[i];
      const k = offV[i] + rate * off[i];
      off[i] = (off[i] + k * dt) * e;
      offV[i] = (offV[i] - rate * k * dt) * e;
      p[i] += off[i];
    }
  }
}

/** The same for a point, used for feet that change what they stand on. */
export class PointOffset {
  x = 0; y = 0; z = 0;
  private vx = 0; private vy = 0; private vz = 0;
  catch(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; this.vx = this.vy = this.vz = 0; }
  push(vx: number, vy: number, vz: number) { this.vx += vx; this.vy += vy; this.vz += vz; }
  step(rate: number, dt: number) {
    const e = Math.exp(-rate * dt);
    let k = this.vx + rate * this.x; this.x = (this.x + k * dt) * e; this.vx = (this.vx - rate * k * dt) * e;
    k = this.vy + rate * this.y; this.y = (this.y + k * dt) * e; this.vy = (this.vy - rate * k * dt) * e;
    k = this.vz + rate * this.z; this.z = (this.z + k * dt) * e; this.vz = (this.vz - rate * k * dt) * e;
  }
}

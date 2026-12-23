import { Random } from './random';
import type { Rolling, Person } from './students';
import type { Car } from './traffic';
import type { SkateEvent } from '../skater';
import type { Surface } from '../tuning';

export interface Heard extends Rolling { readonly surface: Surface; readonly pushPhase: number; readonly rail: { kind: string } | null }
export interface SoundSettings { volume: number; muted: boolean }

/** How the wheels sound: pitch of the hiss, its strength, and how much rattle from joints. */
const rolling: Record<Surface, { hz: number; loud: number; rattle: number; low: number }> = {
  asphalt: { hz: 950, loud: 0.5, rattle: 0.05, low: 0.45 },
  concrete: { hz: 1500, loud: 0.26, rattle: 0.12, low: 0.3 },
  brick: { hz: 780, loud: 0.42, rattle: 0.85, low: 0.6 },
  wood: { hz: 620, loud: 0.34, rattle: 0.1, low: 0.75 },
  grass: { hz: 380, loud: 0.2, rattle: 0, low: 0.12 },
  stairs: { hz: 900, loud: 0.4, rattle: 0.8, low: 0.5 },
};
/** Frequency ratio, strength and seconds of ringing of a church bell's partials. */
const BELL: [number, number, number][] = [[0.5, 0.5, 9], [1, 0.8, 6], [1.19, 0.6, 5], [1.5, 0.3, 3.5], [2, 0.75, 3.2], [2.62, 0.25, 1.8], [3.01, 0.2, 1.4], [4.1, 0.12, 0.8]];
const BELL_AT = 233;

interface Voice { gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode; source: AudioBufferSourceNode }

/** All sound is made here, from noise and sine waves. Nothing plays until `unlock` is called from a click or key press. */
export class Sound {
  readonly settings: SoundSettings;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private hiss!: Voice; private rumble!: Voice; private rattle!: Voice; private metal!: Voice; private stone!: Voice;
  private wind!: Voice; private leaves!: Voice; private crowd!: Voice;
  private cars: Voice[] = [];
  private noise!: AudioBuffer;
  private readonly random = new Random(31);
  private clock = 0; private nextBird = 2; private lastPush = 0; private hour = -1; private horns = 0; private slow = 0;
  private readonly nearest: (Car | null)[] = [null, null, null];

  /** `bell` is where the chapel tower stands. */
  constructor(private readonly bell: { x: number; z: number } | null, settings: Partial<SoundSettings> = {}) {
    this.settings = { volume: 0.7, muted: false, ...settings };
  }
  get started() { return !!this.ctx; }

  /** Call from a click or key press: browsers allow sound only then. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    if (typeof AudioContext === 'undefined') return;
    try { this.ctx = new AudioContext(); } catch { return; } // no sound device
    const c = this.ctx, press = c.createDynamicsCompressor();
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(press).connect(c.destination);
    this.noise = this.buffer(2.5, (d) => { for (let i = 0; i < d.length; i++) d[i] = this.random.range(-1, 1); });
    const brown = this.buffer(4, (d) => { let v = 0; for (let i = 0; i < d.length; i++) { v = (v + this.random.range(-1, 1) * 0.06) * 0.985; d[i] = v * 2.2; } });
    // four metres of paving joints, two axles crossing each
    const joints = this.buffer(1, (d, rate) => {
      for (let k = 0; k < 20; k++) for (const [late, loud] of [[0, 1], [0.012, 0.7]]) {
        const at = Math.floor(((k + this.random.range(-0.12, 0.12) + 0.2) / 20 + late) * rate), a = loud * this.random.range(0.5, 1);
        for (let i = 0; i < rate * 0.02 && at + i < d.length; i++) d[at + i] += Math.exp(-i / (rate * 0.0035)) * a * (this.random.range(-0.6, 0.6) + Math.sin((i / rate) * 2 * Math.PI * 1900) * 0.5);
      }
    });
    this.hiss = this.voice(this.noise, 'bandpass', 900, 0.6);
    this.rumble = this.voice(brown, 'lowpass', 180, 0.7);
    this.rattle = this.voice(joints, 'lowpass', 4200, 0.4);
    this.metal = this.voice(this.noise, 'bandpass', 3100, 7);
    this.stone = this.voice(this.noise, 'bandpass', 1150, 1.1);
    this.wind = this.voice(brown, 'lowpass', 420, 0.5);
    this.leaves = this.voice(this.noise, 'highpass', 3800, 0.4);
    this.crowd = this.voice(this.murmur(), 'lowpass', 1500, 0.4);
    this.cars = [0, 1, 2].map(() => this.voice(this.noise, 'lowpass', 600, 0.5));
    this.apply();
    this.hour = new Date().getHours();
  }
  apply() { if (this.ctx) this.master.gain.setTargetAtTime(this.settings.muted ? 0 : this.settings.volume ** 1.5, this.ctx.currentTime, 0.05); }
  /** Falls silent while the game is paused. */
  pause(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }

  private buffer(seconds: number, fill: (d: Float32Array, rate: number) => void): AudioBuffer {
    const rate = 24000, b = this.ctx!.createBuffer(1, Math.floor(seconds * rate), rate);
    fill(b.getChannelData(0), rate);
    return b;
  }
  private voice(buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number): Voice {
    const c = this.ctx!, source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner();
    source.buffer = buffer; source.loop = true;
    filter.type = type; filter.frequency.value = hz; filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(pan).connect(this.master);
    source.start(0, this.random.range(0, buffer.duration));
    return { source, filter, gain, pan };
  }
  /** Voices too far away to understand: buzzing pitch through two vowel-like resonances, broken into syllables. No words. */
  private murmur(): AudioBuffer {
    return this.buffer(7, (d, rate) => {
      for (let v = 0; v < 7; v++) {
        const base = v % 2 ? this.random.range(175, 230) : this.random.range(100, 140);
        let phase = 0, loud = 0, want = 0, next = 0, f1 = 500, f2 = 1300, a1 = 0, b1 = 0, a2 = 0, b2 = 0, pitch = base, talk = this.random.chance(0.5);
        for (let i = 0; i < d.length; i++) {
          if (i >= next) {
            next = i + rate * this.random.range(0.09, 0.24);
            if (this.random.chance(0.07)) talk = !talk;
            want = talk && !this.random.chance(0.25) ? this.random.range(0.4, 1) : 0;
            f1 = this.random.range(320, 760); f2 = this.random.range(950, 1900); pitch = base * this.random.range(0.88, 1.15);
          }
          loud += (want - loud) * 0.0012;
          phase = (phase + pitch / rate) % 1;
          const x = (phase * 2 - 1) * loud;
          // two ringing filters
          const k1 = 2 * Math.cos((2 * Math.PI * f1) / rate) * 0.975, y1 = x * 0.05 + k1 * a1 - 0.951 * b1; b1 = a1; a1 = y1;
          const k2 = 2 * Math.cos((2 * Math.PI * f2) / rate) * 0.97, y2 = x * 0.05 + k2 * a2 - 0.941 * b2; b2 = a2; a2 = y2;
          const edge = Math.min(1, i / 2400, (d.length - i) / 2400);
          d[i] += (y1 + y2 * 0.5) * 0.16 * edge;
        }
      }
    });
  }

  // ---------------------------------------------------------------- single sounds

  /** A burst of filtered noise. */
  private burst(hz: number, q: number, loud: number, seconds: number, delay = 0, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type; f.frequency.value = hz; f.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + Math.min(0.006, seconds * 0.2)); g.gain.exponentialRampToValueAtTime(1e-4, t + seconds);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, this.random.range(0, 2)); s.stop(t + seconds + 0.02);
  }
  /** A tone that dies away. */
  private tone(hz: number, to: number, loud: number, seconds: number, delay = 0, pan = 0, type: OscillatorType = 'sine') {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.type = type;
    o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + seconds);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.004); g.gain.exponentialRampToValueAtTime(1e-4, t + seconds);
    p.pan.value = pan;
    o.connect(g).connect(p).connect(this.master);
    o.start(t); o.stop(t + seconds + 0.02);
  }
  private bird() {
    const pan = this.random.range(-0.9, 0.9), loud = this.random.range(0.012, 0.045), kind = this.random.int(3), top = this.random.range(2600, 4600);
    if (kind === 0) for (let i = 0; i < 3 + this.random.int(4); i++) this.tone(top, top * 0.72, loud, 0.09, i * 0.14, pan);          // chips
    else if (kind === 1) { this.tone(top * 0.95, top, loud, 0.42, 0, pan); this.tone(top * 0.8, top * 0.78, loud, 0.55, 0.5, pan); }      // a long two-note whistle
    else for (let i = 0; i < 9; i++) this.tone(top * (i % 2 ? 0.9 : 1.08), top * (i % 2 ? 1.02 : 0.92), loud * 0.8, 0.05, i * 0.058, pan); // trill
  }
  private strike(delay: number, loud: number, pan: number) { for (const [ratio, a, seconds] of BELL) this.tone(BELL_AT * ratio, BELL_AT * ratio * 0.999, a * loud, seconds, delay, pan); }
  private land(hard: number) {
    this.tone(150, 55, 0.5 * hard, 0.13);
    this.burst(700, 0.8, 0.55 * hard, 0.09);
    this.burst(2100, 1.5, 0.3 * hard, 0.05, 0.022);
  }

  event(e: SkateEvent, k: Heard) {
    if (!this.ctx) return;
    if (e.type === 'pop') { // tail on the ground: wood crack, then the wheels leave
      this.burst(1900, 1.2, 0.9, 0.05);
      this.tone(330, 150, 0.55, 0.09);
      this.tone(820, 520, 0.2, 0.05);
    } else if (e.type === 'land') this.land(e.clean ? 0.85 : 1);
    else if (e.type === 'trick' && (e.name === '50-50' || e.name === 'Boardslide')) { this.burst(k.rail?.kind === 'rail' ? 3400 : 1300, 3, 0.6, 0.08); this.tone(k.rail?.kind === 'rail' ? 1250 : 260, k.rail?.kind === 'rail' ? 1190 : 160, 0.22, 0.22); }
    else if (e.type === 'bail') { // body, then the board clattering away
      this.tone(110, 45, 0.8, 0.2); this.burst(420, 0.7, 0.7, 0.18);
      for (let i = 0, t = 0.16; i < 5; i++, t += 0.12 + i * 0.03) { this.burst(1500 + this.random.range(-300, 500), 2, 0.42 / (1 + i * 0.5), 0.05, t); this.tone(300 + i * 25, 190, 0.22 / (1 + i * 0.5), 0.07, t); }
      this.burst(900, 0.6, 0.25, 0.6, 0.1);
    }
  }

  // ---------------------------------------------------------------- every frame

  private set(p: AudioParam, v: number, ease = 0.06) { p.setTargetAtTime(v, this.ctx!.currentTime, ease); }

  update(dt: number, k: Heard, people: readonly Person[], cars: readonly Car[], horn: number, camera: { x: number; z: number; rx: number; rz: number }) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.clock += dt;
    const speed = Math.hypot(k.vel.x, k.vel.z), ground = k.mode === 'ground', r = rolling[k.surface];
    const fast = Math.min(1, speed / 8), on = ground ? Math.min(1, speed / 1.2) : 0;
    this.set(this.hiss.gain.gain, on * r.loud * (0.12 + fast * 0.42), 0.03);
    this.set(this.hiss.filter.frequency, r.hz * (0.6 + fast * 0.75));
    this.set(this.rumble.gain.gain, on * r.low * (0.3 + fast * 0.8), 0.03);
    this.set(this.rumble.filter.frequency, 90 + speed * 26);
    this.set(this.rattle.gain.gain, on * r.rattle * (0.18 + fast * 0.4), 0.03);
    this.set(this.rattle.source.playbackRate, Math.max(0.05, speed / 4));
    const grind = k.mode === 'grind' ? 1 : 0, steel = k.rail?.kind === 'rail' ? 1 : 0;
    this.set(this.metal.gain.gain, grind * steel * (0.5 + fast * 0.9), 0.02);
    this.set(this.metal.filter.frequency, 2700 + speed * 130);
    this.set(this.stone.gain.gain, grind * (steel ? 0.12 : 0.55) * (0.5 + fast), 0.02);
    this.set(this.stone.filter.frequency, 850 + speed * 90);
    if (k.pushPhase > 0.2 && this.lastPush <= 0.2) { this.burst(k.surface === 'grass' ? 700 : 1500, 0.7, 0.24, 0.2); this.burst(500, 0.8, 0.14, 0.12, 0.02); }
    this.lastPush = k.pushPhase;

    // the slow part of the world, a few times a second
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.12;
    const t = this.clock, gust = 0.5 + 0.3 * Math.sin(t * 0.23) + 0.2 * Math.sin(t * 0.61 + 1.3);
    this.set(this.wind.gain.gain, 0.05 + gust * 0.07 + fast * fast * 0.3, 0.4);
    this.set(this.wind.filter.frequency, 260 + gust * 160 + speed * 55, 0.4);
    this.set(this.leaves.gain.gain, 0.006 + Math.max(0, gust - 0.45) * 0.035, 0.6);
    let near = 0, side = 0;
    for (const p of people) {
      if (!p.alive) continue;
      const dx = p.x - camera.x, dz = p.z - camera.z, w = 1 / (1 + (dx * dx + dz * dz) / 90) * (p.clip === 'talk' || p.leader ? 1.6 : 0.5);
      near += w; side += w * ((dx * camera.rx + dz * camera.rz) / (Math.hypot(dx, dz) + 3));
    }
    this.set(this.crowd.gain.gain, Math.min(0.5, near * 0.075), 0.4);
    this.set(this.crowd.pan.pan, near ? Math.max(-0.7, Math.min(0.7, side / near)) : 0, 0.4);
    // the three nearest moving cars
    const best = this.nearest;
    best[0] = best[1] = best[2] = null;
    for (const c of cars) {
      if (!c.alive || c.v < 0.5) continue;
      const d = Math.hypot(c.x - camera.x, c.z - camera.z);
      for (let i = 0; i < 3; i++) if (!best[i] || d < Math.hypot(best[i]!.x - camera.x, best[i]!.z - camera.z)) { for (let j = 2; j > i; j--) best[j] = best[j - 1]; best[i] = c; break; }
    }
    for (let i = 0; i < 3; i++) {
      const c = best[i], v = this.cars[i];
      if (!c) { this.set(v.gain.gain, 0, 0.3); continue; }
      const dx = c.x - camera.x, dz = c.z - camera.z, d = Math.hypot(dx, dz);
      const toward = -(dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / (d + 1); // a touch brighter coming than going
      this.set(v.gain.gain, (0.06 + c.v * 0.055) / (1 + (d * d) / 130), 0.12);
      this.set(v.filter.frequency, (260 + c.v * 65) * (1 + toward * 0.25), 0.15);
      this.set(v.pan.pan, Math.max(-0.9, Math.min(0.9, (dx * camera.rx + dz * camera.rz) / (d + 4))), 0.12);
    }
    if (horn > this.horns) { this.tone(392, 390, 0.09, 0.32, 0.25, 0, 'square'); this.tone(494, 492, 0.08, 0.32, 0.25, 0, 'square'); }
    this.horns = horn;
    if (t > this.nextBird) { this.bird(); this.nextBird = t + this.random.range(1.2, 7); }
    const now = new Date(), h = now.getHours();
    if (h !== this.hour) { this.hour = h; if (now.getMinutes() === 0) this.toll(((h + 11) % 12) + 1, camera); }
  }
  /** The hour from the chapel tower, louder close by. */
  toll(strokes: number, camera: { x: number; z: number; rx: number; rz: number }) {
    if (!this.ctx || !this.bell) return;
    const dx = this.bell.x - camera.x, dz = this.bell.z - camera.z, d = Math.hypot(dx, dz);
    const loud = 0.3 / (1 + (d / 170) ** 2) + 0.012, pan = Math.max(-0.7, Math.min(0.7, (dx * camera.rx + dz * camera.rz) / (d + 20)));
    for (let i = 0; i < strokes; i++) this.strike(0.1 + d / 340 + i * 2.6, loud, pan);
  }
  dispose() { void this.ctx?.close(); this.ctx = null; }
}

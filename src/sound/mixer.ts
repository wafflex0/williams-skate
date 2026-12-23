import type { SoundName, Take } from './bank';
import type { SoundValues } from './settings';

/** Sounding sources at one time, loops included. */
export const MAX_VOICES = 24;
const SHOTS = 14;
export type Bus = 'board' | 'world' | 'game' | 'music';

/** Loudness follows the slider roughly as the ear does. */
const curve = (v: number) => v * v;

/** An audio setting that is only written to when it really changes. */
class Knob {
  private last: number;
  constructor(private readonly p: AudioParam, value: number) { p.value = this.last = value; }
  to(v: number, now: number, ease: number) {
    if (Math.abs(v - this.last) <= Math.abs(this.last) * 0.008 + 1e-5 && (v !== 0 || this.last === 0)) return;
    this.last = v;
    this.p.setTargetAtTime(v, now, ease);
  }
}

/** Where a sound is from the camera: how loud, how far to the side, how bright. Reused, never kept. */
export interface Heard { gain: number; pan: number; cut: number; distance: number }
/** The camera as a pair of ears. */
export class Ears {
  x = 0; y = 0; z = 0;
  /** To the right, and ahead. */
  rx = 1; rz = 0; fx = 0; fz = -1;
  private readonly out: Heard = { gain: 0, pan: 0, cut: 20000, distance: 0 };
  /** Reads the camera's world matrix, column by column. */
  from(m: ArrayLike<number>) {
    this.x = m[12]; this.y = m[13]; this.z = m[14];
    const r = Math.hypot(m[0], m[2]) || 1, f = Math.hypot(m[8], m[10]) || 1;
    this.rx = m[0] / r; this.rz = m[2] / r; this.fx = -m[8] / f; this.fz = -m[10] / f;
  }
  /** `near` is the distance in metres inside which it gets no louder. */
  hear(x: number, y: number, z: number, near: number): Heard {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z, d = Math.hypot(dx, dy, dz), o = this.out;
    const side = dx * this.rx + dz * this.rz, ahead = dx * this.fx + dz * this.fz;
    o.distance = d;
    o.gain = near / Math.max(near, d);
    o.pan = (0.85 * side) / (d + near * 0.4 + 0.5);
    const behind = Math.max(0, -ahead / (d + 1));
    o.gain *= 1 - 0.2 * behind;
    o.cut = (18000 / (1 + d / 60)) * (1 - 0.45 * behind);
    return o;
  }
}

/** A sound that goes on. It costs nothing while silent: its source is only there when it is heard. */
export class Loop {
  private source: AudioBufferSourceNode | null = null;
  private readonly tone: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly side: StereoPannerNode | null;
  private readonly gain: Knob; private readonly cut: Knob; private readonly pan: Knob | null;
  private rate: Knob | null = null;
  private quiet = 0;
  constructor(private readonly m: Mixer, private name: SoundName, out: AudioNode, placed = false, type: BiquadFilterType = 'lowpass') {
    const c = m.ctx;
    this.tone = c.createBiquadFilter(); this.level = c.createGain();
    this.tone.type = type; this.tone.Q.value = 0.5;
    this.gain = new Knob(this.level.gain, 0); this.cut = new Knob(this.tone.frequency, 12000);
    this.side = placed ? c.createStereoPanner() : null;
    this.pan = this.side && new Knob(this.side.pan, 0);
    this.tone.connect(this.level);
    if (this.side) this.level.connect(this.side).connect(out); else this.level.connect(out);
    m.loops.push(this);
  }
  get plays() { return this.name; }
  get on() { return !!this.source; }
  /** Changes what it plays. Best while it is off or faded out. */
  use(name: SoundName) {
    if (name === this.name) return;
    this.name = name;
    this.source?.stop(); this.source = null;
  }
  /** Call once a frame. `level` 1 is the loudness the loop was made at. */
  set(dt: number, level: number, rate = 1, cut = 12000, pan = 0, ease = 0.04) {
    const now = this.m.ctx.currentTime;
    if (level < 2e-4) level = 0;
    if (!this.source) {
      if (!level) return;
      this.m.makeRoom();
      const take = this.m.buffers(this.name)[0], s = this.source = this.m.ctx.createBufferSource();
      s.buffer = take; s.loop = true;
      this.rate = new Knob(s.playbackRate, rate);
      s.connect(this.tone);
      s.start(now, Math.random() * take.duration);
    }
    this.quiet = level ? 0 : this.quiet + dt;
    this.gain.to(level, now, ease);
    if (this.quiet > ease * 9 + 0.1) { this.source.stop(); this.source = null; return; }
    if (!level) return;
    this.rate!.to(rate, now, ease);
    this.cut.to(Math.min(cut, 19000), now, ease);
    this.pan?.to(pan, now, 0.06);
  }
}

/** One of a fixed set of players for single sounds. */
class Shot {
  source: AudioBufferSourceNode | null = null;
  readonly tone: BiquadFilterNode;
  readonly level: GainNode;
  readonly side: StereoPannerNode;
  bus: Bus | null = null;
  ends = 0;
  rank = 0;
  constructor(c: BaseAudioContext) {
    this.tone = c.createBiquadFilter(); this.level = c.createGain(); this.side = c.createStereoPanner();
    this.tone.type = 'lowpass'; this.tone.Q.value = 0.3;
    this.tone.connect(this.level).connect(this.side);
  }
}

export class Mixer {
  readonly loops: Loop[] = [];
  readonly bus: Record<Bus, GainNode>;
  private readonly master: GainNode;
  private readonly hush: GainNode;
  private readonly space: GainNode;
  private readonly spaceKnob: Knob;
  private readonly shots: Shot[] = [];
  private readonly made = new Map<SoundName, AudioBuffer[]>();
  private readonly lastTake = new Map<SoundName, number>();
  private hushed = false;
  /** The most sources that sounded at once, for the tests. */
  most = 0;

  constructor(readonly ctx: BaseAudioContext, private readonly bank: Map<SoundName, Take[]>) {
    const c = ctx, gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g; };
    this.bus = { board: gain(0), world: gain(0), game: gain(1), music: gain(0) };
    this.master = gain(0);
    this.hush = gain(1);
    this.bus.board.connect(this.hush); this.bus.world.connect(this.hush);
    for (const n of [this.hush, this.bus.game, this.bus.music]) n.connect(this.master);
    const floor = c.createBiquadFilter(); // nothing useful down there, and it would shake small speakers
    floor.type = 'highpass'; floor.frequency.value = 30;
    // A limiter, then a ceiling that nothing passes. The browser's compressor adds gain of its own; `after` takes it back.
    const press = c.createDynamicsCompressor(), after = gain(LIMITER_GAIN), wall = c.createWaveShaper();
    press.threshold.value = -9; press.knee.value = 6; press.ratio.value = 20; press.attack.value = 0.002; press.release.value = 0.16;
    const w = new Float32Array(2049);
    for (let i = 0; i < w.length; i++) { const x = (i / 1024 - 1), a = Math.abs(x); w[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.2 * Math.tanh((a - 0.75) / 0.2)); }
    wall.curve = w;
    this.master.connect(floor).connect(press).connect(after).connect(wall).connect(c.destination);
    // The board heard back from the walls around it
    const echo = c.createConvolver();
    this.space = gain(0);
    this.spaceKnob = new Knob(this.space.gain, 0);
    echo.normalize = false;
    echo.buffer = walls(c);
    this.bus.board.connect(this.space).connect(echo).connect(this.hush);
    for (let i = 0; i < SHOTS; i++) this.shots.push(new Shot(c));
  }

  buffers(name: SoundName): AudioBuffer[] {
    let b = this.made.get(name);
    if (!b) {
      b = this.bank.get(name)!.map((t) => {
        const a = this.ctx.createBuffer(t.channels.length, t.channels[0].length, t.rate);
        t.channels.forEach((d, i) => a.getChannelData(i).set(d));
        return a;
      });
      this.made.set(name, b);
      this.bank.delete(name); // the buffer has its own copy
    }
    return b;
  }
  /** Copies every sound into place now, so that the first time each is heard costs nothing. */
  prepare() { for (const n of [...this.bank.keys()]) this.buffers(n); }

  volumes(v: Readonly<SoundValues>, ease = 0.04) {
    const t = this.ctx.currentTime, set = (g: GainNode, x: number) => g.gain.setTargetAtTime(x, t, ease);
    set(this.master, v.muted ? 0 : curve(v.master) * 1.5);
    set(this.bus.board, curve(v.board) * 1.5);
    set(this.bus.world, curve(v.world) * 2);
    set(this.bus.music, v.musicOn ? curve(v.music) * 2.8 : 0);
  }
  /** How strongly the surroundings throw the sound back: 0 in the open, 1 between walls. */
  room(closed: number) { this.spaceKnob.to(0.05 + closed * 0.32, this.ctx.currentTime, 0.4); }
  /** Quietens the board and the place while the game stands still. Menus and music go on. */
  still(on: boolean) {
    if (on === this.hushed) return;
    this.hushed = on;
    this.hush.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, on ? 0.09 : 0.05);
  }

  get sounding() {
    let n = 0;
    const t = this.ctx.currentTime;
    for (const l of this.loops) if (l.on) n++;
    for (const s of this.shots) if (s.ends > t) n++;
    return n;
  }
  /** Before a loop starts: at the limit, the least important single sound ends early. */
  makeRoom() {
    const now = this.ctx.currentTime;
    if (this.sounding >= MAX_VOICES) {
      let worst: Shot | null = null;
      for (const s of this.shots) if (s.ends > now && (!worst || s.rank < worst.rank)) worst = s;
      if (worst) this.cut(worst, now);
    }
    this.most = Math.max(this.most, this.sounding + 1);
  }
  /** Ends a sound in a few thousandths of a second, without a click. */
  private cut(s: Shot, now: number) {
    s.level.gain.cancelScheduledValues(now);
    s.level.gain.setTargetAtTime(0, now, 0.0015);
    s.source?.stop(now + 0.009);
    s.ends = Math.min(s.ends, now);
  }
  /**
   * Plays a sound once. No two in a row are the same take, pitch or loudness.
   * `rank`: when there are too many, the lowest gives way.
   */
  play(name: SoundName, bus: Bus, gain: number, o: Partial<PlayOptions> = none) {
    const c = this.ctx, now = c.currentTime, rank = o.rank ?? 1, vary = o.vary ?? 0.05;
    if (gain < 0.0015) return;
    let free: Shot | null = null, worst: Shot | null = null;
    for (const s of this.shots) {
      if (s.ends <= now) free = s;
      else if (!worst || s.rank < worst.rank || (s.rank === worst.rank && s.ends < worst.ends)) worst = s;
    }
    let at = Math.max(now, o.at ?? now);
    if (!free || this.sounding >= MAX_VOICES) {
      if (!worst || worst.rank > rank) return;
      this.cut(worst, now); // and take its place
      at = Math.max(at, now + 0.01);
      free = worst;
    }
    const takes = this.buffers(name);
    let k = o.take ?? Math.floor(Math.random() * takes.length);
    if (o.take === undefined && takes.length > 1 && k === this.lastTake.get(name)) k = (k + 1) % takes.length;
    this.lastTake.set(name, k);
    const s = c.createBufferSource(), rate = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * vary), pan = Math.max(-1, Math.min(1, o.pan ?? 0));
    s.buffer = takes[k];
    s.playbackRate.value = rate;
    if (free.bus !== bus) { free.side.disconnect(); free.side.connect(this.bus[bus]); free.bus = bus; }
    const level = gain * (1 + (Math.random() * 2 - 1) * vary * 2.4), g = free.level.gain;
    g.setValueAtTime(level, at);
    free.tone.frequency.setValueAtTime(Math.min(19000, o.cut ?? 19000), at);
    free.side.pan.setValueAtTime(pan, at);
    const length = Math.min(o.length ?? 99, takes[k].duration / rate);
    if (o.length) g.setTargetAtTime(0, at + length * 0.7, length * 0.07);
    s.connect(free.tone);
    s.start(at); s.stop(at + length + 0.01);
    free.source = s; free.rank = rank; free.ends = at + length;
    this.most = Math.max(this.most, this.sounding);
  }
  /** A sound somewhere in the world. */
  playAt(name: SoundName, ears: Ears, x: number, y: number, z: number, near: number, gain: number, o: Partial<PlayOptions> = {}) {
    const h = ears.hear(x, y, z, near);
    this.play(name, 'world', gain * h.gain, { ...o, pan: h.pan, cut: Math.min(o.cut ?? 19000, h.cut), at: this.ctx.currentTime + h.distance / 340 });
  }
}
/** Undoes the gain the browser's compressor adds for these settings (measured by the tests page). */
export const LIMITER_GAIN = 0.629;

export interface PlayOptions { at: number; rate: number; pan: number; cut: number; rank: number; vary: number; take: number; length: number }
const none: Partial<PlayOptions> = {};

/** A few early reflections and a short tail: a yard between brick buildings, not a hall. */
function walls(c: BaseAudioContext): AudioBuffer {
  const rate = c.sampleRate, b = c.createBuffer(2, Math.round(rate * 0.55), rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / rate;
      low += ((Math.random() * 2 - 1) - low) * (0.5 * Math.exp(-t * 6) + 0.05); // the tail gets duller
      d[i] = t < 0.018 ? 0 : low * 0.055 * Math.exp(-t * 9) * Math.min(1, (0.55 - t) / 0.1);
    }
    for (const [ms, g] of ch ? [[23, 0.42], [41, 0.3], [67, 0.2], [103, 0.1]] : [[19, 0.44], [47, 0.27], [61, 0.2], [118, 0.1]]) {
      const at = Math.round(ms * 0.001 * rate);
      for (let i = 0; i < 24; i++) d[at + i] += (g * Math.exp(-i / 6)) / 6; // each a little blurred
    }
  }
  return b;
}

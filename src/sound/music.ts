import type { Loop as LoopType, Mixer } from './mixer';
import { Loop } from './mixer';

/** Seventh chords as steps above A3, low to high; the first is also the bass note. Each row is a four-bar turn. */
const TURNS: number[][][] = [
  [[-4, 3, 8, 11, 15], [-9, 0, 3, 7, 10], [-2, 1, 5, 8, 12], [-7, 0, 3, 6, 10]],
  [[-9, 0, 3, 7, 10], [-4, 3, 7, 10, 12], [-11, -2, 1, 5, 8], [-6, 1, 4, 8, 13]],
  [[-2, 1, 5, 8, 12], [-7, 0, 3, 6, 8], [-4, 3, 7, 11, 15], [-4, 3, 6, 8, 12]],
];
/** Safe melody notes over all of them. */
const TUNE = [3, 5, 8, 10, 12, 15, 17, 20];
const BPM = 74, STEP = 60 / BPM / 4, SWING = 0.17, AHEAD = 0.3;
const pitch = (steps: number) => 2 ** (steps / 12);

/** Quiet lo-fi made up as it goes: electric piano, bass, brushes and record dust. Never the same twice. */
export class Music {
  private step = 0; private next = 0; private turn = TURNS[0]; private on = false; private note = 3; private phrase = false;
  private readonly dust: LoopType;
  constructor(private readonly m: Mixer) { this.dust = new Loop(m, 'dust', m.bus.music); }

  /** Call several times a second. Notes are placed ahead of time, so it need not be exact. */
  update(dt: number, on: boolean) {
    const now = this.m.ctx.currentTime;
    this.dust.set(dt, on ? 0.045 : 0, 1, 6000, 0, 0.3);
    if (!on) { this.on = false; return; }
    if (!this.on || this.next < now - 1) { this.on = true; this.step = 0; this.next = now + 0.15; }
    while (this.next < now + AHEAD) { this.play(this.step, this.next + (this.step % 2 ? SWING * STEP : 0)); this.step++; this.next += STEP; }
  }

  private play(step: number, at: number) {
    const m = this.m, s = step % 16, bar = Math.floor(step / 16) % 4, round = Math.floor(step / 64), r = Math.random;
    if (s === 0 && bar === 0) { if (round % 2 === 0) this.turn = TURNS[Math.floor(r() * TURNS.length)]; }
    if (s === 0) this.phrase = r() < 0.55;
    const chord = this.turn[bar], late = () => at + r() * 0.018;
    if (s === 0 || (s === 10 && r() < 0.4)) for (let i = 1; i < chord.length; i++)
      m.play('keys', 'music', (s ? 0.085 : 0.13) * (i === 4 ? 0.8 : 1), { at: late() + i * 0.012, rate: pitch(chord[i]), cut: 1500 + 500 * r(), pan: (i - 2.5) * 0.16, length: s ? 1.4 : 2.7, vary: 0.002 });
    if (s === 0 || s === 7 || (s === 10 && r() < 0.5)) m.play('bass', 'music', s ? 0.2 : 0.3, { at, rate: pitch(chord[0] + 12), cut: 700, length: s ? 0.5 : 1, vary: 0.001 });
    if (round > 0) {
      if (s === 0 || s === 9 || (s === 6 && r() < 0.25)) m.play('kick', 'music', 0.34, { at, cut: 2500 });
      if (s === 4 || s === 12) m.play('brush', 'music', 0.17, { at: at + 0.012, cut: 5000 });
      if (s % 2 === 0 && r() < 0.9) m.play('hat', 'music', s % 4 ? 0.055 : 0.035, { at, cut: 9000, pan: 0.25, vary: 0.12 });
    }
    if (this.phrase && s % 2 === 0 && s < 13 && r() < 0.36) {
      this.note = Math.max(0, Math.min(TUNE.length - 1, this.note + Math.floor(r() * 5) - 2));
      m.play('keys', 'music', 0.1, { at: late(), rate: pitch(TUNE[this.note]), cut: 2600, pan: 0.12, length: 0.9 + r(), vary: 0.002 });
    }
  }
}

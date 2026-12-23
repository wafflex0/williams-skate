/**
 * All sound of the game. Everything is made by the code in this folder: no files are loaded.
 *
 *   const sound = createSound({ level });
 *   sound.event(e.type, e);                    // every event of the skater, as it happens
 *   sound.update(dt, skater, scoring, { camera, braking });   // once a frame
 *   sound.dispose();
 *
 * Browsers allow sound only after a click, tap or key press; that is handled here. M mutes. If `update`
 * stops being called (a menu, a pause), the board and the surroundings fade out by themselves.
 *
 * SETTINGS, for a menu or home screen. Saved between visits, and safe to use before any sound has started:
 *
 *   import { soundSettings } from './sound';
 *   soundSettings.volumes            // [{ name, label, min, max, step }]: one slider each
 *   soundSettings.get('board')       // read one
 *   soundSettings.set('board', 0.5)  // change one: heard at once, and saved
 *   soundSettings.toggleMute()       // what the M key does; returns the new state
 *   soundSettings.onChange((v) => …) // after every change, also from the M key; returns a function that stops it
 *
 *   name      type                default  meaning
 *   master    number 0 to 1       0.8      everything
 *   board     number 0 to 1       0.8      wheels, deck, shoes, falls
 *   world     number 0 to 1       0.7      wind, leaves, birds, students, cars, water, chapel bell
 *   music     number 0 to 1       0.5      background music, heard only while musicOn
 *   musicOn   true or false       false    background music on or off
 *   muted     true or false       false    silences everything and keeps the volumes
 *
 * EVENTS besides the skater's own: 'click', 'hover', 'back' and 'menu' for buttons, 'run-start' and 'run-end' for
 * a timed run. If `update` is given `timeLeft` (seconds, or null outside a run) the run needs no events at all.
 */
import type { PerspectiveCamera } from 'three';
import type { Level } from '../level';
import type { CampusLevel } from '../world/campus';
import { renderAll, type SoundName, type Take } from './bank';
import { BoardSounds, type EventData, type Ground, type Rider } from './board';
import { GameSounds, type Score } from './game';
import { Ears, Mixer } from './mixer';
import { Music } from './music';
import { PlaceSounds, type Somebody, type Vehicle } from './place';
import { soundSettings } from './settings';

export { soundSettings } from './settings';
export type { SoundValues, VolumeName } from './settings';
export type { Somebody, Vehicle } from './place';

/** What is going on around the skater. Only the camera is needed. */
export interface WorldInfo {
  camera: PerspectiveCamera;
  /** The player is holding the brake. */
  braking?: boolean;
  /** Students, if there are any. Left out, a little talk is heard near the busiest buildings. */
  people?: readonly Somebody[];
  cars?: readonly Vehicle[];
  /** Seconds left in a timed run, null when there is none. */
  timeLeft?: number | null;
}
export interface SoundOptions {
  level: Level;
  /** Fallen leaves on the ground at a point, 0 to 1. Left out, they are taken to lie under the trees. */
  leavesAt?(x: number, z: number): number;
  /** False leaves the M key alone. */
  keys?: boolean;
}

/** The sounding part, on any audio context: the tests give it one that writes to memory. */
export class SoundStage {
  readonly mixer: Mixer; readonly board: BoardSounds; readonly place: PlaceSounds; readonly game: GameSounds; readonly music: Music;
  readonly ears = new Ears();
  private gravel = -1; private campus: CampusLevel | null; private toLook = 0; private leaves = 0; private loose = false;

  constructor(ctx: BaseAudioContext, bank: Map<SoundName, Take[]>, private readonly o: SoundOptions) {
    this.mixer = new Mixer(ctx, bank);
    this.board = new BoardSounds(this.mixer); this.game = new GameSounds(this.mixer); this.music = new Music(this.mixer);
    this.place = new PlaceSounds(this.mixer, this.ears, o.level);
    this.campus = 'campus' in o.level ? (o.level as CampusLevel) : null;
    if (this.campus) this.gravel = this.campus.campus.kinds.indexOf('gravel');
  }
  event(name: string, data?: EventData) { this.board.event(name, data); this.game.event(name); }

  update(dt: number, k: Rider, score: Score | null, w: WorldInfo) {
    this.ears.from(w.camera.matrixWorld.elements);
    if ((this.toLook -= dt) <= 0) {
      this.toLook = 0.09;
      const { x, z } = k.pos, c = this.campus, kind = c ? c.ground.kindAt(x, z) : -1;
      this.loose = !!c && kind === this.gravel && k.surface === 'brick';
      const lying = this.o.leavesAt ? this.o.leavesAt(x, z) : this.under(x, z);
      this.leaves = lying * (k.surface === 'grass' ? 0.9 : 0.35); // swept from the paths, mostly
    }
    const ground: Ground = this.loose ? 'gravel' : k.surface;
    this.board.update(dt, k, ground, this.leaves, !!w.braking);
    this.place.update(dt, k.vel.length(), k.mode === 'air', w.people, w.cars);
    if (score) this.game.score(score);
    if (w.timeLeft !== undefined) this.game.clock(w.timeLeft);
  }
  private best = 0;
  private readonly trunk = (d: number) => { this.best = Math.max(this.best, 1 - d / 8); };
  private under(x: number, z: number) { this.best = 0; this.place.trunks(x, z, this.trunk); return this.best; }
}

export interface Sound {
  /** Something happened: the skater's events by type, or one of the names listed above. */
  event(name: string, data?: EventData): void;
  /** Once a frame while playing, after the camera has moved. */
  update(dt: number, skater: Rider, scoring: Score | null, world: WorldInfo): void;
  readonly settings: typeof soundSettings;
  /** 'off' until the first click or key press, or where the browser has no sound. */
  readonly state: 'off' | 'on';
  dispose(): void;
}

const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const;
/** After this long without `update`, in milliseconds, the game counts as standing still. */
const STILL = 350, BEAT = 100;

export function createSound(o: SoundOptions): Sound {
  let ctx: AudioContext | null = null, stage: SoundStage | null = null, gone = false, seen = -1e9;
  const bank = renderAll();

  const wake = () => { if (ctx && !document.hidden && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {}); };
  /** Runs inside a click or key press. Safari only starts a context there, and only if something plays at once. */
  const unlock = () => {
    if (gone) return;
    if (!ctx) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      try {
        ctx = new Context({ latencyHint: 'interactive' });
        const s = ctx.createBufferSource();
        s.buffer = ctx.createBuffer(1, 1, 22050);
        s.connect(ctx.destination); s.start();
      } catch { ctx = null; return; } // no sound device
      const mine = ctx;
      void bank.then(async (b) => {
        if (gone) return;
        const made = new SoundStage(mine, b, o);
        let rest = performance.now();
        for (const n of [...b.keys()]) { made.mixer.buffers(n); if (performance.now() - rest > 8) { await new Promise((f) => setTimeout(f)); rest = performance.now(); } }
        if (gone) return;
        made.mixer.still(true);
        made.mixer.volumes(soundSettings.all(), 0.15);
        stage = made;
      }).catch((e) => console.warn('No sound:', e));
    }
    wake();
  };
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (o.keys === false || e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '') && (t as HTMLInputElement).type !== 'range') return;
    soundSettings.toggleMute();
  };
  const onHide = () => { if (document.hidden) void ctx?.suspend().catch(() => {}); else wake(); };
  for (const g of GESTURES) addEventListener(g, unlock, { capture: true, passive: true });
  addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('pageshow', wake); addEventListener('focus', wake);
  const stop = soundSettings.onChange((v) => stage?.mixer.volumes(v));
  // The slow beat: music, and noticing that the game has stopped. It also runs while a menu is open.
  const beat = setInterval(() => {
    if (!stage || ctx!.state !== 'running') return;
    if (performance.now() - seen > STILL) stage.mixer.still(true);
    stage.music.update(BEAT / 1000, soundSettings.get('musicOn') && !soundSettings.get('muted'));
  }, BEAT);

  return {
    settings: soundSettings,
    get state() { return stage && ctx?.state === 'running' ? 'on' : 'off'; },
    event(name, data) { if (stage && ctx!.state === 'running') stage.event(name, data); },
    update(dt, skater, scoring, world) {
      seen = performance.now();
      if (!stage || ctx!.state !== 'running') return;
      stage.mixer.still(false);
      stage.update(dt, skater, scoring, world);
    },
    dispose() {
      gone = true;
      clearInterval(beat); stop();
      for (const g of GESTURES) removeEventListener(g, unlock, { capture: true });
      removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      removeEventListener('pageshow', wake); removeEventListener('focus', wake);
      void ctx?.close().catch(() => {});
      ctx = null; stage = null;
    },
  };
}

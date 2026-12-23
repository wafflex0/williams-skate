/** Renders the game's sound to memory in a real browser, faster than real time. Driven by scripts/sound-check.cjs. */
import { PerspectiveCamera, Vector3 } from 'three';
import type { Level } from '../src/level';
import type { Solid } from '../src/park';
import { Physics } from '../src/physics';
import { Scoring } from '../src/scoring';
import { idleInput, Skater, type SkateInput } from '../src/skater';
import { SoundStage, type Vehicle } from '../src/sound';
import { renderAll } from '../src/sound/bank';
import type { Rider } from '../src/sound/board';
import { sane, type SoundValues } from '../src/sound/settings';
import type { Surface } from '../src/tuning';
import { loadCampus } from '../src/world/campus';
import { browserReader } from '../src/world/data';

const RATE = 48000, FPS = 60;
const empty: Level = { id: 'empty', title: '', hint: '', spawn: { pos: new Vector3(), yaw: 0 }, solids: [], rails: [], gaps: [] };
let campus: Level | null = null;

/** `frame` is called sixty times a second of sound, exactly when that sound is about to be made. */
async function record(seconds: number, level: Level, volumes: Partial<SoundValues>, frame: (stage: SoundStage, t: number, dt: number) => void) {
  const c = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE), stage = new SoundStage(c, await renderAll(), { level });
  stage.mixer.prepare();
  stage.mixer.volumes(sane(volumes), 0.005);
  let work = 0;
  for (let i = 0; i < seconds * FPS - 1; i++) void c.suspend(i / FPS).then(() => { const a = performance.now(); frame(stage, i / FPS, 1 / FPS); work += performance.now() - a; void c.resume(); });
  const started = performance.now(), out = await c.startRendering(), took = performance.now() - started;
  const l = out.getChannelData(0), r = out.getChannelData(1), pcm = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) { pcm[i * 2] = l[i]; pcm[i * 2 + 1] = r[i]; }
  let text = '';
  const bytes = new Uint8Array(pcm.buffer);
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { pcm: btoa(text), voices: stage.mixer.most, crossed: stage.board.crossed, load: took / 1000 / seconds, frameMs: work / (seconds * FPS) };
}
const still = () => ({ mode: 'ground', pos: new Vector3(), vel: new Vector3(), up: new Vector3(0, 1, 0), lean: 0, pushPhase: 0, surface: 'asphalt', flip: null, rail: null, slide: false, manual: false, balance: 0, bailT: 0 }) as { -readonly [K in keyof Rider]: Rider[K] };

/** Rolling, grinding or braking at one speed, board only. */
export function steady(seconds: number, speed: number, put: Partial<Rider>, braking = false, volumes: Partial<SoundValues> = { world: 0 }) {
  const k = Object.assign(still(), put), camera = new PerspectiveCamera();
  k.vel.set(0, 0, -speed);
  return record(seconds, empty, volumes, (s, _t, dt) => { k.pos.addScaledVector(k.vel, dt); s.update(dt, k, null, { camera, braking }); });
}
/** Single sounds, one a second, as the mixer plays them. */
export function single(names: string[], bus: 'board' | 'world' | 'game', gain: number) {
  let n = 0;
  return record(names.length, empty, {}, (s, t) => { if (t >= n && n < names.length) s.mixer.play(names[n++] as never, bus, gain); });
}
/** Music alone. */
export const music = (seconds: number) => record(seconds, empty, { musicOn: true }, (s, _t, dt) => s.music.update(dt, true));
/** The campus with nobody skating, beside the chapel, with a bell. */
export async function place(seconds: number, x: number, z: number, bell: boolean) {
  campus ??= await loadCampus(browserReader);
  const k = still(), camera = new PerspectiveCamera();
  camera.position.set(x, campus.ground && 'heightAt' in campus.ground ? (campus.ground as unknown as { heightAt(x: number, z: number): number }).heightAt(x, z) + 1.6 : 2, z);
  camera.updateMatrixWorld();
  let rung = !bell;
  return record(seconds, campus, {}, (s, t, dt) => { if (!rung && t > 1) { rung = true; s.place.ring(3); } s.update(dt, k, null, { camera }); });
}
/** One car going by at 13 metres a second, 5 metres away. */
export function carPass() {
  const camera = new PerspectiveCamera(), k = still(), car = { alive: true, x: -65, z: -5, v: 13 };
  return record(10, empty, {}, (s, _t, dt) => { car.x += car.v * dt; s.update(dt, k, null, { camera, cars: [car] }); });
}
/** Far too much at once, everything at full volume. */
export function crash() {
  const k = Object.assign(still(), { surface: 'brick' as Surface }), camera = new PerspectiveCamera(), cars: Vehicle[] = [4, 5, 6].map((z) => ({ alive: true, x: 0, z, v: 14 }));
  k.vel.set(0, 0, -14);
  let n = 0;
  return record(5, empty, { master: 1, board: 1, world: 1, music: 1, musicOn: true }, (s, t, dt) => {
    if (++n % 6 === 0) { s.event('bail', { reason: 'stairs' }); s.event('pop'); s.event('run-start'); s.mixer.play('land', 'board', 0.9, { rank: 9 }); s.mixer.play('metalHit', 'board', 0.8, { rank: 9 }); }
    k.mode = n % 90 < 60 ? 'ground' : 'grind'; k.rail = { kind: 'rail' };
    s.music.update(dt, true);
    s.update(dt, k, null, { camera, cars, braking: t % 1 < 0.5, timeLeft: 11 - t });
  });
}

const slab = (z0: number, z1: number, surface: Surface, top = 0): Solid => ({ profile: [[-z0, top - 1], [-z1, top - 1], [-z1, top], [-z0, top]], x0: -8, x1: 8, surface });
/** A straight course through every surface, skated by the game's own skater, heard beside the chapel. */
export async function ride() {
  campus ??= await loadCampus(browserReader);
  const stairs = Array.from({ length: 5 }, (_, i) => slab(118.6 + i * 0.36, 118.96 + i * 0.36, 'stairs', -0.17 * (i + 1)));
  const track: Level = {
    ...empty,
    solids: [slab(-10, 24, 'asphalt'), slab(24, 52, 'concrete'), slab(52, 66, 'brick'), slab(66, 84, 'concrete'), slab(84, 96, 'wood'), slab(96, 118.6, 'asphalt'), ...stairs, slab(120.4, 150, 'grass', -0.85), slab(122.4, 123, 'brick')],
    rails: [{ name: 'Rail', kind: 'rail', a: new Vector3(0, 0.38, -70), b: new Vector3(0, 0.38, -78.5) }, { name: 'Ledge', kind: 'ledge', a: new Vector3(0, 0.36, -101), b: new Vector3(0, 0.36, -107) }],
  };
  const physics = await Physics.create(track), k = new Skater(physics), score = new Scoring(), camera = new PerspectiveCamera();
  const car = { alive: true, x: -9, z: 60, v: 12 }, people = [0, 1, 2].map((i) => ({ alive: true, x: 9 + i, z: -58, clip: 'talk', leader: null }));
  // the course is laid beside the chapel for the ears only
  const X = 60, Z = 70, Y = (campus.ground as unknown as { heightAt(x: number, z: number): number }).heightAt(60, 40), log: string[] = [];
  let bank = 0, rung = false, fell = false;
  const plan = (): SkateInput => {
    const i = idleInput();
    if (fell) return i;
    const at = -k.pos.z, v = k.speed;
    if (k.mode === 'ground') i.push = v < (at < 50 ? 5 : 5.4) && at < 114;
    const pop = (from: number, to: number) => at > from && at < to && k.mode === 'ground';
    if (at > 8 && at < 14) i.steer = at < 9.5 || at > 12.5 ? 1 : -1; // a carve
    // crouch for a while, then let go at the mark
    for (const mark of [20, 36, 46, 69.1, 91, 99.9]) if (pop(mark - 2.6, mark)) { i.pop = true; i.push = false; }
    if (k.mode === 'air') {
      if (at > 36 && at < 43 && k.airTime > 0.05 && k.airTime < 0.07) i.flip = 'Kickflip';
      if (at > 91 && at < 95 && k.airTime > 0.05 && k.airTime < 0.07) i.flip = 'Pop Shove-it';
      if ((at > 69 && at < 78) || (at > 99.8 && at < 106)) i.grind = true;
    }
    if (k.mode === 'grind') i.steer = Math.max(-1, Math.min(1, k.balance * 3));
    if (at > 56 && at < 63 && k.mode === 'ground') { i.manual = true; i.push = false; i.lean = Math.max(-1, Math.min(1, -k.balance * 2.2)); }
    if (at > 109.5 && at < 111.5) i.brake = true;
    return i;
  };
  let last = '';
  const out = await record(30, campus, {}, (s, t, dt) => {
    bank += dt;
    let braking = false;
    while (bank > 1e-6) {
      const i = plan();
      if (t < 1) i.push = i.pop = false;
      braking = i.brake;
      k.step(1 / 120, i);
      if (Math.abs(k.pos.x) > 0.02 && k.mode === 'ground' && -k.pos.z > 15) { k.pos.x *= 0.98; k.yaw *= 0.97; k.vel.x *= 0.97; }
      for (const e of k.events.splice(0)) { score.handle(e); s.event(e.type, e); if (e.type === 'bail') fell = true; if (e.type !== 'hold') log.push(`${t.toFixed(2)} ${e.type} ${'name' in e ? e.name : 'reason' in e ? e.reason : ''} @${(-k.pos.z).toFixed(1)}`); }
      score.step(1 / 120, k.mode === 'ground' && !k.manual);
      bank -= 1 / 120;
    }
    if (last !== k.mode + k.surface) { last = k.mode + k.surface; log.push(`${t.toFixed(2)} ${k.mode} on ${k.surface} ${k.speed.toFixed(1)} m/s`); }
    if (t > 8) car.z -= car.v * dt;
    if (!rung && t > 3) { rung = true; s.place.ring(2); }
    camera.position.set(k.pos.x + X, k.pos.y + Y + 1.6, k.pos.z + Z + 4.5);
    camera.lookAt(k.pos.x + X, k.pos.y + Y + 1, k.pos.z + Z);
    camera.updateMatrixWorld();
    s.update(dt, k, score, { camera, braking, cars: [{ ...car, x: car.x + X, z: car.z + Z }].map((c, i) => Object.assign(shown[i], c)), people: people.map((p, i) => Object.assign(crowd[i], p, { x: p.x + X, z: p.z + Z })) });
  });
  return { ...out, log };
}
const shown = [{ alive: true, x: 0, z: 0, v: 0 }], crowd = [0, 1, 2].map(() => ({ alive: true, x: 0, z: 0, clip: 'talk', leader: null }));

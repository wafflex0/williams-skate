import * as THREE from 'three';
import GUI from 'lil-gui';
import { ChaseCamera } from './camera';
import { Home } from './home';
import { Input } from './input';
import { createLife } from './life';
import type { Level } from './level';
import { Minimap } from './minimap';
import { park } from './park';
import { loadArt } from './art';
import { trackMotion } from './art/gbuffer';
import { Pipeline } from './art/pipeline';
import { finish, finishNames } from './art/materials';
import { quality } from './art/quality';
import { Perf } from './perf';
import { pictureSettings } from './settings';
import { Physics } from './physics';
import { Rider } from './rider';
import { buildScene } from './scene';
import { Scoring } from './scoring';
import { idleInput, Skater, type SkateInput } from './skater';
import { createSound, type WorldInfo } from './sound';
import { tuning } from './tuning';
import { loadCampus, type CampusLevel } from './world/campus';
import { browserReader } from './world/data';

const STEP = 1 / 120;
const $ = (id: string) => document.getElementById(id)!;
/** Reflection probes of the test park: camera, box min, box max. */
const PROBES: [number, number, number][][] = [
  [[-4, 1.4, 18], [-30, 0, -4], [22, 9, 40]],
  [[0, 1.2, -18], [-30, 0, -40], [22, 9, 4]],
];
const BEST_KEY = 'williams-skate-best';

/** The campus is the game. ?level=park opens the test park, for tests only. */
const chosen = () => new URLSearchParams(location.search).get('level') ?? 'campus';

/** Home screen, map, pause and timed run. The test park goes without. */
let home: Home | null = null;

async function start() {
  const testPark = chosen() === 'park';
  if (!testPark) home = new Home();
  const bar = document.querySelector<HTMLElement>('#loadbar i');
  const progress = (f: number) => { if (bar) bar.style.width = `${Math.round(f * 100)}%`; home?.progress(f); };
  // Pictures first: the campus asks for finished materials while it is being built.
  await loadArt((f) => progress(f * (testPark ? 1 : 0.5)));
  const level: Level = testPark ? park : await loadCampus(browserReader, (f) => progress(0.5 + f * 0.35), new URLSearchParams(location.search).get('planting') !== 'off');
  document.title = testPark ? level.title : 'Skate Williams College';
  $('credit').textContent = level.credit ?? '';
  if ('campus' in level) home?.campus(level as CampusLevel);
  const canvas = $('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const world = buildScene(renderer, level), { scene, frame, sky } = world;
  const physics = await Physics.create(level); // after the scene, which adds lamp posts to run into
  const view = new Pipeline(renderer);
  view.sun = sky.sun;
  view.sky = sky.reflection;
  const skater = new Skater(physics);
  const rider = new Rider(physics);
  scene.add(rider.group);
  trackMotion(rider.group);
  const chase = new ChaseCamera(physics);
  const scoring = new Scoring();
  try { scoring.best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { /* storage blocked */ }
  let savedBest = scoring.best;
  const input = new Input();
  const sound = createSound({ level }), around: WorldInfo = { camera: chase.camera };
  const map = 'campus' in level ? new Minimap($('map') as HTMLCanvasElement, level as CampusLevel) : null;
  let paused = false, ready = false;
  let last = 0, work = 0; // when the last frame began, and our script time in it

  const life = await createLife(level, scene, { camera: chase.camera, physics, benches: world.benches, moved: () => { chase.snap(skater); view.cut(); } });
  if (life) { around.people = life.students.people; around.cars = life.traffic.cars; }

  const resize = () => {
    view.resize(innerWidth, innerHeight);
    chase.camera.aspect = innerWidth / innerHeight;
    chase.camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  const perf = new Perf(view, renderer, world);
  // A changed preset builds new shaders: do all of it now, behind the menu.
  const settle = async () => { if (!ready) return; paused = true; draw(0); await view.warm(scene, chase.camera, level.scenery); draw(0); perf.settle(); paused = false; last = 0; };
  const readout = pictureSettings(perf, () => { if (!home?.open) canvas.focus(); });
  quality.onChange(settle);

  // ---- keys
  const respawn = (toStart: boolean) => { skater.reset(toStart); chase.snap(skater); view.cut(); };
  const benchmark = async (rideSeconds = 12) => {
    paused = true;
    await perf.benchmark(chase.camera, (s) => readout.say(s, 60), rideSeconds);
    const ok = await perf.copy();
    readout.say(`${perf.result}\n\n${ok ? 'Copied. Paste it to us.' : 'Press C to copy this.'}`, 30);
    chase.snap(skater); paused = false; last = 0;
  };
  const copy = async () => readout.say((await perf.copy()) ? 'Copied the readout as text.' : perf.report(), 3);
  let gui: GUI | null = null;
  const togglePanel = () => {
    if (gui) { gui.destroy(); gui = null; return; }
    gui = new GUI({ title: 'Tuning (not saved)' });
    for (const key of Object.keys(tuning) as (keyof typeof tuning)[]) gui.add(tuning, key, 0, Math.max(1, tuning[key] * 3));
    gui.add({ copy: () => navigator.clipboard?.writeText(JSON.stringify(tuning, null, 2)).catch(() => {}) }, 'copy').name('Copy values');
  };
  input.onKey = {
    ...home?.keys,
    KeyR: () => respawn(false), KeyT: () => respawn(true), Backquote: togglePanel, KeyP: () => readout.toggle(), KeyC: copy, KeyB: () => benchmark(), KeyV: () => chase.recentre(),
  };
  input.playing = () => ready && !paused && !home?.open;

  // ---- one physics step
  let messageTime = 0;
  const step = (i: SkateInput) => {
    skater.step(STEP, i);
    for (const e of skater.events.splice(0)) {
      scoring.handle(e);
      sound.event(e.type, e);
      if (e.type === 'respawn') { chase.snap(skater); view.cut(); }
      if (e.type === 'bail') messageTime = 0;
    }
    scoring.step(STEP, skater.mode === 'ground' && !skater.manual);
  };

  // ---- HUD
  let shown = '';
  const text = (id: string, t: string) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
  let placeTime = 1;
  const hud = (dt: number) => {
    placeTime += dt;
    if (level.placeAt && (placeTime > 0.25 || !dt)) { placeTime = 0; text('place', level.placeAt(skater.pos.x, skater.pos.z)); }
    map?.draw(skater.pos.x, skater.pos.z, chase.facing, chase.heading);
    text('total', scoring.total.toLocaleString('en-US'));
    text('best', `Best combo ${scoring.best.toLocaleString('en-US')}`);
    text('speed', `${(skater.speed * 2.237).toFixed(0)} mph`);
    const boost = $('boost'), left = Math.round(skater.boost * 100);
    text('boostName', skater.boostHot ? 'Cooling down' : 'Boost');
    ($('boostFill') as HTMLElement).style.transform = `scaleX(${skater.boost.toFixed(3)})`;
    boost.classList.toggle('on', skater.boosting);
    boost.classList.toggle('hot', skater.boostHot);
    if (boost.getAttribute('aria-valuenow') !== String(left)) boost.setAttribute('aria-valuenow', String(left));
    text('comboPoints', scoring.combo.length ? `${scoring.base.toLocaleString('en-US')} × ${scoring.multiplier}` : '');
    text('comboNames', scoring.combo.slice(-6).map((c) => c.name).join('  +  '));
    if (scoring.message !== shown) { shown = scoring.message; messageTime = 0; }
    messageTime += dt;
    text('message', messageTime < 2 ? scoring.message : '');
    const bal = $('balance');
    const active = skater.mode === 'grind' || skater.manual;
    bal.style.display = active ? 'block' : 'none';
    bal.classList.toggle('vertical', skater.manual);
    const pin = bal.firstElementChild as HTMLElement;
    const at = 50 - THREE.MathUtils.clamp(skater.balance, -1, 1) * 50;
    pin.style.left = skater.manual ? '' : `${at}%`;
    pin.style.top = skater.manual ? `${at}%` : '';
    if (scoring.best > savedBest) {
      savedBest = scoring.best;
      try { localStorage.setItem(BEST_KEY, String(savedBest)); } catch { /* storage blocked */ }
    }
  };

  const draw = (dt: number) => {
    rider.update(skater, dt);
    const focus = rider.focus(skater);
    chase.update(skater, focus, dt);
    frame(focus, chase.camera);
    life?.update(dt, skater);
    hud(dt);
    view.render(scene, chase.camera, dt);
  };
  chase.snap(skater);
  draw(0);
  if (testPark) {
    // Reflections of the surroundings, photographed once without the skater.
    rider.group.visible = false;
    for (const [at, min, max] of PROBES) view.addProbe(scene, new THREE.Vector3(...at), new THREE.Vector3(...min), new THREE.Vector3(...max));
    rider.group.visible = true;
  }
  // The campus goes to the graphics card a tile at a time, on a tiny picture and without its trees and grass.
  const dressing = world.layers.map((l) => l[1]);
  const ask = new URLSearchParams(location.search), warm = ask.get('warm') !== 'off'; // tools that take single pictures skip the warm-up
  if (level.warm && warm) {
    view.resize(96, 54);
    for (const d of dressing) d.visible = false;
    await level.warm(() => view.render(scene, chase.camera, 0), (f) => progress(0.85 + f * 0.1));
    for (const d of dressing) d.visible = true;
    resize();
  }
  draw(0);
  // Compile, upload and draw everything once in several directions, so play never waits for it.
  if (warm) await view.warm(scene, chase.camera, level.scenery);
  for (let a = 0; a < 4; a++) { chase.camera.rotation.set(0, a * Math.PI / 2, 0); chase.camera.updateMatrixWorld(); frame(skater.pos, chase.camera); view.render(scene, chase.camera, 0); }
  view.finish();
  chase.snap(skater);
  draw(0);
  document.getElementById('loading')?.remove();
  perf.settle();
  ready = true;
  home?.ready({
    canvas, skater, scoring, chase, physics, rider, draw, busy: () => world.busy(), cut: () => view.cut(), sound: (name) => sound.event(name),
    view: (camera, focus, dt) => { frame(focus, camera); view.render(scene, camera, dt); },
  });

  let clock = 100; // for the test hook
  let bank = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    if (paused) return;
    if (home?.frame(now)) { last = bank = 0; return; }
    if (last && now - last < 10.5) return; // 60 a second is the goal; faster screens skip every other turn
    const ms = last ? now - last : 1000 / 60;
    last = now;
    // near enough to 60 a second counts as exactly that: two physics steps to every picture
    const dt = Math.abs(ms - 1000 / 60) < 2.5 ? 1 / 60 : Math.min(0.1, ms / 1000);
    bank += dt;
    const i = input.read();
    while (bank >= STEP - 1e-6) {
      step(i);
      i.flip = null;
      input.consumeFlip();
      bank -= STEP;
    }
    const turned = input.look(dt);
    chase.turn(turned.left, turned.higher, turned.zoom);
    perf.frame(ms, work);               // the time up to this frame belongs to what the last one did
    draw(dt);
    home?.play(dt);
    around.braking = i.brake;
    around.timeLeft = home?.run.on ? home.run.left : null;
    sound.update(dt, skater, scoring, around);
    work = performance.now() - now;
    perf.note(world.busy());
    perf.note(view.tune(ms / 1000));
    readout.frame();
  });

  // Test hook: drive the game step by step, independent of frame rate.
  Object.assign(window, {
    game: {
      level, life, home, sound,
      skater, scoring, chase, camera: chase.camera, renderer, view, scene, quality, perf, benchmark, finish, finishNames,
      /** Draw from any point, for screenshots. */
      shoot: (from: number[], to: number[], fov = 50, settle = 12) => {
        const c = chase.camera;
        c.position.fromArray(from); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(to[0], to[1], to[2]);
        view.cut();
        // let temporal filtering settle, with the wind blowing
        for (let i = 0; i < settle; i++) { frame(rider.focus(skater), c, 100 + i / 60); life?.update(1 / 60, skater); view.render(scene, c, 1 / 60); }
      },
      /** What the last picture took: draw calls and triangles without the shadow pass, and with it. */
      count: () => {
        const all = { ...view.stats }, lit = sky.sun;
        lit.castShadow = false; view.render(scene, chase.camera, 0);
        const plain = { ...view.stats };
        lit.castShadow = true; view.render(scene, chase.camera, 0);
        return { calls: plain.calls, triangles: plain.triangles, shadowCalls: all.calls - plain.calls, shadowTriangles: all.triangles - plain.triangles };
      },
      pause: (p: boolean) => { paused = p; },
      place: (x: number, y: number, z: number, speed = 0, yaw = 0) => {
        skater.place(new THREE.Vector3(x, y, z), yaw);
        skater.vel.copy(skater.forward()).multiplyScalar(speed);
        chase.snap(skater);
      },
      advance: (seconds: number, i: Partial<SkateInput> = {}) => {
        const steps = Math.round(seconds / STEP);
        if (steps > 24) view.cut();
        for (let t = 0; t < steps; t++) {
          step({ ...idleInput(), ...i });
          i = { ...i, flip: null };
          rider.update(skater, STEP);
          chase.update(skater, rider.focus(skater), STEP);
          if (t % 2 === (steps - 1) % 2) life?.update(STEP * 2, skater);
          if (t % 2 !== (steps - 1) % 2 || steps - t > 24) continue; // the last frames are drawn at 60 a second
          frame(rider.focus(skater), chase.camera, (clock += 1 / 60));
          hud(1 / 60);
          view.render(scene, chase.camera, 1 / 60);
        }
      },
    },
  });
}

start().catch((e) => {
  console.error(e);
  document.getElementById('loading')?.remove();
  const why = 'The game could not start. It needs a browser with WebGL 2.';
  if (home) home.fail(why); else $('message').textContent = why;
});

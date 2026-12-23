import * as THREE from 'three';
import GUI from 'lil-gui';
import { ChaseCamera } from './camera';
import { Input } from './input';
import type { Level } from './level';
import { Minimap } from './minimap';
import { park } from './park';
import { loadArt } from './art';
import { trackMotion } from './art/gbuffer';
import { Pipeline } from './art/pipeline';
import { quality } from './art/quality';
import { pictureSettings } from './settings';
import { Physics } from './physics';
import { Rider } from './rider';
import { buildScene } from './scene';
import { Scoring } from './scoring';
import { idleInput, Skater, type SkateInput } from './skater';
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

async function start() {
  const bar = $('loadbar').firstElementChild as HTMLElement;
  const progress = (f: number) => { bar.style.width = `${Math.round(f * 100)}%`; };
  const testPark = chosen() === 'park';
  // Pictures first: the campus asks for finished materials while it is being built.
  await loadArt((f) => progress(f * (testPark ? 1 : 0.5)));
  const level: Level = testPark ? park : await loadCampus(browserReader, (f) => progress(0.5 + f * 0.35));
  document.title = `Williams Skate: ${level.title}`;
  $('levelTitle').textContent = level.title;
  $('levelHint').textContent = level.hint;
  $('credit').textContent = level.credit ?? '';
  const canvas = $('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const { scene, frame, sky, dressing } = buildScene(renderer, level);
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
  const map = 'campus' in level ? new Minimap($('map') as HTMLCanvasElement, level as CampusLevel) : null;

  const resize = () => {
    view.resize(innerWidth, innerHeight);
    chase.camera.aspect = innerWidth / innerHeight;
    chase.camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  const meter = pictureSettings(view, () => canvas.focus());

  // ---- keys
  const help = $('help');
  const toggleHelp = () => { help.classList.toggle('hidden'); canvas.focus(); };
  $('start').onclick = toggleHelp;
  const respawn = (toStart: boolean) => { skater.reset(toStart); chase.snap(skater); view.cut(); };
  let gui: GUI | null = null;
  const togglePanel = () => {
    if (gui) { gui.destroy(); gui = null; return; }
    gui = new GUI({ title: 'Tuning (not saved)' });
    for (const key of Object.keys(tuning) as (keyof typeof tuning)[]) gui.add(tuning, key, 0, Math.max(1, tuning[key] * 3));
    gui.add({ copy: () => navigator.clipboard?.writeText(JSON.stringify(tuning, null, 2)).catch(() => {}) }, 'copy').name('Copy values');
  };
  input.onKey = { KeyR: () => respawn(false), KeyT: () => respawn(true), KeyH: toggleHelp, Tab: togglePanel };

  // ---- one physics step
  let messageTime = 0;
  const step = (i: SkateInput) => {
    skater.step(STEP, i);
    for (const e of skater.events.splice(0)) {
      scoring.handle(e);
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
    map?.draw(skater.pos.x, skater.pos.z, chase.heading);
    text('total', scoring.total.toLocaleString('en-US'));
    text('best', `Best combo ${scoring.best.toLocaleString('en-US')}`);
    text('speed', `${(skater.speed * 2.237).toFixed(0)} mph`);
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
  if (level.warm) {
    view.resize(96, 54); // every shader and mesh gets used once, on a tiny picture
    for (const d of dressing) d.visible = false;
    await level.warm(() => view.render(scene, chase.camera, 0), (f) => progress(0.85 + f * 0.15));
    for (const d of dressing) d.visible = true;
    resize();
  }
  draw(0);
  $('loading').remove();

  let paused = false;
  let clock = 100; // for the test hook
  let last = performance.now();
  let bank = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    const was = last;
    last = now;
    if (paused) return;
    bank += dt;
    const i = input.read();
    while (bank >= STEP) {
      step(i);
      i.flip = null;
      input.consumeFlip();
      bank -= STEP;
    }
    draw(dt);
    view.tune((now - was) / 1000);
    meter(now - was);
  });

  // Test hook: drive the game step by step, independent of frame rate.
  Object.assign(window, {
    game: {
      level,
      skater, scoring, camera: chase.camera, renderer, view, scene, quality,
      /** Draw from any point, for screenshots. */
      shoot: (from: number[], to: number[], fov = 50, settle = 12) => {
        const c = chase.camera;
        c.position.fromArray(from); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(to[0], to[1], to[2]);
        view.cut();
        // let temporal filtering settle, with the wind blowing
        for (let i = 0; i < settle; i++) { frame(rider.focus(skater), c, 100 + i / 60); view.render(scene, c, 1 / 60); }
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
  $('message').textContent = 'The game could not start. It needs a browser with WebGL 2.';
});

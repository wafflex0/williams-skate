import * as THREE from 'three';
import GUI from 'lil-gui';
import { ChaseCamera } from './camera';
import { Input } from './input';
import { createLife } from './life';
import type { Level } from './level';
import { Minimap } from './minimap';
import { park } from './park';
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
const BEST_KEY = 'williams-skate-best';

/** ?level=park or #park opens the test park; the campus is the default. */
function chosen(): string {
  return new URLSearchParams(location.search).get('level') ?? (location.hash.slice(1) || 'campus');
}

async function start() {
  const level: Level = chosen() === 'park' ? park : await loadCampus(browserReader, (done) => { $('levelHint').textContent = `Building the campus… ${Math.round(done * 100)}%`; });
  document.title = `Williams Skate: ${level.title}`;
  $('levelTitle').textContent = level.title;
  $('credit').textContent = level.credit ?? '';
  document.querySelectorAll<HTMLAnchorElement>('#levels a').forEach((a) => {
    const id = a.hash.slice(1);
    if (id === level.id) a.setAttribute('aria-current', 'page');
    // The hash works in a page opened from a file as well as from a server.
    a.onclick = (e) => { e.preventDefault(); if (id === level.id) return; history.replaceState(null, '', `${location.pathname}#${id}`); location.reload(); };
  });
  const physics = await Physics.create(level);
  const canvas = $('view') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.62;

  const { scene, follow } = buildScene(renderer, level);
  const skater = new Skater(physics);
  const rider = new Rider(physics);
  scene.add(rider.group);
  const chase = new ChaseCamera(physics);
  const scoring = new Scoring();
  try { scoring.best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { /* storage blocked */ }
  let savedBest = scoring.best;
  const input = new Input();
  const map = 'campus' in level ? new Minimap($('map') as HTMLCanvasElement, level as CampusLevel) : null;

  const life = await createLife(level, scene, { camera: chase.camera, physics, moved: () => chase.snap(skater) });

  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    chase.camera.aspect = innerWidth / innerHeight;
    chase.camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  // ---- keys
  const help = $('help');
  const toggleHelp = () => { help.classList.toggle('hidden'); canvas.focus(); };
  $('start').onclick = toggleHelp;
  const respawn = (toStart: boolean) => { skater.reset(toStart); chase.snap(skater); };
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
      if (e.type === 'respawn') chase.snap(skater);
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
    follow(focus);
    life?.update(dt, skater);
    hud(dt);
    renderer.render(scene, chase.camera);
  };
  chase.snap(skater);
  await level.warm?.(() => renderer.render(scene, chase.camera));
  $('levelHint').textContent = level.hint;

  let paused = false;
  let last = performance.now();
  let bank = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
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
  });

  // Test hook: drive the game step by step, independent of frame rate.
  Object.assign(window, {
    game: {
      level, life, scene, skater, scoring, camera: chase.camera, renderer,
      pause: (p: boolean) => { paused = p; },
      place: (x: number, y: number, z: number, speed = 0, yaw = 0) => {
        skater.place(new THREE.Vector3(x, y, z), yaw);
        skater.vel.copy(skater.forward()).multiplyScalar(speed);
        chase.snap(skater);
      },
      advance: (seconds: number, i: Partial<SkateInput> = {}) => {
        for (let t = 0; t < Math.round(seconds / STEP); t++) {
          step({ ...idleInput(), ...i });
          i = { ...i, flip: null };
          rider.update(skater, STEP);
          chase.update(skater, rider.focus(skater), STEP);
          if (t % 2) life?.update(STEP * 2, skater);
        }
        draw(0);
      },
    },
  });
}

start().catch((e) => {
  console.error(e);
  $('message').textContent = 'The game could not start. It needs a browser with WebGL 2.';
});

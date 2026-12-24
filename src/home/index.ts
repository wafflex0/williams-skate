import './home.css';
import { PerspectiveCamera, Vector3 } from 'three';
import { effects, quality, type QualityName } from '../art/quality';
import type { ChaseCamera } from '../camera';
import type { Physics } from '../physics';
import type { Rider } from '../rider';
import type { Scoring } from '../scoring';
import type { Skater } from '../skater';
import type { CampusLevel } from '../world/campus';
import backdrop from './backdrop.webp?url';
import { button, choice, el } from './dom';
import { flights, fly, orbitOf, SHOT_SECONDS, type Orbit } from './flight';
import { MapScreen } from './mapscreen';
import { centre } from './mapview';
import { Places } from './places';
import { clock, Run } from './run';
import { SafeStart, type Start } from './safe';
import { howSheet, icon, settingSheet, slider, toggle, trickSheet, type SettingRow } from './sheets';
import { CAMERA, DEFAULTS, loadSettings, LOOK, recall, remember, saveSettings, sound } from './store';

/** The parts of the running game the home screen needs. */
export interface Game {
  canvas: HTMLCanvasElement;
  skater: Skater;
  scoring: Scoring;
  chase: ChaseCamera;
  physics: Physics;
  /** The skater's model, out of the picture during camera flights. */
  rider: Rider;
  /** Draws the world from any camera, with grass and shadows around `focus`. */
  view(camera: PerspectiveCamera, focus: Vector3, dt: number): void;
  /** Draws the normal picture behind the skater, without moving anyone. */
  draw(dt: number): void;
  /** Says what the last picture had to load, or nothing. */
  busy(): string;
  /** Plays a menu sound. */
  sound(name: 'click' | 'hover' | 'back' | 'menu'): void;
  /** Tells the picture that the camera has jumped. */
  cut(): void;
}

type View = 'front' | 'pause' | 'over' | 'how' | 'tricks' | 'settings' | 'map' | 'closed';
const tabs: [View, string][] = [['how', 'How to play'], ['map', 'Map'], ['tricks', 'Tricks'], ['settings', 'Settings']];
const LAST = 'williams-skate-last';
const points = (n: number) => n.toLocaleString('en-US');
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Home screen, map, pause menu, settings and timed run. While it is open the game stands still. */
export class Home {
  readonly run = new Run();
  readonly settings = loadSettings();
  readonly map: MapScreen;
  view: View = 'front';
  /** The element is called #help because the scripts that take pictures hide it by that name. */
  readonly root = el('div', { id: 'help', className: 'home', role: 'dialog', 'aria-label': 'Skate Williams College' });

  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private game: Game | null = null;
  private places: Places | null = null;
  private readonly camera = new PerspectiveCamera(46, 1, 0.3, 5000);
  private readonly wipe = el('div', { className: 'wipe', hidden: true }, el('i'), el('i'), el('i'));
  private readonly start = button('Skate', () => this.begin(false), 'go');
  private readonly loading = el('span', { className: 'loading', role: 'status' }, 'Loading');
  private readonly timedBest = el('small');
  private readonly nav = el('nav', { 'aria-label': 'Menu' });
  private readonly back = button('Back', () => this.leave(), 'back');
  private readonly pauseLead = el('p', { className: 'lead' });
  private readonly overTitle = el('h2'); private readonly overScore = el('p', { className: 'score' }); private readonly overLead = el('p', { className: 'lead' });
  private readonly clock = el('div', { id: 'runclock', hidden: true }); private readonly time = el('b'); private readonly tally = el('span');
  private syncs: (() => void)[] = [];
  /** Where Back goes: the home screen, the pause menu, the result, or play itself. */
  private from: View = 'front';
  /** Has play begun since the home screen? */
  private playing = false;
  private queued: (() => void) | null = null;
  private moving = false;
  /** The camera has been elsewhere, so the grass around the skater must come back before play. */
  private astray = true;
  private shots: Orbit[] = [];
  private shotAt = 0; private shot = -1; private last = 0; private still = false;
  private look: Orbit | null = null; private lookSince = 0; private lookFrames = 0; private lookLast = 0; private lookCost = 16;
  private pad: boolean[] = [];
  private size = '';

  constructor() {
    document.getElementById('help')?.remove();
    document.getElementById('loading')?.remove();
    this.map = new MapScreen(this.calm);
    this.map.onSelect = (t) => this.lookAt(t ? centre(t) : null, t?.kind === 'building' ? Math.sqrt(t.b.area) : 8, t?.kind === 'building' ? t.b.height : 3);
    this.map.onSkate = (s) => this.travel(s, !this.playing ? 'free' : this.run.on ? 'timed' : 'keep');

    this.start.id = 'start';
    this.start.append(el('i', { className: 'fill' }));
    const timed = button('2-minute run', () => this.begin(true), 'second', this.timedBest);
    const front = el('section', { className: 'front', data: { sheet: 'front' } },
      el('h1', {}, el('span', {}, 'Skate'), el('span', {}, 'Williams College')),
      el('p', { className: 'lead' }, 'The real campus, full size. Find a line, link your tricks, beat your best.'),
      el('div', { className: 'main' }, this.start, timed), this.loading,
      matchMedia('(hover: none) and (pointer: coarse)').matches && el('p', { className: 'touch' }, 'Skating needs a keyboard or a gamepad. The map works by touch.'),
      el('p', { className: 'fine' }, 'A fan project, not made by the college.'));
    const pause = el('section', { className: 'pause', data: { sheet: 'pause' }, 'aria-label': 'Paused' }, el('h2', {}, 'Paused'), this.pauseLead,
      el('div', { className: 'list' }, button('Resume', () => this.resume(), 'go'), button('Map', () => this.show('map')), button('Restart', () => this.restart()), button('Settings', () => this.show('settings')), button('Home', () => this.goHome())));
    const over = el('section', { className: 'pause over', data: { sheet: 'over' }, 'aria-label': 'Result' }, this.overTitle, this.overScore, this.overLead,
      el('div', { className: 'list' }, button('Again', () => this.again(), 'go'), button('Free skate', () => { this.run.stop(); this.resume(); }), button('Map', () => this.show('map')), button('Home', () => this.goHome())));
    this.back.prepend(icon('M10 3L4.5 8l5.5 5'));
    this.nav.append(this.back, ...tabs.map(([v, t]) => { const b = button(t, () => this.show(v)); b.dataset.tab = v; return b; }));
    const picture = el('div', { className: 'backdrop' });
    picture.style.backgroundImage = `url(${backdrop})`;
    this.map.root.dataset.sheet = 'map';
    this.root.append(picture, el('div', { className: 'veil' }), front, pause, over, howSheet(), trickSheet(), this.settingsSheet(), this.map.root, this.nav);
    this.clock.append(this.time, this.tally);
    document.body.append(this.root, this.clock, this.wipe);
    document.getElementById('credit')!.textContent = 'Map data © OpenStreetMap contributors';
    this.listen();
    this.show('front');
    document.body.classList.toggle('no-speed', !this.settings.speed);
  }

  // ---- called by the game
  /** Loading, from 0 to 1. */
  progress(f: number) {
    this.root.style.setProperty('--loaded', String(f));
    this.loading.textContent = `Loading ${Math.round(f * 100)}%`;
  }
  /** The campus data has arrived: the map can be used while the rest loads. */
  campus(level: CampusLevel) {
    this.places = new Places(level);
    this.map.open(level, this.places);
    this.shots = flights(this.places);
  }
  /** Everything is loaded and ready to play. */
  ready(game: Game) {
    this.game = game;
    this.map.use(new SafeStart(this.places!, game.physics));
    this.root.classList.add('ready');
    this.loading.textContent = '';
    this.apply();
    this.syncs.forEach((f) => f());
    this.queued?.();
    this.queued = null;
  }
  fail(message: string) { this.loading.textContent = message; this.start.disabled = true; }
  /** Call every frame. True while the game must stand still. */
  frame(now: number): boolean {
    this.pads();
    if (this.view === 'closed' && !this.moving) return false;
    if (this.view === 'map') this.map.frame(now);
    if (!this.game || this.moving) return true;
    const size = `${innerWidth}x${innerHeight}`, resized = size !== this.size;
    this.size = size;
    const inPlay = this.playing && this.view !== 'map';
    if (inPlay) { if (resized || this.astray) this.behind(); }
    else if (this.view === 'map') this.preview(now);
    else this.tour(now, resized);
    if (this.view === 'map' || this.view === 'front') this.map.view?.prepare();
    return true;
  }
  /** Call after every frame of play. */
  play(dt: number) {
    const { run } = this, g = this.game!;
    if (run.update(dt, g.scoring)) { this.clock.hidden = true; this.result(); return; }
    if (this.clock.hidden === run.on) this.clock.hidden = !run.on;
    if (!run.on) return;
    const t = run.left > 0 ? clock(run.left) : 'Last combo', s = points(run.score);
    if (this.time.textContent !== t) { this.time.textContent = t; this.clock.classList.toggle('short', run.left <= 10); }
    if (this.tally.textContent !== s) this.tally.textContent = s;
  }
  /** Extra keys while playing. */
  get keys(): Record<string, () => void> {
    const map = () => this.show('map'), pause = () => this.pause();
    return {
      KeyN: map, Tab: map, Escape: pause, KeyH: pause,
      ...Object.fromEntries((this.places?.level.spots ?? []).map((s, i) => [`Digit${i + 1}`, () => this.travel({ x: s.pos.x, y: s.pos.y, z: s.pos.z, yaw: s.yaw, moved: 0 }, this.run.on ? 'timed' : 'keep')])),
    };
  }
  get open() { return this.view !== 'closed' || this.moving; }

  // ---- views
  pause() { if (this.playing && !this.open) { this.game!.sound('menu'); this.show('pause'); } }
  show(view: View) {
    if (this.moving) return;
    const was = this.view;
    if (['front', 'pause', 'over'].includes(view) || was === 'closed') this.from = view === 'map' && was === 'closed' ? 'closed' : view;
    this.view = view;
    this.root.hidden = view === 'closed';
    this.root.dataset.view = view;
    document.body.classList.toggle('home-open', view !== 'closed');
    for (const s of this.root.querySelectorAll<HTMLElement>('[data-sheet]')) s.hidden = s.dataset.sheet !== view;
    for (const b of this.nav.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-current', b.dataset.tab === view ? 'page' : 'false');
    this.back.hidden = ['front', 'pause', 'over'].includes(view);
    (this.back.lastElementChild as HTMLElement).textContent = this.from === 'closed' ? 'Resume' : 'Back';
    this.game?.canvas.setAttribute('tabindex', view === 'closed' ? '0' : '-1');
    this.timedBest.textContent = this.run.best ? `Best ${points(this.run.best)}` : '';
    if (view === 'pause') this.pauseLead.textContent = this.run.on ? `${clock(this.run.left)} left, ${points(this.run.score)} points` : this.game!.scoring.best ? `Best combo ${points(this.game!.scoring.best)}` : 'Free skate';
    if (view === 'map') {
      this.map.verb = this.playing && this.run.on ? 'Restart run here' : 'Skate here';
      const s = this.playing && this.game ? this.game.skater : null;
      this.map.shown(s && { x: s.pos.x, z: s.pos.z, yaw: s.yaw });
      if (was === 'closed') this.map.select(null);
    }
    this.syncs.forEach((f) => f());
    if (view === 'front' && was === 'front') return; // nothing to take the focus from yet
    const first = view === 'map' ? null : this.root.querySelector<HTMLElement>(`[data-sheet="${view}"] .go`);
    if (view === 'closed') this.game?.canvas.focus({ preventScroll: true });
    else if (view === 'map') this.map.focus();
    else if (first) first.focus({ preventScroll: true });
    else this.back.focus({ preventScroll: true });
    this.last = 0;
  }
  /** One step back: from a card to the map, to the menu, to play. */
  private leave() {
    if (this.view === 'map' && this.from !== 'closed' && this.map.selected) this.map.select(null);
    if (this.from === 'closed') this.resume(); else this.show(this.from);
  }
  private escape() {
    if (this.moving || this.view === 'front') return;
    this.game?.sound('back');
    if (this.view === 'map' && this.map.back()) return;
    if (this.view === 'pause') this.resume();
    else if (this.view === 'over') { this.run.stop(); this.resume(); }
    else this.leave();
  }
  private goHome() { this.run.stop(); this.clock.hidden = true; this.playing = false; this.shot = -1; this.map.select(null); this.show('front'); }
  private result() {
    const { run } = this;
    this.overTitle.textContent = run.record ? 'New best' : 'Time';
    this.overScore.textContent = points(run.score);
    this.overLead.textContent = run.record ? 'Your best two minutes so far.' : `Your best is ${points(run.best)}.`;
    this.show('over');
  }

  // ---- starting and travelling
  private lastStart(): Start | null {
    try {
      const s = JSON.parse(recall(LAST) ?? 'null') as Start | null;
      if (s && [s.x, s.z, s.yaw].every(Number.isFinite)) return this.safe(s);
    } catch { /* nothing saved */ }
    const s = this.places!.level.spawn;
    return { x: s.pos.x, y: s.pos.y, z: s.pos.z, yaw: s.yaw, moved: 0 };
  }
  private safe(s: Start) { return new SafeStart(this.places!, this.game!.physics).find(s.x, s.z, s.yaw); }
  private begin(timed: boolean) {
    if (!this.game) { this.queued = () => this.begin(timed); this.start.classList.add('queued'); this.start.firstElementChild!.textContent = 'Get ready'; return; }
    this.start.classList.remove('queued'); this.start.firstElementChild!.textContent = 'Skate';
    const s = this.lastStart();
    if (s) this.travel(s, timed ? 'timed' : 'free');
  }
  private again() { const s = this.lastStart(); if (s) this.travel(s, 'timed'); }
  private restart() { const s = this.lastStart(); if (s) this.travel(s, this.run.on ? 'timed' : 'free'); }
  private resume() {
    if (this.astray) this.travel(null, 'keep'); else this.show('closed');
  }
  /** Goes somewhere behind a sweep across the screen, and waits there until everything around is drawn. `to` null: back to the skater. */
  async travel(to: Start | null, mode: 'free' | 'timed' | 'keep') {
    const g = this.game;
    if (!g || this.moving) return;
    this.moving = true;
    this.wipe.hidden = false;
    this.wipe.className = 'wipe in';
    await wait(this.calm ? 130 : 380);
    if (to) {
      g.skater.place(new Vector3(to.x, to.y, to.z), to.yaw);
      g.scoring.handle({ type: 'respawn' });
      remember(LAST, JSON.stringify(to));
    }
    if (mode !== 'keep') g.scoring.fresh();
    if (mode === 'timed') this.run.start(g.scoring); else if (mode === 'free') this.run.stop();
    this.playing = true;
    this.moving = false; this.show('closed'); this.moving = true;
    if (to) g.chase.snap(g.skater);
    g.cut();
    g.rider.group.visible = true;
    for (let i = 0; i < 24; i++) { g.draw(1 / 60); await nextFrame(); if (i >= 5 && !g.busy()) break; }
    this.astray = false;
    this.wipe.className = 'wipe out';
    this.moving = false;
    await wait(this.calm ? 130 : 420);
    if (!this.moving) this.wipe.hidden = true;
  }

  // ---- pictures behind the menus
  /** The paused game itself. */
  private behind() {
    const g = this.game!;
    g.rider.group.visible = true;
    if (this.astray) g.cut();
    for (let i = 0; i < (this.astray ? 4 : 1); i++) g.draw(this.astray ? 1 / 60 : 0);
    this.astray = false;
  }
  private tour(now: number, resized: boolean) {
    const g = this.game!;
    if (!this.shots.length) return;
    if (this.last && now - this.last < 10.5) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    if (this.calm) { // one still picture
      if (this.still && !resized) return;
      this.still = true;
      this.shot = 0;
      g.cut();
      for (let i = 0; i < 8; i++) this.from3d(this.shots[0], 0.5, 1 / 60);
      return;
    }
    this.shotAt += dt / SHOT_SECONDS;
    if (this.shot < 0 || this.shotAt >= 1) { this.shot = (this.shot + 1) % this.shots.length; this.shotAt = 0; g.cut(); if (this.root.classList.contains('flying')) { this.root.classList.remove('cut'); void this.root.offsetWidth; this.root.classList.add('cut'); } }
    this.from3d(this.shots[this.shot], this.shotAt, dt);
    this.root.classList.add('flying');
  }
  private from3d(o: Orbit, t: number, dt: number) {
    const g = this.game!;
    g.rider.group.visible = false;
    this.astray = true;
    fly(this.camera, this.places!, o, t, innerWidth / innerHeight);
    g.view(this.camera, o.at, dt);
    g.rider.group.visible = true;
  }
  private lookAt(at: [number, number] | null, size: number, tall: number) {
    this.look = at && this.places ? orbitOf(this.places, at[0], at[1], size, tall) : null;
    this.lookSince = performance.now(); this.lookFrames = 0;
    this.map.preview.classList.remove('on');
  }
  /** The selected place in the card, turning slowly. On a slow machine it stays a still picture. */
  private preview(now: number) {
    const o = this.look, c = this.map.preview;
    if (!o || now - this.lookSince < 320 || this.map.view!.busy || now - this.lookLast < 38) return;
    const slow = this.calm || this.lookCost > 70;
    if (slow && this.lookFrames > 7) return;
    const gap = now - this.lookLast;
    if (this.lookFrames > 3 && gap < 1500) this.lookCost += (gap - this.lookCost) * 0.2;
    this.lookLast = now;
    if (!this.lookFrames) this.game!.cut();
    const aspect = innerWidth / innerHeight, want = c.width / c.height, w = this.game!.canvas.width, h = this.game!.canvas.height;
    const fov = o.fov, k = aspect < want ? want / aspect : 1;
    this.from3d({ ...o, fov: (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * k) * 180) / Math.PI }, slow ? 0 : (now - this.lookSince) / 60000, 1 / 30);
    const sw = Math.min(w, h * want), sh = sw / want;
    c.getContext('2d')!.drawImage(this.game!.canvas, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, c.width, c.height);
    if (++this.lookFrames > 2) c.classList.add('on');
  }

  // ---- settings
  private apply() {
    const g = this.game, s = this.settings;
    document.body.classList.toggle('no-speed', !s.speed);
    if (g) { g.skater.easy = s.easy; g.chase.distance = s.camera; g.chase.lookSpeed = s.look; g.chase.invert = s.invert; if (this.playing) this.astray = true; }
  }
  private settingsSheet() {
    const s = this.settings, save = () => { saveSettings(s); this.apply(); };
    const note = el('small', { role: 'status' });
    const picture = choice<QualityName>('Picture quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => quality.name, async (v) => {
      note.textContent = 'Changing the picture';
      await nextFrame(); await nextFrame();
      quality.set(v);
      note.textContent = '';
    });
    const audio = sound();
    const switches = audio.switches.map((q) => ({ label: q.label, s: toggle(q.label, q.get, q.set) }));
    const bars = audio.volumes.map((v) => ({ v, s: slider(v.label, v.min, v.max, v.get, v.set, (n) => `${Math.round(((n - v.min) / (v.max - v.min)) * 100)}%`) }));
    const camera = slider('Camera distance', ...CAMERA, () => s.camera, (v) => { s.camera = v; save(); }, (v) => `${Math.round(v * 100)}%`);
    const look = slider('Camera speed', ...LOOK, () => s.look, (v) => { s.look = v; save(); }, (v) => `${Math.round(v * 100)}%`);
    const invert = toggle('Invert camera', () => s.invert, (v) => { s.invert = v; save(); });
    const stance = choice<'regular' | 'goofy'>('Stance', [['regular', 'Regular'], ['goofy', 'Goofy']], () => this.game?.rider.stance ?? 'regular', (v) => { if (this.game) this.game.rider.stance = v; save(); });
    const speed = toggle('Speed readout', () => s.speed, (v) => { s.speed = v; save(); });
    const easy = toggle('Easy landings', () => s.easy, (v) => { s.easy = v; save(); });
    this.syncs.push(easy.sync, picture.sync, ...switches.map((q) => q.s.sync), ...bars.map((b) => b.s.sync), camera.sync, look.sync, invert.sync, stance.sync, speed.sync, () => { const r = stance.box.closest<HTMLElement>('.setting'); if (r) r.hidden = !this.game; });
    const rows: SettingRow[] = [
      { label: 'Easy landings', control: easy.box, note: 'Tricks land themselves. Turn off for a challenge' },
      { label: 'Picture quality', control: el('span', {}, picture.box, note), note: 'Auto follows your computer' },
      ...switches.map((q) => ({ label: q.label, control: q.s.box })), ...bars.map((b) => ({ label: b.v.label, control: b.s.box })),
      { label: 'Camera distance', control: camera.box }, { label: 'Camera speed', control: look.box, note: 'Two fingers or right stick' }, { label: 'Invert camera', control: invert.box, note: 'Turn it the other way' }, { label: 'Stance', control: stance.box }, { label: 'Speed readout', control: speed.box },
    ];
    // src/settings.ts fills these in
    const more = el('details', { className: 'more' }, el('summary', {}, 'More picture settings'), el('div', { id: 'effects' }), el('select', { id: 'quality', hidden: true }));
    more.querySelector('select')!.append(...['auto', 'low', 'medium', 'high'].map((v) => el('option', { value: v }, v)));
    return settingSheet(rows, more, () => {
      Object.assign(s, DEFAULTS); save();
      if (this.game) this.game.rider.stance = 'regular';
      audio.reset();
      for (const e of Object.keys(effects) as (keyof typeof effects)[]) if (!quality.isOn(e)) quality.toggle(e, true);
      if (quality.name !== 'auto') quality.set('auto');
      this.syncs.forEach((f) => f());
    });
  }

  // ---- keys and gamepad in the menus
  private listen() {
    // The game listens on `window`. While a menu is open the keys stop here.
    for (const type of ['keydown', 'keyup'] as const) document.addEventListener(type, (e) => {
      if (this.view === 'closed' && !this.moving) return;
      if (type === 'keydown') {
        if (e.key === 'Escape') { this.escape(); e.preventDefault(); }
        else if (e.key.toLowerCase() === 'n' && this.view === 'map' && this.from === 'closed' && !(e.target instanceof HTMLInputElement)) this.resume();
        else if (this.moving && e.key === 'Tab') e.preventDefault();
        else if (e.key === '/' && this.view === 'map' && !(e.target instanceof HTMLInputElement)) { this.root.querySelector<HTMLInputElement>('.find input')?.focus(); e.preventDefault(); }
      }
      if (e.code !== 'KeyM' && (type === 'keydown' || this.view === 'closed')) e.stopPropagation(); // M mutes everywhere
    });
    const at = (e: Event) => (e.target as Element).closest?.('button');
    this.root.addEventListener('click', (e) => { const b = at(e); if (b) this.game?.sound(b.matches('.back, .close') ? 'back' : 'click'); }, true);
    this.root.addEventListener('pointerover', (e) => { const b = at(e); if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget as Node | null)) this.game?.sound('hover'); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
    addEventListener('resize', () => this.map.resize());
    const mini = document.getElementById('map');
    if (mini) { mini.title = 'Open the map'; mini.setAttribute('aria-label', 'Map around you. Click to open the full map.'); mini.addEventListener('click', () => { if (!this.open) this.show('map'); }); }
  }
  private pads() {
    const p = navigator.getGamepads?.().find((q) => q?.connected && q.mapping === 'standard');
    if (!p) return;
    const on = p.buttons.map((b) => b.pressed), was = this.pad, up = (i: number) => !on[i] && was[i], down = (i: number) => on[i] && !was[i];
    this.pad = on;
    if (this.view === 'closed' || this.moving) return;
    const axis = (i: number) => (Math.abs(p.axes[i]) > 0.25 ? p.axes[i] : 0), onMap = this.view === 'map' && document.activeElement?.classList.contains('plan');
    if (onMap && this.map.view) {
      const v = this.map.view, x = axis(0), y = axis(1);
      if (x || y) v.pan(x * 60, y * 60);
      if (axis(3)) v.zoom(Math.exp(-axis(3) * 0.12));
      if (up(0)) { v.pickMiddle(); this.map.focusCard(); return; }
    }
    // On release, so the button does not also pop the board
    if (up(0)) (document.activeElement as HTMLElement | null)?.click();
    if (up(1)) this.escape();
    if (up(9) && this.playing) this.resume();
    const go = down(12) ? [0, -1] : down(13) ? [0, 1] : down(14) ? [-1, 0] : down(15) ? [1, 0] : null;
    if (go) this.step(go[0], go[1]);
  }
  /** Moves the focus to the nearest control in a direction. */
  private step(dx: number, dy: number) {
    const here = document.activeElement as HTMLElement, a = here.getBoundingClientRect(), mid = (r: DOMRect) => [r.x + r.width / 2, r.y + r.height / 2];
    let best = Infinity, to: HTMLElement | null = null;
    for (const e of this.root.querySelectorAll<HTMLElement>('button, input, summary, canvas[tabindex]')) {
      const r = e.getBoundingClientRect();
      if (e === here || !r.width || e.closest('[hidden]')) continue;
      const [x, y] = mid(r).map((v, i) => v - mid(a)[i]), along = x * dx + y * dy, off = Math.abs(x * dy) + Math.abs(y * dx);
      if (along > 4 && along + off * 2 < best) { best = along + off * 2; to = e; }
    }
    to?.focus();
  }
}

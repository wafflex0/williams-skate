import './menu.css';
import { clock, type Run } from './run';
import type { SoundSettings } from './sound';
import type { StartSpot } from './spots';

export interface MenuActions {
  free(): void;
  timed(): void;
  resume(): void;
  place(i: number): void;
  sound(): void;
}
const controls: [string, string][] = [
  ['W / S', 'Push, brake'], ['A / D', 'Steer, spin, balance a grind'], ['Space', 'Hold, then let go to ollie'], ['J / L / K', 'Kickflip, heelflip, shove-it'],
  ['U / O', 'Grab in the air'], ['Shift', 'Grind a rail or ledge'], ['Q', 'Manual'], ['R / T', 'Stand up here, back to start'], ['M', 'Sound on or off'], ['Esc', 'Pause'],
];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; return e; };

/** Start screen, pause menu and result of a timed run, plus the clock during one. */
export class Menu {
  readonly root = el('div');
  private readonly title = el('h2');
  private readonly lead = el('p', '', 'lead');
  private readonly result = el('p', '', 'result');
  private readonly go = el('button');
  private readonly free = el('button');
  private readonly timed = el('button');
  private readonly best = el('small');
  private readonly mute = el('button');
  private readonly slider = el('input');
  private readonly clock = el('div');
  private readonly time = el('b');
  private readonly points = el('span');
  private readonly places: HTMLButtonElement[];
  view: 'start' | 'pause' | 'over' | 'closed' = 'closed';

  constructor(private readonly run: Run, private readonly settings: SoundSettings, spots: StartSpot[], private readonly act: MenuActions) {
    const panel = el('div', '', 'panel'), main = el('div', '', 'main'), places = el('div', '', 'places'), sound = el('div', '', 'sound');
    this.root.id = 'life';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-labelledby', 'life-title');
    this.title.id = 'life-title';
    this.go.onclick = () => (this.view === 'over' ? act.timed() : act.resume());
    this.free.append('Free skate');
    this.free.onclick = act.free;
    this.timed.append('2-minute run', this.best);
    this.timed.onclick = act.timed;
    main.append(this.go, this.free, this.timed);
    this.places = spots.map((s, i) => { const b = el('button', s.name); b.setAttribute('aria-pressed', 'false'); b.onclick = () => { this.mark(i); act.place(i); }; return b; });
    places.append(...this.places);
    this.slider.type = 'range'; this.slider.min = '0'; this.slider.max = '100';
    this.slider.setAttribute('aria-label', 'Volume');
    this.slider.oninput = () => { settings.volume = Number(this.slider.value) / 100; settings.muted = settings.volume === 0; this.sync(); act.sound(); };
    this.mute.onclick = () => this.toggleSound();
    sound.append(this.slider, this.mute);
    const more = el('details'), list = el('dl');
    more.append(el('summary', 'Controls'), list);
    for (const [k, v] of controls) list.append(el('dt', k), el('dd', v));
    more.append(el('p', 'Gamepad: left stick, RT push, LT brake, A ollie, X B Y flips, LB grab, RB grind, Start for the menu.'));
    const from = el('h3', 'Start from'), loud = el('h3', 'Sound');
    panel.append(this.title, this.result, this.lead, main, ...(spots.length ? [from, places] : []), loud, sound, more);
    this.root.append(panel);
    this.root.hidden = true;
    this.clock.id = 'runclock';
    this.clock.hidden = true;
    this.clock.append(this.time, this.points);
    document.body.append(this.root, this.clock);
    this.sync();
  }
  toggleSound() { this.settings.muted = !this.settings.muted; if (!this.settings.muted && !this.settings.volume) this.settings.volume = 0.7; this.sync(); this.act.sound(); }
  mark(i: number) { this.places.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); }
  private sync() {
    this.slider.value = String(this.settings.muted ? 0 : Math.round(this.settings.volume * 100));
    this.mute.textContent = this.settings.muted ? 'Turn on' : 'Mute';
  }

  show(view: 'start' | 'pause' | 'over') {
    this.view = view;
    const { run } = this;
    this.title.textContent = view === 'start' ? 'Williams College' : view === 'pause' ? 'Paused' : run.record ? 'New best run' : 'Time';
    this.lead.textContent = view === 'start' ? 'Skate the real campus: its paths, hills and streets in Williamstown. Mind the students, and look out for cars.'
      : view === 'pause' ? (run.state === 'running' ? `${clock(run.left)} left in this run.` : 'Free skate') : run.record ? 'Your best two minutes so far.' : `Your best is ${run.best.toLocaleString('en-US')}.`;
    this.result.hidden = view !== 'over';
    this.result.textContent = run.score.toLocaleString('en-US');
    this.go.hidden = view === 'start';
    this.go.textContent = view === 'over' ? 'Skate it again' : 'Resume';
    // the first button is the main one: Free skate on the start screen
    if (view === 'start') this.go.remove(); else if (!this.go.isConnected) this.free.before(this.go);
    this.timed.hidden = view === 'over';
    this.timed.firstChild!.textContent = view === 'pause' && run.state === 'running' ? 'Start the run over' : '2-minute run';
    this.best.textContent = run.best ? `Best ${run.best.toLocaleString('en-US')}` : 'No score yet';
    this.root.hidden = false;
    document.body.classList.add('life-open');
    (view === 'start' ? this.free : this.go).focus({ preventScroll: true });
  }
  close() { this.view = 'closed'; this.root.hidden = true; document.body.classList.remove('life-open'); }

  private shown = -1; private score = -1;
  hud() {
    const { run } = this, on = run.state === 'running' || run.state === 'last';
    if (this.clock.hidden === on) this.clock.hidden = !on;
    if (!on) return;
    const s = Math.ceil(run.left);
    if (s !== this.shown) { this.shown = s; this.time.textContent = s ? clock(s) : 'Last combo'; this.clock.classList.toggle('short', s <= 10); }
    if (run.score !== this.score) { this.score = run.score; this.points.textContent = run.score.toLocaleString('en-US'); }
  }
  dispose() { document.body.classList.remove('life-open'); this.root.remove(); this.clock.remove(); }
}

import { button, el } from './dom';
import { MapArt } from './mapart';
import { badge, centre, glyph, MapView, type Target } from './mapview';
import { shortName, type Places, type Feature, type FeatureKind } from './places';
import type { SafeStart, Start } from './safe';
import { icon } from './sheets';
import type { CampusLevel } from '../world/campus';

const chips: [FeatureKind, string][] = [['spot', 'Start spots'], ['stairs', 'Stairs'], ['rail', 'Rails'], ['ledge', 'Ledges'], ['hill', 'Hills']];
const nameOf = (t: Target, p: Places) => (t.kind === 'building' ? t.b.name ?? 'Building' : t.kind === 'feature' ? t.f.name : where(t.x, t.z, p));
const where = (x: number, z: number, p: Places) => {
  const at = p.level.placeAt!(x, z);
  return at === 'Williams College' ? 'Open ground' : p.named.some((b) => b.name === at) ? `By ${shortName(at)}` : at;
};

/** The full map with its search box, filters, zoom buttons and the card of the selected place. */
export class MapScreen {
  readonly root = el('section', { className: 'map', 'aria-label': 'Campus map' });
  /** The picture in the card. The game draws the place into it. */
  readonly preview = el('canvas', { className: 'preview', width: 640, height: 340 });
  view: MapView | null = null;
  selected: Target | null = null;
  start: Start | null = null;
  onSkate: (s: Start, name: string) => void = () => {};
  onSelect: (t: Target | null) => void = () => {};
  /** What the button on the card says. */
  verb = 'Skate here';

  private readonly canvas = el('canvas', { className: 'plan', tabIndex: 0, role: 'application', 'aria-label': 'Campus map. Arrow keys move it, plus and minus zoom, Enter picks the middle.' });
  private readonly wait = el('p', { className: 'wait' }, 'Drawing the map');
  private readonly tip = el('div', { className: 'tip', hidden: true });
  private readonly card = el('div', { className: 'card', hidden: true, role: 'region', 'aria-label': 'Selected place' });
  private readonly search = el('input', { type: 'search', placeholder: 'Find a building', autocomplete: 'off', spellcheck: false, 'aria-label': 'Find a building', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'home-found' });
  private readonly found = el('ul', { className: 'found', id: 'home-found', role: 'listbox', hidden: true });
  private readonly chipRow = el('div', { className: 'chips', role: 'group', 'aria-label': 'Show on the map' });
  private readonly spots = el('ul', { className: 'spots' });
  private readonly bar = el('i');
  private readonly barText = el('span');
  private readonly me: HTMLButtonElement;
  private places: Places | null = null;
  private safe: SafeStart | null = null;
  private results: ReturnType<Places['search']> = [];
  private at = -1;
  private placed = false;

  constructor(private readonly calm: boolean) {
    this.me = button('Find me', () => { const p = this.view?.player; if (p) this.view!.go(p.x, p.z, Math.max(2, this.view!.s)); }, 'plain me');
    const zoom = el('div', { className: 'zoom', role: 'group', 'aria-label': 'Zoom' },
      el('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => this.view?.zoom(1.7) }, icon('M8 2.5v11M2.5 8h11')),
      el('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => this.view?.zoom(1 / 1.7) }, icon('M2.5 8h11')),
      el('button', { type: 'button', 'aria-label': 'Show the whole campus', onclick: () => this.view?.home() }, icon('M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10')));
    this.root.append(this.canvas, this.wait, this.tip,
      el('div', { className: 'panel' }, el('div', { className: 'find' }, icon('M7 2.2a4.8 4.8 0 1 0 .01 0M10.6 10.6l3.2 3.2'), this.search, this.found), this.chipRow, this.spots, this.me),
      this.card, zoom,
      el('div', { className: 'scale' }, el('b', {}, 'N'), icon('M8 14V2.5M3.8 6.7L8 2.5l4.2 4.2'), el('span', { className: 'bar' }, this.barText, this.bar)));
    this.searching();
  }

  /** Call once the campus data is there. */
  open(level: CampusLevel, places: Places) {
    this.places = places;
    const v = (this.view = new MapView(this.canvas, places, new MapArt(level), this.calm));
    v.onPick = (t) => this.select(t);
    v.onHover = (t, x, y) => {
      this.tip.hidden = !t;
      if (!t) return;
      this.tip.textContent = nameOf(t, places);
      this.tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -34px)`;
    };
    for (const [k, text] of chips) {
      const b = button(text, () => {
        if (v.filters.has(k)) v.filters.delete(k); else v.filters.add(k);
        b.setAttribute('aria-pressed', String(v.filters.has(k))); v.dirty = true;
      }, 'chip');
      const i = icon(glyph[k]); i.style.background = badge[k]; if (k === 'spot') i.style.color = '#2a1438';
      b.prepend(i);
      b.setAttribute('aria-pressed', 'true');
      this.chipRow.append(b);
    }
    for (const f of places.features) if (f.kind === 'spot') this.spots.append(el('li', {}, button(f.name, () => this.select({ kind: 'feature', f }, true))));
    this.wait.remove();
    this.resize();
  }
  /** Better answers once the physics is there. */
  use(safe: SafeStart) { this.safe = safe; if (this.selected) this.select(this.selected); }

  resize() {
    const v = this.view;
    if (!v || !this.root.offsetWidth) return;
    const wide = this.root.offsetWidth >= 900, open = !this.card.hidden, short = this.root.offsetHeight < 520;
    v.resize();
    v.cover({ left: wide ? 270 : 0, top: wide ? 60 : short ? 60 : 150, right: open && (wide || short) ? 350 : 0, bottom: open && !wide && !short ? this.card.offsetHeight + 8 : 0 });
    if (!this.placed) { this.placed = true; v.home(true); if (v.player) v.go(v.player.x, v.player.z, 1.6, true); }
  }
  shown(player: MapView['player']) {
    if (this.view) { this.view.player = player; this.view.dirty = true; }
    this.me.hidden = !player;
    if (player) this.placed = false; // open around the player
    this.resize();
  }
  frame(now: number) {
    const v = this.view;
    if (!v) return;
    v.frame(now);
    const b = v.bar();
    if (this.barText.textContent !== `${b.metres} m`) this.barText.textContent = `${b.metres} m`;
    this.bar.style.width = `${b.px.toFixed(0)}px`;
  }

  select(t: Target | null, fly = false) {
    const v = this.view, p = this.places;
    if (!v || !p) return;
    this.selected = v.selected = t; v.dirty = true;
    this.card.hidden = !t;
    this.start = v.start = null;
    this.onSelect(t);
    if (!t) { this.resize(); return; }
    const [x, z] = centre(t), f = t.kind === 'feature' ? t.f : null;
    if (this.safe) this.start = f ? this.safe.find(f.start.x, f.start.z, f.start.yaw) : this.safe.find(x, z);
    v.start = this.start;
    this.fill(t);
    this.resize();
    const [sx, sy] = v.toScreen(x, z), hidden = sx < v.inset.left + 40 || sx > this.root.offsetWidth - v.inset.right - 40 || sy < v.inset.top + 30 || sy > this.root.offsetHeight - v.inset.bottom - 40;
    if (fly || hidden) v.go(x, z, fly ? Math.max(v.s, t.kind === 'building' ? 2.4 : 2.8) : v.s);
  }

  private fill(t: Target) {
    const p = this.places!, name = nameOf(t, p), facts: string[] = [], [x, z] = centre(t);
    let kind = '';
    if (t.kind === 'building') {
      kind = t.b.campus ? 'College building' : 'Building in town';
      if (t.b.name && t.b.address) kind = t.b.address;
      facts.push(...p.facts(t.b));
    } else if (t.kind === 'feature') {
      kind = { spot: 'Start spot', stairs: 'Stairs', rail: 'Rail', ledge: 'Ledge', hill: 'Hill' }[t.f.kind];
      if (t.f.kind !== 'spot') facts.push(t.f.fact);
    } else kind = p.ground(x, z);
    const near = t.kind === 'feature' && t.f.kind !== 'spot' ? '' : p.nearby(x, z);
    const s = this.start, go = button(s || !this.safe ? this.verb : 'No room to start here', () => { if (this.start) this.onSkate(this.start, name); }, 'go');
    go.disabled = !s;
    if (!this.safe) go.firstElementChild!.textContent = 'Loading';
    this.card.replaceChildren(
      el('div', { className: 'shot' }, this.preview),
      el('button', { type: 'button', className: 'close', 'aria-label': 'Close', onclick: () => { this.select(null); this.canvas.focus(); } }, icon('M3.5 3.5l9 9M12.5 3.5l-9 9')),
      el('p', { className: 'kind' }, kind), el('h3', {}, name),
      el('ul', { className: 'facts' }, ...facts.map((q) => el('li', {}, q)), near && el('li', { className: 'near' }, `Near here: ${near}`)),
      go,
      ...(s && t.kind !== 'feature' && s.moved > 8 ? [el('p', { className: 'moved' }, `Starts ${Math.round(s.moved)} m away, on the nearest open ground.`)] : []));
  }
  /** Puts the keyboard on the main button of the card. */
  focusCard() { this.card.querySelector<HTMLButtonElement>('.go')?.focus({ preventScroll: true }); }
  focus() { this.canvas.focus({ preventScroll: true }); }
  /** Closes what is open on top of the map. False if there was nothing. */
  back(): boolean {
    if (!this.found.hidden) { this.list([]); return true; }
    if (this.selected) { this.select(null); this.focus(); return true; }
    return false;
  }

  // ---- search box
  private searching() {
    const s = this.search;
    const look = () => this.list(this.places?.search(s.value) ?? [], s.value.trim() !== '');
    s.oninput = look;
    s.onfocus = () => { if (s.value) look(); };
    s.onblur = () => setTimeout(() => this.list([]), 150);
    s.onkeydown = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { this.at = Math.max(0, Math.min(this.results.length - 1, this.at + (e.key === 'ArrowDown' ? 1 : -1))); this.mark(); e.preventDefault(); }
      else if (e.key === 'Enter' && this.results.length) { this.choose(this.results[Math.max(0, this.at)]); e.preventDefault(); }
    };
  }
  private choose(r: Feature | ReturnType<Places['search']>[number]) {
    this.search.value = '';
    this.list([]);
    this.select('kinds' in r ? { kind: 'feature', f: r } : { kind: 'building', b: r }, true);
    this.focusCard();
  }
  private mark() {
    [...this.found.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === this.at)));
    this.search.setAttribute('aria-activedescendant', this.at >= 0 ? `home-found-${this.at}` : '');
  }
  private list(r: typeof this.results, asked = false) {
    this.results = r; this.at = r.length ? 0 : -1;
    this.found.replaceChildren(...r.map((q, i) => {
      const li = el('li', { role: 'option', id: `home-found-${i}` }, el('span', {}, q.name ?? ''), el('small', {}, 'kinds' in q ? q.fact : ''));
      li.onpointerdown = (e) => { e.preventDefault(); this.choose(q); };
      return li;
    }));
    if (asked && !r.length) this.found.append(el('li', { className: 'none' }, 'Nothing by that name'));
    this.found.hidden = !r.length && !asked;
    this.search.setAttribute('aria-expanded', String(!this.found.hidden));
    this.mark();
  }
}

import { button, choice, el, svg } from './dom';

const keys = (...names: string[]) => el('span', { className: 'keys' }, ...names.map((n) => el('kbd', { className: n.length > 2 ? 'wide' : '' }, n)));
const row = (cap: HTMLElement, text: string, more = '') => el('li', {}, cap, el('span', {}, text, more && el('small', {}, more)));
const pad = (...names: string[]) => el('span', { className: 'keys' }, ...names.map((n) => el('kbd', { className: `pad ${/^[ABXY]$/.test(n) ? `face ${n}` : 'wide'}` }, n)));

const keyboard = () => el('ul', { className: 'controls' },
  row(keys('W', 'S'), 'Push, brake'), row(keys('A', 'D'), 'Steer, spin in the air'),
  row(keys('Space'), 'Ollie', 'Hold, then let go'), row(keys('J', 'L', 'K'), 'Flip tricks', 'In the air'),
  row(keys('U', 'O'), 'Grab', 'Hold in the air'), row(keys('Shift'), 'Boost', 'Hold while rolling'), row(keys('Shift'), 'Grind', 'Hold in the air near a rail'),
  row(keys('Q'), 'Manual', 'Balance with W and S'), row(keys('R', 'T'), 'Stand up here, back to start'),
  row(keys('Trackpad'), 'Two fingers on the trackpad: look around', 'Pinch to zoom'), row(keys('V'), 'View from behind again'),
  row(keys('N'), 'Map'), row(keys('Esc'), 'Pause'), row(keys('M'), 'Sound on or off'));
const gamepad = () => el('ul', { className: 'controls' },
  row(pad('RT', 'LT'), 'Push, brake'), row(pad('Left stick'), 'Steer, spin in the air'),
  row(pad('A'), 'Ollie', 'Hold, then let go'), row(pad('X', 'B', 'Y'), 'Flip tricks', 'In the air'),
  row(pad('LB'), 'Grab', 'Hold in the air'), row(pad('RB'), 'Boost', 'Hold while rolling'), row(pad('RB'), 'Grind', 'Hold in the air near a rail'),
  row(pad('Right stick'), 'Manual', 'Pull down and hold'), row(pad('Right stick'), 'Look around', 'Push it sideways'), row(pad('Back'), 'Stand up here'),
  row(pad('Start'), 'Pause'));

export function howSheet() {
  let with_: 'keys' | 'pad' = navigator.getGamepads?.().some((p) => p?.connected) ? 'pad' : 'keys';
  const k = keyboard(), g = gamepad(), show = () => { k.hidden = with_ !== 'keys'; g.hidden = with_ !== 'pad'; };
  show();
  const sum = (n: string, name: string) => el('span', { className: 'term' }, el('b', {}, n), el('small', {}, name));
  return el('section', { className: 'sheet', data: { sheet: 'how' }, 'aria-label': 'How to play' },
    el('h2', {}, 'How to play'),
    el('p', { className: 'big' }, 'Push off, do a trick, land it. Link tricks into one combo and the score multiplies.'),
    el('div', { className: 'sum', role: 'img', 'aria-label': 'Kickflip 200 plus grind 130 plus manual 70, times 3 tricks, makes 1,200 points' },
      sum('200', 'Kickflip'), el('i', {}, '+'), sum('130', 'Grind'), el('i', {}, '+'), sum('70', 'Manual'), el('i', {}, '×'), sum('3', 'Tricks'), el('i', {}, '='), sum('1,200', 'Points')),
    el('ul', { className: 'tips' },
      el('li', {}, 'Roll for a second to bank the combo. A hard crash loses it.'), el('li', {}, 'The same trick again pays less, so mix them.'),
      el('li', {}, 'Paths and streets are fast. Grass is slow.'), el('li', {}, 'Use up the whole boost and it has to cool down first.'), el('li', {}, 'Keep the marker in the middle to stay on a grind.')),
    el('div', { className: 'head' }, el('h3', {}, 'Controls'), choice('Controls for', [['keys', 'Keyboard'], ['pad', 'Gamepad']], () => with_, (v) => { with_ = v; show(); }).box),
    k, g);
}

export function trickSheet() {
  const t = (name: string, how: string, points: string, ...k: string[]) => el('li', {}, el('b', {}, name), k.length ? keys(...k) : el('span', { className: 'keys' }), el('span', { className: 'how' }, how), el('strong', {}, points));
  return el('section', { className: 'sheet', data: { sheet: 'tricks' }, 'aria-label': 'Tricks' },
    el('h2', {}, 'Tricks'),
    el('ul', { className: 'tricks' },
      t('Kickflip', 'In the air', '150', 'J'), t('Heelflip', 'In the air', '150', 'L'), t('Shove-it', 'In the air', '120', 'K'),
      t('180 spin', 'Turn in the air', '144', 'A', 'D'), t('360 spin', 'Keep turning', '288', 'A', 'D'),
      t('Indy', 'Hold, let go to land', '80 +', 'U'), t('Melon', 'Hold, let go to land', '80 +', 'O'),
      t('50-50', 'Meet the rail straight', '90 / s', 'Shift'), t('Boardslide', 'Meet the rail sideways', '90 / s', 'Shift'),
      t('Manual', 'Balance on two wheels', '60 / s', 'Q'), t('Stair gap', 'Clear a whole flight', '80 a step')),
    el('p', {}, 'Tricks done in one jump add up. A longer grab, a faster grind or more time in the air pays more.'));
}

export interface SettingRow { label: string; control: HTMLElement; note?: string }
export function settingSheet(rows: SettingRow[], more: HTMLElement, reset: () => void) {
  return el('section', { className: 'sheet', data: { sheet: 'settings' }, 'aria-label': 'Settings' },
    el('h2', {}, 'Settings'),
    el('div', { className: 'settings' }, ...rows.map((r) => el('div', { className: 'setting' }, el('span', { className: 'label' }, r.label, r.note && el('small', {}, r.note)), r.control))),
    more, button('Reset settings', reset, 'plain'));
}
export function slider(label: string, min: number, max: number, get: () => number, set: (v: number) => void, text: (v: number) => string) {
  const out = el('output'), input = el('input', { type: 'range', min: String(min), max: String(max), step: '0.01', 'aria-label': label });
  const sync = () => { input.value = String(get()); out.textContent = text(get()); };
  input.oninput = () => { set(Number(input.value)); out.textContent = text(Number(input.value)); };
  sync();
  return { box: el('span', { className: 'slide' }, input, out), sync };
}
export function toggle(label: string, get: () => boolean, set: (v: boolean) => void) {
  const c = choice<'on' | 'off'>(label, [['on', 'On'], ['off', 'Off']], () => (get() ? 'on' : 'off'), (v) => set(v === 'on'));
  return c;
}
export const icon = (d: string, cls = 'icon') => svg('0 0 16 16', [{ d, fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }], cls);

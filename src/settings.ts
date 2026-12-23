import { effects, quality, type Effect, type QualityName } from './art/quality';
import type { Perf } from './perf';

const $ = (id: string) => document.getElementById(id)!;

/** Fills in the picture settings of the help panel. Returns a function to call once a frame. */
export function pictureSettings(perf: Perf, done: () => void) {
  const picker = $('quality') as HTMLSelectElement, list = $('effects'), out = $('meter');
  const box = (label: string, set: (v: boolean) => void) => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.type = 'checkbox';
    i.onchange = () => { set(i.checked); done(); };
    l.append(i, label);
    list.append(l);
    return { l, i };
  };
  const rows = (Object.keys(effects) as Effect[]).map((e) => ({ e, ...box(effects[e], (v) => quality.toggle(e, v)) }));
  const time = box('Frame time readout (P)', (v) => { quality.meter = v; sync(); });
  const sync = () => {
    picker.value = quality.name;
    for (const r of rows) {
      r.i.checked = quality.isOn(r.e);
      r.l.classList.toggle('unused', r.i.checked && !quality.most[r.e]); // this preset never uses it
    }
    time.i.checked = quality.meter;
    out.style.display = quality.meter ? 'block' : 'none';
  };
  picker.onchange = () => { quality.set(picker.value as QualityName); done(); };
  quality.onChange(sync);
  sync();

  let next = 0, flash = '';
  return {
    toggle() { quality.meter = !quality.meter; sync(); },
    /** Shows a line for a while even if the readout is off. */
    say(s: string, seconds = 1) { flash = s; out.style.display = 'block'; out.textContent = s; next = performance.now() + seconds * 1000; },
    frame() {
      const now = performance.now();
      if (now < next) return;
      next = now + 400;
      if (flash) { flash = ''; sync(); }
      if (quality.meter) out.textContent = `${perf.text()}\nC copies this, B runs a 30 second benchmark`;
    },
  };
}

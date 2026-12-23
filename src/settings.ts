import type { Pipeline } from './art/pipeline';
import { effects, quality, type Effect, type QualityName } from './art/quality';

const $ = (id: string) => document.getElementById(id)!;

/** Fills in the picture settings of the help panel. Returns a function to feed frame times (ms). */
export function pictureSettings(view: Pipeline, done: () => void): (ms: number) => void {
  const picker = $('quality') as HTMLSelectElement;
  const list = $('effects');
  const box = (label: string, on: () => boolean, set: (v: boolean) => void) => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.type = 'checkbox';
    i.onchange = () => { set(i.checked); done(); };
    l.append(i, label);
    list.append(l);
    return { l, i, on };
  };
  const rows = (Object.keys(effects) as Effect[]).map((e) => ({ e, ...box(effects[e], () => quality.isOn(e), (v) => quality.toggle(e, v)) }));
  const time = box('Show frame time', () => quality.meter, (v) => { quality.meter = v; });
  const sync = () => {
    picker.value = quality.name;
    for (const r of rows) {
      r.i.checked = r.on();
      r.l.classList.toggle('unused', r.on() && !quality.now[r.e]); // this preset never uses it
    }
    time.i.checked = time.on();
    $('meter').style.display = quality.meter ? 'block' : 'none';
  };
  picker.onchange = () => { quality.set(picker.value as QualityName); done(); };
  quality.onChange(sync);
  sync();

  const times: number[] = [];
  let shown = 0;
  return (ms) => {
    if (!quality.meter) return;
    times.push(ms);
    if (times.length > 120) times.shift();
    if ((shown += ms) < 400) return;
    shown = 0;
    const sorted = [...times].sort((a, b) => a - b), mean = times.reduce((a, b) => a + b, 0) / times.length;
    const { width, height } = view.pixels;
    $('meter').textContent = `${mean.toFixed(1)} ms (${(1000 / mean).toFixed(0)} fps)   slowest 1 in 20: ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)} ms\n`
      + `${quality.name}  ${width} x ${height}  ${view.stats.calls} calls  ${(view.stats.triangles / 1000).toFixed(0)}k triangles`;
  };
}

/** Volumes, kept between visits. 0 is silent, 1 is full. See index.ts for how a settings screen uses this. */
export interface SoundValues {
  /** Everything. */
  master: number;
  /** The skateboard and the skater. */
  board: number;
  /** Wind, birds, students, cars, water, the chapel bell. */
  world: number;
  /** Background music, heard only while `musicOn`. */
  music: number;
  musicOn: boolean;
  muted: boolean;
}
export type VolumeName = 'master' | 'board' | 'world' | 'music';

const KEY = 'williams-skate-volumes';
const defaults: SoundValues = { master: 0.8, board: 0.8, world: 0.7, music: 0.5, musicOn: false, muted: false };

/** Only what is known and sensible; anything else keeps its default. */
export function sane(from: unknown): SoundValues {
  const out = { ...defaults }, v = (from ?? {}) as Record<string, unknown>;
  for (const k of ['master', 'board', 'world', 'music'] as const) if (typeof v[k] === 'number' && Number.isFinite(v[k])) out[k] = Math.min(1, Math.max(0, v[k]));
  for (const k of ['musicOn', 'muted'] as const) if (typeof v[k] === 'boolean') out[k] = v[k];
  return out;
}

let values = { ...defaults };
try { values = sane(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { /* storage blocked */ }
const listeners = new Set<(v: Readonly<SoundValues>) => void>();

export const soundSettings = {
  /** For building sliders: name, label, range. */
  volumes: [
    { name: 'master', label: 'Volume', min: 0, max: 1, step: 0.05 },
    { name: 'board', label: 'Skateboard', min: 0, max: 1, step: 0.05 },
    { name: 'world', label: 'Surroundings', min: 0, max: 1, step: 0.05 },
    { name: 'music', label: 'Music', min: 0, max: 1, step: 0.05 },
  ] as { name: VolumeName; label: string; min: number; max: number; step: number }[],
  defaults: defaults as Readonly<SoundValues>,
  get<K extends keyof SoundValues>(name: K): SoundValues[K] { return values[name]; },
  all(): Readonly<SoundValues> { return values; },
  set<K extends keyof SoundValues>(name: K, value: SoundValues[K]) {
    values = sane({ ...values, [name]: value });
    try { localStorage.setItem(KEY, JSON.stringify(values)); } catch { /* storage blocked */ }
    for (const f of listeners) f(values);
  },
  toggleMute() { this.set('muted', !values.muted); return values.muted; },
  /** Called after every change, whoever made it. Returns a function that stops it. */
  onChange(f: (v: Readonly<SoundValues>) => void) { listeners.add(f); return () => { listeners.delete(f); }; },
};

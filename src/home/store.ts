/** Browser storage that may be blocked or full. The game goes on without it. */
export function recall(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
export function remember(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }

export interface Settings {
  /** Camera distance, 1 is normal. */
  camera: number;
  stance: 'regular' | 'goofy';
  /** Show the speed while skating. */
  speed: boolean;
}
export const DEFAULTS: Readonly<Settings> = { camera: 1, stance: 'regular', speed: true };
export const CAMERA: [number, number] = [0.75, 1.6];
const KEY = 'williams-skate-settings';

/** Saved settings, with anything missing, old or out of range put right. */
export function loadSettings(): Settings {
  let s: Record<string, unknown> = {};
  try { s = (JSON.parse(recall(KEY) ?? '{}') ?? {}) as typeof s; } catch { /* old or broken */ }
  return {
    camera: typeof s.camera === 'number' && s.camera >= CAMERA[0] && s.camera <= CAMERA[1] ? s.camera : DEFAULTS.camera,
    stance: s.stance === 'goofy' ? 'goofy' : 'regular',
    speed: typeof s.speed === 'boolean' ? s.speed : DEFAULTS.speed,
  };
}
export const saveSettings = (s: Settings) => remember(KEY, JSON.stringify(s));

/** One slider of the sound part of the game. */
export interface Volume { name: string; label: string; min: number; max: number; get(): number; set(v: number): void }
type Range = [number, number] | { min: number; max: number };
interface SoundSettings {
  names: readonly string[] | Record<string, string>;
  ranges?: Record<string, Range>;
  get(name: string): number;
  set(name: string, value: number): void;
}
/** The volumes `src/sound` offers, or none if the game was built without sound. */
export function volumes(): Volume[] {
  const found = Object.values(import.meta.glob('../sound/index.ts', { eager: true }))[0] as { soundSettings?: SoundSettings } | undefined;
  return volumesOf(found?.soundSettings);
}
export function volumesOf(s: SoundSettings | undefined): Volume[] {
  if (!s || typeof s.get !== 'function' || typeof s.set !== 'function' || !s.names) return [];
  const names = Array.isArray(s.names) ? s.names.map((n: string) => [n, n] as const) : Object.entries(s.names as Record<string, string>);
  return names.flatMap(([name, text]) => {
    if (typeof s.get(name) !== 'number') return [];
    const r = s.ranges?.[name], [min, max] = Array.isArray(r) ? r : r ? [r.min, r.max] : [0, 1];
    return [{ name, label: text[0].toUpperCase() + text.slice(1), min, max, get: () => s.get(name), set: (v: number) => s.set(name, v) }];
  });
}

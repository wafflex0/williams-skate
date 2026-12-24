/** Browser storage that may be blocked or full. The game goes on without it. */
export function recall(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
export function remember(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }

export interface Settings {
  /** Camera distance, 1 is normal. */
  camera: number;
  /** How fast two fingers or the right stick turn the view, 1 is normal. */
  look: number;
  /** Turn and tilt the other way. */
  invert: boolean;
  /** Show the speed while skating. */
  speed: boolean;
  /** Tricks finish themselves and balance holds. */
  easy: boolean;
}
export const DEFAULTS: Readonly<Settings> = { camera: 1, look: 1, invert: false, speed: true, easy: true };
export const CAMERA: [number, number] = [0.75, 1.6], LOOK: [number, number] = [0.3, 2.5];
const KEY = 'williams-skate-settings';

/** Saved settings, with anything missing, old or out of range put right. */
export function loadSettings(): Settings {
  let s: Record<string, unknown> = {};
  try { s = (JSON.parse(recall(KEY) ?? '{}') ?? {}) as typeof s; } catch { /* old or broken */ }
  return {
    camera: typeof s.camera === 'number' && s.camera >= CAMERA[0] && s.camera <= CAMERA[1] ? s.camera : DEFAULTS.camera,
    look: typeof s.look === 'number' && s.look >= LOOK[0] && s.look <= LOOK[1] ? s.look : DEFAULTS.look,
    invert: typeof s.invert === 'boolean' ? s.invert : DEFAULTS.invert,
    speed: typeof s.speed === 'boolean' ? s.speed : DEFAULTS.speed,
    easy: typeof s.easy === 'boolean' ? s.easy : DEFAULTS.easy,
  };
}
export const saveSettings = (s: Settings) => remember(KEY, JSON.stringify(s));

/** One slider of the sound part of the game. */
export interface Volume { name: string; label: string; min: number; max: number; get(): number; set(v: number): void }
/** What `src/sound/index.ts` exports as `soundSettings`. */
interface SoundSettings {
  volumes: { name: string; label: string; min: number; max: number }[];
  defaults?: Record<string, number | boolean>;
  get(name: string): number | boolean;
  set(name: string, value: number | boolean): void;
}
export interface Sound { volumes: Volume[]; switches: { label: string; get(): boolean; set(on: boolean): void }[]; reset(): void }
/** The sound settings, or none if the game was built without sound. */
export function sound(): Sound {
  const found = Object.values(import.meta.glob('../sound/index.ts', { eager: true }))[0] as { soundSettings?: SoundSettings } | undefined;
  return soundOf(found?.soundSettings);
}
export function soundOf(s: SoundSettings | undefined): Sound {
  if (!s?.volumes) return { volumes: [], switches: [], reset() {} };
  const has = (n: string) => typeof s.get(n) === 'boolean';
  return {
    volumes: s.volumes.map((v) => ({ ...v, get: () => s.get(v.name) as number, set: (x) => s.set(v.name, x) })),
    switches: [
      ...(has('muted') ? [{ label: 'Sound', get: () => !s.get('muted'), set: (on: boolean) => s.set('muted', !on) }] : []),
      ...(has('musicOn') ? [{ label: 'Background music', get: () => s.get('musicOn') === true, set: (on: boolean) => s.set('musicOn', on) }] : []),
    ],
    reset() { for (const [k, v] of Object.entries(s.defaults ?? {})) s.set(k, v); },
  };
}

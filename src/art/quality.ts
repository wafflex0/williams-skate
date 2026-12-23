/**
 * Picture settings: Auto (the default), three fixed presets, and a switch for each effect.
 *
 * Changing the preset or a switch rebuilds shaders and buffers, so it belongs in the menu.
 * Auto never does that while playing. It is built once, at High, and then climbs or descends
 * a ladder of plain numbers: which ready-made size to render at, how many samples each effect
 * takes, how far grass reaches. It starts at the Medium rung. Sun, shadows, near grass, trees
 * and colour grading are the look, and no rung touches them.
 */
export type QualityName = 'auto' | 'low' | 'medium' | 'high';
export interface Quality {
  maxPixels: number;    // most pixels to shade at full scale (canvas is upscaled past this)
  ao: number;           // ambient occlusion rays, 0 = off
  contact: number;      // contact shadow steps, 0 = off
  haze: number;         // steps through the sunlit haze, 0 = off
  hazeScale: number;    // resolution divisor for the haze
  ssr: number;          // reflection ray steps, 0 = off (probes and sky remain)
  probes: boolean;      // box-projected reflection probes
  taa: boolean;         // temporal anti-aliasing; otherwise a cheap edge filter
  motionBlur: number;   // samples, 0 = off
  bloom: boolean;
  lut: boolean;         // 3D colour table
  size: number;         // which ready-made render size: 0 full, 1 = 83%, 2 = 68%
  grassFar: number;     // share of the outermost grass ring that is drawn
  shadowSize: number;
  shadowRadius: number; // metres around the skater
  treeNear: number;     // full tree model out to here
  treeMid: number;      // simplified model out to here, flat pictures beyond
  grassReach: [number, number, number];   // metres: full blades, simple blades, coarse blades
  grassSpacing: [number, number, number]; // metres between plants in each
  grassBlades: number;                    // blades in a plant
}
const presets: Record<Exclude<QualityName, 'auto'>, Quality> = {
  low: { maxPixels: 1280 * 720, ao: 0, contact: 0, haze: 0, hazeScale: 4, ssr: 0, probes: false, taa: false, motionBlur: 0, bloom: false, lut: true, size: 0, grassFar: 1, shadowSize: 1024, shadowRadius: 24, treeNear: 14, treeMid: 40, grassReach: [6, 18, 18], grassSpacing: [0.20, 0.40, 1], grassBlades: 12 },
  medium: { maxPixels: 1920 * 1080, ao: 6, contact: 8, haze: 10, hazeScale: 3, ssr: 14, probes: true, taa: true, motionBlur: 6, bloom: true, lut: true, size: 0, grassFar: 1, shadowSize: 2048, shadowRadius: 30, treeNear: 26, treeMid: 62, grassReach: [9, 26, 70], grassSpacing: [0.135, 0.29, 0.8], grassBlades: 20 },
  high: { maxPixels: 2304 * 1296, ao: 12, contact: 14, haze: 22, hazeScale: 3, ssr: 28, probes: true, taa: true, motionBlur: 10, bloom: true, lut: true, size: 0, grassFar: 1, shadowSize: 4096, shadowRadius: 42, treeNear: 42, treeMid: 100, grassReach: [13, 38, 110], grassSpacing: [0.12, 0.26, 0.7], grassBlades: 24 },
};

const AUTO: Quality = { ...presets.high, contact: 10, shadowSize: 3072, shadowRadius: 36, treeNear: 30, treeMid: 72, grassReach: [10, 32, 110], grassSpacing: [0.13, 0.30, 0.75], grassBlades: 20 };
/** From cheapest to best. Descending gives up, in order: size, reflections, shafts, occlusion, motion blur, far grass. */
const ladder: Partial<Quality>[] = [
  { size: 2, ssr: 0, haze: 6, ao: 4, motionBlur: 0, grassFar: 0.45 },
  { size: 2, ssr: 8, haze: 8, ao: 5, motionBlur: 5, grassFar: 0.65 },
  { size: 2, ssr: 14, haze: 10, ao: 6, motionBlur: 6, grassFar: 0.8 },
  { size: 1, ssr: 14, haze: 10, ao: 6, motionBlur: 6, grassFar: 0.8 },    // the Medium rung, where play starts
  { size: 1, ssr: 20, haze: 16, ao: 10, motionBlur: 8, grassFar: 1 },
  { size: 0, ssr: 28, haze: 20, ao: 12, motionBlur: 10, grassFar: 1 },    // High
];
export const RUNGS = ladder.length;
const START = 3;

/** Effects the player can switch one by one. */
export const effects = {
  taa: 'Temporal anti-aliasing', ao: 'Ambient occlusion', contact: 'Contact shadows', haze: 'Sunlit haze', ssr: 'Screen reflections', probes: 'Reflection probes',
  motionBlur: 'Motion blur', bloom: 'Bloom', lut: 'Colour grade',
} as const;
export type Effect = keyof typeof effects;

const KEY = 'williams-skate-picture';
const listeners: (() => void)[] = [];
let name: QualityName = 'auto';
let rung = START;
let off: Effect[] = [];
let meter = false;
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
if (calm) off.push('motionBlur');
const known = (n: string): n is QualityName => n === 'auto' || n in presets;
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (saved) { name = known(saved.name) ? saved.name : name; off = (saved.off as Effect[]).filter((e) => e in effects); meter = !!saved.meter; }
} catch { /* storage blocked or old */ }
const asked = new URLSearchParams(location.search).get('quality');
if (asked && known(asked)) name = asked;

let now = build();
function build(at = rung): Quality {
  const q = { ...(name === 'auto' ? { ...AUTO, ...ladder[at] } : presets[name]) } as unknown as Record<string, number | boolean>;
  for (const e of off) q[e] = typeof q[e] === 'number' ? 0 : false;
  return q as unknown as Quality;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ name, off, meter })); } catch { /* storage blocked */ }
}
function changed() {
  now = build();
  save();
  listeners.forEach((f) => f());
}
export const quality = {
  get name() { return name; },
  get now(): Quality { return now; },
  set(next: QualityName) { name = next; rung = START; changed(); },
  /** Position on Auto's ladder. Setting it is safe at any moment: nothing is rebuilt. */
  get rung() { return rung; },
  set rung(r: number) { rung = Math.max(0, Math.min(RUNGS - 1, r)); if (name === 'auto') Object.assign(now, build()); },
  /** What the preset can reach: shaders and buffers are made for this. */
  get most(): Quality { return build(RUNGS - 1); },
  /** True if the effect is allowed; it may still be absent from the current preset. */
  isOn: (e: Effect) => !off.includes(e),
  toggle(e: Effect, on: boolean) { off = off.filter((x) => x !== e); if (!on) off.push(e); changed(); },
  /** On-screen frame time readout. */
  get meter() { return meter; },
  set meter(on: boolean) { meter = on; save(); },
  onChange(f: () => void) { listeners.push(f); },
};

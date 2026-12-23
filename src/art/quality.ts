/**
 * Picture settings: three presets, plus a switch for each effect that overrides
 * the preset. Everything can change while playing; listeners rebuild what they need.
 */
export type QualityName = 'low' | 'medium' | 'high';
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
  autoScale: boolean;   // drop resolution to hold 60 frames a second
  shadowSize: number;
  shadowRadius: number; // metres around the skater
  treeNear: number;     // full tree model out to here
  treeMid: number;      // simplified model out to here, flat pictures beyond
  grassReach: [number, number, number];   // metres: full blades, simple blades, coarse blades
  grassSpacing: [number, number, number]; // metres between plants in each
  grassBlades: number;                    // blades in a plant
}
const presets: Record<QualityName, Quality> = {
  low: { maxPixels: 1280 * 720, ao: 0, contact: 0, haze: 0, hazeScale: 4, ssr: 0, probes: false, taa: false, motionBlur: 0, bloom: false, lut: true, autoScale: true, shadowSize: 1024, shadowRadius: 24, treeNear: 14, treeMid: 40, grassReach: [6, 18, 18], grassSpacing: [0.20, 0.40, 1], grassBlades: 12 },
  medium: { maxPixels: 1920 * 1080, ao: 6, contact: 8, haze: 10, hazeScale: 4, ssr: 14, probes: true, taa: true, motionBlur: 6, bloom: true, lut: true, autoScale: true, shadowSize: 2048, shadowRadius: 30, treeNear: 26, treeMid: 62, grassReach: [9, 26, 70], grassSpacing: [0.135, 0.29, 0.8], grassBlades: 20 },
  high: { maxPixels: 2560 * 1440, ao: 12, contact: 14, haze: 22, hazeScale: 2, ssr: 28, probes: true, taa: true, motionBlur: 10, bloom: true, lut: true, autoScale: true, shadowSize: 4096, shadowRadius: 42, treeNear: 42, treeMid: 100, grassReach: [13, 38, 110], grassSpacing: [0.12, 0.26, 0.7], grassBlades: 24 },
};

/** Effects the player can switch one by one. */
export const effects = {
  taa: 'Temporal anti-aliasing', ao: 'Ambient occlusion', contact: 'Contact shadows', haze: 'Sunlit haze', ssr: 'Screen reflections', probes: 'Reflection probes',
  motionBlur: 'Motion blur', bloom: 'Bloom', lut: 'Colour grade', autoScale: 'Automatic resolution',
} as const;
export type Effect = keyof typeof effects;

const KEY = 'williams-skate-picture';
const listeners: (() => void)[] = [];
let name: QualityName = 'medium';
let off: Effect[] = [];
let meter = false;
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
if (calm) off.push('motionBlur');
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (saved) { name = saved.name in presets ? saved.name : name; off = (saved.off as Effect[]).filter((e) => e in effects); meter = !!saved.meter; }
} catch { /* storage blocked or old */ }
const asked = new URLSearchParams(location.search).get('quality');
if (asked && asked in presets) name = asked as QualityName;

let now = build();
function build(): Quality {
  const q = { ...presets[name] } as unknown as Record<string, number | boolean>;
  for (const e of off) q[e] = typeof q[e] === 'number' ? 0 : false;
  return q as unknown as Quality;
}
function changed() {
  now = build();
  try { localStorage.setItem(KEY, JSON.stringify({ name, off, meter })); } catch { /* storage blocked */ }
  listeners.forEach((f) => f());
}
export const quality = {
  get name() { return name; },
  get now(): Quality { return now; },
  set(next: QualityName) { name = next; changed(); },
  /** True if the effect is allowed; it may still be absent from the current preset. */
  isOn: (e: Effect) => !off.includes(e),
  toggle(e: Effect, on: boolean) { off = off.filter((x) => x !== e); if (!on) off.push(e); changed(); },
  /** On-screen frame time readout. */
  get meter() { return meter; },
  set meter(on: boolean) { meter = on; changed(); },
  onChange(f: () => void) { listeners.push(f); },
};

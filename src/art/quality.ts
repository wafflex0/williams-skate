/** Low / medium / high picture settings. Everything here can change while playing. */
export type QualityName = 'low' | 'medium' | 'high';
export interface Quality {
  pixelRatio: number;   // cap on device pixels per CSS pixel
  msaa: number;
  ao: number;           // ambient occlusion samples, 0 = off
  bloom: boolean;
  shadowSize: number;
  shadowRadius: number; // metres around the skater
  treeNear: number;     // full tree model out to here
  treeMid: number;      // simplified model out to here, flat impostors beyond
  grassRadius: number;
  grassSpacing: number;
}
const presets: Record<QualityName, Quality> = {
  low: { pixelRatio: 1, msaa: 0, ao: 0, bloom: false, shadowSize: 1024, shadowRadius: 24, treeNear: 14, treeMid: 40, grassRadius: 10, grassSpacing: 0.36 },
  medium: { pixelRatio: 1, msaa: 4, ao: 8, bloom: true, shadowSize: 2048, shadowRadius: 30, treeNear: 26, treeMid: 62, grassRadius: 16, grassSpacing: 0.27 },
  high: { pixelRatio: 2, msaa: 4, ao: 14, bloom: true, shadowSize: 4096, shadowRadius: 42, treeNear: 42, treeMid: 100, grassRadius: 24, grassSpacing: 0.22 },
};
const KEY = 'williams-skate-quality';
const listeners: (() => void)[] = [];

function initial(): QualityName {
  const asked = new URLSearchParams(location.search).get('quality');
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  const name = asked ?? saved;
  return name && name in presets ? (name as QualityName) : 'medium';
}
let name = initial();

export const quality = {
  get name() { return name; },
  get now(): Quality { return presets[name]; },
  set(next: QualityName) {
    name = next;
    try { localStorage.setItem(KEY, next); } catch { /* storage blocked */ }
    listeners.forEach((f) => f());
  },
  onChange(f: () => void) { listeners.push(f); },
};

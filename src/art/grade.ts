import * as THREE from 'three';

/**
 * The colour grade, written as a function and baked into a 32 x 32 x 32 table at
 * start-up. Input and output are display values (after the tone curve).
 * Warm fall afternoon: honeyed lights, cool violet shade, slightly lifted colour in
 * foliage, skin hues left almost alone, soft contrast.
 */
export function grade(r: number, g: number, b: number): [number, number, number] {
  const mix = (a: number, c: number, t: number) => a + (c - a) * t;
  const smooth = (a: number, c: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
  const src = [r, g, b];
  let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // gentle S curve pivoting in the midtones; the toe keeps detail in dark clothes
  const curve = (x: number) => mix(x, x * x * (3 - 2 * x), 0.30) + 0.012 * (1 - x) ** 6;
  let c = src.map(curve);
  // split tone
  l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const lo = 1 - smooth(0, 0.45, l), hi = smooth(0.35, 0.95, l);
  const tone = [1 - 0.030 * lo + 0.030 * hi, 1 - 0.015 * lo + 0.006 * hi, 1 + 0.060 * lo - 0.050 * hi];
  c = c.map((v, i) => v * tone[i]);
  // vibrance: weak colours gain, strong ones are left; reds and golds gain a little more
  const max = Math.max(...c), min = Math.min(...c), sat = max > 0 ? (max - min) / max : 0;
  let hue = 0;
  if (max > min) hue = max === c[0] ? ((c[1] - c[2]) / (max - min) + 6) % 6 : max === c[1] ? (c[2] - c[0]) / (max - min) + 2 : (c[0] - c[1]) / (max - min) + 4;
  hue *= 60;
  const warm = Math.max(0, 1 - Math.abs(((hue - 32 + 540) % 360) - 180) / 45);
  const blue = Math.max(0, 1 - Math.abs(hue - 225) / 50);
  const boost = 1 + (0.17 + 0.07 * warm - 0.12 * blue) * (1 - sat * 0.75);
  l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  let out = c.map((v) => l + (v - l) * boost);
  // skin: hue 12..38, moderate saturation, mid brightness -> stay close to the ungraded colour
  const skin = Math.max(0, 1 - Math.abs(hue - 24) / 16) * smooth(0.18, 0.32, sat) * (1 - smooth(0.58, 0.72, sat)) * smooth(0.18, 0.35, max);
  out = out.map((v, i) => mix(v, src[i], 0.55 * skin));
  return out.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number];
}

export function gradeTexture(N = 32): THREE.Data3DTexture {
  const d = new Uint8Array(N * N * N * 4);
  for (let b = 0, i = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++, i += 4) {
    const o = grade(r / (N - 1), g / (N - 1), b / (N - 1));
    d[i] = Math.round(o[0] * 255); d[i + 1] = Math.round(o[1] * 255); d[i + 2] = Math.round(o[2] * 255); d[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

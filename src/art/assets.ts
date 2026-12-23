import * as THREE from 'three';

/**
 * Loads files from public/assets/. In the single-file build the same files are
 * embedded in the page as base64 (see vite.config.ts) and no request is made.
 */
declare global { interface Window { __ASSETS?: Record<string, string> } }

let wanted = 0, done = 0;
let report: (fraction: number) => void = () => {};
export function onLoadProgress(f: (fraction: number) => void) { report = f; }

export async function loadBytes(name: string): Promise<ArrayBuffer> {
  wanted++;
  let out: ArrayBuffer;
  const inline = window.__ASSETS?.[name];
  if (inline) {
    const s = atob(inline);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    out = b.buffer;
  } else {
    const r = await fetch(`${import.meta.env.BASE_URL}assets/${name}`);
    if (!r.ok) throw new Error(`Could not load assets/${name} (${r.status})`);
    out = await r.arrayBuffer();
  }
  return out;
}
function finished() { done++; report(done / wanted); }

const cache = new Map<string, Promise<THREE.Texture>>();

/** Repeating, mipmapped texture. `srgb` for colour images, false for data such as normals. */
export function loadTexture(name: string, srgb: boolean, repeat = true): Promise<THREE.Texture> {
  if (!cache.has(name)) cache.set(name, (async () => {
    const type = name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    const blob = new Blob([await loadBytes(name)], { type });
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bitmap as unknown as HTMLImageElement);
    t.flipY = false; // already flipped while decoding
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.name = name;
    t.needsUpdate = true;
    finished();
    return t;
  })());
  return cache.get(name)!;
}
export async function loadBinary(name: string) {
  const b = await loadBytes(name);
  finished();
  return b;
}

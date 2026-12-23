import { SRGBColorSpace, Texture, NoColorSpace } from 'three';

const urls = import.meta.glob('./assets/*.{webp,gz}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

async function bytes(name: string): Promise<ArrayBuffer> {
  const url = urls[`./assets/${name}`];
  if (!url) throw new Error(`Missing ${name}`);
  // In the single-file build the file is inside the page as base64.
  if (url.startsWith('data:')) return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${name}: ${r.status}`);
  return r.arrayBuffer();
}
export async function loadPacked(name: string): Promise<ArrayBuffer> {
  const buf = await bytes(name), b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf; // some servers unpack .gz files themselves
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadPicture(name: string, colour: boolean): Promise<Texture> {
  const bitmap = await createImageBitmap(new Blob([await bytes(name)], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new Texture(bitmap as unknown as HTMLImageElement);
  t.flipY = false; // already flipped while decoding
  t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

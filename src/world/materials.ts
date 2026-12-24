import { Color, DoubleSide, FrontSide, MeshStandardMaterial, type Material } from 'three';
import { hillMaterial } from '../art/hills';
import { glass, materialsReady, sashWindow, shopWindow, surface, type MaterialKind, type SurfaceOptions } from '../art/materials';

export type WorldKind =
  | 'street' | 'sidewalk' // Spring Street's own: worn grey asphalt with tar-filled cracks, and concrete slabs that lie square to it
  | 'asphalt' | 'concrete' | 'brickPaving' | 'grass' | 'gravel' | 'water' | 'curb' | 'track' | 'court' | 'courtInner' | 'mulch' | 'paint'
  | 'brickWall' | 'stoneWall' | 'clapboard' | 'glass' | 'sash' | 'shopGlass'
  | 'slateRoof' | 'flatRoof' | 'trim' | 'bark' | 'leaf' | 'needle' | 'hills' | 'farBuilding' | 'caster'
  /** Modern buildings: planed wood, board-marked concrete, flat metal cladding, standing-seam roofing, smooth sawn stone in courses,
   *  small coursed grey blocks (0.2 by 0.6 m), and glass that carries its own tint. */
  | 'timber' | 'boardConcrete' | 'metalPanel' | 'metalRoof' | 'cutStone' | 'blockStone' | 'tintGlass';

/** Flat colours: distant ground is painted with them, and tests that load no pictures use them everywhere. */
const plain: Record<WorldKind, { color: number; roughness?: number; metalness?: number }> = {
  street: { color: 0x7c7d7d },
  sidewalk: { color: 0xb4b1a8 },
  asphalt: { color: 0x5f5e5d },
  concrete: { color: 0xaaa79f },
  brickPaving: { color: 0x82645a },
  grass: { color: 0x68883a },
  gravel: { color: 0x9c8a6c },
  curb: { color: 0xb9b6ac },
  track: { color: 0xa85a4e },
  court: { color: 0x4c7a55 },
  courtInner: { color: 0x65568a },
  mulch: { color: 0x6e5140 },
  paint: { color: 0xffffff },
  water: { color: 0x26404a, roughness: 0.08 },
  brickWall: { color: 0xffffff },
  stoneWall: { color: 0xffffff },
  clapboard: { color: 0xffffff },
  glass: { color: 0x35434e, roughness: 0.15, metalness: 0.3 },
  sash: { color: 0x35434e, roughness: 0.15, metalness: 0.3 },
  shopGlass: { color: 0x3a3a38, roughness: 0.15, metalness: 0.2 },
  slateRoof: { color: 0xffffff },
  flatRoof: { color: 0xffffff },
  trim: { color: 0xffffff },
  bark: { color: 0x5a4a3c },
  leaf: { color: 0x7f8f3f },
  needle: { color: 0x3b5a3c },
  hills: { color: 0x66794a },
  farBuilding: { color: 0xc4bcb8 },
  caster: { color: 0xffffff },
  timber: { color: 0xffffff, roughness: 0.7 },
  boardConcrete: { color: 0xffffff },
  metalPanel: { color: 0xffffff, roughness: 0.5, metalness: 0.25 },
  metalRoof: { color: 0xffffff, roughness: 0.55, metalness: 0.25 },
  cutStone: { color: 0xffffff },
  blockStone: { color: 0xffffff },
  tintGlass: { color: 0xffffff, roughness: 0.1, metalness: 0.25 },
};
/** Buildings carry their own paint: these kinds multiply by the `color` attribute. */
export const painted: ReadonlySet<WorldKind> = new Set<WorldKind>(['brickWall', 'stoneWall', 'clapboard', 'slateRoof', 'flatRoof', 'trim', 'paint', 'farBuilding', 'timber', 'boardConcrete', 'metalPanel', 'metalRoof', 'cutStone', 'blockStone', 'tintGlass']);

/**
 * One over the average colour of a texture, so that a painted surface averages out to its paint.
 * The paints were matched by eye to photographs, which are brighter than the surfaces themselves: `dim` allows for that.
 */
const level = (r: number, g: number, b: number, dim: number) => new Color(dim / r, dim / g, dim / b);
/** Window frames, panes and road paint sit a few centimetres off; this stops them flickering far away. */
const pull: Partial<Record<WorldKind, number>> = { trim: -1, paint: -1, glass: -2, tintGlass: -2, sash: -2, shopGlass: -2 };

/** Spring Street runs this far off due south, in radians. */
const ALONG = 0.262;
const art: Partial<Record<WorldKind, [MaterialKind, SurfaceOptions]>> = {
  asphalt: ['asphalt', { litter: 0.02, tint: 0xdadade }],
  street: ['asphalt', { litter: 0.01, tint: 0xffffff, tar: true, turn: ALONG }],
  sidewalk: ['concrete', { litter: 0.02, tint: 0xe6e0d4, joints: [1.52, 1.52], turn: ALONG }],
  concrete: ['concrete', { litter: 0.02, tint: 0xe6e0d4 }],
  brickPaving: ['paving', { litter: 0.04 }],
  grass: ['grass', { litter: 0.03, blend: true }],
  gravel: ['dirt', { tint: 0xfff2dc, litter: 0.08 }],
  curb: ['concrete', { tint: 0xf0ebdf, scale: 0.7 }],
  track: ['asphalt', { tint: new Color(2.6, 0.68, 0.5) }],
  court: ['asphalt', { tint: new Color(0.68, 1.55, 0.8) }],
  courtInner: ['asphalt', { tint: new Color(1.15, 0.85, 2.1) }],
  mulch: ['dirt', { tint: 0x9a7a66, litter: 0.05 }],
  paint: ['concrete', { tint: level(0.5, 0.49, 0.46, 0.85), scale: 0.6 }],
  brickWall: ['brick', { tint: level(0.218, 0.078, 0.059, 0.46) }],
  stoneWall: ['roughstone', { scale: 0.7, tint: level(0.265, 0.259, 0.246, 0.72) }],
  clapboard: ['clapboard', { tint: level(0.607, 0.595, 0.545, 0.8) }],
  slateRoof: ['slate', { tint: level(0.144, 0.156, 0.174, 0.75) }],
  flatRoof: ['concrete', { tint: level(0.42, 0.40, 0.37, 0.7), scale: 1.6 }],
  trim: ['concrete', { tint: level(0.43, 0.415, 0.38, 0.8), scale: 0.5 }],
  timber: ['wood', { tint: level(0.409, 0.272, 0.146, 0.62), scale: 0.8 }],
  boardConcrete: ['concrete', { tint: level(0.407, 0.392, 0.361, 0.68), joints: [2.4, 0.15] }],
  metalPanel: ['metal', { tint: level(0.438, 0.441, 0.444, 0.75), metalness: 0.3 }],
  metalRoof: ['metal', { tint: level(0.438, 0.441, 0.444, 0.7), metalness: 0.4 }],
  cutStone: ['stone', { tint: level(0.509, 0.477, 0.411, 0.74), joints: [0.9, 0.45] }],
  blockStone: ['stone', { tint: level(0.509, 0.477, 0.411, 0.72), joints: [0.6, 0.2] }],
};
const cache = new Map<WorldKind, Material>();

/**
 * The one place world code gets a material. The pictures are laid on in the shader from world
 * position and normal, in metres, so UVs are not needed. Without loaded pictures (tests) you get plain colours.
 */
export function worldMaterial(kind: WorldKind): Material {
  let m = cache.get(kind);
  if (!m) {
    const from = art[kind], shift = pull[kind], own = painted.has(kind);
    if (materialsReady() && from) m = surface(from[0], { ...from[1], ...(own ? { vertexColors: true } : {}), ...(shift ? { offset: shift } : {}) });
    else if (materialsReady() && kind === 'glass') m = glass();
    else if (materialsReady() && kind === 'tintGlass') m = glass(0x9a9a9a, true);
    else if (materialsReady() && kind === 'sash') m = sashWindow();
    else if (materialsReady() && kind === 'shopGlass') m = shopWindow();
    else if (materialsReady() && kind === 'hills') m = hillMaterial(DoubleSide);
    else {
      m = new MeshStandardMaterial({ roughness: 0.92, ...plain[kind], vertexColors: own, side: kind === 'hills' ? DoubleSide : FrontSide });
      m.name = kind;
    }
    if (shift) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: shift, polygonOffsetUnits: shift * 2 });
    if (kind === 'caster') Object.assign(m, { colorWrite: false, depthWrite: false }); // seen only by the shadow pass
    cache.set(kind, m);
  }
  return m;
}

/** Average sRGB colour (0 to 255) of a ground kind, for the painted ground of distant tiles. Keep it close to the real material. */
export function farColor(kind: WorldKind): [number, number, number] {
  const c = plain[kind].color;
  return [c >> 16, (c >> 8) & 255, c & 255];
}

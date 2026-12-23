import { DoubleSide, FrontSide, MeshStandardMaterial, type Material } from 'three';

export type WorldKind =
  | 'asphalt' | 'concrete' | 'brickPaving' | 'grass' | 'gravel' | 'water' | 'curb' | 'paint'
  | 'brickWall' | 'stoneWall' | 'clapboard' | 'glass'
  | 'slateRoof' | 'flatRoof' | 'trim' | 'bark' | 'leaf' | 'needle' | 'hills' | 'farBuilding' | 'caster'
  /** Modern buildings: planed wood, board-marked concrete, flat metal cladding, standing-seam roofing, smooth sawn stone in courses,
   *  small coursed grey blocks (0.2 by 0.6 m), and glass that carries its own tint. */
  | 'timber' | 'boardConcrete' | 'metalPanel' | 'metalRoof' | 'cutStone' | 'blockStone' | 'tintGlass';

/** Placeholder look: plain colours. Swap this table for real materials; nothing else needs to change. */
const looks: Record<WorldKind, { color: number; roughness?: number; metalness?: number }> = {
  asphalt: { color: 0x5b5d60 },
  concrete: { color: 0xbdb8ab },
  brickPaving: { color: 0x9a6552 },
  grass: { color: 0x5f9632 },
  gravel: { color: 0x9c8a6c },
  curb: { color: 0xcfccc4 },
  paint: { color: 0xffffff },
  water: { color: 0x2f5160, roughness: 0.12 },
  brickWall: { color: 0xffffff },
  stoneWall: { color: 0xffffff },
  clapboard: { color: 0xffffff },
  glass: { color: 0x1d2427, roughness: 0.12, metalness: 0.3 },
  slateRoof: { color: 0xffffff },
  flatRoof: { color: 0xffffff },
  trim: { color: 0xffffff },
  bark: { color: 0x5a4a3c },
  leaf: { color: 0x7f8f3f },
  needle: { color: 0x3b5a3c },
  hills: { color: 0x66794a },
  farBuilding: { color: 0xffffff },
  caster: { color: 0xffffff },
  timber: { color: 0xffffff, roughness: 0.7 },
  boardConcrete: { color: 0xffffff },
  metalPanel: { color: 0xffffff, roughness: 0.5, metalness: 0.25 },
  metalRoof: { color: 0xffffff, roughness: 0.55, metalness: 0.25 },
  cutStone: { color: 0xffffff },
  blockStone: { color: 0xffffff },
  tintGlass: { color: 0xffffff, roughness: 0.1, metalness: 0.25 },
};
/** Buildings carry their own paint: these kinds multiply by the `color` attribute, so keep their textures near white. */
export const painted: ReadonlySet<WorldKind> = new Set<WorldKind>(['brickWall', 'stoneWall', 'clapboard', 'slateRoof', 'flatRoof', 'trim', 'paint', 'farBuilding', 'timber', 'boardConcrete', 'metalPanel', 'metalRoof', 'cutStone', 'blockStone', 'tintGlass']);
const cache = new Map<WorldKind, Material>();

/**
 * The one place world code gets a material. UVs are in metres: ground x/z, walls (along, height),
 * roofs (along the eave, down the slope), so a texture that covers N metres needs repeat 1/N.
 */
export function worldMaterial(kind: WorldKind): Material {
  let m = cache.get(kind);
  if (!m) {
    m = new MeshStandardMaterial({ roughness: 0.92, ...looks[kind], vertexColors: painted.has(kind), side: kind === 'hills' ? DoubleSide : FrontSide });
    // Window frames and panes sit a few centimetres off the wall; this stops them flickering far away.
    const pull = kind === 'trim' || kind === 'paint' ? -1 : kind === 'glass' ? -2 : 0;
    Object.assign(m, { polygonOffset: pull !== 0, polygonOffsetFactor: pull, polygonOffsetUnits: pull * 2 });
    if (kind === 'caster') Object.assign(m, { colorWrite: false, depthWrite: false }); // seen only by the shadow pass
    m.name = kind;
    cache.set(kind, m);
  }
  return m;
}

/** Average sRGB colour (0 to 255) of a ground kind, for the painted ground of distant tiles. Keep it close to the real material. */
export function farColor(kind: WorldKind): [number, number, number] {
  const c = looks[kind].color;
  return [c >> 16, (c >> 8) & 255, c & 255];
}

/** Loads the map data made by tools/build.py. */
import type { PlantingData } from './planting';

export interface RoofPart {
  /** Centre of the part; the planes are measured from it. */
  o: [number, number];
  /** Outline, x and z. */
  p: [number, number][];
  /** Planes [slope x, slope z, height at centre]. The roof is the lowest of them. */
  h: [number, number, number][];
  /** Roof colour and covering, measured in the 2025 aerial photograph. Missing where it could not be seen. */
  c?: string;
  m?: 'membrane' | 'tar' | 'shingle' | 'copper' | 'red' | 'metal';
}
export interface Look {
  storeys: number | null;
  roof: string | null;
  roofColour: string;
  wallColour: string;
  trimColour: string;
  features: string[];
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
  /** How the walls are laid out. Worked out from the material and size where it is not given. */
  style?: 'house' | 'dorm' | 'greylock' | 'modern' | 'shop' | 'stone' | 'drum' | 'plain';
  /** Window bays along the longest walls. */
  bays?: number;
  /** Width and height of an ordinary window, metres. */
  window?: [number, number];
  /** Panes: 0 two over two, 1 six over six, 2 three lights with a transom, 3 none. */
  panes?: 0 | 1 | 2 | 3;
  shutters?: boolean;
  /** The side the main entrance is on, and how many entrances it has. */
  front?: 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';
  doors?: number;
  porch?: 'open' | 'none';
  /** Wings with other walls: every roof part whose middle lies within `r` metres of `at`. */
  also?: { at: [number, number]; r: number; wall: BuildingData['wall']; wallColour: string }[];
}
export interface BuildingData {
  id: string;
  name: string | null;
  nameEvidence: string | null;
  address: string | null;
  campus: boolean;
  footprint: string;
  area: number;
  /** Highest point above the ground beside the building. */
  height: number;
  /** Height of the largest roof part. */
  mainHeight: number;
  /** Including chimneys, cupolas and domes. */
  top: number;
  heightSource: string;
  roof: string;
  ground: number;
  base: number;
  wall: 'brickWall' | 'stoneWall' | 'clapboard' | 'concrete' | 'glass';
  /** Null means the wall is a guess. */
  wallEvidence: string | null;
  x: number;
  z: number;
  tile: [number, number];
  parts: RoofPart[];
  /** Things measured standing on the roof: x, z, width, top height, height above the roof. Tallest first. */
  spikes: [number, number, number, number, number][];
  /** How it looks, for college buildings. From tools/campus_buildings.json. */
  look: Look | null;
}
export interface WayData { id: string; c: string; n: string | null; k: number; w: number; m: number; p: [number, number][] }
/** How well a feature is known. `uncertain` ones are listed but never built. */
export type Confidence = 'measured' | 'partly' | 'uncertain';
export interface StepData {
  id: string;
  /** Bottom and top, middle of the flight. */
  p: [number, number][];
  a: [number, number];
  b: [number, number];
  w: number;
  /** Heights of the bottom and top. */
  lo: number;
  hi: number;
  /** Number of risers. */
  n: number;
  near: string;
  confidence: Confidence;
  source: string;
  why: string;
}
/** A retaining wall. The high side is on the left when north is up. */
export interface WallData { id: string; p: [number, number][]; top: number[]; foot: number[]; near: string; confidence: Confidence; why: string }
/** Exact high ground beside walls and steps, where a height grid cannot stand upright. */
export interface Breaks {
  cover: Record<string, { kinds: Record<string, { v: number[]; i: number[] }>; faces: number[][] }>;
  walls: WallData[];
  uncertain: StepData[];
}
export interface CampusData {
  origin: { crs: string; E: number; N: number; height: number; lonlat: [number, number] };
  tile: number;
  /** Spacing of the height grid, metres. */
  cell: number;
  /** Ground is drawn in squares this size, split into cells only where the ground needs it. */
  square: number;
  kinds: string[];
  greens: Green[];
  tiles: [number, number][];
  far: { cell: number; cols: number; rows: number; x: number; z: number };
  boundary: [number, number][][];
  buildings: BuildingData[];
  ways: WayData[];
  steps: StepData[];
  /** Painted lines. `crossing` is as wide as `width`: bars, two rows of short blocks, two plain lines, bars between two lines, or the same worn away in the middle; `bay` is a parking space or stop line. */
  marks: { kind: 'centre' | 'crossing' | 'field' | 'bay'; style?: 'ladder' | 'blocks' | 'lines' | 'framed' | 'worn'; width: number; line: [number, number][] }[];
  /** Loose blocks of white marble to sit on and grind: middle line, width and height. */
  blocks: { line: [number, number][]; w: number; h: number }[];
  /** Outlines of raised parking and traffic islands. */
  islands: [number, number][][];
  /** Metres between the game ground and the lidar ground, for all of it and by kind. */
  terrain: Record<'all' | 'pavement' | 'lawn' | 'steep' | 'atWallsAndSteps', { n: number; median: number; p95: number; max: number; mean: number }>;
  barriers: { id: string; kind: string; height: string | null; line: [number, number][] }[];
}
export type Green = 'lawn' | 'rough' | 'sportsField' | 'gardenBed' | 'woodland';
export interface CutMesh { v: Uint16Array; i: Uint32Array }
export interface TileData {
  tx: number;
  tz: number;
  /** (cells + 1)^2 heights in metres, rows along +z. */
  heights: Float32Array;
  /** Surface kind per square, plus 128 if it is drawn as single cells; 255 where a surface edge crosses it, 254 for both. */
  codes: Uint8Array;
  /** Half-metre surface kinds. */
  fine: Uint8Array;
  /** One-metre classes of green ground, an index into `greens`. Only meaningful where the surface is grass. */
  green: Uint8Array;
  /** Triangles of the edge cells, by kind; vertices are in 1/128 m from the tile corner. */
  cuts: Map<number, CutMesh>;
  /** x, z, ground height, tree height, crown radius (cm), conifer flag. */
  trees: Int16Array;
}
export interface World { campus: CampusData; tiles: TileData[]; far: Float32Array; breaks: Breaks; planting: PlantingData | null }

/** Reads one data file. The browser and the tests each supply their own. */
export type Reader = (name: string) => Promise<ArrayBuffer>;

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf; // some servers unpack .gz files themselves
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

type Sections = Record<string, Uint8Array | Int16Array | Int32Array>;
function unpack(buf: ArrayBuffer): Sections {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, [string, number, number]>;
  const out: Sections = {};
  for (const [k, [type, at, size]] of Object.entries(head)) {
    const T = type === 'u1' ? Uint8Array : type === 'i2' ? Int16Array : Int32Array;
    out[k] = new T(buf, 4 + n + at, size);
  }
  return out;
}

/** Undo per-row differences. */
function heights(d: Int16Array, cols: number, unit: number): Float32Array {
  const out = new Float32Array(d.length);
  for (let i = 0, h = 0; i < d.length; i++) {
    h = i % cols === 0 ? d[i] : h + d[i];
    out[i] = h * unit;
  }
  return out;
}

export async function loadWorld(read: Reader, plants = true): Promise<World> {
  const campus = JSON.parse(new TextDecoder().decode(await gunzip(await read('campus.json.gz')))) as CampusData;
  const breaks = JSON.parse(new TextDecoder().decode(await gunzip(await read('breaks.json.gz')))) as Breaks;
  // The invented planting may be missing or switched off; everything else must be there.
  const planting = plants ? await read('planting.json.gz').then(gunzip).then((b) => JSON.parse(new TextDecoder().decode(b)) as PlantingData, () => null) : null;
  const n = campus.tile / campus.cell;
  const far = heights(unpack(await gunzip(await read('far.bin.gz'))).h as Int16Array, campus.far.cols, 1 / 16);
  const tiles = await Promise.all(campus.tiles.map(async ([tx, tz]): Promise<TileData> => {
    const s = unpack(await gunzip(await read(`tile_${tx}_${tz}.bin.gz`)));
    const cuts = new Map<number, CutMesh>();
    for (let k = 0; k < campus.kinds.length; k++) {
      const dv = s[`v${k}`], di = s[`i${k}`];
      if (!dv || !di) continue;
      const v = new Uint16Array(dv.length);
      for (let i = 0, x = 0, z = 0; i < dv.length; i += 2) { v[i] = x += dv[i]; v[i + 1] = z += dv[i + 1]; }
      const idx = new Uint32Array(di.length);
      for (let i = 0, a = 0; i < di.length; i++) idx[i] = a += di[i];
      cuts.set(k, { v, i: idx });
    }
    return { tx, tz, heights: heights(s.h as Int16Array, n + 1, 1 / 256), codes: s.c as Uint8Array, fine: s.s as Uint8Array, green: s.g as Uint8Array, cuts, trees: s.t as Int16Array };
  }));
  return { campus, tiles, far, breaks, planting };
}

const urls = import.meta.glob('./data/*.gz', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** Reader for the built game. In the single-file build the data is inside the page as base64. */
export const browserReader: Reader = async (name) => {
  const url = urls[`./data/${name}`];
  if (!url) throw new Error(`Missing map file ${name}`);
  if (url.startsWith('data:')) return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${name}: ${r.status}`);
  return r.arrayBuffer();
};

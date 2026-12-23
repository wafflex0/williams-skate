import { BufferAttribute, BufferGeometry } from 'three';

/** Grows positions, normals and UVs for one material. */
export class MeshBuilder {
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly indices: number[];
  readonly colors: number[];
  /** Linear RGB given to new vertices. Set it before the first vertex, or never. */
  tint: [number, number, number] | null = null;

  /** Given another builder, writes into that one but with its own tint. */
  constructor(into?: MeshBuilder) {
    this.positions = into?.positions ?? [];
    this.normals = into?.normals ?? [];
    this.uvs = into?.uvs ?? [];
    this.indices = into?.indices ?? [];
    this.colors = into?.colors ?? [];
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    if (this.tint) this.colors.push(...this.tint);
    return this.positions.length / 3 - 1;
  }
  get empty() { return this.indices.length === 0; }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
    if (this.colors.length) g.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    g.setIndex(new BufferAttribute(this.positions.length / 3 > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

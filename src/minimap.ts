import type { CampusLevel } from './world/campus';

const SCALE = 1; // pixels per metre
const colors: Record<string, string> = { asphalt: '#77797c', concrete: '#cfc9bb', brickPaving: '#a8705c', gravel: '#b3a182' };

/** Round map that turns with the camera, drawn once from the map data and then only copied. */
export class Minimap {
  private readonly g: CanvasRenderingContext2D;
  private readonly sheet: HTMLCanvasElement;
  private readonly x0: number;
  private readonly z0: number;

  constructor(private readonly canvas: HTMLCanvasElement, level: CampusLevel) {
    canvas.style.display = 'block';
    this.g = canvas.getContext('2d')!;
    const { ground, campus } = level;
    this.x0 = ground.x0;
    this.z0 = ground.z0;
    this.sheet = document.createElement('canvas');
    this.sheet.width = (ground.cols - 1) * ground.cell * SCALE;
    this.sheet.height = (ground.rows - 1) * ground.cell * SCALE;
    const s = this.sheet.getContext('2d')!;
    s.fillStyle = '#5f7d45';
    s.fillRect(0, 0, this.sheet.width, this.sheet.height);
    s.scale(SCALE, SCALE);
    s.translate(-this.x0, -this.z0);
    s.lineCap = s.lineJoin = 'round';
    const trace = (p: [number, number][]) => { s.beginPath(); p.forEach((q, i) => (i ? s.lineTo(...q) : s.moveTo(...q))); };
    for (const w of [...campus.ways].sort((a, b) => a.w - b.w)) {
      s.strokeStyle = colors[campus.kinds[w.k]] ?? '#aaa';
      s.lineWidth = Math.max(2, w.w);
      trace(w.p);
      s.stroke();
    }
    for (const b of campus.buildings) for (const q of b.parts) {
      s.fillStyle = b.campus ? '#5b2a86' : '#3c4048';
      trace(q.p);
      s.fill();
    }
  }

  /** `facing` is up on the map; the arrow shows where he is going. */
  draw(x: number, z: number, facing: number, heading: number) {
    const { g, canvas } = this, r = canvas.width / 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#5f7d45';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.translate(r, r);
    g.rotate(facing);
    g.drawImage(this.sheet, -(x - this.x0) * SCALE, -(z - this.z0) * SCALE);
    g.setTransform(1, 0, 0, 1, r, r);
    g.rotate(facing - heading);
    g.fillStyle = '#ffcf33';
    g.strokeStyle = '#231633';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath();
    g.fill(); g.stroke();
  }
}

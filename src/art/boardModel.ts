import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Skateboard: 8.1 inch popsicle deck with concave and kicks, grip tape, seven ply
 * edge, printed underside, trucks, bolts and wheels. Local z runs along the board,
 * y = 0 is the underside of the deck between the trucks, wheel radius 27 mm and
 * axles 45 mm below the deck, which is what rider.ts expects.
 */
const HALF = 0.405, WIDE = 0.1025, THICK = 0.011, AXLE_Z = 0.215;

const halfWidth = (z: number) => {
  const straight = HALF - 0.125, over = Math.max(0, Math.abs(z) - straight) / (HALF - straight);
  return WIDE * Math.sqrt(Math.max(0, 1 - over ** 2.35)) * (1 - 0.03 * (z / HALF) ** 2);
};
/** Height of the deck's underside. */
const lift = (x: number, z: number) => {
  const k = Math.max(0, Math.abs(z) - 0.265);
  const kick = k < 0.05 ? (k * k) / 0.1 * 0.40 : 0.01 + (k - 0.05) * 0.40;
  const flat = 1 - Math.min(1, k / 0.05);
  return kick + (x / WIDE) ** 2 * 0.006 * (0.35 + 0.65 * flat);
};

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, rnd: () => number) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  let seed = 4242;
  draw(c.getContext('2d')!, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const grip = () => canvas(512, 2048, (g, r) => {
  g.fillStyle = '#1b1b1c'; g.fillRect(0, 0, 512, 2048);
  // scuffed, dusty zones where the feet work
  for (const [x, y, w, h, a] of [[256, 1650, 190, 170, 0.20], [250, 420, 190, 230, 0.17], [256, 1900, 170, 110, 0.13], [270, 1050, 160, 320, 0.05]]) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(150,140,128,${a})`); gr.addColorStop(1, 'rgba(150,140,128,0)');
    g.save(); g.translate(x, y); g.scale(w, h); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
  }
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(165,155,142,${0.03 + r() * 0.07})`; g.lineWidth = 1 + r() * 7;
    const y = r() < 0.5 ? 300 + r() * 380 : 1450 + r() * 520, x = 60 + r() * 380;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 150, y + (r() - 0.5) * 130); g.stroke();
  }
  const d = g.getImageData(0, 0, 512, 2048); // grit
  for (let i = 0; i < d.data.length; i += 4) { const n = (r() - 0.5) * 30 + (r() < 0.012 ? 70 : 0); for (let c = 0; c < 3; c++) d.data[i + c] += n; }
  g.putImageData(d, 0, 0);
});
const print = () => canvas(512, 2048, (g, r) => {
  // Plain mountain ridges at dusk: our own drawing, no logos.
  const sky = g.createLinearGradient(0, 0, 0, 2048);
  sky.addColorStop(0, '#2b2050'); sky.addColorStop(0.45, '#b4552f'); sky.addColorStop(0.62, '#e8a13a'); sky.addColorStop(1, '#2b2050');
  g.fillStyle = sky; g.fillRect(0, 0, 512, 2048);
  g.fillStyle = '#f7e2a8'; g.beginPath(); g.arc(256, 900, 95, 0, 7); g.fill();
  ['#7a3b52', '#4f2b52', '#33214a', '#1e1734'].forEach((c, i) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, 2048);
    for (let x = 0; x <= 512; x += 8) g.lineTo(x, 1010 + i * 105 - Math.abs(Math.sin(x * 0.009 * (1 + i * 0.3) + i * 2)) * 120 - Math.sin(x * 0.06 + i) * 9);
    g.lineTo(512, 2048); g.fill();
  });
  // board-slide scratches across the middle, scrapes on nose and tail
  for (let i = 0; i < 260; i++) {
    const end = r() < 0.4;
    g.strokeStyle = `rgba(${end ? '205,170,120' : '220,196,150'},${0.12 + r() * 0.45})`; g.lineWidth = 0.6 + r() * 2.6;
    const y = end ? (r() < 0.5 ? r() * 90 : 2048 - r() * 90) : 720 + r() * 620, x = r() * 512, L = 30 + r() * 190;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + (r() - 0.5) * 16); g.stroke();
  }
});
const ply = () => canvas(256, 64, (g, r) => {
  const c = ['#c99a62', '#d8b483', '#8f3f3a', '#dbb887', '#c79a66', '#4a3a78', '#d5ae78'];
  c.forEach((v, i) => { g.fillStyle = v; g.fillRect(0, (i * 64) / 7, 256, 10); });
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,24,10' : '255,235,200'},${r() * 0.16})`; g.fillRect(r() * 256, r() * 64, 3 + r() * 16, 1); }
});

function sheet(top: boolean): THREE.BufferGeometry {
  const NU = 14, NV = 72;
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= NV; j++) {
    // denser rows at the rounded ends
    const s = (j / NV) * 2 - 1, z = HALF * Math.sin((s * Math.PI) / 2) * 0.5 + HALF * s * 0.5;
    const w = Math.max(0.001, halfWidth(z)) - (top ? 0.0012 : 0);
    for (let i = 0; i <= NU; i++) {
      const x = w * ((i / NU) * 2 - 1);
      p.push(x, lift(x, z) + (top ? THICK : 0), z);
      uv.push(0.5 + (top ? 1 : -1) * (x / WIDE) * 0.5, 0.5 - (z / HALF) * 0.5);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + NU + 1;
    if (top) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return finish(p, uv, idx);
}
function edge(): THREE.BufferGeometry {
  const N = 180, ROWS = 4;
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0; let last: THREE.Vector2 | null = null;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2, s = Math.cos(t);
    const z = HALF * s * (1 - 0.0) , x = halfWidth(z * 0.99999) * Math.sign(Math.sin(t) || 1);
    const at = new THREE.Vector2(x, z);
    if (last) run += at.distanceTo(last);
    last = at;
    const out = new THREE.Vector2(x / WIDE, (z / HALF) * Math.max(0, Math.abs(z) - 0.28) * 9).normalize();
    for (let r = 0; r <= ROWS; r++) {
      const v = r / ROWS, bulge = Math.sin(v * Math.PI) * 0.0022 - 0.0008;
      p.push(x + out.x * bulge, lift(x, z) + v * THICK, z + out.y * bulge);
      uv.push(run / 0.25, 1 - v);
    }
  }
  for (let i = 0; i < N; i++) for (let r = 0; r < ROWS; r++) {
    const a = i * (ROWS + 1) + r, b = a + ROWS + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return finish(p, uv, idx);
}
function finish(p: number[], uv: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class BoardModel {
  readonly group = new THREE.Group();
  /** Spin these about local x. */
  readonly wheels: THREE.Object3D[] = [];

  constructor() {
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; this.group.add(o); return o; };
    const gripMap = grip();
    add(sheet(true), new THREE.MeshStandardMaterial({ map: gripMap, bumpMap: gripMap, bumpScale: 0.6, roughness: 0.96 }));
    add(sheet(false), new THREE.MeshStandardMaterial({ map: print(), roughness: 0.38 }));
    const plyMap = ply();
    plyMap.wrapS = THREE.RepeatWrapping;
    add(edge(), new THREE.MeshStandardMaterial({ map: plyMap, roughness: 0.7 }));

    const steel = new THREE.MeshStandardMaterial({ color: 0xc3c6c9, metalness: 0.95, roughness: 0.32 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, metalness: 0.6, roughness: 0.5 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0xd9cdb4, roughness: 0.55 });
    const metal: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], soft: THREE.BufferGeometry[] = [];
    const cyl = (r0: number, r1: number, h: number, s = 14) => new THREE.CylinderGeometry(r0, r1, h, s);
    for (const e of [-1, 1]) {
      const z = e * AXLE_Z;
      black.push(new THREE.BoxGeometry(0.056, 0.004, 0.084).translate(0, -0.002, z));                   // riser pad
      metal.push(new THREE.BoxGeometry(0.054, 0.007, 0.080).translate(0, -0.0075, z));                  // base plate
      metal.push(cyl(0.013, 0.019, 0.016, 12).translate(0, -0.018, z + e * -0.014));                    // bushing seat
      metal.push(cyl(0.006, 0.006, 0.040, 10).rotateX(e * 0.62).translate(0, -0.033, z + e * -0.024));  // kingpin
      metal.push(cyl(0.009, 0.009, 0.007, 6).rotateX(e * 0.62).translate(0, -0.050, z + e * -0.036));   // kingpin nut
      soft.push(cyl(0.012, 0.013, 0.010).rotateX(e * 0.62).translate(0, -0.028, z + e * -0.020));
      soft.push(cyl(0.013, 0.011, 0.009).rotateX(e * 0.62).translate(0, -0.043, z + e * -0.031));
      metal.push(cyl(0.007, 0.010, 0.030, 10).rotateX(e * -0.95).translate(0, -0.024, z + e * 0.018));  // pivot
      // hanger: thick in the middle, tapering to the axle
      const hanger = new THREE.LatheGeometry([[0.0045, -0.066], [0.0085, -0.064], [0.009, -0.040], [0.0125, -0.022], [0.016, 0], [0.0125, 0.022], [0.009, 0.040], [0.0085, 0.064], [0.0045, 0.066]].map(([x, y]) => new THREE.Vector2(x, y)), 14).rotateZ(Math.PI / 2);
      metal.push(hanger.translate(0, -0.045, z));
      metal.push(cyl(0.004, 0.004, 0.205, 8).rotateZ(Math.PI / 2).translate(0, -0.045, z));             // axle
      for (const x of [-1, 1]) {
        metal.push(cyl(0.0065, 0.0065, 0.006, 6).rotateZ(Math.PI / 2).translate(x * 0.0995, -0.045, z)); // axle nut
        for (const b of [-1, 1]) metal.push(cyl(0.0042, 0.0042, 0.002, 10).translate(x * 0.021, THICK + 0.0012, z + b * 0.032)); // bolt heads on the grip
        const w = new THREE.Group();
        w.position.set(x * 0.081, -0.045, z);
        const tread = new THREE.Mesh(new THREE.LatheGeometry([[0.011, -0.0165], [0.0195, -0.0165], [0.0235, -0.015], [0.0262, -0.0115], [0.027, -0.008], [0.027, 0.008], [0.0262, 0.0115], [0.0235, 0.015], [0.0195, 0.0165], [0.011, 0.0165]].map(([a, y]) => new THREE.Vector2(a, y)), 26).rotateZ(Math.PI / 2), WHEEL);
        const face = new THREE.Mesh(mergeGeometries([
          cyl(0.011, 0.011, 0.028, 16).rotateZ(Math.PI / 2),
          ...[0, 1, 2].map((k) => new THREE.BoxGeometry(0.0335, 0.0018, 0.008).translate(0, 0.0165, 0).rotateX((k * Math.PI * 2) / 3)), // printed ticks show the spin
        ].map((g) => g.toNonIndexed())), dark);
        tread.castShadow = true;
        w.add(tread, face);
        this.wheels.push(w);
        this.group.add(w);
      }
    }
    const merge = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)));
    add(merge(metal), steel);
    add(merge(black), dark);
    add(merge(soft), rubber);
  }
}
const WHEEL = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.42 });

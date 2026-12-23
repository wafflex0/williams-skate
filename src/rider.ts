import * as THREE from 'three';
import type { Physics } from './physics';
import type { Skater } from './skater';
import { tuning as T } from './tuning';

const V = THREE.Vector3;
const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

const joints = ['hip', 'chest', 'neck', 'head', 'hipF', 'hipB', 'kneeF', 'kneeB', 'footF', 'footB', 'shF', 'shB', 'elF', 'elB', 'haF', 'haB'] as const;
type Joint = (typeof joints)[number];
type Pose = Record<Joint, THREE.Vector3>;
const bones: [Joint, Joint][] = [
  ['hip', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['hip', 'hipF'], ['hip', 'hipB'], ['hipF', 'hipB'], ['shF', 'shB'], ['chest', 'shF'], ['chest', 'shB'],
  ['hip', 'shF'], ['hip', 'shB'], ['neck', 'shF'], ['neck', 'shB'], ['hipF', 'shF'], ['hipB', 'shB'],
  ['hipF', 'kneeF'], ['hipB', 'kneeB'], ['kneeF', 'footF'], ['kneeB', 'footB'], ['shF', 'elF'], ['shB', 'elB'], ['elF', 'haF'], ['elB', 'haB'],
];
const THIGH = 0.43, SHIN = 0.43, UPPER = 0.29, FORE = 0.27;

/** Middle joint of a two-bone limb; pulls the end in if it is out of reach. */
function ik(a: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const d = end.clone().sub(a);
  const len = Math.min(d.length(), (l1 + l2) * 0.998);
  d.normalize();
  end.copy(a).addScaledVector(d, len);
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, x).addScaledVector(p, h);
}

/**
 * The visible skater. In local space the nose of the board points to -Z and the
 * rider (regular stance) faces +X, so the F limbs are the left, front ones.
 */
export class Rider {
  readonly group = new THREE.Group();
  private board = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private limbs: { mesh: THREE.Mesh; a: Joint; b: Joint; len: number }[] = [];
  private torso: THREE.Mesh;
  private pelvis: THREE.Mesh;
  private head = new THREE.Group();
  private hands: Record<'haF' | 'haB', THREE.Mesh>;
  private shoes: Record<'footF' | 'footB', THREE.Mesh>;
  private hipH = 0.86;
  private twist = 0;
  private arms = 0.3;
  private tilt = 0;
  private pitch = 0;
  private hop = 0;
  private impact = 0;
  private wasAir = false;
  private wheelSpin = 0;
  private pose: Pose;
  private rag: { p: Pose; prev: Pose; rest: number[]; board: THREE.Vector3; boardVel: THREE.Vector3; boardSpin: number } | null = null;

  constructor(private physics: Physics) {
    const mat = (color: number, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
    const skin = mat(0xb98263, 0.6), shirt = mat(0x5a2d82), jeans = mat(0x2f3d55), shoe = mat(0x1d1d20), cap = mat(0xf2c230), sole = mat(0xe9e4d8);
    const limb = (a: Joint, b: Joint, r: number, len: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m);
      this.limbs.push({ mesh, a, b, len });
      this.group.add(mesh);
    };
    for (const s of ['F', 'B'] as const) {
      limb(`hip${s}`, `knee${s}`, 0.082, THIGH, jeans);
      limb(`knee${s}`, `foot${s}`, 0.062, SHIN, jeans);
      limb(`sh${s}`, `el${s}`, 0.056, UPPER, shirt);
      limb(`el${s}`, `ha${s}`, 0.038, FORE, skin);
    }
    limb('neck', 'head', 0.05, 0.1, skin);

    // Lathe torso, squashed front to back. Local y runs hip to chest, z along the shoulders.
    const profile = [[0, 0], [0.14, 0.0], [0.155, 0.1], [0.15, 0.22], [0.175, 0.36], [0.185, 0.45], [0.15, 0.52], [0.06, 0.555], [0, 0.56]].map(([x, y]) => new THREE.Vector2(x, y));
    this.torso = new THREE.Mesh(new THREE.LatheGeometry(profile, 24).scale(0.68, 1, 1.12), shirt);
    this.pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14).scale(0.75, 0.8, 1.05), jeans);
    this.group.add(this.torso, this.pelvis);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 18).scale(0.98, 1.16, 0.86), skin);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8).translate(0.105, -0.01, 0), skin);
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.48).translate(0, 0.022, 0), cap);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 20).scale(1.1, 1, 0.95).translate(0.095, 0.03, 0), cap);
    this.head.add(skull, nose, hat, brim);
    this.group.add(this.head);

    const makeShoe = () => {
      const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.17, 6, 12).rotateZ(Math.PI / 2).scale(1, 0.85, 1).translate(0.055, -0.035, 0), shoe);
      s.add(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.022, 0.086).translate(0.055, -0.069, 0), sole));
      this.group.add(s);
      return s;
    };
    this.shoes = { footF: makeShoe(), footB: makeShoe() };
    const makeHand = () => {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10).scale(0.75, 1.15, 0.9), skin);
      this.group.add(h);
      return h;
    };
    this.hands = { haF: makeHand(), haB: makeHand() };
    this.buildBoard();
    this.group.add(this.board);
    this.group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.pose = Object.fromEntries(joints.map((j) => [j, new V()])) as Pose;
  }

  private buildBoard() {
    const L = 0.8, W = 0.205, H = 0.012;
    const deck = new THREE.Shape();
    const r = W / 2, s = L / 2 - r;
    deck.absarc(0, s, r, 0, Math.PI);
    deck.absarc(0, -s, r, Math.PI, Math.PI * 2);
    const geo = new THREE.ExtrudeGeometry(deck, { depth: H, bevelEnabled: false, curveSegments: 20 });
    geo.rotateX(-Math.PI / 2);
    const side = (color: number, y: number) => {
      const g = new THREE.ShapeGeometry(deck, 20).rotateX(-Math.PI / 2);
      if (y < 0) g.scale(1, -1, 1);
      g.translate(0, y < 0 ? -0.001 : H + 0.001, 0);
      const m = new THREE.Mesh(this.bend(this.dice(g)), new THREE.MeshStandardMaterial({ color, roughness: y > 0 ? 1 : 0.4, side: THREE.DoubleSide }));
      this.board.add(m);
    };
    this.board.add(new THREE.Mesh(this.bend(this.dice(geo)), new THREE.MeshStandardMaterial({ color: 0xc99a63, roughness: 0.6 })));
    side(0x18181a, 1);
    side(0xf2c230, -1);
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, metalness: 0.9, roughness: 0.35 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0xf1ecdd, roughness: 0.5 });
    for (const z of [-0.215, 0.215]) {
      this.board.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.07).translate(0, -0.02, z), metal));
      this.board.add(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.19, 10).rotateZ(Math.PI / 2).translate(0, -0.045, z), metal));
      for (const x of [-0.085, 0.085]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.034, 18).rotateZ(Math.PI / 2), rubber);
        w.position.set(x, -0.045, z);
        this.wheels.push(w);
        this.board.add(w);
      }
    }
  }
  /** Split long triangles so the kicked nose and tail can bend. */
  private dice(g: THREE.BufferGeometry) {
    let t = g.index ? g.toNonIndexed() : g;
    for (let pass = 0; pass < 4; pass++) {
      const p = t.getAttribute('position');
      const out: number[] = [];
      for (let i = 0; i < p.count; i += 3) {
        const v = [0, 1, 2].map((k) => new V().fromBufferAttribute(p, i + k));
        const e = [0, 1, 2].map((k) => Math.abs(v[k].z - v[(k + 1) % 3].z));
        const k = e.indexOf(Math.max(...e));
        if (e[k] < 0.05) { v.forEach((q) => out.push(q.x, q.y, q.z)); continue; }
        const [a, b, c] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]];
        const m = a.clone().lerp(b, 0.5);
        for (const q of [a, m, c, m, b, c]) out.push(q.x, q.y, q.z);
      }
      t = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    }
    return t;
  }
  private bend(g: THREE.BufferGeometry) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const over = Math.max(0, Math.abs(p.getZ(i)) - 0.27);
      p.setY(i, p.getY(i) + over * 0.38 + Math.abs(p.getX(i)) * 0.05);
    }
    g.computeVertexNormals();
    return g;
  }

  /** Point the camera should watch. */
  focus(s: Skater): THREE.Vector3 {
    return this.rag ? this.rag.p.hip.clone() : s.pos.clone();
  }

  update(s: Skater, dt: number) {
    if (s.mode === 'bail') {
      if (!this.rag) this.startRagdoll(s);
      this.stepRagdoll(dt);
    } else {
      this.rag = null;
      this.animate(s, dt);
    }
    this.draw(s);
  }

  private animate(s: Skater, dt: number) {
    const f = s.forward(s.up);
    this.group.position.copy(s.pos);
    this.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(s.up), s.up, f.clone().negate()));

    const air = s.mode === 'air';
    if (this.wasAir && !air) this.impact = Math.min(1, 0.35 + s.airTime * 0.6);
    this.wasAir = air;
    this.impact = damp(this.impact, 0, 5, dt);

    // ---- board
    const flipT = s.flip ? smooth(s.flip.t) : 0;
    const popT = air ? s.airTime : 9;
    let pitch = 0;
    if (s.manual) pitch = 0.24 - s.balance * 0.14;
    else if (air && s.spinRate !== undefined && popT < 0.28 && s.vel.y > 0) pitch = 0.62 * Math.sin((popT / 0.28) * Math.PI);
    pitch *= s.dir;
    this.pitch = damp(this.pitch, pitch, 24, dt);
    let roll = 0, shove = 0;
    if (s.flip) {
      if (s.flip.name === 'Pop Shove-it') shove = flipT * Math.PI;
      else roll = flipT * Math.PI * 2 * (s.flip.name === 'Kickflip' ? 1 : -1);
    }
    const lift = s.grab ? 0.22 : air ? 0.05 * smooth(popT / 0.2) : 0;
    const boardY = 0.072 + lift + Math.abs(Math.sin(this.pitch)) * 0.2;
    this.board.position.set(0, boardY, 0);
    this.board.rotation.set(this.pitch, shove, roll - s.lean * (air ? 0 : 0.16), 'YXZ');
    this.wheelSpin -= (s.vel.dot(f) / 0.027) * dt * (air ? 0.3 : 1);
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;

    // ---- body targets
    const pushing = s.pushing ? s.pushPhase : 0;
    const drive = pushing > 0.12 && pushing < 0.75;
    let hip = 0.84 - 0.05 * Math.min(1, s.speed / 6);
    hip -= s.charge * 0.3;
    if (pushing) hip -= 0.07 * Math.sin(pushing * Math.PI);
    if (air) hip = s.grab ? 0.62 : 0.7;
    if (s.mode === 'grind') hip = 0.68;
    if (s.manual) hip = 0.72;
    hip -= this.impact * 0.3;
    this.hipH = damp(this.hipH, hip, air ? 12 : 16, dt);
    this.hop = damp(this.hop, s.flip ? 0.17 * Math.sin(Math.min(1, s.flip.t) * Math.PI) : 0, 30, dt);
    this.twist = damp(this.twist, (pushing ? 0.95 : 0.28) * s.dir + s.spinRate * (air ? 0.07 : 0), 9, dt);
    this.arms = damp(this.arms, s.mode === 'grind' || s.manual ? 1 : air ? 0.8 : 0.28 + s.charge * 0.25, 9, dt);
    this.tilt = damp(this.tilt, s.mode === 'grind' ? -s.balance * 0.35 : s.lean * Math.min(0.42, 0.08 + s.speed * 0.05), 10, dt);

    const P = this.pose;
    const deckY = boardY + 0.095;
    const crouch = THREE.MathUtils.clamp((0.9 - this.hipH) / 0.45, 0, 1);
    const tuck = this.hop;
    // Feet ride the deck; the back foot leaves it to push. "Back" swaps when rolling fakie.
    const footOnDeck = (z: number) => new V(-0.03, deckY - Math.sin(this.pitch) * z + tuck, z);
    P.footF.copy(footOnDeck(-0.2));
    P.footB.copy(footOnDeck(0.27));
    if (pushing) {
      const push = s.dir === 1 ? P.footB : P.footF;
      const reach = Math.sin(smooth(pushing / 0.2) * Math.PI * 0.5) * (1 - smooth((pushing - 0.75) / 0.25));
      const swing = THREE.MathUtils.lerp(-0.42, 0.58, smooth((pushing - 0.14) / 0.5)) * s.dir;
      const lifted = drive ? Math.max(0, (pushing - 0.6) * 0.8) : 0.1;
      push.lerp(new V(0.24, 0.095 + lifted, swing), reach);
    }

    // Lean turns the whole body about the board's long axis.
    const lean = new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), this.tilt);
    const body = (x: number, y: number, z: number) => new V(x, y, z).applyQuaternion(lean);
    const back = s.manual ? 0.1 * s.dir : 0;
    P.hip.copy(body(-0.09 - crouch * 0.13, this.hipH + 0.1 + lift, 0.03 + back + (pushing ? -0.08 * s.dir : 0)));
    const bow = 0.16 + crouch * 0.6 + (pushing ? 0.18 : 0);
    const spine = new V(Math.sin(bow), Math.cos(bow), (pushing ? -0.28 : -0.04) * s.dir).normalize().applyQuaternion(lean);
    P.chest.copy(P.hip).addScaledVector(spine, 0.44);
    P.neck.copy(P.hip).addScaledVector(spine, 0.55);
    P.head.copy(P.neck).addScaledVector(spine.clone().lerp(new V(0, 1, 0), 0.6).normalize(), 0.17);
    const across = new V(Math.sin(this.twist) * -1, 0, -Math.cos(this.twist)); // toward the front shoulder
    across.addScaledVector(spine, -across.dot(spine)).normalize();
    const face = across.clone().cross(spine).normalize().negate();
    if (face.x < 0) face.negate();
    P.shF.copy(P.chest).addScaledVector(across, 0.19);
    P.shB.copy(P.chest).addScaledVector(across, -0.19);
    P.hipF.copy(P.hip).add(body(0, -0.03, -0.09));
    P.hipB.copy(P.hip).add(body(0, -0.03, 0.09));

    const swingArm = pushing ? Math.sin(pushing * Math.PI * 2) * 0.22 : 0;
    const hand = (side: number) => {
      const sh = side > 0 ? P.shF : P.shB;
      return sh.clone()
        .addScaledVector(across, side * (0.14 + this.arms * 0.32))
        .addScaledVector(face, 0.16 - this.arms * 0.04 + swingArm * side)
        .add(new V(0, -0.43 + this.arms * 0.38, 0));
    };
    P.haF.copy(hand(1));
    P.haB.copy(hand(-1));
    // Indy: back hand between the feet on the toe side. Melon: front hand on the heel side.
    if (s.grab === 'Indy') P.haB.set(0.12, boardY + 0.03, 0.05);
    if (s.grab === 'Melon') P.haF.set(-0.13, boardY + 0.03, -0.02);

    const splay = (z: number) => new V(1, 0.1, z);
    P.kneeF.copy(ik(P.hipF, P.footF, THIGH, SHIN, splay(-0.5)));
    P.kneeB.copy(ik(P.hipB, P.footB, THIGH, SHIN, splay(0.45)));
    P.elF.copy(ik(P.shF, P.haF, UPPER, FORE, new V(-0.6, -1, -0.2)));
    P.elB.copy(ik(P.shB, P.haB, UPPER, FORE, new V(-0.6, -1, 0.2)));
  }

  // ---- ragdoll: points held together by fixed-length bones

  private startRagdoll(s: Skater) {
    this.group.updateMatrixWorld(true);
    const p = {} as Pose, prev = {} as Pose;
    const h = 1 / 120;
    for (const j of joints) {
      p[j] = this.group.localToWorld(this.pose[j].clone());
      const height = (p[j].y - s.pos.y) * 0.9; // the feet stop, the head keeps going
      const v = s.vel.clone().multiplyScalar(0.45 + height * 0.45);
      v.y = Math.min(v.y, 0) * 0.4 + 0.9;
      prev[j] = p[j].clone().addScaledVector(v, -h);
    }
    const bp = this.board.getWorldPosition(new V());
    this.rag = {
      p, prev, rest: bones.map(([a, b]) => p[a].distanceTo(p[b])), board: bp,
      boardVel: s.vel.clone().multiplyScalar(0.5).add(new V(0.8, 1.6, 0.5)), boardSpin: 0,
    };
    this.board.rotation.set(0, s.yaw, 0, 'YXZ');
  }

  private ragTime = 0;
  private stepRagdoll(dt: number) {
    const r = this.rag!;
    const h = 1 / 120;
    this.ragTime = Math.min(this.ragTime + dt, 0.1);
    const downDir = new V(0, -1, 0);
    while (this.ragTime >= h) {
      this.ragTime -= h;
      for (const j of joints) {
        const p = r.p[j], old = p.clone();
        p.add(p.clone().sub(r.prev[j]).multiplyScalar(0.997));
        p.y -= T.gravity * h * h;
        r.prev[j].copy(old);
      }
      for (let k = 0; k < 6; k++) bones.forEach(([a, b], i) => {
        const d = r.p[b].clone().sub(r.p[a]);
        const len = d.length() || 1e-6;
        d.multiplyScalar(((len - r.rest[i]) / len) * 0.5);
        r.p[a].add(d);
        r.p[b].sub(d);
      });
      for (const j of joints) {
        const p = r.p[j], prev = r.prev[j];
        const rad = j === 'head' ? 0.13 : j === 'hip' || j === 'chest' ? 0.12 : 0.06;
        const move = p.clone().sub(prev);
        const len = move.length();
        if (len > 1e-4) {
          const wall = this.physics.ray(prev, move.clone().divideScalar(len), len + rad * 0.5);
          if (wall && wall.normal.y < 0.5) { p.copy(prev); prev.addScaledVector(wall.normal, -0.002); }
        }
        const g = this.physics.ray(p.clone().add(new V(0, 0.6, 0)), downDir, 0.6 + rad);
        if (g) {
          p.y = g.point.y + rad;
          prev.lerp(p, 0.09); // sliding friction
          prev.y = p.y;
        }
      }
      r.boardVel.y -= T.gravity * h;
      r.board.addScaledVector(r.boardVel, h);
      const g = this.physics.ray(r.board.clone().add(new V(0, 0.5, 0)), downDir, 0.572);
      if (g && r.boardVel.y < 0) { r.board.y = g.point.y + 0.072; r.boardVel.y *= -0.25; r.boardVel.x *= 0.99; r.boardVel.z *= 0.99; this.board.rotation.z *= 0.8; this.board.rotation.x *= 0.8; }
      else { this.board.rotation.z += 5 * h; this.board.rotation.y += 3 * h; }
    }
    this.group.position.set(0, 0, 0);
    this.group.quaternion.identity();
    this.board.position.copy(r.board);
    for (const j of joints) this.pose[j].copy(r.p[j]);
  }

  // ---- put the meshes on the joints

  private draw(s: Skater) {
    const P = this.pose;
    const Y = new V(0, 1, 0);
    for (const l of this.limbs) {
      const d = P[l.b].clone().sub(P[l.a]);
      const len = d.length();
      l.mesh.position.copy(P[l.a]).addScaledVector(d, 0.5);
      l.mesh.quaternion.setFromUnitVectors(Y, d.divideScalar(len || 1));
      l.mesh.scale.set(1, len / l.len, 1);
    }
    for (const h of ['haF', 'haB'] as const) this.hands[h].position.copy(P[h]);
    const y = P.neck.clone().sub(P.hip).normalize();
    const z = P.shB.clone().sub(P.shF);
    z.addScaledVector(y, -z.dot(y)).normalize();
    const x = y.clone().cross(z);
    const basis = new THREE.Matrix4().makeBasis(x, y, z);
    this.torso.position.copy(P.hip);
    this.torso.quaternion.setFromRotationMatrix(basis);
    this.pelvis.position.copy(P.hip);
    this.pelvis.quaternion.copy(this.torso.quaternion);
    this.head.position.copy(P.head);
    if (this.rag) this.head.quaternion.copy(this.torso.quaternion);
    else this.head.quaternion.setFromAxisAngle(Y, s.dir * 0.95); // look where we are going
    const shoeQ = this.rag ? this.torso.quaternion : new THREE.Quaternion();
    for (const f of ['footF', 'footB'] as const) {
      this.shoes[f].position.copy(P[f]);
      this.shoes[f].quaternion.copy(shoeQ);
    }
    if (!this.rag && s.pushing) this.shoes[s.dir === 1 ? 'footB' : 'footF'].quaternion.setFromAxisAngle(Y, s.dir * 1.2);
  }
}

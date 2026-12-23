// Bakes Rocketbox avatars (MIT) and motion clips. See ASSETS.md and get.py.
// node tools/life/bake.mjs DOWNLOADS people.bin uv.json, then gzip people.bin into src/life/assets/. Needs the meshoptimizer package.
import fs from 'fs';
const NM = new URL('../../node_modules/', import.meta.url).href;
globalThis.self = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) };
console.warn = () => {};
const T = await import(NM + 'three/build/three.module.js');
const { FBXLoader } = await import(NM + 'three/examples/jsm/loaders/FBXLoader.js');
const { MeshoptSimplifier: S } = await import(process.env.MESHOPT || 'meshoptimizer');
await S.ready;
const DIR = process.argv[2], OUT = process.argv[3], UVOUT = process.argv[4];
const BODIES = ['Female_Adult_17', 'Female_Adult_08', 'Female_Adult_12', 'Male_Adult_04', 'Male_Adult_06', 'Male_Adult_12', 'Male_Adult_16'];
const BONES = [['Pelvis', -1], ['Spine', 0], ['Spine1', 1], ['Spine2', 2], ['Neck', 3], ['Head', 4], ['L_Clavicle', 3], ['L_UpperArm', 6], ['L_Forearm', 7], ['L_Hand', 8], ['R_Clavicle', 3], ['R_UpperArm', 10], ['R_Forearm', 11], ['R_Hand', 12], ['L_Thigh', 0], ['L_Calf', 14], ['L_Foot', 15], ['L_Toe0', 16], ['R_Thigh', 0], ['R_Calf', 18], ['R_Foot', 19], ['R_Toe0', 20]];
const ID = Object.fromEntries(BONES.map(([n], i) => [n, i]));
const short = (n) => n.replace(/^Bip01_?/, '');
const load = (f) => { const b = fs.readFileSync(f); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const owner = (bone) => { let o = bone; while (o) { const s = short(o.name); if (s in ID) return ID[s]; o = o.parent; } return 0; };

// ---- clips. name, file, first second, last second (null = all), loop, frames per second
const CLIPS = [
  ['walkM', 'm_walk_neutral_01', 1], ['walkF', 'f_walk_neutral_01', 1], ['walkCool', 'm_walk_cool_01', 1], ['walkFast', 'f_walk_fast_01', 1],
  ['idleM', 'm_idle_neutral_01', 1], ['idleF', 'f_idle_neutral_02', 1], ['look', 'm_idle_look_around_01', 1],
  ['talk', 'm_gestic_talk_neutral_01', 1], ['listen', 'f_gestic_listen_accept_01', 1], ['phone', 'm_cell_phone_textmessage', 1],
  ['sitM', 'm_sit_chair_idle_neutral_01', 1], ['sitF', 'f_sit_chair_idle_look_around', 1],
  ['stagger', 'm_walk_drunk', 1], ['dust', 'm_idle_dust_01', 0], ['shrug', 'm_gestic_shrug_01', 0],
];
let relaxed = null, restQ = null;
function clipFrames(file) {
  const g = load(`${DIR}/an/${file}.max.fbx`), a = g.animations[0], mixer = new T.AnimationMixer(g);
  mixer.clipAction(a).play();
  const bones = {}; g.traverse((o) => { if (o.name.startsWith('Bip01')) bones[short(o.name)] = o; });
  const n = Math.round(a.duration * 30), out = [];
  for (let i = 0; i <= n; i++) { mixer.setTime(Math.min(i / 30, a.duration - 1e-4)); g.updateMatrixWorld(true); out.push(Object.fromEntries(Object.entries(bones).map(([k, o]) => [k, { q: o.getWorldQuaternion(new T.Quaternion()), p: o.getWorldPosition(new T.Vector3()).multiplyScalar(0.01) }]))); }
  return out;
}
const avatars = BODIES.map((b) => {
  const g = load(`${DIR}/av/${b}.fbx`); g.updateMatrixWorld(true);
  let mesh; g.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
  return { b, mesh, sk: mesh.skeleton };
});
// bind pose of every bone, from the inverse bind matrices
const bind = (av) => Object.fromEntries(av.sk.bones.map((o, i) => { const m = av.sk.boneInverses[i].clone().invert(), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(); m.decompose(p, q, s); return [short(o.name), { p: p.multiplyScalar(0.01), q }]; }));
const binds = avatars.map(bind);
restQ = Object.fromEntries(Object.entries(binds[4]).map(([k, v]) => [k, v.q]));
const delta = (fr, k) => fr[k].q.clone().multiply(restQ[k].clone().invert());
const idle = clipFrames('m_idle_neutral_01')[0];
relaxed = {}; for (const k in restQ) if (/Hand|Finger/.test(k) && idle[k]) relaxed[k] = delta(idle, k);

const frames = [], clipInfo = [];
for (const [name, file, loop] of CLIPS) {
  let fr = clipFrames(file);
  const step = /walk|stagger/.test(name) ? 1 : 2; // slow gestures need half the frames
  if (step > 1) fr = fr.filter((_, i) => i % step === 0);
  const max = 120; if (fr.length > max) fr = fr.slice(0, max);
  const first = frames.length, origin = fr[0].Pelvis.p.clone(), end = fr[fr.length - 1].Pelvis.p;
  const drift = /walk|stagger/.test(name) ? end.clone().sub(origin) : new T.Vector3();
  // ground speed from the planted foot
  let speed = 0, cnt = 0; const sp = []; for (let i = 1; i < fr.length; i++) for (const s of ['L', 'R']) { const a = fr[i - 1][`${s}_Toe0`].p, b = fr[i][`${s}_Toe0`].p; if (a.y < 0.045 && b.y < 0.045) { sp.push((a.z - b.z) * 30 / step); } }
  sp.sort((a, b) => a - b); if (sp.length) { speed = sp[sp.length >> 1]; cnt = 1; }
  const travel = (end.z - origin.z) / ((fr.length - 1) / (30 / step));
  fr.forEach((f, i) => {
    const t = i / (fr.length - 1), p = f.Pelvis.p.clone(); p.x -= drift.x * t; p.z -= drift.z * t; if (/walk|stagger/.test(name)) { p.x -= origin.x; p.z -= origin.z; }
    frames.push({ p, q: BONES.map(([k]) => delta(f, k)) });
  });
  // close the loop: ease the last frames back to the first
  if (loop && !/walk/.test(name)) { const K = 8, N = frames.length; for (let k = 0; k < K; k++) { const w = (k + 1) / K, A = frames[first], B = frames[N - K + k]; B.p.lerp(A.p, w); B.q.forEach((q, j) => q.slerp(A.q[j], w)); } }
  clipInfo.push({ name, first, count: frames.length - first, fps: 30 / step, speed: +(travel + (cnt ? speed / cnt : 0)).toFixed(3), loop: !!loop });
}
console.log(clipInfo.map((c) => `${c.name} ${c.count}f ${c.speed}m/s`).join(', '), frames.length);

// ---- bodies
const chunks = []; let at = 0; const put = (ta) => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength); const o = at; chunks.push(b); at += b.length; const pad = (4 - (at & 3)) & 3; if (pad) { chunks.push(Buffer.alloc(pad)); at += pad; } return o; };
const bodies = [], uvdump = [];
avatars.forEach((av, bi) => {
  const { mesh, sk } = av, g = mesh.geometry, B = binds[bi], P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const rest = BONES.map(([k]) => B[k].p);
  // fingers curled as in the idle clip, then welded to the hand
  const fing = sk.bones.map((o) => {
    const k = short(o.name); if (!/_Finger/.test(k)) return null;
    const side = k[0], chain = []; let b = o; while (short(b.name) !== `${side}_Hand`) { chain.unshift(short(b.name)); b = b.parent; }
    const hi = relaxed[`${side}_Hand`].clone().invert(); let m = new T.Matrix4(), pq = new T.Quaternion();
    for (const c of chain) { if (!relaxed[c]) continue; const q = hi.clone().multiply(relaxed[c]), loc = pq.clone().invert().multiply(q), r = B[c].p; m.multiply(new T.Matrix4().makeTranslation(r.x, r.y, r.z)).multiply(new T.Matrix4().makeRotationFromQuaternion(loc)).multiply(new T.Matrix4().makeTranslation(-r.x, -r.y, -r.z)); pq = q; }
    return m;
  });
  const own = sk.bones.map(owner);
  const part = new Uint8Array(P.count); for (const gr of g.groups) for (let i = gr.start; i < gr.start + gr.count; i++) part[i] = /head/.test(mesh.material[gr.materialIndex].name) ? 1 : /opacity/.test(mesh.material[gr.materialIndex].name) ? 2 : 0;
  const key = new Map(), idx = [], v = [];
  const toM = mesh.bindMatrix;
  for (let i = 0; i < P.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(P, i).applyMatrix4(toM).multiplyScalar(0.01), n = new T.Vector3().fromBufferAttribute(N, i).transformDirection(toM);
    const w = new Map(); const fp = new T.Vector3(), fn = new T.Vector3(); let tot = 0;
    for (let k = 0; k < 4; k++) { const ww = SW.getComponent(i, k); if (!ww) continue; const b = SI.getComponent(i, k); tot += ww; w.set(own[b], (w.get(own[b]) || 0) + ww); const m = fing[b]; fp.addScaledVector(m ? p.clone().applyMatrix4(m) : p, ww); fn.addScaledVector(m ? n.clone().transformDirection(m) : n, ww); }
    fp.divideScalar(tot); fn.normalize();
    let u = U.getX(i), t = U.getY(i); u -= Math.floor(u - 1e-6); t -= Math.floor(t - 1e-6);
    const uv = part[i] === 0 ? [u, 1 / 3 + t * 2 / 3] : part[i] === 1 ? [u * 0.5, t / 3] : [0.5 + u * 0.4, t / 3];
    const k = [...fp.toArray().map((x) => x.toFixed(4)), ...fn.toArray().map((x) => x.toFixed(1)), ...uv.map((x) => x.toFixed(4))].join();
    let id = key.get(k); if (id === undefined) { id = v.length; key.set(k, id); v.push({ p: fp, n: fn, uv, w: [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), part: part[i] }); }
    idx.push(id);
  }
  const lo = new T.Vector3(9, 9, 9), hi = new T.Vector3(-9, -9, -9); v.forEach((q) => { lo.min(q.p); hi.max(q.p); });
  uvdump.push({ name: av.b, tris: idx, uv: v.map((q) => q.uv), y: v.map((q) => q.p.y), x: v.map((q) => q.p.x), bone: v.map((q) => q.w[0][0]), part: v.map((q) => q.part) });
  // backpack: a soft box on the upper back with two straps over the shoulders
  let backZ = 0, frontZ = 0, shY = rest[ID.L_UpperArm].y; for (const q of v) if (q.part === 0 && Math.abs(q.p.x) < 0.12 && q.p.y > shY - 0.3 && q.p.y < shY - 0.05) { backZ = Math.min(backZ, q.p.z); frontZ = Math.max(frontZ, q.p.z); }
  const pack = (lod) => {
    const seg = [8, 3, 1][lod], pv = [], pi = [];
    const ell = (cx, cy, cz, rx, ry, rz, e) => { const nu = seg * 2 + 2, nv = seg + 2, base = pv.length; for (let a = 0; a <= nv; a++) for (let b = 0; b < nu; b++) { const th = (a / nv - 0.5) * Math.PI, ph = b / nu * Math.PI * 2, s = (x) => Math.sign(x) * Math.abs(x) ** e; const d = new T.Vector3(s(Math.cos(th)) * s(Math.cos(ph)), s(Math.sin(th)), s(Math.cos(th)) * s(Math.sin(ph))); pv.push({ p: new T.Vector3(cx + d.x * rx, cy + d.y * ry, cz + d.z * rz), n: new T.Vector3(d.x / rx, d.y / ry, d.z / rz).normalize() }); }
      for (let a = 0; a < nv; a++) for (let b = 0; b < nu; b++) { const i = base + a * nu + b, j = base + a * nu + (b + 1) % nu; pi.push(i, i + nu, j, j, i + nu, j + nu); } };
    ell(0, shY - 0.2, backZ - 0.085, 0.15, 0.235, 0.1, 0.5);
    if (lod < 2) { ell(0, shY - 0.28, backZ - 0.18, 0.115, 0.12, 0.045, 0.5);
      for (const s of [-1, 1]) { // strap: ribbon from the bag, over the shoulder, down the chest
        const torso = v.filter((q) => q.part === 0 && q.w[0][0] < 14 && q.w[0][0] !== ID.L_Forearm && q.w[0][0] !== ID.R_Forearm && q.w[0][0] !== ID.L_Hand && q.w[0][0] !== ID.R_Hand);
        const front = (x, y) => Math.max(...torso.filter((q) => Math.abs(q.p.x - x * s) < 0.045 && Math.abs(q.p.y - shY - y) < 0.05).map((q) => q.p.z)), above = (x, z) => Math.max(...torso.filter((q) => Math.abs(q.p.x - x * s) < 0.035 && Math.abs(q.p.z - z) < 0.035).map((q) => q.p.y)) - shY;
        const f = (x, y) => [x, y, front(x, y) + 0.002];
        const pts = [[0.085, -0.03, backZ - 0.03], [0.095, above(0.095, backZ * 0.45) + 0.002, backZ * 0.45], [0.1, above(0.1, 0) + 0.002, 0], f(0.105, -0.01), f(0.115, -0.1), f(0.13, -0.19), [0.16, -0.27, front(0.15, -0.26) * 0.55], [0.15, -0.33, backZ * 0.4]];
        const c = new T.CatmullRomCurve3(pts.map(([x, y, z]) => new T.Vector3(x * s, shY + y, z))), n = lod ? 8 : 18, base = pv.length, mid = new T.Vector3(0.05 * s, shY - 0.12, 0);
        for (let i = 0; i <= n; i++) { const q = c.getPoint(i / n), t = c.getTangent(i / n), side = new T.Vector3(1, 0, 0).addScaledVector(t, -t.x).normalize(), o = t.clone().cross(side).normalize(); if (o.dot(q.clone().sub(mid)) < 0) o.negate(); for (const [a, l] of [[-0.023, -0.004], [-0.019, 0.011], [0.019, 0.011], [0.023, -0.004]]) pv.push({ p: q.clone().addScaledVector(side, a).addScaledVector(o, l), n: o.clone().addScaledVector(side, a * 14).normalize() }); }
        const flip = c.getTangent(0.4).cross(new T.Vector3(1, 0, 0)).dot(new T.Vector3(0, 0, 0).add(c.getPoint(0.4)).sub(mid)) < 0;
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const a = base + i * 4 + k; flip ? pi.push(a, a + 4, a + 1, a + 1, a + 4, a + 5) : pi.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
      } }
    // straps follow the chest, not the arms
    return { v: pv.map((q) => ({ ...q, uv: [0.965, 0.03], w: [[ID.Spine2, 0.75], [ID.Spine1, 0.25]], part: 3 })), i: pi };
  };
  const pos = new Float32Array(v.flatMap((q) => q.p.toArray())), attr = new Float32Array(v.flatMap((q) => [...q.n.toArray(), ...q.uv]));
  const all = new Uint32Array(idx);
  const lods = [5200, 1300, 300].map((want, l) => {
    let r = all;
    if (all.length / 3 > want) {
      // the face may not lose more than the rest when near
      [r] = S.simplifyWithAttributes(all, pos, 3, attr, 5, l ? [0.25, 0.25, 0.25, 0.4, 0.4] : [0.5, 0.5, 0.5, 1, 1], null, want * 3, l ? 0.3 : 0.02, l ? ['Permissive'] : []);
      if (r.length / 3 > want * 1.4) [r] = S.simplifySloppy(all, pos, 3, null, want * 3, 0.5);
    }
    const map = new Map(), out = [], ix = []; for (const i of r) { let j = map.get(i); if (j === undefined) { j = out.length; map.set(i, j); out.push(v[i]); } ix.push(j); }
    const bag = pack(l), base = out.length, bodyIx = ix.length; out.push(...bag.v); for (const i of bag.i) ix.push(base + i);
    const L = out.length, q = new Uint16Array(L * 4), nn = new Int8Array(L * 4), uv = new Uint16Array(L * 2), si = new Uint8Array(L * 4), sw = new Uint8Array(L * 4);
    out.forEach((o, i) => {
      [o.p.x, o.p.y, o.p.z].forEach((c, k) => { q[i * 4 + k] = Math.round(Math.min(1, Math.max(0, (c + 1.2) / 3.2)) * 65535); }); [o.n.x, o.n.y, o.n.z].forEach((c, k) => { nn[i * 4 + k] = Math.round(c * 127); });
      uv[i * 2] = Math.round(o.uv[0] * 65535); uv[i * 2 + 1] = Math.round(o.uv[1] * 65535);
      const tot = o.w.reduce((s, x) => s + x[1], 0); let left = 255; o.w.forEach(([b, w], k) => { si[i * 4 + k] = b; const x = k === o.w.length - 1 ? left : Math.round(w / tot * 255); sw[i * 4 + k] = x; left -= x; });
    });
    return { v: L, i: ix.length, bodyTris: bodyIx / 3, q: put(q), n: put(nn), uv: put(uv), si: put(si), sw: put(sw), ix: put(new Uint16Array(ix)) };
  });
  console.log(av.b, 'height', hi.y.toFixed(2), 'verts', v.length, lods.map((l) => l.i / 3), 'back', backZ.toFixed(2));
  bodies.push({ name: av.b, height: +hi.y.toFixed(3), rest: rest.map((r) => r.toArray().map((x) => +x.toFixed(4))), lods });
});
const pq = new Int16Array(frames.length * (BONES.length * 4 + 4));
frames.forEach((f, i) => { let o = i * (BONES.length * 4 + 4); for (const x of [f.p.x, f.p.y, f.p.z, 0]) pq[o++] = Math.round(x * 8192); for (const q of f.q) for (const x of [q.x, q.y, q.z, q.w]) pq[o++] = Math.round(x * 32767); });
const clips = put(pq);
const standY = idle.Pelvis.p.y;
const head = Buffer.from(JSON.stringify({ bones: BONES, clips: clipInfo, frames: frames.length, clipsAt: clips, standY, bodies }));
const pad = Buffer.alloc((4 - (head.length & 3)) & 3, 32), len = Buffer.alloc(4); len.writeUInt32LE(head.length + pad.length);
fs.writeFileSync(OUT, Buffer.concat([len, head, pad, ...chunks]));
fs.writeFileSync(UVOUT, JSON.stringify(uvdump));
console.log('bytes', at + head.length);

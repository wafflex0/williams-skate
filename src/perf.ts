import * as THREE from 'three';
import { effects, quality, RUNGS, type Effect } from './art/quality';
import type { Pass, Pipeline } from './art/pipeline';
import type { World } from './scene';

const N = 900; // about 15 seconds

/** Frame times, hitches and what happened in them, and a 30 second benchmark. */
export class Perf {
  private times = new Float32Array(N);
  private n = 0;
  private total = 0;
  private over25 = 0;
  private over50 = 0;
  private log: string[] = [];
  private notes: string[] = [];
  private had = { programs: 0, textures: 0, geometries: 0 };
  private gpu: string;
  result = '';
  running = false;

  constructor(private view: Pipeline, private renderer: THREE.WebGLRenderer, private world: World) {
    const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'unknown GPU';
    this.settle();
  }

  /** Say what is happening in this frame, in case it turns out slow. */
  note(what: string) { if (what && this.notes.length < 6) this.notes.push(what); }
  /** Start counting afresh, e.g. after loading or a menu change. */
  settle() {
    this.n = this.total = this.over25 = this.over50 = 0;
    this.log = []; this.notes = [];
    this.look();
  }
  private look() {
    const i = this.renderer.info, h = this.had, found: string[] = [];
    if ((i.programs?.length ?? 0) > h.programs) found.push('shader compile');
    if (i.memory.textures > h.textures) found.push('texture upload');
    if (i.memory.geometries > h.geometries) found.push('mesh upload');
    h.programs = i.programs?.length ?? 0; h.textures = i.memory.textures; h.geometries = i.memory.geometries;
    return found;
  }

  /** Once per drawn frame. `ms` spans the previous frame, `work` is our own script time in it. */
  frame(ms: number, work: number) {
    for (const f of this.look()) this.note(f);
    this.times[this.n++ % N] = ms;
    this.total++;
    if (ms > 25) {
      this.over25++;
      if (ms > 50) this.over50++;
      this.log.push(`${ms.toFixed(0)} ms (script ${work.toFixed(0)}): ${this.notes.join(', ') || 'nothing of ours; browser or graphics card'}`);
      if (this.log.length > 12) this.log.shift();
    }
    this.notes.length = 0;
  }

  private stats() {
    const a = this.times.slice(0, Math.min(this.n, N)).sort();
    let sum = 0;
    for (const t of a) sum += t;
    const mean = sum / Math.max(1, a.length);
    let worst = 0;
    const k = Math.max(1, Math.round(a.length / 100));
    for (let i = 0; i < k; i++) worst += (a[a.length - 1 - i] ?? 0) / k;
    return { mean, worst };
  }

  /** The lines of the on-screen readout. */
  text() {
    const { mean, worst } = this.stats(), p = this.view.pixels, s = this.view.stats;
    return `${mean.toFixed(1)} ms average (${(1000 / Math.max(0.1, mean)).toFixed(0)} fps), worst 1%: ${worst.toFixed(1)} ms\n`
      + `${quality.name}${quality.name === 'auto' ? ` rung ${quality.rung} of ${RUNGS - 1}` : ''}, ${p.width} x ${p.height}, ${s.calls} draw calls, ${(s.triangles / 1000).toFixed(0)}k triangles\n`
      + `hitches in ${this.total} frames: ${this.over25} over 25 ms, ${this.over50} over 50 ms`
      + (this.log.length ? `\nlast: ${this.log[this.log.length - 1]}` : '');
  }

  /** Everything worth sending back, as plain text. */
  report() {
    const off = (Object.keys(effects) as Effect[]).filter((e) => !quality.isOn(e));
    return [`Williams Skate, ${new Date().toISOString().slice(0, 16)}`, navigator.userAgent, this.gpu,
      `window ${innerWidth} x ${innerHeight} at ${devicePixelRatio}x, buffers ${this.view.describe().megabytes} MB`, this.text(),
      ...(off.length ? [`switched off: ${off.join(', ')}`] : []), ...(this.log.length ? ['hitches:', ...this.log.map((l) => `  ${l}`)] : []), ...(this.result ? ['', this.result] : [])].join('\n');
  }
  async copy() {
    try { await navigator.clipboard.writeText(this.report()); return true; } catch { return false; }
  }

  /**
   * About 12 seconds along World.tour at normal pace, then each part of the picture is left out
   * in turn with the graphics card forced to finish, which gives its true cost in any browser.
   */
  async benchmark(camera: THREE.PerspectiveCamera, say: (s: string) => void, rideSeconds = 12) {
    if (this.running) return;
    this.running = true;
    const { view, world } = this, path = new THREE.CatmullRomCurve3(world.tour.map((p) => new THREE.Vector3(...p)));
    const at = new THREE.Vector3(), to = new THREE.Vector3();
    const pose = (t: number, clock: number) => {
      path.getPointAt(Math.min(0.94, t * 0.94), at); path.getPointAt(Math.min(1, t * 0.94 + 0.05), to);
      camera.position.copy(at); camera.fov = 62; camera.updateProjectionMatrix(); camera.lookAt(to);
      world.frame(at, camera, clock);
    };
    const tick = () => new Promise<number>((r) => requestAnimationFrame(r));
    const LONG = rideSeconds * 1000, start = performance.now();
    this.settle(); view.cut();
    for (let last = await tick(), now = last; now - start < LONG; ) {
      now = await tick();
      if (now - last < 10.5) continue;
      const t0 = performance.now();
      pose((now - start) / LONG, now / 1000);
      view.render(world.scene, camera, (now - last) / 1000);
      this.frame(now - last, performance.now() - t0);
      this.note(view.tune((now - last) / 1000));
      last = now;
      say(`Benchmark: riding the route, ${Math.max(0, Math.ceil((LONG - now + start) / 1000))}`);
    }
    const ride = this.text();
    const sun = world.sky.sun.shadow;
    const parts: [string, (off: boolean) => void][] = [
      ...([['occlusion and contact shadows', 'occlusion'], ['haze and light shafts', 'haze'], ['screen reflections', 'reflections'], ['temporal anti-aliasing', 'taa'], ['motion blur', 'motionBlur'], ['bloom', 'bloom']] as [string, Pass][])
        .map(([label, p]): [string, (off: boolean) => void] => [label, (off) => { if (off) view.skip.add(p); else view.skip.delete(p); }]),
      ['sun shadow map', (off) => { sun.autoUpdate = !off; }],
      ...world.layers.map(([label, o]): [string, (off: boolean) => void] => [label, (off) => { o.visible = !off; }]),
    ];
    const spots = [0.15, 0.5, 0.85], sums = new Float64Array(parts.length + 1);
    let clock = 0, count = 4; // frames per timing; fewer on a slow machine
    const time = (t: number) => {
      let best = 0;
      for (let i = 0; i < count + 1; i++) {
        pose(t, (clock += 1 / 60));
        if (i === 1) { view.finish(); best = performance.now(); }
        view.render(world.scene, camera, 1 / 60);
      }
      view.finish();
      return (performance.now() - best) / count;
    };
    time(spots[0]);
    count = Math.max(1, Math.min(8, Math.round(150 / Math.max(1, time(spots[0])))));
    for (const [k, t] of spots.entries()) {
      sums[0] += time(t) / 2;
      for (const [i, [label, set]] of parts.entries()) {
        say(`Benchmark: timing ${label} (${k + 1} of ${spots.length})`);
        await tick();
        set(true); sums[i + 1] += time(t); set(false);
      }
      sums[0] += time(t) / 2;
    }
    const all = sums[0] / spots.length;
    this.result = ['Benchmark', ride, `whole frame, forced to finish: ${all.toFixed(2)} ms`, 'cost of each part (time saved without it):',
      ...parts.map(([label], i) => `  ${label}: ${(all - sums[i + 1] / spots.length).toFixed(2)} ms`)].join('\n');
    this.running = false;
    this.settle(); view.cut();
  }
}

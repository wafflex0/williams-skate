// Pictures of students and cars in the built game, and what they cost to draw. Run `npm run build` first.
// node scripts/life.cjs OUTDIR shot ...   shot: students | cars | fleet | fleetBack | wheel | face | bump | bumped | count | name:x,z,height,yaw,pitch
const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, mkdirSync, existsSync } = require('fs');
const { join, extname } = require('path');
const root = join(__dirname, '..', 'dist'), [out, ...shots] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]), f = join(root, p === '/' ? 'index.html' : p);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
});
(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [width, height] = (process.env.SIZE || '800x450').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 1500)));
  page.on('console', (m) => { if (/error|warn/.test(m.type()) && !/GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)); });
  const t0 = Date.now();
  await page.goto(`http://localhost:${server.address().port}/?quality=${process.env.QUALITY || 'high'}`);
  await page.waitForFunction(() => window.game || /could not start/.test(document.getElementById('message').textContent), null, { timeout: 600000 });
  console.log('loaded in', Date.now() - t0, 'ms');
  await page.evaluate(() => { window.game.pause(true); document.getElementById('help')?.classList.add('hidden'); });
  for (const v of shots) {
    const t1 = Date.now();
    const info = await page.evaluate(([v, settle]) => {
      const g = window.game, { life } = g, k = g.skater, [name, nums] = v.split(':'), gy = (x, z) => g.level.ground.heightAt(x, z);
      const people = life.students.people, live = () => people.filter((p) => p.alive);
      const run = (s, until) => { for (let i = 0; i < s * 30; i++) { life.update(1 / 30, k); if (until?.()) return true; } return false; };
      // from a point at `d` metres and angle `a` around x, z, looking back at it
      const look = (x, y, z, a, d, up, fov) => g.shoot([x + Math.sin(a) * d, y + up, z + Math.cos(a) * d], [x, y + 1, z], fov, settle);
      const at = (x, z) => g.place(x, gy(x, z), z, 0, 0);
      if (nums) {
        const [x, z, h, yaw, pitch] = nums.split(',').map(Number), c = Math.cos(pitch);
        at(x, z); run(4);
        g.shoot([x, gy(x, z) + h, z], [x - Math.sin(yaw) * c, gy(x, z) + h + Math.sin(pitch), z - Math.cos(yaw) * c], 58, settle);
      } else if (name === 'students') { // where most people come toward the camera
        at(-70, -150); run(6);
        let best = 0, pick;
        for (const p of live()) for (let a = 0; a < 6.28; a += 0.2) {
          let n = 0;
          for (const q of live()) { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), f = -(dx * Math.sin(a) + dz * Math.cos(a)); if (d < 30 && (d < 0.1 || f > d * 0.86)) n += (Math.cos(q.yaw - a) > 0.2 ? 2 : 0.7) / (1 + d / 9); }
          if (n > best) { best = n; pick = [p, a]; }
        }
        const [p, a] = pick;
        look(p.x, p.y, p.z, a, 3.4, 1.65, 55);
      } else if (name === 'cars') { // a car waiting for somebody on a crosswalk
        at(-215, -20);
        let car;
        run(300, () => (car = life.traffic.cars.find((c) => c.alive && c.yielding && c.v < 0.2 && c.wait > 0.5 && live().some((p) => p.onRoad && Math.hypot(p.x - c.x, p.z - c.z) < 7.5 && Math.cos(Math.atan2(p.x - c.x, p.z - c.z) - c.yaw) > 0.8))));
        car ??= life.traffic.cars.find((c) => c.alive);
        look(car.x + Math.sin(car.yaw) * 1.5, car.y, car.z + Math.cos(car.yaw) * 1.5, car.yaw - 0.75, 8.5, 2.1, 52);
      } else if (/^(fleet|fleetBack|wheel)$/.test(name)) { // every shape side by side on Main Street, front and back
        const L = life.traffic.roads.lanes.find((l) => !l.turn && l.limit > 11 && l.line.length > 60), xz = L.line.xz, x = xz[20], z = xz[21];
        at(x + 30, z + 30); run(0.2);
        life.traffic.cars.forEach((c, i) => { c.alive = i < 4; if (i > 3) return; const px = x + (i - 1.5) * 3.1; Object.assign(c, { shape: i, paint: [0x7c1b1f, 0xc9ccd0, 0x1f3a63, 0x3a3e44][i], x: px, z, px, pz: z, y: gy(px, z), py: gy(px, z), yaw: name === 'fleetBack' ? Math.PI + 0.55 : 0.55, pyaw: name === 'fleetBack' ? Math.PI + 0.55 : 0.55, v: 0, hold: 1e9, steer: 0.2, brake: 1, pitch: 0, roll: 0 }); });
        const keep = life.traffic.update, stay = life.students.update; life.traffic.update = life.students.update = () => {};
        const c = life.traffic.cars[0];
        if (name === 'wheel') g.shoot([c.x + 6.2 + 2.5, c.y + 0.9, c.z + 3.6], [c.x + 7.2, c.y + 0.5, c.z + 0.6], 45, settle); else g.shoot([x + 0.5, gy(x, z) + 2, z + 9.5], [x, gy(x, z) + 0.6, z], 50, settle);
        life.traffic.update = keep; life.students.update = stay; life.traffic.cars.forEach((q) => { q.hold = 0; q.alive = false; });
      } else if (name === 'face') { // somebody walking, close, seen from the front
        at(-70, -150); run(3);
        const p = live().filter((q) => q.doing === 'walk' && q.v > 1).sort((a, b) => a.body - b.body)[0];
        for (let i = 0; i < settle * 3; i++) { const a = p.yaw + 0.5; g.shoot([p.x + Math.sin(a) * 1.7, p.y + 1.6, p.z + Math.cos(a) * 1.7], [p.x, p.y + 1.45, p.z], 45, 1); g.view.fresh = false; }
      } else if (name === 'bump') {
        at(-70, -150); run(2);
        const p = live().find((q) => q.doing === 'walk' && !q.leader && !live().some((o) => o.leader === q) && Math.hypot(q.x - k.pos.x, q.z - k.pos.z) < 90);
        const a = p.yaw + 0.5, x = p.x + Math.sin(a) * 0.9, z = p.z + Math.cos(a) * 0.9;
        g.place(x, gy(x, z), z, 6.5, a); // too close to dodge
        g.advance(0.5);
        look((p.x + k.pos.x) / 2, p.y, (p.z + k.pos.z) / 2, a + 1.5, 4.5, 1.7, 50);
      } else if (name === 'bumped') {
        const p = people.find((q) => q.doing === 'stumble');
        g.advance(0.4);
        look(p.x, p.y, p.z, p.yaw + 0.4, 3.4, 1.6, 50);
      } else if (name === 'count') {
        // the dearest of four directions at each starting place: life only, shadow pass included
        const own = g.scene.children.filter((o) => ['students', 'cars'].includes(o.name)), rows = [], times = [];
        for (const s of g.level.spots ?? []) {
          g.place(s.pos.x, s.pos.y, s.pos.z, 0, s.yaw); run(2);
          let top = [0, 0];
          for (let q = 0; q < 4; q++) {
            const c = g.camera; c.rotation.set(-0.08, q * 1.57, 0, 'YXZ'); c.updateMatrixWorld(); life.update(0, k);
            g.view.render(g.scene, c, 0); const all = { ...g.view.stats };
            for (const o of own) o.visible = false;
            g.view.render(g.scene, c, 0); const rest = { ...g.view.stats };
            for (const o of own) o.visible = true;
            top = [Math.max(top[0], all.calls - rest.calls), Math.max(top[1], all.triangles - rest.triangles)];
          }
          for (let i = 0; i < 300; i++) { const t = performance.now(); life.update(1 / 60, k); times.push(performance.now() - t); }
          rows.push([s.name, live().filter((p) => Math.hypot(p.x - k.pos.x, p.z - k.pos.z) < 140).length, life.traffic.cars.filter((c) => c.alive && Math.hypot(c.x - k.pos.x, c.z - k.pos.z) < 250).length, ...top]);
        }
        times.sort((a, b) => a - b);
        return { 'place, students in 140 m, cars in 250 m, calls, triangles': rows, 'script ms: median, mean, 99%': [0.5, -1, 0.99].map((q) => +(q < 0 ? times.reduce((a, b) => a + b) / times.length : times[Math.floor(times.length * q)]).toFixed(2)), parked: life.traffic.parked.length };
      }
      return { drawn: [life.drawn.students, life.drawn.cars], skater: k.mode, message: g.scoring.message, total: g.scoring.total };
    }, [v, +(process.env.SETTLE || 8)]);
    await page.evaluate(() => { const gl = window.game.renderer.getContext(), b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); });
    if (v !== 'count') await page.screenshot({ path: join(out, `${v.split(':')[0]}.png`), timeout: 200000 });
    console.log(v, JSON.stringify(info), `${Date.now() - t1} ms`);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });

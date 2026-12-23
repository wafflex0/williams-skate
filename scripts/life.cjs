// Pictures of students and cars in the built game. Run `npm run build` first.
// node scripts/life.cjs OUTDIR shot ...   shot: name:x,z,height,yaw,pitch,seconds[,fov]  or name:near:student|car|stumble
const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, mkdirSync, existsSync } = require('fs');
const { join, extname } = require('path');
const root = join(__dirname, '..', 'dist'), [out, ...shots] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]), f = join(root, p === '/' ? 'index.html' : p);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
});
(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: Number(process.env.W || 960), height: Number(process.env.H || 540) } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text().slice(0, 600)); });
  const t0 = Date.now();
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.game, null, { timeout: 100000 });
  console.log('loaded in', Date.now() - t0, 'ms');
  await page.evaluate(() => { window.game.pause(true); document.getElementById('help')?.classList.add('hidden'); });
  for (const v of shots) {
    const [name, a, b] = v.split(':');
    const info = await page.evaluate(([a, b]) => {
      const g = window.game, { life, renderer, scene, camera } = g, set = (x, y, z, yaw, pitch, fov) => { camera.position.set(x, y, z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
      const draw = () => { life.update(1e-6, g.skater); renderer.info.reset(); renderer.info.autoReset = false; renderer.render(scene, camera); renderer.info.autoReset = true; };
      if (a !== 'near') {
        const [x, z, h, yaw, pitch, sec, fov] = a.split(',').map(Number), y = g.level.ground.heightAt(x, z);
        g.place(x, y, z, 0, yaw); g.advance(sec || 0.05);
        set(x, y + h, z, yaw, pitch, fov || 55);
      } else {
        const list = b === 'car' ? life.traffic.cars.filter((c) => c.alive) : life.students.people.filter((p) => p.alive && p.doing === (b === 'stumble' ? 'stumble' : b === 'sit' ? 'sit' : 'walk'));
        const p = list[0]; if (!p) return 'none';
        const d = b === 'car' ? 7 : 2.6, w = p.yaw + 0.6;
        set(p.x + Math.sin(w) * d, p.y + (b === 'car' ? 1.9 : 1.5), p.z + Math.cos(w) * d, w, b === 'car' ? -0.16 : -0.14, 50);
      }
      draw();
      const all = { ...renderer.info.render }, dark = [];
      // life by itself: everything else hidden, shadows included
      for (const o of scene.children) if (!['students', 'cars', 'benches'].includes(o.name) && !o.isLight && o.visible) { o.visible = false; dark.push(o); }
      draw();
      const own = { ...renderer.info.render };
      for (const o of dark) o.visible = true;
      draw();
      return { all: [all.calls, all.triangles], life: [own.calls, own.triangles], drawn: [life.drawn.students, life.drawn.cars], alive: [life.students.people.filter((p) => p.alive).length, life.traffic.cars.filter((p) => p.alive).length], pos: g.skater.pos.toArray().map(Math.round), mode: g.skater.mode };
    }, [a, b]);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(name, JSON.stringify(info));
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });

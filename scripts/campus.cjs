// Takes screenshots of the built campus. Run `npm run build` first.
// node scripts/campus.cjs OUTDIR name:kind:x,z,height,yaw,pitch ...   kind: cam (free camera) or skate (behind the skater),
// or name:spot:N for the Nth start place
const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, mkdirSync, existsSync } = require('fs');
const { join, extname } = require('path');

const root = join(__dirname, '..', process.env.DIST || 'dist');
const [out, ...views] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((q, r) => {
  const f = join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
});
(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: Number(process.env.W) || 1280, height: Number(process.env.H) || 720 } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text().slice(0, 300)); });
  const t0 = Date.now();
  await page.goto(`http://localhost:${server.address().port}/${process.env.QUERY || ''}`);
  await page.waitForFunction(() => window.game, null, { timeout: 240000 });
  console.log('loaded in', Date.now() - t0, 'ms');
  await page.evaluate(() => { window.game.pause(true); document.getElementById('help').classList.add('hidden'); });
  for (const v of views) {
    const [name, kind, nums] = v.split(':');
    const info = await page.evaluate(([kind, n]) => {
      const g = window.game, spot = kind === 'spot' ? g.level.spots[n[0]] : null;
      const [x, z, h, yaw, pitch] = spot ? [spot.pos.x, spot.pos.z, 3, spot.yaw] : n;
      const y = g.level.ground ? g.level.ground.heightAt(x, z) : 0;
      g.renderer.info.autoReset = true;
      if (kind !== 'cam') { g.place(x, y, z, h, yaw); g.advance(1.2); }
      else {
        g.place(x, y, z, 0, yaw); g.advance(0.05);
        const c = g.camera;
        c.position.set(x, y + h, z);
        c.rotation.set(pitch || 0, yaw || 0, 0, 'YXZ');
        c.updateMatrixWorld();
        g.renderer.render(g.scene, c);
      }
      const r = { ...g.renderer.info.render };
      // The world alone, from the same camera: no trees, sky, skater or shadow pass.
      const hidden = [], dark = [];
      g.scene.traverse((o) => {
        if (o.isLight && o.castShadow) { o.castShadow = false; dark.push(o); }
        if (o.visible && (o.isInstancedMesh || (o.isMesh && o.name === ''))) { o.visible = false; hidden.push(o); }
      });
      g.renderer.render(g.scene, g.camera);
      const w = { ...g.renderer.info.render };
      for (const o of dark) o.castShadow = true;
      for (const o of hidden) o.visible = true;
      g.renderer.render(g.scene, g.camera);
      return { calls: r.calls, triangles: r.triangles, worldCalls: w.calls, worldTriangles: w.triangles, ground: +y.toFixed(1), mode: g.skater.mode, pos: g.skater.pos.toArray().map((k) => +k.toFixed(1)) };
    }, [kind, nums.split(',').map(Number)]);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(name, JSON.stringify(info));
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });

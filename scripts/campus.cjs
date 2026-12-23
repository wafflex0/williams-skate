// Takes screenshots of the built campus and counts what is drawn. Run `npm run build` first.
// node scripts/campus.cjs OUTDIR name:cam:x,z,height,yaw,pitch[,fov] name:skate:x,z,speed,yaw[,seconds] ...
// push and ollie take the same numbers as skate. Or name:spot:N for the Nth start place.
// cam is a free camera, skate is behind the skater. Yaw 0 looks north, positive turns left.
// QUALITY=low|medium|high, SIZE=1600x900, SETTLE=frames.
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
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [width, height] = (process.env.SIZE || '800x450').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 1500)));
  page.on('console', (m) => { if (/error|warn/.test(m.type()) && !/GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 1500)); });
  const t0 = Date.now();
  await page.goto(`http://localhost:${server.address().port}/?warm=off&quality=${process.env.QUALITY || 'high'}`);
  await page.waitForFunction(() => window.game || /could not start/.test(document.getElementById('message').textContent), null, { timeout: 500000 });
  console.log('loaded in', Date.now() - t0, 'ms');
  await page.evaluate(() => { window.game.pause(true); document.getElementById('help')?.classList.add('hidden'); });
  // SKIP=bloom,haze also takes each picture again without that pass (occlusion haze reflections taa motionBlur bloom)
  const skips = (process.env.SKIP || '').split(',').filter(Boolean);
  for (const v of views.flatMap((v) => [[v, ''], ...skips.map((s) => [v, s])])) {
    const [base, kind, nums] = v[0].split(':'), t1 = Date.now(), name = base + (v[1] && `-no-${v[1]}`);
    await page.evaluate((s) => { window.game.view.skip.clear(); if (s) window.game.view.skip.add(s); }, v[1]);
    const info = await page.evaluate(([kind, n, settle]) => {
      const g = window.game, spot = kind === 'spot' ? g.level.spots[n[0]] : null;
      const [x, z, h, yaw, pitch] = spot ? [spot.pos.x, spot.pos.z, 3, spot.yaw, 0.8] : n, y = g.level.ground.heightAt(x, z);
      if (kind !== 'cam') {
        g.place(x, y, z, h, yaw);
        if (kind === 'push') g.advance(pitch || 0.9, { push: true });
        else if (kind === 'ollie') { g.advance(0.45, { pop: true }); g.advance(pitch || 0.34); }
        else g.advance(pitch || 1.2);
      }
      else {
        g.place(x, y, z, 0, yaw);
        const c = Math.cos(pitch || 0), at = [x, y + h, z];
        g.shoot(at, [x - Math.sin(yaw) * c, at[1] + Math.sin(pitch || 0), z - Math.cos(yaw) * c], n[5] || 60, settle);
      }
      return { ...g.count(), ground: +y.toFixed(1), mode: g.skater.mode, pos: g.skater.pos.toArray().map((k) => +k.toFixed(1)) };
    }, [kind, nums.split(',').map(Number), +(process.env.SETTLE || 8)]);
    await page.evaluate(() => { const gl = window.game.renderer.getContext(), b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); });
    await page.screenshot({ path: join(out, `${name}.png`), timeout: 200000 });
    console.log(name, JSON.stringify(info), `${Date.now() - t1} ms`);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });

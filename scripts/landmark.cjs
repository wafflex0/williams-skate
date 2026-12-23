// Pictures of one landmark model. Usage:
// node scripts/landmark.cjs OUTDIR "Name" WxH[:far][:touch][:alone] file=camX,camH,camZ/lookX,lookH,lookZ/fov[/sunBearing,sunHeight] ...
const { chromium } = require('playwright');
const { join } = require('path');
const { mkdirSync, writeFileSync } = require('fs');
(async () => {
  const [out, name, mode, ...views] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const { createServer } = await import('vite');
  const root = join(__dirname, '..');
  const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch();
  const [size, ...flags] = mode.split(':'), [w, h] = size.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tools/viewer/index.html`);
  await page.waitForFunction(() => window.viewer, null, { timeout: 60000 });
  console.log(JSON.stringify(await page.evaluate(([n, f]) => window.viewer.show(n, Object.fromEntries(f.map((k) => [k, true]))), [name, flags])));
  for (const v of views) {
    const [file, spec] = v.split('='), [cam, look, fov, sun] = spec.split('/').map((s) => s.split(',').map(Number));
    const url = await page.evaluate(([w, h, n, c, l, f, s]) => { window.viewer.shot(w, h, n, c, l, f, s); return document.querySelector('canvas').toDataURL('image/png'); }, [w, h, name, cam, look, fov[0], sun]);
    writeFileSync(join(out, `${file}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  await browser.close();
  await server.close();
})().catch((e) => { console.error(e); process.exit(1); });

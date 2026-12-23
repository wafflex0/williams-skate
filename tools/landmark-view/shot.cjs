// node tools/landmark-view/shot.cjs OUTDIR "Landmark name" WIDTHxHEIGHT view:mode:ex,ez,eh,tx,tz,th[,fov] ...
// mode: near, far, hit (what the skater touches), over (near and hit), generic (what it replaces)
const { chromium } = require('playwright');
const { join } = require('path');
const { mkdirSync } = require('fs');
(async () => {
  const [out, name, size, ...views] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
  mkdirSync(out, { recursive: true });
  const { createServer } = await import('vite');
  const server = await createServer({ root: join(__dirname, '../..'), logLevel: 'error', server: { port: 0, hmr: false } });
  await server.listen();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => console.log('ERROR', e.stack.slice(0, 600)));
    await page.goto(`http://localhost:${server.httpServer.address().port}/tools/landmark-view/index.html`);
    await page.waitForFunction(() => window.viewer, null, { timeout: 45000 });
    console.log(JSON.stringify(await page.evaluate((n) => window.viewer.load(n), name)));
    for (const v of views) {
      const [file, mode, nums] = v.split(':'), n = nums.split(',').map(Number);
      await page.evaluate(([a, m, k]) => window.viewer.shot(a, m, k, k[6] || 50), [name, mode, n]);
      await page.screenshot({ path: join(out, `${file}.png`) });
    }
  } finally { await browser.close(); await server.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });

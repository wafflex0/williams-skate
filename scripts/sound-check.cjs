// Renders the game's sound without speakers and measures it. Needs Playwright, and Python with numpy, scipy, matplotlib.
//   node scripts/sound-check.cjs [output folder]
const { chromium } = require('playwright');
const { createServer } = require('http');
const { mkdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } = require('fs');
const { join, extname } = require('path');
const { tmpdir } = require('os');
const { spawnSync } = require('child_process');

const root = join(__dirname, '..'), out = process.argv[2] || join(root, 'shots', 'sound');
(async () => {
  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), 'sound-'));
  const { build } = await import('vite');
  await build({ root, configFile: false, logLevel: 'error', publicDir: false, build: { outDir: dir, emptyOutDir: true, minify: false, lib: { entry: join(root, 'tests/sound.page.ts'), formats: ['es'], fileName: () => 'page.js' } } });
  writeFileSync(join(dir, 'index.html'), '<!doctype html><script type="module">import * as m from "./page.js"; window.sound = m;</script>');
  const types = { '.html': 'text/html', '.js': 'text/javascript' };
  const server = createServer((q, r) => {
    const f = join(dir, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    if (!f.startsWith(dir) || !existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', (e) => { console.error(e); process.exitCode = 1; });
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.sound);
  const about = {};
  const only = process.env.ONLY && new RegExp(process.env.ONLY);
  const take = async (name, what, ...args) => {
    if (only && !only.test(name)) return;
    const r = await page.evaluate(([w, a]) => window.sound[w](...a), [what, args]);
    writeFileSync(join(out, `${name}.f32`), Buffer.from(r.pcm, 'base64'));
    delete r.pcm;
    about[name] = r;
  };
  for (const s of ['asphalt', 'concrete', 'brick', 'wood', 'grass']) for (const v of [2, 4, 7]) await take(`roll-${s}-${v}`, 'steady', 4, v, { surface: s });
  await take('joints-3', 'steady', 8, 3, { surface: 'concrete' });
  await take('joints-6', 'steady', 8, 6, { surface: 'concrete' });
  await take('grind-metal', 'steady', 3, 5, { mode: 'grind', rail: { kind: 'rail' } });
  await take('grind-stone', 'steady', 3, 5, { mode: 'grind', rail: { kind: 'ledge' } });
  await take('grind-slide', 'steady', 3, 5, { mode: 'grind', rail: { kind: 'rail' }, slide: true });
  await take('powerslide', 'steady', 3, 5, { surface: 'asphalt' }, true);
  await take('tail', 'steady', 3, 4, { surface: 'asphalt', manual: true, balance: -0.95 });
  await take('shots', 'single', ['pop', 'pop', 'flick', 'catch', 'land', 'land', 'landWood', 'landSoft', 'push', 'foot', 'joint', 'knock', 'metalHit', 'stoneHit', 'squeak', 'body', 'cloth', 'bird', 'bird', 'bell'], 'board', 0.6);
  await take('car', 'carPass');
  await take('music', 'music', 26);
  await take('crash', 'crash');
  await take('place', 'place', 20, 60, 40, true);
  await take('ride-demo', 'ride');
  await browser.close();
  server.close();
  rmSync(dir, { recursive: true });
  writeFileSync(join(out, 'about.json'), JSON.stringify(about, null, 1));
  const r = spawnSync('python3', [join(__dirname, 'sound-check.py'), out], { stdio: 'inherit' });
  process.exit(r.status || process.exitCode || 0);
})();

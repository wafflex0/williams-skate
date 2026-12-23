// Beauty shots of the built game for judging the art: node scripts/looks.cjs [name ...]
// QUALITY=low|medium|high, SIZE=1280x720. Saves to shots/look-*.png
const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, mkdirSync, existsSync } = require('fs');
const { join, extname } = require('path');
const root = join(__dirname, '..', process.env.DIST || 'dist');
const out = join(__dirname, '..', 'shots');
mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((q, r) => {
  const f = join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
});
const roll = [[0.4, {}]];
// name: [place, moves, camera offset from the skater (or absolute with abs), look-at offset, fov]
const views = {
  start: { place: [0, 0.9, 25, 3], moves: roll },
  avenue: { place: [27.7, 0, 22, 5], moves: [[0.6, {}]] },
  street: { place: [18.3, 0, 8, 6], moves: [[0.6, {}]] },
  front: { place: [-18, 0, 12, 3], moves: roll, from: [1.5, 1.35, -1.9], to: [0, 0.95, 0], fov: 38 },
  back: { place: [-18, 0, 12, 3], moves: roll, from: [-1.7, 1.5, 1.9], to: [0, 0.95, 0], fov: 38 },
  face: { place: [-18, 0, 12, 3], moves: roll, from: [0.75, 1.55, -0.95], to: [0, 1.5, 0], fov: 30 },
  board: { place: [-18, 0, 12, 3], moves: roll, from: [0.75, 0.42, -0.75], to: [0, 0.08, 0], fov: 38 },
  push: { place: [-18, 0, 20, 3], moves: [[0.42, { push: true }]] },
  pushside: { place: [-18, 0, 20, 3], moves: [[0.42, { push: true }]], from: [2.6, 1.0, -0.6], to: [0, 0.8, 0], fov: 40 },
  kickflip: { place: [-2, 0.9, 13.2, 6], moves: [[0.45, { pop: true }], [0.05, {}], [0.22, { flip: 'Kickflip' }]], from: [2.4, 0.2, -1.6], to: [0, 0.7, 0], fov: 45 },
  grind: { place: [2, 0.9, 14.2, 6], moves: [[0.45, { pop: true }], [0.62, { grind: true }]], from: [2.6, 0.5, -2.2], to: [0, 0.6, 0], fov: 45 },
  indy: { place: [0, 0, -2, 7], moves: [[0.7, { pop: true }], [0.4, { grab: 'Indy' }]], from: [2.4, 0.1, -1.2], to: [0, 0.6, 0], fov: 45 },
  bail: { place: [-20, 0, -30, 7], moves: [[1.9, {}]] },
  bailnear: { place: [-20, 0, -30, 7], moves: [[2.6, {}]], from: [2.2, 1.6, 2.2], to: [0, 0.2, 0], fov: 45, abs: 'hip' },
  wide: { place: [0, 0, -4, 0], moves: [], abs: true, from: [-24, 7, -26], to: [6, 0.6, 14], fov: 55 },
  wide2: { place: [0, 0.9, 20, 0], moves: [], abs: true, from: [16, 4.5, -22], to: [-8, 0.5, 8], fov: 55 },
  ground: { place: [-18, 0, 0, 0], moves: [], abs: true, from: [-20, 0.25, 6], to: [-17, 0.15, -14], fov: 50 },
  lawn: { place: [26, 0, 0, 0], moves: [], abs: true, from: [27, 0.7, 12], to: [30, 0.3, -6], fov: 50 },
  trees: { place: [18, 0, 6, 0], moves: [], abs: true, from: [24, 1.7, 26], to: [38, 6.5, 8], fov: 55 },
  far: { place: [0, 0.9, 25, 0], moves: [], abs: true, from: [0, 3, 30], to: [-30, 6, -60], fov: 50 },
  ledge: { place: [8.5, 0, -4, 0], moves: [], abs: true, from: [8.6, 0.8, -1.2], to: [6.4, 0.3, -5], fov: 50 },
  stairs: { place: [-20, 0, 0, 0], moves: [], abs: true, from: [4.5, 1.3, 4.2], to: [0.5, 0.5, 10], fov: 50 },
  quarter: { place: [-20, 0, 0, 0], moves: [], abs: true, from: [6, 1.5, -20.5], to: [-2, 0.8, -28], fov: 50 },
};
(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [width, height] = (process.env.SIZE || '1280x720').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 1500)));
  page.on('console', (m) => { if (/error|warn/.test(m.type())) console.log(m.type(), m.text().slice(0, 1500)); });
  await page.goto(`http://localhost:${server.address().port}/?level=park&quality=${process.env.QUALITY || 'medium'}`);
  await page.waitForFunction(() => window.game, null, { timeout: 240000 });
  await page.evaluate(() => { window.game.pause(true); document.getElementById('help')?.classList.add('hidden'); });
  if (process.env.OFF) await page.evaluate((l) => l.split(',').forEach((e) => window.game.quality.toggle(e, false)), process.env.OFF);
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(views);
  for (const n of names) {
    const v = { ...views[n], settle: process.env.SETTLE };
    if (v.settle === undefined) delete v.settle;
    const t0 = Date.now();
    const info = await page.evaluate((v) => {
      const g = window.game;
      g.place(...v.place);
      for (const [t, i] of v.moves) g.advance(t, i);
      if (!v.moves.length) g.advance(0.05);
      if (v.from) {
        const p = v.abs === true ? { x: 0, y: 0, z: 0 } : g.skater.pos;
        const at = (o) => [o[0] + p.x, o[1] + p.y, o[2] + p.z];
        g.shoot(at(v.from), at(v.to), v.fov, +(v.settle ?? 12));
      }
      return { ...g.view.stats, mode: g.skater.mode };
    }, v);
    await page.evaluate(() => { const gl = window.game.renderer.getContext(), b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); });
    await page.screenshot({ path: join(out, `look-${n}${process.env.TAG || ''}.png`), timeout: 200000 });
    console.log(n, JSON.stringify(info), `${Date.now() - t0} ms`);
  }
  await browser.close();
  server.close();
})();

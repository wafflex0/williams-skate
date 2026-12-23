// Contact sheets of the skater's moves: node scripts/motion-sheet.cjs out-folder [move ...]
// SRC=folder uses another copy of the project (with the same scripts) to compare against.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = path.resolve(process.env.SRC || path.join(__dirname, '..'));
const span = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const S = [-20, 0, 30, 5];
const moves = {
  push: { place: [-20, 0, 34, 0.0], steps: [[9, { push: true }]], at: span(0.02, 1.5, 12) },
  cruise: { place: [-20, 0, 36, 3], steps: [[1.02, { push: true }], [9, {}]], at: [0.04, 0.12, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.7, 0.8, 0.9, 1.1] },
  fast: { place: [-20, 0, 38, 4.6], steps: [[1.02, { push: true }], [9, {}]], at: [0.04, 0.12, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.7, 0.8, 0.9, 1.1] },
  roll: { place: [-20, 0, 34, 4], steps: [[9, {}]], at: span(0.3, 4.5, 8) },
  stand: { place: [-20, 0, 34, 0], steps: [[9, {}]], at: span(0.3, 4.5, 8) },
  downhill: { place: [-20, 0, 36, 10], steps: [[9, {}]], at: span(0.3, 2, 6) },
  turn: { place: [-20, 0, 20, 5], steps: [[0.1, {}], [1.0, { steer: 1 }], [1.0, { steer: -1 }], [9, {}]], at: [0.05, 0.2, 0.35, 0.6, 1.0, 1.2, 1.35, 1.6, 2.0, 2.3], views: ['chase', 'rear'], up: 0.8 },
  toeside: { place: [-20, 0, 20, 5], steps: [[0.1, {}], [1.2, { steer: -1 }], [9, {}]], at: [0.05, 0.2, 0.35, 0.6, 0.9], up: 0.8 },
  kickturn: { place: [-20, 0, 20, 0], steps: [[0.1, {}], [1.3, { steer: 1 }], [9, {}]], at: span(0.1, 1.2, 10) },
  ollie: { place: S, steps: [[0.5, { pop: true }], [9, {}]], at: [0.1, 0.3, 0.5, 0.545, 0.58, 0.62, 0.68, 0.76, 0.88, 1.02, 1.16, 1.26, 1.31, 1.4, 1.6], h: 260, up: 1.12, fov: 34 },
  kickflip: { place: S, steps: [[0.5, { pop: true }], [9, { flip: 'Kickflip' }, 1]], at: [0.5, 0.56, 0.6, 0.66, 0.72, 0.78, 0.84, 0.9, 0.96, 1.04, 1.14, 1.26, 1.34, 1.5], up: 1.0 },
  heelflip: { place: S, steps: [[0.5, { pop: true }], [9, { flip: 'Heelflip' }, 1]], at: [0.6, 0.66, 0.72, 0.78, 0.84, 0.9, 0.96, 1.04], up: 1.0 },
  shove: { place: S, steps: [[0.5, { pop: true }], [9, { flip: 'Pop Shove-it' }, 1]], at: [0.6, 0.66, 0.72, 0.78, 0.84, 0.9, 0.96, 1.04], up: 1.0 },
  spin: { place: S, steps: [[0.5, { pop: true }], [0.5, { steer: 1 }], [0.7, {}], [9, { push: true }]], at: [0.5, 0.6, 0.7, 0.8, 0.95, 1.1, 1.25, 1.35, 1.6, 2.0, 2.2, 2.4], up: 1.0 },
  indy: { place: S, steps: [[0.5, { pop: true }], [0.1, {}], [0.4, { grab: 'Indy' }], [9, {}]], at: [0.6, 0.68, 0.76, 0.84, 0.92, 1.0, 1.08, 1.2, 1.32], up: 1.0 },
  melon: { place: S, steps: [[0.5, { pop: true }], [0.1, {}], [0.4, { grab: 'Melon' }], [9, {}]], at: [0.6, 0.68, 0.76, 0.84, 0.92, 1.0, 1.08, 1.2, 1.32], up: 1.0, views: ['heel', 'rear', 'front'] },
  land: { place: [-2, 0.9, 13.2, 6], steps: [[0.45, { pop: true }], [9, {}]], at: [1.0, 1.1, 1.18, 1.22, 1.26, 1.3, 1.34, 1.4, 1.48, 1.58, 1.75, 2.0], level: false },
  grind: { place: [-6, 0, 1.6, 5], steps: [[0.45, { pop: true }], [0.3, { grind: true }], [9, 'balance']], at: [0.5, 0.6, 0.7, 0.85, 1.0, 1.2, 1.5, 1.8, 2.1, 2.3, 2.5], up: 1.05 },
  slide: { place: [-6, 0, 1.6, 5], steps: [[0.45, { pop: true }], [0.35, { grind: true, steer: 1 }], [9, 'balance']], at: [0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 1.5, 1.8, 2.1, 2.3, 2.5], up: 1.05 },
  manual: { place: S, steps: [[9, 'manual']], at: [0.05, 0.12, 0.2, 0.4, 0.8, 1.2, 1.6] },
  brake: { place: S, steps: [[2.5, { brake: true }], [9, {}]], at: [0.05, 0.12, 0.2, 0.3, 0.5, 0.8, 1.1, 1.3, 1.8] },
  goofy: { place: [-20, 0, 34, 2], goofy: true, steps: [[1, { push: true }], [0.6, { steer: 1 }], [9, {}]], at: [0.1, 0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1.1, 1.4, 1.8] },
  fakie: { place: [-20, 0, 34, 2], fakie: true, yaw: 3.14159, steps: [[1, { push: true }], [0.6, { steer: 1 }], [9, {}]], at: [0.1, 0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1.1, 1.4, 1.8] },
  wall: { place: [-20, 0, -33, 7], steps: [[9, {}]], at: [0.6, 0.85, 0.92, 1.0, 1.1, 1.25, 1.5, 1.9, 2.4, 2.7, 3.0, 3.3, 3.6, 4], fov: 38, up: 0.7 },
  fall: { place: [-20, 0, 30, 5.5], steps: [[0.5, { pop: true }], [0.22, { steer: 1 }], [9, {}]], at: [1.2, 1.3, 1.4, 1.5, 1.7, 2.0, 2.4, 2.75, 2.95, 3.15, 3.35, 3.6, 3.9], fov: 38, up: 0.7 },
  stumble: { place: [-2, 0.9, 11.5, 2.4], steps: [[9, {}]], at: [0.5, 0.75, 0.85, 0.95, 1.05, 1.15, 1.3, 1.45, 1.6, 1.8, 2.0, 2.3], fov: 38, level: false },
};
module.exports = { moves };
if (require.main === module) (async () => {
  const { createServer } = await import(path.join(__dirname, '../node_modules/vite/dist/node/index.js'));
  const out = path.resolve(process.argv[2]); fs.mkdirSync(out, { recursive: true });
  const names = process.argv.length > 3 ? process.argv.slice(3) : Object.keys(moves);
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0, hmr: false, watch: null, fs: { strict: false } }, cacheDir: path.join(root, 'node_modules/.vite-motion') });
  await server.listen();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
    page.on('pageerror', (e) => console.log('error', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 400)); });
    await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/motion-sheet.html`);
    await page.waitForFunction(() => window.ready, null, { timeout: 50000 });
    for (const n of names) {
      const url = await page.evaluate(([m, h]) => window.sheet(m, 170, h), [moves[n], moves[n].h || 230]);
      fs.writeFileSync(path.join(out, `${n}.png`), Buffer.from(url.split(',')[1], 'base64'));
    }
  } finally { await browser.close(); await server.close(); }
  process.exit(0);
})();

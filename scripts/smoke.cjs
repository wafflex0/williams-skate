// Plays the built game in a real browser and saves screenshots to shots/.
// Run `npm run build` first. Needs Playwright available to Node.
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

(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 480, height: 288 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(m.text()); });
  const open = async (query) => {
    await page.goto(`http://localhost:${server.address().port}/${query}`);
    await page.waitForFunction(() => window.game, null, { timeout: 400000 });
  };
  const expect = (ok, what) => { if (!ok) problems.push(what); };
  await open('?quality=low'); // the campus, as a player gets it
  const shot = (n) => page.screenshot({ path: join(out, `${n}.png`), timeout: 120000 });
  await shot('0-start');

  // Real key presses move the skater
  await page.click('#start');
  await page.waitForFunction(() => !window.game.home.open, null, { timeout: 180000 }); // the camera flies down first
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.game.skater.speed > 1, null, { timeout: 180000 });
  await page.keyboard.up('KeyW');

  await page.evaluate(() => window.game.pause(true));
  const seen = await page.evaluate(() => ({ level: window.game.level.id, title: document.title, credit: document.getElementById('credit').textContent, place: document.getElementById('place').textContent, links: document.body.innerText.toLowerCase().includes('test park') }));
  console.log('campus', JSON.stringify(seen));
  expect(seen.level === 'campus', 'the campus is not the default level');
  expect(/OpenStreetMap/.test(seen.credit), 'map credit missing');
  expect(!seen.links, 'the test park is offered to players');
  const ride = await page.evaluate(() => {
    const g = window.game, y = (x, z) => g.level.ground.heightAt(x, z);
    g.place(38, y(38, 50), 50, 5, -0.22);
    g.advance(0.45, { pop: true }); g.advance(0.05); g.advance(0.9, { flip: 'Kickflip' }); g.advance(0.3);
    const p = g.skater.pos;
    return { mode: g.skater.mode, combo: g.scoring.combo.map((c) => c.name), above: +(p.y - y(p.x, p.z)).toFixed(2), count: g.count() };
  });
  console.log('campus kickflip', JSON.stringify(ride));
  expect(ride.mode === 'ground' && ride.combo.includes('Kickflip') && Math.abs(ride.above) < 0.2, 'kickflip on the campus failed');
  await shot('0-campus');

  // The rest checks single tricks in the hidden test park
  await open('?level=park&quality=low');
  await page.evaluate(() => { window.game.pause(true); document.getElementById('help')?.classList.add('hidden'); });
  const play = async (name, place, moves) => {
    const state = await page.evaluate(([p, m]) => {
      const g = window.game;
      g.place(...p);
      for (const [t, i] of m) g.advance(t, i);
      return { mode: g.skater.mode, combo: g.scoring.combo.map((c) => c.name), z: +g.skater.pos.z.toFixed(1), msg: g.scoring.message };
    }, [place, moves]);
    console.log(name, JSON.stringify(state));
    await shot(name);
    return state;
  };
  await play('1-push', [-18, 0, 20, 3], [[0.42, { push: true }]]);
  await play('2-carve', [-18, 0, 20, 6], [[0.5, { steer: 1 }]]);
  await play('3-kickflip', [-2, 0.9, 13.2, 6], [[0.45, { pop: true }], [0.05, {}], [0.24, { flip: 'Kickflip' }]]);
  expect((await play('4-handrail', [2, 0.9, 14.2, 6], [[0.45, { pop: true }], [0.62, { grind: true }]])).mode === 'grind', 'handrail grind failed');
  expect((await play('5-boardslide', [-6, 0, 1.6, 5], [[0.45, { pop: true }], [0.3, { steer: 1, grind: true }], [0.4, { grind: true }]])).mode === 'grind', 'boardslide failed');
  await play('6-indy', [0, 0, -2, 7], [[0.7, { pop: true }], [0.4, { grab: 'Indy' }]]);
  await play('7-manual', [-18, 0, 20, 5], [[0.5, { manual: true }]]);
  await play('8-quarter', [4, 0, -20, 5.5], [[1.3, {}]]);
  expect((await play('9-bail', [-20, 0, -30, 7], [[1.9, {}]])).mode === 'bail', 'wall bail failed');
  const info = await page.evaluate(() => ({ calls: window.game.renderer.info.render.calls, triangles: window.game.renderer.info.render.triangles }));
  console.log('render', JSON.stringify(info));
  await browser.close();
  server.close();
  if (problems.length) { console.error('PROBLEMS\n' + problems.join('\n')); process.exit(1); }
  console.log('ok');
})();

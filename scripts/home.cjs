// Drives the home screen, map, pause and settings of the built game by mouse, keyboard and touch.
// Run `npm run build` first. node scripts/home.cjs [check] [touch] [pictures OUTDIR]
const { chromium } = require('playwright');
const { createServer } = require('http');
const { readFileSync, existsSync, mkdirSync } = require('fs');
const { join, extname } = require('path');
const root = join(__dirname, '..', process.env.DIST || 'dist'), args = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]), f = join(root, p === '/' ? 'index.html' : p);
  if (!f.startsWith(root) || !existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }).end(readFileSync(f));
});
const problems = [], say = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) problems.push(what); };
(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (width, height, touch = false) => {
    const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch })).newPage();
    page.setDefaultTimeout(240000);
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text().slice(0, 300)); });
    await page.goto(`http://localhost:${server.address().port}/?quality=low&warm=off`);
    await page.waitForFunction(() => window.game?.home, null, { timeout: 500000 });
    return page;
  };
  const view = (page, v) => page.waitForFunction((v) => window.game.home.view === v && (v !== 'closed' || !window.game.home.open), v);
  const where = (page) => page.evaluate(() => { const s = window.game.skater; return { x: s.pos.x, z: s.pos.z, speed: s.speed, mode: s.mode }; });
  const spot = (page, name) => page.evaluate((n) => { const m = window.game.home.map.view, b = window.game.level.campus.buildings.find((q) => q.name === n), r = m.canvas.getBoundingClientRect(), [x, y] = m.toScreen(b.x, b.z); return [x + r.x, y + r.y]; }, name);
  const card = (page) => page.textContent('.card h3');
  const inside = (page) => page.evaluate(() => { const g = window.game, p = g.skater.pos; return g.home.places.buildingAt(p.x, p.z)?.name ?? null; });

  if (args.includes('check')) {
    const page = await open(1000, 600);
    let a = await where(page);
    await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); await page.keyboard.up('KeyW');
    let b = await where(page);
    say(a.x === b.x && a.z === b.z && b.speed === 0, 'the game stands still on the home screen');
    // Mouse: pick a building and go there
    await page.click('[data-tab=map]'); await view(page, 'map'); await page.waitForTimeout(500);
    await page.evaluate(() => window.game.home.map.view.go(-47, -178, 3, true));
    await page.mouse.click(...await spot(page, 'Chapin Hall'));
    const got = await card(page);
    say(got === 'Chapin Hall', `clicking a building shows its card (${got})`);
    await page.click('.card .go'); await view(page, 'closed');
    b = await where(page);
    const c = await page.evaluate(() => { const q = window.game.level.campus.buildings.find((v) => v.name === 'Chapin Hall'); return [q.x, q.z]; });
    say(Math.hypot(b.x - c[0], b.z - c[1]) < 60 && !await inside(page), 'Skate here starts beside it');
    // Play and pause
    await page.keyboard.down('KeyW'); await page.waitForFunction(() => window.game.skater.speed > 1); await page.keyboard.up('KeyW');
    await page.keyboard.press('Escape'); await view(page, 'pause');
    a = await where(page); await page.waitForTimeout(1200); b = await where(page);
    say(a.x === b.x && a.speed === b.speed && a.speed > 0.2, 'Escape pauses in mid ride');
    await page.click('.pause .list button:nth-child(4)'); await view(page, 'settings');
    await page.keyboard.press('Escape'); await view(page, 'pause'); await page.keyboard.press('Escape'); await view(page, 'closed');
    await page.waitForFunction((x) => window.game.skater.pos.x !== x, b.x);
    say(true, 'Escape goes back step by step and resumes');
    // Keyboard only: map, search, go
    await page.keyboard.press('KeyN'); await view(page, 'map');
    await page.keyboard.press('/'); await page.keyboard.type('griffin'); await page.keyboard.press('Enter');
    say(await card(page) === 'Griffin Hall', 'search finds a building');
    await page.keyboard.press('Enter'); await view(page, 'closed');
    b = await where(page);
    say(Math.hypot(b.x - 129, b.z - 35) < 60, 'Enter starts there');
    await page.keyboard.press('Tab'); await view(page, 'map'); await page.keyboard.press('Escape'); await view(page, 'closed');
    await page.keyboard.press('KeyN'); await view(page, 'map');
    await page.focus('.plan'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
    say(await page.isVisible('.card'), 'arrow keys and Enter pick from the map');
    // Open points all over the view
    const bad = await page.evaluate(() => { const { map } = window.game.home, out = []; for (let i = 0; i < 40; i++) { map.select({ kind: 'point', x: -400 + (i % 8) * 90, z: -400 + Math.floor(i / 8) * 180 }); if (!map.start || window.game.home.places.buildingAt(map.start.x, map.start.z)) out.push(i); } map.select(null); return out; });
    say(!bad.length, 'any open point gives a safe start');
    // Settings are kept
    await page.click('[data-tab=settings]');
    await page.fill('.setting:has-text("Camera distance") input', '1.4');
    await page.click('.setting:has-text("Speed readout") button:has-text("Off")');
    const kept = await page.evaluate(() => [JSON.parse(localStorage.getItem('williams-skate-settings')), window.game.home.settings.camera]);
    say(Math.abs(kept[0].camera - 1.4) < 0.01 && kept[0].speed === false && kept[1] === kept[0].camera, 'settings are saved');
    await page.click('text=Reset settings');
    say(await page.evaluate(() => window.game.home.settings.camera === 1 && window.game.home.settings.speed), 'reset puts them back');
    // Timed run
    await page.keyboard.press('Escape'); await view(page, 'closed');
    await page.evaluate(() => window.game.home.pause()); await page.click('.pause .list button:nth-child(5)'); await view(page, 'front');
    await page.click('.front .second'); await view(page, 'closed');
    say(await page.isVisible('#runclock'), 'the run shows its clock');
    await page.evaluate(() => { window.game.home.run.left = 0.05; }); await view(page, 'over');
    say(true, 'the run ends with a result');
    await page.close();
  }
  if (args.includes('touch')) {
    const page = await open(390, 780, true);
    await page.tap('[data-tab=map]'); await view(page, 'map'); await page.waitForTimeout(500);
    const zoom = () => page.evaluate(() => window.game.home.map.view.s), was = await zoom(), cdp = await page.context().newCDPSession(page);
    const touch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: d ? [{ x: 195 - d, y: 450, id: 0 }, { x: 195 + d, y: 450, id: 1 }] : [] });
    await touch('touchStart', 40); for (let d = 50; d <= 90; d += 10) await touch('touchMove', d); await touch('touchEnd', 0);
    say(await zoom() > was * 1.5, 'pinch zooms');
    await page.evaluate(() => { const b = window.game.level.campus.buildings.find((q) => q.name === 'Hopkins Hall'); window.game.home.map.view.go(b.x, b.z, 3, true); });
    await page.touchscreen.tap(...await spot(page, 'Hopkins Hall'));
    const got = await card(page);
    say(got === 'Hopkins Hall', `a tap shows the card (${got})`);
    await page.tap('.card .go'); await view(page, 'closed');
    say(!await inside(page), 'and starts there');
    await page.close();
  }
  if (args.includes('pictures')) {
    const out = args[args.indexOf('pictures') + 1];
    mkdirSync(out, { recursive: true });
    const shot = (page, n) => page.screenshot({ path: join(out, `${n}.png`), timeout: 240000 });
    const drawn = (page) => page.waitForFunction(() => { const v = window.game.home.map.view; return !v.dirty; });
    const page = await open(1600, 900);
    await page.waitForFunction(() => window.game.home.shotAt > 0.02); await shot(page, 'home');
    await page.click('[data-tab=map]'); await view(page, 'map'); await drawn(page); await shot(page, 'map');
    await page.evaluate(() => { const h = window.game.home, b = window.game.level.campus.buildings.find((q) => q.name === 'Thompson Memorial Chapel'); h.map.select({ kind: 'building', b }, true); });
    await page.waitForSelector('.preview.on'); await drawn(page); await page.waitForTimeout(600); await shot(page, 'map-card');
    await page.click('.card .go'); await view(page, 'closed'); await page.waitForTimeout(500); await shot(page, 'play');
    await page.keyboard.press('Escape'); await view(page, 'pause'); await page.waitForTimeout(500); await shot(page, 'pause');
    await page.close();
    const phone = await open(390, 780, true);
    await phone.waitForFunction(() => window.game.home.shotAt > 0.02); await shot(phone, 'phone');
    await phone.tap('[data-tab=map]'); await view(phone, 'map'); await drawn(phone);
    await phone.evaluate(() => { const h = window.game.home, b = window.game.level.campus.buildings.find((q) => q.name === 'Chapin Hall'); h.map.select({ kind: 'building', b }, true); });
    await phone.waitForSelector('.preview.on'); await drawn(phone); await phone.waitForTimeout(600); await shot(phone, 'phone-map');
    await phone.setViewportSize({ width: 780, height: 390 }); await phone.waitForTimeout(800); await shot(phone, 'phone-wide');
  }
  await browser.close(); server.close();
  if (problems.length) { console.error('PROBLEMS\n' + problems.join('\n')); process.exit(1); }
  console.log('all fine');
})().catch((e) => { console.error(e); process.exit(1); });

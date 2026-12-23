// The home screen and map without the 3D world. Run `npx vite`, open /dev/map.html.
// ?art=tx,tz,scale,n draws n by n tiles of the map alone.
import { Home } from '../src/home';
import { Places } from '../src/home/places';
import { SafeStart } from '../src/home/safe';
import { MapArt } from '../src/home/mapart';
import { loadCampus } from '../src/world/campus';
import { browserReader } from '../src/world/data';

const q = new URLSearchParams(location.search).get('art'), home = q ? null : new Home();
const level = await loadCampus(browserReader, (f) => home?.progress(f));
if (home) {
  home.campus(level);
  home.map.use(new SafeStart(new Places(level), null));
  const loop = (now: number) => { home.frame(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  Object.assign(window, { home });
} else {
  const art = new MapArt(level), [tx, tz, s, n = 1] = q!.split(',').map(Number);
  document.body.style.cssText = 'overflow:auto;line-height:0';
  for (let r = 0; r < n; r++) { const row = document.createElement('div'); row.style.whiteSpace = 'nowrap'; for (let c = 0; c < n; c++) row.append(art.draw(tx + c, tz + r, s)); document.body.append(row); }
}
document.body.dataset.ready = '1';

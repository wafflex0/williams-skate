# Williams Skate

A third-person skateboarding game on the real Williams College campus in Williamstown, Massachusetts, at true scale. Unofficial fan project, not affiliated with the college.

Hills, streets, paths, steps, buildings and trees stand where they do in Williamstown. Tree species and leaf colours, flower beds, hedges, long grass, lamp posts, benches and most windows are our own additions for the look; `?planting=off` leaves out the beds, hedges and extra trees. Map data © OpenStreetMap contributors. What is measured, estimated or missing is in [docs/MAP_REPORT.md](docs/MAP_REPORT.md), all sources are in [ASSETS.md](ASSETS.md) and the full plan is in [docs/PROMPT.md](docs/PROMPT.md).

## Play it on your computer

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. Download this repository and open a terminal in its folder.
3. Run `npm install` once.
4. Run `npm run dev` and open the address it prints.

## Controls

| Keys | Gamepad | Action |
|---|---|---|
| W / S | RT / LT | Push / brake |
| A / D | Left stick | Steer, spin in the air, balance a grind |
| Space | A | Hold to crouch, release to ollie |
| J / L / K | X / B / Y | Kickflip / heelflip / pop shove-it |
| U / O | LB (Indy only) | Indy / melon grab, let go before landing |
| Shift | RB | On the ground: boost, about 3 seconds, then it refills. Run it dry and it must cool down first |
| Shift | RB | In the air: hold near a rail or ledge to grind |
| Q | Right stick down | Manual, balance with W / S or the left stick |
| R / T | Back / none | Reset here / back to start |
| 1 to 8 | | Jump to another part of campus |
| N or Tab, or click the small map | | Full map |
| Esc | Start | Pause |
| M | | Sound on or off |
| ` | | Tuning panel |
| P / C / B | | Frame time readout / copy it as text / 30 second benchmark |

Approach a rail straight for a 50-50, or turn sideways before you touch it for a boardslide.

## Scoring

A combo is worth its trick points times its number of tricks. It banks after about a second of plain rolling. A bail loses it. Repeating a trick is worth less each time.

## Picture

The Auto setting starts at medium and steps up while the game runs smoothly, or down when it does not. It changes only resolution and sample counts, so it never pauses to rebuild anything. Fixed presets and a switch for each effect are in Settings; changing those reloads shaders for a moment.

If it stutters: press P for the readout, or B for the benchmark, then paste the copied text to whoever is looking into it.

## For developers

- `src/world/`: the mapped campus: ground, buildings, steps, trees. `materials.ts` is the one place it gets its surfaces
- `src/sound/`: all sound, made in code with no files. The top of `index.ts` explains the calls and the volume settings. `node scripts/sound-check.cjs` renders it without speakers, measures it and draws spectrograms
- `src/home/`: home screen, campus map, pause, settings and timed run. `index.ts` is the entry, `mapart.ts` draws the map from the campus data, `safe.ts` finds ground to start on. `/dev/map.html` in `npx vite` shows it without the 3D world; `node scripts/home.cjs check touch` drives the built game
- `src/campus/`: dresses the map for the game. `scene.ts` puts everything together, `cover.ts` knows what grows at every point, `trees.ts` picks a model for each mapped tree, `furniture.ts` sets out lamps and benches
- `src/art/farShadow.ts`: the shade of buildings and trees beyond the skater's own shadow map, drawn once while loading
- `src/art/`: everything about the look. Start with the comments at the top of `materials.ts`, `trees.ts`, `scatter.ts`, `planting.ts`, `ground.ts`, `props.ts` and `pipeline.ts`
- The picture is plain WebGL 2: one shadowed sun, a scene pass that also writes motion and surface data, then half-size occlusion, haze and reflections, temporal anti-aliasing, motion blur, bloom and colour grading
- `scripts/build-art.py`, `scripts/drawn-art.py`, `scripts/build-skater.cjs`: rebuild `public/assets/` from downloads (not needed to play)
- `node scripts/looks.cjs avenue street`: saves pictures of the built game to `shots/`

- `src/life/`: students and cars. `paths.ts` and `roads.ts` turn the map into walks and lanes, `students.ts` and `traffic.ts` move everyone, `people.ts` and `carModel.ts` draw them; `index.ts` ties it together. `sound.ts`, `menu.ts`, `run.ts` and `spots.ts` are sketches, not in use
- `src/tuning.ts`: every number that affects how skating feels
- `tools/`: scripts that make the map data in `src/world/data`
- `src/park.ts`: a small test park for the automatic tests, at `?level=park`; players never see it
- `src/skater.ts`: the board controller; Rapier is used for collision queries only
- `src/rider.ts`: the animated skater and the crash ragdoll
- `npm test`: physics, scoring and map checks
- `node scripts/campus.cjs OUTDIR quad:spot:1`: pictures of the built campus, with draw call and triangle counts
- `src/world/landmarks/`: detailed models of the older landmarks. `masonry.ts` is the kit of walls, windows, columns and steps; each building has its own file and is listed in `historic.ts`
- `node scripts/landmark.cjs OUTDIR "Hopkins Hall" 900x700 a=-27,1.5,-17/22,10,-6/52`: pictures of one landmark (needs Playwright); usage is at the top of the script
- `tools/landmark_survey.py`: picks the lidar points that the landmark tests compare against
- `npm run build`, then `npm run smoke`: plays the game in a browser and saves screenshots (needs Playwright)
- `npm run build -- --mode single`: the whole game as one HTML file

## Landmark models

Buildings with a hand-made model are listed in `src/world/landmarks/`. Each file builds one of them from the map outline, the lidar heights and photographs.
To look at one on its real ground: `node tools/landmark-view/shot.cjs OUTDIR "Paresky Center" 1000x625 front:near:-60,-24,1.6,-121,-94,5.2,24` (eye x, z, height above ground, then target x, z, height, then field of view). Use `far`, `hit`, `over` or `generic` instead of `near` for the distant version, the collision shapes, both together, or the plain building it replaces.

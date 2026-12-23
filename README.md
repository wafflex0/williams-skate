# Williams Skate

A third-person skateboarding game that will be set on the real Williams College campus in Williamstown, Massachusetts. Unofficial fan project, not affiliated with the college.

**Now: stage 1, a test park for getting the skating right.** The campus comes next. The full plan is in [docs/PROMPT.md](docs/PROMPT.md).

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
| Shift | RB | Hold in the air near a rail or ledge to grind |
| Q | Right stick down | Manual, balance with W / S or the left stick |
| R / T | Back / none | Reset here / back to start |
| H / Tab | Start / none | Help / tuning panel |
| P / C / B | | Frame time readout / copy it as text / 30 second benchmark |

Approach a rail straight for a 50-50, or turn sideways before you touch it for a boardslide.

## Scoring

A combo is worth its trick points times its number of tricks. It banks after about a second of plain rolling. A bail loses it. Repeating a trick is worth less each time.

## Picture

The Auto setting starts at medium and steps up while the game runs smoothly, or down when it does not. It changes only resolution and sample counts, so it never pauses to rebuild anything. Fixed presets and a switch for each effect are under Picture settings in the help panel; changing those reloads shaders for a moment.

If it stutters: press P for the readout, or B for the benchmark, then paste the copied text to whoever is looking into it.

## For developers

- `src/art/`: everything about the look. Start with the comments at the top of `materials.ts`, `trees.ts`, `scatter.ts`, `planting.ts`, `ground.ts`, `props.ts` and `pipeline.ts`
- The picture is plain WebGL 2: one shadowed sun, a scene pass that also writes motion and surface data, then half-size occlusion, haze and reflections, temporal anti-aliasing, motion blur, bloom and colour grading
- `scripts/build-art.py`, `scripts/drawn-art.py`, `scripts/build-skater.cjs`: rebuild `public/assets/` from downloads (not needed to play)
- `node scripts/looks.cjs avenue street`: saves pictures of the built game to `shots/`

- `src/tuning.ts`: every number that affects how skating feels
- `src/park.ts`: the park as data, used for both physics and graphics
- `src/skater.ts`: the board controller; Rapier is used for collision queries only
- `src/rider.ts`: the animated skater and the crash ragdoll
- `npm test`: physics and scoring checks
- `npm run build`, then `npm run smoke`: plays the game in a browser and saves screenshots (needs Playwright)
- `npm run build -- --mode single`: the whole game as one HTML file

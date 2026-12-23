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

Approach a rail straight for a 50-50, or turn sideways before you touch it for a boardslide.

## Scoring

A combo is worth its trick points times its number of tricks. It banks after about a second of plain rolling. A bail loses it. Repeating a trick is worth less each time.

## For developers

- `src/tuning.ts`: every number that affects how skating feels
- `src/park.ts`: the park as data, used for both physics and graphics
- `src/skater.ts`: the board controller; Rapier is used for collision queries only
- `src/rider.ts`: the animated skater and the crash ragdoll
- `npm test`: physics and scoring checks
- `npm run build`, then `npm run smoke`: plays the game in a browser and saves screenshots (needs Playwright)
- `npm run build -- --mode single`: the whole game as one HTML file

## Landmark models

Buildings with a hand-made model are listed in `src/world/landmarks/`. Each file builds one of them from the map outline, the lidar heights and photographs.
To look at one on its real ground: `node tools/landmark-view/shot.cjs OUTDIR "Paresky Center" 1000x625 front:near:-60,-24,1.6,-121,-94,5.2,24` (eye x, z, height above ground, then target x, z, height, then field of view). Use `far`, `hit`, `over` or `generic` instead of `near` for the distant version, the collision shapes, both together, or the plain building it replaces.

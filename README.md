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
- `src/world/landmarks/`: detailed models of the older landmarks. `masonry.ts` is the kit of walls, windows, columns and steps; each building has its own file and is listed in `historic.ts`
- `node scripts/landmark.cjs OUTDIR "Hopkins Hall" 900x700 a=-27,1.5,-17/22,10,-6/52`: pictures of one landmark (needs Playwright); usage is at the top of the script
- `tools/landmark_survey.py`: picks the lidar points that the landmark tests compare against
- `npm test`: physics and scoring checks
- `npm run build`, then `npm run smoke`: plays the game in a browser and saves screenshots (needs Playwright)
- `npm run build -- --mode single`: the whole game as one HTML file

# Williams Skate

A third-person skateboarding game set on the real Williams College campus in Williamstown, Massachusetts. Unofficial fan project, not affiliated with the college.

The hills, streets, paths, buildings, stairs and walls come from map and laser-survey data at true scale. What is measured, estimated or missing is in [docs/MAP_REPORT.md](docs/MAP_REPORT.md). The full plan is in [docs/PROMPT.md](docs/PROMPT.md). Map data © OpenStreetMap contributors; all sources are in [ASSETS.md](ASSETS.md).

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
| 1 to 5 | None | Jump to a start place on campus |
| H / Tab | Start / none | Help / tuning panel |

Approach a rail straight for a 50-50, or turn sideways before you touch it for a boardslide.

## Scoring

A combo is worth its trick points times its number of tricks. It banks after about a second of plain rolling. A bail loses it. Repeating a trick is worth less each time.

## For developers

- `src/tuning.ts`: every number that affects how skating feels
- `src/world/`: the campus, built from the data in `src/world/data`
- `tools/`: scripts that make that data
- `src/park.ts`: a small park used by the tests (`?level=park`)
- `src/skater.ts`: the board controller; Rapier is used for collision queries only
- `src/rider.ts`: the animated skater and the crash ragdoll
- `npm test`: physics, scoring and campus checks
- `npm run build`, then `npm run smoke`: plays the test park in a browser and saves screenshots (needs Playwright)
- `npm run build -- --mode single`: the whole game as one HTML file

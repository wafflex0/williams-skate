# Handoff: Skate Williams College

Read this first if you are picking the project up in a new session.

## What it is
A private, personal-use skateboarding game in the browser, on the true-scale Williams College campus. Third person, realistic but clearly a video game, bright sunny fall afternoon in the style of Fuji Drift. Points for tricks and combos. The owner is a beginner, uses free tools only, and plays on an Apple M2 Pro. They like very short updates and side-by-side pictures.

## What works on `main`
The real campus (hills from 2024 lidar, 676 buildings, paths, curbs, 80 flights of steps), realistic materials, trees, thick grass, planting, lighting effects, skater, scoring, quality presets, speed readout (P) and benchmark (B). The owner tested this version: it runs smoothly.

## Owner decisions
- The campus is the only place a player sees. The test park stays hidden behind `?level=park`.
- Buildings, hills, paths and stairs must match reality. Extra plants are welcome.
- The skating looked unnatural: stiff pose, arms out, little knee bend or lean, speed rising too fast. Top priority.
- Wanted: good sound, an interactive home screen that explains the game, and a map where clicking a point starts you there.
- Approved buildings: chapel, Hopkins, Lasell, Griffin, Chapin, Paresky. Observatory rebuilt from the owner's photo.
- Later: students and cars, the rest of Williamstown, walkable interiors.

## Unfinished work, in separate branches
These may exist only in the cloud session that made them; check whether they were pushed.
| Branch | Content | State when written |
|---|---|---|
| integrate | Everything combined; merges the branches below | in progress |
| landmarks-a, landmarks-b | 19 detailed buildings plus Bernhard Music Center | finished |
| campus, art | Final map data; final look | finished |
| motion | Natural skating animation, feel, camera | in progress |
| sound | All sound, `src/sound/` | in progress |
| home | Home screen, clickable map, settings, timed run, `src/home/` | in progress |
| life | Students and cars, `src/life/` | in progress |

Merge notes: Sawyer and Stetson share map id 214110547, so one entry must build both. Drop map stair flight s29, which repeats Chapin's front steps.

## Commands
`npm ci`, `npm test`, `npm run build`, `npm run smoke` (needs Playwright). `npm run dev` to play locally.

To update a hosted page that refuses `.gz` files: build to a folder, then run `python3 scripts/page-unpack.py FOLDER` and `python3 scripts/page-pack.py FOLDER`.

## Rules
- Map credit (OpenStreetMap) stays on screen. See ASSETS.md and docs/MAP_REPORT.md.
- Stairs, walls and curb lines come partly from a college base map the owner supplied for personal use. Before sharing the game with anyone, follow the removal steps in MAP_REPORT.md.
- Reference photos and PDFs are not in the repository. Use them only to look at. No Google Maps or Street View data.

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
- Map credit (OpenStreetMap) stays on screen. See ASSETS.md, and docs/MAP_REPORT.md (on branch `campus` until it is merged).
- Stairs, walls and curb lines come partly from a college base map the owner supplied for personal use. Before sharing the game with anyone, follow the removal steps in MAP_REPORT.md.
- Reference photos and PDFs are not in the repository. Use them only to look at. No Google Maps or Street View data.

## Links
- Repository: https://github.com/2006albertwang/williams-skate (private)
- Playable page (private to the owner): https://claude.ai/artifact/GgLb7gUHx1Y96uijDWBNE2 . It holds the version at commit 0f39691.
- Look target: https://fuji-drift.diffusion-0070.chatgpt.site/?v=2 , source https://github.com/diffusionstudio/fuji-drift (MIT)
- College map with building photos: https://map.williams.edu/?id=640

## Where the facts come from
| Source | Used for |
|---|---|
| OpenStreetMap | Building outlines, roads, paths |
| USGS lidar, 2024 (1 m ground) and 2015 | Hills, heights, roofs, trees |
| MassGIS | Building outlines and heights |
| College campus base map PDF (about 2010 to 2013, from the owner) | Stairs, low walls, curbs, parking islands, sports lines |
| College Campus Plan PDF, April 2023 (from the owner) | Campus boundary, slopes, photos. PDF pages 29 to 42 show proposals: do not build them |
| College map, Library of Congress photos, owner's photos | How buildings look |

The two PDFs and the owner's photos of Paresky and the Observatory are not in the repository. The owner needs to attach them again in a new session.

## Original wish list
- Third person, tricks score points, combos, bails.
- Students walking, cars driving, every building at true 1:1 scale.
- Start inside the college, then all of Williamstown, then walk inside the main buildings.
- Rendering: HDR sky, physically based materials, contact shadows, soft haze and light shafts, reflections, ambient occlusion, film-like colour, subtle bloom, temporal anti-aliasing, speed-based motion blur, steady frame rate. Realistic, but still a video game.
- Bright sun, realistic shadows, glow, vibrant thick grass, dense roadside plants, trees arching over paths.
- Sounds, interactive home screen, clickable map.

## Known problems on `main`
- Skating animation is stiff (see branch `motion`).
- Buildings are the basic versions. The detailed ones are in the landmark branches.
- No sound, people or cars. Simple start panel in place of a home screen.
- Windows flat and grey, sky a dark blue away from the sun, sunlit grass a little too lime, some bare strips beside paths. The owner says it "still looks a little off".
- Step counts are estimated from height, and handrails are guesses. Street curbs are a soft slope with no upright face.
- Another 78 possible stair flights are listed as uncertain and not built.
- Never tested in Safari.

## Questions the owner has not answered
1. What looks "a little off" in the first campus version?
2. Which of the uncertain stairs are real, and where are the handrails?
3. Is the campus boundary right?
4. Are 26 Walden, 41 Stetson Court and 25 Stetson Court gone?

## Next steps, in order
1. Finish `integrate`: detailed buildings with real materials.
2. Merge `motion`, check that skating looks natural, and show the owner before and after pictures.
3. Merge `home` and `sound`, then `life`.
4. Test, update the page, and ask the owner to play and run the benchmark.
5. Then the rest of Williamstown, and later interiors.

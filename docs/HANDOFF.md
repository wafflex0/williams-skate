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

## Status
All the work branches (campus, art, landmarks-a, landmarks-b, motion, sound, home, life) are merged into `main`: detailed buildings, new skating, sound, home screen, map, timed run, students and cars. 177 tests pass. Waiting for the owner's play test.

## View and stopping
- Two fingers on the trackpad (or the right stick sideways) turn and tilt the view, a pinch or mouse wheel zooms, V puts it back. It goes back by itself after 2.5 s of riding. Numbers: `lens` in `src/camera.ts`.
- The lens is 46 to 57 degrees high (it was 55 to 76): wider ones make buildings look small and far away.
- Brake: 12 mph to 0 in 1 s, 28 mph in 1.9 s, and he stays put. Doing nothing: 12 mph to a walk in 4.2 s on the flat. Numbers in `src/tuning.ts`.

## Spring Street buildings
- Hand-made models in `src/world/landmarks/spring-west.ts` and `spring-east.ts`, built from the parts in `shops.ts` (windows, shopfronts, awnings, cornices, roofs). Outlines and roofs are checked against lidar in `tests/landmarks.test.ts`, riding and triangle budgets in `tests/spring.test.ts`.
- Shop windows use the `shopGlass` material: one quad that shows a room by following the view ray. Shop names are left out on purpose.
- Fronts that no source shows (18 west side, 46 to 66, 69, 84, 100) are typical ones, not copies.

## Spring Street
- `src/world/street/spring.json` lists its kerbs, lamps, benches, trees and walks, read off the 2025 photo; `src/life/parked.json` lists the parked cars there and in the lots behind. Both are plain lists.
- Kerbs stand upright (`src/world/street/kerbs.ts`). To give another street some, add its lines to `kerbs` in the list: sidewalk on the right-hand side, `drops` for crosswalks and driveways. With easy riding he hops up by himself; off, he must ollie. The edge can be ground.
- Paving marked `under` in `tools/raw/ortho_edits.json` runs on into arcades and recessed doors.
- `build.py` reads `buildings.json` from the cache: run `buildings.py` first, or an old cache brings old houses back.

## Commands
`npm ci`, `npm test`, `npm run build`, `npm run smoke` (needs Playwright). `npm run dev` to play locally.

To update a hosted page that refuses `.gz` files: build to a folder, then run `python3 scripts/page-unpack.py FOLDER` and `python3 scripts/page-pack.py FOLDER`.

## Rules
- Map credit (OpenStreetMap) stays on screen. See ASSETS.md, and docs/MAP_REPORT.md (on branch `campus` until it is merged).
- Stairs, walls and curb lines come partly from a college base map the owner supplied for personal use. Before sharing the game with anyone, follow the removal steps in MAP_REPORT.md.
- Reference photos and PDFs are not in the repository. Use them only to look at. No Google Maps or Street View data.

## Links
- Repository: https://github.com/wafflex0/williams-skate (private)
- Playable page (private): https://claude.ai/artifact/FvAKV6MWBN37h7tiicEH2Q , built from bd4844a. An older page, https://claude.ai/artifact/GgLb7gUHx1Y96uijDWBNE2 , holds 0f39691 and was still public when last checked; don't update it while it is.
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

## Known problems
- Nobody has judged the sound by ear yet; it is all synthesised. Voices, grinds and rolling are the weakest.
- Step counts are estimated from height, and handrails are guesses. Another 78 possible stair flights are not built.
- Street curbs are a soft slope, except on Spring Street. Some curb corners look jagged.
- Keys pressed during the travel sweep are ignored until pressed again.
- No touch controls. Never tested in Safari or with a gamepad.
- Getting up after a fall is a simple blend.

## Questions the owner has not answered
1. What looks "a little off" in the first campus version?
2. Which of the uncertain stairs are real, and where are the handrails?
3. Is the campus boundary right?
4. Are 26 Walden, 41 Stetson Court and 25 Stetson Court gone?

## Next steps
1. Fix what the owner finds in the play test.
2. Then the rest of Williamstown, and later walkable interiors.

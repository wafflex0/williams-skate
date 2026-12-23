# Build prompt: Williams College skateboarding game

You are building a third-person skateboarding game set on the real Williams College campus in Williamstown, Massachusetts. It runs in a desktop web browser. I am a beginner using only free tools: do the coding and testing yourself, and when I must do something by hand, give me exact numbered steps.

## Goals
- Realistic look, and weighty physics-driven skating (closer to Skate than Tony Hawk).
- True scale: 1 unit = 1 meter. Every building has its real position, footprint and approximate height.
- About 10 landmark buildings are modeled in detail. The others get plausible materials (brick, stone, clapboard) and roofs.
- Students walk the paths and cars drive the roads.
- Start with the campus only. Later add the rest of Williamstown, then walkable interiors.

## Tech
TypeScript, Vite, Three.js, Rapier physics (WASM), glTF/GLB models, Playwright for tests and screenshots. Deployable as a static site. Free dependencies only.

## Map pipeline (scripts, never hand-placed coordinates)
1. Fetch OpenStreetMap buildings, roads, paths, trees and grass for the campus. Save the raw data in the repo so builds work offline.
2. Cross-check footprints against MassGIS Building Structures (2-D). List missing or mismatched buildings.
3. Build terrain from USGS/NOAA lidar elevation data; use a coarser free elevation source only as a stand-in. Hills matter for skating.
4. Take building heights from lidar where possible, then OSM height/levels tags, then an estimate. Record which source each building used.
5. Convert to local meters around a campus origin, and export in tiles so the map can grow without a rewrite.
6. Write a report: building count, names, height source, unresolved problems. Never invent a building or present a guess as real data.

Propose the campus boundary and the landmark list for my approval. Candidates: Thompson Memorial Chapel, Chapin Hall, Hopkins Hall, Griffin Hall, West College, Sawyer Library, Paresky Center, '62 Center for Theatre and Dance, Lasell Gymnasium, Williams College Museum of Art. Check each against current sources, since the campus changes. Ask me for reference photos, or use openly licensed ones and record attribution.

Already checked (December 2026), box -73.215,42.704,-73.192,42.720, which covers more than the campus:
- OpenStreetMap has 883 buildings there. Only 66 have names and only 5 have height or level tags, so lidar heights are essential.
- Sawyer Library, the '62 Center and Lasell Gymnasium did not show up by name. Find their footprints and label them yourself.
- Only 1 set of outdoor steps is tagged. Ask me to list or photograph real stairs, ledges and rails instead of making them up.
- api.openstreetmap.org (/api/0.6/map with a bbox) worked from the Claude cloud session; overpass-api.de reset the connection. Download once and save it.

## Skating
- Controls (keyboard and gamepad): push, brake, steer, crouch and pop, air rotation, flip tricks, grab, grind, manual, bail, quick reset.
- Physics: slope acceleration, rolling friction by surface (asphalt, brick, grass), momentum, landing alignment, speed-based bails.
- Use a stable custom board controller with raycast wheels and tuned forces, not a fully free rigid body. Keep all tuning values in one file with a debug panel.
- Tricks: ollie, kickflip, heelflip, pop shove-it, 180/360 spins, grabs, 50-50 and boardslide grinds, manuals.
- Mark real stairs, ledges, rails and curbs as grindable or gap objects.
- Third-person camera: smooth follow, collision with buildings, wider at speed.

## Scoring
Base points per trick, multiplied by the number of tricks in the combo. Bonuses for spin, airtime, grind length and named campus gaps. Repeated tricks score less. A bail loses the unbanked combo. Offer free skate and a 2-minute score run, with a local high score.

## People and traffic
- Students follow the real path network, avoid each other, and step out of the skater's way.
- Cars follow the road network, keep to the right, and yield to people and the skater.
- A collision with a car or person makes the skater bail and reset. No gore, no injury to pedestrians.
- Use generic characters, never real people. Use instancing and distance limits.

## Performance and legal
- Target 60 fps at 1080p on an ordinary laptop; use level of detail, instancing, baked or limited shadows, compressed textures.
- Show OpenStreetMap attribution in the game. Track every asset's source and license in ASSETS.md.
- Label it an unofficial fan project. Do not use the college's logos or seal.
- Do not copy geometry or textures out of Google Maps, Google Earth or Street View.

## Milestones (stop after each, show me screenshots and a playable build, wait for my OK)
1. Skating feel: flat test park with ramp, stairs, ledge and rail; core tricks and scoring.
2. Campus graybox: real terrain, roads, paths and every campus building at true scale, skateable.
3. Life: students and cars.
4. Look: landmarks, materials, trees, lighting, sound.
5. Game: menus, score run, named gaps, performance pass.
6. Expansion: the rest of Williamstown, tile by tile.
7. Interiors: one landmark first. Use public floor plans or my photos of public areas; otherwise design a plausible interior and label it as invented.

For every milestone: run the game in a real browser, test it, look at the screenshots, and report honestly what is unfinished or approximate.

Start by giving me a short plan for milestone 1, then build it.

# Asset sources and licenses

Everything the game loads is in `public/assets/`. Files from Poly Haven were resized, recoloured and packed by `scripts/build-art.py`. The campus shape comes from the map data below.

| File | Source | Author | License |
|---|---|---|---|
| `asphalt.webp`, `asphalt_n.jpg` | [asphalt_04](https://polyhaven.com/a/asphalt_04) | Jenelle van Heerden, Sergej Majboroda | CC0 1.0 |
| `concrete.webp`, `concrete_n.jpg` | [granular_concrete](https://polyhaven.com/a/granular_concrete) | Dario Barresi, Michael Jenkins | CC0 1.0 |
| `paving.webp`, `paving_n.jpg` | [short_bricks_floor](https://polyhaven.com/a/short_bricks_floor) | Dimitrios Savva | CC0 1.0 |
| `brick.webp`, `brick_n.jpg` | [red_brick](https://polyhaven.com/a/red_brick) | Rob Tuytel | CC0 1.0 |
| `stone.webp`, `stone_n.jpg` | [marble_01](https://polyhaven.com/a/marble_01) | Rob Tuytel | CC0 1.0 |
| `roughstone.webp`, `roughstone_n.jpg` | [stone_brick_wall_001](https://polyhaven.com/a/stone_brick_wall_001) | Dimitrios Savva, Rico Cilliers | CC0 1.0 |
| `slate.webp`, `slate_n.jpg` | [grey_roof_tiles_02](https://polyhaven.com/a/grey_roof_tiles_02) | Rob Tuytel | CC0 1.0 |
| `shingle.webp`, `shingle_n.jpg` | [grey_roof_01](https://polyhaven.com/a/grey_roof_01) | Rob Tuytel | CC0 1.0 |
| `wood.webp`, `wood_n.jpg` | [plywood](https://polyhaven.com/a/plywood) | Rob Tuytel | CC0 1.0 |
| `grass.webp`, `grass_n.jpg` | [grass_ground](https://polyhaven.com/a/grass_ground) | Charlotte Baglioni | CC0 1.0 |
| `leaves.webp`, `leaves_n.jpg` | [leaves_forest_ground](https://polyhaven.com/a/leaves_forest_ground) | Dario Barresi, Dimitrios Savva | CC0 1.0 |
| `dirt.webp`, `dirt_n.jpg` | [park_dirt](https://polyhaven.com/a/park_dirt) | Christopher Melani | CC0 1.0 |
| `bark.webp`, `bark_n.jpg` | [bark_brown_02](https://polyhaven.com/a/bark_brown_02) | Rob Tuytel | CC0 1.0 |
| `leafcards.webp`, `fallen.webp` | [shrub_03](https://polyhaven.com/a/shrub_03) | Rico Cilliers | CC0 1.0 |
| `conifer.webp` | [fir_tree_01](https://polyhaven.com/a/fir_tree_01) | Rob Tuytel, Rico Cilliers | CC0 1.0 |
| `sky.jpg`, `sky.bin` | [kloofendal_48d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal, Jarod Guest | CC0 1.0 |
| `understory.webp` | three plants cut from `assets/world/understory.webp` of [Fuji Drift](https://github.com/diffusionstudio/fuji-drift) (that project states the sheet was made with an image generator) | Diffusion Studio Inc. | MIT, see THIRD_PARTY_NOTICES.md |
| `skater.bin`, `skater_body*`, `skater_head*` | Male_Adult_20 from the [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), simplified skeleton, hoodie recoloured | Microsoft Corporation | MIT, see THIRD_PARTY_NOTICES.md |
| `clapboard*`, `metal*`, `cracks.webp`, `flowers.webp` | drawn by `scripts/build-art.py` and `scripts/drawn-art.py` | this project | same as the project |

Trees, grass, furniture, walls, the skateboard and the hills are built by the game's own code. The way grass blades and flowers are built and lit follows Fuji Drift; the files say so at the top.

| Library | Source | License |
|---|---|---|
| three.js | https://github.com/mrdoob/three.js | MIT |
| Rapier physics | https://github.com/dimforge/rapier.js | Apache-2.0 |
| lil-gui | https://github.com/georgealways/lil-gui | MIT |

## Map data

| Item | Source | License |
|---|---|---|
| Roads, paths, outlines, names | OpenStreetMap contributors, https://www.openstreetmap.org/copyright | ODbL 1.0. The game shows "Map data © OpenStreetMap contributors"; data made from it stays under ODbL |
| Ground heights, building heights, trees | USGS 3D Elevation Program, https://www.usgs.gov/3d-elevation-program | Public domain; credit USGS |
| Building outlines cross-check | MassGIS, https://www.mass.gov/orgs/massgis-bureau-of-geographic-information | Public; credit MassGIS |
| Curb lines, walk edges, field lines, steps, retaining walls | Campus Basemap Template, a PDF supplied by the owner | **Private use only.** In `tools/raw/basemap_surfaces.json.gz` and `tools/raw/steps.json.gz`, and in the game data built from them. Remove before sharing: see docs/MAP_REPORT.md |
| Building names, materials, colours | Pages listed for each building in `tools/campus_buildings.json` | Facts only; no pictures or drawings copied |
| Extra planting | Invented by `tools/planting.py` | This repository |

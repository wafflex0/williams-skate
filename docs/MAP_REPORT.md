# Campus map report

One unit is one metre. x is east, z is south, y is up. The origin is UTM 18N (647120 E, 4730480 N) at 215 m elevation, longitude -73.203409, latitude 42.712743. Coordinates below are "x, z".

## Sources

| Source | Date | Used for | Licence |
|---|---|---|---|
| OpenStreetMap, main API | extract taken for this project, December 2026 | roads, paths, building outlines, names of streets, crossings, one flight of steps, boundary | ODbL, credited in the game |
| USGS 3DEP 1 m ground model, MA_Western_B24 | flown April to May 2024 | all ground heights | public domain |
| USGS lidar points, MA_Western_B24 | 2024 | building heights and roofs, trees, on the main campus tile | public domain |
| USGS lidar points, QL2 | spring 2015 | the same outside that tile | public domain |
| MassGIS building structures | current service | cross-check of outlines, a few missing buildings | public, credit MassGIS |
| Williams campus map and property pages | read December 2026 | which building is which, wall and roof colours as facts | facts only, nothing copied |
| Williams Campus Plan, April 2023 | 2023 | boundary, cross-checks. Pages 29 to 42 show proposals and were not built | reference only |
| Campus Basemap Template (owner's PDF) | undated, about 2010 to 2013 | see "College basemap" | private use only |

Nothing came from Google Maps, Google Earth or Street View.

## Boundary, for your approval

![Boundary](map/boundary.png)

Red is the campus boundary: college land in OpenStreetMap, plus the public streets that cross it. Blue squares are the 46 tiles that load (301 ha). You can skate anywhere inside the tiles. Outside them are coarse hills you cannot reach.

## Hills

Game ground compared with the lidar ground model at every metre:

| Ground | Samples | Median error, cm | 95% within, cm | Largest, m |
|---|---|---|---|---|
| All | 2,758,678 | 0.9 | 4.7 | 2.92 |
| Pavement | 441,203 | 0.8 | 4.4 | 2.45 |
| Lawn | 1,854,691 | 0.8 | 3.6 | 0.51 |
| Steep banks | 462,784 | 1.9 | 8.0 | 2.92 |
| Beside walls and steps | 4,844 | 6.7 | 76.7 | 2.92 |

The goal was a median under 5 cm and 95% within 15 cm. All ground meets it; the strip beside walls and steps does not (95% within 77 cm), because there the game has an upright face and the 1 m ground model has a slope. Heights are not exaggerated. Only pavement is smoothed, along its own direction. The ground model itself has its own error, usually given as about 10 cm for this class of survey; that is not in these figures.

Cross-check with page 15 of the 2023 plan: the ground near the Heating Plant spans 197 to 210 m (plan label 203.0 m) and between Lawrence and Goodrich 204 to 217 m (plan label 215.2 m). The labels have no exact position, so this only shows they are compatible. Height range inside the boundary is 45 m.

**Street curbs are not upright.** The basemap draws 12.9 km of curb. Across it, the lidar shows a median step of 11 cm after allowing for slope (middle half 3 to 19 cm). The heights on both sides are in the ground, but the rise is spread over 1 to 2 m, with a flush stone strip on top. Only 89 traffic and parking islands have a real 14 cm curb you can grind.

## Staircases

![Staircases](map/stairs-map.png)

80 flights are built: 34 measured, 46 partly estimated. 78 more are listed below but **not** built. "Measured" describes position, direction, width and total rise. In every flight:

- Number of steps is an estimate: rise divided by 15 cm. No source shows single treads.
- **Handrails are guesses.** No source shows any. Flights of four steps or more get a pair, 76 cm high, marked `guess` in the code.
- Cheek walls are not built, since no source shows them.

156 of 160 stair ends meet the ground within 5 cm. The others: s22 Lansing Chapman Rink top 24 cm, s25 Goodrich Hall top 26 cm, s42 Clark Hall bottom 8 cm, s64 Weston Team Center top 6 cm.

56 retaining walls (1,196 m) are built with lidar heights at top and foot, and their tops can be ground. 35 are measured, 21 partly estimated.

### Built flights

| Id | Nearest building | x, z | Steps | Rise, m | Width, m | Confidence |
|---|---|---|---|---|---|---|
| s1 | Cole Field House | -62, -1231 | 24 | 3.60 | 1.8 | partly |
| s2 | ABC House | -242, 199 | 24 | 3.53 | 3.8 | partly |
| s3 | Spencer Studio Art Building | 205, 246 | 23 | 3.44 | 2.0 | measured |
| s4 | Fayerweather Hall | 70, 225 | 17 | 2.61 | 1.8 | partly |
| s5 | Fayerweather Hall | 64, 228 | 17 | 2.55 | 1.5 | measured |
| s6 | Lehman Hall | 27, -205 | 16 | 2.44 | 2.1 | measured |
| s7 | Gladden House | -367, -218 | 16 | 2.42 | 2.1 | measured |
| s8 | Carter House | -397, -204 | 15 | 2.22 | 3.7 | partly |
| s9 | Gladden House | -399, -223 | 14 | 2.11 | 2.8 | measured |
| s10 | Fayerweather Hall | 75, 196 | 14 | 2.06 | 2.1 | measured |
| s11 | Morgan Hall | -95, 52 | 13 | 2.00 | 2.5 | partly |
| s12 | Morgan Hall | -38, 102 | 13 | 1.93 | 3.4 | measured |
| s13 | Sewall House | 171, -140 | 12 | 1.86 | 1.7 | measured |
| s14 | Bryant House | -409, -133 | 12 | 1.79 | 3.6 | measured |
| s15 | Fayerweather Hall | 88, 216 | 12 | 1.77 | 3.4 | partly |
| s16 | Lansing Chapman Rink | 16, 283 | 12 | 1.73 | 2.5 | measured |
| s17 | Lansing Chapman Rink | -8, 275 | 11 | 1.65 | 1.3 | measured |
| s18 | Thompson Memorial Chapel | 57, 8 | 11 | 1.59 | 3.0 | measured |
| s19 | Chandler Athletic Center | 47, 241 | 10 | 1.54 | 5.1 | measured |
| s20 | Davis Center | -119, 209 | 9 | 1.41 | 1.7 | partly |
| s21 | Sears House | -252, -229 | 9 | 1.34 | 2.1 | measured |
| s22 | Lansing Chapman Rink | 68, 259 | 9 | 1.29 | 8.1 | partly |
| s23 | Sears House | -230, -244 | 9 | 1.29 | 1.7 | measured |
| s24 | Mears West | -226, -222 | 9 | 1.28 | 1.7 | measured |
| s25 | Goodrich Hall | 30, 107 | 8 | 1.24 | 2.1 | partly |
| s26 | Perry House | -407, 9 | 8 | 1.18 | 5.9 | partly |
| s27 | Clark Hall | -194, 50 | 8 | 1.15 | 3.8 | partly |
| s28 | Jesup Hall | -73, 128 | 8 | 1.15 | 8.4 | partly |
| s29 | Chapin Hall | -55, -152 | 8 | 1.14 | 22.1 | partly |
| s30 | Currier Hall | 173, 188 | 8 | 1.13 | 1.5 | measured |
| s31 | Oakley Center | -262, 569 | 7 | 1.11 | 3.0 | partly |
| s32 | The Log | -61, 326 | 7 | 1.09 | 8.9 | partly |
| s33 | Dodd Annex | 186, -275 | 7 | 1.03 | 2.1 | measured |
| s34 | Garfield House | -586, 68 | 7 | 1.01 | 1.9 | measured |
| s35 | Fitch House | 160, 190 | 7 | 1.00 | 2.1 | partly |
| s36 | Lasell Gymnasium and Simon Squash Center | -8, 137 | 7 | 1.00 | 2.5 | partly |
| s37 | Goodrich Hall | 56, 107 | 7 | 0.98 | 2.1 | measured |
| s38 | Class of 1937 House | -198, -165 | 6 | 0.96 | 2.5 | measured |
| s39 | Brooks House | -308, 72 | 6 | 0.96 | 7.2 | partly |
| s40 | Chandler Athletic Center | -44, 261 | 6 | 0.94 | 3.0 | partly |
| s41 | Schapiro Hall | -45, -107 | 6 | 0.91 | 2.1 | partly |
| s42 | Clark Hall | -190, 54 | 6 | 0.89 | 1.2 | partly |
| s43 | The Log | -66, 328 | 6 | 0.88 | 1.7 | measured |
| s44 | Spencer House | -290, 60 | 6 | 0.86 | 2.1 | measured |
| s45 | The Log | -14, 325 | 6 | 0.86 | 1.7 | partly |
| s46 | Oakley Center | -411, 676 | 5 | 0.80 | 4.2 | partly |
| s47 | Oakley Center | -280, 582 | 5 | 0.80 | 2.1 | partly |
| s48 | Brooks House | -319, 53 | 5 | 0.79 | 2.5 | partly |
| s49 | Parsons House | 110, -294 | 5 | 0.78 | 8.9 | partly |
| s50 | The Log | -48, 260 | 5 | 0.75 | 5.5 | partly |
| s51 | Class of 1937 House | -229, -175 | 5 | 0.75 | 3.0 | measured |
| s52 | Brooks House | -321, 52 | 5 | 0.74 | 1.7 | partly |
| s53 | Greylock Hall | -323, -154 | 5 | 0.73 | 12.7 | measured |
| s54 | Prospect House | 118, 226 | 5 | 0.71 | 3.0 | measured |
| s55 | Clark Hall | -191, 57 | 4 | 0.66 | 5.5 | partly |
| s56 | Mission Park | 58, -436 | 4 | 0.63 | 2.8 | partly |
| s57 | Brooks House | -323, 52 | 4 | 0.62 | 1.2 | partly |
| s58 | Jesup Hall | -148, 138 | 4 | 0.62 | 11.4 | measured |
| s59 | President's House | -134, 14 | 4 | 0.62 | 4.2 | partly |
| s60 | Mission Park | 55, -434 | 4 | 0.62 | 3.0 | partly |
| s61 | Class of 1937 House | -222, -172 | 4 | 0.61 | 2.5 | measured |
| s62 | First Congregational Church | -66, -29 | 4 | 0.59 | 1.3 | measured |
| s63 | Hunt Tennis Center | 207, -416 | 4 | 0.58 | 1.3 | measured |
| s64 | Weston Team Center | 221, 757 | 4 | 0.54 | 5.7 | partly |
| s65 | Lawrence Hall (Williams College Museum of Art) | 67, 151 | 4 | 0.54 | 3.4 | partly |
| s66 | The Log | -10, 325 | 3 | 0.52 | 2.5 | partly |
| s67 | Carter House | -415, -181 | 3 | 0.51 | 5.0 | partly |
| s68 | Weston Team Center | 185, 755 | 3 | 0.51 | 5.2 | partly |
| s69 | Hunt Tennis Center | 205, -421 | 3 | 0.51 | 1.3 | measured |
| s70 | Mears West | -223, -222 | 3 | 0.52 | 1.7 | measured |
| s71 | Greylock Hall | -326, -170 | 3 | 0.50 | 1.1 | partly |
| s72 | Droppers House | -253, -85 | 3 | 0.45 | 1.7 | measured |
| s73 | Prospect House | 131, 231 | 3 | 0.43 | 3.0 | partly |
| s74 | Thompson Health Center | -371, 303 | 3 | 0.42 | 6.0 | measured |
| s75 | Mears West | -214, -236 | 3 | 0.41 | 2.5 | partly |
| s76 | Lansing Chapman Rink | -8, 320 | 3 | 0.41 | 5.5 | partly |
| s77 | Horn Hall | -426, 158 | 2 | 0.37 | 3.0 | partly |
| s78 | Weston Team Center | 165, 755 | 2 | 0.35 | 2.6 | partly |
| s79 | Weston Team Center | 179, 755 | 2 | 0.33 | 5.2 | partly |
| s80 | Goodrich Hall | 47, 104 | 2 | 0.32 | 5.1 | partly |

### Not built, please check

| Id | Nearest building | x, z | Rise, m | Why it is uncertain |
|---|---|---|---|---|
| u1 | Faculty Art Studios | 148, 307 | 2.93 | lidar rise 2.93 m, 5.2 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; surface as bright as grass in the lidar |
| u2 | Currier Hall | 170, 181 | 2.54 | lidar rise 2.54 m, 14.6 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u3 | Driscoll Dining Hall | 147, 240 | 2.51 | lidar rise 2.51 m, 24.6 times steeper than beyond its ends; box drawn with a small opening; surface as bright as grass in the lidar |
| u4 | Mission Park | 13, -417 | 2.24 | path drops 2.24 m in 2.5 m in the lidar, but no source shows steps |
| u5 | Spencer Studio Art Building | 231, 223 | 2.10 | lidar rise 2.10 m, 122.4 times steeper than beyond its ends; tread depth 0.06 m is unusual |
| u6 | Goodrich Hall | 30, 114 | 2.09 | lidar rise 2.09 m, 43.5 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.16 m is unusual; surface as bright as grass in the lidar |
| u7 | Currier Hall | 160, 181 | 2.08 | lidar rise 2.08 m, 29.4 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; surface as bright as grass in the lidar |
| u8 | Spencer Studio Art Building | 233, 217 | 2.05 | lidar rise 2.05 m, 121.9 times steeper than beyond its ends; tread depth 0.06 m is unusual |
| u9 | Faculty Art Studios | 154, 305 | 1.80 | lidar rise 1.80 m, 26.2 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.08 m is unusual |
| u10 | Spencer Studio Art Building | 231, 232 | 1.79 | lidar rise 1.79 m, 15.6 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u11 | Spencer Studio Art Building | 228, 231 | 1.72 | lidar rise 1.71 m, 34.7 times steeper than beyond its ends; tread depth 0.07 m is unusual |
| u12 | Spencer Studio Art Building | 235, 240 | 1.59 | lidar rise 1.59 m, 62.5 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.12 m is unusual; surface as bright as grass in the lidar |
| u13 | Faculty Art Studios | 152, 310 | 1.50 | lidar rise 1.50 m, 6.1 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u14 | Faculty Art Studios | 140, 311 | 1.37 | lidar rise 1.37 m, 32.6 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; tread depth 0.13 m is unusual |
| u15 | Goodrich Hall | 32, 117 | 1.35 | lidar rise 1.35 m, 14.6 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in; tread depth 0.14 m is unusual |
| u16 | Currier Hall | 169, 190 | 1.28 | lidar rise 1.28 m, 0.7 times steeper than beyond its ends; tread depth 0.68 m is unusual; ground beyond is steep too |
| u17 | Currier Hall | 215, 180 | 1.28 | lidar rise 1.28 m, 46.3 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.15 m is unusual |
| u18 | Class of 1966 Environmental Center | 102, -169 | 1.25 | path drops 1.24 m in 2.5 m in the lidar, but no source shows steps |
| u19 | Faculty Art Studios | 140, 309 | 1.23 | lidar rise 1.23 m, 0.6 times steeper than beyond its ends; ground beyond is steep too |
| u20 | Faculty Art Studios | 144, 312 | 1.22 | lidar rise 1.22 m, 33.1 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.19 m is unusual |
| u21 | Thompson Memorial Chapel | 67, -11 | 1.19 | path drops 1.19 m in 2.5 m in the lidar, but no source shows steps |
| u22 | Spencer Studio Art Building | 241, 242 | 1.15 | lidar rise 1.15 m, 35.2 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.16 m is unusual |
| u23 | Smith-Rudnick Building | -41, 113 | 1.10 | lidar rise 1.10 m, 5.0 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; surface as bright as grass in the lidar |
| u24 | Chapin Hall | -59, -181 | 1.09 | lidar rise 1.09 m, 3.6 times steeper than beyond its ends; box drawn with a small opening; surface as bright as grass in the lidar |
| u25 | Morgan Hall | -91, 54 | 1.05 | lidar rise 1.05 m, 10.9 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; tread depth 0.55 m is unusual; surface as bright as grass in the lidar |
| u26 | Williams Inn | -146, 435 | 1.04 | path drops 1.04 m in 2.5 m in the lidar, but no source shows steps |
| u27 | Wachenheim Science Center | -245, 128 | 1.02 | lidar rise 1.02 m, 1.2 times steeper than beyond its ends; ends at a building, where lidar ground is filled in; drawn before the building beside it was finished; ground beyond is steep too |
| u28 | The Log | -62, 329 | 1.00 | lidar rise 1.00 m, 16.6 times steeper than beyond its ends; wraps round a porch; only the front is used; tread depth 0.21 m is unusual |
| u29 | Williams Bookstore | -133, 310 | 0.99 | lidar rise 0.99 m, 1.6 times steeper than beyond its ends; drawn before the building beside it was finished; ground beyond is steep too; surface as bright as grass in the lidar |
| u30 | Fayerweather Hall | 67, 226 | 0.96 | lidar rise 0.96 m, 1.3 times steeper than beyond its ends; box drawn with a small opening; ground beyond is steep too |
| u31 | Fayerweather Hall | 72, 223 | 0.96 | lidar rise 0.96 m, 1.3 times steeper than beyond its ends; box drawn with a small opening; ground beyond is steep too |
| u32 | Agard House | -925, 730 | 0.94 | lidar rise 0.94 m; width not mapped |
| u33 | Bernhard Music Center | -37, -151 | 0.92 | path drops 0.92 m in 2.5 m in the lidar, but no source shows steps |
| u34 | Rice House (Davis Center) | -116, 198 | 0.91 | path drops 0.91 m in 2.5 m in the lidar, but no source shows steps |
| u35 | Sawyer Library and Stetson Hall | 79, -73 | 0.91 | lidar rise 0.91 m, 31.8 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in; drawn before the building beside it was finished; surface as bright as grass in the lidar |
| u36 | Sawyer Library and Stetson Hall | 136, -51 | 0.90 | path drops 0.90 m in 2.5 m in the lidar, but no source shows steps |
| u37 | Rice House (Davis Center) | -136, 185 | 0.89 | lidar rise 0.89 m, 8.8 times steeper than beyond its ends; drawn before the building beside it was finished; surface as bright as grass in the lidar |
| u38 | Jesup Hall | -73, 135 | 0.88 | lidar rise 0.88 m, 2.8 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in |
| u39 | Dodd Annex | 187, -277 | 0.86 | lidar rise 0.86 m, 10.2 times steeper than beyond its ends; wraps round a porch; only the front is used; tread depth 0.70 m is unusual |
| u40 | Clark Hall | -208, 64 | 0.84 | lidar rise 0.84 m, 11.4 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in; tread depth 0.61 m is unusual; drawn before the building beside it was finished; surface as bright as grass in the lidar |
| u41 | Morgan Hall | -80, 105 | 0.83 | path drops 0.83 m in 2.5 m in the lidar, but no source shows steps |
| u42 | Rice House (Davis Center) | -122, 183 | 0.82 | lidar rise 0.82 m, 10.8 times steeper than beyond its ends; tread depth 0.76 m is unusual; drawn before the building beside it was finished; surface as bright as grass in the lidar |
| u43 | Hopkins Hall | 42, -32 | 0.82 | path drops 0.82 m in 2.5 m in the lidar, but no source shows steps |
| u44 | Mears West | -214, -224 | 0.82 | path drops 0.82 m in 2.5 m in the lidar, but no source shows steps |
| u45 | Wachenheim Science Center | -243, 128 | 0.81 | lidar rise 0.81 m, 4.7 times steeper than beyond its ends; drawn before the building beside it was finished; surface as bright as grass in the lidar |
| u46 | Hopkins Hall | 32, -34 | 0.77 | path drops 0.78 m in 2.5 m in the lidar, but no source shows steps |
| u47 | Rice House (Davis Center) | -144, 197 | 0.77 | path drops 0.77 m in 2.5 m in the lidar, but no source shows steps |
| u48 | Wood House | -479, -24 | 0.77 | lidar rise 0.77 m, 5.9 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in; tread depth 0.69 m is unusual |
| u49 | Sears House | -250, -228 | 0.76 | lidar rise 0.76 m, 1.1 times steeper than beyond its ends; ground beyond is steep too |
| u50 | Paresky Student Center | -174, -123 | 0.75 | path drops 0.75 m in 2.5 m in the lidar, but no source shows steps |
| u51 | Thompson Memorial Chapel | 55, 7 | 0.72 | lidar rise 0.72 m, 12.4 times steeper than beyond its ends; box drawn with a small opening; probably the landing of the flight beside it |
| u52 | Weston Hall | -359, 2 | 0.72 | path drops 0.72 m in 2.5 m in the lidar, but no source shows steps |
| u53 | 35-41 Park Street | -181, -92 | 0.70 | lidar rise 0.70 m, 15.1 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u54 | Greylock Hall | -320, -165 | 0.69 | lidar rise 0.69 m, 11.8 times steeper than beyond its ends; wraps round a porch; only the front is used; tread depth 0.59 m is unusual |
| u55 | 35-41 Park Street | -204, -124 | 0.68 | lidar rise 0.68 m, 39.4 times steeper than beyond its ends; tread depth 0.17 m is unusual |
| u56 | Thompson Health Center | -381, 286 | 0.65 | lidar rise 0.65 m, 11.0 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; tread depth 0.74 m is unusual; surface as bright as grass in the lidar |
| u57 | Heating Plant | 75, 329 | 0.62 | lidar rise 0.61 m, 17.1 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u58 | Hollander Hall | 45, -152 | 0.58 | lidar rise 0.58 m, 4.3 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in |
| u59 | First Congregational Church | -59, 4 | 0.55 | lidar rise 0.55 m, 7.6 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u60 | Carter House | -382, -187 | 0.53 | lidar rise 0.53 m, 25.6 times steeper than beyond its ends; wraps round a porch; only the front is used |
| u61 | Mears West | -210, -235 | 0.52 | lidar rise 0.52 m, 2.5 times steeper than beyond its ends; tread depth 0.85 m is unusual; ground beyond is steep too; surface as bright as grass in the lidar |
| u62 | Mission Park | 65, -443 | 0.50 | lidar rise 0.50 m, 11.0 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u63 | Driscoll Dining Hall | 156, 240 | 0.49 | lidar rise 0.49 m, 11.4 times steeper than beyond its ends; tread depth 0.72 m is unusual; surface as bright as grass in the lidar |
| u64 | Schapiro Hall | -51, -98 | 0.47 | lidar rise 0.47 m, 5.4 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening |
| u65 | Fayerweather Hall | 84, 214 | 0.46 | lidar rise 0.46 m, 13.8 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in; tread depth 0.56 m is unusual |
| u66 | The Log | -54, 258 | 0.46 | lidar rise 0.46 m, 13.5 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; tread depth 0.57 m is unusual |
| u67 | Facilities Service Building | 106, 484 | 0.44 | lidar rise 0.44 m, 16.0 times steeper than beyond its ends; wraps round a porch; only the front is used; box drawn with a small opening; surface as bright as grass in the lidar |
| u68 | Horn Hall | -389, 191 | 0.44 | lidar rise 0.44 m, 13.1 times steeper than beyond its ends; box drawn with a small opening; tread depth 0.56 m is unusual; drawn before the building beside it was finished |
| u69 | '62 Center for Theatre and Dance | -308, -66 | 0.44 | lidar rise 0.44 m, 11.3 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in |
| u70 | Class of 1937 House | -191, -179 | 0.42 | lidar rise 0.42 m, 13.9 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in |
| u71 | Chadbourne House | -384, 119 | 0.41 | lidar rise 0.41 m, 4.7 times steeper than beyond its ends; box drawn with a small opening; drawn before the building beside it was finished; surface as bright as grass in the lidar |
| u72 | Chadbourne House | -421, 137 | 0.39 | lidar rise 0.39 m, 29.4 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in |
| u73 | Jesup Hall | -76, 174 | 0.35 | lidar rise 0.35 m, 2.4 times steeper than beyond its ends; ends at a building, where lidar ground is filled in; tread depth 0.84 m is unusual; ground beyond is steep too |
| u74 | Clark Hall | -202, 65 | 0.34 | lidar rise 0.34 m, 2.2 times steeper than beyond its ends; box drawn with a small opening; ends at a building, where lidar ground is filled in; tread depth 0.71 m is unusual; drawn before the building beside it was finished; ground beyond is steep too |
| u75 | Facilities Barn | 352, -550 | 0.30 | lidar rise 0.30 m, 23.5 times steeper than beyond its ends; box drawn with a small opening; surface as bright as grass in the lidar |
| u76 | Chadbourne House | -383, 116 | 0.30 | lidar rise 0.30 m, 3.2 times steeper than beyond its ends; box drawn with a small opening; surface as bright as grass in the lidar |
| u77 | Jesup Hall | -74, 130 | 0.30 | lidar rise 0.30 m, 3.6 times steeper than beyond its ends; wraps round a porch; only the front is used; tread depth 0.56 m is unusual |
| u78 | Jenness House | -171, 260 | 0.29 | lidar rise 0.29 m, 11.4 times steeper than beyond its ends; tread depth 0.63 m is unusual; drawn before the building beside it was finished; surface as bright as grass in the lidar |

### Possible walls or loading docks

Ground steeper than soil normally stands, with no wall drawn in any source. The ground has its measured shape there, which can look jagged. The worst is beside flight s2 at Hopper Science Center.

| Nearest building | x, z | Length, m | Height, m |
|---|---|---|---|
| Spencer Studio Art Building | 222, 302 | 34.5 | 6.3 |
| Facilities Barn | 1012, -804 | 76.6 | 2.7 |
| Hopper Science Center | -234, 214 | 27.8 | 5.4 |
| Goodrich Hall | 34, 148 | 23.5 | 5.0 |
| Facilities Barn | 980, -857 | 31.8 | 2.3 |
| Cole Field House | 834, -1080 | 29.0 | 2.4 |
| Facilities Barn | 964, -893 | 26.1 | 1.8 |
| Cole Field House | 656, -1230 | 19.2 | 2.0 |
| Human Resources / B&L Building | -25, 436 | 18.4 | 2.0 |
| Chandler Athletic Center | 44, 242 | 10.4 | 2.4 |
| Cole Field House | 630, -1242 | 11.2 | 1.9 |
| Cole Field House | 247, -1187 | 9.5 | 1.9 |
| Cole Field House | 642, -1238 | 6.4 | 2.6 |
| Currier Hall | 168, 144 | 3.2 | 3.8 |
| Facilities Barn | 1042, -759 | 9.4 | 1.2 |
| Hollander Hall | 46, -134 | 5.0 | 2.2 |
| Cole Field House | 196, -1217 | 9.9 | 1.1 |
| Williams Inn | -168, 404 | 10.4 | 1.0 |
| Cole Field House | 216, -1204 | 8.6 | 1.2 |
| Facilities Barn | 954, -910 | 7.2 | 1.3 |
| Cole Field House | 682, -1210 | 6.7 | 1.2 |
| Facilities Barn | 626, -584 | 4.5 | 1.5 |
| Cole Field House | 48, -758 | 4.2 | 1.5 |
| Faculty Art Studios | 135, 306 | 3.6 | 1.7 |
| Paresky Student Center | -170, -124 | 4.1 | 1.5 |
| Facilities Barn | 973, -874 | 3.2 | 1.6 |
| Williams Inn | -156, 411 | 3.2 | 1.0 |

## Buildings

676 buildings in the tiles, 144 of them college buildings, 103 with a name.

| Height from | College | All |
|---|---|---|
| lidar 2024 | 125 | 402 |
| lidar 2015 | 14 | 263 |
| estimate | 4 | 10 |
| published | 1 | 1 |

Outlines are true positions fitted to the lidar one by one; checked distances between well-known buildings are within 5 m, not better. Wall material has evidence for 74 of 144 college buildings; the rest are guesses. Doors are guesses too (the wall nearest a path), and portico sizes are not measured. Windows are generic.

Later pass over the ordinary buildings: roof colours come from the 2025 aerial photograph (tools/roofcolour.py), single walls were moved to where the lidar roof ends, tree crowns were taken off roofs, buildings that are gone in the photograph were removed and newer wings added. The hand decisions, each with its reason, are in tools/campus_buildings.json: `gone`, `built`, `wings`, `angled`, `added`, and `look` for college buildings. Half of all ordinary buildings lie within 0.11 m of the lidar, 95% within 0.24 m (median over the roof). House wall colours in town, shutters, shop windows and awnings are typical, not known.

| Landmark | x, z | Roof top, m | With chimneys and spires, m | Height from | Identified by |
|---|---|---|---|---|---|
| Thompson Memorial Chapel | 78, 10 | 37.7 | 37.7 | lidar 2024 | college map label |
| Hopkins Hall | 31, -6 | 22.8 | 24.1 | lidar 2024 | college map label |
| Griffin Hall | 129, 35 | 17.5 | 17.5 | lidar 2024 | college map label |
| Chapin Hall | -47, -178 | 17.4 | 18.7 | lidar 2024 | college map label |
| Paresky Student Center | -130, -113 | 12.9 | 14.4 | lidar 2024 | college map label |
| Sawyer Library and Stetson Hall | 112, -91 | 25.0 | 26.2 | lidar 2024 | college map label |
| '62 Center for Theatre and Dance | -308, -125 | 24.1 | 24.1 | lidar 2024 | college map label |
| Lawrence Hall (Williams College Museum of Art) | 56, 182 | 14.6 | 15.0 | lidar 2024 | college map label |
| Goodrich Hall | 42, 123 | 16.7 | 16.7 | lidar 2024 | college map label |
| Lasell Gymnasium and Simon Squash Center | 9, 138 | 19.1 | 24.1 | lidar 2024 | college map label |
| Morley Science Labs, Schow Science Library and Thompson Labs | -196, 161 | 19.6 | 23.5 | lidar 2024 | college map label |
| Mission Park | 19, -432 | 13.2 | 14.5 | lidar 2024 | college map label |
| President's House | -142, -36 | 10.9 | 13.1 | lidar 2024 | college map label |
| First Congregational Church | -49, -28 | 14.2 | 34.0 | lidar 2024 | college map label |
| Prospect House | 114, 240 | 17.9 | 21.3 | lidar 2024 | college map label |
| Hopkins Observatory | 142, 135 | 10.4 | 10.8 | lidar 2024 | college map label |
| New Williams College Museum of Art (under construction) | -580, -190 | 12.8 | 12.8 | published | college map label |

### Mismatches

- Height is an estimate for 140 Church Street, an unnamed building at (349, -607), Facilities Barn and Multipurpose Recreation Center (10 m guess). The lidar gave no usable height for them, and none is published in the pages read.
- Roof shapes fit poorly at the Williams Inn and Davis Center.
- In older data but gone from the lidar: 26 Walden Street (Chandler House), 41 and 25 Stetson Court, two sheds. Hardy House and Towne Field House were removed on published evidence.
- The new Museum of Art was under construction in the sources; its height is the published 42 ft.
- Chapel tower: the 2023 plan's section suggests about 43 m, the lidar says 37.7 m. The game uses the lidar.

## Questions for the owner

1. Is the red boundary right?
2. Which of the uncertain steps are real? Photos of the Berkshire Quad, Spencer Studio Art Building and Faculty Art Studios sides would settle the most.
3. Steps at the Route 2 crossings: only s59 (x -134, z 14) has evidence. None was found by West College or First Church. Are there others?
4. Where are there handrails, and how many steps do the main flights have? Photos from the side are enough.
5. Are 26 Walden Street, 41 Stetson Court and 25 Stetson Court gone?
6. Science Quad: what holds up the bank beside the long flight at Hopper (x -240, z 205)?
7. College buildings without a name: (464, -621) 1837 m²; (-54, 293) 456 m²; (-204, -142) 405 m²; (116, 327) 343 m²; (-109, 618) 310 m²; (10, -506) 290 m²; (-246, 355) 268 m²; (-504, 69) 256 m²; (188, -807) 255 m²; (-239, -154) 250 m²; (-537, 172) 238 m²; (-513, 98) 220 m²; (-464, 73) 219 m²; (-466, 36) 196 m²; (349, -607) 184 m²; (-74, 340) 160 m².

## College basemap

The template is older than several buildings, so it never overrides lidar or current OpenStreetMap. It gave curb lines and walk edges where the 2024 lidar still confirms them, painted sports lines, 79 of 80 flights and all 56 walls. Its position error against buildings is 0.5 m (median) after alignment.

It is for private use. **Before sharing the game**, delete `tools/raw/basemap_surfaces.json.gz` and `tools/raw/steps.json.gz`, run `python tools/fetch.py` and `python tools/build.py`, and replace the pictures in `docs/map`. Also remove both files from the git history. The scripts are written to fall back to OpenStreetMap and lidar, but that rebuild has not been tried. It would lose every wall and flight, including the one from OpenStreetMap.

## Planting (invented)

`src/world/data/planting.json.gz` is artistic, not mapped. Delete it or open the game with `?planting=off`.

```
{ artistic: true, note, classes, tiles: { "tx,tz": {
  areas: [{ class, rank, p: [[x, z], ...] }],      // class: verge, foundation, bed, hedge
  trees: [{ x, y, z, height, kind, rank }] } } }  // the "extraTree" class
```

**Kept off the ways.** When the campus loads, `src/campus/clearance.ts` checks every tree and bush: nothing hangs lower than 3.2 m over paving or within 0.4 m of it, and no trunk stands on it. A tree in the way loses its low branches, gets a narrower crown, moves up to 2 m, or goes, in that order; big conifers over more than a third paving go at once. This follows changes of the paving by itself. `src/world/falseTrees.json` lists roof edges, masts and the flagpole that the lidar search took for trees. `src/world/objects.ts` holds marble blocks, stone eyes and lamp posts in their real places, with the evidence.

Rank 1 is beside main paths and matters most; drop 3 first. Counts: 3,261 verge, 1,419 foundation, 539 extraTree, 229 bed, 48 hedge. It keeps clear of pavement, junctions, crossings, stairs with run-up and landing, walls, islands, sports fields and landmark fronts. Only hedges and tree trunks can be hit. Code gets it as `level.planting` and `level.extraTrees`.

## Drawing cost

Counted under software rendering, so there is **no frame rate here**. "World" is ground, streets, buildings, steps and walls. "Everything" adds placeholder trees, planting, sky, skater and shadows.

| Start place | World draws | World triangles | All draws | All triangles |
|---|---|---|---|---|
| Thompson Chapel | 93 | 524,931 | 239 | 1,103,147 |
| Berkshire Quad | 108 | 448,724 | 296 | 1,494,905 |
| Paresky and Chapin | 67 | 352,361 | 211 | 921,605 |
| Science Quad | 121 | 476,837 | 331 | 1,689,303 |
| Spring Street | 75 | 479,948 | 196 | 871,985 |

The goal was about 100 draws and 400,000 triangles. Only Paresky and Chapin meets both. Everything is built and uploaded during the loading screen; the window gets a `tile` event `{ what: 'build' | 'upload', tile, ms }` for each piece.

Committed map data: 7.9 MB in `src/world/data`, 0.7 MB in `tools/raw`. The single-file build is 15.8 MB.

## How the code fits together

- `Level` in `src/level.ts` is all that physics, skater and scene know: start, `spots`, rails, gaps, `ground`, `meshes`, `posts`, `scenery`, `warm`. `loadCampus(read, onProgress?, plants?)` returns one, with `campus`, `trees`, `planting` and `extraTrees` added.
- `level.ground.heightAt(x, z)`, `surfaceAt`, `greenAt` (lawn, rough, sportsField, gardenBed, woodland).
- `worldMaterial(kind)` in `src/world/materials.ts` is the only place that makes materials for the world, apart from the distant ground sheet. UVs are in metres. `brickWall`, `stoneWall`, `clapboard`, `slateRoof`, `flatRoof`, `trim`, `paint` and `farBuilding` multiply a linear vertex colour, so keep their base colour near white.
- `level.trees` is every real tree from the lidar (14,282); broadleaf or conifer is a guess.
- `BuildingData.look` holds colours and features with their evidence, from `tools/campus_buildings.json`.
- A tile changes to its simple version 270 m from its centre.
- The test park is still at `?level=park`, for tests only.

Rebuild: `pip install -r tools/requirements.txt`, then in `tools`: `fetch.py`, `rasters.py`, `buildings.py`, `build.py`. `stairs.py` and `basemap.py` need the owner's PDF line work. `drawmap.py OUTDIR` redraws the two pictures above.

## Unfinished

- Upright street curbs, and the four stair ends listed above.
- Benches: OpenStreetMap has 13 in the area, none in the central quads and none with a size. Not built.
- Loading docks: none is identified in any source.
- Trees, windows and doors are placeholders.

## Ground from the 2025 aerial photo
MassGIS 2025, 15 cm with near infrared; credit "MassGIS". Order of trust: photo, lidar for heights, OpenStreetMap, old base map.

| File in tools | What it does |
|---|---|
| `ortho.py` | Finds paving in the photo and writes `raw/ortho_traced.json` where it differs from the older sources. Needs the photo (`ORTHO`) and contourpy |
| `raw/ortho_edits.json` | Corrections by hand, one per line with square and note; also crossings, rough parking rows, marble blocks, steps that are not there |
| `ortho_marks.py` | Fits bays and centre lines to the photo, writes `raw/ortho_marks.json` |
| `ortho_edits.py` | Applies both lists inside `build.py`. The photo is not needed for that |
| `ortho_check.py` | Compares game and photo, paved or green, one point per metre |

Rebuild: `python tools/buildings.py && python tools/build.py`. The trace only has to be made again for a newer photo.

Largest faults found, by 100 m square (all 88 squares of 150 m were looked at):

| Place | Was | Now |
|---|---|---|
| Rock garden by Chapin | lawn and a guessed flight of steps | stone walk, mulch, stone dust, 40 marble blocks |
| Lot behind the church | wrong islands | islands, bays |
| Hopper | grass | paved ring, garden, curved walks |
| Currier Quad | crossing paths that are gone | lawn |
| Weston Field | grass | running track, runway, stands, paths |
| Tennis and basketball courts | lawn or bare asphalt | painted courts with lines |
| Bike path, Park Street sidewalk | drawn twice or 8 m off | one path in its place |
| Cole Field | grass | clay infields, warning tracks, pond |
| Museum and fieldhouse sites | lawn | bare earth, as in spring 2025 |

Not done: street curbs stay flush. Heights are on a one-metre grid, so an upright 12 cm curb needs its own solid along 13 km of edge, and that was not built or tested.

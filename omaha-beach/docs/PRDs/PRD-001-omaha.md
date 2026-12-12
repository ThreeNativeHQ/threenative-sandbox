# Omaha Beach
Status: In progress

Play a field runner on 6 June 1944. Cross the surf to collect dispatches and reach the bluff before time runs out.

- [x] Render the beach and its fleet with Poly Haven materials through ThreeNative.
- [x] Connect movement, objectives, timing, overview and replay to the playable scene.
- [x] Check both outcomes, build and inspect the landing and bluff views.
- [x] Compare Ranger, scanned shoreline and bunker frames against both references with an independent visual judge.
- [x] Verify recovery, rescue reward, camera zoom, AI activity, damage and replay.
- [ ] Sustain 60 FPS during play and check the slow frames.
- [ ] Match the new sleeve and bare hand reference and pass the visual quality review.

The headed WebGPU mission passed delivery, timeout, replay, rescue, pause and zoom on capture 42. All 12 simulation and placement tests and the production build passed. The independent visual review improved from 7/10 at capture 34 to 8/10 at capture 42. The cuff and hand stay connected across three tested poses. Palm creases and wet sand detail remain below the supplied references.

Uncapped Chrome WebGPU on an RTX 2080 at 1440 × 810 in a private virtual display. Each camera was sampled for 4.1 seconds, including one moving sprint per run. Other native GPU jobs were active. These are browser callback rates with new renders, not monitor refresh measurements.

|View|FPS with CPU profiling|FPS timing A|FPS timing B|p95 interval B (ms)|
|---|---:|---:|---:|---:|
|surf|60.2|55.1|60.5|52.2|
|sprint|55.8|54.1|62.8|50.7|
|overview|39.2|56.4|51.5|62.0|
|hill|34.5|69.9|60.2|57.9|
|post|44.1|80.7|65.3|51.8|

The initial duplicate scene submitted 21.25 million triangles and 1,549 draws. The latest profiled surf averaged 3.34 million and 433. Distant landing craft dropped from 25,184 to 3,531 triangles each, escorts from 22,887 to 3,743. The 60 FPS target remains open.

## Live camera and expanded map

The first-person root drifted by 113 mm under sprint with draw-time camera interpolation. The frozen test had missed this. Parenting the animated group to the camera and interpolating the carry and socket removed the mismatch. The live profile now checks for drift over 0.1 mm. Capture 45 passed both outcomes, rescue and zoom. All six profile views stayed under 0.000001 mm of drift. Frame times still exceed budget.

- [x] Eliminate hand flicker in live walking and sprinting.
- [x] Connect the landing, lookout, inland lanes and villages, with checkpoints.
- [ ] Resolve open scans and floating props, review all supplied assets.
- [ ] Verify actor animation variety and consistent effects and sound in play.

## Inland relay

Capture 49 passed the eight-objective keyboard route, survey, church signal, timeout, restart and pause on NVIDIA WebGPU. The 17 tests include checkpoints, combat states, rock closure and terrain interpolation. The production build passed with third-party export warnings. Live audio produced a peak of 0.382 with active surf, distant battle, water, boots and radio. The optional local sound set used 121 ElevenLabs credits. The alternate uniform plays its own eight retargeted clips. The first blast revision removed white clipping but the closest flash still forms a circle. Whole-map grounding and sustained frame time remain open.

## Village patrols and smoke

Six patrols now move across the three inland villages. Both local rigs pass boot-height tests through all eight states. The countdown ends on the correct 60 Hz tick, and each checkpoint gives the same deadline on first arrival and retry. All 21 tests and the production build pass. The README lists the 18 supplied sources in use and the reasons for setting 12 aside.

A fresh visual review passed the 23 landing-view blast frames from ticks 858–880. Smoke cuts through the initial flame, and the white disc is gone. Secondary flames now fade in for the first 62.5 ms. Arm drift and scan edge checks do not cover every asset from every viewpoint. The game remains below its frame-pacing target. A control with the scene and HUD hidden and zero draw calls measured 20.4 and 35.1 ms p95 in the same virtual display.

## Interleaved frame timings

Chrome timing-only runs 50, 52, 53, 54 alternated original and reduced shrub bark (524 and 180 triangles). Each column is the mean of two runs, including the per-run p95s. The original-geometry control in 53 used the same browser route with the earlier GLB. The host also ran independent GPU and compiler jobs. The reduced village averaged 619,086 fewer triangles. Large timing variance prevents attributing the FPS changes to geometry. The last of these runs averaged at least 60 FPS in 2 of 9 views. None reached 16.67 ms p95.

| View | Original FPS | Reduced FPS | Original p95 ms | Reduced p95 ms | Original triangles | Reduced triangles |
|---|---:|---:|---:|---:|---:|---:|
| surf | 67.3 | 65.6 | 51.7 | 40.1 | 2826122 | 2850844 |
| walk | 70.0 | 68.6 | 41.8 | 37.1 | 2840114 | 2850546 |
| sprint | 68.0 | 53.8 | 46.0 | 54.9 | 2708648 | 2782328 |
| overview | 61.9 | 24.0 | 37.7 | 127.2 | 4501290 | 4266828 |
| hill | 71.5 | 43.0 | 45.5 | 68.5 | 2676505 | 2797382 |
| post | 45.1 | 47.4 | 87.0 | 61.9 | 4812726 | 4251802 |
| lookout | 45.2 | 50.5 | 63.7 | 49.2 | 3856842 | 3751899 |
| village | 47.5 | 76.6 | 62.5 | 44.9 | 3235142 | 2616056 |
| church | 49.8 | 60.3 | 89.2 | 59.6 | 2537904 | 2212435 |

## Character interaction

The survey path exceeded a 0.5 grade at x = 19.5. A continuous bank now joins the radio terrace and bluff, tested at three offsets every half metre. Capture 55 passed the mission. Actor avoidance originally failed at the rock vertex (26.34, −57.93). A footprint now uses the elevated part of each rotated and embedded boulder. Probes of high vertices and 60 simulated seconds of patrols pass. The check covers live actors. The ragdoll uses terrain contact, so a falling limb can still enter another prop.

Capture 56 passed keyboard delivery, timeout, restart and pause with the revised movement, camera cadence, initial village textures and falling rigs enabled. The local game references MCP was queried for ground acceleration and camera bob. Movement uses speed-limited changes and the camera now shares a distance-based clock with footsteps. The README credits both pinned cards.

## Village and survey review

The first church roof showed pale bars. The new slate projection and glazing were reviewed from six angles. Street props share movement footprints, including the carts, wells and churchyard. A placement test caught an overlapping woodpile. Four shallow draws, curved field boundaries and clustered houses connect the three settlements. The overview shows eight sectors on a compressed playable map. Its contours use the actual game terrain. It is an interpretation of the references, not a historical survey.

Capture 63 completed the eight-objective keyboard route and saved 37 frames. A separate checkpoint probe reached z −96.97 through the first post. Collision now includes the table and bunker and the probe passes. Removing the normal component of blocked movement allows immediate reversal while retaining sliding, informed by the ThreeNative reference for Descent 3, revision f5ba8c2379dbf955a4d1578a4988e2253221af5e, physics/physics.cpp.

Browser instrumentation saw three running wind sources of 8.392 seconds and three gravel step events of 0.377 seconds in the village. Clip starts verify playback, while subjective balance still needs listening. The local tests passed 32/32 before the last foliage pass.

## Furnished homes and roof fires

Walk through the open doors in Saint-Laurent and Colleville to inspect the furnished ground floors. The two burning roofs belong to separate, closed houses. Broken slate, scorched rafters and fallen masonry share the existing village batches. The oaks retain 1,946 triangles each. Their 827 leaf clusters now meet the bark. The village lighting uses sky fill, shadows and local contact shading.

The 33 game tests and typed production build passed. Capture 71 completed all eight objectives and checked timeout, restart, pause, aid and the map in 37 frames. Later revisions adjusted the mantel decorations and reduced the density of overlapping smoke at the lookout. The keyboard run preceded those cosmetic changes. Claude Code Opus 5.5 High reviewed material consistency. Its findings led to changes in puddle highlights, vegetation, ambient light and contact shade.

## Frame timing

Chrome DevTools identified collision processing among the CPU costs. Beach obstacles now use ten-metre strips. In six interleaved 1,600-tick simulation runs, median elapsed time went from 149 to 88 ms with matching final player position and aggregate troop coordinates. This isolates simulation cost. It cannot predict live frame rate.

Run 73 used a headed NVIDIA WebGPU virtual display at 1440 × 810. Use `tools/capture-lock.sh node tools/profile.mjs --timing-only --control` to repeat. The hidden scene retains game updates. Controls recorded zero or two draws at the end of each phase. CPU load varied substantially across runs. All views and controls missed the 16.67 ms p95 target. Frame pacing remains open.

| View | FPS | Frame p95 ms | Hidden p95 ms | Mean triangles | Mean draws |
|---|---:|---:|---:|---:|---:|
| surf | 25.6 | 85.6 | 25.6 | 3,095,420 | 429 |
| walk | 16.2 | 100.7 | 35.5 | 3,230,856 | 431 |
| sprint | 44.1 | 57.2 | 22.9 | 2,942,691 | 373 |
| overview | 43.2 | 46.8 | 21.0 | 4,376,207 | 557 |
| hill | 54.7 | 48.2 | 21.2 | 2,852,281 | 219 |
| post | 27.3 | 74.2 | 34.0 | 4,825,821 | 301 |
| lookout | 44.5 | 53.6 | 19.9 | 4,326,530 | 439 |
| village | 60.9 | 48.8 | 21.3 | 2,830,047 | 190 |
| church | 56.8 | 55.8 | 20.1 | 2,265,485 | 132 |

## Geometry and frame timing

The water mesh skips rows beyond the camera. Heavy beach props use 64 m cells. Corner masonry, trim and joinery can be culled per village. Fallen figures receive scene shadows and use pose-specific contact shading on the sand. The visual review caught a loss of shading beneath the arms in the first version. A terrain check of 20 figures measured hand gaps up to 48 mm before the pose correction and 2 mm after. Some boots still penetrate the uneven sand by up to 77 mm.

The table compares two headed NVIDIA WebGPU runs at 1440 × 810 using the same nine views. Run 79 loaded the previous game modules. Run 82 added a hidden scene after each phase while keeping the simulation active. These are separate runs on a busy shared host, so the triangle counts are more useful than the FPS difference. The frame budget at 60 FPS is 16.67 ms. Repeat with `tools/capture-lock.sh node tools/profile.mjs --timing-only --control`.

| View | Prior triangles | Current triangles | Draws | FPS | Frame p95 ms | Hidden p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| surf | 3,018,632 | 2,683,135 | 431 | 22.8 | 129.5 | 39.5 |
| walk | 2,930,804 | 2,782,381 | 450 | 12.5 | 217.6 | 103.9 |
| sprint | 2,781,898 | 2,738,775 | 418 | 9.7 | 331.2 | 65.5 |
| overview | 4,279,776 | 4,052,723 | 593 | 44.4 | 56.3 | 20.8 |
| hill | 2,845,903 | 2,389,993 | 205 | 74.0 | 43.5 | 19.4 |
| post | 4,971,683 | 3,609,808 | 272 | 73.4 | 43.4 | 19.4 |
| lookout | 4,706,050 | 3,943,620 | 469 | 48.0 | 41.9 | 20.8 |
| village | 2,914,409 | 2,360,559 | 188 | 73.4 | 45.4 | 20.3 |
| church | 2,290,826 | 1,630,536 | 127 | 78.5 | 47.6 | 19.6 |

Run 81 completed all eight objectives, rescue, timeout, pause and restart. All 34 tests and the typed production build passed. The capture used the first contact shade strength. Two fixed-tick shots at tick 120 compared the original and final shadow after toning down the bake. The gallery decoded 24 stills and all 10 explosion frames. Frame pacing is open. All nine hidden controls also missed the 16.67 ms p95 target.

## Cottage lighting and decoration

Saint-Laurent has a ledger and a single place setting. Colleville has two settings and blue curtains. The windows frame gathered linen panels. Warm light on the chimney, cooler window spill, ceramic reflections and contact shadows use local materials. The engine lightmap pass needs a self-contained GLB with a punctual light. These rooms are procedural instances, so their lighting stays in the game.

Capture 84 measured a 61.5 mm gap below the rug and reported a WebGPU device loss. Fresh sessions 85, 86 and 88 rendered both cottages and verified floor contact. Keyboard run 87 passed the two-room clearance assertion at 3 mm tolerance and completed the eight objectives with 37 frames, including timeout, restart and pause checks. The subsequent material pass revised clock trim, crockery and contact shading. Its nine camera checks passed on NVIDIA WebGPU. All 34 tests and the typed production build passed. The gallery loaded 28 stills and ten explosion frames. Frame timings above predate the cottage changes.

## Lookout and coastal effects

The survey window now frames field glasses, a case and notes. Nine escorts and 19 offshore boats share a single foam mesh. The escorts sit lower in the water according to hull scale. Two offshore fires without supporting models became intermittent spray. Wind, plume height and light vary by source. The existing atlas handles the new smoke so the renderer can keep a single smoke draw across the fires.

The first follow-up ran out of GPU memory and a second lost the device. The shared 8 GiB GPU had 15 MiB free after the first failure. The six bunker maps now use 1024 px textures and the three offshore maps use 512 px. This reduces their estimated RGBA8 footprint from 144 to 27 MiB before mipmaps. Geometry attributes and indices match the original bytes. Material extension sets are unchanged. Checks at matching ticks found less than 0.01% normalized mean absolute pixel difference in the surf, beach, hill and lookout frames.

All 35 tests and the typed build passed. The new regression test caught an unsupported offshore fire before the correction. Run 93 on NVIDIA WebGPU passed delivery, timeout, restart, pause and both room clearances with no captured browser errors. It included the regular 37 mission frames and nine additional views for the window, fleet and smoke. The passing run does not establish a fix for device loss under concurrent GPU load.

## Coastal frame timing

Runs 89 and 94 used NVIDIA WebGPU at 1440 × 810 with the same nine cameras. Run 89 included the updated interiors. Run 94 added the coastal pass. After each view, the control hid the scene while keeping simulation active. Other workloads shared the host. The runs do not isolate the impact of the graphics changes. The target is 60 FPS with p95 frame time at or below 16.67 ms. Repeat with `tools/capture-lock.sh node tools/profile.mjs --timing-only --control`.

| View | Prior p95 ms | Prior hidden ms | FPS | Current p95 ms | Current hidden ms | Mean triangles | Draws |
|---|---:|---:|---:|---:|---:|---:|---:|
| surf | 71.7 | 22.5 | 59.2 | 48.1 | 20.0 | 2,543,124 | 416 |
| walk | 69.0 | 24.8 | 50.2 | 62.8 | 20.8 | 2,575,789 | 414 |
| sprint | 70.6 | 22.4 | 46.9 | 59.2 | 21.6 | 2,458,660 | 368 |
| overview | 68.6 | 21.7 | 42.6 | 47.9 | 20.9 | 4,137,790 | 599 |
| hill | 73.1 | 22.4 | 51.0 | 63.8 | 21.0 | 2,486,414 | 224 |
| post | 68.6 | 22.9 | 49.8 | 63.9 | 22.0 | 3,739,982 | 288 |
| lookout | 55.3 | 24.0 | 41.7 | 59.9 | 24.6 | 4,055,070 | 471 |
| village | 123.6 | 36.7 | 18.2 | 128.0 | 70.9 | 2,585,431 | 216 |
| church | 235.3 | 91.2 | 20.6 | 141.9 | 34.2 | 1,844,978 | 154 |

Gameplay missed the p95 budget in all nine views. Hidden controls missed in all nine views.

The gallery loaded 34 stills and ten explosion frames. Independent review passed the smoke and wakes. The lookout still needs a longer diagonal view of activity along the shore.

## Looking along the beach

The survey leans toward the sill and narrows the vertical field of view from 68° to 50°. It faces east along the shore. A new mission assertion caught the original straight offshore view. From high ground, ten groups of eight figures cross the beach. These are distant visual stand-ins. They reuse the running pose and do not change the battle simulation. They use three instanced draws and a simplified 30-triangle sphere for each rounded part.

The first crowd capture reported 2,240 instances for 1,120 buffer slots. Fixed offsets now keep the per-part writes within the allocated capacity. All 36 tests passed, including route clearance, foot height and buffer capacity. The typed production build passed with the existing dependency export warning.

NVIDIA WebGPU run 98 captured 49 frames without browser errors. The keyboard replay passed survey, delivery, pause, timeout, restart and both room clearance checks. Separate holds from 1.26 m either side stayed inside the shelter. The side views are free-look captures. The 80 distant figures are visible only from elevated positions looking toward the beach.

## Survey framing

The final survey uses a 60° vertical field of view. Moving the viewpoint 62 cm back from the earlier 50° version restores the overhead concrete and both sides of the opening. The regression projects the right jamb and upper lintel into screen space. A draft check used the middle of the concrete wall and rejected a frame where the visible edge was inside the screen. The corrected check tests the edge. Run 104 passed live holds from the center and both sides with captures at 72% and 94%. The typed build passed.

The full performance pass stopped at the overview with no main-camera renders recorded. Before it stopped, Chrome recorded 41.5 FPS at the surf, 26.3 walking and 15.4 sprinting. These partial results from run 99 precede the final framing.

The independent reviewer passed the lookout framing at 72% and 94% survey progress. The concrete still lacks some detail compared with the reference. Run 105 passed the eight-objective keyboard route, both room clearances, pause, timeout and restart with 49 captures and no browser errors.

The gallery loaded 36 stills and all ten blast frames. It retains the earlier complete nine-view timing result from run 94.

The targeted Chrome DevTools CPU profile used 1440 × 810 NVIDIA WebGPU with a hidden-scene control after each view. The lookout sampled the new position and heading at normal gameplay FOV. These figures include CPU profiling overhead and shared GPU load.

| View | FPS | p95 ms | Hidden p95 ms | Triangles | Draws |
|---|---:|---:|---:|---:|---:|
| lookout | 64.1 | 46.1 | 21.1 | 3,386,175 | 371 |
| village | 41.4 | 52.5 | 21.7 | 2,485,350 | 205 |
| church | 53.0 | 63.3 | 19.3 | 1,711,856 | 140 |

All three gameplay samples and hidden controls missed 16.67 ms p95. The 60 FPS target remains open.

## Ground and hedgerow visibility

The terrain and water now share one camera check that trims complete rows outside the view. Static cliffs and hedgerows use box bounds. Shadow casters keep their own visibility checks. Hedge cells measure 84 m. Medium beach prop batches use 128 m cells. The same asset files and placement seeds are used throughout.

The table counts unique submissions observed over 12 browser frames per view, including shadow passes. A repeated mesh in the same pass counts once. These totals differ from the renderer's per-frame mean.

| View | Prior triangles | Current triangles | Reduction | Prior draws | Current draws |
|---|---:|---:|---:|---:|---:|
| village | 2,646,940 | 1,985,373 | 25.0% | 223 | 223 |
| church | 1,927,123 | 1,374,878 | 28.7% | 161 | 163 |
| lookout | 3,777,349 | 3,573,975 | 5.4% | 415 | 422 |
| beach | 2,367,780 | 2,253,005 | 4.8% | 255 | 259 |

All eight 1440 × 810 fixed-camera comparisons between 108 and 110 matched pixel for pixel. The visual reviewer agreed. A dark mark on one soldier's shoulder remains. The new row test initially failed to import the missing helper. All 36 tests and the typed build passed after implementation. Run 111 captured 49 frames and passed the full keyboard mission with pause, timeout, restart and both cottage floor checks.

Chrome DevTools CPU profiling and two successive timing samples used the same three views with hidden-scene controls. The first profile encountered texture upload work at the lookout. The figures include shared machine load.

| View | CPU profile FPS | Profile p95 ms | Timing FPS | Timing p95 ms | Hidden p95 ms |
|---|---:|---:|---:|---:|---:|
| lookout 1 | 14.3 | 79.8 | 31.4 | 62.6 | 19.5 |
| village 1 | 56.9 | 57.3 | 94.1 | 40.1 | 18.9 |
| church 1 | 106.3 | 41.8 | 70.7 | 45.6 | 19.0 |
| lookout 2 | 14.3 | 79.8 | 68.3 | 59.2 | 19.6 |
| village 2 | 56.9 | 57.3 | 59.5 | 57.4 | 19.0 |
| church 2 | 106.3 | 41.8 | 76.7 | 46.3 | 18.9 |

The 60 FPS target remains open. The geometry reduction is repeatable. Timing samples vary with load.

## Village roads

Two curved wheel tracks now follow each road into the squares. The existing field texture stores both coverage and tread depth. The road material uses that depth to shape wet margins and broken reflections. A first attempt filled entire tracks with water. Grain variation and less water in the grooves leave exposed gravel between puddles. The last pass places 5,170 small stones in three instanced batches using the existing pebble mesh. Their centers sit below the sampled terrain. The final version adds 32,850 triangles across three village meshes for uneven 3D banks. Ridge crests rise up to 77 mm and the outer vertices sit 26 mm under the sampled road. The banks cast shadows and share the ground texture. Gameplay still uses the original road height.

The new regression first reported a missing tread two metres from the Colleville junction. It checks both sides at 25 points along the approach and checks that stones in all three villages occupy track margins. All 37 tests passed. The typed production build passed with the dependency export warning. Compared with the pre-road version, normalized mean absolute pixel difference on the beach was below 0.00001%.

The independent road review passed the market and alley relief and reflections. The reviewer still saw repeated elongated clumps at the bend and crossroads.

The first bank render lacked surface coordinates for gravel normals. That left the sunlit side smooth and shiny. The revised mesh uses world-aligned texture coordinates. The regression checks the UV count, buried edges, crest heights on a slope and a per-village geometry budget. Run 124 passed the eight-objective route, both interior floor checks, timeout, restart and pause. The gallery loaded 44 stills and all ten blast frames.

The same timing harness used two visits to each location. Run 112 had the visibility changes and the old road surface. Run 125 used the new tracks, gravel and banks. These separate runs share a GPU with other workloads.

| View | Prior triangles | Current triangles | FPS | p95 ms | Hidden p95 ms |
|---|---:|---:|---:|---:|---:|
| lookout 1 | 3,361,517 | 3,157,057 | 65.5 | 44.1 | 20.2 |
| village 1 | 1,757,861 | 1,992,746 | 27.4 | 123.1 | 21.9 |
| church 1 | 1,171,146 | 1,206,850 | 82.1 | 45.9 | 19.0 |
| lookout 2 | 3,109,213 | 3,087,190 | 86.6 | 29.7 | 19.7 |
| village 2 | 1,801,197 | 1,856,882 | 99.2 | 41.1 | 18.6 |
| church 2 | 1,164,722 | 1,202,991 | 88.2 | 44.9 | 19.0 |

The 60 FPS target remains open.

## Village and character pass

Two accessible ground floors now have hanging copper cookware, lidded jars and paneled cupboards. The burning homes in Vierville and Saint-Laurent remain closed. Timber, masonry and broken slate collect under the damaged bays. The glow behind each broken frame follows the simulation clock.

Blender renders and in-game comparisons exposed two separate sleeve intersections. The raised pose and idle pose now clear the visible sleeve in the church and side fixtures. The game fits the lower sole to a local terrain plane within 20 metres and batches body and boot shadows. This approximates the ground beneath each stride. It does not pin both feet independently on uneven rocks.

The slope test failed on both local models before the fix. Both passed across eight actions and 48 phases per action with a 6 mm tolerance in the isolated pose test. In play, the root retains its 14 mm terrain inset. The private model exports remain local.

Chrome DevTools run 133 sampled six views at 1440 × 810 with CPU profiling enabled before the final window lighting pass. Surf, walk, sprint, lookout, village and church averaged 66.0, 55.3, 70.0, 47.7, 84.2 and 79.9 FPS respectively. Frame times at p95 were 42.6–47.4 ms against a 16.67 ms target. Hidden controls were 19.1–20.2 ms. Performance remains open.

The reviewer rejected the first pass on the broken windows for black interiors. The second pass showed readable framing under firelight. Soot now spreads up the surrounding masonry toward the eaves. Run 136 completed the keyboard route, timeout, pause and retry before the final masonry change. Run 137 checked the two damaged homes, church square and market after that change. All 37 tests and the typed production build passed. The full visual target remains open.

## Bluff visibility and collision

Static batches are now checked against the player and the directional light independently. Objects outside the camera can still cast shadows. Lookout detailing occupies a separate cell from the houses. Beyond 80 m inland, the sea uses every other sample in both directions and returns to full density within 68 m.

During 12 frames per view, counting unique submissions per pass, the lookout fell from 3,592,447 triangles to 3,224,655 and from 407 draws to 395. Village submissions fell from 2,111,069 triangles to 1,910,155 and from 229 draws to 217. An independent review of nine matched views found no obvious loss in the shadows or geometry. Minor changes were visible in distant foam. These comparisons preceded the rock material change.

Interleaved WebGPU timings at 1440 × 810, two visits per version, follow below.

| View | Prior FPS | Revised FPS | Prior p95 ms | Revised p95 ms |
|---|---|---|---|---|
| Surf | 69.2 / 74.6 | 77.1 / 66.3 | 43.6 / 42.4 | 42.9 / 45.5 |
| Lookout | 75.8 / 81.7 | 81.3 / 78.9 | 43.5 / 42.2 | 42.2 / 41.9 |
| Village | 54.6 / 60.1 | 60.5 / 60.2 | 57.7 / 56.8 | 56.6 / 55.6 |
| Church | 49.2 / 59.0 | 57.5 / 59.4 | 66.5 / 59.8 | 59.2 / 59.0 |

A close view at the back of the bluff exposed texture stretching on a generated edge. Remapping the edge alone left a sharp crease. The final material projects Poly Haven rock_face_03 over the whole scan, sharing normals at the rim. An independent reviewer cleared the streaks and the crest seam. Pale facets at the skyline remain a concern.

Eight closed outer structures now share their placements between the renderer and simulation. The visual test at (35, −95) previously put the camera 7 cm from concrete. The corrected view sees the beach. A test exercises every approach and checks the route beyond the central wall. The overlap fallback also cleared probes across both large boulder scans where repeated radial pushback left actors inside neighboring rocks.

Run 150 after the material and collision changes used Chrome DevTools CPU profiling. Mean FPS was 59.3 in the surf, 81.7 in the lookout, 97.9 in the village and 98.7 at the church. Render p95 was 54.2, 42.4, 40.5 and 43.5 ms respectively. Zero-draw controls measured 18.9–19.6 ms p95. Stable 60 FPS is still unverified. Run 151 completed the eight objectives, pause, timeout and restart.

The last material revision blends smooth and geometric normals on folded scan edges. The five ridge views and eight further coast views rendered without errors. Small angular highlights remain. The last shader revision is covered by the visual checks, 39 passing tests and the typed build. The mission replay and timing figures above predate that revision.

## Offshore spray

The original columns tilted inward when looking back at the fleet. At a half turn the regression test measured zero outward jets. The new spray projects radial offsets onto the camera right vector and staggers the collapse. Nearby droplets share the hull and wading batch with its existing 1,600 instance cap. The engine Billboard3D capability orients individual objects. This effect uses the existing instanced atlas and its custom per-cell animation.

The first review passed the direction change. A second reviewer found that the drops disappeared above the water. At 1.82 seconds the test found zero drops at least 4 cm wide. Holding their width through descent fixed the failure. A fresh review of the third sequence confirmed the visible descent. Some streaks near the edges can still resemble rain. The test covers three yaw angles, the descent and expiration. All 40 tests and the typed production build passed.

Chrome DevTools profile 159 at 1440 × 810 measured 75.8 FPS in the surf, 79.2 at the lookout, 94.0 in the village and 80.9 at the church. Their respective p95 render intervals were 42.4, 42.8, 41.6 and 46.0 ms. Hidden controls reported 0–2 draws. This profile preceded the final size change. An earlier profile dipped to 44.9 FPS at the church. Results vary and the sustained 60 FPS target remains open.

Run 160 passed the eight-objective route, pause, timeout and restart. Its 37 frames include the landing, overview, lookout and church. The local gallery decoded 76 stills, 10 blast frames and 14 spray frames.

## Field boundaries and overview

At the lowest resolution the thornbush foliage texture averages 33/255 alpha. The previous threshold of 0.32 removed the entire canopy from distant views. The existing instanced shrub material now retains that mip. The engine terrain authoring capability supplies terrain data. These field colours, garden plantings and map contours stay with the game art.

The old colour bake failed the boundary check with 226 versus 192 in the clamped final row. A second check found zero joined plots. The field survey now joins strips into larger parcels, shares those boundaries between soil and vegetation, turns furrows in alternating plots and leaves worn yards around the farmhouses. Tree crowns clear the eaves. A verifier checks planting beside roads and the triangle budget. A matched survey camera submitted 3,852,019 triangles before and 3,767,821 after adding the gardens. This is a geometry comparison, without a timing claim.

The sky seam remained when particles were disabled. Hiding individual geometry isolated the sky dome. Sampling the longitude wrap at a fixed mip level removed all 184 high-contrast pixels in the affected strip. The separate smoke streak was a capture error. Moving the camera before the simulation step keeps the particle billboards facing the lens. The visual review passed the corrected fields view.

Chrome DevTools profile 172 measured 85.6, 86.6, 93.7 and 89.0 FPS in the surf, at the lookout, in the village and at the church. The respective p95 render intervals were 42.4, 42.5, 41.2 and 42.9 ms. The 16.67 ms target remains open. The profile predates the final sector label adjustment.

The landing map initially failed both clearance checks. The labels covered roofs and a casualty marker crossed the objective. A scan of all eight route markers then exposed an overlap with Easy Green. The sector names now sit nearer the water. Run 173 showed that the scripted map toggle skipped a key release and left the overview open. The replay now checks both the release and the return to first person. Run 174 passed the eight objectives, rescue, interior floor checks, pause, timeout and restart. All 41 tests and the typed production build passed with existing bundle and dependency warnings. The villages still have regular building footprints, and the far tree line needs more variation.

## Vierville and the ledger

The ten-objective route branches at the lookout. Q changes the destination until the first road pickup. The western route added about 95 m and left only nine seconds before the relay at walking speed. Its pickup now adds 15 seconds once. Both branches lead through the Saint-Laurent cottage. Holding E brings the ledger into view and reveals the call sign used at the church.

The first inspection test caught the closed book. The reviewer could read the replacement but flagged identical façades. Cart doors, loft shutters and offset entrances now vary the frontage. A follow-up review found a wall blocking the edge of the cart doors. The gate clearance test failed at x = −14 before moving the wall and passed afterward.

Chrome DevTools run 183 at 1440 × 810 on NVIDIA Turing averaged 80.9 FPS at the surf, 78.7 at the lookout, 100.4 in the village and 90.9 at the church. The four views drew 1.02–2.81 million triangles and 130–399 calls per frame. Frame times at the 95th percentile were 39.6–42.6 ms. The low-draw control measured 18.6–19.4 ms. Both exceeded 16.67 ms.

The western playtest 182 and eastern playtest 184 completed the route, timeout, restart and pause checks. The reviewer confirmed both jambs were clear in 184. All 45 tests passed. The production build passed with bundler warnings. The local gallery decoded 96 stills plus 24 effect frames.

## Saint-Laurent street views

Selected closed farmhouses now show gathered linen behind reflected clouds. The curtain projection accounts for a 17 cm gap behind the glass. The two walkable interiors keep their actual window openings. Gable windows now have sills and frames. Local contact shading sits behind closed shutters, doors and eaves.

The first shadow pass extended beyond the roof. Trimming the shading to the masonry restored the 500 × 72 sky and chimney crop pixel for pixel against the original view. Independent review passed shadow attachment and the change in curtain position across three angles. After refining the hem, a 25-frame lateral sweep moved the tracked fabric edge by 27–28 pixels at each 10 cm step.

Before the final hem refinement, Chrome profile 190 averaged 85.1 FPS at the surf, 83.6 at the lookout, 99.5 in the village and 94.5 at the church. The 95th percentile took 38.9–42.0 ms. Low-draw control frames took 18.3–18.7 ms at the same percentile. The village drew 189 calls per frame, up from 187 in profile 183.

The western keyboard route, delivery, pause, timeout and restart passed on run 192. All 45 tests and the production build passed with the existing bundler warnings. The local gallery played the sweep and decoded all 104 stills, ten blast frames and 14 spray frames.

## Beach visibility and village footfalls

The three villages’ gravel and mud ridges now share the same visibility boundary as the villages. Six beach cameras each dropped 136,250 triangles. All 17 fixed views matched pixel for pixel between 195 and 196. The reviewer confirmed identical surf, bluff, transition and village pairs. The comparison preceded the boot shading change.

The same review flagged a Colleville soldier. His planted sole was 14 mm into the road, but the shadow followed the boot center through the heel-to-toe roll. The updated contact follows the weighted sole vertices within 12 mm of the lowest point. Across 32 matched frames the median horizontal distance from the lowest vertex to the nearest foot shadow fell from 138 mm to 3 mm. The reviewer passed the visible footfalls. The foreground obscures part of the stride. The regression test requires planted tread within 85 mm of the shadow center because the sole mesh has perimeter vertices. The old clip code missed by 125 mm and 118 mm on the two rigs.

## Browser pacing at 1440 × 810

The profiler now records the adapter, canvas size and distinct resolved GPU timestamps. Run 197 used uncapped Chromium with DevTools CPU profiling. Run 203 used browser pacing without CPU sampling after the boot corrections. Both used a private virtual display and NVIDIA Turing. These are separate diagnostics. They cannot isolate the effect of one change. GPU timestamps measure execution only. The render interval also includes waits. Neither measures a physical display.

| Phase | 197 FPS | 197 render p95 ms | 197 GPU p95 ms | 203 FPS | 203 render p95 ms | 203 GPU p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| surf | 75.1 | 43.8 | 5.9 | 23.2 | 55.5 | 23.0 |
| walk | 78.3 | 44.9 | 5.3 | 22.9 | 49.6 | 25.5 |
| sprint | 60.7 | 53.6 | 6.8 | 22.9 | 53.6 | 10.7 |
| overview | 69.8 | 47.1 | 6.9 | 21.7 | 50.8 | 11.8 |
| hill | 73.6 | 41.5 | 4.2 | 22.0 | 51.6 | 12.7 |
| post | 83.2 | 41.4 | 4.9 | 24.1 | 50.4 | 18.1 |
| lookout | 72.7 | 43.5 | 4.2 | 21.5 | 60.2 | 9.5 |
| village | 79.1 | 42.8 | 7.7 | 24.3 | 45.0 | 22.1 |
| church | 78.8 | 44.5 | 5.2 | 23.4 | 54.6 | 20.6 |

Run 197 had 27–41 unique GPU samples per phase. With the scene hidden, animation callback p95 ranged from 18.9 to 20.0 ms.

Run 203 had 11–13 unique GPU samples per phase. With the scene hidden, animation callback p95 ranged from 39.6 to 52.2 ms.

The mission browser flags reproduced the slowdown in run 204. The surf averaged 22.4 FPS and the lookout 24.4 FPS. The hidden controls still took 46.9 ms and 41.7 ms at p95. These runs do not establish a steady 60 FPS.

All 46 tests and the production build passed with existing bundler warnings. Eastern mission 202 passed delivery, timeout, pause and restart. The gallery decoded 112 stills and 24 effect frames and played both videos.

## Sand to bluff

Replaced the repeated stone photo with Poly Haven’s dry river pebbles and matching relief. Grain and soil pockets break up the margins. A single terrain material failed WebGPU validation with 17 samplers against a limit of 16. Splitting the shader at the existing 66 m grid boundary kept road maps off the beach and shingle maps off the inland terrain. The five-view rerun passed, as did the visual review and 36-frame walking capture across the boundary. All 46 tests and the typed production build passed with existing bundler warnings.

On the private X11 display at 1440 × 810, an isolated page without gameplay averaged 60 FPS on blank animation callbacks and 30.2–31.4 FPS while clearing a WebGPU canvas. Disabling GPU vsync alone yielded 27.6–28.9 FPS for the clear. The browser-paced DevTools profile of the game recorded 21.2 FPS in the surf and 23.3 at the lookout, with p95 render intervals of 63.1 and 47.4 ms. Sustained 60 FPS remains open.

The western playtest finished all ten objectives and passed timeout, restart and pause. The gallery decoded 120 stills, 24 effect frames and all three videos.

## Bluff approaches and trench floor

The timber row crossed the climb to the lookout. Two recessed stretches now follow the western banks, with clear ground between them and the concrete foundations. The earthwork, grass exclusion and compacted dirt share a depth function. The road shader limits standing water on steep grades. The first depth check measured only 0.03 m at the first section. All eleven sections now clear the 0.75 m minimum. The close camera exposed triangular tips where corrugated metal met the floor. Flattening the lower folds removed the visible tips.

The eastern mission passed delivery, timeout, restart and pause in run 222. After the last mesh adjustment, seven WebGPU viewpoints, 47 tests, the typed production build and gallery playback passed. The gallery contains 128 stills, 24 effect frames and three videos. No new frame-rate result in this pass.

## Three landing sectors

The briefing offers Dog Green, Easy Green and Fox Green. The two new starts sit 250 m apart, with their own first two dispatches and squad positions. Repositioning four existing casualty models kept the figure count unchanged in the local build. Each run offers three rescues and both inland relay choices. The 80-second flank deadlines allow for the longer crossings. Easy Green retains 65 seconds. In direct simulation the new routes took 16–20 seconds longer than the equivalent central run. The map footer now leaves the player triangle clear at the western edge.

The flank tests originally spawned at x = 0. The first Dog Green browser run failed the new player clearance check. The corrected build passed 55 tests including all six landing and relay combinations, rescue timing and retries. The production build passed with existing bundler warnings.

Headed WebGPU completed Dog Green via Vierville, Fox Green via Colleville and Easy Green via Colleville. Each passed delivery, timeout, restart and pause. The Dog Green briefing and map passed independent visual review. The gallery decoded 140 stills, 24 effect frames and three videos.

Browser-paced DevTools run 230 on NVIDIA Turing at 1440 × 810 used the central run and moved the camera between the three start positions. Easy, Dog and Fox averaged 24.3, 26.7 and 26.2 FPS, with p95 render intervals of 49.1, 45.9 and 46.2 ms. These are viewpoint comparisons with the same squad simulation. Sustained 60 FPS remains open.

## Damaged roofs and bluff visibility

The two burning farmhouses have hollow lofts, exposed rafters and darkened slate around the openings. Both occupied cottages remain accessible. The blast debris and damaged roofs use separate placements, so the lane stays clear.

At the foot of the bluff, the fixed climb frame went from 3,513,651 to 2,629,453 triangles with identical pixels. The new ridge test leaves batches visible through dips and keeps shadow casting separate. Of 17 matched captures, 15 were identical. Differences were confined to three moving soldiers in the surf and five left-edge pixels in the near view.

Two interleaved pairs of browser-paced Chrome DevTools samples on NVIDIA Turing at 1440 × 810 reduced climb draw calls from 406–407 to 304 and upper slope calls from 371 to 256–257. Post-change samples ranged from 22.5 to 28.4 FPS with p95 render intervals of 43.3–61.5 ms. Timing results overlap and do not establish a consistent speedup. The 60 FPS gate remains open.

All 56 tests passed. The build completed with warnings. The headed WebGPU route through Colleville passed delivery, timeout, restart and pause. Independent still review passed for the roof openings. The church angle shows less depth than the western street.

## Eight playable landing sectors

Charlie, Dog White, Dog Red, Easy Red and Fox Red join the three green sectors. The extreme starts are 338 game metres apart. This remains a compressed game map. All starts share the missing courier and radio post, with a choice of either inland relay. The 65–95 second initial deadlines reflect crossing distance. The overview marks the selected sector in red.

Simulation caught Fox Red’s long third leg and a squad member inside a boat at Dog White. Adjusting the second dispatch and moving the squad cleared both. The first Fox Red screenshots showed detached sections of hull. Near craft now use the more detailed transport, with lighter models offshore. Review confirmed the hull repair. Repositioning two casualties cleared label overlaps at Charlie and Fox Red. Chrome checked all eight selections and overview markers at 1440 × 810.

The display control submitted only a changing colour clear to a WebGPU canvas. The NVIDIA Vulkan compositor averaged 29.6 FPS at 1440 × 810 and 27.7 FPS at 480 × 270 on the private display. The idle page ran at about 60 callbacks per second. Reducing game resolution would not resolve that control result.

77 tests passed including all 16 landing and relay combinations. The typed build passed with warnings. Headed WebGPU runs passed delivery, pause, timeout and restart from Charlie via Vierville, Fox Red via Colleville and Easy Green via Colleville. Charlie preceded the near-boat swap. Both extreme runs preceded the map label adjustment. The final overview pass checked all eight sectors.

DevTools sampled the actual squads on NVIDIA Turing at 1440 × 810 with browser pacing. Charlie, Easy Green and Fox Red averaged 26.8, 23.2 and 26.6 FPS. P95 render intervals were 44, 71.8 and 52.4 ms. GPU p95 was 6.8, 24.7 and 11.9 ms over 12–13 samples per view. The central start still exceeds the GPU budget on slower frames.

## Surf across eight landings

The old shader checked three landing craft and five obstacles per fragment. A 3328 × 384 two-channel texture now covers all 18 nearshore craft and the submerged supports across the beach. The waterline uses mean swash height, with animated distortion over the stored distances. The first review found foam filling the gap between supports. The follow-up passed after sampling each leg.

The full sea grid fell from 189,696 to 163,840 triangles. Spacing along the coast is now two thirds of a metre throughout the playable strip. The old grid was finer in the centre but stretched to several metres at the outer starts. The sky draws after opaque scenery.

Two interleaved Easy Green profile pairs at 1440 × 810 on NVIDIA Turing averaged 22.7 and 26.0 FPS before, 25.9 and 26.2 FPS after. Median sampled GPU times moved from 2.66 and 2.38 ms to 2.42 and 2.31 ms. GPU p95 moved from 9.21 and 7.14 ms to 6.95 and 7.86 ms. The 45.2–47.4 ms p95 render intervals remain over budget. No sustained 60 FPS claim.

The 78 tests and typed build passed with existing build warnings. The surf test checks all hulls, a three-leg fixture, four texture boundaries, triangle budget and wave spacing. The gallery includes two 24-frame clips sampled at 10 Hz, one near the steel supports and one at Fox Red.

Headed WebGPU completed the central mission via Colleville, including timeout, restart and pause. The gallery now checks 174 stills, five videos and both effect sequences.

## Sleeve folds

The first-person sleeve had a hard step on the forearm. The Blender bake now welds split seams, relaxes the forearm away from the wrist and subdivides once. Maximum edge length fell from 20.0 to 7.9 cm. Sleeve cost rose from 700 to 3,944 triangles and the asset grew by 108,556 bytes. The embedded texture bytes and palm attributes match the previous asset. Independent review passed for both close-ups.

79 tests and the typed build passed with existing warnings. Chrome checked the shared hand and sleeve transforms during zoom. Browser-paced walking and sprinting covered 10.6 and 25.3 metres with measured first-person root drift below 0.001 mm. The runs averaged 25.6 and 25.8 FPS. The 60 FPS target remains open.

## Vierville study and Colleville fire

Each village now has a furnished ground floor and a separate burning house. The Vierville study has schoolbooks and chalk. The Saint-Laurent ledger retains its mission marker. A shared list drives roof damage and soot, and window light reaches the scattered debris.

The Vierville walking check first failed at x = -95. All 79 tests and the build passed after the change. The first review found unreadable timber. A second review passed the same camera angle with the new light. Chrome WebGPU on NVIDIA Turing at 1440 × 810 measured 26.4 FPS in the study and 24.7 FPS facing the fire. Frame p95 was 44.4 and 49.1 ms respectively. The 60 FPS target remains open.

## Coast visibility from inland

The crest now hides complete static batches from both sides and keeps openings and tall silhouettes. The reverse test failed before the fix. The 15 stone checks and build passed. All 12 matched camera pairs were byte-identical. Excluding streamed scatter, the west, centre and east approaches saved 928,224, 897,023 and 908,049 triangles per frame. Two interleaved browser-paced Chrome runs per version at 1440 × 810 confirmed fewer draws in each view. FPS ranged from 21.4–26.1 before and 22.1–26.1 after. The western and central views averaged fewer frames per second despite lighter geometry. No overall frame rate improvement established.

## Recovering the courier’s satchel

The third beach objective now has two stages. After collecting the signal book, hold E beside the wounded courier for 1.2 seconds. The objective then points to the missing satchel. The eight landings lead to five possible courier positions. Early aid counts and the other two rescues remain optional.

The original marker skipped the courier. The new tests cover interrupted aid, early aid, pickup order and all 16 landing and relay combinations. A frame inspection found a triangle between the knees. The mesh check failed before the pose began using the shin joint for leg assignment. All 82 tests and the typed build passed. Easy Green completed the browser route, pause, timeout and restart. The earlier playtest still expected two cottages. It now checks all three floor and rug clearances.

The seven other landing sectors reached the checkpoint in headed Chrome. The independent review confirmed separate legs and clear foreground. The aid label then moved above the courier to clear a cuff. Only Easy Green was played through to delivery in this pass. The courier uses a stationary pose and the rescue does not animate a recovery.

## Coastal overview and village back road

M now shows an oblique view across all eight landings. The player arrow follows the projected heading. The new headlands and the western bay frame the coast. The revised movement bounds add about 29,445 m² before obstacles. A 421 m back road connects the junctions behind the villages. This is a compressed fictional map.

The first visual review lost the Colleville road at the bluff. A grade test caught a steep section 69 m inland. A movement test then caught the runner hitting the eastern bunker near z = -90.4. The new track crosses a graded cut with room between the rock scans, timber and bunker. A second visual review could trace the route. The collision test now reads all eight closed bunker positions from the layout.

85 tests passed and the typed production build completed with warnings. The eight landing starts passed heading checks and the HUD overlap scan at 1440×810 and 960×540 during iteration. The browser-paced WebGPU overview sample on NVIDIA Turing at 1440×810 averaged 22.8 FPS, with p95 frame time of 49.5 ms and GPU p95 of 12.8 ms. The 60 FPS target remains open.

The final Easy Green keyboard replay passed delivery, timeout, restart and pause. In the ground-level captures the next stretch of road is clear from the crest. The rise hides the junction until the next bend. The local gallery loaded 206 stills, five videos, ten blast frames and fourteen spray frames.

## Landing craft geometry and frame pacing

The original asset failed the four-material batch test. The revised shore craft has four primitives, an open ramp and baked ThreeNative detail levels. Close inspection in Chrome measured 17,792 hull triangles near the boat, 8,720 after retreating and the same intact markings. The overview budget now rejects the original 4,052,933 triangles. The frozen scene used 3,695,309 triangles and 592 draws, down from 613 draws. The opening surf and hill frames matched pixel for pixel. The independent review passed the joined hull in the still frames.

Two interleaved Chrome DevTools runs per version on the RTX 2080 at 1440×810 measured 22.24 and 22.89 FPS before, 23.22 and 22.64 after in the moving overview. GPU p95 was 12.63 and 11.42 ms before, 10.52 and 11.20 ms after. Presented p95 remained 47.8–50.2 ms after. Surf averaged 24.1 FPS after versus 24.3 before. This is a geometry saving without a reliable frame-rate gain. 86 tests, build and Easy Green replay passed including timeout, restart and pause. The gallery loaded 210 stills, six clips and both effect sequences.

## Clear water at the ramps

The original shore layout failed a hull clearance check at the boat near x = −7.75 m. The corrected placement tests each candidate against the rotated hull and open ramp, skips 18 sites and keeps the remaining 203. Skipped placements still advance the rotation seed so the surrounding stones and fleet keep their positions. The same sites control rendering, foam stamps and collisions.

The final frozen overview drew 3,682,061 triangles in 592 draws, down from 4,052,933 and 613 at the start of the fleet pass. The new four-second camera move switches from 8,720 to 17,792 hull triangles at frame 55 of 60. The replay uses fixed steps at 15 frames per second and does not measure gameplay speed. All 87 tests and the production build passed.

After the layout change, all eight starts reached the bluff checkpoint in headed Chrome with the courier rescued. The full delivery replay ran before the clearance edit. The updated gallery passed with 210 stills, six videos and both effect sequences.

## From surf to cottage

The map camera used to move the Web Audio listener to (197, 152, 201). The listener now follows the runner. Chrome reported the same position (−10.7, 23.7, −232.7) in the ledger cottage with the map open and closed. Outdoor gain fades over 1.3 m at the doorway. The roof loops measured 0.42 outside and 0.12 indoors. Each loop shares its position with the flames.

Ten CC0 clips add paired footfalls on water, sand, grass and boards, a paper cue and a crossfaded fire bed. Gravel stays on roads and shingle. The cottage rug shares its footprint with the sound mix. A staged Chrome recording with private audio disabled loaded all 15 public sounds and measured −26.9 dB mean and −0.8 dB peak across 15.5 seconds.

The village review flagged straight cuts in the burning roofs. The three holes now have different outlines with lifted slate edges and snapped rafters. The new tests first failed on missing fire placement and missing roof geometry. The keyboard mission passed delivery, timeout, restart and pause after the audio change.

## Browser and Store release

[Play Breakwater](https://omaha-beach.threenative.com/) or open the [ThreeNative Store page](https://threenative.com/games/breakwater-omaha-beach/). Store status is live. Both page links target the game. The cover and three public screenshots returned 200. The custom domain follows the Midway setup with an exact no-script route above the zone-wide Studio route. Worker version 97777ee9-c8f4-48a0-9b19-a0bb283dfece.

The original build failed the public asset check on private models, recordings and animation bundles. The new 69 MiB build passed. Three private URLs returned 404. The public edition uses procedural cast members, so it has less character detail than local captures. A real browser check caught the village being requested during the briefing. Streaming now starts from the updated camera after eight metres of movement or when opening the map. A transient failure retries once on approach. The 64 m hedgerow cells cover both far edges in overview.

All 91 tests passed. The local mission passed delivery, timeout, restart and pause after a rerun cleared a stale Vite dependency error. Two live Chrome runs exercised movement, overview, pause and resume. Ready times were 5.32 and 3.19 seconds. The ledger loaded at 11.04 and 8.69 seconds. Chrome logged repeat requests for oak, thornbush and props. Total resource transfer was about 67.3 MB through overview. The five-second 1440×810 NVIDIA sample under the virtual display measured 24.0 animation frames/s and 50.1 ms p95, below target. Other browsers and mobile controls are unverified.

## Public field uniform

The live [browser edition](https://omaha-beach.threenative.com/) now uses an original Blender character for the 39 active troop slots. Distant reinforcements keep the cheaper instanced poses. The new asset has 8,968 uniform triangles, 1,839 prop triangles and eight movement clips in 1,194,968 bytes. Both sides share this silhouette with different material tints. The private character imports are skipped in the public bake.

The missing-model test failed before the bake. All 93 tests passed after the change, including boot contacts through blends, slope movement, fallen bodies and ragdoll reset. The first review flagged spherical shoulders and clean fabric. The follow-up passed the revised sleeve, woven surface and pack silhouettes. Reviewed a recorded crossing and nine successive movement samples.

Deployment 2a2017c9-5519-4f8e-9280-466c149fe93c served the same SHA-256 as the local field GLB. The Store cover and leading screenshot use the new public cast. Chrome checked movement, map, pause and resume. The live run reached the briefing in 3.37 seconds with a 68.47 MB total transfer through overview. The five-second 1440×810 virtual-display sample returned 23.76 animation frames/s and 50.1 ms p95. The 60 FPS goal remains open.

## Browser streaming and beach props

The shared model cache serves vegetation and props on both sides of the bluff. The trench download retains the three sections used. The four repeated prop meshes keep their original close geometry and add lower detail for distance. Rebuilding from 6ff1ecc reproduced both files byte for byte.

Before the change the test failed on the missing distant fence level. All 94 tests now pass and the browser build passes its public asset checks. Local Chrome reported 67.18 MB across the landing and overview, down from 70.44 MB. Duplicate requests dropped from three to zero. The surf diagnostic counted 1.96M triangles including shadows, down from 2.15M, with callback counts rising from 220 to 323 across the sample. Independent review found no visible regression in surf, beach or lookout stills.

In alternating 1440×810 Chrome runs, baseline stationary beach rates were 25.35 and 24.75 FPS. The geometry change measured 24.92 and 25.03 FPS, then 24.72 with the shared vegetation cache. No measurable frame rate gain on the NVIDIA virtual display. 60 FPS remains unverified.

Local keyboard playtest completed 10 objectives, timeout, restart and pause. Live version 557e0b66 passed movement, overview, pause and resume with no duplicate requests. Chrome reported 3.44 seconds to the button, 65.21 MB through the overview and 24.16 FPS on the beach. Deployed props, trench and main JS match the release files exactly.

## Coastal geometry and WebGPU frame pacing

The four Poly Haven scans had twelve embedded images even though stoneBatch reconstructs normals and applies the shared triplanar cliff material. The new test failed with three images on the first scan. All 20 stone checks now pass. The smaller files retain identical position and index bytes and node transforms. The typed Store build passed its public asset check. All four live files matched the build at deployment 6f6b69c5.

Interleaved local production runs averaged 67.18 MB before and 56.02 MB after through the overview. Both builds measured about 60 browser callbacks per second while stationary with the Xvfb flag. The improvement is download size. Switching the presentation configuration changes the baseline. The private display previously limited a bare NVIDIA WebGPU colour clear to around 28 FPS. With Chromium's Vulkan presentation surface disabled the same control averaged 60.01 FPS at 1440×810. The NVIDIA WebGPU device stays active. This flag only affects diagnostic launches.

The nine-view Store art profiler on Vite measured 57.44–60.13 main-camera FPS browser-paced on NVIDIA Turing at 1440×810. Church was lowest. Uncapped means ranged from 140.28 to 207.89, with p95 intervals up to 23.2 ms. The live build measured 59.20 stationary browser callbacks per second at the beach and 54.05 MB transferred with no duplicate requests. Real monitor performance and sustained 60 FPS are unverified. Independent review of all four screenshot pairs found no visible rock regression and flagged water contact at the squad's legs.

## Squad wakes

The previous generic mist followed the middle of the soldier. Close figures now use the animated sole, knee and hip to estimate each leg’s crossing of the wave. A small band of foam on the four lead uniforms uses the shared wave phase. The wake splits behind them, with the same 1,600-instance spray budget.

The new joint assertion first failed on the public field model. The three rigs now match knee and hip positions through 48 samples each of eight actions. All 95 tests and the typed Store build passed. In fixed-step captures the first particle revision left disconnected grey spots. A fresh judge confirmed connected foam in the revised frames at ticks 58, 78 and 101. The objective text obscures part of tick 93. The 96-frame clip was recorded at fixed steps for visual inspection.

Deployment 0437a462 matched the built JavaScript. Live Chrome passed the overview, pause, resume and movement checks with no duplicate requests. At 1440×810 the stationary beach averaged 60.00 browser callbacks per second and p95 16.7 ms with the Xvfb diagnostic flag. This does not establish sustained physical display performance.

## Family messages from Vierville and Colleville

Q at the village relay now offers a detour to the furnished house. The destination follows the chosen branch. Q again cancels. Holding E for 72 uninterrupted ticks copies the message to send from the church and grants 15 seconds. Players may keep looking or reread the note without earning another reward. A retry at the relay starts before the detour. The paired fictional French notes stream with the inland interiors.

Both route tests failed on the old direct marker. All 97 tests passed with the detour. The initial interaction prompt covered the signature. After repositioning, independent review found both notes readable in the 1440×810 captures. The sound test initially missed the eighth playback and passed after adding a single paper sound for copying. The typed browser build passed its public asset gate.

Both Easy Green keyboard runs finished all ten objectives with the additional family transmission, then passed timeout, restart and pause checks. These replays preceded the one-shot sound cue. Deployed version 06d9beef matched the JS, CSS and note texture from the Store build.

Live Chrome requested the family texture once after landing. No duplicate requests. Stationary beach callbacks averaged 60.00 FPS at 1440×810 using the Xvfb diagnostic configuration. The gallery loaded 244 stills.

## Streaming on the first crossing

The initial village build held up a beach frame for 71.6 ms in a Chrome profile. Generating hedge rows alone took 22 ms in an instrumented run. Village construction now gives the renderer a turn between batches once 2.5 ms have elapsed. Opening the map or arriving inland bypasses further waits. Placement order, assets and world cell budgets stay the same.

The hedge test failed before adding the pauses and all 97 tests passed afterward. Four alternating Store art runs on Vite with Chromium WebGPU at 1440×810 on NVIDIA Turing used `--store --paced --xvfb --crossing --timing-only`. Over 41 m the longest frame changed from 64.2 to 30.4 ms and from 59.4 to 28.5 ms. The village finished about 0.13 s later. The two updated runs averaged 60.05 and 60.01 FPS with p95 intervals of 19.4 and 19.1 ms. Virtual display timing excludes physical presentation and does not establish sustained 60 FPS.

The first frozen overview missed part of the eastern tree line. The mission harness now waits for resident hedge cells to load before taking that shot. Independent review confirmed both edges. The keyboard mission with the family detour passed through delivery, timeout, restart and pause. The Store build passed the public asset check with existing bundle warnings. The deployed Worker e538971c served the matching JavaScript. Live Chrome reached the briefing in 3.04 s, deferred both cottage papers, showed no duplicate requests and measured 60.00 FPS with a 16.7 ms p95 in a five-second stationary sample. Movement, map, pause and resume passed.

## Firelight after inland streaming

The effects pass looked up the village before streaming attached it. The three damaged roofs still had glowing windows and audio, but no rooftop flames or smoke. The coast now passes current visibility and load state to the existing atlas batches. The regression test expected 15 flame instances and found 12 before the fix. All 98 tests passed afterward.

In matched Vierville and Saint-Laurent frames the smoke rose from the openings, but the first review found the broken timbers still black against the flame. The second pass uses the same clock as the window light for amber reflections on nearby rafters and slate. The visual review passed for the Vierville close-up and Colleville street.

A three-second fixed-step clip retained the flame in all 90 frames. The keyboard mission passed delivery, timeout, restart and pause. The Store build passed its asset checks with existing bundle warnings. Live Worker 08e86e84 served the matching bundle and passed movement, map, deferred downloads and pause/resume. The stationary beach sample measured 60.00 FPS on the NVIDIA virtual display. This does not measure sustained village performance.

## Grounding the crossing in the surf

Six camera angles exposed two steel obstacles in the lead vehicle’s path, backward travel and a missing contact shadow under the shallow water. Measured the existing model at 6.6 by 2.69 metres. The runner and troops now clear oriented hulls, with room to pass the sides. The two lead models face their movement, the path stays clear and the sea shader shades and foams around the moving tracks and offshore wreck. The static distance texture keeps the rest of the moving path clear.

The regression tests first found steel at (0.765, −0.209), missed the front collision, and found no imprint at the wreck. The first visual review then found a spray column clipped by the hull. A simulated vehicle hit in shallow water emitted 308 droplets. It now emits none and has a separate flash and smoke effect. The second review passed for side, near and crossing stills.

All 100 tests passed. Adjusted the collision expectations to the actual hull faces and moved the rescue interruption test inland to avoid teleporting into a passing vehicle. The keyboard mission with the optional note passed delivery, timeout, restart and pause. The paced 41.48 m cold crossing under Chromium WebGPU with Store art averaged 60.03 FPS, with 20.2 ms p95 and 32.8 ms worst frame on the virtual NVIDIA display.

Reviewed the four-second crossing clip at twelve points including the hit. The Store build passed its public asset check with existing bundle warnings. Worker 597ad78b served the verified JavaScript. Live Chrome reached the briefing in 2.89 s and passed movement, map, deferred downloads, pause and resume. A stationary five-second sample measured 60.00 FPS. The virtual display does not establish sustained physical frame rates.

## Resizing the coast and culling behind the radio post

A live resize from 1440×810 to 1280×1024 left a 1280×720 canvas and a full-height overlay. The lower sector labels floated in a blank strip. At 1920×810 the canvas grew to 1920×1080 and two labels overlapped. The page now gives the engine canvas a definite height. The overview widens its vertical field of view on narrower screens and caps the label size against screen height.

The new browser `--screens` check reproduced canvas or label failures on the old build. The updated Store build passed at 1024×768, 1280×1024, 1920×810, 1280×720 and 1440×810. Independent review of the narrow and wide captures passed.

The baseline DevTools sweep sampled nine views at 1440×810. Two static batches submitted 215,232 triangles for fallen figures even while facing inland at the radio post. A first trial using smaller spatial cells added eleven calls to the overview. The retained solution includes the two batches and their ground marks in the existing coast visibility check. Tests cover disappearance behind the camera and return at the landing for both public and local models.

In two alternating before and after pairs the post fell from 2.86 million triangles to 2.61 million with no extra overview draws. The four samples finished logging before their capture wrapper exited 143. The shore, stride and radio post stills matched the previous pass pixel for pixel. The complete keyboard mission passed through the family detour, delivery, timeout, restart and pause. All 100 tests passed and the public assets verified in the Store build with the existing bundle warnings.

A clean rerun of the profiler pair confirmed 2,863,168 to 2,614,145 triangles and 245 to 242 calls at the post. Average frame rates remained near 60 and rendered p95 went from 19.1 to 19.9 ms, so this demonstrates reduced geometry only. Live Worker adc69648 served the verified bundle. All five live resizes, deferred requests, movement, pause and resume passed. The stationary virtual display sample measured 60.00 FPS.

## Medical delivery beyond Saint-Laurent

The church transmission now saves the optional family message and starts a 45-second checkpoint. A lane leads east to a medical kit, then across the back road to a staffed canvas aid post. The runner must stay at the counter and hold E for 1.2 seconds. The attendant reuses the loaded character and idle clip, with animation limited to 70 metres.

Before the change the church ended the mission and the hospital site failed its terrain check. Both regressions now pass in the 102-test suite. The first handoff capture showed an empty counter. Using the same ground sampler as the tent fixed the invalid height. The keyboard check now verifies that the attendant stands on the floor.

Two full Easy Green keyboard runs completed the optional message and delivery, timeout, restart and pause. The second also checked the attendant. The public model passed the final leg separately. After review the medical markers moved closer to the kit and above the tent roof. The judge confirmed both crosses are clear at 4 m and 10 m. The local gallery decoded 276 stills and all 24 effect frames.

The Store build passed its public asset check. Worker 3664b46e served byte-identical JavaScript. The live run loaded the ledger after landing, made no duplicate requests, used no private models and passed the map and pause checks.

Three live Chrome DevTools samples at 1440×810 measured 55.0, 10.2 and 53.6 animation callbacks per second at the stationary beach on a shared NVIDIA host. The middle run coincided with two native game players and a compiler. Frame interval p95 was 33.3, 200 and 33.3 ms. Sustained 60 FPS remains unverified.

## First-person texture budget

Three embedded 4096² textures accounted for 7.31 MB of a 7.90 MB first-person asset. Baking them at 2048² reduced the file to 1,809,940 bytes with all 17,518 triangles intact. The Store check rejected the old file above 2 MiB and passed the new build. Both rigs passed the fixed-tick pose and zoom checks. The judge accepted four pairs at 1440×810, with softer grain at maximum zoom. Higher resolutions remain unverified.

Worker db11242c served the same bytes as the bake. The live keyboard, map, pause and resume test transferred 48.40 MB instead of 54.49 MB with no duplicate requests. The five-second stationary beach sample measured 44.7 callbacks/s and p95 of 33.4 ms. The gallery decoded 284 screenshots and 24 effect frames.

The initial CPU profile missed the 30 m sprint threshold. Six interleaved timed runs on the shared host measured 35.1 and 53.0 FPS with the original textures, with a third run failing the distance check at 16.9 m. The smaller maps measured 27.2, 15.9 and 41.6 FPS. This shows lower transfer volume only. A frame rate improvement is unproven.

## Beach visibility and fleet wakes

The sand camera submitted all 24 fallen figures in two draws, including the flanks outside the view. The new landing test failed for both character models. Splitting the models into 56 m cells fixed the test but added seven draws to the public overview. The retained approach packs visible figures into the existing draws only when their visibility changes. Tests verify the two public draws, bounds, restoration of every transform and no repeat uploads at rest.

At 1440×810 the change saved 35,872 triangles at the surf, 116,584 on the sand, 197,296 at the bluff and 179,360 on each flank. The post and overview kept their original counts. None of the seven views added a draw. The visual review found no missing bodies or marks.

The judge flagged the sawtooth foam in the overview. The previous wakes used 1,792 separate white triangles at a fixed height. The water now samples a 1280×576 single-channel wake mask, warps it with the existing ripples and fades it aft. This removes another draw. The wake test failed before the change and now covers continuity, rotation and falloff. All 25 related checks and the public build passed. The judge accepted the revised foam.

The Store-art WebGPU sprint covered 41.66 m at 57.9 FPS, with a 24.9 ms p95 frame interval and one interval over 33.4 ms. The preceding visibility-only sprint reached 57.7 FPS. Timing varied with other work on this host. These tests establish a geometry reduction and leave sustained 60 FPS open.

Live Worker b38367c6 served byte-identical JavaScript. The browser passed movement, overview, pause, resume and deferred asset checks. A five-second stationary sample on the shared NVIDIA virtual display averaged 59.8 animation callbacks per second with a 16.7 ms p95. This does not establish sustained 60 FPS.

The local gallery decoded 292 stills and 24 effect frames. The new overview clip contains 60 frames over three seconds. The sampled hull edges stayed connected.

## Side roads through the bluff

The reference map shows several connections between the beach and inland lanes. Three roads in the game ended at the crest. The old D-3 climb stalled at z −76.54 in a keyboard run. A new grade check also failed at x −131.76 on D-1.

D-1, D-3, E-3 and F-1 now use shared centrelines for the terrain, road surfacing, vegetation and prop clearances. The central route leads to the radio post. These are compressed game distances. All four Store-art keyboard climbs from z −55 to −104 reached the crest without lateral drift. Each climb started separately at the shingle.

Review found daylight beneath a concrete corner. A mesh test reproduced the gap. Filling the downhill bank initially reduced trench depth to 0.54 m, so the terrain now cuts trenches after grading the foundations. The judge passed both revised D-1 views. All 81 related tests and the public build passed.

The browser measured 2,475 base points across all eight outer concrete shells. The highest was 0.52 m below the terrain. The gallery check passed for 306 stills and 24 effect frames.

The Store links to https://omaha-beach.threenative.com/. Worker f0f6f7ab-981a-4c8f-8019-e670036736bd served the matching JS bundle. Live Chromium reached the briefing in 3.24 seconds. Movement, overview labels, pause, resume and deferred cottage requests passed without duplicate requests or console errors. The NVIDIA stationary beach sample averaged 60.0 FPS over five seconds with a 16.7 ms p95. This does not establish sustained performance while running inland.

The local keyboard run from Easy Green via Vierville reached Delivered with 12 of 12 objectives, two aided and the family message sent. The combined capture process terminated with SIGTERM before reporting the final timeout result. A separate browser run passed timeout and restart.

## Roads on the overview

Press M to see the four marked beach exits and the inland road network. The overview projects the existing road coordinates onto the terrain and recalculates the static labels and lines when the aspect ratio changes. The runner and objectives update independently.

The previous live build failed the four-label check with an empty list. The new Store build passed at 1024×768, 1280×1024, 1920×810, 1280×720 and 1440×810. The judge flagged the lookout touching a road at 1024×768. Moving its plaque above the junction left room for a leader. The revised browser layout passed all five sizes again. Local fixed-clock checks through the lookout objective passed with no browser errors. We reviewed the landing, signal book and lookout views.

Worker a1f56b80-b681-4358-827d-51c0b3d94f06 returned the verified JS bundle. Live Chromium loaded the briefing in 3.09 seconds, passed the exit and road checks and averaged 60.0 FPS over five stationary seconds on NVIDIA. The gallery passed with 310 stills and 24 effect frames. Sustained 60 FPS in motion remains unverified.

## First-person controls and patrol movement

The old camera sampled mouse movement after the input tick had cleared it. The game now reads the engine's relative vector and filters the menu click and initial cursor warp. Left click or Space fires once, with a kick, sound, flash, drifting smoke and impact feedback. Enemy hits use the existing fall simulation. Hit detection approximates scenery and character silhouettes with boxes and samples the ground. Small props and irregular rock faces may differ from their collision area.

C toggles crouch, Ctrl crouches while held and Z toggles prone. Both lower the camera, slow travel and disable sprint. The surf limits camera descent. Patrols ease through turns and transfer weight during strides.

The mouse regression failed before the change. The new movement and hit tests also failed before implementation. All 75 related simulation, sound and animation checks then passed. The fixed-clock browser passed mouse, quick click, stance, overview and Space checks. Reviewed six walking frames and the flash and smoke separately.

Store build and asset audit passed. The deployed bundle matched the local build. Chromium held pointer lock on the public site, turned on both axes from X11 mouse input, and rendered the flash on a left click. The live crouch, prone and standing captures showed the changes in eye level. No page or console errors were recorded.

## Shoreline and movement

The landing now uses cooler storm light, wet sand, drifting smoke and dirt bursts. Added grounded helmets, scuffs, blood stains, hillside shrubs and trench clutter. The compact HUD shows stamina and ammunition. The Blender walk loop lowers the arms and blends back on stop, aim or fire.

The reserve test initially failed and the hillside count dropped below its threshold. Both passed after the reserve implementation and shrub placement fix. All 97 related tests and the web build passed. The browser controls check covered walking, stopping, firing, aiming, reload, stance and map transitions. Public assets matched the build. Live navigation and gallery playback passed with 28 stills and one clip.

Two short stationary NVIDIA samples averaged 49.24 and 60.00 FPS with p95 frame times of 49.9 and 16.8 ms. Sustained 60 FPS remains unverified. The visual judge accepted the revised sequence, though the peak dirt plume still looks slightly symmetrical. The full mission was not replayed in this pass.

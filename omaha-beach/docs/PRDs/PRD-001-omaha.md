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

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

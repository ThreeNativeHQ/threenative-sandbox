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

The headed WebGPU mission passed both outcomes on capture 36. All 11 simulation tests and the production build passed. The visual judge scored capture 34 at 7/10. Capture 36 adds slope-aware obstacle placement and foam around submerged obstacles.

The initial duplicate scene submitted 21.25 million triangles and 1,549 draws. The corrected surf submits 4.05 million and 519. Distant landing craft dropped from 25,184 to 3,531 triangles each, escorts from 22,887 to 3,743. Uncapped X11 results vary with concurrent GPU workloads. Capture 36 averaged 70 FPS at the start and 62 during a 20.8 m sprint, falling to 24–32 in later views under contention. Desktop pacing remains unverified.

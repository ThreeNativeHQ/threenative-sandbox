# PRD-002 Mechanics audit fixes
Status: In progress

Source: `docs/mechanics-audit-2026-12-12.md`. Each fix has a red-green test in `tests/*.mjs`.
`src/viewmodel.ts`, `public/prop.glb` and `tools/viewmodel.py` belong to the viewmodel lane (w3B:p2). Do not edit them.

## Tier 1 — blasts and lifecycle
- [x] 1.1 Remove the surf immunity guard in `Battle.strike`.
- [x] 1.2 Move the four periodic blasts from `effects.ts` into `Battle`.
- [x] 1.3 Radial blast impulse for ragdolls, flinch for survivors, tank cover, player shove, lockout, view kick and shake.
- [x] 1.4 Track processed blast events by identity, so retry keeps booms.
- [x] 1.5 German casemates only fire, live targets only, shells have flight time.
- [x] 1.6 Camera pitch stays inside ±1.48 rad on the bluff.
- [x] 1.7 Pointer-lock loss pauses, resume click does not fire, briefing click does not lock. Shadow refresh on sector switch.

## Tier 2 — weapons and ragdolls
- [x] 2.1 Eject brass after the viewmodel pose update (coast side only).
- [x] 2.2 Shots hit craft, rocks, fortifications, oriented tank hulls, per-solid heights. Surface-aware impacts.
- [x] 2.3 Camera recoil, stance/move spread, shot ends sprint, reload and dry-fire sounds, partial clip eject.
- [x] 2.4 Casings sink in water, teleport velocity clamp, clear on retry.
- [x] 2.5 Ragdoll impulse input, obstacle collision, water drag, velocity sleep, dropped rifle, culling and shadows. The `DrawCall_0_Defender` branch stays: `public/local/defender.glb` uses it.

## Tier 3 — movement, AI, HUD, audio
- [x] 3.1 Cover drag in `src/cover.js`: sea wall 0.35, wire belts and beach wire 0.3 (same gaps as the renderer), hedges 0.45, rubble 0.6. Oak trunks block. Sandbags stay walk-over: they are knee-high.
- [x] 3.2 Duck keeps prone, no prone past 0.3 m of water, `Run.depth` from the terrain feeds wading speed, wading cue and footsteps, low-stamina class, uphill speed loss, shuffle while using, two-pass avoid, corpses do not block, shared runner-soldier shove, stride from accepted travel. Aid drains over 0.6 s when interrupted and belongs to one patient. Landing craft are thin side and stern walls with the bow ramp open. A moving hull knocks the runner clear (3.2 m/s, 0.2 s lockout).
- [x] 3.3 Soldiers shoot the nearest opponent (Germans count the runner) after the RTCW reaction delay, with flash, tracer, crack and dirt strikes. Hits drop soldiers or shove the runner. Grenades fly, lie and burst on a 4 s fuse. Village pairs trade suppressing fire only. Turret aim and cannon sound came with the tank fix. Reinforcement imposters grow in and out over 0.8 s at the bluff-top gate.
- [x] 3.4 Outer sectors get the whole beach fight (allies and the German line), folded inside the frontage. Barrage and casemates follow the runner. The tanks stay: they are scenery placed with the wrecks.
- [x] 3.5 Copied toast stays 2 s; the family note reads without Q (bonus once); notes and ledger read within 2.3 m of the paper, not from the far wall; aid pose for every patient; keyed-tone fallback without the wireless file; kit buckles at the aid post; resume keeps the indoor volume; arrows locked under the map; sectors stay offered after a checkpoint timeout. The shock bearing came in Tier 1.

## Tanks (owner report, 2026-12-12)
- [x] Turret traverses at 0.42 rad/s onto its target and fires only on the line. The barrel recoils, the hull rocks, and the flash sits at the real muzzle. `tools/tank-split.py` split `wreck.glb` and `armor.glb` into Hull > Turret > Gun.

## Notes
- The muzzle flash and smoke in `src/viewmodel.ts` read last frame's rifle matrix. The viewmodel lane applied `mesh.updateWorldMatrix(true, false)` at line 172 (verified in the file, 2026-12-12). It ships with that lane's viewmodel commit.
- Audit 4.2 pitch flip: `cameraPitch` clamps to ±1.48 from the real grade (bfa9f3d, `tests/blast.mjs`). Audit 4.3 sprint: `sprinting()` forward only and not aimed, both Shift keys, stamina recovers with Shift held (`tests/movement.mjs`, `tests/weapon.mjs`). Waterline: `Run.depth` drives speed, wading sway and footsteps.
- The frozen-surf cap in `tools/mission.mjs` (3.0 M triangles) failed at 3,011,166 after commits 852c8b6 and 36b029b. Loose toe-belt coils now sit on every sixth section, and the committed mission passes headed.

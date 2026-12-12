# Omaha Beach (`Breakwater`) — Full Mechanics, Physics & Bug Audit

**Date:** 2026-12-12  
**Target directory:** `/home/joao/projects/threenative/threenative-sandbox/omaha-beach`  
**Baseline test suite:** `pnpm test` passes **108 / 108** tests before edits.  
**Reference corpus:** `/home/joao/projects/threenative/threenative-reverse-engineer-mcp/data/games/`

---

## Executive Summary & Coordination Notes

This audit inspects every gameplay mechanic in `omaha-beach` (`src/`, `index.html`, `src/style.css`, and `@threenative/core` input integration). Several core combat, explosion, collision, weapon, ragdoll, AI, and state-lifecycle systems currently either short-circuit physics/reactions or desynchronize simulation from rendering:

- **Most visible opening bug:** At `t = 1.82 s` on Easy Green, bunker `#3` fires a volley directly beside the four advancing lead allies (`1.14 m` from `troops[1]`, `2.00 m` from `troops[0]`), and later four periodic explosions fire right into the surf and beach (`src/effects.ts:436-445`). Almost nothing happens physically:
  1. `src/battle.js:68` enforces `&& t.z < 1`, making every soldier in the surf (`z >= 1`, including all 4 lead allies starting at `z = 13..21.65`) completely immune to explosion kills.
  2. `src/effects.ts:436-445` generates 4 periodic blasts that never call `battle.strike()`, producing zero troop reaction, zero kills, and zero physics.
  3. Neither troops (`src/coast.ts:877`, `src/ragdoll.ts:16`) nor the player (`src/main.ts:260, 370-377`) receive blast direction, distance-scaled knockback velocity, or directional view kick.
  4. Retrying or switching sectors never resets `let last = 0` in `src/effects.ts:167`, silencing explosion audio and player shockwaves until the new run exceeds the previous run's elapsed time.

### Active Concurrency Warning (Read Before Editing)

Check `git status` and `git diff` in `/home/joao/projects/threenative/threenative-sandbox` before starting work. At the time of this audit, another Herdr session (`w3B:p2`, *"M1 Garand texturing and camera framing"*) had uncommitted changes in:
- `omaha-beach/public/prop.glb`
- `omaha-beach/src/viewmodel.ts` (including temporary tuning globals `__vm` / `__vmObj` at lines 144-148)
- `omaha-beach/tools/viewmodel.py`
- `omaha-beach/tools/.shot-tmp.mjs` (untracked)

Coordinate carefully around `src/viewmodel.ts` / `prop.glb` and verify `git status` so you do not overwrite active viewmodel work from `w3B:p2`.

---

## Prioritized Fix Tiers & Execution Workflow

For every fix:
1. Read the cited `threenative-reverse-engineer-mcp` reference card JSONs under `/home/joao/projects/threenative/threenative-reverse-engineer-mcp/data/games/` to ground formulas and constants.
2. Check `/home/joao/projects/threenative/threenative-sandbox/AGENTS.md` and `omaha-beach/FRICTION.md` when considering whether anything belongs in the engine vs. game code (`Run`, `Battle`, etc. are gameplay/scene code).
3. Write **red-to-green unit tests** in `tests/*.mjs` for each simulation/physics/state fix before or alongside the implementation.
4. Run `pnpm test` and `pnpm build` (and `pnpm build:web` where applicable), and run headed WebGPU verification via `tools/capture-lock.sh` (never raw `xvfb-run`). Visually inspect captures if camera/VFX/ragdoll/HUD rendering changes.

### Tier 1 — Critical Blast Physics, Immortality & Broken State Lifecycle
1. Remove/rework the `t.z < 1` surf immortality guard (`src/battle.js:68`) and unify all visible explosions (`src/effects.ts:436-445`) through `Battle` so every explosion has real lethal/stagger/knockback radii, sound, and physics.
2. Add real blast physics & directional impulse:
   - Radial knockback/throw velocity + upward lift for ragdolls (`src/battle.js`, `src/coast.ts:877`, `src/ragdoll.ts:15-20`) scaled by distance from epicenter, plus dive/flinch reaction for nearby survivors.
   - Radial blast knockback velocity (with brief ground-control/friction lockout), directional pitch/roll/yaw view kick, camera shake, and tuned stamina/concussion/health or setback impact on the player (`src/run.js`, `src/main.ts`) without breaking mission completion across all 8 sectors.
3. Fix `let last = 0` reset bug in `src/effects.ts:167, 422, 443, 446` so retry and sector switches preserve explosion audio and shockwaves immediately from `t = 0`.
4. Stop Allied radio post `bunkers[4]` (`i = 0` at `(0, -98)`) from firing German artillery (`src/battle.js:84`), include outer German casemates (`bunkers[0..2, 6..8]`), stop shelling already-dead troops (`t.down`), and add ballistic shell flight time (`bunker/tank` launch -> flight delay -> `strike()`).
5. Fix bluff camera pitch flip past `±π/2` (`src/main.ts:180-186, 242, 258`).
6. Fix pointer lock / `Escape` pause desync (`src/main.ts`, `src/style.css:20`) and briefing shadow-map refresh on sector change (`src/coast.ts:811-828`).

**Tier 1 Acceptance Criteria:**
- Starting Easy Green shows opening artillery shells traveling from German casemates and physically affecting nearby troops (kills, directional blast ragdoll throws, and dive/evasion reactions — never silent decorative blasts).
- Standing near an impact or exploding tank physically shoves the player, kicks/shakes the camera directionally, and triggers shock/audio reliably even immediately after a Retry or Sector Switch.
- Looking straight up/down on the bluff never inverts the camera (`|effectivePitch| < π/2`).
- Pressing `Escape` pauses/releases cleanly without leaving the clock running or firing an unwanted shot on resume click; clicking the briefing background does not lock the mouse.

### Tier 2 — Weapons, Hitscan Cover, Recoil, Casings & Ragdolls
1. Fix stale `matrixWorld` when spawning muzzle flash, muzzle smoke, and ejecting brass/en-bloc clips (`src/coast.ts:835-838`, `src/viewmodel.ts:151-169`); clean up temporary `__vm` / `__vmObj` debug tuning once coordinated with `w3B:p2`.
2. Fix `Run.shoot()` occlusion & hitboxes (`src/run.js:142-178`):
   - Add landing `craft`, boulder/cliff `rocks`, and solid `fortifications` (sandbags/crates/trench walls).
   - Replace hardcoded `5 m` height on `inland-layout.js:solids` (`run.js:160`) with accurate per-category heights so benches, stone walls, graves, carts, wells, and tables do not project invisible 5 m walls.
   - Replace `4 × 4 × 2.45 m` AABB tank check (`run.js:159`) with oriented hull (`6.6 × 2.7 m` rotated by `tank.yaw`).
   - Add surface-aware impact VFX/audio (water splash, metallic spark/ricochet, wood/earth dust, blood/hit feedback), tracers, and optional headshot/upper-torso vs. limb zones.
3. Add camera recoil view kick, dynamic movement/stance/fire spread, sprint interruption on shot, reload audio, empty dry-fire click, and partial-clip ejection behavior (`src/main.ts`, `src/run.js`, `src/sound.ts`).
4. Fix `casings.ts` floating/bouncing on ocean water (`Math.max(0, ground(...))`), reset `lastEye` / `carried` on camera teleports (`M` map, retry, checkpoint), and clear casings on retry.
5. Upgrade `createRagdoll` (`src/ragdoll.ts`) with world obstacle collision (tanks, bunkers, walls, boulders), water drag/sinking, velocity-based sleep instead of abrupt 3 s freeze, antiparallel twist guard on `setFromUnitVectors`, grounded/dropped rifle instead of hiding `defaultMaterial`, unified `field.glb` pelvis check, and frustum culling + contact shadows for downed soldiers (`src/coast.ts:872-887`).

**Tier 2 Acceptance Criteria:**
- Shots cannot pass through landing craft, boulders, or sandbags, and can pass cleanly over low benches/stone walls/graves.
- Casings sink in water without metallic `tink` sounds and never shoot off at 10,000+ m/s after closing the map (`M`).
- Recoil kicks the view and tightens with crouch/prone/RMB focus.
- Ragdolls collide with bunkers/tanks/rocks and preserve dropped gear/contact shadows.

### Tier 3 — Movement Polish, Fortification Collisions, AI Combat, Outer Sectors & HUD/Audio
1. Add collision/slowdown for fortifications (barbed wire belts respecting draw gaps, seawalls, sandbags, drums, crates, trench walls), hedgerows/oaks (`src/inland.ts`), and rubble (`src/village-props.ts`).
2. Fix `Ctrl` duck popping prone players up to crouch (`src/main.ts:169`), prevent prone in deep surf, unify waterline thresholds across `sea.ts`/`sound.ts`/`main.ts`/`run.js`, add depth-scaled wading drag, fix broken low-stamina CSS (`src/style.css:333-334` + `src/main.ts:355`), refine directional sprint/ADS-sprint/slope rules, allow multi-pass `avoid()`, walk onto open landing-craft ramps, and add moving-tank biped shove/damage.
3. Give AI soldiers real combat behavior (gunfire flashes/audio/tracers, enemy targeting of player & opposing squad with reaction delays and cover seeking, real thrown grenades with arc + fuse + blast, village squad engagement, fixing `run.js:337` ghost collisions with dead bodies, accepted-travel stride phase, smooth reinforcement visibility, and rotating tank turrets + cannon audio).
4. Populate outer flank landings (`Charlie`, `Dog Green/White`, `Fox Green/Red`) so battles and active enemies exist across the beach, not only at `x = 0`.
5. Fix HUD/interaction/audio rough edges: `copiedUntil` visibility (`src/main.ts:291`), reading open cottage notes without requiring `Q` first (`src/run.js:262`), distance checks from table vs. house center (`src/run.js:263, 268`), lowering weapon/looking down on all aid holds (`src/main.ts:195`), Store-mode radio transmission audio (`src/sound.ts:62`), step 11 non-paper cue, `outdoor` volume preservation on resume (`src/sound.ts:45-49`), continuous `#shock` bearing updates, locking arrow keys on Map (`M`), and beach restart option after checkpoint timeout (`src/main.ts:220`).

---

## Section 1 — Explosions, Artillery & Blast Physics

### 1.1 Surf Immortality Guard (`src/battle.js:68`)
- **Code:** `if (distanceSq < (target?.hp === 0 ? 25 : 4.4) && t.z < 1)`
- **Verified trace (`Run(0)` at `60 Hz`):**
  - `troops[0..3]` spawn at `z = [21.65, 21, 16, 13]` (`src/battle.js:16`).
  - At `t = 1.82 s`, bunker #3 fires its first volley targeting `troops[0] + (2, 0)` and strikes **`(0.9, 17.3)`** — **1.14 m** from `troops[1]` (`z = 16.6`) and **2.00 m** from `troops[0]` (`z = 17.3`). Both are well inside the `2.10 m` kill radius (`sqrt(4.4)`), yet **`killed = 0`**.
  - Because `t.z >= 1`, `troops[0..3]` and any soldiers near exploding `tanks[0]` (`z = 1.05`) are completely immune to blast lethality. Survivors only enter `evade` (`dz = +0.5` after `0.06–0.33 s` delay), jogging casually sideways/seaward.
- **Fix:** Remove the `t.z < 1` immunity guard. If opening lead allies need survivability tuning, space opening impacts slightly or give blast damage/falloff + brief dive/knockdown instead of blanket immortality in `z >= 1`.

### 1.2 Purely Decorative Explosions With Zero Physics (`src/effects.ts:436-445`)
- **Code:**
  ```ts
  for (let i = 0; i < 4; i++) {
    const phase = t + i * 1.63,
      cycle = Math.floor(phase / 6.7),
      age = phase - cycle * 6.7
    if (age >= 3 || cycle === 0) continue
    const x = 42 * Math.sin(7 * cycle + i * 62 + 1.5),
      z = i < 2 ? 12 + 8 * Math.sin(cycle * 57 + i * 9) : -8 - 49 * Math.abs(Math.cos(i * 49 + cycle))
    if (t - age > last + 1e-6) impact(x, z)
    burst(x, z, age, false)
  }
  ```
- **Verified trace:** At `t = 5.08 s` (`(41.3, 11.8)`), `10.15 s` (`(40.1, -50.3)`), `15.22 s` (`(38.4, -42.3)`), `16.85 s` (`(38.4, -51.7)`), `18.48 s` (`(13.3, 5.6)`), and `21.92 s` (`(40.1, -56.0)`), full shell explosions detonate `8–11 m` from live soldiers with **zero reaction, zero evasion, zero damage, and zero physics** because `effects.ts` bypasses `battle.strike()`.
- **Fix:** Drive all beach/surf artillery impacts inside `Battle.advance()` via `battle.strike()`, removing the detached `effects.ts` loop (or feeding deterministic shelling schedule from `Battle`) so every visible explosion triggers sound, shock, troop evasion/kills, and physics uniformly.

### 1.3 Zero Blast Impulse, Ragdoll Throw, Cover Occlusion, or Player Knockback
- **Troops / Ragdolls:**
  - `src/coast.ts:877` invokes `createRagdoll(b, ground, unit.side * 0.48, 0.3)` regardless of cause of death (rifle bullet vs. artillery shell vs. exploding Sherman tank) or blast direction.
  - `src/ragdoll.ts:16` hardcodes vertical kick `0.15` (`new Vector3(dx, 0.15, dz).addScaledVector(back, kick)`), causing bodies to topple gently along their own `back` vector — even *toward* an adjacent explosion.
  - **Fix:** Store per-troop `hitVx, hitVy, hitVz` (or `blastOrigin` + `force`) on `Battle` troop state when `strike()` or `shoot()` kills or knocks down a unit; compute radial `(p - blast) / d` with upward lift scaled by `(1 - d / radius)` (clamped so bodies tumble realistically without orbiting).
- **Player:**
  - Player takes zero damage, zero knockback velocity (`vx, vz`), zero stamina penalty, and zero speed slowdown even standing at `d = 0` on an exploding tank.
  - Only effect is `r.shock = Math.max(r.shock, 1 - d / 28)` (`src/main.ts:373-375`) decaying at `1.0 / s` (`src/run.js:286`) and adding `0.017 * r.shock * Math.sin(this.clock * 46)` (~1° roll-only camera wiggle at `src/main.ts:260`).
  - **Fix:** Apply radial knockback velocity to `r.vx / r.vz` with a `50–200 ms` friction/control lockout (following `wolfenstein-enemy-territory / knockback-explosive-clamp`), add directional pitch/roll/yaw view kick + damped sinusoidal camera shake (following `doom-3-bfg / damage-view-kick` and `command-and-conquer-generals-zero-hour / camera-shake`), check cover occlusion (tanks/bunkers/rocks/craters shielding blasts, `0.1×` occluded splash within `0.2R`), and apply a fair shell-shock / stamina / time or health penalty (or short stumble) while preserving mission playability.

### 1.4 Retry / Sector-Switch Silences Explosion Audio & Shockwaves (`src/effects.ts:167, 422, 443, 446`)
- **Bug:** `effects()` closes over `let last = 0` (`src/effects.ts:167`) and sets `last = t` every frame (`src/effects.ts:446`).
- When the player retries (`reset()` at `src/main.ts:106`) or switches landing sectors after running for `T` seconds, `this.clock` (`t`) resets to `0`, but **`last` stays at `T`**.
- Both `if (e.time > last) impact(e.x, e.z)` (`line 422`) and `if (t - age > last + 1e-6) impact(x, z)` (`line 443`) fail until the new run surpasses `T` seconds — muting all explosion booms and disabling player shockwaves for up to 65–95+ seconds.
- **Fix:** Inside the `effects` update function, if `t < last`, reset `last = 0` (and handle `battle.events` tracking by event object/id or `battle.time` reset detection rather than comparing against stale wall clock).

### 1.5 Instantaneous Shells, Friendly Radio Post Firing German Artillery, Dead-Corpse Shelling
- **Zero shell travel time (`src/battle.js:85-93, 102-105`):** Bunker muzzle flash (`kind: 'bunker'`) and impact (`strike()`) are emitted on the exact same tick (`0 ms` flight time across ~115 m). Queue incoming shells with ballistic travel time (`~1.0–2.5 s` based on distance) and optional incoming audio cue so muzzle flash precedes impact and players/troops can react.
- **Friendly radio post fires German shells (`src/battle.js:84`):** `bunkers[3 + n % 3]` indexes `bunkers[3]`, `bunkers[4]`, `bunkers[5]`. **`bunkers[4]` (`i = 0` at `(0, -98)`) is the Allied radio post** objective at step 3 (`src/run.js:13`, `src/inland-layout.js:50-53`), yet it fires German artillery every 3rd volley for the whole mission. Meanwhile, the other 6 German casemates (`bunkers[0..2]` and `bunkers[6..8]`) never fire at all.
  - **Fix:** Exclude `b.i === 0` (`bunkers[4]`) and allow all 8 German casemates (`bunkers.filter(b => b.i !== 0)`) to fire, favoring bunkers near the player's current sector.
- **Shelling dead corpses (`src/battle.js:92, 104`):** `this.troops[(n * 7) % 27]` and `this.troops[...]` pick from all troops without filtering `!t.down` (verified: 3 dead-body shellings in 60 s). Filter live targets first, and also check `obstacleSites` vs. tank paths (keep tanks clear of obstacles).

### Reference Cards (Reverse-Engineer MCP)
- `wolfenstein-enemy-territory.json` → `knockback-explosive-clamp` (`src/game/g_combat.c:48-56, 1430, 1670, 1806, 1828-1840, 2344, 2439-2493`):
  - Linear splash falloff from center to radius; occluded targets behind cover take `0.1×` only when `< 0.2 * radius`; push direction adds `+24` vertical units before normalizing; knockback speed capped at `480` horiz / `320` vert units/s over `200 ms` window; `50–200 ms` ground-friction lockout using air-acceleration only.
- `wolfenstein-enemy-territory.json` → `artillery-barrage` (`src/game/g_weapon.c:3113-3329`, `bg_misc.c:175`).
- `quake-iii-arena.json` → `splash-damage-falloff-and-line-check` (`code/game/g_combat.c:1078, 1133, 1180`: distance to nearest box point, 5-ray center+corner LOS occlusion) & `knockback-impulse-and-pain-hold` (`code/game/g_combat.c:821-927`).
- `doom-3-bfg.json` → `damage-view-kick` (`neo/d3xp/PlayerView.cpp:241, 273, 326, 373-397`: directional pitch + roll + `0.5×` yaw kick, quadratic decay, `150 ms` throttle, `70°` clamp).
- `command-and-conquer-generals-zero-hour.json` → `camera-shake` (`W3DView.cpp:1299, 3296`, `camerashakesystem.cpp:96, 165`: distance-weighted shake + damped sinusoidal `12.5–15 Hz` shaker) & `projectile-arc-flight` (`DumbProjectileBehavior.cpp:411-626`).

---

## Section 2 — Weapon, Shooting, Recoil, Ballistics & Casings

### 2.1 Stale `matrixWorld` & Leftover Debug Globals (`src/coast.ts:835-838`, `src/viewmodel.ts:144-169`)
- In `src/coast.ts:835-838`:
  ```ts
  if (first && shotAge === 0) spent.eject(rifle.localToWorld(port.set(0.012, 0.062, 0.13)), camera, carried, emptied)
  const landed = spent.update(dt)
  ...
  const drawView = view(dt, first, moving, sprinting, wading, focus, lean, shotAge)
  ```
  `spent.eject(...)` reads `rifle.localToWorld(...)` **before** `view(...)` updates the viewmodel pose for the current frame.
- Inside `src/viewmodel.ts:151-169`, `view.scale`, `carry.rotation`, and `carry.position` are updated and then `mesh.localToWorld(origin.set(0, 0.029, -1.04))` and `drift.transformDirection(mesh.matrixWorld)` run **without calling `view.updateMatrixWorld(true)`**. Both muzzle flash/smoke and ejected casings spawn from the **previous frame's** rifle matrix.
- Additionally, `src/viewmodel.ts:144-148` executes `// TEMP tuning` code every frame (`globalThis.__vm`, `globalThis.__vmObj`, overwriting material color/metalness/envMapIntensity). Coordinate with concurrent session `w3B:p2` before modifying `src/viewmodel.ts`.

### 2.2 Hitscan Raycast & Collision Bugs (`src/run.js:142-178`)
- **Bullets pass straight through landing craft, boulders/cliffs, and fortifications:** `shoot()` tests `troops`, `tanks`, `buildings`, outer `bunkers`, and `blocks` — completely omitting `craft`, `rocks`, and `fortifications` (seawalls, sandbags, drums, crates, trench walls).
- **Invisible 5-meter bulletproof walls over low props (`src/run.js:160`):** `for (const [x,z,w,d] of buildings) check(x,z,w,d,5)` tests every item in `inland-layout.js:solids` at height `5 m`. Because `solids` contains benches (`~0.8 m`), low stone walls (`0.46–0.78 m`), graves, radio tables (`0.84 m`), wells, and carts (`~1.2 m`), shots aimed cleanly over low cover strike invisible 5 m-tall walls.
- **Misaligned tank hitboxes (`src/run.js:159`):** Tests tanks as axis-aligned `4 × 4 × 2.45 m` cubes (`check(t.x, t.z, 2, 2, 2.45)`) instead of oriented `6.6 × 2.7 m` hulls (`tank.yaw`, as used in `avoid()` at `src/run.js:98-100`). Shots pass through the bow/stern while hitting empty air beside the hull.
- **No surface-specific impact effects or hit feedback:** Every hit — enemy soldier, ally, steel tank, hedgehog, boulder, timber, or open sea — spawns the identical grey `'dust'` cloud (`src/effects.ts:416`). No tracers, no water splash, no metal spark/ricochet sound, no flesh/hit feedback, no subtle iron-sight/focus assist or crosshair option, and hard 150 m cutoff (`distance === 150`).
- **Central radio post bunker (`bunkers[4]`) skipped by `if (b.i)` at `run.js:161`:** Its walls are only represented in `buildings` (`[0, -98, 6, 3.5]` at `5 m` height), rather than its actual concrete lintel/aperture geometry (`coast.ts:370-375`).

### 2.3 Missing Camera Recoil, Spread, Sprint-Fire Rules & Reload Audio (`src/main.ts:272-279`, `src/run.js:133-140`, `src/sound.ts`)
- **Zero camera recoil:** Firing kicks the viewmodel (`viewmodel.ts:143`), but `this.pitch` / `this.yaw` never move; spam-firing at `0.15 s` cooldown (`400 RPM`) keeps every shot laser-locked on the exact same pixel.
- **Zero movement/stance spread:** Firing while full-sprinting hits identically to firing prone while focusing (`RMB`).
- **Sprint-fire exploit:** Firing while holding `ShiftLeft` leaves full `7 m/s` sprint active (`src/run.js:294`).
- **Missing weapon audio & reload edge cases:**
  - Manual reload (`KeyR`) plays zero reload/bolt/clip-insertion sound (`sound.ts`).
  - Pressing fire (`LMB`/`Space`) when `loaded === 0` (either during reload or with `0 / 0` ammo) produces no dry-fire click.
  - Partial reload (`KeyR` with `1..7` rounds left) does not eject the partial clip or play any clip cue (`main.ts:379` only sets `emptied` when `loaded === 0`).

### 2.4 Casing & En-Bloc Clip Physics Bugs (`src/casings.ts:71`, `src/coast.ts:833`)
- **Brass bounces and floats on the ocean:** `const floor = Math.max(0, ground(piece.p.x, piece.p.z)) + ...` treats `y = 0` ocean water as solid concrete — spent brass and steel clips bounce off waves, lie suspended on the sea surface, and emit metallic `brassTink` clinks (`src/sound.ts:75-80`) on water and soft sand.
  - **Fix:** If `ground(x, z) < seaHeight` (or `< 0`), brass should splash/sink rather than bounce and `tink`; restrict metallic `tink` to hard surfaces (boat hulls, bunkers, wood/stone/roads/trench floors), dampening or muting it on sand/grass/water.
- **Teleport velocity spike on `carried` (`src/coast.ts:833`):** `carried.subVectors(camera.position, lastEye).divideScalar(dt)` is not clamped or reset after closing the Map (`M`), restarting, or teleporting to a checkpoint (`150+ m` delta → `> 9000 m/s` initial casing velocity).
- **No reset on retry:** Casings from a previous attempt persist across `reset()`.

### Reference Cards (Reverse-Engineer MCP)
- `wolfenstein-enemy-territory.json` → `view-recoil-kick` (`src/game/bg_pmove.c:3372-3399, 3962-4001`: timed cosine muzzle kick in pitch/yaw scaled by slice time `83 * dt`), `aim-spread-scale` (`bg_pmove.c:3110-3173, 4010-4021`, `g_weapon.c:3470-3542`: `0..255` spread gauge growing on turns >30°/s and per shot, decaying at `200/s`, doubled recovery crouched/prone), and `hitscan-weapon-stats` (`bg_misc.c:158-206`).
- `counter-strike.json` → `recoil-kickback-pattern` (`wpn_ak47.cpp:158-170`, `pm_shared.cpp:3005-3010`) and `hit-slowdown-flinch` (`player.cpp:1234-1253, 4779`).

---

## Section 3 — Ragdoll & Death Physics (`src/ragdoll.ts`, `src/coast.ts:872-887`)

- **No obstacle collision:** Verlet particles only test terrain height `ground(p.x, p.z) + radius` (`src/ragdoll.ts:91`). Dying soldiers clip straight through tanks, bunkers, cottage walls, landing craft, and boulders.
- **No blast/bullet impulse input:** `createRagdoll(root, ground, dx, dz)` only takes `0.48 * side, 0.3` (`coast.ts:877`) and hardcodes `0.15` upward kick. Should accept `(vx, vy, vz)` impulse vector computed from the killing explosion or bullet ray.
- **Hard 3-second freeze (`src/ragdoll.ts:102, 117`):** `elapsed >= 3` abruptly locks limbs in place even if sliding downhill on a steep bluff slope. Let velocity-based settling (`quiet`) stop bodies, with a safer higher cap (e.g. `6 s`) + slope friction.
- **Quaternion twist instability (`src/ragdoll.ts:112`):** `q.setFromUnitVectors(axis, ...)` is degenerate/arbitrary when bones rotate ~180° opposite `axis`, allowing sudden axial limb twists.
- **Disappearing rifles (`src/ragdoll.ts:65-67`):** `if (prop) prop.visible = false` vaporizes every dead soldier's rifle. Keep or spawn a grounded dropped rifle prop when a soldier falls.
- **Obsolete model-name branch (`src/ragdoll.ts:19`):** Checks `root.getObjectByName('DrawCall_0_Defender')`, which is absent in `public/field.glb`.
- **Downed rendering omissions (`src/coast.ts:872-882`):** Early `continue` skips contact shadow emission (`shades`) and skips `frustum.intersectsSphere(bound)`, keeping downed bodies rendered behind the camera out to `100 m` without ground contact shadows.

### Reference Card (Reverse-Engineer MCP)
- `the-dark-mod.json` → `incapacitation-physics` (`game/ai/AI.cpp:12164-12261`: clean AI-to-ragdoll transfer, disabling live actor collision, enabling physics settling, and broadcasting visual/audio stimulus to nearby units).

---

## Section 4 — Player Movement, Stance, Stamina, Collision & Camera

### 4.1 Zero Collision on Fortifications, Hedgerows & Rubble
- `src/fortifications.ts` builds:
  - 83 seawall sections (`z ≈ -63`),
  - beach barbed-wire + fence props (`lines 135-144`),
  - **two full-bluff concertina wire belts** at `z ≈ -74` and `z ≈ -91` (`lines 148-164`, explicitly gapped at beach exits, berms, and boulders),
  - stacked sandbags, drums, crates, and trench walls (`lines 86-134, 165-167`).
  - **None of these exist in `run.js:avoid()`.** Players and NPCs walk straight through barbed wire, sandbags, drums, and seawalls.
- `src/inland.ts:299-360` places dense hedgerows and oak trees across Normandy lanes; none block movement or bullets.
- `src/village-props.ts:121-143` scatters rubble heaps (`radius` up to `2.32 m`) and charred timbers with zero collision.

### 4.2 Bluff Camera Pitch Flip Past `±90°` (`src/main.ts:180-186, 242, 258`)
- `this.pitch` is clamped to `[-1.2, +1.2]` (`lines 180-186`).
- On the bluff climb (`z ∈ [-82, -72]`, `climb` up to `1.0` at `line 242`), `camera.rotation.x` adds `+ 0.45 * climb * Math.cos(this.yaw)` (`line 258`).
- Looking up while facing north (`yaw ≈ 0`) pushes camera X rotation to **`1.2 + 0.45 = +1.65 rad > π/2 (1.5708 rad)`** (and similarly `-1.65 rad` looking down while facing south), flipping the `'YXZ'` camera **upside down** and inverting yaw look! Also triggers inside flat graded beach-exit draws where `climb` is purely Z-band driven instead of slope-driven.
- **Fix:** Drive slope tilt from actual local terrain slope along heading (zero inside flat draws/roads) and clamp total final `camera.rotation.x` strictly inside `[-1.48, +1.48]`.

### 4.3 Stance, Waterline, Stamina & Movement Bugs
- **`Ctrl` (`duck`) pops prone players UP to crouch (`src/main.ts:169`):**
  `r.stance = input.pressed('duck') ? 'crouch' : this.posture`
  Holding `Ctrl` while `this.posture === 'prone'` raises the camera (`0.49 → 1.1 m`) and doubles speed (`1.05 → 2.1 m/s`), then drops back to prone when released. Hold-crouch should not stand/raise a prone player.
- **Prone underwater does nothing (`src/main.ts:238`):** `eyeY = Math.max(.4, height + this.eye)` clamps the eye at `0.4 m` above `y = 0`, so at `z = 24` (`ground ≈ -0.98 m`) going prone leaves camera height unchanged while slowing movement to `1.05 * 0.68 = 0.71 m/s`. Disallow prone in deep water (or raise stance automatically when depth exceeds prone height).
- **Four conflicting waterline thresholds:**
  - Swash edge: `z ≈ -2..+2` (`src/sea.ts:148`)
  - Water footsteps: `z > 2` (`src/sound.ts:67`)
  - Viewmodel wading sway: `z > 4` (`src/main.ts:363`)
  - Wading movement slowdown: `z > 6` (`src/run.js:297`)
  - **Fix:** Derive water depth `seaHeight - ground(x, z)` from a shared helper so visual water, wading speed (`1.0 → 0.5` smooth depth curve), footstep splashes, and viewmodel sway agree everywhere (including wave troughs/crests).
- **Low-stamina red warning CSS never activates (`src/style.css:333-334`, `src/main.ts:355`):**
  CSS uses attribute selectors `progress[value^="0.1"]` and `progress[value^="0.0"]`, while JS assigns the DOM property `stamina.value = r.energy` without updating the HTML `value` attribute. Because the attribute remains `"1"`, the bar stays green even at `0` stamina. Update the attribute or toggle a `.low` class (and test `r.energy < 0.2`).
- **Sprint & slope exploits:**
  - Full `7 m/s` sprint works **backwards (`S`)**, **strafing (`A/D`)**, and **while focused (`RMB`)** (`src/run.js:294`, `src/main.ts:362`).
  - Holding `ShiftLeft` while standing still freezes stamina regeneration (`src/run.js:295`: `sprint && this.stance === "stand" ? 0`).
  - `ShiftRight` is ignored (`src/main.ts:205, 362` checks `keys.has('ShiftLeft')` directly instead of an input action).
  - Zero slope-grade slowdown/limit: runner can sprint `7 m/s` up near-vertical bluff sections.
- **Landing-craft open ramps blocked (`src/run.js:64-67`):** Each LCVP is approximated by 5 solid `2.2 m` circles, creating an invisible wall across the lowered bow ramp and interior deck.
- **Single-pass `avoid()` + `avoidRocks()` & harmless tank collisions (`src/run.js:310-311`):** Running `avoid()` once then `avoidRocks()` once allows rock pushback to shove the player/NPCs back inside adjacent bunkers/tanks/obstacles without a second resolution pass. Moving tanks (`run.js:94-106`) gently slide the player aside with zero impact shove or damage.

### Reference Cards (Reverse-Engineer MCP)
- `wolfenstein-enemy-territory.json` → `stance-hulls-prone` (`bg_pmove.c:890, 1066, 2027`, `g_client.c:3239`), `speed-scales-stance-load` (`bg_pmove.c:80-85, 635, 659, 1395`), `jump-and-stamina-bar` (`bg_pmove.c:72, 782, 1341, 4965-5013`).
- `halo-combat-evolved-opence.json` → `vehicle-biped-impact` (`source/physics/physics.c:1059-1141`: vehicle push vector + `+0.8` up tilt + speed-gated collision damage).
- `doom-3-bfg.json` → `view-bob-and-landing` (`Player.cpp:5887, 5995, 7081`).

---

## Section 5 — AI Soldiers, Vehicles & Outer Landing Sectors

- **39 scripted non-combat animatronics (`src/battle.js:134-145`):** Every live soldier loops a rigid 13-second state clock (`Run → Walk → Crouch → Aim → Burst/Rifle → Idle → Throw`).
  - `Rifle`, `Burst`, and `Throw` produce **zero muzzle flash, zero gunfire sound, zero bullets/tracers, zero thrown grenades, and zero hits**.
  - German defenders never aim at, shoot at, or engage the player or US troops, and ignore allies dying right next to them.
- **Village opposing patrols ignore each other (`src/battle.js:10-16, 112-118`):** Each village spawns 1 Allied and 1 German soldier `9 m` apart, pacing east-west and sidestepping the player politely without firing or taking cover.
- **Ghost collisions with corpses (`src/run.js:337`):** `for (let j = 0; j < i; j++) separate(t, troops[j].x, troops[j].z, 0.68)` omits `if (troops[j].down) continue`, so live soldiers detour around invisible standing capsules where corpses died.
- **Moonwalking against cover (`src/battle.js:159`):** `t.phase` advances from intended distance *before* `run.js:avoid(t, ...)` runs, causing soldiers blocked by tanks/rocks/bunkers to run in place.
- **One-way bowling (`src/run.js:338`):** `separate(t, this.x, this.z, 1.15)` pushes NPCs out of the player without pushing back against the player, letting the player push troops across the beach.
- **Outer landing sectors are deserted (`src/run.js:205-208`):** Selecting Charlie, Dog Green/White, Fox Green, or Fox Red only moves `troops[0..3]` (`slice(0, 4)`). All 6 beach enemies, 23 other allies, all 3 active tanks, firing bunkers, and `effects.ts` explosions stay concentrated near `x = 0`.
- **Reinforcements pop-in & obstacle clipping (`src/reinforcements.ts:71, 77-80`):** 80 beach runners hard-appear/disappear at `camera.position.y > 12 && camera.position.z < -80` and pass straight through tanks and shell explosions.
- **Fixed-turret silent tanks (`src/battle.js:46-54, 96-107`, `src/effects.ts:198-215`):** Tanks fire without turret rotation (`tanks[0]` faces east `+x` while shooting backwards northwest at `tanks[2]`!), lack track/suspension motion, and have no cannon firing sound (`kind: 'tank'` plays no boom).

### Reference Cards (Reverse-Engineer MCP)
- `return-to-castle-wolfenstein.json` → `hearing-gunfire-impacts` (`ai_cast_fight.c:1812, 2230, 2303, 2367`), `reaction-time-delay` (`ai_cast_fight.c:337-386`), `aggression-and-cover` (`ai_cast_fight.c:1214, 1300-1354`, `ai_cast_funcs.c:529`), `pain-stagger` (`ai_cast_characters.c:1078-1200`).
- `wolfenstein-enemy-territory.json` → `thrown-projectile-launch` (`g_weapon.c:3794-3840`, `bg_misc.c:165`: pitch-driven grenade throw speed, gravity parabola + bounce, 4 s fuse, splash damage).

---

## Section 6 — Interactions, Camera/HUD, Audio & Lifecycle

- **Pointer-lock / `Escape` / menu-click desync (`src/main.ts`, `src/style.css:20`, `@threenative/core`):**
  - Pressing `Escape` releases browser pointer lock without pausing the game (`this.playing` stays `true`, timer keeps draining), and clicking to re-lock fires a shot on that click.
  - Because `main` has `pointer-events: none` (`style.css:20`), clicking anywhere outside the briefing button while paused/menu-open hits `@threenative/core`'s canvas click listener (`#captureFromClick`) and traps pointer lock behind the menu overlay.
  - **Fix:** Listen to `pointerlockchange` (or check `ctx.input.raw.pointer.captured`); auto-pause cleanly if pointer lock drops during active play, guard `pointer-events` on `#brief`, and consume the first click that restores pointer lock instead of firing.
- **Stale directional shadow map on briefing sector switch (`src/coast.ts:811-828`):** `shadowFrame = Math.floor(t * 30 + 1e-6)` stays `0` while paused/on briefing (`t = 0`), so switching landing sectors moves the preview camera up to `170 m` horizontally while keeping `Easy Green`'s baked shadow frustum until gameplay starts. Invalidate shadow update when camera focus jumps significantly (`> 1 m`) or on reset.
- **`MESSAGE COPIED · +15 S` toast immediately hidden (`src/main.ts:291`):** `aid.hidden` checks `this.clock >= Math.max(this.savedUntil, this.checkpointUntil)` and omits `this.copiedUntil`, so stepping `> 1.35 m` away from the family note clears the 2-second toast immediately.
- **Family note locked behind `Q` detour (`src/run.js:262`):** Walking into the open Vierville or Colleville cottage without toggling `Q` at the relay prevents reading the note (`this.detour || this.message` is false). Allow reading the note anytime inside those cottages while only awarding the detour bonus once.
- **Cottage reading distance uses house center instead of table (`src/run.js:263, 268`):** You can trigger `READ LEDGER` (`houseX, houseZ`) from `2.75 m` away on the opposite side of the cottage while the camera snaps across furniture (`main.ts:254-256`). Check distance to `ledger` / `this.note.paper` (around `1.35 m`), and check line-of-sight/bounds cleanly.
- **Optional rescue pose inconsistency & holding-`E` movement (`src/main.ts:195`, `src/run.js:326, 344`):**
  - `helping` only activates for `r.patient === r.wounded[2]` (when `needsCourier`), so aiding soldiers `#0` or `#1` (or early `#2`) leaves your rifle raised at eye level instead of lowering/looking down.
  - Holding `E` allows full sprint (`WASD + Shift`), and stepping `0.01 m` past `1.35 m` abruptly zeros `100%` of accumulated `aid`/`interaction` progress instead of decaying smoothly or slowing movement while aiding.
- **Public Store audio gaps (`src/sound.ts`):**
  - When `HAS_AMBIENCE` is false (the public Store build), `radio` is `undefined` (`lines 14-16`), making **6 of 12 objective completions silent** (`line 62`), including `TRANSMIT TO LARK` at the church! Synthesize a Web Audio wireless/Morse transmission tone fallback (just like `ring()` for `clipPing`/`brassTink`) when `radio` is missing.
  - Step 11 (`HAND OVER KIT`) plays `paper.ogg` (`line 61`) instead of a medical/kit cue.
  - `sound.resume()` (`lines 45-49`) resets every ambient bed back to full outdoor gain (`1.0`) even if resuming inside a cottage (`outdoor < 1`). Recompute/apply current `outdoor` factor on resume.
  - Missing audio cues: reload/clip insertion, empty dry-fire click, tank cannon blast, material-specific bullet impacts (water, steel, wood, earth, flesh), and soldier gunfire.
- **HUD & Overview Polish:**
  - `#shock` (`src/main.ts:376`) computes rotation once at explosion time; if you turn your head while `#shock` fades over `1 s`, the indicator rotates with your screen instead of tracking the blast's world `(x, z)` bearing every frame.
  - Arrow keys (`ArrowLeft/Right/Up/Down`) still rotate `yaw`/`pitch` while Map (`M`) is open (`src/main.ts:178-183`). Also decide/document whether Map should pause or explicitly show live timer.
  - Timing out after hitting a checkpoint hides `#landings` (`src/main.ts:220`), trapping the player in that checkpoint with no UI option to restart from the beach or choose another sector without refreshing the browser.

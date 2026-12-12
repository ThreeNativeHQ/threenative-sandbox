# Breakwater · Omaha Beach

A fictional WWII field runner mission for ThreeNative. This checkout uses the locally packed ThreeNative core in `../.packages/` with the ScatterField3D tile origin fix. With that package staged, start with `pnpm install && pnpm dev --host 127.0.0.1 --port 5319` in this folder. Open the printed URL in a WebGPU browser. Choose a landing sector before pressing Enter. Easy Green gives you 65 seconds to reach the radio post. Dog Green and Fox Green start 125 metres to either side and allow 80 seconds for the longer crossings. Move with WASD, turn with mouse or arrows and sprint with left Shift. Hold right-click to focus. Left click or press Space to fire once. R refills the counter from the reserve. An empty counter refills automatically while supplies last. The green bar tracks stamina. Open M for the full objective and time remaining. The timer also appears during the last 15 seconds. Tap C to toggle crouching, hold Ctrl for a temporary crouch, or tap Z to toggle prone. Tap the same posture key again to stand. The camera stays above the surf. Hold E near a marked casualty for 1.2 seconds to restore stamina and gain five seconds. M toggles the overview with eight landing sectors, four marked exits and the inland road network. Four side roads climb from the shingle through the bluff. D-1 and D-3 connect to the Vierville lanes, E-3 and F-1 to the Colleville lanes. The central ascent leads to the radio post. A 421-metre back road joins the crossroads behind all three villages. P pauses. Follow twelve objectives from the beach to the aid post. Walk up to dispatches to collect them. After the signal book, follow the marker to the wounded courier and hold E for 1.2 seconds. The courier’s position depends on your landing. Once you give aid, follow the new marker to the dropped satchel. Giving aid early also counts. Hold E for 1.2 seconds at the lookout. Press Q to switch between Colleville and Vierville before reaching the chosen crossroads. The longer Vierville route awards 15 seconds at the crossroads. At Saint-Laurent, enter the cottage and hold E to read the call sign. Return to the church radio and hold E to transmit. Collect the medical kit east of the church and hold E at the aid post across the back road. The bluff radio post, village relay and church save checkpoints. A church retry gives you 45 seconds and keeps any transmitted message.

At the village relay, press Q to follow an optional family message. Q again returns to the main route. Hold E for 1.2 seconds at the cottage table to copy the note and earn 15 seconds once. Keep holding E to read it. The church sends the message alongside the call sign. Before transmission, a retry starts at the relay before the detour.

Each village has one open cottage with a furnished ground floor. In Vierville, look east of the well for the open doorway with the red rug. Schoolbooks and a writing slate are on the table. In Saint-Laurent, look left from the church square for a stone house with green shutters, a red rug and a ledger. In Colleville, follow the road toward Saint-Laurent and look for an open door, blue curtains and a breakfast table set for two. Walk through the doorways without an interaction key. The three burning farmhouses are closed.

Run `pnpm test` for simulation tests and `pnpm build` for the typed web build.

## Blender kits

Hover over **DEV** at the lower right in `pnpm dev` and choose **Dashboard**. Search for `bunkers` or `trenches` in the [Asset Library](/__assets/). The project catalog reads `public/`. The store build includes only the deployed assemblies and sections.

From this folder, run `blender -b --factory-startup -P tools/bunkers.py` or `blender -b --factory-startup -P tools/trenches.py` to regenerate the library GLBs. After either bake, set `THREENATIVE_ENGINE` to the engine checkout and run `"$THREENATIVE_ENGINE/node_modules/.bin/tsx" tools/fort-kit.mts`. The Store ships only the three assembled packs for this kit. They share textures within each pack and keep the original near-view triangles. The two trench runs flank the bunker west of the radio post. The radio post uses the same timber walls and duckboards. The radio post has an open room behind the double doors. The western post is inland of the trenches. The eight side structures remain closed.

## Art credits

- [Rifle Animated](https://sketchfab.com/3d-models/rifle-animated-55e18a2851ba4a23a207015decdbe260) by DJMaesen, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Left arm isolated, posed, rescaled and tinted.
- [FPS animations sniper rifle](https://sketchfab.com/3d-models/fps-animations-sniper-rifle-c15ae8393d824f5b929e3f69691cdd31) by Cransh, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Animation rig and two movement clips retained, original prop removed.
- [M1 Garand](https://sketchfab.com/3d-models/m1-garand-us-rifle-caliber-30-m1-1be4bb0f8c05423abdccb50b779de6e6) by Sky_Hunter, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Main mesh isolated, scaled, repositioned and textures resized in Blender.
- [Hedgehog Tank Trap and Barbed Wire Obstacles](https://sketchfab.com/3d-models/hedgehog-tank-trap-and-barbed-wire-obstacles-ab5417c63f29402b865016afd2ed2891) by flw_ftw. The isolated, centered obstacle and its retextured form remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Poly Haven](https://polyhaven.com/) CC0 [rock_face_03](https://polyhaven.com/a/rock_face_03), coast_sand_01, coast_sand_rocks_02, aerial_grass_rock, cracked_concrete_wall, rusty_metal_02, overcast_soil_puresky.
- [Three.js water normals](https://github.com/mrdoob/three.js/blob/dev/examples/textures/waternormals.jpg) and Anton (see public/OFL.txt).

- The public field uniform, head, pack and skeleton are original meshes with baked cloth shading. The eight animations combine custom poses with retargeted [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) motion (CC0).
- Local cast from the [Ranger lineup](https://sketchfab.com/3d-models/us-ranger-infantry-call-of-duty-2-hd-fb2e52e95ed341929ccfdfc0f6cae9b6) by Nazar Okruzhko and [WW2 German Wehrmacht Soldier](https://sketchfab.com/3d-models/ww2-german-wehrmacht-soldier-8f519608b01247fbb9d7bc119ce961ff) by Tactical_Gamer. Both files declare CC BY 4.0. Figures isolated, skinned and animated with Quaternius CC0 motion clips and custom poses. Keep the local build private until underlying game asset rights are cleared.
- Poly Haven CC0 scans sand_rocks_small_01, coast_rocks_05, coastal_cliff_02, coast_land_rocks_03 and wild_rooibos_bush are reduced for real-time rendering and scattered with ThreeNative InstancedModel.
- [M4A3 Sherman DD](https://sketchfab.com/3d-models/m4a3-sherman-dd-d6c852a6a6d84783b445d9b95d08f587) by 42manako, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Scaled and shaded for moving vehicles and wrecks.
- Blender bunker kit by the project, built from the supplied concept and formwork texture with Poly Haven concrete, planks and rust. The individual sandbags, wire and hedgehog use the same credited beach models as the game.
- The local build uses the supplied concrete and sand JPEGs in public/local. The published source defaults to Poly Haven equivalents.
- The background escort is the sandbox's existing Tripo model from midway-open-pacific/assets/destroyer.hammann.glb. Its three offshore maps use 512 px textures. See that game's docs/asset-provenance.md for the source inventory.
- [WW2 German Transceiver](https://sketchfab.com/3d-models/ww2-german-transceiver-la6nca-95fd31f16cdd4bc484306cce8cf5dbf2) by patroo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), simplified for the handoff.
- Local-only [Wooden Crate](https://sketchfab.com/3d-models/wooden-crate-70d7a6a685d04ce7ace7092b2461e1fa) by Be-Ru, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Keep the local build noncommercial.
- [LCVP Higgins Boat](https://sketchfab.com/3d-models/lcvp-higgins-boat-e2edab27282d415db2351a47d164744b) by Thomas Visonà, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures resized in Blender and the ramp posed for the landing.
- [Trench set](https://sketchfab.com/3d-models/trench-set-f91624a4e7bd4832ba06f8f7f3ff45e5) by Richi_n12 and [War Props](https://sketchfab.com/3d-models/war-props-8f391888328844c59460d2829b37e548) by DittyDos, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures resized and individual pieces separated for placement.
- [LCVP Higgins boat (1945)](https://sketchfab.com/3d-models/lcvp-higgins-boat-1945-92b2ec48991545f7baea8b0954489be8) by RedC130, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Simplified for the offshore fleet. The near boats use Thomas Visonà's model.
- [WW2 German Tiger](https://sketchfab.com/3d-models/ww2-german-tiger-4e40edbadeba4f2f87d70a70a214a2ac) by gabriel.pronovost09, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Joined and reduced for the fictional encounter.
- [Unity Labs Paris](https://unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks) CC0 smoke, flame and explosion sequences. See CREDITS.md.
- ThreeNative procedural vegetation uses seed 1944 with drygrass, meadowgrass, tussock, thornbush, oak and beech. The bluff adds gorse, bramble and marram, baked by `node tools/bake-bluff.mjs` from patched thornbush, salal and savannagrass forms; gorse wears a drawn atlas of spines and yellow blossom. Terrain uses Poly Haven normal maps and an original packed tile of tracks and wetness.

## Supplied asset inventory

Sources under `~/Downloads/ww2-game/`. A built asset is a processed derivative in `public/`. Local assets stay out of version control. All 30 source files are accounted for.

| Source | Use or reason for exclusion |
| --- | --- |
| `fps_animations_sniper_rifle.glb`, `rifle_animated.glb` | Built as `arms.glb` from the movement rig and the second model’s arm. |
| `m1_garand__us_rifle_caliber_.30_m1.glb` | Built as `prop.glb` and reused by the local cast. |
| `us_ranger_infantry_-_call_of_duty_2_hd.glb`, `ww2_german_wehrmacht_soldier.glb` | Local Ranger and defender figures. |
| `lcvp_higgins_boat.glb`, `lcvp_higgins_boat_1945.glb` | Built as `transport.glb` near the player and `landing.glb` for the wider fleet. |
| `m4a3_sherman_dd.glb`, `ww2_german_tiger.glb` | Built as `wreck.glb` and `armor.glb`. |
| `normandy_landing_nazi_artillery_bunker_ww2.glb`, `hedgehog_tank_trap_and_barbed_wire_obstacles.glb` | The imported bunker was retired. The obstacle remains in `hedge.glb`. |
| `trench_set.glb`, `war_props.glb` | Built as `trench.glb` and `props.glb`. The legacy trench file is library-only. Bags, drums, fencing, wire and crates still use the props file. |
| `ww2_german_transceiver__la6nca.glb`, `wooden_crate.glb` | Built `radio.glb` on a local `crate.glb` at the radio post and church. |
| `textures/german-concrete-bunker.jpeg`, `textures/sand.jpeg`, `textures/stones.jpeg` | Local concrete and sand. The stone photo lacks matching relief and repeats visibly, so both builds use the same scanned shingle. |
| `sand_bags.glb`, `sandbag.glb`, `sandbags_-_defense_line.glb` | Omitted to keep a single sandbag material and scale across the defenses. |
| `pzkpfw_vi_tiger_1.glb` | Omitted as a larger, noncommercial duplicate of the selected model. |
| `wehrmacht_ofizier.glb`, `zil-130.glb` | No officer role in this mission. The truck is postwar. |
| `fps_pistol_animations.glb`, `p08_luger_stsndard.glb`, `mp_40_submachine_gun.glb` | The courier has one fixed prop and no alternate first-person rig. The last file also carries a Sketchfab Standard license. |
| `mkii_grenade.glb`, `rg-42.glb`, `stielhandgranate_ww2_german_grenade.glb` | The cast plays a throw gesture. There is no separate handheld or thrown mesh. |

## Rebuilding local assets

Run these steps in the game folder before starting Vite. Restart Vite after adding files. A production build copies `public/`, including ignored local assets. Keep private builds noncommercial.

1. Keep the supplied GLBs in `~/Downloads/ww2-game/`. Put the four in-place clips from [ThreeNative’s Quaternius release](https://github.com/ThreeNativeHQ/threenative-asset-mcp/releases/tag/animation-assets-v0.8.0) in `public/local/ual/`. Remove the `ual1__in_place__` prefix from `Walk_Loop.glb`, `Idle_Loop.glb` and `Crouch_Idle_Loop.glb`, and the `ual2__in_place__` prefix from `OverhandThrow.glb`. The jog donor lives under `assets/acquisitions/`.
2. Run `blender -b --python-exit-code 1 -P tools/ranger.py` followed by `blender -b --python-exit-code 1 -P tools/defender.py`. The second bake needs `public/ranger.glb`. It writes `public/local/defender.glb`. Both share eight actions. The public game uses the original rigged field uniform. Rebuild it with `blender -b --python-exit-code 1 -P tools/ranger.py -- --field` using the same motion clips and the credited Sky_Hunter prop. This path skips both private figures.
3. For local surfaces, place the supplied concrete and sand JPEGs together in `public/local/`, changing each extension to `.jpg`. The presence of `sand.jpg` selects the entire set. The optional processed `public/local/crate.glb` replaces a simple stand.
4. Restore the local ElevenLabs audio as a set under `public/local/`. Use a seamless 16-second `distant.ogg` loop, individual `steps.ogg` and `wade.ogg` footfalls (0.37 and 0.51 seconds), and a 2-second `wireless.ogg` cue. Without this set the game still plays surf, wind, roof fires, impacts, paper pickups and footsteps on five surfaces. No API key is needed at runtime.

Rebuild the first-person prop with `blender -b --python-exit-code 1 -P tools/viewmodel.py`. The three texture maps bake at 2048 × 2048. The Store build checks the 2 MiB download budget and the original triangle count.

The first-person arm ships prebuilt with a 1.25 second Blender walk loop. It lowers in motion and returns to ready when stopping, aiming or firing. Rebuilding requires Blender, `@gltf-transform/core` v4, `@gltf-transform/functions` v4 and `sharp`. Run `blender -b --python-exit-code 1 -P tools/hand.py` followed by `node tools/hand.mjs`. The posed palm and cuff share the animation socket through idle, walk and zoom. Individual fingers keep their pose.

The shore craft ships with the ramp open. The bake joins parts by material, removes the stowed cable and uses ThreeNative’s discrete levels of detail for the hull and remaining cable. To rebuild from the unjoined source, use the sibling engine checkout with its dependencies installed (tested at `6dfdbc6cb0`).

```sh
git show 8393f07:omaha-beach/public/transport.glb > /tmp/omaha-transport-source.glb
../../threenative-engine/node_modules/.bin/tsx tools/transport.mts /tmp/omaha-transport-source.glb
```

The browser and local builds share distance meshes for beach clutter. This script also rebuilds the archived trench source for the library.

```sh
git show 6ff1ecc:omaha-beach/public/trench.glb > /tmp/omaha-trench-source.glb
git show 6ff1ecc:omaha-beach/public/props.glb > /tmp/omaha-props-source.glb
../../threenative-engine/node_modules/.bin/tsx tools/beach-kit.mts /tmp/omaha-trench-source.glb /tmp/omaha-props-source.glb
```

The four coastal scans use world-space stone shading. Run `../../threenative-engine/node_modules/.bin/tsx tools/stone.mts` to strip unused embedded images, UVs and normals from the originals in d6f31e1. The terrain pass rebuilds normals after seating the scans.

## Profiling

With the server on port 5319, use `tools/capture-lock.sh node tools/mission.mjs controls --controls --xvfb` for mouse, stance and firing checks. Run `tools/capture-lock.sh node tools/mission.mjs check` for headed WebGPU keyboard tests and screenshots in `~/Downloads/Omaha`. Run `tools/capture-lock.sh node tools/mission.mjs west --west` to exercise the Vierville branch. Add `--note` to either run to test the family message. Add `--dog` or `--fox` to either run to start on that flank. Each flag selects the corresponding sector through the briefing screen.

Run `tools/capture-lock.sh node tools/profile.mjs` with Vite on 127.0.0.1 port 5319. This collects Chrome DevTools CPU profiles, heap usage, rendered geometry and frame intervals in an uncapped 1440×810 Vulkan window on a private virtual display. The ordinary mission test leaves display synchronization enabled. Append `--paced` to the profiler command to keep browser pacing enabled.

For a second timing pass without CPU sampling, append `--timing-only` to the profile command. The profiler counts main-camera render callbacks and browser frames with at least one new render. It reports the share of those intervals within 16.67 ms. Neither counter measures physical display presentation. `gpuP95` measures GPU execution in milliseconds from distinct resolved timestamps. `gpuSamples` reports the sample count. When none resolve, the profiler reports null for GPU time.

For the Store art set under the private X11 display, run `tools/capture-lock.sh node tools/profile.mjs --store --paced --timing-only --xvfb`. The Store flag selects public art on the development server. The Xvfb flag disables Chromium’s Vulkan presentation surface while keeping the WebGPU adapter. Check the printed vendor and compare runs with identical flags. A colour clear on this virtual display was limited to about 28 FPS with the usual surface and 60 FPS without it. The same flag is available for `tools/browser.mjs`. These tests measure browser callbacks on a virtual display. They cannot establish physical display throughput.

Append `--village` to measure village entry, a walk through the street, the village square and the church without a settling delay. `lowestSecond` counts main-camera draws over the slowest rolling second of each sample.

Append `--crossing` to that Store command to measure the first 8.5-second sprint after shader warm-up. Compare `worst` and `over33` (longest render interval in milliseconds and count above 33.4 ms) between alternating runs. The check fails if the village was missing at the start or the runner covered less than 30 m.

## Movement references

The local [ThreeNative game references](https://github.com/ThreeNativeHQ/threenative-reverse-engineer-mcp) (CC BY 4.0) supplied three design references through the engine MCP. The [ground movement card](https://github.com/etlegacy/etlegacy/blob/240d8ef68afd9e2129340dc827ba8af250a9bc42/src/game/bg_pmove.c#L87) informed the 100 ms velocity change. The [camera motion card](https://github.com/id-Software/Quake-2/blob/372afde46e7defc9dd2d719a1732b8ace1fa096e/game/p_view.c#L958) informed the shared rhythm for footsteps, camera lift and alternating roll. The [mission point targets](https://github.com/OpenDriver2/REDRIVER2/blob/b2d8857426f815007486def9bd23f9a6007a2c64/src_rebuild/Game/C/mission.c#L2091) informed the separation of arrival and held interactions. Breakwater measures accepted travel in metres and dampens motion during focus.

Use `tools/capture-lock.sh node tools/profile.mjs --timing-only --control` to interleave each view with 2.2 seconds of hidden-scene animation frames. The control leaves simulation running. Its p95 is a diagnostic for the browser and simulation together.

## Browser release

The ThreeNative Store links to https://omaha-beach.threenative.com/. Use a desktop browser with WebGPU, a keyboard and a mouse. The public version uses the game's original animated cast and CC0 audio. The local figures, private recordings and source animation bundles stay out of this build.

Run `pnpm build:web` before `wrangler deploy`. The Worker serves only `dist/web`. The Store mode copies reviewed files from `tools/web-assets.txt` and emits credits. Include new runtime assets in that list after checking redistribution rights. A separate route with no script for `omaha-beach.threenative.com/*` lets this custom domain take precedence over the zone's Studio catch-all. Keep it in place between releases.

Run `tools/capture-lock.sh node tools/browser.mjs https://omaha-beach.threenative.com/ live` to check the briefing, village request timing, overview, pause and resume. The prefix names the captures under `~/Downloads/Omaha`. Append `--screens` to resize the open overview through five desktop sizes and check canvas coverage, label clipping and overlaps. Village geometry and shadows warm up before the landing button activates. Cottage papers stream after the runner advances eight metres or opens the overview. Hedges and trees use 64-metre world cells.

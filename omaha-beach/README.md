# Breakwater · Omaha Beach

A fictional WWII field runner mission for ThreeNative. This checkout uses the locally packed ThreeNative core in `../.packages/` with the ScatterField3D tile origin fix. With that package staged, start with `pnpm install && pnpm dev --host 127.0.0.1 --port 5319` in this folder. Open the printed URL in a WebGPU browser. Press Enter, move with WASD, turn with mouse or arrows and sprint with left Shift. Hold right-click to focus. Hold E near a marked casualty for 1.2 seconds to restore stamina and gain five seconds. M toggles reconnaissance. P pauses. Collect each marked dispatch by approaching it, then reach the bluff before time runs out.

Run `pnpm test` for simulation tests and `pnpm build` for the typed web build.

## Art credits

- [Rifle Animated](https://sketchfab.com/3d-models/rifle-animated-55e18a2851ba4a23a207015decdbe260) by DJMaesen, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Left arm isolated, posed, rescaled and tinted.

- [FPS animations sniper rifle](https://sketchfab.com/3d-models/fps-animations-sniper-rifle-c15ae8393d824f5b929e3f69691cdd31) by Cransh, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Animation rig and two movement clips retained, original prop removed.
- [M1 Garand](https://sketchfab.com/3d-models/m1-garand-us-rifle-caliber-30-m1-1be4bb0f8c05423abdccb50b779de6e6) by Sky_Hunter, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Main mesh isolated, scaled, repositioned and textures resized in Blender.
- [Hedgehog Tank Trap and Barbed Wire Obstacles](https://sketchfab.com/3d-models/hedgehog-tank-trap-and-barbed-wire-obstacles-ab5417c63f29402b865016afd2ed2891) by flw_ftw. The isolated, centered obstacle and its retextured form remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Poly Haven](https://polyhaven.com/) CC0 coast_sand_01, coast_sand_rocks_02, aerial_grass_rock, cracked_concrete_wall, rusty_metal_02, overcast_soil_puresky.
- [Three.js water normals](https://github.com/mrdoob/three.js/blob/dev/examples/textures/waternormals.jpg) and Anton (see public/OFL.txt).

## Local Ranger cast

With the user-supplied [Ranger lineup](https://sketchfab.com/3d-models/us-ranger-infantry-call-of-duty-2-hd-fb2e52e95ed341929ccfdfc0f6cae9b6) by Nazar Okruzhko in the original Downloads folder, run `blender -b --python-exit-code 1 -P tools/ranger.py` before starting Vite. It skins the first figure and retargets Quaternius's CC0 Jog_Fwd_Loop in Blender. The generated figure is local only. Without the source, the game uses its own articulated squad. Keep the local build private until third-party game asset rights are cleared.

The Poly Haven scans sand_rocks_small_01, coast_rocks_05, coastal_cliff_02, coast_land_rocks_03 and wild_rooibos_bush are reduced for real-time rendering and scattered with ThreeNative InstancedModel.

With the server on port 5319, run `tools/capture-lock.sh node tools/mission.mjs check` for headed WebGPU keyboard tests and screenshots in ~/Downloads/Omaha.

- [M4A3 Sherman DD](https://sketchfab.com/3d-models/m4a3-sherman-dd-d6c852a6a6d84783b445d9b95d08f587) by 42manako, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Scaled and shaded as background wrecks.
- [Normandy bunker](https://sketchfab.com/3d-models/normandy-landing-nazi-artillery-bunker-ww2-8a079581f69440c89ed0d48fa04c21a6) by 3_COSMO_D, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures resized for runtime.
- The local build uses the supplied concrete, sand and stone JPEGs in public/local. The published source defaults to Poly Haven equivalents.
- The background escort is the sandbox's existing Tripo model from midway-open-pacific/assets/destroyer.hammann.glb. See that game's docs/asset-provenance.md for the source inventory.
- [WW2 German Transceiver](https://sketchfab.com/3d-models/ww2-german-transceiver-la6nca-95fd31f16cdd4bc484306cce8cf5dbf2) by patroo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), simplified for the handoff.
- Local-only [Wooden Crate](https://sketchfab.com/3d-models/wooden-crate-70d7a6a685d04ce7ace7092b2461e1fa) by Be-Ru, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Keep the local build noncommercial.
- [LCVP Higgins Boat](https://sketchfab.com/3d-models/lcvp-higgins-boat-e2edab27282d415db2351a47d164744b) by Thomas Visonà, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures resized in Blender and the ramp posed for the landing.
- [Trench set](https://sketchfab.com/3d-models/trench-set-f91624a4e7bd4832ba06f8f7f3ff45e5) by Richi_n12 and [War Props](https://sketchfab.com/3d-models/war-props-8f391888328844c59460d2829b37e548) by DittyDos, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Textures resized and individual pieces separated for placement.
- [LCVP Higgins boat (1945)](https://sketchfab.com/3d-models/lcvp-higgins-boat-1945-92b2ec48991545f7baea8b0954489be8) by RedC130, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Simplified for the offshore fleet. The near boats use Thomas Visonà's model.
- [WW2 German Tiger](https://sketchfab.com/3d-models/ww2-german-tiger-4e40edbadeba4f2f87d70a70a214a2ac) by gabriel.pronovost09, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Joined and reduced for the fictional encounter.
- [Unity Labs Paris](https://unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks) CC0 smoke, flame and explosion sequences. See CREDITS.md.
- ThreeNative procedural vegetation uses seed 1944 with drygrass, meadowgrass, tussock, thornbush, oak and beech. Terrain uses Poly Haven normal maps and an original packed tile of tracks and wetness.

## Profiling

Run `tools/capture-lock.sh node tools/profile.mjs` with Vite on 127.0.0.1 port 5319. This collects Chrome DevTools CPU profiles, heap usage, rendered geometry and frame intervals in an uncapped 1440×810 Vulkan window on a private virtual display. The ordinary mission test leaves display synchronization enabled.

The checked-in first-person arm is prebuilt. To recreate it from the supplied source files, run `blender -b --python-exit-code 1 -P tools/hand.py` and then `node tools/hand.mjs` with glTF Transform core and functions v4 and sharp available. The posed palm and cuff share the animation socket through idle, walk and zoom. Individual fingers keep their pose.

For a second timing pass without CPU sampling, append `--timing-only` to the profile command. The profiler counts main-camera render callbacks and browser frames with at least one new render. It reports the share of those intervals within 16.67 ms. Neither counter measures physical display presentation.

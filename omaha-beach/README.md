# Breakwater · Omaha Beach

A fictional WWII field runner mission for ThreeNative. Start with `pnpm install && pnpm dev` in this folder. Open the printed URL in a WebGPU browser. Press Enter, move with WASD, turn with mouse or arrows and sprint with left Shift. M toggles reconnaissance. P pauses. Collect each marked dispatch by approaching it, then reach the bluff before time runs out.

Run `pnpm test` for simulation tests and `pnpm build` for the typed web build.

## Art credits

- [FPS animations sniper rifle](https://sketchfab.com/3d-models/fps-animations-sniper-rifle-c15ae8393d824f5b929e3f69691cdd31) by Cransh, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Arms and two movement clips retained, original prop removed.
- [M1 Garand](https://sketchfab.com/3d-models/m1-garand-us-rifle-caliber-30-m1-1be4bb0f8c05423abdccb50b779de6e6) by Sky_Hunter, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Main mesh isolated, scaled, repositioned and textures resized in Blender.
- [Hedgehog Tank Trap and Barbed Wire Obstacles](https://sketchfab.com/3d-models/hedgehog-tank-trap-and-barbed-wire-obstacles-ab5417c63f29402b865016afd2ed2891) by flw_ftw. The isolated, centered obstacle and its retextured form remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Poly Haven](https://polyhaven.com/) CC0 coast_sand_01, coast_sand_rocks_02, aerial_grass_rock, cracked_concrete_wall, rusty_metal_02, kloofendal_overcast_puresky.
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

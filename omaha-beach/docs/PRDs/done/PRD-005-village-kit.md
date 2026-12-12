# PRD-005 — Village kit and furnished cottages

**Status** DONE · Local integration only

## Acceptance criteria

- [x] Match the five reference rows in Blender. Inspect the furnished cutaway and complete cottage.
- [x] Export 39 modules and a game bundle containing 11 house variants, the church and eight street props.
- [x] Replace the shells at all 39 residential sites. Preserve the three open doorways, story tables and roof fires.
- [x] Verify exterior planting around the open homes and church without blocking gates or roadways.
- [x] Check the web build, village routes, collision footprints, story interactions and headed WebGPU views.

## Reuse

Open `art/village/Village.blend` in Blender 5.2. Scene 03 holds the full-scale parts. Scene 05 contains the furnished cottage as one collection instance. Duplicate the instance or drag a collection from the Asset Browser. Scene 06 is the playable ledger room. Scenes 07 and 08 show the church and saloon.

Run `blender -b art/village/Village.blend --python-exit-code 1 -P tools/village.py` from the game directory to rebuild `assets/village/`. The inland stream loads only the combined `houses.glb` through its public symlink. Movement and story locations remain in `src/inland-layout.js`.

## Verification

The first ray test found no church tower. After replacing the old church, the loaded model passes the tower and vehicle checks. The planting check caught a bare church frontage and now passes with beds at both outer corners. The roof test samples across the opening so that an exposed wood rafter can cross the centre.

`node --test tests/{village,stream,cells,churchyard,run,sound,stone}.mjs` passed 95 tests on the village branch. `pnpm build:web` passed the public asset check. Inspected the square, church, car, cottages and interiors using NVIDIA WebGPU.

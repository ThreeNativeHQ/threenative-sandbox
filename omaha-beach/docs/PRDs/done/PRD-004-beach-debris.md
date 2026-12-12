# PRD-004 — Omaha beach debris

**Status:** DONE
**Priority:** P2 — The landing lacks the supplied debris groups.
**Complexity:** 1 (LOW)
**Owner:** Codex
**Depends on:** None

## Acceptance criteria

- [x] Create reusable Blender assets for the reference groups and verify the ThreeNative project catalog before integration. Proof via Blender readback and project source listing. Both returned 32 models before scene integration.
- [x] Place the kit across all eight sectors with zone, route and terrain checks. Proof via `node --test tests/debris.mjs`.
- [x] Verify the shipped assets and inspect the landing at player height. Proof via `pnpm build:web` and headed WebGPU captures.

## Decisions

Use decorative scenery only. Keep game rules unchanged. Use ThreeNative spatial batches for repeated models. After visual review, keep the overturned jeep and detached landing ramp in the library only. The shipped beach uses 30 models.

## Verification

- Blender 5.2 read back 32 marked objects with previews. The project catalog listed 32 GLBs.
- `node --test tests/debris.mjs tests/stone.mjs tests/movement.mjs` passed 37 tests. A rise between the centre and the rim now excludes unsuitable sites.
- `pnpm build:web` passed. All 30 selected models matched their source bytes. The two excluded models were absent from the build.
- The headed WebGPU mission checks through the map ran on NVIDIA Turing. The surf used 2,940,775 triangles and the overview used 3,698,712. Both were within budget.
- The final terrain produced 160 placements across eight sectors. The two reviewed shoreline views now show a dinghy and life rings.

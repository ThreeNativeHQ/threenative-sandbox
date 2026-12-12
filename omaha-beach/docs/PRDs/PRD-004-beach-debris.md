# PRD-004 — Omaha beach debris

**Status:** IN PROGRESS
**Priority:** P2 — The landing lacks the supplied debris groups.
**Complexity:** 1 (LOW)
**Owner:** Codex
**Depends on:** None

## Acceptance criteria

- [x] Create reusable Blender assets for the reference groups and verify the ThreeNative project catalog before integration. Proof via Blender readback and project source listing. Both returned 32 models before scene integration.
- [ ] Place the kit across all eight sectors with zone, route and terrain checks. Proof via `node --test tests/debris.mjs`.
- [ ] Verify the shipped assets and inspect the landing at player height. Proof via `pnpm build:web` and headed WebGPU captures.

## Decisions

Use decorative scenery only. Keep game rules unchanged. Use the existing coast batcher for repeated models.

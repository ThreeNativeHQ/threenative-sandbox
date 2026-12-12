# PRD-005 — Village kit and furnished cottages

**Status:** IN PROGRESS
**Priority:** P2 — Replace generated residential shells while preserving the village route.
**Complexity:** 2 (LOW) · No risk override
**Depends on:** None

## Acceptance criteria

- [ ] Art · Codex · Compare the packed Blender kit with the five reference rows. Verify complete house assets and inspect the furnished cutaway.
- [ ] Library · Codex · Read the exported project catalog and check the bundled house meshes, materials and door clearances.
- [ ] Game · Codex · Stream the Blender houses into every residential site. Preserve the three open doorways, story papers, fire positions and the separate church.
- [ ] Verification · Codex · Check route collisions, story interactions, Store assets and headed WebGPU views of the exterior and interiors.

## Wiring

Blender collections → project GLBs → reviewed Store files → inland stream → InstancedModel. Keep the house footprint data shared with movement, story objectives and sound. Leave unrelated work on the shared branch untouched.

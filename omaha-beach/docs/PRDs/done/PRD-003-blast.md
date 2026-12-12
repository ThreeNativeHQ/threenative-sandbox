# PRD-003 — Beach casualties and tank fire
**Status:** DONE

## Acceptance criteria
- [x] Blender exports the shared wound and projectile meshes with tissue color, normal and roughness maps for local and Store builds.
- [x] Tank rounds leave the rendered muzzle with a continuous fading trace and meet the impact.
- [x] Non-patient beach figures include missing legs and exposed abdominal wounds.
- [x] Close blasts separate posed limbs, settle them on terrain and restore the full rig on replay.
- [x] Inspect headed WebGPU captures and run related tests on all available uniforms.

## Verification
- Blender 5.2 exported the three meshes and packed 256 × 512 tissue, fiber and wetness maps. Rebuild with `blender -b -t 2 -P tools/blast.py -- /tmp/Blast.blend`.
- Headed NVIDIA WebGPU captures with controlled camera, shot and blast timing showed the tracer, both injuries and separated bodies on the field and ranger uniforms.
- TypeScript and 61 related tests passed on both the local integration and PR source. The local Store build passed the public asset check and the exported GLB matched byte for byte.
- Detached parts tumble rigidly from the current pose. The wound meshes move with the hips. No independent soft-body simulation.

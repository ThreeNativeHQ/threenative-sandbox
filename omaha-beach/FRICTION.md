ThreeNative WaveField supplies wave heights and normals. Foam, shoreline and camera styling in `src/sea.ts` and `src/coast.ts` decide the appearance of this beach. The ordered route and countdown in `src/run.js` are gameplay.

`src/foliage.ts` uses InstancedModel cells for coastal scans and ScatterField3D for vegetation. A separate world-cell manifest would duplicate the procedural height and density rules on this short route. Core 0.3.40 applied the tile origin twice for placed vegetation. The local core pack includes the correction in `packages/core/src/scatter-field.ts` and a nonzero-origin regression test.

The sand stretches nonuniformly along X. A uniform Heightfield cannot reproduce its crater edges exactly. `src/beach.js` interpolates the rendered PlaneGeometry triangles only for placement on this beach. The regression compares the result with real Three.js ray hits on both diagonals.

## Patrols and falling uniforms

`NavigationObstacle3D` needs a Recast navmesh and physics context. This route uses fixed-step movement and the same scan transforms as the render batches. `src/rocks.js` derives the beach-specific avoidance footprints during `src/foliage.ts` placement. `tests/stone.mjs` also probes elevated scan vertices.

`Joint3D` needs a separate physics context. `measureBodyCapsules` and `SoftBody3D` target cloth. The bone layout, ground contact and settling poses in `src/ragdoll.ts` depend on the two local Blender rigs. The game keeps those visual decisions and verifies their limits in `tests/ragdoll.mjs`.

`InstancedModel` partitions repeated props, but the stretched terrain and sea in `src/beach.js` are continuous strips. Their visible index ranges depend on this map's row order. The same camera check uses Three.js boxes for static cliff and hedge meshes whose enclosing spheres include large areas of empty space. `tests/stone.mjs` covers the turn back offshore.

The manifest offers GTAO for scene-wide contact shadows. The window problem also needs an apparent gap between fabric and reflected sky. `src/inland.ts` keeps that projection and the shading under farmhouse trim local to the village materials, avoiding an extra screen pass. `tools/mission.mjs` checks that the shading leaves the depth and shadow buffers alone.

The capability search for terrain occlusion returned no static ridge test. The stretched beach grid and its bluff bounds belong to this level. `src/beach.js` checks continuous rows of that grid before drawing static batches. `tests/stone.mjs` covers gaps in the crest and elevated views.

`InstancedModel` cells split the two fallen poses into nine overview draws at 56 m. The 24 fixed aid and casualty placements in `src/fallen.ts` now reuse the beach frustum and pack visible figures into the same two public draws. The update depends on each pose having one instance per part per site. `tests/ragdoll.mjs` checks both models, placement restoration and unchanged buffers on the next frame.

The installed capability search and detail calls returned AnimationPlayer and NavigationAgent3D. The former would duplicate the existing phase-driven mixer in `src/cast.ts`. The latter needs Rapier, Recast and a baked region. The 6 m direct cover checks in `src/infantry.js` use the mission's existing solids and terrain instead.

The installed capability manifest has no deformable nonuniform beach or boot impression support. `src/sand.js` edits the same stretched triangles sampled by `src/beach.js` and checks falling sand against them on the CPU. The GPU particle emitter cannot read that CPU surface. Shape, sand colour and stride timing belong to this game.

The capability manifest offers GPUParticles3D for smoke and sparks. The tracer in `src/effects.ts` follows the rendered tank mesh and the separation in `src/trauma.ts` uses this game's uniform skin groups. Both are art decisions tied to these Blender assets. The existing ragdoll and atlas still drive motion and explosions.

The capability search for explosion particles returned `createMuzzleFlash` and `createExplosionCloud` from `@threenative/core/vfx`. They loop by default, and the one-shot burst clock is not in the public types. Each shot would need a pooled `GPUParticles3D` and a compute pass. `src/effects.ts` replaces the Unity flipbook fireball with `flare()` glow particles in the existing instanced batch. Every effect stays a pure function of event age, so the fixed-step captures stay deterministic.

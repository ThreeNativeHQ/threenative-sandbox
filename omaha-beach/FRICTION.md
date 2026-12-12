ThreeNative WaveField supplies wave heights and normals. Foam, shoreline and camera styling in `src/sea.ts` and `src/coast.ts` decide the appearance of this beach. The ordered route and countdown in `src/run.js` are gameplay.

`src/foliage.ts` uses InstancedModel cells for coastal scans and ScatterField3D for vegetation. A separate world-cell manifest would duplicate the procedural height and density rules on this short route. Core 0.3.40 applied the tile origin twice for placed vegetation. The local core pack includes the correction in `packages/core/src/scatter-field.ts` and a nonzero-origin regression test.

The sand stretches nonuniformly along X. A uniform Heightfield cannot reproduce its crater edges exactly. `src/beach.js` interpolates the rendered PlaneGeometry triangles only for placement on this beach. The regression compares the result with real Three.js ray hits on both diagonals.

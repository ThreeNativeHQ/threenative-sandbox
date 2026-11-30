# stress-lab-godot: the Godot 4.7 arm of the stress lab

This folder rebuilds the ThreeNative stress lab (`../stress-lab/src/scenes/Stress.ts`, `?stress`, the `real` preset) in stock Godot 4.7.1. PRD-944 in the engine repo uses it. Its rows go to `docs/stress-loop/ledger.json` in the engine repo, with `--engine godot`.

`stress.gd` builds the whole scene at runtime, so the project has no imported scene to keep in sync:

| File | What it does |
| --- | --- |
| `stress.gd` | Builds the scene with the same seeded random, call order, counts, sizes and colours as `Stress.ts`. It drives the orbit camera, the walkers and the body re-drop every 8 s. In `measure` mode it writes one CSV row per frame. In `capture` mode it saves the judge frame. |
| `fire_process.gdshader`, `fire_draw.gdshader` | The fires: 12 `GPUParticles3D` of 1,500 sprites, with the curves of `fireMaterial` and `firePositions`. |
| `tools/run.py` | `build` (meshes, float mannequin, release export), gated `capture` and `measure`, `mean`, `selftest`. It imports the gate, lock, window metrics and mean from `../stress-lab-unreal/tools/run.py`. |
| `tools/dequantize.mjs` | Writes a float copy of `mannequin.glb`. Godot refuses `KHR_mesh_quantization`. |

## Mapping

- three.js and Godot are both Y up, right-handed and in metres. Euler XYZ is Rx * Ry * Rz in both. No conversion.
- Meshes: `../stress-lab-unreal/tools/export_meshes.mjs` writes the same three.js primitives that Unreal imports.
- Trees and rocks: `MultiMeshInstance3D`. Houses (walls plus roof) and props: one `MeshInstance3D` each. The 600 props have 600 materials, as in `Stress.ts`.
- Walkers: 120 copies of the mannequin, each playing `Walk_Loop`, moved on their circles by `stress.gd`.
- Physics: Jolt (Godot 4.7's default), 300 `RigidBody3D` boxes of 4 kg on a 360 x 1 x 360 m static box.
- Lights: 16 `OmniLight3D` (`#ff9a4a`, 14 m range, inverse square, no shadows) and the sun along `SUN_DIRECTION`. three.js light units become Godot energy / pi, because Godot multiplies a non-physical energy by pi.
- Sun shadows: four 2048² cascades in a 4096² atlas (16, 48, 96, 160 m). ThreeNative draws three clip levels (16, 48, 160 m), and Godot 4 has no three-split mode.
- Look (`tnmatched`, the ThreeNative `high` tier): filmic tone curve, auto exposure, glow above 1.0, SSAO, SSIL and 4x MSAA. The sky is a procedural gradient, because Godot has no stock clouds.

## Measure

Godot runs physics, scripts and rendering in series on the main thread. So the CPU frame is their sum (`CpuTime`): the main loop up to the draw (stamped from the scene tree and renderer signals) plus the renderer's measured CPU time. `Performance.TIME_PROCESS` is a per-second maximum, so it is not used. GPU time is `viewport_get_measured_render_time_gpu`. Main and shadow draws and triangles come from `viewport_get_render_info`.

```sh
python3 tools/run.py build
python3 tools/run.py measure --run 1
python3 tools/run.py measure --run 2
python3 tools/run.py mean rows/tnmatched-uncapped-1.json rows/tnmatched-uncapped-2.json --out rows/tnmatched-uncapped-mean.json
cd ~/projects/threenative/threenative-engine
pnpm stress:loop record ../threenative-sandbox/stress-lab-godot/rows/tnmatched-uncapped-mean.json \
  --label "Godot 4.7.1 tnmatched" --engine godot --variant "tnmatched&uncapped"
```

## Judge

```sh
python3 tools/run.py capture judge/godot-10s.png
```

The verdict is in `judge/verdict.md`.

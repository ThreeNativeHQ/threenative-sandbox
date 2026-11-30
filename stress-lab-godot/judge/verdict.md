# Visual judge, 2026-11-29

A fresh read-only Opus subagent judged these images: `side-by-side-1.png` (left: ThreeNative `?stress&freezeAt=10`, the frame from `../stress-lab-unreal/judge/tn-10s.png`; right: Godot 4.7.1 `tnmatched`). It also saw `tn-10s.png`, `godot-10s.png` and `godot-10s-run2.png`. All frames are 1280x720 at orbit second 10. The bar is CLOSE on geometry, materials, lights, fires and shadows, the same bar as the Unreal arm.

- geometry: CLOSE. Camera pose, horizon, house grid, roofs, foreground trees, rocks and crates line up almost exactly. Godot runs 1 and 2 are pixel-identical. Only the physics box piles in the centre streets differ (settle timing).
- materials: CLOSE. Wall cream, rock grey and olive ground agree. Godot roofs are a little pinker, and Godot canopies are darker and more teal on their shaded sides.
- lights: CLOSE. Sun direction matches, and the fire glows sit on the same walls. Godot reads cooler and has more contrast. ThreeNative is warmer and a little brighter (haze and bloom).
- fires: CLOSE. The fires are at the same positions with similar size and colour. The ThreeNative bloom halo is larger.
- shadows: CLOSE. Direction and coverage match. Godot shadows are darker and bluer on shaded walls.
- **OVERALL: CLOSE**

Nits, largest first:
1. Godot shaded walls are about 30 to 40 % darker and blue-violet. The sky ambient is cooler than ThreeNative's.
2. Godot canopy shaded sides are about 20 % darker and more teal.
3. Godot has no aerial haze. ThreeNative far trees and the horizon are about 25 to 30 % lighter.
4. The physics box piles are lower in Godot at this frame (settle timing). The box colour is about 30 % darker.
5. The Godot under-horizon blue is about 20 % darker.
6. Godot roofs are 5 to 10 % pinker.
7. The ThreeNative fire bloom halo is about 1.5x larger.
8. ThreeNative is 5 to 10 % warmer and brighter overall.
9. Sky: ThreeNative has clouds, and Godot has a plain gradient (a known difference).

The ThreeNative frame is the 2026-11-10 capture that the Unreal judge used. The stress lab had no install on 2026-11-29, so no fresh capture was taken.

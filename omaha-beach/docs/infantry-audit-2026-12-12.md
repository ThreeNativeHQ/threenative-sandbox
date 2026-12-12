# Infantry behavior and pose audit

## Sources

ThreeNative reverse-engineer MCP via the installed core stdio server. The
[ThreeNative reference catalog](https://github.com/ThreeNativeHQ/threenative-reverse-engineer-mcp)
is CC BY 4.0. The calls were `engine_search_references` and `engine_reference_detail`.

- RTCW's [reaction-time-delay](https://github.com/id-Software/RTCW-SP/blob/70951bc71b730efe6bcb07db7ae76ef0c4ae7c14/src/game/ai_cast_fight.c#L337)
  and [aim-accuracy-ramp](https://github.com/id-Software/RTCW-SP/blob/70951bc71b730efe6bcb07db7ae76ef0c4ae7c14/src/game/ai_cast_fight.c#L1969)
  describe continuous visibility, shorter close reactions and accuracy improving with exposure.
- OpenMoHAA's [ai-cover-and-hide-timing](https://github.com/openmoh/openmohaa/blob/a2f340195975f4f042e28a60b62561dd9a0b2700/code/fgame/actor_cover.cpp#L298)
  describes cover claims, lower eye checks, rejecting poor routes and waiting for the turn before firing.

## Local decisions

Beach allies sprint through the surf and advance in staggered 7.2–8.5 s cycles.
They accelerate at up to 6 m/s² and brake on the approach to cover. Cruise speed
rises from 2.38–2.72 m/s in the surf to 3.15–3.49 m/s on dry sand before turns and drag.
At the line they crouch between short moves. Other patrols retain their 13 s cycle.

A 140° field of view,
80 m range, 0.25–0.5 s continuous sight, turn tolerance of about 3.6° and a second
line from 1.4 m gate standing fire. Losing sight leaves a fixed point for 1.35 s.
A hit probability multiplier rises from 0.45 to 1 in 1.1 s. These are game tuning choices.

Cover uses short direct routes within 6 m to hedgehogs or the seawall. A blocked
low line and clear standing line are required. Partial cover triggers a lower pose.
The terrain ray samples at 25 cm or less. Collision boxes approximate art.
This does not plan detours or simulate crawling. Blast responses and near misses
can interrupt the cycle. The pre-existing casemate and tank scripts remain separate.

## Animation

The asset MCP returned both CC0 Standard archives via `itch_list_downloads` and
`itch_download_asset` after `asset_search`. The in-place GLBs have 65 joints.
UAL1 contains Crouch_Idle_Loop, Crouch_Fwd_Loop, Walk_Loop, Jog_Fwd_Loop and pistol actions.
UAL2 contains LayToIdle, slides and OverhandThrow. Neither supplies prone locomotion.
The local Panzergrenadier download has no animations and embeds CC BY 4.0. It is excluded.

The shipped 13-joint field uniform already uses the Quaternius bake in `tools/ranger.py`.
The left and right thigh, calf and foot vectors drive Thigh1/Shin1 and Thigh-1/Shin-1.
The bake solves the arms around Carry. The live dive layers a chest fold, shoulder
counter-rotation, knee bend and leg extension over Crouch, aligning Hips to the bank.
Travel stays in Battle. The runtime adds a neck joint to lift the head during prone transitions. No new model or pack ships.


For the landing sprint, `src/cast.ts` uses thigh and calf angles sampled from
Quaternius UAL1 Standard `Sprint_Loop` (CC0). It averages the two legs half a
cycle apart and applies the rotations relative to the uniform's bind pose.
The 2.22 m stride follows travel after collision resolution. The chest leans
forward while both arms and Carry turn together around the shoulders.

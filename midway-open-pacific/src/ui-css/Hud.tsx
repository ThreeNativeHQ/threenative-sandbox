import { useUiState } from "@threenative/ui";
import type { GameState } from "../scenes/Midway.js";

/** The flight readouts the instruments publish: clock, ordnance, ammunition and the radio log. */
export function Hud() {
  const state = useUiState<GameState>();
  return (
    <div className="mission-stack">
      <div className="mission">
        <div className="eyebrow" id="mission-phase">
          {state.status}
        </div>
        <h2 id="mission-title">{state.mode}</h2>
      </div>
    </div>
  );
}

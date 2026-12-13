import { useUiState } from "@threenative/ui";
import type { GameState } from "../scenes/Midway.js";

/** Read the same published instruments as the flight scene. */
export function Hud() {
	const state = useUiState<GameState>();
	if (!state) return null;
	return (
		<div className="mission-stack">
			<div className="mission">
				<div className="eyebrow" id="mission-phase">
					{state.status}
				</div>
				<h2 id="mission-title">{state.mode}</h2>
				<div className="mono">ALT {state.altitude} m</div>
				<div className="mono">IAS {state.ias} m/s</div>
				<div className="mono">THR {Math.round(state.throttle * 100)}%</div>
			</div>
		</div>
	);
}

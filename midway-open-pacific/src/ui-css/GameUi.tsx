import { useUiIntent, useUiState } from "@threenative/ui";
import type { GameState } from "../scenes/Midway.js";

import { Hud } from "./Hud.js";

const COMMANDS = [
	["cover", "1  COVER ME - FORM ON MY WING"],
	["strike", "2  ATTACK DESIGNATED SHIP"],
	["engage", "3  ENGAGE ENEMY FIGHTERS"],
	["rtb", "4  RETURN TO CARRIER"],
] as const;

export function GameUi() {
	const state = useUiState<GameState>();
	const send = useUiIntent();
	if (!state) return null;
	const ui = state.ui;
	if (ui === undefined) return null;
	return (
		<div>
			<div
				className={ui.screens.loading ? "panel" : "hidden"}
				id="launch-progress"
			>
				<div className="eyebrow">OPEN PACIFIC</div>
				<h2>{ui.loading.label}</h2>
				<b>{Math.round(ui.loading.progress * 100)}%</b>
			</div>
			<section className={ui.screens.briefing ? "" : "hidden"} id="briefing">
				<header className="brief-top">
					<div className="brand">PACIFIC THEATRE / 1942</div>
					<button
						type="button"
						className="small-button"
						id="brief-help"
						onClick={() =>
							send("midway", { kind: "overlay", id: "pause-overlay" })
						}
					>
						FLIGHT MANUAL
					</button>
				</header>
				<div className="brief-main">
					<div className="eyebrow">04 JUNE 1942 / 06:30 HOURS</div>
					<h1>MIDWAY</h1>
					<div className="sub-title">OPEN PACIFIC</div>
					<div className="loadouts">
						<button
							type="button"
							className={
								ui.loadout.id === "bomb" ? "loadout selected" : "loadout"
							}
							id="loadout-bomb"
							onClick={() => send("midway", { kind: "loadout", id: "bomb" })}
						>
							<b>DIVE-BOMBING</b>
							SBD Dauntless
							<small>1 x heavy + 2 x light bombs</small>
						</button>
						<button
							type="button"
							className={
								ui.loadout.id === "torpedo" ? "loadout selected" : "loadout"
							}
							id="loadout-torpedo"
							onClick={() => send("midway", { kind: "loadout", id: "torpedo" })}
						>
							<b>TORPEDO STRIKE</b>
							TBD-inspired Devastator
							<small>1 x Mark 13 aerial torpedo</small>
						</button>
					</div>
					<div id="loadout-note">{ui.loadout.note}</div>
					<div className="assignment">
						<div className="eyebrow">ASSIGNMENT</div>
						<div className="choices">
							<button
								type="button"
								className={
									ui.assignment.id === "strike" ? "loadout selected" : "loadout"
								}
								onClick={() =>
									send("midway", { kind: "assignment", id: "strike" })
								}
							>
								Carrier strike
							</button>
							<button
								type="button"
								className={
									ui.assignment.id === "surface"
										? "loadout selected"
										: "loadout"
								}
								onClick={() =>
									send("midway", { kind: "assignment", id: "surface" })
								}
							>
								Surface strike
							</button>
							<button
								type="button"
								className={
									ui.assignment.id === "recon" ? "loadout selected" : "loadout"
								}
								onClick={() =>
									send("midway", { kind: "assignment", id: "recon" })
								}
							>
								Scout and report
							</button>
							<button
								type="button"
								className={
									ui.assignment.id === "operation"
										? "loadout selected"
										: "loadout"
								}
								onClick={() =>
									send("midway", { kind: "assignment", id: "operation" })
								}
							>
								Open Pacific
							</button>
						</div>
					</div>
					<div className="start-actions">
						<button
							type="button"
							className="primary"
							id="start-deck"
							onClick={() =>
								send("midway", { kind: "begin", airborne: false, fresh: false })
							}
						>
							TAKE THE DECK
						</button>
						<button
							type="button"
							className="secondary"
							id="start-air"
							onClick={() =>
								send("midway", { kind: "begin", airborne: true, fresh: false })
							}
						>
							AIRBORNE START
						</button>
					</div>
				</div>
			</section>
			<div className={ui.screens.flight ? "" : "hidden"} id="flight-ui">
				<Hud />
				<div className="flight-top">
					<div className="menu-buttons">
						<button
							type="button"
							className="small-button"
							id="btn-map"
							onClick={() =>
								send("midway", { kind: "overlay", id: "map-overlay" })
							}
						>
							M / INTEL
						</button>
						<button
							type="button"
							className="small-button"
							id="btn-pause"
							onClick={() =>
								send("midway", { kind: "overlay", id: "pause-overlay" })
							}
						>
							? MANUAL
						</button>
					</div>
				</div>
				<div
					className={state.mode === "downed" ? "panel" : "panel hidden"}
					id="downed"
				>
					<div className="eyebrow">AIRCRAFT LOST</div>
					<h2>Take another aircraft.</h2>
					<button
						type="button"
						className="primary"
						id="take-aircraft"
						onClick={() => send("midway", { kind: "take-aircraft" })}
					>
						TAKE ANOTHER AIRCRAFT
					</button>
				</div>
			</div>
			<div
				className={
					ui.overlay === "pause-overlay" ? "overlay" : "overlay hidden"
				}
				id="pause-overlay"
			>
				<div className="dialog">
					<div className="heading">
						<div className="eyebrow">SCOUT TWO / FLIGHT MANUAL</div>
						<button
							type="button"
							className="small-button"
							id="close-pause"
							onClick={() => send("midway", { kind: "resume" })}
						>
							CLOSE
						</button>
					</div>
					<h2>Flight manual</h2>
					<p>W / S &nbsp; Throttle</p>
					<p>Arrow keys &nbsp; Pitch and roll</p>
					<p>M &nbsp; Intel &nbsp; · &nbsp; Q &nbsp; Radio</p>
					<div className="dialog-actions">
						<button
							type="button"
							className="primary"
							id="resume"
							onClick={() => send("midway", { kind: "resume" })}
						>
							RETURN TO FLIGHT
						</button>
						<button
							type="button"
							className="secondary"
							id="restart-pause"
							onClick={() => send("midway", { kind: "briefing" })}
						>
							NEW OPERATION
						</button>
					</div>
				</div>
			</div>
			<div
				className={ui.overlay === "map-overlay" ? "overlay" : "overlay hidden"}
				id="map-overlay"
			>
				<div className="dialog map-dialog">
					<div className="heading">
						<h2>The Pacific picture.</h2>
						<button
							type="button"
							className="small-button"
							id="close-map"
							onClick={() => send("midway", { kind: "resume" })}
						>
							M / CLOSE
						</button>
					</div>
					<div className="eyebrow">{ui.assignment.id}</div>
					<p>{ui.assignment.brief}</p>
				</div>
			</div>
			<div
				className={ui.screens.debrief ? "overlay" : "overlay hidden"}
				id="debrief"
			>
				<div className="dialog">
					<h2>{state.status}</h2>
					<button
						type="button"
						className="primary"
						onClick={() => send("midway", { kind: "briefing" })}
					>
						NEW OPERATION
					</button>
				</div>
			</div>
			<div
				className={
					ui.overlay === "command-overlay" ? "overlay" : "overlay hidden"
				}
				id="command-overlay"
			>
				<div className="dialog">
					<div className="heading">
						<div className="eyebrow">SQUADRON SIX / RADIO COMMAND</div>
						<button
							type="button"
							className="small-button"
							id="close-command"
							onClick={() => send("midway", { kind: "resume" })}
						>
							CLOSE
						</button>
					</div>
					<h2>Your wing. Your call.</h2>
					<div id="command-buttons">
						{COMMANDS.map(([id, label]) => (
							<button
								type="button"
								className="secondary"
								key={id}
								onClick={() => send("midway", { kind: "command", id })}
							>
								{label}
							</button>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

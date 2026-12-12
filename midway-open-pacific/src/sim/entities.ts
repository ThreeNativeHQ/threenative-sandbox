/** The live battle's entity records. They are plain objects mutated in place by the simulation. */
import type { IFlightState } from "@threenative/core";
import type { AswState } from "./asw.js";
import type { CarrierAir, DeckState } from "./carrier-ops.js";
import type { IDamageState } from "./damage.js";
import type { AircraftFlight } from "./flight.js";
import type { ITaskOrder, FormationStation } from "./naval.js";
import type { AssistState, IDetached, RescueState } from "./rescue.js";
import type { ScoutAircraft, SearchSector } from "./scouting.js";
import type { IStamp } from "./sortie.js";
import type { SubState } from "./submarine.js";

export interface IHull {
  hullLength: number;
  hullBeam: number;
  /** m; class draught, positive down. A torpedo running deeper than this passes under the hull. */
  draught: number;
}

export interface IDeck {
  deckLength: number;
  deckWidth: number;
  deckHeight: number;
  deckBeam: number;
  /** Metres the usable corridor is shifted to starboard of the ship's origin; 0 when the deck is clear on centreline. */
  deckOffset: number;
}

export interface IShip extends IHull, IDeck {
  id: string;
  name: string;
  team: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  baseSpeed: number;
  hp: number;
  maxHp: number;
  deck: number;
  engine: number;
  aa: number;
  fire: number;
  list: number;
  aviation: number;
  scouts: ScoutAircraft[] | null;
  sectors: SearchSector[] | null;
  air: CarrierAir | null;
  deckState: DeckState | null;
  launchBlocked: string | null;
  recoverBlocked: string | null;
  lostAircraft: number;
  writtenOff: number;
  reserve: number;
  launchCount: number;
  aaTimer: number;
  torpTimer: number;
  sunk: boolean;
  sink: number;
  surfaced: boolean;
  sub: SubState | null;
  baseX: number;
  baseZ: number;
  hunt?: AswState | null;
  /** The mission this deck is committed to, and until when. Re-chosen at the ops cadence. */
  mission: IMission | null;
  aaBearing?: number;
  aaElevation?: number;
  assist?: AssistState | null;
  assistAbort?: AssistState & IDetached;
  assistBenefit?: { floodingDelta: number; fireDelta: number };
  burnReported?: boolean;
  corridorFire?: boolean;
  cruiseHeading?: number;
  deckNotified?: boolean;
  director?: IDirector | null;
  directorTick?: number;
  evadeHeading?: number;
  evadeNext?: number;
  evadeUntil?: number;
  evading?: boolean;
  fireReported?: boolean;
  groupId?: string | null;
  guide?: boolean;
  impacts?: IImpact[];
  lastHostileHit?: IHostileHit;
  lightTimer?: number;
  manoeuvrable?: boolean;
  recovered?: number;
  rejoinUntil?: number;
  rescue?: RescueState | null;
  screenCoverageLost?: number;
  station?: FormationStation | null;
  stationSlot?: string | null;
  support?: boolean;
  task?: ITaskOrder | null;
  wasEvading?: boolean;
  waveTimes?: Record<number, number>;
}

export interface IMission {
  kind: string;
  target: string | null;
  want: Record<string, number>;
  until: number;
}

export interface IDirector {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sampled: number;
}

export interface IHostileHit {
  owner: string | null;
  team: string;
  weapon: string;
  time: number;
}

/** A hit in the ship's own frame, kept for persistent scars and fires. */
export interface IImpact {
  forward: number;
  right: number;
  height: number;
  time: number;
  owner?: string | null;
  team?: string;
  weapon?: string;
  nearMiss?: boolean;
  damage?: number;
}

/**
 * Every fighter, bomber, torpedo plane and flying boat, the player's included. The flight-model
 * fields (`IFlightState`) are filled in by `AircraftFlight` the first time an aircraft flies; the
 * rest are written by the sim as the aircraft needs them, so they are optional here and the
 * player's own record (`IPlayer`) narrows the ones it always has.
 */
export interface IAircraft extends IFlightState {
  id: string;
  team: string;
  kind: string;
  home: string;
  maxHp: number;
  ammo: number;
  bombs: number;
  torpedo: number;
  mode: string;
  age: number;
  think: number;
  target: string | null;
  gunTimer: number;
  attackCooldown: number;
  wing: boolean;
  phase: number;
  damage?: IDamageState;
  lastAttacker?: string | null;
  airframe: string;
  loadout?: string;
  autopilot: boolean;
  nav?: string;
  tactic: string;
  section?: number;
  rearAmmo?: number;
  rearTimer?: number;
  rearLoaded?: number;
  rearReloadUntil?: number;
  rearBarrel?: number;
  rearBlocked?: boolean;
  rearPitch?: number;
  rearYaw?: number;
  gunner?: boolean;
  gunnerPitch?: number;
  gunnerYaw?: number;
  gunnerPrevAutopilot?: boolean;
  gearManual?: boolean;
  autoGearPending?: boolean;
  gearClimbTime?: number;
  heat?: number;
  landingAssist?: string | null;
  launchAssist?: number;
  serviceTime?: number;
  takeoffGrace?: number;
  crashAge?: number;
  crashSettle?: number;
  airDefenceFor?: string;
  airTarget?: string | null;
  avoid?: { x: number; z: number };
  burnRate?: number;
  cannonToggle?: boolean;
  dead?: boolean;
  deckRun?: string;
  departureTime?: number;
  divertNotice?: boolean;
  egressPoint?: { x: number; z: number };
  egressUntil?: number;
  enduranceSeconds?: number;
  extendPoint?: { x: number; z: number };
  extendUntil?: number;
  flight?: AircraftFlight;
  fuelCapacity?: number;
  fuelSample?: { time: number; fuel: number };
  killCredited?: boolean;
  lossCounted?: boolean;
  musterUntil?: number;
  nextDamageRadio?: number;
  recovered?: boolean;
  removed?: boolean;
}

/** The player's aircraft: built with every flight, gun and deck field the HUD and the deck run read. */
export interface IPlayer extends IAircraft {
  airframe: string;
  loadout: string;
  nav: string;
  damage: IDamageState;
  rearAmmo: number;
  rearTimer: number;
  rearLoaded: number;
  rearReloadUntil: number;
  rearBlocked: boolean;
  gunner: boolean;
  gunnerPitch: number;
  gunnerYaw: number;
  gunnerPrevAutopilot: boolean;
  gearManual: boolean;
  autoGearPending: boolean;
  gearClimbTime: number;
  heat: number;
  landingAssist: string | null;
  launchAssist: number;
  serviceTime: number;
  takeoffGrace: number;
  crashAge: number;
  crashSettle: number;
  deckSpeed: number;
  deckLateral: number;
  deckOffset: number;
  chocks: boolean;
}

export interface IBullet {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ttl: number;
  team: string;
  owner: string;
  type: string;
  damage?: number;
}

export interface IBomb {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  team: string;
  owner: string;
  age: number;
  damage: number;
  stamp: IStamp | null;
  dead?: boolean;
}

export interface IAirTorpedo {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  team: string;
  owner: string;
  age: number;
  safe: boolean;
  stamp: IStamp | null;
  dead?: boolean;
}

export interface ITorpedo {
  id: string;
  variantId: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  runDepth: number;
  vx: number;
  vz: number;
  speed: number;
  range: number;
  team: string;
  owner: string;
  stamp: IStamp | null;
  age: number;
  ttl: number;
  distanceRun: number;
  armedAt: number | null;
  armedDistance: number;
}

/** What can put a torpedo in the water: an aircraft, a submarine hull, or an air-dropped torpedo entering the sea. */
export interface ITorpedoSource {
  id: string;
  x: number;
  z: number;
  team: string;
  kind?: string;
  airframe?: string;
  owner?: string;
  stamp?: IStamp | null;
}

export interface IEffect {
  id: string;
  type: string;
  x: number;
  y: number;
  z: number;
  size: number;
  underwater: boolean;
  waterKind?: string;
  waterDepth?: number;
  waterDirection?: number;
  age: number;
  life: number;
}

export interface IRadioLine {
  id: string;
  from: string;
  text: string;
  time: number;
  priority: boolean;
}

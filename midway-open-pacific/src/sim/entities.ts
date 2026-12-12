/** The live battle's entity records. They are plain objects mutated in place by the simulation. */
import type { IFlightControls, IFlightState } from "@threenative/core";
import type { AswState } from "./asw.js";
import type { IReport } from "./battle.js";
import type { CarrierAir, DeckState } from "./carrier-ops.js";
import type { IDamageState } from "./damage.js";
import type { AircraftFlight } from "./flight.js";
import type { ITaskOrder, FormationStation } from "./naval.js";
import type { AssistState, IDetached, RescueState } from "./rescue.js";
import type { ISpeechRequest } from "./radio-script.js";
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

/** Who hit a ship, with what, and for how much. */
export interface IImpactMeta {
  owner: string | null;
  team: string;
  weapon: string;
  nearMiss: boolean;
  damage: number;
}

/** A hit in the ship's own frame, kept for persistent scars and fires. */
export interface IImpact extends IImpactMeta {
  forward: number;
  right: number;
  height: number;
  time: number;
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
  wheelOmega?: number;
  wheelAngle?: number;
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
  /** Only an air torpedo carries `safe`: a bomb leaves it unset, which is how the renderer tells them apart. */
  safe?: undefined;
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
  /** Never set: a torpedo runs level, and the follow camera reads a missing `vy` as zero. */
  vy?: number;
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
  waterDirection?: { x: number; z: number };
  /** Never written by the sim: the ripple field reads it and otherwise sizes the splash from `size`. */
  waterStrength?: number;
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

/** The effect's anchor: any world point, plus the water the event hit when it was on the sea. */
export interface IEffectPoint {
  x: number;
  y?: number;
  z: number;
  waterKind?: string;
  waterDepth?: number;
  waterDirection?: { x: number; z: number };
}

/** What a sim event can carry. Every field is optional because each event type uses a few of them. */
export interface IEventData {
  text?: string;
  priority?: boolean;
  request?: ISpeechRequest;
  distance?: number;
  vel?: { x: number; y: number; z: number };
  at?: { x: number; y: number; z: number };
  material?: "deck" | "water" | "air" | "steel" | "underwater";
  outcome?: string;
  weapon?: string;
  source?: string;
  kind?: string;
  duty?: string;
  wire?: boolean;
  phase?: string;
  salvoes?: number;
  state?: string;
  damage?: number;
  fragments?: boolean;
  cue?: string;
}

/** One queued event for the scene to voice, flash or toast: `type` names it, the rest is its data. */
export interface IGameEvent extends IEventData {
  type: string;
}

/**
 * Edge and cooldown state for voiced alerts. Most keys are one boolean per call ("r01"), set
 * through `setVoiceFlag` by name; the numeric and string fields are the few that hold something else.
 */
export interface IVoiceFlags {
  p01?: boolean;
  p02?: boolean;
  p03?: boolean;
  p04?: boolean;
  p05?: boolean;
  r01?: boolean;
  r02?: boolean;
  r03?: boolean;
  r05?: boolean;
  r06?: boolean;
  r07?: boolean;
  r08?: boolean;
  r09?: boolean;
  r10?: boolean;
  r11?: boolean;
  r13?: boolean;
  r14?: boolean;
  r16?: boolean;
  r20?: boolean;
  r23?: boolean;
  r24?: boolean;
  r26?: boolean;
  r27?: boolean;
  r28?: boolean;
  r29?: boolean;
  r31?: boolean;
  r32?: boolean;
  r33?: boolean;
  r34?: boolean;
  r35?: boolean;
  r36?: boolean;
  r37?: boolean;
  lastAttack?: number;
  wingDamageNext?: number;
  r19next?: number;
  r04id?: string;
}

export interface IPoint3 {
  x: number;
  y: number;
  z: number;
}

/** A moving thing to aim at: a position and, when it has one, its velocity. */
export interface IAimPoint extends IPoint3 {
  vx?: number;
  vy?: number;
  vz?: number;
}

/** What the player's controls hand the simulation each tick; a gunner seat sends the aim fields instead. */
export interface IPilotInput extends IFlightControls {
  aimYaw?: number;
  aimPitch?: number;
  fire?: boolean;
  throttleUp?: boolean;
  throttleDown?: boolean;
}

/** One pair of eyes that can file a report: a lookout, an aircraft or a floatplane. */
export interface IObserver {
  id: string;
  x: number;
  z: number;
  altitude: number;
  range: number;
  delay: number;
  scout?: boolean;
}

/** A believed contact, dead-reckoned to now and dressed as the hull-like record the attack code reads. */
export interface IBelieved extends IReport {
  y: number;
  uncertainty: number;
  age: number;
  deckLength: number;
  deckWidth: number;
  hullLength: number;
  hullBeam: number;
}

/** The atoll's aim point: the facility a repeat strike is flown at, refilled per attacker. */
export interface IIslandAim {
  id: string;
  kind: string;
  team: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  deckLength: number;
  deckWidth: number;
  uncertainty: number;
  age: number;
}

/** What a strike aircraft steers at and bombs. */
export type IStrikeTarget = IBelieved | IIslandAim;

/**
 * Midway as a place to land: a position and none of a ship's deck, so every deck field a carrier
 * has is absent and the return-to-base code reads each as nothing.
 */
export interface IIsland {
  x: number;
  y: number;
  z: number;
  id?: undefined;
  heading?: undefined;
  deckHeight?: undefined;
  deckState?: undefined;
  air?: undefined;
  evadeUntil?: undefined;
  sunk?: undefined;
  deck?: undefined;
}

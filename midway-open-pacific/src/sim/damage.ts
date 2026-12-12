/** Local component damage and contact-only wheel dynamics. No renderer dependency. */
import { clamp, TAU } from "./math.js";
import type { IFlightQuaternion } from "@threenative/core";
import type { IAircraft } from "./entities.js";

export const DAMAGE_ZONES = ["engine", "leftWing", "rightWing", "tail", "fuselage"] as const;
export type DamageZone = (typeof DAMAGE_ZONES)[number];

export const ZONE_POSITIONS: Record<DamageZone, { x: number; y: number; z: number }> = Object.freeze({
  engine: { x: 0, y: 0, z: -3.7 },
  leftWing: { x: -2.5, y: -0.1, z: -0.1 },
  rightWing: { x: 2.5, y: -0.1, z: -0.1 },
  tail: { x: 0, y: 0.1, z: 3.7 },
  fuselage: { x: 0, y: 0.1, z: 0.7 },
});

export interface IDamagePart {
  integrity: number;
  fire: number;
  leak: number;
}

export interface IDamageState {
  engine: IDamagePart;
  leftWing: IDamagePart;
  rightWing: IDamagePart;
  tail: IDamagePart;
  fuselage: IDamagePart;
}

/** The two fields the damage read-outs take off an aircraft or its HUD copy. */
export interface IDamageCarrier {
  damage?: IDamageState;
  engineCut?: boolean;
}

/** An aircraft's pose as the hit and damage maths read it. */
export interface IPose {
  x: number;
  y: number;
  z: number;
  attitude?: IFlightQuaternion;
  heading?: number;
  pitch?: number;
  roll?: number;
}

/** Where a segment first meets one of an aircraft's damage zones, as a fraction of the segment. */
export interface IAircraftHit {
  zone: DamageZone;
  t: number;
  point: { x: number; y: number; z: number };
}

function newPart(): IDamagePart {
  return { integrity: 1, fire: 0, leak: 0 };
}

/** A whole airframe: every zone at full integrity, with no fire and no leak. */
export function newDamageState(): IDamageState {
  return { engine: newPart(), leftWing: newPart(), rightWing: newPart(), tail: newPart(), fuselage: newPart() };
}

export function initDamage(a: IAircraft): IDamageState {
  const damage = newDamageState();
  a.damage = damage;
  a.engineCut = false;
  a.lastAttacker = null;
  return damage;
}

export function poseAxes(a: IPose): {
  r: { x: number; y: number; z: number };
  u: { x: number; y: number; z: number };
  f: { x: number; y: number; z: number };
} {
  let q: IFlightQuaternion | undefined = a.attitude;
  if (!q) {
    const h = -(a.heading || 0) / 2;
    const p = (a.pitch || 0) / 2;
    const r = (a.roll || 0) / 2;
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    const ch = Math.cos(h);
    const sh = Math.sin(h);
    const cr = Math.cos(r);
    const sr = Math.sin(r);
    q = {
      x: sp * ch * cr + cp * sh * sr,
      y: cp * sh * cr - sp * ch * sr,
      z: cp * ch * sr - sp * sh * cr,
      w: cp * ch * cr + sp * sh * sr,
    };
  }
  const { x, y, z, w } = q;
  return {
    r: { x: 1 - 2 * (y * y + z * z), y: 2 * (x * y + z * w), z: 2 * (x * z - y * w) },
    u: { x: 2 * (x * y - z * w), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + x * w) },
    f: { x: -2 * (x * z + y * w), y: -2 * (y * z - x * w), z: -(1 - 2 * (x * x + y * y)) },
  };
}

export function aircraftLocal(a: IPose, p: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const b = poseAxes(a);
  const x = p.x - a.x;
  const y = p.y - a.y;
  const z = p.z - a.z;
  return {
    x: x * b.r.x + y * b.r.y + z * b.r.z,
    y: x * b.u.x + y * b.u.y + z * b.u.z,
    z: -(x * b.f.x + y * b.f.y + z * b.f.z),
  };
}

export function aircraftWorld(a: IPose, p: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const b = poseAxes(a);
  return {
    x: a.x + b.r.x * p.x + b.u.x * p.y - b.f.x * p.z,
    y: a.y + b.r.y * p.x + b.u.y * p.y - b.f.y * p.z,
    z: a.z + b.r.z * p.x + b.u.z * p.y - b.f.z * p.z,
  };
}

export function aircraftHit(
  a: IAircraft,
  start: { x: number; y: number; z: number },
  end: { x: number; y: number; z: number },
): IAircraftHit | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dz = end.z - start.z;
  const len2 = dx * dx + dy * dy + dz * dz;
  const u =
    len2 > 1e-12 ? clamp(((a.x - start.x) * dx + (a.y - start.y) * dy + (a.z - start.z) * dz) / len2, 0, 1) : 0;
  if (
    (start.x + dx * u - a.x) ** 2 + (start.y + dy * u - a.y) ** 2 + (start.z + dz * u - a.z) ** 2 >
    100
  )
    return null;
  const p = aircraftLocal(a, start);
  const q = aircraftLocal(a, end);
  const sx = a.airframe === "tbd" ? 1.19 : a.kind === "fighter" ? 0.82 : 1;
  const zones: [DamageZone, number, number, number, number, number, number][] = [
    ["engine", 0, 0, -3.2, 0.86, 0.85, 1.35],
    ["leftWing", -3.25, -0.1, -0.2, 3.18 * sx, 0.39, 1.3],
    ["rightWing", 3.25, -0.1, -0.2, 3.18 * sx, 0.39, 1.3],
    ["tail", 0, 0.18, 3.9, 2.27, 0.75, 1.0],
    ["fuselage", 0, 0.12, 0.1, 0.74, 0.98, 3.45],
  ];
  let hit: IAircraftHit | null = null;
  for (const [zone, cx, cy, cz, rx, ry, rz] of zones) {
    const x = (p.x - cx) / rx;
    const y = (p.y - cy) / ry;
    const z = (p.z - cz) / rz;
    const ddx = (q.x - p.x) / rx;
    const ddy = (q.y - p.y) / ry;
    const ddz = (q.z - p.z) / rz;
    const A = ddx * ddx + ddy * ddy + ddz * ddz;
    const B = 2 * (x * ddx + y * ddy + z * ddz);
    const C = x * x + y * y + z * z - 1;
    const disc = B * B - 4 * A * C;
    if (A < 1e-12 || disc < 0) continue;
    const t = C <= 0 ? 0 : (-B - Math.sqrt(disc)) / (2 * A);
    if (t < 0 || t > 1 || (hit && hit.t < t)) continue;
    hit = {
      zone,
      t,
      point: {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        z: start.z + (end.z - start.z) * t,
      },
    };
  }
  return hit;
}

export function applyAircraftHit(
  a: IAircraft,
  amount: number,
  zone: DamageZone = "fuselage",
  random: () => number = Math.random,
  incendiary = true,
): { zone: DamageZone; killed: boolean; fire: number; leak: number } | null {
  if (a.hp <= 0 || !Number.isFinite(amount) || amount <= 0) return null;
  const d = a.damage || initDamage(a);
  const part = d[zone] || d.fuselage;
  const max = a.maxHp || 100;
  part.integrity = clamp(
    part.integrity - amount / (max * (zone === "engine" ? 0.68 : zone === "fuselage" ? 1.5 : 0.82)),
    0,
    1,
  );
  a.hp = Math.max(0, a.hp - amount);
  if (zone === "leftWing" || zone === "rightWing" || zone === "fuselage") {
    if (part.integrity < 0.85)
      part.leak = Math.max(part.leak, (1 - part.integrity) * (zone === "fuselage" ? 0.38 : 0.75));
    if (incendiary && part.integrity < 0.78 && a.fuel > 0 && random() < 0.34 + part.leak * 0.24)
      part.fire = Math.min(1, Math.max(0.12, part.fire) + (amount / max) * 0.65);
  } else if (zone === "engine") {
    part.leak = Math.max(part.leak, 1 - part.integrity);
    if (incendiary && part.integrity < 0.75 && random() < 0.4)
      part.fire = Math.min(1, part.fire + 0.18 + (amount / max) * 0.45);
  }
  if (d.engine.integrity < 0.06) a.engineCut = true;
  if (d.leftWing.integrity < 0.035 || d.rightWing.integrity < 0.035 || d.tail.integrity < 0.025) a.hp = 0;
  return { zone, killed: a.hp <= 0, fire: part.fire, leak: part.leak };
}

export function damageModifiers(a: IDamageCarrier): {
  power: number;
  lift: number;
  drag: number;
  roll: number;
  controls: number;
} {
  const d = a.damage;
  if (!d) return { power: 1, lift: 1, drag: 0, roll: 0, controls: 1 };
  return {
    power: a.engineCut ? 0 : clamp((d.engine.integrity - 0.04) / 0.96, 0, 1),
    lift: 0.25 + 0.375 * (d.leftWing.integrity + d.rightWing.integrity),
    drag: (2 - d.leftWing.integrity - d.rightWing.integrity) * 0.031 + (1 - d.fuselage.integrity) * 0.018,
    roll: (d.leftWing.integrity - d.rightWing.integrity) * 0.014,
    controls: 0.2 + 0.8 * d.tail.integrity,
  };
}

export function stepDamage(target: IAircraft | ShipDamage, dt: number): ShipDamage | undefined {
  // A ship record and an aircraft record travel the same call site. The ship record carries a
  // `capacity` block and five functional zones; the aircraft record carries `damage` parts and hp.
  if (isShipDamage(target)) return stepShipDamage(target, dt);
  const a = target;
  if (!a.damage || a.hp <= 0 || dt <= 0) return;
  if (dt > 0.1) {
    const n = Math.ceil(dt / 0.1);
    for (let i = 0; i < n; i += 1) stepDamage(a, dt / n);
    return;
  }
  const d = a.damage;
  let totalLeak = 0;
  let totalFire = 0;
  for (const zone of DAMAGE_ZONES) {
    const p = d[zone];
    if (zone !== "engine") totalLeak += p.leak;
    if (p.fire > 0) {
      const starved = a.fuel <= 0 || (zone === "engine" && a.engineCut);
      p.fire = clamp(p.fire + dt * (starved ? -0.12 : p.leak * 0.023 + 0.0015), 0, 1);
      p.integrity = Math.max(0, p.integrity - p.fire * dt * 0.003);
      totalFire += p.fire;
    }
  }
  const capacity = a.id === "player" ? 100 : a.fuelCapacity || 600;
  a.fuel = Math.max(0, a.fuel - dt * (totalLeak * 0.46 + totalFire * 0.12) * (capacity / 100));
  a.hp = Math.max(0, a.hp - dt * totalFire * 0.9);
  if (d.engine.integrity < 0.06) a.engineCut = true;
  if (d.leftWing.integrity < 0.035 || d.rightWing.integrity < 0.035 || d.tail.integrity < 0.025) a.hp = 0;
}

export function damageSummary(a: IDamageCarrier): string[] {
  if (!a.damage) return [];
  const out: string[] = [];
  const names: Record<DamageZone, string> = {
    engine: "ENGINE",
    leftWing: "PORT WING",
    rightWing: "STARBOARD WING",
    tail: "TAIL",
    fuselage: "FUSELAGE",
  };
  for (const key of DAMAGE_ZONES) {
    const d = a.damage[key];
    if (d.fire > 0.06) out.push(`${names[key]} FIRE`);
    else if (d.integrity < 0.45) out.push(`${names[key]} DAMAGED`);
  }
  if ((["leftWing", "rightWing", "fuselage"] as const).some((z) => a.damage![z].leak > 0.08)) out.push("FUEL LEAK");
  if (a.damage.engine.leak > 0.2) out.push("OIL LEAK");
  if (a.engineCut) out.push("ENGINE OFF");
  return out;
}

export function stepWheels(p: IAircraft, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const contact = p.mode === "deck" || p.mode === "arrest";
  if (contact) p.wheelOmega = Math.max(0, (p.deckSpeed || 0) / 0.35);
  else if (p.mode === "service") p.wheelOmega = 0;
  else
    p.wheelOmega =
      (p.wheelOmega || 0) * Math.exp(-dt * ((p.gearPos ?? 1) < 0.65 ? 3.2 : 0.64));
  if (p.wheelOmega! < 0.02) p.wheelOmega = 0;
  p.wheelAngle = (((p.wheelAngle || 0) + p.wheelOmega! * dt) % TAU + TAU) % TAU;
}

/**
 * Ship damage as a handful of functional outcomes, not a hit-point tally. Each field is severity
 * (0 untouched, 1 destroyed); `flooding` and `fireRate` are rates in severity per second. The
 * capacity block is the class's own damage pool, so a destroyer and a carrier do not share a scale.
 */
export const SHIP_DAMAGE_ZONES = ["hull", "propulsion", "fire", "aviation", "weapons"] as const;
export type ShipDamageZone = (typeof SHIP_DAMAGE_ZONES)[number];

/** A class's real damage pool and real armament. The drawn gun count is never an input here. */
export interface IShipCapacity {
  hull: number;
  propulsion: number;
  aviation: number;
  weapons: number;
  aa: number;
  mainGuns: number;
}

export interface ShipDamage {
  /** hull/flooding */
  hull: number;
  /** propulsion and steering */
  propulsion: number;
  /** fire, as a severity: 0 cold, 1 ablaze */
  fire: number;
  /** aviation/deck */
  aviation: number;
  /** weapons and sensors */
  weapons: number;
  /** hull severity gained per second while the ship is taking water */
  flooding: number;
  /** fire severity gained per second while the fire still has fuel to spread into */
  fireRate: number;
  capacity: IShipCapacity;
}

/** Severity per second a fresh fire spreads at, before it runs out of fuel and burns down. */
const FIRE_SPREAD = 0.1;
/** Per second the fire's own spread potential decays; once it reaches zero the fire burns out. */
const FIRE_FADE = 0.025;
/** Per second an unspread fire consumes itself. */
const FIRE_BURNOUT = 0.05;
/** Hull severity per second added by a fully open flooding rate. */
const FLOOD_RATE = 0.06;
/** Flooding grows itself as the hull weakens, so a bad hit keeps taking water. */
const FLOOD_GROWTH = 0.05;
/** A hit this size into a magazine-sized charge raises one unit of fire severity. */
const FIRE_HIT_CAPACITY = 400;

const clamp01 = (n: number): number => clamp(n, 0, 1);

/**
 * Real, cited fits per class. Cosmetic model guns are never read: a hull gets the armament its
 * class actually carried, so a decorative AA mount cannot turn a carrier into a gun platform.
 */
function capacityOf(hull: number, propulsion: number, aviation: number, weapons: number, aa: number, mainGuns: number): IShipCapacity {
  return Object.freeze({ hull, propulsion, aviation, weapons, aa, mainGuns });
}

/** The fit of a class; a kind with no entry is a destroyer. Returns a fresh, frozen record. */
export function classCapacity(kind: string): IShipCapacity {
  if (kind === "carrier") return capacityOf(420, 180, 160, 90, 8, 0);
  if (kind === "battleship") return capacityOf(620, 240, 20, 220, 12, 9);
  if (kind === "cruiser") return capacityOf(260, 130, 40, 120, 8, 10);
  if (kind === "submarine") return capacityOf(70, 55, 0, 30, 1, 1);
  return capacityOf(110, 80, 0, 45, 4, 5);
}

/** A ship damage record with every field set, frozen like every record this module returns. */
function shipDamage(
  hull: number,
  propulsion: number,
  fire: number,
  aviation: number,
  weapons: number,
  flooding: number,
  fireRate: number,
  capacity: IShipCapacity,
): ShipDamage {
  return Object.freeze({ hull, propulsion, fire, aviation, weapons, flooding, fireRate, capacity });
}

/** A pristine ship of the given class capacity. Returns a fresh, frozen record. */
export function initShipDamage(capacity: IShipCapacity): ShipDamage {
  return shipDamage(0, 0, 0, 0, 0, 0, 0, Object.freeze({ ...capacity }));
}

/** True only for a ship damage record; lets `stepDamage` serve the aircraft record unchanged. */
export function isShipDamage(target: IAircraft | ShipDamage): target is ShipDamage {
  const record = target as ShipDamage;
  return (
    !!record &&
    typeof record === "object" &&
    typeof record.capacity === "object" &&
    record.capacity !== null &&
    typeof record.flooding === "number" &&
    typeof record.hull === "number" &&
    !("integrity" in record)
  );
}

/**
 * One hit into one functional zone. `r01` is the simulation's seeded draw (0..1): it decides
 * ignition, never position or amount. Returns a new frozen record; the input is untouched.
 */
export function applyHit(damage: ShipDamage, zone: ShipDamageZone, amount: number, r01: number): ShipDamage {
  if (!damage || !Number.isFinite(amount) || amount <= 0) return damage;
  const cap = damage.capacity;
  let hull = damage.hull;
  let propulsion = damage.propulsion;
  let fire = damage.fire;
  let aviation = damage.aviation;
  let weapons = damage.weapons;
  let flooding = damage.flooding;
  let fireRate = damage.fireRate;
  if (zone === "fire") {
    fire = clamp01(damage.fire + amount / FIRE_HIT_CAPACITY);
    fireRate = Math.max(damage.fireRate, FIRE_SPREAD);
    return shipDamage(hull, propulsion, fire, aviation, weapons, flooding, fireRate, cap);
  }
  if (zone === "hull") hull = clamp01(damage.hull + amount / cap.hull);
  else if (zone === "propulsion") propulsion = clamp01(damage.propulsion + amount / cap.propulsion);
  else if (zone === "aviation") aviation = clamp01(damage.aviation + amount / cap.aviation);
  else weapons = clamp01(damage.weapons + amount / cap.weapons);
  // A hull hit opens the ship: flooding scales with how far the hull has already gone.
  if (zone === "hull") flooding = Math.max(damage.flooding, hull * FLOOD_RATE);
  // A hard hit can ignite. The draw only decides the ignition, which is why it is an argument.
  const chance = zone === "aviation" ? 0.25 : 0.35;
  if (Number.isFinite(r01) && r01 < chance) {
    fire = clamp01(Math.max(damage.fire, 0.1) + amount / FIRE_HIT_CAPACITY);
    fireRate = Math.max(damage.fireRate, FIRE_SPREAD);
  }
  return shipDamage(hull, propulsion, fire, aviation, weapons, flooding, fireRate, cap);
}

/** Repair one zone by an absolute amount. Only that zone (and its own flooding) is restored. */
export function applyRepair(damage: ShipDamage, zone: ShipDamageZone, amount: number): ShipDamage {
  if (!damage || !Number.isFinite(amount) || amount <= 0) return damage;
  const cap = damage.capacity;
  let hull = damage.hull;
  let propulsion = damage.propulsion;
  let fire = damage.fire;
  let aviation = damage.aviation;
  let weapons = damage.weapons;
  let flooding = damage.flooding;
  let fireRate = damage.fireRate;
  if (zone === "fire") {
    fire = clamp01(damage.fire - amount / FIRE_HIT_CAPACITY);
    fireRate = fire > 0 ? damage.fireRate : 0;
    return shipDamage(hull, propulsion, fire, aviation, weapons, flooding, fireRate, cap);
  }
  if (zone === "hull") hull = clamp01(damage.hull - amount / cap.hull);
  else if (zone === "propulsion") propulsion = clamp01(damage.propulsion - amount / cap.propulsion);
  else if (zone === "aviation") aviation = clamp01(damage.aviation - amount / cap.aviation);
  else weapons = clamp01(damage.weapons - amount / cap.weapons);
  if (zone === "hull" && hull <= 0) flooding = 0;
  return shipDamage(hull, propulsion, fire, aviation, weapons, flooding, fireRate, cap);
}

/** Flooding and fire move over time; a fire that runs out of spread burns down to nothing. */
function stepShipDamage(damage: ShipDamage, dt: number): ShipDamage {
  if (!(dt > 0)) return damage;
  let hull = damage.hull;
  let fire = damage.fire;
  let flooding = damage.flooding;
  let fireRate = damage.fireRate;
  if (flooding > 0) {
    hull = clamp01(hull + flooding * dt);
    flooding = clamp01(flooding + hull * FLOOD_GROWTH * dt);
  }
  if (fire > 0 || fireRate > 0) {
    if (fireRate > 0) {
      fire = clamp01(fire + fireRate * dt);
      fireRate = Math.max(0, fireRate - FIRE_FADE * dt);
    } else {
      fire = clamp01(fire - FIRE_BURNOUT * dt);
    }
  }
  return shipDamage(hull, damage.propulsion, fire, damage.aviation, damage.weapons, flooding, fireRate, damage.capacity);
}

/** Fraction of ordered speed the ship can still make. Flooding drags, propulsion decides. */
export function speedFactor(damage: ShipDamage): number {
  if (!damage) return 1;
  return clamp01((1 - clamp01(damage.propulsion)) * (1 - 0.5 * clamp01(damage.hull)));
}

/** Fraction of ordered turn the ship can still hold. Steering lives in the propulsion zone. */
export function turnFactor(damage: ShipDamage): number {
  if (!damage) return 1;
  return clamp01(1 - clamp01(damage.propulsion));
}

/** Only a hull with a flight deck answers; a destroyer never inherits carrier deck logic. */
export function canOperateAircraft(damage: ShipDamage): boolean {
  if (!damage || damage.capacity.aviation <= 0 || damage.hull >= 1) return false;
  return damage.aviation < 0.5 && damage.hull < 0.75 && damage.fire < 0.5;
}

/** Real armament only: capacity is the class's own fit, never a cosmetic modelled gun count. */
export function weaponsAvailable(damage: ShipDamage): boolean {
  if (!damage || damage.capacity.weapons <= 0 || damage.hull >= 1) return false;
  return damage.weapons < 1;
}

/**
 * SBD main-gear geometry shared with the imported Douglas (src/render/imported-aircraft.ts), and the
 * undercarriage parts the imported Zero (src/render/imported-fleet.ts) builds its own gear from.
 *
 * Every part is collected per material and merged, so a leg draws as a handful of meshes however much
 * detail it carries. Materials come from the shared `mat()` cache: a dispose frees geometry only.
 */
import { mergeParts } from "@threenative/core";
import * as T from "three";
import { mat } from "./assets.js";

/**
 * Main-gear hinge height in the Douglas frame. The measured wing at the mount (x ±1.51, z -0.65)
 * has its belly at -0.672 m and its upper skin at -0.495 m: the hinge sits 5.2 cm into the belly,
 * and the strut cap (local y <= +0.035) stays 9 cm under the upper skin.
 */
export const DAUNTLESS_HINGE_Y = -0.62;
/** How far the hinge sinks as the leg folds, so the stowed fairing door closes on the belly. */
export const DAUNTLESS_STOW_DROP = 0.04;
/** Where the fixed tailwheel's strut meets the fuselage; `createDouglas` measures the belly here. */
export const DAUNTLESS_TAIL_STRUT_Z = 4.33;

type V3 = readonly [number, number, number];
const UP = new T.Vector3(0, 1, 0);
const ONE = new T.Vector3(1, 1, 1);
const v = (p: V3) => new T.Vector3(p[0], p[1], p[2]);

/** The shared-cache materials one undercarriage is drawn with. `paint` is the airframe's own. */
export interface IGearMaterials {
  rubber: T.Material;
  alloy: T.Material;
  steel: T.Material;
  dark: T.Material;
  chrome: T.Material;
  hose: T.Material;
  paint: T.Material;
}

export function gearMaterials(paint: T.Material): IGearMaterials {
  return {
    rubber: mat(0x15181a, { roughness: 0.95, metalness: 0 }),
    alloy: mat(0xa3abae, { metalness: 0.8, roughness: 0.32 }),
    steel: mat(0x84939b, { metalness: 0.85, roughness: 0.26 }),
    dark: mat(0x26333c, { metalness: 0.7, roughness: 0.35 }),
    chrome: mat(0xdfe4e6, { metalness: 0.94, roughness: 0.14 }),
    hose: mat(0x0e1012, { metalness: 0.05, roughness: 0.75 }),
    paint,
  };
}

/** Collects placed geometry per material, then draws each material as one merged mesh. */
export class GearParts {
  private readonly sets = new Map<T.Material, T.BufferGeometry[]>();

  add(material: T.Material, geometry: T.BufferGeometry, at?: T.Matrix4): this {
    if (at) geometry.applyMatrix4(at);
    const list = this.sets.get(material) ?? [];
    list.push(geometry);
    this.sets.set(material, list);
    return this;
  }

  /** A cylinder from `a` (radius `ra`) to `b` (radius `rb`). */
  rod(material: T.Material, a: V3, b: V3, ra: number, rb = ra, segments = 12): this {
    const d = v(b).sub(v(a));
    return this.add(material, new T.CylinderGeometry(rb, ra, d.length(), segments), along(a, b));
  }

  /** A box whose length runs from `a` to `b`; `width` lies on the box's own x. */
  bar(material: T.Material, a: V3, b: V3, width: number, depth: number): this {
    const length = v(b).distanceTo(v(a));
    return this.add(material, new T.BoxGeometry(width, length, depth), along(a, b));
  }

  /** Merge each material into one mesh under `parent`, and free the source parts. */
  build(parent: T.Object3D, name: string): void {
    for (const [material, list] of this.sets) {
      const geometry =
        list.length === 1
          ? list[0]!
          : mergeParts(
              list.map((part) => ({ geometry: part })),
              { label: name, preserve: ["uv", "normal"] },
            );
      if (list.length > 1) for (const part of list) part.dispose();
      const mesh = new T.Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    this.sets.clear();
  }
}

/** The placement that stands a +Y-up primitive centred between `a` and `b`. */
function along(a: V3, b: V3): T.Matrix4 {
  const d = v(b).sub(v(a));
  return new T.Matrix4().compose(
    v(a).add(v(b)).multiplyScalar(0.5),
    new T.Quaternion().setFromUnitVectors(UP, d.normalize()),
    ONE,
  );
}

/** Lathe space (profile on +Y) to an axle along X, the profile's +Y face toward `side`. */
const onAxle = (side: number) => new T.Matrix4().makeRotationZ((-side * Math.PI) / 2);

const lathe = (points: readonly (readonly [number, number])[], R: number, h: number, segments: number) =>
  new T.LatheGeometry(
    points.map(([r, y]) => new T.Vector2(r * R, y * h)),
    segments,
  );

/** Balloon sidewall, bead to crown, as (radius / R, |offset| / half-width). */
const SIDEWALL = [
  [0.58, 0.8], [0.64, 0.9], [0.71, 0.965], [0.78, 0.995], [0.84, 1], [0.9, 0.97],
  [0.945, 0.9], [0.975, 0.8], [0.993, 0.69], [1, 0.6],
] as const;
/** Bead, out over one sidewall, across the flattened crown and its three tread grooves, back in. */
const TIRE: readonly (readonly [number, number])[] = [
  ...SIDEWALL.map(([r, y]) => [r, -y] as const),
  ...[-0.34, 0, 0.34].flatMap((g) => [[1, g - 0.11], [0.98, g - 0.05], [0.98, g + 0.05], [1, g + 0.11]] as const),
  ...[...SIDEWALL].reverse(),
];
/** Cast wheel face, rim lip to dust cap; ordered so the lathe's normals face out of the wheel. */
const HUB_FACE = [
  [0.591, 0.545], [0.606, 0.773], [0.583, 0.891], [0.543, 0.836], [0.5, 0.636], [0.429, 0.5],
  [0.257, 0.455], [0.214, 0.618], [0.171, 0.773], [0.1, 0.818], [0.086, 0.955], [0.043, 1.018], [0, 1.036],
] as const;
/** The inboard rim ring a main wheel shows around its brake drum. */
const HUB_INBOARD_RIM = [[0.4, -0.636], [0.543, -0.773], [0.583, -0.891], [0.606, -0.773], [0.591, -0.545]] as const;

export interface IProfiledWheelOptions {
  /** Names the tire, the mesh deck-contact probes and capture scripts address. */
  name: string;
  segments?: number;
  lugs?: number;
  /** Which way the dressed outer face looks along X: +1 or -1. */
  side?: number;
  /** A full cast face on both sides (a tailwheel), or an outer face and a rim round the brake. */
  faces?: "both" | "outboard";
}

/**
 * A wheel on an axle along X, centred on the group origin: a lathe-profiled tire of exactly
 * `radius` and `width`, and a cast hub with lug bolts and lightening pockets. Rotate the group about
 * X to roll it. The tire alone carries `userData.wheelContact`.
 */
export function createProfiledWheel(
  radius: number,
  width: number,
  m: IGearMaterials,
  options: IProfiledWheelOptions,
): T.Group {
  const { name, segments = 32, lugs = 8, side = 1, faces = "outboard" } = options;
  const h = width / 2;
  const wheel = new T.Group();
  wheel.name = `${name} assembly`;
  const tire = new T.Mesh(lathe(TIRE, radius, h, segments).applyMatrix4(onAxle(side)), m.rubber);
  tire.name = name;
  tire.userData.wheelContact = true;
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);
  const hub = new GearParts();
  const dress = (face: number) => {
    const points = face > 0 ? HUB_FACE : HUB_FACE.map(([r, y]) => [r, -y] as const).reverse();
    hub.add(m.alloy, lathe(points, radius, h, Math.max(16, segments - 8)), onAxle(side));
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2;
      const b = a + Math.PI / lugs;
      const bolt = new T.CylinderGeometry(0.032 * radius, 0.032 * radius, 0.2 * h, 6);
      bolt.translate(Math.sin(a) * 0.29 * radius, face * 0.52 * h, Math.cos(a) * 0.29 * radius);
      hub.add(m.steel, bolt, onAxle(side));
      const pocket = new T.CircleGeometry(0.045 * radius, 10).rotateX(-face * Math.PI / 2);
      pocket.translate(Math.sin(b) * 0.385 * radius, face * 0.515 * h, Math.cos(b) * 0.385 * radius);
      hub.add(mat(0x0b0d0f, { roughness: 0.9, metalness: 0 }), pocket, onAxle(side));
    }
  };
  dress(1);
  if (faces === "both") dress(-1);
  else hub.add(m.alloy, lathe(HUB_INBOARD_RIM, radius, h, Math.max(16, segments - 8)), onAxle(side));
  hub.build(wheel, `${name} hub`);
  return wheel;
}

export interface IOleoOptions {
  barrel: number;
  piston: number;
  /** Unit vector toward the torque links; omit for no links. */
  aft?: V3;
  /** A forged knuckle at the foot (a half-fork leg); off where a fork crown takes the foot. */
  knuckle?: boolean;
}

/**
 * An oleo-pneumatic leg from `top` to `bottom`: painted cylinder barrel, machined gland collar and
 * wiper ring, chrome piston, an optional forged knuckle, and the torque scissor links behind it.
 */
export function addOleo(parts: GearParts, m: IGearMaterials, top: V3, bottom: V3, o: IOleoOptions): void {
  const A = v(top);
  const d = v(bottom).sub(A);
  const length = d.length();
  d.normalize();
  const at = (t: number, off: T.Vector3 = new T.Vector3()): V3 => A.clone().addScaledVector(d, t).add(off).toArray();
  const gland = length * 0.47;
  parts.rod(m.paint, top, at(gland), o.barrel, o.barrel, 16);
  parts.rod(m.steel, at(gland - 0.004), at(gland + 0.035), o.barrel * 1.2, o.barrel * 1.2, 16);
  parts.rod(m.dark, at(gland + 0.035), at(gland + 0.047), o.piston * 1.2, o.piston * 1.2, 16);
  parts.rod(m.chrome, at(gland + 0.047), bottom, o.piston, o.piston, 16);
  if (o.knuckle) parts.rod(m.steel, at(length - 0.07), at(length + 0.05), o.piston * 1.3, o.piston * 1.2, 12);
  if (!o.aft) return;
  // Hinged V scissor: upper link from the gland collar, lower link to the foot, a pin at each joint.
  const aft = v(o.aft);
  const ends = [gland + 0.045, gland + (length - gland) * 0.42, length - 0.06] as const;
  const upper = at(ends[0], aft.clone().multiplyScalar(o.piston + 0.012));
  const knee = at(ends[1], aft.clone().multiplyScalar(o.barrel + 0.09));
  const lower = at(ends[2], aft.clone().multiplyScalar(o.piston + 0.012));
  parts.bar(m.steel, upper, knee, 0.026, 0.014);
  parts.bar(m.steel, knee, lower, 0.026, 0.014);
  const pin = new T.Vector3().crossVectors(d, aft).normalize().multiplyScalar(0.026);
  for (const p of [upper, knee, lower]) parts.rod(m.dark, v(p).sub(pin).toArray(), v(p).add(pin).toArray(), 0.013, 0.013, 8);
}

/**
 * A tapered gear-leg fairing door: a bevelled plate whose top edge sits at `top` and bottom edge at
 * `bottom`, lying across `normal` (unit, pointing away from the leg).
 */
export function addFairing(
  parts: GearParts,
  material: T.Material,
  top: V3,
  bottom: V3,
  normal: V3,
  widthTop: number,
  widthBottom: number,
  thickness: number,
): void {
  const down = v(bottom).sub(v(top));
  const length = down.length();
  const s = new T.Shape();
  const r = Math.min(0.05, widthBottom * 0.25);
  // Square leading edge, a gently tapered trailing edge, and rounded lower corners.
  s.moveTo(-widthTop / 2, 0);
  s.lineTo(widthTop / 2, 0);
  s.lineTo(widthBottom / 2, -length + r);
  s.quadraticCurveTo(widthBottom / 2, -length, widthBottom / 2 - r, -length);
  s.lineTo(-widthBottom / 2 + r, -length);
  s.quadraticCurveTo(-widthTop / 2, -length, -widthTop / 2, -length + r);
  s.closePath();
  const bevel = Math.min(0.004, thickness / 4);
  const plate = new T.ExtrudeGeometry(s, {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 4,
  });
  plate.translate(0, -bevel, -thickness / 2 + bevel);
  const y = down.normalize().negate();
  const z = v(normal).normalize();
  const x = new T.Vector3().crossVectors(y, z).normalize();
  parts.add(material, plate, new T.Matrix4().makeBasis(x, y, z).setPosition(v(top)));
}

/**
 * A caster tailwheel leg: a twin-arm fork straddling the tire on an axle along X at `axle`, the
 * swivel collar above its crown, and the strut barrel up to a fairing collar at the fuselage belly
 * `bellyY`. `halfGap` is the arm's distance from the wheel's mid-plane.
 */
export function addTailwheelLeg(
  parts: GearParts,
  m: IGearMaterials,
  axle: V3,
  crown: V3,
  halfGap: number,
  bellyY: number,
  arm = 0.016,
): void {
  addFork(parts, m, axle, crown, halfGap, arm);
  const [x, y, z] = crown;
  parts.rod(m.steel, [x, y + arm, z], [x, y + 0.075, z], arm * 2.7, arm * 2.7, 16);
  parts.rod(m.paint, [x, y + 0.075, z], [x, bellyY + 0.03, z], arm * 2.1, arm * 2.1, 14);
  parts.rod(m.paint, [x, bellyY - 0.035, z], [x, bellyY + 0.015, z], arm * 4.2, arm * 2.8, 18);
}

/** A twin-arm wheel fork: tapered arms, crown bridge, axle bosses and the axle pin, axle along X. */
export function addFork(parts: GearParts, m: IGearMaterials, axle: V3, crown: V3, halfGap: number, arm: number): void {
  const [ax, ay, az] = axle;
  const [cx, cy, cz] = crown;
  for (const s of [-1, 1]) {
    parts.rod(m.steel, [ax + s * halfGap, ay, az], [cx + s * halfGap, cy, cz], arm, arm * 1.35, 10);
    parts.rod(m.steel, [ax + s * (halfGap - 0.012), ay, az], [ax + s * (halfGap + 0.012), ay, az], arm * 1.7, arm * 1.7, 12);
  }
  parts.rod(m.steel, [cx - halfGap - arm, cy, cz], [cx + halfGap + arm, cy, cz], arm * 1.3, arm * 1.3, 10);
  parts.rod(m.dark, [ax - halfGap - 0.016, ay, az], [ax + halfGap + 0.016, ay, az], arm * 0.75, arm * 0.75, 10);
}

export interface IDauntlessLeg {
  group: T.Group;
  /** The rolling wheel; `animateDouglas` turns it about X. */
  wheel: T.Group;
  sign: number;
  /** Parts drawn only while the leg is not stowed. */
  braces: T.Object3D[];
}

/**
 * SBD undercarriage, as drawn under the imported Douglas: two inward-folding main legs, their
 * wheel wells, and the fixed caster tailwheel whose strut reaches the fuselage belly at `tailBellyY`
 * (measured at `DAUNTLESS_TAIL_STRUT_Z`).
 *
 * Deck datums: main wheel centre at leg-local y -0.87 (radius 0.35, so -1.84 m under the hinge's
 * -0.62 m), tailwheel centre (0, -0.55, 4.45) with radius 0.17.
 */
export function createDauntlessGear(tailBellyY: number, under: T.Material = mat(0xb7beb9)) {
  const m = gearMaterials(under);
  const gear = new T.Group();
  gear.name = "Gear assembly";
  const gearLegs: IDauntlessLeg[] = [];
  const wells = new GearParts();
  for (const sign of [-1, 1]) {
    const leg = new T.Group();
    leg.name = "Gear leg";
    leg.position.set(sign * 1.51, DAUNTLESS_HINGE_Y, -0.65);
    // Leg-local frame: +x outboard for sign +1, y up from the hinge, +z aft. The oleo stands
    // 6 cm inboard of the hinge so the half-fork wheel, 10 cm outboard, clears the chrome piston.
    const ox = -sign * 0.06;
    const p = new GearParts();
    p.rod(m.steel, [ox, 0, -0.1], [ox, 0, 0.1], 0.028, 0.028, 12);
    addOleo(p, m, [ox, 0.03, 0], [ox, -0.82, 0], { barrel: 0.06, piston: 0.042, aft: [0, 0, 1], knuckle: true });
    p.rod(m.steel, [ox - sign * 0.045, -0.87, 0], [ox + sign * 0.05, -0.87, 0], 0.048, 0.048, 14);
    p.rod(m.steel, [ox - sign * 0.03, -0.87, 0], [sign * 0.2, -0.87, 0], 0.024, 0.024, 10);
    // Non-rotating hydraulic brake drum on the inboard face, fed down the aft side of the leg.
    p.rod(m.dark, [-sign * 0.018, -0.87, 0], [sign * 0.022, -0.87, 0], 0.15, 0.15, 24);
    const line = new T.CatmullRomCurve3(
      ([
        [ox - sign * 0.05, -0.02, 0.045],
        [ox - sign * 0.055, -0.38, 0.05],
        [ox - sign * 0.06, -0.47, 0.035],
        [ox - sign * 0.05, -0.62, 0.04],
        [ox - sign * 0.04, -0.75, 0.065],
        [0, -0.765, 0.1],
      ] as const).map(v),
    );
    p.add(m.hose, new T.TubeGeometry(line, 28, 0.008, 5, false));
    // Contoured fairing door on the outboard face, on two brackets: stowed, it is the belly panel.
    addFairing(p, m.paint, [sign * 0.03, -0.012, -0.02], [sign * 0.03, -0.47, -0.01], [sign, 0, 0], 0.3, 0.22, 0.016);
    for (const y of [-0.12, -0.33]) p.bar(m.steel, [0, y, -0.02], [sign * 0.024, y, -0.02], 0.04, 0.03);
    p.build(leg, "Gear leg structure");

    // Folding drag brace forward of the leg, from its wing fitting to a lug on the barrel.
    const brace = new T.Group();
    brace.name = "Gear drag brace";
    const b = new GearParts();
    const knee: V3 = [ox, -0.25, -0.235];
    b.bar(m.steel, [ox, -0.012, -0.3], [ox, -0.055, -0.3], 0.05, 0.05);
    b.rod(m.steel, [ox, -0.035, -0.3], knee, 0.019, 0.017, 10);
    b.rod(m.steel, knee, [ox, -0.37, -0.058], 0.017, 0.019, 10);
    b.rod(m.dark, [ox - 0.025, knee[1], knee[2]], [ox + 0.025, knee[1], knee[2]], 0.024, 0.024, 10);
    b.build(brace, "Gear drag brace links");
    leg.add(brace);

    const wheel = createProfiledWheel(0.35, 0.22, m, { name: "Gear wheel", segments: 32, lugs: 8, side: sign });
    wheel.position.set(sign * 0.1, -0.87, 0);
    leg.add(wheel);
    gear.add(leg);
    gearLegs.push({ group: leg, wheel, sign, braces: [brace] });

    // The wheel well, flush under the wing belly: a zinc-chromate bay, its darker recess, three
    // stiffening ribs and a raised rim bezel. All of it below the belly, none of it near the top skin.
    // Long enough in span to take the stowed tire, whose centre folds to x ±0.64.
    const well = (geometry: T.BufferGeometry, rx: number, rz: number, y: number, ry = 1) =>
      geometry.rotateX(Math.PI / 2).scale(rx, ry, rz).translate(sign * 0.81, y, -0.63);
    wells.add(mat(0x2a3128, { roughness: 0.92, metalness: 0.05 }), well(new T.CircleGeometry(1, 40), 0.56, 0.4, -0.692));
    wells.add(mat(0x0f1214, { roughness: 0.95, metalness: 0 }), well(new T.CircleGeometry(1, 40), 0.45, 0.31, -0.6935));
    for (const dx of [-0.2, 0, 0.2]) {
      const half = 0.4 * Math.sqrt(1 - (dx / 0.56) ** 2) * 0.86;
      wells.add(m.dark, new T.BoxGeometry(0.018, 0.004, half * 2).translate(sign * (0.81 + dx), -0.696, -0.63));
    }
    wells.add(m.paint, well(new T.TorusGeometry(1, 0.03, 6, 48), 0.56, 0.4, -0.692, 0.4));
  }
  const staticParts = new T.Group();
  staticParts.name = "Gear wheel wells";
  wells.build(staticParts, "Gear wheel well");

  const tail = new T.Group();
  tail.name = "Tail gear";
  const t = new GearParts();
  addTailwheelLeg(t, m, [0, -0.55, 4.45], [0, -0.335, DAUNTLESS_TAIL_STRUT_Z], 0.082, tailBellyY);
  t.build(tail, "Tail gear leg");
  const tailwheel = createProfiledWheel(0.17, 0.12, m, { name: "Tail wheel", segments: 20, lugs: 5, faces: "both" });
  tailwheel.position.set(0, -0.55, 4.45);
  tail.add(tailwheel);

  gear.add(staticParts, tail);
  return { gear, gearLegs, tail };
}

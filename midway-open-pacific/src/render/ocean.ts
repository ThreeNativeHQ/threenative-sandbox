/** Reference Pacific swells, evaluated by the engine's analytic WaveField on a dense near grid. */
import { reflectedSky, SUN_DIRECTION } from "./environment.js";
import { SpectralOcean, WaveField, WaterSurface3D } from "@threenative/core";
import { SeaMaps, sampleBilinear, sampleBilinearFloat } from "./realisticSeaMaps.js";
import { capillaryCrossover, seaEnergy, slopeVarianceTable, type ISeaState } from "./realisticSpectrum.js";
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector2, Vector4, DoubleSide } from "three";
import {
  Fn, If, cameraPosition, dot, float, mix, mx_noise_float, mx_worley_noise_vec2, positionGeometry, positionWorld, vec2,
  smoothstep, uniform, uniformArray, varying, vec3, max, oneMinus, saturate,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";

/** The reference's swell spectrum; CPU and shader sample this exact same field. */
/**
 * The layer the water's reflection draws. An object on it is **also** on layer 0, so the main camera
 * is unaffected and only the mirrored pass narrows.
 */
export const REFLECTED_LAYER = 1;

// Four bands in two near-parallel pairs 122 deg apart each carried ~a fifth of the slope variance,
// so the normal was a regular crossed lattice the sun path renders as fixed cells. They now fan from
// one dominant wind swell (22 deg, 59% of slope) out to a weaker 120 deg cross swell and two small
// ripples at 60/165 deg, each with its own phase: no near-parallel pair, no aligned crests.
export const OCEAN_BANDS = [[.60,.035,.014,.56,.9],[.17,-.035,.061,.83,2.3],[.07,.079,.137,1.25,4.2],[.03,-.313,.084,1.74,5.5]];
const SEA = .65;
/** Past this many metres the sea is sky and haze, not a mirror, so the viewport reads stop paying. */
const FAR_RANGE = 8000;
const swell = new WaveField({waves:OCEAN_BANDS.map(([a,kx,kz,w,phase])=>({direction:{x:kx,z:kz},
  wavelength:2*Math.PI/Math.hypot(kx,kz),amplitude:a*SEA,speed:w,phase,detail:true}))});
// The CPU asks for this height thousands of times a frame — every whitewater parcel, every hull
// query, every float — and throws the normal away every time. `heightAt` is the engine's scalar
// query: the same arithmetic in the same order as `sample`, with no jacobian, no slope, and no
// result object or `Vector3` allocated per call. The shader graph below is unchanged.
export const oceanSwell = (x:number,z:number,time:number) => swell.heightAt(x,z,time);
export const oceanSwellNode = (point:Node<"vec2">,time:Node<"float">):Node<"float"> => swell.heightNode({point,time});

/**
 * The trade-wind sea riding on that swell, simulated on the GPU (`SpectralOcean`): a fetch-limited
 * JONSWAP spectrum, three cascades from a 25 m wind wave down to 14 cm ripples. It is shading only —
 * normals, glitter roughness and whitecaps. Nothing on the CPU reads it, so hulls and floats keep the
 * exact analytic swell above, and the drawn surface still sits on that swell.
 */
const WIND_SEA: ISeaState = {
  // ~13 kt from the swell's own heading: the light trades of the morning of 4 June 1942.
  wind: { speed: 6.5, direction: Math.atan2(.014, .035), fetch: 60_000, peakEnhancement: 3.3 },
  gravity: 9.81, surfaceTension: 7.4e-5, shortWaveCut: .0012, waveHeight: .7,
};
const SEA_GRID = 128, SEA_PATCHES = [256, 48, 9];
const FOAM = { halfLife: 3, threshold: .76, gain: 3, fresh: .6, cascades: [1, 0] };
/** Capillary slope no cascade carries, near and grown in with distance, and the glitter table. */
const CAPILLARY = { near: .0048, far: .007, from: 30, to: 500 }, SLOPE_TABLE = { count: 64, farthest: 400 };

export function createOcean({add,rippleHeight,rippleNormal,rippleFoam,rippleFlow}: {
  add: (object: import("three").Object3D) => unknown;
  rippleHeight?: (point:Node<"vec2">)=>Node<"float">; rippleNormal?: (point:Node<"vec2">)=>Node<"vec2">; rippleFoam?: (point:Node<"vec2">)=>Node<"float">; rippleFlow?: (point:Node<"vec2">)=>Node<"vec2">;
}) {
  const origin=uniform(new Vector2()),time=uniform(0),sun=vec3(SUN_DIRECTION);
  const ships=Array.from({length:20},()=>new Vector4(1e8,1e8,0,0));
  const sizes=Array.from({length:20},()=>new Vector4());
  const shipNodes=uniformArray<"vec4">(ships,"vec4"),sizeNodes=uniformArray<"vec4">(sizes,"vec4");
  const energy=seaEnergy(WIND_SEA,SEA_GRID,SEA_PATCHES);
  const sea=new SpectralOcean({cascades:SEA_PATCHES.map((patchSize)=>({patchSize})),resolution:SEA_GRID,choppiness:1.25,seed:19420604,
    readbackResolution:0,readbackEveryFrames:1,cadence:"render",gravity:WIND_SEA.gravity,windSpeed:WIND_SEA.wind.speed,windDirection:WIND_SEA.wind.direction,
    amplitude:1,directionality:1,smallWaveCutoff:WIND_SEA.shortWaveCut,energy,capillaryWavenumber:capillaryCrossover(WIND_SEA.gravity,WIND_SEA.surfaceTension)});
  const maps=new SeaMaps(sea,{foamHalfLife:FOAM.halfLife,foamThreshold:FOAM.threshold,foamGain:FOAM.gain,foamCascades:FOAM.cascades});
  add(sea);add(maps);
  const texelOf=(c:number)=>SEA_PATCHES[c]/SEA_GRID;
  const glitter=uniformArray<"float">(Array.from(slopeVarianceTable(energy,{...SLOPE_TABLE,nearest:texelOf(SEA_PATCHES.length-1)})),"float");
  // The mirrored pass is a second draw of the world, and on this scene it is a draw-call bill, not
  // a pixel one: at 68 airborne aircraft it submitted 911 of the frame's 1,965 calls and cost 10 ms
  // on the one frame in five it ran, which is the whole of the AC-23 gap. Halving its resolution
  // again moved GPU p95 by 0.22 ms, because pixels were never what it was spending. So it is told
  // what to draw instead: the hulls and the atoll — the silhouettes a player actually reads in the
  // water — and not sixty-eight aircraft that are a few pixels each in the mirror and half of them
  // behind the camera. `markReflected` is the other half of this, in src/render/world.ts.
  const surface=new WaterSurface3D({level:0,maxThickness:14,reflection:{resolutionScale:.75,layers:1<<REFLECTED_LAYER}});

  // Logarithmic rings keep metre-scale triangles beside the carrier and reach the horizon. The
  // grid was 320x360 (230,080 triangles, drawn twice as 460,160 with the transparent double-sided
  // pass). The look is carried by the analytic swell normals and the ripple normal map, not by the
  // displaced geometry: a 0.65 m swell at the 300 m the swell is actually read from is under two
  // screen pixels, so the tessellation was buying silhouette detail no pixel could show. 160x180 is
  // a quarter of the triangles (57,440) and, measured across the cockpit at 350 m and 13 m, the
  // carrier deck, a 35 m pass and the Midway shoreline, is visually indistinguishable — the rung
  // and its 4x increase differ from the shipped sea by the same sub-pixel amount.
  const segments = 160, rings = 180, positions = [0, 0, 0], indices: number[] = [];
  const growth = Math.log(1 + 100000 / 1.6) / rings;
  for (let r = 0; r < rings; r++) {
    const radius = 1.6 * (Math.exp((r + 1) * growth) - 1);
    for (let j = 0; j < segments; j++) {
      const a = j / segments * Math.PI * 2;
      positions.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    }
  }
  for (let j = 0; j < segments; j++) indices.push(0, 1 + (j + 1) % segments, 1 + j);
  for (let r = 1; r < rings; r++) for (let j = 0; j < segments; j++) {
    const a = 1 + (r - 1) * segments + j, b = 1 + (r - 1) * segments + (j + 1) % segments;
    const c = 1 + r * segments + j, d = 1 + r * segments + (j + 1) % segments;
    indices.push(a, d, c, a, b, d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  // The sea keeps `DoubleSide`: the player can put the eye under it (a 12 m torpedo run in wide view
  // with the chase orbit held down reaches -20 m), and this shader renders a different medium there
  // (`cameraPosition.y.lessThan(0)` below). `forceSinglePass` draws those two faces in **one** pass
  // instead of the front/back pair this Three build splits a transparent `DoubleSide` material into
  // (`three/.../Renderer.js`), so the underside survives at half the submission — measured pixel
  // identical to the two-pass material above and below the surface, and 2 draws / 114,880 sea
  // triangles become 1 / 57,440. `side: FrontSide` would halve it too but punches a hole in the sea
  // from below, which the free-look and the chase orbit can both reach.
  const material = new MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: true, side: DoubleSide, forceSinglePass: true });
  const point = positionGeometry.xz.add(origin);
  const height = Fn(() => {
    const h = float(0).toVar();
    h.addAssign(oceanSwellNode(point,time));
    if (rippleHeight) h.addAssign(rippleHeight(point));
    return h;
  })();
  material.positionNode = vec3(positionGeometry.x, height, positionGeometry.z);
  const world = varying(point);
  const worldHeight = varying(height);
  material.colorNode = Fn(() => {
    const footprint = world.dFdx().length().max(world.dFdy().length()).toVar();
    const worldPos=vec3(world.x,worldHeight,world.y);
    const distance=cameraPosition.sub(worldPos).length();
    const analytic=swell.normalNode({point:world,time});
    const impact=rippleNormal?rippleNormal(world):vec2(0);
    // How much of a wave a pixel can still resolve. Past a ~4 m footprint the swell is sub-pixel and
    // the texture ripples mip to flat, which is what turned every sea beyond ~130 m into a mirror.
    // The lost slope does not vanish physically, it becomes roughness — so it is spent as roughness.
    const subpixel=smoothstep(.4,4,footprint).toVar();
    const detail=float(1).div(distance.mul(.003).add(1)).mul(subpixel.oneMinus());
    // The wind sea: each cascade adds its slope while a pixel is finer than its texel and fades out
    // above that; the slope it stops drawing comes back below as roughness, from the same spectrum.
    const area=positionWorld.dFdx().length().mul(positionWorld.dFdy().length()).sqrt();
    const slope=vec2(0,0).toVar(),jxx=float(0).toVar(),jzz=float(0).toVar(),jxz=float(0).toVar();
    for(let c=0;c<SEA_PATCHES.length;c++){
      const weight=oneMinus(smoothstep(texelOf(c)*.5,texelOf(c)*2,area));
      const read=sampleBilinear(maps.slope(c),SEA_GRID,SEA_PATCHES[c],world.x,world.y).mul(weight);
      slope.addAssign(read.xy);jxx.addAssign(read.z);jzz.addAssign(read.w);
      if(FOAM.cascades.includes(c))jxz.addAssign(sampleBilinear(maps.shear(c),SEA_GRID,SEA_PATCHES[c],world.x,world.y).x.mul(weight));
    }
    const wind=vec2(slope.x.div(max(jxx.add(1),.15)),slope.y.div(max(jzz.add(1),.15)));
    const jacobian=jxx.add(1).mul(jzz.add(1)).sub(jxz.mul(jxz));
    const normal=vec3(analytic.x.div(analytic.y).sub(impact.x).sub(wind.x),
      1,analytic.z.div(analytic.y).sub(impact.y).sub(wind.y)).normalize().toVar();
    const view = cameraPosition.sub(vec3(world.x, worldHeight, world.y)).normalize().toVar();
    const nv = dot(normal, view).max(.001);
    const fresnel = nv.oneMinus().pow(5).mul(.97963).add(.02037);
    // The horizon the far sea dissolves into: one prefiltered lookup along the view, for the haze.
    const horizon=reflectedSky(vec3(view.x,.015,view.z).normalize(),subpixel.mul(.45).add(.3));
    const body = vec3(.005,.030,.048).add(vec3(.004,.020,.022).mul(worldHeight.max(0)))
      .add(vec3(.014,.066,.071).mul(rippleFoam?rippleFoam(world).mul(1.6).min(1):float(0)));
    const nh = dot(normal, view.add(sun).normalize()).max(0);
    const nl = dot(normal, sun).max(.001);
    const pixelVariance = dot(normal.dFdx(), normal.dFdx()).max(dot(normal.dFdy(), normal.dFdy()));
    const tableIndex=area.max(texelOf(SEA_PATCHES.length-1)).div(texelOf(SEA_PATCHES.length-1)).log()
      .div(Math.log(SLOPE_TABLE.farthest/texelOf(SEA_PATCHES.length-1))).clamp(0,1).mul(SLOPE_TABLE.count-1);
    const lower=tableIndex.floor();
    const unresolved=mix(glitter.element(lower.toUint()),glitter.element(lower.add(1).min(SLOPE_TABLE.count-1).toUint()),tableIndex.sub(lower));
    const capillary=smoothstep(CAPILLARY.from,CAPILLARY.to,distance).mul(CAPILLARY.far).add(CAPILLARY.near);
    const roughness = pixelVariance.mul(1.8).add(unresolved.max(0)).add(capillary).sqrt().sqrt().toVar();
    // The sky the waves actually face: the reflected ray at the filtered roughness. Sampling along the
    // view instead ignored every normal, which is what made a 1 m sea mirror the clouds like a pond.
    const bounce=view.negate().reflect(normal);
    const sky=reflectedSky(vec3(bounce.x,bounce.y.max(.015),bounce.z).normalize(),roughness);
    // A wind sea shatters a reflection into shards, so the mirror is offset by the full wave slope.
    const offset=normal.xz.mul(.1).mul(detail);
    // Near water keeps the sharp, offset mirror. Far water uses the sky lookup above and skips the
    // half-res reflection read entirely.
    // Crossfading on `subpixel` instead of switching on distance also removes the FAR_RANGE seam:
    // by 8000 m the footprint is ~245 m, so the near branch already evaluates to the sky lookup.
    const mirror=sky.toVar();
    If(distance.lessThan(FAR_RANGE), () => {
      // The mirrored pass draws the sky too, sharp and unaware of the waves, and `reflectionAt` has no
      // coverage channel. So a pixel keeps the planar image only where it differs from the plain
      // mirrored sky — a hull, the atoll — and everywhere else takes the wave-facing sky above.
      const planar=surface.reflectionAt(offset);
      const plain=reflectedSky(vec3(view.x.negate(),view.y.max(.015),view.z.negate()).normalize(),float(.05));
      const lum=vec3(.3,.5,.2);
      // One-sided: a hull or the atoll mirrors darker than the dawn sky behind it. A brighter sample is
      // a sunlit cloud the planar pass drew sharp, and mixing it in left peach blotches on the waves.
      const coverage=smoothstep(.12,.35,plain.sub(planar).dot(lum).div(plain.dot(lum).add(.02)));
      mirror.assign(mix(sky,planar,coverage.mul(subpixel.oneMinus())));
    });
    // Beyond FAR_RANGE the seabed is more than the 14 m clamp behind every fragment a pixel wide,
    // so thickness is its maximum there and the depth read (and, below, refraction) is dead weight.
    const thickness=float(14).toVar();
    If(distance.lessThan(FAR_RANGE), () => thickness.assign(surface.thicknessAt()));
    const transmission=thickness.div(4).oneMinus().max(0).pow(2);
    // Refraction only contributes where transmission is non-zero, which is water shallower than 4 m.
    // Over the deep open sea it is multiplied by zero after the read, so skip the read itself.
    const beneath=vec3(0,0,0).toVar();
    If(transmission.greaterThan(0), () => beneath.assign(surface.refractionAt(normal.xz.mul(.008)).mul(transmission)));
    const water=body.mul(transmission.oneMinus()).add(beneath.mul(vec3(.45,.72,.76)));
    // Rough water does not mirror at grazing angles the way a flat facet does: the microfacets that
    // survive are not aligned with the view, so reflectance falls off with roughness.
    const result = mix(water, mirror, fresnel.mul(roughness.mul(-.9).add(1)).clamp(0,.96)).toVar();
    const a2 = roughness.pow(4);
    const distribution = a2.div(nh.pow(2).mul(a2.sub(1)).add(1).pow(2).mul(Math.PI).add(.0000002));
    const masking = nv.div(nv.mul(roughness.oneMinus()).add(roughness)).mul(nl.div(nl.mul(roughness.oneMinus()).add(roughness)));
    const spec = distribution.mul(masking).mul(fresnel).div(nv.mul(nl).mul(4).add(.001)).min(14).mul(nl);
    result.addAssign(vec3(1.45, 1.04, .65).mul(spec));
    const noise = mx_noise_float(world.mul(.48).add(time.mul(.04))).mul(.5).add(.5);
    const foam = float(0).toVar();
    for (let i = 0; i < ships.length; i++) {
      const s = shipNodes.element(i), size = sizeNodes.element(i);
      const rel = world.sub(s.xy);
      const right = rel.x.mul(s.z.cos()).add(rel.y.mul(s.z.sin()));
      const along = rel.x.mul(s.z.sin()).sub(rel.y.mul(s.z.cos()));
      const aft = along.negate().sub(s.w.mul(.41));
      const fade = smoothstep(0, 20, aft).mul(smoothstep(20, 760, aft).oneMinus()).mul(size.z);
      const edge = right.abs().sub(aft.mul(.34).add(size.x.mul(.25)));
      const wake = edge.pow(2).negate().div(aft.max(0).mul(.044).add(4)).exp().mul(fade);
      const wash = right.pow(2).negate().div(size.x.pow(2).mul(.2).add(aft.max(0).mul(2)).max(1)).exp().mul(aft.max(0).div(-260).exp()).mul(fade);
      // The hull pushes water aside along its whole waterline, hardest at the bow. Without this
      // a ship has a wake trailing behind it but never disturbs the sea it is sitting in, and
      // reads as a cutout laid on the surface rather than a hull in the water.
      const alongHull = along.div(s.w.max(1));
      const amidships = float(.5).sub(alongHull.abs()).max(0);
      const outboard = right.abs().sub(size.x.mul(.5)).max(0);
      const bowBias = smoothstep(-.12, .46, alongHull).mul(.75).add(.5);
      const hullWash = smoothstep(0, .1, amidships)
        .mul(outboard.mul(-.5).exp())
        .mul(size.z)
        .mul(bowBias);
      foam.addAssign(
        wake.mul(.55).add(wash.mul(.4)).add(hullWash.mul(.28)).mul(noise.mul(.62).add(.38)),
      );
    }
    if (rippleFoam) foam.addAssign(rippleFoam(world));
    // Whitecaps: persistent grids of breaking water (near fine, far coarse) and crests folding now.
    const caps=mix(sampleBilinearFloat(maps.foam(0),SEA_GRID,SEA_PATCHES[FOAM.cascades[0]],world.x,world.y),
      sampleBilinearFloat(maps.foam(1),SEA_GRID,SEA_PATCHES[FOAM.cascades[1]],world.x,world.y),smoothstep(60,220,distance));
    const fresh=saturate(float(FOAM.fresh).sub(jacobian).mul(FOAM.gain)).mul(smoothstep(220,60,distance));
    foam.addAssign(max(caps,fresh).mul(.55));
    // The density moves with the solver. Noise reveals rounded pores instead of painting a white disc.
    const flow=rippleFlow?rippleFlow(world):vec2(0);
    const coord=world.sub(vec2(.22,.06).mul(time)).sub(flow.mul(time).mul(.055));
    const breakup=mx_noise_float(coord.mul(.26)).mul(.31).add(mx_noise_float(coord.mul(.79)).mul(.13))
      .add(mx_noise_float(coord.mul(2.6)).mul(.06)).add(.5);
    const coverage=smoothstep(.22,.62,foam.mul(1.15).add(breakup.mul(.37)));
    const grain=mx_noise_float(coord.mul(4.4)).mul(.5).add(.5);
    const warp=vec2(mx_noise_float(coord.mul(.19)),mx_noise_float(coord.mul(.19).add(12))).mul(2.4);
    const cell=mx_worley_noise_vec2(coord.mul(2.4).add(warp),float(1));
    const pore=smoothstep(.11,.33,cell.x).oneMinus().mul(smoothstep(.20,.53,mx_noise_float(coord.mul(3.3)).mul(.5).add(.5)));
    const rim=smoothstep(.10,.23,cell.x).mul(smoothstep(.23,.34,cell.x).oneMinus());
    const froth=mix(vec3(.32,.45,.46),vec3(.69,.78,.78),grain.mul(.85).add(rim.mul(.2)).clamp());
    result.assign(mix(result,froth,coverage.mul(pore.mul(.88).oneMinus()).mul(.96)));
    const haze=horizon;
    const above=mix(result,haze,distance.mul(-.00006).exp().oneMinus());
    return cameraPosition.y.lessThan(0).select(vec3(.02,.17,.20).add(above.mul(.38)),above);
  })();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  mesh.name = "sea-surface";
  return {
    mesh,
    dispose:()=>{surface.dispose();sea.removeFromParent();maps.removeFromParent();geometry.dispose();material.dispose();},
    update(camera: { x: number; z: number }, elapsed: number, vessels: Array<{ x: number; z: number; heading: number; hullLength: number; hullBeam: number; speed: number; sunk: boolean; kind: string; surfaced?: boolean }>, maxRange = 15000) {
      time.value = elapsed;
      maps.advance(elapsed);
      origin.value.set(camera.x, camera.z);
      mesh.position.set(camera.x, 0, camera.z);
      const maxSq = maxRange * maxRange;
      const visible=vessels
        .map((s) => ({ s, distSq: (s.x - camera.x) ** 2 + (s.z - camera.z) ** 2 }))
        .filter(({ s, distSq }) => !s.sunk && (s.kind !== "sub" || s.surfaced) && distSq < maxSq)
        .sort((a, b) => a.distSq - b.distSq);
      for (let i = 0; i < ships.length; i++) {
        const entry = visible[i];
        if (entry) {
          const { s, distSq } = entry;
          const fade = Math.max(0, Math.min(1, (maxRange - Math.sqrt(distSq)) / 3000));
          ships[i].set(s.x, s.z, s.heading, s.hullLength);
          sizes[i].set(s.hullBeam, s.speed, Math.min(1, s.speed / 8) * fade, 0);
        } else sizes[i].z = 0;
      }
    },
  };
}

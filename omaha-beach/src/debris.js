import { aidSites, blocks, craft, route, sectors, wrecks } from './run.js'
import { beachWire, exitDistance } from './inland-layout.js'
import { inRock } from './rocks.js'

const clearances = [
  ...[...blocks, ...beachWire, ...aidSites].map(([x,z]) => [x,z,1.6]),
  ...wrecks.map(([x,z]) => [x,z,4]),
  ...craft.map(([x,z]) => [x,z,8]),
  ...route.slice(0,3).map(([x,z]) => [x,z,3]),
  ...sectors.flatMap(({x,signal}) => [[x,-3,3],[signal,-25,3]]),
]

// Keep the fleet and infantry random streams independent of beach dressing.
export function debrisSites(ground) {
  const sites = []
  let seed = 1944
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  function place(name, a, b, r = .72, yaw = rand()*6.28) {
    for (let i = 0; i < 48; i++) {
      const x = a + (rand()-.5)*Math.sqrt(i+2)*3, z = b + (rand()-.5)*Math.sqrt(i+2)
      if (Math.abs(x) > 188 || z < -60 || z > -1 || (z < -45 && exitDistance(x,z) < 4+r)) continue
      if (z > -4-r && x > -6-r && x < 16+r) continue // moving hull
      if (inRock(x,z,r) || clearances.some(([u,v,d]) => Math.hypot(x-u,z-v) <= r+d)) continue
      if (sites.some(s => Math.hypot(x-s.x,z-s.z) < r+s.r+.2)) continue
      const y = ground(x,z)
      const dx = (ground(x+r,z)-ground(x-r,z))/(2*r)
      const dz = (ground(x,z+r)-ground(x,z-r))/(2*r)
      if (y < .06 || Math.hypot(dx,dz) > .24) continue
      // Reject broken ground where one side would hang over a crater lip.
      let error = 0
      for (const radius of [r, r * .5]) for (let k = 0; k < 8; k++) {
        const u = radius*Math.cos(k*Math.PI/4), v = radius*Math.sin(k*Math.PI/4)
        error = Math.max(error, Math.abs(ground(x+u,z+v)-y-dx*u-dz*v))
      }
      if (error > .045+.018*r) continue
      const thin = ['stretcher', 'spent-brass', 'discarded-gear', 'jacket'].includes(name)
      const sink = thin ? .004 : .012 + error * .42
      sites.push({ name, x, z, r, y: y - sink, dx, dz, yaw })
      return
    }
  }

  for (const {name,x} of sectors) {
    if (['Dog Green','Easy Red','Fox Green'].includes(name))
      place(name.toLowerCase().replace(' ','-'),x,-54,.43,rand()*.36-.18)
  }
  place('dinghy',-58,-3,1.76,.98)
  place('split-hull',35,-3,2.16,.28)
  place('split-hull',-156,-4,2.16,-.6)
  for (const [x,z] of wrecks.slice(1)) {
    if (z < -57 || z > -4) continue
    place('track',x+5.6,z,1.3)
    place('fuel-dump',x-5.8,z+1,.94)
  }
  for (const [x,z] of aidSites) place('stretcher',x+2.99,z-1.5,1.25)
  for (const [i,{x,signal}] of sectors.entries()) {
    if (i%3 === 1) place('dinghy',x+13,-3,1.76)
    place('life-rings',x-7,-5,.86)
    place(i%2 ? 'propeller' : 'helmets',x+6,-7,.91)
    place('field-packs',x-4,-10)
    place('jacket',x+5,-15)
    place('discarded-gear',x-8,-19)
    place('spoil',x+9,-27)
    place('waterlogged-pit',x-9,-32,1.06)
    place('field-radio',signal+(i%2 ? 3 : -3),-28,.47)
    place('metal-cases',signal+2,-30,.83)
    place('spent-brass',signal+1,-30,.32)
    place(i%2 ? 'broken-cross' : 'collapsed-gate',x+8,-40,1.47)
    place('wooden-crates',x-4,-44,.8)
    place(i%2 ? 'ration-tins' : 'tube-bundle',x-6,-43)
    place(i%2 ? 'abandoned-tripod' : 'cable-reels',x+6,-49)
    place('signal-flags',x-3,-53,.91)
    place('signal-post',x+2,-55,.83)
    place(i%2 ? 'timbers' : 'tangled-wire',x+11,-57,1.42)
  }
  return sites
}

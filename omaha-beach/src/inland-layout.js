import { villageSolids } from './village-sites.js'
export const villages = [
  [-112, -193],
  [5, -230],
  [119, -184],
]
export const backRoad = [
  [-153,-194], [-169,-213], [-164,-231], [-121,-239], [-73,-257],
  [-42,-274], [6,-281], [44,-269], [95,-241], [151,-226], [187,-204],
]
export const aidPost = [44, -276.5, 3.5, 3]
export const supplyTurn = [44, -223]
// D-1, D-3, E-3 and F-1. The centre ascent leads to the radio post.
export const beachExits = [
  [-139, -95, -.42],
  [-62, -95, -.8],
  [68, -95, .5],
  [159, -96, .72],
]
export function exitDistance(x, z) {
  let distance = Infinity
  for (const [crest, depth, slope] of beachExits)
    distance = Math.min(distance, Math.abs(x - crest - (depth - z) * slope))
  return distance
}

export const roads = [
  [villages[1], [15, -223], supplyTurn, [44, -274]],
  [[-318, -179], [-192, -174], [-153, -194], ...villages, [187, -204], [240, -239], [318, -242]],
  [[0, -95], [42, -111], [90, -150], villages[2]],
  [
    [-318, -138],
    [-167, -133],
    [-97, -131],
    [-9, -153],
    [49, -141],
    [90, -150],
    [187, -133],
    [318, -108],
  ],
  [[-139, -95], [-146, -112], [-167, -133], [-153, -194]],
  [[-62, -95], [-78, -115], [-97, -131], villages[0]],
  [[0, -95], [-9, -153], villages[1]],
  [[68, -95], [78, -115], [90, -150]],
  backRoad,
  [[159, -96], [187, -133], [147, -177], villages[2]],
]

// Shell transforms shared by the renderer and movement.
export const bunkers = Array.from({ length: 9 }, (_, index) => {
  const i = index - 4
  return { i, x: i === 4 ? 176 : i * 42 + Math.sin(i * 23) * 9, z: -98 - 5 * Math.sin(i * 42), angle: Math.sin(i * 8) * 0.56 }
})
// Timber sea wall sections along the shingle: [x, z, index], broken at the four exits.
export const seawall = [-1, 1].flatMap((side) =>
  Array.from({ length: side > 0 ? 40 : 43 }, (_, i) => [side * (5.15 + i * 3.1), -63 + Math.sin(i * 0.5) * 0.66, i])
    .filter(([x, z]) => exitDistance(x, z) >= 5.5))
// Loose wire and fence on the sand and along the sea wall: [x, z, yaw].
export const beachWire = [
  [-12, -2, 0.55], [9, -14, -0.42], [26, -24, 0.22], [-18, -38, 1.1], [33, -54, -0.5], [-42, -17, -0.7],
  ...seawall.flatMap(([x, z, i]) => [
    ...(i % 4 === 2 && exitDistance(x, z) > 7 ? [[x, z - 0.65, 0.08 * Math.sign(x)]] : []),
    ...(i % 6 === 1 ? [[x, z + 2.9, 0.1 * i]] : []),
  ]),
]
// Belts of concertina on pickets across the bluff face: one at mid height, one under the casemates.
// The first row is the tangled mass along the bluff toe, just behind the timber wall.
export const wireBelts = [[-66.6, 3.1], [-74, 0], [-91, 1.7]]
export function wireContour(row, phase, x) {
  return row + 1.4 * Math.sin(x * 0.045 + phase) + 0.5 * Math.sin(x * 0.17 + phase)
}
// Distance across the slope to the nearest belt; cleared ground keeps the wire in view.
export function wireDistance(x, z) {
  if (z > -64 || z < -95 || Math.abs(x) > 194) return Infinity
  return Math.min(...wireBelts.map(([row, phase]) => Math.abs(z - wireContour(row, phase, x))))
}
// Earth banked against each casemate's flanks and back, as dug in on the bluff. The gun side stays open.
// The two Blender shells have different widths and share an eight-metre depth.
export function bunkerBerm(x, z) {
  if (z < -115 || z > -81) return 0
  let height = 0
  for (const { i, x: bx, z: bz, angle } of bunkers) {
    if (!i || Math.abs(x - bx) >= 13 || Math.abs(z - bz) >= 13) continue
    const dx = x - bx, dz = z - bz, c = Math.cos(angle), s = Math.sin(angle)
    const u = dx * c - dz * s, v = dx * s + dz * c
    const d = Math.hypot(Math.max(Math.abs(u) - (i % 2 ? 5 : 4.7), 0), Math.max(Math.abs(v)-4, 0))
    const lumps = 1 + 0.18 * Math.sin(u * 1.3 + v * 0.7) + 0.1 * Math.cos(v * 2.1 - u)
    height += smooth(2.4,4,Math.max(Math.abs(u),Math.abs(v))) * 2.25 * lumps * (1 - smooth(0, 3.5, v)) * (1 - smooth(0, 5.2, d))
  }
  if (!height) return 0
  let edge = Infinity
  if (Math.abs(z - trenchZ) < 6)
    for (const [start, count] of trenches) edge = Math.min(edge, Math.max(x - start, start - (count - 1) * trenchSpacing - x))
  // The path from the central post down to the lookout keeps its grade.
  const lane = x > -2 && x < 46 ? Math.abs(19 * x + 42 * (z + 92)) / 46.1 : Infinity
  return height * Math.min(smooth(1.5, 4.5, edge), smooth(6, 9, exitDistance(x, z)), smooth(3.5, 6.5, lane))
}
function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export const lookout = [
  [42.4, -108.15, 3.1, 0.38],
  [39.55, -108.52, 0.32, 0.74],
  [45.15, -109.65, 0.35, 1.5],
  [39, -112.9, 0.5, 0.85],
  [40.4, -113.5, 1.7, 0.25],
]
export const houses = villages.flatMap(([x, z], i) => [
  [x - 11, z - (i === 1 ? 14.65 : 14), 5, 3.5],
  [x + 11, z + 14, 5, 3.5],
  [x + 23, z + 19, 4, 3],
  [x - 24, z - 21, 5.5, 4],
  [x - 28, z + 20, 4.5, 3.5],
  ...(i === 1 ? [] : [[x + 2, z - 19, 4.5, 3.5]]),
  ...(i === 2
    ? [[x + 14, z - 26, 5, 4]]
    : [
        [x + 17, z - 14, 6, 4],
        [x - 13, z + 17, 4, 3],
      ]),
]).concat([
  [-112, -221, 4.7, 3],
  [-125, -217.5, 4, 3],
  [-132, -185, 4.2, 3.3],
  [107, -208, 4.5, 3.4],
  [137, -200, 5, 3.3],
  [99, -177, 4.4, 3],
  [115, -161, 5.4, 3.5],
  // Saint-Laurent farmsteads around the three approaches.
  [-20.1, -240, 3.4, 4],
  [-10.7, -232.7, 4.6, 2.8],
  [-26, -229.2, 5.1, 3.1],
  [-8, -204.6, 5.4, 3.1],
  [10.2, -206, 3.7, 4.1],
  [23.7, -233.5, 5.9, 3.4],
  [35.9, -229, 4.4, 3],
  [33, -241.7, 3.4, 4],
  [22.2, -253.4, 4.8, 3],
  [-7, -253.8, 4.7, 3.6],
])
// Leave the open cottages free of foliage. Only their masonry and furnishings collide.
export const homes = houses.filter(([x, z]) => (x === -95 && z === -207) || (x === -10.7 && z === -232.7) || (x === 108 && z === -198))
export const rooms = homes.map((home) => {
  const [x, z, w, d] = home
  const jamb = 0.6, wall = 0.32
  const table = [x - 2.45, z, 1.05, 1.02]
  const hearth = [x, z - d + wall + 0.43, 0.99, 0.43]
  const cupboard = [x + w - wall - 0.35, z, 0.35, 1.18]
  const furniture = [table, hearth, cupboard]
  const walls = [
    [x, z - d + wall / 2, w, wall / 2],
    ...[-1, 1].flatMap((side) => [
      [x + side * (w - wall / 2), z, wall / 2, d - wall],
      [x + side * (w + jamb) / 2, z + d - wall / 2, (w - jamb) / 2, wall / 2],
    ]),
  ]
  const rugBounds = [x + 0.41, z + 0.29, 1.46, 1.145]
  return { home, rugBounds, jamb, wall, table, hearth, cupboard, solids: [...walls, ...furniture] }
})
export const ledgerRoom = rooms.find(room => room.home[0] === -10.7)
export const familyNotes = rooms.filter(room => room !== ledgerRoom).map(({ home, table }) => {
  const west = home[0] < 0
  return {
    home, west,
    paper: [table[0] + (west ? 0.38 : 0.69), table[1] + (west ? -0.22 : 0.23)],
    message: west ? 'Children safe at the farm' : 'Family safe at the mill',
  }
})
const { table } = ledgerRoom
export const ledger = [table[0] + 0.47, table[1] - 0.04]

export const church = [5, -248, 4.9, 9]
export const churchyard = [
  [1.2, -236.1, 1.25, 0.24],
  [9.23, -236.1, 1.49, 0.24],
  [15.2, -248.65, 0.24, 10.35],
  [7.1, -259.3, 8.34, 0.24],
  [-1.0, -253.65, 0.24, 5.35],
  [-20, -216, 0.23, 2.1],
  [-14.4, -217.6, 3.1, 0.23],
  [25.4, -229, 6.1, 0.23],
  [26.1, -217.6, 0.23, 3.15],
  [4.6, -208.6, 0.22, 6.45],
  [15.45, -200.45, 4.2, 0.22],
  [-2.28, -206.1, 0.22, 5.8],
  [-17.8, -200.1, 5.1, 0.22],
  [-16.5, -208.5, 0.22, 5.8],
  [32.8, -209.9, 0.22, 5.9],
  [18.9, -206.4, 0.22, 3.8],
  [-20.2, -224.7, 4.9, 0.22],
]
export const graves = [11.55, 13.45].flatMap((x) =>
  Array.from({ length: 5 }, (_, i) => [x, -247.45 - i * 2.38, 0.39, 0.89]),
).concat([[13.45, -244], [13.45, -241], [1.05, -237.59], [8.85, -237.59]]
  .map(([x, z]) => [x, z, 0.39, 0.89]))
export const market = [111, -182.75, 2, 0.9]
// East end, section count, deck height and rise per metre. Each run is a single plane.
export const trenches = [[-9.74, 6, 17, 0], [-43.54, 5, 16.7, .14]]
export const trenchSpacing = 3.14
export const trenchZ = -102
export const trenchWalls = trenches.flatMap(([start,count]) =>
  [-1,1].map(side => [start-(count-1)*trenchSpacing/2, trenchZ+side*1.34, count*trenchSpacing/2, .24]))

// Local X/Z half extents follow the west-post assembly in tools/bunkers.py.
export const yardOrigin = { x: -42, y: 20, z: -133 }
export const westPost = { x: -22, z: -133, floor: 20 }
export function stairHeight(x, z) {
  if (Math.abs(x-yardOrigin.x+9.42) < .95 && Math.abs(z-yardOrigin.z) < 4.71)
    return Math.min(1.74, (4.71-Math.abs(z-yardOrigin.z))*.55)
  const dz = z-westPost.z
  if (Math.abs(x-westPost.x-5) > .9 || dz < -6.5 || dz > 2.8) return 0
  return Math.min(2.32, (2.8-dz)*.625)
}
const postWalls = [
  [-1.8,4.5,.61,2.5],[1.8,4.5,.61,2.5],[-1.78,0,.22,2],[1.78,0,.22,2],
  [-2.29,-4.5,.21,2.5],[2.29,-4.5,.21,2.5],
  [-1.39,-3.77,.9,.19],[1.39,-5.23,.9,.19],
  [-6,-6.3,4,.2],[-6.5,-2.68,1.5,.23],[-3.5,2.22,2,.22],
  [-7.5,2.22,2,.22],[-5.72,4,.22,2],[-8.5,.32,1.95,.55],
  [3.95,.3,.16,2.5],[6.05,.3,.16,2.5],
  [3.4,-4.52,.72,2.32],[6.6,-4.52,.72,2.32],[5,-6.7,1,.18],
].map(([x,z,w,d]) => [x+westPost.x,z+westPost.z,w,d])
export const solids = [
  ...postWalls,
  ...trenchWalls,
  ...[
    [-6.28,-1.34,1.57,.24],[-7.62,0,.24,1.57],[-3.14,1.34,1.57,.24],
    [3.14,-1.34,1.57,.24],[4.48,0,.24,1.57],[-1.57,-3.14,.24,1.57],
    [-4.48,-3.14,.24,1.57],[1.34,-3.14,.24,1.57],[-1.57,-4.48,3.14,.24],
    [5.38,-3.14,.25,1.57],[7.98,-3.14,.25,1.57],[6.68,-4.46,1.3,.25],
    [-10.49,0,.15,4.71],[-8.35,0,.15,4.71],
  ].map(([x,z,w,d]) => [x+yardOrigin.x,z+yardOrigin.z,w,d]),
  aidPost,
  [0, -92, 0.625, 0.55],
  // Radio post shell, open leaves, partition and furniture (tools/bunkers.py).
  [0,-101.46,5,.24], [-4.76,-98.71,.24,2.51], [4.76,-98.71,.24,2.51],
  [-3.41,-96.44,1.11,.24], [2.41,-96.44,2.11,.24],
  [-4.52,-95.32,.47,1.02], [4.52,-95.32,.47,1.02],
  [-1.92,-95.82,.45,.46], [-.05,-95.82,.45,.46],
  [.92,-97.04,.17,.84], [.92,-100.56,.17,.66],
  [-3.9,-99.05,.5,1.87], [3.94,-98.51,.5,2.18],
  ...villageSolids,
  ...lookout,
  ...houses.filter((house) => !homes.includes(house)),
  ...rooms.flatMap((room) => room.solids),
  ...churchyard,
  ...graves,
  church,
  market,
  [5, -238.45, 3, 0.55],
  [5, -232.1, 0.625, 0.55],
  [-1.86, -239.8, 1.32, 0.98],
  [126, -177.55, 0.5, 1.05],
  [124, -191, 0.45, 0.45],
]

const blend = (n) => {
  const t = Math.min(1, Math.max(0, n))
  return t * t * (3 - 2 * t)
}
export function trenchDepth(x, z) {
  const across = Math.abs(z - trenchZ)
  if (across >= 2.2) return 0
  for (const [start, count] of trenches) {
    const edge = Math.max(x-start, start-(count-1)*trenchSpacing-x)
    if (edge < 3.7) return 1.36 * (1-smooth(1.64,2.2,across)) * (1-smooth(2.3,3.7,edge))
  }
  return 0
}

// Cut the floor into the bank, with level walk-outs beyond both ends.
export function trenchGrade(x, z, height) {
  const across = Math.abs(z-trenchZ)
  if (across > 7) return height
  for (const [start, count, level, slope] of trenches) {
    const edge = Math.max(x-start, start-(count-1)*trenchSpacing-x)
    if (edge > 5) continue
    const deck = level + (x-start)*slope
    const bank = 1.36 * (1-smooth(1.5,3.5,edge)) * smooth(1.64,2.2,across)
    const weight = (1-smooth(2.3,5,edge)) * (1-smooth(2.55,7,across))
    return height + weight*(deck+bank-height)
  }
  return height
}

export function inlandHeight(x, z, height) {
  if (z < -51 && z > -137) {
    const bank = exitDistance(x, z)
    height -= 5.4 * blend((14 - bank) / 12) * blend((-89 - z) / 14)
    const cut = blend((14 - bank) / 9) * blend((-z - 51) / 9) * blend((z + 132) / 23)
    height += (2.25 + .26 * (-z - 55) - height) * cut
  }
  if (z >= -89) return height
  const country = 22 + 2.6 * Math.sin(x * 0.043 + z * 0.017) + 1.7 * Math.cos(z * 0.067)
  height += (country - height) * blend((-z - 104) / 33)
  for (const [a, b] of villages) {
    const d = Math.hypot(x - a, z - b)
    height += (22 - height) * blend((59 - d) / 20)
  }
  // Level the tent and its approach across the stretched back-road terrain grid.
  const pad = Math.max(Math.abs(x - aidPost[0]) - aidPost[2], Math.abs(z - aidPost[1]) - aidPost[3])
  height += (22.5 - height) * blend((14 - pad) / 6)
  const rise = Math.hypot(x - 42, (z + 111) * (z > -111 ? 1.9 : 1))
  height += (27.5 - height) * blend((25 - rise) / 17)
  // Grade the access lane between the two level platforms, feathering into both banks.
  const along = (42 * x - 19 * (z + 92)) / 46.1
  const across = Math.abs(19 * x + 42 * (z + 92)) / 46.1
  const lane = blend((13 - across) / 9) * blend((-89 - z) / 5) *
    blend((along + 3) / 6) * blend((57 - along) / 10)
  // The access lane starts rising beyond the radio room floor.
  height += (17 + 10.5 * blend((along - 10) / 35) - height) * lane
  const distance = Math.max(Math.abs(x-westPost.x+1)-10, Math.abs(z-westPost.z)-8)
  const yard = Math.max(Math.abs(x-yardOrigin.x+1)-11, Math.abs(z-yardOrigin.z)-8)
  const siteDistance = Math.min(distance, yard)
  if (siteDistance >= 5) return height
  // Earth shoulders on the existing terrain grid. Keep the decks and entrances level.
  const u = x-yardOrigin.x, v = z-yardOrigin.z
  const back = blend((-v-4.6)/1.4) * blend((9+v)/2) * blend((10-Math.abs(u))/3)
  const flank = blend((-u-10.55)/1.45) * blend((15+u)/3) * blend((5-Math.abs(v))/3)
  const east = blend((x-westPost.x-7.7)/1.5) * blend((westPost.x+12-x)/3) * blend((7-Math.abs(v+2))/3)
  const side = Math.abs(x-westPost.x)
  const channel = blend((side-1.9)/1.2) * blend((4.25-side)/1.2) * blend((v-1)/2) * blend((8-v)/2)
  const bank = Math.max(back,flank,east,channel) * (1.52+.24*Math.sin(x*1.27+v))
  return height + (westPost.floor+bank-height)*blend(1-siteDistance/5)
}

// Grass samples use at most two metres of clearance. Index those footprints by row.
const footprints = [...homes, ...solids]
const laneRows = new Map()
for (const site of footprints) {
  const [, z, , d] = site
  for (let row = Math.floor((z-d-2)/8); row <= Math.floor((z+d+2)/8); row++) {
    if (!laneRows.has(row)) laneRows.set(row, [])
    laneRows.get(row).push(site)
  }
}
export function isLane(x, z, margin = 1) {
  if (Math.abs(x-yardOrigin.x+1) < 10.6 && Math.abs(z-yardOrigin.z) < 6.7) return true
  if (Math.abs(x-westPost.x+1) < 9.5 && Math.abs(z-westPost.z) < 7.4) return true
  const sites = margin > 2 ? footprints : laneRows.get(Math.floor(z / 8))
  if (sites) for (const site of sites) {
    if (Math.abs(x - site[0]) < site[2] + margin && Math.abs(z - site[1]) < site[3] + margin) return true
  }
  return isRoad(x, z, margin)
}
// Reject distant road segments before projecting each grass sample onto the centreline.
const segments = roads.flatMap(road => road.slice(1).map(([x, z], i) => {
  const [a, b] = road[i], u = x - a, v = z - b
  return { a, b, u, v, lengthSq: u*u + v*v, left: Math.min(a, x), right: Math.max(a, x),
    near: Math.min(b, z), far: Math.max(b, z) }
}))
export function isRoad(x, z, margin = 0) {
  for (const site of villages)
    if ((x - site[0]) ** 2 + (z - site[1]) ** 2 < (9.72 + margin) ** 2) return true
  const radius = Math.abs(2.32 + margin)
  for (const s of segments) {
    if (x < s.left - radius || x > s.right + radius || z < s.near - radius || z > s.far + radius) continue
    const dx = x - s.a, dz = z - s.b
    const t = Math.min(1, Math.max(0, (dx * s.u + dz * s.v) / s.lengthSq))
    if ((dx - t * s.u) ** 2 + (dz - t * s.v) ** 2 < radius ** 2) return true
  }
  return false
}

// Timbers west of the concrete gallery. Offsets are in metres, turns in quarter circles.
export const trenchYard = [
  ['corner',-6.28,0,1], ['tee',-3.14,0,-1], ['cross',0,0], ['corner',3.14,0],
  ['angled',-6.28,3.14,2], ['storage',-3.14,-3.14], ['dugout',0,-3.14],
  ['duckboards',0,3.14], ['bend',2.5,2.5,-1], ['alcove',6.68,-3.14],
  ['ladder',-3.14,1.08], ['pit',-2.98,3.76,2], ['shelter',6.92,2.53,1],
  ['bags',3.3,-3.44], ['crater',-6.34,6.45],
  ['steps',-9.42,3.14], ['bridge',-9.42,0,0,1.65], ['steps',-9.42,-3.14,2],
]

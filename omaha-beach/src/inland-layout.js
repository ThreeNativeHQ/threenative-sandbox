export const villages = [
  [-112, -193],
  [5, -230],
  [119, -184],
]
export const roads = [
  [[-318, -179], ...villages, [318, -242]],
  [[0, -95], [42, -111], [90, -150], villages[2]],
  [
    [-318, -138],
    [-97, -131],
    [-9, -153],
    [49, -141],
    [90, -150],
    [318, -108],
  ],
  [[-62, -95], [-97, -131], villages[0]],
  [[0, -95], [-9, -153], villages[1]],
  [[159, -96], [187, -133], [147, -177], villages[2]],
]

// Half-extents shared by the renderer and movement.
export const lookout = [
  [42.4, -108.15, 3.1, 0.38],
  [45.15, -109.65, 0.35, 1.5],
  [39, -112.9, 0.5, 0.85],
  [40.4, -113.5, 1.7, 0.25],
]
export const houses = villages.flatMap(([x, z], i) => [
  [x - 11, z - 14, 5, 3.5],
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
])
export const church = [5, -248, 4.9, 9]
export const market = [111, -182.75, 2, 0.9]
export const solids = [
  ...lookout,
  ...houses,
  church,
  market,
  [5, -232.1, 0.625, 0.55],
  [-1, -239.8, 1.32, 0.98],
  [126, -177.55, 0.5, 1.05],
  [124, -191, 0.45, 0.45],
]

const blend = (n) => {
  const t = Math.min(1, Math.max(0, n))
  return t * t * (3 - 2 * t)
}
export function inlandHeight(x, z, height) {
  if (z >= -89) return height
  const country = 22 + 2.6 * Math.sin(x * 0.043 + z * 0.017) + 1.7 * Math.cos(z * 0.067)
  height += (country - height) * blend((-z - 104) / 33)
  for (const [a, b] of villages) {
    const d = Math.hypot(x - a, z - b)
    height += (22 - height) * blend((54 - d) / 22)
  }
  const rise = Math.hypot(x - 42, (z + 111) * (z > -111 ? 1.9 : 1))
  height += (27.5 - height) * blend((25 - rise) / 17)
  // Grade the access lane between the two level platforms, feathering into both banks.
  const along = (42 * x - 19 * (z + 92)) / 46.1
  const across = Math.abs(19 * x + 42 * (z + 92)) / 46.1
  const lane = blend((13 - across) / 9) * blend((-89 - z) / 5) *
    blend((along + 3) / 6) * blend((57 - along) / 10)
  return height + (17 + 10.5 * blend((along - 1) / 39) - height) * lane
}

export function isLane(x, z) {
  if (solids.some(([a, b, w, d]) => Math.abs(x - a) < w + 1 && Math.abs(z - b) < d + 1)) return true
  if (villages.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < 115)) return true
  for (const road of roads) {
    for (let i = 1; i < road.length; i++) {
      const [a, b] = road[i - 1],
        u = road[i][0] - a,
        v = road[i][1] - b
      const t = Math.min(1, Math.max(0, ((x - a) * u + (z - b) * v) / (u * u + v * v)))
      if ((x - a - t * u) ** 2 + (z - b - t * v) ** 2 < 11) return true
    }
  }
  return false
}

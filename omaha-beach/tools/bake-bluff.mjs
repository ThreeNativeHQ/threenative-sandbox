// Bakes the bluff species into public/vegetation: gorse, bramble, marram.
// Run from the game folder: node tools/bake-bluff.mjs
// TN_PROCEDURAL points at @threenative/procedural-environment; it is a bake-time tool, not a game dependency.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

const root = process.env.TN_PROCEDURAL ?? path.resolve('../../threenative-engine/packages/procedural-environment')
const { createCanvas } = createRequire(path.join(root, 'package.json'))('@napi-rs/canvas')
const { bakeVegetation } = await import(path.join(root, 'dist/index.js'))
const Arbor = (await import(path.join(root, 'vendor/arbor.js'))).default
const out = 'public/vegetation'
const tmp = 'tools/.bake'
await mkdir(tmp, { recursive: true })

// Gorse: Arbor draws the spiny sprigs, then each cell gets clusters of yellow pea flowers along them.
function random(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}
async function gorseAtlas() {
  const spines = {
    ...Arbor.PRESETS.rosemary,
    tex: { grid: [2, 2], cells: [{ type: 'sprig', leaf: 'lance', colA: [0.1, 0.2, 0.08], colB: [0.2, 0.32, 0.12], n: 34, len: 0.11, spread: 42, opposite: true }] },
  }
  const base = Arbor.leafTexture(spines, { createCanvas })
  const canvas = createCanvas(base.width, base.height)
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(base.width, base.height)
  image.data.set(base.data)
  ctx.putImageData(image, 0, 0)
  const R = random(1944)
  const { width, height, data } = base
  // Blossoms sit on the sprig, so sample opaque pixels only.
  for (let k = 0; k < 520; k++) {
    const x = Math.floor(R() * width), y = Math.floor(R() * height)
    if (data[(y * width + x) * 4 + 3] < 140) continue
    const r = width * (0.006 + 0.005 * R())
    const hue = 44 + 10 * R(), light = 48 + 14 * R()
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(R() * Math.PI * 2)
    ctx.fillStyle = `hsl(${hue}, 92%, ${light}%)`
    for (const [dx, dy, sx, sy] of [[0, -r * 0.6, r, r * 0.8], [-r * 0.7, r * 0.3, r * 0.6, r * 0.7], [r * 0.7, r * 0.3, r * 0.6, r * 0.7]]) {
      ctx.beginPath()
      ctx.ellipse(dx, dy, sx, sy, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = `hsl(${hue - 12}, 85%, ${light - 18}%)`
    ctx.beginPath()
    ctx.ellipse(0, r * 0.3, r * 0.35, r * 0.45, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  const file = path.join(tmp, 'gorse.png')
  await writeFile(file, canvas.encodeSync('png'))
  return file
}

const species = [
  {
    // Ulex europaeus: dense rounded spiny mound, full of bloom in June.
    name: 'gorse', preset: 'thornbush', leafImage: await gorseAtlas(),
    form: { height: [0.95, 1.35], stems: [6, 9], clump: 0.34, puff: 0.95, leaves: [{ count: 15, size: [0.3, 0.3] }] },
  },
  {
    // Rubus fruticosus: low arching canes with dark ovate leaves.
    name: 'bramble', preset: 'salal',
    form: { height: [0.55, 0.8], stems: [6, 8], clump: 0.42, clumpLean: 58, levels: [{ lean: 34, up: -0.05, gnarl: 18 }], leaves: [{ count: 8, size: [0.22, 0.22] }],
      tex: { cells: [{ colA: [0.1, 0.2, 0.07], colB: [0.22, 0.33, 0.12] }] } },
  },
  {
    // Ammophila arenaria: tall stiff grey-green blades, rolled and upright.
    name: 'marram', preset: 'savannagrass',
    form: { height: [0.85, 0.85], leaves: [{ count: 34, size: [0.85, 0.018], angle: [2, 28], droop: 0.35 }],
      tex: { cells: [{ colA: [0.42, 0.47, 0.32], colB: [0.7, 0.71, 0.52] }] } },
  },
]
for (const { name, ...options } of species) {
  const bakes = await bakeVegetation({ ...options, seed: 1944, lods: [0, 1, 2], out: tmp })
  for (const bake of bakes) {
    const target = path.join(out, `${name}-1944-lod${bake.lod}.glb`)
    await writeFile(target, await readFile(bake.path))
    console.log(target, bake.triangles, 'triangles', bake.leafScan ?? '')
  }
}

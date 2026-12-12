import { villageKit } from './village-props.js'
import type { ICtx } from '@threenative/core'
import { Group, MeshBasicMaterial, RepeatWrapping, SRGBColorSpace, type Vector3 } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

type Assets = ICtx['assets']
const surfaces = [
  'plastered_wall_03', 'plaster_stone_wall_02', 'plaster_stone_wall_02_nor_gl',
  'wood_planks_grey', 'wood_planks_grey_nor_gl',
].map(name => '/village/' + name + '.jpg')
const families = '/village/families.jpg'
const ledger = '/village/ledger.jpg'
const concrete = import.meta.env.HAS_SAND ? '/local/german-concrete-bunker.jpg' : '/cracked_concrete_wall.jpg'
const bush = '/vegetation/thornbush-1944-lod2.glb'
const oak = '/vegetation/oak-1944-lod2.glb'
const residences = '/village/houses.glb'
const props = '/props.glb'
const gorse = '/vegetation/gorse-1944-lod1.glb'
const fern = '/vegetation/fern.glb'
const yard = '/trench-yard.glb'

async function loadHouses(assets: Assets) {
  const model = await assets.model<GLTF>(residences, { priority: 'soon', whole: true })
  return { ...model, scene: villageKit(model.scene) }
}

export function loadInlandAssets(assets: Assets) {
  const tile = (path: string) => assets.texture(path, {
    wrap: RepeatWrapping, anisotropy: 4, data: path.endsWith('_nor_gl.jpg'),
  })
  return Promise.all([
    tile(surfaces[0]), tile(surfaces[1]), tile(surfaces[2]), tile(surfaces[3]),
    tile(surfaces[4]), tile(concrete),
    assets.model<GLTF>(bush, { priority: 'soon' }),
    assets.model<GLTF>(oak, { priority: 'soon' }),
    // A later LOD swap would miss the geometry copied from the props.
    assets.model<GLTF>(props, { priority: 'soon', whole: true }),
    assets.model<GLTF>(fern, { priority: 'soon' }),
    assets.model<GLTF>(gorse, { priority: 'soon' }),
    loadHouses(assets),
    assets.model<GLTF>(yard, { priority: 'soon', whole: true }),
  ])
}

// Stream close-up paper scans only once the player leaves the landing or opens the map.
export function cottagePapers(ctx: Pick<ICtx, 'assets' | 'camera' | 'beforeRender' | 'startup'>) {
  const pages = new MeshBasicMaterial({ color: 0xc9bfae })
  const letters = pages.clone()
  async function print(path: string, material: MeshBasicMaterial) {
    const map = await ctx.assets.texture(path, { anisotropy: 4 })
    map.colorSpace = SRGBColorSpace
    material.map = map
    material.needsUpdate = true
  }
  const off = ctx.beforeRender(() => {
    if (ctx.startup.phase !== 'ready') return
    const { y, z } = ctx.camera.position
    if (z > 16 && y <= 7) return
    off()
    void Promise.all([print(ledger, pages), print(families, letters)]).catch(console.error)
  })
  return { pages, letters }
}

export function streamInland(assets: Assets, build: (loading: boolean) => Promise<Group>) {
  let prefetch: 'idle' | 'pending' | 'settled' = 'idle'
  let started = false, retryAt = 0
  function attach(group: Group) {
    country.inland = group
    country.group.add(group)
  }
  const country = {
    group: new Group(),
    inland: undefined as Group | undefined,
    // Include the village in the engine's covered main and shadow passes.
    async prime() {
      if (started) return
      started = true
      try {
        attach(await build(true))
      } catch (error) {
        started = false
        console.warn('Village will retry on approach', error)
      }
    },
    update({ y, z }: Pick<Vector3, 'y' | 'z'>) {
      // Give the bluff 40 metres of lead time even on a slow connection.
      if (started) return
      const approaching = z <= -20 || y > 7
      if (prefetch === 'idle') {
        if (z > 16 && y <= 7) return
        prefetch = 'pending'
        void assets.prefetch([...surfaces, concrete, bush, oak, props, fern, gorse, yard])
          .catch(error => console.warn('Village prefetch failed', error))
          .then(() => { prefetch = 'settled' })
      }
      if (!approaching && (prefetch === 'pending' || retryAt)) return
      if (retryAt && performance.now() < retryAt) return
      started = true
      void build(false).then(attach).catch(error => {
        console.error('Village load failed', error)
        if (!retryAt) {
          retryAt = performance.now() + 3000
          started = false
        }
      })
    },
  }
  return country
}

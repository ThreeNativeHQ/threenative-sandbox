import type { ICtx } from '@threenative/core'
import { Group, RepeatWrapping, type Vector3 } from 'three'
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

export function loadInlandAssets(assets: Assets) {
  const tile = (path: string) => assets.texture(path, {
    wrap: RepeatWrapping, anisotropy: 4, data: path.endsWith('_nor_gl.jpg'),
  })
  return Promise.all([
    tile(surfaces[0]), tile(surfaces[1]), tile(surfaces[2]), tile(surfaces[3]),
    tile(surfaces[4]), assets.texture(ledger, { anisotropy: 4 }), tile(concrete),
    assets.model<GLTF>(bush, { priority: 'soon' }),
    assets.model<GLTF>(oak, { priority: 'soon' }),
    // A later LOD swap would miss the geometry copied from the props.
    assets.model<GLTF>(props, { priority: 'soon', whole: true }),
    assets.model<GLTF>(fern, { priority: 'soon' }), assets.texture(families, { anisotropy: 4 }),
    assets.model<GLTF>(gorse, { priority: 'soon' }),
    assets.model<GLTF>(residences, { priority: 'soon', whole: true }),
    assets.model<GLTF>(yard, { priority: 'soon', whole: true }),
  ])
}

export function streamInland(assets: Assets, build: () => Promise<Group>) {
  let prefetch: 'idle' | 'pending' | 'settled' = 'idle'
  let started = false, retryAt = 0
  const country = {
    group: new Group(),
    inland: undefined as Group | undefined,
    update({ y, z }: Pick<Vector3, 'y' | 'z'>) {
      // Give the bluff 40 metres of lead time even on a slow connection.
      if (started) return
      const approaching = z <= -20 || y > 7
      if (prefetch === 'idle') {
        if (z > 16 && y <= 7) return
        prefetch = 'pending'
        void assets.prefetch([...surfaces, ledger, concrete, bush, oak, props, fern, families, gorse, residences, yard])
          .catch(error => console.warn('Village prefetch failed', error))
          .then(() => { prefetch = 'settled' })
      }
      if (!approaching && (prefetch === 'pending' || retryAt)) return
      if (retryAt && performance.now() < retryAt) return
      started = true
      void build().then(group => {
        country.inland = group
        country.group.add(group)
      }).catch(error => {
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

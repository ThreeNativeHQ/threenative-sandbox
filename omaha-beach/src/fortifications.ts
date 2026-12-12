import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export async function fortifications(group: T.Group, ground: (x: number, z: number) => number) {
  const gltf = new GLTFLoader()
  const [kit, props] = await Promise.all(
    ['trench', 'props'].map((name) => gltf.loadAsync('/' + name + '.glb')),
  )
  // Preserve each mesh's authored proportions but discard the sample layout.
  function part(scene: T.Group, id: string) {
    scene.updateMatrixWorld(true)
    let source: T.Mesh | undefined
    scene.traverse((o) => {
      if (o instanceof T.Mesh && o.name === id) source = o
    })
    if (!source) throw Error('Missing kit piece ' + id)
    const g = source.geometry.clone().applyMatrix4(source.matrixWorld)
    g.computeBoundingBox()
    const box = g.boundingBox!,
      center = box.getCenter(new T.Vector3())
    g.translate(-center.x, -box.min.y, -center.z)
    const mat = (source.material as T.MeshStandardMaterial).clone()
    // The drum's near-black painted metal loses its detail under a sky without an environment probe.
    if (id === '1') {
      mat.color.setRGB(3.9, 4.6, 5.1)
      mat.metalness = 0.24
      mat.roughness = 0.71
      mat.emissive.setHex(0x202426)
    } else if (id === '2') {
      mat.color.setRGB(1.24, 1.46, 1.72)
      mat.normalScale.setScalar(0.65)
    } else if (id === '3') {
      mat.color.setRGB(0.59, 0.62, 0.64)
      mat.roughness = 0.86
    } else if (scene === kit.scene) {
      mat.color.setRGB(0.54, 0.61, 0.67)
    } else {
      mat.metalness = 0.36
      mat.roughness = 0.83
    }
    if (mat.map) mat.map.anisotropy = 4
    // Fade the foot of each reused section into the damp sand.
    const colors = [],
      p = g.attributes.position
    for (let j = 0; j < p.count; j++) {
      const shade = 0.53 + 0.47 * T.MathUtils.smoothstep(p.getY(j), 0, 0.38)
      colors.push(shade, shade, shade)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mat.vertexColors = true
    return (x: number, y: number, z: number, rotation: number, scale = 1) => {
      const obj = new T.Mesh(g, mat)
      obj.position.set(x, y, z)
      obj.rotation.y = rotation
      obj.scale.setScalar(scale)
      group.add(obj)
    }
  }
  const wood = part(kit.scene, 'Box088_Right_section_0')
  const floor = part(kit.scene, 'Box092_Floor_section_0')
  const wall = part(kit.scene, 'Box019_Straight_section_0')
  const bags = part(props.scene, '2'),
    drum = part(props.scene, '1'),
    crate = part(props.scene, '3')
  const fence = part(props.scene, '0'),
    wire = part(props.scene, '0001')
  for (const side of [-1, 1]) {
    for (let i = 0; i < 43; i++) {
      const x = side * (5.15 + i * 3.1),
        z = -63 + Math.sin(i * 0.5) * 0.66
      wood(x, ground(x, z) - 1.33, z, (side * Math.PI) / 2)
      if (i % 4 === 0) bags(x, ground(x, z + 1) - 0.11, z + 1, 0.06 * Math.cos(i))
      if (i % 6 === 1) {
        for (const place of [wire, fence]) place(x, ground(x, z + 2.9) - 0.04, z + 2.9, 0.1 * i)
        drum(x + 1.1, ground(x + 1.1, z + 2) - 0.055, z + 2, 1.3 * i)
      }
    }
    for (let i = 0; i < 20; i++) {
      const x = side * (8 + i * 3.14),
        z = -102
      if (x>18 && x<55)continue
      wall(x, ground(x, z) - 1.53, z, Math.PI / 2)
    }
    bags(side * 3.25, 16.91, -93, 0, 0.89)
    wood(side * 4.12, 15.97, -91.3, side > 0 ? 0 : Math.PI)
    crate(side * 3.1, 16.97, -90.7, 0.2 * side)
    drum(side * 2.2, 16.95, -90.6, side * 1.2)
  }
  for (const [x, z, a] of [
    [-12, -2, 0.55],
    [9, -14, -0.42],
    [26, -24, 0.22],
    [-18, -38, 1.1],
    [33, -54, -0.5],
    [-42, -17, -0.7],
  ]) {
    for (const place of [wire, fence]) place(x, ground(x, z) - 0.08, z, a)
  }
  floor(0, 16.99, -91, 0)
  bags(-1.6, 17.78, -94.91, 0, 0.72)
  bags(2.1, 17.78, -94.91, 0.07, 0.72)
}

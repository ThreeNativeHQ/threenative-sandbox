// stoneBatch projects the shared cliff texture and recomputes normals after fitting the terrain.
import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { NodeIO, VertexLayout } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/core/dist/index.js'
import { KHRMaterialsIOR, KHRMaterialsSpecular } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/extensions/dist/index.js'
import { prune } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/functions/dist/index.js'

const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions([KHRMaterialsIOR, KHRMaterialsSpecular])
for (const name of ['sand_rocks_small_01', 'coast_rocks_05', 'coast_land_rocks_03', 'coastal_cliff_02']) {
  const path = 'public/' + name + '.glb'
  const bytes = execFileSync('git', ['show', 'd6f31e1:omaha-beach/' + path], { maxBuffer: 4 << 20 })
  const doc = await io.readBinary(bytes)
  const part = doc.getRoot().listMeshes()[0].listPrimitives()[0]
  part.setMaterial(doc.createMaterial(name)).setAttribute('NORMAL', null).setAttribute('TEXCOORD_0', null)
  await doc.transform(prune())
  await writeFile(path, await io.writeBinary(doc))
}

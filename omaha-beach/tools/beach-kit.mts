// Bake from the two unmodified game GLBs at 6ff1ecc. See README for the command.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { NodeIO, VertexLayout } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/core/dist/index.js'
import { KHRMaterialsSpecular } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/extensions/dist/index.js'
import { prune } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/functions/dist/index.js'
import { generateDiscreteLod } from '../../../threenative-engine/packages/assets/src/lod/generate.ts'
import { TNDiscreteLod } from '../../../threenative-engine/packages/assets/src/lod/extension.ts'

const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions([TNDiscreteLod, KHRMaterialsSpecular])
const trench = await io.readBinary(await readFile(process.argv[2]))
for (const node of trench.getRoot().listNodes()) {
  if (node.getMesh() && !/^Box(019|088|092)_/.test(node.getName())) node.dispose()
}
await trench.transform(prune())
if (trench.getRoot().listMeshes().length !== 3) throw Error('Expected three trench sections')

const bytes = await readFile(process.argv[3])
const props = await io.readBinary(bytes)
await generateDiscreteLod(props, {
  cutout: false,
  generation: { errorTargets: [0.002, 0.009, 0.025, 0.06], minTriangles: 1000, minTrianglesScope: 'primitive' },
}, 'props.glb', createHash('sha256').update(bytes).digest('hex'), {}, undefined, { preserveVertices: true })
const kit = await io.writeBinary(trench)
const clutter = await io.writeBinary(props)
await writeFile('public/trench.glb', kit)
await writeFile('public/props.glb', clutter)

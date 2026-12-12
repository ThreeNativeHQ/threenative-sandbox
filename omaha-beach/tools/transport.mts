// Run offline with the sibling ThreeNative engine's tsx. See README for the source revision.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { Euler, Quaternion } from 'three'
import { NodeIO, VertexLayout } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/core/dist/index.js'
import { flatten, join, prune } from '../../../threenative-engine/packages/assets/node_modules/@gltf-transform/functions/dist/index.js'
import { generateDiscreteLod } from '../../../threenative-engine/packages/assets/src/lod/generate.ts'
import { TNDiscreteLod } from '../../../threenative-engine/packages/assets/src/lod/extension.ts'

const bytes = await readFile(process.argv[2])
const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions([TNDiscreteLod])
const doc = await io.readBinary(bytes)
const nodes = doc.getRoot().listNodes()
const ramp = nodes.find(n => n.getName() === 'door')!
const rotation = new Euler().setFromQuaternion(new Quaternion().fromArray(ramp.getRotation()))
rotation.x = -1.76
ramp.setRotation(new Quaternion().setFromEuler(rotation).toArray())
// All shore craft use the open ramp. Drop its stowed cable before joining painted parts.
nodes.find(n => n.getName() === 'cable')!.dispose()
await doc.transform(prune(), flatten(), join(), prune())
await generateDiscreteLod(doc, {
  cutout: false,
  generation: { minTriangles: 3000, minTrianglesScope: 'primitive' },
}, 'transport.glb', createHash('sha256').update(bytes).digest('hex'), {}, undefined, { preserveVertices: true })
await writeFile('public/transport.glb', await io.writeBinary(doc))

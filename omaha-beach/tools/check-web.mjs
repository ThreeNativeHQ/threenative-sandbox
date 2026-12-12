import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2] || 'dist/web'
const files = readdirSync(root, {recursive:true})
assert.deepEqual(files.filter(name => /^(local|ranger\.glb|assets\/bundles)(\/|$)/.test(name)), [])
for (const path of ['index.html','credits.txt','audio/fire.ogg','village/houses.glb','village/ledger.jpg','village/families.jpg','landing.glb','field.glb']) {
  assert.ok(files.includes(path), path)
}
for (const path of files.filter(name=>name.endsWith('.js'))) {
  assert.ok(!/\/(?:local\/|ranger\.glb)/.test(readFileSync(join(root,path),'utf8')), path)
}
const prop = readFileSync(join(root, 'prop.glb'))
assert.ok(prop.length <= 2 * 1024 ** 2, 'First-person prop exceeds 2 MiB')
const model = JSON.parse(prop.subarray(20, 20 + prop.readUInt32LE(12)))
assert.equal(model.images.length, 3)
assert.equal(model.accessors[model.meshes[0].primitives[0].indices].count, 17518 * 3)
console.log('Public assets verified')

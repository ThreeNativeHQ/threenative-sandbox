import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.argv[2] || 'dist/web'
const files = readdirSync(root, {recursive:true})
assert.deepEqual(files.filter(name => /^(local|ranger\.glb|assets\/bundles)(\/|$)/.test(name)), [])
for (const path of ['index.html','credits.txt','audio/fire.ogg','village/ledger.jpg','village/families.jpg','landing.glb','field.glb']) {
  assert.ok(files.includes(path), path)
}
for (const path of files.filter(name=>name.endsWith('.js'))) {
  assert.ok(!/\/(?:local\/|ranger\.glb)/.test(readFileSync(join(root,path),'utf8')), path)
}
console.log('Public assets verified')

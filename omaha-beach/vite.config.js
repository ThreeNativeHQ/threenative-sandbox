import { createAssetLibraryPlugin, projectSource } from 'create-threenative/asset-library'
import { existsSync, readFileSync } from 'node:fs'
// Only reviewed redistributable files enter the Store build.
export default ({ mode }) => {
  const web = mode === 'store'
  const local = path => !web && existsSync(path)
  return {
    publicDir: web ? false : 'public',
    build: { outDir: web ? 'dist/web' : 'dist' },
    plugins: web ? [{
      name: 'store-assets',
      transformIndexHtml(html) {
        return html.replace('Keyboard and mouse', 'Keyboard and mouse · <a href="/credits.txt" target="_blank" rel="noopener">Credits</a>')
      },
      generateBundle() {
        const read = path => readFileSync(path, 'utf8')
        for (const fileName of read('tools/web-assets.txt').trim().split(/\r?\n/)) {
          this.emitFile({ type:'asset', fileName, source:readFileSync('public/' + fileName) })
        }
        const credits = read('README.md').split('## Art credits')[1].split('## Supplied asset inventory')[0]
          .split('\n').filter(line=>!line.startsWith('- Local') && !line.startsWith('- The local')).join('\n')
        this.emitFile({ type:'asset', fileName:'credits.txt', source:'Breakwater · Art credits\n' + credits + read('CREDITS.md') })
      },
    }] : [createAssetLibraryPlugin({
      project: false,
      sources: [projectSource({ root: process.cwd(), source: 'public' })],
    })],
    define: {
      'import.meta.env.HAS_AMBIENCE': JSON.stringify(['wade', 'distant', 'steps', 'wireless'].every(name => local('public/local/' + name + '.ogg'))),
      'import.meta.env.HAS_CRATE': JSON.stringify(local('public/local/crate.glb')),
      'import.meta.env.HAS_SAND': JSON.stringify(local('public/local/sand.jpg')),
      'import.meta.env.HAS_DEFENDER': JSON.stringify(local('public/local/defender.glb')),
      'import.meta.env.HAS_RANGERS': JSON.stringify(local('public/ranger.glb')),
    },
  }
}

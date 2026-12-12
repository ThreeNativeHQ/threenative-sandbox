import { existsSync } from 'node:fs'
export default {
  define: {
    'import.meta.env.HAS_CRATE': JSON.stringify(existsSync('public/local/crate.glb')),
    'import.meta.env.HAS_SAND': JSON.stringify(existsSync('public/local/sand.jpg')),
    'import.meta.env.HAS_RANGERS': JSON.stringify(existsSync('public/ranger.glb')),
  },
}

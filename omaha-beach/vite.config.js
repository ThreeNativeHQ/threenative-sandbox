import { existsSync } from 'node:fs'
export default {
  define: {
    'import.meta.env.HAS_AMBIENCE': JSON.stringify(['wade', 'distant', 'steps', 'wireless'].every(name => existsSync('public/local/' + name + '.ogg'))),
    'import.meta.env.HAS_CRATE': JSON.stringify(existsSync('public/local/crate.glb')),
    'import.meta.env.HAS_SAND': JSON.stringify(existsSync('public/local/sand.jpg')),
    'import.meta.env.HAS_DEFENDER': JSON.stringify(existsSync('public/local/defender.glb')),
    'import.meta.env.HAS_RANGERS': JSON.stringify(existsSync('public/ranger.glb')),
  },
}

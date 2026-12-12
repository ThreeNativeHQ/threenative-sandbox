import {existsSync} from 'node:fs'
export default {
 define:{'import.meta.env.HAS_RANGERS':JSON.stringify(existsSync('public/ranger.glb'))}
}

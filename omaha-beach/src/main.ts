import { loadFlora } from './foliage.js'
import './style.css'
import { defineGame, Scene, AudioBus, type ICtx } from '@threenative/core'
import * as T from 'three'
import { Run, route } from './run.js'
import { coast, ground } from './coast.js'

const get = (s: string) => document.querySelector<HTMLElement>(s)!
function labelText(selector: string, value: string) {
  const element = get(selector)
  if (element.textContent !== value) element.textContent = value
}
const button = document.querySelector('button')!,
  brief = get('#brief'),
  mark = get('#mark')
type State = { step: number }
class Landing extends Scene<State, undefined> {
  static override readonly initialState = { step: 0 }
  tick?: Awaited<ReturnType<typeof coast>>
  run = new Run()
  medics = this.run.wounded.map(() => {
    const cross = document.createElement('span')
    cross.className = 'medic'
    cross.textContent = '✚'
    cross.hidden = true
    get('main').append(cross)
    return cross
  })
  savedUntil = 0
  focus = 0
  clock = 0
  yaw = 0
  pitch = -0.04
  playing = false
  map = false
  boom!: AudioBuffer
  bus!: AudioBus
  override async load(ctx: ICtx<State, undefined>) {
    const { shadowMap } = ctx.renderer.raw as T.WebGLRenderer
    shadowMap.enabled = true
    shadowMap.type = T.PCFShadowMap
    const bus = (this.bus = new AudioBus({ camera: ctx.camera }))
    const [tick, sound, boom] = await Promise.all([
      coast(ctx),
      new T.AudioLoader().loadAsync('/surf.ogg'),
      new T.AudioLoader().loadAsync('/boom.ogg'),
    ])
    void loadFlora(ctx.scene, ground)
      .then((update) => ctx.beforeRender(() => update(ctx.camera)))
      .catch(console.error)
    this.boom = boom
    this.tick = tick
    let started = false
    button.disabled = false
    button.textContent = 'Begin landing  ›'
    button.onclick = () => {
      if (!started) {
        void bus.unlock()
        bus.play(sound, { loop: true, volume: 0.5 })
        started = true
      }
      if (this.run.status !== 'Running') {
        this.run = new Run()
        this.yaw = 0
        this.pitch = -0.04
        this.clock = 0
        this.savedUntil = 0
      }
      this.playing = true
      this.map = false
      brief.hidden = true
      button.blur()
      bus.resume()
      ctx.input.captureMouse()
    }
  }
  exit() {
    this.bus.dispose()
  }
  update(ctx: ICtx<State, undefined>, dt: number) {
    if (!this.tick) return
    const { input, camera } = ctx,
      { keys, pointer } = input.raw
    const held = (key: string) => Number(keys.has(key))
    if (input.justPressed('Enter') && !this.playing) button.click()
    const r = this.run
    if (this.playing && input.justPressed('KeyM')) this.map = !this.map
    if (this.playing && input.justPressed('KeyP')) this.playing = false
    const active = this.playing
    this.focus =
      active && !this.map ? T.MathUtils.damp(this.focus, input.pressed('focus') ? 1 : 0, 16, dt) : 0
    const lens = camera as T.PerspectiveCamera
    const fov = 68 - 18 * this.focus
    if (Math.abs(lens.fov - fov) > 0.001) {
      lens.fov = fov
      lens.updateProjectionMatrix()
    }
    let moving = false
    if (active) {
      this.clock += dt
      if (pointer.down && !pointer.captured) input.captureMouse()
      this.yaw +=
        (held('ArrowRight') - held('ArrowLeft')) * dt * 1.8 +
        (pointer.captured ? pointer.relative.x * 0.002 : 0)
      this.pitch = T.MathUtils.clamp(
        this.pitch +
          (held('ArrowUp') - held('ArrowDown')) * dt -
          (pointer.captured ? pointer.relative.y * 0.002 : 0),
        -1.2,
        1.2,
      )
      const dx = held('KeyD') - held('KeyA'),
        dz = held('KeyS') - held('KeyW'),
        c = Math.cos(this.yaw),
        s = Math.sin(this.yaw)
      moving = !!(dx || dz)
      const saved = r.rescued
      r.advance(dt, dx * c - dz * s, dx * s + dz * c, keys.has('ShiftLeft'), keys.has('KeyE'))
      if (r.rescued > saved) this.savedUntil = this.clock + 2
      if (r.status !== 'Running') {
        this.playing = false
        this.map = false
      }
    }
    if (!this.playing && brief.hidden) {
      input.releaseMouse()
      brief.hidden = false
      this.bus.pause()
      get('h1').textContent = r.status === 'Running' ? 'Paused' : r.status
      button.textContent = r.status === 'Running' ? 'Resume' : 'Retry landing'
      get('p').textContent = Math.min(3, r.step) + ' of 3 dispatches recovered · ' + r.rescued + ' aided'
    }
    const [x, z, label] = route[Math.min(3, r.step)]
    const height = ground(r.x, r.z)
    const climb = T.MathUtils.smoothstep(-r.z, 57, 72) * (1 - T.MathUtils.smoothstep(-r.z, 82, 90))
    if (r.status === 'Delivered') {
      camera.position.set(-3.35, ground(0, -98) + 4.4, -86.4)
      camera.lookAt(-38, -12, 5)
    } else if (this.map) {
      camera.position.set(93, 96, 37)
      camera.lookAt(0, 0, -34)
    } else {
      camera.position.set(r.x, height + 1.7 + (moving ? 0.049 * Math.sin(this.clock * 14) : 0), r.z)
      camera.rotation.set(
        this.pitch + 0.45 * climb * Math.cos(this.yaw),
        -this.yaw,
        0.017 * r.shock * Math.sin(this.clock * 46),
        'YXZ',
      )
    }
    camera.updateMatrixWorld()
    r.wounded.forEach(({ x, z, saved }, i) => {
      const cross = this.medics[i],
        d = Math.hypot(x - r.x, z - r.z)
      const p = new T.Vector3(x, ground(x, z) + 1.1, z).project(camera)
      cross.hidden = !this.playing || saved || p.z > 1 || (!this.map && (d > 17 || d < 2.5))
      if (!cross.hidden) {
        cross.style.left = 50 + 50 * p.x + '%'
        cross.style.top = 50 - 50 * p.y + '%'
      }
    })
    const aid = get('#aid')
    aid.hidden = !this.playing || this.map || (!r.patient && this.clock >= this.savedUntil)
    if (!aid.hidden) {
      aid.textContent =
        this.clock < this.savedUntil
          ? '✚  SOLDIER AIDED   +5 S'
          : r.aid
            ? 'GIVING AID   ' + Math.round(r.aid * 100) + '%'
            : 'HOLD E  ·  AID SOLDIER   +5 S'
    }
    const player = get('#player')
    player.hidden = !this.map
    if (this.map) {
      const pos = new T.Vector3(r.x, height + 1, r.z).project(camera)
      player.style.left = 50 + 50 * pos.x + '%'
      player.style.top = 50 - 50 * pos.y + '%'
      player.style.transform = 'translate(-50%,-50%) rotate(' + (this.yaw - 0.65) + 'rad)'
    }
    const point = new T.Vector3(+x, ground(+x, +z) + (r.step === 3 ? 2.15 : 2.65), +z).project(camera)
    const clamp = (a: number) => T.MathUtils.clamp(a, 7, 93)
    mark.style.left = (point.z > 1 ? (point.x > 0 ? 6 : 94) : clamp(50 + 50 * point.x)) + '%'
    mark.style.top = T.MathUtils.clamp(point.z > 1 ? 50 : 50 - 50 * point.y, 17, 81) + '%'
    labelText('strong', (point.z > 1 ? 'TURN · ' : '') + Math.ceil(Math.hypot(+x - r.x, +z - r.z)) + ' M')
    labelText('h2', String(label))
    labelText('section small', '0' + (r.step + 1) + '  /  FIELD RUNNER')
    labelText('#timer', this.playing ? Math.ceil(r.time) + ' s' : '')
    const stamina = document.querySelector('progress')!
    if (stamina.value !== r.energy) stamina.value = r.energy
    ;(ctx.scene.fog as T.FogExp2).density = this.map ? 0.00485 : r.status === 'Delivered' ? 0.0047 : 0.00685
    this.tick(
      this.clock,
      active ? dt : 0,
      !this.map && r.status !== 'Delivered',
      moving,
      keys.has('ShiftLeft') && r.energy > 0,
      r.z > 4,
      this.focus,
      r.battle,
      r.step,
      (x, z) => {
        const d = Math.hypot(r.x - x, r.z - z)
        this.bus.play(this.boom, { volume: Math.min(0.8, 12 / d) })
        r.shock = Math.max(0, 1 - d / 28)
      },
    )
  }
}
const game = defineGame<State>({
  camera: { projection: 'perspective', fov: 68, near: 0.035, far: 1600 },
  scenes: { landing: Landing },
  start: 'landing',
  autoBatch: false,
  step: 1 / 60,
  renderer: { projection: false, alphaAntialiasing: true },
  input: {
    focus: { mouseButtons: [2] },
    KeyM: { keys: ['KeyM'] },
    KeyP: { keys: ['KeyP'] },
    Enter: { keys: ['Enter'] },
    aim: { pointerRelative: true, captureOnClick: false },
  },
})
void game.start()

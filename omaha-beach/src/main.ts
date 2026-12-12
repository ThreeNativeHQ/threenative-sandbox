import { incomingAudio } from './incoming.js'
import {soundscape} from './sound.js'
import { loadFlora } from './foliage.js'
import './style.css'
import { defineGame, Scene, AudioBus, type ICtx } from '@threenative/core'
import * as T from 'three'
import { Run, route, sectors, center, blastKick, cameraPitch, recoilKick, settleRecoil, spreadCone, stanceFor, sprinting } from './run.js'
import { aidPost, ledger, beachExits, roads, villages } from './inland-layout.js'
import { coast, ground } from './coast.js'

const get = (s: string) => document.querySelector<HTMLElement>(s)!
function labelText(selector: string, value: string) {
  const element = get(selector)
  if (element.textContent !== value) element.textContent = value
}
const button = document.querySelector<HTMLButtonElement>('#brief button')!,
  brief = get('#brief'),
  landings = document.querySelector('fieldset')!,
  mark = get('#mark')
const atlas = get('#atlas')
const roadInk = atlas.querySelector('svg')!
const approaches = beachExits.map(([x,z,slope]) =>
  [-53,-61,-68,-75,-83,-90,z].map(depth => [x + (z-depth)*slope, depth]))
const pins = [...villages, [42,-111], ...[-175,-125,-75,-29,29,75,125,175].map(a => [a,48]),
  ...approaches.map(line => line[0])]
for (const [i, sector] of sectors.entries()) {
  const label = document.createElement('label')
  const radio = document.createElement('input')
  radio.type = 'radio'
  radio.name = 'sector'
  radio.value = String(i - center)
  radio.checked = i === center
  const duration = document.createElement('small')
  duration.textContent = sector.seconds + ' s'
  label.append(radio, sector.name, duration)
  get('#landings div').append(label)
  const pin = document.createElement('span')
  pin.textContent = sector.name.toUpperCase()
  if (radio.checked) pin.setAttribute('aria-current', 'true')
  roadInk.before(pin)
}
for (const name of ['D-1','D-3','E-3','F-1']) {
  const pin = document.createElement('span')
  pin.className = 'exit'
  pin.textContent = name
  roadInk.before(pin)
}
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
  copiedUntil = 0
  savedUntil = 0
  focus = 0
  clock = 0
  shotAge = Infinity
  eye = 1.7
  posture = 'stand'
  yaw = 0
  startingLook = false
  firstMotion = true
  pitch = -0.04
  playing = false
  /** Pointer lock was seen during this play, so losing it (Escape) pauses. */
  locked = false
  /** Fire waits for the button that resumed play to come up. */
  armed = false
  map = false
  /** Recoil punch on the view, radians. It settles back; a third of each kick stays in the aim. */
  punchPitch = 0
  punchYaw = 0
  mapAspect = 0
  sound!:Awaited<ReturnType<typeof soundscape>>
  aiding = 0
  reading = 0
  lean = 0
  surveyYaw=0
  surveyPitch=0
  checkpointUntil=0
  readonly ears = new T.Object3D()
  bus!: AudioBus
  incoming!: ReturnType<typeof incomingAudio>
  readonly onVisibility = () => {
    if (document.hidden) this.incoming.reset()
  }
  override async load(ctx: ICtx<State, undefined>) {
    const { shadowMap } = ctx.renderer.raw as T.WebGLRenderer
    shadowMap.enabled = true
    shadowMap.type = T.PCFShadowMap
    ctx.scene.add(this.ears)
    const bus = (this.bus = new AudioBus({ camera: this.ears }))
    const [tick, sound] = await Promise.all([
      coast(ctx),
      soundscape(bus),
    ])
    await loadFlora(ctx.scene, ground, ctx.assets)
      .then((update) => ctx.beforeRender(() => update(ctx.camera)))
      .catch(console.error)
    this.incoming = incomingAudio(bus)
    document.addEventListener("visibilitychange", this.onVisibility)
    this.sound = sound
    this.tick = tick
    const briefing = get('p').textContent
    const reset = (run: Run) => {
      this.incoming.reset()
      sound.reset()
      this.run = run
      this.shotAge = Infinity
      this.eye = 1.7
      this.posture = 'stand'
      this.yaw = run.step === 10 ? 1.72 : run.step === 4 ? 1.15 : run.step === 7 ? (run.route === route ? -1.17 : 1.25) : 0
      this.clock = this.copiedUntil = this.savedUntil = this.checkpointUntil = 0
      this.aiding = this.reading = this.lean = this.surveyPitch = this.surveyYaw = 0
      this.pitch = -0.04
    }
    // Shader compilation continues after load(). Do not start the mission under the cover.
    void ctx.startup.whenReady().then(() => {
      landings.disabled = button.disabled = false
      button.textContent = 'Begin landing  ›'
    })
    landings.onchange = (event) => {
      const flank = Number((event.target as HTMLInputElement).value)
      reset(new Run(flank))
      get('#atlas [aria-current]').removeAttribute('aria-current')
      get('#atlas').children[4 + center + flank].setAttribute('aria-current', 'true')
      get('h1').textContent = 'Breakwater'
      get('p').textContent = briefing
      button.textContent = 'Begin landing  ›'
    }
    button.onclick = () => {
      void bus.unlock().catch(console.warn)
      if (this.run.status !== 'Running') reset(this.run.retry())
      this.playing = true
      this.map = false
      brief.hidden = true
      button.blur()
      sound.start()
      sound.resume()
      this.startingLook = this.firstMotion = true
      this.locked = this.armed = false
      ctx.input.captureMouse()
    }
  }
  exit() {
    document.removeEventListener("visibilitychange", this.onVisibility)
    this.incoming?.reset()
    this.bus.dispose()
    this.ears.removeFromParent()
  }
  update(ctx: ICtx<State, undefined>, dt: number) {
    if (!this.tick) return
    const { input, camera } = ctx,
      { keys } = input.raw
    const held = (key: string) => Number(keys.has(key))
    if (input.justPressed('Enter') && !this.playing) button.click()
    const r = this.run
    // Depth, wading and hill speed read the real terrain.
    r.ground ??= ground
    if (this.playing && input.justPressed('KeyM')) this.map = !this.map
    if (this.playing && input.justPressed('KeyP')) this.playing = false
    // Escape releases the browser's pointer lock. Pause with it instead of running blind.
    if (this.playing && input.raw.pointer.captured) this.locked = true
    else if (this.playing && this.locked) this.playing = false
    if (!input.pressed('fire')) this.armed = true
    const active = this.playing
    if (active && input.justPressed('KeyQ')) r.switchRelay()
    this.focus =
      active && !this.map ? T.MathUtils.damp(this.focus, input.pressed('focus') ? 1 : 0, 16, dt) : 0
    const lens = camera as T.PerspectiveCamera
    // Leave a horizontal margin for Charlie when the map opens on a narrow display.
    const fov = this.map ? T.MathUtils.radToDeg(2 * Math.atan(Math.tan(26 * Math.PI / 180) * Math.max(1, 1.56 / lens.aspect))) : 68 - Math.max(18 * this.focus, 8 * this.lean, (r.step === 7 ? 42 : 34) * this.reading)
    if (Math.abs(lens.fov - fov) > 0.001) {
      lens.fov = fov
      lens.updateProjectionMatrix()
    }
    let moving = false
    if (active) {
      this.clock += dt
      this.shotAge += dt
      if (!this.map) {
        if (input.justPressed('crouch')) this.posture = this.posture === 'crouch' ? 'stand' : 'crouch'
        if (input.justPressed('prone')) this.posture = this.posture === 'prone' ? 'stand' : 'prone'
        r.stance = stanceFor(this.posture, input.pressed('duck'))
      }
      const look = input.vector('aim')
      // Ignore the menu click and a possible cursor warp as pointer lock takes effect.
      const aiming = !this.map && !this.startingLook &&
        !(this.firstMotion && look.lengthSq() > 400 ** 2)
      if (!this.startingLook && look.lengthSq()) this.firstMotion = false
      this.startingLook = false
      this.yaw +=
        (this.map ? 0 : held('ArrowRight') - held('ArrowLeft')) * dt * 1.8 +
        (aiming ? look.x * 0.002 : 0)
      this.pitch = T.MathUtils.clamp(
        this.pitch +
          (this.map ? 0 : held('ArrowUp') - held('ArrowDown')) * dt -
          (aiming ? look.y * 0.002 : 0),
        -1.2,
        1.2,
      )
      const dx = held('KeyD') - held('KeyA'),
        dz = held('KeyS') - held('KeyW'),
        c = Math.cos(this.yaw),
        s = Math.sin(this.yaw)
      moving = !!(dx || dz)
      const saved = r.rescued, message = r.message
      const gait = r.gait, previous = r.step
      const reading = r.step === 8 || r.step === 7
      const helping = !!r.patient
      const targetYaw = r.step === 11 ? Math.atan2(aidPost[0] - r.x, r.z - aidPost[1]) : helping ? this.yaw : reading ? -Math.PI / 2 : r.step === 4 ? 2.615 : Math.atan2(5 - r.x, r.z + 232.1)
      const paperPitch = r.step === 7 ? -Math.atan2(r.note.west ? 0.55 : 0.74, 0.49) : -Math.atan2(0.7, 0.85)
      const targetPitch = r.step === 11 ? -0.14 : helping ? -0.78 : reading ? paperPitch : r.step === 4 ? -.245 : -.29
      const survey=(r.prompt || helping) && keys.has('KeyE') && !this.map
      this.aiding = T.MathUtils.damp(this.aiding, survey && helping ? 1 : 0, 9, dt)
      this.reading = T.MathUtils.damp(this.reading, survey && reading ? 1 : 0, 8, dt)
      this.lean = T.MathUtils.damp(this.lean, survey && r.step === 4 ? 1 : 0, 8, dt)
      this.surveyYaw=T.MathUtils.damp(this.surveyYaw,survey?Math.atan2(Math.sin(targetYaw-this.yaw),Math.cos(targetYaw-this.yaw)):0,9,dt)
      this.surveyPitch=T.MathUtils.damp(this.surveyPitch,survey?targetPitch-this.pitch:0,9,dt)
      // Sprint runs forward only, and not while focused.
      const sprint = sprinting(input.pressed('sprint'), dz, this.focus)
      r.advance(dt, dx * c - dz * s, dx * s + dz * c, sprint, keys.has('KeyE')&&!this.map)
      moving = r.gait > gait
      const aided = r.rescued > saved
      this.sound.move(gait, r, previous, r.message !== message, aided)
      if(r.step!==previous && r.step===r.checkpoint)this.checkpointUntil=this.clock+3
      if (r.message !== message) this.copiedUntil = this.clock + 2
      if (aided) this.savedUntil = this.clock + 2
      if (r.status !== 'Running') {
        this.playing = false
        this.map = false
      }
    }
    if (!this.playing && brief.hidden) {
      input.releaseMouse()
      brief.hidden = false
      this.incoming.reset()
      this.bus.pause()
      // After a checkpoint timeout the sectors stay offered, so the runner can restart from the beach.
      landings.hidden = r.status === 'Running'
      get('h1').textContent = r.status === 'Running' ? 'Paused' : r.status
      button.textContent = r.status === 'Running' ? 'Resume' : r.status==='Time expired'&&r.checkpoint?'Retry checkpoint':'Retry landing'
      get('p').textContent = r.step + ' of '+route.length+' objectives · ' + r.rescued + ' aided' + (r.message ? ' · ' + r.message + (r.step >= 10 ? ' · Message sent' : '') : '')
    }
    const [x, z, label] = r.waypoint
    const choice = get('#relay')
    const hint = r.step === 5 ? (r.route === route ? 'Q  /  Switch to Vierville' : 'Q  /  Switch to Colleville   ·   Vierville pickup +15 s')
      : r.step === 7 ? r.message || (r.detour ? 'Q  /  Skip family note' : 'Q  /  Find family note  ·  +15 s')
      : r.step === 10 ? 'LARK  /  Dressings needed on the back road'
      : r.step === 11 ? 'MEDICAL KIT  /  Follow the lane to the green cross'
      : r.step === 9 ? 'CALL SIGN  /  LARK' + (r.message ? '  ·  ' + r.message : '') : ''
    if (choice.hidden !== !hint) choice.hidden = !hint
    if (hint) labelText('#relay', hint)
    const height = ground(r.x, r.z)
    const targetEye = r.stance === 'prone' ? .49 : r.stance === 'crouch' ? 1.1 : 1.7
    // Keep the camera above the wave crests during the landing.
    this.eye = T.MathUtils.damp(this.eye, T.MathUtils.lerp(targetEye,1.7,Math.max(this.lean,this.reading)),13,dt)
    const eyeY = Math.max(.4,height+this.eye)
    // Keep spatial audio with the runner during the aerial overview.
    this.ears.position.set(r.x, eyeY, r.z)
    this.ears.rotation.set(this.pitch + this.surveyPitch, -this.yaw - this.surveyYaw, 0, 'YXZ')
    const climb = T.MathUtils.smoothstep(-r.z, 57, 72) * (1 - T.MathUtils.smoothstep(-r.z, 82, 90))
    if (r.status === 'Delivered') {
      camera.position.set(aidPost[0] - 5, 26, aidPost[1] + 10)
      camera.lookAt(aidPost[0] - 1.8, 24, aidPost[1])
    } else if (this.map) {
      camera.position.set(197,152,201)
      camera.lookAt(47, 10, -29)
    } else {
      camera.position.set(r.x, eyeY - r.bob * Math.cos(2 * Math.PI * r.gait) * (1 - 0.8 * this.focus), r.z)
      // Lean toward the window during the survey, keeping the camera behind the sill.
      camera.position.x += (40.32 - r.x) * this.lean
      camera.position.z += (-110.07 - r.z) * this.lean
      const paper = r.step === 7 ? r.note.paper : ledger
      camera.position.x += (paper[0] + (r.step === 7 ? 0.49 : 0.85) - r.x) * this.reading
      camera.position.z += (paper[1] - r.z) * this.reading
      // Tilt with the real grade along the heading, so the flat draws stay level.
      const ahead = Math.sin(this.yaw), back = -Math.cos(this.yaw)
      const grade = (ground(r.x + ahead, r.z + back) - ground(r.x - ahead, r.z - back)) / 2 / 0.7
      const kick = blastKick(r.kick.x, r.kick.z, this.yaw, r.kick.power, r.kick.age)
      this.punchPitch = settleRecoil(this.punchPitch, dt)
      this.punchYaw = settleRecoil(this.punchYaw, dt)
      camera.rotation.set(
        cameraPitch(this.pitch + this.surveyPitch + kick.pitch + this.punchPitch, climb, grade),
        -this.yaw - this.surveyYaw - kick.yaw - this.punchYaw,
        kick.roll + 0.017 * r.shock * Math.sin(this.clock * 46) + 0.14 * r.bob * Math.sin(Math.PI * r.gait) * (1 - this.focus),
        'YXZ',
      )
    }
    // Dev captures aim the camera through window.tnPose = [x, height, z, lookX, lookHeight, lookZ], heights above ground.
    const pose = import.meta.env.DEV && (globalThis as { tnPose?: number[] }).tnPose
    if (pose) {
      const [x, y, z, a, b, c] = pose
      camera.position.set(x, ground(x, z) + y, z)
      camera.lookAt(a, ground(a, c) + b, c)
    }
    camera.updateMatrixWorld()
    const ready = this.playing && !this.map && !keys.has('KeyE')
    const reloading = r.refillTime
    if (ready && input.justPressed('refill')) r.refill()
    const trigger = ready && this.armed && this.shotAge >= .15 && input.justPressed('fire')
    if (trigger && r.spendRound()) {
      this.shotAge = 0
      this.sound.shot()
      if (!r.loaded) this.sound.ping()
      // The bullet leaves inside a cone set by posture, focus and speed, along the kicked view.
      const cone = spreadCone(r.stance, this.focus, Math.hypot(r.vx, r.vz), Math.hypot(r.vx, r.vz) > 4)
      const angle = Math.random() * 2 * Math.PI, off = cone * Math.sqrt(Math.random())
      const aim = camera.getWorldDirection(new T.Vector3())
        .addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), off * Math.cos(angle))
        .addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), off * Math.sin(angle))
        .normalize()
      const struck = r.shoot(new T.Ray(camera.position, aim), ground)
      if (struck) this.sound.hit(struck.surface, struck.x, struck.y, struck.z)
      const k = recoilKick(r.stance, this.focus, moving, Math.random())
      this.punchPitch += k.pitch
      this.punchYaw += k.yaw
      this.pitch = T.MathUtils.clamp(this.pitch + k.pitch / 3, -1.2, 1.2)
    } else if (trigger) this.sound.dry()
    if (!reloading && r.refillTime) this.sound.reload()
    const clipOut = r.clipOut
    if (clipOut) {
      this.sound.ping()
      r.clipOut = false
    }
    r.wounded.forEach(({ x, z, saved }, i) => {
      const cross = this.medics[i],
        d = Math.hypot(x - r.x, z - r.z)
      const p = new T.Vector3(x, ground(x, z) + 1.1, z).project(camera)
      cross.hidden = !this.playing || (i === 2 && r.needsCourier) || saved || p.z > 1 || (!this.map && (d > 17 || d < 2.5))
      if (!cross.hidden) {
        cross.style.left = 50 + 50 * p.x + '%'
        cross.style.top = 50 - 50 * p.y + '%'
      }
    })
    const aid = get('#aid')
    aid.hidden = !this.playing || this.map || (!r.patient && !r.prompt && this.clock >= Math.max(this.savedUntil,this.checkpointUntil,this.copiedUntil))
    if (!aid.hidden) {
      aid.classList.toggle('courier', r.needsCourier)
      aid.classList.toggle('note', r.step === 7 && !!r.prompt)
      aid.textContent = this.clock < this.copiedUntil ? 'MESSAGE COPIED  ·  +15 S' : r.prompt ? 'HOLD E  ·  '+r.prompt+(r.interaction?'  '+Math.round(100*r.interaction)+'%':'') : this.clock<this.checkpointUntil?'CHECKPOINT  /  '+(r.step===4?'RADIO POST':r.step===10?'CHURCH':'VILLAGE RELAY') :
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
      const ahead = new T.Vector3(r.x + Math.sin(this.yaw), height + 1, r.z - Math.cos(this.yaw)).project(camera)
      const angle = Math.atan2((ahead.x - pos.x) * lens.aspect, ahead.y - pos.y)
      player.style.transform = 'translate(-50%,-50%) rotate(' + angle + 'rad)'
    }
    atlas.hidden=!this.map
    if(this.map){
      if (this.mapAspect !== lens.aspect) {
        this.mapAspect = lens.aspect
        const lines = [...roads,...approaches].map(line => 'M' + line.map(([a,b]) => {
          const p = new T.Vector3(a,ground(a,b),b).project(camera)
          return (500+500*p.x).toFixed(1) + ',' + (500-500*p.y).toFixed(1)
        }).join('L'))
        roadInk.querySelector('path')!.setAttribute('d', lines.join(''))
        pins.forEach(([a,b],i)=>{
          const pin=atlas.children[i] as HTMLElement
          const pos=new T.Vector3(a,ground(a,b)+5,b).project(camera)
          pin.style.left=50+50*pos.x+'%'
          pin.style.top=50-50*pos.y+'%'
        })
      }
      const [a,b] = pins[3]
      const active = ((a === x && b === z) || Math.hypot(a-r.x,b-r.z) < 18)
      ;(atlas.children[3] as HTMLElement).style.marginTop = active ? '-54px' : '-36px'
    }
    const pinHeight = !this.map && r.step === 10 ? 1.17 : !this.map && r.step === 11 ? 4.25
      : !this.map && (r.detour || r.step === 8 || (r.step === 9 && x !== 5)) ? 1.45 : r.step === 3 ? 2.15 : 2.65
    const point = new T.Vector3(+x, ground(+x, +z) + pinHeight, +z).project(camera)
    const edge = this.map ? 7 : 10
    const clamp = (a: number) => T.MathUtils.clamp(a, edge, 100-edge)
    mark.hidden = ((!!r.prompt && !(r.step === 7 && r.message && this.reading < 0.5)) || (r.needsCourier && r.patient === r.wounded[2])) && !this.map
    mark.style.left = point.z > 1
      ? (point.x > 0 ? edge : 100-edge) + '%'
      : clamp(50 + 50 * point.x) + '%'
    const maxTop = !this.map && point.x < 0.1 ? 66 : 81
    mark.style.top = T.MathUtils.clamp(point.z > 1 ? 50 : 50 - 50 * point.y, 17, maxTop) + '%'
    labelText('#mark span', String(label))
    get('#mark span').hidden = point.z > 1
    labelText('strong', (point.z > 1 ? 'Turn · ' : '') + Math.ceil(Math.hypot(+x - r.x, +z - r.z)) + 'm')
    labelText('#supply span', String(r.loaded))
    labelText('#supply sup', String(r.reserve))
    labelText('#supply div', r.refillTime ? 'Reloading' : r.loaded ? 'M1 Garand' : 'Empty')
    get('#timer').hidden = !this.map && r.time > 15
    const shock = get('#shock')
    shock.style.opacity = String(r.shock)
    // Keep the marker on the blast's bearing as the head turns.
    if (r.shock) shock.style.transform = 'rotate(' + (Math.atan2(r.shockFrom[0] - r.x, r.z - r.shockFrom[1]) - this.yaw) + 'rad)'
    labelText('h2', String(label))
    labelText('section small', String(Math.min(route.length,r.step+1)).padStart(2,'0') + (r.step<4?'  /  FIELD RUNNER':r.step>=10?'  /  MEDICAL RUN':'  /  INLAND RELAY'))
    labelText('#timer', this.playing ? Math.ceil(r.time) + ' s' : '')
    const stamina = document.querySelector('progress')!
    if (stamina.value !== r.energy) stamina.value = r.energy
    // The property does not update the value attribute, so the warning colour keys off a class.
    stamina.classList.toggle('low', r.energy < 0.2)
    ;(ctx.scene.fog as T.FogExp2).density = this.map ? 0.0015 : r.status === 'Delivered' ? 0.0047 : T.MathUtils.lerp(0.0095, 0.0042, T.MathUtils.smoothstep(height, 15, 27))
    this.tick(
      this.clock,
      active ? dt : 0,
      !this.map && r.status !== 'Delivered' && !pose,
      moving,
      r.stance === 'stand' && input.pressed('sprint') && r.energy > 0 && !r.recover,
      r.depth > 0.25,
      this.focus,
      Math.max(this.lean, this.reading, this.aiding, r.reloadDip),
      this.shotAge,
      r.battle,
      r.step,
      r.route,
      (x, z, kind) => this.sound.boom(x, Math.max(0, ground(x, z)) + 1, z, kind),
      this.shotAge === 0 && r.loaded === 0,
      (landed) => this.sound.tink(landed),
      clipOut,
      event => {
        if (this.playing && !document.hidden)
          this.incoming.play(event, r, ground, this.ears.position, this.sound.outdoor)
      },
    )
  }
}
const game = defineGame<State>({
  camera: { projection: 'perspective', fov: 68, near: 0.035, far: 1600 },
  scenes: { landing: Landing },
  start: 'landing',
  autoBatch: false,
  warmUp: { includeHidden: true },
  step: 1 / 60,
  renderer: { projection: false, alphaAntialiasing: true },
  input: {
    focus: { mouseButtons: [2] },
    KeyM: { keys: ['KeyM'] },
    KeyQ: { keys: ['KeyQ'] },
    KeyP: { keys: ['KeyP'] },
    Enter: { keys: ['Enter'] },
    // Only the briefing button locks the pointer: a click behind the menu must not trap it.
    aim: { pointerRelative: true, captureOnClick: false },
    refill: { keys: ['KeyR'] },
    sprint: { keys: ['ShiftLeft', 'ShiftRight'] },
    fire: { mouseButtons: [0], keys: ['Space'] },
    crouch: { keys: ['KeyC'] },
    duck: { keys: ['ControlLeft','ControlRight'] },
    prone: { keys: ['KeyZ'] },
  },
})
void game.start().catch(error => {
  console.error(error)
  get('#brief p').textContent = 'The landing could not load. Check your connection and use a desktop browser with hardware acceleration enabled.'
  button.textContent = 'Retry'
  button.disabled = false
  button.onclick = () => location.reload()
})

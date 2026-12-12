import { Ray, Vector3 } from 'three'

export function closePass(from, to, ear) {
  const delta = to.clone().sub(from)
  const t = ear.clone().sub(from).dot(delta) / delta.lengthSq()
  if (!(t > 0 && t < 1)) return
  const point = delta.multiplyScalar(t).add(from)
  if (point.distanceToSquared(ear) < 1.44) return point
}

// Short mono transients. The bus handles panning, falloff, pooling and filtering.
function sample(context, kind) {
  const rate = 44100
  const buffer = context.createBuffer(1, Math.floor(rate * (kind === 'metal' ? .27 : .16)), rate)
  const data = buffer.getChannelData(0)
  let seed = 17, low = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, phase = 2 * Math.PI * t
    seed = Math.imul(1664525, seed) + 1013904223 | 0
    const noise = seed / 2147483648
    low += .14 * (noise - low)
    const attack = noise * Math.exp(-170*t)
    let value
    if (kind === 'metal') {
      value = .32*attack + (.32*Math.sin(phase*1560) + .21*Math.sin(phase*2471)
        + .13*Math.sin(phase*3810))*Math.exp(-19*t)
    } else if (kind === 'pass') {
      value = .65*attack + (.15*Math.sin(phase*(1820-5500*t)) + .16*(noise-low))*Math.exp(-23*t)
    } else {
      const body = Math.sin(phase*(154-470*t))
      value = .46*attack + (.38*body + .85*low)*Math.exp(-29*t)
    }
    data[i] = Math.tanh(value*1.8) * Math.min(1,i/12,(data.length-i)/180)
  }
  return buffer
}

export function incomingAudio(bus) {
  const context = bus.listener.context
  const samples = {}, voices = [], last = new Map()
  let sequence = 0
  // The engine can reuse a finished voice for an unrelated cue.
  function retire({voice, source}) {
    if (source === voice.source) bus.stopVoice(voice)
  }
  function emit(kind, point, volume, refDistance, lowpassHz) {
    // Drop transients while the bus cannot start them. Queued voices cannot be retired.
    if (bus.paused || bus.queued || (context.state && context.state !== 'running')) return
    const now = context.currentTime
    if (now - (last.get(kind) ?? -Infinity) < (kind === 'report' ? .045 : .085)) return
    last.set(kind, now)
    if (voices.length === 6) retire(voices.shift())
    const voice = bus.playAt(samples[kind] ??= sample(context,kind), point, {
      cue: 'incoming.' + kind, volume, refDistance, lowpassHz, detune: 95*Math.sin(++sequence*7)
    })
    voices.push({voice, source:voice.source})
  }
  return {
    reset() {
      voices.splice(0).forEach(retire)
      last.clear()
    },
    play(event, run, ground, ear, outdoor) {
      const from = new Vector3(event.x, event.y ?? ground(event.x,event.z)+1.4, event.z)
      const covered = run.battle.shielded(from.x,from.z,ear.x,ear.z)
      const gain = outdoor * (covered ? .45 : 1)
      const cutoff = gain < .8 ? 1200 : 9000 / (1 + from.distanceTo(ear)/65)
      emit('report',from,.32*gain,19,cutoff)
      const miss = event.miss
      if (!miss) return
      const to = new Vector3(miss.x, Math.max(0,ground(miss.x,miss.z)), miss.z)
      const ray = new Ray(from, to.clone().sub(from).normalize())
      const strike = run.traceScenery(ray, ground, from.distanceTo(to), false, event.post)
      if (strike) {
        Object.assign(miss,strike)
        to.copy(strike)
        if (miss.surface === 'metal') emit('metal',to,.25*outdoor,7,10000)
      }
      // The tracer, surface particles and pass all use the same clipped segment.
      event.tx = to.x
      event.ty = to.y
      event.tz = to.z
      const pass = closePass(from,to,ear)
      if (pass) emit('pass',pass,.31*outdoor,1,13000)
    }
  }
}

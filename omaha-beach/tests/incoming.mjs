import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Run } from '../src/run.js'
import { closePass, incomingAudio } from '../src/incoming.js'

const flat = () => 0
const from = new Vector3(-6, 1.4, 32)
const to = new Vector3(4, 0, 32)

test('a flyby requires a close interior point on the finite 3D segment', () => {
  const end = new Vector3(4, 1.4, 32)
  assert.equal(closePass(from, end, new Vector3(0, 1.6, 32.4)).x, 0)
  for (const ear of [[5,1.4,32],[-7,1.4,32],[0,4,32],[0,1.4,35]])
    assert.equal(closePass(from, end, new Vector3(...ear)), undefined)
  assert.equal(closePass(from, from, from), undefined)
})

test('enemy beach bursts preserve cadence and attach only actual misses', () => {
  const b = new Run().battle, t = b.troops[29], mark = b.troops[4]
  Object.assign(mark, { x: 2, z: -54 })
  Object.assign(t, { x: 2, z: -64, target: mark, yaw: Math.PI })
  b.time = 2
  b.rand = () => .99
  b.shoot(t, mark, true)
  b.shoot(t, mark, true)
  assert.equal(b.fresh.length, 1)
  assert.equal(b.fresh[0].miss, b.events[1])
  b.time += .12
  b.rand = () => 0
  b.player = mark
  b.shoot(t, mark, true)
  assert.equal(b.fresh[1].incoming, true)
  assert.equal(b.fresh[1].miss, undefined)
  Object.assign(b.troops[1], { x: 2, z: -54, target: t, yaw: 0 })
  b.shoot(b.troops[1], t, true)
  assert.ok(!b.fresh[2].incoming)
})

function mix() {
  const live = new Set(), cues = [], played = []
  const context = {currentTime: 0, createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) })}
  const bus = {listener: {context}, playAt(buffer, point, options) {
    const v = {source:{}}
    live.add(v)
    played.push(options)
    cues.push(options.cue)
    return v
  }, stopVoice: v => live.delete(v)}
  return {live, cues, context, bus, options:played, audio:incomingAudio(bus)}
}

test('a craft stops the miss, emits metal sparks and prevents a pass behind it', () => {
  const r = new Run(), {audio,cues} = mix()
  const miss = {x:to.x,z:to.z}
  const shot = {x:from.x,z:from.z,miss}
  audio.play(shot,r,flat,new Vector3(2,.5,32),1)
  assert.deepEqual(cues,['incoming.report','incoming.metal'])
  assert.equal(miss.surface,'metal')
  assert.ok(miss.x < 2)
  assert.equal(shot.tx,miss.x)
})

test('voice budget, reset, and a close miss without a metal hit', () => {
  const r = new Run(), {live,cues,context,audio} = mix()
  const ear = new Vector3(1002,1.1,0)
  const play = () => audio.play({x:1000,z:0,miss:{x:1010,z:0}},r,flat,ear,1)
  for(let i=0;i<40;i++) play()
  assert.deepEqual(cues,['incoming.report','incoming.pass'])
  for(let i=0;i<40;i++){context.currentTime+=.12;play()}
  assert.ok(live.size<=6)
  audio.reset()
  assert.equal(live.size,0)
  play()
  assert.equal(live.size,2)
})

test('paused and suspended cues are dropped and reset spares recycled voices', () => {
  const {audio,bus,live,cues,context} = mix()
  const r = new Run()
  const play = () => audio.play({x:10,z:10},r,flat,from,1)
  bus.paused = true
  play()
  audio.reset()
  bus.paused = false
  context.state = 'suspended'
  play()
  assert.equal(cues.length,0)
  context.state = 'running'
  play()
  assert.equal(live.size,1)
  const [voice] = live
  voice.source = {}
  audio.reset()
  assert.ok(live.has(voice))
})

test('cover and room attenuation combine without turning hits into flybys', () => {
  const r = new Run(), {audio,options,cues,bus} = mix()
  const event = {x:0,z:0}
  const ear = new Vector3(4,1.4,0)
  r.battle.shielded = () => false
  audio.play(event,r,flat,ear,1)
  audio.reset()
  r.battle.shielded = () => true
  audio.play(event,r,flat,ear,.28)
  assert.ok(options[1].volume < options[0].volume * .28)
  assert.ok(options[1].lowpassHz < options[0].lowpassHz)
  audio.reset()
  bus.queued = 1
  audio.play(event,r,flat,ear,1)
  assert.deepEqual(cues,['incoming.report','incoming.report'])
})

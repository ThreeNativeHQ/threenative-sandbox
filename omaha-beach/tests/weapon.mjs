import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run, recoilKick, spreadCone, settleRecoil } from '../src/run.js'

test('recoil kicks the view up, less crouched, prone or focused, and settles back', () => {
  const stand = recoilKick('stand', 0, false, 0.5)
  assert.ok(stand.pitch > 0.02 && stand.pitch < 0.06 && Math.abs(stand.yaw) < 0.02)
  assert.ok(recoilKick('crouch', 0, false, 0.5).pitch < stand.pitch)
  assert.ok(recoilKick('prone', 0, false, 0.5).pitch < recoilKick('crouch', 0, false, 0.5).pitch)
  assert.ok(recoilKick('stand', 1, false, 0.5).pitch < stand.pitch)
  assert.ok(recoilKick('stand', 0, true, 0.5).pitch > stand.pitch)
  let punch = stand.pitch
  for (let i = 0; i < 30; i++) punch = settleRecoil(punch, 1 / 60)
  assert.ok(punch >= 0 && punch < stand.pitch * 0.2, 'punch left ' + punch)
})

test('spread grows when moving and sprinting and tightens crouched, prone and focused', () => {
  const still = spreadCone('stand', 0, 0, false)
  assert.ok(spreadCone('stand', 0, 3.8, false) > still)
  assert.ok(spreadCone('stand', 0, 7, true) > spreadCone('stand', 0, 3.8, false))
  assert.ok(spreadCone('crouch', 0, 0, false) < still && spreadCone('prone', 0, 0, false) < spreadCone('crouch', 0, 0, false))
  assert.ok(spreadCone('stand', 1, 0, false) < still)
})

test('a shot ends the sprint for a moment, and holding Shift still lets stamina recover', () => {
  const r = new Run()
  r.battle.next = Infinity
  r.battle.barrage = false
  r.x = 0; r.z = -20
  for (let i = 0; i < 30; i++) r.advance(1 / 60, 0, -1, true)
  assert.ok(Math.hypot(r.vx, r.vz) > 6)
  r.spendRound()
  for (let i = 0; i < 12; i++) r.advance(1 / 60, 0, -1, true)
  assert.ok(Math.hypot(r.vx, r.vz) < 4.5, 'sprinted while firing ' + Math.hypot(r.vx, r.vz))
  r.energy = 0.5
  for (let i = 0; i < 60; i++) r.advance(1 / 60, 0, 0, true)
  assert.ok(r.energy > 0.55, 'stamina froze while standing with Shift held')
})

test('a partial reload throws the clip and keeps the loose rounds', () => {
  const r = new Run()
  for (let i = 0; i < 3; i++) r.spendRound()
  assert.equal(r.loaded, 5)
  r.refill()
  assert.ok(r.clipOut, 'the partial clip was not thrown')
  assert.equal(r.loaded, 0)
  assert.equal(r.reserve, 85)
  for (let i = 0; i < 90; i++) r.advance(1 / 60, 0, 0)
  assert.equal(r.loaded, 8)
  assert.equal(r.reserve, 77)
})

test('manual and automatic refills move through both sound accents and return to ready', () => {
  for (const count of [1, 8]) {
    const r = new Run()
    for (let i = 0; i < count; i++) assert.ok(r.spendRound())
    if (count === 1) r.refill()
    assert.equal(r.clipOut, count === 1)
    const poses = []
    for (let tick = 0; tick < 75; tick++) {
      poses.push(r.reloadDip)
      assert.equal(r.spendRound(), false)
      r.advance(1 / 60, 0, 0)
    }
    assert.equal(poses[0], 0)
    assert.ok(poses.every(v => v >= 0 && v <= .2))
    for (const beat of [33, 63]) {
      assert.ok(poses[beat] > poses[beat - 5] && poses[beat] > poses[beat + 5])
    }
    assert.ok(r.reloadDip < .001)
    assert.equal(r.loaded, 8)
  }
})

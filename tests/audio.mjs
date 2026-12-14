import {test} from 'node:test'
import assert from 'node:assert/strict'
import {acoustics, passing, gripSounds, RaceAudio} from '../src/audio.js'
import {Engineer, receiverSamples} from '../src/engineer.js'
import {radioClips} from '../src/radioClips.js'

function grid() {
  const player = {
    x: 0, s: 0, yaw: 0, speed: 48, slip: 0,
    temps: [60, 60, 60, 60], wear: [0, 0, 0, 0]
  }
  return {race: {wet: true, time: 0, cars: [player]}, player, countdown: 0, lap: 1, position: 7}
}

test('Doppler and panning across start line, passes and a 180 degree spin', () => {
  const p = {...grid().player, s: 997}
  const car = {...p, s: 5, x: 3, speed: 36}
  const a = passing(p, car, 1000)
  assert.equal(a.ds, 8)
  assert.ok(a.doppler > 1 && a.front > 0 && a.side > 0)
  assert.ok(passing({...p, yaw: Math.PI}, car, 1000).side < 0)
  car.s = 989
  const b = passing(p, car, 1000)
  assert.ok(b.doppler < 1 && b.front < 0)
  car.speed = p.speed
  assert.equal(passing(p, car, 1000).doppler, 1)
})

test('barrier reflections respond to side and city geometry', () => {
  const p = grid().player
  const pit = acoustics(p, 2805)
  assert.equal(pit.left, pit.right)
  assert.deepEqual(pit, acoustics({...p, s: 2805}, 2805))
  const wall = acoustics({...p, x: -8, s: 1230}, 2805)
  assert.ok(wall.left > 0 && wall.left < pit.left && wall.right > pit.right)
  assert.ok(wall.leftTail > pit.leftTail)
  assert.ok(pit.rightTail > wall.rightTail)
})

test('tyre scrub rises before wheel lock and follows outside wheel load', () => {
  const p = grid().player
  const level = gripSounds(p).level
  p.slipFront = .05
  p.loads = [2400, 1600, 2300, 1700]
  const early = gripSounds(p)
  assert.ok(early.pan < 0 && early.level > level)
  p.lockup = 1
  const locked = gripSounds(p)
  assert.ok(locked.level > early.level && locked.pitch > early.pitch)
  p.speed = 0
  assert.equal(gripSounds(p).level, 0)
})

test('radio has no chatter during countdown, replay or disabled calls', () => {
  const audio = new RaceAudio(2805)
  const s = grid()
  const tick = (radio, live = s) => audio.update(.016, s.player, s.race.cars, live, radio)
  s.countdown = 1
  tick(true)
  assert.equal(audio.caption, '')
  s.countdown = 0
  s.race.time = 1.5
  tick(true)
  assert.equal(audio.caption, radioClips.wet.text)
  tick(false, null)
  assert.equal(audio.caption, '')
  s.race.time = 3
  s.lap = 3
  tick(false)
  assert.equal(audio.caption, '')
})

test('radio prioritises final lap, avoids repeats and acknowledges sustained passes', () => {
  const s = grid(), e = new Engineer()
  const event = (time) => {s.race.time = time; return e.event(s)}
  s.race.wet = false
  assert.equal(event(0), undefined)
  assert.equal(event(1.5), 'cold')
  s.position = 5
  assert.equal(event(2), undefined)
  s.position = 7
  assert.equal(event(17), undefined)
  s.position = 6
  assert.equal(event(18), undefined)
  assert.equal(event(21), 'overtake')
  s.player.temps[3] = 119
  assert.equal(event(26), undefined)
  assert.equal(event(42), 'rear')
  assert.equal(event(59), undefined)
  s.lap = 3
  assert.equal(event(59.2), 'last')
  assert.equal(event(59.7), undefined)
  s.solo = true
  assert.equal(event(0), undefined)
  assert.notEqual(event(1.6), 'last')
})

test('narrowband voice samples fit the radio caption window and have usable levels', () => {
  for (const key of Object.keys(radioClips)) {
    const samples = receiverSamples(key)
    const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
    assert.ok(samples.length > 8000 && samples.length < 8000 * 2.7)
    assert.ok(rms > .07 && rms < .21)
  }
})

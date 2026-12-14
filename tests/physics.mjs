import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTrack } from '../src/track.js'
import { Race } from '../src/physics.js'
import { Benchmark } from '../src/benchmark.js'

const track = createTrack()
const dt = 1 / 120
const launch = { steer: 0, throttle: 1, brake: 0, digital: true, assist: false }

test('launch, gear shifts, analog steering, braking and recovery', () => {
  const race = new Race(track, 0)
  const p = race.cars[0]
  for (let i = 0; i < 4 * 120; i++) race.step(dt, launch)
  assert.ok(p.gear >= 3 && p.speed > 45)
  for (let i = 0; i < 24; i++) race.step(dt, { ...launch, digital: false, steer: -.5 })
  assert.ok(p.x < 2.5 && p.steer < 0 && p.latG < 0)
  for (let i = 0; i < 360; i++) race.step(dt, { ...launch, throttle: 0, brake: 1 })
  assert.equal(p.speed, 0)
  const position = p.s
  race.recover()
  assert.equal(p.s, position)
  assert.equal(p.x, 0)
  assert.equal(p.heading, 0)
  assert.equal(p.gear, 1)
})

test('contact across the lap boundary transfers speed without changing lap', () => {
  const race = new Race(track, 1)
  const [a, b] = race.cars
  a.s = track.length - 4
  a.speed = 50
  b.s = 1
  b.x = a.x
  b.speed = 26
  race.step(dt, launch)
  assert.ok(a.speed < 50 && b.speed > 26)
  assert.ok(a.impact && b.impact)
  assert.ok(a.s < track.length && b.s < 3)
})

test('six opponents race to the flag around a stopped player', () => {
  const race = new Race(track)
  const stationary = { ...launch, throttle: 0 }
  const pole = race.cars.at(-1)
  const rivals = race.cars.slice(1)
  for (let i = 0; i < 185 * 120; i++) race.step(dt, stationary)
  assert.ok(rivals.every(c => c.s >= track.length * 3))
  assert.ok(rivals.some(c => c.s > pole.s), 'overtakes should occur')
  assert.equal(race.cars[0].s, 0)
})

test('assisted player can complete a race using only keyboard inputs at 4 Hz', () => {
  const race = new Race(track)
  const p = race.cars[0]
  const input = { ...launch, assist: true }
  let maxSpeed = 0
  let brake = 0
  for (let i = 0; i < 190 * 120 && p.s < track.length * 3; i++) {
    if (!(i % 30)) {
      const bend = track.curvature(p.s + .22 * p.speed)
      const error = p.x + .3 * p.speed * p.heading
      input.steer = Math.abs(error) > 3.5 ? -Math.sign(error) : Math.abs(bend) > .004 ? Math.sign(bend) : 0
    }
    race.step(dt, input)
    maxSpeed = Math.max(maxSpeed, p.speed)
    brake = Math.max(brake, p.brake)
    assert.ok(Math.abs(p.x) <= race.wall && p.rpm >= 0 && p.rpm <= 1)
  }
  assert.ok(p.s >= track.length * 3)
  assert.ok(maxSpeed > 75 && brake > .5)
})

test('braking assist alone does not steer the player around the circuit', () => {
  const race = new Race(track, 0)
  const input = { ...launch, assist: true }
  let impact = 0
  for (let i = 0; i < 12 * 120; i++) {
    race.step(dt, input)
    impact = Math.max(impact, race.cars[0].impact)
    assert.ok(Math.abs(race.cars[0].x) <= race.wall)
  }
  assert.ok(impact > .5)
})

test('rain limits launch, braking and cornering without assists, and lowers the assisted speed target', () => {
  function measure(wet) {
    const launchRace = new Race(track, 0, wet)
    for (let i = 0; i < 4 * 120; i++) launchRace.step(dt, launch)
    const brakeRace = new Race(track, 0, wet)
    const p = brakeRace.cars[0]
    p.speed = 200 / 3.6
    const stop = { ...launch, throttle: 0, brake: 1 }
    for (let i = 0; i < 5 * 120 && p.speed; i++) brakeRace.step(dt, stop)
    assert.equal(p.speed, 0)
    const turnRace = new Race(track, 0, wet)
    const turn = { ...launch, steer: 1, throttle: 0, digital: false }
    turnRace.cars[0].speed = 150 / 3.6
    for (let i = 0; i < 36; i++) turnRace.step(dt, turn)
    const first = track.turns[0]
    return {
      speed: launchRace.cars[0].speed,
      distance: p.s,
      lateralG: turnRace.cars[0].latG,
      corner: brakeRace.speedLimit((first.start + first.end) / 2)
    }
  }
  const dry = measure(false), wet = measure(true)
  assert.ok(wet.speed < .9 * dry.speed && wet.speed > .75 * dry.speed)
  assert.ok(wet.distance > 1.25 * dry.distance && wet.distance < 1.5 * dry.distance)
  assert.ok(wet.lateralG < .8 * dry.lateralG && wet.lateralG > .65 * dry.lateralG)
  assert.ok(wet.corner < .85 * dry.corner && wet.corner > .7 * dry.corner)
})

test('wet race is finishable with assisted keyboard inputs and all six opponents', () => {
  const race = new Race(track, 6, true)
  const player = race.cars[0]
  const auto = new Benchmark()
  const finish = 85 + 3 * track.length
  for (let i = 0; i < 230 * 120 && race.cars.some(c => c.s < finish); i++) {
    race.step(dt, auto.control({ track, player }))
    for (const c of race.cars) {
      assert.ok(Math.abs(c.x) <= race.wall && c.speed >= 0 && c.speed <= 97)
    }
  }
  assert.ok(race.cars.every(c => c.s >= finish))
  assert.ok(race.time < 230)
})

const coast = { ...launch, throttle: 0, digital: false }
function sample(speed, wet, commands) {
  const race = new Race(track, 0, wet)
  const car = race.cars[0]
  car.x = 0
  car.speed = speed
  for (const [ticks, inputs] of commands) {
    for (let i = 0; i < ticks; i++) race.step(dt, { ...coast, ...inputs })
  }
  return car
}

test('speed squared increases downforce, and wheel load transfers without creating vertical force', () => {
  const slow = sample(25, false, [[1, {}]])
  const fast = sample(50, false, [[1, {}]])
  assert.ok(Math.abs(fast.downforce / slow.downforce - 4) < .0001)
  const turn = sample(40, false, [[30, { steer: .6 }]])
  const stop = sample(55, false, [[45, { brake: 1 }]])
  const start = sample(0, false, [[60, { throttle: 1 }]])
  for (const p of [slow, fast, turn, stop, start]) {
    const total = p.loads.reduce((a,b) => a + b)
    assert.ok(Math.abs(total - (800 * 9.81 + p.downforce)) < .001)
    assert.ok(p.loads.every(n => n > 0))
  }
  assert.ok(turn.loads[0] > turn.loads[1] && turn.loads[2] > turn.loads[3])
  assert.ok(turn.omegaFL > turn.omegaFR && turn.omegaRL > turn.omegaRR)
  assert.ok(stop.loads[0] > stop.loads[2])
  assert.ok(start.loads[0] / start.loads[2] < .65)
})

test('full steering produces front saturation while power can rotate the rear away from the line', () => {
  const coastTurn = sample(25, false, [[82, { steer: 1 }]])
  assert.ok(coastTurn.slipFront > coastTurn.slipRear)
  assert.ok(coastTurn.understeer > .7 && coastTurn.oversteer < .2)
  const powerTurn = tc => sample(33, true, [[42, { steer: .8 }], [29, { steer: .8, throttle: 1, tc }]])
  const loose = powerTurn(false), managed = powerTurn(true)
  assert.ok(loose.slipRear > loose.slipFront)
  assert.ok(loose.wheelspin > .8 && loose.oversteer > .6)
  assert.ok(loose.omegaRL > loose.omegaFL * 1.2)
  assert.ok(loose.yawRate > managed.yawRate * 1.5)
  assert.ok(managed.tcActive && managed.wheelspin < .05 && managed.oversteer < .2)
})

test('ABS and traction settings can override the combined driving assist independently', () => {
  const locked = sample(55, true, [[45, { brake: 1, assist: true, abs: false }]])
  const rolling = sample(55, true, [[45, { brake: 1, assist: false, abs: true }]])
  assert.ok(!locked.absActive && locked.lockup > .9 && locked.omegaFL < 3)
  assert.ok(rolling.absActive && rolling.lockup < .01 && rolling.omegaFL > 90)
  assert.ok(rolling.speed < locked.speed)
  const spinning = sample(0, true, [[60, { throttle: 1, assist: true, tc: false }]])
  const hooked = sample(0, true, [[60, { throttle: 1, assist: false, tc: true }]])
  assert.ok(!spinning.tcActive && spinning.wheelspin > .4)
  assert.ok(hooked.tcActive && hooked.wheelspin < .01 && hooked.speed > spinning.speed)
})

test('recovery resets residual tyre slip, spin rates and rotation after a slide', () => {
  const race = new Race(track, 0, true)
  const p = race.cars[0]
  p.speed = 33
  for (let i = 0; i < 71; i++) race.step(dt, { ...coast, steer: .8, throttle: i >= 42 ? 1 : 0 })
  assert.ok(p.wheelspin > .5 && p.beta > .1)
  race.recover()
  assert.equal(p.wheelspin + p.lockup + p.oversteer + p.understeer, 0)
  assert.equal(p.beta, 0)
  assert.equal(p.yawRate, 0)
  assert.equal(p.omegaFL, p.omegaRR)
})

test('placing one side over the wet track edge allows one front wheel to lock independently', () => {
  const race = new Race(track, 0, true)
  const p = race.cars[0]
  p.x = 6.56
  p.speed = 55
  for (let i = 0; i < 25; i++) race.step(dt, { ...coast, brake: .79, abs: false })
  assert.ok(p.omegaFL > 100 && p.omegaFR < 20)
  assert.ok(Math.abs(p.yawRate) > .01)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTrack } from '../src/track.js'
import { Race } from '../src/physics.js'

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

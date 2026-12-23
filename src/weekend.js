import {Session} from './session.js'
import {createWeather} from './weather.js'
import {updatePitAdvice} from './stewards.js'
import {circuits} from './circuits.js'

export const racePoints = Object.freeze([25, 18, 15, 12, 10, 8, 6])
const ids = racePoints.map((_, i) => i)

// Uncontested flying laps, in milliseconds, indexed by AI driver ID minus
// one. See tests/weekend.mjs for the 120 Hz qualifying simulation. Store
// these six sets so a menu or restart never has to drive six whole laps.
const references = {
  azur: {
    dry: [54672, 55930, 54714, 55756, 56748, 56433],
    wet: [66757, 67433, 66962, 67880, 68203, 68286]
  },
  summit: {
    dry: [77993, 77999, 76502, 78640, 79308, 77770],
    wet: [96953, 95576, 95012, 97463, 96870, 95495]
  },
  dune: {
    dry: [91250, 92296, 90407, 90029, 92704, 91523],
    wet: [112105, 112208, 111012, 109749, 112281, 111300]
  }
}

export function validGrid(order) {
  return Array.isArray(order) && order.length === ids.length && ids.every(id => order.includes(id))
}

export function qualifyingGrid(track, wet, lapSeconds = null) {
  const rivals = references[track.id ?? track][wet ? 'wet' : 'dry']
  const player = Number.isFinite(lapSeconds) && lapSeconds > 0 ? Math.round(lapSeconds * 1000) : null
  const ms = [player, ...rivals]
  // Equal official times go to the driver who set the time first. The
  // player is the final qualifier and runs alone on the circuit.
  const grid = [...ids.slice(1), 0].sort((a, b) => (ms[a] ?? Infinity) - (ms[b] ?? Infinity))
  return {grid, times: ms.map(t => t == null ? null : t / 1000)}
}

function placeGrid(cars, grid) {
  // Keep cars indexed by ID for replay, telemetry and contact resolution.
  // The painted grid slots start at s=0, advancing eight metres per place.
  grid.forEach((id, i) => {
    const car = cars[id]
    const slot = grid.length - 1 - i
    car.s = slot * 8
    car.x = car.gridLane = car.lane = slot % 2 ? -2.5 : 2.5
  })
}

function flyingStart(session) {
  // The initial stretch is untimed. Prepare all four wheels, gear and engine
  // together so traction control sees no standing launch at 160 km/h.
  session.countdown = 0
  const p = session.player
  // The out-lap is skipped. Use the soft or wet operating temperature
  // instead of dropping the car onto the straight with a cold set.
  p.temps.fill(session.race.wet ? 71 : 90)
  p.s = -90
  p.x = p.lane = 0
  p.speed = 160 / 3.6
  p.gear = 3
  p.rpm = p.speed / 55
  p.omegaFL = p.omegaFR = p.omegaRL = p.omegaRR = p.speed / .36
  session.notify('Flying lap   /   Accelerate to the line', 2.6)
}

export class WeekendSession extends Session {
  constructor(track, wet, stage, grid, totalLaps = 3, {dynamic=false,lateWindow=0}={}) {
    if (!['practice', 'qualifying', 'race'].includes(stage)) throw new Error('Unknown weekend session')
    super(track, stage !== 'race', wet, stage === 'race' && totalLaps === 9 ? 9 : 3, undefined, lateWindow)
    this.stage = stage
    const field = qualifyingGrid(track, wet)
    this.grid = stage === 'race' && validGrid(grid) ? grid.slice() : field.grid
    this.qualifyingTimes = field.times
    if (stage === 'race') placeGrid(this.race.cars, this.grid)
    if (dynamic && stage === 'race' && !wet) {
      const lapTime = Math.min(...references[track.id].dry) / 1000
      this.weather = createWeather(track.id,lapTime,this.totalLaps)
      this.race.surface.enableWeather(this.weather)
      this.race.enableWeather()
      updatePitAdvice(this)
    }
    if (stage === 'qualifying') {
      // Let the hybrid strategy spend its reserve before the flying lap
      // ends, including in the isolated AI reference runs.
      this.race.totalLaps = this.totalLaps = 1
      this.finish = 85 + track.length
      if (!wet) this.setCompound('Soft')
      flyingStart(this)
    }
  }

  get position() {
    if (this.stage === 'qualifying' && this.finishTime !== null) return this.grid.indexOf(0) + 1
    return super.position
  }

  get elapsed() {
    if (this.stage === 'qualifying' && this.finishTime !== null) return this.laps[0]
    return super.elapsed
  }

  tick(input, audio) {
    if (this.finishTime !== null) return
    const tick = this.weather?.tick
    super.tick(input, audio)
    if (this.weather && this.weather.tick !== tick) updatePitAdvice(this)
    if (this.stage !== 'qualifying' || !this.laps.length) return
    // Session interpolates the lap crossing and resets start to its exact
    // timestamp. Freeze on that tick, preserving the full measured lap.
    this.finishTime = this.start
    this.lap = 1
    const official = this.lapValid[0] ? this.laps[0] : null
    const {grid, times} = qualifyingGrid(this.track, this.race.wet, official)
    this.grid = grid
    this.qualifyingTimes = times
  }
}

export function standings(history = [], rounds = circuits.length) {
  return fieldStandings(history, rounds, racePoints)
}

export function fieldStandings(history, rounds, points) {
  const rows = points.map((_,id) => ({id, points: 0, wins: 0, places: []}))
  if (!Array.isArray(history)) return rows
  for (const order of history.slice(0, rounds)) {
    if (!Array.isArray(order) || order.length !== rows.length || !rows.every(({id}) => order.includes(id))) continue
    order.forEach((id, index) => {
      const row = rows[id]
      row.points += points[index]
      row.places.push(index + 1)
      if (!index) row.wins++
    })
  }
  // Countback compares best finishes, then next best, regardless of order.
  // Identical records are separated by the most recent head-to-head result.
  const results = rows.map(row => row.places.slice().sort((a,b) => a-b))
  return rows.sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points
    for (let i = 0; i < a.places.length; i++) {
      const gap = results[a.id][i] - results[b.id][i]
      if (gap) return gap
    }
    return a.places.length ? a.places.at(-1) - b.places.at(-1) : a.id - b.id
  })
}

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Benchmark} from '../src/benchmark.js'
import {circuits} from '../src/circuits.js'
import {createTrack} from '../src/track.js'
import {step} from '../src/session.js'
import {WeekendSession, qualifyingGrid, validGrid, racePoints, standings} from '../src/weekend.js'

const azur = createTrack()
const audio = {beep() {}}
const input = {assist:true, digital:true, throttle:1, brake:0, steer:0}

test('solo practice runs beyond the GP distance without classifying the player', () => {
  const s = new WeekendSession(azur, false, 'practice')
  assert.equal(s.race.cars.length, 1)
  const pilot = new Benchmark()
  while (s.race.time < 350 && s.laps.length < 4 && s.finishTime === null)
    s.tick(pilot.control(s), audio)
  assert.equal(s.laps.length, 4)
  assert.equal(s.finishTime, null)
  assert.equal(s.lap, 5)
})

test('qualifying starts rolling, waits for the timing line and stops after one flying lap', () => {
  const s = new WeekendSession(azur, true, 'qualifying')
  assert.equal(s.countdown, 0)
  assert.equal(s.totalLaps, 1)
  assert.equal(s.race.totalLaps, 1)
  assert.equal(s.finish, azur.length + 85)
  assert.equal(s.race.cars.length, 1)
  assert.equal(s.player.gear, 3)
  assert.equal(s.player.compound, 'Wet')
  assert.ok(s.player.temps.every(t => t === 71))
  assert.equal(s.player.speed, 160 / 3.6)
  assert.equal(s.player.omegaFL * .36, s.player.speed)
  const pilot = new Benchmark()
  while (s.start === null && s.race.time < 10) {
    assert.equal(s.elapsed, 0)
    s.tick(pilot.control(s), audio)
  }
  const first = s.start
  assert.ok(first > 1 && first < 5)
  while (s.finishTime === null && s.race.time < 130) s.tick(pilot.control(s), audio)
  assert.equal(s.laps.length, 1)
  assert.equal(s.lap, 1)
  assert.equal(s.finishTime - first, s.elapsed)
  assert.equal(s.elapsed, s.laps[0])
  assert.equal(s.qualifyingTimes[0], Math.round(s.elapsed * 1000) / 1000)
  assert.equal(s.position, s.grid.indexOf(0) + 1)
  assert.deepEqual(s.grid, qualifyingGrid(azur, true, s.elapsed).grid)
  const frozen = s.race.time
  s.tick(input, audio)
  assert.equal(s.race.time, frozen)
})

test('a lap invalidated by recovery is recorded but cannot qualify the player', () => {
  const s = new WeekendSession(azur, false, 'qualifying')
  assert.equal(s.player.compound, 'Soft')
  assert.ok(s.player.temps.every(t => t === 90))
  s.player.s = 84.99
  s.tick(input, audio)
  assert.ok(s.start != null)
  assert.equal(s.recover(), true)
  s.player.s = azur.length + 84.99
  s.tick(input, audio)
  assert.equal(s.lapValid[0], false)
  assert.equal(s.bestLap, Infinity)
  assert.ok(s.laps[0] > 0)
  assert.equal(s.qualifyingTimes[0], null)
  assert.equal(s.grid.at(-1), 0)
  assert.equal(s.position, 7)
})

test('race distance and compound choice are independent of the qualifying result', () => {
  const grid = qualifyingGrid(azur, false, 55).grid
  const sprint = new WeekendSession(azur, false, 'race', grid)
  const longer = new WeekendSession(azur, false, 'race', grid, 9)
  assert.equal(sprint.totalLaps, 3)
  assert.equal(longer.totalLaps, 9)
  assert.equal(longer.finish, 85 + 9 * azur.length)
  assert.deepEqual(sprint.grid, longer.grid)
  assert.ok(longer.setCompound('Hard'))
  assert.equal(longer.player.compound, 'Hard')
  const wet = new WeekendSession(azur, true, 'race', grid, 9)
  assert.equal(wet.setCompound('Hard'), false)
  assert.equal(wet.player.compound, 'Wet')
})

test('qualifying rivals are venue and weather specific and a tied qualifier starts behind', () => {
  const distinct = new Set()
  for (const circuit of circuits) {
    const dry = qualifyingGrid(circuit, false)
    const wet = qualifyingGrid(circuit, true)
    for (const [rain, field] of [[false, dry], [true, wet]]) {
      assert.ok(validGrid(field.grid))
      assert.equal(field.grid.at(-1), 0)
      assert.equal(field.times[0], null)
      const ai = field.grid.slice(0, -1).map(id => field.times[id])
      distinct.add(ai[0])
      assert.ok(ai.every((t, i) => Number.isFinite(t) && (!i || t > ai[i - 1])))
      assert.equal(qualifyingGrid(circuit, rain, ai[0] - .01).grid[0], 0)
      assert.equal(qualifyingGrid(circuit, rain, ai[0] - .0001).grid[1], 0)
      assert.equal(qualifyingGrid(circuit, rain, ai[3]).grid[4], 0)
      assert.deepEqual(qualifyingGrid(circuit.id, rain, Infinity), field)
    }
    for (let id = 1; id <= 6; id++) assert.ok(wet.times[id] > dry.times[id])
  }
  assert.equal(distinct.size, circuits.length * 2)
})

test('every starting place uses the actual grid box while display, identity and AI lane stay in sync', () => {
  for (let i = 0; i < 7; i++) {
    const grid = [3, 5, 2, 1, 6, 4]
    grid.splice(i, 0, 0)
    const s = new WeekendSession(azur, false, 'race', grid)
    grid.reverse()
    assert.equal(s.position, i + 1)
    assert.equal(s.player.id, 0)
    assert.equal(s.race.cars[0], s.player)
    assert.deepEqual(s.order.map(car => car.id), s.grid)
    s.order.forEach((car, j) => {
      assert.equal(car.s, (6 - j) * 8)
      assert.equal(car.x, j % 2 ? -2.5 : 2.5)
      assert.equal(car.x, car.gridLane)
      assert.equal(car.x, car.lane)
      assert.equal(s.race.cars[car.id], car)
    })
    s.countdown = 0
    s.tick(input, audio)
    assert.equal(s.start, null)
    assert.ok(s.race.cars.every(c => c.s < 85 && c.impact === 0))
  }
})

test('a three-round championship counts each driver exactly once per race', () => {
  const order = [1, 4, 2, 5, 0, 6, 3]
  const history = [order, order.slice().reverse(), [0, 6, 4, 3, 1, 5, 2]]
  const table = standings(history)
  assert.deepEqual(table.map(row => row.id).sort(), [0,1,2,3,4,5,6])
  const player = table.find(row => !row.id)
  assert.deepEqual(player, {id:0, points:50, wins:1, places:[5,3,1]})
  assert.equal(table.reduce((n, row) => n + row.points, 0), 3 * racePoints.reduce((a, b) => a + b))
  assert.deepEqual(standings([...history, order]), table)
  assert.deepEqual(standings(JSON.parse(JSON.stringify(history))), table)
  for (let i = 1; i < table.length; i++) assert.ok(table[i].points <= table[i-1].points)
})

test('equal points use race wins, then countback, then most recent classification', () => {
  const a = [0,1,2,3,4,5,6]
  // 25+8 for driver 0 and 18+15 for driver 1.
  const b = [4,5,1,2,3,0,6]
  const winners = standings([a,b])
  assert.ok(winners.findIndex(r=>r.id===0) < winners.findIndex(r=>r.id===1))
  // 12+6 for driver 3 vs 10+8 for driver 4.
  const c = [5,2,1,0,6,4,3]
  const countback = standings([a,c])
  assert.ok(countback.findIndex(r=>r.id===3) < countback.findIndex(r=>r.id===4))
  assert.equal(standings([a,[1,0,2,3,4,5,6]])[0].id, 1)
})

test('partial, corrupt or duplicated results cannot displace a driver or create points', () => {
  for (const bad of [null, '0123456', [], [0,1,2,3,4,5], [0,1,2,3,4,5,5], [7,1,2,3,4,5,6]]) {
    assert.equal(validGrid(bad), false)
    assert.deepEqual(standings([bad]), standings([]))
    const s = new WeekendSession(azur, true, 'race', bad)
    assert.equal(s.position, 7)
    assert.ok(validGrid(s.grid))
  }
})

// To remeasure after physics or circuit changes, run:
// RETIME=1 node --test --test-isolation=none tests/weekend.mjs
// Drive each AI in isolation, with the same compound and flying start as
// the player. Running the other six cars here would introduce traffic,
// overtaking and a shared dry line that do not exist in single-lap qualifying.
if (process.env.RETIME) test('measure clean-air qualifying references', async () => {
  const {prepareRacecraft} = await import('../src/racecraft.js')
  for (const {id} of circuits) {
    const track = createTrack(undefined, id)
    for (const wet of [false, true]) {
      const laps = [], edges = [], impacts = []
      for (let driver = 0; driver <= 6; driver++) {
        const s = new WeekendSession(track, wet, 'qualifying')
        const {race, player:p} = s
        p.id = driver
        prepareRacecraft(p)
        p.gridLane = p.lane
        p.reaction = 0
        // Late braking pays on the coast, confidence in the switchbacks
        // helps on the summit and the speed specialist favours Sirocco.
        // In the wet, conservative lines carry less risk. Offsets are
        // percentage points of the same braking profile used in a race.
        const affinity = {
          azur:   [0, 1.3, .3, -.5, -.4, .5, -.6],
          summit: [0, -.9, 1.2, .1, -1, 1, 1.9],
          dune:   [0, -.3, 0, -.5, 2.9, 1.3, 1.6]
        }
        const rain = [0, -.8, .9, -1.1, -.3, 1.5, .6]
        p.pace += (affinity[id][driver] + (wet ? rain[driver] : 0)) / 100
        const pilot = new Benchmark()
        const line = 85, finish = s.finish
        let start, before, impact = 0, width = 0
        const cross = mark => race.time - step * (p.s - mark) / (p.s - before)
        while (p.s < finish && race.time < 200) {
          before = p.s
          race.step(step, pilot.control(s))
          race.surface.step(race.cars, step)
          impact = Math.max(impact, p.impact)
          width = Math.max(width, Math.abs(p.x))
          if (start == null && p.s >= line) start = cross(line)
        }
        assert.ok(p.s >= finish)
        assert.equal(impact, 0, `${id} driver ${driver} clipped the wall`)
        laps.push(Math.round(1000 * (cross(finish) - start)))
        edges.push(width.toFixed(2))
        impacts.push(impact.toFixed(2))
      }
      console.log(id, wet ? 'wet' : 'dry', 'assisted', laps.shift(), 'rivals', JSON.stringify(laps),
        'lateral', edges.join('/'), 'wall', impacts.join('/'))
    }
  }
})

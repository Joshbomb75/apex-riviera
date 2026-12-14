import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTrack} from '../src/track.js'
import {WeekendSession, qualifyingGrid, racePoints, standings} from '../src/weekend.js'
import {createSeason, calendar, eventFor, restoreSeason, practice, qualify, classify, seasonStandings} from '../src/championship.js'

const copy = value => JSON.parse(JSON.stringify(value))
const tracks = new Map()
function raceFor(season, {venue, wet} = eventFor(season)) {
  if (!tracks.has(venue)) tracks.set(venue, createTrack(null, venue))
  return new WeekendSession(tracks.get(venue), wet, 'race', season.qualifying?.grid, season.distance)
}

// Skip the long straights but take the actual timing-line ticks. A rival
// reaches the flag just behind the player inside a three-second penalty.
function finish(session, penalty = 0, invalid = false) {
  const p = session.player
  session.countdown = 0
  session.start = 2
  p.penalty = penalty
  for (let lap = 1; lap <= session.totalLaps; lap++) {
    session.race.time = lap * 120
    p.s = lap * session.track.length + 85 - .1
    p.x = 0
    p.speed = 40
    p.invalidLap = invalid
    if (lap === session.totalLaps) {
      const rival = session.race.cars[1]
      rival.s = session.finish - 22
      rival.speed = 40
    }
    session.tick({assist:true, throttle:1, brake:0, steer:0, digital:true})
  }
  assert.ok(session.finishTime > 0)
  return session
}

test('mixed season visits every venue in both conditions and returns to Port Azur', () => {
  const season = createSeason()
  assert.deepEqual(season, {version:1, rounds:6, distance:3, weather:'mixed', results:[], practice:null, qualifying:null})
  const schedule = calendar(season)
  assert.deepEqual(schedule.map(e => e.venue), ['azur','summit','dune','summit','dune','azur'])
  assert.deepEqual(eventFor(season), {venue:'azur', wet:false})
  assert.equal(new Set(schedule.map(e => e.venue + e.wet)).size, 6)
  assert.deepEqual(calendar(createSeason(3)), schedule.slice(0, 3))
  for (const weather of ['wet', 'dry']) {
    const nine = createSeason(6, 9, weather)
    assert.ok(calendar(nine).every(e => e.wet === (weather === 'wet')))
    assert.deepEqual(restoreSeason(copy(nine)), nine)
  }
  schedule[0].wet = true
  assert.equal(eventFor(season).wet, false)
  assert.equal(eventFor(null), null)
})

test('practice keeps the best clean lap and a saved failed qualification is distinct from skipping', () => {
  const season = createSeason()
  for (const time of [null, 0, -1, NaN, Infinity, '58']) assert.ok(!practice(season, time))
  assert.ok(practice(season, 58.5712))
  assert.ok(!practice(season, 58.58))
  assert.ok(practice(season, 57.1115))
  assert.equal(season.practice, 57.1115)
  assert.ok(qualify(season, null))
  assert.equal(season.qualifying.grid.at(-1), 0)
  assert.deepEqual(restoreSeason(copy(season)), season)
  for (const time of [undefined, -1, 0, Infinity, NaN, '52']) assert.ok(!qualify(season, time))
  assert.equal(season.qualifying.time, null)
  assert.ok(qualify(season, 54.3))
  const saved = restoreSeason(copy(season))
  assert.deepEqual(saved, season)
  assert.equal(saved.qualifying.grid[0], 0)
  assert.deepEqual(raceFor(saved).grid, saved.qualifying.grid)
  saved.qualifying.grid.reverse()
  assert.equal(season.qualifying.grid[0], 0)
})

test('only a completed matching race can score, exactly once', () => {
  const season = createSeason()
  const absent = finish(raceFor(season))
  qualify(season, 52)
  const snapshot = copy(season)
  const race = raceFor(season)
  for (const s of [
    null, race, absent, {...absent}, new WeekendSession(race.track, false, 'practice'),
    new WeekendSession(race.track, false, 'qualifying'),
    finish(raceFor(season, {venue:'summit',wet:false})),
    finish(raceFor(season, {venue:'azur',wet:true})),
    finish(raceFor({...season,distance:9}))
  ]) assert.equal(classify(season, 0, s), false)
  finish(race)
  assert.ok(!classify(season, 1, race))
  assert.ok(!classify(season, '0', race))
  race.round = 3
  assert.ok(!classify(season, 0, race))
  race.round = null
  assert.ok(!classify(season, 0, race))
  assert.deepEqual(season, snapshot)
  race.round = 0
  assert.ok(classify(season, 0, race))
  assert.ok(!classify(season, 0, race))
  assert.ok(!classify(season, 1, race))
  assert.equal(season.results.length, 1)
  assert.deepEqual(eventFor(season), {venue:'summit',wet:true})
  assert.equal(season.qualifying, null)
  assert.equal(season.practice, null)
})

test('snapshot copies the official order and adjusted times by ID, preserving missing finishes', () => {
  const season = createSeason(3, 9)
  practice(season, 58.3)
  qualify(season, 52)
  const s = finish(raceFor(season), 3)
  s.player.stops = 2
  assert.ok(classify(season, 0, s))
  const r = season.results[0]
  assert.deepEqual(r, {venue:'azur', wet:false, order:s.order.map(c=>c.id), grid:s.grid,
    times:s.race.cars.map(c=>s.results.get(c) ?? null), qualifying:52, practice:58.3,
    bestLap:s.bestLap, penalty:3, stops:2})
  assert.deepEqual(r.order.slice(0, 2), [1, 0])
  assert.ok(r.times[1] < r.times[0])
  assert.equal(r.times[0], s.finishTime)
  assert.ok(r.times.slice(2).every(t=>t === null))
  const saved = copy(season)
  s.grid.reverse()
  s.results.clear()
  assert.deepEqual(season, saved)
  const restored = restoreSeason(saved)
  assert.deepEqual(restored, season)
  for (const key of ['grid', 'times', 'order']) saved.results[0][key].reverse()
  assert.deepEqual(restored, season)
})

test('all six rounds survive reload, skipped qualifying and invalid laps', () => {
  let season = createSeason()
  for (let round = 0; round < season.rounds; round++) {
    const s = finish(raceFor(season), 0, true)
    assert.ok(classify(season, round, s))
    const r = season.results.at(-1)
    assert.equal(r.bestLap, null)
    assert.equal(r.grid.at(-1), 0)
    assert.equal(r.qualifying, null)
    assert.equal(r.practice, null)
    const saved = restoreSeason(copy(season))
    assert.deepEqual(saved, season)
    season = saved
  }
  assert.equal(eventFor(season), null)
  assert.ok(!practice(season, 57))
  assert.ok(!qualify(season, 53))
  assert.ok(!classify(season, 6, finish(raceFor(createSeason()))))
  assert.equal(seasonStandings(season)[0].points, 150)
})

test('countback spans both legs while the existing three-round cup remains capped', () => {
  const season = createSeason()
  const a = [0,1,2,3,4,5,6], b = [1,0,2,3,4,5,6]
  season.results = calendar(season).map((event, i) => {
    const qualifying = i % 2 ? null : 52
    const grid = qualifyingGrid(event.venue, event.wet, qualifying).grid
    return {...event, grid, qualifying, order:i%2 ? b : a,
      times:[345, i%2 ? 342 : null, null, null, null, null, null],
      bestLap:null, practice:null, stops:0, penalty:0}
  })
  const rows = seasonStandings(season)
  assert.equal(rows[0].id, 1)
  assert.deepEqual(rows[1], {id:0, points:129, wins:3, places:[1,2,1,2,1,2], poles:3, podiums:6})
  assert.equal(rows.reduce((n,r)=>n+r.poles, 0), 6)
  assert.equal(rows.reduce((n,r)=>n+r.podiums, 0), 18)
  assert.equal(rows.reduce((n,r)=>n+r.points, 0), racePoints.reduce((n,p)=>n+p, 0)*6)
  assert.deepEqual(standings([a,b,a,b,a,b]), standings([a,b,a]))
})

test('bad saves cannot skip a round, forge a grid, duplicate points or inject state', () => {
  const season = createSeason()
  classify(season, 0, finish(raceFor(season)))
  qualify(season, 89)
  const extended = copy(season)
  extended.unknown = true
  extended.results[0].extra = 'discard'
  extended.qualifying.another = 1
  assert.deepEqual(restoreSeason(extended), season)
  for (const bad of [null, [], {}, {...season,version:2}, {...season,rounds:4},
    {...season,distance:'3'}, {...season,weather:'fog'}, {...season,results:{}},
    {...season,results:Array(7).fill(season.results[0])}, {...season,practice:-1},
    {...season,qualifying:{time:89,grid:[0,1,2,3,4,5,6]}}]) assert.equal(restoreSeason(bad), null)
  for (const patch of [{order:[0,1,2,3,4,5,5]}, {order:[1,0,2,3,4,5,6]},
    {grid:[0,1,2,3,4,5,6]}, {times:[]}, {times:[120,null,null,null,null,null,-1]},
    {times:[null,null,null,null,null,null,null]}, {wet:true}, {venue:'summit'},
    {penalty:-1}, {stops:3}, {stops:1.5}, {bestLap:NaN}, {qualifying:-1}]) {
    const bad = copy(season)
    Object.assign(bad.results[0], patch)
    assert.equal(restoreSeason(bad), null)
    assert.ok(seasonStandings(bad).every(row=>row.points === 0))
  }
})

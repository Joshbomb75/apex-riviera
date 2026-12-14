import {WeekendSession, qualifyingGrid, validGrid, standings, racePoints} from './weekend.js'

// The mixed calendar visits each venue in both conditions, with
// the return leg ending under lights in Port Azur.
const events = [
  ['azur', false], ['summit', true], ['dune', false],
  ['summit', false], ['dune', true], ['azur', true]
]

export function createSeason(rounds = 6, distance = 3, weather = 'mixed') {
  if (![3, 6].includes(rounds) || ![3, 9].includes(distance) ||
      !['mixed', 'dry', 'wet'].includes(weather)) return null
  return {version: 1, rounds, distance, weather, results: [], qualifying: null, practice: null}
}

export function calendar(season) {
  if (!season) return []
  return events.slice(0, season.rounds).map(([venue, rain]) => ({
    venue, wet: season.weather === 'mixed' ? rain : season.weather === 'wet'
  }))
}

export function eventFor(season) {
  return calendar(season)[season?.results?.length] ?? null
}

const seconds = t => Number.isFinite(t) && t > 0 && Number.isSafeInteger(Math.round(t * 1000))
const optionalTime = t => t === null || seconds(t)
const sameGrid = (grid, expected) => validGrid(grid) && expected.every((id, i) => grid[i] === id)
const gridFor = (event, time) => qualifyingGrid(event.venue, event.wet, time).grid

export function practice(season, time) {
  if (!eventFor(season) || !seconds(time) || (season.practice !== null && time >= season.practice)) return false
  season.practice = time
  return true
}

// A null lap records an invalid attempt. A null qualifying object means
// the player has yet to qualify. Both start the race from the back.
export function qualify(season, time) {
  const event = eventFor(season)
  if (!event || !optionalTime(time)) return false
  season.qualifying = {time, grid: gridFor(event, time)}
  return true
}

// Finishing times already include penalties. Cars still on track are
// ordered by progress at the flag and retain a null time in the snapshot.
function cleanResult(result, event, distance) {
  if (!result || result.venue !== event.venue || result.wet !== event.wet) return null
  const {order, grid, times, qualifying, practice, bestLap, penalty, stops} = result
  if (!validGrid(order) || !optionalTime(qualifying) || !sameGrid(grid, gridFor(event, qualifying)) ||
      !optionalTime(practice) || !optionalTime(bestLap) ||
      !Number.isSafeInteger(penalty) || penalty < 0 ||
      !Number.isInteger(stops) || stops < 0 || stops >= distance ||
      !Array.isArray(times) || times.length !== racePoints.length ||
      !seconds(times[0]) || times[0] <= penalty ||
      (bestLap !== null && bestLap > times[0] - penalty)) return null
  let previous = 0
  for (const id of order) {
    const time = times[id]
    if (!optionalTime(time) || (time !== null && time < previous)) return null
    previous = time ?? Infinity
  }
  return {...event, order: order.slice(), grid: grid.slice(), times: times.slice(),
    qualifying, practice, bestLap, penalty, stops}
}

// Build a fresh, whitelisted record from saved JSON. A bad round cannot
// silently shift the calendar or change a driver's points.
export function restoreSeason(value) {
  if (value?.version !== 1 || !Array.isArray(value.results)) return null
  const {rounds, distance, weather, qualifying, practice} = value
  if (rounds === undefined || distance === undefined || weather === undefined) return null
  const season = createSeason(rounds, distance, weather)
  if (!season || value.results.length > rounds || !optionalTime(practice)) return null
  const schedule = calendar(season)
  for (const saved of value.results) {
    const result = cleanResult(saved, schedule[season.results.length], distance)
    if (!result) return null
    season.results.push(result)
  }
  if (season.results.length === rounds && (practice !== null || qualifying !== null)) return null
  season.practice = practice
  if (qualifying !== null) {
    if (!qualifying || !optionalTime(qualifying.time)) return null
    const grid = gridFor(schedule[season.results.length], qualifying.time)
    if (!sameGrid(qualifying.grid, grid)) return null
    season.qualifying = {time: qualifying.time, grid}
  }
  return season
}

// roundIndex is captured on race launch. A repeat visit to results or
// replay must never award points in the next round.
export function classify(season, roundIndex, session) {
  const clean = restoreSeason(season)
  const event = eventFor(clean)
  if (!event || roundIndex !== clean.results.length || !(session instanceof WeekendSession) ||
      (session.round !== undefined && session.round !== roundIndex) ||
      session.stage !== 'race' || session.solo || session.track.id !== event.venue ||
      session.race.track !== session.track || session.race.wet !== event.wet ||
      session.totalLaps !== clean.distance || session.lap !== clean.distance ||
      session.race.totalLaps !== clean.distance || session.laps.length !== clean.distance ||
      !seconds(session.finishTime) || session.results.get(session.player) !== session.finishTime ||
      !Number.isFinite(session.player.s) || session.player.s < session.finish ||
      session.player !== session.race.cars[0] || session.race.cars.some((c, id) => c.id !== id)) return false
  const result = cleanResult({
    ...event,
    order: session.order.map(c => c.id),
    grid: session.grid,
    times: session.race.cars.map(c => session.results.get(c) ?? null),
    qualifying: clean.qualifying?.time ?? null,
    practice: clean.practice,
    bestLap: session.bestLap === Infinity ? null : session.bestLap,
    penalty: session.player.penalty,
    stops: session.player.stops
  }, event, clean.distance)
  if (!result) return false
  season.results.push(result)
  season.qualifying = null
  season.practice = null
  return true
}

export function seasonStandings(season) {
  const results = restoreSeason(season)?.results ?? []
  const table = standings(results.map(r => r.order), results.length)
  for (const row of table) {
    row.poles = results.filter(r => r.grid[0] === row.id).length
    row.podiums = row.places.filter(place => place <= 3).length
  }
  return table
}

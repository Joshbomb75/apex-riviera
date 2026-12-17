// Road saves are independent of the flight mode and key bindings. Read
// historical slots without writing to them, so older installs still work.
import {racingLines} from './practiceLine.js'
import {roadFields} from './field.js'
import {restoreSeason} from './championship.js'
import {chassis, liveries} from './constructor.js'
import {venues} from './paddock.js'
import {activeProfile, profiles} from './profile.js'
import {tuning} from './setup.js'
import {compounds} from './stewards.js'
import {qualifyingGrid, validGrid} from './weekend.js'
import {sanitizeWheel} from './wheelInput.js'
import {trackChoices,shuffle,favourites} from './music.js'
import {object,readSlot,writeProgress} from './storage.js'
import {speedUnits,guidanceValues,approachValues,motionValues,preserveDriver,roadSlots} from './driverProfile.js'

const roadLimit = 64 * 1024
const indices = items => items.map((_, i) => i)
const amounts = [0, .5, 1]
const choices = {
  speedUnits, racingLine:racingLines, guidance:guidanceValues, approach:approachValues, menuMotion:motionValues, profileEdited:['none','view','guidance'],
  roadCars:roadFields, lastRoad:venues, venue:venues, chassis:indices(chassis), livery:indices(liveries), distance:[3, 9], startingTyre:compounds,
  wheelSource:['Off', 'Gamepad API', 'DirectInput'], wheelDead:[0, .01, .02, .05],
  preset:indices(profiles), quality:[0, 1, 2, 3], scale:[.7, .8, .9, 1], goal:[45, 60, 90, 120],
  shadows:[-1, 0, 1, 2, 4], reflections:[-1, 0, 1, 2, 3, 4], mirrors:[-1, 1, 2, 3, 4],
  blur:[0, .65, 1.25], view:[0, 1, 2, 3], fov:[55, 59, 63, 67, 71, 75], halo:[0, 1, 2],
  seat:[-3, -2, -1, 0, 1, 2, 3], reach:[-4, -2, 0, 2, 4, 6], motion:amounts, apex:amounts,
  deadzone:[.04, .08, .12, .16, .2], rumble:amounts, song:[0,...trackChoices,shuffle,favourites],
  music:Array.from({length:11}, (_, i) => i*10), volume:Array.from({length:11}, (_, i) => i*10),
  ...Object.fromEntries(tuning.map(([, key, values]) => [key, values]))
}

function preferences(saved, defaults) {
  if (!object(saved)) return
  const accepted = {}
  // Never assign arbitrary keys from storage onto the live settings object.
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!Object.hasOwn(saved, key)) continue
    const value = saved[key]
    if (key === 'wheelProfile') accepted[key] = sanitizeWheel(value)
    else if (key === 'favourites') {
      if (Number.isInteger(value) && value >= 0 && value < 2**trackChoices.length) accepted[key] = value
    } else if (typeof fallback === 'boolean' ? typeof value === 'boolean' : choices[key]?.includes(value)) {
      accepted[key] = value
    }
  }
  if (!Object.keys(accepted).length) return
  const settings = {...defaults, ...accepted}
  // Before numbered presets, the quality tier and 5060 flag selected the
  // profile. Honour those fields when present and repair incomplete pairs.
  if (accepted.preset !== undefined) {
    settings.quality = accepted.quality ?? profiles[accepted.preset].quality
    settings.profile5060 = accepted.profile5060 ?? (accepted.preset === 2)
  }
  if (Object.hasOwn(defaults, 'preset')) {
    const profile = activeProfile(settings)
    settings.preset = profiles.indexOf(profile)
    settings.profile5060 = profile === profiles[2]
    // Older slots can have just a preset ID, with no explicit benchmark goal.
    if (accepted.goal === undefined && profile.target) settings.goal = profile.target
  }
  if (settings.golden && (settings.wet || settings.dynamic)) settings.golden = false
  return settings
}

function lap(seconds) {
  if (!Number.isFinite(seconds)) return false
  const ms = Math.round(seconds * 1000)
  return Number.isSafeInteger(ms) && ms > 0
}

function bySurface(source, qualifying) {
  if (!object(source)) return
  const result = {}
  for (const venue of venues) for (const surface of ['wet', 'dry', 'golden']) {
    const wet = surface === 'wet'
    const key = venue + '-' + surface
    const entry = source[key]
    if (!qualifying) {
      if (lap(entry)) result[key] = entry
      continue
    }
    if (!object(entry) || !validGrid(entry.grid)) continue
    const {time} = entry
    // Null represents a completed invalid attempt, starting from last.
    if (time !== null && !lap(time)) continue
    const {grid} = qualifyingGrid(venue, wet, time)
    if (grid.every((id, i) => entry.grid[i] === id)) result[key] = {grid, time}
  }
  return result
}

function read(storage, key) {
  try {
    return readSlot(storage, key, roadLimit)
  } catch {
    // Storage can be blocked, or a single older entry can contain bad JSON.
  }
}

export function saveRoad(storage, prefs, value) {
  if (typeof value.settings?.profileResolved === 'boolean') preserveDriver(storage,prefs)
  writeProgress(storage, prefs, value, roadLimit, old =>
    (old.season == null || restoreSeason(old.season)) &&
    (old.cup == null || (Array.isArray(old.cup) && old.cup.length <= venues.length && old.cup.every(validGrid))))
}

export function loadSave(storage, prefs, defaults) {
  let settings, records, qualifications, cup, season
  for (const key of roadSlots(prefs)) {
    const data = read(storage, key)
    if (!data) continue
    settings ??= preferences(data.settings, defaults)
    // The first three releases used separate, single-track lap tables.
    if (/^riviera-0[345]$/.test(key)) continue
    records ??= bySurface(data.records, false)
    qualifications ??= bySurface(data.qualifications, true)
    if (!cup && Array.isArray(data.cup) && data.cup.length <= venues.length) {
      cup = []
      // Keep completed rounds in order. Skipping a bad grid would credit
      // a later result to the wrong circuit.
      for (const order of data.cup) {
        if (!validGrid(order)) break
        cup.push(order.slice())
      }
    }
    if (season === undefined && data.season !== undefined) season = restoreSeason(data.season)
    if (settings && records && qualifications && cup && season !== undefined) break
  }
  return {settings:settings ?? {...defaults}, records:records ?? {},
    qualifications:qualifications ?? {}, cup:cup ?? [], season:season ?? null}
}

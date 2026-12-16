import {followsRoad} from './flight/guidance.js'
import {approaches} from './flight/approach.js'
import {object,readSlot} from './storage.js'

export const driverDefaults = Object.freeze({
  guidance:'follow', approach:'manual', menuMotion:'system', replayChase:false,
  speedUnits:'km/h', pilotArrows:false,
  profileResolved:false, profileEdited:'none'
})
export const speedUnits = ['km/h','mph']
export const guidanceValues = ['follow','direct','assisted']
export const approachValues = approaches
export const motionValues = ['system','full','reduced']

// This is a one-way projection. A temporary Tour, replay or performance
// test config must never be copied back onto the driver.
export function syncDriver(config, settings) {
  config.view = settings.view
  config.followRoad = settings.guidance === 'follow'
  config.assist = config.followRoad ? settings.assist : settings.guidance === 'assisted'
  config.approach = settings.guidance === 'direct' ? settings.approach : 'manual'
  return config
}

const events = [
  ['Flight','riviera-flight-11'],
  ['Earthrise','riviera-earthrise-16'],
  ['Borealis','riviera-borealis-19']
]
const backup = 'riviera-before-4.11'
const eventLimit = 16 * 1024
const roadLimit = 64 * 1024
const backupLimit = 256 * 1024

export function roadSlots(prefs) {
  return new Set([prefs,'riviera-09','riviera-08','riviera-07','riviera-06',
    'riviera-05','riviera-04','riviera-03'])
}

function read(storage, key, limit) {
  try { return readSlot(storage, key, limit) } catch { return null }
}

// Only call immediately before saving progress. Take the same snapshot
// whether a road option or an event change is the first write. Keep the
// original strings, including records and any fields this build ignores.
export function preserveDriver(storage, prefs='riviera-08') {
  const previous = readSlot(storage,backup,backupLimit)
  if (previous) {
    if (![prefs,...events.map(([,key])=>key)].some(key=>typeof previous[key]==='string')) {
      throw Error('Unrecognized driver backup')
    }
    return
  }
  const original = {}
  for (const key of [prefs,...events.map(([,slot])=>slot)]) {
    const raw = storage.getItem(key)
    if (raw == null) continue
    const data = read({getItem:()=>raw},key,key===prefs ? roadLimit : eventLimit)
    // writeProgress refuses malformed or oversized slots. Do not let an
    // unreadable sibling slot prevent a save to a healthy one.
    if (!data) continue
    if (key === prefs && typeof data.settings?.profileResolved === 'boolean') return
    if (data.sharedProfile !== true) original[key] = raw
  }
  if (!Object.keys(original).length) return
  const text = JSON.stringify(original)
  if (text.length > backupLimit) throw Error('Driver backup exceeds limit')
  storage.setItem(backup,text)
}

function oldPilot(config, roadAssist) {
  const follow = followsRoad(config)
  if (follow === true) return {guidance:'follow',approach:'manual'}
  // Before 4.8.1 just changing the weather could write assist:true.
  // Offer it as a choice if it would turn help on despite road aids off.
  if (follow === undefined && roadAssist) return {guidance:'follow',approach:'manual'}
  if (config.assist === true) return {guidance:'assisted',approach:'manual'}
  const approach = approachValues.includes(config.approach) ? config.approach : 'manual'
  return {guidance:'direct',approach}
}

// Restore compatible old preferences in memory. Conflicting choices stay
// unresolved until the driver explicitly selects a row or edits that option.
// Backing out, browsing and running a benchmark do not consume the choice.
export function driverProfile(storage, prefs, settings) {
  const sources = []
  let askView = false, askPilot = false
  if (!settings.profileResolved) {
    // Weather and other unrelated edits may already have changed the live
    // slots while the decision was pending. Consult the untouched originals.
    const original = read(storage,backup,backupLimit)
    const prior = original ? {getItem:key=>original[key]} : storage
    for (const [source,key] of events) {
      const data = read(prior,key,eventLimit)
      if (data?.sharedProfile === true || !object(data?.config)) continue
      const config = data.config
      const view = [0,1,2].includes(config.view) ? config.view : undefined
      const hasPilot = typeof config.followRoad === 'boolean' || typeof config.assist === 'boolean' ||
        config.approach === 'cues' || config.approach === 'assist'
      if (hasPilot || view !== undefined) {
        sources.push({source,view,pilot:hasPilot ? oldPilot(config,settings.assist) : null})
      }
    }
    if (settings.profileEdited !== 'view') {
      const views = new Set(sources.map(s=>s.view).filter(v=>v!==undefined))
      // Releases before the current road slot may have supplied the camera.
      // Their slots are read-only, so they need no separate snapshot.
      const hasRoadView = () => [...roadSlots(prefs)].some(key=>
        [0,1,2,3].includes(read(key===prefs?prior:storage,key,roadLimit)?.settings?.view))
      if (views.size === 1 && !hasRoadView()) {
        settings.view = [...views][0]
      }
      askView = [...views].some(v=>v!==settings.view)
    }
    if (settings.profileEdited !== 'guidance') {
      const pilots = sources.map(s=>s.pilot).filter(Boolean)
      const first = pilots[0]
      if (first) {
        askPilot = pilots.some(p=>p.guidance!==first.guidance || p.approach!==first.approach) ||
          (!settings.assist && (first.guidance==='assisted' || first.approach==='assist'))
        if (!askPilot) Object.assign(settings,first)
        else {
          // Do not silently enable assistance while waiting for an answer.
          settings.guidance = settings.assist ? 'direct' : 'follow'
          settings.approach = 'manual'
        }
      }
    }
    settings.profileResolved = !askView && !askPilot
    if (settings.profileResolved) settings.profileEdited = 'none'
  }

  function options() {
    if (settings.profileResolved) return []
    const rows = []
    for (const {source,view,pilot} of [{source:'Road'},...sources]) {
      const camera = askView ? view ?? settings.view : settings.view
      const {guidance,approach} = askPilot ? pilot ?? driverDefaults : settings
      const row = rows.find(r=>r.view===camera && r.guidance===guidance && r.approach===approach)
      if (row) row.sources.push(source)
      else rows.push({sources:[source],view:camera,guidance,approach})
    }
    return rows
  }

  function choose(choice) {
    if (settings.profileResolved) return false
    if (choice === 'view') askView = false
    else if (choice === 'guidance') askPilot = false
    else {
      if (choice !== undefined) {
        const row = Number.isInteger(choice) && options()[choice]
        if (!row) return false
        const {view,guidance,approach} = row
        Object.assign(settings,{view,guidance,approach})
      }
      askPilot = askView = false
    }
    settings.profileResolved = !askView && !askPilot
    settings.profileEdited = settings.profileResolved ? 'none' : choice
    return true
  }
  return {get choices(){return options()}, choose}
}

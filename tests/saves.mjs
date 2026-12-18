import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadSave,saveRoad} from '../src/saves.js'
import {readSlot,writeProgress} from '../src/storage.js'
import {raceMemory} from '../src/raceMenu.js'
import {restoreEvent} from '../src/flight/event.js'
import {DiveGhost} from '../src/tour/trace.js'
import {launch,split,merge,reference} from '../src/dive/course.js'
import {baseline} from '../src/setup.js'
import {wheelDefaults} from '../src/drivingWheel.js'
import {activeProfile, applyProfile, cyclePreset, graphicsBudget, presetName, profiles} from '../src/profile.js'
import {createSeason, practice, qualify} from '../src/championship.js'
import {qualifyingGrid} from '../src/weekend.js'
import {venues} from '../src/paddock.js'

const prefs = 'riviera-10'
const defaults = Object.freeze({
  ...wheelDefaults, ...baseline, venue:'azur', chassis:0, livery:0, distance:3, startingTyre:'Medium',
  manual:false, radio:true, helmet:false, dirt:true, hud:true, preset:2, shadows:-1, mirrors:-1,
  reflections:-1, taa:true, goal:60, quality:2, profile5060:true, scale:1, seat:0, reach:0, apex:1,
  abs:true, tc:true, rumble:.5, telemetry:false, deadzone:.08, view:0, motion:1, fov:63,
  assist:true, halo:0, volume:70, music:60, song:0, favourites:0, replayMusic:false, nintendo:false, fps:false, wet:true, blur:.65, films:true
})
const empty = {settings:defaults, records:{}, qualifications:{}, cup:[], season:null}
const storage = values => ({getItem:key => JSON.stringify(values[key]) ?? null})
const load = data => loadSave(storage({[prefs]:data}), prefs, defaults)
const order = [1, 6, 3, 5, 2, 0, 4]
const qualifying = (venue, wet, time) => ({time, grid:qualifyingGrid(venue, wet, time).grid})

test('slot limits precede parsing and failures preserve the original progress', t => {
  const store = {getItem:()=>raw, setItem:(key,value)=>{raw=value}}
  let raw = '{"n":1}'
  assert.deepEqual(readSlot(store,prefs,raw.length), {n:1})
  const parse = t.mock.method(JSON,'parse')
  assert.throws(()=>readSlot(store,prefs,6), /size/)
  assert.throws(()=>writeProgress(store,prefs,{},6), /size/)
  assert.equal(parse.mock.callCount(), 0)
  assert.equal(raw, '{"n":1}')
  for (raw of ['[1]', '{', '"unknown"', 'null', '{"season":{"version":2}}', '{"cup":[[0,1]]}']) {
    const before=raw
    assert.throws(()=>saveRoad(store,prefs,empty))
    assert.equal(raw,before)
  }
  raw=null
  saveRoad(store,prefs,empty)
  assert.deepEqual(loadSave(store,prefs,defaults), empty)
})

test('oversized current saves fall back to older choices while leaving both slots intact', () => {
  const prior={settings:{manual:true},records:{'azur-dry':57}}
  const current={settings:{manual:false},padding:' '.repeat(65536)}
  const slots={[prefs]:current,'riviera-08':prior}
  const store=storage(slots)
  const restored=loadSave(store,prefs,defaults)
  assert.equal(restored.settings.manual,true)
  assert.deepEqual(restored.records,prior.records)
  assert.throws(()=>saveRoad(store,prefs,restored),/size/)
  assert.equal(raceMemory('azur',storage({'riviera-last-race':{course:'orbit',pad:' '.repeat(1024)}})).last.played,false)
})

test('event records accept only maps of valid times and retain older guidance settings', () => {
  const config={course:'fjord',assist:false,approach:'cues',wet:true,view:2}
  const load=records=>restoreEvent('flight',false,false,storage({flight:{config,records}}))
  const kept={'0101':73,'fjord-0013-land':83.555}
  const valid=load({...kept,bad:110,'1113':1e306,'1013':.00002,'1003':'23'})
  assert.deepEqual(valid.records,kept)
  assert.equal(valid.config.followRoad,false)
  assert.equal(valid.config.approach,'cues')
  const times=[]
  times[1113]=101
  assert.deepEqual(load(times).records,{})
  assert.deepEqual(load('7'.repeat(1114)).records,{})
  assert.deepEqual(load({...kept,pad:' '.repeat(16384)}).records,{})
})

test('dive ghost reader keeps only validated frames and timing fields', () => {
  const race={cars:[{}],player:{s:0,resets:0},lap:1,totalLaps:1,assist:true,wet:true}
  const speed=(split-launch)/5,end=(merge-launch)/speed
  const frames=Array.from({length:Math.ceil(end*15)+1},(_,i)=>{
    const t=Math.min(i/15,end),s=launch+t*speed,{x,y}=reference(s)
    return [t,s,x,y,0,0,0,0]
  })
  const ref={route:1,split:5,merge:end,frames}
  const load=pad=>new DiveGhost(race,false,{getItem:()=>JSON.stringify({...ref,layout:'narrows',category:'01111',pad})})
  assert.deepEqual(load('ignored').best,ref)
  assert.equal(load(' '.repeat(128*1024)).best,undefined)
})

test('all graphics profiles and valid setup options survive a round trip', () => {
  for (const profile of profiles) {
    const settings = {...defaults, venue:'summit', chassis:2, livery:7, distance:9, startingTyre:'Hard',
      frontWing:9, rearWing:1, pressure:26, bias:54, springs:3, manual:true, helmet:true, radio:false,
      dirt:false, hud:false, seat:-3, reach:6, apex:0, abs:false, tc:false, rumble:1, telemetry:true,
      deadzone:.2, view:3, motion:.5, fov:75, assist:false, halo:2, volume:0, music:30, song:4, replayMusic:true, nintendo:true, fps:true, wet:false,
      blur:1.25, films:false, wheelSource:'Gamepad API', wheelDead:0}
    applyProfile(settings, profile)
    Object.assign(settings, {reflections:0, shadows:4, mirrors:3, scale:.8, goal:120, taa:false})
    assert.deepEqual(load({settings}).settings, settings)
  }
})

test('legacy presets keep their budgets and cycle from the displayed graphics tier', () => {
  const names = ['Low', 'Medium', 'High', 'Ultra', 'Ultra+']
  const tiers = [0, 1, 2, 2, 3, 1, 2, 3, 4]
  for (const [preset, tier] of tiers.entries()) {
    const {settings} = load({settings:{preset}})
    assert.equal(activeProfile(settings), profiles[preset])
    assert.equal(settings.goal, profiles[preset].target ?? 60)
    const original = {...settings, reflections:1, shadows:0, mirrors:4, scale:.8, goal:90, taa:false}
    const restored = load({settings:original}).settings
    assert.equal(presetName(restored), names[tier])
    assert.deepEqual(restored, original)
    const budget = graphicsBudget(restored)
    assert.equal(budget.cap, profiles[preset].cap)
    assert.equal(budget.shadow, 0)
    assert.equal(budget.reflection, tier ? .34 : 0)
    assert.equal(budget.mirror, tier ? 60 : 10)
    for (const step of [-1, 1]) {
      const moved = {...restored}
      cyclePreset(moved, step)
      assert.equal(presetName(moved), names[(tier + step + names.length) % names.length])
      assert.equal(moved.scale, .8)
      assert.equal(moved.goal, 90)
      assert.deepEqual([moved.reflections, moved.shadows, moved.mirrors], [-1, -1, -1])
      assert.equal(moved.taa, moved.quality >= 2)
    }
  }
})

test('cycling all five presets returns to the original High defaults', () => {
  const {settings} = load({})
  assert.equal(presetName(settings), 'High')
  for (const name of ['Ultra', 'Ultra+', 'Low', 'Medium', 'High']) {
    cyclePreset(settings, 1)
    assert.equal(presetName(settings), name)
  }
  assert.deepEqual(settings, defaults)
  for (const profile5060 of [false, true]) {
    const old = load({settings:{quality:2, profile5060}}).settings
    assert.equal(presetName(old), 'High')
    assert.equal(old.preset, profile5060 ? 2 : 3)
  }
})

test('legacy preferences migrate, single-track results stay separate and old slots are read-only', () => {
  for (const key of ['riviera-03', 'riviera-04', 'riviera-05']) {
    const old = {settings:{quality:3, films:false, volume:40}, records:{wet:63.28, dry:52.7}}
    const data = loadSave(storage({[key]:old}), prefs, defaults)
    assert.deepEqual(data, {...empty, settings:{...defaults, quality:3, preset:4, profile5060:false, films:false, volume:40}})
  }
  const season = createSeason()
  practice(season, 60)
  qualify(season, 55.4)
  const records = {'azur-dry':50.123, 'summit-wet':85.456}
  const qualifications = {'azur-dry':{time:50.123, grid:[0,1,3,4,2,6,5]}}
  for (const key of ['riviera-06', 'riviera-07', 'riviera-08', 'riviera-09']) {
    const old = {settings:{venue:'dune', films:false}, records, qualifications, cup:[order]}
    if (key >= 'riviera-08') old.season = season
    const result = loadSave(storage({[key]:old}), prefs, defaults)
    assert.deepEqual(result, {...empty, ...old, settings:{...defaults, ...old.settings}})
  }
})

test('unreadable or invalid slots do not prevent startup or mask a usable prior save', () => {
  for (const slot of [null, undefined, {getItem(){ throw Error('denied') }}]) {
    const data = loadSave(slot, prefs, defaults)
    assert.deepEqual(data, empty)
    assert.notEqual(data.settings, defaults)
  }
  const slots = {[prefs]:'{', 'riviera-09':'null', 'riviera-08':'[]', 'riviera-07':'"junk"',
    'riviera-06':'{"settings":{"wet":false},"records":{"azur-dry":56.9}}'}
  const data = loadSave({getItem:key => slots[key]}, prefs, defaults)
  assert.deepEqual(data.records, {'azur-dry':56.9})
  assert.equal(data.settings.wet, false)
})

test('unknown keys, unsafe markup and invalid options cannot reach the menu or renderer', () => {
  const bad = Object.fromEntries(Object.keys(defaults).map(k => [k, '<img src=x>']))
  Object.assign(bad, {quality:9, preset:-3, scale:0, halo:3, fov:-1, view:4, blur:3,
    mirrors:0, shadows:3, reflections:5, goal:240, pressure:200, bias:0, reach:1, seat:4,
    chassis:.5, livery:8, distance:1, deadzone:1, films:1, radio:'false', wet:false, springs:2,
    tear:3, constructor:{}, ['__proto__']:{polluted:true}, strength:1})
  const data = load({settings:bad, records:{['__proto__']:{polluted:true}, constructor:12}})
  assert.deepEqual(data, {...empty, settings:{...defaults, wet:false, springs:2}})
  assert.equal(Object.getPrototypeOf(data.settings), Object.prototype)
})

test('wheel calibration is rebuilt without motor state or arbitrary data', () => {
  const profile = {version:1, name:'Wheel', axes:3, buttons:4,
    steer:{axis:0, center:0, left:-1, right:1}, upshift:1, downshift:0,
    throttle:{axis:1, rest:1, full:-1}, brake:{axis:2, rest:1, full:-1}}
  const settings = {wheelSource:'DirectInput', wheelDead:.05, wheelProfile:profile}
  const result = load({settings:{...settings, reverse:true, wheelProfile:{...profile, force:1}}})
  assert.deepEqual(result.settings, {...defaults, ...settings})
  const broken = load({settings:{...settings, wheelProfile:{...profile, downshift:1}}})
  assert.equal(broken.settings.wheelProfile, null)
  assert.equal(broken.settings.wheelDead, .05)
})

test('surface tables reject fabricated grids and unsound times independently', () => {
  const records = {}, qualifications = {}
  for (const venue of venues) for (const wet of [true, false]) {
    const key = venue + (wet ? '-wet' : '-dry')
    records[key] = 87.75
    qualifications[key] = qualifying(venue, wet, wet ? null : 79.532)
  }
  assert.deepEqual(load({records, qualifications}), {...empty, records, qualifications})
  const data = load({
    records:{'azur-dry':0, 'azur-wet':-63, 'summit-dry':'60', 'summit-wet':1e100,
      'dune-wet':.00001, 'dune-dry':92.3, 'dune-sun':70, 'fake-dry':1},
    qualifications:{'azur-dry':{time:null, grid:[0,1,2,3,4,5,6]},
      'summit-dry':{time:60, grid:[0,1,2,3,4,5,5]}, 'dune-dry':{grid:order},
      'dune-wet':{...qualifications['dune-wet'], notes:'untrusted'}, bad:qualifications['dune-wet']}
  })
  assert.deepEqual(data.records, {'dune-dry':92.3})
  assert.deepEqual(data.qualifications, {'dune-wet':qualifications['dune-wet']})
})

test('cup scores keep their original rounds and season validation stays independent', () => {
  const season = createSeason()
  qualify(season, 51.03)
  const result = load({cup:[order, [0,1,2,3,4,5,5], order], season})
  assert.deepEqual(result.cup, [order])
  assert.deepEqual(result.season, season)
  const broken = load({cup:[order], season:{...season, practice:-1}})
  assert.deepEqual(broken.cup, [order])
  assert.equal(broken.season, null)
  assert.deepEqual(load({cup:Array(4).fill(order)}).cup, [])
  const reset = loadSave(storage({[prefs]:{season:null, cup:[]},
    'riviera-08':{cup:[order], season, settings:{manual:true}}}), prefs, defaults)
  assert.deepEqual(reset, {...empty, settings:{...defaults, manual:true}})
})

test('legacy and invalid song selections fall back to the full playlist', () => {
  for(const song of [undefined, -1, 13, 1.5, '2', null])assert.equal(load({settings:{song}}).settings.song,0)
  for(const song of [0,1,2,3,4,5,6,7,8,9,10,11,12])assert.equal(load({settings:{song}}).settings.song,song)
  for(const favourites of [0,1,128,255,256,512,1023])assert.equal(load({settings:{favourites}}).settings.favourites,favourites)
  for(const favourites of [null,1024,-1,2.1,"1"])assert.equal(load({settings:{favourites}}).settings.favourites,0)
})

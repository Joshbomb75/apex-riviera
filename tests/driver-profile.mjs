import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadSave,saveRoad} from '../src/saves.js'
import {driverDefaults,driverProfile,preserveDriver,syncDriver} from '../src/driverProfile.js'
import {drivingMode} from '../src/flight/guidance.js'
import {eventKey} from '../src/flight/approach.js'

const road = 'riviera-08', flight = 'riviera-flight-11', orbit = 'riviera-earthrise-16'
const dive = 'riviera-borealis-19', backup = 'riviera-before-4.11'
const defaults = {...driverDefaults,view:0,assist:true,abs:true,tc:true,manual:false,volume:70}

function memory(data={}) {
  const raw = Object.fromEntries(Object.entries(data).map(([k,v])=>[k,JSON.stringify(v,null,2)]))
  const writes = []
  return {raw,writes,getItem:key=>raw[key]??null,setItem(key,value){writes.push(key);raw[key]=value}}
}
function load(storage) {
  const save = loadSave(storage,road,defaults)
  const driver = driverProfile(storage,road,save.settings)
  return {save,settings:save.settings,driver}
}
const original = {
  [road]:{settings:{view:3,manual:true,abs:false,tc:false,assist:false},records:{'azur-dry':88}},
  [flight]:{config:{view:1,assist:false,approach:'cues'},records:{'fjord-0011':62}},
  [orbit]:{config:{view:1,assist:false,followRoad:false,approach:'cues'}},
  [dive]:{config:{view:0,assist:true},records:{'0101':77}}
}

test('new drivers follow road steering independently of gears and do not create legacy backups',()=>{
  const storage = memory()
  const {save,driver,settings} = load(storage)
  assert.deepEqual(driver.choices,[])
  assert.deepEqual(settings,{...defaults,profileResolved:true})
  for (const manual of [true,false]) for (const assist of [true,false]) {
    Object.assign(settings,{manual,assist})
    const preview = syncDriver({course:'dive',wet:false,solo:false,laps:1},settings)
    assert.equal(drivingMode(preview),assist?'Assisted':'Direct · Manual')
    assert.equal(eventKey(preview),assist?'0101':'0001')
    Object.assign(preview,{assist:!assist,view:2,approach:'assist'})
    assert.equal(settings.assist,assist)
    assert.equal(settings.approach,'manual')
    assert.equal(settings.view,0)
  }
  assert.deepEqual(storage.writes,[])
  saveRoad(storage,road,save)
  saveRoad(storage,road,save)
  assert.deepEqual(storage.writes,[road,road])
})

test('speed and arrow choices survive upgrade without changing gear, guidance, records or the legacy profile',()=>{
  for(const old of [{},{speedUnits:'m/s',pilotArrows:'true'},{speedUnits:['mph'],pilotArrows:1}]){
    const storage=memory({...original,[road]:{...original[road],settings:{...original[road].settings,...old}}})
    const raw=storage.raw[road]
    const {save,settings,driver}=load(storage)
    assert.equal(settings.speedUnits,'km/h')
    assert.equal(settings.pilotArrows,false)
    assert.ok(driver.choices.length>1)
    assert.deepEqual(storage.writes,[])
    for(const speedUnits of ['mph','km/h'])for(const pilotArrows of [true,false]){
      Object.assign(settings,{speedUnits,pilotArrows})
      saveRoad(storage,road,save)
      const restored=load(storage)
      assert.deepEqual(restored.save,save)
      assert.deepEqual(restored.driver.choices,driver.choices)
      assert.equal(JSON.parse(storage.raw[backup])[road],raw)
      assert.equal(restored.save.records['azur-dry'],88)
    }
  }
})

test('common settings persist, including High chase, without accepting unsafe field values',()=>{
  for (const guidance of ['follow','direct','assisted']) for (const menuMotion of ['system','full','reduced']) {
    const storage = memory()
    const {save,settings} = load(storage)
    Object.assign(settings,{guidance,approach:'cues',menuMotion,replayChase:true,assist:false,view:3})
    saveRoad(storage,road,save)
    const reloaded = load(storage)
    assert.deepEqual(reloaded.settings,settings)
    const event = syncDriver({course:'orbit',wet:false,laps:3,solo:true},reloaded.settings)
    assert.equal(event.view,3)
    assert.equal(event.assist,guidance==='assisted')
    assert.equal(event.approach,guidance==='direct'?'cues':'manual')
    assert.equal(event.laps,3)
    assert.equal(event.solo,true)
  }
  const settings = {guidance:'<x>',approach:'auto',profileResolved:1,profileEdited:'all',
    menuMotion:['full'],replayChase:'on',view:4,manual:true}
  assert.deepEqual(loadSave(memory({[road]:{settings}}),road,defaults).settings,{...defaults,manual:true})
})

test('one unambiguous legacy pilot preference survives, including the original record category',()=>{
  for (const approach of ['manual','cues','assist']) {
    const config = {assist:false,approach,view:2,wet:false,solo:false,laps:1}
    const storage = memory({[flight]:{config},[orbit]:{config}})
    const {settings,driver} = load(storage)
    assert.deepEqual(driver.choices,[])
    assert.equal(settings.view,2)
    assert.equal(settings.guidance,'direct')
    assert.equal(settings.approach,approach)
    assert.equal(eventKey(syncDriver({...config},settings)),eventKey(config))
    assert.deepEqual(storage.writes,[])
  }
  const storage = memory({[dive]:{config:{assist:false,followRoad:true,approach:'cues'}}})
  assert.equal(load(storage).settings.guidance,'follow')
})

test('an old explicit or ambiguous assisted choice never silently adds aids when road help is off',()=>{
  for (const config of [{assist:true},{assist:true,followRoad:false},{assist:false,approach:'assist'}]) {
    const storage = memory({[road]:original[road],[dive]:{config}})
    const {driver,settings} = load(storage)
    assert.equal(driver.choices.length,2)
    assert.equal(drivingMode(syncDriver({},settings)),'Direct · Manual')
    assert.equal(driver.choose(1),true)
    assert.equal(drivingMode(syncDriver({},settings)),config.assist?'Assisted':'Direct · Assist')
    assert.equal(settings.assist,false)
    assert.equal(settings.view,3)
    assert.deepEqual(storage.writes,[])
  }
})

test('conflicting pilot and camera choices survive a weather save, then resolve exactly once',()=>{
  const storage = memory(original), untouched = {...storage.raw}
  const {driver,settings,save} = load(storage)
  const choices = [
    {sources:['Road'],view:3,guidance:'follow',approach:'manual'},
    {sources:['Flight','Earthrise'],view:1,guidance:'direct',approach:'cues'},
    {sources:['Borealis'],view:0,guidance:'assisted',approach:'manual'}
  ]
  assert.deepEqual(driver.choices,choices)
  assert.equal(driver.choose(-1),false)
  assert.equal(driver.choose('0'),false)
  assert.equal(settings.profileResolved,false)
  assert.deepEqual(storage.writes,[])
  // An unrelated weather change writes the event first, even before a road save.
  preserveDriver(storage)
  storage.setItem(dive,JSON.stringify({...original[dive],sharedProfile:true,
    config:syncDriver({wet:true},settings)}))
  saveRoad(storage,road,save)
  assert.deepEqual(JSON.parse(storage.raw[backup]),untouched)
  const next = load(storage)
  assert.deepEqual(next.driver.choices,choices)
  assert.equal(next.driver.choose(1),true)
  assert.equal(next.driver.choose(0),false)
  saveRoad(storage,road,next.save)
  assert.deepEqual(storage.writes,[backup,dive,road,road])
  const final = load(storage)
  assert.deepEqual(final.driver.choices,[])
  assert.deepEqual(final.settings,{...defaults,...original[road].settings,profileResolved:true,
    guidance:'direct',approach:'cues',view:1})
  assert.deepEqual(final.save.records,original[road].records)
  assert.deepEqual(JSON.parse(storage.raw[dive]).records,original[dive].records)
  assert.equal(storage.raw[flight],untouched[flight])
  assert.deepEqual(JSON.parse(storage.raw[backup]),untouched)
})

test('explicit camera or pilot edits take precedence without resolving the other conflict',()=>{
  for (const field of ['view','guidance']) {
    const storage = memory(original)
    const {driver,settings,save} = load(storage)
    const edit = field==='view'?{view:2}:{guidance:'direct',approach:'manual'}
    Object.assign(settings,edit)
    driver.choose(field)
    assert.equal(settings.profileResolved,false)
    saveRoad(storage,road,save)
    const next = load(storage)
    assert.equal(next.driver.choices.length,3)
    for (const row of next.driver.choices) for (const [key,value] of Object.entries(edit)) {
      assert.equal(row[key],value)
    }
    next.driver.choose(field==='view'?'guidance':'view')
    saveRoad(storage,road,next.save)
    assert.deepEqual(load(storage).driver.choices,[])
  }
})

test('a 0.7 camera remains a migration option and the historical save stays untouched',()=>{
  const storage = memory({'riviera-07':original[road],[flight]:original[flight]})
  const old = storage.raw['riviera-07']
  const {save,driver} = load(storage)
  assert.deepEqual(driver.choices.map(row=>row.view),[3,1])
  saveRoad(storage,road,save)
  assert.deepEqual(load(storage).driver.choices,driver.choices)
  assert.equal(storage.raw['riviera-07'],old)
})

test('invalid, blocked or full storage never destroys the original slots',()=>{
  const storage = memory(original), untouched = {...storage.raw}
  storage.setItem = ()=>{throw Error('quota')}
  assert.throws(()=>saveRoad(storage,road,load(storage).save),/quota/)
  assert.deepEqual(storage.raw,untouched)
  const broken = memory()
  broken.raw[road] = '{'
  broken.raw[flight] = ' '.repeat(16385)
  broken.raw[orbit] = '[]'
  assert.deepEqual(load(broken).driver.choices,[])
  assert.throws(()=>saveRoad(broken,road,load(broken).save))
  assert.deepEqual(broken.writes,[])
  const damagedBackup = memory(original)
  damagedBackup.raw[backup] = '{'
  assert.throws(()=>saveRoad(damagedBackup,road,load(damagedBackup).save))
  assert.deepEqual(damagedBackup.writes,[])
  assert.deepEqual(load({getItem(){throw Error('blocked')}}).driver.choices,[])
})

test('matching cockpit and effective help do not merge Follow road with explicit Direct',()=>{
  const config={view:0,followRoad:false,assist:false,approach:'manual'}
  for(const [i,guidance] of ['follow','direct','assisted'].entries()){
    const storage=memory({
      [road]:{settings:{view:0,manual:true,assist:false,abs:false,tc:false}},
      [flight]:{config},[orbit]:{config},[dive]:{config:{...config,view:1,assist:true}}
    })
    const {driver,settings,save}=load(storage)
    assert.deepEqual(driver.choices,[
      {sources:['Road'],view:0,guidance:'follow',approach:'manual'},
      {sources:['Flight','Earthrise'],view:0,guidance:'direct',approach:'manual'},
      {sources:['Borealis'],view:1,guidance:'assisted',approach:'manual'}
    ])
    assert.equal(driver.choose(i),true)
    assert.equal(settings.guidance,guidance)
    assert.equal(syncDriver({},settings).assist,i===2)
    settings.assist=true
    saveRoad(storage,road,save)
    const again=load(storage)
    assert.deepEqual(again.driver.choices,[])
    assert.deepEqual(syncDriver({},again.settings),{
      view:+(i===2),assist:i!==1,followRoad:i===0,approach:'manual'
    })
  }
})

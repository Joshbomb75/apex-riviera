import test from 'node:test'
import assert from 'node:assert/strict'
import {restoreEvent} from '../src/flight/event.js'
import {eventKey} from '../src/flight/approach.js'
import {AssistHistory} from '../src/flight/assistHistory.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import {DiveGhost} from '../src/tour/trace.js'
import {merge} from '../src/dive/course.js'
import {step} from '../src/session.js'
import {preserveDriver,syncDriver} from '../src/driverProfile.js'

const slots=[
  ['riviera-flight-11',CanyonRace,'canyon'],
  ['riviera-flight-11',CanyonRace,'fjord'],
  ['riviera-earthrise-16',OrbitRace,'orbit'],
  ['riviera-borealis-19',DiveRace,'dive']
]
const memory=()=>({getItem(k){return this[k]??null},setItem(k,v){this[k]=v}})
const load=(storage,slot)=>restoreEvent(slot,slot==='riviera-earthrise-16',slot==='riviera-borealis-19',storage)

test('4.7 and shared profiles keep Solo and full grids, settings, both records and the original upgrade backup',()=>{
  for(const [slot,Race,course] of slots)for(const sharedProfile of [false,true])for(const solo of [false,true]){
    const storage=memory()
    const config={course,assist:false,approach:'cues',solo,wet:false,laps:3,view:1}
    if(course==='dive')config.hasField=true
    const prefix=course==='fjord'?'fjord-':''
    const records={[prefix+'0013']:152.765,[prefix+'0003']:166.312,[prefix+'0003-land']:157.583}
    const original=storage[slot]=JSON.stringify(sharedProfile?{config,records,sharedProfile}:{config,records})
    const restored=load(storage,slot)
    assert.equal(storage[slot],original)
    assert.deepEqual(restored.records,records)
    const choice=restored.config
    if(sharedProfile)syncDriver(choice,{guidance:'direct',approach:'cues',view:1})
    assert.equal(choice.cars,solo?1:5)
    assert.equal(choice.solo,solo)
    assert.equal(new Race(choice).cars.length,choice.cars)
    assert.equal(restored.records[eventKey(choice)],solo?152.765:166.312)
    preserveDriver(storage)
    const backup='riviera-before-4.11'
    if(sharedProfile)assert.equal(storage[backup],undefined)
    else assert.equal(JSON.parse(storage[backup])[slot],original)
    const changed={...choice,cars:2,solo:false}
    restored.records[eventKey(changed)]=161.779
    storage[slot]=JSON.stringify({...restored,config:changed,sharedProfile:true})
    preserveDriver(storage)
    const reloaded=load(storage,slot)
    assert.equal(reloaded.config.cars,2)
    assert.deepEqual(reloaded.records,{...records,[prefix+'0023']:161.779})
    if(!sharedProfile)assert.equal(JSON.parse(storage[backup])[slot],original)
  }
})

test('Invalid counts never reach the grid or alias a new record, and forced 1.9 Solo still upgrades to five',()=>{
  for(const [slot,Race] of slots){
    const storage=memory()
    assert.equal(load(storage,slot).config.cars,5)
    for(const cars of [undefined,0,-2,2.5,6,7,70,'2',true,[4],null,{}]){
      const config={cars,wet:false,assist:true,laps:1}
      storage[slot]=JSON.stringify({config})
      assert.equal(load(storage,slot).config.cars,5)
      assert.equal(new Race(config).cars.length,5)
      assert.equal(eventKey(config),'0101')
      assert.equal(new Race({...config,solo:true}).cars.length,1)
    }
  }
  const slot='riviera-borealis-19'
  const {config,records}=load({getItem:()=>JSON.stringify({config:{solo:true},records:{'0011':72.123}})},slot)
  assert.equal(config.cars,5)
  assert.equal(config.solo,false)
  assert.equal(records['0011'],72.123)
})

test('Every valid combination of field, distance, conditions and guidance survives reload in a distinct record class',()=>{
  const maps={}
  for(const [slot,,course] of slots)for(const cars of [1,2,3,4,5])for(const laps of [1,3])
    for(const wet of course==='orbit'?[false]:[false,true]){
      const records=maps[slot]??={}
      const config={course,cars,wet,laps,assist:false,approach:'manual'}
      const history=new AssistHistory()
      history.tick({...config,lap:1,approach:'assist'})
      history.tick({...config,lap:laps})
      const manual=eventKey(config)
      assert.equal(eventKey({...config,approach:'cues'}),manual)
      const trim=eventKey(history.classify(config))
      history.tick({...config,lap:laps},{assist:true})
      const assisted=eventKey(history.classify(config))
      assert.equal(assisted,eventKey({...config,assist:true}))
      for(const id of [manual,trim,assisted]){
        assert.ok(!(id in records),id)
        records[id]=50+Object.keys(records).length/1000
      }
    }
  const storage=memory()
  for(const [slot,records] of Object.entries(maps)){
    const invalid={'0151':60,'0022':84,'0131-land':77,'0023-landx':65,'fjord-0161':123,'0001-extra':99}
    storage[slot]=JSON.stringify({records:{...records,...invalid}})
    assert.deepEqual(load(storage,slot).records,records)
  }
})

test('Clean Borealis dives save only their field ghost, without disturbing Solo, five-car or Tour traces',()=>{
  const storage=memory()
  const originals={}
  for(const cars of [1,5,2,3,4]){
    const race=new DiveRace({cars})
    const ghost=new DiveGhost(race,false,storage)
    assert.equal(ghost.key,'riviera-dive-ghost-narrows-416-001'+cars+'1')
    assert.equal(ghost.best,undefined)
    while(race.time<60&&race.player.s<=merge){
      race.tick(step,{throttle:1})
      ghost.tick(race)
    }
    assert.equal(race.player.resets,0)
    assert.ok(ghost.best)
    ghost.save()
    assert.equal(JSON.parse(storage[ghost.key]).category,'001'+cars+'1')
    const again=new DiveRace({cars})
    assert.deepEqual(new DiveGhost(again,false,storage).best,ghost.best)
    if(cars===5){
      const tour=new DiveGhost(again,true,storage)
      assert.equal(tour.best,undefined)
      storage[tour.key]=originals[tour.key]=JSON.stringify({...JSON.parse(storage[ghost.key]),category:'10151'})
      assert.deepEqual(new DiveGhost(again,true,storage).best,ghost.best)
    }
    originals[ghost.key]=storage[ghost.key]
    for(const [key,raw] of Object.entries(originals))assert.equal(storage[key],raw)
  }
})

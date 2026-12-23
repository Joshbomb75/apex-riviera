import test from 'node:test'
import assert from 'node:assert/strict'
import {AssistHistory} from '../src/flight/assistHistory.js'
import {eventKey} from '../src/flight/approach.js'
import {DiveRace,diveCue} from '../src/dive/race.js'
import {length,merge,split} from '../src/dive/course.js'
import {DiveGhost} from '../src/tour/trace.js'
import {step} from '../src/session.js'

const setup=Object.freeze({course:'fjord',wet:true,solo:true,laps:3,assist:false,approach:'manual'})

test('A lap-one approach assist keeps the full race out of the Manual record',()=>{
  const history=new AssistHistory()
  const race={...setup,lap:1,approach:'assist'}
  history.tick(race)
  race.approach='manual'
  history.tick(race)
  race.lap=2
  history.tick(race)
  race.lap=3
  race.approach='cues'
  history.tick(race)
  race.approach='manual'
  history.tick(race)
  assert.equal(eventKey(history.classify(setup,1)),'fjord-1013-land')
  assert.equal(eventKey(history.classify(setup,2)),'fjord-1013')
  assert.equal(history.classify(setup,3).approach,'cues')
  assert.equal(eventKey(history.classify(setup,3)),'fjord-1013')
  assert.equal(eventKey(history.classify(setup)),'fjord-1013-land')
  assert.equal(eventKey(setup),'fjord-1013','current preference is unchanged')
})

test('One timed Assisted step takes precedence over approach trim across all laps',()=>{
  const history=new AssistHistory()
  const race={...setup,lap:1,assist:true}
  history.tick(race)
  race.assist=false
  history.tick(race)
  race.lap=2
  race.approach='assist'
  history.tick(race)
  race.lap=3
  race.approach='manual'
  history.tick(race)
  assert.equal(eventKey(history.classify(setup,1)),'fjord-1113')
  assert.equal(eventKey(history.classify(setup,2)),'fjord-1013-land')
  assert.equal(eventKey(history.classify(setup,3)),'fjord-1013')
  assert.deepEqual(history.classify(setup),{...setup,assist:true})
  assert.equal(eventKey(history.classify(setup)),'fjord-1113')
})

test('Countdown, paused edits, finish and restart do not change the driven class',()=>{
  const history=new AssistHistory()
  const race={...setup,lap:1,countdown:step,assist:true}
  history.tick(race)
  assert.equal(history.assisted,undefined)
  race.countdown=0
  race.assist=false
  history.tick(race)
  race.assist=true
  assert.deepEqual(history.classify(race),{...race,assist:false})
  race.assist=false
  history.tick(race)
  race.finishTime=120
  race.assist=true
  history.tick(race)
  assert.deepEqual(history.classify(setup),setup)
  assert.equal(new AssistHistory().classify(race).assist,true)
})

test('Independent road assistance counts on pavement, while gearbox, ABS and TC keep their legacy eligibility',()=>{
  const history=new AssistHistory()
  const race={...setup,lap:1,player:{air:false}}
  history.tick(race,{assist:false,manual:false,abs:true,tc:true})
  race.player.air=true
  history.tick(race,{assist:true})
  assert.deepEqual(history.classify(setup),setup)
  race.player.air=false
  history.tick(race,{assist:true})
  history.tick(race,{assist:false})
  assert.equal(history.classify(setup,1).assist,true)
  assert.equal(history.classify(setup).assist,true)
})

test('A road-only Assisted record never implies that pilot guidance was selected',()=>{
  const history=new AssistHistory()
  const race={...setup,lap:1,player:{air:false},countdown:step,assist:true}
  history.tick(race,{assist:true})
  assert.equal(history.roadOnly,false)
  race.countdown=0
  race.assist=false
  race.player.air=true
  history.tick(race,{assist:true})
  assert.equal(history.roadOnly,false)
  race.player.air=false
  history.tick(race,{assist:true})
  assert.equal(history.roadOnly,true)
  race.lap=2
  race.player.air=true
  race.approach='assist'
  history.tick(race,{assist:false})
  assert.equal(history.roadOnly,true)
  assert.equal(eventKey(history.classify(setup)),'fjord-1113')
  assert.equal(eventKey(history.classify(setup,2)),'fjord-1013-land')
  race.assist=true
  race.finishTime=120
  history.tick(race)
  assert.equal(history.roadOnly,true)
  race.finishTime=null
  history.tick(race)
  race.assist=false
  history.tick(race)
  assert.equal(history.roadOnly,false)
  assert.equal(eventKey(history.classify(setup)),'fjord-1113')
})

const memory=()=>({getItem(k){return this[k]},setItem(k,v){this[k]=v}})
function dive(storage,assist=false){
  const race=new DiveRace({solo:true,assist,laps:3})
  race.assistHistory=new AssistHistory()
  const ghost=new DiveGhost(race,false,storage)
  const drive=(controls={})=>{
    const cue=race.player.air?diveCue(race.player):{}
    const input={...cue,throttle:+(!cue.brake&&!cue.coast),brake:+!!cue.brake,...controls}
    race.assistHistory.tick(race,input)
    race.tick(step,input)
    ghost.tick(race)
  }
  const past=mark=>{
    for(let i=0;i<120/step&&race.player.s<=mark&&!race.player.resets;i++)drive()
    assert.equal(race.player.resets,0)
    assert.ok(race.player.s>mark)
  }
  return {race,ghost,drive,past}
}

test('Only live guidance affects a dive ghost, and approach trim starts after the merge',()=>{
  const storage=memory()
  const {race,ghost,drive,past}=dive(storage,true)
  drive()
  const assistedKey=ghost.key
  race.assist=false
  past(split)
  const directKey=ghost.key
  assert.equal(directKey,'riviera-dive-ghost-narrows-416-00013')
  // A pause and a reverted edit generate no simulation ticks.
  race.assist=true
  race.assist=false
  race.approach='assist'
  past(merge)
  assert.equal(ghost.key,directKey)
  assert.equal(ghost.runs.length,1)
  assert.equal(race.assistHistory.classify(setup).approach,'assist')
  ghost.save()
  assert.equal(storage[assistedKey],undefined)
  assert.deepEqual(dive(storage).ghost.best,ghost.best)
})

test('An Assisted step between split and merge switches comparison and protects the Direct ghost',()=>{
  const storage=memory()
  const direct=dive(storage)
  direct.past(merge)
  direct.ghost.save()
  const original=storage[direct.ghost.key]
  const assisted=dive(storage,true)
  assisted.past(merge)
  assisted.ghost.save()
  const {race,ghost,drive,past}=dive(storage)
  past(split)
  assert.deepEqual(ghost.reference,direct.ghost.best)
  race.assist=true
  drive()
  race.assist=false
  past(merge)
  assert.equal(ghost.key,assisted.ghost.key)
  assert.deepEqual(ghost.runs[0].reference,assisted.ghost.best)
  ghost.save()
  assert.equal(storage[direct.ghost.key],original)
  assert.deepEqual(dive(storage,true).ghost.best,ghost.best)
})

test('A Direct dive after an assisted road launch cannot save to the Direct ghost slot',()=>{
  const storage=memory()
  const {race,ghost,drive,past}=dive(storage)
  race.countdown=0
  drive({assist:true})
  past(merge)
  assert.equal(race.assist,false)
  assert.equal(ghost.runs.length,1)
  ghost.save()
  assert.equal(dive(storage).ghost.best,undefined)
  assert.deepEqual(dive(storage,true).ghost.best,ghost.best)
})

test('Guidance enabled after the merge discards a pending Direct write',()=>{
  const storage=memory()
  const {race,ghost,drive,past}=dive(storage)
  past(merge)
  const key=ghost.key
  assert.ok(ghost.best)
  race.assist=true
  drive()
  race.assist=false
  drive()
  assert.notEqual(ghost.key,key)
  assert.equal(ghost.banner,null)
  assert.equal(ghost.best,undefined)
  ghost.save()
  assert.equal(storage[key],undefined)
  assert.equal(storage[ghost.key],undefined)
})

test('Turning guidance off on lap two cannot save a Direct ghost from an Assisted start',()=>{
  const storage=memory()
  const {race,ghost,past}=dive(storage,true)
  const key=ghost.key
  past(length)
  race.assist=false
  past(length+merge)
  assert.equal(ghost.runs.length,2)
  assert.equal(race.assistHistory.classify(setup,1).assist,true)
  assert.equal(race.assistHistory.classify(setup,2).assist,false)
  assert.equal(race.assistHistory.classify(setup).assist,true)
  assert.equal(ghost.key,key)
  ghost.save()
  assert.equal(dive(storage).ghost.best,undefined)
  assert.deepEqual(dive(storage,true).ghost.best,ghost.best)
})

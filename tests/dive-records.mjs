import test from 'node:test'
import assert from 'node:assert/strict'
import {eventSave} from '../src/flight/event.js'
import {eventKey} from '../src/flight/approach.js'
import {DiveRace} from '../src/dive/race.js'
import {DiveGhost} from '../src/tour/trace.js'
import {launch,split,merge} from '../src/dive/course.js'
import {step} from '../src/session.js'

const memory=()=>({getItem(k){return this[k]??null},setItem(k,v){this[k]=v}})
const original='riviera-borealis-19',narrows='riviera-borealis-narrows-416'
const open=db=>eventSave(false,true,db)
const solo={course:'dive',cars:1,solo:true,hasField:true,assist:true,wet:false,laps:1}

test('Narrows separates all 60 record classes from the original dive and keeps shared preferences',()=>{
  const db=memory(),records={},classes=[]
  for(const wet of [false,true])for(const cars of [1,2,3,4,5])for(const laps of [1,3])
    for(const pilot of [{assist:true},{assist:false},{assist:false,approach:'assist'}]){
      const options={course:'dive',wet,cars,laps,...pilot}
      records[eventKey(options)]=classes.length%2?59:90
      classes.push(options)
    }
  assert.equal(Object.keys(records).length,60)
  const before=db[original]=JSON.stringify({config:solo,records})
  const game=open(db)
  assert.equal(game.config.cars,1)
  game.config.wet=true
  assert.ok(game.save())
  assert.equal(db[narrows],undefined)
  for(const [i,options] of classes.entries()){
    assert.equal(game.best(options),undefined)
    assert.ok(game.improve(options,70+i/100))
    assert.ok(!game.improve(options,71))
  }
  assert.ok(game.save())
  const resumed=open(db)
  assert.equal(resumed.config.wet,true)
  assert.equal(JSON.parse(db[narrows]).layout,'narrows')
  for(const [i,options] of classes.entries())assert.equal(resumed.best(options),70+i/100)
  assert.deepEqual(JSON.parse(db[original]).records,records)
  assert.equal(JSON.parse(db['riviera-before-4.11'])[original],before)
})

test('An interrupted Narrows save keeps both faster times on retry, even after a downgrade',()=>{
  const db=memory(),a=open(db),b=open(db),write=db.setItem
  db.setItem=function(k,v){
    if(k===narrows)throw Error('quota')
    write.call(this,k,v)
  }
  assert.ok(a.improve(solo,72))
  assert.ok(a.save()&&a.pending)
  assert.equal(open(db).best(solo),undefined)
  db.setItem=write
  assert.ok(b.improve(solo,71)&&b.save())
  db[original]=JSON.stringify({config:solo,records:{'0111':62},sharedProfile:true})
  assert.ok(a.save()&&!a.pending)
  assert.equal(a.best(solo),71)
  assert.equal(open(db).best(solo),71)
  assert.equal(JSON.parse(db[original]).records['0111'],62)
  const damaged=db[narrows]=JSON.stringify({layout:'other',records:{'0111':61}})
  const fresh=open(db)
  assert.equal(fresh.best(solo),undefined)
  assert.ok(fresh.improve(solo,70)&&fresh.save()&&fresh.pending)
  assert.equal(db[narrows],damaged)
})

function sector(db,route,throttle=1){
  const race=new DiveRace(solo),ghost=new DiveGhost(race,false,db)
  const marks=[launch,split,merge],crossings=[]
  for(let i=0;i<7200&&crossings.length<marks.length;i++){
    const before=race.player.s,mark=marks[crossings.length]
    race.tick(step,{throttle,pitch:route===2&&before<split?-1:0})
    ghost.tick(race)
    const after=race.player.s
    if(before<mark&&after>=mark)crossings.push(race.time-step+step*(mark-before)/(after-before))
  }
  assert.equal(race.player.resets,0)
  assert.equal(ghost.runs.length,1)
  const {run}=ghost.runs[0]
  assert.equal(run.route,route)
  assert.ok(Math.abs(run.split-(crossings[1]-crossings[0]))<=.00005)
  assert.ok(Math.abs(run.merge-(crossings[2]-crossings[0]))<=.00005)
  return ghost
}

test('Narrows compares both lines at the real split and merge and keeps the faster ghost across windows',()=>{
  const db=memory(),old='riviera-dive-ghost-21-00111'
  const fast=sector(db,1)
  const previous=db[old]=JSON.stringify(fast.best)
  const stale=sector(db,2,.8)
  assert.equal(stale.runs[0].reference,undefined)
  assert.ok(stale.best.merge>fast.best.merge)
  fast.save()
  const current=db[fast.key]
  stale.save()
  assert.equal(db[fast.key],current)
  assert.equal(db[old],previous)
  assert.deepEqual(stale.best,fast.best)
  assert.equal(stale.unavailable,false)
  const next=sector(db,2)
  assert.deepEqual(next.runs[0].reference,fast.best)
  assert.match(next.report((a,b)=>a+b),/Current Channel split.*Sector vs Ice Slot/)
})

test('A ghost cannot cross layouts or classes, and an unreadable or damaged trace stays intact',()=>{
  const db=memory(),ghost=sector(db,1),{key,best}=ghost
  const record={layout:'narrows',category:'00111',...best}
  const frames=record.frames
  const jump=structuredClone(frames)
  jump[10][1]=merge
  for(const bad of [best,{...record,layout:'other'},{...record,category:'10111'},{...record,frames:[]},
    {...record,route:2},{...record,split:.9},{...record,split:record.split+.5},
    {...record,frames:[frames[0],frames.at(-1)]},{...record,frames:jump}]){
    const raw=db[key]=JSON.stringify(bad)
    assert.equal(new DiveGhost(new DiveRace(solo),false,db).best,undefined)
    ghost.save()
    assert.equal(db[key],raw)
    assert.match(ghost.report((a,b)=>a+b),/Ghost storageNot saved/)
  }
  const read=db.getItem
  const good=db[key]=JSON.stringify(record)
  db.getItem=()=>{throw Error('denied')}
  const slower=sector(db,1,.8)
  slower.save()
  assert.ok(slower.unavailable)
  db.getItem=read
  slower.save()
  assert.equal(slower.unavailable,false)
  assert.equal(db[key],good)
  delete db[key]
  ghost.save()
  assert.equal(ghost.unavailable,false)
  assert.deepEqual(JSON.parse(db[key]),record)
})

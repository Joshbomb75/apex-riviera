import test from 'node:test'
import assert from 'node:assert/strict'
import {eventSave,restoreEvent} from '../src/flight/event.js'
import {eventKey} from '../src/flight/approach.js'
import {startTour,restoreTour,schedule,standings,tourKey} from '../src/tour/series.js'
import {worldTour} from '../src/tour/menu.js'
import {DiveGhost} from '../src/tour/trace.js'
import {DiveRace} from '../src/dive/race.js'
import {launch,merge} from '../src/dive/course.js'
import {step} from '../src/session.js'

const flight='riviera-flight-11',ridge='riviera-canyon-ridge-414',originalTour='riviera-world-tour-21'
const memory=()=>({getItem(k){return this[k]??null},setItem(k,v){this[k]=v}})
const open=db=>eventSave(false,false,db)
const timed={course:'canyon',wet:false,cars:5,assist:true,laps:1,approach:'manual'}

test('standing starts keep separate bests on all four courses and preserve earlier results',()=>{
  const db=memory()
  for(const course of ['canyon','fjord','orbit','dive']){
    const race={...timed,course}
    const field=course==='orbit'?'earthrise':course==='dive'?'borealis':'flight'
    const old=new Map()
    for(const version of field==='flight'?[1,2,3]:[1]){
      const layout=field+'-grid-'+version
      const slot='riviera-'+layout
      old.set(slot,JSON.stringify({layout,records:{[eventKey(race)]:45}}))
      db.setItem(slot,old.get(slot))
    }
    const game=standing=>eventSave(course==='orbit',course==='dive',db,standing)
    const previous=game(false)
    assert.ok(previous.improve(race,48))
    assert.ok(previous.save())
    const grid=game(true)
    assert.equal(grid.best(race),undefined)
    assert.ok(grid.improve(race,51))
    assert.ok(grid.save())
    assert.equal(game(true).best(race),51)
    assert.equal(game(false).best(race),48)
    const stale=game(true),fast=game(true)
    assert.ok(stale.improve(race,50))
    assert.ok(fast.improve(race,49))
    assert.ok(fast.save()&&stale.save())
    assert.equal(game(true).best(race),49)
    assert.equal(game(false).best(race),48)
    for(const [slot,value] of old)assert.equal(db.getItem(slot),value)
  }
  const shared=eventSave(false,false,db,true)
  assert.equal(shared.best(timed),49)
  assert.equal(shared.best({...timed,course:'fjord'}),49)
  assert.ok(shared.improve(timed,47))
  assert.ok(shared.save())
  assert.equal(eventSave(false,false,db,true).best({...timed,course:'fjord'}),49)
  // Losing access to the new table cannot make an old time eligible.
  const denied={getItem:key=>db.getItem(key),setItem(k,v){
    if(k.includes('-grid-'))throw Error('Unavailable')
    db.setItem(k,v)
  }}
  const local=eventSave(false,false,denied,true)
  assert.ok(local.improve(timed,46))
  assert.ok(local.save()&&local.pending)
  assert.equal(local.best(timed),46)
  assert.equal(eventSave(false,false,db,true).best(timed),47)
  assert.equal(open(db).best(timed),48)
})

test('Each ridge field, distance, weather and guidance class gets a fresh best beside the original and Frostfjord',()=>{
  const db=memory(),classes=[],records={}
  for(const wet of [false,true])for(const cars of [1,2,3,4,5])for(const laps of [1,3])
    for(const pilot of [{assist:true},{assist:false},{assist:false,approach:'assist'}]){
      const config={...timed,wet,cars,laps,...pilot}
      const id=eventKey(config)
      assert.ok(!(id in records))
      records[id]=classes.length%2?50:70
      records['fjord-'+id]=80+classes.length
      classes.push(config)
    }
  assert.equal(classes.length,60)
  const config={course:'fjord',solo:true,wet:true,assist:false,laps:3,approach:'cues'}
  const before=db[flight]=JSON.stringify({config,records})
  const ghost='riviera-dive-ghost-21-00151'
  const sector={route:1,split:5,merge:10,frames:[[0,launch,0,0,0,0,0,0],[10,merge,0,0,0,0,0,0]]}
  const trace=db[ghost]=JSON.stringify(sector)
  const active='riviera-dive-ghost-narrows-416-00151'
  const dive=new DiveRace(),saved=new DiveGhost(dive,false,db)
  assert.equal(saved.best,undefined)
  for(let tick=0;tick<7200&&!saved.best;tick++){
    dive.tick(step,{throttle:1})
    saved.tick(dive)
  }
  assert.ok(saved.best)
  saved.save()
  const current=db[active]
  const state=open(db)
  assert.equal(state.config.course,'fjord')
  assert.equal(state.config.cars,1)
  assert.equal(state.config.approach,'cues')
  for(const options of classes){
    assert.equal(state.best(options),undefined)
    assert.equal(state.best({...options,course:'fjord'}),records['fjord-'+eventKey(options)])
  }
  assert.equal(db[flight],before)
  assert.equal(db[ridge],undefined)
  state.save()
  assert.equal(JSON.parse(db['riviera-before-4.11'])[flight],before)
  assert.equal(db[ridge],undefined,'a preference change cannot create a ridge time')
  for(const [i,options] of classes.entries()){
    assert.ok(state.improve(options,60+i/100))
    assert.ok(!state.improve(options,61))
  }
  state.save()
  const resumed=open(db)
  for(const [i,options] of classes.entries()){
    assert.equal(resumed.best(options),60+i/100)
    if(options.approach==='manual')assert.equal(resumed.best({...options,approach:'cues'}),60+i/100)
  }
  const retained=db[ridge]
  assert.equal(Object.keys(JSON.parse(retained).records).length,60)
  assert.deepEqual(restoreEvent(flight,false,false,db).records,records)
  assert.ok(resumed.improve({...timed,course:'fjord'},68))
  resumed.save()
  assert.deepEqual(JSON.parse(db[flight]).records,{...records,'fjord-0101':68})
  assert.equal(db[ridge],retained)
  assert.equal(db[ghost],trace)
  assert.equal(db[active],current)
  const race={cars:Array(5),player:{s:0,resets:0},lap:1,totalLaps:1,assist:true,wet:false}
  assert.deepEqual(new DiveGhost(race,false,db).best,saved.best)
  assert.equal(JSON.parse(db['riviera-before-4.11'])[flight],before)
})

test('Fresh saves and intervening writes cannot replace a quicker time on either Canyon layout',()=>{
  const db=memory(),a=open(db),b=open(db)
  assert.ok(a.improve(timed,60))
  a.save()
  assert.deepEqual(JSON.parse(db[flight]).records,{})
  const stable={config:timed,sharedProfile:true,records:{'0101':51}}
  db[flight]=JSON.stringify(stable)
  assert.ok(!b.improve(timed,63))
  assert.equal(b.best(timed),60)
  assert.ok(b.improve({...timed,cars:2},65))
  b.save()
  assert.ok(a.improve(timed,59))
  a.save()
  assert.deepEqual(JSON.parse(db[flight]).records,stable.records)
  assert.deepEqual(JSON.parse(db[ridge]).records,{'0101':59,'0121':65})
  assert.equal(db['riviera-before-4.11'],undefined)
})

test('Damaged or mislabelled ridge saves stay intact and cannot supply a fallback best',()=>{
  for(const raw of ['{',' '.repeat(16385),JSON.stringify({records:{'0101':40}}),
    JSON.stringify({layout:'original',records:{'0101':40}}),JSON.stringify({layout:'ridge',records:[]})]){
    const db=memory()
    db[flight]=JSON.stringify({records:{'0101':50},sharedProfile:true})
    db[ridge]=raw
    const state=open(db)
    assert.equal(state.best(timed),undefined)
    assert.ok(state.improve(timed,62))
    assert.equal(state.save(),true)
    assert.ok(state.pending)
    assert.equal(state.best(timed),62)
    assert.equal(db[ridge],raw)
    assert.deepEqual(JSON.parse(db[flight]).records,{'0101':50})
  }
})

test('An unreadable flight slot cannot block an independent ridge result, and a failed ridge write can be retried',()=>{
  for(const raw of ['{',' '.repeat(16385)]){
    const db=memory()
    db[flight]=raw
    const state=open(db)
    assert.ok(state.improve(timed,57.01))
    assert.equal(state.save(),false)
    assert.equal(state.pending,false)
    assert.equal(open(db).best(timed),57.01)
    assert.equal(db[flight],raw)
  }
  const db=memory(),state=open(db)
  const write=db.setItem
  db.setItem=function(key,value){
    if(key===ridge)throw Error('quota')
    write.call(this,key,value)
  }
  assert.ok(state.improve(timed,55.7))
  assert.ok(state.save())
  assert.ok(state.pending)
  assert.equal(state.best(timed),55.7)
  assert.equal(open(db).best(timed),undefined)
  db.setItem=write
  assert.ok(state.save())
  assert.equal(state.pending,false)
  assert.equal(open(db).best(timed),55.7)
})

function calendar(n){
  return {...startTour(),results:schedule.slice(0,n).map(({course,type})=>({
    course,assist:type==='road'?null:true,order:[1,0,2,3,4],times:[160,158,161,null,null]
  }))}
}
function visit(storage){
  let panel,award
  const game=worldTour({storage,settings:{guidance:'assisted'},icon:()=>'',row:()=>'',panel:(id,title,sub,actions,body)=>{
    panel={id,title,sub,actions,body}
  },launchSpecial:(_kind,_options,score)=>{award=score}})
  game.hub()
  return {roadResult:game.roadResult,click:(name,dir=1)=>panel.actions.find(row=>row[0]===name)[1](dir),
    get panel(){return panel},get award(){return award}}
}

test('A Tour entering Canyon inherits standings, scores the ridge once and stays separate after returning to stable',()=>{
  const db=memory(),old=calendar(3)
  const original=db[originalTour]=JSON.stringify(old)
  const menu=visit(db)
  assert.match(menu.panel.sub,/Round 04.*Canyon Flight/)
  menu.click('Start round')
  assert.equal(db[tourKey],undefined)
  const cars=Array.from({length:5},(_,id)=>({id,finishTime:180+id}))
  const race={...timed,tourRound:true,totalLaps:3,lap:3,laps:[62,59,59],position:1,
    finishTime:180,player:cars[0],order:cars,cars}
  assert.match(menu.award(race,timed),/Round 4 of 7 saved/)
  assert.match(menu.award(race,timed),/not recorded/)
  assert.equal(db[originalTour],original)
  const saved=restoreTour(JSON.parse(db[tourKey]))
  assert.deepEqual(saved.results.slice(0,3),old.results)
  assert.equal(saved.results[3].layout,'ridge')
  assert.equal(saved.results[3].times[0],180)
  assert.equal(db[ridge],undefined)
  db[originalTour]=JSON.stringify(calendar(6))
  const again=visit(db)
  assert.match(again.panel.sub,/Round 05.*Frostfjord/)
  again.click('Round results')
  assert.match(again.panel.sub,/Ridge layout/)
  assert.match(again.panel.body,/3:00.000/)
  assert.doesNotMatch(again.panel.body,/2:40.000/)
  saved.results[3].layout='unknown'
  assert.equal(restoreTour(saved),null)
})

test('Imported Canyon finishes keep original times and points through a Tour edit and a restart',()=>{
  const db=memory(),old=calendar(4)
  const original=db[originalTour]=JSON.stringify(old)
  const menu=visit(db)
  assert.match(menu.panel.sub,/Round 05.*Frostfjord/)
  assert.equal(db[tourKey],undefined)
  menu.click('Guidance')
  const saved=restoreTour(JSON.parse(db[tourKey]))
  assert.deepEqual(saved.results,old.results)
  assert.deepEqual(standings(saved),standings(old))
  const again=visit(db)
  again.click('Round results')
  assert.match(again.panel.sub,/Original layout/)
  assert.match(again.panel.body,/2:40.000/)
  again.click('Back')
  again.click('New tour')
  again.click('Replace tour')
  assert.match(visit(db).panel.sub,/Round 01.*Port Azur/)
  assert.equal(db[originalTour],original)
})

test('A damaged original Tour permits an independent save while a damaged active Tour is protected',()=>{
  for(const key of [originalTour,tourKey])for(const raw of ['{','{"version":2}']){
    const db=memory()
    db[key]=raw
    const menu=visit(db)
    const original=key===originalTour
    assert.match(menu.panel.actions[0][4],original?/separate save/:/until you close/)
    const cars=Array.from({length:5},(_,id)=>({id}))
    const race={worldRound:0,stage:'world',track:{id:'azur'},race:{cars,wet:false},
      player:cars[0],laps:[50,50,50],lap:3,totalLaps:3,order:cars,position:1,
      finishTime:150,results:new Map([[cars[0],150]]),finishPenalty:()=>0}
    menu.roadResult(race)
    assert.equal(db[key],raw)
    assert.match(race.tourReceipt,original?/Round 1 of 7 saved/:/until you close/)
    assert.match(visit(db).panel.sub,original?/Round 02/:/Round 01/)
  }
})

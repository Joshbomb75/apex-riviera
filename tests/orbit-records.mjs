import test from 'node:test'
import assert from 'node:assert/strict'
import {eventSave} from '../src/flight/event.js'
import {eventKey} from '../src/flight/approach.js'
import {worldTour} from '../src/tour/menu.js'
import {schedule,standings,startTour,restoreTour,tourKey,arcTourKey} from '../src/tour/series.js'

const orbit='riviera-earthrise-16',arc='riviera-earthrise-arc-415'
const originalTour='riviera-world-tour-21',ridgeTour='riviera-world-tour-ridge-414'
const memory=()=>({getItem(k){return this[k]??null},setItem(k,v){this[k]=v}})
const open=db=>eventSave(true,false,db)
const timed={course:'orbit',wet:false,cars:5,laps:1,assist:true,approach:'manual'}

test('Arc starts fresh in all 30 classes and preserves the original Earthrise times and preferences',()=>{
  const db=memory(),records={},classes=[]
  for(const cars of [1,2,3,4,5])for(const laps of [1,3])
    for(const pilot of [{assist:true},{assist:false},{assist:false,approach:'assist'}]){
      const options={...timed,cars,laps,...pilot}
      records[eventKey(options)]=classes.length%2?40:90
      classes.push(options)
    }
  assert.equal(Object.keys(records).length,30)
  const config={solo:true,assist:false,approach:'cues',laps:3,view:2}
  const raw=db[orbit]=JSON.stringify({config,records})
  const game=open(db)
  assert.equal(game.config.cars,1)
  for(const [k,v] of Object.entries(config))assert.equal(game.config[k],v)
  assert.ok(game.save())
  assert.equal(db[arc],undefined)
  assert.equal(JSON.parse(db['riviera-before-4.11'])[orbit],raw)
  for(const [i,options] of classes.entries()){
    assert.equal(game.best(options),undefined)
    assert.ok(game.improve(options,60+i/100))
    assert.ok(!game.improve(options,61))
  }
  assert.ok(game.save())
  const resumed=open(db)
  assert.equal(JSON.parse(db[arc]).layout,'arc')
  assert.equal(Object.keys(JSON.parse(db[arc]).records).length,30)
  for(const [i,options] of classes.entries()){
    assert.equal(resumed.best(options),60+i/100)
    if(!options.assist&&options.approach==='manual')
      assert.equal(resumed.best({...options,approach:'cues'}),60+i/100)
  }
  assert.deepEqual(JSON.parse(db[orbit]).records,records)
  assert.equal(JSON.parse(db['riviera-before-4.11'])[orbit],raw)
})

test('Intervening Earthrise saves keep quicker times on both courses through a blocked write and retry',()=>{
  const db=memory(),first=open(db),other=open(db),write=db.setItem
  db.setItem=function(k,v){
    if(k===arc)throw Error('quota')
    write.call(this,k,v)
  }
  assert.ok(first.improve(timed,60))
  assert.ok(first.save())
  assert.ok(first.pending)
  assert.equal(first.best(timed),60)
  assert.equal(open(db).best(timed),undefined)
  db.setItem=write
  assert.ok(other.improve(timed,59))
  assert.ok(other.save())
  db[orbit]=JSON.stringify({sharedProfile:true,records:{'0101':41}})
  assert.ok(first.save())
  assert.equal(first.pending,false)
  assert.equal(open(db).best(timed),59)
  assert.ok(first.improve({...timed,cars:2},62))
  assert.ok(first.save())
  assert.deepEqual(JSON.parse(db[arc]).records,{'0101':59,'0121':62})
  assert.deepEqual(JSON.parse(db[orbit]).records,{'0101':41})
})

test('Arc and Earthrise settings fail independently without falling back to or replacing a damaged save',()=>{
  for(const [key,raw] of [[orbit,'{'],[arc,'{'],[arc,' '.repeat(16385)],
    [arc,'{"layout":"ridge","records":{"0101":42}}'],[arc,'{"layout":"arc","records":[]}']]){
    const db=memory()
    db[orbit]=JSON.stringify({sharedProfile:true,records:{'0101':44}})
    db[key]=raw
    const game=open(db)
    assert.equal(game.best(timed),undefined)
    assert.ok(game.improve(timed,61))
    assert.equal(game.save(),key!==orbit)
    assert.equal(game.pending,key===arc)
    assert.equal(open(db).best(timed),key===arc?undefined:61)
    assert.equal(db[key],raw)
  }
})

function calendar(n,ridge=false){
  return {...startTour(),results:schedule.slice(0,n).map(({course,type})=>({
    course,assist:type==='road'?null:true,order:[1,0,2,3,4],times:[160,158,161,null,null],
    ...(ridge&&course==='canyon'?{layout:'ridge'}:{})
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

test('Arc imports Ridge ahead of stable, scores Earthrise once and starts a clean Tour after an explicit reset',()=>{
  const db=memory()
  const stable=db[originalTour]=JSON.stringify(calendar(7))
  const ridge=db[ridgeTour]=JSON.stringify(calendar(5,true))
  const menu=visit(db)
  assert.match(menu.panel.sub,/Round 06.*Earthrise/)
  assert.equal(db[tourKey],undefined)
  menu.click('Start round')
  const cars=Array.from({length:5},(_,id)=>({id,finishTime:180+id}))
  const race={...timed,tourRound:true,totalLaps:3,lap:3,laps:[62,59,59],position:1,
    finishTime:180,player:cars[0],order:cars,cars}
  assert.match(menu.award(race,timed),/Round 6 of 7 saved/)
  assert.match(menu.award(race,timed),/not recorded/)
  assert.equal(arcTourKey,'riviera-world-tour-arc-415')
  assert.equal(db[arcTourKey],undefined)
  const saved=restoreTour(JSON.parse(db[tourKey]))
  assert.deepEqual(saved.results.slice(0,5),JSON.parse(ridge).results)
  assert.equal(saved.results[5].layout,'arc')
  assert.equal(saved.results[5].times[0],180)
  assert.equal(db[arc],undefined)
  assert.equal(db[orbit],undefined)
  saved.results[5].layout='ridge'
  assert.equal(restoreTour(saved),null)
  const again=visit(db)
  assert.match(again.panel.sub,/Round 07.*Borealis/)
  again.click('Round results')
  assert.match(again.panel.sub,/Arc layout/)
  assert.match(again.panel.body,/3:00.000/)
  again.click('Back')
  again.click('New tour')
  again.click('Replace tour')
  assert.equal(db[originalTour],stable)
  assert.equal(db[ridgeTour],ridge)
  assert.deepEqual(JSON.parse(db[tourKey]),startTour())
  db[ridgeTour]=JSON.stringify(calendar(6,true))
  assert.match(visit(db).panel.sub,/Round 01.*Port Azur/)
})

test('A finished Earthrise round stays on its original layout through either import route',()=>{
  for(const key of [originalTour,ridgeTour]){
    const db=memory(),tour=calendar(6,key===ridgeTour)
    const raw=db[key]=JSON.stringify(tour)
    const menu=visit(db)
    assert.match(menu.panel.sub,/Round 07.*Borealis/)
    menu.click('Guidance')
    const copy=restoreTour(JSON.parse(db[tourKey]))
    assert.deepEqual(copy.results,tour.results)
    assert.deepEqual(standings(copy),standings(tour))
    const again=visit(db)
    again.click('Round results')
    assert.match(again.panel.sub,/Original layout/)
    assert.match(again.panel.body,/2:40.000/)
    assert.equal(db[key],raw)
  }
})

test('An older Tour window cannot erase a later Earthrise finish even when importing progress',()=>{
  for(const key of [tourKey,arcTourKey,ridgeTour,originalTour]){
    const db=memory()
    db[key]=JSON.stringify(calendar(5,key!==originalTour))
    const stale=visit(db)
    const completed=calendar(6,true)
    completed.results[5].layout='arc'
    const latest=db[tourKey]=JSON.stringify(completed)
    stale.click('Guidance')
    assert.equal(db[tourKey],latest)
    for(const row of stale.panel.actions.slice(0,2))
      assert.match(row[4],/Tour save changed.*until you close/)
    assert.match(visit(db).panel.sub,/Round 07.*Borealis/)
  }
})

test('A temporary Tour read failure cannot replace or hide the saved standings once storage returns',()=>{
  for(const key of [tourKey,arcTourKey,ridgeTour,originalTour]){
    const db=memory(),read=db.getItem
    const saved=db[key]=JSON.stringify(calendar(6,key!==originalTour))
    db.getItem=function(k){
      if(k===key)throw Error('temporary read failure')
      return read.call(this,k)
    }
    const menu=visit(db)
    assert.match(menu.panel.actions[0][4],/Storage unavailable/)
    db.getItem=read
    const cars=Array.from({length:5},(_,id)=>({id}))
    const race={worldRound:0,stage:'world',track:{id:'azur'},race:{cars,wet:false},
      player:cars[0],laps:[50,50,50],lap:3,totalLaps:3,order:cars,position:1,
      finishTime:150,results:new Map([[cars[0],150]]),finishPenalty:()=>0}
    menu.roadResult(race)
    assert.match(race.tourReceipt,/Storage unavailable.*until you close/)
    assert.equal(db[key],saved)
    if(key!==tourKey)assert.equal(db[tourKey],undefined)
    assert.match(visit(db).panel.sub,/Round 07.*Borealis/)
  }
})

test('A blocked Tour edit warns on the selected row and can be retried without touching the imported calendar',()=>{
  const db=memory(),write=db.setItem
  const old=db[ridgeTour]=JSON.stringify(calendar(5,true))
  const menu=visit(db)
  db.setItem=()=>{throw Error('quota')}
  menu.click('Guidance')
  assert.match(menu.panel.actions[1][4],/Storage unavailable.*until you close/)
  assert.equal(db[tourKey],undefined)
  db.setItem=write
  menu.click('Guidance')
  assert.doesNotMatch(menu.panel.actions[1][4],/Storage unavailable/)
  assert.deepEqual(JSON.parse(db[tourKey]).results,JSON.parse(old).results)
  assert.equal(db[ridgeTour],old)
})

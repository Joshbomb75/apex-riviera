import {test} from 'node:test'
import assert from 'node:assert/strict'
import {startTour,points,laps,schedule,next,roadRound,standings,score,restoreTour} from '../src/tour/series.js'
import {DiveGhost} from '../src/tour/trace.js'
import {DiveRace} from '../src/dive/race.js'
import {distance,split,merge} from '../src/dive/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {CanyonRace} from '../src/flight/race.js'
import {createTrack} from '../src/track.js'
import {step} from '../src/session.js'
import {Benchmark} from '../src/benchmark.js'

const memory=()=>({getItem(k){return this[k]},setItem(k,v){this[k]=v}})
const reload=tour=>restoreTour(JSON.parse(JSON.stringify(tour)))
const muted={beep(){}}

test('World Tour ranks all five drivers by points, then countback, then most recent result',()=>{
  const t=startTour()
  t.results=[{order:[3,4,0,1,2]},{order:[4,3,1,2,0]}]
  assert.deepEqual(standings(t).map(d=>d.id),[4,3,1,0,2])
  t.results=[{order:[2,1,0,4,3]},{order:[2,3,0,1,4]}]
  const tie=standings(t).filter(d=>d.id<2)
  assert.equal(tie[0].points,tie[1].points)
  assert.equal(tie[0].id,1,'P2 and P4 outrank two P3 finishes')
  t.results=[{order:[0,1,2,3,4]},{order:[2,1,3,4,0]},{order:[3,1,4,0,2]}]
  assert.equal(standings(t)[0].id,1)
  assert.equal(standings(t)[1].id,3)
  assert.equal(standings(t)[2].id,2)
})

test('World Tour rejects corrupt classifications, hidden round shifts and wrong guidance',()=>{
  const t=startTour()
  t.results=[{course:'azur',assist:null,order:[2,1,0,3,4],times:[105,104,103,null,null]}]
  assert.deepEqual(reload(t),t)
  for(const overrides of [{order:[1,2,2,3,4]},{order:[0,1,2,3]},{order:[2,1,0,3,5]},
    {course:'fjord'},{assist:true},{times:[null,104,103,null,null]},
    {times:[102,104,103,null,null]},{times:[105,null,103,null,null]}]){
    assert.equal(reload({...t,results:[{...t.results[0],...overrides}]}),null)
  }
  assert.equal(reload({...t,version:2}),null)
  assert.equal(reload({...t,results:Array(8).fill(t.results[0])}),null)
})

test('An interrupted seven-round tour reproduces the continuous standings with five-car grids',()=>{
  const t=startTour()
  let resumed=reload(t)
  for(const [i,event] of schedule.entries()){
    const road=event.type==='road'
    const Race={air:CanyonRace,orbit:OrbitRace,dive:DiveRace}[event.type]
    const s=road?roadRound(t,createTrack(null,event.course)):new Race({...event,laps,assist:true})
    assert.equal(next(resumed),event)
    assert.equal(score(t,i,s),false)
    assert.equal((road?s.race:s).cars.length,5)
    const pilot=new Benchmark()
    for(let tick=0;s.finishTime===null&&tick<72000;tick++){
      if(road)s.tick(pilot.control(s),muted)
      else s.tick(step,{throttle:1})
    }
    assert.ok(s.finishTime>0,event.name+' must finish')
    if(!road){
      const wrong=reload(resumed)
      wrong.assist=false
      assert.equal(score(wrong,i,s),false)
    }
    assert.equal(score(t,i,s),true,event.name)
    assert.equal(score(t,i,s),false,'no double points on replay')
    assert.equal(score(resumed,i,s),true)
    resumed=reload(resumed)
    assert.deepEqual(resumed,t)
    assert.deepEqual(standings(resumed),standings(t))
    assert.equal(standings(t).reduce((sum,d)=>sum+d.points,0),(i+1)*points.reduce((a,b)=>a+b))
  }
  assert.equal(next(t),undefined)
  assert.deepEqual(t.results.map(r=>r.course),['azur','summit','dune','canyon','fjord','orbit','dive'])
})

test('Split and merge compare elapsed time from launch across both lines and preserve independent ghosts',()=>{
  const storage=memory(),race=new DiveRace({wet:true,laps:3})
  const ghost=new DiveGhost(race,true,storage)
  let visible=0,crossings=0
  for(let i=0;i<42000&&race.finishTime==null;i++){
    const p=race.player, before=distance(p.s)
    race.tick(step,{throttle:1,pitch:race.lap===2&&before>530&&before<split?-1:0})
    ghost.tick(race)
    ghost.pose(race,true)
    if(race.ghostCar){
      visible++
      assert.ok(Number.isFinite(race.ghostCar.y))
      assert.equal(race.cars.length,5)
    }
    if(before<merge&&distance(p.s)>=merge){
      crossings++
      assert.ok(Math.abs(race.time-ghost.banner.run.start-ghost.banner.run.merge)<step+.0001)
    }
  }
  assert.equal(crossings,3)
  assert.ok(visible>100)
  assert.deepEqual(ghost.runs.map(r=>r.run.route),[1,2,1])
  assert.equal(ghost.runs[1].reference.route,1)
  const previous=ghost.runs.at(-1).reference
  assert.equal(previous.merge,Math.min(...ghost.runs.slice(0,2).map(r=>r.run.merge)))
  assert.match(ghost.report((a,b)=>a+b),/split.*Merge.*Sector vs/)
  ghost.save()
  const loaded=new DiveGhost(race,true,storage)
  assert.deepEqual(loaded.best,ghost.best)
  for(const [cfg,world] of [[{assist:false},true],[{wet:false},true],[{laps:1},true],[{solo:true},true],[{},false]]){
    const fresh=new DiveGhost(new DiveRace({wet:true,laps:3,...cfg}),world,storage)
    assert.equal(fresh.best,undefined)
  }
  storage[ghost.key]=JSON.stringify({...ghost.best,frames:[[0,0]]})
  assert.equal(new DiveGhost(race,true,storage).best,undefined)
})

test('Recovering between the split and merge voids the current reference attempt',()=>{
  const storage=memory(),race=new DiveRace({solo:true})
  const ghost=new DiveGhost(race,false,storage)
  let recovered=false
  for(let i=0;i<18000&&race.finishTime==null;i++){
    race.tick(step,{throttle:1})
    ghost.tick(race)
    if(!recovered&&race.player.s>split+30){recovered=true;race.recover()}
  }
  assert.ok(recovered&&race.finishTime>0)
  assert.equal(ghost.runs.length,0)
  assert.equal(ghost.best,undefined)
})

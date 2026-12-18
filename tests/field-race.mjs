import test from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {Benchmark} from '../src/benchmark.js'
import {Recorder} from '../src/film.js'
import {FlightReplay} from '../src/flight/replay.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import * as station from '../src/orbit/course.js'
import * as strait from '../src/dive/course.js'
import {resetTyres} from '../src/tyres.js'

// Spell out the promised fields independently of the selector.
const events={canyon:CanyonRace,fjord:CanyonRace,orbit:OrbitRace,dive:DiveRace}
const full={throttle:1}
const sound={beep(){}}
const ids=cars=>cars.map(c=>c.id)
const near=(a,b,error=1e-7)=>assert.ok(Math.abs(a-b)<error,a+' vs '+b)

// Start at the actual countdown. The benchmark's four steering decisions
// per second drive the road car. Rivals always use their own controllers.
function complete(s,count){
  const road=!!s.race,world=s.race??s
  const {cars}=world
  const route=s.route??(s.course==='orbit'?station:strait)
  const laps=road?3:1
  const line=road?85:0,length=road?s.track.length:route.length
  const pilot=new Benchmark()
  const tape=road?new Recorder(world):new FlightReplay()
  const grid=Array.from({length:count},(_,i)=>i)
  assert.deepEqual(ids(cars),grid)
  assert.deepEqual(ids(s.order),grid.toReversed())
  assert.equal(s.player,cars[0])
  assert.equal(s.position,count)
  assert.equal(s.totalLaps,laps)
  assert.ok(s.countdown>0)
  if(!road){
    assert.deepEqual(ids(s.road.cars),grid)
    tape.record(s)
  }
  const initial=cars.map(c=>c.s)
  const crossings=cars.map(()=>road?[]:[0])
  const previous=initial.slice()
  const landed=cars.map(()=>null)
  const gates=cars.map(()=>0)
  let closest=Infinity
  const advance=()=>road?s.tick(pilot.control(s),sound):s.tick(step,full)
  for(let i=0;s.countdown>0&&i<5/step;i++)advance()
  assert.ok(s.countdown<=0)
  assert.equal(world.time,0)
  assert.deepEqual(cars.map(c=>c.s),initial)
  for(let tick=1;s.finishTime===null&&tick<=340/step;tick++){
    advance()
    tape.record(world,s.finishTime!==null)
    for(const c of cars){
      const id=c.id
      if(tick<=3/step){
        assert.equal(c.impact,0)
        for(let j=0;j<id;j++){
          const b=cars[j]
          closest=Math.min(closest,Math.hypot(c.s-b.s,c.x-b.x))
        }
        if(tick===3/step)assert.ok(c.speed>15&&c.s>initial[id]+20)
      }
      if(!road){
        if(c.gates!==gates[id]){
          assert.ok(c.air&&c.gates===gates[id]+1)
          gates[id]=c.gates
        }
        if(!c.air&&c.gates&&!landed[id]){
          assert.equal(c.gates,route.gates.length)
          landed[id]=world.time
        }
      }
      const times=crossings[id]
      const mark=line+times.length*length
      if(c.s>=mark){
        assert.ok(previous[id]<mark)
        times.push(world.time-step*(c.s-mark)/(c.s-previous[id]))
      }
      previous[id]=c.s
    }
    // Rebuild the classification from independent crossing times. When
    // the player finishes, cars still racing are ordered by progress.
    if(tick%120===0||s.finishTime!==null){
      const time=c=>crossings[c.id][laps]??Infinity
      const order=cars.slice().sort((a,b)=>time(a)-time(b)||b.s-a.s)
      assert.deepEqual(ids(s.order),ids(order))
      assert.equal(s.position,order.indexOf(s.player)+1)
      assert.equal(s.laps.length,Math.max(0,crossings[0].length-1))
    }
  }
  assert.ok(closest>5.5)
  assert.ok(s.finishTime>0)
  assert.equal(s.lap,laps)
  assert.equal(s.laps.length,laps)
  for(const [i,split] of s.laps.entries()){
    near(split,crossings[0][i+1]-crossings[0][i])
  }
  near(s.finishTime,crossings[0][laps])
  if(road)assert.deepEqual(s.lapValid,[true,true,true])
  for(const c of cars){
    assert.ok(c.s>line+.85*laps*length)
    const time=road?s.results.get(c):c.finishTime
    if(time==null)assert.equal(crossings[c.id][laps],undefined)
    else near(time,crossings[c.id][laps])
    if(!road){
      assert.equal(c.resets,0)
      const at=landed[c.id]
      assert.ok(at>0)
      assert.equal(tape.at(at-step).cars[c.id].air,true)
      assert.equal(tape.at(at).cars[c.id].air,false)
    }
  }
  const flag=s.finishTime,positions=cars.map(c=>c.s)
  for(const t of [tape.end,(tape.start+tape.end)/2,tape.start,Infinity]){
    const frame=tape.at(t)
    assert.deepEqual(ids(frame.cars),grid)
    for(const c of frame.cars){
      assert.ok(Number.isFinite(c.s+c.x+c.speed))
      if(t>=tape.end)near(c.s,positions[c.id],.001)
    }
    if(!road&&t>=tape.end){
      assert.equal(frame.position,s.position)
      assert.equal(frame.finishTime,flag)
    }
  }
  advance()
  assert.equal(s.finishTime,flag)
  assert.deepEqual(cars.map(c=>c.s),positions)
  return {closest,order:ids(s.order),laps:s.laps,flag,positions,landed}
}

// Independently exercise a clean pass and a centred rear tap with the
// remaining drivers still running. Start both tests on the grid straight.
function encounter(s,tap){
  const world=s.race??s
  const [p,rival]=world.cars
  s.countdown=0
  world.time=5
  function place(c,distance,x,speed,gear){
    const chassis=s.road?.cars[c.id]??c
    Object.assign(c,{s:distance,x,speed,gear})
    Object.assign(chassis,{s:distance,x,speed,gear,lane:x})
    resetTyres(chassis)
  }
  place(p,64,tap?-3:3,tap?50:62,tap?3:5)
  place(rival,71,-3,39,2)
  const input={throttle:.25,assist:false,brake:0,steer:0}
  const hits=[0,0]
  for(let i=0;i<1/step;i++){
    const before=[p.impact,rival.impact]
    if(s.race)s.tick(input,sound)
    else s.tick(step,input)
    for(const c of [p,rival]){
      if(c.impact>before[c.id]+.01)hits[c.id]++
    }
  }
  assert.deepEqual(hits,tap?[1,1]:[0,0])
  assert.ok(p.speed>30&&rival.speed>30)
  assert.ok(tap?rival.s>p.s+5.4:p.s>rival.s+5.4)
  assert.equal(s.position,tap?2:1)
}

// Force one bad approach to gate two. Borealis reopens the fork on
// recovery. The other pilots return to their last cleared ring.
function retry(s,deep=false){
  const {player:p}=s
  const route=s.route??(s.course==='orbit'?station:strait)
  const [first,second]=route.gates
  const dive=s.course==='dive'
  const tape=new FlightReplay()
  const approach=deep?{...full,pitch:-1}:full
  while(s.time<35&&p.s<second.s-1)s.tick(step,p.gates?full:approach)
  assert.equal(p.gates,1)
  // Stay inside the ice boundaries but outside the hull clearance.
  // Both Narrows openings are offset from the course centreline.
  if(dive){
    assert.equal(p.route,deep?2:1)
    p.x=deep?second.x2-second.radius2+.3:second.x+second.radius-.3
  }else p.x=second.x+second.radius+2
  for(let i=0;i<10&&!p.resets;i++){
    tape.record(s)
    s.tick(step,full)
  }
  assert.match(s.message,/Missed gate 2/)
  assert.ok(p.air&&p.ghost>0)
  near(p.s,dive?strait.split-92:first.s)
  assert.equal(p.gates,dive?0:1)
  assert.equal(s.recover(),false)
  const cut=s.time
  tape.record(s)
  // From a miss at Arc's crest, fly another 3.8 km from gate one.
  const deadline=s.course==='orbit'?80:60
  while(s.time<deadline&&p.air){
    s.tick(step,full)
    tape.record(s)
  }
  assert.ok(!p.air&&!p.ghost&&s.time>cut)
  assert.equal(p.gates,route.gates.length)
  assert.equal(s.lap,1)
  assert.equal(s.laps.length,0)
  assert.deepEqual(s.cars.map(c=>c.resets),s.cars.map(c=>c.id?0:1))
  assert.ok(tape.at(cut-step).player.s>second.s-2)
  const after=tape.at(cut)
  assert.equal(after.cutTime,cut)
  assert.equal(after.player.resets,1)
  assert.deepEqual(ids(after.cars),ids(s.cars))
  return {cut,land:s.time}
}

for(const course of ['azur','summit','dune',...Object.keys(events)]){
  const GrandPrix=events[course]
  const track=GrandPrix?null:createTrack(null,course)
  for(let cars=GrandPrix?1:2;cars<=(GrandPrix?5:7);cars++){
    const make=()=>GrandPrix?new GrandPrix({course,cars}):new Session(track,false,false,3,cars-1)
    test(course+' '+cars+' grid through flag and replay',t=>{
      const run=complete(make(),cars)
      const recovery=GrandPrix?retry(make()):null
      if(process.env.FIELD_REPORT)t.diagnostic(JSON.stringify({course,cars,...run,recovery}))
    })
    if(course==='dive')test('dive '+cars+' deep miss reopens the fork in the replay',()=>{
      retry(make(),true)
    })
    if(cars>1)test(course+' '+cars+' clean pass and rear tap',()=>{
      encounter(make(),false)
      encounter(make(),true)
    })
  }
}

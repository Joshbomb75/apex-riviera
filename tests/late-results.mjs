import test from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {resetTyres} from '../src/tyres.js'
import {settlePenalties,trackLimits,pits} from '../src/stewards.js'
import {createWeather,weatherAt} from '../src/weather.js'
import {WeekendSession} from '../src/weekend.js'
import {pitSpeed} from '../src/speed.js'

const track=createTrack(null,'azur')
const coast={throttle:0,brake:0,steer:0,digital:true,assist:true}
function approach(gap,wet=false,seconds=1){
  const s=new Session(track,false,wet,3,1,seconds)
  s.countdown=0
  s.start=116
  s.race.time=171
  s.lap=3
  s.completedLaps=2
  s.laps=[55,55]
  for(const c of s.race.cars){
    Object.assign(c,{s:s.finish-(c.id?gap:.1),speed:41,gear:4,x:c.id?0:4})
    resetTyres(c)
  }
  return s
}

function close(s){
  const place=s.position
  for(let i=0;!s.advanceResults();i++)assert.ok(i<1000)
  assert.equal(s.position,place)
  assert.ok(!s.pendingResults)
  assert.ok(s.advanceResults())
}

test('before, same sample, next sample and late arrivals keep physical finish order',()=>{
  for(const [gap,place] of [[.04,2],[.2,1],[.45,1],[25,1]]){
    const s=approach(gap),q=s.race.cars[1]
    s.tick(coast)
    assert.equal(s.position,place)
    assert.equal(!!s.pendingResults,gap>.4)
    close(s)
    assert.equal(s.rawTime(q)<s.rawTime(s.player),place===2)
    if(gap===.45)assert.ok(s.rawTime(q)>s.race.time&&s.rawTime(q)<s.race.time+step)
  }
  const s=approach(.1),[p,q]=s.race.cars
  p.s-=.4
  s.tick(coast)
  assert.ok(s.results.has(q)&&!s.results.has(p))
  const prior=s.rawTime(q)
  s.tick(coast)
  assert.equal(s.rawTime(q),prior)
  assert.equal(s.position,2)
})

test('one real continuation matches the independent crossing without moving the live race',()=>{
  for(const wet of [false,true]){
    const s=approach(25,wet),r=s.race,[p,q]=r.cars
    s.tick(coast)
    const snapshot=()=>structuredClone([r.time,r.cars,r.touches,r.surface])
    const frozen=snapshot()
    assert.equal(s.advanceResults(),false)
    assert.equal(s.rawTime(q),null)
    close(s)
    assert.deepEqual(snapshot(),frozen)
    // Only after verifying isolation, use the original race as a reference.
    Object.assign(p,{pitting:true,pitPhase:'',speed:0})
    let raw
    for(let i=0;i<120;i++){
      const before=q.s,t=r.time
      r.step(step,{})
      r.surface.step(r.cars,step)
      trackLimits(s,step)
      if(q.s>=s.finish){
        raw=t+step*(s.finish-before)/(q.s-before)
        break
      }
    }
    assert.ok(Math.abs(s.rawTime(q)-raw)<1e-10)
    assert.equal(s.results.get(q),s.rawTime(q)+q.penalty)
  }
})

test('solo, default, unreachable and lapped grids require no deferred work',()=>{
  assert.equal(new Session(track,true,false,3,1,1).lateWindow,0)
  for(const [gap,window] of [[25,0],[200,1],[track.length,5]]){
    const s=approach(gap,false,window)
    s.tick(coast)
    assert.ok(!s.pendingResults)
    assert.equal(s.results.size,1)
  }
})

// Constant travel and binary fractions distinguish exact boundaries from
// either side of the line without depending on the accelerations of the AI.
function beam(gaps,seconds){
  const s=new Session(track,false,false,3,gaps.length,seconds)
  const [, ...others]=s.race.cars
  for(const [i,c] of others.entries())c.s=s.finish-gaps[i]
  s.race.step=function(dt){
    this.time+=dt
    for(const c of this.cars)if(!c.pitting)c.s+=4*dt
  }
  return s
}

test('mandatory review chains through ties and the inclusive deadline beyond the extra window',()=>{
  const s=beam([3,2,2,27,27.01],1)
  const [p,a,b,c,d,e]=s.race.cars
  s.race.time=102.5
  s.classify(p,100,3)
  b.penalty=3
  a.penalty=6
  settlePenalties(s,1)
  assert.ok(!s.pendingResults)
  assert.deepEqual(s.order,[p,c,b,a,d,e])
  assert.deepEqual(s.order.map(x=>s.results.get(x)),[103,103,106,109.25,109.25,undefined])
})

test('only an arrival in mandatory time can extend review, even within a shared step',()=>{
  const s=beam([.5,1.5,3,3.01,8],1)
  const [p,a,b,c,d,e]=s.race.cars
  s.race.time=100.25
  s.classify(p,100)
  s.classify(a,97.5,3)
  b.penalty=3
  settlePenalties(s,1)
  close(s)
  assert.deepEqual(s.order,[p,a,c,b,d,e])
  assert.equal(s.rawTime(c),101)
  assert.equal(s.results.get(b),103.625)
  assert.equal(s.rawTime(d),null)
  settlePenalties(s,1)
  assert.equal(s.rawTime(d),null)
})

test('extra times publish together and unresolved rows retain frozen progress',()=>{
  const s=beam([1,3,5,6],1)
  const [p,a,b,c,d]=s.race.cars
  s.race.time=100
  s.classify(p,100)
  const tick=s.race.step
  let steps=0
  s.race.step=function(dt){
    steps++
    tick.call(this,dt)
    this.cars[3].s-=3*dt
  }
  settlePenalties(s,step)
  assert.equal(s.advanceResults(),false)
  assert.ok(steps>0&&steps<=32)
  assert.equal(s.results.size,1)
  close(s)
  assert.equal(s.results.size,3)
  assert.deepEqual(s.order,[p,a,b,c,d])
  assert.equal(steps,120)
})

test('a classified copy cannot block a wet pit exit on the opted-in timeline',()=>{
  for(const penalty of [0,3]){
    let crossing
    for(const ahead of [.2,99]){
      const s=approach(13,true),[p,q]=s.race.cars
      p.s=s.finish+ahead
      s.classify(p,171,penalty)
      Object.assign(q,{speed:16,x:12,pitting:true,pitPhase:'merge',pitServiced:true,pitBase:s.finish-85,pitDecel:9})
      const before=structuredClone(q)
      settlePenalties(s,step)
      close(s)
      assert.deepEqual(q,before)
      assert.ok(s.rawTime(q)>171&&s.rawTime(q)<172)
      if(ahead===99)assert.equal(s.rawTime(q),crossing)
      crossing=s.rawTime(q)
    }
  }
})

test('the live queue and legacy mandatory review keep their original behaviour',()=>{
  for(const window of [0,15]){
    const s=approach(13,true,window),[p,q]=s.race.cars
    const lane={x:12,pitting:true,pitPhase:'merge',pitServiced:true,pitBase:s.finish-85,pitDecel:9}
    Object.assign(p,lane,{s:s.finish+.2,speed:0})
    Object.assign(q,lane,{speed:16})
    s.classify(p,171,3)
    if(window){
      pits(s,step)
      assert.ok(q.speed<16)
    }else{
      settlePenalties(s,step)
      assert.ok(!s.pendingResults)
      assert.equal(s.rawTime(q),null)
    }
  }
})

test('unchanged road flag sample with or without the third warning',()=>{
  for(const prior of [0,2]){
    const s=new Session(track,false,false,3,1,15),[p,q]=s.race.cars
    Object.assign(s,{countdown:0,start:116,lap:3,completedLaps:2,laps:[55,55]})
    s.race.time=171
    function hold(x,n){p.x=x;while(n--)trackLimits(s,step)}
    for(let i=0;i<prior;i++){hold(7.99,10);hold(0,31)}
    Object.assign(p,{s:s.finish-.1,speed:41,gear:4})
    Object.assign(q,{s:s.finish-25,speed:41,x:0})
    hold(7.99,9)
    resetTyres(p)
    resetTyres(q)
    s.tick(coast)
    assert.equal(s.finishPenalty(p),prior?3:0)
    assert.equal(s.position,prior?2:1)
    assert.equal(!!s.pendingResults,!prior)
    close(s)
    assert.ok(Math.abs(s.rawTime(q)-171.57187619611776)<1e-8)
  }
})

test('15 seconds from raw arrival is inclusive and never extends for a late penalty',()=>{
  const s=beam([60,60.01],30)
  const [p,a,b]=s.race.cars
  s.race.time=100
  s.classify(p,100,3)
  a.penalty=3
  settlePenalties(s,1)
  close(s)
  assert.equal(s.rawTime(a),115)
  assert.equal(s.results.get(a),118)
  assert.equal(s.rawTime(b),null)
})

// Verify isolation first, then drive the original field to each crossing.
// This reference uses neither the review generator nor crossedAt().
function checkField(road,wet,gaps,dynamic=false){
  const s=new Session(road,false,wet,3,gaps.length,15),r=s.race
  Object.assign(s,{countdown:0,start:116,lap:3,completedLaps:2,laps:[55,55]})
  r.time=171
  if(dynamic){
    r.enableDamage()
    r.enableWeather()
    r.surface.enableWeather(createWeather(road.id,120,3))
    r.surface.time=171
  }
  for(const c of r.cars){
    Object.assign(c,{s:s.finish-(c.id?gaps[c.id-1]:.1),speed:41,gear:4,x:0})
    if(dynamic&&c.id===1)c.speed=10
    resetTyres(c)
  }
  r.cars[2].penalty=3
  s.tick(coast)
  const snapshot=()=>structuredClone([r.time,r.cars,r.surface,r.touches,s.laps,s.previousS])
  const frozen=snapshot()
  close(s)
  assert.deepEqual(snapshot(),frozen)
  assert.equal(s.results.size,r.cars.length)
  const park=c=>Object.assign(c,{pitting:true,pitPhase:'',speed:0})
  park(s.player)
  const active=new Set(r.cars.slice(1))
  const officials={race:r,track:road,results:new Map(),solo:false}
  for(let i=0;i<1800&&active.size;i++){
    const before=r.cars.map(c=>c.s),t=r.time
    r.step(step,{})
    r.surface.step(r.cars,step)
    trackLimits(officials,step)
    for(const c of active){
      if(c.s<s.finish)continue
      const start=before[c.id]
      const raw=t+step*(s.finish-start)/(c.s-start)
      assert.ok(raw<=s.rawTime(s.player)+15)
      assert.ok(Math.abs(s.rawTime(c)-raw)<1e-9,road.id+' driver '+c.id)
      assert.equal(s.finishPenalty(c),c.penalty)
      assert.equal(s.results.get(c),s.rawTime(c)+c.penalty)
      active.delete(c)
      park(c)
    }
  }
  assert.equal(active.size,0)
  if(dynamic)assert.ok(r.cars[2].wingDamage>0)
}

test('every timed driver matches an independent seven-car run on each road',()=>{
  for(const id of ['azur','summit','dune']){
    const road=createTrack(null,id)
    for(const wet of [false,true]){
      checkField(road,wet,[25,55,95,135,180,250])
      checkField(road,wet,[45,100,160,240,315,380])
    }
  }
})

test('real contact and wing damage continue on a changing surface',()=>{
  checkField(track,false,[25,31],true)
})

test('real service, queue and limiter survive removal of classified copies',()=>{
  const s=new Session(track,false,true,3,2,15),r=s.race,[p,a,b]=r.cars
  r.time=171
  p.s=s.finish+.2
  s.classify(p,171)
  for(const c of [a,b]){
    const base=s.finish-85
    Object.assign(c,{speed:0,s:base+(c===a?20:12),x:14.5,pitting:true,pitBase:base,
      pitPhase:c===a?'service':'queue',pitServiced:false,pitDecel:9,replacement:'Wet'})
  }
  const frozen=structuredClone(r.cars)
  settlePenalties(s,step)
  close(s)
  assert.deepEqual(r.cars,frozen)
  // Run the actual lane with every finished driver parked far beyond it.
  p.s=s.finish+99
  let waited=false,limited=false
  for(let i=0;i<1800&&b.s<s.finish;i++){
    const before=r.cars.map(c=>c.s)
    pits(s,step)
    if(a.serviceLeft>1&&b.pitPhase==='queue')waited=true
    if(b.speed===pitSpeed)limited=true
    for(const c of [a,b]){
      if(c.s<s.finish||before[c.id]>=s.finish)continue
      assert.equal(c.stops,1)
      const raw=171+step*(i+(s.finish-before[c.id])/(c.s-before[c.id]))
      assert.ok(Math.abs(raw-s.rawTime(c))<1e-9)
      c.s=s.finish+99
      c.pitting=false
    }
  }
  assert.ok(waited&&limited)
  assert.ok(s.rawTime(b)>s.rawTime(a)&&s.rawTime(a)>171)
  assert.ok(b.s>=s.finish)
})

// These sessions never change the time or position already awarded to the driver.
test('standalone Weekend finishes cover laps, changing surfaces and an independent crossing clock',()=>{
  for(const total of [3,9])for(const condition of ['dry','wet','changing']){
    const dynamic=condition==='changing'
    const s=new WeekendSession(track,condition==='wet','race',undefined,total,{dynamic,lateWindow:15})
    const r=s.race
    assert.equal(s.lateWindow,15)
    const t=dynamic?s.weather.duration*.24-.6:total*57
    r.time=t
    r.surface.time=t
    if(dynamic)weatherAt(s.weather,t)
    Object.assign(s,{countdown:0,start:t-51,lap:total,completedLaps:total-1,laps:Array(total-1).fill(55)})
    for(const c of r.cars){
      Object.assign(c,{s:s.finish-[.1,25,8,95,155,219,track.length+.1][c.id],speed:41,gear:4,x:0})
      resetTyres(c)
    }
    r.cars[2].penalty=3
    s.tick(coast)
    assert.ok(s.pendingResults)
    const snapshot=()=>structuredClone([r.time,r.cars,r.surface,r.touches,s.laps,s.weather,s.previousS])
    const frozen=snapshot()
    close(s)
    assert.deepEqual(snapshot(),frozen)
    assert.equal(s.results.size,6)
    assert.equal(s.rawTime(r.cars[6]),null)
    assert.ok(s.rawTime(r.cars[2])<s.rawTime(r.cars[1]))
    assert.ok(s.order.indexOf(r.cars[1])<s.order.indexOf(r.cars[2]))
    assert.equal(s.position,1)
    if(dynamic)assert.equal(s.weather.rain,0)
    const park=c=>Object.assign(c,{pitting:true,speed:0,pitPhase:''})
    const pending=new Set(r.cars.slice(1))
    park(s.player)
    const officials={race:r,track,results:new Map(),solo:false}
    // Only still-racing cars use the lane. Parked replay copies have no
    // physical position in it or service state for the live pit routine.
    const lane=Object.create(s)
    lane.race=Object.create(r)
    for(let n=0;n<1800;n++){
      const before=r.cars.map(c=>c.s),start=r.time
      lane.race.cars=[...pending]
      pits(lane,step)
      r.step(step,{})
      r.surface.step(r.cars,step)
      trackLimits(officials,step)
      for(const c of pending)if(c.s>=s.finish){
        const raw=start+step*(s.finish-before[c.id])/(c.s-before[c.id])
        assert.ok(Math.abs(s.rawTime(c)-raw)<1e-9)
        assert.equal(s.finishPenalty(c),c.penalty)
        pending.delete(c)
        park(c)
      }
      if(pending.size===1&&r.time>t+3)break
    }
    assert.deepEqual([...pending].map(c=>c.id),[6])
    if(dynamic)assert.ok(r.surface.weather.rain>0)
  }
})

test('Weekends preserve original timing around active pit traffic, outstanding approaches and scored rounds',()=>{
  const run=(type,window)=>{
    const s=new WeekendSession(track,true,'race',undefined,9,{lateWindow:window})
    s.race.time=171
    const [p,q,b,...rest]=s.race.cars
    for(const c of rest){c.s=s.finish+120;s.classify(c,169)}
    p.s=s.finish+.2
    s.classify(p,171,3)
    const lane={x:12,pitting:true,pitPhase:'merge',pitServiced:true,pitBase:s.finish-85,pitDecel:9}
    Object.assign(q,{s:s.finish-13,speed:16})
    Object.assign(b,{s:s.finish-215,speed:41})
    if(type==='merge'){
      Object.assign(p,lane,{speed:0})
      Object.assign(q,lane)
    }else if(type==='entry'){
      b.s=(s.totalLaps-1)*track.length-166
      b.pitRequested=true
    }else s.round=0
    const cars=structuredClone(s.race.cars)
    settlePenalties(s,step)
    assert.equal(s.lateWindow,0)
    assert.ok(!s.pendingResults)
    assert.deepEqual(s.race.cars,cars)
    if(type==='merge')assert.equal(s.rawTime(q),null)
    return [s.position,s.order.map(c=>[c.id,s.rawTime(c),s.finishPenalty(c)])]
  }
  for(const type of ['merge','entry','championship'])assert.deepEqual(run(type,15),run(type,0))
  for(const stage of ['qualifying','practice']){
    const s=new WeekendSession(track,false,stage,undefined,3,{lateWindow:15})
    assert.equal(s.lateWindow,0)
  }
  assert.equal(new WeekendSession(track,false,'race').lateWindow,0)
})

test('a standalone Weekend preserves the compulsory penalty review before any extra arrival',()=>{
  for(const total of [3,9])for(const dynamic of [false,true]){
    const atFlag=lateWindow=>{
      const s=new WeekendSession(track,false,'race',undefined,total,{dynamic,lateWindow})
      const r=s.race,p=s.player
      const t=total*58
      Object.assign(s,{countdown:0,start:t-54,lap:total,completedLaps:total-1,laps:Array(total-1).fill(55)})
      r.time=r.surface.time=t
      if(dynamic)weatherAt(s.weather,t)
      const hold=(x,n)=>{p.x=x;while(n--)trackLimits(s,step)}
      for(let i=0;i<2;i++){hold(7.99,10);hold(0,31)}
      for(const c of r.cars){
        Object.assign(c,{s:s.finish-[.1,25,8,95,155,219,315][c.id],speed:41,gear:4,x:0})
        resetTyres(c)
      }
      r.cars[2].penalty=3
      hold(7.99,9)
      s.tick(coast)
      assert.equal(s.finishPenalty(p),3)
      assert.ok(s.results.size>2&&s.results.size<r.cars.length)
      const mandatory=structuredClone([s.position,s.finishTime,r.cars.map(c=>[s.rawTime(c),s.finishPenalty(c)])])
      const frozen=()=>structuredClone([r.time,r.cars,r.surface,r.touches,s.weather,s.laps,s.previousS])
      const before=frozen()
      assert.equal(!!s.pendingResults,!!lateWindow)
      close(s)
      assert.deepEqual(frozen(),before)
      if(lateWindow)assert.equal(s.results.size,7)
      return mandatory
    }
    assert.deepEqual(atFlag(15),atFlag(0))
  }
})

test('Weekend timing holds for a trailer before the final pit straight',()=>{
  for(const offset of [-.1,0,.1]){
    const s=new WeekendSession(track,false,'race',undefined,3,{lateWindow:15})
    const [p,q,trailer,...others]=s.race.cars
    s.race.time=171
    for(const c of [p,...others]){c.s=s.finish+300;s.classify(c,171)}
    Object.assign(q,{s:s.finish-25,speed:41,gear:4,x:0})
    resetTyres(q)
    trailer.s=2*track.length+offset
    settlePenalties(s,step)
    assert.equal(!!s.pendingResults,offset>=0)
    close(s)
    assert.equal(s.rawTime(trailer),null)
    assert.equal(s.rawTime(q)!==null,offset>=0)
  }
})

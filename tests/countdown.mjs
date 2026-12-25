import test from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {WeekendSession} from '../src/weekend.js'
import {gridSignal,gridTone,gridDelta} from '../src/countdown.js'
import {createTrack} from '../src/track.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'

const events={canyon:CanyonRace,fjord:CanyonRace,orbit:OrbitRace,dive:DiveRace}
const throttle={throttle:1,steer:0,brake:0,assist:true,digital:true}
const position=c=>[c.s,c.x,c.speed]

// The 4.11.4 reference holds the roads through tick 475 and the other
// circuits through 360. Do not steal a tick to absorb rounding error.
function start(r){
  const world=r.race??r,road=!!r.race,release=road?475:360
  const initial=world.cars.map(position),tones=[],gantry=[]
  const moved=world.cars.map(()=>0)
  let tick=0
  if(road)r.track.setLights=value=>gantry.push([tick,value])
  const sound={mix:{volume:1,beep:go=>tones.push([tick,go])}}
  assert.equal(r.countdown,road?3.95:3)
  for(;tick<=release+87;tick++){
    if(tick){
      if(road)r.tick(throttle,sound.mix)
      else r.tick(step,throttle)
    }
    if(!road)gridTone(sound,r,1)
    const offset=tick-release
    const expected=offset< -360?'SET':offset< -240?'3':offset< -120?'2':offset<0?'1':offset<87?'GO':''
    assert.equal(road?r.signal:gridSignal(r),expected,'tick '+tick)
    assert.equal(r.countdown<=0,offset>=0)
    assert.equal(world.time>0,offset>0)
    for(const c of world.cars){
      if(offset<=0)assert.deepEqual(position(c),initial[c.id])
      if(!moved[c.id]&&c.s>initial[c.id][0])moved[c.id]=offset
    }
  }
  assert.deepEqual(tones,[[release-360,false],[release-240,false],[release-120,false],[release,true]])
  if(road)assert.deepEqual(gantry,[[115,'3'],[235,'2'],[355,'1'],[475,'GO'],[562,'']])
  // Retain the individual driver's reaction times after simultaneous release.
  assert.deepEqual(moved,[1,15,17,20,17,23,18].slice(0,moved.length))
}

for(const course of ['azur','summit','dune',...Object.keys(events)]){
  test(course+' holds every grid at full throttle and gives three one-second cues before green',()=>{
    const Race=events[course]
    if(Race){
      for(let cars=1;cars<=5;cars++)start(new Race({course,cars,solo:cars===1,wet:cars%2===0}))
    }else{
      const track=createTrack(null,course)
      for(let cars=2;cars<=7;cars++)start(new Session(track,false,cars%2===0,3,cars-1))
      start(new Session(track,true))
      start(new WeekendSession(track,true,'practice'))
      start(new WeekendSession(track,false,'race',[1,0,2,3,4,5,6]))
    }
  })
}

test('slow frames keep grid time, long stalls cannot skip a cue or spend the backlog driving',()=>{
  for(const r of [new Session(createTrack(null,'azur')),new CanyonRace(),new OrbitRace(),new DiveRace()]){
    const road=!!r.race,world=r.race??r
    let acc=0
    const frame=elapsed=>{
      acc+=gridDelta(r,elapsed,Math.min(elapsed,.125),acc,step)
      while(acc>=step){
        if(road)r.tick(throttle,{beep(){}})
        else r.tick(step,throttle)
        acc-=step
      }
      return gridSignal(r)
    }
    if(road)assert.equal(frame(3),'3')
    for(const dt of [.05,.25,.2,.25,.2])assert.equal(frame(dt),'3')
    assert.equal(frame(.05),'2')
    assert.equal(frame(4),'1')
    assert.equal(frame(4),'GO')
    assert.equal(world.time,0)
    assert.equal(gridDelta(r,4,.125,acc,step),.125)
  }
})

test('uneven sub-300 ms frames show every light on the first display frame after its deadline',()=>{
  for(const r of [new Session(createTrack(null,'azur')),new OrbitRace()]){
    const road=!!r.race,frames=[240,50,185,280,40,31,125]
    let acc=0,elapsed=0
    const seen=[]
    for(let i=0;i<50&&r.countdown>0;i++){
      const ms=frames[i%frames.length],before=gridSignal(r)
      elapsed+=ms
      acc+=gridDelta(r,ms/1000,Math.min(ms/1000,.125),acc,step)
      while(acc>=step){
        if(road)r.tick(throttle,{beep(){}})
        else r.tick(step,throttle)
        acc-=step
      }
      if(before!==gridSignal(r)){
        const due=(road?115000/120:1000)+seen.length*1000
        assert.ok(elapsed-ms<due&&elapsed>=due,'late or early '+gridSignal(r))
        seen.push(gridSignal(r))
      }
    }
    assert.deepEqual(seen,road?['3','2','1','GO']:['2','1','GO'])
  }
})

test('a muted beat is consumed, a restart is distinct and a replay or flying start is silent',()=>{
  const beats=[]
  const sound={mix:{volume:1,beep:go=>beats.push(go)}}
  const r={countdown:3,time:0}
  gridTone(sound,r,0)
  gridTone(sound,r,1)
  assert.deepEqual(beats,[])
  r.countdown=2
  gridTone(sound,r,1)
  gridTone(sound,r,1)
  r.countdown=1
  gridTone(sound,r,0)
  r.countdown=0
  gridTone(sound,r,1)
  gridTone(sound,r,1)
  assert.deepEqual(beats,[false,true])
  gridTone(sound,{countdown:0,time:0},1)
  gridTone(sound,{countdown:3,time:0,replay:true},1)
  assert.equal(beats.length,2)
  gridTone(sound,{countdown:3,time:0},1)
  assert.deepEqual(beats,[false,true,false])
})

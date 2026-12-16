import test from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {WeekendSession} from '../src/weekend.js'
import {gridSignal,gridTone} from '../src/countdown.js'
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

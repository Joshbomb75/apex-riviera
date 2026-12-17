import test from 'node:test'
import assert from 'node:assert/strict'
import {approachBlend,approachCue,eventKey} from '../src/flight/approach.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace,diveCue} from '../src/dive/race.js'
import {burnCue} from '../src/orbit/hud.js'
import * as orbit from '../src/orbit/course.js'
import * as dive from '../src/dive/course.js'
import {DiveGhost} from '../src/tour/trace.js'
import {score} from '../src/tour/series.js'
import {step} from '../src/session.js'

const full={throttle:1}
const courses=['canyon','fjord','orbit','dive','deep']
function setup(course,approach,wet=false){
  const Race=course==='orbit'?OrbitRace:course==='dive'||course==='deep'?DiveRace:CanyonRace
  const race=new Race({course,solo:true,assist:false,approach,wet})
  const route=race.route??(course==='orbit'?orbit:dive)
  const cue=()=>approachCue(race,race.player.s,route.gates,race.route?route.touchdown:route.landing,'Pilot')
  return {race,route,cue,p:race.player}
}

// Run from the grid using only the driver's controls. For flight, track a
// point half a second ahead. For jets/fins, read the Direct instruments at
// 150 ms intervals and apply the correction with another 150 ms of delay.
function run(course,approach,wet=false,override=false){
  const {race,route,cue,p}=setup(course,approach,wet)
  const queue=[]
  let input=full,entry,warning=false,overrideSeen=false
  // Include the full 871 m approach, capture and handover on Arc.
  const limit=course==='orbit'?70:55
  for(let i=0;i<limit/step&&!p.resets;i++){
    if(p.gates===route.gates.length){
      if(!p.air)break
      if(!entry)entry={...p}
      const alert=cue()
      if(approach==='manual'||p.capture)assert.equal(alert,null)
      else {
        assert.ok(alert?.label.includes(approach))
        warning||=alert.warn
        overrideSeen||=alert.guide==='Stick override'
      }
      input=override?{throttle:1,steer:1,pitch:1}:full
    }else if(race.route){
      if(!p.air)input=full
      else {
        const aim=route.reference(p.s+.5*p.speed)
        input={throttle:1,steer:2*(aim.x-p.x)/19,pitch:(2*(aim.y-p.y)+1.6)/14}
      }
    }else if(i%18===0){
      let {steer,pitch,brake,coast}=!p.air?{}:course==='orbit'?burnCue(p):diveCue(p)
      if(course==='deep'&&p.s>dive.split-26&&p.s<dive.split)pitch=-1
      input={steer,pitch,throttle:+(!coast&&!brake),brake:+!!brake}
    }
    if(race.route)race.tick(step,input)
    else {
      queue.push(input)
      race.tick(step,queue.length>18?queue.shift():full)
    }
    if(!entry&&p.gates<route.gates.length)assert.equal(cue(),null)
  }
  assert.ok(entry,'Direct pilot reached final gate')
  if(p.resets&&race.course!=='dive'&&approach!=='manual'){
    assert.ok(p.ghost>0&&p.air&&race.message,'Aerial retry retains the failure reason')
    const retry=cue()
    assert.ok(retry?.label.includes(approach)&&retry.guide,'Guidance resumes immediately on retry')
  }else assert.equal(cue(),null)
  return {entry,p,warning,overrideSeen}
}

for(const course of courses){
  test(course+' eases Direct controls onto the surface only after scoring all gates',()=>{
    const manual=run(course,'manual'),cues=run(course,'cues'),aided=run(course,'assist')
    assert.deepEqual(aided.entry,manual.entry)
    assert.deepEqual(cues.p,manual.p)
    assert.ok(manual.p.resets>0,'no correction after releasing controls')
    assert.equal(aided.p.resets,0)
    assert.equal(aided.warning,false)
    assert.ok(!aided.p.air&&!aided.p.aided&&Math.abs(aided.p.x)<1)
    if(course==='orbit')assert.ok(Math.abs(aided.p.speed-52)<.5)
    if(course==='deep'||course==='dive'){
      assert.equal(aided.p.route,course==='deep'?2:1)
      assert.equal(aided.p.wetTyres,1)
    }
    if(course==='canyon'||course==='fjord'){
      const wet=run(course,'assist',true)
      assert.equal(wet.p.resets,0)
      assert.ok(wet.p.sink>0&&wet.p.sink<5&&!wet.warning)
    }
  })
  test(course+' allows a deliberate override to miss the approach',()=>{
    const {p,overrideSeen}=run(course,'assist',false,true)
    assert.ok(overrideSeen&&p.resets===1)
  })
}

test('No gate credit by proximity, gradual engagement and independent stick authority',()=>{
  const {race,route,p,cue}=setup('canyon','assist')
  const start=route.gates.at(-1).s,end=route.landing
  const at=(s,steer=0,pitch=0)=>approachBlend(race,p,s,route.gates,end,{steer,pitch})
  p.air=true
  p.s=end
  assert.equal(at(end),null)
  assert.equal(cue(),null)
  p.gates=route.gates.length
  assert.equal(at(start-1),null)
  assert.equal(at(start).x,0)
  assert.equal(at(start+(end-start)/8).x,.5)
  assert.equal(at(end,1).x,0)
  assert.equal(at(end,1).y,1)
  assert.equal(at(end,0,-1).y,0)
  p.vertical=-9
  assert.equal(cue().warn,true)
})

test('PBs separate assistance without losing older records or pre-merge ghosts',()=>{
  const config={course:'fjord',solo:true,wet:true,assist:false,laps:3}
  assert.equal(eventKey(config),'fjord-1013')
  assert.equal(eventKey({...config,approach:'cues'}),'fjord-1013')
  assert.equal(eventKey({...config,approach:'assist'}),'fjord-1013-land')
  assert.equal(eventKey({...config,approach:'assist',assist:true}),'fjord-1113')
  const ghost=approach=>new DiveGhost(setup('dive',approach).race,false,{getItem:()=>null})
  assert.equal(ghost('assist').key,ghost('manual').key)
  for(const Race of [CanyonRace,OrbitRace,DiveRace]){
    assert.equal(new Race({assist:false,approach:'invalid'}).approach,'manual')
    assert.equal(new Race({assist:false}).approach,'manual')
    assert.equal(new Race({assist:true,approach:'assist'}).approach,'manual')
  }
})

test('World Tour cannot score a standalone Direct run with approach assistance',()=>{
  const tour={assist:false,results:[{},{},{}]}
  const cars=Array.from({length:5},(_,id)=>({id,finishTime:140+id}))
  const race={course:'canyon',totalLaps:3,laps:[48,46,46],lap:3,finishTime:140,wet:false,
    cars,order:cars,player:cars[0],assist:false,approach:'assist'}
  assert.equal(score(tour,3,race),false)
  assert.equal(score(tour,3,{...race,approach:'manual'}),true)
})

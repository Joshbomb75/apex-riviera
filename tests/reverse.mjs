import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/physics.js'
import {Session, step} from '../src/session.js'
import {Recorder} from '../src/film.js'
import {createTrack} from '../src/track.js'

const pad = {length:2000, width:15, curvature:()=>0}
const idle = {steer:0, throttle:0, brake:0}
const down = {manual:true, shift:-1}
const up = {manual:true, shift:1}
function rig(track=pad, wet=false) {
  const race = new Race(track,0,wet)
  const p = race.cars[0]
  p.x = 0
  return {race,p,run(ticks,input={}) {
    for(let i=0;i<ticks;i++)race.step(step,{...idle,...input})
  }}
}

test('manual reverse rejects rolling shifts, drives the rear wheels backwards and brakes to first',()=>{
  const {race,p,run} = rig()
  Object.assign(p,{speed:4,beta:Math.PI/2,heading:-Math.PI/2})
  run(1,down)
  assert.ok(p.gear===1 && p.shiftDenied>0, 'sideways speed must count')
  race.recover()
  run(100,{manual:true,brake:1})
  Object.assign(p,{energy:.45,drs:true,eligible:true,qualified:true,deploying:true})
  run(1,down)
  assert.equal(p.gear,-1)
  const film = new Recorder(race)
  for(let i=0;i<300;i++){
    run(1,{manual:true,throttle:1,deploy:true})
    assert.ok(p.speed>=0 && p.speed<=8)
    film.record(race)
  }
  assert.ok(p.s < -10 && p.speed===8 && p.omegaFL<0 && p.omegaRR<0)
  assert.ok(!p.oversteer && !p.eligible && !p.qualified && !p.deploying && !p.drs)
  const replay = film.at(film.end-.1).cars[0]
  assert.ok(replay.gear===-1 && replay.omegaRR<0 && replay.speed===8)
  run(1,up)
  assert.ok(p.gear===-1 && p.shiftDenied>0)
  run(100,{manual:true,brake:1,deploy:true})
  assert.equal(p.energy,.45)
  assert.equal(p.speed,0)
  run(1,up)
  assert.equal(p.gear,1)
  const s = p.s
  run(90,{manual:true,throttle:1})
  assert.ok(p.s>s+1 && p.omegaRR>0)
})

test('automatic needs a distinct pedal release at rest and stops before driving forward',()=>{
  const {p,run} = rig()
  run(120,{throttle:1})
  run(15,{brake:1})
  run(12)
  run(200,{brake:1})
  assert.ok(!p.speed && p.gear===1 && !p.reverseReady)
  run(5,{brake:.12})
  run(30,{brake:1})
  assert.equal(p.gear,1)
  run(1,{brake:.02})
  assert.ok(p.reverseReady)
  run(1,{throttle:.3})
  assert.ok(!p.reverseReady)
  run(60,{brake:1})
  assert.equal(p.gear,1)
  run(5)
  const stopped = p.s
  run(160,{brake:.85})
  assert.ok(p.s<stopped-1 && p.gear===-1 && !p.reverseReady)
  run(1,{throttle:1})
  assert.ok(p.speed>1 && p.gear===-1)
  run(100,{throttle:1})
  assert.ok(p.speed>1 && p.gear===1 && Math.cos(p.heading)>.99)
})

test('backing from a nose-first wall stop steers away on either side, with or without assists',()=>{
  const summit = createTrack(null,'summit')
  for(const [track,station,assist,control] of [
    [pad,0,false,{digital:true}],[summit,1536,true,{wheel:true}],[summit,3090,false,{}]
  ])for(const side of [-1,1]){
    const {race,p,run} = rig(track,assist)
    const yaw = side*2.5*Math.PI
    Object.assign(p,{s:station,yaw,heading:yaw,x:side*5,speed:6})
    run(70,{throttle:1})
    assert.ok(p.speed<.25 && side*p.x>6)
    const x = p.x
    run(12,{brake:1})
    run(5)
    run(158,{brake:1,steer:side,assist,...control})
    assert.ok(p.gear===-1 && side*(x-p.x)>3)
    assert.ok(side*(yaw-p.yaw)>.2 && Math.abs(yaw-p.yaw)<1)
    assert.ok(p.steer*side>.3 && p.yawRate*side<0)
    assert.ok(race.recover())
    assert.ok(p.gear===1 && !p.speed && !p.reverseHeld && !p.reverseReady)
  }
})

test('the same grade helps or opposes backing according to body orientation',()=>{
  const hill = {...pad,sample:()=>({forward:{y:.12},right:{y:0}})}
  function drive(yaw) {
    const {p,run} = rig(hill)
    Object.assign(p,{yaw,heading:yaw})
    run(1,down)
    run(120,{manual:true,throttle:1})
    const speed = p.speed
    assert.ok(p.s*Math.cos(yaw)<-1)
    run(600,{manual:true})
    assert.equal(p.speed,0)
    return speed
  }
  assert.ok(drive(0)>drive(Math.PI)+1)
})

test('a rear impact in reverse pushes the car clear without launching it backwards',()=>{
  const race = new Race(pad,1)
  const [p,q] = race.cars
  race.step(step,{...idle,...down})
  Object.assign(q,{x:p.x,s:p.s-5.5,speed:60})
  const start = p.s
  for(let i=0;i<15;i++){
    race.step(step,{...idle,manual:true})
    assert.ok(p.gear===-1 && p.speed===0 && Math.cos(p.heading)<-.99)
  }
  assert.ok(p.impact>0 && p.s>start)
})

function session(solo) {
  const s = new Session(pad,solo,false,3,0)
  const run = (ticks,input={})=>{
    for(let i=0;i<ticks;i++)s.tick({...idle,...input},{beep(){}})
  }
  return {s,p:s.player,run}
}

test('start lights block both selectors and pit control cannot engage or arm reverse',()=>{
  const {s,p,run} = session(false)
  run(2,down)
  run(20,{brake:1})
  run(20)
  run(20,{brake:1})
  assert.ok(p.gear===1 && !p.reverseReady && !p.reverseHeld && !p.s)
  s.countdown=0
  s.start=0
  const gate = pad.length-165
  p.s=gate-1
  assert.ok(s.requestPit())
  run(1,down)
  p.s=gate+.5
  run(100,{manual:true,throttle:1})
  assert.ok(p.s<gate && !p.pitting && p.pitRequested)
  run(80,{manual:true,brake:1})
  run(1,up)
  run(100,{manual:true,throttle:1})
  assert.ok(p.pitting)
  for(let i=0;i<2400 && p.pitPhase!=='service';i++)run(1)
  assert.equal(p.pitPhase,'service')
  run(1,down)
  run(20,{brake:1})
  run(20)
  run(20,{brake:1})
  assert.ok(p.gear===1 && !p.reverseHeld && !p.reverseReady && !p.speed)
  assert.equal(s.recover(),false)
})

test('reverse before the first timing gantry leaves the unstarted lap clean',()=>{
  const {s,p,run} = session(true)
  s.countdown=0
  run(1,down)
  run(120,{manual:true,throttle:1})
  assert.ok(p.s<0 && p.gear===-1)
  assert.equal(s.start,null)
  assert.equal(p.invalidLap,false)
  run(80,{manual:true,brake:1})
  run(1,up)
  run(600,{throttle:1})
  assert.ok(s.start!==null && !p.invalidLap && s.lap===1)
})

test('reversing and recrossing the timing line preserves the next lap without duplicating the first',()=>{
  const {s,p,run} = session(true)
  s.countdown=0
  s.start=0
  s.race.time=45
  const line = pad.length+85
  p.s=line-1
  run(70,{throttle:1})
  assert.ok(p.s>line && s.lap===2)
  const first = s.bestLap
  run(70,{brake:1})
  run(10)
  run(160,{brake:1})
  assert.ok(p.s<line && !p.invalidLap && s.lap===2)
  run(200,{throttle:1})
  assert.ok(p.s>line && s.lap===2 && s.laps.length===1)
  assert.equal(s.bestLap,first)
  s.race.time+=first
  p.s=line+pad.length-1
  run(20,{throttle:1})
  assert.deepEqual(s.lapValid,[true,true])
  assert.equal(s.bestLap,first)
})

test('a spun car crossing in the race direction counts once regardless of gear',()=>{
  const {s,p,run} = session(true)
  s.countdown=0
  s.start=0
  s.race.time=45
  Object.assign(p,{s:pad.length+84, yaw:Math.PI,heading:Math.PI})
  run(1,down)
  run(140,{manual:true,throttle:1})
  assert.deepEqual(s.lapValid,[true])
  assert.ok(s.lap===2 && !p.invalidLap && s.bestLap===s.laps[0])
})

test('a stopped driver pushed in R keeps the timed lap when they reverse under power',()=>{
  const track=createTrack(null,'azur')
  for(const side of [-1,1])for(const wait of [0,1,120]){
    const s=new Session(track,false,false,3,1)
    const [p,q]=s.race.cars
    s.countdown=0
    s.start=0
    s.race.time=2
    Object.assign(p,{s:115,x:0})
    Object.assign(q,{s:150,x:0})
    s.tick({...idle,...down})
    assert.equal(p.gear,-1)
    if(wait){
      s.tick({...idle,manual:true,throttle:1})
      for(let i=0;i<wait;i++)s.tick({...idle,manual:true})
      assert.equal(p.speed,0)
    }
    const heading=side>0?Math.PI:0
    Object.assign(q,{s:p.s+5.5*side,x:p.x,speed:60,yaw:heading,heading})
    for(let i=0;i<30;i++)s.tick({...idle,manual:true})
    assert.ok(p.impact>0&&side*(p.s-115)<-.1)
    assert.equal(p.invalidLap,false)
    for(let i=0;i<30;i++)s.tick({...idle,manual:true,throttle:1})
    assert.equal(p.invalidLap,false)
    assert.equal(s.lapReason,'')
    assert.equal(p.penalty,0)
  }
})

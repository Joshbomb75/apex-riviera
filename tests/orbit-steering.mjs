import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {flightInput} from '../src/flight/event.js'
import {FlightReplay} from '../src/flight/replay.js'
import {dock,flightBends,gates,turnIn,turnOut} from '../src/orbit/course.js'
import {burnCue} from '../src/orbit/hud.js'
import {orbitalPanel} from '../src/orbit/instruments.js'
import {createOrbitalKit} from '../src/orbit/kit.js'
import {OrbitRace} from '../src/orbit/race.js'
import {ports} from '../src/orbit/systems.js'
import {step} from '../src/session.js'

function launch(approach='manual'){
  const r=new OrbitRace({solo:true,assist:false,approach})
  r.countdown=0
  for(let i=0;i<15/step&&!r.player.air;i++)r.tick(step,{throttle:1})
  assert.ok(r.player.air)
  return r
}

test('stick alone bends the flight path proportionally at racing speed',()=>{
  function pass(steer,approach){
    const r=launch(approach),p=r.player
    for(let i=0;i<1/step;i++)r.tick(step,{steer})
    assert.ok(!p.thrust&&!p.reverse&&!p.jetY&&!p.resets)
    return p
  }
  const coast=pass(0)
  for(const side of [-1,1]){
    const half=pass(side*.5),full=pass(side)
    assert.deepEqual(pass(side,'cues'),full)
    assert.ok(side*(full.vx-coast.vx)>25&&side*(full.heading-coast.heading)>.3)
    assert.ok(side*(full.x-coast.x)>12)
    assert.ok(Math.abs((half.x-coast.x)/(full.x-coast.x)-.5)<.01)
    assert.ok(Math.abs(full.jetX-2*half.jetX)<.001)
    // The station itself rotates, so speed relative to it can vary slightly.
    assert.ok(Math.abs(full.speed-coast.speed)<.005)
  }
})

test('releasing the stick keeps acquired drift until the pilot countersteers',()=>{
  const r=launch(),p=r.player
  for(let i=0;i<60;i++)r.tick(step,{steer:1})
  const x=p.x,vx=p.vx
  for(let i=0;i<60;i++)r.tick(step)
  assert.ok(!p.jetX&&!p.reverse&&!p.thrust)
  assert.ok(p.x>x+5&&Math.abs(p.vx-vx)<.3)
  for(let i=0;i<60;i++)r.tick(step,{steer:-1})
  assert.ok(p.jetX<0&&Math.abs(p.vx)<2)
})

test('squeezing and releasing each trigger mid-turn affects speed independently of steering and pitch',()=>{
  const r=launch(),p=r.player
  r.tick(step,{steer:.5})
  for(const [throttle,brake,pitch] of [[.4,0,1],[1,0,0],[0,0,-1],[0,.4,0],[0,1,0],[0,0,0]]){
    const before=Math.hypot(p.vx,p.vz)
    for(let i=0;i<18;i++){
      const previous=p.jetX
      r.tick(step,{steer:.5,throttle,brake,pitch})
      assert.ok(p.jetX>.25&&Math.abs(p.jetX-previous)<.005)
      assert.equal(p.thrust,throttle)
      assert.equal(p.reverse,brake)
      assert.equal(p.jetY,pitch*15/21)
    }
    const change=Math.hypot(p.vx,p.vz)-before
    assert.ok(throttle?change>1:brake?change< -1:Math.abs(change)<.005)
  }
  r.tick(step,{throttle:1})
  assert.ok(p.thrust&&!p.jetX&&!p.jetY)
})

test('full stick overrides landing assist on that axis with no pedal input',()=>{
  for(const steer of [-1,1]){
    const r=new OrbitRace({solo:true,assist:false,approach:'assist'})
    r.countdown=0
    const p=Object.assign(r.player,{air:true,gates:gates.length,s:dock-150,y:12,speed:92,vz:92})
    r.tick(step,{steer})
    assert.ok(r.overriding&&steer*p.jetX>.7&&-steer*p.vx>0)
    assert.ok(p.jetY<0,'vertical trim stays active')
  }
})

test('only nose lead eases on a fast final, with the same side force and path',()=>{
  function pulse(speed,remaining){
    const r=new OrbitRace({solo:true,assist:false})
    r.countdown=0
    Object.assign(r.player,{air:true,gates:gates.length,s:dock-remaining,y:6,speed,vz:speed})
    r.tick(step,{steer:.2})
    return r.player
  }
  const entry=pulse(100,399),mid=pulse(100,200),end=pulse(100,10)
  assert.ok(entry.alpha>mid.alpha&&mid.alpha>end.alpha&&end.alpha>0)
  assert.equal(entry.jetX,end.jetX)
  assert.ok(Math.abs(entry.vx-end.vx)<1e-7)
  assert.equal(pulse(34,399).alpha,pulse(34,10).alpha)
})

test('side plumes, cockpit and audio port levels match the steering correction on replay',()=>{
  const model=new Group(),pose=createOrbitalKit(model,0xff6a15)
  const tape=new FlightReplay(),r=launch()
  const frames=[]
  for(const steer of [1,-1,0]){
    for(let i=0;i<120;i++)r.tick(step,{steer})
    tape.record(r)
    frames.push({time:r.time,steer,live:{...r.player}})
  }
  for(const {time,steer,live} of frames.reverse()){
    const p=tape.at(time).player
    const labels=[]
    orbitalPanel({save(){},restore(){},fillRect(){},fillText(s){labels.push(s)}},p,300,1)
    assert.ok(labels.includes(steer?'VECTOR':'COAST'))
    for(const side of [-1,1]){
      const level=Math.max(...ports(p,side))
      assert.equal(level,Math.max(...ports(live,side)))
      assert.ok(steer===-side?level>.5:level<.01)
    }
    pose(p,time)
    const plumes=[]
    model.traverseVisible(node=>{
      if(!node.material?.uniforms?.power)return
      assert.equal(node.parent.name,'Attitude port')
      // Vertical ports can still be arresting roll after countersteering.
      if(node.position.x)plumes.push(Math.sign(node.position.x))
    })
    assert.deepEqual(plumes,steer?[-steer,-steer]:[])
  }
})

// Hold the requested throttle and allow 150 ms of reaction time for stick inputs.
function delayedFlight(device,throttle,cadence){
  const r=launch(),p=r.player,queue=[]
  let input={},offset=0
  const turns=flightBends.map(()=>0)
  // The extra 2,371 m of free flight add 28.7 s while coasting.
  for(let i=0;i<58/step&&!p.resets&&p.air;i++){
    if(i%cadence===0){
      const {steer,pitch}=burnCue(p)
      const pad=device==='gamepad'?{axes:[steer,pitch]}:null
      const wheel=device==='wheel'?{upshift:pitch>0,downshift:pitch<0}:null
      const keys=new Set(),digital=device==='keyboard'
      if(digital&&pitch)keys.add(pitch>0?'KeyE':'KeyQ')
      input=flightInput({steer,throttle,brake:0,digital,wheel:!!wheel},pad,wheel,keys,.1)
    }
    queue.push(input)
    const {s,vx,vz}=p
    r.tick(step,queue.length>18?queue.shift():{throttle})
    // Measure the turn in the actual velocity vector, including the
    // wrap through 180° at the end of the outer arc.
    const iTurn=flightBends.findIndex(b=>s>=b.start&&s<b.end)
    if(iTurn>=0)turns[iTurn]+=Math.atan2(vx*p.vz-vz*p.vx,vx*p.vx+vz*p.vz)
    if(!throttle)assert.ok(!p.thrust&&!p.reverse)
    if(p.s>=turnIn&&p.s<=turnOut)offset=Math.max(offset,Math.abs(p.x))
  }
  assert.ok(!p.resets&&!p.air&&p.gates===gates.length,r.message)
  const degrees=turns.map(angle=>angle*180/Math.PI)
  const [right,left,arc,down,exit]=degrees
  assert.ok(right>8&&left< -50&&arc>200&&down< -40&&exit>45,degrees.join(', '))
  return {offset,speed:p.speed}
}

for(const device of ['gamepad','keyboard','wheel']){
  test(device+' clears all three Earthrise rings and docks with no pedals from launch',()=>{
    const {offset,speed}=delayedFlight(device,0,18)
    assert.ok(offset<5&&speed>80)
  })
}

test('a late steering pulse at full speed can line up for capture without excess yaw',()=>{
  // Sampling at 6 Hz used to leave the nose 18° left with just 0.67 m
  // of offset and 4.69 m/s of drift. Only the attitude prevented capture.
  const {speed}=delayedFlight('gamepad',1,20)
  assert.ok(speed>100)
})

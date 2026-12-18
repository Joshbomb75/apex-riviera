import test from 'node:test'
import assert from 'node:assert/strict'
import {DiveRace,waterReverseLimit,waterReverseCue} from '../src/dive/race.js'
import {gates,curvature,launch,split,merge,landing,waterOut,length,reference} from '../src/dive/course.js'
import {disarmReverse} from '../src/flight/ground.js'
import {FlightReplay} from '../src/flight/replay.js'
import {DiveGhost} from '../src/tour/trace.js'

const mid=gates[1].s
const dt=1/120,brake={brake:1},forward={throttle:1}
function run(r,input,ticks=1,observe){
  for(let n=0;n<ticks;n++){
    r.tick(dt,input)
    observe?.(r)
  }
}
function underwater(s,{route=1,assist=false,lap=1}={}){
  const r=new DiveRace({solo:true,assist,laps:3})
  r.countdown=0
  Object.assign(r.player,{s:s+(lap-1)*length,lap,air:true,x:reference(s,route).x,y:reference(s,route).y,
    gates:gates.filter(g=>g.s<s).length,route:s<split?0:route,canopy:1,jets:1,fins:1,covers:1,
    gear:5,deploy:1,wetTyres:1})
  return r
}
function ready(r,input={}){
  run(r,{...input,...brake},60)
  assert.equal(waterReverseCue(r.player)?.label,'Release brake')
  run(r,input)
  assert.equal(waterReverseCue(r.player)?.label,'Reverse ready')
}

for(const route of [1,2]){
  const name=route===1?'Ice Slot':'Current Channel'
  test(name+' stops, backs out among traffic and finishes once without putting rivals in reverse',()=>{
    const r=new DiveRace({wet:route===2}),p=r.player
    for(let n=0;n<21*120;n++)r.tick(dt,{throttle:1,pitch:route===2&&!p.gates?-1:0})
    assert.equal(p.route,route)
    assert.ok(p.air&&p.speed>40)
    const gear=p.gear
    run(r,brake,5*120,()=>assert.ok(!p.waterReverse&&p.vz<=0))
    assert.equal(waterReverseCue(p).label,'Release brake')
    if(route===2)assert.ok(p.current>1)
    const stop=p.s,x=p.x-reference(p.s,route).x
    run(r,{},60)
    assert.equal(p.s,stop,'the deep current cannot carry a stopped car away from the second press')
    assert.equal(waterReverseCue(p).label,'Reverse ready')
    run(r,{brake:1,steer:.6},4*120,()=>{
      assert.ok(p.waterReverse&&p.vz>0&&p.vz<=waterReverseLimit)
      assert.ok(r.cars.slice(1).every(c=>!c.waterReverse&&!c.reverseReady))
    })
    assert.equal(waterReverseCue(p).label,'Waterjet reverse')
    assert.ok(p.x-reference(p.s,route).x>x+.5&&p.s<stop-13)
    assert.equal(p.gear,gear)
    const back=p.s
    run(r,forward)
    assert.ok(!p.waterReverse&&p.s<back&&p.vz>3.9,'throttle brakes before propelling forward')
    run(r,forward,120)
    assert.ok(p.vz<0&&p.s>back)
    run(r,forward,100*120)
    assert.ok(r.cars.every(c=>c.finishTime&&!c.resets))
    assert.deepEqual(r.laps,[r.finishTime])
    assert.equal(p.gates,3)
    assert.equal(p.route,route)
  })

  test(name+' reverses across every gate with no repeat branch, ghost split, sector or lap',()=>{
    const r=new DiveRace({solo:true}),p=r.player
    const trace=new DiveGhost(r,false,{getItem:()=>null})
    const observe=()=>trace.tick(r)
    for(const [index,g] of gates.entries()){
      for(let n=0;n<5000&&p.s<g.s-38;n++){
        run(r,{throttle:1,pitch:route===2&&!p.gates?-1:0},1,observe)
      }
      run(r,brake,5*120,observe)
      assert.ok(p.s>g.s&&p.s<g.s+10)
      assert.equal(p.gates,index+1)
      const splitTime=trace.current?.split
      run(r,{},12,observe)
      run(r,brake,4*120,observe)
      assert.ok(p.s<g.s&&p.waterReverse)
      assert.equal(p.gates,index+1)
      // Ask for the other channel after backing through the fork.
      run(r,{throttle:1,pitch:index===0?(route===1?-1:1):0},2*120,observe)
      assert.ok(p.s>g.s)
      assert.equal(p.route,route)
      assert.equal(p.gates,index+1)
      assert.equal(trace.current?.split,splitTime)
      assert.equal(trace.runs.length,index===2?1:0)
      assert.equal(r.laps.length,0)
    }
    run(r,forward,90*120,observe)
    assert.equal(trace.runs.length,1)
    assert.equal(trace.best.route,route)
    assert.equal(p.resets,0)
    assert.ok(r.finishTime>0)
    assert.equal(r.laps.length,1)
  })
}

test('Direct steering, depth and pedal hysteresis work in either gearbox and on lap two',()=>{
  for(const manual of [false,true]){
    const r=underwater(mid-10,{route:2,lap:2}),p=r.player
    const pedal={manual,brake:1}
    run(r,pedal,120)
    run(r,{manual,brake:.13},30)
    run(r,pedal,120)
    assert.ok(p.reverseHeld&&!p.waterReverse,'a trigger hovering above release is still held')
    run(r,{manual})
    run(r,{manual,brake:.17},30)
    assert.ok(p.reverseReady&&!p.waterReverse)
    run(r,{manual,brake:.5,steer:-.8,pitch:.5},120)
    assert.ok(p.waterReverse&&p.vz===2&&p.x<reference(p.s,2).x-1&&p.y>-49)
    assert.ok(p.manual===manual&&p.gear===5&&p.wheelOmega===0)
    run(r,{manual,brake:.04},60)
    assert.ok(!p.vz&&p.waterReverse)
    run(r,pedal,120)
    assert.ok(p.s>length&&p.s<length+mid-10&&p.lap===2&&p.gates===1)
    run(r,{manual,brake:1,throttle:1},120)
    assert.ok(!p.waterReverse&&!p.reverseReady&&!p.reverseHeld&&!p.vz)
  }
})

test('sideways drift, continuous braking, assisted braking and pausing cannot select reverse',()=>{
  const r=underwater(mid-65),p=r.player
  p.vx=3
  run(r,brake,75)
  assert.ok(p.speed>.35&&!p.reverseHeld)
  ready(r)
  disarmReverse(r)
  run(r,brake,120)
  assert.ok(!p.waterReverse&&!p.reverseReady)
  run(r,{})
  run(r,brake,120)
  assert.ok(p.waterReverse&&p.vz>0)
  disarmReverse(r)
  assert.ok(!p.waterReverse&&!p.reverseHeld&&!p.reverseReady)
  run(r,brake,120)
  assert.ok(!p.vz&&!p.waterReverse)
  const field=new DiveRace()
  field.countdown=0
  for(const [i,c] of field.cars.entries())Object.assign(c,{air:true,s:mid-70+i*9,x:reference(mid-70+i*9).x,y:-18,route:1,gates:1})
  run(field,{},120)
  assert.ok(field.cars.every(c=>!c.reverseHeld&&!c.reverseReady&&!c.waterReverse))
})

test('steering or setting depth after a stop keeps reverse ready in both channels',()=>{
  for(const route of [1,2])for(const assist of [false,true]){
    const r=underwater(mid-15,{route,assist}),p=r.player
    const aim={steer:.8,pitch:-.4,manual:!assist}
    p.vz=-12
    run(r,{...brake,manual:!assist},360)
    assert.ok(p.reverseHeld&&!p.waterReverse)
    const stop=p.s
    run(r,aim,24)
    assert.ok(p.reverseReady&&!p.waterReverse&&p.vx>.35&&p.vertical<0)
    assert.equal(p.s,stop)
    run(r,{...aim,brake:.5},90)
    assert.ok(p.waterReverse&&p.vz===2&&p.s<stop&&p.x>reference(p.s,route).x&&!p.resets)
  }
  const r=underwater(mid-15)
  ready(r)
  r.player.vz=-1
  run(r,brake,1)
  assert.ok(!r.player.reverseReady&&!r.player.waterReverse)
})

test('the launch lip stops reverse, ramp capture locks it out and resurfacing restores road gears',()=>{
  const r=underwater(launch+14,{assist:true}),p=r.player
  ready(r)
  run(r,brake,12*120)
  assert.ok(p.s>=launch+2&&p.s<launch+2.01&&p.vz<.01&&p.air)
  assert.equal(waterReverseCue(p).label,'Reverse limit')
  assert.ok(!p.gates&&!p.resets)
  const exit=underwater(landing-55,{assist:true}),q=exit.player
  q.vz=-14
  run(exit,brake,120)
  assert.ok(q.capture&&q.air)
  run(exit,{})
  run(exit,brake,120)
  assert.ok(!q.waterReverse&&!q.reverseReady&&!q.vz)
  run(exit,forward,7*120)
  assert.ok(!q.air&&!q.capture&&q.s>waterOut&&q.gear>0&&!q.waterReverse)
  assert.ok(!q.resets&&q.gates===3)
})

test('reversing into a wall or retrying cannot turn backwards speed into forward progress',()=>{
  const wall=underwater(mid-30),p=wall.player
  p.x+=6.7
  ready(wall)
  run(wall,{brake:1,steer:-1},120)
  assert.ok(p.x<reference(p.s).x+5&&!p.resets)
  run(wall,{brake:1,steer:1},240)
  assert.ok(p.resets===1&&p.ghost>0&&!p.waterReverse)
  for(const at of [split-100,mid+60,merge+45]){
    const r=underwater(at),q=r.player
    if(at<split)Object.assign(q,{gates:1,route:1})
    ready(r)
    run(r,brake,120)
    const {s,gates:cleared}=q,time=r.time
    assert.ok(q.speed>3.9)
    assert.ok(r.recover())
    assert.ok(q.s<=s&&q.gates<=cleared&&q.speed===0&&!q.vz&&q.ghost>0)
    assert.ok(!q.waterReverse&&!q.reverseReady&&!q.reverseHeld)
    assert.equal(r.time,time)
    assert.equal(r.recover(),false)
  }
})

test('repeated recovery after backing up keeps the last eligible checkpoint, including the fork retry',()=>{
  for(const route of [1,2])for(const [at,checkpoint,count] of [
    [merge-15,merge+10,3],[merge-38,mid+30,2],[790,split-92,0]
  ]){
    const r=new DiveRace({solo:true}),p=r.player
    for(let n=0;n<5000&&p.s<at;n++)run(r,{throttle:1,pitch:route===2&&!p.gates?-1:0})
    run(r,brake,600)
    run(r,{},15)
    run(r,brake,480)
    assert.ok(p.waterReverse&&p.s>checkpoint)
    if(at===merge-38)assert.ok(p.gates===3&&p.s<merge,'backed through the merge')
    for(let retry=0;retry<4;retry++){
      const {s,speed}=p,time=r.time
      assert.ok(r.recover())
      assert.equal(p.s,checkpoint)
      assert.equal(p.gates,count)
      assert.equal(p.route,count?route:0)
      assert.equal(r.time,time)
      assert.ok(p.air&&p.s<=s&&p.speed<=speed&&!p.waterReverse)
      if(!retry||route===1)assert.equal(p.speed,0)
      run(r,{},123)
    }
  }
})

test('the fork retry requires earning the first gate and never advances a car that backed past it',()=>{
  const fresh=underwater(split-10)
  assert.ok(fresh.recover())
  assert.ok(!fresh.player.air)
  const r=underwater(split+10,{assist:true,lap:2}),p=r.player
  assert.ok(r.recover())
  assert.equal(p.s,length+split-92)
  ready(r)
  run(r,brake,240)
  const backed=p.s
  assert.ok(backed<length+split-92)
  assert.ok(r.recover())
  assert.ok(!p.air&&p.s<backed&&p.lap===2&&!p.gates&&!p.speed)
})

test('reversing hulls exchange signed momentum without casting a forward wake behind them',()=>{
  const r=new DiveRace(),[a,b]=r.cars
  Object.assign(a,{air:true,s:mid+30,x:gates[1].x,y:-18,route:1,vz:4,speed:4,waterReverse:true})
  Object.assign(b,{air:true,s:mid+15,x:gates[1].x,y:-18,route:1,vz:-20,speed:20})
  const {limit,turbulence}=r.traffic(b,{})
  assert.ok(limit<1&&limit>=0)
  assert.equal(turbulence,0)
  b.s=mid+25
  b.y=-50
  r.contacts()
  assert.equal(a.vz,4)
  b.y=-18
  r.contacts()
  assert.ok(a.vz<4&&b.vz>-20&&a.impact&&b.impact)
  assert.ok(Math.abs(a.vz+b.vz+16)<1e-8)
})

test('replay preserves reverse selection on its exact tick, stationary wheels and the recovery cut',()=>{
  const r=underwater(mid+60),clip=new FlightReplay(),record=()=>clip.record(r)
  record()
  run(r,brake,60,record)
  run(r,{},10,record)
  run(r,brake,1,record)
  const change=r.time
  run(r,brake,170,record)
  assert.ok(r.recover())
  run(r,{},1,record)
  const reset=r.time
  run(r,{},20,record)
  assert.equal(clip.at(reset).player.waterReverse,false)
  assert.equal(clip.at(reset-dt).player.waterReverse,true)
  const before=clip.at(change+.5).player,after=clip.at(change+1).player
  assert.ok(before.s>after.s&&after.vz>3.9&&after.gear===5&&after.spin===before.spin)
  assert.equal(clip.at(change).player.waterReverse,true)
  assert.equal(clip.at(change-dt/2).player.waterReverse,false)
  assert.ok(clip.frames.byteLength*5<24_000_000)
})

test('brief waterjet reversals and rearming cues survive inside one replay pose',()=>{
  for(const offset of [0,1,2,3])for(const ticks of [1,2,3,4]){
    const r=underwater(mid+60),clip=new FlightReplay(),live=[]
    const record=()=>{
      clip.record(r)
      const {waterReverse,reverseHeld,reverseReady}=r.player
      live.push([r.time,waterReverse,reverseHeld,reverseReady])
    }
    record()
    run(r,brake,60,record)
    run(r,{},7+offset,record)
    run(r,brake,ticks,record)
    assert.ok(r.player.waterReverse)
    run(r,forward,30,record)
    assert.ok(!r.player.waterReverse)
    for(const [t,active,held,ready] of live.reverse())for(const fraction of [0,.75]){
      const p=clip.at(t+fraction*dt).player
      assert.deepEqual([p.waterReverse,p.reverseHeld,p.reverseReady],[active,held,ready])
    }
  }
})

test('waterjet braking and readiness preserve record eligibility until reverse travel',()=>{
  const r=underwater(720)
  ready(r)
  assert.ok(!r.reversed)
  const stopped=r.player.s
  run(r,brake,20)
  assert.ok(r.player.s<stopped)
  run(r,forward,120)
  assert.ok(r.player.vz<0)
  assert.equal(r.reversed,true)
})

test('Reversing across a lapped rival uses actual hull separation on both walls of a bend',()=>{
  for(const route of [1,2]){
    const r=new DiveRace({cars:2,laps:3}),[a,b]=r.cars
    const {x,y}=reference(mid,route)
    const spacing=1-curvature(mid)*x
    const put=gap=>{
      Object.assign(a,{air:true,s:mid+gap/2,x,y,route,vz:4,speed:4,waterReverse:true})
      Object.assign(b,{air:true,s:mid-gap/2+length,x,y,route,vz:0,speed:0})
      r.contacts()
    }
    put(5.54/spacing)
    assert.equal(a.vz,4)
    assert.equal(b.vz,0)
    put(5.5/spacing)
    assert.ok(a.vz<2&&b.vz>2&&a.impact&&b.impact)
    assert.ok(r.road.gap(b,a)*spacing>=5.52)
  }
})

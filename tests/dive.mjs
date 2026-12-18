import test from 'node:test'
import assert from 'node:assert/strict'
import {DiveRace,diveCue} from '../src/dive/race.js'
import {flightInput} from '../src/flight/event.js'
import {
  distance,sample,length,curvature,reference,launch,landing,split,merge,
  gates,hairpin,returnTurn,waterIn,waterOut
} from '../src/dive/course.js'

const dt=1/120,full={throttle:1}
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)
function until(r,done,input=()=>full,seconds=85){
  for(let i=0;i<seconds/dt&&!done(r.player);i++)r.tick(dt,input(r.player,i))
  assert.ok(done(r.player),`Timed out at ${r.player.s} m, ${r.time} s, ${r.message}`)
}

test('Borealis Sound closes with a continuous road, two slipways and matching timing planes',()=>{
  for(const s of [0,waterIn,launch,split,merge,landing,waterOut,hairpin,returnTurn,length]){
    const a=sample(s-.001),b=sample(s+.001),f=sample(s)
    near((b.x-a.x)/.002,-Math.sin(f.yaw))
    near((b.z-a.z)/.002,-Math.cos(f.yaw))
    near((b.y-a.y)/.002,Math.tan(f.pitch))
    near(f.curvature,curvature(s))
  }
  for(let s=0;s<length;s+=1.37){
    const a=sample(s),b=sample(s+.01),d=sample(s-length)
    near(a.x,d.x)
    near(a.y,d.y)
    near(a.z,d.z)
    near(Math.hypot(b.x-a.x,b.z-a.z),.01)
  }
  near(sample(waterIn).y,0)
  near(sample(waterOut).y,0)
  for(const gate of gates){
    near(reference(gate.s+length,1).x,gate.x)
    near(reference(gate.s,2).x,gate.x2??gate.x)
    near(reference(gate.s+length,1).y,gate.y)
    near(reference(gate.s,2).y,gate.y2??gate.y)
  }
  assert.equal(reference(gates[1].s,1).y,-18)
  assert.equal(reference(gates[1].s,2).y,-50)
})

test('The canopy seals, covers fold, jets emerge and the tyres shed water through the hairpin',()=>{
  const r=new DiveRace({solo:true}),p=r.player
  for(let i=0;i<360;i++)r.tick(dt,full)
  assert.equal(r.countdown,0)
  assert.equal(r.time,0)
  assert.equal(p.s,0)
  until(r,c=>c.s>=166)
  assert.ok(p.canopy>0&&p.canopy<1&&!p.covers&&!p.jets)
  until(r,c=>c.s>=250)
  assert.ok(p.canopy===1&&p.covers>0&&p.covers<1&&!p.jets)
  until(r,c=>c.s>=334)
  assert.ok(p.covers===1&&p.jets>0&&p.jets<1&&!p.fins)
  until(r,c=>c.s>=waterIn)
  assert.ok(p.jets===1&&p.fins>0&&!p.air&&p.wetTyres===1)
  until(r,c=>c.air)
  near(p.s,launch,.5)
  near(p.speed,Math.hypot(p.vx,p.vz,p.vertical))
  assert.ok(p.speed>45&&p.fins===1&&p.depth>3)
  for(const [i,g] of gates.entries()){
    until(r,c=>c.gates>i)
    near(p.y,g.y,.1)
    near(p.depth,p.targetDepth,.1)
  }
  assert.equal(p.route,1)
  until(r,c=>c.capture)
  until(r,c=>!c.air)
  near(p.s,landing,.5)
  assert.ok(p.impact>0&&p.depth>3&&p.canopy===1)
  until(r,c=>c.s>=waterOut)
  assert.ok(!p.depth&&p.wetTyres>.99&&p.canopy===1)
  const grip=r.road.cars[0].grip[0]
  assert.ok(grip<.75)
  until(r,c=>c.s>=hairpin)
  assert.ok(p.wetTyres>.6&&p.wetTyres<.7&&!p.covers&&!p.fins&&!p.jets)
  until(r,c=>c.s>=hairpin+350)
  assert.ok(!p.wetTyres&&!p.canopy&&r.road.cars[0].grip[0]>grip+.18)
  assert.equal(p.resets,0)
})

test('a slow assisted start with full right held reaches the Borealis wall before immersion',()=>{
  const r=new DiveRace({solo:true,wet:true}),d=r.road.cars[0]
  until(r,c=>c.air||d.wallTimer>0,()=>({throttle:.13,steer:1}))
  assert.ok(d.wallTimer>0&&d.x>5&&!r.player.air&&!r.player.resets)
})

test('Low-speed entry and an off-centre ascent keep the steering, speed and suspension continuous',()=>{
  const r=new DiveRace({solo:true,wet:true}),p=r.player
  // Partial stick now gives the off-centre approach once made at full lock.
  until(r,c=>c.air||r.road.cars[0].wallTimer>0,()=>({throttle:.13,steer:.56}))
  assert.ok(p.air&&!p.resets)
  assert.ok(p.speed<25&&p.x>5)
  // Briefly select the lower route. The input need not be held in Assisted.
  r.tick(dt,{throttle:1,pitch:-1})
  until(r,c=>c.s>=gates[1].s)
  assert.equal(p.route,2)
  assert.ok(p.depth>49&&p.current>1&&p.thrust>0)
  until(r,c=>c.s>landing-1,()=>({throttle:1,steer:-.6}))
  const {x,y,heading,vertical}=p
  until(r,c=>!c.air,()=>({throttle:1,steer:-.6}))
  assert.ok(x<-3&&p.wetTyres===1&&!p.resets)
  near(p.x,x,.03)
  near(p.y,y,.25)
  near(p.heading,heading,.02)
  near(p.vertical,vertical,.2)
})

test('A direct diver loses speed when coasting and rises with fins neutral',()=>{
  const r=new DiveRace({solo:true,assist:false}),p=r.player
  until(r,c=>c.air)
  const speed=p.speed
  for(let i=0;i<315;i++)r.tick(dt)
  assert.ok(!p.resets&&p.air&&p.speed<speed*.67&&p.vertical>0)
  const v=p.speed
  for(let i=0;i<30;i++)r.tick(dt,{brake:1,steer:-.5,pitch:-.7})
  assert.ok(p.speed<v-3&&p.reverse>.95&&p.vertical<-3&&p.vx<-1)
})

// Sample the instrument prompts at 6.67 Hz and delay the driver's reaction
// by 150 ms. Analogue wheels and sticks use proportional steering ashore.
for(const device of ['keyboard','gamepad','wheel'])for(const route of [1,2]){
  test('Direct on simulated '+device+' through '+(route===1?'Ice Slot':'Current Channel'),()=>{
    const r=new DiveRace({solo:true,assist:false}),queue=[]
    const digital=device==='keyboard'
    let input=full
    until(r,()=>r.finishTime!==null,(p,i)=>{
      if(i%18===0){
        let {pitch,steer,brake}=diveCue(p)
        if(route===2&&p.s>split-26&&p.s<split)pitch=-1
        if(!p.air){
          steer=Math.sign(curvature(p.s+p.speed*.35))
          brake=p.speed>p.targetSpeed-1
        }
        const keys=new Set()
        if(digital&&pitch)keys.add(pitch>0?'KeyE':'KeyQ')
        const pad=device==='gamepad'?{axes:[steer,pitch]}:null
        const wheel=device==='wheel'?{upshift:pitch>0,downshift:pitch<0}:null
        input=flightInput({steer,throttle:+!brake,brake:+brake,digital},pad,wheel,keys,.1)
      }
      queue.push({...input})
      const applied=queue.length>18?queue.shift():full
      if(!digital&&!p.air){
        const v=p.speed,turn=curvature(p.s+.135*v)
        const side=v*Math.sin(r.road.cars[0].heading)
        const k=turn-(3.9*p.x+3.2*side)/Math.max(16,v)**2
        applied.steer=k/r.road.tyres.steeringLock(v)
      }
      return applied
    })
    assert.equal(r.player.resets,0)
    assert.equal(r.player.gates,3)
    assert.equal(r.player.route,route)
    assert.ok(r.finishTime>65&&r.finishTime<80)
  })
}

test('Retries keep elapsed time, restore the correct sector and cannot award speed or extra gates',()=>{
  const r=new DiveRace({solo:true,laps:3}),p=r.player
  until(r,c=>c.lap===2&&c.air)
  for(const [s,change,reason,count] of [
    [split-1,{x:12},/gate 1/,0],
    [gates[1].s-25,{y:-27},/Ice/,0],
    [merge-1,{x:12},/gate 3/,2],
    [landing-55,{x:10},/slipway/,3]
  ]){
    until(r,c=>distance(c.s)>=s)
    const {resets,speed}=p,time=r.time
    Object.assign(p,change)
    until(r,c=>c.resets>resets,()=>full,.15)
    assert.match(r.message,reason)
    assert.ok(p.ghost>0&&p.speed<=speed&&distance(p.s)<s&&r.time>=time)
    assert.equal(p.gates,count)
    assert.equal(r.laps.length,1)
    assert.equal(p.lap,2)
  }
  until(r,c=>!c.air)
  const before=p.s,time=r.time
  r.recover()
  assert.ok(!p.air&&p.s<=before&&p.ghost&&p.wetTyres===1)
  near(r.time,time)
  until(r,c=>c.lap===3)
  assert.ok(r.laps[1]>r.laps[0])
})

test('Missed gates on lap two restore the correct lane tangent without awarding speed',()=>{
  for(const route of [1,2])for(const i of [1,2]){
    const r=new DiveRace({solo:true,laps:3}),p=r.player,g=gates[i]
    const at=g.s-.1
    const line=reference(at,route),edge=(route===2&&i===1?g.radius2:g.radius)-1
    r.countdown=0
    r.time=95
    r.laps=[72]
    Object.assign(p,{air:true,route,gates:i,lap:2,s:at+length,speed:22,vz:-22,
      x:line.x+edge,y:line.y,wetTyres:1})
    r.tick(dt,full)
    assert.match(r.message,new RegExp('Missed gate '+(i+1)))
    assert.equal(p.aided,true)
    assert.ok(p.air&&p.ghost>2&&r.time>95&&p.speed<22.2)
    assert.deepEqual(r.laps,[72])
    near(p.s-length,i===1?split-92:gates[1].s+30)
    assert.equal(p.gates,i===1?0:2)
    assert.equal(p.route,i===1?0:route)
    const ref=reference(p.s,p.route)
    near(p.x,ref.x)
    near(p.y,ref.y)
    near(p.speed,Math.hypot(p.vx,p.vertical,p.vz))
    near(p.heading,Math.atan2(ref.dx,1-curvature(p.s)*p.x))
    near(p.pitch,Math.atan2(p.vertical,Math.hypot(p.vx,p.vz)))
    until(r,c=>!c.air,c=>({throttle:1,pitch:c.gates===0&&route===2?-1:0}))
    assert.ok(p.resets===1&&p.lap===2&&p.route===route&&p.gates===3)
  }
})

test('Recovery preserves guidance on the retry tick for the driver and rivals',()=>{
  for(const assist of [false,true]){
    const r=new DiveRace({cars:2,assist}),[p,b]=r.cars
    r.countdown=0
    for(const c of r.cars)Object.assign(c,{air:true,s:merge-10,gates:2,route:1})
    assert.ok(r.recover())
    r.reset(b)
    assert.equal(p.aided,assist)
    assert.equal(b.aided,true)
  }
})

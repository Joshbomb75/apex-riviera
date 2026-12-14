import assert from 'node:assert/strict'
import test from 'node:test'
import {flightCourse} from '../src/flight/course.js'
import {CanyonRace} from '../src/flight/race.js'
import {airflow,airContact} from '../src/flight/flow.js'
import {FlightReplay} from '../src/flight/replay.js'
import {flightInput} from '../src/flight/event.js'

const fjord=flightCourse('fjord')
const dt=1/120
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`)

test('Frostfjord runway, hairpins and S bends meet without a change of tangent',()=>{
  const {launch,landing,touchdown,turns,sample,reference,gates,lip,rampAngle,length}=fjord
  assert.equal(landing-launch,960)
  near(sample(launch).z,0)
  near(sample(launch).y,lip(0))
  near((reference(launch+.001).y-lip(0))/.001,Math.tan(rampAngle(launch)))
  near(sample(landing).z,-960)
  near(reference(touchdown).y,0)
  assert.deepEqual(turns.map(t=>t.dir),[-1,-1,1,-1])
  assert.deepEqual(gates.map(g=>Math.sign(g.x)),[-1,1,-1])
  for(const g of gates)assert.deepEqual(reference(g.s),{x:g.x,y:g.y})
  for(const s of [0,length,...turns.flatMap(t=>[t.start,t.end])]){
    const a=sample(s-.001),b=sample(s+.001)
    near((b.x-a.x)/.002,-Math.sin(a.yaw),2e-5)
    near((b.z-a.z)/.002,-Math.cos(a.yaw),2e-5)
    near(Math.cos(b.yaw-a.yaw),1)
  }
})

function lap(wet,assist){
  const r=new CanyonRace({course:'fjord',assist,wet,laps:assist?3:1})
  const {curvature,reference}=r.route
  let lastX=0,peakWind=0,wake=0,hoops=0,touchdowns=0
  function manual(p){
    const {speed:v,s,x,y}=p,across=(x-lastX)/dt
    lastX=x
    if(p.air){
      const aim=reference(s+.5*v)
      return {throttle:1,steer:2*(aim.x-x)/19,pitch:(2*(aim.y-y)+1.6)/14}
    }
    const k=curvature(s+.12*v)
    const target=curvature(s)||curvature(s+170)?(wet?33:46):90
    const lock=r.road.tyres.steeringLock(v)
    const steer=(k-3*(x+across)/Math.max(15,v)**2)/lock
    return {throttle:(target+2-v)*.45,brake:(v-target)*.14,steer}
  }
  for(let i=0;i<r.totalLaps*110/dt && !r.finishTime;i++){
    const p=r.player,was=p.air,passed=p.gates
    r.tick(dt,assist?{throttle:1}:manual(p))
    assert.equal(p.resets,0,`At t=${r.time}, ${r.message}`)
    peakWind=Math.max(peakWind,Math.abs(p.wind))
    wake=Math.max(wake,p.wake)
    if(p.gates>passed)hoops++
    if(was&&!p.air)touchdowns++
  }
  assert.ok(r.finishTime)
  assert.equal(touchdowns,r.totalLaps)
  assert.equal(hoops,3*r.totalLaps)
  assert.ok(peakWind>3)
  if(assist){
    assert.ok(wake>.1)
    assert.ok(r.cars.every(c=>c.resets===0))
  }
  return r.finishTime
}
for(const assist of [false,true])test('Frostfjord dry and wet grid runs / '+(assist?'guided':'direct'),()=>{
  const dry=lap(false,assist),rain=lap(true,assist)
  assert.ok(rain>dry)
})

test('Wake sinks behind a leader, rolls under its tips and clears after a pass',()=>{
  const r=new CanyonRace({course:'fjord'})
  const [p,l]=r.cars
  Object.assign(p,{air:true,s:745,y:24})
  Object.assign(l,{air:true,s:758,x:0,y:24})
  const core=airflow(p,r)
  assert.ok(p.wake>.5)
  p.x=-4
  assert.ok(airflow(p,r).roll<-.5)
  p.x=4
  assert.ok(airflow(p,r).roll>.5)
  p.x=0;l.s=724
  assert.ok(airflow(p,r).up>core.up)
  assert.equal(p.wake,0)
  p.s=fjord.launch
  airflow(p,r)
  assert.equal(p.wind,0)
})

test('Wing clips, bank clearance, overtakes and ghost recoveries use 3D envelopes',()=>{
  const r=new CanyonRace()
  const [a,b]=r.cars
  Object.assign(a,{air:true,s:645,speed:87,y:19})
  Object.assign(b,{air:true,s:645,speed:77,y:19,x:8.5})
  b.bank=.82
  assert.equal(airContact(a,b,0),false)
  b.bank=0;b.ghost=.5
  assert.equal(airContact(a,b,0),false)
  b.ghost=0
  assert.equal(airContact(a,b,0),true)
  assert.ok(a.heading<0&&b.heading>0&&a.impact&&b.impact)
  Object.assign(b,{y:22,x:0})
  assert.equal(airContact(a,b,2),false)
  b.y=a.y
  assert.equal(airContact(a,b,4.7),true)
  assert.ok(a.speed<86&&b.speed>78)
})

test('Switching courses clears old replay data and preserves the active flight state',()=>{
  const tape=new FlightReplay()
  const a=new CanyonRace(),b=new CanyonRace({course:'fjord'})
  tape.record(a)
  b.time=2;b.player.wind=4;b.player.wake=.7
  tape.record(b)
  assert.equal(tape.start,2)
  const clip=tape.at(0)
  assert.equal(clip.route,fjord)
  assert.equal(clip.course,'fjord')
  assert.equal(clip.player.wind,4)
  assert.equal(clip.player.wake,.7)
})

// Scripted devices, not a measurement of real wheel hardware or feel. Hold
// commands for eight physics ticks at a time. The pilot has to check both
// velocity and offset to arrest lateral drift before levelling for touchdown.
function deviceLap(course,wet,device){
  const r=new CanyonRace({course,assist:false,solo:true,wet})
  const {curvature,reference,touchdown,gates}=r.route
  const residual={steer:0,pitch:0,throttle:0,brake:0}
  function button(axis,value){
    const lo=axis==='steer'||axis==='pitch'?-1:0
    residual[axis]+=Math.min(1,Math.max(lo,value))
    const step=Math.round(residual[axis])
    residual[axis]-=step
    return step
  }
  let lastX=0,command={}
  for(let i=0;i<120/dt&&!r.finishTime;i++){
    const p=r.player,{x,y,s,speed:v}=p
    const across=(x-lastX)/dt
    lastX=x
    if(i%8===0){
      let steer,pitch=0,throttle=1,brake=0
      if(p.air){
        const aim=reference(s+.5*v)
        steer=s>touchdown-95?0:(2.2*(aim.x-x)-.55*across)/16
        pitch=y<1.7?0:(2*(aim.y-y)+1.6)/14
      }else{
        const k=curvature(s+.18*v)
        const target=curvature(s)||curvature(s+170)?(wet?32:43):86
        steer=(k-3*(x+across)/Math.max(15,v)**2)/r.road.tyres.steeringLock(v)
        throttle=(target+2-v)*.45
        brake=(v-target)*.14
      }
      const keys=new Set(),digital=device==='keyboard'
      let analog,pad
      if(digital){
        pitch=button('pitch',pitch)
        if(pitch)keys.add(pitch>0?'KeyE':'KeyQ')
        throttle=button('throttle',throttle)
        brake=button('brake',brake)
        steer=button('steer',steer)
      }else if(device==='wheel'){
        pitch=button('pitch',pitch)
        analog={upshift:pitch>0,downshift:pitch<0}
      }else pad={axes:[steer,.91*pitch+.09*Math.sign(pitch)]}
      command=flightInput({steer,throttle,brake,digital},pad,analog,keys,.09)
    }
    r.tick(dt,command)
    assert.equal(r.player.resets,0,`${course} ${device} at ${r.time}: ${r.message}`)
  }
  assert.ok(r.finishTime)
  assert.equal(r.player.gates,gates.length)
}
for(const device of ['keyboard','gamepad','wheel']){
  test('Both routes in direct control with simulated '+device+' inputs',()=>{
    for(const course of ['canyon','fjord'])
      for(const wet of [false,true])deviceLap(course,wet,device)
  })
}

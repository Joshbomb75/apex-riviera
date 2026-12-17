import assert from 'node:assert/strict'
import test from 'node:test'
import {
  length, launch, landing, touchdown, sample, reference, distance, rampAngle,
  curvature, radius, north, south, gates, flightCourse
} from '../src/flight/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import {CanyonRace, launchSpeed, stallSpeed} from '../src/flight/race.js'

const dt = 1/120
const flat = {throttle:1}
const near = (x,y,epsilon=1e-5) => assert.ok(Math.abs(x-y)<epsilon, `${x} vs ${y}`)
function until(race, done, control=()=>flat, seconds=30) {
  const p = race.player
  for (let i=0;i<seconds/dt && !done(p);i++) race.tick(dt,control(p))
  assert.ok(done(p),`Timed out at ${p.s} m, t=${race.time}, ${race.message}`)
}

test('canyon ribbon closes tangentially with a shared lip, gates and landing deck',()=>{
  near(length,3669.5522287334043)
  for (const [s,x,y,z] of [
    [0,0,0,360],[launch,0,3,0],[landing,0,0,-620],[north,0,0,-1040],
    [north+Math.PI*radius,220,0,-1040],[south,220,-17.21352982772,420],[-60,0,0,420]
  ]) {
    for (const lap of [-1,0,1,2]) {
      const f = sample(s+lap*length)
      near(f.x,x); near(f.y,y); near(f.z,z)
    }
  }
  for (let s=-30;s<length;s+=3) {
    const a = sample(s-.001), b = sample(s+.001), f=sample(s)
    // The unchanged launch and flight corridor use horizontal station.
    const scale=s>=north?Math.cos(rampAngle(s)):1
    near((b.x-a.x)/.002,-Math.sin(f.yaw)*scale)
    near((b.z-a.z)/.002,-Math.cos(f.yaw)*scale)
    if(s>=north)near((b.y-a.y)/.002,Math.sin(rampAngle(s)))
    near(f.curvature,curvature(s))
  }
  near((reference(launch+.001).y-reference(launch-.001).y)/.002,Math.tan(rampAngle(launch)))
  assert.ok(gates[0].x>0 && gates[1].x<0)
  for (const gate of gates) {
    const aimed=reference(gate.s+length)
    near(aimed.x,gate.x); near(aimed.y,gate.y)
    assert.ok(gate.y>gate.radius)
  }
  assert.deepEqual(reference(touchdown),{x:0,y:0})
})

test('Canyon keeps the full runway, links opposite bends and climbs through a late apex',()=>{
  const {turns,bridge,cutoff}=flightCourse('canyon')
  assert.deepEqual([launch,landing,touchdown,cutoff,north],[360,980,1040,1150,1400])
  assert.deepEqual(gates.map(g=>[g.s,g.radius]),[[550,14],[780,14]])
  near(gates[0].x,12.31476267); near(gates[0].y,18.26729246)
  near(gates[1].x,-12.19066667); near(gates[1].y,16.95783428)
  for(let s=landing;s<north;s++){
    const p=sample(s)
    assert.deepEqual([p.x,p.y,p.z,p.yaw,curvature(s),rampAngle(s)],[0,0,launch-s,0,0,0])
  }
  const ridge=turns.filter(t=>t.start>north&&t.end<bridge.start)
  assert.deepEqual(ridge.map(t=>t.dir),[-1,1,-1])
  for(const [i,t] of ridge.entries()){
    if(i)near(t.start,ridge[i-1].end)
    const yaw=Math.abs(sample(t.start).yaw-sample(t.end).yaw)
    assert.ok(yaw>.5 && t.end-t.start>70)
    assert.ok(rampAngle((t.start+t.end)/2)<0)
  }
  assert.ok(sample((ridge[1].start+ridge[1].end)/2).x>bridge.x+30)
  near(bridge.x,220); near(bridge.y,-18)
  near(bridge.end-bridge.start,720)
  for(let i=0;i<=720;i++){
    const s=bridge.start+i,p=sample(s)
    near(p.x,220); near(p.y,-18); near(p.z,-670+i)
    near(p.yaw,-Math.PI); near(rampAngle(s),0); near(curvature(s),0)
  }
  const hairpin=turns.filter(t=>t.start>=south)
  assert.deepEqual(hairpin.map(t=>[t.radius,t.dir]),[[136,1],[110,1],[84,1]])
  const end=hairpin.at(-1).end
  assert.ok(hairpin.at(-1).start-south>.74*(end-south))
  assert.ok(sample(end).y-sample(south).y>17)
  for(let s=south;s<end;s++)assert.ok(rampAngle(s)>0 && curvature(s)>0)
  for(let s=-105;s<=120;s++){
    near(rampAngle(s),0); near(curvature(s),0); near(sample(s).y,0)
  }
})

test('Canyon clocks real return metres with continuous tangents and grades across every join',()=>{
  const {turns,bridge}=flightCourse('canyon')
  const foot=bridge.end+310
  const halfDescent=(turns[0].end+bridge.start)/2
  const halfClimb=(foot+turns.at(-1).end)/2
  for(const s of [...turns.flatMap(t=>[t.start,t.end]),halfDescent,bridge.start,
    bridge.end,foot,halfClimb,length]){
    const a=sample(s-.0001), b=sample(s+.0001)
    near(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),.0002,1e-8)
    near(Math.sin(a.yaw-b.yaw),0)
    near(Math.cos(a.yaw-b.yaw),1)
    near(rampAngle(s+.0001),rampAngle(s-.0001),2e-7)
  }
  // Arc lengths from fine independent chords include every grade change.
  const n=Math.ceil(20*(length-north))
  let last=sample(north),metres=0
  for(let i=1;i<=n;i++){
    const p=sample(north+i*(length-north)/n)
    metres+=Math.hypot(p.x-last.x,p.y-last.y,p.z-last.z)
    last=p
  }
  near(metres,length-north,.00003)
  for(const t of turns)for(let s=t.start+.1;s<t.end-.01;s+=.57){
    const angle=sample(s-.001).yaw-sample(s+.001).yaw
    near(angle/.002,curvature(s),1e-9)
    near(curvature(s),t.dir*Math.cos(rampAngle(s))/t.radius,1e-9)
  }
})

test('Canyon world positions project back to the right metre and lane on both sides',()=>{
  // Recover s independently, without a previous position or a segment hint.
  const guide=[]
  for(let s=0;s<length;s+=10)guide.push({...sample(s),s})
  for(let s=-150;s<=length;s+=7.65)for(const lane of [-10,0,10]){
    const p=sample(s),x=p.x+lane*Math.cos(p.yaw),z=p.z-lane*Math.sin(p.yaw)
    const error=q=>(q.x-x)**2+(q.z-z)**2
    const best=guide.reduce((a,b)=>error(a)<error(b)?a:b)
    let lo=best.s-10, hi=best.s+10
    for(let j=0;j<40;j++){
      const third=(hi-lo)/3
      if(error(sample(lo+third))<error(sample(hi-third)))hi-=third
      else lo+=third
    }
    const station=(lo+hi)/2, q=sample(station)
    near(station-s,Math.round((station-s)/length)*length)
    near((x-q.x)*Math.cos(q.yaw)-(z-q.z)*Math.sin(q.yaw),lane)
    near(q.y,p.y)
  }
})

test('Frostfjord keeps its original flight line, reverse curves and level return',()=>{
  const f=flightCourse('fjord')
  near(f.length,4720.777002689194)
  assert.deepEqual([f.launch,f.landing,f.touchdown,f.cutoff],[480,1440,1515,1625])
  assert.deepEqual(f.turns.map(t=>[t.dir,t.radius]),[[-1,140],[-1,367.39130434782606],[1,367.39130434782606],[-1,94]])
  assert.deepEqual(f.gates.map(g=>g.s),[674,960,1218])
  for(const [i,[x,y]] of [[-10.387411,25.481947],[14,34.471974],[-9.760873,20.312621]].entries()){
    near(f.gates[i].x,x); near(f.gates[i].y,y); near(f.gates[i].radius,14)
  }
  for(const [s,x,z] of [[1900,0,-1420],[2339.8229715,-280,-1420],[3107.8229715,-280,-652],
    [3293.6451324,-234,-474],[3479.4672933,-188,-296],[4340.4672933,-188,565],[-85,0,565]]){
    const p=f.sample(s)
    near(p.x,x); near(p.y,0); near(p.z,z); near(f.rampAngle(s),0)
  }
})

test('start lights hold the grid, deployment precedes takeoff, suspension catches the landing',()=>{
  const r=new CanyonRace({solo:true})
  for (let i=0;i<360;i++) r.tick(dt,flat)
  const p=r.player
  assert.equal(r.countdown,0)
  assert.equal(r.time,0)
  assert.equal(p.s,0)
  until(r,c=>c.s>230)
  assert.ok(p.deploy>.3 && p.deploy<.7 && !p.air)
  until(r,c=>c.air)
  assert.ok(p.speed>launchSpeed && p.vertical>5)
  near(p.y,3)
  near(p.deploy,1)
  for (const [i,gate] of gates.entries()) {
    until(r,c=>c.gates===i+1)
    near(p.x,gate.x,1)
    near(p.y,gate.y,1)
    assert.ok(i ? p.bank<-.6 : p.bank>.6)
  }
  until(r,c=>!c.air)
  near(p.s,touchdown,8)
  assert.ok(p.impact>0 && p.deploy===1 && p.speed>70)
  for (let i=0;i<4;i++) r.tick(dt,flat)
  assert.ok(p.ride<0 && p.shock>0 && p.deploy<1)
  until(r,c=>c.s>1280)
  assert.equal(p.deploy,0)
  assert.equal(p.resets,0)
})

test('traffic clears three wet laps, timing sums to finish, no phantom lap or stale deployment',()=>{
  const r=new CanyonRace({laps:3,wet:true})
  assert.equal(r.cars.length,5)
  assert.equal(r.position,5)
  const flights=r.cars.map(()=>0)
  until(r,()=>r.finishTime!==null,()=>{
    for (const c of r.cars) {
      if (c.air) {
        assert.equal(c.deploy,1)
        if (c.gates===2) flights[c.id]=c.lap
      }
      if (distance(c.s)>1400) assert.equal(c.deploy,0)
    }
    return flat
  },200)
  assert.deepEqual(flights,[3,3,3,3,3])
  assert.ok(r.cars.every(c=>!c.resets))
  assert.equal(r.lap,3)
  assert.equal(r.laps.length,3)
  near(r.laps.reduce((a,b)=>a+b),r.finishTime)
  assert.ok(r.laps.every(t=>t>40 && t<70))
  assert.equal(r.order[r.position-1],r.player)
  assert.ok(r.position>1 && r.position<5)
  const finish=r.finishTime
  r.tick(dt,flat)
  r.recover()
  assert.equal(finish,r.finishTime)
  assert.equal(r.laps.length,3)
})

// Follow a point half a second ahead, operating only the public controls.
// Keep the same straight and corner speed targets as on the original lap.
function manualLap(wet) {
  const r=new CanyonRace({assist:false,solo:true,wet})
  let lastX=0
  until(r,()=>r.finishTime!==null,p=>{
    assert.equal(r.road.cars[0].wallTimer,0,'Direct lap hit the wall at '+p.s)
    const {speed:v,s,x,y}=p
    const across=(x-lastX)/dt
    lastX=x
    if (p.air) {
      const aim=reference(s+.5*v)
      return {throttle:1,steer:2*(aim.x-x)/19,pitch:(2*(aim.y-y)+1.6)/14}
    }
    const k=curvature(s+.12*v)
    const target=curvature(s)||curvature(s+170) ? (wet?33:46) : 90
    const lock=r.road.tyres.steeringLock(v)
    const steer=(k-3*(x+across)/Math.max(15,v)**2)/lock
    return {throttle:(target+2-v)*.45,brake:(v-target)*.14,steer}
  },85)
  assert.equal(r.player.resets,0)
  assert.equal(r.player.gates,2)
  assert.ok(Math.abs(r.player.x)<1 && Math.abs(r.player.heading)<.08)
  return r.finishTime
}
test('under direct control both surfaces are driveable and rain costs grip',()=>{
  const dry=manualLap(false), wet=manualLap(true)
  assert.ok(wet>dry+3)
})

test('missed gates, overshoot and undershoot preserve cleared gates without advancing laps',()=>{
  for (const [input,reason,count] of [
    [p=>({steer:-1}), /gate 1/,0],
    [p=>({steer:1}), /gate 2/,1],
    [p=>({pitch:p.s>800 ? 1 : 0}), /Missed runway/,2],
    [p=>({pitch:p.s>800 ? -1 : 0}), /Short landing/,2]
  ]) {
    const r=new CanyonRace({solo:true})
    until(r,c=>c.resets>0,c=>c.air ? {...flat,...input(c)} : flat)
    const c=r.player
    assert.match(r.message,reason)
    assert.ok(c.ghost>0)
    assert.equal(c.s,count?gates[count-1].s:100)
    assert.equal(c.speed>=launchSpeed,!!count)
    assert.equal(c.gates,count)
    assert.equal(c.deploy,+!!count)
    assert.equal(c.air,!!count)
    assert.equal(r.laps.length,0)
    assert.equal(r.finishTime,null)
  }
})

test('a slow launch cannot drive across the gap, and manual recovery preserves time',()=>{
  const r=new CanyonRace({solo:true})
  until(r,p=>p.resets>0,()=>({throttle:.25}))
  assert.match(r.message,/Launch/)
  assert.ok(r.player.s<launch-200)
  until(r,p=>p.gates===1)
  const before=r.time
  r.recover()
  assert.equal(r.time,before)
  assert.equal(r.player.resets,2)
  assert.equal(r.player.gates,1)
  assert.equal(r.player.s,gates[0].s)
  until(r,()=>r.finishTime!==null,()=>flat,80)
  assert.ok(r.finishTime>before+40)
})

test('air brakes bleed off airspeed, and throttle can recover an incipient stall',()=>{
  const r=new CanyonRace({solo:true})
  until(r,c=>c.air)
  for (let i=0;i<360;i++) r.tick(dt,{brake:1})
  assert.ok(r.player.stall && r.player.speed<stallSpeed)
  until(r,c=>!c.stall)
  assert.ok(r.player.air && r.player.speed>=stallSpeed)
  until(r,c=>!c.air)
  assert.ok(!r.player.resets && r.player.s>=landing && r.player.gates===2)
})

test('ordinary ground contact transfers momentum while recovered cars are protected',()=>{
  const r=new CanyonRace({assist:false})
  r.countdown=0
  const a=r.player, b=r.cars[1]
  Object.assign(a,{x:0,s:1,speed:21})
  Object.assign(b,{x:0,s:6,speed:3})
  r.tick(dt)
  assert.ok(a.speed<20 && b.speed>4 && a.impact>0)
  r.recover()
  assert.ok(a.ghost>0)
  const before=a.speed
  Object.assign(b,{x:0,s:a.s+4,speed:0})
  r.tick(dt)
  near(a.speed,before,.1)
})

test('manual keyboard flight can clear both hoops and needs a flare to survive touchdown',()=>{
  for (const flare of [true,false]) {
    const r=new CanyonRace({solo:true,assist:false})
    until(r,c=>c.air)
    until(r,c=>!c.air||c.resets,({s})=>({
      throttle:1, digital:true,
      steer:s<400 ? 1 : s>540 && s<640 ? -1 : s>776 && s<819 ? 1 : 0,
      pitch:s<435 ? 1 : s>876 && (!flare || s<970) ? -1 : 0
    }))
    if (flare) {
      assert.equal(r.player.gates,2)
      assert.equal(r.player.resets,0)
      assert.ok(Math.abs(r.player.x)<2)
      assert.match(r.message,/Touchdown/)
    } else {
      assert.match(r.message,/Descending too fast/)
      assert.equal(r.player.resets,1)
      assert.equal(r.player.s,gates.at(-1).s)
    }
  }
})

test('a stranded car with extended wings cannot trap the field on the next lap',()=>{
  const r=new CanyonRace({laps:3})
  until(r,c=>c.s>220)
  until(r,c=>c.speed===0,()=>({brake:1}))
  assert.ok(r.player.deploy>.5 && !r.player.air)
  until(r,c=>c.resets>0,()=>({brake:1}),65)
  assert.match(r.message,/Launch lane/)
  assert.equal(r.player.deploy,0)
  until(r,()=>r.cars.slice(1).every(c=>c.lap===2 && c.gates===2),()=>({brake:1}))
  assert.ok(r.cars.slice(1).every(c=>c.resets===0))
})

test('Cars abreast on a launch ramp leave one leader when the other car moves first',()=>{
  for(const course of ['canyon','fjord','orbit','dive'])for(const gap of [-.8,-.15,0,.15,.8]){
    const Simulation=course==='orbit'?OrbitRace:course==='dive'?DiveRace:CanyonRace
    const race=new Simulation({course,wet:true,cars:2})
    race.countdown=0
    for(const c of race.cars){
      const s=(Simulation===CanyonRace?race.route.launch-95:120)+(c.id?gap:0)
      for(const car of [c,race.road.cars[c.id]])
        Object.assign(car,{s,x:c.id?-3:0,speed:80,gear:6,deploy:.6})
    }
    race.tick(dt,flat)
    const leader=race.cars[+(gap>0)]
    const follower=race.cars[+(gap<=0)]
    assert.equal(leader.brake,0,course+' '+gap+' leader')
    assert.ok(follower.brake>.05,course+' '+gap+' follower')
  }
})

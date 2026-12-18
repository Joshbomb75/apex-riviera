import test from 'node:test'
import assert from 'node:assert/strict'
import {
  bank,curvature,distance,dock,gates,launch,length,locate,radius,
  reference,ring,sample,spinRate,stationBends,touchdown,turnIn,turnOut
} from '../src/orbit/course.js'
import {OrbitRace,dockSpeed,launchSpeed} from '../src/orbit/race.js'
import {burnCue,stationCue} from '../src/orbit/hud.js'
import {brakeDistance} from '../src/orbit/guidance.js'
import {deckLock} from '../src/orbit/deck.js'
import {flightInput} from '../src/flight/event.js'

const dt=1/120,full={throttle:1}
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} vs ${b}`)
function until(r,done,input=()=>full,seconds=63){
  for(let i=0;i<seconds/dt&&!done(r.player);i++)r.tick(dt,input(r.player,i))
  assert.ok(done(r.player),`Timed out at ${r.player.s} m, ${r.time} s, ${r.message}`)
}

test('Earthrise station closes with matching deck tangents and an invertible flight corridor',()=>{
  near(length,6792.146482)
  near(bank(0),bank(length-1e-6))
  for(const {start,end,radius} of stationBends)near(bank((start+end)/2),Math.sign(radius)*Math.PI/18)
  near(bank(dock),0)
  for(const s of [0,launch,turnIn,turnOut,dock,...stationBends.flatMap(b=>[b.start,b.end]),length]){
    const a=sample(s-.001),b=sample(s+.001),f=sample(s)
    near((b.x-a.x)/.002,-Math.sin(f.yaw))
    near((b.z-a.z)/.002,-Math.cos(f.yaw))
    near(f.x,sample(s-length).x)
    near(f.z,sample(s+2*length).z)
    near(f.curvature,curvature(s))
  }
  for(let s=launch;s<=dock;s+=10){
    const f=sample(s)
    for(const x of [-104,-2,0,5,103]){
      const p=locate(f.x+x*Math.cos(f.yaw),f.z-x*Math.sin(f.yaw))
      near(p.s,s)
      near(p.x,x)
    }
  }
  assert.equal(gates.length,3)
  for(const g of gates){
    near(reference(g.s+length).x,g.x)
    near(reference(g.s+length).y,g.y)
    assert.ok(g.y>g.radius)
  }
})

test('start lights, sealing, extension, release, gate clearance, capture and wheel load',()=>{
  const r=new OrbitRace({solo:true}),p=r.player
  assert.equal(r.course,'orbit')
  for(let i=0;i<360;i++)r.tick(dt,full)
  assert.equal(r.countdown,0)
  assert.equal(r.time,0)
  assert.equal(p.s,0)
  until(r,c=>c.s>=180)
  assert.ok(p.canopy>0&&p.canopy<1&&!p.jets)
  until(r,c=>c.s>=300)
  assert.ok(p.canopy===1&&p.jets>0&&p.jets<1&&!p.air)
  until(r,c=>c.air)
  near(p.speed,Math.hypot(p.vx,p.vz))
  assert.ok(p.speed>launchSpeed&&p.canopy===1&&p.jets===1)
  for(const [i,g] of gates.entries()){
    until(r,c=>c.gates>i)
    near(p.x,g.x,.5)
    near(p.y,g.y,.5)
  }
  until(r,c=>c.capture)
  near(p.vz,dockSpeed,1)
  assert.ok(p.s>=dock&&p.y>0&&p.air)
  until(r,c=>!c.air)
  near(p.s,touchdown,1)
  near(p.speed,dockSpeed,1)
  assert.ok(p.impact>0&&p.jets===1&&p.y===0)
  for(let i=0;i<6;i++)r.tick(dt,full)
  assert.ok(p.shock>0&&p.ride<0)
  until(r,c=>c.jets<.8)
  assert.ok(p.canopy===1)
  until(r,c=>c.s>=ring)
  assert.equal(p.canopy,0)
  assert.equal(p.jets,0)
  assert.equal(p.resets,0)
})

test('four independent rivals clear three laps with side-by-side traffic and no extra laps',()=>{
  const r=new OrbitRace({laps:3})
  assert.equal(r.position,5)
  const launches=r.cars.map(()=>0),dockings=r.cars.map(()=>0)
  let parallel=false
  until(r,()=>r.finishTime!==null,()=>{
    for(const c of r.cars){
      if(c.air){
        assert.equal(c.jets,1)
        assert.equal(c.canopy,1)
        launches[c.id]=c.lap
        if(c.capture){
          assert.equal(c.gates,3)
          dockings[c.id]=c.lap
        }
        for(const d of r.cars)if(c.id!==d.id&&d.air&&Math.abs(c.s-d.s)<4){
          parallel=true
          assert.ok(Math.hypot(c.x-d.x,c.y-d.y)>3.05)
        }
      }else if(distance(c.s)>ring)assert.ok(!c.jets&&!c.canopy)
    }
    return full
  },255)
  assert.ok(parallel)
  assert.deepEqual(launches,[3,3,3,3,3])
  assert.deepEqual(dockings,[3,3,3,3,3])
  assert.ok(r.cars.every(c=>!c.resets))
  assert.equal(r.laps.length,3)
  near(r.laps.reduce((a,b)=>a+b),r.finishTime)
  assert.ok(r.laps.every(t=>t>67&&t<82))
  assert.equal(r.order[r.position-1],r.player)
  const finish=r.finishTime
  r.tick(dt,full)
  r.recover()
  assert.equal(r.finishTime,finish)
})

function inertial(c,t){
  const f=sample(c.s),sn=Math.sin(spinRate*t),cs=Math.cos(spinRate*t)
  const x=f.x+c.x*Math.cos(f.yaw)-radius,z=f.z-c.x*Math.sin(f.yaw)-launch
  const u=c.vx-spinRate*z,v=c.vz+spinRate*x
  return {x:cs*x-sn*z,z:sn*x+cs*z,vx:cs*u-sn*v,vz:sn*u+cs*v}
}

test('Direct preserves inertial velocity while coasting with neutral controls',()=>{
  const r=new OrbitRace({solo:true,assist:false}),p=r.player
  until(r,c=>c.air)
  for(let i=0;i<40;i++)r.tick(dt,{throttle:1,pitch:1})
  const a=inertial(p,0),y=p.y,vy=p.vertical
  for(let i=0;i<120;i++)r.tick(dt,{})
  const b=inertial(p,1)
  near(a.vx,b.vx)
  near(a.vz,b.vz)
  near(a.x+a.vx,b.x)
  near(a.z+a.vz,b.z)
  near(p.y,y+vy)
  assert.ok(!p.jetX&&!p.jetY&&!p.thrust&&!p.reverse)
  const v=p.speed
  for(let i=0;i<30;i++)r.tick(dt,{brake:1})
  assert.ok(p.speed<v-5&&p.reverse>.9)
})

// Read the HUD at 6.67 Hz and allow 150 ms for reaction. The keyboard
// taps left and right on the bank. Analogue devices steer continuously.
// These exercise input mapping, without assuming attached devices.
for(const device of ['keyboard','wheel','gamepad']){
  test('direct flight from instrument cues and simulated '+device+' controls',()=>{
    const r=new OrbitRace({solo:true,assist:false}),queue=[]
    let input=full,landedFast=false
    const braked=new Set()
    until(r,()=>r.finishTime!==null,(p,i)=>{
      if(p.capture&&p.speed>100)landedFast=true
      assert.ok(!r.road.cars[0].wallTimer)
      if(i%18===0){
        const v=p.speed,d=r.road.cars[0]
        const k=curvature(p.s+.48*v)
        const target=k/(1-k*p.x)-2*(p.x+.8*v*Math.sin(d.heading))/Math.max(15,.8*v)**2
        const bend=stationBends.findIndex(b=>p.s<b.start)
        const {steer,pitch,brake,coast}=p.air?burnCue(p):{
          steer:Math.abs(target)>deckLock*.5?Math.sign(target):0,pitch:0,
          brake:bend>=0&&stationBends[bend].start-p.s<=brakeDistance(v,bend),
          coast:p.s>stationBends[2].start-.4*v&&p.s<stationBends[2].end-.4*v
        }
        const keys=new Set(),digital=device==='keyboard'
        if(digital&&pitch)keys.add(pitch>0?'KeyE':'KeyQ')
        const pad=device==='gamepad'?{axes:[steer,pitch]}:null
        const wheel=device==='wheel'?{upshift:pitch>0,downshift:pitch<0}:null
        if(brake){
          assert.ok(!p.air&&p.s>touchdown&&p.s<stationBends[bend].start)
          braked.add(bend)
        }
        input=flightInput({steer,throttle:+(!coast&&!brake),brake:+brake,digital},pad,wheel,keys,.1)
      }
      queue.push({...input})
      const applied=queue.length>18?queue.shift():{throttle:1}
      if(!p.air&&device!=='keyboard'){
        const v=p.speed,turn=curvature(p.s+.12*v)
        const side=v*Math.sin(r.road.cars[0].heading)
        const k=turn-(3.9*p.x+3.2*side)/Math.max(16,v)**2
        applied.steer=k/r.road.tyres.steeringLock(v)
      }
      return applied
    },82)
    assert.ok(landedFast&&braked.has(0)&&braked.has(2))
    assert.equal(r.player.resets,0)
    assert.equal(r.player.gates,3)
    // 2,764 m longer. Require a higher mean speed than 4,028 m in 51 s.
    assert.ok(r.finishTime<76)
  })
}

// A driver still has to manage the speed carried through touchdown.
// Use explicit in-game aids-off settings (legacy callers that omit the
// assist field have extra keyboard damping). Sample and react at 10 Hz.
test('manual wheel and key inputs follow both brake points after a 378 km/h lock',()=>{
  for(const digital of [false,true]){
    const r=new OrbitRace({solo:true,assist:false}),p=r.player,d=r.road.cars[0]
    r.countdown=0
    Object.assign(p,{s:dock+9.9,speed:105,vz:105,gear:8,y:1,air:true,gates:3,capture:true,targetSpeed:105})
    const controls={digital,assist:false,abs:false,tc:false,throttle:1}
    let input=controls,next=controls,pulse=0
    const braking=new Set()
    until(r,()=>r.finishTime!==null,(p,i)=>{
      assert.ok(!d.wallTimer&&Math.abs(p.x)<5&&Math.abs(d.yaw)<.16)
      if(i%12===0){
        input=next
        const {speed:v,s,x}=p
        // Look through the turn, allowing for the 100 ms input delay
        // and the extra time to wind on steering with the keys.
        const look=s+v*(digital?.33:.27)
        const k=(curvature(look-.16*v)+curvature(look)+curvature(look+.16*v))/3
        const target=k/(1-k*x)-(3*x+3*v*Math.sin(d.heading)+.65*v*d.beta)/v**2
        const lock=digital?deckLock:r.road.tyres.steeringLock(v)
        const demand=pulse+Math.max(-1,Math.min(1,target/lock))
        const steer=digital?Math.round(demand):demand
        pulse=demand-steer
        const cue=stationCue(r,s)
        const brake=cue.guide==='Brake point'||cue.guide.startsWith('Brake for ')
        if(brake)braking.add(cue.target.turn)
        const throttle=brake?0:curvature(s)?digital?(i/12)%2:.5:1
        next={...controls,steer,throttle,brake:+brake}
      }
      return input
    },25)
    assert.ok(braking.has(1)&&braking.has(3))
    assert.ok(!p.resets&&!d.stability&&!d.absEnabled&&!d.tcEnabled)
  }
})

test('a missed gate, excess drift and off-centre arrival all return to a safe retry',()=>{
  for(const [where,change,reason] of [
    [gates[0].s-5,{x:32},/gate 1/],
    [dock-3,{vz:90,vx:16},/Drifting left/],
    [dock-3,{x:10},/Right of deck/],
    [dock-3,{y:9},/Too high/]
  ]){
    const r=new OrbitRace({solo:true}),p=r.player
    until(r,c=>c.s>=where)
    Object.assign(p,change)
    until(r,c=>c.resets===1,()=>full,.3)
    assert.match(r.message,reason)
    assert.ok(p.ghost>0)
    if(where<gates[0].s){
      assert.ok(p.s<launch&&p.speed<launchSpeed&&!p.air)
      assert.equal(p.gates,0)
    }else{
      assert.equal(p.s,gates.at(-1).s)
      assert.ok(p.air&&!p.capture&&p.gates===gates.length)
    }
    assert.equal(p.lap,1)
    assert.deepEqual(r.laps,[])
    const time=r.time
    until(r,c=>c.capture)
    assert.ok(r.time>time&&p.gates===3&&p.resets===1)
  }
})

test('flight contacts transfer equal momentum and allow vertical passes',()=>{
  const r=new OrbitRace(),[a,b]=r.cars
  Object.assign(a,{air:true,s:launch+30,vz:-80})
  Object.assign(b,{air:true,s:a.s+3,vz:-60,x:a.x,y:5})
  r.contacts()
  assert.equal(a.vz,-80)
  b.y=0
  r.contacts()
  assert.ok(a.impact>0&&b.impact>0&&a.vz>b.vz)
  near(a.vz+b.vz,-140)
})

test('steering and pitch can offset a guided line, then a manual retry restarts the seal',()=>{
  const r=new OrbitRace({solo:true,laps:3}),p=r.player
  until(r,c=>c.lap===2&&c.air,()=>full,90)
  const start=p.s
  until(r,c=>c.s>start+100,()=>({throttle:1,steer:.5,pitch:.6}))
  const ref=reference(p.s)
  assert.ok(p.x>ref.x+2&&p.y>ref.y+3)
  const time=r.time
  r.recover()
  r.tick(dt,full)
  assert.ok(p.s>length&&p.s<length+launch)
  assert.ok(r.time>time&&p.lap===2&&p.resets===1)
  assert.equal(p.canopy,0)
  assert.equal(p.jets,0)
  until(r,c=>c.air)
  assert.equal(p.canopy,1)
  assert.equal(p.jets,1)
  assert.equal(r.laps.length,1)
})

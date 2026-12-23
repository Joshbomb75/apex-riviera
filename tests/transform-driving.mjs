import assert from 'node:assert/strict'
import test from 'node:test'
import {Race} from '../src/physics.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace,diveCue} from '../src/dive/race.js'
import {curvature} from '../src/dive/course.js'
import {setDrivingMode} from '../src/flight/ground.js'
import {FlightReplay} from '../src/flight/replay.js'

const dt=1/120
const courses=[['canyon',CanyonRace],['fjord',CanyonRace],['orbit',OrbitRace],['dive',DiveRace]]
const manual={manual:true,assist:false,abs:false,tc:false,digital:true,steer:0,throttle:1,brake:0}
const setup={frontWing:7,rearWing:8,bias:59,springs:6,pressure:22,chassis:2}
const guided={assist:true},direct={assist:false,approach:'cues'}
const paddle=(p,i)=>i%18?0:p.rpm>.96&&p.gear<8?1:p.rpm<.62&&p.gear>1?-1:0

// Use the same inputs and distances on a straight test pad and all four
// launch lanes. No changes to the vehicle speed, gear or wheel state.
for(const [course,Type] of [['road',Race],...courses]){
  test(course+' holds first at the limiter, accepts one shift and rejects a rolling over-rev',()=>{
    const r=Type===Race?new Race({length:2000,width:40,curvature:()=>0},0):new Type({course,solo:true})
    const d=(r.road??r).cars[0],p=r.player??d
    r.countdown=0
    p.x=0
    function run(ticks,commands){
      const input={...manual,...commands}
      for(let i=0;i<ticks;i++)(r.tick??r.step).call(r,dt,input)
    }
    run(535)
    assert.ok(p.manual&&p.gear===1&&p.speed>30&&p.speed<31.2)
    assert.ok(!d.absEnabled&&!d.tcEnabled&&!d.stability)
    run(1,{shift:1})
    assert.ok(p.gear===2&&d.cut>0)
    run(67)
    assert.ok(p.gear===2&&p.speed>36)
    run(1,{shift:-1})
    assert.ok(p.gear===2&&d.shiftDenied>0)
    assert.equal(p.shiftDenied,d.shiftDenied,'The cockpit sees the rejected shift on this tick')
    run(56,{brake:1,throttle:0})
    assert.ok(d.lockup>.8)
    run(1,{shift:-1})
    assert.ok(p.gear===1&&!d.shiftDenied)
    run(180,{manual:false})
    assert.ok(!p.manual&&p.gear>1)
    const speed=p.speed
    run(1)
    assert.ok(p.manual&&p.gear>1&&Math.abs(p.speed-speed)<.25)
  })
}

for(const [course,Type] of courses){
  test(course+' cockpit replay preserves the exact rejection tick, a repeat press and a successful upshift',()=>{
    const r=new Type({course,solo:true}),d=r.road.cars[0]
    const tape=new FlightReplay(),history=[]
    r.countdown=0
    r.player.x=0
    for(let i=1;i<=618;i++){
      const shift=i===536||i===612?1:i===605||i===610?-1:0
      r.tick(dt,{...manual,shift})
      if(i<600)continue
      tape.record(r)
      history.push({time:r.time,denied:d.shiftDenied,gear:d.gear})
      assert.equal(tape.at(Infinity).player.shiftDenied,d.shiftDenied)
    }
    assert.equal(history[4].denied,0)
    assert.ok(history[5].denied>0&&history[5].gear===2)
    assert.ok(history[10].denied>history[9].denied)
    assert.ok(history[12].gear===3&&!history[12].denied)
    for(const {time,gear,denied} of history.reverse()){
      for(const offset of [0,.99*dt]){
        const p=tape.at(time+offset).player
        assert.equal(p.gear,gear)
        assert.equal(p.shiftDenied,denied)
      }
    }
  })

  if(course!=='dive')test(course+' can recover a first-gear launch and try again with no aids',()=>{
    const r=new Type({course,solo:true,assist:false}),p=r.player,d=r.road.cars[0]
    for(let i=0;i<24/dt&&!p.resets;i++)r.tick(dt,manual)
    assert.ok(p.resets===1&&p.gear===1&&p.manual&&p.rpm<=1&&!p.air)
    assert.ok(!d.stability&&!d.absEnabled&&!d.tcEnabled&&!d.reverseReady)
    for(let i=0;i<10/dt&&!p.air;i++)r.tick(dt,{...manual,shift:paddle(p,i)})
    assert.ok(p.air&&!p.aided&&p.manual&&p.gear>1&&p.resets===1)
  })

  test(course+' keeps pilot guidance separate from driver aids, tuning and opponent settings',()=>{
    const r=new Type({course}),p=r.player,[d,bot]=r.road.cars
    setDrivingMode(r,direct,{...manual,...setup,assist:true,tc:true})
    assert.equal(r.approach,'cues')
    assert.ok(p.manual&&!p.aided&&d.stability&&d.tcEnabled&&!d.absEnabled)
    r.tick(dt,{...manual,shift:-1})
    assert.equal(p.gear,1)
    r.countdown=0
    r.tick(dt,{...manual,assist:true,tc:true,setup,shift:1})
    assert.ok(p.gear===2&&!p.aided&&d.stability&&d.tcEnabled&&!d.absEnabled)
    assert.equal(d.frontWing,7)
    assert.equal(d.rearWing,8)
    assert.equal(d.bias,.59)
    assert.equal(d.springs,6)
    assert.equal(d.pressure,22)
    assert.ok(r.road.playerTyres.aeroGrip>r.road.tyres.aeroGrip)
    assert.ok(!bot.manual&&bot.gear===1&&bot.stability&&bot.tcEnabled&&bot.absEnabled)
    assert.equal(bot.pressure,23)
    assert.equal(bot.frontWing,5)
    const time=r.time
    setDrivingMode(r,guided,{...manual,abs:true,manual:false})
    assert.equal(r.time,time)
    assert.ok(!p.manual&&p.gear===1&&p.aided&&!d.stability&&d.absEnabled&&!d.tcEnabled)
    assert.equal(r.approach,'manual')
    assert.equal(d.frontWing,5)
    assert.equal(r.road.playerTyres.aeroGrip,r.road.tyres.aeroGrip)
  })

  test(course+' completes a manual lap, with no shifts from pitch or a pause during the crossing',()=>{
    const r=new Type({course,solo:true}),p=r.player,d=r.road.cars[0]
    const profile={...manual,assist:true,abs:true,tc:true}
    const tape=new FlightReplay()
    setDrivingMode(r,guided,profile)
    let launchGear,paused=false,landed=false,shifted=false
    for(let i=0;i<120*90 && r.finishTime===null;i++){
      if(p.air&&p.gates>0&&!paused){
        // Change the transmission while flying. Neither the setup menu nor
        // the pitch paddles may advance the car or disturb a scored gate.
        const before=[r.time,p.s,p.gates,p.gear]
        setDrivingMode(r,direct,{...manual,...setup,manual:false})
        assert.ok(!p.aided&&!p.manual&&r.approach==='cues')
        assert.ok(!d.stability&&!d.absEnabled&&!d.tcEnabled&&d.frontWing===7)
        setDrivingMode(r,guided,profile)
        assert.ok(d.stability&&d.absEnabled&&d.tcEnabled&&d.frontWing===5)
        assert.deepEqual([r.time,p.s,p.gates,p.gear],before)
        paused=true
      }
      const air=p.air,gear=p.gear
      // One paddle pulse at a time on pavement. Deliberately supply an
      // invalid continuous downshift in flight, even on the tick of landing.
      const shift=air?-1:paddle(p,i)
      r.tick(dt,{...profile,shift})
      if(air!==p.air)tape.record(r)
      if(!air&&p.air)launchGear=p.gear
      if(air&&p.air)assert.equal(p.gear,launchGear)
      if(air&&!p.air){
        landed=true
        assert.ok(p.manual&&p.gear>1&&p.gear===d.gear&&p.rpm<=1)
        assert.ok(!d.shiftDenied&&!d.shiftTime&&!d.cut&&!d.reverseReady)
        const frame=tape.at(r.time).player
        assert.ok(frame.manual&&!frame.air&&frame.gear===p.gear)
      }else if(landed&&gear!==p.gear){
        assert.equal(p.gear-gear,shift)
        shifted=true
      }
    }
    assert.ok(launchGear>1&&paused&&landed&&shifted)
    assert.equal(p.resets,0)
    assert.ok(r.finishTime>0&&p.manual)
    assert.equal(r.laps.length,1)
  })
}

test('a denied reverse shift survives seeking, expires across a replay wrap and clears on restart',()=>{
  const tape=new FlightReplay(),r=new DiveRace()
  r.countdown=0
  const step=commands=>{r.tick(dt,{...manual,...commands});tape.record(r)}
  step({throttle:0,shift:-1})
  for(let i=0;i<52;i++)step()
  assert.equal(r.player.gear,-1)
  assert.ok(r.player.speed>.25)
  step({shift:1})
  const blocked=r.time,remaining=r.player.shiftDenied
  assert.ok(remaining>0)
  for(let i=0;i<90;i++)step()
  assert.equal(tape.at(blocked-.01*dt).player.shiftDenied,0)
  assert.equal(tape.at(blocked).player.shiftDenied,remaining)
  assert.equal(tape.at(Infinity).player.shiftDenied,0)
  const bytes=[...Object.values(tape),...Object.values(tape.impacts)]
    .reduce((sum,a)=>sum+(ArrayBuffer.isView(a)?a.byteLength:0),0)
  assert.ok(bytes<24_000_000)
  const wrap=tape.times.length*4
  for(let i=145;i<=wrap+60;i++){
    r.time=i*dt
    tape.record(r)
  }
  assert.ok(tape.start>0)
  assert.equal(tape.at(wrap*dt+blocked).player.shiftDenied,0)
  const next=new DiveRace()
  tape.record(next)
  assert.equal(tape.end,0)
  assert.equal(tape.at(blocked).player.shiftDenied,0)
})

test('Borealis Direct returns to an unassisted manual drive on wet tyres',()=>{
  const r=new DiveRace({solo:true,assist:false}),p=r.player,d=r.road.cars[0]
  const queue=[]
  let command,landed=false
  for(let i=0;i<100/dt&&!r.finishTime;i++){
    if(i%18===0){
      const {steer,pitch}=diveCue(p)
      command={steer,pitch,throttle:1}
    }
    queue.push(command)
    let input=queue.length>18?queue.shift():{throttle:1}
    if(!p.air){
      // Script the driver's stick and pedals, easing off for the wet
      // hairpin. A full brake application here locks the unaided tyres.
      const v=p.speed,side=v*Math.sin(d.heading)
      const turn=curvature(p.s+.135*v)-(3.9*p.x+3.2*side)/Math.max(16,v)**2
      const target=p.targetSpeed*(p.gates===3 ? .94 : 1)
      input={steer:turn/r.road.tyres.steeringLock(v),shift:paddle(p,i),
        brake:Math.min(.52,(v-target)*.21),throttle:Math.min(.8,(target+1-v)*.35)}
    }
    const diving=p.air
    r.tick(dt,{...manual,digital:false,...input})
    if(diving&&!p.air){
      landed=true
      assert.ok(p.wetTyres===1&&p.gear>1)
    }
    assert.ok(!p.aided&&p.manual)
    if(landed)assert.ok(!d.stability&&!d.absEnabled&&!d.tcEnabled&&Math.abs(p.x)<2)
  }
  assert.ok(landed&&r.finishTime>0&&p.gates===3&&p.resets===0)
})

test('Borealis · taking Direct control clears only an uncommitted Assisted choice',()=>{
  for(const commit of [false,true]){
    const race=new DiveRace({assist:true,solo:true}),p=race.player
    for(let i=0;i<2600&&(commit?!p.gates:p.s<642);i++)
      race.tick(dt,{throttle:1,pitch:p.air&&p.s<610?-1:0})
    assert.ok(p.air&&p.selection===2&&p.route===(commit?2:0))
    setDrivingMode(race,guided)
    assert.equal(p.selection,2)
    setDrivingMode(race,direct)
    assert.equal(p.route,commit?2:0)
    assert.equal(p.selection,commit?2:0)
    for(let i=0;i<120&&!p.gates;i++)race.tick(dt,{throttle:1})
    assert.equal(p.route,commit?2:1)
    setDrivingMode(race,guided)
    assert.equal(p.route,commit?2:1)
  }
})

for(const course of ['canyon','fjord'])for(const selected of [8,4]){
  test(course+' manual touchdown from '+selected+' keeps a safe ratio or rematches an over-rev',()=>{
    const r=new CanyonRace({course,solo:true,assist:true}),p=r.player,d=r.road.cars[0]
    const tape=new FlightReplay(),history=[]
    const safe=selected===8,expected=safe?8:course==='canyon'?6:7
    const redline=safe?97:expected===6?82:89
    let contact
    for(let i=0;i<3800;i++){
      const air=p.air
      const shift=air?-1:contact?0:p.gear<selected&&p.rpm>.78&&!d.shiftTime?1:0
      r.tick(dt,{manual:true,assist:true,throttle:air&&safe?.35:1,shift})
      if(r.countdown)continue
      tape.record(r)
      if(p.air){
        assert.equal(p.gear,selected)
        continue
      }
      if(air){
        assert.equal(p.contactTime,r.time)
        assert.equal(p.resets,0)
        assert.equal(p.gates,r.route.gates.length)
        assert.ok(safe?p.speed<65:p.speed>65)
        contact=i
        history.push([r.time-dt,true,selected])
        assert.equal(p.gear,expected,'contact at '+p.speed+' m/s from gear '+selected)
        assert.ok(Math.abs(p.rpm-p.speed/redline)<1e-12)
      }
      if(!contact)continue
      assert.ok(p.manual&&d.manual&&d.gear===expected&&p.gear===expected)
      assert.ok(!d.cut&&!d.shiftTime&&!d.shiftDenied&&!d.reverseReady&&!d.stopReverse)
      history.push([r.time,false,expected])
      if(i===contact+2)break
    }
    assert.equal(history.length,4)
    const change=safe?-1:1
    r.tick(dt,{manual:true,assist:true,throttle:1,shift:change})
    assert.equal(p.gear,expected+change)
    assert.ok(d.cut>0&&d.shiftTime>0)
    tape.record(r)
    history.push([r.time,false,p.gear])
    for(const [time,air,gear] of history){
      const frame=tape.at(time).player
      assert.ok(frame.manual&&frame.air===air&&frame.gear===gear)
    }
  })
}

test('fourth gear touchdown at and just above redline',()=>{
  for(const speed of [65,65.000001]){
    const r=new CanyonRace({solo:true}),p=r.player,d=r.road.cars[0]
    Object.assign(p,{manual:true,air:true,gear:4,gates:r.route.gates.length,x:0,speed,
      climb:0,bank:0,heading:0,vertical:0})
    Object.assign(d,{manual:true,gear:4})
    r.time=10
    r.land(p)
    assert.equal(p.contactTime,10)
    assert.equal(p.gear,speed===65?4:5)
  }
})

test('saved gate speed cannot preselect or reject the landing ratio',()=>{
  // Construct the gate crossing and contact independently of the flight path.
  for(const course of ['canyon','fjord'])for(const speed of [63,74,74.000001]){
    const r=new CanyonRace({course,solo:true}),p=r.player,d=r.road.cars[0]
    const gates=r.route.gates,g=gates.at(-1)
    r.countdown=0
    Object.assign(p,{gear:5,manual:true,speed:80})
    Object.assign(d,{gear:5,manual:true})
    r.takeoff(p)
    Object.assign(p,{s:g.s-.01,x:g.x,y:g.y,gates:gates.length-1})
    r.tick(dt,{manual:true,throttle:1})
    assert.ok(p.gates===gates.length&&r.recover()&&p.air&&p.speed>74)
    setDrivingMode(r,guided,manual)
    Object.assign(p,{s:r.route.touchdown,x:0,y:0,heading:0,bank:0,vertical:0,climb:0,speed})
    r.land(p)
    assert.equal(p.contactTime,r.time)
    assert.equal(p.gear,speed<=74?5:6)
    assert.equal(d.gear,p.gear)
    assert.ok(!p.limiter&&!d.cut&&!d.shiftTime)
  }
})

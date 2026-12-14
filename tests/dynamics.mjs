import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/physics.js'
import {Recorder} from '../src/film.js'

const step = 1/120
// A wide, flat test pad isolates tyre effects without any wall contacts.
const pad = {length: 2000, width: 150, curvature: () => 0}
const coast = {steer:0, throttle:0, brake:0, assist:false, digital:false}
function rig(speed, wet = false, gear = 1, opponents = 0) {
  const race = new Race(pad,opponents,wet)
  const p = race.cars[0]
  Object.assign(p,{speed, gear, x:0})
  return {p, race, run(ticks,input={}) {
    for(let n=0;n<ticks;n++) race.step(step,{...coast, ...input})
    return p
  }}
}

test('manual limiter, single paddle shifts, over-rev rejection and rev matching',()=>{
  const {run,p} = rig(0)
  let cut = false
  for (let i=0;i<560;i++) {
    run(1,{manual:true,throttle:1})
    cut ||= p.limiter
  }
  assert.ok(cut && p.gear===1 && p.speed>30 && p.speed<31.2)
  run(1,{manual:true,throttle:1,shift:1})
  assert.ok(p.cut>0 && p.gear===2 && p.shiftDirection===1)
  run(70,{manual:true,throttle:1})
  assert.ok(p.speed>33 && p.gear===2)
  run(1,{manual:true,shift:-1})
  assert.ok(p.shiftDenied>0 && p.gear===2)
  run(75,{manual:true,brake:.68,abs:true})
  const rpm=p.rpm
  run(1,{manual:true,shift:-1})
  assert.ok(p.gear===1 && p.shiftDirection===-1 && p.rpm>rpm && !p.shiftDenied)
})

test('a lower engaged gear increases engine braking at equal speed',()=>{
  const lower=rig(40,false,2).run(40,{manual:true})
  const higher=rig(40,false,5).run(40,{manual:true})
  assert.ok(lower.engineBrake>higher.engineBrake && lower.speed<higher.speed)
})

test('a wet power slide can spin through 360 degrees and play continuously in replay',()=>{
  const {p,race,run}=rig(33,true,2)
  const recorder=new Recorder(race)
  let reversed=false
  for(let i=0;i<360;i++){
    run(1,{steer:i<84?.8:0,throttle:i>42 && i<160?1:0})
    reversed ||= p.omegaFL<0 && p.omegaFR<0
    recorder.record(race)
  }
  assert.ok(reversed && p.yaw>Math.PI*2 && !p.impact)
  let yaw=0
  for(let i=0;i<350;i++){
    const c=recorder.at(i*step).cars[0]
    assert.ok(Math.abs(c.yaw-yaw)<.08)
    yaw=c.yaw
  }
  const wear=p.wear.slice(),temps=p.temps.slice()
  race.recover()
  assert.deepEqual(p.wear,wear)
  assert.deepEqual(p.temps,temps)
  assert.equal(p.yaw,0)
  assert.ok(run(20,{throttle:1}).speed>18)
})

test('temperature and wear change braking grip at individual tyres',()=>{
  function stop(temp,wear){
    const {run,p}=rig(55,false,4)
    p.temps.fill(temp)
    p.wear.fill(wear)
    return run(80,{brake:1,abs:true})
  }
  const optimal=stop(94,0)
  assert.ok(optimal.speed<stop(39,0).speed)
  assert.ok(optimal.speed<stop(145,0).speed)
  assert.ok(optimal.speed<stop(94,.75).speed)
  const slide=rig(32,true,2).run(62,{throttle:1,steer:.85})
  assert.ok(slide.temps[2]>slide.temps[0] && slide.wear[2]>slide.wear[0])
  assert.notEqual(slide.wear[2],slide.wear[3])
})

test('aero wake reduces front loading and disappears in clean air',()=>{
  const {race,p,run}=rig(62,false,5,1)
  const rival=race.cars[1]
  Object.assign(rival,{x:0,s:16,speed:62,gear:5})
  for(let i=0;i<60;i++){
    rival.x=0
    run(1,{throttle:1})
  }
  assert.ok(p.dirtyAir>.5)
  const wake=p.downforce/(p.speed*p.speed)
  const split=(p.loads[0]+p.loads[1])/(800*9.81+p.downforce)
  rival.s+=160
  run(90,{throttle:1})
  assert.ok(p.dirtyAir<.05 && p.downforce/(p.speed*p.speed)>wake)
  assert.ok((p.loads[0]+p.loads[1])/(800*9.81+p.downforce)>split)
})

test('brake balance, cold pressure, wings and spring stiffness affect the car',()=>{
  const bias=value=>rig(55,false,4).run(30,{brake:.97,setup:{bias:value}})
  assert.ok(bias(66).skid[0]>bias(54).skid[0])
  assert.ok(bias(66).skid[2]<bias(54).skid[2])
  const pressure=value=>rig(55,false,4).run(140,{setup:{pressure:value}})
  assert.ok(pressure(20).temps[0]>pressure(26).temps[0])
  const aero=value=>rig(83,false,8).run(1,{setup:{frontWing:value,rearWing:value}})
  assert.ok(aero(9).downforce>aero(1).downforce && aero(9).drag>aero(1).drag)
  const springs=value=>rig(94,false,8).run(80,{throttle:1,setup:{springs:value}})
  const soft=springs(1),firm=springs(9)
  assert.ok(soft.bottoming>.25 && firm.bottoming===0 && soft.ride<firm.ride)
  assert.ok(soft.downforce<firm.downforce)
})

test('wet film affects each contact patch and braking on a drying line',()=>{
  const wet=map=>{
    const {run,race}=rig(60,true,4)
    race.surface={waterAt:map}
    return run(55,{brake:1,abs:true})
  }
  const patch=wet((s,x)=>x>0?1:.4)
  assert.ok(patch.water[1]>patch.water[0] && patch.grip[1]<patch.grip[0])
  assert.ok(wet(()=>.4).speed<wet(()=>1).speed)
})

test('small water differences on a straight allow wheelspin without a runaway yaw',()=>{
  const {race,p,run}=rig(0,true)
  race.surface={waterAt:(s,x)=>.84+.06*Math.sin(s*.43+x)}
  let spin=0
  for(let i=0;i<670;i++){
    run(1,{throttle:1})
    spin=Math.max(spin,p.wheelspin)
  }
  assert.ok(spin>.35 && p.speed>55)
  assert.ok(Math.abs(p.yaw)<.05 && Math.abs(p.x)<1)
})

test('a right kerb transient transfers tyre load at the front before the rear',()=>{
  const track={width:14,length:1000,curvature:s=>s>8?.01:0}
  const race=new Race(track,0)
  const p=race.cars[0]
  Object.assign(p,{s:-2,x:6.62,speed:36,gear:2})
  for(let i=0;i<5;i++)race.step(step,coast)
  assert.ok(p.loads[1]-p.loads[0]>700 && Math.abs(p.loads[3]-p.loads[2])<150)
  for(let i=0;i<11;i++)race.step(step,coast)
  assert.ok(p.loads[3]-p.loads[2]>700)
  assert.ok(Math.abs(p.loads.reduce((sum,n)=>sum+n)-800*9.81-p.downforce)<1e-5)
})

test('opposing vehicles lose speed in head-on contact after a spin',()=>{
  const {race,p}=rig(28,false,1,1)
  const rival=race.cars[1]
  Object.assign(rival,{s:5,x:0,speed:28,heading:Math.PI,yaw:Math.PI})
  race.contact(p,rival)
  assert.ok(p.speed<4 && rival.speed<4)
  assert.ok(p.impact>0 && rival.impact>0)
  assert.ok(Number.isFinite(race.speedLimit(-5000)))
})

test('rotor work heats the front axle, loses bite when too hot and cools off the pedal',()=>{
  function stop(t){
    const {p,run}=rig(90,false,6)
    p.brakeTemp.fill(t)
    run(72,{brake:.65,abs:true})
    return {p,run}
  }
  const normal=stop(355),overheated=stop(1260)
  const peak=normal.p.brakeTemp[0]
  assert.ok(peak>600 && peak>normal.p.brakeTemp[2])
  assert.equal(normal.p.brakeFade,0)
  assert.ok(overheated.p.brakeFade>.3 && overheated.p.speed>normal.p.speed+4)
  normal.run(120)
  assert.ok(normal.p.brakeTemp[0]<peak)
})

test('combined braking warns before the tyres lock and respects the grip ellipse',()=>{
  const loaded=rig(58,false,6).run(72,{steer:.45,brake:.6,abs:true})
  const coast=rig(58,false,6).run(72,{steer:.45})
  assert.ok(loaded.tyreWarning>.4 && loaded.tyreWarning>coast.tyreWarning)
  assert.ok(loaded.utilisation.every(v=>v>0 && v<=1))
  assert.ok(loaded.deflection[0]>loaded.deflection[1])
  assert.equal(loaded.lockup,0)
})

test('a lock-up leaves a repeating flat spot through recovery and replay, ABS prevents it',()=>{
  const {p,race,run}=rig(60,false,6)
  const film=new Recorder(race)
  for(let i=0;i<72;i++){run(1,{brake:1});film.record(race)}
  const spot=p.flat[0]
  assert.ok(spot>.25)
  assert.ok(rig(60,false,6).run(72,{brake:1,abs:true}).flat.every(x=>x===0))
  run(40)
  let max=0,min=1
  for(let i=0;i<60;i++){
    run(1)
    max=Math.max(max,p.thump[0])
    min=Math.min(min,p.thump[0])
  }
  assert.ok(max-min>.2)
  assert.ok(race.recover())
  assert.ok(p.flat[0]>=spot)
  const replay=film.at(film.end).cars[0]
  assert.ok(replay.flat[0]>.15 && replay.brakeTemp[0]>355)
  assert.ok(film.at(film.start).cars[0].flat.every(v=>!v))
  assert.ok(p.flat[0]>=spot)
})

test('tight low-speed turns preserve the calibrated wheel angle through launch',()=>{
  for(const wet of [false,true])for(const side of [-1,1]){
    const {p,run}=rig(0,wet)
    const steering={steer:.6*side,wheel:true}
    run(45,steering)
    const parked=p.steer
    let peak=0
    // A normal turn points the velocity inward relative to the nose,
    // especially at walking speed. It must not activate slide correction.
    for(let tick=0;tick<500&&p.speed<11;tick++){
      run(1,{...steering,throttle:.32})
      assert.ok(Math.abs(p.steer-parked)<.0001)
      peak=Math.max(peak,-side*p.beta)
    }
    assert.ok(p.speed>=11&&peak>.10)
  }
})

test('wet wheelspin builds progressively and can be caught with a lift and countersteer',()=>{
  const {p,run,race}=rig(33,true,2)
  run(42,{steer:.6})
  let drop=0,peak=0
  for(let tick=0;tick<18;tick++){
    const g=p.latG
    run(1,{steer:.6,throttle:1})
    drop=Math.max(drop,g-p.latG)
    peak=Math.max(peak,p.wheelspin)
    assert.ok(p.utilisation.every(u=>u>=0&&u<=1))
  }
  assert.ok(peak>.65&&drop<.08)
  assert.ok(p.rearWarning>.75&&p.frontWarning<.12&&p.oversteer<.15)
  for(let i=0;i<60&&p.beta>.01;i++)run(1,{steer:-.65})
  run(120)
  assert.ok(Math.abs(p.beta)<.005&&Math.abs(p.yawRate)<.05&&p.wheelspin<.01)
  assert.ok(race.recover())
  assert.equal(p.frontWarning+p.rearWarning,0)
})

test('front tyre warning builds before turn-in saturates either axle',()=>{
  const {p,run}=rig(33,false,5)
  run(20,{steer:.7,brake:.7,abs:true})
  assert.ok(p.frontWarning>.62&&p.rearWarning<.5)
  assert.ok(p.lockup===0&&p.understeer<.1&&p.oversteer<.1)
})

test('small centre corrections gain precision on a stick while full lock and wheel travel are unchanged',()=>{
  for(const steer of [-1,-.5,-.04,0,.04,.5,1]){
    const stick=rig(0).run(180,{steer}).lock
    const wheel=rig(0).run(180,{steer,wheel:true}).lock
    assert.ok(Math.abs(wheel-steer)<.0001)
    const baseline=steer*(.6+.4*Math.abs(steer))
    if(Math.abs(steer)===.04){
      assert.equal(Math.sign(stick),Math.sign(steer))
      assert.ok(Math.abs(stick)<.93*Math.abs(baseline))
    }else assert.ok(Math.abs(stick-baseline)<.0001)
  }
})

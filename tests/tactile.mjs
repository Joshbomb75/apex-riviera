import assert from 'node:assert/strict'
import test from 'node:test'
import {Object3D,PerspectiveCamera} from 'three'
import {Race} from '../src/physics.js'
import {resetTyres} from '../src/tyres.js'
import {strikeBarrier} from '../src/barrier.js'
import {Recorder} from '../src/film.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import {FlightReplay} from '../src/flight/replay.js'
import {eventCamera} from '../src/flight/camera.js'
import {FreeLook} from '../src/freeLook.js'
import * as orbit from '../src/orbit/course.js'
import * as dive from '../src/dive/course.js'
import {Feedback} from '../src/feedback.js'
import {EventRumble} from '../src/flight/rumble.js'

function recorder(){
  const pulses=[]
  return {index:0,pulses,vibrationActuator:{playEffect(type,p){
    assert.equal(type,'dual-rumble')
    pulses.push(p)
  }}}
}
test('gear changes differ in character and do not fire on re-entry',()=>{
  const pad=recorder(),motor=new Feedback()
  const car={s:0,gear:3,speed:60,oversteer:0,understeer:0,impact:0,shock:0,lockup:0,wheelspin:0,curb:0}
  for(const [i,g] of [3,4,4,3].entries()){
    car.gear=g
    motor.update(pad,car,100*i,.5)
  }
  assert.equal(pad.pulses.length,2)
  const [a,b]=pad.pulses
  assert.ok(a.strongMagnitude>b.strongMagnitude)
  assert.ok(b.weakMagnitude>a.weakMagnitude)
  motor.stop()
  car.gear=1
  motor.update(pad,car,500,.5)
  assert.equal(pad.pulses.length,2)
  car.curb=1
  motor.update(pad,car,600,.5)
  assert.ok(pad.pulses.at(-1).weakMagnitude>0)
})
test('a moving roof is distinguishable from the lock, shutter and fin',()=>{
  const pad=recorder(),motor=new EventRumble()
  const car={air:false,deploy:0}
  for(const [i,values] of [{},{canopy:.65},{canopy:1},{covers:1},{fins:1},{}].entries())
    motor.update(pad,Object.assign(car,values),i*100,1)
  const [slide,lock,shutter,fin]=pad.pulses
  assert.equal(pad.pulses.length,4)
  assert.ok(lock.strongMagnitude>slide.strongMagnitude)
  assert.ok(shutter.weakMagnitude>fin.weakMagnitude)
  assert.ok(fin.weakMagnitude>slide.weakMagnitude)
  motor.update(pad,{...car,air:true},999,0)
  assert.equal(pad.pulses.length,4)
})

const dt=1/120
const straight={width:14,length:3000,curvature:()=>0}
const courses=[['canyon',CanyonRace],['fjord',CanyonRace],['orbit',OrbitRace,orbit],['dive',DiveRace,dive]]
const close=(a,b,tolerance)=>assert.ok(Math.abs(a-b)<tolerance,a+' versus '+b)

test('a brush, side blow and square hit have distinct motor balance with no repeated kick',()=>{
  function hit(Motor,angle,speed,strength){
    const car=new Race(straight,0).cars[0]
    Object.assign(car,{x:7,yaw:angle,heading:angle,speed,air:false})
    const pad=recorder(),motor=new Motor()
    motor.update(pad,car,0,strength)
    strikeBarrier({},car,1,dt)
    motor.update(pad,car,100,strength)
    const impulse=pad.pulses[0]
    for(let i=1;i<12;i++){
      car.impact*=Math.exp(-9*dt)
      car.heading=angle
      strikeBarrier({},car,1,dt)
      motor.update(pad,car,100+i*70,strength)
    }
    // An ongoing rub can still excite the light motor.
    assert.ok(pad.pulses.slice(1).every(p=>p.strongMagnitude===0))
    if(angle<.1&&strength)assert.ok(pad.pulses.at(-1).weakMagnitude>.1)
    return impulse
  }
  for(const Motor of [Feedback,EventRumble]){
    const brush=hit(Motor,.016,58,1)
    const side=hit(Motor,.18,58,1)
    const nose=hit(Motor,Math.PI/2,20,1)
    assert.ok(brush.strongMagnitude<side.strongMagnitude&&side.strongMagnitude<nose.strongMagnitude)
    assert.ok(side.weakMagnitude>side.strongMagnitude&&nose.weakMagnitude<nose.strongMagnitude)
    const reduced=hit(Motor,.18,58,.5)
    for(const key of ['weakMagnitude','strongMagnitude'])assert.equal(reduced[key],side[key]/2)
    assert.equal(hit(Motor,Math.PI/2,20,0),undefined)
  }
})

test('two real pairs in one 30 Hz frame survive seeks, and weaker contact cannot replace a stronger one',()=>{
  const race=new Race(straight,2)
  for(const [i,s,speed] of [[0,100,44],[1,94.53,53],[2,105.92,27]]){
    const car=race.cars[i]
    Object.assign(car,{s,x:0,speed,gear:3})
    resetTyres(car)
  }
  const tape=new Recorder(race),trace=[0]
  for(let i=1;i<=4;i++){
    race.step(dt,{throttle:0,brake:0,steer:0,assist:false,manual:true})
    tape.record(race)
    trace.push(race.cars[0].impact)
  }
  assert.ok(trace[1]>.6&&trace[2]<trace[1]&&trace[3]>trace[1]&&trace[4]<trace[3])
  for(const i of [3,1,2,0,4]){
    close(tape.at(i*dt).cars[0].impact,trace[i],.002)
    if(i>0)close(tape.at(i*dt-1e-8).cars[0].impact,trace[i-1],.002)
  }
  const p=race.cars[0],before=p.impact,side=p.impactSide
  p.heading=.018
  strikeBarrier(race,p,1,dt)
  assert.equal(p.impact,before)
  assert.equal(p.impactSide,side)
  assert.ok(race.recover())
  race.time+=dt
  race.recoveryTime=race.time
  tape.record(race,true)
  for(const t of [race.time,3*dt,race.time]){
    const c=tape.at(t).cars[0]
    close(c.impact,t===race.time?0:trace[3],.002)
    if(t===race.time)assert.equal(c.impactSide,0)
  }
})

test('all driving views remove contact shake at zero, scale it gently, and leave rear view fixed',()=>{
  const car=new Object3D(),glance=new FreeLook()
  for(const [course,Simulation,route] of courses){
    const r=new Simulation({course,solo:true})
    const {x,z}=(route??r.route).sample(r.player.s)
    car.position.set(x,r.player.y,z)
    function draw(view,motion,side,impact,behind=false){
      const camera=new PerspectiveCamera(63,16/9,.065,4300)
      const p={...r.player,speed:40,impact,impactSide:side}
      eventCamera(route?course:'flight',route??r.route,camera,car,p,view,.173,{fov:63,motion},glance,behind)
      return camera
    }
    for(const view of [0,1,2,5])for(const side of [-1,0,1]){
      assert.ok(draw(view,0,side,1).matrixWorld.equals(draw(view,0,side,0).matrixWorld))
      assert.ok(draw(view,1,side,1,true).matrixWorld.equals(draw(view,1,side,0,true).matrixWorld))
      const base=draw(view,1,side,0)
      const full=draw(view,1,side,1),brush=draw(view,1,side,.08)
      const distance=full.position.distanceTo(base.position)
      assert.ok(distance<.023&&distance>brush.position.distanceTo(base.position),[course,view,side,distance].join(' / '))
      assert.ok(full.quaternion.angleTo(base.quaternion)<.004)
    }
  }
})

test('late wall strikes survive launch on both sides and landing stays a single rise',()=>{
  for(const [course,Simulation,route] of courses){
    for(const side of [-1,1]){
      const r=new Simulation({course,assist:false,solo:true}),tape=new FlightReplay()
      const map=route??r.route,p=r.player,d=r.road.cars[0]
      r.countdown=0
      const angle=.1,speed=course==='dive'?45:78
      const edge=(route?r.road.wall:map.width/2-1.05-3.6)-(2.71*Math.sin(angle)+1.015*(Math.cos(angle)-1))
      const launch={s:map.launch-2.4*speed*dt,x:side*(edge-.015),speed,heading:angle*side,gear:5}
      Object.assign(p,launch,{deploy:1,jets:1,canopy:1,y:map.reference(launch.s).y})
      Object.assign(d,launch,{yaw:p.heading})
      resetTyres(d)
      tape.record(r)
      const rows=[]
      for(let i=0;i<8;i++){
        r.tick(dt,{assist:false,throttle:.3})
        tape.record(r)
        if(!p.air)rows.push([r.time,{...p}])
      }
      assert.ok(p.air&&!p.resets&&rows.length===2)
      for(const [time,live] of rows){
        const c=tape.at(time).player
        assert.ok(c.impact>.1&&side*c.impactSide>.9&&c.scrape>.4)
        close(c.impact,live.impact,.002)
        close(c.scrape,live.scrape,.002)
        close(c.impactSide,live.impactSide,.004)
      }
    }
    const r=new Simulation({course,solo:true,wet:true}),tape=new FlightReplay()
    r.countdown=0
    let contact
    for(let i=0;i<47*120&&(!contact||r.time<contact+.15);i++){
      const air=r.player.air
      r.tick(dt,{throttle:1})
      tape.record(r)
      if(air&&!r.player.air)contact=r.time
    }
    assert.ok(contact&&!r.player.resets)
    for(const rate of [.25,.5,1,2])for(const fps of [30,60,120]){
      let rises=0,last=0
      for(let t=contact-.1;t<contact+.1;t+=rate/fps){
        const p=tape.at(t).player
        if(p.impact>last+.025){
          rises++
          assert.ok(!p.air&&t>=contact)
        }
        last=p.impact
      }
      assert.equal(rises,1)
    }
  }
})

test('long replay seeks preserve intermediate ticks and a bounded five-car footprint',()=>{
  const tape=new FlightReplay()
  const bytes=()=>[...Object.values(tape),...Object.values(tape.impacts)]
    .reduce((n,value)=>n+(value?.byteLength??0),0)
  let elapsed=0
  for(let n=0;n<2890*120;n++)elapsed+=dt
  const hit=(i,j)=>[.32,.78,1,0][(i+j)%4]
  for(const [course,Simulation] of courses){
    const r=new Simulation({course}),times=[]
    const ticks=36043
    r.time=elapsed
    tape.record(r)
    const memory=bytes()
    assert.ok(memory<(course==='orbit'?18:24)*1e6)
    for(let i=0;i<ticks;i++){
      r.time+=dt
      times.push(r.time)
      for(const c of r.cars){
        c.impact=hit(i,c.id)
        c.impactSide=i%2?.93:-.93
        c.scrape=hit(i+1,c.id)
      }
      tape.record(r)
    }
    assert.equal(bytes(),memory)
    assert.ok(tape.start>elapsed)
    assert.equal(tape.at(Infinity).time,r.time)
    for(let i=ticks-2;i>64;i-=373)for(const fraction of [0,.45,.99999]){
      const {cars}=tape.at(times[i]+fraction*dt)
      for(const c of cars){
        close(c.impact,hit(i,c.id),.002)
        close(c.impactSide,i%2?.93:-.93,.004)
        close(c.scrape,hit(i+1,c.id),.002)
      }
    }
  }
})

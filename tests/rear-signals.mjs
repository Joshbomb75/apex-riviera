import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Texture} from 'three'
import {rearSignals} from '../src/rearSignals.js'
import {resetTyres} from '../src/tyres.js'
import {transmission,resetTransmission,selectDirection} from '../src/transmission.js'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {Recorder} from '../src/film.js'
import {FlightReplay} from '../src/flight/replay.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'

function signals(id,cell=new Texture(),flare=new Texture()){
  const car=new Group(),draw=rearSignals(car,cell,flare,id)
  const leds=car.getObjectByName('Rear lamp lenses').geometry.attributes.color
  const glow=car.getObjectByName('Rear lamp halos').geometry.attributes.color
  const flame=car.getObjectByName('Exhaust flame')
  const levels=()=>[0,4,8].map(i=>[leds.getX(i),glow.getX(i)])
  return {draw,levels,flame}
}

test('a braking car lights both endplates independently of the centre rain signal and its neighbours',()=>{
  const cell=new Texture(),flare=new Texture()
  const cars=[0,1,2].map(i=>signals(i,cell,flare))
  for(const wet of [false,true]){
    for(const c of cars)c.draw(null,3,wet)
    const off=cars.map(c=>c.levels())
    for(const driver of [1,0,2]){
      const car=cars[driver]
      car.draw({brake:.2},3,wet)
      const [left,right,rain]=car.levels()
      assert.deepEqual(left,right)
      assert.ok(left[0]>off[driver][0][0]*3 && left[1]>off[driver][0][1]*3)
      assert.deepEqual(rain,off[driver][2])
      for(const other of cars)if(other!==car)assert.deepEqual(other.levels(),off[cars.indexOf(other)])
      car.draw({brake:.002},3,wet)
      assert.deepEqual(car.levels(),off[driver])
      car.draw({brake:0},3.3,wet)
      assert.equal(car.levels()[2][1]!==rain[1],wet)
      car.draw(null,3,wet)
    }
  }
})

test('the gearbox latches one short pulse on a loaded change or high-rev downshift blip',()=>{
  const p={speed:24,beta:0,omegaRL:0,omegaRR:0,throttle:1,power:1}
  resetTransmission(p)
  const {draw,flame}=signals(0)
  assert.equal(flame.visible,false)
  const change=shift=>{
    const pulses=[]
    for(let i=0;i<24;i++){
      transmission(p,step,true,i?0:shift)
      draw(p,i*step,false)
      if(flame.visible)pulses.push(i)
    }
    return pulses
  }
  const pulse=Array.from({length:12},(_,i)=>i)
  assert.deepEqual(change(1),pulse)
  p.speed=33
  assert.deepEqual(change(-1),[])
  assert.ok(p.shiftDenied>0&&p.gear===2)
  p.throttle=0
  p.speed=26
  assert.deepEqual(change(-1),pulse.slice(0,8))
  assert.deepEqual(change(1),[])
  p.speed=7
  assert.deepEqual(change(-1),[])
  p.speed=0
  assert.ok(selectDirection(p,{manual:true,throttle:0,shift:-1}))
  p.throttle=1
  p.speed=7
  assert.deepEqual(change(1),[])
  assert.equal(p.gear,-1)
})

test('wet and dry road replays keep gear engagement, lamps and flame on the live tick through reverse seeks',()=>{
  for(const wet of [false,true]){
    const race=new Session(createTrack(),false,wet)
    race.countdown=0
    const tape=new Recorder(race.race),states=[],cars=race.race.cars
    const rigs=cars.map(c=>signals(c.id))
    const input={throttle:1,steer:0,brake:0,assist:true,tc:true,abs:true}
    for(let i=1;i<=940;i++){
      input.brake=+(i===333||i>880)
      race.tick(input,{beep(){}})
      tape.record(race.race)
      states.push({t:race.race.time,cars:cars.map(c=>[c.gear,c.exhaust,c.brake>.05,c.shiftTime])})
    }
    assert.ok(states.some(s=>s.cars[0][1])&&states.some(s=>s.cars[1][1]))
    assert.ok(states.some(s=>s.cars[0][2]&&!s.cars[1][2]))
    for(const {t,cars:expected} of states.reverse()){
      const frame=tape.at(t)
      for(const [i,[gear,flash,braking,shiftTime]] of expected.entries()){
        const c=frame.cars[i],rig=rigs[i]
        rig.draw(c,t,wet)
        assert.equal(c.gear,gear)
        assert.ok(Math.abs(c.shiftTime-shiftTime)<1e-7)
        assert.equal(rig.flame.visible,flash)
        assert.equal(rig.levels()[0][0]>1,braking)
      }
    }
  }
})

test('takeoff and jet propulsion clear the road signals on all four special routes, including between poses',()=>{
  for(const [course,Simulation] of [['canyon',CanyonRace],['fjord',CanyonRace],['orbit',OrbitRace],['dive',DiveRace]]){
    const race=new Simulation({course}),tape=new FlightReplay(),rows=[]
    race.countdown=0
    tape.record(race)
    for(let i=1;i<=2000;i++){
      race.tick(step,{throttle:1,brake:+(i>=394&&i<=399),shift:race.player.air?1:0})
      tape.record(race)
      rows.push({time:race.time,cars:race.cars.map(c=>[c.air,c.exhaust,c.brake>.05])})
      if(race.player.air&&rows.at(-40)?.cars[0][0])break
    }
    assert.ok(race.player.air,course)
    for(const id of [0,1])assert.ok(rows.some(row=>row.cars[id][1]),course)
    for(const {time,cars} of rows.reverse()){
      for(const t of [time,time+step*.5]){
        const frame=tape.at(t)
        for(const [i,[air,flash,braking]] of cars.entries()){
          const c=frame.cars[i]
          assert.equal(c.air,air)
          assert.equal(c.exhaust,flash)
          if(air)assert.equal(flash,false)
          else assert.equal((c.brakeLamp??c.brake)>.05,braking)
        }
      }
    }
  }
})

function wetLanding(cars,throttle){
  const race=new DiveRace({wet:true,cars}),tape=new FlightReplay(),nearRamp=[]
  race.countdown=0
  tape.record(race)
  // Narrows moves the ramp about 100 m further down the course.
  for(let tick=1;tick<=4500;tick++){
    race.tick(step,{throttle:race.player.air?throttle:1,pitch:race.player.gates?0:-1})
    tape.record(race)
    if(tick>=3968){
      const {air,gear,exhaust,speed}=race.cars[1]
      nearRamp.push({tick,time:race.time,air,gear,exhaust,speed})
    }
  }
  const contact=nearRamp.findIndex(c=>!c.air)
  assert.ok(contact>0)
  for(const {time,air,gear,exhaust} of nearRamp.slice().reverse()){
    for(const t of [time,time+step*.5]){
      const c=tape.at(t).cars[1]
      assert.equal(c.air,air)
      assert.equal(c.gear,gear)
      assert.equal(c.exhaust,exhaust)
    }
  }
  return nearRamp.slice(contact-1,contact+4)
}

test('a wet Borealis landing selects second before a rival shifts back to third in the same replay interval',()=>{
  // With three cars and a small lift underwater the first rival arrives
  // just below second gear's 44 m/s limit. Both changes fall between
  // the same two 30 Hz poses, so neither may be inferred from those poses.
  const ramp=wetLanding(3,.979)
  assert.ok(ramp[1].speed<44)
  assert.equal(ramp[1].tick%4,1)
  assert.deepEqual(ramp.slice(0,4).map(c=>[c.gear,c.exhaust]),
    [[3,false],[2,false],[2,false],[3,true]])
})

test('the full wet field keeps third and does not flash on contact above 44 m/s',()=>{
  const ramp=wetLanding(5,1)
  assert.ok(ramp[1].speed>44)
  assert.ok(ramp.every(c=>c.gear===3&&!c.exhaust))
})

test('the last partial pose can cut a pulse short without erasing it or carrying it into a restart',()=>{
  const race=new CanyonRace({solo:true}),tape=new FlightReplay()
  tape.record(race)
  race.time=step
  Object.assign(race.player,{gear:2,exhaust:true})
  tape.record(race)
  assert.equal(tape.at(Infinity).player.exhaust,true)
  assert.equal(tape.at(step-1e-10).player.exhaust,false)
  tape.record(new CanyonRace({solo:true}))
  assert.equal(tape.at(Infinity).player.exhaust,false)
})

test('a steady five percent pedal does not cross the lamp threshold when replayed',()=>{
  const session=new Session(createTrack(),true),tape=new Recorder(session.race)
  const lamp=signals(0),samples=[]
  session.countdown=0
  for(let i=0;i<480;i++){
    const brake=i<180?0:i<360?.05:i<420?.051:.049
    session.tick({throttle:+(i<180),steer:0,brake,assist:false},{beep(){}})
    tape.record(session.race)
    samples.push({time:session.race.time,lit:session.player.brake>.05})
  }
  assert.equal(samples[359].lit,false)
  assert.equal(samples[419].lit,true)
  assert.equal(samples[479].lit,false)
  for(const {time,lit} of samples){
    lamp.draw(tape.at(time).cars[0],time,false)
    assert.equal(lamp.levels()[0][0]>1,lit)
  }
})

// Check both sides of every pulse, including reverse and fractional seeks.
function verifyBlips(tape,trail,drops,gears){
  assert.deepEqual(drops.map(([gear])=>gear),gears)
  for(const [tick,time,gear,hot] of trail.reverse()){
    const c=tape.at(time).cars[2]
    assert.equal(c.gear,gear)
    assert.equal(c.exhaust,hot)
    assert.equal(hot,drops.some(([,,start])=>tick>=start&&tick<start+8))
  }
  for(const [,t] of drops.reverse()){
    for(const delta of [-.5,0,7.5,8.5]){
      assert.equal(tape.at(t+step*delta).cars[2].exhaust,delta>=0&&delta<8)
    }
  }
}

test('rapid automatic downshifts in dry Canyon give four distinct exhaust blips',()=>{
  // On the original lap a slide in traffic triggered these shifts at
  // ticks 5251–5296. Start the rival in a slide instead of requiring a
  // collision on a clean lap. Let the tyres and gearbox do the rest.
  const race=new CanyonRace(),tape=new FlightReplay()
  const c=race.cars[2],d=race.road.cars[2]
  Object.assign(c,{s:3250,x:3,speed:80,gear:6,gates:2})
  Object.assign(d,{s:c.s,x:c.x,speed:c.speed,gear:c.gear})
  resetTyres(d)
  Object.assign(d,{heading:0,beta:-.1,yaw:-.1,yawRate:-3})
  race.countdown=0
  tape.record(race)
  const drops=[],trail=[]
  for(let tick=1;tick<=61;tick++){
    const prev=c.gear,lit=c.exhaust
    race.tick(step,{throttle:1})
    tape.record(race)
    trail.push([tick,race.time,c.gear,c.exhaust])
    if(c.gear<prev){
      assert.ok(!lit&&c.exhaust)
      drops.push([c.gear,race.time,tick])
    }
  }
  assert.equal(drops.length,4)
  assert.ok(drops[3][2]-drops[0][2]<=45&&drops[3][2]+8<=trail.length)
  assert.ok(drops.some((d,i)=>i>0&&d[2]-drops[i-1][2]<=10))
  verifyBlips(tape,trail,drops,[5,4,3,2])
})

test('the dry Ridge field reaches the final climb with distinct rival downshift blips',()=>{
  const race=new CanyonRace(),tape=new FlightReplay()
  race.countdown=0
  tape.record(race)
  const c=race.cars[2],drops=[],trail=[]
  for(let tick=1;race.finishTime===null&&tick<=120*75;tick++){
    const prev=c.gear,lit=c.exhaust
    race.tick(step,{throttle:1})
    tape.record(race)
    if(c.s<race.route.bridge.end)continue
    // A later upshift can also give a flash. Include the exit from
    // the tightest arc, stopping before acceleration on the grid.
    if(c.s>race.route.turns.at(-1).end)continue
    trail.push([tick,race.time,c.gear,c.exhaust])
    if(c.gear<prev){
      assert.ok(!lit&&c.exhaust)
      drops.push([c.gear,race.time,tick])
    }
  }
  assert.ok(race.finishTime>0&&c.s>race.route.turns.at(-1).end)
  assert.ok(trail.some(([tick])=>tick===5251))
  verifyBlips(tape,trail,drops,[7,6,5,4,3])
})

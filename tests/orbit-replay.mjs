import test from 'node:test'
import assert from 'node:assert/strict'
import {DiveRace} from '../src/dive/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {CanyonRace} from '../src/flight/race.js'
import {FlightReplay} from '../src/flight/replay.js'

const dt = 1/120
const near = (x,y,e=1e-6) => assert.ok(Math.abs(x-y)<e, x+' differs from '+y)

test('Earthrise records all five cars, canopy, jets, every gate, capture and deck contact',()=>{
  const race = new OrbitRace({laps:3})
  const tape = new FlightReplay()
  const initial = structuredClone(race.cars)
  tape.record(race)
  const events = [], poses = []
  const keys = ['air','capture','gates','lap']
  const p = race.player
  let prev = {...p}
  while (race.finishTime===null && race.time<240) {
    race.tick(dt,{throttle:1})
    tape.record(race)
    for (const key of keys) {
      if (prev[key]!==p[key]) events.push({key,before:prev[key],after:p[key],time:race.time})
    }
    for (const key of ['jets','canopy']) {
      if ((prev[key]<.5)!==(p[key]<.5)) poses.push({time:race.time,pose:{...p}})
    }
    prev = {...p}
  }
  assert.ok(race.finishTime>0)
  assert.equal(p.resets,0)
  assert.equal(poses.length,12)
  assert.equal(events.filter(e=>e.key==='air').length,6)
  assert.equal(events.filter(e=>e.key==='capture').length,6)
  assert.equal(events.filter(e=>e.key==='gates'&&e.after>0).length,9)
  const finish = tape.at(Infinity)
  assert.equal(finish.course,'orbit')
  assert.equal(finish.assist,true)
  assert.equal(finish.replay,true)
  assert.equal(finish.lap,3)
  assert.equal(finish.position,race.position)
  assert.equal(finish.finishTime,race.finishTime)
  assert.equal(finish.cutTime,-1)
  assert.deepEqual(finish.cars,race.cars)
  assert.equal(finish.road,undefined)
  assert.ok(tape.frames.byteLength<18e6)
  // Scrub backwards and forwards across transitions that fall between
  // samples. A docked car must not still be firing manoeuvring jets.
  for (const {time,key,before,after} of events.reverse()) {
    const event = tape.at(time).player
    assert.equal(tape.at(time-dt*.1).player[key],before)
    assert.equal(event[key],after)
    assert.equal(event.jets,event.deploy)
    if (event.air) assert.equal(event.canopy,1)
    if (key==='air'&&!after) {
      assert.equal(event.y,0)
      assert.equal(event.capture,false)
      assert.equal(event.jets,1)
      assert.equal(event.jetX,0)
    }
    if (key==='air'&&after) {
      const before = tape.at(time-dt*.1).player
      assert.equal(before.y,0)
      assert.equal(before.thrust,0)
    }
  }
  for (const {time,pose} of poses) {
    const frame=tape.at(time).player
    near(frame.jets,pose.jets,.002)
    near(frame.canopy,pose.canopy,.002)
  }
  assert.deepEqual(tape.at(-Infinity).cars,initial)
  const mid=tape.at(18.72)
  assert.ok(mid.player.air)
  assert.ok(Math.hypot(mid.player.vx,mid.player.vz)>50)
  assert.ok(Math.abs(mid.player.jetX)>.1)
  mid.player.jetX=99
  assert.ok(Math.abs(tape.at(mid.time).player.jetX)<=1)
})

test('teleport cuts affect the right camera without interpolating a sealed car through the deck',()=>{
  const race=new OrbitRace({assist:false})
  const tape=new FlightReplay()
  race.countdown=0
  const p=race.player, q=race.cars[1]
  Object.assign(p,{air:true,s:860,y:32,jets:1,deploy:1,canopy:1,thrust:.8,gates:1})
  for(let i=0;i<=12;i++){
    race.time=i*dt
    q.s=i*.5
    if(i===2)race.recover()
    if(i===7)q.resets++
    if(i===9)p.s=315
    tape.record(race)
  }
  const after=tape.at(2*dt)
  assert.equal(after.cutTime,2*dt)
  assert.equal(after.assist,false)
  assert.equal(after.player.air,false)
  assert.equal(after.player.canopy,0)
  assert.equal(after.player.gates,0)
  assert.equal(tape.at(1.9*dt).cutTime,-1)
  assert.equal(tape.at(1.9*dt).player.canopy,1)
  near(tape.at(2.5*dt).cars[1].s,1.25)
  assert.equal(tape.at(7*dt).cutTime,2*dt)
  assert.equal(tape.at(9*dt).cutTime,9*dt)
  assert.deepEqual(tape.at(2*dt),after)
})

test('reusing a replay on other routes changes its layout without leaking channels',()=>{
  const tape = new FlightReplay()
  for (const race of [new OrbitRace(),new CanyonRace(),new CanyonRace({course:'fjord'}),new OrbitRace()]) {
    tape.record(race)
    const frame = tape.at(0)
    assert.equal(frame.course,race.course)
    assert.equal(frame.route,race.route)
    assert.equal(frame.cutTime,-1)
    assert.deepEqual(frame.cars,race.cars)
  }
})

test('only a wing replay retains the intermediate numeric dial on a course change',()=>{
  const tape = new FlightReplay()
  for (const race of [new OrbitRace(),new CanyonRace(),new DiveRace(),new CanyonRace({course:'fjord'}),new OrbitRace()]) {
    tape.record(race)
    const frame = tape.at(0)
    assert.equal(frame.course,race.course)
    assert.equal(frame.route,race.route)
    assert.equal(frame.cutTime,-1)
    if(race instanceof DiveRace){
      // The dive tape omits transient spray and turbulence inputs.
      // Compare the reused tape with a fresh recording of this grid.
      const fresh=new FlightReplay()
      fresh.record(race)
      assert.deepEqual(frame.cars,fresh.at(0).cars)
    }else assert.deepEqual(frame.cars,race.cars)
    for(let i=1;i<=4;i++){
      race.time=i/120
      race.player.rpm=i===2?.81:.64
      tape.record(race)
    }
    const middle=tape.at(2/120)
    near(middle.player.rpm,(frame.player.rpm+.64)/2)
    if(race instanceof CanyonRace){
      assert.equal(middle.dialStep,81)
      assert.equal(tape.dial.byteLength,tape.times.length*3)
    }else{
      assert.equal(middle.dialStep,undefined)
      assert.equal(tape.dial,null)
    }
  }
})

test('the first yaw burst waits for release and intermediate jet commands keep the cockpit reading',()=>{
  const r=new OrbitRace({solo:true}),tape=new FlightReplay(),samples=[]
  r.countdown=0
  let airborne=0
  for(let i=0;i<2000&&airborne<120;i++){
    const steering=r.player.air&&airborne<60
    r.tick(dt,{throttle:steering?.63:1,steer:steering?(airborne%2?-.21:1):0,pitch:steering?.8:0})
    tape.record(r)
    if(r.player.air){
      samples.push([r.time,{...r.player}])
      airborne++
    }
  }
  assert.equal(samples.length,120)
  assert.equal(samples[0][1].alpha,0)
  assert.ok(samples.some(([,c])=>Math.abs(c.alpha)>.5))
  for(const [time,c] of samples.reverse()){
    const p=tape.at(time).player
    for(const key of ['thrust','reverse','jetX','jetY','alpha'])near(p[key],c[key],1e-7)
    assert.equal(p.jets,p.deploy)
  }
})

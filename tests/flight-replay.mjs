import test from 'node:test'
import assert from 'node:assert/strict'
import {CanyonRace} from '../src/flight/race.js'
import {FlightReplay} from '../src/flight/replay.js'

const dt = 1/120
const near = (a,b,limit=1e-8) => assert.ok(Math.abs(a-b)<limit, a+' differs from '+b)

test('five-car replay preserves all three flights, the start and exact finish',()=>{
  const race = new CanyonRace({laps:3,wet:true})
  const tape = new FlightReplay()
  assert.equal(tape.at(0),null)
  tape.record(race)
  const grid = structuredClone(race.cars)
  const events = [], openings = []
  while (race.finishTime===null && race.time<250) {
    const p = race.player, flying = p.air, deployment = p.deploy
    race.tick(dt,{throttle:1})
    tape.record(race)
    if (p.air!==flying) events.push({time:race.time,air:p.air,s:p.s})
    if (deployment<.5 && p.deploy>=.5) openings.push({time:race.time,deploy:p.deploy})
  }
  assert.ok(race.finishTime>0)
  assert.equal(events.length,6)
  assert.equal(openings.length,3)
  assert.equal(tape.start,0)
  assert.equal(tape.end,race.time)
  const finish = tape.at(Infinity)
  assert.equal(finish.replay,true)
  assert.equal(finish.wet,true)
  assert.equal(finish.totalLaps,3)
  assert.equal(finish.lap,3)
  assert.equal(finish.position,race.position)
  assert.equal(finish.finishTime,race.finishTime)
  assert.equal(finish.player,finish.cars[0])
  assert.equal(finish.road,undefined)
  assert.deepEqual(finish.cars,race.cars)
  for (const event of events.reverse()) {
    const p = tape.at(event.time).player
    assert.equal(p.air,event.air)
    assert.equal(tape.at(event.time-dt).player.air,!event.air)
    near(p.s,event.s,.01)
    assert.equal(p.deploy,1)
    if (!event.air) assert.equal(p.y,0)
  }
  for (const event of openings) near(tape.at(event.time).player.deploy,event.deploy,.001)
  const start = tape.at(-5)
  assert.equal(start.time,0)
  assert.equal(start.countdown,0)
  assert.deepEqual(start.cars,grid)
  // Scrubbing or changing a playback object cannot affect another seek.
  finish.player.speed = 0
  assert.equal(tape.at(tape.end).player.speed,race.player.speed)
  assert.ok(race.player.speed>0)
})

test('turns the wheel through complete revolutions and wraps heading through pi',()=>{
  const race = new CanyonRace({solo:true})
  const tape = new FlightReplay()
  race.countdown = 0
  const p = race.player
  p.speed = 90
  for (let i=0;i<=4;i++) {
    race.time = i*dt
    p.spin = (5+p.speed*race.time/.36)%(2*Math.PI)
    p.heading = i===4 ? -Math.PI+.1 : Math.PI-.1
    p.deploy = i*.25
    p.gear = i===4 ? 7 : 6
    tape.record(race)
  }
  const half = tape.at(dt*2).player
  near(Math.cos(half.heading),-1)
  near(Math.sin(half.spin),Math.sin(5+90*dt*2/.36))
  near(half.deploy,.5)
  assert.ok(Number.isInteger(half.gear))
})

test('recoveries and unmarked teleports cut the player without freezing rivals',()=>{
  const race = new CanyonRace()
  race.countdown = 0
  const tape = new FlightReplay()
  const p = race.player, rival = race.cars[1]
  Object.assign(p,{s:608,x:8,y:23,air:true,deploy:1})
  for (let i=0;i<=8;i++) {
    race.time = i*dt
    rival.s = 12+i*.5
    if (i===2) race.recover()
    if (i===7) p.s = 415
    tape.record(race)
  }
  assert.equal(tape.at(1.99*dt).player.s,608)
  assert.equal(tape.at(2*dt).player.s,100)
  assert.equal(tape.at(2*dt).player.air,false)
  assert.equal(tape.at(6.99*dt).player.s,100)
  assert.equal(tape.at(7*dt).player.s,415)
  near(tape.at(2.5*dt).cars[1].s,13.25)
})

test('rolling history stays bounded, including partial frames after two wraps',()=>{
  const race = new CanyonRace({solo:true})
  race.countdown = 0
  const tape = new FlightReplay()
  for (let i=0;i<=120*617+1;i++) {
    race.time = i*dt
    race.player.s = 13*race.time
    tape.record(race)
    if (i===120*300) assert.equal(tape.start,0)
  }
  assert.equal(tape.end,race.time)
  near(tape.end-tape.start,300)
  assert.equal(tape.at(-Infinity).time,tape.start)
  assert.ok(tape.frames.length<400000)
  for (const t of [tape.start,416.73,600.113,tape.end]) near(tape.at(t).player.s,13*t)
})

test('partial poses survive pause, resume and restarting with a different grid',()=>{
  const race = new CanyonRace({solo:true})
  race.countdown = 0
  const tape = new FlightReplay()
  tape.record(race)
  for (let i=1;i<14;i++) {
    race.tick(dt,{throttle:1})
    tape.record(race)
    assert.deepEqual(tape.at(tape.end).player,race.player)
  }
  const next = new CanyonRace({wet:true,laps:3})
  tape.record(next)
  assert.equal(tape.start,0)
  assert.equal(tape.end,0)
  assert.equal(tape.at(1).wet,true)
  assert.deepEqual(tape.at(1).cars,next.cars)
})

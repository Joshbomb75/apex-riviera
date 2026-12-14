import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/physics.js'
import {planOpponent, followingSpeed} from '../src/racecraft.js'
import {createTrack} from '../src/track.js'
import {Session, step} from '../src/session.js'
import {crossedAt, settlePenalties} from '../src/stewards.js'

const straight = {length:3000, width:14, curvature:()=>0}
const coast = {steer:0, throttle:0, brake:0, digital:true, assist:false}
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-7, a+' ≠ '+b)
const momentum = (a,b,component) => a.speed*component(a.heading)+b.speed*component(b.heading)

test('a spun car blocks its new width, without retaining its nose length down the road',()=>{
  const race = new Race(straight,1)
  const [a,b] = race.cars
  Object.assign(a,{x:0,s:100,speed:44})
  Object.assign(b,{x:0,s:104,speed:0,yaw:Math.PI/2})
  race.contact(a,b)
  assert.equal(a.speed,44)
  Object.assign(b,{x:3,s:103.5})
  race.contact(a,b)
  assert.ok(a.impact>0 && b.speed>0)
  close(momentum(a,b,Math.cos),44)
  close(momentum(a,b,Math.sin),0)
})

test('glancing contact conserves momentum, separates at the wall and cannot add energy',()=>{
  const race = new Race(straight,1)
  const [a,b] = race.cars
  Object.assign(a,{x:race.wall-1.9,s:100,speed:60,heading:.09})
  Object.assign(b,{x:race.wall,s:101,speed:50})
  const beforeX=momentum(a,b,Math.sin),beforeS=momentum(a,b,Math.cos)
  const energy=a.speed**2+b.speed**2
  race.contact(a,b)
  close(momentum(a,b,Math.sin),beforeX)
  close(momentum(a,b,Math.cos),beforeS)
  assert.ok(a.speed**2+b.speed**2<energy)
  assert.ok(b.x<=race.wall && b.x-a.x>=2.03)
  const speeds=[a.speed,b.speed]
  race.contact(a,b)
  assert.deepEqual([a.speed,b.speed],speeds)
})

test('scraping a barrier sheds less speed than a hard impact at the same speed',()=>{
  function strike(angle){
    const race = new Race(straight,0)
    const p=race.cars[0]
    Object.assign(p,{speed:60,heading:angle,yaw:angle,x:race.wall})
    race.step(step,coast)
    assert.ok(p.wallTimer>0 && p.heading<0 && p.x<=race.wall)
    return p
  }
  const scrape=strike(.015),crash=strike(.65)
  assert.ok(scrape.speed>58 && crash.speed<45 && scrape.impact<crash.impact)
})

test('a nose-first impact cannot turn the chassis around in a single tick',()=>{
  const race = new Race(straight,0)
  const p=race.cars[0]
  Object.assign(p,{speed:55,x:race.wall-1.9,heading:Math.PI/2,yaw:Math.PI/2})
  race.step(step,coast)
  assert.ok(p.impact>.9 && p.speed<1)
  assert.ok(Math.abs(p.yaw-Math.PI/2)<.05)
})

test('unassisted high-speed taps permit fine corrections and opposite lock responds faster',()=>{
  function key(speed,beta=0,steer=1){
    const race = new Race(straight,0)
    const p=race.cars[0]
    Object.assign(p,{speed,beta})
    race.controls(p,step,{...coast,steer})
    return p.lock
  }
  assert.equal(key(80,.12,0),0)
  assert.ok(key(80)>0 && key(80)<key(30))
  assert.ok(key(80,-.12)>key(30))
})

test('approaching the verge moderates assisted pedals without extra steering',()=>{
  function sample(x,assist){
    const race=new Race(straight,0)
    const p=race.cars[0]
    Object.assign(p,{x,speed:92,heading:.06,yaw:.06})
    race.controls(p,step,{...coast,throttle:1,assist})
    return p
  }
  const centre=sample(0,true),verge=sample(6.4,true),manual=sample(6.4,false)
  assert.ok(verge.brake>centre.brake && verge.throttle<centre.throttle)
  assert.equal(verge.steer,centre.steer)
  assert.equal(manual.brake,0)
  assert.equal(manual.steer,0)
})

test('traffic preview respects a braking leader and a clear passing lane across the lap seam',()=>{
  const race=new Race(straight,1)
  const [lead,bot]=race.cars
  Object.assign(lead,{s:4,x:0,speed:48})
  Object.assign(bot,{s:straight.length-5,x:0,speed:49})
  const preview=()=>followingSpeed(race,bot,lead,race.gap(bot,lead),Math.abs(lead.x-bot.x))
  const pace=preview()
  lead.longG=-3
  assert.ok(preview()<pace && preview()<bot.speed)
  lead.x=3.4
  assert.equal(preview(),Infinity)
  lead.yaw=Math.PI/2
  assert.ok(preview()<bot.speed)
  lead.x=0
  lead.heading=Math.PI
  assert.ok(preview()<5)
})

test('a competitor leaves room for a faster car approaching from behind at all three venues',()=>{
  for(const id of ['azur','summit','dune']){
    const race=new Race(createTrack(null,id),1)
    const [p,q]=race.cars
    Object.assign(p,{x:1,s:race.track.length-10,speed:76})
    Object.assign(q,{x:3.25,s:4,speed:59,lane:2.5})
    planOpponent(race,q,step)
    assert.ok(q.lane>=p.x+3,id)
  }
})

test('a blocked recovery is free and retrying chooses a lane clear of approaching traffic',()=>{
  const s=new Session(straight)
  s.countdown=0
  const [p,...others]=s.race.cars
  Object.assign(p,{s:1,x:7,yaw:1.4})
  others.forEach((c,i)=>Object.assign(c,{s:straight.length-25,x:[0,-3,3,-5.5,5.5,0][i],speed:65}))
  assert.equal(s.recover(),false)
  assert.equal(p.penalty,0)
  assert.equal(p.invalidLap,false)
  assert.equal(p.yaw,1.4)
  others[1].s+=100
  assert.equal(s.recover(),true)
  assert.equal(p.s,1)
  assert.equal(p.x,-3)
  assert.equal(p.penalty,5)
  assert.equal(p.invalidLap,true)
})

test('timing accepts forward crossings only and a tie cannot change on the run-down lap',()=>{
  close(crossedAt(5,step,84.7,85.1,85),5-step/4)
  assert.equal(crossedAt(5,step,85.1,85.1,85),null)
  assert.equal(crossedAt(5,step,86,84,85),null)
  assert.equal(crossedAt(5,step,86,87,85),null)
  const s=new Session(straight)
  const [,a,b]=s.race.cars
  s.results.set(a,120)
  s.results.set(b,120)
  b.penalty=3
  assert.equal(s.order[0],b)
  a.s+=200
  assert.equal(s.order[0],b)
})

test('wet penalty review includes the pit exit and leaves live conditions frozen',()=>{
  const s=new Session(straight,false,true)
  const [p,q]=s.race.cars
  s.race.time=180
  s.results.set(p,183)
  const base=s.finish-85
  Object.assign(q,{speed:16,s:base+72,x:12,pitting:true,pitPhase:'merge',pitServiced:true,pitBase:base})
  const snapshot=structuredClone(q)
  const road=s.race.surface
  const pixels=road.pixels.slice()
  settlePenalties(s,step)
  assert.ok(s.results.get(q)>180 && s.results.get(q)<183)
  assert.equal(s.race.time,180)
  assert.deepEqual(q,snapshot)
  assert.equal(road.time,0)
  assert.deepEqual(road.pixels,pixels)
})

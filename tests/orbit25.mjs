import test from 'node:test'
import assert from 'node:assert/strict'
import {dock,launch,length,touchdown} from '../src/orbit/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {captureEnd} from '../src/orbit/dock.js'
import {differential,orient,ports,magnet} from '../src/orbit/systems.js'
import {sunlight} from '../src/orbit/space.js'
import {relief} from '../src/orbit/atlas.js'
import {cities} from '../src/orbit/cities.js'
import {FlightReplay} from '../src/flight/replay.js'

const dt=1/120
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' differs from '+b)

test('Earthrise 2.5 ships the relief atlas offline with valid population coordinates',()=>{
  const bytes=Buffer.from(relief.split(',')[1],'base64')
  assert.equal(bytes.toString('ascii',8,16),'WEBPVP8 ')
  assert.equal(bytes.readUInt16LE(26)&16383,6144)
  assert.equal(bytes.readUInt16LE(28)&16383,3072)
  assert.equal(cities.length%3,0)
  assert.ok(cities.length>3000)
  for(let i=0;i<cities.length;i+=3){
    assert.ok(Math.abs(cities[i])<=180&&Math.abs(cities[i+1])<=90&&cities[i+2]>0)
  }
})

test('the launch crosses the penumbra and scrubbing restores the same eclipse',()=>{
  const eclipse=sunlight(0),day=sunlight(13)
  assert.equal(eclipse.visible,0)
  assert.equal(day.visible,1)
  assert.ok(eclipse.exposure>day.exposure)
  let partial=0,last=0
  for(let i=7*120;i<15*120;i++){
    const {angle,visible}=sunlight(i*dt)
    if(visible>0&&visible<1)partial++
    assert.ok(visible>=last)
    last=visible
    near(sunlight(i*dt+49).angle,angle)
  }
  assert.ok(partial>10)
})

test('attitude jets have finite torque, retain momentum and fire in counteracting pairs',()=>{
  const sim=new OrbitRace({solo:true})
  const c=sim.player,a=sim.attitude[0]
  c.air=true
  orient(c,a,.30,0,0,dt)
  assert.ok(a.yaw>0&&a.yaw<.06)
  const left=ports(c,-1),right=ports(c,1)
  assert.equal(left[2],right[3])
  assert.ok(left[2]>0&&left[3]===0&&right[2]===0)
  const heading=c.heading
  orient(c,a,0,0,0,dt)
  assert.ok(c.heading>heading&&a.yaw>0)
  assert.ok(ports(c,1)[2]>0)
  for(let i=0;i<240;i++)orient(c,a,0,0,0,dt)
  near(a.yaw,0)
  c.jetY=.57
  near(ports(c,-1)[1],.57)
  near(ports(c,1)[5],.57)
  c.capture=true
  assert.deepEqual(ports(c,1),[0,0,0,0,0,0])
  Object.assign(a,{yaw:1,pitch:1,roll:-1,rail:4.5})
  sim.reset(c,'Retry')
  assert.deepEqual(a,{yaw:0,pitch:0,roll:0,rail:0})
})

test('the canopy pressure gradient and jet commands survive a backwards replay seek',()=>{
  const r=new OrbitRace({solo:true,assist:false}),tape=new FlightReplay()
  r.countdown=0
  const p=r.player
  for(let i=0;i<2000&&!p.air;i++){r.tick(dt,{throttle:1});tape.record(r)}
  assert.ok(p.air)
  r.tick(dt,{steer:1})
  tape.record(r)
  const activated=tape.at(Infinity).player
  assert.ok(activated.alpha>0)
  assert.deepEqual(ports(activated,-1),ports(p,-1))
  near(differential(activated),101.3)
  near(differential(tape.at(0).player),0)
  near(differential({canopy:1,s:length+launch-69}),50.65)
  near(differential({canopy:1,s:dock+35}),50.65)
  near(differential({canopy:1,s:touchdown+10}),0)
})

test('both outside magnetic rails settle a side-slip without crossing the centre line',()=>{
  assert.ok(magnet(dock)<magnet(dock+7)&&magnet(dock+7)<magnet(dock+14))
  for(const side of [-1,1]){
    const r=new OrbitRace({solo:true,assist:false}),c=r.player
    r.countdown=0
    Object.assign(c,{air:true,gates:3,s:dock-.1,x:side*6.6,vx:-5*side,
      speed:65,vz:65,y:5,vertical:4,canopy:1,jets:1})
    r.tick(dt)
    assert.ok(c.capture)
    const end=captureEnd(c),forward=c.vz
    near(r.attitude[0].rail,side*4.5)
    for(let i=0;i<220&&c.air;i++){
      r.tick(dt)
      assert.ok(c.x*side>3.9&&Math.abs(c.x)<8&&c.y>=0)
      assert.ok(Math.abs(c.latG)<3.8&&Math.abs(c.longG)<3.4)
    }
    assert.ok(!c.air&&c.impact>0)
    near(c.s,end,1)
    near(c.x,side*4.5,.4)
    near(c.speed,forward)
  }
})

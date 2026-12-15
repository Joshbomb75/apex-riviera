import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/physics.js'
import {inertia} from '../src/tyres.js'
import {createTrack} from '../src/track.js'
import {step} from '../src/session.js'
import {Recorder} from '../src/film.js'
import {contactScene, scenarios} from './contact-scenes.mjs'

const straight = {width:14,length:2000,curvature:()=>0}
const {abs,sin,cos,min,max} = Math
const close = (v,w) => assert.ok(abs(v-w)<1e-7, v+' vs '+w)
const energy = c => c.speed**2 + inertia*c.yawRate**2
const momentum = (c,axis) => c.speed*axis(c.heading)

test('centred rear tap transfers speed without adding yaw, yaw changes sign across the nose',()=>{
  for (const side of [-1,0,1]) {
    const r = new Race(straight,1)
    const [a,b] = r.cars
    Object.assign(a,{x:0,s:100,speed:47})
    Object.assign(b,{x:side*.85,s:105.4,speed:42})
    r.contact(a,b)
    assert.ok(a.speed<46 && b.speed>43 && b.speed>a.speed)
    assert.ok(a.impact>0 && a.impact===b.impact)
    assert.equal(a.yaw,0)
    assert.equal(b.yaw,0)
    for (const c of [a,b]) {
      if (side) assert.ok(c.yawRate*side>.05)
      else close(c.yawRate,0)
    }
  }
})

test('contact-point velocity distinguishes an approaching rotating corner from a retreating one',()=>{
  for (const ahead of [-1,1]) {
    const r = new Race(straight,1), [a,b] = r.cars
    Object.assign(a,{x:0,s:100,speed:40,yawRate:2})
    Object.assign(b,{x:2,s:100+ahead*3.4,speed:40})
    const before = energy(a)+energy(b)
    r.contact(a,b)
    assert.ok(b.x-a.x>=2.03)
    if (ahead>0) {
      assert.ok(a.impact && b.impact && a.yawRate<2 && b.yawRate<0)
      assert.ok(a.heading<0 && b.heading>0)
      assert.ok(energy(a)+energy(b)<before)
    } else {
      assert.equal(a.yawRate,2)
      assert.equal(b.yawRate,0)
      assert.equal(a.impact+b.impact,0)
    }
  }
})

test('oblique impacts conserve linear momentum and cannot create kinetic energy in either pair order',()=>{
  const r = new Race(straight,1), [a,b] = r.cars
  for (const side of [-1,1]) for (const speed of [20,45,60]) {
    for (const yaw of [-.22,0,.18,.85,1.5]) {
      Object.assign(a,{x:0,s:100,speed,heading:side*.24,yaw:side*yaw,yawRate:.5*side,impact:0})
      Object.assign(b,{x:side*1.98,s:102,speed:30,heading:-side*.04,yaw:side*.03,yawRate:0,impact:0})
      const left = {...a}, right = {...b}
      const before = energy(a)+energy(b)
      r.contact(a,b)
      assert.ok(energy(a)+energy(b)<before)
      for (const axis of [sin,cos]) {
        close(momentum(a,axis)+momentum(b,axis),momentum(left,axis)+momentum(right,axis))
      }
      const other = new Race(straight,1)
      other.contact(right,left)
      for (const key of ['x','s','speed','heading','yawRate']) {
        close(a[key],left[key])
        close(b[key],right[key])
      }
      b.s+=20
      r.contact(a,b)
    }
  }
})

test('sustained pressure bends the two struck corners once until the cars separate',()=>{
  const r = new Race(straight,1), [a,b] = r.cars
  r.grandPrix = true
  r.enableDamage()
  function squeeze() {
    Object.assign(a,{x:0,s:100,speed:40,heading:.2,yawRate:0,impact:0})
    Object.assign(b,{x:2,s:103.4,speed:40,heading:0,yawRate:0,impact:0})
    r.contact(a,b)
    assert.ok(a.heading<.2 && b.heading>0)
  }
  squeeze()
  const damage = a.bent[1]
  assert.ok(damage>0 && a.impact && b.impact)
  for (let i=0;i<90;i++) {
    r.time+=step
    squeeze()
    assert.equal(a.impact+b.impact,0)
    assert.deepEqual(a.bent,[0,damage,0,0])
    assert.deepEqual(b.bent,[0,0,damage,0])
  }
  b.x+=.5
  r.contact(a,b)
  squeeze()
  assert.ok(a.impact && b.impact)
  close(a.bent[1],2*damage)
  close(b.bent[2],2*damage)
})

test('a seven-wide squeeze reaches the car against the wall in one tick in either grid order',()=>{
  for (const reverse of [false,true]) {
    const r = new Race(straight,6)
    const row = reverse ? r.cars.slice().reverse() : r.cars
    row.forEach((c,i)=>{
      const x = r.wall-i*2.034
      Object.assign(c,{s:100,x,lane:x,gridLane:x,speed:40})
    })
    Object.assign(row.at(-1),{heading:.16,beta:-.16})
    r.step(step,{steer:0,brake:0,throttle:0})
    for (const [i,c] of row.entries()) {
      assert.ok(c.impact>0 && abs(c.x)<=r.wall)
      if (i) assert.ok(row[i-1].x-c.x>=2.03)
    }
  }
})

const track = createTrack(null,'azur')
for (const name of scenarios) test('Port Azur contact and recovery in both cars · '+name,()=>{
  for (const wet of [false,true]) for (const damage of [false,true]) {
    const r = new Race(track,name==='pileup'?3:1,wet)
    r.grandPrix = true
    if (damage) r.enableDamage()
    const input = contactScene(name,r)
    const film = new Recorder(r)
    const [p,q] = r.cars
    const knocks = r.cars.map(()=>0)
    let wall = false, first
    for (let i=0;i<360;i++) {
      const before = r.cars.map(c=>c.impact)
      // Countersteer at 10 Hz after the initial hit, including on wet
      // tyres. No intervention in either the tyre or the opponent solver.
      if (i>=60 && i%12===0) {
        input.steer = max(-1,min(1,-.04*p.x-2*p.heading-5*p.beta-.5*p.yawRate))
      }
      r.step(step,input)
      film.record(r)
      for (const c of r.cars) {
        if (c.impact>before[c.id]+.1) knocks[c.id]++
        assert.ok(abs(c.x)<=r.wall && c.speed>10 && abs(c.yaw)<.7)
      }
      wall ||= q.wallTimer>0
      if (first===undefined && p.impact>.1) {
        first = r.time
        assert.ok(q.impact>.1)
        if (name==='quarter') assert.ok(p.yawRate<-.6 && q.yawRate<-.2)
      }
    }
    assert.ok(first>.2 && first<.5)
    assert.equal(wall,name==='squeeze')
    for (const c of r.cars) {
      assert.ok(knocks[c.id]>0 && knocks[c.id]<=(name==='pileup'?2:1))
      assert.ok(c.speed>25 && !c.wallTimer && abs(c.beta)<.06 && abs(c.yawRate)<.5)
    }
    const after = r.cars.map(c=>[c.s,c.x,c.speed,c.yaw,c.yawRate])
    const replay = film.at(first+.02)
    for (const c of replay.cars.slice(0,2)) {
      assert.ok(c.impact>.1)
      if (name==='quarter') assert.ok(c.yawRate<0)
    }
    assert.deepEqual(r.cars.map(c=>[c.s,c.x,c.speed,c.yaw,c.yawRate]),after)
  }
})

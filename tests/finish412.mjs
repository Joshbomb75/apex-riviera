// Camera coverage in physical metres. Feed both real recorders the same
// controlled finish order, then inspect the Three camera used for rendering.
import assert from 'node:assert/strict'
import test from 'node:test'
import {PerspectiveCamera,Vector3} from 'three'
import {createTrack} from '../src/track.js'
import {Session,step} from '../src/session.js'
import {Recorder,finishLength} from '../src/film.js'
import {finishCamera,finishFrame} from '../src/finishCamera.js'
import {CanyonRace} from '../src/flight/race.js'
import {FlightReplay} from '../src/flight/replay.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import * as ice from '../src/dive/course.js'
import * as station from '../src/orbit/course.js'

const {abs,sin,cos}=Math
const courses={azur:null,summit:null,dune:null,canyon:CanyonRace,fjord:CanyonRace,orbit:OrbitRace,dive:DiveRace}
const near=(x,y,tol=1e-6)=>assert.ok(abs(x-y)<tol,x+' vs '+y)

function finish(course,track,cars,lanes,wet){
  const Event=courses[course]
  const world=Event?new Event({course,cars,wet}):new Session(track,false,wet,3,cars-1).race
  track=track??world.route??(course==='dive'?ice:station)
  const line=Event?track.length:3*track.length+85
  const clip=Event?new FlightReplay():new Recorder(world)
  // P1 of the close pair finishes between two ticks. The event simulation
  // parks them just beyond the line. Road traffic continues driving.
  for(let n=Event?0:1;n<=120;n++){
    const t=world.time=n*step
    for(const c of world.cars){
      const [ahead,x,pit]=lanes[c.id]??[-17-6*c.id,c.id%2?3:-3]
      const elapsed=t-1+ahead/70
      const done=Event&&elapsed>=0
      if(Event)c.finishTime=done?t-elapsed:null
      const moved=done?Math.ceil((t-elapsed)/step)*step:t
      c.s=line+(moved-1)*70+ahead
      c.speed=70
      c.spin=moved*70/.36
      c.x=typeof x==='function'?x(t):x
      c.pitting=!!pit
      if(Event)c.y=course==='dive'?10:0
    }
    clip.record(world,n===120)
  }
  return {world,track,clip,line}
}

function point(track,s,x,y){
  const b=track.sample(s)
  if(b.pos)return b.pos.addScaledVector(b.up,y).addScaledVector(b.right,x)
  const bank=track.bank?.(s)??0
  return new Vector3(b.x+cos(b.yaw)*cos(bank)*x,b.y+y-sin(bank)*x,b.z-sin(b.yaw)*cos(bank)*x)
}
function coverage(camera,track,c){
  let low=1,high=-1
  for(const ds of [-2.8,2.95])for(const dx of [-1.05,1.05])for(const h of [0,1.39]){
    const v=point(track,c.s+ds,c.x+dx,h).project(camera)
    assert.ok(abs(v.x)<.94&&abs(v.y)<.87&&v.z>0&&v.z<1,'wing clipped '+v.toArray())
    low=Math.min(low,v.x)
    high=Math.max(high,v.x)
  }
  return (high-low)/2
}

for(const [id,Event] of Object.entries(courses)){
  test(id+' · every field keeps the player framed at 30/60 Hz and leaves the race and replay intact',()=>{
    const course=Event?null:createTrack(null,id)
    const pair=[[0,.1],[3.25,-3]]
    for(let size=Event?1:2;size<=(Event?5:7);size++){
      const {track,world,clip,line}=finish(id,course,size,size===2?pair:[[0,size%2?2:-1.5]],!!(size%2))
      const positions=cars=>cars.map(c=>[c.s,c.x,c.spin,c.finishTime])
      const live=positions(world.cars),recorded=positions(clip.at(clip.end).cars)
      const poses=[]
      for(const hz of [30,60]){
        const camera=new PerspectiveCamera(63,[800/540,16/9,21/9][size%3],.06,4000)
        const film={kind:'finish'}
        let last,closest=0
        for(let i=0;i<=Math.round(finishLength*hz);i++){
          film.time=i/hz
          const frame=finishFrame(track,clip,film)
          assert.equal(film.plan.chase,undefined)
          assert.equal(frame.cars.length,size)
          const p=frame.cars[0]
          finishCamera(camera,track,frame,film)
          const width=coverage(camera,track,p)
          if(i===0)assert.ok(p.s<line-50)
          if(i===2*hz){
            closest=width
            const surface=point(track,p.s,0,0)
            const forward=point(track,p.s+1,0,0).sub(surface).normalize()
            const eye=camera.position.clone().sub(point(track,p.s,p.x,0))
            const ahead=eye.dot(forward)
            assert.ok(ahead>4&&ahead<8)
            assert.ok(abs(eye.y)<1.2)
            assert.ok(abs(eye.dot(new Vector3(-forward.z,0,forward.x)))>5)
            assert.ok(width>.28&&width<.86,width+" fraction")
          }
          if(i===hz*4.2)near(p.s,line,.002)
          if(size===2&&film.time>=3.5){
            const q=frame.cars[1]
            assert.ok(q.finishTime==null)
            near(q.s-p.s,3.25,.002)
            if(film.time>=4.2)coverage(camera,track,q)
          }
          if(i===hz*finishLength){
            assert.ok(p.s>line+6)
            assert.ok(width<closest*.8)
          }
          if(last){
            assert.ok(camera.position.distanceTo(last.eye)*hz<36)
            assert.ok(camera.quaternion.angleTo(last.rotation)*hz<1)
            assert.ok(abs(camera.fov-last.fov)*hz<25)
            assert.ok(p.s>last.s)
          }
          last={eye:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,s:p.s}
          const pose=[...camera.matrixWorld.elements,camera.fov,p.s]
          if(hz===30)poses.push(pose)
          else if(i%2===0)assert.deepEqual(pose,poses[i/2])
        }
      }
      assert.deepEqual(positions(world.cars),live)
      assert.deepEqual(positions(clip.at(clip.end).cars),recorded)
    }
  })
}

test('opposite edges of a wide straight still fit in the final view',()=>{
  for(const [id,lanes] of [
    ['azur',[[0,5],[-10,-6]]],
    ['orbit',[[0,-3],[3,11]]]
  ]){
    const {track,clip}=finish(id,id==='azur'?createTrack():null,2,lanes,false)
    const camera=new PerspectiveCamera(63,1.7,.06,4000),film={kind:'finish'}
    for(let i=0;i<=Math.round(finishLength*60);i++){
      film.time=i/60
      const frame=finishFrame(track,clip,film)
      assert.equal(film.plan.chase,undefined)
      finishCamera(camera,track,frame,film)
      coverage(camera,track,frame.cars[0])
      if(film.time>=5.2)coverage(camera,track,frame.cars[1])
    }
  }
})

test('traffic, a wall squeeze or a pit divider commits the entire take to clear high Chase',()=>{
  const azur=createTrack()
  for(const [id,cars,reason] of [
    ['azur',[[0,0],[3,3],[3,-3],[-5.8,0]],'traffic'],
    ['fjord',[[0,0],[3,3],[3,-3],[-5.8,0]],'traffic'],
    ['azur',[[0,0],[6.5,t=>5-8*t]],'traffic'],
    ['azur',[[0,7.8],[-6,7.8]],'wall'],
    ['azur',[[0,13.5,true],[-6,13,true]],'wall'],
    ['orbit',[[0,-10.85],[-6,-10.85]],'wall'],
    ['dive',[[0,8.41],[-6,8.41]],'wall']
  ]){
    const {track,clip}=finish(id,id==='azur'?azur:null,cars.length,cars,true)
    for(const hz of [30,60]){
      const camera=new PerspectiveCamera(63,16/9,.06,4000),film={kind:'finish'}
      for(let i=0;i<=Math.round(finishLength*hz);i++){
        film.time=i/hz
        const frame=finishFrame(track,clip,film),p=frame.cars[0]
        finishCamera(camera,track,frame,film)
        assert.equal(film.plan.chase,reason)
        const here=point(track,p.s,p.x,0)
        const eye=camera.position.clone().sub(here)
        assert.ok(eye.dot(point(track,p.s+1,p.x,0).sub(here)) < -5)
        assert.ok(eye.y>3)
        assert.ok(camera.position.distanceTo(point(track,p.s-7,p.x,4))<3)
        coverage(camera,track,p)
      }
    }
  }
})

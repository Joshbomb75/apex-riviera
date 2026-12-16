import test from 'node:test'
import assert from 'node:assert/strict'
import {MathUtils,Object3D,PerspectiveCamera,Vector3} from 'three'
import {createTrack} from '../src/track.js'
import {roadReplayCamera} from '../src/replayCamera.js'
import {CanyonRace} from '../src/flight/race.js'
import {FlightReplay} from '../src/flight/replay.js'
import {eventCamera} from '../src/flight/camera.js'
import {FreeLook} from '../src/freeLook.js'
import {frameCamera,mechanismFraming} from '../src/photoLens.js'
import {photo,cameraDefaults} from '../src/photo.js'

const lens=()=>new PerspectiveCamera(55,16/9,.064,4500)
const pose=c=>[...c.position.toArray(),...c.quaternion.toArray(),c.fov]
const clamp=(x,r)=>MathUtils.clamp(x,-r,r)
const angle=(a,b)=>MathUtils.radToDeg(a.angleTo(b))

for(const trackside of [false,true]){
  const name=trackside?'Trackside':'Director'
  test(name+' holds through the old posts, lap wrap, pit service, seeks and restart',()=>{
    const camera=lens(),track=createTrack(),models=[new Object3D(),new Object3D()]
    function draw(p,time,pit=false){
      const offset=pit?x=>MathUtils.clamp(x,10.04,16.3):clamp
      roadReplayCamera(camera,track,models,Object.freeze(p),time,trackside,offset)
      camera.updateMatrixWorld()
      const f=track.sample(p.s)
      const focus=f.pos.addScaledVector(f.right,p.x).addScaledVector(f.up,.7).project(camera)
      assert.ok(Math.abs(focus.x)<.25&&Math.abs(focus.y)<.25&&Math.abs(focus.z)<1)
      return pose(camera)
    }
    for(const speed of [27,300/3.6])for(const rate of [.25,.5,1,2]){
      let last,fov,peak=0,zoom=0
      const start=track.length-75
      for(let i=0;i<=60*3/rate;i++){
        const t=i*rate/60
        draw({speed,s:start+t*speed,x:-6},t)
        if(last){
          peak=Math.max(peak,angle(last,camera.quaternion))
          zoom=Math.max(zoom,Math.abs(fov-camera.fov))
        }
        last=camera.quaternion.clone()
        fov=camera.fov
      }
      assert.ok(peak<.5*rate&&zoom<.05*rate,JSON.stringify({peak,zoom}))
    }
    const service=t=>draw({s:60,x:12,speed:0,pitPhase:t>=9&&t<12?'service':'lane'},t,true)
    for(const t of [9,12]){
      service(t-1/30)
      const last=camera.quaternion.clone(),fov=camera.fov
      service(t)
      assert.ok(angle(last,camera.quaternion)<.5&&Math.abs(fov-camera.fov)<.1)
    }
    const start=service(0),middle=service(9)
    for(const t of [18,15,30,0,6,9])service(t)
    assert.deepEqual(pose(camera),middle)
    assert.deepEqual(service(0),start)
  })
}

test('Trackside clears the car alongside on the far lane without a reactive lift',()=>{
  const camera=lens(),track=createTrack(),models=[new Object3D(),new Object3D()]
  const p={s:115,x:-6,speed:84}
  roadReplayCamera(camera,track,models,p,7.5,true,clamp)
  const first=pose(camera)
  const eye=camera.position,ray=camera.getWorldDirection(new Vector3())
  const f=track.sample(p.s)
  // Height of the optical axis when it crosses the adjacent driver's line.
  const offset=eye.clone().sub(f.pos).dot(f.right)
  const t=(p.x+2.15-offset)/ray.dot(f.right)
  const height=eye.clone().addScaledVector(ray,t).sub(f.pos).dot(f.up)
  assert.ok(t>0&&height>1.65)
  models[1].position.copy(eye).addScaledVector(ray,t)
  roadReplayCamera(camera,track,models,p,7.5,true,clamp)
  assert.deepEqual(pose(camera),first)
})

test('increasing speed narrows the automatic sweep without adding zoom',()=>{
  const track=createTrack(),race=new CanyonRace({solo:true}),car=new Object3D()
  const camera=lens(),glance=new FreeLook()
  // Keep the station fixed to isolate camera motion from course bends.
  const f=race.route.sample(115)
  car.position.set(f.x,0,f.z)
  for(const mode of ['Director','Trackside','Flyby']){
    function sweep(speed){
      const p={...race.player,x:0,s:115,speed}
      let turn=0,zoom=0,previous,fov
      for(let i=0;i<=30*30;i++){
        const t=i/30
        if(mode==='Flyby')eventCamera('flight',race.route,camera,car,p,3,t,{motion:0},glance)
        else roadReplayCamera(camera,track,[car],p,t,mode==='Trackside',clamp)
        if(previous){
          turn+=angle(previous,camera.quaternion)
          zoom+=Math.abs(camera.fov-fov)
        }
        previous=camera.quaternion.clone()
        fov=camera.fov
      }
      return {turn,zoom}
    }
    const slow=sweep(27),fast=sweep(84)
    assert.ok(fast.turn<slow.turn*.6&&fast.zoom<=slow.zoom,mode)
  }
})

test('Canyon Flyby and Mechanism stay level through the actual launch, bank, landing and pass',()=>{
  const race=new CanyonRace({assist:true}),clip=new FlightReplay()
  race.countdown=0
  clip.record(race)
  for(let i=0;i<120*25;i++){
    race.tick(1/120,{throttle:1,digital:true})
    clip.record(race)
  }
  const models=race.cars.map(()=>new Object3D())
  assert.ok(models.length>1&&clip.at(10).player.air&&!clip.at(19).player.air)
  const camera=lens(),glance=new FreeLook()
  function draw(view,t){
    const {cars,player}=clip.at(t)
    cars.forEach((c,i)=>{
      const {x,z,yaw}=race.route.sample(c.s)
      models[i].position.set(x+c.x*Math.cos(yaw),c.y+c.ride+.011,z-c.x*Math.sin(yaw))
      models[i].rotation.set(c.pitch,yaw-c.heading,c.bank,'YXZ')
    })
    Object.freeze(player)
    if(view===4)frameCamera(camera,models,player,'flight')
    else eventCamera('flight',race.route,camera,models[0],player,view,t,{motion:1},glance)
    return pose(camera)
  }
  const saved=clip.frames.slice()
  for(const view of [3,4]){
    const start=draw(view,0),launch=draw(view,8)
    let last,fov
    for(let i=0;i<=25*30;i++){
      draw(view,i/30) // 60 Hz at 2×
      if(last){
        assert.ok(angle(last,camera.quaternion)<2,'rotation at '+i/30)
        assert.ok(Math.abs(fov-camera.fov)<.31,'zoom at '+i/30)
      }
      last=camera.quaternion.clone()
      fov=camera.fov
    }
    assert.deepEqual(draw(view,0),start)
    assert.deepEqual(draw(view,8),launch)
  }
  assert.deepEqual(clip.frames,saved)
})

test('a wall ride gets an elevated Mechanism view without crossing the wall or flipping on contact',()=>{
  const camera=lens(),car=new Object3D()
  for(const [kind,edge] of [['orbit',12],['dive',9.5],['flight',10]])for(const open of [0,.5,1]){
    const p={air:false,x:0,bank:0,y:0,deploy:open,canopy:open,jets:open,covers:open}
    let last
    // Approach a left-side wall at three metres a second, then hold.
    for(let i=0;i<120;i++){
      p.x=Math.max(-edge+1.1,-i*.1)
      car.position.x=p.x
      frameCamera(camera,[car],p,kind)
      assert.ok(camera.position.x>-edge+.4)
      if(last)assert.ok(angle(last,camera.quaternion)<2.1)
      last=camera.quaternion.clone()
    }
    assert.ok(camera.position.y>3.9&&Math.abs(camera.position.x-car.position.x)<.7)
    const fallback=pose(camera)
    p.air=true
    frameCamera(camera,[car],p,kind)
    assert.deepEqual(pose(camera),fallback)
  }
})

test('a finishing or ghosted rival cannot drop the Mechanism lens and old models never lift a solo replay',()=>{
  const camera=lens(),models=[new Object3D(),new Object3D()]
  const p={x:0,deploy:0,canopy:0,covers:0,jets:0,air:false}
  for(const kind of ['flight','orbit','dive']){
    models[1].position.set(-3,0,1.5)
    models[1].visible=true
    frameCamera(camera,models,p,kind,2)
    const pack=pose(camera)
    models[1].visible=false
    frameCamera(camera,models,p,kind,2)
    assert.deepEqual(pose(camera),pack)
    frameCamera(camera,models,p,kind,1)
    const solo=pose(camera)
    assert.ok(solo[1]<pack[1])
    models[1].visible=true
    frameCamera(camera,models,p,kind,1)
    assert.deepEqual(pose(camera),solo)
  }
})

test('Photo inherits the pack framing and solo wall clearance and lets the player lower the lens',t=>{
  const camera=lens(),models=[new Object3D(),new Object3D()]
  const p={x:0,deploy:0,canopy:0,covers:0,jets:0,air:false}
  let active=false,state
  t.mock.getter(photo,'active',()=>active)
  t.mock.getter(photo,'state',()=>state)
  t.mock.method(photo,'setPlane',()=>{})
  for(const kind of ['flight','orbit','dive']){
    models[1].position.set(0,0,20)
    active=false
    frameCamera(camera,models,p,kind,2)
    const original=pose(camera)
    state={...cameraDefaults(),...mechanismFraming(kind,p,camera.aspect,2)}
    active=true
    const edit=()=>{
      frameCamera(camera,models,p,kind,2)
      return pose(camera)
    }
    assert.ok(edit().every((v,i)=>Math.abs(v-original[i])<1e-8))
    state.elevation=0
    const low=edit()[1]
    state.elevation=8
    assert.ok(low<1&&edit()[1]>low+.2)
    // The default Photo orbit allows less room than these decks. Do
    // not lift a clear Mechanism shot a second time on entry.
    active=false
    models[1].visible=false
    p.x=kind==='flight'?-4.6:kind==='orbit'?-5.5:-4.17
    p.jets=kind==='flight'?0:1
    frameCamera(camera,models,p,kind,1)
    const solo=pose(camera)
    state={...cameraDefaults(),...mechanismFraming(kind,p,camera.aspect,1)}
    active=true
    frameCamera(camera,models,p,kind,1)
    assert.ok(pose(camera).every((v,i)=>Math.abs(v-solo[i])<1e-8))
    p.x=p.jets=0
    models[1].visible=true
  }
})

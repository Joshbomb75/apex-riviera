import test from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,PerspectiveCamera,Vector3} from 'three'
import {FreeLook,rearCamera} from '../src/freeLook.js'

const pad=(x,y)=>({axes:[.9,-1,x,y]})
const centred=look=>assert.deepEqual([look.x,look.y],[0,0])
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b)

test('right stick uses the selected radial dead zone and ignores two-axis controllers',()=>{
  const look=new FreeLook()
  for(const input of [{axes:[1,1]},pad(.03,-.04),pad(.12,.15)]){
    look.update(input,.1,.2)
    centred(look)
  }
  look.update(pad(.12,.15),.1,.08)
  assert.ok(look.x>0&&look.y>0)
  near(look.x/look.y,.12/.15)
  for(let i=0;i<90;i++)look.update(pad(1,-1),1/60)
  assert.ok(Math.hypot(look.x,look.y)<=1)
  assert.ok(look.y<-.70)
})

test('a glance eases in, recentres on release and matches across frame rates',()=>{
  const sweep=hz=>{
    const look=new FreeLook(),sample=[]
    for(const x of [1,-1,0]){
      for(let i=0;i<hz/10;i++)look.update(pad(x,0),1/hz)
      sample.push(look.x)
    }
    for(let i=0;i<hz/2;i++)look.update(pad(.04,.01),1/hz)
    centred(look)
    return sample
  }
  const reference=sweep(30)
  assert.ok(reference[0]>.6&&reference[0]<.85&&reference[1]<0)
  assert.ok(reference[2]<0&&reference[2]>-.2)
  for(const hz of [60,120,240])sweep(hz).forEach((x,i)=>near(x,reference[i]))
})

test('pause, disconnect, race transitions and recovery clear residual look',()=>{
  const look=new FreeLook(),road={cars:[{}]},flight={cars:[{resets:0}]}
  const start=race=>{
    look.update(pad(1,1),.1,.08,race)
    assert.ok(look.x>.4&&look.y>.4)
  }
  for(const input of [null,{...pad(1,1),connected:false}]){
    start(road)
    look.update(input,0,.08,road)
    centred(look)
    look.update(pad(0,0),.016,.08,road)
  }
  start(road)
  road.recoveryTime=12
  look.update(pad(0,0),.01,.08,road)
  centred(look)
  start(road)
  look.update(pad(0,0),.01,.08,flight)
  centred(look)
  start(flight)
  flight.cars[0].resets++
  look.update(pad(0,0),.01,.08,flight)
  centred(look)
})

test('cockpit and T-cam turn in both directions without moving the mount',()=>{
  for(const cockpit of [true,false])for(const sign of [-1,1])for(const bank of [-.71,0,.71]){
    const camera=new PerspectiveCamera(),look=new FreeLook()
    camera.position.set(4,1,3)
    camera.rotation.set(-.15,.4,bank,'YXZ')
    const toScreen=camera.quaternion.clone().invert()
    look.update(pad(.8*sign,-.6*sign),.25)
    look.turn(camera,cockpit)
    const forward=camera.getWorldDirection(new Vector3()).applyQuaternion(toScreen)
    assert.ok(sign*forward.x>.8&&sign*forward.y>.2)
    assert.deepEqual(camera.position.toArray(),[4,1,3])
  }
})

test('chase pans around the car, preserves the neutral boom and avoids a flip against a wall',()=>{
  const look=new FreeLook(),camera=new PerspectiveCamera(),up=camera.up
  const origin=new Vector3(10,6,15),aim=new Vector3(),eye=camera.position
  for(const sign of [1,-1]){
    look.update(null,0)
    for(let i=0;i<32;i++){
      eye.copy(origin).add(new Vector3(0,1.42,5))
      aim.copy(origin).add(new Vector3(0,.77,-.55))
      const gap=look.orbit(origin,eye,aim,up,5)
      near(gap,eye.z-origin.z)
      if(!i){
        assert.deepEqual(eye.toArray(),[10,7.42,20])
        assert.deepEqual(aim.toArray(),[10,6.77,14.45])
      }else{
        assert.ok(sign*(origin.x-eye.x)>0)
        eye.x=origin.x // clamp at the wall
        look.clear(origin,eye,aim,up,5)
        camera.lookAt(aim)
        const forward=camera.getWorldDirection(new Vector3())
        assert.ok(sign*forward.x>0)
        if(Math.abs(gap)<.5)assert.ok(eye.y-origin.y>6&&forward.y<-.95)
      }
      look.update(pad(sign,0),1/100)
    }
  }
})


test('a held right stick cannot leak out of pause, focus loss or reconnection',()=>{
  const look=new FreeLook(),race={}
  for(const reset of [()=>look.reset(),()=>look.update({...pad(.9,0),connected:false},0)]){
    look.update(pad(.9,0),.15,.08,race)
    assert.ok(look.x>.7)
    reset()
    centred(look)
    near(look.vx,0);near(look.vy,0)
    look.update(null,0,.08,race)
    look.update(pad(.9,0),.5,.08,race)
    centred(look)
    look.update(pad(.03,-.04),.01,.08,race)
    centred(look)
  }
})

test('a full vertical glance is bounded and eases away from the stop',()=>{
  for(const sign of [-1,1]){
    const look=new FreeLook(),camera=new PerspectiveCamera()
    look.update(pad(0,sign),1)
    look.turn(camera,true)
    assert.ok(Math.abs(camera.rotation.x)<=.44)
    assert.ok(-sign*camera.rotation.x>.43)
    let last=1
    for(let i=0;i<30;i++){
      look.update(pad(0,0),1/60)
      const current=sign*look.y
      if(!i)assert.ok(current>.9,'release should start gently')
      assert.ok(current>=0&&current<=last)
      last=current
    }
    centred(look)
  }
})

test('the rear lens is aligned with the chassis under yaw, pitch and bank',()=>{
  const car=new Object3D(),camera=new PerspectiveCamera()
  car.position.set(6,-42,80)
  for(const bank of [-1,0,1])for(const pitch of [-.43,0,.43]){
    car.rotation.set(pitch,2.9,bank,'YXZ')
    rearCamera(camera,car,bank)
    const rear=camera.getWorldDirection(new Vector3()).applyQuaternion(car.quaternion.clone().invert())
    near(rear.x,0)
    assert.ok(rear.z>.999&&rear.y<0)
    assert.equal(camera.fov,62)
    const local=camera.position.clone().sub(car.position).applyQuaternion(car.quaternion.clone().invert())
    near(local.y,1.18)
    near(local.z,2.82)
    assert.ok(new Vector3(0,1,0).applyQuaternion(camera.quaternion).y>.78,'steady horizon')
  }
})

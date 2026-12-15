import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {focusDistance,focalAngle,cameraDefaults,blurScale} from '../src/photo.js'
import {frameCamera,mechanismShot} from '../src/photoLens.js'
import {specialHelp} from '../src/replayControls.js'

test('photo rig uses a 36 mm image gate and focuses on the measured aim plane',()=>{
  const c=cameraDefaults(),wing=cameraDefaults(1)
  assert.ok(wing.distance>c.distance)
  for(const aspect of [4/3,16/9,21/9]){
    for(const lens of [16,34,85,180]){
      const rad=focalAngle(lens,aspect)*Math.PI/180
      assert.ok(Math.abs(2*aspect*lens*Math.tan(rad*.5)-36)<1e-8)
    }
  }
  const wide={...c,lens:85,fStop:0}
  const narrow={...wide,fStop:1}
  const at=(c,z)=>blurScale(c,16/9)*Math.abs(1-focusDistance(c)/z)
  assert.equal(at(wide,wide.distance),0)
  assert.equal(at({...wide,fStop:9},100),0)
  assert.ok(at(wide,100)>at(narrow,100))
  assert.ok(at(wide,100)>at(c,100))
  assert.equal(focusDistance({...c,plane:7.25,focus:1}),8.25)
  assert.equal(focusDistance({...c,plane:3,focus:-6}),.45)
  const help={paused:true,time:2,clip:{end:10}}
  assert.match(specialHelp(help,true),/RB +Photo/)
  assert.match(specialHelp(help,false),/F +Photo/)
})

for(const kind of ['flight','dive','orbit']){
  test(kind+' mechanism camera follows deployment both ways without using wall time',()=>{
    const camera=new T.PerspectiveCamera(55,16/9,.065,4300)
    const car=new T.Group()
    car.rotation.set(.1,.62,-.3,'YXZ')
    car.position.set(1.75,10,-550)
    const capture=i=>{
      const t=i/120
      const p={x:1,air:true,deploy:t,canopy:Math.min(1,t*3),
        covers:T.MathUtils.smoothstep(t,.25,.65),jets:T.MathUtils.smoothstep(t,.52,1)}
      frameCamera(camera,[car],p,kind)
      const pose=mechanismShot(kind,p)
      const target=new T.Vector3(...pose.aim).applyQuaternion(car.quaternion).add(car.position)
      const centre=target.project(camera)
      assert.ok(Math.abs(centre.x)<1e-9&&Math.abs(centre.y)<1e-9&&Math.abs(centre.z)<1)
      assert.ok(camera.position.distanceTo(car.position)>3)
      return [...camera.position.toArray(),camera.fov]
    }
    const forward=Array.from({length:121},(_,i)=>capture(i))
    assert.notDeepEqual(forward[0],forward[120])
    for(let i=120;i>=0;i--){
      assert.deepEqual(capture(i),forward[i])
      if(i)assert.ok(Math.hypot(...forward[i].map((v,k)=>v-forward[i-1][k]))<.32)
    }
  })
}

test('a nearby visible rival lifts the lens only when it obscures the shot',()=>{
  const car=new T.Group(),rival=new T.Group()
  const camera=new T.PerspectiveCamera(50,16/9,.06,1400)
  const p={x:0,air:true,deploy:0}
  frameCamera(camera,[car],p,'flight')
  const base=camera.position.clone()
  rival.position.copy(base).multiplyScalar(.65)
  rival.position.y-=.7
  frameCamera(camera,[car,rival],p,'flight')
  assert.ok(camera.position.y>base.y)
  rival.visible=false
  frameCamera(camera,[car,rival],p,'flight')
  assert.ok(camera.position.equals(base))
})

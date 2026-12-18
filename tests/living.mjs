import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {cloudVolume} from '../src/daylight.js'
import {cloudLight,roadLife} from '../src/roadLife.js'
import {fairway} from '../src/portTraffic.js'
import {elbowPosition} from '../src/marshals.js'
import {iceFall} from '../src/flight/calving.js'
import {gates,sample,reference,locate as channel} from '../src/dive/course.js'
import {sealPath} from '../src/dive/seals.js'
import {locate} from '../src/orbit/course.js'
import {driftPose} from '../src/orbit/salvage.js'

function bank(){
  return {
    cloudSteps:{value:6},night:{value:false},wind:{value:0},front:{value:0},
    sun:{value:new T.Vector3(-.52,.36,-.78).normalize()},cumulus:{value:cloudVolume()}
  }
}
test('cloud cover samples the moving sky consistently for replay and rain',()=>{
  const p={x:0,z:0},sky=bank()
  const curve=Array.from({length:120},(_,i)=>{
    sky.wind.value=i
    return cloudLight(sky,p)
  })
  assert.ok(Math.max(...curve)-Math.min(...curve)>.02)
  for(let i=119;i>=0;i--){
    sky.wind.value=i
    assert.equal(cloudLight(sky,p),curve[i])
    assert.ok(curve[i]>=.52&&curve[i]<=1)
  }
  sky.night.value=true
  assert.equal(cloudLight(sky,p),1)
})

test('water taxis avoid both the breakwater and the moorings across both turns',()=>{
  for(let s=-1000;s<1000;s+=.5){
    const a=fairway(s),b=fairway(s+.001)
    assert.ok(a.x<=-92&&a.x>=-176&&Math.abs(a.z)<=228)
    assert.ok(Math.abs((b.x-a.x)*1000-Math.sin(a.yaw))<.00002)
    assert.ok(Math.abs((b.z-a.z)*1000-Math.cos(a.yaw))<.00002)
  }
})

test('marshal sleeves retain both bone lengths as the hand touches the radio',()=>{
  const a=new T.Vector3(-.239,1.389,.02)
  for(let n=0;n<=80;n++){
    const r=n/80,b=new T.Vector3(-.284+.044*r,.876+.736*r,.14-.094*r+.31*Math.sin(Math.PI*r))
    const joint=elbowPosition(a,b,new T.Vector3())
    assert.ok(Math.abs(a.distanceTo(joint)-.295)<1e-9)
    assert.ok(Math.abs(b.distanceTo(joint)-.295)<1e-9)
  }
})

test('one road scene survives seeks and does not compound cloud shading',()=>{
  const scene=new T.Scene(),light={intensity:4}
  scene.userData.atmosphere={light,sky:bank()}
  const track={id:'azur',sample:s=>({pos:new T.Vector3(500,4,-s)})}
  const {update}=roadLife(scene,track)
  const capture=(t,s)=>{
    update(t,false,3,s)
    const arm=scene.getObjectByName('Radio checks')
    const wake=scene.getObjectByName('Propeller wash')
    return [light.intensity,...arm.instanceMatrix.array,...wake.geometry.attributes.position.array]
  }
  const earlier=capture(-3,12)
  assert.ok(earlier.every(Number.isFinite))
  assert.deepEqual(capture(-3,12),earlier)
  assert.notDeepEqual(capture(16,91),earlier)
  assert.deepEqual(capture(-3,12),earlier)
})

test('ice, debris and seals stay outside their race corridors at varied phases',()=>{
  for(let t=-22;t<721;t+=.77){
    for(let i=0;i<128;i++){
      const {x,z}=driftPose(i,t)
      assert.ok(Math.abs(locate(x,z).x)>164)
    }
    for(let i=0;i<4;i++){
      const p=sealPath(t,i)
      const {s,x}=channel(p.x,p.z)
      assert.ok(Math.abs(x-reference(s,1).x)>14&&p.y<-7)
      const bay=sample(i<2?569:gates[1].s+214)
      const dz=(p.x-bay.x)*Math.sin(bay.yaw)+(p.z-bay.z)*Math.cos(bay.yaw)
      assert.ok(Math.abs(dz)<=13+1e-10)
      assert.deepEqual(p,sealPath(t,i))
    }
    for(let j=0;j<18;j++){
      const p=iceFall({x:128,z:-502,y:181},t,j)
      if(p.size>0)assert.ok(p.x>89)
    }
  }
})

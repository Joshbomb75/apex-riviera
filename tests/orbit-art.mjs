import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Matrix4,Raycaster,Scene,Vector3} from 'three'
import {sample,bank,gates,length,stationBends,flightBends,locate} from '../src/orbit/course.js'
import {createStation} from '../src/orbit/station.js'
import {releaseScene} from '../src/sceneResources.js'

const {sin,cos,abs}=Math

// Exercise the game's meshes and transforms. Browser captures check the
// paint itself, so the canvas here only accepts drawing commands.
function port(preset){
  const scene=new Scene(),previous=globalThis.document
  const context=new Proxy({createLinearGradient:()=>({addColorStop(){}})},
    {get:(obj,key)=>obj[key]??(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>context})}
  try{
    const update=createStation(scene,{quality:preset?3:0,preset})
    update(0,[{s:0,speed:0}])
    scene.updateMatrixWorld(true)
    return {scene,update}
  }finally{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  }
}

test('Earthrise magnetic deck follows all three banks within 5 mm at triangle centroids and edge midpoints',()=>{
  const {scene}=port(0)
  const {index,attributes:{position,uv}}=scene.getObjectByName('Magnetic deck').geometry
  const p=new Vector3(),q=new Vector3()
  let worst=0
  // Sample the centroid and all three edge midpoints, including the long
  // diagonal which can cut through a changing bank with a full-width strip.
  for(let i=0;i<index.count;i+=3){
    for(let skip=0;skip<4;skip++){
      q.set(0,0,0)
      let s=length
      const weight=skip===3?1/3:.5
      for(let j=0;j<3;j++)if(j!==skip){
        const k=index.getX(i+j)
        q.addScaledVector(p.fromBufferAttribute(position,k),weight)
        s+=uv.getY(k)*24*weight
      }
      // Refine the UV estimate of distance onto the local normal plane.
      const f=sample(s)
      const offset=(q.x-f.x)*cos(f.yaw)-(q.z-f.z)*sin(f.yaw)
      s-=((q.x-f.x)*sin(f.yaw)+(q.z-f.z)*cos(f.yaw))/(1-f.curvature*offset)
      const g=sample(s),a=bank(s)
      const x=(q.x-g.x)*cos(g.yaw)-(q.z-g.z)*sin(g.yaw)
      worst=Math.max(worst,abs(q.y*cos(a)+x*sin(a)))
    }
  }
  assert.ok(index.count>0&&worst<.005,'Largest sampled error '+worst+' m')
  releaseScene(scene,new Scene())
})

test('Earthrise braking boards show the distance to the bend with clear views from both lanes',()=>{
  const {scene}=port(8)
  const steel=scene.children.filter(m=>m.name==='Station steelwork')
  const ray=new Raycaster()
  for(const [bend,boards] of [[stationBends[0],[150,100,50]],[stationBends[2],[200,150,100,50]]]){
    for(const metres of boards){
      const s=bend.start-metres,p=sample(s)
      for(const side of [-1,1]){
        const sign=scene.getObjectsByProperty('name',metres+' m to turn').find(({position:v})=>{
          const x=v.x-p.x,z=v.z-p.z
          const right=x*cos(p.yaw)-z*sin(p.yaw)
          const ahead=-x*sin(p.yaw)-z*cos(p.yaw)
          return side*right>15&&side*right<17&&abs(ahead)<.5
        })
        assert.ok(sign,'Missing '+metres+' m board at '+s)
        function check(lane,distance,u,v){
          const f=sample(s-distance)
          const eye=new Vector3(f.x+lane*cos(f.yaw),1.1,f.z-lane*sin(f.yaw))
          const delta=sign.localToWorld(new Vector3(u,v,0)).sub(eye)
          ray.far=delta.length()-.005
          ray.set(eye,delta.normalize())
          assert.equal(ray.intersectObjects(steel,false).length,0,'Obstructed board at '+s+' from lane '+lane)
        }
        for(const lane of [-4.5,4.5])for(const u of [-.35,0,.35])check(lane,70,u,0)
        // From the same-side shoulder, low rail lamps can clip the bottom
        // of a digit and bridge cables can cross the top.
        for(const d of [48,79])for(const v of [-.3,.3])check(side*9,d,side*.4,v)
      }
    }
  }
  releaseScene(scene,new Scene())
})

test('Earthrise dark gate liners leave the aperture open and the centrifuge follows replay time',()=>{
  const {scene,update}=port(0)
  for(const [i,gate] of gates.entries()){
    const rings=scene.getObjectsByProperty('name','Gate '+(i+1)+' liner')
    const {x,z,yaw}=sample(gate.s)
    const centre=new Vector3(x+gate.x*cos(yaw),gate.y,z-gate.x*sin(yaw))
    const band=rings.find(({material:{color:{r,g,b}}})=>r+g+b<.05)
    assert.ok(band?.material.isMeshBasicMaterial)
    assert.ok(band.geometry.parameters.tube>1)
    for(const ring of rings){
      assert.ok(ring.getWorldPosition(new Vector3()).distanceTo(centre)<.001)
      const {radius,tube}=ring.geometry.parameters
      assert.ok(radius-tube>=gate.radius)
    }
  }
  const wheel=scene.getObjectByName('Orbital centrifuge')
  function at(t){
    update(t)
    return wheel.rotation.y
  }
  const before=at(17.5)
  assert.notEqual(at(28),before)
  assert.equal(at(17.5),before)
  let disposed=0
  const lights=scene.getObjectByName('Habitation windows').material.emissiveMap
  lights.addEventListener('dispose',()=>disposed++)
  releaseScene(scene,new Scene())
  assert.equal(disposed,1)
})

test('Earthrise flight landmarks mark the inside of each reversal and stay out of the corridor',()=>{
  const {scene,update}=port(0)
  const masts=scene.children.filter(o=>o.name.endsWith(' mast'))
  // The short departure kink keeps an open view of Earth.
  assert.equal(masts.length,flightBends.length-1)
  function at(t){
    update(t)
    scene.updateMatrixWorld(true)
    const pose=[]
    for(const [i,mast] of masts.entries()){
      const {x,z}=mast.position
      const p=locate(x,z)
      const turn=flightBends[i+1]
      assert.equal(mast.name,turn.radius<0?'Radiator mast':'Tracking mast')
      assert.ok(p.s>turn.start&&p.s<turn.end&&p.x*turn.radius>0)
      const bounds=new Box3().setFromObject(mast,true)
      const dx=Math.max(x-bounds.min.x,bounds.max.x-x)
      const dz=Math.max(z-bounds.min.z,bounds.max.z-z)
      assert.ok(abs(p.x)-Math.hypot(dx,dz)>105,'Mast intrudes on the flight corridor')
      mast.traverse(m=>{if(m.isMesh)pose.push(...m.matrixWorld.elements)})
    }
    return pose
  }
  const pose=at(9.5)
  assert.notDeepEqual(at(47),pose)
  assert.deepEqual(at(9.5),pose)
  releaseScene(scene,new Scene())
})

test('Earthrise rail chevrons signal one approach at a time, including after a seek',()=>{
  const {scene,update}=port(0)
  const banks=scene.children.filter(o=>o.name.startsWith('Flight cue '))
  assert.equal(banks.length,flightBends.length)
  function cue(s){
    update(0,[{s,speed:92}])
    return banks.filter(group=>group.visible).map(group=>group.name)
  }
  for(const [i,{start,end,radius}] of flightBends.entries()){
    const name='Flight cue '+(i+1)
    const lights=banks[i].children.find(m=>m.material.isMeshBasicMaterial)
    assert.ok(lights?.count>0)
    const matrix=new Matrix4()
    for(let j=0;j<lights.count;j++){
      lights.getMatrixAt(j,matrix)
      const p=locate(matrix.elements[12],matrix.elements[14])
      assert.ok(p.x*radius>0&&p.s<(start+end)/2,'Wrong side or late cue at '+p.s)
    }
    assert.deepEqual(cue(start-60),[name])
    assert.ok(!cue(start+40).includes(name))
    assert.deepEqual(cue(length+start-60),[name])
  }
  releaseScene(scene,new Scene())
})

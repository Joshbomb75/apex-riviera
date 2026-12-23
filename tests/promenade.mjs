import test from 'node:test'
import assert from 'node:assert/strict'
import {Raycaster,Scene,Box3,Vector3} from 'three'
import {releaseScene} from '../src/sceneResources.js'
import {createTrack} from '../src/track.js'
import {buildScenery,prepareScenery} from '../src/scenery.js'
import {loadBetweenFrames} from '../src/loadingSteps.js'
import {promenade,oldTownPlot} from '../src/promenade.js'

const track=createTrack(null,'azur')

// Capture the actual solids as well as the lights, including the full
// radius of each turned component. Test the envelope, not just the origins.
function build(){
  const boxes=[],atlas=new Set()
  let enamel
  const batch={
    box(x,y,z,w,h,d){
      boxes.push(new Box3().setFromCenterAndSize(new Vector3(x,y,z),new Vector3(w,h,d)))
    },
    pole(a,b,r,col,n,r2=r){
      const radius=Math.max(r,r2)
      const dy=a.x===b.x&&a.z===b.z?0:radius
      boxes.push(new Box3().setFromPoints([a,b]).expandByVector(new Vector3(radius,dy,radius)))
    },
    quad(a,b,c,d){boxes.push(new Box3().setFromPoints([a,b,c,d]))},
    tri(a,b,c){boxes.push(new Box3().setFromPoints([a,b,c]))}
  }
  const update=promenade({
    track,lights:batch,canvasMap:(width,height)=>({width,height}),
    batch(x,z,material,size,cast){
      if(material){
        assert.ok(!enamel||material===enamel)
        enamel=material
        atlas.add([Math.floor(x/size),Math.floor(z/size),+cast].join())
      }
      return batch
    }
  })
  return {boxes,update,enamel,atlas}
}

test('Port Azur preserves a full-height road under the gate and beside the new quarters',()=>{
  const {boxes}=build()
  const route=[]
  for(let s=0;s<track.length;s+=.5)route.push(track.sample(s).pos)
  // Conservative bounds expanded by twelve metres stop the search at the
  // edges of the three groups and include both roads near the harbour.
  const near=route.filter(p=>boxes.some(b=>p.x>b.min.x-12&&p.x<b.max.x+12&&p.z>b.min.z-12&&p.z<b.max.z+12))
  for(const p of near)for(const {min,max} of boxes){
    if(min.y>p.y+9)continue
    const dx=Math.max(0,min.x-p.x,p.x-max.x)
    const dz=Math.max(0,min.z-p.z,p.z-max.z)
    assert.ok(dx*dx+dz*dz>9**2,'occupied road or barrier')
  }
  const high=track.sample(866).pos
  const roof=boxes.filter(({min,max})=>min.x<high.x&&high.x<max.x&&min.z<high.z&&high.z<max.z)
  const height=Math.min(...roof.map(b=>b.min.y))-high.y
  assert.ok(height>15&&height<20,'missing or low arch')
})

test('The two permanent quay references flank one continuous stretch of T1 limestone',()=>{
  const {boxes}=build()
  const t1=track.turns[0].start
  const coast=boxes.filter(b=>b.max.x<0)
  const post=distance=>Math.max(...coast.filter(b=>Math.abs((b.max.z+b.min.z)/2+t1-distance)<.01).map(b=>b.max.y))
  assert.ok(post(100)>11)
  assert.ok(post(66)>6&&post(66)<7)
  assert.equal(post(50),-Infinity)
  assert.ok(coast.every(b=>b.max.x< -9.4),'crowds a board or barrier')
  assert.ok(coast.some(b=>Math.abs(b.max.z+t1-100)<.01&&Math.abs(b.min.z+t1-66)<.01))
})

test('Both neighbourhoods and the gate share one dimmable atlas without planting over the plots',()=>{
  for(const [x,z] of [[26,-165],[70,251],[536,-323]])assert.ok(oldTownPlot(x,z))
  for(const [x,z] of [[54,-200],[140,215],[524,-368]])assert.ok(!oldTownPlot(x,z))
  const {update,enamel,atlas}=build()
  assert.equal(atlas.size,3)
  const state=(wet,gold)=>{
    update(wet,gold)
    return [enamel.color.r,enamel.emissive.r]
  }
  assert.deepEqual(state(false,0),[1,0])
  const dusk=state(false,1),rain=state(true,0)
  assert.ok(dusk[1]>0&&rain[1]>dusk[1]&&rain[0]<1)
  assert.deepEqual(state(true,1),rain)
  assert.deepEqual(state(false,1),dusk)
  assert.deepEqual(state(false,0),[1,0])
})

for(const paced of [false,true])test('The lamp and mooring post stay visible from the cockpit as the water taxis move and replay seeks'+(paced?' after staged loading':''),async t=>{
  const before=globalThis.document
  t.after(()=>{
    if(before===undefined) delete globalThis.document
    else globalThis.document=before
  })
  // Keep a real Three scene, replacing only the 2D texture painter.
  const pixels=(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
  const ctx=new Proxy({getImageData:(x,y,w,h)=>pixels(w,h),createImageData:pixels},
    {get:(o,k)=>o[k]??(()=>ctx)})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  const scene=new Scene()
  scene.userData.solar={gold:{value:0},sun:{value:new Vector3(0,1,0)},drift:{value:0}}
  let frames=0
  const update=paced?await loadBetweenFrames(prepareScenery(scene,track),()=>{frames++;return true}):buildScenery(scene,track)
  if(paced)assert.ok(frames>1,'give the opening more than one chance to see a button')
  const lit=scene.children.filter(m=>m.material?.name==='Port Azur enamel and windows')
  const taxis=scene.children.filter(m=>m.name==='Port Azur water taxi')
  assert.equal(lit.length,3)
  assert.equal(taxis.length,2)
  function sample(time,wet){
    update(time,wet,0,90)
    scene.updateMatrixWorld()
    const subjects=scene.children.filter(m=>m.isMesh&&m.visible)
    const observations=[]
    for(const [s,d,h] of [[90,100,9.7],[135,66,6.2]]){
      const eye=track.sample(s).pos
      eye.y+=1.1
      const target=new Vector3(-10.36,h,d-track.turns[0].start)
      const ray=new Raycaster(eye,target.clone().sub(eye).normalize(),0,eye.distanceTo(target))
      const [hit]=ray.intersectObjects(subjects)
      assert.ok(hit&&hit.point.distanceTo(target)<1,'missing or obstructed quay reference')
      observations.push(hit.point.toArray())
    }
    return {references:observations,boats:taxis.map(t=>t.position.toArray()),light:lit[0].material.emissive.r}
  }
  const first=sample(4,true),day=sample(17,false)
  assert.notDeepEqual(first.boats,day.boats)
  assert.ok(first.light>0&&day.light===0)
  assert.deepEqual(sample(4,true),first)
  const material=lit[0].material
  const owned=[...lit.map(m=>m.geometry),material,material.map,material.emissiveMap]
  const releases=owned.map(()=>0)
  for(const [i,asset] of owned.entries())asset.addEventListener('dispose',()=>releases[i]++)
  releaseScene(scene)
  assert.deepEqual(releases,owned.map(()=>1))
})

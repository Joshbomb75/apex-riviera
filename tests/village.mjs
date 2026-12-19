import test from 'node:test'
import assert from 'node:assert/strict'
import {Raycaster,Scene,Vector3} from 'three'
import {createTrack} from '../src/track.js'
import {buildScenery} from '../src/scenery.js'

// Substitute the atlas painter only. Raycast the generated landscape,
// including full pine cards without the alpha cutouts. The catch fence
// and trackside boards are checked separately in the driving views.
function landscape(t){
  const previous=globalThis.document
  t.after(()=>{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  })
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  const gradient=()=>({addColorStop(){}})
  globalThis.document={createElement(){
    const ctx=new Proxy({createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h),
      createLinearGradient:gradient,createRadialGradient:gradient},
      {get:(o,k)=>o[k]??(()=>{})})
    return {getContext:()=>ctx}
  }}
  const scene=new Scene(),track=createTrack(null,'summit')
  const update=buildScenery(scene,track)
  scene.updateMatrixWorld()
  return {scene,track,update}
}

test('Col du Vent reveals the same russet turret on both legs and restores the regatta on seek',t=>{
  const {scene,track,update}=landscape(t)
  const meshes=scene.children.filter(o=>o.isMesh&&o.visible)
  // At Turn 9 the ridge hides the lower road. From the cockpit we must
  // see the roof over that ridge, then through the trees beside Turn 11.
  const roof=new Vector3(492,66,639)
  for(const s of [3160,3480]){
    const {pos,up}=track.sample(s)
    const eye=pos.addScaledVector(up,1.02)
    const direction=roof.clone().sub(eye).normalize()
    const ray=new Raycaster(eye,direction,0,eye.distanceTo(roof))
    const [hit]=ray.intersectObjects(meshes)
    assert.ok(hit&&hit.point.distanceTo(roof)<4,'Obstructed or missing roof from '+s+' m')
    const colors=hit.object.geometry.attributes.color
    assert.ok(colors.getX(hit.face.a)>3*colors.getY(hit.face.a),'Expected red tiles')
  }

  const balloons=scene.children.filter(o=>o.name.startsWith('Col du Vent balloon '))
  assert.equal(balloons.length,5)
  function pose(time,wet){
    update(time,wet,2,2330)
    return balloons.map(o=>{
      assert.equal(o.visible,!wet)
      o.updateMatrix()
      return o.matrix.toArray()
    })
  }
  const first=pose(9,false)
  assert.notDeepEqual(first,pose(19,false))
  pose(0,true)
  assert.deepEqual(pose(9,false),first)
})

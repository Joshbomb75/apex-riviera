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

test('Col du Vent frames distinct peaks between open saddles at turns 3 and 6',t=>{
  const {scene,track}=landscape(t)
  const range=scene.children.filter(o=>o.name==='Glacial divide')
  // At each bend, look uphill from cockpit and high chase. At the same
  // angle above the road both flanks should show sky. A higher ray must
  // clear the tip within the usual chase framing at race speed.
  for(const [s,left,peak,right,rise] of [
    [1150,-.45,-.35,-.20,.33],
    [2200,-.20,-.05,.05,.32]
  ]){
    const f=track.sample(s)
    for(const [height,gap] of [[1.02,0],[2.12,6.8]]){
      const eye=f.pos.clone().addScaledVector(f.up,height).addScaledVector(f.forward,-gap)
      const hits=(side,grade=rise)=>{
        const dir=f.forward.clone().addScaledVector(f.right,side).addScaledVector(f.up,grade)
        return new Raycaster(eye,dir.normalize(),0,4500).intersectObjects(range).length>0
      }
      assert.ok(hits(peak),'Missing crest at '+s+' m')
      assert.ok(!hits(left)&&!hits(right),'Flat divide at '+s+' m')
      assert.ok(!hits(peak,.40),'Missing sky above crest at '+s+' m')
    }
  }
})

test('Col du Vent grid summit steps down to a connected western spur and open pass',t=>{
  const {scene,track}=landscape(t)
  const range=scene.children.filter(o=>o.name==='Glacial divide')
  const f=track.sample(0)
  for(const [height,gap] of [[1.02,0],[2.12,6.8]]){
    const eye=f.pos.clone().addScaledVector(f.up,height).addScaledVector(f.forward,-gap)
    // Test the near face separately from the taller, distant divide.
    const hits=(side,rise,far=4500)=>{
      const dir=f.forward.clone().addScaledVector(f.right,side).addScaledVector(f.up,rise)
      return new Raycaster(eye,dir.normalize(),0,far).intersectObjects(range).length>0
    }
    assert.ok(hits(.075,.39)&&!hits(.075,.44),'Crown should clear the shoulder without towering above it')
    for(const side of [-.025,0,.025])
      assert.ok(hits(side,.34,1750)&&!hits(side,.385),'Broken or raised shoulder at '+side)
    assert.ok(!hits(-.125,.34)&&!hits(.15,.34),'Leave daylight on either side')
  }
})

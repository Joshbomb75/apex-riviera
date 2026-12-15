// Sample both pressure roofs on the common guide geometry. The separate
// mechanical-clearance browser test intersects the full car meshes.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {shell} from '../src/orbit/kit.js'

const sides=[-1,1]
function rig(){
  const car=new T.Group(),kit=new T.Group()
  car.add(kit)
  const materials=[new T.MeshStandardMaterial(),new T.MeshStandardMaterial(),new T.MeshBasicMaterial()]
  const actuators=sides.map(side=>shell(kit,side,...materials))
  return {
    pose(amount){
      kit.visible=amount>0
      for(const move of actuators)move(amount)
      car.updateMatrixWorld(true)
    },
    seals:car.getObjectsByProperty('name','Pressure leaf'),
    panes:car.getObjectsByProperty('name','Roll-up laminate')
  }
}

test('Both roof locks stay on their own side, track the film and meet above the driver',()=>{
  const {pose,panes,seals}=rig()
  assert.equal(seals.length,2)
  assert.equal(panes.length,2)
  const last=[null,null]
  for(let i=0;i<=200;i++){
    pose(i/200)
    for(const [k,side] of sides.entries()){
      const {geometry:g,visible}=panes[k],lock=seals[k]
      assert.equal(visible,i>0)
      const box=new T.Box3().setFromObject(lock,true)
      const inner=side>0?box.min.x:-box.max.x
      assert.ok(inner>=-1e-8&&inner<.46)
      if(i===200)assert.ok(inner<1e-8&&box.min.y>1.47)
      const tip=new T.Vector3().fromBufferAttribute(g.attributes.position,0)
      const lip=lock.localToWorld(new T.Vector3(0,.008,tip.z))
      assert.ok(lip.distanceTo(tip)<.00013,'lock must follow the pane within 0.13 mm')
      if(i>0){
        const step=tip.distanceTo(last[k])
        assert.ok(step>.00477&&step<.00479,'constant material feed per unit of stroke')
      }
      last[k]=tip
      const points=g.attributes.position,end=g.drawRange.count/6
      for(let j=0;j<=end;j++){
        const x=points.getX(j*2)*side,y=points.getY(j*2)
        assert.ok(x>=-1e-8&&x<.457)
        assert.ok(y>=.869&&y<1.485)
        // Mirrors are outside the cassette. The widest point of the
        // carbon hoop including its tube is below the curved shoulder.
        assert.ok(x>.413||y>1.36)
        assert.ok(Math.abs(points.getZ(j*2+1)-points.getZ(j*2)-1.006)<1e-6)
      }
    }
  }
})

test('A replay seek restores every roof vertex, normal and seal, including a jump to the road',()=>{
  const {pose,panes,seals}=rig()
  function capture(t){
    pose(t)
    return panes.map(({geometry:g},i)=>[
      ...seals[i].matrixWorld.elements,g.drawRange.count,
      ...g.attributes.position.array,...g.attributes.normal.array
    ])
  }
  const expected=Array.from({length:51},(_,i)=>capture(i/50))
  for(let i=50;i>=0;i--)assert.deepEqual(capture(i/50),expected[i])
  capture(1)
  assert.deepEqual(capture(0),expected[0])
})

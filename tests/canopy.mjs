// Sample both pressure roofs on the common guide geometry. The separate
// mechanical-clearance browser test intersects the full car meshes.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createHash} from 'node:crypto'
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
    car,
    seals:car.getObjectsByProperty('name','Pressure leaf'),
    panes:car.getObjectsByProperty('name','Roll-up laminate')
  }
}

// Locate a transverse section in the actual mesh. Following the same
// material vertices lets us detect a drawing trick, stretch or a jump.
function midsection(pane){
  const p=pane.geometry.attributes.position
  const row=[]
  for(let j=0;j<p.count;j++)if(Math.abs(p.getZ(j)+.025)<1e-6)row.push(j)
  assert.ok(row.length>=48)
  return row.map(j=>new T.Vector3().fromBufferAttribute(p,j))
}

test('Both halves unwind from their side rails at constant speed and meet at the crown',()=>{
  const {pose,panes,seals,car}=rig()
  assert.equal(seals.length,2)
  assert.equal(panes.length,2)
  const last=[null,null]
  for(let i=0;i<=200;i++){
    pose(i/200)
    const visible=new Set()
    car.traverseVisible(o=>visible.add(o))
    for(const [k,side] of sides.entries()){
      const pane=panes[k],g=pane.geometry
      assert.ok(visible.has(pane)&&visible.has(seals[k]))
      assert.equal(Math.min(g.index.count,g.drawRange.count),g.index.count)
      const points=midsection(pane),tip=points.at(-1)
      let length=0
      for(let j=1;j<points.length;j++)length+=points[j].distanceTo(points[j-1])
      // Chords on a tightly wound roll slightly underestimate arc length.
      assert.ok(length>.886&&length<.905,'laminate lost or stretched')
      for(const {x,y} of points){
        assert.ok(x*side>=0&&x*side<.538&&y>.826&&y<1.496)
        // At this cross section the halo is a 34 mm radius tube.
        assert.ok(Math.hypot(x*side-.367,y-1.276)>.046,'insufficient halo clearance')
      }
      const lip=seals[k].children[0].geometry.attributes.position
      let nearest=Infinity
      for(let j=0;j<lip.count;j++)if(Math.abs(lip.getZ(j)-tip.z)<1e-6){
        nearest=Math.min(nearest,tip.distanceTo(new T.Vector3().fromBufferAttribute(lip,j)))
      }
      assert.ok(nearest<.0031,'the protective strip must ride the glass')
      if(i===0){
        assert.ok(Math.abs(tip.x*side-.492)<1e-6)
        assert.ok(points.every(p=>p.y<=.904001&&p.x*side>.4919),'stow inside the side rail')
        assert.ok(points.some(p=>p.y<.832),'the film must reach the drum')
        for(let j=0;j<g.attributes.position.count;j++)assert.ok(g.attributes.position.getY(j)<.939)
      }else{
        const step=tip.distanceTo(last[k])
        assert.ok(step>.00450&&step<.00453,'constant feed along the curved arch')
      }
      if(i===200)assert.ok(Math.abs(tip.x)<1e-8&&tip.y>1.49)
      last[k]=tip
    }
    assert.equal(last[0].x,-last[1].x)
    assert.equal(last[0].y,last[1].y)
  }
})

test('Replay restores the entire laminate, seals and pins even after jumping to the grid',()=>{
  const {pose,car}=rig()
  function capture(t){
    pose(t)
    const hash=createHash('sha256')
    car.traverse(o=>{
      hash.update(JSON.stringify([o.visible,o.matrixWorld.elements,o.material?.color]))
      if(o.geometry)for(const a of Object.values(o.geometry.attributes))hash.update(a.array)
    })
    return hash.digest('hex')
  }
  const expected=Array.from({length:51},(_,i)=>capture(i/50))
  for(let i=50;i>=0;i--)assert.equal(capture(i/50),expected[i])
  capture(1)
  assert.equal(capture(0),expected[0])
})

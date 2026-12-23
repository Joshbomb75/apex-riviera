import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {pressureCycle,shell} from '../src/orbit/canopy.js'

function rig(dive){
  const car=new T.Group(),kit=new T.Group()
  kit.name=dive?'Borealis dive kit':'Orbital flight kit'
  car.add(kit)
  const trim=[new T.MeshStandardMaterial(),new T.MeshStandardMaterial(),new T.MeshBasicMaterial()]
  const actuators=[-1,1].map(side=>pressureCycle(shell(kit,side,...trim)))
  const find=name=>car.getObjectByName(name)
  const leaves=car.getObjectsByProperty('name','Roll-up laminate')
  function pose(t){
    for(const move of actuators)move(t)
    car.updateMatrixWorld(true)
  }
  return {pose,find,leaves,trim}
}

// Check the actual pressure boundary, excluding cosmetic trim and rails.
// Weld at one micron to compare independent Float32 material batches. A
// zero edge balance alone would miss a seam where four faces meet.
function audit(meshes){
  const vertices=new Map(),edges=new Map()
  let volume=0,faces=0
  function id(p){
    const key=p.toArray().map(v=>Math.round(v*1e6)).join('/')
    if(!vertices.has(key))vertices.set(key,vertices.size)
    return vertices.get(key)
  }
  function edge(a,b){
    assert.notEqual(a,b)
    const key=a<b?a+':'+b:b+':'+a
    const pair=edges.get(key)??{uses:0,balance:0}
    pair.uses++
    pair.balance+=a<b?1:-1
    edges.set(key,pair)
  }
  const cross=new T.Vector3()
  for(const mesh of meshes){
    const g=mesh.geometry
    const p=i=>new T.Vector3().fromBufferAttribute(g.attributes.position,i).applyMatrix4(mesh.matrixWorld)
    const count=Math.min(g.index.count,g.drawRange.count)
    for(let i=0;i<count;i+=3){
      const a=p(g.index.getX(i)),b=p(g.index.getX(i+1)),c=p(g.index.getX(i+2))
      const x=id(a),y=id(b),z=id(c)
      edge(x,y)
      edge(y,z)
      edge(z,x)
      volume+=a.dot(cross.crossVectors(b,c))/6
      faces++
    }
  }
  const openings=[...edges.values()].filter(e=>e.uses!==2||e.balance!==0).length
  return {openings,volume,euler:vertices.size-edges.size+faces}
}

for(const dive of [false,true]){
  const event=dive?'Borealis Sound':'Earthrise'
  test(event+' seats both bright guide lips proud of the alloy walls',()=>{
    const {pose,leaves,trim:[alloy,ceramic]}=rig(dive)
    pose(1)
    for(const [i,pane] of leaves.entries()){
      const side=i?1:-1
      const guides=pane.parent.children
      // Cross both vertical faces 2 mm below the sill, first from the
      // cockpit and then from inside the slot. A flush overlap flickers.
      for(const z of [-.42,-.23,-.06]){
        const ray=new T.Raycaster(new T.Vector3(0,.902,z),new T.Vector3(side,0,0))
        const hits=mat=>ray.intersectObject(guides.find(o=>o.material===mat),false)
        const wall=hits(alloy),lip=hits(ceramic)
        for(const j of [0,1]){
          const offset=wall[j].distance-lip[j].distance
          assert.ok(offset>.0005&&offset<.002,'ceramic overhang in metres: '+offset)
        }
      }
    }
  })

  test(event+' closes two curved halves and the tub into one continuous surface',()=>{
    const {pose,find,leaves}=rig(dive)
    assert.equal(leaves.length,2)
    const chamber=[...leaves,find('Continuous pressure gasket')]
    pose(.85)
    assert.ok(audit(chamber).openings>0,'a partly open roof must fail the seal check')
    pose(1)
    const sealed=audit(chamber)
    assert.equal(sealed.openings,0)
    assert.equal(sealed.euler,2)
    assert.ok(sealed.volume>.65&&sealed.volume<1.1)
    for(const pane of leaves){
      assert.ok(pane.material.opacity>.1)
      assert.equal(pane.material.depthWrite,false)
      assert.ok(audit(chamber.filter(m=>m!==pane)).openings>0)
      const {position:p,normal}=pane.geometry.attributes
      // The same sheet spans both ends. Check that its centreline
      // curves smoothly down from the crown and the normals meet.
      const ridge=[]
      for(let j=0;j<p.count;j++){
        if(Math.abs(p.getX(j))>.000001)continue
        assert.ok(Math.abs(normal.getX(j))<.00001)
        ridge.push(new T.Vector3().fromBufferAttribute(p,j))
      }
      assert.ok(ridge.length>=32)
      assert.ok(ridge[0].z<-1&&ridge[0].y<.83)
      assert.ok(ridge.at(-1).z>.67&&ridge.at(-1).y<.95)
      const peak=ridge.findIndex(v=>v.y===Math.max(...ridge.map(p=>p.y)))
      assert.ok(ridge[peak].y>1.46&&Math.abs(ridge[peak].z)<.1)
      for(let i=1;i<ridge.length;i++){
        assert.ok(ridge[i].z>ridge[i-1].z)
        assert.ok(i<=peak?ridge[i].y>ridge[i-1].y:ridge[i].y<ridge[i-1].y)
      }
    }
  })

  test(event+' keeps the lower liner inside the chassis with an outward-facing floor',()=>{
    const {pose,find}=rig(dive)
    pose(1)
    const floor=find('Continuous pressure gasket').geometry
    const {position}=floor.attributes
    const vertex=i=>new T.Vector3().fromBufferAttribute(position,floor.index.getX(i))
    let checked=0
    for(let i=0;i<floor.index.count;i+=3){
      const a=vertex(i),b=vertex(i+1),c=vertex(i+2)
      if(Math.max(a.y,b.y,c.y)>.537)continue
      assert.ok(T.Triangle.getNormal(a,b,c,new T.Vector3()).y<-.99,'folded floor')
      checked++
    }
    assert.ok(checked>0)
  })

  test(event+' keeps the whole sheet connected to its nose and tail anchors throughout the stroke',()=>{
    const {pose,find,leaves}=rig(dive)
    const rim=find('Continuous pressure gasket').geometry.attributes.position
    const at=(p,i)=>new T.Vector3().fromBufferAttribute(p,i)
    const tips=[-1,1].map(sign=>{
      let end=0
      for(let j=1;j<rim.count;j++)if(sign*rim.getZ(j)>sign*rim.getZ(end))end=j
      return at(rim,end)
    })
    assert.ok(tips[1].z-tips[0].z>1.8)
    const anchors=leaves.map(({geometry:g})=>{
      const p=g.attributes.position
      return tips.map(tip=>{
        for(let j=0;j<p.count;j++)if(tip.distanceTo(at(p,j))<1e-6)return j
        assert.fail('missing anchor')
      })
    })
    for(const t of [0,.002,.08,.19,.24,.46,.65,.76,.84,.97,1,.12,0]){
      pose(t)
      for(const [side,{geometry:g}] of leaves.entries()){
        const {position:p}=g.attributes
        const drawn=g.index.array.subarray(g.drawRange.start,g.drawRange.start+g.drawRange.count)
        assert.equal(new Set(drawn).size,p.count)
        for(const [i,j] of anchors[side].entries())assert.ok(at(p,j).distanceTo(tips[i])<1e-6)
      }
    }
  })

  test(event+' retracts its four bolts before moving the canopy and rewinds on seek',()=>{
    const {pose,find,leaves}=rig(dive)
    const fore=find('Fore seal pins'),aft=find('Aft seal pins')
    function read(t){
      pose(t)
      // Anchors always touch at the nose and tail. Measure the gap over
      // the driver and the distance each pair extends out of its shoe.
      const inside=pane=>{
        const p=pane.geometry.attributes.position
        let x=Infinity
        for(let j=0;j<p.count;j++)if(Math.abs(p.getZ(j))<.1)x=Math.min(x,Math.abs(p.getX(j)))
        return x
      }
      const gap=inside(leaves[0])+inside(leaves[1])
      const front=fore.position.y,back=aft.position.y
      assert.equal(front,back)
      if(t<=.90)assert.equal(front,0)
      if(t>=.90)assert.ok(gap<1e-6)
      if(t>=.985){
        for(const pins of [fore,aft]){
          const box=new T.Box3().setFromObject(pins,true)
          assert.ok(box.max.x>.013&&box.min.x<-.011,'pins must bridge the centre seam')
        }
      }
      return {gap,front,back}
    }
    const stroke=Array.from({length:101},(_,i)=>read(i/100))
    assert.ok(stroke[87].gap>.01)
    for(let i=1;i<stroke.length;i++){
      assert.ok(stroke[i].gap<=stroke[i-1].gap)
      assert.ok(stroke[i].front>=stroke[i-1].front)
    }
    for(const i of [0,100,91,58,93,98,23,90,100])assert.deepEqual(read(i/100),stroke[i])
  })
}

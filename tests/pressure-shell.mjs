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
  return {pose,find,leaves}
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
  test(event+' closes both endcaps, roof seam, side channels and tub into one continuous surface',()=>{
    const {pose,find,leaves}=rig(dive)
    const chamber=[...leaves,find('Pressure windscreen'),find('Rear pressure window'),
      find('Laminated edges'),find('Continuous pressure gasket')]
    pose(.85)
    assert.ok(audit(chamber).openings>0,'a partly open roof must fail the seal check')
    pose(1)
    const sealed=audit(chamber)
    assert.equal(sealed.openings,0)
    assert.equal(sealed.euler,2)
    assert.ok(sealed.volume>.65&&sealed.volume<1.1)
    for(const name of ['Pressure windscreen','Rear pressure window']){
      const pane=find(name),sign=name==='Pressure windscreen'?-1:1
      const {normal}=pane.geometry.attributes
      for(let j=0;j<normal.count;j++)assert.ok(normal.getZ(j)*sign>0)
      assert.ok(pane.material.opacity>.1)
      assert.equal(pane.material.depthWrite,false)
      assert.ok(audit(chamber.filter(m=>m!==pane)).openings>0)
    }
  })

  test(event+' clears the rear airbox and keeps the lower liner inside the chassis',()=>{
    const {pose,find}=rig(dive)
    pose(1)
    const back=find('Rear pressure window').geometry.attributes.position
    for(let i=0;i<back.count;i++){
      const x=Math.abs(back.getX(i)),y=back.getY(i),z=back.getZ(i)
      assert.ok(z>.4779&&y>.8699)
      if(x<.13&&y>1.11)assert.ok(z<.482,'rear glass meets the air intake')
    }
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

  test(event+' presents the leading edge of both panes throughout the stroke',()=>{
    const {pose,leaves}=rig(dive)
    for(const t of [.002,.08,.19,.24,.46,.65,.76,.84,.97]){
      pose(t)
      for(const pane of leaves){
        const g=pane.geometry
        const drawn=g.index.array.slice(0,g.drawRange.count)
        assert.ok(drawn.includes(0)&&drawn.includes(1))
        assert.equal(Math.max(...drawn),2*g.drawRange.count/6+1)
      }
    }
  })

  test(event+' retracts its four bolts before moving the canopy and rewinds on seek',()=>{
    const {pose,find,leaves}=rig(dive)
    const fore=find('Fore seal pins'),aft=find('Aft seal pins')
    const box=m=>new T.Box3().setFromObject(m,true)
    function read(t){
      pose(t)
      const [left,right]=leaves.map(box)
      const gap=right.min.x-left.max.x
      const front=box(fore).max.z-left.min.z,back=left.max.z-box(aft).min.z
      assert.ok(Math.abs(front-back)<1e-6)
      if(t<=.90)assert.ok(front<-.0029)
      if(t>=.90)assert.ok(Math.abs(gap)<1e-6)
      if(t>=.985)assert.ok(front>.0179)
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

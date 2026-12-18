import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3,Matrix4,Raycaster} from 'three'
import {gates,reference,sample,locate,launch,split,merge,landing} from '../src/dive/course.js'
import {guidance} from '../src/dive/guidance.js'
import {shelf} from '../src/dive/shelf.js'
import {schools} from '../src/dive/shoals.js'

function point(s,lane,x=0,y=0){
  const f=sample(s),line=reference(s,lane)
  return new Vector3(f.x+(line.x+x)*Math.cos(f.yaw),line.y+y,f.z-(line.x+x)*Math.sin(f.yaw))
}

test('Both faces of the fork and the common gates follow their timing planes',()=>{
  // Panel labels are the only DOM dependency. Check the actual rings and
  // signs in the scene, including two separate boards before the fork.
  const scene=new Scene(),labels=[]
  const original=globalThis.document
  const canvas={getContext:()=>({fillRect(){},fillText(text){labels.push(text)}})}
  globalThis.document={createElement:()=>({...canvas})}
  try{guidance(scene)}finally{
    if(original===undefined)delete globalThis.document
    else globalThis.document=original
  }
  const rings=scene.getObjectsByProperty('name','Pressure gate')
  assert.equal(rings.length,4)
  for(const g of gates)for(const lane of g.y2?[1,2]:[1]){
    const center=point(g.s,lane,0,.6)
    const ring=rings.find(o=>o.position.distanceTo(center)<1e-6)
    assert.ok(ring)
    assert.equal(ring.geometry.parameters.radius,(lane===1?g.radius:g.radius2)+.39)
    assert.equal(ring.rotation.y,sample(g.s).yaw)
  }
  const signs=scene.children.filter(o=>o.material.map?.isCanvasTexture)
  assert.equal(signs.length,6)
  for(const side of [-1,1]){
    const onBank=signs.filter(o=>{
      const p=locate(o.position.x,o.position.z)
      return p.s<split-45&&p.s>split-80&&side*p.x>16
    })
    assert.equal(onBank.length,2)
    const [high,low]=onBank.sort((a,b)=>b.position.y-a.position.y)
    assert.ok(high.position.y-low.position.y>3)
    assert.match(labels[signs.indexOf(high)],/ICE +SLOT/)
    assert.match(labels[signs.indexOf(low)],/DIVE.+CURRENT/)
  }
})

test('Ice stays outside both hull corridors and leaves every gate visible on all presets',()=>{
  const ray=new Raycaster()
  for(let level=0;level<=4;level++){
    const scene=new Scene()
    shelf(scene,null,{value:0},false,null,level).dispose()
    scene.updateMatrixWorld()
    const ceiling=scene.getObjectByName('Borealis calving shelf')
    const divider=scene.getObjectByName('Channel divider')
    // All blocks of ice share the same position buffer.
    for(const mesh of [ceiling,divider]){
      const a=mesh.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        const y=a.getY(i)
        if(y>=0)continue
        const {s,x}=locate(a.getX(i),a.getZ(i))
        if(s<launch||s>landing)continue
        const d=s-gates[1].s,tight=Math.abs(d)<=118
        for(const lane of [1,2]){
          const offset=Math.abs(x-reference(s,lane).x)
          const edge=tight?(lane===1?7:16):13
          if(offset>edge+1.5)continue
          const roof=tight&&lane===2?-36:d>=-170&&d<=130?-11:s>=split&&s<=merge?-6:-1.65
          const floor=tight&&lane===1?-25:-68
          assert.ok(y>roof+1||y<floor-1)
        }
      }
    }
    // Trace from both lines to the centre and the four edges, including
    // the long sightline from the floor of the deep channel at the merge.
    for(const g of gates)for(const lane of [1,2]){
      const r=lane===2&&g.radius2||g.radius
      for(const distance of [135,92,42]){
        const eye=point(g.s-distance,lane,0,1)
        for(const [x,y] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){
          const target=point(g.s,lane,x,.6+y)
          ray.far=eye.distanceTo(target)
          ray.set(eye,target.sub(eye).normalize())
          assert.equal(ray.intersectObjects(scene.children,false).length,0)
        }
      }
    }
  }
})

test('Both bends have small shoals near the guide and larger bluefin farther out',()=>{
  for(let detail=0;detail<=4;detail++){
    const scene=new Scene(),clock={value:0}
    const update=schools(scene,clock,detail)
    const pos=new Vector3(),matrix=new Matrix4(),axis=new Vector3()
    for(const [kind,big] of [['Atlantic cod',false],['Atlantic bluefin',true]]){
      const shoals=scene.getObjectsByProperty('name',kind),seen=new Set()
      for(const shoal of shoals){
        assert.ok(shoal.count>=(big?4:25))
        for(let i=0;i<shoal.count;i++){
          shoal.getMatrixAt(i,matrix)
          pos.setFromMatrixPosition(matrix)
          const {x,s}=locate(pos.x,pos.z)
          const lane=Math.abs(reference(s,1).y-pos.y)<=Math.abs(reference(s,2).y-pos.y)?1:2
          const dx=x-reference(s,lane).x
          assert.ok(Math.abs(pos.y-reference(s,lane).y)<11)
          assert.ok(big?Math.abs(dx)>16:Math.abs(dx)>7&&Math.abs(dx)<15)
          // Local X is also the direction a fish flees from a hull.
          axis.setFromMatrixColumn(matrix,0)
          assert.ok(big?axis.length()>2.5&&axis.length()<3.25:axis.length()>.6&&axis.length()<1.3)
          const yaw=sample(s).yaw
          assert.ok((axis.x*Math.cos(yaw)-axis.z*Math.sin(yaw))*dx>0)
          // A car on the other line can surface next to this shoal
          // after the divider. It must stay within the full-strength
          // escape radius (12 m) if it can approach from outside.
          axis.normalize()
          for(const t of [s-6,s,s+6])for(const route of [1,2]){
            const divided=Math.abs(t-gates[1].s)<=118
            if(divided&&(route===1?pos.y< -32:pos.y> -29))continue
            const edge=divided?(route===1?7:16):13
            const car=point(t,route,Math.sign(dx)*edge)
            assert.ok(car.sub(pos).dot(axis)<11)
          }
          if(s>split&&s<merge)seen.add([lane,s>gates[1].s].join('/'))
        }
      }
      assert.equal(seen.size,4)
    }
    // Visibility changes must remove stale positions, including on seeks.
    const shader={uniforms:{},vertexShader:'',fragmentShader:''}
    scene.children[0].material.onBeforeCompile(shader)
    assert.equal(shader.uniforms.clock,clock)
    const hulls=shader.uniforms.hulls.value
    const car={visible:true,position:point(807,1)}
    update([car,null,null,null,car])
    assert.ok(hulls[0].equals(car.position)&&hulls[4].equals(car.position))
    car.visible=false
    update([car])
    assert.ok(hulls.every(h=>h.y>100))
  }
})

test('Shoal visibility follows the live lens on a seek and clears at the surface',()=>{
  const scene=new Scene()
  const update=schools(scene,{value:0},0)
  const school=scene.getObjectByName('Atlantic cod')
  const {center,radius}=school.boundingSphere
  const eye=center.clone()
  const show=()=>{update([],eye);return school.visible}
  assert.ok(show())
  // An animated tip can still be visible near the 164 m fog range.
  eye.x+=radius+164
  assert.ok(show())
  eye.x+=10
  assert.equal(show(),false)
  eye.y=0
  assert.ok(show())
  eye.y=center.y
  assert.equal(show(),false)
  eye.copy(center)
  assert.ok(show())
})

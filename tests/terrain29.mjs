import test from 'node:test'
import assert from 'node:assert/strict'
import {Ray,Scene,ShaderLib,PerspectiveCamera,Vector3,Matrix4} from 'three'
import {releaseScene} from '../src/sceneResources.js'
import {towerScreens} from '../src/sirocco.js'
import {flightCourse} from '../src/flight/course.js'
import {createCanyon} from '../src/flight/canyon.js'
import {createFjord} from '../src/flight/fjord.js'
import {ridgeMist} from '../src/flight/clouds.js'

test('Canyon side views keep the mesa feet behind both cliff edges',()=>{
  const {launch,landing}=flightCourse('canyon')
  for(const quality of [0,3]){
    const scene=new Scene()
    createCanyon(scene,{course:true,quality})
    const points=scene.getObjectByName('Wind-carved sandstone').geometry.attributes.position
    const sides=new Set()
    for(let i=0;i<points.count;i++){
      // Only the two plateau formations have flat base rings at these
      // heights. The river spires instead rise from below the water.
      if(points.getY(i)!==-9&&points.getY(i)!==-22)continue
      const z=points.getZ(i)
      assert.ok(z>=21||z<=launch-landing-21,'Unsupported rock at z='+z)
      sides.add(Math.sign(z))
    }
    assert.equal(sides.size,2)
  }
})

// Probe the actual triangles, including faces that span the whole road
// without placing a vertex in it. Bucket by z to keep the sweep cheap.
function probeRim(scene,{landing,length,launch,ramp,sample,bridge,width}){
  const rows=new Map(),bucket=z=>Math.floor(z/8)
  const down=new Vector3(0,-1,0)
  for(let s=landing;s<length+launch-ramp;s+=2){
    const {x,y,z,yaw}=sample(s)
    for(const dx of [-width/2,-5,0,5,width/2]){
      const origin=new Vector3(x+dx*Math.cos(yaw),400,z-dx*Math.sin(yaw))
      const key=bucket(origin.z)
      if(!rows.has(key))rows.set(key,[])
      rows.get(key).push({ray:new Ray(origin,down),s,dx,y,top:-Infinity})
    }
  }
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  for(const name of ['Wind-carved sandstone','High desert and riverbank']){
    const {index,attributes:{position}}=scene.getObjectByName(name).geometry
    for(let i=0;i<index.count;i+=3){
      a.fromBufferAttribute(position,index.getX(i))
      b.fromBufferAttribute(position,index.getX(i+1))
      c.fromBufferAttribute(position,index.getX(i+2))
      const left=Math.min(a.x,b.x,c.x),right=Math.max(a.x,b.x,c.x)
      const last=bucket(Math.max(a.z,b.z,c.z))
      for(let j=bucket(Math.min(a.z,b.z,c.z));j<=last;j++){
        const probes=rows.get(j)
        if(!probes)continue
        for(const p of probes){
          if(p.ray.origin.x<left||p.ray.origin.x>right)continue
          if(p.ray.intersectTriangle(a,b,c,false,hit))p.top=Math.max(p.top,hit.y)
        }
      }
    }
  }
  for(const row of rows.values())for(const {s,dx,y,top} of row){
    assert.ok(Number.isFinite(top)&&top<y-.02,`Road blocked or terrain missing at ${s} m, offset ${dx}`)
    // At the sides of a cutting the wall skirt extends 18 cm below the
    // tarmac. Only the suspension bridge should have air underneath.
    if(s<bridge.start||s>bridge.end)
      assert.ok(y-top<.18,`Gap below the wall at ${s} m, offset ${dx}`)
  }
}

test('Canyon rock and scrub clear both grades and meet the wall skirts at every bend',()=>{
  const course=flightCourse('canyon')
  for(const quality of [0,3]){
    const scene=new Scene()
    const terrain=createCanyon(scene,{course:true,quality})
    probeRim(scene,course)
    const {start,end}=course.bridge
    const cover=s=>{
      const eye=course.sample(s)
      return terrain.mist({...eye,y:eye.y+1.1})
    }
    assert.ok(cover(start+10)>.5&&cover(end-10)>.5)
    assert.equal(cover((start+end)/2),0)
  }
})

test('Canyon releases the shared river and cliff shadow map exactly once',()=>{
  const scene=new Scene()
  createCanyon(scene,{course:true,quality:0})
  const maps=['Wind-carved sandstone','Green river'].map(name=>{
    const shader={uniforms:{},vertexShader:'',fragmentShader:''}
    scene.getObjectByName(name).material.onBeforeCompile(shader)
    return shader.uniforms.mesas.value
  })
  assert.equal(maps[0],maps[1])
  let released=0
  maps[0].addEventListener('dispose',()=>released++)
  releaseScene(scene,new Scene())
  assert.equal(released,1)
})

test('Canyon tributaries split at the lip, clear the gates and reach the river on both banks',()=>{
  const scene=new Scene()
  const update=createCanyon(scene,{course:true,quality:3})
  const falls=scene.getObjectByName('Hanging falls')
  const spray=scene.getObjectByName('Plunge pool spray')
  const {position,color}=falls.geometry.attributes
  const banks=[new Map(),new Map()]
  const {gates,launch}=flightCourse('canyon')
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const bank=banks[Number(x>0)],id=color.getY(i)
    const stream=bank.get(id)??{min:Infinity,max:-Infinity}
    stream.min=Math.min(stream.min,y)
    stream.max=Math.max(stream.max,y)
    bank.set(id,stream)
    for(const gate of gates){
      if(Math.abs(z-(launch-gate.s))<2)
        assert.ok(Math.hypot(x-gate.x,y-gate.y)>gate.radius+3)
    }
  }
  for(const bank of banks){
    assert.ok(bank.size>=6)
    for(const stream of bank.values()){
      assert.ok(stream.min<=-105)
      assert.ok(stream.max>35)
    }
  }
  for(const time of [11.52,4.08,11.52]){
    update(time)
    assert.equal(falls.material.uniforms.clock.value,time)
    assert.equal(spray.material.uniforms.clock.value,time)
  }
})

test('Canyon bridge mist eases across both ends of the deck and is independent of playback order',()=>{
  const {sample}=flightCourse('canyon')
  const mist=ridgeMist(new Scene(),null,{value:0},false,false)
  const at=s=>mist({...sample(s),y:1.1})
  const forward=[]
  for(let s=1850;s<=3100;s++){
    const cover=at(s)
    assert.ok(cover>=0&&cover<1)
    if(forward.length)assert.ok(Math.abs(cover-forward.at(-1))<.016)
    forward.push(cover)
  }
  for(const s of [2103,2112,2834])assert.ok(at(s)>.5)
  assert.equal(at(2400),0)
  for(let s=3100;s>=1850;s--)assert.equal(at(s),forward.pop())
})

test('Frostfjord uses one static coast atlas and only moves loose pack ice',()=>{
  const scene=new Scene()
  const update=createFjord(scene,flightCourse('fjord'),{wet:false,quality:3,preset:8})
  const groves=scene.children.filter(m=>m.name==='Frostfjord spruce')
  assert.equal(groves.length,2)
  assert.equal(groves[0].material.map,groves[1].material.map)
  assert.ok(groves.every(m=>m.isInstancedMesh&&m.count>200&&m.geometry.index.count<=24*3))
  const atlasMap=groves[0].material.map
  assert.ok(atlasMap.generateMipmaps&&groves[0].material.alphaTest>0)
  const {data:needles}=atlasMap.image
  let clear=0,frost=0,spruce=0
  for(let i=0;i<needles.length;i+=4){
    if(!needles[i+3])clear++
    else if(needles[i]>165)frost++
    else spruce++
  }
  assert.ok(clear>spruce&&spruce>frost&&frost>5000)
  const water=scene.getObjectByName('Frostfjord sound')
  const shader={...ShaderLib.basic,uniforms:{}}
  water.material.onBeforeCompile(shader)
  const atlas=shader.uniforms.foam.value.image
  const {width,height,data}=atlas
  assert.equal(data.length,width*height*4)
  const pixel=(x,z)=>4*(Math.floor((x+600)/2)+Math.floor((z+1240)/2)*width)
  const stone=pixel(138,-249)
  assert.equal(data[stone],255)
  assert.ok(Math.abs(data[stone+1]*384/255-(125+46))<2)
  assert.equal(data[stone+2],0)
  const {position,block}=scene.getObjectByName('Calving shelf').geometry.attributes
  let loose=0,fixed=0,ice=0
  for(let i=0;i<block.count;i++){
    const x=block.getX(i),z=block.getY(i)
    if(block.getZ(i)){
      loose++
      assert.equal(block.getW(i),1)
      assert.ok(position.getY(i)<-22)
    }else if(block.getW(i)){
      fixed++
      if(data[pixel(x,z)+2])ice++
    }
  }
  assert.ok(loose>0&&ice>0&&fixed>=ice)
  update(18)
  update(8)
  assert.equal(shader.uniforms.t.value,8)
  assert.equal(atlas,shader.uniforms.foam.value.image)
})

test('Sirocco recesses glass behind a single instanced set of shades per district',()=>{
  const w={scene:new Scene(),update:[],quality:{value:3}}
  const screens=towerScreens(w)
  for(let floor=0;floor<9;floor++){
    const y=floor*16
    screens.bay(new Vector3(32,y,100),new Vector3(48,y,100),
      new Vector3(48,y+16,100),new Vector3(32,y+16,100),6,0xffeedd)
  }
  screens.finish(40,100)
  w.scene.updateMatrixWorld()
  const lod=w.scene.getObjectByName('Sirocco sunshades')
  const mesh=lod.getObjectByName('Recessed window surrounds')
  assert.ok(lod.isLOD&&mesh.isInstancedMesh)
  assert.equal(mesh.count,9*(4+2))
  const matrix=new Matrix4()
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    assert.ok(matrix.determinant()>0)
    const {x,y,z}=new Vector3().setFromMatrixPosition(matrix)
    assert.ok(x>=32&&x<=48&&y>=0&&y<=144&&z>100)
  }
  const camera=new PerspectiveCamera()
  const visible=(range,quality,wet=false)=>{
    camera.position.copy(lod.position)
    camera.position.z+=range
    camera.updateMatrixWorld()
    w.quality.value=quality
    w.update[0](0,wet)
    lod.update(camera)
    return mesh.visible
  }
  assert.ok(visible(100,0)&&!visible(320,0)&&visible(320,3))
  const day=mesh.material.color.r
  assert.ok(!visible(610,3)&&visible(320,3,true))
  assert.ok(mesh.material.color.r<day)
  assert.ok(visible(320,3))
  assert.equal(mesh.material.color.r,day)
  assert.equal(mesh.instanceMatrix.version,0)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {serviceDeck,apronStrip} from '../src/service-bay.js'
import {createCar} from '../src/car.js'
import {buildCrew} from '../src/pit-crew.js'
import {tyreService,tyreTime,wingService,wingTime} from '../src/damage.js'

const slots=[]
for(const [hub,x] of [[18.145,1.261],[21.63,1.299]])for(const end of [-1,1]){
  for(const side of [-1,1])slots.push({x:14.5+side*x,s:hub+end,incoming:end===1})
}
function near(a,b,epsilon=.00001){
  assert.ok(Math.abs(a-b)<epsilon,a+' expected '+b)
}
function inspectDeck(){
  const root=new T.Group()
  const update=serviceDeck(root,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}))
  const pose=new T.Matrix4()
  const bounds=(name,i)=>{
    const m=root.getObjectByName(name)
    if(!m.geometry.boundingBox)m.geometry.computeBoundingBox()
    m.getMatrixAt(i,pose)
    return m.geometry.boundingBox.clone().applyMatrix4(pose)
  }
  const seek=t=>update(t==null?[]:[{pitPhase:'queue',serviceLeft:.8},{pitPhase:'service',serviceLeft:tyreTime-t}])
  return {root,seek,bounds,update}
}

test('pit apron preserves the paint datum and continuous UVs around eight wheel wells and a wing hatch',()=>{
  let area=0
  const vertices=[]
  const point=(x,y,s)=>new T.Vector3(x,4+y,-s)
  const apron={quad(a,b,c,d,color,u,v,w,h){
    near(a.y,4)
    near(u,1+(a.x-9)/18)
    near(v,-a.z/18)
    near(w,1+(c.x-9)/18)
    near(h,-c.z/18)
    const size=(c.x-a.x)*(a.z-c.z)
    assert.ok(size>0)
    area+=size
    for(const p of [a,b,c,a,c,d])vertices.push(p.x,p.y,p.z)
  }}
  for(let s=-106;s<128;s+=2)apronStrip(apron,point,s)
  near(area,234*7.55-8*.45*.82-2.12*1.10)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const surface=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}))
  const {root,seek,bounds}=inspectDeck()
  seek(null)
  for(let i=0;i<slots.length;i++)assert.ok(bounds('Tyre wells',i).max.y<3.9971)
  const ray=new T.Raycaster()
  function below(x,s,parts){
    ray.set(new T.Vector3(x,5,-s),new T.Vector3(0,-1,0))
    return ray.intersectObjects(parts,false)[0]
  }
  for(const {x,s} of slots){
    for(const dx of [-.216,0,.216])for(const ds of [-.39,0,.39]){
      assert.equal(below(x+dx,s+ds,[surface]),undefined)
      seek(null)
      near(below(x+dx,s+ds,root.children).point.y,4,.003)
      seek(1.2)
      const hit=below(x+dx,s+ds,root.children)
      assert.equal(hit.object.name,'Wheel trays')
      near(hit.point.y,4,.009)
    }
    for(const side of [-1,1]){
      near(below(x+.228*side,s,[surface]).point.y,4)
      near(below(x,s+.413*side,[surface]).point.y,4)
    }
  }
})

test('trays support the load, stay level to roll and clear the lids on every seek',()=>{
  const {root,seek,bounds}=inspectDeck()
  const snapshot=()=>root.children.map(m=>[m.count,Array.from(m.instanceMatrix.array)])
  seek(null)
  const idle=snapshot()
  const states=[]
  for(let k=0;k<=312;k++){
    const t=k/120
    seek(t)
    states.push(snapshot())
    const job=tyreService(tyreTime-t)
    if(!job)continue
    for(const [i,{x,s,incoming}] of slots.entries()){
      const tray=bounds('Wheel trays',i)
      const left=bounds('Bay shutters',2*i+1),right=bounds('Bay shutters',2*i)
      near(tray.max.x,x+.22)
      near(tray.min.z,-s-.404)
      near(tray.min.y,bounds('Lift rams',i).max.y)
      assert.ok(tray.max.y<=4.000001&&tray.max.y>=3.249999)
      const present=incoming?t<=.78:t>=1.72
      if(present)near(tray.max.y,4-.75*(1-(incoming?job.fresh:job.used)))
      if(t>=.78&&t<=1.72)near(tray.max.y,4)
      if(left.max.x>x-.225||right.min.x<x+.225){
        const height=tray.max.y+(present?.72:0)
        assert.ok(height+.01<Math.min(left.min.y,right.min.y))
      }
    }
  }
  for(const k of [210,87,1,311,0,240,82,96,312,5,156,211,17]){
    seek(k/120)
    assert.deepEqual(snapshot(),states[k])
  }
  for(const t of [-2,-.001,tyreTime,tyreTime+.01,null]){
    seek(t)
    assert.deepEqual(snapshot(),idle)
  }
})

// Only the texture painter is replaced. Keep the actual hub, suspension,
// shutter, wheel and crew transforms, including the first and last frames.
async function withCanvas(check){
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const gradient=()=>({addColorStop(){}});
  const document={createElement(){
    const canvas={};
    const ctx=new Proxy({
      canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h),
      createLinearGradient:gradient,createRadialGradient:gradient,
      fillText(){}
    },{get:(obj,k)=>obj[k]??(()=>{})});
    canvas.getContext=()=>ctx;
    return canvas;
  }};
  const before={document:globalThis.document,Path2D:globalThis.Path2D};
  Object.assign(globalThis,{document,Path2D:class{}});
  try{await check();}
  finally{
    for(const [name,value] of Object.entries(before)){
      if(value===undefined)delete globalThis[name];
      else globalThis[name]=value;
    }
  }
}

test('same-compound service reveals wear only on the departing slick, including reverse seeks',()=>withCanvas(()=>{
  const car=createCar(0xffb815,true,0,1)
  const hubs=['FL','FR','RL','RR'].map(k=>car.getObjectByName(k+' upright'))
  const c={pitting:true,pitPhase:'service',compound:'Medium',replacement:'Medium',
    wear:[.03,.2,.35,.58],brakeTemp:[300,300,300,300]}
  function seek(t,changingWeather=false){
    c.serviceLeft=tyreTime-t
    car.userData.update(0,.3,5,c,null,0,changingWeather)
  }
  function uniforms(wheel){
    const m=wheel.children.find(o=>o.material?.customProgramCacheKey()==='ax-tyre').material
    const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <roughnessmap_fragment>'}
    m.onBeforeCompile(shader)
    assert.ok(shader.uniforms.rubberRemoved,'missing outgoing tyre intensity')
    return shader.uniforms
  }
  seek(-2) // preceding wing service
  const pairs=hubs.map(h=>h.children.slice(0,2).map(uniforms))
  const worn=()=>pairs.map(([,u])=>u.rubberRemoved.value)
  const clean=[0,0,0,0]
  assert.deepEqual(worn(),clean)
  seek(0)
  assert.deepEqual(worn(),clean)
  seek(.56)
  const partial=worn()
  seek(1.4)
  const exposed=worn()
  assert.equal(exposed[0],0)
  assert.ok(exposed[1]>0&&exposed[1]<exposed[2]&&exposed[2]<exposed[3])
  assert.equal(exposed[3],1)
  assert.ok(partial[3]>0&&partial[3]<1)
  for(const t of [2.3,1.4,.56,.2,1.4]){
    seek(t)
    assert.deepEqual(worn(),t<.36?clean:t<.78?partial:exposed)
    for(const [fresh] of pairs){
      assert.equal(fresh.rubberRemoved.value,0)
      assert.equal(fresh.rubberState.value.y,0)
    }
  }
  // Exclude whole changing-weather races. Replay samples rain only once a second.
  for(const changingWeather of [true,false,true,false]){
    seek(1.4,changingWeather)
    assert.deepEqual(worn(),changingWeather?clean:exposed)
  }
  for(const [wet,old,next] of [[true,'Medium','Medium'],[false,'Wet','Medium'],[false,'Medium','Wet'],
      [false,'Soft','Hard'],[false,undefined,undefined],[false,'Other','Other']]){
    car.userData.setWet(wet)
    Object.assign(c,{compound:old,replacement:next})
    seek(1.4)
    assert.deepEqual(worn(),clean)
  }
  for(const compound of ['Soft','Hard','Medium']){
    Object.assign(c,{compound,replacement:compound})
    seek(1.4)
    assert.deepEqual(worn(),exposed)
  }
  seek(tyreTime)
  for(const [i,h] of hubs.entries()){
    assert.ok(h.children[0].visible&&!h.children[1].visible)
    assert.equal(pairs[i][0].rubberRemoved.value,0)
  }
}))

test('mounted sets detach onto the correct trays and disappear only under closed shutters',()=>withCanvas(()=>{
  const crew=new T.Group(),pose=buildCrew(crew)
  const gloves=crew.getObjectByName('Crew gloves')
  const inverse=new T.Matrix4(),m=new T.Matrix4(),q=new T.Vector3()
  const grip=gloves.geometry.attributes.position
  function checkHands(wheel,halfWidth,tick){
    if(!wheel.visible)return
    inverse.copy(wheel.matrixWorld).invert()
    for(let h=0;h<gloves.count;h++){
      gloves.getMatrixAt(h,m)
      m.premultiply(gloves.matrixWorld).premultiply(inverse)
      q.setFromMatrixPosition(m)
      if(Math.abs(q.x)>halfWidth+.1||Math.hypot(q.y,q.z)>.46)continue
      for(let j=0;j<grip.count;j++){
        q.fromBufferAttribute(grip,j).applyMatrix4(m)
        const gap=Math.max(Math.hypot(q.y,q.z)-.36,Math.abs(q.x)-halfWidth)
        assert.ok(gap>-.0065,'hand '+h+' at tick '+tick+' gap '+gap)
      }
    }
  }
  const car=createCar(0xffb815,true,0,1)
  const hubs=['FL','FR','RL','RR'].map(k=>car.getObjectByName(k+' upright'))
  const {seek,bounds}=inspectDeck()
  const c={pitting:true,pitPhase:'service',compound:'Soft',replacement:'Hard',ride:.006,
    pitch:.009,roll:-.009,wear:[.7,.8,.9,.9],brakeTemp:[800,700,800,700]}
  car.position.set(14.5,4.01+c.ride,-20)
  car.rotation.set(c.pitch,0,c.roll,'YXZ')
  const p=new T.Vector3()
  for(let k=0;k<312;k++){
    const t=k/120
    c.serviceLeft=tyreTime-t
    seek(t)
    pose([c])
    crew.updateMatrixWorld(true)
    car.userData.update(0,.3,5,c,[.004,-.005,.008,.003],0)
    car.updateMatrixWorld(true)
    for(const [i,hub] of hubs.entries()){
      const [fresh,used]=hub.children
      if(t>.025)assert.ok(fresh.visible)
      if(t<2.575)assert.ok(used.visible)
      // Include release and pickup while the wheel is also moving.
      for(const wheel of [fresh,used])checkHands(wheel,i<2?.154:.196,k)
      if(t>.78&&t<1.72)continue
      const incoming=t<=.78
      const index=(i<2?4:0)+(incoming?2:0)+i%2
      const tray=bounds('Wheel trays',index)
      p.setFromMatrixPosition((incoming?fresh:used).matrixWorld)
      near(p.y,tray.max.y+.36)
      near(p.x,slots[index].x)
      near(p.z,-slots[index].s)
    }
  }
}))

test('crews keep hold of each rolling tyre and carry their tools clear of their faces',()=>{
  const root=new T.Group(),update=buildCrew(root)
  const [heads,tools,gloves]=['Pit crew','Crew equipment','Crew gloves'].map(n=>root.getObjectByName(n))
  const m=new T.Matrix4(),local=new T.Matrix4(),v=new T.Vector3()
  const pos=heads.geometry.attributes.position
  const grip=gloves.geometry.attributes.position
  const capture=()=>root.children.map(mesh=>Array.from(mesh.instanceMatrix.array.subarray(0,mesh.count*16)))
  let exchange
  for(let k=-480;k<=312;k++){
    const left=tyreTime-k/120
    update([{pitPhase:'service',wingChange:true,serviceLeft:left}])
    for(const mesh of root.children)assert.ok(mesh.count<=mesh.instanceMatrix.count)
    if(k===150)exchange=capture()
    if(k<0)continue
    for(let w=0;w<4;w++){
      const gun=w*2+(w<2?0:1)
      const barrel=w%2*3+(w<2?0:10)
      heads.getMatrixAt(gun,m)
      tools.getMatrixAt(barrel,local)
      local.invert().multiply(m)
      for(let j=0;j<pos.count;j++){
        v.fromBufferAttribute(pos,j).applyMatrix4(local)
        assert.ok(Math.abs(v.y)>.5||v.x*v.x+v.z*v.z>1)
      }
      const job=tyreService(left)
      if(job?.guide!==1)continue
      const side=w<2?1:-1
      for(const [id,offset] of [[2*gun+(side>0?1:0),0],[2*gun+2,-1],[2*gun+3,-1]]){
        gloves.getMatrixAt(id,m)
        const z=(w%2?1.855:-1.63)+job.roll+offset
        let gap=Infinity
        for(let j=0;j<grip.count;j++){
          v.fromBufferAttribute(grip,j).applyMatrix4(m)
          const edge=Math.abs(v.x+side*(w%2?1.261:1.299))-(w%2?.196:.154)
          gap=Math.min(gap,Math.max(edge,Math.hypot(v.y-.35,v.z-z)-.36))
        }
        assert.ok(gap>-.0065&&gap<.002,'palm gap '+gap)
      }
    }
  }
  update([])
  update([{pitPhase:'service',serviceLeft:tyreTime-150/120}])
  assert.deepEqual(capture(),exchange)
})

test('fitters keep a hand on the fresh set and clear the parked gun during installation',()=>withCanvas(()=>{
  const crew=new T.Group(),show=buildCrew(crew)
  const [tools,gloves,cuffs,sleeves]=['Crew equipment','Crew gloves','Crew cuffs','Crew sleeves']
    .map(name=>crew.getObjectByName(name))
  const heads=crew.getObjectByName('Pit crew')
  const a=new T.Matrix4(),b=new T.Matrix4(),v=new T.Vector3()
  // The gun has three cylinders. Check against their own moving axes,
  // including the thinner socket and handle while the gun is coming back.
  function clear(part,id,rod,k){
    part.getMatrixAt(id,a)
    tools.getMatrixAt(rod,b)
    b.invert().multiply(a)
    const pos=part.geometry.attributes.position
    for(let j=0;j<pos.count;j++){
      v.fromBufferAttribute(pos,j).applyMatrix4(b)
      if(Math.abs(v.y)<=.5&&v.x*v.x+v.z*v.z<=1)
        assert.fail(part.name+' '+id+' inside tool '+rod+' at '+k)
    }
  }
  function grip(id,wheel,half,k){
    gloves.getMatrixAt(id,a)
    b.copy(wheel.matrixWorld).invert().multiply(gloves.matrixWorld).multiply(a)
    const pos=gloves.geometry.attributes.position
    let gap=Infinity
    for(let j=0;j<pos.count;j++){
      v.fromBufferAttribute(pos,j).applyMatrix4(b)
      gap=Math.min(gap,Math.max(Math.abs(v.x)-half,Math.hypot(v.y,v.z)-.36))
    }
    assert.ok(gap>-.0065&&gap<.002,'palm '+id+' gap '+gap+' at '+k)
  }
  for(const player of [true,false]){
    const car=createCar(0xffb815,player,player?0:1,1)
    const c={pitting:true,pitPhase:'service',speed:0,compound:'Medium',replacement:'Medium',
      ride:player?.006:0,wear:[.22,.34,.26,.31],brakeTemp:[600,720,690,660]}
    car.position.set(14.5,4.01+c.ride,-20)
    if(player)car.rotation.set(.009,0,-.009,'YXZ')
    const travel=player?[.004,-.005,.008,.003]:null
    const fresh=['FL','RL','FR','RR'].map(s=>car.getObjectByName(s+' upright').children[0])
    function pose(k){
      c.serviceLeft=tyreTime-k/120
      car.userData.update(0,.3,k/120,c,travel,0)
      car.updateMatrixWorld(true)
      show([c],[car])
      crew.updateMatrixWorld(true)
    }
    const snapshot=()=>Array.from(gloves.instanceMatrix.array.subarray(0,gloves.count*16))
    let hold
    // The right glove once grazed the visor at ticks 67–71 even
    // though the arm centreline cleared it. Check the actual edges.
    const visor=new T.Mesh(heads.geometry,new T.MeshBasicMaterial({side:T.DoubleSide}))
    const ray=new T.Raycaster(),end=new T.Vector3()
    function checkVisor(person,k){
      heads.getMatrixAt(person,a)
      gloves.getMatrixAt(person*2,b)
      a.invert().multiply(b)
      const {index,attributes:{position}}=gloves.geometry
      for(let i=0;i<index.count;i+=3){
        for(let j=0;j<3;j++){
          v.fromBufferAttribute(position,index.getX(i+j)).applyMatrix4(a)
          end.fromBufferAttribute(position,index.getX(i+(j+1)%3)).applyMatrix4(a).sub(v)
          ray.far=end.length()
          if(ray.far<1e-8)continue
          ray.set(v,end.normalize())
          assert.equal(ray.intersectObject(visor,false).length,0,'visor '+person+' at '+k)
        }
      }
    }
    const last=[],centre=new T.Vector3(),link=new T.Line3()
    function reach(id,k){
      for(const mesh of [sleeves,cuffs]){
        mesh.getMatrixAt(id,a)
        near(v.setFromMatrixScale(a).y,.32)
        link.start.setFromMatrixPosition(a)
        link.end.set(0,1,0).applyMatrix4(a)
        // Keep the entire arm centreline outside the helmet.
        link.closestPointToPoint(centre,true,v)
        assert.ok(v.distanceTo(centre)>.2,'helmet '+id+' at '+k)
      }
      // A bad bend direction previously flipped the elbow 190 mm in
      // one simulation tick. Guard consecutive poses only, never seeks.
      if(k)assert.ok(last[id].distanceTo(link.start)<.07,'elbow '+id+' at '+k)
      last[id]=link.start.clone()
    }
    for(let k=0;k<312;k++){
      pose(k)
      if(k===248)hold=snapshot()
      if(player&&k>=64&&k<=74)for(const person of [5,7])checkVisor(person,k)
      for(let w=0;w<4;w++){
        const gunner=2*w+(w<2?0:1)
        for(const person of [gunner,gunner+1]){
          heads.getMatrixAt(person,a)
          centre.setFromMatrixPosition(a)
          reach(person*2,k)
          reach(person*2+1,k)
        }
        const first=2*gunner+2
        const rod=w%2*3+(w<2?0:10)
        for(const id of [first,first+1]){
          for(const part of [gloves,cuffs,sleeves]){
            if(player)for(let j=0;j<3;j++)clear(part,id,rod+j,k)
          }
        }
        // From the end of the roll until only 119 mm of travel remains.
        if(k>=207&&k<=248)grip(first+(w<2?1:0),fresh[w],w%2?.196:.154,k)
      }
    }
    pose(248)
    assert.deepEqual(snapshot(),hold)
  }
}))

test('jack saddles meet the working chassis, clear the wing and stow before departure',()=>withCanvas(()=>{
  const root=new T.Group(),show=buildCrew(root)
  const jacks=root.getObjectByName('Jack supports')
  const carts=root.getObjectByName('Pit trolleys')
  const pad=new T.Matrix4()
  const c={pitPhase:'service',speed:0,serviceLeft:tyreTime-1}
  const saved=()=>[jacks,carts].map(m=>Array.from(m.instanceMatrix.array))
  const road=new T.Vector3(14.5,4.01,-20)
  show([])
  const stowed=saved()
  const ray=new T.Raycaster()
  const cars=[0,1,2].map(i=>createCar(0xffb815,true,0,i))
  cars.push(createCar(0x2288ff,false,1))
  const wait={...c,pitPhase:'queue'}
  for(const car of cars){
    car.position.copy(road)
    // Change the slot, chassis and ride on a frozen service clock.
    const queued=car===cars[3]
    const vehicles=queued?[wait,c]:[c,wait]
    const models=queued?[cars[2],car]:[car,cars[3]]
    // Include uneven and fully compressed tyres at the deflection limit.
    for(const [ride,pitch,roll,drift] of [[0,0,0,0],[-.003,-.0016,.0013,-.0024],
      [-.011,-.00555,0,0],[-.01971,.0002,0,.0024],[.003,.0016,-.0013,.0024]]){
      car.position.set(14.5,4.01+ride,-20+drift)
      car.rotation.set(pitch,0,roll,'YXZ')
      car.updateMatrixWorld(true)
      const body=[]
      car.traverseVisible(m=>{if(m.isMesh&&!m.material.transparent)body.push(m)})
      show(vehicles,models)
      assert.equal(jacks.count,6)
      for(const i of [2,5]){
        jacks.getMatrixAt(i,pad)
        const normal=new T.Vector3(0,1,0).transformDirection(pad)
        for(const x of [-.4,.001,.4])for(const z of [-.42,.42]){
          const p=new T.Vector3(x,.5,z).applyMatrix4(pad).add(jacks.position)
          ray.set(p,normal)
          const hit=ray.intersectObjects(body,false)[0]
          assert.ok(hit&&hit.distance>.0007&&hit.distance<.006,car.name+' pad '+i+' gap '+hit?.distance)
        }
      }
    }
    const held=saved()
    for(const tick of [43,44,268,269,270,155]){
      show([{...c,serviceLeft:tyreTime-tick/120}],[car])
      if(tick>=44&&tick<=268)assert.deepEqual(saved(),held)
    }
    for(const tick of [0,1,311,310,299,24,285,303,19,15,22,312]){
      show([{...c,serviceLeft:tyreTime-tick/120}],[car])
      for(let i=0;i<6;i++){
        jacks.getMatrixAt(i,pad)
        const bounds=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5)).applyMatrix4(pad)
        assert.ok(bounds.min.y>-.006&&bounds.max.y<.026)
      }
    }
    show(vehicles,models)
    assert.deepEqual(saved(),held)
    for(const state of [wait,{...c,speed:.1},{...c,wingChange:true,serviceLeft:tyreTime+1}]){
      show([state],[car])
      assert.deepEqual(saved(),stowed)
    }
    show([c])
    assert.deepEqual(saved(),stowed)
    for(const [x,y,z,angle] of [[0,0,.3,0],[.0101,0,0,0],[0,-.023,0,0],
      [0,-.019,-.001,-.005],[0,0,0,.013],[0,NaN,0,0]]){
      car.position.copy(road).add(new T.Vector3(x,y,z))
      car.rotation.set(angle,0,0)
      show([c],[car])
      assert.deepEqual(saved(),stowed)
    }
  }
}))

test('the nose exchange clears the shutters and stays supported through the hidden handoff',()=>withCanvas(()=>{
  const {root:road,bounds,update:deck}=inspectDeck()
  const crew=new T.Group(),show=buildCrew(crew)
  const rack=road.getObjectByName('Wing cradle'),shutter=road.getObjectByName('Bay shutters')
  const tools=crew.getObjectByName('Crew equipment')
  const ray=new T.Raycaster(),up=new T.Vector3(0,1,0),down=new T.Vector3(0,-1,0)
  const m=new T.Matrix4(),p=new T.Vector3(),box=new T.Box3()
  const wait={pitPhase:'queue',wingChange:true,serviceLeft:tyreTime+2}
  const height=(object,origin,dir)=>{
    ray.set(origin,dir)
    const hit=ray.intersectObject(object,true)[0]
    assert.ok(hit,'missed '+object.name)
    return hit.point.y
  }
  const c={pitPhase:'service',speed:0,wingChange:true,wingLeft:1,wingRight:1}
  for(const [i,ride,pitch,roll] of [[0,0,0,0],[1,-.003,-.0016,.0013],
    [2,-.011,-.00555,0],[3,-.01971,.0002,0]]){
    const car=createCar(0xff5d0a,i<3,i<3?0:1,i%3)
    const wing=car.getObjectByName('Front wing')
    for(const child of wing.children)child.material.side=T.DoubleSide
    c.ride=ride
    car.position.set(14.5,4.01+ride,-20)
    car.rotation.set(pitch,0,roll,'YXZ')
    function pose(k){
      c.serviceLeft=tyreTime+wingTime-k/120
      car.userData.update(0,0,k/120,c)
      car.updateMatrixWorld(true)
      deck([wait,c])
      show([wait,c],[null,car])
      road.updateMatrixWorld(true)
      return wingService(c.serviceLeft)
    }
    // A change of lane once brought the inner sleeve through the
    // kneecap. Probe the actual moving triangles around that stride.
    const cuff=crew.getObjectByName('Crew cuffs')
    const thigh=crew.getObjectByName('Crew knees')
    const shell=new T.Mesh(thigh.geometry,new T.MeshBasicMaterial({side:T.DoubleSide}))
    function clearKnee(id,k){
      const arm=new T.Matrix4(),end=new T.Vector3()
      thigh.getMatrixAt(id,m)
      cuff.getMatrixAt(id,arm)
      m.invert().multiply(arm)
      const {index,attributes:{position}}=cuff.geometry
      const sweep=new T.Raycaster()
      for(let n=0;n<index.count;n+=3){
        for(let j=0;j<3;j++){
          p.fromBufferAttribute(position,index.getX(n+j)).applyMatrix4(m)
          end.fromBufferAttribute(position,index.getX(n+(j+1)%3)).applyMatrix4(m).sub(p)
          sweep.far=end.length()
          if(sweep.far<1e-8)continue
          sweep.set(p,end.normalize())
          assert.equal(sweep.intersectObject(shell,false).length,0,'cuff '+id+' at '+k)
        }
      }
    }
    const snapshot=()=>[...wing.matrix.elements,rack.visible,...rack.instanceColor.array,
      ...rack.instanceMatrix.array,...shutter.instanceMatrix.array.slice(16*16),
      ...tools.instanceMatrix.array.slice(20*16,26*16)]
    const shape=()=>wing.children.map(g=>g.geometry.attributes.position.array.slice())
    const fresh=shape()
    pose(0)
    const bent=shape()
    assert.notDeepEqual(fresh,bent)
    const saved=new Map()
    for(let k=0;k<=480;k++){
      const job=pose(k)
      box.setFromObject(wing,true)
      if([239,240,480].includes(k))assert.deepEqual(shape(),k<240?bent:fresh)
      if(k===480){
        assert.equal(job,null)
        assert.equal(rack.visible,false)
        near(wing.position.length(),0)
        near(wing.quaternion.w,1)
        continue
      }
      if(k>=73&&k<=79)for(const id of [20,21,22,23])clearKnee(id,k)
      assert.equal(job.fresh,k>=240)
      assert.equal(rack.visible,job.door>0)
      const tray=bounds('Wing cradle',0),front=bounds('Bay shutters',16),back=bounds('Bay shutters',17)
      near(tray.min.y,bounds('Lift rams',8).max.y)
      if(front.min.z< -24.11){
        assert.ok(tray.max.y+.01<front.min.y)
        assert.ok(box.max.y+.01<front.min.y||box.min.y>front.max.y+.01)
      }
      if(box.min.y<4){
        assert.ok(box.min.x>13.45&&box.max.x<15.55&&box.min.z> -25.20&&box.max.z< -24.12)
        if(box.max.y>=front.min.y)assert.ok(box.max.z<front.min.z&&box.min.z>back.max.z)
      }
      if(k>=235&&k<=245){
        assert.equal(job.door,0)
        assert.ok(box.max.y<3.90)
        near(front.min.z,back.max.z)
        for(const x of [13.5,14.5,15.5])for(const z of [-25.12,-24.18]){
          near(height(shutter,p.set(x,5,z),down),4,.003)
        }
      }
      for(const side of [-1,1]){
        if(job.reach===1){
          tools.getMatrixAt(side<0?22:25,m)
          p.set(0,.5,0).applyMatrix4(m).add(tools.position)
          const end=p.y
          p.y+=1
          near(height(wing,p,down),end,.001)
        }
        if(k>=165&&k<=315){
          p.set(14.5+side*.31,5,-24.74)
          const pad=height(rack,p,down)
          p.y=pad-.06
          near(height(wing,p,up),pad,.001)
        }
      }
      if([0,35,103,130,165,187,239,240,283,315,427,479].includes(k))saved.set(k,snapshot())
    }
    for(const [k,state] of [...saved].reverse()){
      pose(k)
      assert.deepEqual(snapshot(),state)
      assert.deepEqual(shape(),k<240?bent:fresh)
      assert.equal(c.wingLeft,1)
    }
    for(const serviceLeft of [undefined,NaN,Infinity,tyreTime,0]){
      deck([{...c,serviceLeft}])
      assert.equal(wingService(serviceLeft),null)
      assert.equal(rack.visible,false)
      near(bounds('Bay shutters',16).min.z,-24.66)
      pose(165)
      assert.deepEqual(snapshot(),saved.get(165))
    }
    deck([wait])
    assert.equal(rack.visible,false)
  }
}))

test('wing team steps clear of the opening and keeps the pickup clear of the tyre crew',()=>{
  const root=new T.Group(),show=buildCrew(root)
  const [arms,cuffs,hands,boots,knees,shins,rods,suits]=['Crew sleeves','Crew cuffs','Crew gloves',
    'Crew boots','Crew knees','Crew shins','Crew equipment','Crew jackets'].map(n=>root.getObjectByName(n))
  const a=new T.Matrix4(),b=new T.Matrix4(),v=new T.Vector3()
  const previous=[]
  function outside(mesh,id,cylinder,k){
    mesh.getMatrixAt(id,a)
    rods.getMatrixAt(cylinder,b)
    b.invert().multiply(a)
    const position=mesh.geometry.attributes.position
    for(let j=0;j<position.count;j++){
      v.fromBufferAttribute(position,j).applyMatrix4(b)
      if(Math.abs(v.y)<.499&&v.x*v.x+v.z*v.z<.93)
        assert.fail(mesh.name+' '+id+' touches handle '+cylinder+' at '+k)
    }
  }
  const strides=[0,0]
  for(let k=0;k<792;k++){
    const serviceLeft=tyreTime+wingTime-k/120
    show([{pitPhase:'service',wingChange:true,serviceLeft}])
    const job=wingService(serviceLeft)
    for(let i=0;i<4;i++){
      const id=20+i
      boots.getMatrixAt(id,a)
      const foot=new T.Vector3().setFromMatrixPosition(a)
      if(job?.door>0)assert.ok(foot.z+.195< -5.21)
      if(k>35&&k<145&&i<2&&foot.y>.15)strides[i]++
      if(k>0)assert.ok(foot.distanceTo(previous[i])<.095)
      previous[i]=foot
      for(const mesh of [arms,cuffs,knees,shins]){
        mesh.getMatrixAt(id,a)
        near(v.setFromMatrixScale(a).y,mesh===arms||mesh===cuffs ? .34 : .4)
      }
    }
    // Previously the parked crossbar went into the fitter's chest.
    // Each of the three pickup parts could also strike a tyre helper.
    for(const [person,base,other] of [[10,20,2],[11,23,12]]){
      for(let j=0;j<3;j++){
        outside(suits,person,base+j,k)
        for(const id of [other,other+1]){
          for(const mesh of [arms,cuffs,hands])outside(mesh,id,base+j,k)
        }
      }
    }
  }
  for(const lifted of strides)assert.ok(lifted>10)
})
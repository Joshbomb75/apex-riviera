import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Vector3} from 'three'
import {menuCamera} from '../src/menuCamera.js'
import {garageCars,paintwork,channels} from '../src/garage.js'
import {createCar,createHelmet,cachedCarAssets} from '../src/car.js'
import {createWheel} from '../src/wheel.js'
import {createPreviewCar} from '../src/previewCar.js'
import {createWings} from '../src/flight/wings.js'
import {createDiveKit} from '../src/dive/kit.js'
import {createOrbitalKit} from '../src/orbit/kit.js'
import {chassis,liveries} from '../src/constructor.js'
import {releaseScene} from '../src/sceneResources.js'

// Substitute only the canvas painter and idle scheduler. A new graphics
// context must be able to reuse templates without an old preparation firing.
function fixture(t){
  const queue=new Map()
  let id=0
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  const stubs={
    requestIdleCallback(fn){queue.set(++id,fn);return id},
    cancelIdleCallback(token){queue.delete(token)},
    Path2D:class{},
    document:{createElement(){
      const canvas={}
      const ctx=new Proxy({canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h)},
        {get:(o,k)=>k in o?o[k]:()=>ctx})
      canvas.getContext=()=>ctx
      return canvas
    }}
  }
  for(const [key,value] of Object.entries(stubs)){
    const before=globalThis[key]
    globalThis[key]=value
    t.after(()=>{if(before===undefined)delete globalThis[key];else globalThis[key]=before})
  }
  function idle(){
    const [token,fn]=queue.entries().next().value
    queue.delete(token)
    fn({timeRemaining:()=>0,didTimeout:true})
  }
  return {queue,idle}
}

function assets(model){
  const result=new Set()
  model.traverse(node=>{
    const {geometry,material}=node
    if(node.isInstancedMesh)result.add(node)
    if(geometry)result.add(geometry)
    if(material)for(const m of [material].flat()){
      result.add(m)
      for(const t of Object.values(m))if(t?.isTexture)result.add(t)
      for(const t of Object.values(m.uniforms??{}))if(t.value?.isTexture)result.add(t.value)
    }
  })
  return result
}
function colours(model){
  const buffers=[]
  model.traverse(({geometry})=>{
    if(geometry?.attributes.color)buffers.push(geometry.attributes.color.array)
  })
  return buffers
}
function samePaint(actual,reference,label){
  const a=colours(actual),b=colours(reference)
  assert.equal(a.length,b.length,label)
  for(let i=0;i<a.length;i++){
    assert.equal(a[i].length,b[i].length,label)
    const mismatch=a[i].findIndex((v,j)=>v!==b[i][j])
    assert.equal(mismatch,-1,label+' mesh '+i+' channel '+mismatch)
  }
}

test('All 24 body and paint pairs keep geometry, material and texture identity and agree with a fresh grid car',t=>{
  fixture(t)
  const settings={chassis:0,livery:0},garage=garageCars(settings)
  const scene=new Group()
  scene.add(garage.cache)
  const ids=[]
  for(const i of [0,1,2,1,0]){
    settings.chassis=i
    const car=garage.update(true)
    const repeat=!!ids[i]
    if(repeat)assert.equal(ids[i],car)
    ids[i]=car
    scene.add(car)
    assert.equal(scene.children.filter(o=>o.visible).length,1)
    assert.ok(car.name.includes(chassis[i].code))
    const original=[...assets(car)]
    for(const [j,paint] of liveries.entries()){
      settings.livery=j
      assert.equal(garage.update(),car)
      assert.equal(car.userData.livery,paint.name)
      const coat=car.children.find(m=>m.material?.isMeshPhysicalMaterial).material
      assert.equal(coat.metalness,j===6?.61:.28)
      assert.deepEqual([...assets(car)].map(a=>a.uuid),original.map(a=>a.uuid))
      if(!repeat)samePaint(car,createCar(0,true,0,i,j),car.name+' '+paint.name)
    }
  }
  assert.equal(garage.cache.children.length,2)
  const counts=new Map()
  for(const asset of assets(scene)){
    counts.set(asset,0)
    const seen=()=>counts.set(asset,counts.get(asset)+1)
    asset.addEventListener('dispose',seen)
    t.after(()=>asset.removeEventListener('dispose',seen))
  }
  garage.stop()
  releaseScene(scene)
  assert.ok([...counts.values()].every(count=>count===1))
})

test('A staged first chassis matches direct construction and never starts idle work',t=>{
  const {queue}=fixture(t)
  const settings={chassis:1,livery:5}
  const cancelled=garageCars(settings)
  const steps=cancelled.first(0)
  assert.equal(steps.next().done,false)
  steps.return()
  cancelled.stop()
  assert.equal(cancelled.cache.children.length,0)
  assert.equal(steps.next().done,true)
  const bank=garageCars(settings)
  const build=bank.first(0)
  let result=build.next(),count=0
  while(!result.done){
    assert.ok(++count<200)
    assert.equal(bank.pending,true)
    assert.equal(bank.cache.children.length,0)
    result=build.next()
  }
  assert.ok(count>0)
  assert.equal(bank.update(),result.value)
  assert.equal(bank.pending,false)
  samePaint(result.value,createCar(0,true,0,1,5),'opening chassis')
  assert.equal(queue.size,0)
  bank.stop()
})

test('Prepared shells cannot win a reversal, forget edits during preparation or outlive the renderer',t=>{
  const {idle,queue}=fixture(t)
  const s={chassis:0,livery:1},bank=garageCars(s)
  const first=bank.update()
  bank.warm()
  s.chassis=1
  idle()
  s.chassis=2
  idle()
  s.livery=6
  for(let i=0;i<80&&queue.size;i++)idle()
  assert.equal(queue.size,0)
  assert.equal(bank.cache.children.length,2)
  assert.ok(!bank.cache.children.includes(first),'only draw may retire the visible car')
  const last=bank.update()
  assert.ok(last.name.includes('RX-8'))
  assert.equal(last.userData.livery,'Titanium')
  samePaint(last,createCar(0,true,0,2,6),'finished with current livery')
  s.chassis=0
  assert.equal(bank.update(),first)
  assert.equal(first.userData.livery,'Titanium')
  const another=garageCars(s)
  another.update()
  another.warm()
  const stale=queue.values().next().value
  another.pause()
  stale({didTimeout:true,timeRemaining:()=>10})
  assert.equal(queue.size,0)
  another.warm()
  const late=queue.values().next().value
  another.stop()
  late({didTimeout:true,timeRemaining:()=>10})
  assert.equal(queue.size,0)
  assert.equal(another.cache.children.length,0)
})

test('Leaving Garage releases each kit once, keeps mounted wheels until renderer exit and cancels every idle job',t=>{
  const {queue,idle}=fixture(t)
  const s={chassis:0,livery:0,quality:3}
  const road=garageCars(s),world=new Group(),view=createPreviewCar(s)
  world.add(road.cache,road.update())
  for(const id of ['azur','canyon','orbit','dive']){
    view.update(id,'dry',0,.1,true)
    s.chassis=1
    view.update(id,'wet',1,.1,true)
    view.warmGarage()
    s.chassis=0
  }
  road.warm()
  assert.equal(queue.size,5)
  idle()
  const stale=[...queue.values()]
  const retained=new Set([...assets(world),...cachedCarAssets()])
  const all=new Set([...assets(view.root),...retained])
  const counts=new Map()
  for(const asset of all){
    counts.set(asset,0)
    const seen=()=>counts.set(asset,counts.get(asset)+1)
    asset.addEventListener('dispose',seen)
    t.after(()=>asset.removeEventListener('dispose',seen))
  }
  road.stop()
  view.stop()
  for(const fn of stale)fn({didTimeout:true,timeRemaining:()=>10})
  assert.equal(queue.size,0)
  releaseScene(view.root,world)
  for(const [asset,count] of counts)assert.equal(count,retained.has(asset)?0:1,asset.type)
  releaseScene(world)
  for(const [asset,count] of counts)assert.equal(count,1,asset.type)
})

test('A pending idle callback becomes a no-op when a quick launch has finished all three shells',t=>{
  const {idle,queue}=fixture(t)
  const s={chassis:0,livery:1},bank=garageCars(s)
  bank.update()
  bank.warm()
  for(s.chassis of [1,2])bank.update(true)
  idle()
  assert.equal(queue.size,0)
  assert.equal(bank.cache.children.length,2)
})

test('A cold reversal under a busy frame budget keeps one moving preview until the requested body is ready',t=>{
  const {queue}=fixture(t)
  let elapsed=0
  // Consume the entire preparation budget at each yield. Do not grant any
  // idle callbacks. The draw loop must still finish the selected body.
  t.mock.method(performance,'now',()=>elapsed+=4)
  const settings={chassis:0,livery:0,quality:0}
  const preview=createPreviewCar(settings)
  const camera=new PerspectiveCamera(45,16/9,.1,100),target=new Vector3()
  let t0=1
  const next=()=>{
    const last=camera.position.clone()
    t0+=1/60
    const model=preview.update('canyon','day',t0,1/60)
    menuCamera(camera,target,t0)
    assert.ok(camera.position.distanceTo(last)>0)
    assert.deepEqual(preview.root.children.filter(o=>o.visible),[model])
    assert.equal(model.userData.livery,liveries[settings.livery].name)
    return model
  }
  const original=preview.update('canyon','day',t0)
  settings.chassis=1
  for(let i=0;i<3;i++)assert.equal(next(),original)
  assert.equal(preview.settled,false)
  settings.chassis=2
  settings.livery=7
  assert.equal(next(),original)
  settings.livery=4
  for(let i=0;i<60&&!preview.settled;i++){
    const model=next()
    assert.ok(model===original||model.name.includes('RX-8'))
  }
  assert.equal(preview.settled,true)
  assert.match(next().name,/RX-8/)
  settings.chassis=1
  assert.match(preview.update('canyon','day',t0,0,true).name,/VX-12/)
  preview.stop()
  assert.equal(queue.size,0)
})

test('Opening a prepared course after a Garage edit never resurrects the chassis it warmed with',t=>{
  fixture(t)
  let elapsed=0
  t.mock.method(performance,'now',()=>elapsed+=4)
  const settings={chassis:0,livery:0,quality:0}
  const preview=createPreviewCar(settings)
  preview.prepare('dive')
  preview.update('orbit','station',1)
  settings.chassis=1
  settings.livery=4
  preview.update('orbit','station',1.125,0,true)
  for(const id of ['dive','orbit','dive']){
    for(let i=1;i<=3;i++){
      const model=preview.update(id,'day',1+i*.125,.125)
      assert.match(model.name,/VX-12/)
      assert.equal(model.userData.livery,'Vermilion')
      assert.deepEqual(preview.root.children.filter(o=>o.visible),[model])
    }
    assert.equal(preview.settled,true)
  }
  preview.stop()
})

test('Driver, steering wheel, coloured controls, gloves and helmet match the final livery',t=>{
  fixture(t)
  for(const build of [p=>createHelmet(0,false,p),p=>createWheel(0,undefined,p)]){
    const model=build(channels)
    const paint=paintwork(model,0)
    const start=[...assets(model)]
    paint(3)
    paint(7)
    samePaint(model,model.userData.repaint?createWheel(7):createHelmet(7),'Mulberry')
    assert.deepEqual([...assets(model)].map(a=>a.uuid),start.map(a=>a.uuid))
  }
})

test('Wings, thrusters and pumps stay mounted through late paint and chassis changes',t=>{
  fixture(t)
  const s={chassis:0,livery:0,quality:3},preview=createPreviewCar(s)
  for(const [id,kit] of [['canyon','flight'],['orbit','orbit'],['dive','dive']]){
    const render=()=>preview.update(id,'day',4,.125,true)
    const first=render(),gear=first.children.at(-1)
    s.livery=4
    assert.equal(render(),first)
    s.chassis=2
    const next=render()
    assert.equal(gear.parent,next)
    assert.equal(preview.root.children.filter(o=>o.visible).length,1)
    assert.equal(next.userData.livery,'Vermilion')
    const fresh=createCar(0,true,0,2,4,kit)
    fresh.add(createHelmet(4,kit!=='flight'))
    const primary=liveries[4].primary
    if(kit==='flight')createWings(fresh,{body:fresh,color:'#e42610',model:'RX-8'})
    else if(kit==='orbit')createOrbitalKit(fresh,primary)
    else{
      createDiveKit(fresh,primary)
      for(const key of ['FL','FR','RL','RR']){
        const hub=next.getObjectByName(key+' upright')
        const skirt=next.getObjectByName(key+' fairing')
        assert.ok(skirt.position.equals(hub.position))
        assert.ok(skirt.quaternion.equals(hub.quaternion))
      }
    }
    samePaint(next,fresh,id)
    s.chassis=s.livery=0
    assert.equal(render(),first)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {starCatalogue} from '../src/orbit/space.js'
import {chaseLights} from '../src/orbit/station.js'
import {createOrbitalKit} from '../src/orbit/kit.js'
import {photovoltaicWing,instrumentBus,relays,relayPose,trackingDish} from '../src/orbit/hardware.js'
import {guidanceRails,guideSection} from '../src/orbit/guides.js'
import {dock,launch,gates,locate,length,width} from '../src/orbit/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {FlightReplay} from '../src/flight/replay.js'
import {doorTravel,portPosition,spaceport} from '../src/orbit/spaceport.js'

test('Earthrise stars keep their bearings and brightness between quality modes',()=>{
  const economical=starCatalogue(16800),full=starCatalogue(31500)
  for(const key of ['position','radiance']){
    const attrib=full.getAttribute(key),small=economical.getAttribute(key)
    assert.equal(attrib.count,31500)
    assert.equal(small.count,16800)
    assert.deepEqual(small.array,attrib.array.subarray(0,small.array.length))
  }
  const p=new T.Vector3(),colour=new T.Vector3()
  let bright=0,warm=0
  for(let i=0;i<full.attributes.position.count;i++){
    p.fromBufferAttribute(full.attributes.position,i)
    assert.ok(Math.abs(p.length()-1)<1e-6)
    colour.fromBufferAttribute(full.attributes.radiance,i)
    assert.ok(colour.toArray().every(x=>x>0&&x<5))
    if(colour.y>1)bright++
    if(colour.x>colour.z)warm++
  }
  assert.ok(bright>0&&bright<full.attributes.position.count/8)
  assert.ok(warm>0&&warm<full.attributes.position.count/2)
  economical.dispose();full.dispose()
})

test('the two chase light sequences wrap at negative times and restore on replay seek',()=>{
  const shape=new T.BoxGeometry(),scene=new T.Scene()
  for(const [speed,period,duty] of [[51,24,11],[155,240,190]]){
    const lamps=Array.from({length:24},(_,i)=>({
      phase:period*(i-12)/24,p:new T.Vector3(0,i,-i),color:new T.Color(.25,.5,2)
    }))
    const update=chaseLights(scene,shape,lamps,speed,period,duty)
    const lights=scene.children.at(-1)
    assert.ok(lights.isInstancedMesh&&lights.count===lamps.length)
    update(-1)
    const past=lights.instanceColor.array.slice()
    assert.ok(past.every(v=>v>0&&v<=2))
    update(4.125)
    assert.notDeepEqual(lights.instanceColor.array,past)
    update(-1)
    assert.deepEqual(lights.instanceColor.array,past)
    update(-1+period/speed)
    lights.instanceColor.array.forEach((v,i)=>assert.ok(Math.abs(v-past[i])<1.e-6))
    lights.material.dispose();lights.dispose()
  }
  shape.dispose()
})

test('pressure glazing closes centrally and both ion collars cool on a backward seek',()=>{
  const car=new T.Group(),pose=createOrbitalKit(car,0xff6a15)
  const surfaces=[]
  car.traverse(o=>{if(o.isMesh)surfaces.push(o)})
  const panes=surfaces.filter(o=>o.material.name==='Pressure glazing')
  const collars=surfaces.filter(o=>o.material.name==='Nozzle shroud')
  assert.equal(panes.length,2)
  assert.equal(collars.length,2)
  const state={canopy:1,jets:1,air:true,thrust:0,reverse:0,alpha:0,
    pitch:0,bank:0,jetX:0,jetY:0,climb:0}
  pose(state,1)
  car.updateMatrixWorld(true)
  const atRest=collars.map(m=>m.material.emissive.b)
  const bounds=panes.map(m=>new T.Box3().setFromObject(m,true))
  assert.ok(Math.abs(bounds[0].max.x-bounds[1].min.x)<.0001)
  for(const box of bounds)assert.ok(box.max.y>1.46&&box.max.y<1.51)
  pose({...state,thrust:1},10)
  collars.forEach((m,i)=>assert.ok(m.material.emissive.b>atRest[i]+.5))
  pose(state,1)
  assert.deepEqual(collars.map(m=>m.material.emissive.b),atRest)
  pose({...state,canopy:0,jets:0},0)
  assert.equal(car.getObjectByName('Orbital flight kit').visible,false)
})

test('Earthrise unfolds rigid hardware in order and restores the complete pose on seek',()=>{
  const car=new T.Group(),pose=createOrbitalKit(car,0xff6a15)
  const state={jetX:1,jetY:-.5,thrust:.8,reverse:0,alpha:0,pitch:0,bank:0,climb:0}
  const parts=name=>car.getObjectsByProperty('name',name)
  function sample(canopy,jets,air=false){
    pose({...state,canopy,jets,air},1.75)
    car.updateMatrixWorld()
    const snapshot=[]
    car.traverseVisible(o=>{
      if(!o.material?.isShaderMaterial)assert.deepEqual(o.scale.toArray(),[1,1,1])
      snapshot.push(...o.matrixWorld.elements)
    })
    assert.ok(snapshot.every(Number.isFinite))
    return snapshot
  }
  const rolling=sample(.54,0)
  const strips=parts('Pressure leaf').map(o=>new T.Box3().setFromObject(o,true))
  assert.equal(strips.length,2)
  assert.ok(strips.every(box=>box.max.y>1.3&&Math.max(box.max.x,-box.min.x)>.34))
  const hatch=sample(1,.18)
  assert.equal(parts('Upper bay door').length,2)
  assert.equal(parts('Lower bay door').length,2)
  assert.ok(parts('Upper bay door').every(o=>Math.abs(o.rotation.z)>2))
  assert.ok(parts('Lower bay door').every(o=>Math.abs(o.rotation.z)>1.7))
  assert.ok(parts('Orbital nacelle').every(o=>Math.abs(o.position.x)===.776))
  const travel=sample(1,.5)
  assert.ok(parts('Orbital nacelle').every(o=>Math.abs(o.position.x)>1))
  assert.ok(parts('Thrust sleeve').every(o=>o.position.z===-.414))
  const extended=sample(1,.88)
  assert.ok(parts('Thrust sleeve').every(o=>o.position.z===0))
  assert.ok(parts('Bayonet lock').every(o=>Math.abs(o.rotation.z)<.7))
  sample(1,1,true)
  assert.ok(parts('Bayonet lock').every(o=>Math.abs(o.rotation.z)===Math.PI/2))
  assert.equal(parts('Vector bell').length,2)
  for(const bell of parts('Vector bell')){
    const direction=bell.getWorldDirection(new T.Vector3())
    assert.ok(direction.x<-.1&&direction.y>.05&&direction.z>.95)
  }
  assert.deepEqual(sample(1,.88),extended)
  assert.deepEqual(sample(1,.5),travel)
  assert.deepEqual(sample(1,.18),hatch)
  assert.deepEqual(sample(.54,0),rolling)
  sample(1,1,true)
  sample(0,0)
  for(const name of ['Upper bay door','Lower bay door'])assert.ok(parts(name).every(o=>o.rotation.z===0))
})

test('Earthrise survey relays keep their arrays clear of the flight envelope at any replay time',()=>{
  const bus=instrumentBus(),dish=trackingDish(),wing=photovoltaicWing(8.2,4,.075,4,2)
  bus.add(dish)
  assert.ok(bus.getObjectByName('Pleated thermal blankets'))
  assert.ok(dish.getObjectByName('Parabolic reflector'))
  for(const attr of Object.values(wing.attributes))assert.ok(attr.array.every(Number.isFinite))
  wing.computeBoundingBox()
  assert.ok(wing.boundingBox.max.x<4.1&&wing.boundingBox.max.x>4)
  const transform=(index,t)=>{
    relayPose(bus,index,t)
    bus.updateMatrix()
    const {x,z}=bus.position
    assert.ok(Math.abs(locate(x,z).x)>105+12*relays[index].size)
    return bus.matrix.toArray()
  }
  relays.forEach((_,i)=>{
    const first=transform(i,-1.2)
    for(let t=0;t<120;t+=.5)assert.notDeepEqual(transform(i,t),first)
    assert.deepEqual(transform(i,-1.2),first)
  })
  wing.dispose()
  bus.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose()}})
})

test('both optical rail profiles meet the docking pylons and pass outside the gate trusses',()=>{
  for(const gate of gates){
    const {x,y,span}=guideSection(gate.s)
    for(const side of [-1,1]){
      assert.ok(Math.hypot(x+span*side-gate.x,y-gate.y)>gate.radius+6)
    }
  }
  assert.equal(guideSection(launch).span,15.6)
  assert.equal(guideSection(dock).span,15.6)
  assert.ok(guideSection(dock-150).span>guideSection(dock-50).span)
  for(const detailed of [true,false]){
    const {geometry,material}=guidanceRails(detailed)
    const {uv,position}=geometry.attributes
    assert.ok(position.array.every(Number.isFinite))
    assert.ok(geometry.index.array.every(i=>i<position.count))
    for(let i=0;i<uv.count;i++){
      assert.ok(uv.getX(i)>=launch&&uv.getX(i)<dock+.001)
      assert.ok(Math.abs(uv.getY(i))>0)
    }
    geometry.dispose();material.dispose()
  }
})

test('both drive packages clear the doors and rear tyres through a complete actuator sweep',()=>{
  const car=new T.Group(),pose=createOrbitalKit(car,0xff6a15)
  const parts=name=>car.getObjectsByProperty('name',name)
  const point=new T.Vector3()
  function bounds(node){
    const result=new T.Box3()
    node.traverseVisible(m=>{
      if(!m.isMesh||m.material.isShaderMaterial)return
      const p=m.geometry.attributes.position
      for(let i=0;i<p.count;i++)result.expandByPoint(point.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld))
    })
    return result
  }
  const bays=parts('Engine bay')
  assert.equal(bays.length,2)
  for(let step=1;step<=44;step++){
    const jets=Math.min(1,step/40),air=jets===1
    pose({jets,air,canopy:1,jetX:step%2?1:-1,jetY:step%4<2?1:-1,
      alpha:0,bank:0,pitch:0,climb:0,thrust:0,reverse:0},.01*step)
    car.updateMatrixWorld()
    bays.forEach((bay,i)=>{
      const pod=bay.getObjectByName('Orbital nacelle')
      const sign=Math.sign(pod.position.x)
      const nose=bounds(pod.getObjectByName('Retro sleeve'))
      const aft=bounds(pod.getObjectByName('Thrust sleeve'))
      assert.ok(nose.max.z+.047<aft.min.z,'overlapping sleeve stops')
      if(Math.abs(pod.position.x)<1.22){
        assert.ok(nose.min.z>.005+.01&&aft.max.z<1.226-.01,'insufficient end-wall clearance')
        const payload=bounds(pod)
        if(Math.max(Math.abs(payload.min.x),Math.abs(payload.max.x))>.974){
          const bottom=bounds(parts('Lower bay door')[i]),top=bounds(parts('Upper bay door')[i])
          assert.ok(bottom.max.y+.004<payload.min.y&&top.min.y-.004>payload.max.y,'door clearance at stroke '+jets)
        }
      }
      // Conservative rear upright envelope including the tyre shoulder.
      if(aft.max.z>1.48)assert.ok(Math.min(Math.abs(aft.min.x),Math.abs(aft.max.x))>1.07)
      const outer=bay.getObjectsByProperty('name','Outboard link')
      const inner=bay.getObjectsByProperty('name','Inboard link')
      assert.equal(inner.length,2)
      inner.forEach((arm,j)=>{
        const elbow=arm.localToWorld(new T.Vector3(sign*.414,0,0))
        const tip=outer[j].localToWorld(new T.Vector3(sign*.414,0,0))
        assert.ok(elbow.distanceTo(outer[j].position)<1e-9)
        assert.ok(Math.abs(tip.x-bay.getObjectByName('Lift carriage').position.x)<1e-9)
        assert.ok(Math.abs(tip.z-arm.position.z)<1e-9)
      })
    })
  }
})

test('the launch lock clears every lane and gate sightline before the field arrives',()=>{
  const scene=new T.Scene(),move=spaceport(scene,3)
  const port=scene.getObjectByName('Launch lock')
  const door=port.getObjectByName('Launch door')
  const snapshot=cars=>{
    move(cars)
    port.updateMatrixWorld()
    return [door.position.x,...door.children[2].material.color.toArray()]
  }
  const ray=new T.Raycaster()
  const blocked=(x,y,aim=new T.Vector3(0,0,-1))=>{
    ray.set(new T.Vector3(x,y,port.position.z+32),aim)
    return ray.intersectObject(port).length>0
  }
  const stopped={s:portPosition-93,speed:0}
  const fast={s:portPosition-101,speed:105}
  const waiting=snapshot([stopped])
  const opening=snapshot([stopped,fast])
  assert.ok(opening[0]>waiting[0])
  assert.deepEqual(opening,snapshot([fast,stopped]))
  const closed=snapshot([{s:0,speed:0}])
  assert.equal(closed[0],0)
  for(const x of [-11,-3,3,11])assert.ok(blocked(x,1))
  const clear=snapshot([{s:portPosition,speed:0,ghost:2}])
  assert.ok(clear[0]>width/2&&clear[2]>closed[2])
  for(let x=-width/2;x<=width/2;x+=.5){
    for(const y of [.12,1,2,5,10])assert.ok(!blocked(x,y))
    const gate=gates[0]
    const line=new T.Vector3(gate.x-x,gate.y-1,portPosition-32-gate.s)
    assert.ok(!blocked(x,1,line.normalize()))
  }
  for(const lap of [0,1,2]){
    for(const offset of [-32,0,84]){
      assert.deepEqual(snapshot([stopped,{s:lap*length+portPosition+offset,speed:0}]),clear)
    }
  }
  assert.deepEqual(snapshot([stopped,fast]),opening)
})

test('Earthrise keeps the launch doors clear through a recovery, all rivals and reverse seeks',()=>{
  const race=new OrbitRace(),tape=new FlightReplay()
  const crossed=new Set(),trace=[]
  while(race.time<16){
    race.tick(1/120,{throttle:1})
    if(race.player.s>=portPosition-10&&!race.player.resets)assert.ok(race.recover())
    tape.record(race)
    const travel=doorTravel(race.cars)
    for(const car of race.cars){
      if(Math.abs(car.s-portPosition)<28){
        crossed.add(car.id)
        assert.equal(travel,1)
      }
    }
  }
  assert.equal(crossed.size,5)
  assert.equal(race.player.resets,1)
  for(let i=0;i<=960;i++)trace.push(doorTravel(tape.at(i/60).cars))
  assert.ok(trace.some(travel=>travel>0&&travel<1))
  for(let i=960;i>=0;i--)assert.equal(doorTravel(tape.at(i/60).cars),trace[i])
})

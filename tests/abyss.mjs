import test from 'node:test'
import assert from 'node:assert/strict'
import {pressure,buoyancy,cavitation,resistance,wakeAt} from '../src/dive/hydrodynamics.js'
import {length,waterIn,waterOut,landing,locate,reference,sample} from '../src/dive/course.js'
import {DiveRace} from '../src/dive/race.js'
import {filmAt,bowSpray,canopyFilm,prepareCrossing} from '../src/dive/immersion.js'
import {causticTexture} from '../src/dive/refraction.js'

const hull={air:true,id:1,x:0,y:-18,vx:0,vz:-46,vertical:0,
  speed:46,thrust:1,reverse:0,pitch:0,climb:0,drift:0}

test('Pressure compresses skirt air and suppresses cavitation without sinking the hull',()=>{
  assert.equal(pressure(8),1)
  assert.ok(pressure(-50)>5.9&&pressure(-50)<6)
  assert.ok(buoyancy(-50)>0&&buoyancy(-50)<buoyancy(-18))
  assert.ok(cavitation({...hull,y:-50})<cavitation(hull))
  assert.ok(cavitation({...hull,thrust:0})<cavitation(hull))
})

test('Hydrodynamic resistance grows with surface waves, trim, drift and fin loading',()=>{
  const speed=46
  const straight=resistance(hull,speed)
  assert.ok(straight>0&&resistance(hull,0)===0)
  assert.equal(resistance(hull,-speed),-straight)
  for(const patch of [{y:-3},{pitch:.21},{drift:.14},{vx:3},{vertical:-5}]){
    assert.ok(resistance({...hull,...patch},speed)>straight)
  }
  assert.equal(resistance(hull,speed*2),straight*4)
})

test('Jet turbulence is directional, depth-aware and deterministic across a replay seek',()=>{
  const follower={...hull,id:0}
  const sample=(other,gap=15,t=8.3)=>wakeAt(follower,other,gap,t)
  const first=sample(hull)
  assert.ok(first.amount>.5)
  assert.ok(sample(hull,43).amount<first.amount)
  assert.notEqual(sample(hull,15,9).x,first.x)
  assert.deepEqual(sample(hull),first)
  for(const patch of [{y:-50},{x:-12},{air:false},{ghost:1},{finishTime:44}]){
    assert.equal(sample({...hull,...patch}),null)
  }
  assert.equal(sample(hull,-9),null)
  assert.equal(sample(hull,52.01),null)
})

test('The field disturbs a follower through a full dive and clears on tyre contact',()=>{
  const race=new DiveRace()
  let maximum=0
  for(let i=0;i<120*50&&race.player.s<landing+2;i++){
    race.tick(1/120,{throttle:1})
    maximum=Math.max(maximum,race.player.turbulence)
  }
  assert.ok(maximum>.2)
  assert.ok(race.player.s>landing)
  assert.equal(race.player.resets,0)
  assert.equal(race.player.turbulence,0)
})

test('Two-way canopy wash follows physical crossings on every lap',()=>{
  const dry={spray:0,bubbles:0,sheet:0,beads:0}
  for(const lap of [0,length,2*length]){
    for(const p of [0,waterIn-6,waterIn+93,970,landing,waterOut+165])assert.deepEqual(filmAt(lap+p),dry)
    assert.ok(filmAt(lap+waterIn+4).spray>.99)
    assert.ok(filmAt(lap+waterIn+20).bubbles>.99)
    assert.ok(filmAt(lap+waterOut-3).sheet>.99)
    const trailing=filmAt(lap+waterOut+45)
    assert.equal(trailing.sheet,0)
    assert.ok(trailing.beads>.9)
  }
})

test('Ice projections have repeatable narrow and broad focus channels',()=>{
  const first=causticTexture(),second=causticTexture()
  const texels=first.image.data
  assert.deepEqual(texels,second.image.data)
  let glow=0,shadow=0
  for(let i=0;i<texels.length;i+=4){
    assert.ok(texels[i]<=texels[i+1]&&texels[i+1]<=texels[i+2])
    if(texels[i]>180)glow++
    if(texels[i+2]<8)shadow++
  }
  assert.ok(glow>100&&shadow>100)
  first.dispose()
  second.dispose()
})

import {waterline} from '../src/dive/waterline.js'
test('foaming waterline follows sea-level intersections and excludes submerged ice',()=>{
  const points=[-8,-1,-500, 8,-1,-500, 0,1,-500, 0,-2,-504]
  const field=waterline(points,[[0,1,2,0,1,3]])
  const sample=(x,z)=>field.image.data[(z+1664)*field.image.width+x+320]
  assert.ok(sample(0,-500)>210)
  assert.ok(sample(0,-503)<sample(0,-500))
  assert.equal(sample(0,-507),0)
  assert.equal(sample(-13,-500),0)
  const western=waterline(points.map((n,i)=>i%3?n:n-192),[[0,1,2,0,1,3]])
  assert.equal(western.image.data[(1664-500)*western.image.width+128],sample(0,-500))
  western.dispose()
  field.dispose()
})

import {Scene,Vector3,Matrix4} from 'three'
import {columns,floorHeight,seabed} from '../src/dive/basalt.js'
import {current} from '../src/dive/current.js'

function clearance(x,z){
  const point=locate(x,z)
  // The far eastern seabed projects under the paved return. Both wet
  // guides stay west of X=0, so world X bounds the clearance there.
  if(point.s>landing)return x
  return Math.abs(point.x-reference(point.s,2).x)
}

test('The basalt escarpment and glacial till leave the deep route and gate clear on every preset',()=>{
  for(let level=0;level<=4;level++){
    const stage=new Scene()
    seabed(stage,null,level)
    columns(stage,null,level)
    const strips=stage.getObjectsByProperty('name','Glacial silt')
    assert.equal(strips.length,9)
    const p=new Vector3(),m=new Matrix4()
    for(const [i,strip] of strips.entries()){
      const pos=strip.geometry.attributes.position
      for(let j=0;j<pos.count;j++){
        p.fromBufferAttribute(pos,j)
        assert.ok(Math.abs(p.y-floorHeight(p.x,p.z))<.0001)
        assert.ok(p.y< -72||clearance(p.x,p.z)>=19)
      }
      if(i){
        const cols=strip.geometry.parameters.widthSegments+1
        for(const key of ['position','normal']){
          const a=strip.geometry.attributes[key],b=strips[i-1].geometry.attributes[key]
          for(let j=0;j<cols;j++){
            p.fromBufferAttribute(a,a.count-cols+j)
            assert.ok(p.distanceTo(new Vector3().fromBufferAttribute(b,j))<.0001)
          }
        }
      }
    }
    const blocks=stage.getObjectsByProperty('name','Columnar basalt')
    assert.equal(blocks.length,level===0?0:4)
    for(const {geometry:g} of blocks){
      const pos=g.attributes.position
      for(let j=0;j<pos.count;j++)assert.ok(clearance(pos.getX(j),pos.getZ(j))>18)
    }
    for(const stones of stage.getObjectsByProperty('name','Glacial till')){
      const pos=stones.geometry.attributes.position
      for(let i=0;i<stones.count;i++){
        stones.getMatrixAt(i,m)
        for(let j=0;j<pos.count;j++){
          p.fromBufferAttribute(pos,j).applyMatrix4(m)
          assert.ok(p.y< -70||clearance(p.x,p.z)>18)
        }
      }
    }
  }
})

test('Humpbacks follow their heading, clear the racing corridor and rewind on a seek',()=>{
  const scene=new Scene(),tick=current(scene,{value:0},1,null)
  const whales=scene.getObjectsByProperty('name','Humpback')
  assert.equal(whales.length,3)
  const sample=t=>{
    tick(t,[])
    return whales.map(w=>[...w.position,...w.quaternion])
  }
  const ref=sample(7.43)
  const p=new Vector3()
  for(let t=0;t<47;t+=.48){
    tick(t-.001,[])
    const previous=whales.map(w=>w.position.clone())
    tick(t,[])
    for(const [i,w] of whales.entries()){
      const direction=w.position.clone().sub(previous[i]).normalize()
      assert.ok(direction.dot(new Vector3(-1,0,0).applyQuaternion(w.quaternion))>.999)
      w.updateMatrixWorld()
      const pos=w.geometry.attributes.position
      for(let j=0;j<pos.count;j+=7){
        p.fromBufferAttribute(pos,j).applyMatrix4(w.matrixWorld)
        assert.ok(clearance(p.x,p.z)>16)
      }
    }
  }
  assert.deepEqual(sample(7.43),ref)
})

import {Vector4,PointLight,HemisphereLight,DirectionalLight,Group,PerspectiveCamera} from 'three'
import {hullWakes,sea} from '../src/dive/ocean.js'
import {stationLight,polarLamps} from '../src/dive/polar-light.js'

test('Surface wakes follow visible hulls at both slipways and clear on a replay seek',()=>{
  const trails=Array.from({length:5},()=>new Vector4())
  const models=trails.map((_,i)=>({visible:true,position:new Vector3(i*2,0,-waterIn-i)}))
  const cars=models.map(()=>({speed:46,heading:.16}))
  assert.ok(hullWakes(trails,models,cars))
  const enter=trails.map(v=>v.toArray())
  assert.deepEqual(enter[2],[4,-waterIn-2,1,Math.sin(.16)])
  models[0].visible=false
  models[1].position.y=-5
  models[2].position.y=10
  cars[3].speed=0
  cars[4].speed=18
  assert.ok(hullWakes(trails,models,cars))
  assert.ok(trails.slice(0,4).every(v=>v.z===0))
  assert.ok(trails[4].z>0&&trails[4].z<1)
  models[4].position.z=sample(waterOut).z
  models[4].position.y=-2
  assert.ok(hullWakes(trails,models,cars))
  assert.equal(trails[4].y,sample(waterOut).z)
  assert.equal(hullWakes(trails,[],[]),false)
  assert.ok(trails.every(v=>v.lengthSq()===0))
  models.forEach((model,i)=>{
    model.visible=true
    model.position.set(i*2,0,-waterIn-i)
    cars[i].speed=46
  })
  hullWakes(trails,models,cars)
  assert.deepEqual(trails.map(v=>v.toArray()),enter)
})

test('Station warmth rolls off along the straight and fully hands over to dive lighting',()=>{
  const warm=stationLight(0,-99)
  assert.ok(warm>.45&&warm>stationLight(0,-57))
  assert.ok(stationLight(0,-57)>stationLight(0,0))
  assert.ok(stationLight(-9,-99)>stationLight(9,-99))
  const hemi=new HemisphereLight(),sun=new DirectionalLight()
  const lamps=[new PointLight(),new PointLight()]
  const car={position:new Vector3(0,10,-99)}
  polarLamps(hemi,sun,lamps,car,7,0)
  assert.ok(lamps[0].color.r>lamps[1].color.r)
  assert.ok(lamps[0].color.b<lamps[1].color.b)
  const before=[hemi.color.clone(),sun.color.clone()]
  polarLamps(hemi,sun,lamps,car,7,1)
  assert.deepEqual([hemi.color,sun.color],before)
  assert.deepEqual(lamps.map(l=>l.color.getHex()),[0xffb990,0x67dfff])
  assert.ok(lamps.every(l=>l.intensity===58))
})

test('Prepare splash variants only for the selected targets and restore state even on failure',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera()
  const ocean=new Group(),wake=new Group(),rival=new Group(),road=new Group(),sun=new DirectionalLight()
  const edge=['Borealis swell','Borealis calving shelf','Drifting brash ice'].map(name=>Object.assign(new Group(),{name}))
  const spray=bowSpray(scene,{value:0},0).first
  scene.add(sun,ocean,wake,rival,road,...edge)
  const original={},linear={},rear={}
  for(const [hdr,cockpit,fail] of [[linear,false,false],[linear,true,false],[null,false,false],[null,true,false],[null,true,true]]){
    const scissor=new Vector4(8,16,320,180)
    let current=original,enabled=false
    const passes=[]
    const renderer={
      getRenderTarget:()=>current,setRenderTarget:rt=>current=rt,
      getScissor:v=>v.copy(scissor),setScissor:(x,y,w,h)=>x.isVector4?scissor.copy(x):scissor.set(x,y,w,h),
      getScissorTest:()=>enabled,setScissorTest:x=>enabled=x,
      render(stage,view){
        passes.push(current)
        assert.equal(stage,scene)
        assert.ok(enabled&&scissor.z===0&&scissor.w===0)
        assert.ok(spray.visible)
        for(const o of [sun,ocean,wake,spray])assert.ok(o.visible&&view.layers.test(o.layers))
        for(const o of [rival,...edge])assert.equal(view.layers.test(o.layers),current===rear)
        assert.ok(!view.layers.test(road.layers))
        if(fail&&current===rear)throw Error('mirror failed')
      }
    }
    const film={prepare(reserve){assert.equal(reserve,cockpit);assert.equal(current,null);passes.push('film')}}
    const optics=hdr&&{hdr,prepareBeads(){assert.equal(current,null);passes.push('beads')}}
    const run=()=>prepareCrossing(renderer,scene,camera,{
      ocean,spray,wakes:[wake],optics,mirror:rear,rival,film,cockpit
    })
    if(fail)assert.throws(run,/mirror failed/)
    else run()
    assert.deepEqual(passes,[hdr,...(!hdr?[rear]:[]),...(!fail?['film']:[]),...(hdr?['beads']:[])])
    assert.equal(current,original)
    assert.deepEqual(scissor.toArray(),[8,16,320,180])
    assert.equal(enabled,false)
    assert.equal(spray.visible,false)
    scene.traverse(o=>assert.equal(o.layers.mask,1))
    assert.equal(camera.layers.mask,1)
  }
})

test('A prepared cockpit reuses the film texture and replaces it exactly once on resize',()=>{
  let w=800,prepared,copied,disposals=0
  const renderer={
    getDrawingBufferSize:size=>size.set(w,450),
    initTexture:texture=>{prepared??=texture;texture.addEventListener('dispose',()=>disposals++)},
    copyFramebufferToTexture:texture=>copied=texture,
    render(){}
  }
  const film=canopyFilm(renderer,null)
  film.prepare(false)
  assert.equal(prepared,undefined)
  film.draw(1,{s:0,canopy:1},2)
  assert.equal(copied,undefined)
  assert.equal(prepared.image.width,w)
  film.draw(2,{s:waterIn,canopy:1},0)
  assert.equal(copied,prepared)
  assert.equal(disposals,0)
  w=960
  film.draw(3,{s:waterOut,canopy:1},0)
  assert.notEqual(copied,prepared)
  assert.equal(copied.image.width,960)
  assert.equal(disposals,1)
  film.dispose()
  assert.equal(disposals,2)
})

test('Only reflective presets reserve a slipway target, released with the sea',()=>{
  for(const [detail,reflection] of [[0,0],[4,0],[4,1]]){
    const stage=new Scene()
    const ocean=sea(stage,null,{value:0},false,detail,reflection,null,null)
    const init=[]
    let releases=0
    ocean.prepare({initRenderTarget(target){
      init.push([target.width,target.height])
      target.addEventListener('dispose',()=>releases++)
    }})
    assert.deepEqual(init,reflection?[[1408,792]]:[])
    ocean.dispose()
    assert.equal(releases,reflection)
  }
})

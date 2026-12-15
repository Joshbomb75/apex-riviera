import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Raycaster,Scene,Vector3} from 'three'
import {bank,dock,launch,length,ring,sample,touchdown,width} from '../src/orbit/course.js'
import {OrbitRace} from '../src/orbit/race.js'
import {createOrbitCar} from '../src/orbit/render.js'
import {createStation} from '../src/orbit/station.js'

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`)

test('Earthrise unwinds before the last grid slot without changing the docking entry or peak bank',()=>{
  const peak=Math.PI/18
  for(const lap of [-1,0,1,2]){
    const tilt=s=>bank(lap*length+s)
    for(let s=-10;s<=launch;s++)near(tilt(s),0)
    for(let s=dock;s<=ring-30;s++)near(tilt(s),0)
    near(tilt(ring),peak/2)
    for(let s=ring+30;s<length-72;s++)near(tilt(s),peak)
    // Measure the exit in the direction of travel. Guard against replacing
    // the transition with a sudden drop to a level deck at the line.
    for(let s=length-72;s<length;s++){
      const drop=tilt(s)-tilt(s+1)
      assert.ok(drop>=0&&drop<.0044)
    }
  }
})

// Build the same meshes as the race. Only the texture painter needs a stub.
function stubCanvas(t){
  const pixels=(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  const gradient=()=>({addColorStop(){}})
  const before={document:globalThis.document,Path2D:globalThis.Path2D}
  t.after(()=>{
    for(const [key,value] of Object.entries(before)){
      if(value===undefined)delete globalThis[key]
      else globalThis[key]=value
    }
  })
  globalThis.Path2D=class{}
  globalThis.document={createElement(){
    const canvas={}
    const context=new Proxy({canvas,createImageData:pixels,getImageData:(x,y,w,h)=>pixels(w,h),
      createLinearGradient:gradient,createRadialGradient:gradient},{get:(obj,k)=>obj[k]??(()=>{})})
    canvas.getContext=()=>context
    return canvas
  }}
}

test('all five Earthrise cars sit level with four planted tyres on the rendered magnetic deck',t=>{
  stubCanvas(t)
  const race=new OrbitRace(),scene=new Scene(),settings={quality:0,chassis:0,livery:0}
  createStation(scene,settings)
  const deck=scene.getObjectByName('Magnetic deck')
  const ray=new Raycaster(undefined,new Vector3(0,-1,0),0,2)
  const levelAt=point=>{
    ray.ray.origin.copy(point)
    const hit=ray.intersectObject(deck,false)[0]
    assert.ok(hit,'Missing deck under '+point.toArray())
    near(hit.point.y,0)
    near(hit.face.normal.y,1)
    near(hit.normal.y,1)
    return hit.point.y
  }
  // Check both shoulders and the centre of the actual triangulated road.
  const slots=race.cars.map(car=>car.s)
  for(const s of [Math.min(...slots)-4,...slots,Math.max(...slots)+4,dock+4,touchdown]){
    const {x,z,yaw}=sample(s)
    for(const side of [-1,0,1]){
      const offset=side*(width/2-.5)
      levelAt(new Vector3(x+offset*Math.cos(yaw),1,z-offset*Math.sin(yaw)))
    }
  }
  assert.equal(race.cars.length,5)
  for(const car of race.cars){
    const {model,update}=createOrbitCar(scene,car.id,settings)
    update(car,0,-race.countdown,false)
    model.updateMatrixWorld(true)
    near(model.rotation.z,0)
    near(model.rotation.x,0)
    for(const corner of ['FL','FR','RL','RR']){
      const hub=model.getObjectByName(corner+' upright')
      const height=levelAt(hub.getWorldPosition(new Vector3()))
      const gap=new Box3().setFromObject(hub,true).min.y-height
      // The player's tyre shader compresses the loaded tread by ~2.1 mm.
      // CPU geometry includes that rubber. Rivals use rigid tyres.
      const compression=car.id===0 ? .0025 : .0002
      assert.ok(gap>=-compression&&gap<.0002,`Car ${car.id} ${corner} gap ${gap} m`)
    }
  }
})

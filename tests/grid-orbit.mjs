import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Group,PerspectiveCamera,Raycaster,Scene,Vector3} from 'three'
import {bank,dock,launch,length,ring,sample,touchdown,width,stationBends} from '../src/orbit/course.js'
import * as course from '../src/orbit/course.js'
import {coursePlot} from '../src/raceMap.js'
import {courseCard} from '../src/courseCards.js'
import {stationCue} from '../src/orbit/hud.js'
import {brakeDistance} from '../src/orbit/guidance.js'
import {createCar} from '../src/car.js'
import {createOrbitalKit} from '../src/orbit/kit.js'
import {createDiveKit} from '../src/dive/kit.js'
import * as underwater from '../src/dive/course.js'
import {DiveRace} from '../src/dive/race.js'
import {eventCamera} from '../src/flight/camera.js'
import {FlightReplay} from '../src/flight/replay.js'
import {eventMirrors,roadMirrorClock} from '../src/graphics.js'
import {OrbitRace} from '../src/orbit/race.js'
import {createOrbitCar} from '../src/orbit/render.js'
import {createStation} from '../src/orbit/station.js'

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`)

test('Earthrise unwinds before the last grid slot without changing the docking entry or peak bank',()=>{
  const peak=Math.PI/18
  for(const lap of [-1,0,1,2]){
    const tilt=s=>bank(lap*length+s)
    // The last bank finishes 93 m before the line.
    for(let s=-93;s<=launch;s++)near(tilt(s),0)
    for(let s=dock;s<=ring-48;s++)near(tilt(s),0)
    // Keep both directions at the original peak. Check the entire ramp
    // into and out of each bank, including the transitions between them.
    for(const {start,end,radius} of stationBends){
      const sign=Math.sign(radius)
      near(tilt(start),sign*peak/2)
      near(tilt(end),sign*peak/2)
      for(let s=start+48;s<=end-48;s++)near(tilt(s),sign*peak)
      near(tilt((start+end)/2),sign*peak)
      for(let s=start-36;s<start+36;s++)assert.ok(sign*(tilt(s+1)-tilt(s))>=-1e-9)
      for(let s=end-36;s<end+36;s++)assert.ok(sign*(tilt(s)-tilt(s+1))>=-1e-9)
    }
    for(let s=dock;s<length;s++){
      assert.ok(Math.abs(tilt(s))<=peak+1e-9)
      assert.ok(Math.abs(tilt(s+1)-tilt(s))<.0044)
    }
  }
})

test('Arc maps use the three offset ring centres, signed turns, level line and new distance',()=>{
  const chart=coursePlot(course),card=courseCard('orbit')
  near(card.length,length)
  assert.ok(card.text.includes((length/1000).toFixed(2)+' km'))
  assert.ok(card.text.includes(((dock-launch)/1000).toFixed(2)+' km Zero-G'))
  assert.equal(chart.gates.length,3)
  const [a,b]=[chart.point(0),chart.point(100)]
  const scale=(b.x-a.x)/100
  assert.ok(scale>0)
  for(const [i,{s,x}] of course.gates.entries()){
    const f=sample(s),mark=chart.gates[i]
    near(mark.x,a.x+scale*(launch-f.z+x*Math.sin(f.yaw)))
    near(mark.y,a.y+scale*(f.x+x*Math.cos(f.yaw)))
    assert.ok(card.outline.includes('cx="'+mark.x.toFixed(1)+'" cy="'+mark.y.toFixed(1)+'"'))
  }
  for(const {s,x,y,z} of chart.path){
    near(x,-sample(s).z);near(y,sample(s).x)
    near(z,course.reference(s).y)
    if(s>=touchdown)near(z,0)
  }
  assert.deepEqual(chart.grid,chart.point(length))
})

test('Station braking follows road assist independently of pilot and indicates all three turns',()=>{
  for(const assist of [false,true])for(const road of [false,true]){
    const race=new OrbitRace({assist,laps:3})
    race.road.cars[0].stability=road
    race.player.speed=105
    const cue=s=>stationCue(race,s)
    for(const [i,bend] of stationBends.entries()){
      const side=['left','right','right'][i]
      const point=brakeDistance(105,i)
      assert.ok(point>0)
      const approach=cue(bend.start-36)
      assert.equal(approach.label,'Turn '+(i+1)+' '+side+'   /   36 m')
      assert.equal(approach.guide,road?'Approach':'Brake point')
      assert.deepEqual(approach.target,road?null:{turn:i+1,speed:i<2?89:68})
      if(i!==1){
        const early=cue(bend.start-point-60.5)
        assert.equal(early.guide,road?'Approach':'Brake point · 61 m')
      }
      const mid=cue((bend.start+bend.end)/2)
      assert.equal(mid.label,'Turn '+(i+1)+' '+side)
      assert.ok(!road||!mid.guide.includes('Brake'))
    }
    race.player.speed=40
    assert.equal(cue(ring-8).guide,'Approach')
    assert.equal(cue(length-46).label,'Next lap   /   46 m')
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

test('Earthrise tyres follow opposite slopes on both sides of each rolling bank, even in a spin',t=>{
  stubCanvas(t)
  const scene=new Scene(),settings={quality:0,chassis:0,livery:0}
  createStation(scene,settings)
  const deck=scene.getObjectByName('Magnetic deck')
  const {model,update}=createOrbitCar(scene,0,settings)
  const {player}=new OrbitRace({solo:true})
  const down=new Vector3(0,-1,0)
  const ray=new Raycaster(undefined,down,0,2)
  const tyres=['FL','FR','RL','RR'].map(k=>model.getObjectByName(k+' upright'))
  function gap(hub){
    const centre=hub.getWorldPosition(new Vector3())
    ray.ray.origin.copy(centre)
    const [hit]=ray.intersectObject(deck,false)
    assert.ok(hit,'missing road under '+centre.toArray())
    // Measure along the local road normal. The grid gives the loaded
    // radius of each wheel without relying on the suspension model.
    return centre.sub(hit.point).dot(hit.face.normal)
  }
  function ride(s,x,heading){
    Object.assign(player,{s,x,heading})
    update(player,0,0,false)
    model.updateMatrixWorld(true)
    return tyres.map(gap)
  }
  const level=ride(0,0,0)
  for(const {start,end} of stationBends)for(const s of [start,(start+end)/2,end]){
    for(const x of [-9,0,9])for(const heading of [0,Math.PI/2,Math.PI]){
      const loaded=ride(s,x,heading)
      loaded.forEach((r,i)=>assert.ok(Math.abs(r-level[i])<.012,
        'Contact error '+(r-level[i])+' m at '+[s,x,heading,i]))
    }
  }
})

// Sample real glass in the installed pod. A centre point alone missed a
// clipped corner, and the guides and gasket stay on the car with the kit open.
test('both pressure cars keep the mirrors clear through the canopy cycle',t=>{
  stubCanvas(t)
  const ray=new Raycaster(),camera=new PerspectiveCamera(55,4/3,.065,4300)
  const poses=[[-3,-4,false],[0,0,false],[3,-4,true],[3,6,true]]
  for(const kind of ['orbit','dive'])for(const chassis of [0,1,2]){
    const car=createCar(0xff851a,true,0,chassis,0,kind)
    const orbital=kind==='orbit'
    const cycle=(orbital?createOrbitalKit:createDiveKit)(car,0xff851a)
    const p=new (orbital?OrbitRace:DiveRace)().player
    const mirrors=[]
    car.traverse(o=>{if(o.isMesh&&car.userData.mirrors.includes(o.material))mirrors.push(o)})
    assert.equal(mirrors.length,2)
    for(const stage of [0,.5,1]){
      cycle({...p,canopy:stage,jets:stage,covers:stage,fins:stage},0)
      car.updateMatrixWorld(true)
      const rails=[]
      car.traverseVisible(o=>{
        if(!o.isMesh||o.material.transparent)return
        for(let v=o.parent;v;v=v.parent)if(v.name==='Canopy guides'){rails.push(o);break}
      })
      assert.ok(rails.length>0)
      for(const [seat,reach,helmet] of poses){
        eventCamera(kind,orbital?course:underwater,camera,car,p,0,0,
          {seat,reach,helmet,fov:55,motion:0},{turn(){}})
        for(const pane of mirrors){
          const {position,uv}=pane.geometry.attributes
          let samples=0
          for(let i=0;i<position.count;i++){
            if(Math.abs(uv.getX(i)-.5)>.401||Math.abs(uv.getY(i)-.5)>.416)continue
            const point=new Vector3().fromBufferAttribute(position,i).applyMatrix4(pane.matrixWorld)
            const screen=point.clone().project(camera)
            assert.ok(Math.abs(screen.x)<1&&Math.abs(screen.y)<1&&Math.abs(screen.z)<1,
              [kind,chassis,stage,seat,reach,helmet,'clipped mirror'].join(' '))
            if(samples++%8)continue
            const delta=point.sub(camera.position)
            ray.near=camera.near
            ray.far=delta.length()-.0001
            ray.set(camera.position,delta.normalize())
            assert.equal(ray.intersectObjects(rails,false).length,0,
              [kind,chassis,stage,seat,reach,helmet,'obstructed mirror'].join(' '))
          }
          assert.ok(samples>=85)
        }
      }
    }
  }
})

test('road glass is due on the first cockpit frame, on a cut and after leaving the menu',()=>{
  const clock=roadMirrorClock()
  const drive=(t,dt=0,replay=false)=>clock.due(true,false,dt,t,10,replay?{kind:'replay'}:null)
  assert.ok(drive(1))
  assert.ok(!drive(1))
  assert.ok(!drive(1.01,.01))
  assert.ok(!clock.due(false,false,0,1.01,10))
  assert.ok(drive(1.01))
  assert.ok(clock.due(false,true,0,1.01,10))
  assert.ok(!clock.due(false,true,.1,1.11,10))
  assert.ok(drive(1.11))
  assert.ok(drive(1.12,0,true))
  assert.ok(!drive(1.15,.015,true))
  assert.ok(drive(1.25,.015,true))
  assert.ok(drive(1.2,.015,true))
  const end={kind:'replay',paused:true}
  assert.ok(clock.due(true,false,.01,1.21,10,end))
  assert.ok(!clock.due(true,false,0,1.21,10,end))
  assert.ok(clock.due(true,false,0,1.22,10,end))
  assert.ok(drive(1.22,.01,true))
  assert.ok(clock.due(true,false,0,1.22,10,end))
  clock.reset()
  assert.ok(drive(1.2))
  for(const hz of [10,20,40,50,60]){
    clock.reset()
    let draws=0
    for(let i=0;i<120;i++){
      if(clock.due(true,false,i===0?0:1/60,i/60,hz,false))draws++
    }
    assert.equal(draws,hz*2)
  }
})

test('event mirrors refresh on first draw, return, seek, reset and resize within the rate budget',()=>{
  const car=new Group(),scene=new Scene(),camera=new PerspectiveCamera()
  const rear={camera,rt:{},vibrate(){}}
  const race={cars:[{resets:0}]}
  let target=null,frames=0
  const renderer={
    getRenderTarget:()=>target,
    setRenderTarget(t){target=t},
    render(s,c){
      assert.equal(s,scene)
      assert.equal(c,camera)
      assert.equal(target,rear.rt)
      assert.equal(car.visible,false)
      frames++
    }
  }
  const mirrors=eventMirrors(renderer,scene,car,rear,{mirror:10})
  const draw=(cockpit,dt,time,expected)=>{
    mirrors.draw(cockpit,dt,time,race,1)
    assert.equal(frames,expected)
    assert.equal(target,null)
    assert.ok(car.visible)
  }
  draw(true,0,0,1)
  draw(true,0,0,1)
  draw(true,.02,.02,1)
  draw(true,.02,.04,1)
  draw(false,0,.04,1)
  draw(true,0,.04,2)
  race.cars[0].resets++
  draw(true,0,.04,3)
  Object.assign(race,{replay:true,cutTime:.04})
  draw(true,0,3,4)
  draw(true,0,3.01,5)
  draw(true,.01,1,6)
  draw(true,.01,1.01,6)
  mirrors.reset()
  draw(true,0,1.01,7)
  // Playing at 2x can move the time by a few ulps beyond twice the frame step.
  // These ordinary frames must not be mistaken for jumps on the replay bar.
  for(const fps of [25,30,40,60,120]){
    mirrors.reset()
    const start=frames
    let t=12
    for(let i=0;i<10*fps;i++){
      t+=2/fps
      mirrors.draw(true,1/fps,t,race,1)
    }
    assert.equal(frames-start,100,`Low mirrors at ${fps} fps, double speed`)
  }
  for(const Simulation of [OrbitRace,DiveRace]){
    const run=new Simulation({solo:true}),clip=new FlightReplay(),frame={}
    for(let i=0;i<=120;i++){
      run.time=i/120
      clip.record(run)
    }
    mirrors.reset()
    const clock=clip.playhead(),start=frames
    for(const [advance,expected] of [[1-1/30,1],[3,2],[0,2],[-3,3]]){
      clock.advance(advance)
      clock.read(frame,{})
      mirrors.draw(true,1/60,frame.time,frame,1)
      assert.equal(frames-start,expected,'paused seek to the very last frame')
    }
  }
  renderer.render=()=>{throw Error('failed rear pass')}
  mirrors.reset()
  assert.throws(()=>mirrors.draw(true,0,1.01,race,1),/failed rear pass/)
  assert.ok(car.visible)
  assert.equal(target,null)
})

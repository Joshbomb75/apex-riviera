import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,PerspectiveCamera,Raycaster,Scene,Vector3} from 'three'
import {CanyonRace} from '../src/flight/race.js'
import {airflow,groundEffect} from '../src/flight/flow.js'
import {createWings} from '../src/flight/wings.js'
import {FlightReplay} from '../src/flight/replay.js'
import {cloudCentre} from '../src/flight/clouds.js'
import {contactEffects} from '../src/flight/contact.js'
import {FlightAudio} from '../src/flight/audio.js'
import {flightGates} from '../src/flight/gates.js'

test('wind moves the thermal core and the deck shelters only a low aligned wing',()=>{
  const race=new CanyonRace({solo:true})
  const {route,player:p}=race
  Object.assign(p,{s:route.launch+177,y:18,x:10,air:true})
  const core=airflow(p,race)
  p.x=-28
  assert.ok(core.up>airflow(p,race).up+1.5)
  p.x=10
  assert.deepEqual(airflow(p,race),core)
  p.s=route.launch+357
  assert.ok(Math.abs(airflow(p,race).roll)>.03)
  Object.assign(p,{x:0,s:route.landing-4,y:.2})
  assert.equal(groundEffect(p,route),0)
  p.s+=15
  assert.ok(groundEffect(p,route)>.65)
  p.y=8
  assert.ok(groundEffect(p,route)<.05)
  p.x=11
  assert.equal(groundEffect(p,route),0)
})

test('the spar responds to load even at zero bank while roll input drives opposite control surfaces',()=>{
  const car=new Group(),pose=createWings(car)
  const height=()=>car.getObjectByName('Port position lights').getWorldPosition(new Vector3()).y
  pose(1)
  const rest=height()
  pose(1,0,1,{air:true,alpha:.05,brake:0,flex:2,aileron:1})
  assert.ok(height()>rest+.16)
  assert.ok(car.getObjectByName('Port flaperon 1').quaternion.x<0)
  assert.ok(car.getObjectByName('Starboard flaperon 1').quaternion.x>0)
  pose(1,0,50,{flex:0})
  assert.equal(height(),rest)
})

for(const course of ['canyon','fjord'])test(course+' cloud, flare and replayed skid strike',()=>{
  const r=new CanyonRace({course,solo:true})
  const {route,player:p}=r
  const centre=cloudCentre(route),s=route.launch-centre.z
  assert.ok(s-65>route.gates.at(-1).s)
  assert.ok(s+65<route.landing-42)
  const tape=new FlightReplay()
  const audio=new FlightAudio(),strikes=[]
  audio.playback=1
  audio.mix={knock(){},latch(){},transient(){strikes.push(r.time)}}
  let maxLoad=0,maxFlex=0,minRide=0
  const dt=1/120
  for(let n=0;n<4000;n++){
    r.tick(dt,{throttle:1})
    if(p.air||p.contactTime>0)tape.record(r)
    if(p.gates===route.gates.length)audio.events(r,p,dt)
    maxLoad=Math.max(maxLoad,p.load)
    maxFlex=Math.max(maxFlex,p.flex)
    if(p.contactTime>0){
      minRide=Math.min(minRide,p.ride)
      if(r.time-p.contactTime>.82)break
    }
  }
  assert.deepEqual(strikes,[p.contactTime])
  assert.ok(p.contactTime>0&&p.sink>1.15&&minRide<-.007)
  assert.ok(maxLoad>1.2&&maxFlex>1.2)
  const scene=new Scene(),camera=new PerspectiveCamera()
  const fx=contactEffects(scene,route,{wet:false,quality:2})
  const smoke=scene.getObjectByName('Tyre spin-up smoke')
  const sparks=scene.getObjectByName('Titanium skid sparks')
  const strike=tape.at(p.contactTime+.114)
  assert.equal(strike.player.sink,p.sink)
  assert.equal(strike.player.contactTime,p.contactTime)
  fx(strike,camera)
  assert.ok(smoke.visible&&sparks.visible)
  const buffer=smoke.instanceMatrix.array.slice()
  fx(tape.at(p.contactTime-dt),camera)
  assert.ok(!smoke.visible&&!sparks.visible)
  fx(r,camera)
  assert.ok(!smoke.visible&&!sparks.visible)
  fx(strike,camera)
  assert.deepEqual(buffer,smoke.instanceMatrix.array)
})

test('Canyon runway shadows follow the airborne car and clear at contact or recovery',()=>{
  const r=new CanyonRace({solo:true}),p=r.player,scene=new Scene()
  const fx=contactEffects(scene,r.route,{quality:0,wet:true})
  const shadow=scene.getObjectByName('Runway occlusion')
  Object.assign(p,{air:true,x:3,y:2,s:r.route.touchdown,heading:.1,bank:.2})
  fx(r)
  assert.equal(shadow.count,1)
  assert.equal(shadow.instanceMatrix.array[12],3)
  assert.equal(shadow.instanceMatrix.array[14],r.route.launch-p.s)
  for(const change of [{air:false},{ghost:1},{s:r.route.landing-30},{y:10}]){
    Object.assign(p,{air:true,ghost:0,s:r.route.touchdown,y:2},change)
    fx(r)
    assert.equal(shadow.count,0)
  }
})

test('Frostfjord spindrift responds to reversal without advancing on pause',()=>{
  const r=new CanyonRace({course:'fjord',solo:true}),scene=new Scene()
  const fx=contactEffects(scene,r.route,{quality:2,wet:true})
  const {driftX}=scene.getObjectByName('Spindrift').material.uniforms
  function sample(time,wind){
    r.countdown=0
    r.time=time
    r.player.wind=wind
    fx(r)
    return driftX.value
  }
  assert.equal(sample(120,4),0)
  assert.equal(sample(120.25,4),1)
  assert.equal(sample(120.25,-6),1)
  assert.equal(sample(120.5,-6),-.5)
  assert.equal(sample(120.75,0),-.5)
  assert.equal(sample(118,4),0)
})

test('Frostfjord holds all three rims steady while Canyon keeps its pulse',t=>{
  const previous=globalThis.document
  t.after(()=>{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  })
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})}
  for(const course of ['canyon','fjord'])for(const wet of [false,true]){
    const {route}=new CanyonRace({course}),scene=new Scene()
    const update=flightGates(scene,wet,route)
    if(course==='fjord'){
      // From either side of a marker, even a nearly side-on glance must
      // hit its illuminated stroke before the contrasting outline.
      const lights=scene.getObjectByName('Glide path')
      const surrounds=scene.getObjectByName('Glide light surrounds')
      scene.updateMatrixWorld()
      const pose=new Matrix4()
      lights.getMatrixAt(0,pose)
      const centre=new Vector3().setFromMatrixPosition(pose)
      function visible(eye,target){
        const ray=new Raycaster(eye,target.clone().sub(eye).normalize())
        const face=ray.intersectObject(lights)[0]
        const edge=ray.intersectObject(surrounds)[0]
        assert.ok(face&&(!edge||face.distance<edge.distance))
        return edge
      }
      for(const z of [-2,-.3,.3,2]){
        const edge=visible(new Vector3(1,0,z).applyMatrix4(pose),centre)
        if(Math.abs(z)===2)assert.ok(edge)
      }
      // A side wall on the neighbouring arm used to cut across the joint.
      const joint=new Vector3(-.16,.12,0).applyMatrix4(pose)
      const angle=3*Math.PI/16
      visible(new Vector3(Math.cos(angle),0,Math.sin(angle)).multiplyScalar(11).add(joint),joint)
    }
    const rings=scene.children.filter(c=>c.isGroup)
    assert.equal(rings.length,course==='fjord'?3:2)
    update(0)
    const levels=rings.map(r=>r.children[1].material.color.g)
    update(.3)
    rings.forEach((r,i)=>assert.equal(r.children[1].material.color.g===levels[i],course==='fjord'))
  }
})

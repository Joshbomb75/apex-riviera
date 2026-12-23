import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,PerspectiveCamera,Raycaster,Scene,Vector3} from 'three'
import {CanyonRace} from '../src/flight/race.js'
import {airflow,groundEffect} from '../src/flight/flow.js'
import {createWings} from '../src/flight/wings.js'
import {FlightReplay} from '../src/flight/replay.js'
import {cloudCentre} from '../src/flight/clouds.js'
import {createRain} from '../src/rain.js'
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

test('each corner spins up on its own landing clock, including a seek across contact',()=>{
  for(const course of ['canyon','fjord'])for(const quality of [0,3])for(const wet of [false,true]){
    const r=new CanyonRace({course,wet,solo:true}),p=r.player,q=r.route
    const scene=new Scene(),camera=new PerspectiveCamera()
    const fx=contactEffects(scene,q,{quality,wet})
    const mist=scene.getObjectByName(wet?'Touchdown spray':'Tyre spin-up smoke')
    const count=quality?16:8
    r.countdown=0
    r.time=3
    for(const bank of [-.23,.23])for(const pitch of [-.16,.085]){
      Object.assign(p,{air:true,gates:q.gates.length,deploy:1,x:0,s:q.touchdown,speed:71,
        bank,pitch,heading:bank>0?.14:-.14,vertical:-7})
      r.land(p)
      assert.ok(!p.air&&!p.resets)
      const snapshot=age=>{
        // Deliberately separate the replay sample clock from presentation.
        r.sampleTime=p.contactTime+age
        fx(r,camera)
        if(!mist.visible)return []
        const a=mist.geometry.attributes.opacity
        const m=new Matrix4(),rows=[]
        for(let i=0;i<mist.count;i++){
          mist.getMatrixAt(i,m)
          assert.ok(a.getX(i)>0)
          rows.push([m.elements[12],m.elements[13],m.elements[14],a.getX(i)])
        }
        return rows
      }
      const early=snapshot(.078)
      assert.ok(early.length>0&&early.length<=count)
      for(const [x,,z] of early){
        const local=x*Math.cos(p.heading)+(z-q.launch+p.s)*Math.sin(p.heading)
        assert.ok(local*Math.sign(bank)<-.55,'only the low side can spray')
      }
      assert.equal(snapshot(.27).length,4*count)
      assert.ok(snapshot(.68).length>0,'late corner keeps its tail')
      assert.equal(snapshot(.81).length,0)
      assert.equal(snapshot(-.001).length,0)
      for(let t=0;t<.27;t+=1/30)snapshot(t)
      assert.deepEqual(snapshot(.078),early)
      p.air=true
      assert.equal(snapshot(.078).length,0)
      p.air=false
      p.sink=0
      assert.equal(snapshot(.078).length,0)
    }
    // No hard-coded low corner, rear axle or whole-car waiting period.
    Object.assign(p,{sink:2,landingPitch:0,landingBank:0})
    r.sampleTime=p.contactTime+.10
    fx(r,camera)
    assert.ok(mist.visible&&mist.count===4*count)
  }
})

test('rain jets and flecks wait for each tyre and ordinary roads keep their own water map',()=>{
  const r=new CanyonRace({solo:true,wet:true}),p=r.player,q=r.route
  const scene=new Scene(),camera=new PerspectiveCamera()
  const fx=contactEffects(scene,q,{quality:3,wet:true})
  const rain=createRain(scene)
  const layers=scene.getObjectByName('Rain').children
  const jets=layers.find(m=>m.geometry.attributes.centre)
  const flecks=layers.find(m=>m.geometry.attributes.spray)
  const frame={models:[new Group()],race:r,camera,quality:3,dt:1/60,t:2}
  r.countdown=0
  r.time=2
  Object.assign(p,{speed:71,air:true,deploy:1,gates:q.gates.length,s:q.touchdown,
    bank:.23,pitch:-.16,vertical:-7})
  r.land(p)
  function sample(age){
    r.sampleTime=p.contactTime+age
    rain.update({...frame,tyreLoads:fx(r,camera)})
    assert.ok(flecks.visible)
    return Array.from(flecks.geometry.attributes.spray.array.slice(0,4))
  }
  assert.deepEqual(sample(0),[0,0,0,0])
  assert.equal(jets.visible,false)
  assert.deepEqual(sample(.07),[1,0,0,0])
  const first=jets.geometry.instanceCount
  assert.ok(first>0)
  assert.deepEqual(sample(.24),[1,1,1,1])
  assert.ok(jets.geometry.instanceCount>first)
  assert.deepEqual(sample(.07),[1,0,0,0])
  rain.update({...frame,race:{cars:[{speed:71,s:10,x:0}],surface:{
    rain:1,waterAt:(s,x)=>(s>10?.5:0)+(x<0?.125:.25)
  }}})
  assert.deepEqual(Array.from(flecks.geometry.attributes.spray.array.slice(0,4)),[.625,.75,.125,.25])
})

test('a full grid can settle independently, clear on reset and seek straight back',()=>{
  const r=new CanyonRace({assist:true,wet:true}),q=r.route
  assert.equal(r.cars.length,5)
  r.countdown=0
  r.time=6
  for(const c of r.cars){
    Object.assign(c,{air:true,gates:q.gates.length,deploy:1,x:c.id-2,s:q.touchdown,
      bank:c.id%2?.21:-.21,pitch:c.id<3?.06:-.12,speed:68,vertical:-6})
    r.land(c)
    assert.equal(c.contactTime,6)
  }
  const scene=new Scene(),camera=new PerspectiveCamera()
  const fx=contactEffects(scene,q,{quality:3,wet:true})
  const mist=scene.getObjectByName('Touchdown spray')
  r.sampleTime=6.075
  const state=()=>fx(r,camera).map(row=>row.slice())
  const expected=state()
  assert.equal(expected.length,5)
  assert.ok(expected[0][3]>0&&expected[1][2]>0&&expected[3][0]>0&&expected[4][1]>0)
  r.sampleTime=6.29
  fx(r,camera)
  assert.equal(mist.count,5*4*16)
  r.sampleTime=6.075
  r.player.air=true
  assert.equal(state()[0],undefined)
  r.player.air=false
  assert.deepEqual(state(),expected)
  // A later lap with the same car number can load the opposite side.
  r.player.landingBank*=-1
  const swapped=state()
  assert.ok(swapped[0][2]>0&&swapped[0][3]===0)
  assert.deepEqual(swapped.slice(1),expected.slice(1))
})

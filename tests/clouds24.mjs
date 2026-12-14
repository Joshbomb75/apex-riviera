import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Scene,Vector3} from 'three'
import {CanyonRace} from '../src/flight/race.js'
import {airflow,groundEffect} from '../src/flight/flow.js'
import {createWings} from '../src/flight/wings.js'
import {FlightReplay} from '../src/flight/replay.js'
import {cloudCentre} from '../src/flight/clouds.js'
import {contactEffects} from '../src/flight/contact.js'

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
  let maxLoad=0,maxFlex=0,minRide=0
  const dt=1/120
  for(let n=0;n<4000;n++){
    r.tick(dt,{throttle:1})
    if(p.air||p.contactTime>0)tape.record(r)
    maxLoad=Math.max(maxLoad,p.load)
    maxFlex=Math.max(maxFlex,p.flex)
    if(p.contactTime>0){
      minRide=Math.min(minRide,p.ride)
      if(r.time-p.contactTime>.82)break
    }
  }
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

import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createWheel} from '../src/wheel.js'
import {createDiveWheel} from '../src/dive/kit.js'
import {orbitalPanel} from '../src/orbit/instruments.js'
import {setTransformingControls,transformingControls} from '../src/flight/transform.js'
import {CanyonRace} from '../src/flight/race.js'
import {DiveRace} from '../src/dive/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {standingRace} from '../src/flight/grid.js'
import {FlightReplay} from '../src/flight/replay.js'

const dt=1/120
const cases=[['canyon',CanyonRace,'flight','Side stick'],['fjord',CanyonRace,'flight','Side stick'],
  ['dive',DiveRace,'dive','Starboard helm'],['orbit',OrbitRace,'orbit','Vector stick']]
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' differs from '+b)

// The painter counts readout text. The real instrument, control surfaces,
// gloves, springs, geometry and replay clock drive every sampled pose.
function cockpit(mode,tape,media={matches:false}){
  const {document,matchMedia}=globalThis
  const labels=[]
  globalThis.document={createElement(){
    const canvas={}
    const ctx=new Proxy({canvas,createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      fillText:text=>labels.push(text)}, {get:(o,k)=>k in o?o[k]:()=>ctx})
    canvas.getContext=()=>ctx
    return canvas
  }}
  globalThis.matchMedia=()=>media
  function wheel(rig){
    return mode==='dive'?createDiveWheel(0,rig):createWheel(0,mode==='orbit'?orbitalPanel:undefined,undefined,rig)
  }
  try{
    assert.equal(transformingControls(mode,1,()=>tape),undefined)
    setTransformingControls(true)
    const rig=transformingControls(mode,1,()=>tape)
    assert.equal(typeof rig,'function')
    assert.equal(transformingControls(mode,1,null),undefined)
    for(const motion of [0,.5])assert.equal(transformingControls(mode,motion,()=>tape),undefined)
    media.matches=true
    assert.equal(transformingControls(mode,1,()=>tape),undefined)
    media.matches=false
    const trial=wheel(rig),stock=wheel()
    const find=(name,w=trial)=>w.getObjectByName(name)
    const sleeves=trial.children[0].children.filter(o=>o.isMesh)
    const pos=new Vector3(),other=new Vector3()
    const arm=(name,...xyz)=>pos.set(...xyz).applyMatrix4(find(name).matrixWorld)
    function pose(frame,motion=1){
      const {player:p,time,lap}=frame
      const draw=w=>{
        labels.length=0
        w.userData.update(p.steer,p.speed,p.gear,p.rpm,lap,p,time,frame.wet,mode==='flight'&&frame.course==='canyon'?2:3,
          motion,{},frame.replay?{...frame,replayEnd:true}:undefined,frame.sampleTime??time)
        w.updateMatrixWorld(true)
        return labels.slice()
      }
      assert.deepEqual(draw(trial),draw(stock))
      const road=find('Closed wheel').visible
      const attached=road?['Left glove','Right glove','Left paddle','Right paddle']:[]
      for(const name of ['Instrument glass','Brake and traction lamps',...attached]){
        const a=find(name).matrixWorld.elements,b=find(name,stock).matrixWorld.elements
        for(let i=0;i<16;i++)near(a[i],b[i])
      }
      for(const [i,prefix] of ['Left ','Right '].entries()){
        near(arm(prefix+'glove',169,-21,73).distanceTo(other.setFromMatrixPosition(sleeves[i].matrixWorld)),0)
        if(!road){
          const grip=find(prefix+'glove').parent
          other.set(i?140:-140,-50,0).applyMatrix4(grip.matrixWorld)
          near(arm(i?'Rising piston':'Palm rest',0,1,0).distanceTo(other),0)
        }
      }
      const state=[]
      trial.traverse(o=>{
        state.push(+o.visible,...o.matrixWorld.elements)
        if(o.morphTargetInfluences)state.push(...o.morphTargetInfluences)
      })
      assert.ok(state.every(Number.isFinite))
      return state
    }
    return {pose,find,media}
  }finally{
    setTransformingControls(false)
    if(document===undefined)delete globalThis.document
    else globalThis.document=document
    if(matchMedia===undefined)delete globalThis.matchMedia
    else globalThis.matchMedia=matchMedia
  }
}

for(const [course,Race,mode,handle] of cases){
  test(course+' changes cockpit only on release and contact, with both gloves and the live dial intact',()=>{
    const race=standingRace(Race,{course,assist:true,solo:true})
    const tape=new FlightReplay(),events=[]
    tape.record(race)
    const {pose,find,media}=cockpit(mode,tape)
    for(let n=0;n<12000&&race.finishTime===null;n++){
      const before=race.player.air
      race.tick(dt,{throttle:1})
      tape.record(race)
      if(before!==race.player.air){
        events.push(race.time)
        assert.equal(tape.handoffAge(race.time,race.player),0)
      }
      if(events.length===2&&race.time-events[1]>1)break
    }
    assert.equal(race.player.resets,0)
    assert.equal(events.length,2)
    const [launch,contact]=events
    const dial=time=>tape.at(time)
    const closed=()=>find('Closed wheel').visible
    const plate=()=>find('Retracting fascia').position.z
    const eye=time=>pose(Object.freeze(dial(time)))
    eye(launch-.001)
    assert.ok(closed())
    eye(launch)
    assert.ok(closed())
    eye(launch+.10)
    assert.ok(!closed()&&find('Sockets').visible)
    assert.ok(!find(handle+' crown').visible)
    eye(launch+.45)
    assert.ok(!closed()&&plate()<-1&&plate()>-100)
    const deployed=eye(launch+1)
    assert.ok(plate()<-100&&find(handle+' crown').visible&&find('Right shutter').visible)
    if(mode==='dive')assert.ok(find('Diving yoke').visible)
    assert.equal(dial(contact-.00001).player.air,true)
    assert.equal(dial(contact).player.air,false)
    eye(contact)
    assert.ok(plate()<-100)
    eye(contact+.38)
    assert.ok(plate()<-1&&plate()>-100)
    eye(contact+.73)
    assert.ok(!closed()&&find('Sockets').visible)
    eye(contact+.9)
    assert.ok(closed()&&!find('Sockets').visible)
    for(const time of [launch+.33,launch+.64,contact+.27,contact+.62]){
      const saved=eye(time)
      assert.deepEqual(eye(time),saved)
      eye(contact+1)
      eye(launch-.01)
      assert.deepEqual(eye(time),saved)
    }
    for(const motion of [0,.5,1]){
      media.matches=motion===1
      pose(dial(launch+1),motion)
      assert.ok(closed()&&!find('Sockets').visible&&!find(handle+' crown').visible)
      media.matches=false
      assert.deepEqual(eye(launch+1),deployed)
    }
    const sample=dial(launch+1)
    function response(sign){
      const p=Object.freeze({...sample.player,aileron:sign,bank:0,jetX:-sign,jetY:sign,alpha:.1+.1*sign,
        thrust:Number(sign>0),reverse:Number(sign<0)})
      pose({...sample,player:p})
      if(mode==='orbit')near(find('Thrust index').position.y,sign*8)
      return [find(handle).rotation.z,find(handle).rotation.x]
    }
    const [roll,pitch]=response(1),[opposite,push]=response(-1)
    assert.ok(roll>0&&opposite<0&&pitch>push)
  })
}

test('a recovery before the next tick resets the cockpit without replaying a landing',()=>{
  const race=new CanyonRace({solo:true}),tape=new FlightReplay()
  const {pose,find}=cockpit('flight',tape)
  tape.record(race)
  for(let i=0;i<2200&&race.player.s<450;i++){
    race.tick(dt,{throttle:1})
    tape.record(race)
  }
  assert.ok(race.player.air&&race.recover()&&!race.player.air)
  assert.equal(tape.handoffAge(race.time,race.player),Infinity)
  pose(race)
  assert.ok(find('Closed wheel').visible)
  const previous=tape.at(tape.end)
  assert.ok(previous.player.air)
  pose(previous)
  assert.ok(!find('Closed wheel').visible)
  race.tick(dt,{throttle:1})
  tape.record(race)
  pose(tape.at(tape.end))
  assert.ok(find('Closed wheel').visible)
  assert.equal(tape.handoffAge(tape.end,race.player),Infinity)
})

test('a rejected takeoff keeps road controls and a later gate retry is already deployed',()=>{
  const race=new CanyonRace({solo:true}),tape=new FlightReplay(),p=race.player
  const {pose,find}=cockpit('flight',tape)
  tape.record(race)
  for(let i=0;i<3400&&!p.resets;i++){
    race.tick(dt,{throttle:1,manual:true})
    tape.record(race)
    assert.ok(!p.air)
  }
  assert.ok(p.resets===1)
  pose(race)
  assert.ok(find('Closed wheel').visible)
  for(let i=0;i<3000&&!p.gates;i++){
    race.tick(dt,{throttle:1})
    tape.record(race)
  }
  assert.ok(p.gates===1&&p.air&&race.recover())
  assert.ok(p.air&&p.resets===2)
  pose(race)
  assert.ok(find('Right shutter').visible&&find('Side stick crown').visible)
  race.tick(dt,{throttle:1})
  tape.record(race)
  pose(tape.at(tape.end))
  assert.ok(find('Right shutter').visible&&find('Side stick crown').visible)
})

test('stopping, selecting reverse and backing towards the slipway never stows the helm',()=>{
  const race=new DiveRace({solo:true}),p=race.player,tape=new FlightReplay()
  const {pose,find}=cockpit('dive',tape)
  function run(ticks,input){
    for(let i=0;i<ticks;i++){
      race.tick(dt,input)
      tape.record(race)
    }
  }
  run(21*120,{throttle:1})
  run(5*120,{brake:1})
  assert.ok(p.air&&p.reverseHeld)
  run(60,{})
  assert.ok(p.reverseReady)
  const from=p.s
  run(3*120,{brake:1,steer:.6})
  assert.ok(p.air&&p.waterReverse&&p.s<from-7&&!p.resets)
  for(const time of [tape.end,tape.end-2,tape.end-3.3,tape.end-6]){
    const frame=tape.at(time)
    assert.ok(frame.player.air)
    pose(frame)
    assert.ok(find('Diving yoke').visible&&find('Starboard helm crown').visible)
  }
})

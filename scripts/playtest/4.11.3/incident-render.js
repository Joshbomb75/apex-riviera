// Browser half of incident-film.mjs. Only the rolling start is staged.
// Both cameras and the replay mixer read one immutable tape per incident.
import {Vector3} from 'three'
import {Race} from '../../../src/physics.js'
import {CanyonRace} from '../../../src/flight/race.js'
import {DiveRace} from '../../../src/dive/race.js'
import {OrbitRace} from '../../../src/orbit/race.js'
import {createGraphics} from '../../../src/graphics.js'
import {createFlightGraphics} from '../../../src/flight/render.js'
import {createDiveGraphics} from '../../../src/dive/render.js'
import {createOrbitGraphics} from '../../../src/orbit/render.js'
import {RaceAudio} from '../../../src/audio.js'
import {FlightAudio} from '../../../src/flight/audio.js'
import {DiveAudio} from '../../../src/dive/audio.js'
import {OrbitAudio} from '../../../src/orbit/audio.js'
import {Recorder} from '../../../src/film.js'
import {FlightReplay} from '../../../src/flight/replay.js'
import {contactScene} from '../../../tests/contact-scenes.mjs'
import {setupIncident} from '../../../tests/pavement-scenes.mjs'
import {setupSubmerged} from '../../../tests/dive-incident-scenes.mjs'

const {course,fps,duration}=window.options
const flight=[CanyonRace,createFlightGraphics,FlightAudio]
const [Event,graphics,Mix]={
  azur:[null,createGraphics,RaceAudio],canyon:flight,fjord:flight,
  orbit:[OrbitRace,createOrbitGraphics,OrbitAudio],dive:[DiveRace,createDiveGraphics,DiveAudio]
}[course]
const canvas=document.querySelector('canvas')
const g=graphics(canvas,{course,venue:course,quality:0,preset:0,wet:false,scale:1,view:1,
  fov:63,motion:0,deadzone:.08,chassis:0,livery:0,halo:0,apex:1,blur:0})
let tape,anchor,incident,underwater

// Use the 4.9 Port Azur recovery controller from tests/contact.mjs.
function port(race,name){
  race.grandPrix=true
  const input=contactScene(name,race),p=race.cars[0]
  return i=>{
    if(i>=60&&i%12===0)
      input.steer=Math.max(-1,Math.min(1,-.04*p.x-2*p.heading-5*p.beta-.5*p.yawRate))
    return input
  }
}

export function record({stretch,name}){
  incident=name
  underwater=stretch==='under'
  const race=Event?new Event({course,assist:false,approach:underwater?'manual':undefined})
    :new Race(g.track,name==='pileup'?3:1)
  const drive=underwater?setupSubmerged(race,name):Event?setupIncident(race,stretch,name):port(race,name)
  tape=Event?new FlightReplay():new Recorder(race)
  if(Event)tape.record(race)
  const trace=[]
  for(let i=0;i<=120*duration;i++){
    if(i){
      if(Event)race.tick(1/120,drive(i-1))
      else race.step(1/120,drive(i-1))
      tape.record(race)
    }
    trace.push(race.cars.filter(c=>c.finishTime==null).map(c=>{
      const d=Event?race.road.cars[c.id]:c
      return {s:c.s,x:c.x,speed:c.speed,yaw:Event?c.heading:c.yaw,yawRate:d.yawRate,
        impact:c.impact,wall:d.wallTimer,resets:c.resets??0,air:+!!c.air,
        ...underwater&&{y:c.y,vx:c.vx,vz:c.vz,pitch:c.pitch}}
    }))
  }
  // A centred camera alone cannot tell us whether the replay preserved
  // the strike. Check every stored pose, including the other two cars
  // in the pile-up. Road replay holds single-precision samples.
  for(let tick=0;tick<trace.length;tick+=4){
    const state=tape.at(tape.start+tick/120)
    for(const [id,c] of trace[tick].entries()){
      const q=state.cars[id]
      const error=Math.max(Math.abs(c.s-q.s),Math.abs(c.x-q.x),
        Math.abs(c.speed-q.speed),Math.abs(c.yaw-(Event?q.heading:q.yaw)))
      if(!(error<.0001))throw Error('Replay mismatch at tick '+tick+', car '+id)
    }
  }
  return trace
}

// A rear view of the player and a reverse angle on the nearest rival.
// Lock both to the road tangent so the body rotation remains visible.
const models=()=>g.scene.children.filter(m=>m.userData.mirrors)
g.scene.onBeforeRender=(_renderer,_scene,camera)=>{
  if(!anchor||camera!==g.camera)return
  const q=models()[anchor.view]
  const yaw=q.rotation.y+anchor.heading
  const right=Event?new Vector3(Math.cos(yaw),0,-Math.sin(yaw)):g.track.sample(anchor.s).right
  const up=Event?new Vector3(0,1,0):g.track.sample(anchor.s).up
  const forward=new Vector3().crossVectors(up,right)
  const pile=incident==='pileup'
  // In the submerged trial the player is the target, ahead of the rival.
  const ahead=underwater?!anchor.view:!!anchor.view
  const side=ahead?(Event?1:-1)*(pile?8:4.8):0
  const dx=Math.max(-8,Math.min(8,side+anchor.x))-anchor.x
  camera.position.copy(q.position).addScaledVector(right,dx)
    .addScaledVector(up,ahead?(pile?8:5.3):7).addScaledVector(forward,ahead?(pile?1:5.7):-7)
  camera.up.copy(up)
  camera.lookAt(q.position.clone().addScaledVector(up,.55).addScaledVector(forward,ahead?(pile?1:-.7):1.5))
  camera.fov=pile&&ahead?72:49
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

export function frame({view,index}){
  const state=tape.at(tape.start+index/fps)
  anchor={...state.cars[view],view}
  if(Event)g.draw(1/fps,state,5)
  else g.draw(1/fps,state.time,state,1,false,false,{kind:'replay',view:3,time:state.time})
  const car=models()[view]
  const centre=car.position.clone().add(new Vector3(0,.55,0)).project(g.camera)
  return {visible:car.visible,centre:centre.toArray(),error:g.renderer.getContext().getError(),
    triangles:g.renderer.info.render.triangles,jpeg:canvas.toDataURL('image/jpeg',.94).split(',')[1]}
}

// Pause the offline audio clock at 60 Hz independent of movie cadence.
// Use the same replay object identity across ticks as in the race loop.
export async function audio(){
  const ctx=new OfflineAudioContext(2,48000*duration,48000)
  const resume=ctx.resume.bind(ctx)
  ctx.resume=()=>{}
  window.AudioContext=function(){return ctx}
  const mix=new Mix(g.track?.length),replay={}
  mix.start()
  if(!Event)mix.setVolume(.5)
  const play=i=>{
    const state=tape.at(tape.start+i/60)
    if(Event)mix.update(1/60,Object.assign(replay,state),5,.5)
    else mix.update(1/60,state.cars[0],state.cars,null,false,3)
  }
  play(0)
  let error
  for(let i=1;i<60*duration;i++)ctx.suspend(i/60).then(()=>{
    try{play(i)}catch(e){error=e}
    return resume()
  })
  const buffer=await ctx.startRendering()
  if(error)throw error
  const stereo=new Int16Array(buffer.length*2)
  for(let ch=0;ch<2;ch++)buffer.getChannelData(ch).forEach((v,i)=>{
    if(!Number.isFinite(v)||Math.abs(v)>=1)throw Error('Invalid or clipped signal')
    stereo[2*i+ch]=Math.round(32767*v)
  })
  let pcm=''
  const bytes=new Uint8Array(stereo.buffer)
  for(let i=0;i<bytes.length;i+=4096)pcm+=String.fromCharCode(...bytes.subarray(i,i+4096))
  return btoa(pcm)
}

export function dispose(){g.dispose()}

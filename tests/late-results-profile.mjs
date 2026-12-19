// Node source diagnostic. The executable and renderer have separate checks.
import assert from 'node:assert/strict'
import {Session,step,gridWindow,duration} from '../src/session.js'
import {settlePenalties} from '../src/stewards.js'
import {createTrack} from '../src/track.js'
import {resetTyres} from '../src/tyres.js'
import {Gamepads} from '../src/gamepad.js'

const track=createTrack(null,'azur')
const ticks=[],updates=[]
const now=()=>performance.now()
const round=t=>Number(t.toFixed(3))
for(const wet of [false,true])for(const n of [2,7]){
  const s=new Session(track,false,wet,3,n-1,gridWindow)
  Object.assign(s,{countdown:0,start:116,completedLaps:2,lap:3,laps:[55,55]})
  const r=s.race
  r.time=171
  for(const c of r.cars){
    Object.assign(c,{s:s.finish-[.1,25,55,95,135,180,250][c.id],speed:41,x:c.id?0:7.99})
    if(!c.id)Object.assign(c,{gear:4,yaw:0,heading:0})
    resetTyres(c)
  }
  const pads=new Gamepads()
  const pad={mapping:'standard',id:'test',axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false}))}
  const read=()=>pads.read([pad],true,now(),false)
  read()
  const start=now()
  s.tick({throttle:0,brake:0,steer:0,digital:true,assist:true})
  const finish=now()-start
  assert.equal(s.results.size,1)
  assert.ok(s.pendingResults)
  const frozen=structuredClone([r.time,r.cars,r.touches,r.surface])
  let calls=0
  while(s.pendingResults){
    assert.ok(++calls<=Math.ceil(gridWindow/step)+2)
    const t=now()
    s.advanceResults()
    updates.push(now()-t)
    // Fresh Select on each poll following a slice. One edge per press.
    pad.buttons[0].pressed=true
    assert.equal(read().edges[0],true)
    assert.equal(read().edges[0],false)
    pad.buttons[0].pressed=false
    assert.equal(read().edges[0],false)
  }
  assert.deepEqual(structuredClone([r.time,r.cars,r.touches,r.surface]),frozen)
  assert.equal(s.results.size,n)
  assert.equal(s.position,1)
  for(const c of r.cars){
    assert.ok(Number.isFinite(s.rawTime(c)))
    assert.equal(s.results.get(c),s.rawTime(c)+s.finishPenalty(c))
  }
  const times=s.order.map(c=>s.results.get(c))
  console.log('Node GP',n,wet?'wet':'dry','first/last',duration(times[0]),duration(times.at(-1)),
    'finish ms',round(finish),'updates and Select presses',calls)

  // Separately sample individual real road steps on an independent copy.
  const q=Object.assign(Object.create(Object.getPrototypeOf(r)),r,structuredClone({cars:r.cars,touches:r.touches}))
  q.surface=Object.assign(Object.create(Object.getPrototypeOf(r.surface)),structuredClone(r.surface))
  Object.assign(q.cars[0],{pitting:true,speed:0,pitPhase:''})
  for(let i=0;i<60;i++){
    const t=now()
    q.step(step,{})
    if(wet)q.surface.step(q.cars,step)
    ticks.push(now()-t)
  }
}
for(const list of [ticks,updates]){
  list.sort((a,b)=>a-b)
  console.log('Node',list===ticks?'road step':'results update','samples',list.length,
    'p95 / worst ms',round(list[Math.ceil(.95*list.length)-1]),round(list.at(-1)))
}

const merge=ahead=>{
  const s=new Session(track,false,true,3,1,gridWindow)
  const [p,q]=s.race.cars
  s.race.time=171
  p.s=s.finish+ahead
  s.classify(p,171)
  Object.assign(q,{speed:16,s:s.finish-13,x:12,pitting:true,pitPhase:'merge',
    pitServiced:true,pitBase:s.finish-85,pitDecel:9})
  settlePenalties(s,step)
  while(s.pendingResults)s.advanceResults()
  return s.rawTime(q)
}
const near=merge(.2),far=merge(99)
assert.ok(near>171&&near<172)
assert.equal(near,far)
console.log('Node wet merge',duration(near))

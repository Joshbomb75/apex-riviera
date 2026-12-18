// Run from the source tree being measured, including an earlier build.
// The grid trial starts from the lights with stock spacing and traffic.
// The isolated trial puts each pilot through the exact same release state.
import {directFlight} from './orbit-controls.mjs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'

const source=name=>import(pathToFileURL(resolve('src/orbit',name+'.js')))
const {OrbitRace}=await source('race')
const route=await source('course')
const {launch,dock,gates,ring,sample}=route
const {burnCue}=await source('hud')
const {brakeDistance}=await source('guidance')
const dt=1/120,full={throttle:1}
export const speeds=[75,80,85,90,95]
export const delays=[0,3,6,9,12]

function controller(race,delay,hud){
  let air=0,queue=[]
  return ()=>{
    const p=race.player
    if(race.time+.5*dt<delay*dt)return {}
    if(p.capture)return full
    if(!p.air){
      if(p.s<launch)return full
      if(route.stationBends&&!race.assist){
        // Drive on through turn one while waiting for the last pilot.
        // Stopping in the entry lane forces the leader to take evasive action.
        const {speed:v,s,x}=p,d=race.road.cars[0]
        const k=route.curvature(s+.12*v)
        const aim=k/(1-k*x)-(3.9*x+3.2*v*Math.sin(d.heading))/Math.max(16,v)**2
        const brake=s<ring&&ring-s<=brakeDistance(v)
        return {steer:aim/race.road.tyres.steeringLock(v),throttle:+!brake,brake:+brake}
      }
      return race.assist||ring-p.s>brakeDistance(p.speed)?full:{brake:1}
    }
    if(race.assist)return full
    if(hud){
      // Sample the cue every 150 ms, then give the driver 150 ms to react.
      if(air++%18===0){
        const {steer,pitch}=burnCue(p)
        queue.push({throttle:1,steer,pitch})
      }
      if(queue.length>2)queue.shift()
      return queue.length<2?full:queue[0]
    }
    return directFlight(route,p.s,air++*dt)
  }
}

function separation(a,b){
  const f=sample(a.s),g=sample(b.s)
  return Math.hypot(g.x+b.x*Math.cos(g.yaw)-f.x-a.x*Math.cos(f.yaw),
    b.y-a.y,g.z-b.x*Math.sin(g.yaw)-f.z+a.x*Math.sin(f.yaw))
}

export function trial({assist=false,delay=0,id=0,speed,observe}={}){
  const race=new OrbitRace({assist,approach:'manual'})
  const isolated=speed!=null
  const field=isolated?[race.cars[id]]:race.cars
  if(isolated){
    race.countdown=0
    for(const c of race.cars)if(c.id&&c.id!==id)c.finishTime=0
    const c=Object.assign(field[0],{s:launch,x:0,speed})
    race.release(c)
  }
  const controls=controller(race,delay,isolated)
  const reports=field.map(c=>({id:c.id,rings:[],launch:null,braking:null,
    capture:null,touchdown:null,turn:null,impact:0,resets:0}))
  const passes=[]
  let closest=Infinity
  function mark(c){
    return {time:race.time,s:c.s,v:c.speed,x:c.x,y:c.y,vz:c.vz,drift:c.vx,vertical:c.vertical}
  }
  for(let i=0;i<70/dt;i++){
    if(observe)observe(race)
    for(const [index,c] of field.entries()){
      const row=reports[index]
      row.resets=c.resets
      if(c.air&&!row.launch)row.launch=mark(c)
      if(c.air&&!c.capture){
        row.impact=Math.max(row.impact,c.impact)
        if(c.gates===3&&c.brake>.01&&!row.braking)row.braking=mark(c)
      }
      if(c.gates>row.rings.length){
        const g=gates[c.gates-1]
        row.rings.push({...mark(c),
          clearance:g.radius-2.2-Math.hypot(c.x-g.x,c.y+.8-g.y)})
      }
      if(c.capture&&!row.capture){
        row.capture=mark(c)
        row.elapsed=race.time-row.launch.time
      }
      if(!c.air&&row.capture&&!row.touchdown){
        row.touchdown=mark(c)
        row.room=ring-c.s-brakeDistance(c.speed)
      }
      if(c.s>=ring&&!row.turn)row.turn=mark(c)
      if(!c.air)continue
      for(const b of field){
        if(b.id<=c.id||!b.air||Math.abs(c.s-b.s)>12)continue
        const gap=separation(c,b)
        closest=Math.min(closest,gap)
        if(c.capture||b.capture||race.starts[c.id]<launch||race.starts[b.id]<launch)continue
        const previous=race.starts[b.id]-race.starts[c.id]
        if(previous*(b.s-c.s)<0)passes.push({time:race.time,s:c.s,
          ahead:c.s>b.s?c.id:b.id,behind:c.s>b.s?b.id:c.id,gap})
      }
    }
    if(reports.every(row=>row.turn))break
    // Keep the stationary bystander on the grid when testing a single AI.
    race.tick(dt,isolated&&id?{}:controls())
  }
  return {assist,delay,speed,closest:isolated?null:closest,passes,reports}
}

export function clean(run){
  for(const row of run.reports){
    assert.equal(row.resets,0)
    assert.equal(row.impact,0)
    assert.equal(row.rings.length,3)
    for(const ring of row.rings)assert.ok(ring.clearance>0)
    assert.ok(row.launch.s>=launch&&row.capture.s>=dock&&row.touchdown.s>dock)
    assert.ok(row.room>150&&row.turn.v<=91)
    assert.ok(Math.abs(row.touchdown.v-row.capture.vz)<1e-6)
  }
  if(run.closest!==null)assert.ok(run.closest>4.1)
}

// Re-drive the same inputs to obtain the half-second approach to each
// ring and the crossing tick itself, plus the pass against rival three.
function keyframes(run){
  const {assist}=run,shots=[]
  function add(focus,label,time){shots.push({assist,focus,label,time})}
  for(const {id,launch,rings,capture} of run.reports){
    add(id,'launch',launch.time)
    add(id,'bend-in-view',rings[1].time-.5)
    add(id,'bend',rings[1].time)
    add(id,'last-in-view',rings[2].time-.5)
    add(id,'last',rings[2].time)
    add(id,'capture',capture.time)
  }
  if(!assist){
    const {time}=run.passes.find(p=>!p.ahead&&p.behind===3)
    for(const [i,label] of ['behind','alongside','ahead'].entries())add(0,label,time+i-1)
  }
  const repeat=trial({assist,observe:race=>{
    for(const shot of shots)if(Math.abs(shot.time-race.time)<dt/2)
      shot.cars=race.cars.map(c=>({...c}))
  }})
  assert.deepEqual(repeat,run)
  return shots
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const out=process.env.SHOTS||'dist/orbit-pace'
  const matched=speeds.map(speed=>[0,1,2,3,4,0].map((id,i)=>trial({id,speed,assist:i===5})))
  const grid=[false,true].flatMap(assist=>delays.map(delay=>trial({assist,delay})))
  const frames=grid.filter(run=>!run.delay).flatMap(keyframes)
  mkdirSync(out,{recursive:true})
  writeFileSync(resolve(out,'trials.json'),JSON.stringify({matched,grid},null,2))
  writeFileSync(resolve(out,'frames.json'),JSON.stringify(frames))
  const elapsed=row=>row.elapsed?.toFixed(3)
  for(const runs of matched)console.log('Matched',runs[0].speed,runs.map(run=>elapsed(run.reports[0])))
  for(const run of grid)console.log(run.assist?'Assisted':'Direct',run.delay,run.reports.map(elapsed),
    run.passes.map(p=>p.ahead+'>'+p.behind).join(' '),run.closest)
  for(const run of [...matched.flat(),...grid])clean(run)
}

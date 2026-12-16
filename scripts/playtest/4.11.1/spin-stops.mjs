// Run from the repository root with an optional source root as argv[2].
// TRACE=1 includes the 120 Hz time series, in SI units and radians.
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const dt=1/120,rad=Math.PI/180
const input={steer:0,throttle:0,brake:1,assist:false,manual:true}
export const profiles={flat:[0,0],uphill:[.10,0],downhill:[-.10,0],left:[0,.05],right:[0,-.05]}

function snapshot(c){
  const {s,x,yaw,heading,speed,beta,slipFront,slipRear,lockup,gear,impact}=c
  return {s,x,yaw,heading,speed,beta,slipFront,slipRear,lockup,gear,impact,
    vs:speed*Math.cos(heading),vx:speed*Math.sin(heading)}
}

export function stopRun(Race,{angle=0,wet=false,assist=false,profile='flat',wall=false,
  spin=false,roadSpec=true,manual=true}={}){
  const [grade,bank]=profiles[profile]
  const pad={length:2000,width:wall?14:150,curvature:()=>0,
    sample:()=>({forward:{y:grade},right:{y:bank}})}
  const race=new Race(pad,0,wet,{roadSpec}),c=race.cars[0]
  const yaw=angle*rad,heading=wall?30*rad:0
  Object.assign(c,{s:100,x:wall?7.995:0,speed:12,heading,yaw,beta:yaw-heading,brake:1})
  const brake={...input,assist,manual}
  if(spin){
    // Enter the slide with steering and power, following tests/dynamics.mjs.
    // Keep every tyre and wheel state through lift-off and braking.
    Object.assign(c,{speed:33,gear:2,brake:0})
    for(let i=0;i<160;i++)race.step(dt,{...brake,brake:0,steer:i<84?.8:0,throttle:+(i>42)})
    for(let i=0;i<600&&c.speed>=11;i++)race.step(dt,brake)
  }
  const trace=[snapshot(c)]
  for(let i=0;i<480&&c.speed>0;i++){
    race.step(dt,brake)
    trace.push(snapshot(c))
  }
  // Measure relative to the incoming velocity, including a spun car which
  // is already travelling at an angle to the centreline.
  const start=trace[0],end=trace.at(-1)
  const sin=Math.sin(start.heading),cos=Math.cos(start.heading)
  let along=0,peak=0,across=0,turn=0,dv=0,retreat=0
  for(const [i,t] of trace.entries()){
    const ds=t.s-start.s,dx=t.x-start.x
    along=cos*ds+sin*dx
    peak=Math.max(peak,along)
    retreat=Math.max(retreat,peak-along)
    across=Math.max(across,Math.abs(cos*dx-sin*ds))
    // At rest a heading describes the next launch. Do not count that
    // as a turn of the velocity vector.
    if(t.speed>.25)turn=Math.max(turn,Math.acos(Math.min(1,Math.max(-1,(cos*t.vs+sin*t.vx)/t.speed)))/rad)
    if(i)dv=Math.max(dv,Math.hypot(t.vs-trace[i-1].vs,t.vx-trace[i-1].vx))
  }
  const summary={angle,wet,assist,profile,stop_s:(trace.length-1)*dt,along,across,retreat,
    turn_deg:turn,body_deg:(end.yaw-start.yaw)/rad,dv,impact:Math.max(...trace.map(t=>t.impact)),speed:end.speed}
  return {summary,trace,race,brake}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {Race}=await import(pathToFileURL(resolve(process.argv[2]??'.','src/physics.js')))
  const runs=[]
  function check(options){
    const {summary,trace}=stopRun(Race,options)
    runs.push({...summary,...options,...(process.env.TRACE?{trace}:{})})
  }
  for(const profile of Object.keys(profiles))for(const wet of [false,true])
    for(const assist of [false,true])for(const angle of [0,90,150,180])check({angle,profile,wet,assist})
  check({wet:true,spin:true,manual:false})
  check({wall:true,angle:180})
  console.log(JSON.stringify(runs))
}

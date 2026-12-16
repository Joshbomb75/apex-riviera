// From the candidate checkout run node scripts/playtest/4.11.3/pavement.mjs
// [path/to/4.11.2] > comparison.json. No renderer or simulated frame clock.
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {sector,setupIncident} from '../../../tests/pavement-scenes.mjs'
import {setupSubmerged} from '../../../tests/dive-incident-scenes.mjs'
import {scenarios} from '../../../tests/contact-scenes.mjs'
import assert from 'node:assert/strict'

const dt=1/120
export const courses=['canyon','fjord','orbit','dive']
export async function loadSource(root=new URL('../../../',import.meta.url)){
  const load=name=>import(new URL('src/'+name+'.js',root))
  const {CanyonRace}=await load('flight/race')
  const {OrbitRace}=await load('orbit/race')
  const {DiveRace,diveCue}=await load('dive/race')
  const {burnCue}=await load('orbit/hud')
  return {
    create(course,options){
      const Race=course==='orbit'?OrbitRace:course==='dive'?DiveRace:CanyonRace
      return new Race({course,...options})
    },
    diveCue,burnCue
  }
}

// Port Azur and these eight start/return scenes use the same four
// incident names. Measure every car through three seconds of recovery.
export function incident(race,stretch,name){
  const input=setupIncident(race,stretch,name)
  const cars=race.road.cars.slice(0,name==='pileup'?4:2)
  const reports=cars.map(c=>({hits:[],touches:0,slowest:c.speed,load:0,peakYaw:0}))
  for(let i=0;i<360;i++){
    const before=cars.map(c=>({impact:c.impact,wall:c.wallTimer}))
    race.tick(dt,input(i))
    for(const c of cars){
      const row=reports[c.id],prev=before[c.id]
      const state={s:c.s,x:c.x,speed:c.speed,yaw:c.yaw,rate:c.yawRate,beta:c.beta}
      if(c.impact>prev.impact+.01)row.hits.push({tick:i+1,strength:c.impact,...state})
      if(c.wallTimer>prev.wall)row.touches++
      row.load=Math.max(row.load,c.wallLoad||0)
      row.peakYaw=Math.max(row.peakYaw,Math.abs(c.yaw))
      row.slowest=Math.min(row.slowest,c.speed)
      if(i===359)row.end={...state,resets:race.cars[c.id].resets,clear:!c.wallTimer}
    }
  }
  return reports
}

export function turningDive(source,name){
  const race=source.create('dive',{assist:false,approach:'manual'})
  const drive=setupSubmerged(race,name),trace=createHash('sha256')
  const history=[]
  for(let i=0;i<360;i++){
    race.tick(dt,drive(i))
    const field=race.cars.map(c=>[c.s,c.x,c.y,c.heading,c.pitch,c.speed,c.vx,c.vz,c.vertical,c.impact,c.resets])
    trace.update(JSON.stringify(field))
    if([0,15,89,359].includes(i))history.push({tick:i+1,cars:field.slice(0,2)})
  }
  return {history,hash:trace.digest('hex')}
}

// Time a second, closer set of departures to put another car within
// ten metres at touchdown. These are throttle holds at the green.
export const closeDelay=(course,wet)=>wet?0:course==='canyon'?.05:.10

// The Direct driver changes gear manually, follows the line 0.5 s
// ahead in flight and samples the depth or drift cue every 150 ms,
// with another 150 ms to respond. Leave a half-second gap to avoid
// flying through a rival's wingtip wake on manual departures.
export function landing(source,course,wet,manual,solo=false,delay=manual&&!solo?.5:0,observe){
  const race=source.create(course,{solo,assist:!manual,wet,approach:manual?'manual':'assist'})
  const {player:p,road}=race,d=road.cars[0],queue=[]
  const trace=createHash('sha256')
  let launch,contact,post,command={}
  const field=race.cars.map(()=>({}))
  const state=c=>({s:c.s,gear:c.gear,speed:c.speed,x:c.x,gates:c.gates})
  for(let i=0;i<120*64;i++){
    const wait=race.route&&race.time<delay
    const input={throttle:wait?0:1,manual,assist:!manual,abs:!manual,tc:!manual,digital:false}
    if(!p.air&&manual){
      input.shift=i%18?0:p.rpm>.96&&p.gear<8?1:p.rpm<.62&&p.gear>1?-1:0
    }else if(p.air&&manual){
      if(race.route){
        const aim=race.route.reference(p.s+.5*p.speed)
        input.steer=2*(aim.x-p.x)/19
        input.pitch=(2*(aim.y-p.y)+1.6)/14
      }else{
        if(i%18===0)command=course==='orbit'?source.burnCue(p):source.diveCue(p)
        queue.push(command)
        if(queue.length>18)Object.assign(input,queue.shift())
      }
    }
    const air=p.air
    race.tick(dt,input)
    if(!air&&p.air)launch=state(p)
    if(air&&!p.air){
      contact=state(p)
      if(!solo)contact.gap=Math.min(...race.cars.slice(1).map(c=>Math.hypot(c.s-p.s,c.x-p.x,c.y-p.y)))
    }
    for(const c of race.cars){
      const row=field[c.id]
      if(c.air&&!row.start)row.start=race.time
      if(!c.air&&row.start&&!row.end)row.end=race.time
      row.resets=c.resets
      if(c.air&&c.impact>.01)row.impact=c.impact
    }
    if(!post)trace.update(JSON.stringify([p.s,p.x,p.y,p.heading,p.speed,p.gear,p.vertical,p.air,p.gates,
      p.resets,d.stability,d.absEnabled,d.tcEnabled,d.loads,d.skid,d.spinSlip]))
    observe?.(race,i)
    if(p.resets)break
    if(contact&&!air&&!post)post={...state(p),manual:d.manual,assist:d.stability,abs:d.absEnabled,tc:d.tcEnabled,
      wall:d.wallTimer,scrape:d.scrape,wetTyres:p.wetTyres}
    if(post&&(!observe||race.time>field[0].end+.18)&&field.every(row=>row.end))break
  }
  return {launch,contact,post,resets:p.resets,message:race.message,hash:trace.digest('hex'),field}
}

async function measure(source){
  const runs={sectors:{},contacts:{},landings:{},dive:{}}
  for(const course of courses)for(const wet of [false,true]){
    const key=course+'-'+(wet?'second':'first')
    for(const stretch of ['out','back']){
      const id=key+'-'+stretch
      for(const name of scenarios){
        runs.contacts[id+'-'+name]=incident(source.create(course,{assist:false,wet}),stretch,name)
      }
      if(!wet||course==='canyon'||course==='fjord'){
        for(const aids of [false,true]){
          const run=ride=>sector(source.create(course,{solo:true,laps:3,wet,assist:false}),stretch,ride,aids)
          const clean=run(false),ride=run(true)
          runs.sectors[id+(aids?'-tc-abs':'-unaided')]={clean,ride,
            margin:ride.reached&&clean.reached?ride.time-clean.time:null}
        }
      }
    }
    for(const manual of [false,true])for(const solo of [false,true]){
      const id=key+'-'+(manual?'manual':'automatic')+'-'+(solo?'solo':'traffic')
      runs.landings[id]=landing(source,course,wet,manual,solo)
    }
    if(course==='canyon'||course==='fjord'){
      const close=landing(source,course,wet,true,false,closeDelay(course,wet))
      runs.landings[key+'-close']=close
      assert.ok(close.post&&close.contact.gap<10&&close.field.every(c=>c.end&&!c.resets&&!c.impact))
    }
  }
  // Keep the original immediate-throttle miss as a separate control.
  runs.landings['canyon-immediate']=landing(source,'canyon',false,true,false,0)
  for(const name of ['rear','clear'])runs.dive[name]=turningDive(source,name)
  return runs
}

if(import.meta.main){
  const candidate=await measure(await loadSource())
  const result={candidate}
  if(process.argv[2]){
    const baseline=await measure(await loadSource(pathToFileURL(resolve(process.argv[2])+'/')))
    result.baseline=baseline
    result.changed=Object.keys(candidate.landings).filter(key=>candidate.landings[key].hash!==baseline.landings[key].hash)
    assert.ok(result.changed.every(key=>key.startsWith('orbit-')&&key.endsWith('traffic')),result.changed.join(', '))
    assert.deepEqual(candidate.dive,baseline.dive)
  }
  console.log(JSON.stringify(result,null,2))
}

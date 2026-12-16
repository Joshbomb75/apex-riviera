// Run from the APEX Riviera checkout with dependencies installed.
// node scripts/playtest/4.10.2/launch.mjs
// Each output row is course, s (m), speed (m/s), gear, manual, ABS, TC, cold pressure, front wing and brake bias.
// The four specialist courses also report air (false means still on pavement).
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const source = file => import(pathToFileURL(resolve(process.cwd(), 'src', file)).href)
const { flightInput } = await source('flight/event.js')
const { CanyonRace } = await source('flight/race.js')
const { OrbitRace } = await source('orbit/race.js')
const { DiveRace } = await source('dive/race.js')
const { Session } = await source('session.js')
const { createTrack } = await source('track.js')

const step=1/120
const controls={throttle:1,steer:0,brake:0,digital:false,wheel:false,manual:true,shift:0,abs:false,tc:false,assist:false}
for(const setup of [undefined,{chassis:2,pressure:26,frontWing:9,rearWing:9,bias:66,springs:9}]){
  controls.setup=setup
  console.log(setup?'Custom setup':'Default setup')
  for(const course of ['azur','summit','dune']){
    const s=new Session(createTrack(null,course),true,false)
    s.countdown=0
    for(let i=0;i<360;i++)s.tick(controls,{beep(){}})
    console.log(course,s.player.s,s.player.speed,s.player.gear,s.player.manual,s.player.absEnabled,s.player.tcEnabled,s.player.pressure,s.player.frontWing,s.player.bias)
  }
  const input=flightInput(controls,null,null,new Set(),.08)
  for(const [course,R] of [['canyon',CanyonRace],['fjord',CanyonRace],['orbit',OrbitRace],['dive',DiveRace]]){
    const s=new R({course,solo:true,assist:false,approach:'manual'})
    s.countdown=0
    for(let i=0;i<360;i++)s.tick(step,input)
    const p=s.road.cars[0]
    console.log(course,s.player.s,s.player.speed,s.player.gear,p.manual,p.absEnabled,p.tcEnabled,p.pressure,p.frontWing,p.bias,s.player.air)
  }
}

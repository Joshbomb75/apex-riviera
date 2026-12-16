// Run from the candidate tree. Keep every attempt in the output,
// including entries outside the shallow, sustained wall-ride test.
import assert from 'node:assert/strict'
import {loadSource} from './pavement.mjs'
import {sector} from '../../../tests/pavement-scenes.mjs'
import {split,landing,hairpin} from '../../../src/dive/course.js'

const source=await loadSource()
const both=[false,true],exits=[],rows=[]
for(const solo of both)for(const lower of both)for(const assist of both)for(const aids of both){
  const race=source.create('dive',{solo,assist,approach:'manual'}),p=race.player
  race.countdown=0
  const points=[landing,hairpin-95,hairpin-62,hairpin],readings=[]
  while(p.s<hairpin&&race.time<56&&!p.resets){
    const drive={throttle:1,assist:p.air?assist:p.s<landing,tc:aids,abs:aids}
    if(p.air){
      if(!assist&&!p.capture)Object.assign(drive,source.diveCue(p))
      if(lower&&p.s<split&&p.s>split-45)drive.pitch=-1
    }
    race.tick(1/120,drive)
    if(p.s>=points[readings.length]){
      readings.push({s:p.s,speed:p.speed,wetTyres:p.wetTyres,route:p.route})
    }
    assert.ok(!race.road.cars[0].wallTimer)
  }
  assert.ok(readings.length===4&&!p.resets&&p.route===(lower?2:1))
  exits.push({solo,lower,assist,aids,readings})
}

// At each rolling start reuse the same clean run for all wall aims.
// A one-tick brush would run the wall timer for nearly a quarter second.
function sweep(course,speeds,films,aims,offsets,apex=1,pace=1){
  const wet=course==='fjord',stretch=wet?'out':'back'
  for(const wetTyres of films)for(const speed of speeds)for(const aids of both){
    const run=(ride,aimAt,over)=>sector(source.create(course,{solo:true,laps:3,wet,assist:false}),
      stretch,ride,aids,{speed,wetTyres,aimAt,over,apex,pace})
    const clean=run(false),trials=[]
    assert.ok(clean.reached&&clean.clear&&!clean.loadedTicks&&clean.brake>.1)
    for(const aimAt of aims)for(const over of offsets){
      const ride=run(true,aimAt,over)
      const matched=ride.reached&&ride.clear&&!ride.air&&!ride.resets&&ride.first>=0&&ride.firstAngle<8&&
        ride.loadedTicks>=42&&ride.pressureTicks>=60
      const delta=ride.reached?ride.time-clean.time:null
      trials.push({aimAt,over,matched,delta,ride})
      if(matched&&delta<=0)process.exitCode=1
    }
    const matches=trials.filter(t=>t.matched)
    assert.ok(matches.length)
    rows.push({course,speed,wetTyres,aids,apex,pace,clean,trials,count:matches.length,min:Math.min(...matches.map(t=>t.delta))})
  }
}

const standard=[52,62,72],offsets=[.25,.4,.8]
sweep('dive',[58.04,58.55,59.5],[.8754,.8772],[55,61,65,70,76],[.2,.3,.4,.6,.8])
sweep('dive',[54,59,64,69],[.82],standard,offsets)
sweep('dive',[64,69],[.876],standard,offsets)
sweep('fjord',[50,54,58],[undefined],standard,offsets)
// Check whether a quicker apex also beats steeper attacks. Both
// drivers switch to this same line after the pressure phase.
sweep('dive',[54,59,64,69],[.876],[52,62,72,75],offsets,3.8,1.07)
console.log(JSON.stringify({exits,rows},null,2))

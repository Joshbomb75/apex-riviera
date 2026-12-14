import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/physics.js'
import {createTrack} from '../src/track.js'
import {drivers, planOpponent, zonesFor} from '../src/racecraft.js'
import {resetTyres} from '../src/tyres.js'
import {compoundGrip, heat} from '../src/compound.js'

const dt = 1/120
const full = {throttle:1,steer:0,brake:0,assist:false}
const straight = {length:3000,width:16,curvature:()=>0}
const track = createTrack()
function place(c,s,speed,x=0){
  Object.assign(c,{s,speed,x,lane:x,gear:4,throttle:1})
  resetTyres(c)
  return c
}

test('each circuit has two DRS zones, one extending across the lap seam',()=>{
  for(const id of ['azur','summit','dune']){
    const circuit = createTrack(null,id)
    const zones = zonesFor(circuit)
    assert.equal(zones.length,2)
    assert.ok(zones.some(z=>z.start<0 && z.end>85))
    for(const z of zones){
      assert.ok(z.end-z.start>125)
      for(let s=z.start;s<z.end;s+=4) assert.ok(Math.abs(circuit.curvature(s))<.002)
    }
  }
})

test('dry DRS latches a sub-second gap at detection and closes on braking or zone exit',()=>{
  function run(lap,gap,wet=false){
    const race = new Race(track,gap?1:0,wet)
    const s = lap*track.length + race.zones[1].start
    const p = place(race.cars[0],s,60)
    if(gap)place(race.cars[1],s+gap,60,3.6)
    race.step(dt,full)
    return {p,race}
  }
  assert.ok(run(0,0).p.drs)
  assert.ok(!run(0,35).p.eligible)
  assert.ok(!run(1,35,true).p.eligible)
  const closed = run(1,60).p
  const {p,race} = run(1,35)
  assert.ok(!closed.eligible && p.eligible && p.drs)
  assert.ok(p.drag<closed.drag && p.downforce<closed.downforce)
  assert.equal(p.rearWing,5)
  race.cars[1].s += 40
  race.step(dt,full)
  assert.ok(p.drs,'eligibility holds until the zone ends')
  race.step(dt,{...full,brake:1})
  assert.ok(!p.drs)
  p.s = track.length + race.zones[1].end+1
  race.step(dt,full)
  assert.ok(!p.eligible && !p.drs)
})

test('detection uses timestamp of passage when the leader has accelerated away',()=>{
  const race = new Race(track,1)
  const s = track.length + race.zones[1].start
  const p = place(race.cars[0],s-48,45)
  const lead = place(race.cars[1],s,75)
  race.step(dt,full)
  race.time += .82
  place(p,s,45)
  place(lead,s+65,75)
  race.step(dt,full)
  assert.ok(p.drs)
})

test('hybrid assist consumes a finite store and braking recovers energy',()=>{
  function run(deploy){
    const race = new Race(straight,0)
    const p = place(race.cars[0],200,56)
    for(let i=0;i<120;i++)race.step(dt,{...full,deploy})
    return {race,p}
  }
  const {race,p} = run(true), coast = run(false).p
  assert.ok(p.speed>coast.speed+1 && p.deploying)
  assert.ok(p.energy<.98 && p.energy>=.969 && coast.energy===1)
  const left=p.energy
  for(let i=0;i<40;i++)race.step(dt,{...full,deploy:true,brake:.7,throttle:0})
  assert.ok(!p.deploying && p.energy>left && p.energy<=1)
  p.energy=.00001
  for(let i=0;i<60;i++)race.step(dt,{...full,deploy:true})
  assert.ok(!p.deploying && p.energy===0)
  race.recover()
  assert.equal(p.energy,0)
})

test('bots take a tow, check both lanes before pulling out and commit to a side',()=>{
  const race = new Race(straight,2)
  race.time=5
  const lead=place(race.cars[0],245,55)
  const bot=place(race.cars[1],200,63)
  const blocker=place(race.cars[2],120,63)
  planOpponent(race,bot,dt)
  assert.equal(bot.tactic,'tow')
  lead.s=220
  place(blocker,206,63,-3.65)
  planOpponent(race,bot,dt)
  assert.equal(bot.tactic,'attack')
  assert.equal(bot.passSide,1)
  blocker.pitting=true
  planOpponent(race,bot,dt)
  assert.equal(bot.passSide,1)
  lead.pitting=true
  planOpponent(race,bot,dt)
  assert.equal(bot.passing,null)
  assert.equal(new Set(drivers.slice(1).map(d=>d.style)).size,6)
})

test('a defender makes one early move without chasing the pursuer across the road',()=>{
  const race = new Race(straight,1)
  const bot=place(race.cars[1],200,56)
  const rival=place(race.cars[0],181,60,1)
  race.time=5
  planOpponent(race,bot,dt)
  assert.equal(bot.tactic,'defend')
  const lane=bot.defendLane
  rival.x=-1
  race.time+=.6
  planOpponent(race,bot,dt)
  assert.equal(bot.defendLane,lane)
  race.time+=1.5
  planOpponent(race,bot,dt)
  assert.equal(bot.tactic,'line')
})

test('pit lane cars are excluded from contact, wake, automatic controls and recovery',()=>{
  const race=new Race(straight,1)
  const p=place(race.cars[0],200,45)
  const other=place(race.cars[1],203,35)
  other.pitting=true
  race.step(dt,full)
  assert.equal(other.s,203)
  assert.equal(p.draft,0)
  assert.equal(p.impact,0)
  p.pitting=true
  race.recover()
  assert.ok(p.speed>44)
})

test('chassis influences drag and downforce, and soft slicks trade wear for grip',()=>{
  const values=[0,1,2].map(chassis=>{
    const race=new Race(straight,0)
    const p=place(race.cars[0],200,56)
    race.step(dt,{...full,setup:{chassis}})
    return p
  })
  const [base,low,high]=values
  assert.ok(low.drag<base.drag && base.drag<high.drag)
  assert.ok(low.downforce<base.downforce && base.downforce<high.downforce)
  const slicks=['Soft','Medium','Hard'].map(compound=>{
    const p={...base,compound,temps:[94],wear:[0],grip:[]}
    const grip=compoundGrip(p,0,false)
    heat(p,0,1,2,1,45,.8,44)
    return {grip,wear:p.wear[0]}
  })
  for(let i=1;i<3;i++){
    assert.ok(slicks[i-1].grip>slicks[i].grip)
    assert.ok(slicks[i-1].wear>slicks[i].wear)
  }
})

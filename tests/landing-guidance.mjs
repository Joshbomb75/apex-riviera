import test from 'node:test'
import assert from 'node:assert/strict'
import {approachCue,landingDistances} from '../src/flight/approach.js'
import {flightCourse} from '../src/flight/course.js'
import {CanyonRace} from '../src/flight/race.js'
import {landingZone} from '../src/flight/road.js'
import {step} from '../src/session.js'

for(const course of ['canyon','fjord']){
  const route=flightCourse(course)
  const {name,launch,landing,touchdown,cutoff,width,gates,length}=route
  const last=gates.at(-1).s

  test(name+' marks the ideal point and last legal contact at their physical positions',()=>{
    const boxes=[],arrows=[]
    landingZone(route,{
      box:(x,y,z,w,h,d,tint,lit)=>boxes.push({x,y,s:launch-z,w,h,d,tint,lit}),
      beam:(a,b,w,h,tint)=>arrows.push({a,b,tint})
    })
    const stripe=boxes.find(b=>b.s===cutoff&&b.x===0)
    assert.ok(stripe?.lit&&stripe.w===width&&stripe.d>=2)
    assert.equal(launch-stripe.s,route.sample(cutoff).z)
    assert.ok(arrows.some(a=>a.b.x<0)&&arrows.some(a=>a.b.x>0))
    for(const {b,tint} of arrows){
      assert.equal(b.z,route.sample(touchdown).z)
      assert.notEqual(tint,stripe.tint)
    }
    for(const s of [touchdown,cutoff]){
      const lights=boxes.filter(b=>b.s===s&&b.lit&&b.y>1)
      for(const side of [-1,1])assert.ok(lights.some(b=>b.x*side>=width/2))
    }
    assert.ok(landing<touchdown&&touchdown<cutoff&&cutoff<route.turns[0].start)
  })

  test(name+' keeps both distances independent of assistance, lap and recovery',()=>{
    for(const approach of ['manual','cues','assist']){
      const race=new CanyonRace({course,assist:false,approach})
      const p=race.player
      Object.assign(p,{air:true,s:length+last,gates:gates.length-1})
      assert.equal(landingDistances(race),null)
      p.gates++
      p.s-=.1
      assert.equal(landingDistances(race),null)
      p.s=length+last
      assert.deepEqual(landingDistances(race),{ideal:touchdown-last,limit:cutoff-last})
      p.s=length+touchdown
      assert.deepEqual(landingDistances(race),{ideal:0,limit:cutoff-touchdown})
      p.s=length+cutoff-.01
      assert.deepEqual(landingDistances(race),{ideal:null,limit:1})
      const cue=approachCue(race,cutoff-.01,gates,touchdown,'')
      if(approach==='manual')assert.equal(cue,null)
      else assert.equal(cue.label,'Landing '+approach,'No stale 0 m after passing the ideal point')
      p.s=length+cutoff
      assert.deepEqual(landingDistances(race),{ideal:null,limit:0})
      p.s=length+last+5
      const steering=()=>approachCue(race,last+5,gates,touchdown,'')
      const live=steering()
      if(approach!=='manual')assert.ok(live.guide)
      p.ghost=2
      race.message='Banked  /  Level wings'
      assert.deepEqual(steering(),live,'Retry keeps active guidance on the first frame')
      assert.equal(landingDistances(race).limit,cutoff-last-5)
      p.air=false
      assert.equal(landingDistances(race),null)
    }
  })

  test(name+' replaces the final gate notification with live distances in dry and wet flight',()=>{
    for(const wet of [false,true]){
      const race=new CanyonRace({course,wet,solo:true,assist:true})
      const p=race.player
      const full={throttle:1}
      for(let i=0;i<45/step&&p.gates<gates.length;i++)race.tick(step,full)
      assert.equal(p.gates,gates.length)
      assert.equal(race.message,'')
      const initial=landingDistances(race)
      assert.equal(initial.limit,Math.ceil(cutoff-p.s))
      assert.equal(initial.ideal,Math.ceil(touchdown-p.s))
      for(let i=0;i<12/step&&p.air;i++)race.tick(step,full)
      assert.equal(p.resets,0)
      assert.equal(p.air,false)
      assert.equal(landingDistances(race),null)
    }
  })
}

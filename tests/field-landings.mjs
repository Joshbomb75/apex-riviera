// The packaging job runs these approaches through npm run test:field.
// Keep the previous playtest's driver and delays for every grid size.
import test from 'node:test'
import assert from 'node:assert/strict'
import {courses,loadSource,landing,closeDelay} from '../scripts/playtest/4.11.3/pavement.mjs'
import {FlightReplay} from '../src/flight/replay.js'
import {step} from '../src/session.js'

const source=await loadSource()
for(const course of courses)for(let cars=1;cars<=5;cars++){
  const driver={...source,create:(id,options)=>source.create(id,{...options,cars})}
  const flight=course==='canyon'||course==='fjord'
  const label=course+' '+cars
  // The second flag gives rain on both flight courses and changes the
  // light at Borealis. Earthrise runs twice on the same surface.
  test(label+' landing on automatic Assisted and manual Direct',t=>{
    for(const wet of [false,true])for(const manual of [false,true]){
      const delay=flight&&manual&&cars>1?closeDelay(course,wet):0
      const {launch,contact,post,field}=landing(driver,course,wet,manual,cars===1,delay)
      assert.ok(launch&&contact&&post)
      assert.equal(field.length,cars)
      assert.ok(field.every(c=>c.end>c.start&&!c.resets&&!c.impact))
      assert.equal(post.gates,course==='canyon'?2:3)
      assert.equal(post.manual,manual)
      for(const key of ['assist','abs','tc'])assert.equal(post[key],!manual)
      assert.equal(post.gear,contact.gear)
      assert.ok(post.s>contact.s&&!post.wall&&!post.scrape)
      const delta=post.speed-contact.speed
      assert.ok(Math.abs(delta)<.5)
      if(process.env.FIELD_REPORT)t.diagnostic(JSON.stringify({course,cars,manual,wet,delay,gap:contact.gap,delta}))
    }
  })

  test(label+' all three landings in traffic and replay',t=>{
    for(const wet of [false,true]){
      const race=source.create(course,{cars,wet,laps:3})
      const tape=new FlightReplay()
      const air=race.cars.map(()=>false),landings=race.cars.map(()=>[])
      const deep=course==='dive'&&wet
      for(let i=0;i<260/step&&race.finishTime===null;i++){
        const pitch=deep&&race.player.air&&!race.player.gates?-1:0
        race.tick(step,{throttle:1,pitch})
        tape.record(race)
        for(const c of race.cars){
          if(air[c.id]&&!c.air)landings[c.id].push(race.time)
          air[c.id]=c.air
        }
      }
      assert.ok(race.finishTime>0)
      assert.equal(race.cars.length,cars)
      assert.equal(race.laps.length,3)
      assert.equal(tape.at(Infinity).position,race.position)
      for(const c of race.cars){
        assert.equal(c.resets,0)
        assert.equal(landings[c.id].length,3)
        for(const [lap,time] of landings[c.id].entries()){
          assert.ok(tape.at(time-step).cars[c.id].air)
          const frame=tape.at(time).cars[c.id]
          assert.ok(!frame.air&&frame.lap===lap+1)
          if(!c.id&&course==='dive')assert.equal(frame.route,deep?2:1)
        }
      }
      if(process.env.FIELD_REPORT)t.diagnostic(JSON.stringify({course,cars,wet,laps:race.laps,flag:race.finishTime}))
    }
  })
}

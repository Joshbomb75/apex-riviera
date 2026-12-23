// The packaging job runs these approaches through npm run test:field.
// Keep the previous playtest's driver and delays for every grid size.
import test from 'node:test'
import assert from 'node:assert/strict'
import {courses,loadSource,landing,closeDelay} from '../scripts/playtest/4.11.3/pavement.mjs'
import {FlightReplay} from '../src/flight/replay.js'
import {standingRace} from '../src/flight/grid.js'
import {CanyonRace} from '../src/flight/race.js'
import {DiveRace} from '../src/dive/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {flightInput,PilotInput} from '../src/flight/pilotInput.js'
import {setDrivingMode} from '../src/flight/ground.js'
import {baseline} from '../src/setup.js'
import {step} from '../src/session.js'

const source=await loadSource()
const races={canyon:CanyonRace,fjord:CanyonRace,orbit:OrbitRace,dive:DiveRace}
for(const shifted of [false,true])for(const course of courses)for(let cars=1;cars<=5;cars++){
  const driver={...source,create:(id,options)=>shifted?
    standingRace(races[id],{course:id,...options,cars}):source.create(id,{...options,cars})}
  const flight=course==='canyon'||course==='fjord'
  const label=(shifted?'standing ':'')+course+' '+cars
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
      // The reference approach enters near 50 m/s Assisted and 81 Direct.
      if(shifted&&course==='dive')assert.ok(field[0].start<11&&launch.speed>(manual?75:48))
      if(shifted&&delay){
        const immediate=landing(driver,course,wet,manual,false,0)
        assert.ok(immediate.post&&immediate.field.every(c=>c.end>c.start&&!c.resets&&!c.impact))
      }
      if(process.env.FIELD_REPORT)t.diagnostic(JSON.stringify({course,cars,manual,wet,delay,gap:contact.gap,delta}))
    }
  })

  test(label+' all three landings in traffic and replay',t=>{
    for(const wet of [false,true]){
      const race=driver.create(course,{cars,wet,laps:3})
      const tape=new FlightReplay()
      const air=race.cars.map(()=>false),landings=race.cars.map(()=>[])
      const stopped=race.cars.map(()=>0)
      const deep=course==='dive'&&wet
      for(let i=0;i<260/step&&race.finishTime===null;i++){
        const pitch=deep&&race.player.air&&!race.player.gates?-1:0
        race.tick(step,{throttle:1,pitch})
        tape.record(race)
        for(const c of race.cars){
          if(shifted&&race.time>3&&c.finishTime===null){
            stopped[c.id]=c.speed<1?stopped[c.id]+step:0
            assert.ok(stopped[c.id]<3,'car '+c.id+' stopped at '+c.s)
          }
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

test('Borealis Direct can recover on the grid and enter the water without steering',()=>{
  for(let cars=1;cars<=5;cars++)for(const delay of [0,.5,-.25,-1]){
    const race=standingRace(DiveRace,{cars,assist:false}),p=race.player,d=race.road.cars[0]
    const input={manual:true,assist:false,abs:false,tc:false,digital:false,throttle:1}
    let i=0
    function drive(){
      const shift=i++%18?0:p.rpm>.96&&p.gear<8?1:p.rpm<.62&&p.gear>1?-1:0
      race.tick(step,{...input,shift})
      assert.ok(!d.wallTimer&&p.impact<.01)
    }
    while(i<5/step&&(race.countdown||race.time<delay))drive()
    if(delay<0){
      race.tick(step,{...input,throttle:0,shift:-1})
      for(let n=0;n<Math.round(-delay/step);n++)race.tick(step,input)
      for(let n=0;n<150;n++)race.tick(step,{...input,throttle:0,brake:1})
      race.tick(step,{...input,throttle:0,shift:1})
      assert.ok(p.s<race.gridStart&&p.gear===1)
    }
    const {s}=p,time=race.time
    assert.ok(s<0&&race.recover())
    assert.ok(Math.abs(p.s-s)<1e-8)
    assert.equal(p.x,d.x)
    assert.equal(p.heading,d.heading)
    assert.equal(p.heading,d.yaw)
    assert.equal(race.time,time)
    while(!p.air&&i<18/step)drive()
    assert.ok(p.air&&p.speed>60)
    assert.equal(p.resets,1)
    assert.equal(p.gates,0)
    assert.equal(race.laps.length,0)
  }
})

test('A long reverse around the Borealis bend still recovers on the tangent',()=>{
  const race=standingRace(DiveRace,{cars:5,assist:false}),p=race.player
  for(const s of [-80,-150,-310]){
    p.s=s
    race.reset(p,'Test')
    assert.ok(Math.abs(p.s-s)<1e-8)
    assert.equal(p.x,0)
    assert.equal(p.heading,0)
  }
})

test('Earthrise Direct clears the launch with an automatic gearbox',()=>{
  for(let cars=2;cars<=5;cars++)for(const abs of [true,false])for(const tc of [true,false]){
    const race=standingRace(OrbitRace,{cars,assist:false}),p=race.player
    for(let n=0;n<18/step&&p.s<460;n++){
      race.tick(step,{throttle:1,manual:false,assist:false,tc,abs})
      assert.ok(!race.road.cars[0].wallTimer&&race.cars.every(c=>!c.resets&&c.impact<.01))
    }
    assert.ok(p.air&&p.s>=460)
  }
})

test('Canyon Direct with traction control clears both gates on an automatic start',()=>{
  // Match the pavement pilot's half-second aim through the input adapter.
  // Road steering is independent of traction control and pilot assistance.
  const clamp=v=>Math.max(-1,Math.min(1,v))
  for(const cars of [2,3,4,5])for(const wet of [true,false])for(const abs of [true,false]){
    const options={course:'canyon',cars,wet,assist:false,approach:'manual'}
    const race=standingRace(CanyonRace,options),p=race.player
    const setup={...baseline,manual:false,tc:true,abs,assist:false}
    const pilot=new PilotInput(),keys=new Set()
    setDrivingMode(race,options,setup)
    pilot.reset(keys,false,race)
    let landed=false
    for(let n=0;n<35/step&&!landed;n++){
      const air=p.air
      const lead=race.route.reference(p.s+.5*p.speed)
      const steer=air?clamp(2*(lead.x-p.x)/19):0
      const pitch=air?clamp((2*(lead.y-p.y)+1.6)/14):0
      const pad={axes:[steer,Math.sign(pitch)*(.08+.92*Math.abs(pitch))]}
      const input=flightInput({throttle:1,brake:0,steer,manual:false,tc:true,abs,
        assist:false,setup,digital:false,padSteer:!!steer,wheel:false},pad,null,keys,.08)
      race.tick(step,pilot.tick(input,air,race))
      assert.ok(!race.road.cars[0].wallTimer&&race.cars.every(c=>!c.resets&&(!c.air||c.impact<.01)))
      if(!air&&p.air){
        pilot.reset(keys,false,race)
        pilot.takeoff(input,race)
      }
      landed=air&&!p.air
    }
    assert.ok(landed&&p.gates===2&&p.contactTime===race.time)
  }
})

test('Five cars avoid contact after a wet Frostfjord approach correction',()=>{
  for(const input of [-.39,-.38,.39]){
    const race=standingRace(CanyonRace,{course:'fjord',cars:5,wet:true,assist:true})
    // Touchdown also raises impact. Observe car-to-car corrections directly.
    const contact=race.road.contact
    let corrections=0
    race.road.contact=function(a,b){
      const hit=contact.call(this,a,b)
      if(hit)corrections++
      return hit
    }
    for(let n=0;n<90/step&&race.finishTime===null;n++){
      const tick=Math.round(race.time/step)
      const steer=tick>=210&&tick<240?input:tick>=240&&tick<270?-input:0
      race.tick(step,{throttle:1,steer,assist:true,tc:true,abs:true,wheel:true,digital:false,stick:0})
      assert.ok(race.cars.every(c=>!c.resets&&(!c.air||c.impact<.01)&&!race.road.cars[c.id].wallTimer))
    }
    assert.equal(corrections,0)
    assert.ok(race.finishTime>0)
  }
})

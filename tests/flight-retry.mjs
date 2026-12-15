import assert from 'node:assert/strict'
import test from 'node:test'
import {CanyonRace,minimumFlightSpeed} from '../src/flight/race.js'
import {flightInput} from '../src/flight/event.js'
import {flightCourse} from '../src/flight/course.js'
import {FlightReplay} from '../src/flight/replay.js'
import {step} from '../src/session.js'

const full={throttle:1}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
function until(r,done,seconds=30){
  for(let i=0;i<seconds/step&&!done(r.player);i++)r.tick(step,full)
  assert.ok(done(r.player),'Timed out at '+r.player.s+' m, '+r.message)
}

function retry(p,route,count){
  const g=route.gates[count-1]
  near(p.s,(p.lap-1)*route.length+g.s)
  near(p.x,g.x)
  near(p.y,g.y)
  near(p.vertical,p.speed*Math.sin(p.climb))
  assert.equal(p.gates,count)
  assert.ok(p.air&&p.deploy===1&&p.ghost>0&&p.bank===0&&p.gear>0)
}

function inbound(course,wet,state){
  const r=new CanyonRace({course,solo:true,assist:false,wet})
  r.countdown=0
  Object.assign(r.player,{air:true,deploy:1,gear:8,gates:r.route.gates.length,
    s:r.route.touchdown,y:.01,speed:84,vertical:-3,throttle:1},state)
  r.road.cars[0].gear=8
  r.player.climb=Math.asin(r.player.vertical/r.player.speed)
  return r
}

for(const course of ['canyon','fjord']){
  const route=flightCourse(course)
  const {gates,length,cutoff,touchdown,north}=route

  test(course+' retries every missed ring on lap two without losing splits or scoring twice',()=>{
    const r=new CanyonRace({course,solo:true,laps:3,wet:true}),p=r.player
    until(r,c=>c.lap===2,100)
    const first=r.lastSplit
    for(const [i,g] of gates.entries()){
      until(r,c=>c.s>length+g.s-2)
      p.x=g.x+22
      until(r,c=>c.resets===i+1,.1)
      assert.equal(r.message,'Missed gate '+(i+1))
      assert.equal(p.lap,2)
      assert.deepEqual(r.laps,[first])
      assert.equal(r.lastSplit,first)
      assert.equal(r.recover(),false)
      if(i)retry(p,route,i)
      else {
        near(p.s,length+100)
        assert.ok(!p.air&&!p.gates&&!p.deploy)
      }
    }
    until(r,c=>c.gates===gates.length)
    assert.ok(r.recover())
    retry(p,route,gates.length)
    until(r,c=>!c.air)
    assert.equal(p.resets,gates.length+1)
    assert.ok(r.recover())
    assert.ok(!p.air&&p.s>length+route.landing)
    until(r,c=>c.lap===3,100)
    assert.equal(p.gates,0)
    assert.equal(r.laps.length,2)
    near(first+r.laps[1],r.lastSplit)
  })

  test(course+' reuses the same flight state for player resets and automatic misses',()=>{
    const r=new CanyonRace({course,solo:true}),p=r.player,tape=new FlightReplay()
    until(r,c=>c.gates===gates.length)
    const speed=p.speed
    until(r,c=>c.s>route.landing)
    tape.record(r)
    r.tick(step,full)
    const time=r.time
    assert.ok(r.recover())
    assert.equal(r.time,time)
    assert.equal(r.message,'Retrying landing')
    retry(p,route,gates.length)
    near(p.speed,speed)
    tape.record(r)
    assert.ok(tape.at(time-.001).player.s>route.landing)
    retry(tape.at(time).player,route,gates.length)
    const saved={...p}
    for(let i=0;i<3;i++){
      assert.equal(r.recover(),false)
      until(r,c=>c.s>route.landing)
      if(i===1)assert.ok(r.recover())
      else {
        p.y=30
        until(r,c=>c.resets===i+2,4)
        assert.match(r.message,/Missed runway/)
      }
      assert.deepEqual(p,{...saved,resets:i+2})
    }
    until(r,c=>!c.air)
    assert.equal(p.resets,4)
  })

  test(course+' keeps a slow crossing speed and rejects an unpowered fall through a gate',()=>{
    for(const [i,g] of gates.entries())for(const speed of [16,minimumFlightSpeed-.3,34.1,42]){
      const r=new CanyonRace({course,solo:true,wet:true}),p=r.player
      until(r,c=>c.s>=g.s-1)
      Object.assign(p,{s:g.s-.01,speed})
      r.tick(step,full)
      if(speed<minimumFlightSpeed){
        assert.match(r.message,/Too slow/)
        assert.equal(p.gates,i)
        if(i)retry(p,route,i)
        else assert.equal(p.s,100)
        continue
      }
      const scored=p.speed
      assert.ok(r.recover())
      retry(p,route,i+1)
      near(p.speed,scored)
      until(r,c=>!c.air||c.resets>1)
      assert.equal(p.resets,1,r.message)
      assert.ok(p.s>=route.landing)
    }
  })

  test(course+' gives specific reasons for unsafe contact and accepts only contact inside the stripe',()=>{
    for(const [state,reason] of [
      [{x:-6},/Too far left/],[{x:6},/Too far right/],[{bank:.5},/Banked/],
      [{heading:.2},/Heading off line/],[{vertical:-11},/Descending too fast/],
      [{s:route.landing-.5},/Short landing/],[{s:cutoff-.2},/Missed runway/]
    ]){
      const r=inbound(course,false,state)
      r.tick(step,full)
      assert.match(r.message,reason)
      assert.equal(r.player.resets,1)
    }
    // At 105 m/s, both approaches cross the stripe and deck in one tick.
    // Contact at ~0.35 m along the step falls 1 cm either side of the line.
    for(const wet of [false,true])for(const side of [-1,1]){
      const r=inbound(course,wet,{speed:105,s:cutoff-.35+side*.01})
      const p=r.player
      r.tick(step,full)
      if(side>0){
        assert.match(r.message,/Missed runway/)
        continue
      }
      assert.equal(r.message,'Touchdown')
      assert.ok(p.s>cutoff&&!p.air)
      const target=r.speedLimit({...p,s:north})
      for(let i=0;i<5/step&&p.speed>target;i++)r.tick(step,i<.25/step?full:{brake:1})
      assert.ok(p.speed<=target&&north-p.s>100)
    }
  })

  test(course+' can land by keyboard after a missed runway or a manual retry',()=>{
    const canyon=course==='canyon'
    const drive=(steer=0,pitchKey)=>flightInput({steer,throttle:1,brake:0,digital:true},
      null,null,new Set(pitchKey?[pitchKey]:[]),.1)
    const right=drive(1),down=drive(0,'KeyQ'),straight=drive()
    // Start at the lights. Fix the timing of both key presses relative
    // to the retry, with no feedback, steering trim or state injection.
    for(const wet of [false,true])for(const missed of [false,true])for(const delay of [.5,1,2]){
      const r=new CanyonRace({course,wet,solo:true,assist:false,approach:'manual'}),p=r.player
      let ticks=0
      while(!p.resets&&r.time<40){
        const {s}=p
        const turn=canyon?(s<400?1:s>540&&s<640?-1:s>776&&s<819?1:0):
          (s<530?-1:s>750&&s<871?1:s>990&&s<1095?-1:0)
        r.tick(step,p.air?drive(turn,s<(canyon?435:610)?'KeyE':null):straight)
        if(!missed&&p.gates===gates.length&&ticks++>=.25/step)assert.ok(r.recover())
      }
      retry(p,route,gates.length)
      assert.match(r.message,missed?/Missed runway/:/Retrying landing/)
      for(let i=0;i<10/step&&p.air&&p.resets===1;i++){
        const t=i*step-delay
        r.tick(step,t<0?straight:t<.5?right:t<(canyon?1.6:1.7)?down:straight)
      }
      assert.ok(!p.air&&!p.aided&&p.resets===1,r.message)
      assert.ok(p.s>=route.landing&&p.s<=cutoff)
    }
  })

  test(course+' allows time for delayed Direct control on dry and wet retries',()=>{
    for(const wet of [false,true])for(const approach of ['manual','cues','assist']){
      const r=new CanyonRace({course,solo:true,assist:false,approach,wet}),p=r.player
      for(let i=0;i<32/step&&p.gates<gates.length;i++){
        const aim=route.reference(p.s+.5*p.speed)
        r.tick(step,p.air?{throttle:1,steer:2*(aim.x-p.x)/19,pitch:(2*(aim.y-p.y)+1.6)/14}:full)
      }
      assert.ok(r.recover())
      retry(p,route,gates.length)
      assert.ok((cutoff-p.s)/p.speed>4)
      // Wait half a second, then update the stick at 8 Hz. Assist lands
      // on throttle alone. Manual and Cues require real course corrections.
      let input=full
      for(let i=0;i<8/step&&p.air&&p.resets===1;i++){
        if(i>=60&&i%15===0&&approach!=='assist'){
          const t=(touchdown-p.s)/p.speed
          const across=Math.sin(p.heading)*p.speed
          input={throttle:1,steer:(-p.x/Math.max(.9,t-.7)-.24*across)/19,
            pitch:p.y<2?0:(1.6-p.y/Math.max(.25,t))/14}
        }
        r.tick(step,input)
      }
      assert.ok(!p.air&&p.resets===1&&!p.aided,r.message)
      assert.ok(p.s>=route.landing&&p.s<=cutoff)
    }
  })
}

test('flight retries protect the recovering pilot from rivals and preserve their own lane',()=>{
  const r=new CanyonRace(),[p,q]=r.cars
  until(r,c=>c.gates===1&&q.gates===1)
  assert.ok(r.recover())
  Object.assign(q,{x:p.x,y:p.y,s:p.s+2,speed:p.speed-20})
  r.contacts()
  assert.ok(!p.impact&&!q.impact&&!q.ghost)
  p.ghost=0
  r.contacts()
  assert.ok(p.impact&&q.impact)
  r.reset(q)
  assert.ok(q.air&&q.ghost&&q.gates===1&&!p.ghost&&q.x!==p.x)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {flightInput,PilotInput} from '../src/flight/pilotInput.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'
import {touchdown} from '../src/orbit/course.js'
import {waterOut} from '../src/dive/course.js'
import {FlightReplay} from '../src/flight/replay.js'
import {reverseCue,disarmReverse} from '../src/flight/ground.js'

const dt=1/120
const brake={brake:1},drive={throttle:1}
const courses=[
  ['canyon',CanyonRace,135,1040],
  ['fjord',CanyonRace,255,1515],
  ['orbit',OrbitRace,95,touchdown+12],
  ['dive',DiveRace,104,waterOut+180]
]
function tick(r,input,n=1){
  for(let i=0;i<n;i++)r.tick(dt,input)
}
function reverse(r){
  tick(r,brake,12)
  tick(r,{})
  tick(r,brake)
}

for(const [course,Race,deploy,clear] of courses){
  test(course+' manual R requires a stopped shift and stays disarmed during transformation',()=>{
    const r=new Race({course,solo:true}),p=r.player,d=r.road.cars[0]
    const hold={manual:true,brake:1},up={manual:true,shift:1},down={manual:true,shift:-1}
    r.countdown=0
    tick(r,hold,24)
    tick(r,{manual:true})
    tick(r,hold,24)
    assert.equal(p.gear,1)
    assert.equal(reverseCue(r).guide,'Shift down for R')
    tick(r,down)
    assert.equal(p.gear,-1)
    assert.equal(reverseCue(r).guide,'Shift up for first')
    tick(r,{manual:true,throttle:1},150)
    assert.ok(p.s<0&&p.speed>4)
    tick(r,up)
    assert.ok(d.shiftDenied&&p.gear===-1)
    tick(r,hold,100)
    tick(r,up)
    assert.ok(p.gear===1&&!p.speed&&!p.reverseReady)
    p.s=deploy+20
    tick(r,hold,24)
    tick(r,down)
    assert.ok(p.manual&&p.gear===1&&!p.reverseReady)
    assert.equal(reverseCue(r).guide,'Reverse unavailable')
  })

  test(course+' a gearbox change in R or the end of the road brakes safely before first',()=>{
    for(const scenario of ['manual to auto','auto to manual','transition']){
      const r=new Race({course,solo:true}),p=r.player
      r.countdown=0
      if(scenario==='transition')p.s=clear+28
      if(scenario==='auto to manual'){
        reverse(r)
        tick(r,brake,140)
      }else{
        tick(r,{manual:true,shift:-1})
        tick(r,{manual:true,throttle:1},140)
      }
      assert.ok(p.speed>4&&p.gear===-1)
      const start=p.s,manual=scenario!=='manual to auto'
      for(let i=0;i<500;i++){
        const speed=p.speed
        tick(r,{manual,throttle:1})
        assert.ok(speed-p.speed<.4)
        assert.ok(!p.deploy&&!p.air&&!p.capture)
      }
      assert.ok(p.s<start&&p.gear===1&&p.speed===0&&p.manual===manual)
      assert.equal(reverseCue(r).guide,'Release pedals')
      if(scenario==='transition')assert.ok(p.s>clear+4)
      tick(r,{manual})
      tick(r,{manual,throttle:1},60)
      assert.ok(p.speed>2&&p.gear===1&&!p.stopReverse)
    }
  })

  test(course+' backs through the grid without moving the lap line or arming a rival',()=>{
    const r=new Race({course}),p=r.player,d=r.road.cars[0]
    tick(r,brake,360)
    assert.equal(r.countdown,0)
    assert.ok(!d.reverseHeld&&!p.reverseReady)
    tick(r,brake,120)
    assert.equal(p.s,0)
    assert.equal(reverseCue(r).label,'Release brake')
    tick(r,{})
    assert.equal(reverseCue(r).guide,'Brake again for R')
    disarmReverse(r)
    assert.ok(!p.reverseReady&&!d.reverseHeld&&!d.reverseReady)
    tick(r,brake,12)
    assert.equal(p.gear,1)
    tick(r,{})
    tick(r,brake)
    assert.equal(reverseCue(r).guide,'Throttle for first')
    tick(r,brake,185)
    assert.equal(p.gear,-1)
    assert.ok(p.s < -4 && p.speed>6 && p.speed<=8)
    assert.ok(Math.cos(p.heading)>.99&&Math.cos(d.heading)<-.99)
    assert.ok(r.cars.slice(1).every(c=>c.s>0&&c.gear>0&&!c.reverseReady))
    if(course==='dive')assert.ok(p.wheelOmega<0)
    if(course==='dive'||course==='orbit')assert.equal(p.reverse,0)
    tick(r,drive)
    assert.equal(p.gear,-1)
    for(let i=0;i<400&&p.s<=0;i++)tick(r,drive)
    assert.ok(p.gear>0&&p.s>0)
    assert.equal(r.lap,1)
    assert.equal(r.laps.length,0)
    assert.equal(p.resets,0)
    assert.equal(p.gates,0)
  })

  test(course+' keeps the gear and backwards wheel rotation in replay, then recovers at rest',()=>{
    const r=new Race({course,assist:false,solo:true,wet:true}),p=r.player
    r.countdown=0
    const clip=new FlightReplay()
    const record=input=>{tick(r,input);clip.record(r)}
    clip.record(r)
    for(let i=0;i<12;i++)record(brake)
    record({})
    record(brake)
    const change=r.time
    for(let i=0;i<120;i++)record({brake:1,steer:.3,wheel:true})
    assert.ok(p.s<0&&p.heading<0)
    assert.equal(clip.at(change).player.gear,-1)
    assert.equal(clip.at(change-dt/2).player.gear,1)
    const end=clip.at(r.time).player,prior=clip.at(r.time-dt).player
    assert.ok(end.s<prior.s&&Math.sin(end.spin-prior.spin)<0)
    assert.equal(r.recover(),true)
    record({})
    assert.equal(p.speed,0)
    assert.equal(p.gear,1)
    assert.equal(p.reverseReady,false)
    assert.equal(clip.at(r.time).player.gear,1)
    assert.equal(clip.at(r.time-dt).player.gear,-1)
    assert.equal(r.road.cars[0].beta,0)
    tick(r,brake,30)
    assert.equal(p.gear,1)
  })

  test(course+' warns and brakes before either end of clear tarmac, even facing backwards',()=>{
    for(const towardsLaunch of [true,false]){
      const r=new Race({course,assist:false,solo:true,wet:true}),p=r.player,d=r.road.cars[0]
      p.s=towardsLaunch?deploy-36:clear+36
      p.heading=d.heading=d.yaw=towardsLaunch?Math.PI:0
      r.countdown=0
      reverse(r)
      assert.equal(p.gear,-1)
      let warned=false,braking=false
      for(let i=0;i<720;i++){
        const speed=p.speed
        tick(r,brake)
        const cue=reverseCue(r)
        if(cue?.guide==='Slow down')warned=true
        if(cue?.guide==='Braking'){
          assert.ok(warned)
          braking=true
        }
        assert.ok(speed-p.speed<.4)
        assert.ok(!p.air&&!p.deploy&&!p.canopy&&!p.capture)
      }
      assert.ok(braking)
      assert.ok((towardsLaunch?deploy-p.s:p.s-clear)>4)
      assert.equal(p.gear,1)
      assert.equal(p.speed,0)
      assert.equal(p.resets,0)
      reverse(r)
      assert.equal(p.gear,1)
      assert.equal(reverseCue(r).guide,'Reverse unavailable')
    }
  })

  test(course+' keeps release, flight and landing controls independent of the road pedals',()=>{
    const r=new Race({course,solo:true}),p=r.player
    r.countdown=0
    p.s=deploy+20
    reverse(r)
    assert.ok(p.gear>0&&!p.reverseReady)
    assert.equal(reverseCue(r).guide,'Reverse unavailable')
    r.recover()
    let flying=false,returned=false
    for(let i=0;i<8000&&!r.finishTime;i++){
      tick(r,drive)
      if(p.air){
        flying=true
        assert.equal(reverseCue(r),undefined)
        assert.ok(p.gear>0&&!p.reverseReady)
      }else if(flying){
        returned=true
        break
      }
    }
    assert.ok(flying&&returned)
    assert.equal(p.resets,1)
    assert.ok(!p.capture&&p.gear>0)
  })
}

test('Shifts are single-step road commands, then Q/E and paddles become pitch after release',()=>{
  const road={steer:.1,throttle:0,brake:0,manual:true,assist:false,wheel:true}
  const race={player:{air:false},countdown:0}
  for(const [keys,analog,direction] of [[[],{upshift:true},1],[[],{downshift:true},-1],
    [['KeyE'],null,1],[['KeyQ'],null,-1]]){
    const pilot=new PilotInput()
    const input=flightInput(road,null,analog,new Set(keys),.08)
    const neutral=flightInput(road,null,null,new Set(),.08)
    const code=direction>0?'KeyE':'KeyQ'
    race.player.air=false
    pilot.press(code,race)
    const start=pilot.tick(input,false)
    assert.equal(start.pitch,0)
    assert.equal(start.shift,direction)
    assert.equal(start.manual,true)
    assert.equal(start.assist,false)
    assert.equal(pilot.tick(input,false).shift,0)
    race.player.air=true
    for(let n=0;n<6;n++)assert.equal(pilot.tick(input,true).pitch,0)
    pilot.tick(neutral,true)
    pilot.press(code,race)
    assert.equal(pilot.tick(input,true).pitch,direction)
    assert.equal(input.shift,0)
    assert.equal(pilot.tick(input,false).shift,0)
    pilot.reset()
    assert.equal(pilot.tick(input,true).pitch,0)
    const stick=flightInput(road,{axes:[0,-1]},null,new Set(),.08)
    assert.equal(pilot.tick(stick,true).pitch,-1)
  }
})

test('moving in reverse costs the event best on every grid, selecting R while stopped does not',()=>{
  for(const [course,Race] of courses){
    const r=new Race({course,solo:true})
    r.countdown=0
    tick(r,{manual:true,shift:-1})
    tick(r,{manual:true},10)
    assert.equal(r.player.gear,-1)
    assert.equal(r.player.speed,0)
    assert.ok(!r.reversed)
    tick(r,{manual:true,throttle:1},60)
    assert.ok(r.player.s<0)
    tick(r,{manual:true,brake:1},100)
    tick(r,{manual:true,shift:1})
    assert.equal(r.player.gear,1)
    assert.equal(r.reversed,true)
    assert.equal(r.player.resets,0)
  }
})

for(const [course,Race] of courses){
  test(course+' ignores a stationary reverse pulse followed by a shove, but detects delayed drive',()=>{
    for(const presses of [1,2]){
      const s=new Race({course,assist:false,cars:2})
      s.countdown=0
      const [p,q]=s.cars
      Object.assign(p,{s:45,x:0})
      Object.assign(q,{s:90,x:0})
      tick(s,brake)
      tick(s,{})
      tick(s,brake,presses)
      tick(s,{},120)
      assert.equal(p.gear,-1)
      assert.equal(p.s<45,presses===2)
      assert.equal(!!s.reversed,presses===2)
      Object.assign(q,{s:p.s+5.5,x:p.x,speed:60,yaw:Math.PI,heading:Math.PI})
      Object.assign(s.road.cars[1],{yaw:Math.PI,heading:Math.PI})
      tick(s,{},3)
      assert.ok(p.impact>0)
      assert.equal(!!s.reversed,presses===2)
    }
  })
}

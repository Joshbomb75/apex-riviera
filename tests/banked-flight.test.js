import assert from 'node:assert/strict'
import test from 'node:test'
import {CanyonRace} from '../src/flight/race.js'
import {flightInput,PilotInput} from '../src/flight/pilotInput.js'

const dt=1/120
const across=p=>p.speed*Math.cos(p.climb)*Math.sin(p.heading)

function flight(course,options={},bank=0){
  const race=new CanyonRace({course,solo:true,assist:false,...options})
  race.countdown=0
  const p=race.player,s=race.route.launch+85,pilot=new PilotInput()
  Object.assign(p,{s,...race.route.reference(s),speed:80,bank,air:true,deploy:1,alpha:.015,throttle:1})
  // Match the climb of the guided line, leaving elevator headroom.
  if(options.assist){
    const next=race.route.reference(s+1),prev=race.route.reference(s-1)
    p.heading=Math.atan((next.x-prev.x)/2)
    p.vertical=40*(next.y-prev.y)
    p.climb=Math.asin(p.vertical/p.speed)
  }
  // Reuse the same poll across fixed steps, as at low display rates.
  function fly(steer,pitch,count=1,world=false){
    const sample=flightInput({steer,throttle:1,padSteer:true},{axes:[steer,pitch]},null,new Set(),0)
    for(let i=0;i<count;i++){
      const input=pilot.tick(sample,p.air,race)
      race.tick(dt,world?{steer:input.steer,pitch:input.pitch,throttle:1}:input)
    }
    return p
  }
  return {race,p,fly}
}

for(const course of ['canyon','fjord']){
  test(course+' keeps level commands, neutral recovery and scripted course targets distinct',()=>{
    for(const assist of [false,true])for(const wet of [false,true]){
      const run=(bank,x,y,n,world)=>flight(course,{assist,wet},bank).fly(x,y,n,world)
      for(const [x,y] of [[1,1],[-1,1],[0,-1],[.5,0]]){
        assert.deepEqual(run(0,x,y,1,false),run(0,x,y,1,true))
      }
      for(const sign of [-1,1]){
        const bank=sign*.72
        assert.deepEqual(run(bank,0,0,60,false),run(bank,0,0,60,true))
        // A left bank raises the right wing. Compare with the same axes
        // in course coordinates to separate rotation from existing lift.
        for(const steer of [0,-.25*sign]){
          const pull=run(bank,steer,.5,24,false),flat=run(bank,steer,.5,24,true)
          const coast=run(bank,steer,0,24,false)
          assert.ok(sign*(pull.x-flat.x)<-.0005)
          assert.ok(sign*(across(pull)-across(flat))<-.003)
          assert.ok(pull.y>coast.y&&pull.vertical>coast.vertical)
          assert.equal(pull.resets,0)
        }
        if(!assist)for(const n of [6,12])for(const x of [-1,-.25,.25,1]){
          const yaw=run(bank,x*sign,0,n,false),flat=run(bank,x*sign,0,n,true)
          assert.ok(x*(yaw.vertical-flat.vertical)>.0001)
          assert.ok(x*sign*(across(yaw)-across(flat))<0)
        }
      }
    }
  })

  test(course+' turns both ways under wind, reverses and settles after release',()=>{
    for(const wet of [false,true])for(const sign of [-1,1]){
      const {race,p,fly}=flight(course,{wet})
      Object.assign(p,{s:race.route.gates[0].s+2,gates:1,x:0,y:20})
      let gust=0
      function hold(ticks,x,y){
        for(let i=0;i<ticks;i++){
          const before=p.bank
          fly(sign*x,y)
          gust=Math.max(gust,Math.abs(p.wind))
          assert.ok(p.air&&!p.stall&&!p.resets)
          assert.ok(Math.abs(p.bank)<1.23&&Math.abs(p.bank-before)<.15)
        }
      }
      hold(36,-.4,0)
      assert.ok(sign*p.bank>.9)
      hold(36,-.4,.6)
      assert.ok(sign*across(p)<-4&&p.vertical>0)
      hold(84,.4,.6)
      assert.ok(sign*p.bank<-.5&&sign*across(p)>2)
      hold(174,0,0)
      assert.ok(gust>3&&Math.abs(across(p))<2&&p.vertical<0)
    }
  })

  test(course+' keeps gate misses, retry trim and raw approach override',()=>{
    for(const assist of [false,true]){
      const {race,p,fly}=flight(course,{assist,approach:'assist'},.6)
      const [first,second]=race.route.gates
      Object.assign(p,{...first,s:first.s-.25})
      fly(-.25,.5)
      assert.equal(p.gates,1)
      Object.assign(p,{s:second.s-.25,x:second.x+second.radius,y:second.y})
      fly(1,1)
      assert.equal(race.message,'Missed gate 2')
      assert.ok(p.resets===1&&p.gates===1&&p.s===first.s&&p.bank===0)
    }
    const {race,p,fly}=flight(course,{approach:'assist'})
    const gates=race.route.gates
    Object.assign(p,{s:race.route.landing-40,gates:gates.length,bank:.9})
    fly(0,.82)
    assert.equal(race.overriding,true)
    fly(-.8,.8)
    assert.equal(race.overriding,false)
  })
}

test('Banked wheel and paddle commands preserve the last part of each axis',()=>{
  for(const sign of [-1,1]){
    let bank=-Infinity,climb=-Infinity
    for(let i=940;i<=1000;i++){
      const travel=i/1000
      // Pull the paddle while turning toward the low wing. At maximum
      // lift demand, roll isolates the effect of the wheel position.
      const left=flight('canyon',{},sign*.72),pilot=new PilotInput()
      const wheel=flightInput({steer:-sign*travel,throttle:1},null,{upshift:true},new Set(),0)
      pilot.takeoff({...wheel,paddleUp:false},left.race)
      left.race.tick(dt,pilot.tick(wheel,true,left.race))
      assert.ok(sign*left.p.bank>bank,'steering stopped responding at '+travel)
      bank=sign*left.p.bank

      // Hold full yaw toward the high wing and increase stick pitch.
      // Opposite momentum keeps roll at its limit, isolating lift.
      const high=flight('fjord',{},sign*.72)
      Object.assign(high.p,{heading:-sign*.24,vertical:8,climb:Math.asin(.1)})
      high.fly(sign,travel)
      assert.ok(high.p.vertical>climb,'pitch stopped responding at '+travel)
      climb=high.p.vertical
    }
  }
})

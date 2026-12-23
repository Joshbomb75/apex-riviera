import assert from 'node:assert/strict'
import test from 'node:test'
import {CanyonRace} from '../src/flight/race.js'
import {flightInput,PilotInput} from '../src/flight/pilotInput.js'
import {syncDriver} from '../src/driverProfile.js'
import {setDrivingMode} from '../src/flight/ground.js'
import {airflow} from '../src/flight/flow.js'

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

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
const poll=(x,y)=>flightInput({steer:x,throttle:1,padSteer:true,assist:true},
  {axes:[x,y]},null,new Set(),0)

// One real tick, varying only the three guidance reads on a private route.
// Keep 80 m/s forward, no initial bank (no input rotation), and match
// lateral and vertical momentum to leave headroom even at full travel.
function response({approach,assist=false,fraction=.5,turn=0,pull=0},axis,delta){
  const r=new CanyonRace({solo:true,assist,approach}),p=r.player,q=r.route
  const last=q.gates.at(-1).s,s=last+fraction*(q.landing-last)
  const vx=19*turn,vy=14*pull-4,speed=Math.hypot(80,vx,vy)
  const [a,b,c]=[-10,0,10].map(d=>q.reference(s+d))
  // Position the aircraft to cancel the real line's unperturbed demand.
  const at=(k,v,target)=>b[k]+(64*(c[k]+a[k]-2*b[k])+12.8*(c[k]-a[k])-3.2*v-target)/2.6
  r.countdown=0
  Object.assign(p,{air:true,deploy:1,s,speed,gates:q.gates.length-Number(s<last),
    heading:Math.atan(vx/80),climb:Math.asin(vy/speed),vertical:vy,bank:0,alpha:0,
    x:turn?b.x:at('x',vx,0),y:pull?b.y:at('y',vy,4.56)})
  const reads=[]
  r.route={...q,reference(d){
    const i=1+(d-s)/10
    assert.ok([0,1,2].includes(i))
    reads.push(i)
    const point=q.reference(d)
    return {...point,[axis]:point[axis]+delta[i]}
  }}
  const input=new PilotInput().tick(poll(turn,pull),true,r)
  assert.deepEqual([input.steer,input.stick,input.pitch],[turn,pull,pull])
  const before={...p}
  r.tick(dt,input)
  assert.ok(p.air&&!p.resets&&!p.wake&&Math.abs(p.aileron)<1-Math.exp(-16*dt))
  assert.equal(!!r.overriding,!!(turn||pull))
  // Undo actuator easing and the measured gust. Lift demand uses the
  // new roll, so a pitch perturbation must not masquerade as steering.
  const roll=airflow(before,{...r,cars:[before]}).roll
  const bank=(p.bank-1.35*roll*dt)/(1-Math.exp(-7.8*dt))
  const alpha=p.alpha/(1-Math.exp(-13*dt))
  const normal=(.2+4.7*alpha)*(.5*1.205*9/800)*speed**2*Math.cos(p.bank)
  assert.ok(Math.abs(bank)<.4&&alpha>-.042&&alpha<.36&&normal>5.4&&normal<25)
  return {x:-normal*Math.tan(bank),y:normal-9.81*Math.cos(before.climb),reads}
}

test('Canyon guidance reads offset, slope and curvature only on authorized axes',()=>{
  const assist={approach:'assist'}
  for(const [mode,x,y] of [
    [{approach:'manual'},0,0],[{approach:'cues'},0,0],
    [{...assist,fraction:-.125},0,0],[{...assist,fraction:.125},.5,.5],
    [assist,1,1],[{...assist,turn:1},0,1],[{...assist,pull:1},1,0],
    [{assist:true},1,1]
  ]){
    const base=response(mode,'x',[0,0,0])
    // 2.6 * 2 m, 3.2 * 80 * .1/20 and 80² * .01/100, in m/s².
    for(const [pattern,gain] of [[[2,2,2],5.2],[[-.05,0,.05],1.28],[[.005,0,.005],.64]]){
      for(const axis of ['x','y'])for(const sign of [-1,1]){
        const out=response(mode,axis,pattern.map(v=>sign*v))
        close(out.x-base.x,axis==='x'?sign*gain*x:0)
        close(out.y-base.y,axis==='y'?sign*gain*y:0)
        assert.deepEqual(out.reads,base.reads)
      }
    }
    assert.deepEqual(base.reads,x||y?[0,1,2]:[])
  }
})

// Drive the actual ramp and first hoop. Road stability stays on in all
// cases. Mirror the pilot latches on takeoff, KeyR and unchanged resume;
// this exercises the fixed-step inputs, not the visible Pause menu.
function passage(wet,mode,turn,retry,resume){
  const assist=mode==='assisted'
  const race=new CanyonRace({solo:true,wet,assist,approach:mode})
  const p=race.player,pilot=new PilotInput(),keys=new Set()
  const {gates,reference}=race.route
  const gate=gates[0]
  let airTicks=0
  function step(x,y){
    const air=p.air,sample=poll(x,y)
    const input=pilot.tick(sample,air,race)
    assert.equal(input.stick,y)
    race.tick(dt,input)
    if(!air&&p.air){
      pilot.reset(keys)
      pilot.takeoff(sample,race)
    }
    if(air)airTicks++
    return input.steer
  }
  for(let i=0;i<2200&&!p.gates;i++){
    const direct=p.air&&!assist
    step(direct&&airTicks<219 ? .32 : 0,direct ? .38 : 0)
    assert.equal(p.resets,0)
  }
  assert.ok(airTicks>0&&p.gates===1&&p.air)
  let applied
  for(let i=0;i<24;i++)applied=step(turn,0)
  const sample=()=>({speed:p.speed,climb:p.climb,wind:p.wind,time:race.time,s:p.s,x:p.x,y:p.y,heading:p.heading,bank:p.bank,
    vertical:p.vertical,resets:p.resets,age:pilot.trimAge,applied})
  const before=sample()
  assert.ok(Math.abs(p.x-reference(p.s).x)>.01)
  if(!assist&&turn)assert.equal(before.age,24)
  if(retry){
    assert.ok(race.recover())
    pilot.reset(keys,true)
    applied=null // No tick or newly applied input at recovery.
    assert.deepEqual([p.s,p.x,p.y,p.bank,p.resets,pilot.trimAge],[gate.s,gate.x,gate.y,0,1,0])
    const a=reference(gate.s-1),b=reference(gate.s+1)
    close(p.heading,Math.atan((b.x-a.x)/2))
    assert.notEqual(p.heading,before.heading)
  }
  if(resume)pilot.reset(keys,false,race)
  const restored=sample(),old={...p}
  assert.equal(restored.time,before.time)
  if(!retry)assert.deepEqual(restored,before)
  const ticks=[]
  for(let i=1;i<=72;i++){
    applied=step(turn,0)
    assert.ok(p.air&&p.gates===1&&p.resets===Number(retry)&&!p.impact)
    if(!assist)assert.equal(pilot.trimAge,turn?Math.min(72,(retry?0:24)+i):0)
    ticks.push(sample())
  }
  if(retry&&!assist){
    // The saved pose is level in roll. The very first bank increment is
    // the eased lateral velocity error plus wind roll, not a line target.
    const first=ticks[0]
    const roll=airflow(old,{...race,time:first.time,cars:[old]}).roll
    const normal=9.81*Math.cos(old.climb)-1.9*(1.6+old.vertical)
    const target=Math.atan2(2.15*(across(old)-19*first.applied),Math.max(normal,.55*9.81))
    assert.ok(Math.abs(target)<1.18)
    close(first.bank,target*(1-Math.exp(-7.8*dt))+1.35*roll*dt)
    if(turn<0)assert.ok(first.applied>turn&&first.applied<0)
    else assert.equal(first.applied,turn)
  }
  close(race.time,before.time+.6)
  return {before,restored,ticks}
}

test('Canyon gate restores a tangent immediately, independently of the next pilot tick',()=>{
  for(const wet of [false,true])for(const turn of [-.1,0,.1]){
    let manual
    for(const mode of ['manual','cues','assisted']){
      const paths=[false,true].map(retry=>{
        const path=passage(wet,mode,turn,retry,false)
        assert.deepEqual(passage(wet,mode,turn,retry,true),path)
        return path
      })
      assert.deepEqual(paths[0].before,paths[1].before)
      if(mode==='manual')manual=paths
      if(mode==='cues')assert.deepEqual(paths,manual)
    }
  }
})

// Fly to a real checkpoint with all road aids off. Disturb only the
// guidance reference *after* the checkpoint tangent has been saved.
// Compare motion, not draw calls or the presence of a HUD target.
function retryLine(course,wet,guidance,approach,dx,dy){
  const settings={manual:true,assist:false,abs:false,tc:false,guidance:'direct',approach:'manual'}
  const config=syncDriver({course,wet,solo:true},settings)
  const r=new CanyonRace(config),p=r.player,d=r.road.cars[0],q=r.route
  const pilot=new PilotInput(),keys=new Set()
  setDrivingMode(r,config,settings)
  function step(x,y){
    const air=p.air
    if(!air&&p.gear<8&&p.rpm>.78&&!d.shiftTime)pilot.press('KeyE',r)
    const input=flightInput({...settings,setup:settings,steer:x,throttle:1,padSteer:!!x},
      {axes:[x,y]},null,keys,0)
    r.tick(dt,pilot.tick(input,air,r))
    if(!air&&p.air){
      pilot.reset(keys)
      pilot.takeoff(input,r)
    }
  }
  const clamp=value=>Math.max(-1,Math.min(1,value))
  for(let i=0;i<3000&&!p.gates;i++){
    const aim=q.reference(p.s+.5*p.speed)
    step(p.air?clamp(2*(aim.x-p.x)/19):0,p.air?clamp((2*(aim.y-p.y)+1.6)/14):0)
  }
  assert.deepEqual([p.air,p.gates,p.resets,p.aided,p.gear],[true,1,0,false,8])
  for(let i=0;i<24;i++)step(.12,.1)
  assert.ok(r.recover())
  pilot.reset(keys)
  assert.deepEqual([p.s,p.bank,p.resets],[q.gates[0].s,0,1])
  Object.assign(settings,{guidance,approach})
  setDrivingMode(r,syncDriver(config,settings),settings)
  pilot.reset(keys,false,r)
  r.route={...q,reference(s){
    const target=q.reference(s)
    return {...target,x:target.x+dx,y:target.y+dy}
  }}
  const ticks=[]
  for(let i=0;i<72;i++){
    step(i<24?-.12:0,i<24?.18:0)
    assert.ok(p.air&&p.gates===1&&p.resets===1&&!p.impact)
    ticks.push([p.x,p.y,p.s,p.heading,p.bank,p.climb,p.speed,p.wind])
  }
  return ticks
}

for(const course of ['canyon','fjord'])test(course+' Direct ignores route offsets after gate recovery with every aid off',()=>{
  for(const wet of [false,true]){
    const fly=(guide,mode,x=0,y=0)=>retryLine(course,wet,guide,mode,x,y)
    const baseline=fly('direct','manual'),guided=fly('assisted','manual')
    assert.ok(baseline.some(t=>Math.abs(t[7])>.1))
    for(const [x,y] of [[-2,0],[2,0],[0,-2],[0,2]]){
      for(const mode of ['manual','cues'])assert.deepEqual(fly('direct',mode,x,y),baseline)
      const axis=x?0:1
      assert.ok(Math.sign(x||y)*(fly('assisted','manual',x,y).at(-1)[axis]-guided.at(-1)[axis])>.01)
    }
  }
})

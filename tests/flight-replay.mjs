import test from 'node:test'
import assert from 'node:assert/strict'
import {CanyonRace} from '../src/flight/race.js'
import {flightInput,PilotInput} from '../src/flight/pilotInput.js'
import {landingPose,deckSupport} from '../src/flight/contact.js'
import {FlightReplay} from '../src/flight/replay.js'

const dt = 1/120
const clamp = v => Math.max(-1,Math.min(1,v))
const near = (a,b,limit=1e-8) => assert.ok(Math.abs(a-b)<limit, a+' differs from '+b)

test('five-car replay preserves all three flights, the start and exact finish',()=>{
  const race = new CanyonRace({laps:3,wet:true})
  const tape = new FlightReplay()
  assert.equal(tape.at(0),null)
  tape.record(race)
  const grid = structuredClone(race.cars)
  const events = [], openings = []
  while (race.finishTime===null && race.time<250) {
    const p = race.player, flying = p.air, deployment = p.deploy
    race.tick(dt,{throttle:1})
    tape.record(race)
    if (p.air!==flying) events.push({time:race.time,air:p.air,s:p.s})
    if (deployment<.5 && p.deploy>=.5) openings.push({time:race.time,deploy:p.deploy})
  }
  assert.ok(race.finishTime>0)
  assert.equal(events.length,6)
  assert.equal(openings.length,3)
  assert.equal(tape.start,0)
  assert.equal(tape.end,race.time)
  const finish = tape.at(Infinity)
  assert.equal(finish.replay,true)
  assert.equal(finish.wet,true)
  assert.equal(finish.totalLaps,3)
  assert.equal(finish.lap,3)
  assert.equal(finish.position,race.position)
  assert.equal(finish.finishTime,race.finishTime)
  assert.equal(finish.player,finish.cars[0])
  assert.equal(finish.road,undefined)
  assert.deepEqual(finish.cars,race.cars)
  for (const event of events.reverse()) {
    const p = tape.at(event.time).player
    assert.equal(p.air,event.air)
    assert.equal(tape.at(event.time-dt).player.air,!event.air)
    near(p.s,event.s,.01)
    assert.equal(p.deploy,1)
    if (!event.air) assert.equal(p.y,0)
  }
  for (const event of openings) near(tape.at(event.time).player.deploy,event.deploy,.001)
  const start = tape.at(-5)
  assert.equal(start.time,0)
  assert.equal(start.countdown,0)
  assert.deepEqual(start.cars,grid)
  // Scrubbing or changing a playback object cannot affect another seek.
  finish.player.speed = 0
  assert.equal(tape.at(tape.end).player.speed,race.player.speed)
  assert.ok(race.player.speed>0)
})

test('turns the wheel through complete revolutions and wraps heading through pi',()=>{
  const race = new CanyonRace({solo:true})
  const tape = new FlightReplay()
  race.countdown = 0
  const p = race.player
  p.speed = 90
  for (let i=0;i<=4;i++) {
    race.time = i*dt
    p.spin = (5+p.speed*race.time/.36)%(2*Math.PI)
    p.heading = i===4 ? -Math.PI+.1 : Math.PI-.1
    p.deploy = i*.25
    p.gear = i===4 ? 7 : 6
    tape.record(race)
  }
  const half = tape.at(dt*2).player
  near(Math.cos(half.heading),-1)
  near(Math.sin(half.spin),Math.sin(5+90*dt*2/.36))
  near(half.deploy,.5)
  assert.ok(Number.isInteger(half.gear))
})

test('recoveries and unmarked teleports cut the player without freezing rivals',()=>{
  const race = new CanyonRace()
  race.countdown = 0
  const tape = new FlightReplay()
  const p = race.player, rival = race.cars[1]
  Object.assign(p,{s:608,x:8,y:23,air:true,deploy:1})
  for (let i=0;i<=8;i++) {
    race.time = i*dt
    rival.s = 12+i*.5
    if (i===2) race.recover()
    if (i===7) p.s = 415
    tape.record(race)
  }
  assert.equal(tape.at(1.99*dt).player.s,608)
  assert.equal(tape.at(2*dt).player.s,100)
  assert.equal(tape.at(2*dt).player.air,false)
  assert.equal(tape.at(6.99*dt).player.s,100)
  assert.equal(tape.at(7*dt).player.s,415)
  near(tape.at(2.5*dt).cars[1].s,13.25)
})

// The visible number is a discrete reading. Camera and engine sound still
// use the continuous channel, even between two sides of a gear change.
const dial = frame => frame.dialStep ?? Math.round(frame.player.rpm*100)

test('a gap in the tape cannot advance a downshift or a recovered reading',()=>{
  for(const reset of [false,true])for(const missing of [false,true]){
    const race=new CanyonRace({solo:true}),tape=new FlightReplay()
    for(const [i,rpm] of [.64,.65,.66,.81,.74].entries()){
      if(missing&&i===2)continue
      race.time=i*dt
      Object.assign(race.player,{rpm,gear:i<3?8:7,resets:Number(reset&&i>=3)})
      tape.record(race)
    }
    const t=3*dt
    for(const [time,reading] of [[t,81],[t+1e-10,81],[t-1e-10,missing?65:66],
        [2*dt,missing?65:66],[.99*dt,64],[4*dt,74],[t,81]]){
      const frame=tape.at(time)
      assert.equal(dial(frame),reading)
      assert.equal(frame.player.gear,time<t?8:7)
      if(!reset)near(frame.player.rpm,.64+.10*time/(4*dt))
    }
  }
})

test('a short interval at a rival landing keeps the last player reading',()=>{
  const race=new CanyonRace({cars:2}),tape=new FlightReplay()
  const rival=race.cars[1]
  for(let i=0;i<=8;i++){
    race.time=20+i*dt
    rival.air=i<3
    if(i===3)rival.contactTime=race.time
    race.player.rpm=(70+i*2)/100
    tape.record(race)
  }
  for(let i=7;i>=0;i--){
    const t=20+i*dt
    assert.equal(dial(tape.at(t)),70+i*2)
    assert.equal(dial(tape.at(t+.8*dt)),70+i*2)
    if(i)assert.equal(dial(tape.at(t-1e-10)),68+i*2)
  }
})

test('rolling history stays bounded, including partial frames after two wraps',()=>{
  const race = new CanyonRace({solo:true})
  race.countdown = 0
  const tape = new FlightReplay()
  for (let i=0;i<=120*617+1;i++) {
    race.time = i*dt
    race.player.s = 13*race.time
    race.player.rpm = (.51 + i%8*.04)
    tape.record(race)
    if (i===120*300) assert.equal(tape.start,0)
  }
  assert.equal(tape.end,race.time)
  near(tape.end-tape.start,300)
  assert.equal(tape.at(-Infinity).time,tape.start)
  assert.ok(tape.frames.length<400000)
  for(let i=120*617-10;i<=120*617+1;i++)
    assert.equal(dial(tape.at(i*dt)),51+i%8*4)
  for (const t of [tape.start,416.73,600.113,tape.end]) near(tape.at(t).player.s,13*t)
})

test('partial poses survive pause, resume and restarting with a different grid',()=>{
  const race = new CanyonRace({solo:true})
  race.countdown = 0
  const tape = new FlightReplay()
  tape.record(race)
  for (let i=1;i<14;i++) {
    race.tick(dt,{throttle:1})
    tape.record(race)
    assert.deepEqual(tape.at(tape.end).player,race.player)
  }
  const next = new CanyonRace({wet:true,laps:3})
  tape.record(next)
  assert.equal(tape.start,0)
  assert.equal(tape.end,0)
  assert.equal(tape.at(1).wet,true)
  assert.deepEqual(tape.at(1).cars,next.cars)
})

test('Direct touchdown settles at the recorded tick, including after a gate retry',()=>{
  for(const course of ['canyon','fjord'])for(const wet of [false,true])for(const retry of [false,true]){
    const race=new CanyonRace({course,wet,solo:true,assist:false,approach:'manual'})
    const {player:p,route}=race, road=race.road.cars[0]
    const tape=new FlightReplay(),pilot=new PilotInput(),keys=new Set()
    let final=0,contact,approach
    tape.record(race)
    for(let i=0;i<5000&&!contact;i++){
      let steer=0,pitch=0
      if(!p.air){
        if(p.gear<8&&p.rpm>.78&&!road.shiftTime)pilot.press('KeyE',race)
      }else if(p.gates<route.gates.length){
        const aim=route.reference(p.s+.5*p.speed)
        steer=2*(aim.x-p.x)/19
        pitch=(2*(aim.y-p.y)+1.6)/14
      }else{
        if(!final&&retry){
          assert.ok(race.recover())
          pilot.reset(keys,true)
        }
        const t=Math.max(.25,(route.touchdown-p.s)/p.speed)
        steer=(-p.x/Math.max(.9,t-.7)-.24*p.speed*Math.sin(p.heading))/19
        pitch=p.y<2?0:(1.6-p.y/t)/14
        final++
      }
      const air=p.air
      if(air&&p.y<1)approach={time:race.time,pose:{...p}}
      const input=flightInput({manual:true,assist:false,abs:false,tc:false,padSteer:true,
        throttle:air?.35:1,steer:clamp(steer)},{axes:[0,clamp(pitch)]},null,keys,0)
      race.tick(dt,pilot.tick(input,air,race))
      if(air!==p.air)pilot.reset(keys,false)
      tape.record(race)
      if(air&&!p.air)contact={...p}
    }
    assert.ok(contact&&contact.contactTime===race.time&&p.resets===Number(retry),race.message)
    assert.equal(p.gear,8)
    const t=race.time
    // Replace the provisional contact pose, including the first driven
    // steps inside its 30 Hz interval. A check at tape.end misses the bug.
    for(let i=0;i<4;i++){
      race.tick(dt,{manual:true,assist:false,abs:false,tc:false,throttle:1})
      tape.record(race)
    }
    const at=tape.at(t).player
    assert.ok(!at.air&&at.contactTime===t&&at.gear===8&&at.manual)
    for(const key of ['pitch','bank','ride','vertical','climb','alpha'])near(at[key],contact[key])
    near(approach.time,t-dt)
    const flying=tape.at(approach.time).player
    assert.ok(flying.air)
    for(const key of ['s','x','y','heading','bank','pitch','ride','alpha','vertical'])
      near(flying[key],approach.pose[key])
    const before=tape.at(t-1e-9).player
    assert.ok(before.air&&before.y>0&&before.vertical<0&&before.contactTime<t)
    const draw=landingPose(at,t,{},route)
    for(const key of ['pitch','bank'])near(before[key],draw[key],1e-6)
    near(before.alpha,at.landingAlpha,1e-6)
    assert.equal(landingPose(at,t+.16,{},route),at)
    near(at.bank,contact.bank)
    near(at.pitch,contact.pitch)
    for(const offset of [1e-9,dt,2*dt]){
      const after=tape.at(t+offset).player
      assert.ok(!after.air&&after.gear===8&&!after.limiter)
      assert.equal(after.vertical,0)
      assert.equal(after.climb,0)
      assert.equal(after.alpha,0)
    }
    assert.deepEqual(tape.at(tape.playbackTime(Math.round(t/dt)*dt)).player,at)
    assert.deepEqual(tape.at(tape.end).player,p)
  }
})

test('a second launch clears arrival attitude on the correct tick in every replay phase',()=>{
  for(const course of ['canyon','fjord'])for(const phase of [1,2,3,4]){
    const r=new CanyonRace({course,solo:true,laps:3}),p=r.player,q=r.route
    r.countdown=0
    r.time=7
    Object.assign(p,{s:q.touchdown,gates:q.gates.length,speed:60,air:true,bank:.08,pitch:-.02,
      vertical:-2,alpha:.015,y:.01,deploy:1})
    r.land(p)
    const attitude=c=>[c.landingPitch,c.landingBank,c.landingAlpha]
    assert.deepEqual(attitude(p),[-.02,.08,.015])
    assert.equal(p.pitch,0)
    assert.equal(p.bank,0)
    const tape=new FlightReplay()
    p.lap=2
    for(let i=0;i<=5;i++){
      r.time=60+i*dt
      p.s=q.length+q.launch+(i-phase)*.5
      if(i<phase)p.y=q.lip((phase-i)*.5)
      if(i===phase)r.takeoff(p)
      tape.record(r)
    }
    const t=60+phase*dt
    assert.deepEqual(attitude(tape.at(t-1e-9).player),[-.02,.08,.015])
    for(const time of [t,t+.5*dt,tape.end]){
      const flying=tape.at(time).player
      assert.ok(flying.air)
      assert.deepEqual(attitude(flying),[0,0,0])
      assert.equal(landingPose(flying,time,{},q),flying)
    }
  }
})

test('a nose-first landing takes load after the front wing reaches the runway without changing the tape',()=>{
  for(const course of ['canyon','fjord'])for(const side of [-1,1]){
    const r=new CanyonRace({course,solo:true,assist:false}),p=r.player,q=r.route
    const tape=new FlightReplay()
    r.countdown=0
    r.time=10
    Object.assign(p,{s:q.touchdown,gates:q.gates.length,speed:64,air:true,deploy:1,
      vertical:-8,climb:-.125,alpha:-.04,pitch:-.165,bank:.208*side,y:.025})
    tape.record(r)
    r.time+=dt
    r.land(p)
    const t=r.time
    tape.record(r)
    const scratch={}
    const render=time=>{
      const c=tape.at(time).player,copy={...c}
      const shown=landingPose(c,time,scratch,q)
      const travel=[],lift=deckSupport(q,shown,travel)
      assert.deepEqual(c,copy)
      assert.ok(travel.every(x=>x>=-.062&&x<=.062))
      return {bank:shown.bank,pitch:shown.pitch,lift,travel}
    }
    const at=render(t),before=render(t-1e-9)
    assert.ok(at.pitch<0&&at.pitch>-.065)
    near(at.bank,.208*side)
    near(before.pitch,at.pitch,1e-6)
    near(before.bank,at.bank,1e-6)
    near(before.lift,at.lift,1e-6)
    assert.ok(Math.max(...at.travel.slice(0,2))>-.03)
    assert.equal(tape.at(t).player.landingPitch,-.165)
    // A seek out of the loaded pose must neither pitch up in open air
    // nor carry a settling state into the approach on the next frame.
    const air=tape.at(t-dt).player
    for(const c of [{...air,y:1},{...air,s:q.landing-3},{...air,pitch:-.03}]){
      assert.equal(landingPose(c,t-dt,scratch,q),c)
    }
    assert.equal(landingPose(air,t-dt,scratch,q).settling,0)
    assert.deepEqual(at,render(t))
  }
})

test('a quick recovery cannot replace the touchdown between regular replay poses',()=>{
  for(const course of ['canyon','fjord'])for(const wet of [false,true])for(const solo of [false,true]){
    const race=new CanyonRace({course,wet,solo}),tape=new FlightReplay()
    const tick=()=>{race.tick(dt,{throttle:1});tape.record(race)}
    for(let n=0;n<5000&&race.player.contactTime<0;n++)tick()
    const t=race.time,landing=tape.at(t).player
    assert.ok(!landing.air&&landing.contactTime===t&&!landing.resets)
    assert.ok(race.recover())
    assert.equal(tape.recordedResets,0)
    tick()
    assert.equal(tape.recordedResets,1)
    const cut=race.time
    for(let n=0;n<4;n++)tick()
    assert.equal(tape.at(cut).cutTime,cut)
    assert.equal(tape.at(cut).player.resets,1)
    const reset=tape.at(cut).player
    assert.deepEqual([reset.landingPitch,reset.landingBank,reset.landingAlpha],[0,0,0])
    assert.equal(landingPose(reset,cut,{},race.route),reset)
    assert.equal(tape.at(cut-1e-9).player.resets,0)
    assert.deepEqual(tape.at(t).player,landing)
    assert.deepEqual(tape.at(tape.playbackTime(Math.round(t/dt)*dt)).player,landing)
    assert.ok(tape.at(t-1e-9).player.air)
  }
})

test('a rival touching down cannot advance a shift warning or impact',()=>{
  for(const sparse of [false,true]){
    const race=new CanyonRace({cars:2}),tape=new FlightReplay()
    const p=race.player,rival=race.cars[1]
    rival.air=true
    race.time=5
    tape.record(race)
    race.time+=dt
    p.gear=2
    if(!sparse)tape.record(race)
    race.time+=dt
    const contact=race.time
    rival.air=false
    rival.contactTime=contact
    p.shiftDenied=.5
    p.impact=1
    for(let i=0;i<6;i++){
      tape.record(race)
      race.time+=dt
    }
    // Two live additions land one representable value after the nominal tick.
    const prior=5+2*dt
    assert.ok(prior<contact)
    const before=tape.at(prior),at=tape.at(contact)
    assert.ok(before.cars[1].air&&!at.cars[1].air)
    assert.equal(before.player.shiftDenied,0)
    assert.equal(before.player.gear,sparse?1:2)
    assert.equal(at.player.shiftDenied,.5)
    if(!sparse)assert.equal(before.player.impact,0)
    assert.equal(at.player.impact,1)
  }
})

test('fifteen staggered wing contacts retain both poses across wrap without losing time',()=>{
  const race=new CanyonRace({laps:3}),tape=new FlightReplay(),marks=[]
  assert.equal(race.cars.length,5)
  let time=0,prior
  for(let tick=0;tick<=36500;tick++){
    race.time=time
    race.cars.forEach((c,i)=>{
      const lap=Math.max(0,Math.min(2,Math.floor((tick-1000)/17000)))
      const gap=1000+lap*17000+12*i+2+(i+lap)%2-tick
      c.lap=lap+1
      c.s=tick*.25+i
      c.air=gap>0&&gap<=12
      c.bank=c.air?.12:0
      c.y=c.air?.025*gap:0
      if(gap===0){
        c.contactTime=time
        marks.push({i,prior,time})
      }
    })
    tape.record(race)
    prior=time
    time+=dt
  }
  near(tape.end-tape.start,300)
  assert.equal(marks.length,15)
  for(const {i,prior,time} of marks.reverse()){
    const before=tape.at(prior).cars[i],at=tape.at(time).cars[i]
    assert.ok(before.air&&!at.air)
    near(before.bank,.12)
    near(before.y,.025)
    assert.equal(at.bank,0)
    assert.equal(at.contactTime,time)
  }
})

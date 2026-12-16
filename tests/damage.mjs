import test from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {WeekendSession} from '../src/weekend.js'
import {Benchmark} from '../src/benchmark.js'
import {createTrack} from '../src/track.js'
import {strikeWing,replaceWing,wingTime,tyreTime} from '../src/damage.js'
import {pits,wingPlan} from '../src/stewards.js'
import {Engineer} from '../src/engineer.js'
import {Recorder} from '../src/film.js'

const track=createTrack(null,'azur')
const controls={throttle:0,brake:0,steer:1,assist:false,wheel:true}
const race=(dynamic=false)=>{
  const s=new WeekendSession(track,false,'race',undefined,9,{dynamic})
  s.race.enableDamage()
  s.countdown=0
  return s
}

test('damage requires a race opt-in, a front impact and sufficient closing speed',()=>{
  const hit=(r,closing,x=0)=>{
    const [a,b]=r.cars
    Object.assign(a,{x:0,s:10,speed:55})
    Object.assign(b,{x,s:15.3,speed:55-closing})
    r.contact(a,b)
    return [a.wingDamage,b.wingDamage]
  }
  const trial=new Session(track,true)
  trial.race.enableDamage()
  assert.equal(trial.race.damageEnabled,false)
  assert.deepEqual(hit(new Session(track).race,20),[0,0])
  const {race:r}=race()
  assert.deepEqual(hit(r,2),[0,0])
  const [a,b]=r.cars
  const brush=[a.impact,b.impact]
  // Piling into the same pair can fold a wing without an additional
  // rebound or impact cue. The first touch is still audible.
  assert.ok(brush.every(level=>level>0))
  assert.deepEqual(hit(r,20,.9),[.5,0])
  assert.deepEqual([a.impact,b.impact],brush)
  assert.equal(a.wingRight,1)
  assert.equal(a.wingLeft,0)
  assert.ok(r.recover())
  assert.equal(a.wingRight,1)
  r.time+=1
  Object.assign(a,{x:0,s:30,speed:45,yaw:0})
  Object.assign(b,{x:0,s:24.8,speed:65,yaw:0})
  r.contact(a,b)
  assert.equal(a.wingDamage,.5)
  assert.equal(b.wingDamage,1)
})

test('a wall strike bends the leading endplate, a tail-first slide does not',()=>{
  for(const side of [-1,1])for(const direction of [-1,1]){
    const {race:r,player:p}=race()
    Object.assign(p,{x:side*(r.wall-.1),s:10,speed:58,heading:side*.24,yaw:side*direction*.24})
    p.beta=p.yaw-p.heading
    r.step(step,controls)
    assert.ok(p.impact>.3)
    assert.equal(p.wingDamage>0,direction===1)
    assert.equal(p.wingLeft>0,direction===1&&side<0)
    assert.equal(p.wingRight>0,direction===1&&side>0)
  }
})

test('front load, turn-in and assisted approach speed recover on the same tyres and setup',()=>{
  const {race:r,player:p}=race()
  const turn=v=>{
    const sample=structuredClone(p)
    Object.assign(sample,{x:0,s:50,speed:v,lock:1})
    for(let i=0;i<9;i++){
      const drag=r.controls(sample,step,controls)
      r.integrate(sample,step,drag)
    }
    return [sample.loads[0]+sample.loads[1],sample.yawRate]
  }
  const slow=turn(15),fast=turn(70)
  const corner=track.turns[0].start
  const reference=r.limitFor(p,corner)
  strikeWing(p,15,0,0)
  const reduced=turn(70)
  assert.ok(reduced[0]<fast[0]*.88)
  assert.ok(reduced[1]<fast[1]*.94)
  assert.ok(turn(15)[0]/slow[0]>reduced[0]/fast[0])
  assert.ok(r.limitFor(p,corner)<reference)
  replaceWing(p)
  assert.deepEqual(turn(70),fast)
  assert.equal(r.limitFor(p,corner),reference)
})

test('the pit request respects tyre-only service and a combined replacement adds four seconds',()=>{
  for(const repair of [false,true]){
    const s=race(),p=s.player
    s.race.cars=[p]
    p.s=track.length-165
    p.speed=57
    strikeWing(p,15,0,0)
    p.repairWing=repair
    assert.equal(s.cycleCompound(),'Hard')
    assert.ok(s.requestPit())
    let duration=0
    for(let i=0;i<30/step&&!p.stops;i++){
      pits(s,step)
      if(p.pitPhase==='service'||p.stops)duration+=step
    }
    assert.ok(Math.abs(duration-tyreTime-(repair?wingTime:0))<step)
    assert.equal(p.stops,1)
    assert.equal(p.compound,'Hard')
    assert.equal(p.wingDamage,repair?0:1)
  }
})

test('a rival can defer, combine with a tyre stop, make a stand-alone repair or continue to the flag',()=>{
  for(const [trackId,lap,worn,plan] of [['azur',1,0,'Wait for tyres'],['azur',2,.6,'Combine now'],['summit',1,0,'Box now'],['azur',8,0,'Stay out']]){
    const s=new Session(createTrack(null,trackId),false,false,9)
    s.race.enableDamage()
    const q=s.race.cars[1]
    q.s=lap*s.track.length-165
    q.x=0
    q.speed=52
    if(trackId==='summit')q.compound='Hard'
    q.stintStart=(lap-1)*s.track.length
    q.wear.fill(worn)
    strikeWing(q,15,0,0)
    assert.equal(wingPlan(q,s.race),plan)
    pits(s,step)
    assert.equal(q.pitting,plan==='Combine now'||plan==='Box now')
    if(q.pitting){
      assert.ok(q.wingChange)
      for(let i=0;i<30/step&&!q.stops;i++)pits(s,step)
      assert.equal(q.wingDamage,0)
    }
  }
})

test('damage survives replay scrubbing and the engineer reports each severity once',()=>{
  const s=race(),p=s.player,r=s.race,e=new Engineer()
  const rec=new Recorder(r)
  e.event(s)
  strikeWing(p,15,1,0)
  r.time=1/30
  rec.record(r,true)
  assert.equal(rec.at(0).cars[0].wingRight,0)
  assert.equal(rec.at(1/30).cars[0].wingRight,1)
  r.time=3
  assert.equal(e.event(s),'wing2')
  r.time+=6
  assert.notEqual(e.event(s),'wing2')
  replaceWing(p)
  e.event(s)
  strikeWing(p,15,0,r.time)
  r.time+=6
  assert.equal(e.event(s),'wing4')
  assert.equal(rec.at(1/30).cars[0].wingLeft,0)
  assert.equal(p.wingLeft,1)
})

// Use the same weather clock and steering inputs for all strategies. Inject
// only the damage so the branches start without different collision impulses.
if(process.env.DAMAGE_FULL==='1')test('early and late contact trade-offs in a nine-lap storm',t=>{
  function run(hitLap,plan){
    const s=race(true),p=s.player,driver=new Benchmark(),audio={beep(){}}
    s.countdown=3.95
    let hit=false
    const calls=[]
    for(let i=0;i<1000/step&&s.finishTime===null;i++){
      if(!hit&&s.lap===hitLap&&p.s>(s.lap-.6)*track.length){
        hit=true
        strikeWing(p,12.5,0,s.race.time)
      }
      if(!p.pitting&&!p.pitRequested&&!calls.includes(s.lap)&&p.s>s.lap*track.length-580){
        if((hit&&p.wingDamage&&plan==='now')||s.weather.advice.startsWith('Box lap')){
          p.repairWing=plan!=='skip'
          if(s.requestPit())calls.push(s.lap)
        }
      }
      s.tick(driver.control(s),audio)
    }
    assert.ok(hit&&s.finishTime>0&&s.laps.length===9)
    assert.equal(p.wingDamage,plan==='skip'||(hitLap===7&&plan==='wait')?1:0)
    t.diagnostic('Lap '+hitLap+' '+plan+' '+s.finishTime.toFixed(2)+' s, stops '+calls)
    return s.finishTime
  }
  const early=['skip','now','wait'].map(plan=>run(1,plan))
  const late=['skip','now','wait'].map(plan=>run(7,plan))
  assert.ok(early[1]<early[0]&&early[2]<early[0])
  assert.ok(late[0]<late[1])
})

test('heavy wheel contact bends the loaded corner only when enabled and a tyre stop realigns it',()=>{
  for(const enabled of [false,true]){
    const s=race(),p=s.player,r=s.race
    r.damageEnabled=enabled
    r.cars=[p]
    Object.assign(p,{x:r.wall-.1,s:10,speed:58,heading:.24,yaw:.24})
    r.step(step,controls)
    assert.equal(p.bent[1]>.3,enabled)
    assert.equal(p.bent[0],0)
    if(!enabled)continue
    r.step(step,controls)
    assert.ok(p.toe[1]>.005)
    assert.ok(r.recover())
    assert.ok(p.bent[1]>.3)
    Object.assign(p,{s:track.length-165,speed:57,repairWing:false})
    p.flat[0]=.4
    assert.ok(s.requestPit())
    for(let i=0;i<30/step&&!p.stops;i++)pits(s,step)
    assert.equal(p.stops,1)
    assert.ok([...p.bent,...p.toe,...p.flat].every(x=>x===0))
    assert.ok(p.wingDamage>0)
  }
})

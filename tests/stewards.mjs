import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {resetTyres} from '../src/tyres.js'
import {pits,trackLimits} from '../src/stewards.js'

const azur=createTrack(null,'azur')
const input={assist:true,throttle:0,brake:0,steer:0,digital:true}

function rolling(s){
  s.countdown=0
  s.start=0
  s.race.time=49
  return s
}
function approach(s,c,lap=1,behind=0){
  c.s=s.track.length*lap-165.1-behind
  c.x=0
  c.speed=60
  c.gear=4
  c.wear.fill(.58)
}

test('a pit call may be cancelled, deferred to the following lap or refused on the last lap',()=>{
  const s=new Session(azur)
  assert.equal(s.setCompound('Soft'),true)
  assert.equal(s.player.compound,'Soft')
  assert.equal(s.cycleCompound(-1),'Hard')
  assert.equal(s.requestPit(),true)
  assert.equal(s.requestPit(),false)
  assert.equal(s.player.pitRequested,false)
  s.player.s=azur.length-90
  assert.equal(s.requestPit(),true)
  assert.match(s.message,/lap 2/)
  s.requestPit()
  s.player.s=azur.length*2-90
  assert.equal(s.requestPit(),false)
  assert.equal(new Session(azur,true).requestPit(),false)
})

test('pit control releases the former wall and pair contact without carrying a knock into the lane',()=>{
  const s=rolling(new Session(azur))
  const c=s.player
  approach(s,c)
  assert.ok(s.requestPit())
  c.s+=.2
  const contact=['wallLoad','wallTimer','wallSide','contactRecovery','scrape','impact','impactSide']
  for(const key of contact)c[key]=.5
  s.race.touches=[null,{seen:s.race.time,peak:4}]
  pits(s,step)
  assert.ok(c.pitting&&!s.race.touches[1])
  for(const key of contact)assert.equal(c[key],0,key)
})

test('an overtake on the right prevents a pit turn across the other car',()=>{
  const s=rolling(new Session(azur))
  const [p,q]=s.race.cars
  approach(s,p)
  approach(s,q)
  q.x=3
  assert.ok(s.requestPit())
  for(let i=0;i<8;i++)s.tick(input)
  assert.equal(p.pitting,false)
  assert.equal(p.pitRequested,true)
  assert.equal(p.pitLap,2)
  assert.match(s.message,/Unsafe entry/)
})

test('two cars approaching the lane side by side cannot both turn into the same gap',()=>{
  const s=rolling(new Session(azur,false,false,9))
  const [p,q]=s.race.cars
  s.lap=5
  approach(s,p,5)
  approach(s,q,5)
  p.x=3
  q.x=-3
  assert.ok(s.requestPit())
  for(let i=0;i<8;i++)s.tick(input)
  assert.ok(p.pitting&&!q.pitting)
})

for(const [id,wet] of [['azur',false],['summit',true],['dune',false]]){
  test(id+' pits run through the openings, stop for fresh tyres and cross timing once',()=>{
    const s=rolling(new Session(createTrack(null,id),false,wet))
    const p=s.player
    assert.equal(s.setCompound('Soft'),false)
    assert.equal(s.cycleCompound(),wet?'Wet':'Hard')
    approach(s,p)
    assert.ok(s.requestPit())
    let service=0,holding=0
    for(let i=0;i<30/step;i++){
      const speed=p.speed
      s.tick(input)
      if(i===1){
        assert.ok(p.pitting)
        assert.ok(!s.recover())
        assert.ok(!s.requestPit())
        assert.ok(Math.abs(p.speed-speed)<.4,'no abrupt entry speed change')
      }
      if(!p.pitting){
        if(p.stops)break
        continue
      }
      assert.ok(!p.drs&&!p.deploying&&!p.wallTimer)
      assert.ok(Number.isFinite(p.speed+p.s+p.yaw+p.x+p.spinFL+p.rpm))
      const z=p.s-p.pitBase
      if(z< -104||z>126)assert.ok(p.x<=7.6)
      if(z>=-52&&z<=70){
        assert.ok(p.x>=10.2&&p.x<=15.3)
        assert.ok(p.speed*3.6<60.01)
      }
      if(p.pitPhase==='service'){
        assert.equal(p.x,14.5)
        assert.equal(z,20)
        assert.equal(p.speed,0)
        assert.ok(p.serviceLeft>0&&p.serviceLeft<=2.6)
        service+=step
      }
      if(p.pitPhase==='queue')holding+=step
    }
    assert.ok(Math.abs(service-2.6)<step*2)
    assert.ok(holding<step)
    assert.ok(!p.pitting&&p.stops===1)
    assert.equal(p.compound,wet?'Wet':'Hard')
    assert.ok(Math.max(...p.wear)<.001)
    assert.ok(p.temps.every(t=>t>45&&t<85))
    assert.equal(p.warnings,0)
    assert.deepEqual(s.lapValid,[false])
    assert.equal(s.lap,2)
    assert.equal(s.bestLap,Infinity)
    assert.ok(p.invalidLap)
  })
}

test('a long GP lets opponents choose stops and queue for the occupied box',()=>{
  const s=rolling(new Session(azur,false,false,9))
  const [p,q]=s.race.cars
  assert.equal(s.finish,85+9*azur.length)
  approach(s,p,5)
  approach(s,q,5,14)
  s.lap=5
  s.requestPit()
  let queued=0
  for(let i=0;i<35/step;i++){
    s.tick(input)
    if(q.pitPhase==='queue')queued+=step
    assert.ok(p.pitPhase!=='service'||q.pitPhase!=='service')
    if(q.pitting&&p.pitting)assert.ok(s.race.gap(q,p)>7.65)
    if(q.stops&&!q.pitting)break
  }
  assert.equal(p.stops,1)
  assert.equal(q.stops,1)
  assert.equal(q.compound,'Medium')
  assert.ok(queued>1)
  assert.ok(!q.pitting)
})

test('pit exit waits behind the divider until the merge is clear',()=>{
  const s=rolling(new Session(azur))
  const [p,q]=s.race.cars
  approach(s,p)
  s.requestPit()
  // Hold the other car near the exit, one lap down.
  q.x=5
  q.s=121
  q.speed=0
  p.s+=.2
  for(let i=0;i<20/step;i++)pits(s,step)
  assert.equal(p.stops,1)
  assert.equal(p.pitPhase,'queue')
  assert.ok(p.speed<.1)
  assert.ok(p.s-azur.length<=70&&p.x>=12)
  q.s+=80
  for(let i=0;i<8/step&&p.pitting;i++)pits(s,step)
  assert.ok(!p.pitting)
  assert.ok(p.s-azur.length>=128&&p.x<7)
})

function hold(s,x,seconds){
  s.player.x=x
  for(let i=0;i<seconds/step;i++)trackLimits(s,step)
}

test('the stewards count sustained excursions once and leave legal kerb riding alone',()=>{
  const s=new Session(azur)
  assert.ok(!s.recover(),'no penalty during countdown')
  rolling(s)
  const edge=azur.width/2
  hold(s,edge+.7,.5)
  hold(s,edge+.95,.05)
  assert.equal(s.player.warnings,0)
  hold(s,edge+.95,1)
  assert.equal(s.player.warnings,1)
  for(const sign of [-1,1]){
    hold(s,0,.4)
    hold(s,sign*(edge+.95),.2)
  }
  assert.equal(s.player.warnings,3)
  assert.equal(s.player.penalty,3)
  assert.ok(s.recover())
  assert.ok(!s.recover())
  assert.equal(s.player.penalty,8)
})

test('solo laps lost to a cut or a recovery never become best laps',()=>{
  const s=rolling(new Session(azur,true))
  const p=s.player
  hold(s,azur.width/2+.95,.4)
  hold(s,0,.4)
  for(let lap=1;lap<=3;lap++){
    if(lap===2)assert.ok(s.recover())
    p.speed=35
    p.s=85+lap*azur.length-.1
    s.tick(input)
    s.race.time+=50
  }
  assert.deepEqual(s.lapValid,[false,false,true])
  assert.equal(s.bestLap,s.laps[2])
  assert.equal(p.penalty,0)
})

test('penalties affect classification without running the live race past the finish',()=>{
  const s=rolling(new Session(azur))
  const [p,q]=s.race.cars
  s.lap=s.totalLaps
  p.penalty=3
  p.speed=q.speed=40
  p.s=s.finish-.1
  q.s=s.finish-25
  s.tick(input)
  assert.ok(s.finishTime>52&&s.finishTime<52+step)
  assert.equal(s.race.time,49+step)
  assert.ok(q.s<s.finish)
  assert.ok(s.results.get(q)<s.finishTime)
  assert.equal(s.position,2)
  assert.equal(s.order[0],q)
})

// A second check is needed when a driver changes line after the AI has
// begun slowing for the pits. Keep the same rival and entry point in
// the clear runs. A decision made solely on distance would cancel both.
function approachingRival(id,wet,assist,turn){
  const s=rolling(new Session(createTrack(null,id),false,wet,3,1))
  const [p,q]=s.race.cars
  const line=s.track.length
  Object.assign(q,{s:line-165.1,x:-2.5,speed:60,gear:5})
  Object.assign(p,{s:line-171,x:3,speed:47,gear:5})
  resetTyres(p)
  resetTyres(q)
  q.wear.fill(.75)
  let entered=false,aborted,impact=0
  for(let i=0;i<400&&q.s<line-56;i++){
    s.tick({...input,assist,throttle:1,steer:+(turn&&p.s>line-171)})
    if(q.pitting)entered=true
    if(entered&&!q.pitting)aborted??=q.s-line
    impact=Math.max(impact,p.impact,q.impact)
  }
  assert.ok(entered&&q.s>=line-56)
  return {aborted,impact}
}

test('a rival abandons entry on the road when a car turns across the approach',()=>{
  const conflict=approachingRival('azur',false,true,true)
  assert.ok(conflict.aborted< -103)
  const clear=approachingRival('azur',false,true,false)
  assert.equal(clear.aborted,undefined)
  assert.equal(clear.impact,0)
})

test('pit traffic leaves a fast follower room without deferring a safe stop',()=>{
  for(const wet of [false,true])for(const id of ['summit','dune']){
    const closing=approachingRival(id,wet,false,false)
    assert.ok(closing.aborted< -130)
    assert.equal(closing.impact,0)
    const clear=approachingRival(id,wet,true,false)
    assert.equal(clear.aborted,undefined)
    assert.equal(clear.impact,0)
  }
})

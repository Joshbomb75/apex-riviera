import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Engineer} from '../src/engineer.js'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {nextCorner} from '../src/coach.js'
import {resetTyres} from '../src/tyres.js'
import {xs,zs} from '../src/suspension.js'
import {WeekendSession} from '../src/weekend.js'
import {pits,trackLimits,nextPitLap,settlePenalties} from '../src/stewards.js'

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

// A passing car can overlap between simulation ticks even
// if the final contact solver leaves them apart. Check both poses and
// the path between them in the common tangent plane.
function separatingGap(r,a,b){
  const {sin,cos,abs,max}=Math
  const d=r.gap(a,b),k=r.track.curvature(a.s+.5*d)
  const ds=d*(1-k*(a.x+b.x)/2),dx=b.x-a.x
  const x=a.yaw-k*d/2,y=b.yaw+k*d/2
  function extent(yaw,t){return 2.71*abs(cos(yaw-t))+1.015*abs(sin(yaw-t))}
  return max(...[x,y,x+Math.PI/2,y+Math.PI/2].map(t=>abs(ds*cos(t)+dx*sin(t))-extent(x,t)-extent(y,t)))
}

function pitReturn({wet=false,x=5,launch=28,start=-30,gas=1,deploy=false,change}={}){
  const s=rolling(new Session(azur,false,wet,3,1))
  s.start=1
  s.race.time=65
  const r=s.race,[p,c]=r.cars,L=azur.length
  approach(s,c)
  c.wear.fill(.68)
  Object.assign(p,{s:L+start,x,lane:x,speed:0,gear:1})
  let go=0,service=0,handback=0,closest=Infinity,corrections=0,waited=false
  const contact=r.contact
  r.contact=function(a,b){
    const {x,s}=a,otherX=b.x,station=b.s
    const result=contact.call(this,a,b)
    if(x!==a.x||s!==a.s||otherX!==b.x||station!==b.s)corrections++
    return result
  }
  const pose=a=>({x:a.x,s:a.s,yaw:a.yaw})
  const mid=(a,b)=>({x:(a.x+b.x)/2,s:(a.s+b.s)/2,yaw:(a.yaw+b.yaw)/2})
  for(let k=1;k<=3100;k++){
    const a=pose(p),b=pose(c)
    if(!go&&c.s>=L+launch)go=k
    const throttle=!go?0:change?change((k-go)/120,c.s-L):gas
    s.tick({throttle,brake:0,steer:0,assist:false,deploy})
    if(c.pitPhase==='service')service++
    if(!c.stops)continue
    if(c.pitWaiting)waited=true
    if(!c.pitting&&!handback)handback=k
    closest=Math.min(closest,separatingGap(r,p,c),separatingGap(r,mid(a,p),mid(b,c)))
    if(handback&&c.s>L+180&&p.s>L+170){
      assert.equal(c.stops,1)
      assert.equal(service,311)
      assert.ok(closest>0,'minimum gap '+closest)
      assert.equal(corrections,0,'collision after release')
      return {waited,handback}
    }
  }
  assert.fail('approach did not clear')
}

test('an accelerating follower clears the end of the pit lane before release',()=>{
  for(const opts of [{},{wet:true,x:3.5,launch:27},{deploy:true,launch:31}])
    assert.ok(pitReturn(opts).waited)
})

test('a brief lift followed by power is not permission to merge',()=>{
  const opts={start:4,launch:34,x:4.25}
  for(const low of [0,.23,.36])
    pitReturn({...opts,change:t=>t<1.85?.78:t<2.5?low:1})
  pitReturn({start:-15,deploy:true,change:(t,z)=>z<70?.7:1})
})

test('a clear far lane and a slower departure still allow a prompt merge',()=>{
  const clear=pitReturn({x:0,launch:32})
  assert.equal(clear.waited,false)
  for(const gas of [.5,.501])
    assert.equal(pitReturn({gas,start:-5}).handback,clear.handback)
})

test('the pit handover clears in time to see the first right at Port Azur',()=>{
  for(const id of ['azur','summit','dune']){
    const track=id==='azur'?azur:createTrack(null,id)
    const s=new Session(track,false,false,3,1)
    const [p,q]=s.race.cars
    s.countdown=0
    s.start=1
    s.race.time=65
    Object.assign(p,{s:track.length-165.1,x:0,lane:0,speed:60,gear:4})
    Object.assign(q,{s:track.length-886,speed:60,gear:4})
    assert.ok(s.requestPit())
    const push={...input,throttle:1}
    for(let n=0;n<30/step&&(!p.stops||p.pitting);n++)s.tick(push)
    assert.equal(p.stops,1)
    assert.ok(!p.pitting)
    assert.match(s.message,/You have control/)
    const expiry=s.messageTime
    const visible=expiry-s.race.time
    if(id!=='azur'){
      assert.ok(visible>2.18&&visible<=2.2)
      continue
    }
    assert.ok(visible>1.18&&visible<1.21)
    for(let n=0;n<150&&s.race.time<expiry;n++)s.tick(push)
    assert.ok(s.race.time>=expiry)
    const guide=nextCorner(track,s.race,p)
    assert.equal(guide.number,1)
    assert.equal(guide.side,'Right')
    assert.match(guide.range,/ m$/)
    assert.ok(p.s-track.length<track.turns[0].start-40)
  }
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
  hold(s,edge+.95,.5) // innermost hub on the white line
  hold(s,edge+.99,.05)
  assert.equal(s.player.warnings,0)
  hold(s,edge+.99,1)
  assert.equal(s.player.warnings,1)
  for(const sign of [-1,1]){
    hold(s,0,.4)
    hold(s,sign*(edge+.99),.2)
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
  hold(s,azur.width/2+.99,.4)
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

const coast={...input,assist:false,abs:false,tc:false}

test('130 m Port Azur coast touches either barrier and leaves the timed lap legal',()=>{
  for(const sign of [1,-1]){
    const s=rolling(new Session(azur,true)),p=s.player
    Object.assign(p,{s:130,x:5*sign,speed:45,gear:4,heading:.1*sign,yaw:.1*sign})
    resetTyres(p)
    let first,wide=0,inside=4
    for(let i=1;i<=180;i++){
      s.tick(coast)
      if(p.wallTimer)first??=i
      wide=Math.max(wide,Math.abs(p.x)-7)
      const hubs=xs.map((x,j)=>p.x+x*Math.cos(p.yaw)-zs[j]*Math.sin(p.yaw))
      inside=Math.min(inside,hubs.filter(x=>Math.abs(x)<=7).length)
    }
    assert.equal(first,76)
    assert.equal(inside,1)
    assert.ok(Math.abs(wide-.735)<.001)
    assert.ok(Math.abs(p.speed-26.5515)<.001)
    assert.equal(p.warnings,0)
    assert.equal(p.invalidLap,false)
    assert.equal(p.penalty,0)
  }
})

test('the innermost hub may touch the white line, even under yaw and wall load',()=>{
  for(const side of [1,-1])for(const yaw of [0,.003,-.003,Math.PI+.004]){
    const s=rolling(new Session(azur)),p=s.player
    p.wallTimer=.4
    p.yaw=yaw
    const inside=Math.min(...xs.map((x,i)=>side*(x*Math.cos(yaw)-zs[i]*Math.sin(yaw))))
    const border=side*(7.14-inside)
    hold(s,side*7.95,.4)
    hold(s,border,.4)
    assert.equal(p.warnings,0)
    hold(s,border+side*.001,9*step)
    assert.equal(p.warnings,0)
    hold(s,border,step)
    hold(s,border+side*.001,9*step)
    assert.equal(p.warnings,0)
    hold(s,border+side*.001,step)
    assert.equal(p.warnings,1)
    assert.ok(p.invalidLap)
  }
})

test('four wheels out with contact still invalidates a solo or qualifying lap without a race penalty',()=>{
  for(const stage of ['solo','practice','qualifying'])for(const x of [7.982,7.992]){
    const s=rolling(stage==='solo'?new Session(azur,true):new WeekendSession(azur,false,stage))
    const p=s.player
    Object.assign(p,{s:130,x,speed:45,gear:4,heading:.002,yaw:.002})
    resetTyres(p)
    let wall
    for(let i=1;i<=180;i++){
      s.tick(coast)
      if(p.wallTimer)wall??=i
      assert.equal(p.warnings,+(i>=10))
    }
    assert.ok(x===7.982?wall>10:wall<10)
    assert.equal(p.invalidLap,true)
    assert.equal(p.penalty,0)
    assert.match(s.ruling,/Track limits.*Lap invalid/i)
    hold(s,0,.4)
    p.s=85+azur.length-.1
    s.tick(coast)
    assert.deepEqual(s.lapValid,[false])
    assert.equal(s.lastLapReason,'Track limits')
    assert.equal(s.bestLap,Infinity)
    if(stage==='qualifying')assert.equal(s.qualifyingTimes[0],null)
  }
})

test('limits rearm after a sustained rejoin and roll over twice, even on a lap crossing',()=>{
  const s=rolling(new Session(azur)),p=s.player
  for(let i=1;i<=7;i++){
    hold(s,0,.3)
    hold(s,7.99,9*step)
    if(i===3){
      Object.assign(p,{s:85+azur.length-.1,speed:40,gear:4})
      resetTyres(p)
      s.tick(coast)
      assert.deepEqual(s.lapValid,[false])
      assert.ok(p.invalidLap)
      assert.match(s.message,/Lap 1.*Invalid/)
    }else hold(s,7.99,step)
    assert.equal(p.warnings,i)
    assert.equal(p.penalty,3*Math.floor(i/3))
    assert.match(s.ruling,[/Track limits.*\+3 s applied/,/Track limits.*1\/3/,/Track limits.*2\/3 · next \+3 s/][i%3])
    const expiry=s.rulingUntil
    for(let bounce=0;bounce<4;bounce++){
      hold(s,0,.2)
      hold(s,7.99,.15)
      assert.equal(p.warnings,i)
      assert.equal(s.rulingUntil,expiry)
    }
  }
})

test('a third strike at the flag changes P1 to P2 once and never changes the frozen clock',()=>{
  const s=rolling(new Session(azur,false,false,3,1)),[p,q]=s.race.cars
  s.lap=3
  for(let i=0;i<2;i++){hold(s,7.99,.1);hold(s,0,.4)}
  hold(s,7.99,9*step)
  p.s=s.finish-.1
  q.s=s.finish-25
  p.speed=q.speed=40
  resetTyres(p)
  s.tick(coast)
  assert.equal(p.penalty,3)
  assert.match(s.ruling,/Track limits.*\+3 s applied/)
  assert.equal(s.start+3,s.finishTime)
  assert.ok(s.results.get(q)>s.start&&s.results.get(q)<s.finishTime)
  assert.equal(s.position,2)
  s.tick(coast)
  assert.equal(s.finishTime,s.start+3)
  assert.equal(s.race.time,49+step)
})

test('a projected third strike affects the result and tie break without altering the live rival',()=>{
  const s=rolling(new Session(azur,false,false,3,2)),[p,r,q]=s.race.cars
  s.lap=3
  Object.assign(p,{s:s.finish-.1,speed:40,penalty:5})
  Object.assign(q,{s:s.finish-.5,x:7.99,speed:40,gear:4,warnings:2,outTime:8*step})
  resetTyres(q)
  s.tick(coast)
  assert.ok(q.s<s.finish)
  assert.equal(q.penalty,0)
  assert.equal(s.finishPenalty(q),3)
  assert.equal(s.results.get(q),s.rawTime(q)+3)
  assert.ok(s.rawTime(q)<49.02)
  assert.ok(r.id<q.id)
  assert.equal(s.rawTime(r),null)
  s.classify(r,s.results.get(q))
  assert.equal(s.order[0],q)
})

test('sprint service off closes calls and entry for both cars, preserving repairs, changing skies and longer races',()=>{
  const options=[
    [new Session(azur),true],
    [new Session(azur,false,true),true],
    [new Session(azur,false,false,9),false],
    [new WeekendSession(azur,false,'race'),false],
    [new WeekendSession(azur,false,'race',null,3,{dynamic:true}),false],
    [Object.assign(new Session(azur),{stage:'cup'}),false],
    [Object.assign(new Session(azur),{stage:'world'}),false]
  ]
  const repair=new Session(azur)
  repair.race.enableDamage()
  options.push([repair,false])
  for(const [s,trial] of options){
    s.sprintStops=false
    const [p,q]=s.race.cars
    assert.equal(nextPitLap(s),trial?null:1)
    assert.equal(s.requestPit(),!trial)
    if(!trial)continue
    assert.equal(s.cycleCompound(),p.compound)
    assert.equal(p.pitRequested,false)
    assert.equal(s.message,'')
    rolling(s)
    for(const c of [p,q]){
      approach(s,c)
      c.wear.fill(.8)
      c.s+=.25
    }
    p.pitRequested=true // a stale request cannot bypass closed pits
    q.x=4
    for(let i=0;i<20;i++)s.tick(input)
    for(const c of [p,q]){
      assert.ok(c.s>azur.length-165+2&&!c.pitting&&!c.stops)
      assert.ok(c.wear.every(w=>w>=.8))
    }
  }
})

test('only the no-stop sprint silences the engineer, including tyre and last lap calls',()=>{
  for(const [s,quiet] of [
    [new Session(azur),true],
    [new Session(azur,false,true),true],
    [new Session(azur,false,false,9),false],
    [new WeekendSession(azur,false,'race'),false],
    [new Session(azur),false]
  ]){
    if(!quiet&&s.totalLaps===3&&!s.stage)s.race.enableDamage()
    s.sprintStops=false
    s.countdown=0
    s.player.temps.fill(40)
    const e=new Engineer()
    e.update(s)
    s.race.time=2
    e.update(s)
    assert.equal(!e.caption,quiet)
    s.race.time=10
    s.lap=s.totalLaps
    e.update(s)
    assert.equal(!e.caption,quiet)
    s.race.time=45
    s.player.wear.fill(.8)
    e.update(s)
    assert.equal(!e.caption,quiet)
  }
})

test('only a full, uninterrupted rejoin rearms limits, including after a stop or recovery',()=>{
  const s=rolling(new Session(azur,true)),p=s.player
  hold(s,7.99,.1)
  for(const [x,yaw] of [[6.84,0],[-6.84,0],[6.3,.01],[-6.3,-.01]]){
    p.yaw=yaw
    hold(s,x,.5)
    assert.ok(p.offTrack)
    p.yaw=0
    hold(s,0,29*step)
    assert.ok(p.offTrack)
    hold(s,-7.99,.15)
    assert.equal(p.warnings,1)
  }
  assert.ok(s.recover())
  assert.equal(p.speed,0)
  hold(s,0,.25)
  assert.equal(p.offTrack,false)
  hold(s,-7.99,.1)
  assert.equal(p.warnings,2)
  p.pitting=true
  hold(s,0,.5)
  p.pitting=false
  hold(s,7.99,.1)
  assert.equal(p.warnings,2)
  hold(s,6.3,30*step)
  hold(s,7.99,.1)
  assert.equal(p.warnings,3)
  assert.equal(p.penalty,0)
})

test('at the first timing beam an active solo ruling follows the car or clears on rejoin',()=>{
  for(const ticks of [9,10,40]){
    const s=rolling(new Session(azur,true)),p=s.player
    s.start=null
    Object.assign(p,{s:84.9,x:7.99,speed:45,gear:4,heading:0,yaw:0})
    resetTyres(p)
    hold(s,p.x,ticks*step)
    if(ticks>9)assert.match(s.ruling,/Before timing/)
    if(ticks===40)hold(s,0,.25)
    s.tick(coast)
    assert.ok(s.start>0)
    assert.doesNotMatch(s.ruling,/Before timing/)
    assert.equal(p.warnings,1)
    if(ticks===40){
      assert.ok(!p.invalidLap&&!s.ruling)
      continue
    }
    assert.ok(p.invalidLap)
    assert.match(s.ruling,/Lap invalid/)
    const until=s.rulingUntil
    hold(s,0,.25)
    p.s=85+azur.length-.1
    s.tick(coast)
    assert.deepEqual(s.lapValid,[false])
    assert.equal(p.invalidLap,false)
    assert.match(s.ruling,/Lap 1 invalid/)
    assert.equal(s.rulingUntil,until)
  }
})

test('a projected penalty extends review for the next rival and a repeat review keeps the same order',()=>{
  const s=rolling(new Session(azur,false,false,3,3)),[p,q,r,t]=s.race.cars
  s.race.time=179
  s.start=120
  s.lap=3
  for(const [c,gap,x] of [[p,.1,0],[q,16,-7.99],[r,200,0],[t,500,3]]){
    Object.assign(c,{s:s.finish-gap,x,speed:45,gear:4})
    resetTyres(c)
  }
  p.penalty=3
  Object.assign(q,{warnings:2,outTime:8*step})
  s.tick(coast)
  assert.equal(s.finishPenalty(q),3)
  assert.ok(s.finishTime<s.results.get(r)&&s.results.get(r)<s.results.get(q))
  assert.equal(s.results.has(t),false)
  assert.deepEqual(s.order,[p,r,q,t])
  const first=Array.from(s.results)
  settlePenalties(s,step)
  assert.deepEqual(Array.from(s.results),first)
})

test('the projected finish keeps live impacts and their histories frozen in every weather',()=>{
  for(const sky of ['dry','wet','changing']){
    const s=rolling(new WeekendSession(azur,sky==='wet','race',null,3,{dynamic:sky==='changing'}))
    const [p,q,r]=s.race.cars
    s.race.time=179
    s.start=120
    s.lap=3
    for(const [c,gap,x,speed] of [[p,.1,0,44],[q,5.3,0,58],[r,55,-3,45]]){
      Object.assign(c,{s:s.finish-gap,x,speed,gear:4})
      resetTyres(c)
    }
    p.penalty=3
    const snap=()=>structuredClone({cars:s.race.cars,touches:s.race.touches,time:s.race.time})
    let frozen
    const classify=s.classify.bind(s)
    s.classify=(c,...args)=>{
      classify(c,...args)
      if(c===p)frozen=snap()
    }
    s.tick(coast)
    assert.ok(p.impact>0&&q.impact>0&&s.results.has(q))
    assert.ok(frozen.touches[1].peak>0)
    assert.deepEqual(snap(),frozen)
  }
})

test('at the beam, eligibility follows current position while rearming waits for a full rejoin',()=>{
  for(const first of [true,false])for(const inside of [1,12,29,30]){
    const s=rolling(new Session(azur,true)),p=s.player
    if(first)s.start=null
    Object.assign(p,{s:(first?85:85+azur.length)-.1,x:7.99,speed:45,gear:4})
    resetTyres(p)
    hold(s,7.99,10*step)
    hold(s,0,(inside-1)*step)
    s.tick(coast)
    assert.ok(s.start>0)
    assert.equal(p.offTrack,inside<30)
    assert.equal(p.invalidLap,false)
    assert.equal(s.lapReason,'')
    if(!first)assert.deepEqual(s.lapValid,[false])
    hold(s,7.99,9*step)
    assert.equal(p.invalidLap,false)
    hold(s,7.99,step)
    assert.ok(p.invalidLap)
    assert.equal(s.lapReason,'Track limits')
    assert.equal(p.warnings,inside<30?1:2)
  }
})

test('review keeps a rival beyond the original reach on the same clock',()=>{
  for(const carry of [3,6]){
    const s=rolling(new Session(azur,false,false,3,2)),[p,q,r]=s.race.cars
    s.race.time=179
    s.start=120
    s.lap=3
    for(const [c,gap,speed] of [[p,.1,45],[q,179,45],[r,361,84]]){
      Object.assign(c,{s:s.finish-gap,x:0,speed,gear:4})
      resetTyres(c)
    }
    p.penalty=3
    q.penalty=carry
    s.tick(coast)
    assert.equal(s.results.has(r),carry===6)
    if(carry===6){
      assert.ok(Math.abs(s.results.get(r)-185.742)<.01)
      assert.deepEqual(s.order,[p,r,q])
    }
  }
})

test('two projected crossings in the same step extend review up to and including the new deadline',()=>{
  const s=rolling(new Session(azur,false,false,3,4)),[p,r,q,t,u]=s.race.cars
  s.race.time=179.5
  s.classify(p,177,3)
  q.penalty=3
  for(const [c,gap] of [[q,1],[r,3],[t,13],[u,13.01]])c.s=s.finish-gap
  // Constant travel puts Q and R either side of the old deadline in
  // reverse driver order, and T exactly on Q's adjusted crossing.
  s.race.step=function(dt){
    this.time+=dt
    for(const c of this.cars)if(!c.pitting)c.s+=4*dt
  }
  settlePenalties(s,1)
  assert.equal(s.results.get(r),180.25)
  assert.equal(s.results.get(q),182.75)
  assert.equal(s.results.get(t),182.75)
  assert.equal(s.results.has(u),false)
  assert.deepEqual(s.order,[p,r,q,t,u])
})

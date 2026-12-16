import test from 'node:test'
import assert from 'node:assert/strict'
import {OrbitRace} from '../src/orbit/race.js'
import {dockLimits,captureEnd} from '../src/orbit/dock.js'
import {dock,gates,launch,length,sample,touchdown} from '../src/orbit/course.js'
import {burnCue} from '../src/orbit/hud.js'
import {FlightReplay} from '../src/flight/replay.js'
import {wrap} from '../src/tyres.js'

const dt=1/120,full={throttle:1}
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b)
function until(r,done,input=full,seconds=65){
  for(let i=0;i<seconds/dt&&!done(r.player);i++)r.tick(dt,input)
  assert.ok(done(r.player),'Timed out at '+r.player.s+' m, '+r.message)
}

function checkRetry(p,number){
  const gate=gates[number-1]
  near(p.s,(p.lap-1)*length+gate.s)
  assert.equal(p.gates,number)
  assert.ok(p.air&&!p.capture&&p.ghost>0&&p.canopy===1&&p.jets===1&&p.deploy===1)
  near(p.x,gate.x)
  near(p.y,gate.y)
  near(Math.hypot(p.vx,p.vz,p.vertical),p.speed)
  near(wrap(Math.atan2(p.vx,-p.vz)+sample(p.s).yaw),p.heading)
}

test('miss each hoop on lap two and retry only the unscored part of the course',()=>{
  const r=new OrbitRace({solo:true,laps:3}),p=r.player
  until(r,c=>c.lap===2)
  const first=r.lastSplit
  for(const [i,gate] of gates.entries()){
    until(r,c=>c.s>=length+gate.s-3)
    p.x=gate.x+32
    const t=r.time
    until(r,c=>c.resets===i+1,full,.2)
    assert.equal(r.message,'Missed gate '+(i+1))
    assert.ok(r.time>t&&p.lap===2&&r.lastSplit===first)
    assert.deepEqual(r.laps,[first])
    if(i)checkRetry(p,i)
    else assert.ok(p.s>length&&p.s<length+launch&&!p.air&&p.gates===0&&!p.canopy)
    assert.equal(r.recover(),false)
  }
  until(r,c=>c.capture)
  assert.ok(r.recover())
  checkRetry(p,3)
  until(r,c=>c.lap===3)
  assert.equal(p.resets,4)
  assert.equal(p.gates,0)
  assert.equal(r.laps.length,2)
  near(first+r.laps[1],r.lastSplit)
})

test('player and automatic recoveries reuse one safe speed and cut the replay at that tick',()=>{
  const r=new OrbitRace({solo:true}),p=r.player,tape=new FlightReplay()
  until(r,c=>c.gates===3)
  const speed=p.speed
  until(r,c=>c.s>dock-80)
  assert.ok(p.speed<speed)
  tape.record(r)
  r.tick(dt,full)
  const t=r.time
  assert.ok(r.recover())
  assert.equal(r.time,t)
  assert.ok(p.speed<=speed)
  checkRetry(p,3)
  const saved={...p}
  tape.record(r)
  assert.ok(tape.at(t-.001).player.s>dock-80)
  checkRetry(tape.at(t).player,3)
  assert.ok(!r.recover())
  for(let i=0;i<3;i++){
    until(r,c=>c.s>dock-250)
    if(i===1){
      p.y=160
      r.tick(dt,full)
      assert.equal(r.message,'Too high')
    }else assert.ok(r.recover())
    assert.deepEqual(p,{...saved,resets:i+2})
  }
})

test('a slow crossing remains flyable from every hoop with delayed Direct + Manual controls',()=>{
  for(const [i,gate] of gates.entries()){
    const r=new OrbitRace({solo:true}),p=r.player
    until(r,c=>c.s>=gate.s-2)
    r.assist=false
    const scale=12.01/p.speed
    p.s=gate.s-.03
    p.vx*=scale;p.vz*=scale;p.vertical*=scale
    p.speed=12.01
    r.tick(dt)
    const scored=p.speed
    assert.ok(r.recover())
    checkRetry(p,i+1)
    assert.ok(p.speed<=scored&&p.speed<12.02)
    // Read the flight instruments every 150 ms with another 150 ms of
    // input delay, as in the uninterrupted Direct lap.
    let input=full
    const queue=[]
    for(let tick=0;tick<40/dt&&p.air;tick++){
      if(tick%18===0){
        const {steer,pitch,brake,coast}=burnCue(p)
        input={steer,pitch,brake:+brake,throttle:+(!coast&&!brake)}
      }
      queue.push(input)
      r.tick(dt,queue.length>18?queue.shift():full)
    }
    assert.ok(!p.air&&p.s>=touchdown&&p.resets===1&&!p.aided,'gate '+(i+1))
  }
})

test('a retry ghosts only the recovering car and leaves the rival’s checkpoint intact',()=>{
  const r=new OrbitRace(),[p,q]=r.cars
  until(r,c=>c.gates===1&&q.gates===1)
  assert.ok(r.recover())
  checkRetry(p,1)
  Object.assign(q,{x:p.x,y:p.y,s:p.s+2,vz:p.vz+20})
  const vz=p.vz
  r.contacts()
  assert.equal(p.vz,vz)
  assert.ok(!p.impact&&!q.impact&&!q.ghost)
  p.ghost=0
  r.contacts()
  assert.ok(p.impact&&q.impact)
  r.reset(q,'Retry')
  assert.ok(q.air&&q.gates===1&&q.ghost&&!p.ghost&&q.x!==p.x)
})

function inbound(change={},approach='manual'){
  const r=new OrbitRace({solo:true,assist:false,approach})
  r.countdown=0
  Object.assign(r.player,{air:true,canopy:1,jets:1,deploy:1,gates:3,
    s:dock-.02,y:3,speed:52,vz:52},change)
  return r
}

test('only the pilot can correct a marginal arrival in Manual or Cues',()=>{
  for(const [state,correction] of [
    [{vz:18},{throttle:1}],
    [{vertical:-8,y:6},{pitch:1}],
    [{vx:9},{steer:1}]
  ]){
    const manual=inbound(state),cues=inbound(state,'cues')
    for(const r of [manual,cues]){
      r.tick(dt)
      assert.ok(r.player.s>dock&&!r.player.capture&&!r.player.resets)
      until(r,c=>c.capture,correction,.3)
      assert.ok(r.player.s<=dock+dockLimits.window)
      until(r,c=>!c.air)
      assert.ok(!r.player.resets&&r.player.s>=touchdown)
    }
    assert.deepEqual(manual.player,cues.player)
    const coast=inbound(state)
    until(coast,c=>c.resets===1,{},.65)
    assert.ok(!coast.player.capture)
  }
})

test('one specific reason per miss, and no docking after a skipped final hoop',()=>{
  for(const [state,message] of [
    [{vz:105,vx:12},'Drifting left'],[{vz:14},'Too slow'],[{vx:12},'Drifting left'],
    [{vx:-12},'Drifting right'],[{x:10},'Right of deck'],[{x:-10},'Left of deck'],
    [{y:10},'Too high'],[{y:-2},'Too low'],[{vertical:-11},'Descending too fast'],
    [{vertical:11},'Climbing too fast'],[{heading:.5},'Nose right'],
    [{heading:-.5},'Nose left'],[{gates:2},'Missed gate 3']
  ]){
    const r=inbound(state)
    r.tick(dt)
    assert.equal(r.message,message)
    assert.ok(!r.player.capture&&r.player.resets===1)
  }
})

test('a full-speed climb is corrected one centimetre either side of the cutoff in one tick',()=>{
  const end=dock+dockLimits.window
  const vz=105,vertical=7.06,correction=vz*(vertical-dockLimits.maxVertical)/15
  for(const side of [-1,1]){
    const r=inbound({s:end-correction+side*.01,vz,vertical})
    r.tick(dt,{pitch:-1})
    assert.equal(r.player.capture,side<0)
    if(side>0)assert.equal(r.message,'Climbing too fast')
    else{
      const end=captureEnd(r.player)
      until(r,c=>!c.air)
      near(r.player.s,end,1)
      near(r.player.speed,vz,.01)
    }
  }
})

test('late capture still leaves room to arrest outward drift and settle on the deck',()=>{
  for(const vz of [20.1,52,65.9,83.33,105]){
    const r=inbound({s:dock+dockLimits.window-.6,vz,vx:-7.9,x:7.9,y:6.9,vertical:6.9})
    r.tick(dt)
    assert.ok(r.player.capture)
    const end=captureEnd(r.player),entry=r.player.vz
    let height
    until(r,p=>{
      assert.ok(p.x<9&&p.x>4&&p.y>=0)
      if(p.air)height=p.y
      return !p.air
    },{},3)
    assert.ok(height<.02)
    near(r.player.s,end,1)
    near(r.player.speed,entry)
    assert.ok(r.player.impact<.3&&!r.player.resets)
  }
})

test('both ends of the capture window carry race speed through wheel contact and replay',()=>{
  for(const mode of ['manual','cues']){
    for(const position of [-.02,dockLimits.window-.02]){
      let previous=Infinity
      for(const kmh of [187,237,238,300,378]){
        const vz=kmh/3.6
        const r=inbound({s:dock+position,vz,speed:vz},mode)
        const p=r.player,tape=new FlightReplay()
        r.tick(dt)
        assert.ok(p.capture&&!p.resets)
        const forward=p.vz,end=captureEnd(p)
        until(r,c=>{
          tape.record(r)
          if(c.capture){
            near(c.vz,forward)
            near(c.longG,0)
          }
          return !c.air
        },full,2)
        const contact=r.time
        near(p.speed,forward)
        near(p.s,end,1)
        assert.ok(!p.resets&&p.s<dock+133)
        if(kmh===378)assert.equal(p.gear,8)
        // Check the whole transition. The road speed limiter must not
        // discard flight speed, and the engine should be in a valid gear.
        for(let tick=0;tick<10;tick++){
          const speed=p.speed
          r.tick(dt,full)
          tape.record(r)
          assert.ok(Math.abs(speed-p.speed)<.35&&p.rpm<=1)
        }
        for(let i=1;i<=10;i++){
          const locked=tape.at(contact-dt*i).player
          assert.ok(locked.capture&&locked.air)
          assert.equal(locked.vz,forward)
        }
        const last=tape.at(contact-dt*.25).player
        assert.ok(last.capture&&last.air&&last.y<.02)
        near(last.vz,forward)
        near(captureEnd(last),end)
        assert.equal(tape.at(contact).player.vz,0)
        until(r,c=>c.s>=dock+260,full,6)
        // Compare interpolated times at a common point before Turn 1.
        const time=r.time-(p.s-dock-260)/p.speed
        assert.ok(time<previous,kmh+' km/h should improve arrival time')
        previous=time
      }
    }
  }
})

test('parallel pilots lock onto separate rails with the same forward speed',()=>{
  const r=new OrbitRace({assist:false})
  r.countdown=0
  const [a,b]=r.cars
  for(const [car,x] of [[a,-4.2],[b,4.2]]){
    Object.assign(car,{s:dock-.02,x,y:4,air:true,gates:3,speed:105,vz:105,canopy:1,jets:1})
  }
  r.tick(dt)
  assert.ok(a.capture&&b.capture)
  until(r,()=>{
    assert.ok(b.x-a.x>8)
    return !a.air&&!b.air
  },{},2)
  near(a.speed,105,.01)
  near(b.speed,105,.3)
  assert.ok(!a.resets&&!b.resets)
})

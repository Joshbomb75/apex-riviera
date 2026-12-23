import test from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {planOpponent} from '../src/racecraft.js'
import {Benchmark} from '../src/benchmark.js'
import {trackLimits} from '../src/stewards.js'

const idle={throttle:0,steer:0,brake:0,assist:false}
const azur=createTrack(null,'azur')
function start(track=azur,wet=false,count=1,tail=0){
  const s=new Session(track,false,wet,3,count,tail)
  s.countdown=0
  s.race.time=5
  s.player.s=210
  return s
}

// Centre a standing car at the rail, accounting for its rotated corners.
function brace(s,c,angle,behind=310){
  const yaw=angle*Math.PI/180
  const width=2.71*Math.abs(Math.sin(yaw))+1.015*Math.abs(Math.cos(yaw))
  const x=Math.sign(angle)*(s.race.wall+1.015-width)
  Object.assign(c,{yaw,heading:yaw,x,lane:x,s:s.finish-behind})
}

function drive(s,seconds){
  const field=s.race.cars.slice(1),reverse=new Set()
  // The barrier sets contactRecovery too. Observe only pair resolution.
  const contact=s.race.contact
  s.race.contact=function(a,b){
    const as=a.s,ax=a.x,bs=b.s,bx=b.x
    const changed=contact.call(this,a,b)
    assert.ok(a.s===as&&a.x===ax&&b.s===bs&&b.x===bx,'car-to-car contact')
    return changed
  }
  for(let k=0;k<seconds*120;k++){
    const before=field.map(c=>[c.s,c.gear,c.speed])
    s.tick(idle)
    for(const c of field){
      const [old,gear,v]=before[c.id-1]
      if(c.gear*gear<0)assert.ok(v<=.25)
      if(c.gear<0){
        reverse.add(c)
        assert.ok(c.speed<=8&&!c.drs&&!c.deploying)
      }
      assert.ok(Math.abs(c.s-old)<1.1)
      if(old<s.finish&&c.s>=s.finish){
        const raw=s.race.time-step*(c.s-s.finish)/(c.s-old)
        assert.ok(Math.abs(raw-s.rawTime(c))<1e-8)
        assert.equal(s.results.get(c),s.rawTime(c)+s.finishPenalty(c))
      }
    }
  }
  s.race.contact=contact
  for(const c of field)assert.ok(s.results.has(c),'missing arrival '+c.id)
  return reverse
}

test('a real grid incident sends the first rival back to the race under its own power',()=>{
  const s=new Session(azur),pilot=new Benchmark(),sound={beep(){}}
  const rival=s.race.cars[1]
  let turn=0,firstTouch=0,braced=0,backing=0
  for(let tick=1;tick<=30*120;tick++){
    const cmd=pilot.control(s)
    if(!turn&&s.player.s>=azur.turns[0].start-185)turn=tick
    s.tick(turn&&tick<turn+150?{...idle,steer:-1,throttle:1}:cmd,sound)
    if(rival.contactRecovery)firstTouch||=tick
    if(rival.speed<.08&&rival.x>6&&rival.yaw>.75)braced||=tick
    if(rival.gear<0){
      backing||=tick
      assert.ok(!rival.impact||rival.impact<.001)
    }
  }
  assert.ok(turn>0&&turn<firstTouch&&firstTouch<braced&&braced+60<backing)
  assert.ok(rival.gear>0&&rival.s>400&&rival.speed>10)
})

test('a pinned rival lets both followers through on the same clock',()=>{
  for(const wet of [true,false])for(const side of [-1,1]){
    const s=start(azur,wet,3),[,c,b,d]=s.race.cars
    Object.assign(c,{s:s.finish-310,x:side*5,yaw:side*1.15,heading:side*1.15})
    Object.assign(b,{s:c.s-16,x:side*3})
    Object.assign(d,{s:c.s-32,x:-side*3})
    assert.deepEqual([...drive(s,20)],[c])
    assert.ok(s.rawTime(b)<s.rawTime(c)&&s.rawTime(d)<s.rawTime(c))
  }
})

test('near tail-first incidents clear from rest, including two at one wall',()=>{
  for(const angle of [-179,-170,165,178]){
    const s=start(azur,angle<0),c=s.race.cars[1]
    brace(s,c,angle)
    assert.ok(drive(s,25).has(c))
  }
  for(const side of [-1,1])for(const [gap,angle] of [[-19,150],[19,150],[6,35],[-6,56],[8,42]]){
    const s=start(azur,false,2),[,a,b]=s.race.cars
    brace(s,a,side*angle)
    brace(s,b,side*angle,310+gap)
    assert.equal(drive(s,28).size,2)
  }
})

test('opposite rails leave room for one short reverse arc at a time',()=>{
  for(const wet of [false,true]){
    const s=start(azur,wet,2),[,a,b]=s.race.cars
    brace(s,a,150)
    brace(s,b,-150)
    const tick=s.tick
    s.tick=function(input){
      tick.call(this,input)
      assert.ok(a.gear>0||b.gear>0)
    }
    assert.equal(drive(s,30).size,2)
  }
})

test('a short stop at the rail is not a stranded car',()=>{
  const s=start(),c=s.race.cars[1]
  brace(s,c,56)
  for(let tick=0;tick<54;tick++)s.tick(idle)
  assert.equal(c.gear,1)
  Object.assign(c,{x:0,yaw:0,heading:0})
  for(let tick=0;tick<360;tick++){
    s.tick(idle)
    assert.ok(c.gear>0)
  }
  assert.ok(c.speed>10)
})

test('a stopped player blocks the path across a lap seam and braking interrupts reverse',()=>{
  for(const late of [false,true]){
    const s=start(),[p,c]=s.race.cars
    brace(s,c,late?56:150)
    const station=c.s
    if(late){
      for(let i=0;i<146;i++)s.tick(idle)
      assert.ok(c.gear<0&&c.speed>1)
    }
    p.s=station+(late?-6.6:6.5)-azur.length
    p.x=c.x-(late?3.3:0)
    for(let i=0;i<600;i++){
      s.tick(idle)
      assert.equal(c.gear,late?-1:1)
      assert.equal(c.contactRecovery,0)
    }
    assert.ok(c.speed<.01)
    p.s=210
    assert.ok(drive(s,20).has(c))
  }
})

test('one feasible passing side when a rival stops across the middle in reverse',()=>{
  for(const side of [-1,1])for(const offset of [.8,1,1.4]){
    const s=start(azur,false,2),r=s.race,[p,c,b]=r.cars
    p.s=530
    Object.assign(c,{s:s.finish-250,x:side*offset,yaw:side*1.6,gear:-1,beta:-Math.PI,
      heading:side*1.6-Math.PI,escape:{still:.6,stop:true,clear:0,distance:4,time:1}})
    Object.assign(b,{s:c.s-45,x:side*5.4,lane:side*5.4,speed:35,gear:2})
    planOpponent(r,b,step)
    assert.ok((b.lane-c.x)*side>4)
    for(let i=0;i<350&&b.s<c.s+6;i++){
      s.tick(idle)
      assert.equal(b.contactRecovery,0)
      if(Math.abs(c.s-b.s)<4)assert.ok((b.x-c.x)*side>4)
    }
    assert.ok(b.s>c.s+5)
  }
})

test('do not cut across a parked driver to pass on the preferred side',()=>{
  for(const side of [-1,1])for(const late of [false,true]){
    const track=createTrack(null,'dune'),s=start(track,true,2),[p,c,b]=s.race.cars
    p.x=side*2.5
    Object.assign(c,{x:side*4.88,lane:side*4.88,s:s.finish-2-(late?0:track.length),speed:82,gear:7})
    Object.assign(b,{x:side*1.25,lane:side*1.25,s:c.s+13,speed:80,gear:7})
    let passed=false
    for(let i=0;i<600;i++){
      s.tick(idle)
      assert.ok(!c.contactRecovery&&!b.contactRecovery&&!p.contactRecovery)
      if(s.race.gap(c,p)<0)passed=true
    }
    assert.ok(passed)
    assert.equal(s.results.has(c),late)
  }
})

function absent(near,wet,x=14.5){
  const s=start(azur,wet),r=s.race,[p,c]=r.cars
  brace(s,c,170,12)
  Object.assign(p,{pitting:true,pitPhase:'',s:near?s.finish:s.finish-300,speed:0,x})
  const trace=[]
  for(let i=0;i<1200;i++){
    r.step(step,idle)
    r.surface.step(r.cars,step)
    trackLimits(s,step)
    trace.push([c.s,c.x,c.gear,c.escape?.limit])
    if(c.s>=s.finish)break
  }
  return trace
}

test('a classified player cannot change the reverse arc before engagement',()=>{
  for(const wet of [true,false]){
    const clear=absent(false,wet)
    assert.ok(clear.some(q=>q[2]<0))
    assert.ok(clear.length<1200)
    assert.deepEqual(absent(true,wet),clear)
    assert.deepEqual(absent(true,wet,0),clear)
  }
})

test('a tail-first crossing counts once and a late review copies the live manoeuvre',()=>{
  const first=start(),rear=first.race.cars[1]
  brace(first,rear,150,1)
  while(!first.results.has(rear)&&first.race.time<10)first.tick(idle)
  assert.ok(first.results.has(rear)&&rear.gear<0)
  const stamp=first.rawTime(rear)
  for(let i=0;i<900;i++)first.tick(idle)
  assert.equal(first.rawTime(rear),stamp)
  for(const wet of [false,true]){
    const s=start(azur,wet,1,15),r=s.race,[p,c]=r.cars
    brace(s,c,56,12)
    for(let i=0;i<145;i++)s.tick(idle)
    assert.ok(c.gear<0)
    Object.assign(p,{s:s.finish-.1,x:0,gear:4,speed:41})
    s.tick(idle)
    assert.ok(s.pendingResults&&c.gear<0)
    const frozen=structuredClone([r.time,r.cars,r.touches,r.surface])
    for(let i=0;!s.advanceResults();i++)assert.ok(i<1000)
    assert.deepEqual(structuredClone([r.time,r.cars,r.touches,r.surface]),frozen)
    assert.ok(s.rawTime(c)>s.rawTime(p))
    // Independently advance the actual driver with a fully absent player.
    Object.assign(p,{pitting:true,pitPhase:'',speed:0,x:14.5})
    let crossed=null
    for(let i=0;i<1800;i++){
      const prev=c.s
      r.step(step,idle)
      r.surface.step(r.cars,step)
      trackLimits(s,step)
      if(c.s>=s.finish){crossed=r.time-step*(c.s-s.finish)/(c.s-prev);break}
    }
    assert.ok(crossed!==null&&Math.abs(s.rawTime(c)-crossed)<1e-8)
  }
})

// Pit cars are outside Race.contact until release. Check the oriented
// bodies directly, including the last tick before control returns.
function clearAtMerge(r,a,b){
  const d=r.gap(a,b),k=r.track.curvature(a.s+d/2)
  const ds=d*(1-k*(a.x+b.x)/2),dx=b.x-a.x
  const u=a.yaw-k*d/2,v=b.yaw+k*d/2
  const reach=t=>2.71*Math.abs(Math.cos(t))+1.015*Math.abs(Math.sin(t))
  return [u,v,u+Math.PI/2,v+Math.PI/2].some(t=>
    Math.abs(ds*Math.cos(t)+dx*Math.sin(t))>reach(u-t)+reach(v-t))
}

test('the pit car waits clear of an active recovery and leaves on the same lap',()=>{
  for(const [id,wet,station,angle,z] of [
    ['azur',false,122,165,60],['summit',true,119,165,60],
    ['dune',false,122,165,74],['azur',false,134,175,70.1],
    ['azur',false,122,-165,60]
  ]){
    const track=createTrack(null,id),length=track.length
    const s=start(track,wet),r=s.race,p=s.player
    r.time=49
    s.start=0
    Object.assign(p,{s:length-165.1,speed:60,gear:4,x:0})
    p.wear.fill(.58)
    r.cars[1].s=210
    assert.ok(s.requestPit())
    for(let i=0;i<3600&&p.s<length+z;i++)s.tick({...idle,assist:true})
    assert.ok(p.pitting&&p.pitServiced&&p.s>=length+z)
    // Stage only the stranded driver. The real pit controller keeps
    // ownership of all steering, timing and throttle until release.
    const c=r.cars[1]=start(track,wet).race.cars[1]
    brace(s,c,angle,s.finish-length-station)
    let waited=false,reversed=false,clear=false
    const original=r.contact
    r.contact=function(a,b){
      const x=a.x,y=b.x,sa=a.s,sb=b.s
      const result=original.call(this,a,b)
      assert.ok(a.x===x&&b.x===y&&a.s===sa&&b.s===sb,'contact during departure')
      return result
    }
    for(let k=0;k<2400;k++){
      const v=p.speed
      s.tick({...idle,assist:true,throttle:1})
      if(p.pitting){
        assert.ok(clearAtMerge(r,p,c),'overlap under automatic control')
        assert.ok(v-p.speed<=24*step+1e-6)
        if(p.pitWaiting)waited=true
      }
      if(c.gear<0)reversed=true
      if(!p.pitting&&p.s>length+170&&c.s>length+station+35&&c.speed>10){
        clear=true
        break
      }
    }
    assert.ok(clear&&reversed,id+' did not clear')
    assert.equal(waited,angle>0)
    assert.equal(p.stops,1)
    assert.equal(s.completedLaps,1)
    assert.equal(s.lapValid[0],false)
  }
})

test('a blocked turn or a completed turn at the back of a queue cannot reserve the exit forever',()=>{
  for(const [at,angle,x,gap,delayed] of [
    [122,-165,-5,8,false],[122,-165,-5,8,true],
    [82,165,5,8,false],[141,165,1,13,false]
  ]){
    const s=start(azur,false,2),r=s.race,[p,b,c]=r.cars,L=azur.length
    s.start=1
    r.time=65
    Object.assign(p,{s:L+at+(delayed?200:gap),x,lane:x})
    Object.assign(b,{s:L+60,x:12,speed:60/3.6,pitting:true,pitPhase:'exit',
      pitBase:L,pitServiced:true,pitDecel:12})
    brace(s,c,angle,s.finish-L-at)
    let reverse=false
    for(let k=1;k<=2500&&b.pitting;k++){
      if(k===105&&delayed)p.s=L+at+gap
      s.tick(idle)
      if(c.gear<0)reverse=true
      if(b.pitting)assert.ok(clearAtMerge(r,b,c)&&clearAtMerge(r,b,p))
    }
    if(delayed||x===1)assert.ok(reverse)
    assert.ok(!b.pitting&&b.s>=L+128,'exit failed to reopen')
  }
})

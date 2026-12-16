import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Session,step} from '../src/session.js'
import {createTrack} from '../src/track.js'
import {resetTyres,inertia} from '../src/tyres.js'
import {Race} from '../src/physics.js'
import {Recorder} from '../src/film.js'
import {contacts} from '../src/audio.js'
import {strikeBarrier} from '../src/barrier.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'

const {abs,max,min}=Math
const clamp=(v,a=0,b=1)=>max(a,min(b,v))
const straight={width:14,length:3000,curvature:()=>0}
const coast={steer:0,brake:0,throttle:.22}

test('a glancing hit rebounds, rotates over time and settles without spinning',()=>{
  for(const side of [-1,1])for(const angle of [.07,.10,.18,.28]){
    const race=new Race(straight,0), p=race.cars[0]
    Object.assign(p,{s:12,x:3*side,speed:58,gear:4,yaw:side*angle,heading:side*angle})
    resetTyres(p)
    let hit=0, strongest=0
    for(let i=0;i<4/step;i++){
      const oldYaw=p.yaw,oldSpeed=p.speed
      race.step(step,coast)
      if(!hit && p.wallTimer){
        assert.ok(p.speed<oldSpeed && p.heading*side<0)
        assert.ok(p.yawRate*side<0 && abs(oldYaw-p.yaw)<.005)
        hit=i
      }
      strongest=max(strongest,p.impact)
      if(hit && i-hit>1.5/step)break
    }
    assert.ok(hit && strongest>.18 && abs(p.yaw)<.2 && p.speed>30)
    assert.ok(p.x*side<7 && p.x*side>0 && abs(p.yawRate)<.1)
  }
})

test('a turning corner cannot extract kinetic energy from a barrier',()=>{
  for(const side of [-1,1])for(const yaw of [-2.1,-.7,-.08,0,.02,.08,.7,1.57,2.1]){
    for(const yawRate of [-2,0,2])for(const heading of [-.3,-.02,.02,.3,1.4]){
      const car={yaw,yawRate,heading,speed:52,wallTimer:0,impact:0,scrape:0}
      const energy=()=>car.speed**2+inertia*car.yawRate**2
      const before=energy()
      strikeBarrier({},car,side,step)
      assert.ok(energy()<=before+1e-8 && car.yaw===yaw)
    }
  }
})

test('loaded contact costs speed, fades after release and replays on the right side',()=>{
  const race=new Race(straight,0),p=race.cars[0]
  const film=new Recorder(race)
  Object.assign(p,{x:race.wall,heading:.012,yaw:.012,speed:55})
  strikeBarrier(race,p,1,step)
  const first=55-p.speed
  assert.ok(first<.5)
  p.heading=.012
  strikeBarrier(race,p,1,step)
  assert.ok(55-first-p.speed>first)
  race.time=4*step
  film.record(race,true)
  const replay=film.at(film.end).cars[0]
  assert.ok(replay.scrape>.9 && contacts(replay).pan>.6)
  assert.ok(contacts(replay).joint>contacts({...replay,scrape:0}).joint)
  assert.equal(contacts({...replay,speed:0}).scrape,0)
  p.x=0
  for(let i=0;i<60;i++)race.step(step,coast)
  assert.equal(p.scrape,0)
  p.scrape=1
  assert.ok(race.recover() && p.scrape===0)
})

// Time from the same braking marker to 10 m before the following corner.
// Only send wheel and pedal commands after placing the car. The second
// driver holds the throttle down, aims just outside the barrier, then
// returns to the same controller after two or more glancing contacts.
function sector(track,n,wet,assist,damage,ride) {
  const session=new Session(track,false,wet,3,0)
  const {race,player:p}=session
  session.countdown=0
  if(damage)race.enableDamage()
  assert.equal(race.damageEnabled,damage)
  const {start,end,dir}=track.turns[n]
  const finish=track.turns[n+1].start-10
  Object.assign(p,{s:start-95,x:-dir*4,speed:wet?57:71,gear:wet?5:6})
  resetTyres(p)
  let touches=0,contact=0,firstAngle,brake=0,before
  const {steeringLock,peakBraking}=race.tyres
  while(p.s<finish && race.time<24){
    const {s,speed:v,x,heading}=p
    const attack=ride && contact<.45
    const aim=attack?-dir*(s<start-40?4:8.95):0
    const look=max(13,.47*v)
    const turn=track.curvature(s+.11*v)
    const command=turn/(1-x*turn)+2*(aim-x)/look**2-2.25*heading/look
    const counter=assist?0:3.6*(p.beta-2.5*turn)+.45*(p.yawRate-turn*v)
    const steer=clamp(command/steeringLock(v)-counter,-1,1)
    const target=.91*race.speedLimit(s)
    const next=.91*race.speedLimit(s+3)
    const accel=(target-v)*3+(next**2-target**2)/6+.001*v*v
    const prev=p.wallTimer
    before=s
    session.tick({assist,wheel:true,steer,throttle:attack?1:clamp(accel/10),
      brake:attack?0:clamp(-accel/peakBraking(v))})
    if(p.wallTimer>prev){
      if(!touches) {
        firstAngle=abs(heading)*180/Math.PI
        assert.ok(p.s>=start && p.s<=end,'initial contact must be within the bend')
      }
      touches++
    }
    if(p.wallTimer)contact+=step
    brake=max(brake,p.brake)
  }
  assert.ok(p.s>=finish,'both runs must complete the next straight')
  if(ride)assert.ok(touches>=2 && firstAngle<8 && contact>=.45)
  else assert.ok(!touches && brake>.2 && !p.warnings)
  return race.time-step*(p.s-finish)/(p.s-before)
}

for(const [id,n] of [['azur',0],['summit',1],['dune',4]]){
  const track=createTrack(null,id)
  test(track.name+' T'+(n+1)+' · clean braking beats a shallow wall ride before penalties',t=>{
    for(const wet of [false,true])for(const assist of [false,true])for(const damage of [false,true]){
      const run=ride=>sector(track,n,wet,assist,damage,ride)
      const clean=run(false),ride=run(true)
      t.diagnostic([wet?'wet':'dry',assist?'assisted':'aids off',damage?'damage':'no damage',
        clean.toFixed(3),ride.toFixed(3),'+'+(ride-clean).toFixed(3)+' s'].join(' / '))
      assert.ok(clean<ride)
    }
  })
}

// Hold a real driving command from rest, then add lock at two seconds.
// Stop at first contact on tyres. A reset, takeoff, or clipping the car
// against a feature of the flying or diving course cannot count as a hit.
const roadStarts=['azur','summit','dune'].map(id=>createTrack(null,id))
const events={canyon:CanyonRace,fjord:CanyonRace,orbit:OrbitRace,dive:DiveRace}
const devices={keyboard:{digital:true},stick:{digital:false},wheel:{digital:false,wheel:true}}
function departure(course,wet,device,assist,command) {
  const Type=events[course]
  const race=Type?new Type({course,wet,solo:true,assist:true}):new Session(course,true,wet)
  const world=race.road??race.race
  const car=world.cars[0]
  assert.equal(world.cars.length,1)
  race.countdown=0
  const input={...devices[device],manual:false,abs:true,tc:true,assist,throttle:1,brake:0}
  let peak=0,initial,releaseStep=0
  for(let i=0;i<720;i++){
    if(i===240)initial=car.x
    input.steer=i>=240?command(i-240):0
    const prior=car.steer
    if(Type)race.tick(step,input)
    else race.tick(input)
    if(i>=240)peak=max(peak,abs(car.x-initial))
    if(i>240&&!input.steer)releaseStep=max(releaseStep,abs(car.steer-prior))
    if(car.wallTimer>0||race.player.air||race.player.resets)break
  }
  assert.ok(!car.manual&&car.absEnabled&&car.tcEnabled)
  assert.equal(car.stability,assist)
  if(Type)assert.ok(race.assist&&!race.player.resets&&!race.player.air)
  return {car,peak,releaseStep}
}

for(const device of Object.keys(devices)){
  test(device+' · held steering reaches both barriers on all seven grids with and without help',()=>{
    const misses=[]
    for(const course of [...roadStarts,...Object.keys(events)]){
      for(const wet of [false,true])for(const side of [-1,1])for(const assist of [false,true]){
        const {car}=departure(course,wet,device,assist,()=>side)
        if(!(car.wallTimer>0&&side*car.x>6))misses.push([course.id??course,wet,side,assist])
      }
    }
    assert.deepEqual(misses,[])
  })
}

// Port Azur T1. Repeat the same marker approaches at the same speed
// with and without help. The tyre state is fresh at the rolling start.
function approach(track,wet,assist,marker,pedal=1,turn=null){
  const s=new Session(track,true,wet),p=s.player,start=track.turns[0].start
  Object.assign(p,{s:start-180,x:0,speed:wet?57:71,gear:wet?5:6})
  resetTyres(p)
  s.countdown=0
  let peak=0,added=0,cut=0,atTurn,applied,requested
  for(let i=0;i<1800;i++){
    const distance=start-p.s
    const brake=marker!=null&&distance<=marker?1:0
    const throttle=brake?0:distance<=100?pedal:1
    const steer=+(turn!=null&&distance<=turn)
    if(brake)requested??=distance
    s.tick({assist,throttle,brake,steer,abs:true,tc:true,digital:true})
    if(p.brake>.01)applied??=start-p.s
    if(!brake)peak=max(peak,p.brake)
    cut+=max(0,throttle-p.throttle)*step
    added+=max(0,p.brake-brake)*step
    if(p.s>=start)atTurn??=p.speed
    if(p.speed<=.25||p.wallTimer||p.s>track.turns[0].end)break
  }
  return {peak,added,cut,applied,requested,atTurn,stop:p.speed<=.25,wall:p.wallTimer>0,end:p.s-start}
}

for(const wet of [false,true]){
  const track=roadStarts[0],name='Port Azur T1 '+(wet?'wet':'dry')
  test(name+' · early and late braking keep the selected stop distinct',t=>{
    for(const marker of [155,60]){
      const help=approach(track,wet,true,marker)
      const free=approach(track,wet,false,marker)
      t.diagnostic(JSON.stringify({marker,help,free}))
      assert.equal(free.peak,0)
      assert.ok(help.stop&&!help.wall)
      assert.ok(abs(help.requested-marker)<1)
      if(marker===155){
        assert.equal(help.peak,0)
        assert.ok(abs(help.end-free.end)<.01&&help.end< -70&&free.stop)
      }else{
        assert.ok(help.end>30&&help.end<36)
        if(wet){
          assert.ok(free.wall&&!free.stop)
          assert.ok(help.applied>marker&&help.peak>0&&help.peak<.31)
        }else assert.ok(free.stop&&help.peak===0)
      }
    }
  })
  test(name+' · lighter automatic braking helps a missed turn without driving it for you',t=>{
    for(const pedal of [1,.5,0]){
      const help=approach(track,wet,true,null,pedal)
      const free=approach(track,wet,false,null,pedal)
      t.diagnostic(JSON.stringify({pedal,help,free}))
      // Before tuning, simply holding W produced peaks of .906 and
      // .848. Integrated pressure was .704 and .966 seconds at full force.
      assert.ok(help.peak>.2&&help.peak<.63)
      assert.ok(help.added>0&&help.added<(wet?.87:.61))
      assert.ok(help.atTurn<free.atTurn-6)
      assert.equal(free.peak,0)
      assert.ok(help.wall&&free.wall&&help.end>free.end+15)
      if(pedal)assert.ok(help.cut>free.cut)
    }
    for(const marker of [10,-20]){
      const run=approach(track,wet,true,null,1,marker)
      assert.ok(!run.wall&&!run.stop&&run.end>track.turns[0].end-track.turns[0].start)
    }
  })
}

test('adding pedal pressure at the same speed never reduces assistance plus driver braking',()=>{
  for(const wet of [false,true]){
    let previous=0
    for(let i=0;i<=20;i++){
      const track=roadStarts[0],s=new Session(track,true,wet),p=s.player
      Object.assign(p,{s:track.turns[0].start-12,x:0,speed:wet?51:66,gear:5})
      resetTyres(p)
      s.countdown=0
      s.tick({assist:true,steer:0,throttle:0,brake:i/20})
      assert.ok(p.brake>=previous&&p.brake>0)
      previous=p.brake
    }
  }
})

test('a quarter-second correction with assistance settles clear of the wall',()=>{
  for(const course of [...roadStarts,...Object.keys(events)]){
    for(const device of Object.keys(devices))for(const side of [-1,1])for(const wet of [false,true]){
      const {car,peak,releaseStep}=departure(course,wet,device,true,i=>i<30?side:0)
      assert.ok(!car.wallTimer&&peak>.4&&peak<3)
      assert.ok(abs(car.heading)<.02)
      // The rack must unwind smoothly from a sudden release. Before
      // tuning, the largest 120 Hz road-wheel steps were 1.97 degrees
      // for keys or stick and 3.73 for the faster wheel response.
      const degrees=releaseStep*180/Math.PI
      assert.ok(degrees>0&&degrees<(device==='wheel'?4:2.1))
    }
  }
})

test('a small stick correction cannot pre-load full steering on a pad, key or wheel',()=>{
  for(const [course,Type] of Object.entries(events))for(const device of Object.values(devices)){
    function handover(amount){
      const r=new Type({solo:true,course,assist:true}),d=r.road.cars[0]
      const input={assist:true,throttle:1,brake:0}
      r.countdown=0
      for(let tick=0;tick<120;tick++)r.tick(step,{...input,steer:amount})
      const states=[]
      for(let tick=0;tick<90;tick++){
        r.tick(step,{...input,...device,steer:+(tick<22)})
        states.push([d.x,d.steer])
      }
      assert.ok(!d.wallTimer)
      return states
    }
    const a=handover(.2),b=handover(.20001)
    for(const [i,[x,steer]] of a.entries()){
      assert.ok(abs(x-b[i][0])<.01&&abs(steer-b[i][1])<.001)
    }
  }
})

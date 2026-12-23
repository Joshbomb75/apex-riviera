import test from 'node:test'
import assert from 'node:assert/strict'
import {sector} from './pavement-scenes.mjs'
import {DiveRace,diveCue} from '../src/dive/race.js'
import {distance,reference,sample,gates,split,merge,length,launch,landing,hairpin,waterOut} from '../src/dive/course.js'

const dt=1/120,full={throttle:1},lower={throttle:1,pitch:-1}
function lapInput(c,route){
  return route===2&&c.air&&c.gates===0?lower:full
}

// Interpolate both crossings inside a physics tick. Finish on the same
// shared plane whichever way the car travels around the ice shelf.
function passage(route,solo){
  const r=new DiveRace({solo}),p=r.player
  let start,finish
  for(let i=0;i<50/dt&&finish===undefined;i++){
    const s=p.s
    r.tick(dt,lapInput(p,route))
    const timeAt=plane=>r.time-(p.s-plane)*dt/(p.s-s)
    if(s<split&&p.s>=split)start=timeAt(split)
    if(s<merge&&p.s>=merge)finish=timeAt(merge)
  }
  assert.equal(p.route,route)
  assert.equal(p.gates,3)
  assert.equal(p.resets,0)
  assert.ok(finish>start)
  return finish-start
}

test('The tighter Ice Slot wins in clear water while the current pays off behind a defender',()=>{
  const shallow=passage(1,true),deep=passage(2,true)
  const blocked=passage(1,false),passing=passage(2,false)
  assert.ok(shallow<deep&&deep-shallow<.5)
  assert.ok(blocked-passing>.25)
})

test('Assisted route requests survive release, change before Gate 1 and lock at crossing',()=>{
  const r=new DiveRace({solo:true,assist:true}),p=r.player
  for(let i=0;i<30/dt&&!p.air;i++)r.tick(dt,full)
  assert.ok(p.air&&p.s<split)
  assert.equal(p.selection,0)
  r.tick(dt,lower)
  for(let i=0;i<60;i++)r.tick(dt,full)
  assert.equal(p.selection,2)
  r.tick(dt,{throttle:1,pitch:1})
  for(let i=0;i<60;i++)r.tick(dt,full)
  assert.equal(p.selection,1)
  assert.equal(p.route,0)
  for(let i=0;i<10/dt&&!p.gates;i++)r.tick(dt,full)
  assert.equal(p.gates,1)
  assert.equal(p.route,1)
  r.tick(dt,lower)
  assert.equal(p.route,1)
  assert.equal(p.resets,0)
})

test('A late correction cue cannot accidentally request the deep fork',()=>{
  const r=new DiveRace({solo:true,assist:false}),p=r.player,queue=[]
  let input=full
  // Update the instrument reading at 5 Hz, with 400 ms of reaction lag.
  // The car used to dip slightly too far while entering the first gate.
  for(let i=0;i<24/dt&&!p.gates;i++){
    if(i%24===0)input={throttle:1,pitch:diveCue(p).pitch}
    queue.push(input)
    r.tick(dt,queue.length>48?queue.shift():full)
  }
  assert.equal(p.route,1)
  assert.equal(p.resets,0)
})

for(const route of [1,2]){
  test('Three-lap five-car race via '+(route===1?'Ice Slot':'Current Channel'),()=>{
    const r=new DiveRace({laps:3,wet:route===2}),p=r.player
    const choices=r.cars.map(()=>[]),emerged=r.cars.map(()=>0)
    let alongside=false
    assert.equal(r.position,5)
    for(let i=0;i<240/dt&&r.finishTime===null;i++){
      r.tick(dt,lapInput(p,route))
      for(const c of r.cars){
        const s=distance(c.s)
        if(c.air){
          assert.ok(s>=launch&&s<landing)
          assert.ok(c.fins===1&&c.jets===1&&c.covers===1&&c.canopy===1)
          if(s>=split)choices[c.id][c.lap-1]=c.route
          if(c.capture)assert.equal(c.gates,3)
          for(const b of r.cars){
            if(!b.air||c.id>=b.id||Math.abs(b.s-c.s)>5.52)continue
            alongside=true
            assert.ok(Math.abs(c.y-b.y)>2.15||Math.abs(c.x-b.x)>3.25)
          }
        }else if(s>=landing){
          assert.equal(c.gates,3)
          emerged[c.id]=c.lap
        }
      }
    }
    assert.ok(alongside)
    assert.deepEqual(choices[0],[route,route,route])
    const rivals=new Set(choices.slice(1).flat())
    assert.deepEqual(rivals,new Set([1,2]))
    assert.deepEqual(emerged,[3,3,3,3,3])
    assert.ok(r.cars.every(c=>c.resets===0))
    assert.equal(r.laps.length,3)
    assert.ok(r.laps.every(t=>t>60&&t<80))
    assert.ok(Math.abs(r.laps.reduce((a,b)=>a+b)-r.finishTime)<1e-6)
    assert.equal(r.order[r.position-1],p)
    assert.ok(p.s>=3*length)
    const before=r.finishTime
    r.recover()
    r.tick(dt,full)
    assert.equal(r.finishTime,before)
  })
}

test('Upper and lower routes can pass vertically and exchange momentum at shared depth',()=>{
  const r=new DiveRace(),[a,b]=r.cars
  const mid=gates[1]
  Object.assign(a,{air:true,s:mid.s-8,vz:-49,x:mid.x,y:-50,route:2})
  Object.assign(b,{air:true,s:mid.s-3,vz:-35,x:mid.x,y:-18,route:1})
  r.contacts()
  assert.equal(a.vz,-49)
  assert.equal(b.vz,-35)
  Object.assign(a,{s:merge,x:0,y:-18})
  Object.assign(b,{s:a.s+5,x:0})
  r.contacts()
  assert.ok(a.vz>b.vz&&a.impact>0&&b.impact>0)
  assert.ok(Math.abs(a.vz+b.vz+84)<1e-6)
})

test('Recovery before and after surfacing preserves traffic, lap timing and grip',()=>{
  const r=new DiveRace(),p=r.player
  const approach=s=>{
    for(let i=0;i<60/dt&&p.s<s;i++)r.tick(dt,full)
    assert.ok(p.s>=s)
  }
  for(const s of [landing-35,landing+36]){
    approach(s)
    const rivals=r.cars.slice(1).map(c=>c.s),at=p.s,time=r.time,wet=p.wetTyres
    r.recover()
    assert.equal(r.time,time)
    assert.ok(p.s<=at&&p.ghost>0&&p.wetTyres===wet&&p.gates===3)
    assert.deepEqual(r.cars.slice(1).map(c=>c.s),rivals)
    assert.equal(p.air,s<landing)
  }
  approach(length)
  assert.equal(p.resets,2)
  assert.ok(r.cars.slice(1).every(c=>!c.resets))
  assert.equal(r.laps.length,1)
})

test('Both lines need left and right steering in Direct, even with correct depth cues',()=>{
  for(const route of [1,2])for(const side of [0,-1,1,2]){
    const r=new DiveRace({solo:true,assist:false}),p=r.player
    r.countdown=0
    for(let i=0;i<42/dt&&p.s<landing&&!p.resets;i++){
      const {steer,pitch}=diveCue(p)
      const down=route===2&&p.s>split-15&&p.s<split
      r.tick(dt,{throttle:1,steer:side===2||steer===side?steer:0,pitch:down?-1:pitch})
    }
    if(side===2){
      assert.ok(!p.air&&p.s>=landing&&p.route===route&&!p.resets)
    }else{
      assert.equal(p.resets,1)
      assert.match(r.message,/Ice boundary|Missed gate/)
    }
  }
})

test('Neutral fins conserve travel direction at turn-in, even in the opposite lane',()=>{
  for(const [s,x] of [[split,-5],[gates[1].s,11]]){
    const f=sample(s)
    const coast=steer=>{
      const r=new DiveRace({solo:true,assist:false}),p=r.player
      r.countdown=0
      Object.assign(p,{s,x,y:-18,air:true,speed:45,vz:-45,gates:1,route:1})
      r.tick(dt,{steer})
      const yaw=Math.atan2(p.vx,-p.vz)-sample(p.s).yaw
      if(!steer){
        assert.ok(Math.abs(f.curvature)>.003)
        assert.ok(Math.abs(yaw+f.yaw)<.0001)
        const travel=(p.s-s)*(1-f.curvature*x)
        assert.ok(Math.abs(travel-dt*(45-p.vz)/2)<.0001)
      }
      for(let i=0;i<45;i++)r.tick(dt,{steer})
      assert.ok(!p.resets&&!p.aided&&p.speed<45)
      return p.x
    }
    const trail=[-1,-.5,0,.5,1].map(coast)
    for(let i=1;i<trail.length;i++)assert.ok(trail[i]>trail[i-1]+.4)
  }
})

test('A lapping rear hit transfers momentum once and cannot push a hull through a gate',()=>{
  for(const lap of [0,1,-1]){
    const r=new DiveRace({cars:2,laps:3}),[a,b]=r.cars
    const at=split-.01
    Object.assign(a,{air:true,s:at+Math.max(0,lap)*length,y:-18,x:0,vz:0})
    Object.assign(b,{air:true,s:at-5.49+Math.max(0,-lap)*length,y:-18,x:0,vz:-40})
    const start=a.s
    r.contacts()
    assert.ok(a.vz<-20&&a.impact&&b.impact)
    assert.ok(Math.abs(a.vz+b.vz+40)<1e-7)
    assert.equal(a.s,start)
    assert.ok(r.road.gap(b,a)>=5.52)
    const v=b.vz
    r.contacts()
    assert.equal(b.vz,v)
  }
})

test('Wet braking beats an early wall ride on approach to the hairpin',()=>{
  const wetTyres=1-(hairpin-95-waterOut)/455
  for(const [speed,aimAt] of [[58.55,74],[69,80]])for(const aids of [false,true]){
    const run=ride=>sector(new DiveRace({solo:true,laps:3,assist:false}),
      'back',ride,aids,{speed,wetTyres,aimAt,over:2.5})
    const clean=run(false),ride=run(true)
    assert.ok(clean.reached&&clean.clear&&!clean.hits&&clean.brake>.1)
    assert.ok(ride.first<0&&ride.firstAngle<8&&ride.pressureTicks>20)
    assert.ok(ride.reached&&ride.clear&&!ride.resets&&ride.slowest>15)
    assert.ok(clean.time<ride.time)
  }
})

test('Opposite routes can pass before the merge and hold the place on the ascent',()=>{
  // The first rival naturally defends Ice on lap one, Current on lap two.
  for(const lap of [1,2]){
    const r=new DiveRace({cars:2,laps:3,assist:false}),[p,b]=r.cars,queue=[]
    const route=3-lap
    r.countdown=0
    for(const c of r.cars){
      const s=(lap-1)*length+split-80+7*c.id
      Object.assign(c,{lap,s,x:c.id?-4:0,y:reference(s).y,air:true,speed:46,vz:-46,gear:5,
        fins:1,canopy:1,covers:1,jets:1,wetTyres:1})
    }
    let command=full,at
    for(let i=0;i<30/dt&&p.air&&!p.resets;i++){
      const s=distance(p.s)
      if(i%18===0){
        const {steer,pitch}=diveCue(p)
        const down=route===2&&s>split-26&&s<split
        command={throttle:1,steer,pitch:down?-1:pitch}
      }
      queue.push(command)
      r.tick(dt,queue.length>18?queue.shift():full)
      if(p.s>b.s)at??=distance(p.s)
      if(at)assert.ok(p.s>b.s)
      if(p.air)assert.ok(!p.impact&&!b.impact)
    }
    assert.ok(at>split&&at<merge-40)
    assert.ok(!p.air&&!p.resets&&!b.resets&&p.gates===3&&p.s>b.s+6)
    assert.equal(p.route,route)
    assert.equal(b.route,lap)
  }
})

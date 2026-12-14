import test from 'node:test'
import assert from 'node:assert/strict'
import {DiveRace,diveCue} from '../src/dive/race.js'
import {distance,split,merge,length,launch,landing} from '../src/dive/course.js'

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
  Object.assign(a,{air:true,s:962,vz:-49,x:0,y:-50,route:2})
  Object.assign(b,{air:true,s:967,vz:-35,x:0,y:-18,route:1})
  r.contacts()
  assert.equal(a.vz,-49)
  assert.equal(b.vz,-35)
  Object.assign(a,{s:merge,y:-18})
  b.s=a.s+5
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

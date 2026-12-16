import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/physics.js'
import {profiles,stopRun} from '../scripts/playtest/4.11.1/spin-stops.mjs'

const dt=1/120
function settled({race,brake}){
  const p=race.cars[0],s=p.s,x=p.x,yaw=p.yaw
  assert.equal(p.speed,0)
  for(let i=0;i<120;i++)race.step(dt,brake)
  assert.equal(p.speed,0)
  assert.equal(p.s,s)
  assert.equal(p.x,x)
  // Permit the remaining half-step of yaw integration (under 0.001 degree).
  assert.ok(Math.abs(p.yaw-yaw)<1e-5)
  assert.ok(p.gear>0&&!p.reverseReady)
}

for(const profile of Object.keys(profiles)){
  test(profile+' braking from clean, broadside, oblique and tail-first slides in wet and dry',()=>{
    for(const wet of [false,true])for(const assist of [false,true])for(const angle of [0,90,150,180]){
      const run=stopRun(Race,{angle,wet,assist,profile})
      const {summary:s,trace}=run
      const label=JSON.stringify(s)
      assert.ok(!s.impact&&s.stop_s<2&&s.along>2.5,label)
      assert.ok(s.retreat<1e-6&&s.turn_deg<35,label)
      // At 120 Hz even a 2.4 g impulse changes velocity by under 0.2 m/s.
      // Bound the velocity vector, since the original jump kept its speed.
      assert.ok(s.dv<.2,label)
      if(!angle||angle===180)assert.ok(s.across<.5,label)
      assert.ok(trace.every(t=>t.gear===1&&Number.isFinite(t.slipFront+t.slipRear)),label)
      settled(run)
    }
  })
}

test('uphill still arrests travel sooner, rain still extends braking distance',()=>{
  for(const angle of [0,90,150,180]){
    const distance=(profile,wet=false)=>stopRun(Race,{profile,wet,angle}).summary.along
    const flat=distance('flat')
    assert.ok(distance('uphill')<flat&&distance('downhill')>flat)
    assert.ok(distance('flat',true)>flat)
  }
})

test('recovering grip at intermediate angles cannot snap momentum on either pavement model',()=>{
  for(const roadSpec of [false,true])for(const assist of [false,true]){
    for(const angle of [-150,-90,-40,-25,-10,10,18,25,40,60,90,150,180]){
      const {summary:s}=stopRun(Race,{angle,roadSpec,assist})
      assert.ok(!s.speed&&!s.retreat&&s.dv<.2,JSON.stringify(s))
    }
  }
})

test('an actual wet power spin settles on its incoming line after a complete rotation',()=>{
  const run=stopRun(Race,{spin:true,manual:false,wet:true})
  const entry=run.trace[0],s=run.summary
  assert.ok(entry.yaw>2*Math.PI&&entry.speed>10&&entry.speed<11)
  assert.ok(Math.abs(entry.beta)>1.4&&entry.lockup>.9)
  assert.ok(!s.impact&&s.turn_deg<10&&s.across<.1&&s.along>5&&!s.retreat)
  settled(run)
})

test('a tail-first wall strike rebounds once and settles clear of the barrier',()=>{
  const run=stopRun(Race,{angle:180,wall:true})
  const [before,after]=run.trace
  assert.ok(before.vx>5&&after.vx<-1&&after.vs>6&&after.impact>.4)
  assert.ok(run.trace.slice(2).every(t=>t.x<after.x&&t.impact<after.impact))
  assert.ok(!run.summary.retreat)
  settled(run)
})

test('a brake release after a spin allows a steered launch or deliberate reverse',()=>{
  for(const manual of [false,true])for(const reverse of [false,true]){
    const run=stopRun(Race,{manual,angle:180})
    settled(run)
    const {race,brake}=run,p=race.cars[0],s=p.s,yaw=p.yaw
    race.step(dt,{...brake,brake:0,shift:manual&&reverse?-1:0})
    const pedal=reverse&&!manual
    for(let i=0;i<120;i++)race.step(dt,{...brake,throttle:+!pedal,brake:+pedal,steer:reverse?0:.35})
    if(reverse)assert.ok(p.gear===-1&&p.speed>4&&p.s>s+2)
    else assert.ok(p.gear===1&&p.speed>8&&p.s<s-4&&p.yaw>yaw+.1)
  }
})

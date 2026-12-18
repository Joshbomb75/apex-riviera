import test from 'node:test'
import assert from 'node:assert/strict'
import {OrbitRace} from '../src/orbit/race.js'
import {burnCue} from '../src/orbit/hud.js'
import {launch,radius,spinRate} from '../src/orbit/course.js'
import {trial,clean,speeds,delays} from '../scripts/playtest/4.11.3/orbit-trials.mjs'

const near=(a,b,tolerance)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b)

test('all five matched Earthrise releases keep the fastest legal rival within one second of Direct',()=>{
  for(const speed of speeds){
    const runs=[0,1,2,3,4,0].map((id,i)=>trial({id,speed,assist:i===5}))
    runs.forEach(clean)
    const times=runs.map(run=>run.reports[0].elapsed)
    near(Math.min(...times.slice(1,5)),times[0],1)
    assert.ok(times[0]<times[5])
  }
})

test('a full grid can pass in both directions, lock separate rails and slow for the bank',()=>{
  for(const delay of delays){
    const direct=trial({delay}),assisted=trial({delay,assist:true})
    clean(direct)
    clean(assisted)
    const [p,...rivals]=direct.reports
    near(p.elapsed,43.608,.02)
    near(assisted.reports[0].elapsed,50.325,.02)
    near(p.touchdown.v*3.6,378,.1)
    near(Math.min(...rivals.map(r=>r.elapsed)),p.elapsed,1)
    assert.equal(new Set(rivals.map(r=>Math.round(r.capture.vz))).size,4)
    for(const c of rivals){
      assert.ok(c.braking.s>c.rings[2].s&&c.braking.s<c.capture.s)
      assert.ok(Math.abs(c.touchdown.x)>4)
      // A different player pace must not change the free-running field.
      assert.deepEqual(c,assisted.reports[c.id])
    }
    assert.ok(direct.passes.some(pass=>!pass.ahead&&pass.behind===3))
    assert.ok(direct.passes.some(pass=>pass.ahead&&pass.behind))
    if(!delay)assert.ok(assisted.passes.some(pass=>pass.ahead&&!pass.behind))
  }
})

test('a Direct pilot can reproduce each rival trajectory on legal stick and pedal inputs',()=>{
  for(const id of [1,2,3,4]){
    const race=new OrbitRace(),bot=race.cars[id]
    const solo=new OrbitRace({solo:true,assist:false}),p=solo.player
    for(const [r,c] of [[race,bot],[solo,p]]){
      r.countdown=0
      Object.assign(c,{s:launch,x:0,speed:82})
      r.release(c)
    }
    // Recover the commands from jet outputs. Apply them to the other car
    // from launch without copying positions, velocities or attitude.
    for(let i=0;i<6500&&!bot.capture;i++){
      const v=Math.hypot(bot.vx,bot.vz)
      const power=Math.max(0,Math.min(3*(105-v),18))
      const lock=Math.min(44,1.2*Math.max(12,v*v/radius+2*spinRate*v))
      race.tick(1/120)
      const gas=bot.thrust*18
      assert.ok(gas<=power+1e-8)
      const throttle=power?gas/power:0,brake=bot.reverse
      const steer=bot.jetX*44/lock,pitch=bot.jetY*21/15
      assert.ok(Math.max(Math.abs(steer),Math.abs(pitch),brake)<=1+1e-8)
      solo.tick(1/120,{throttle,brake,steer,pitch})
      for(const key of ['x','y','s','vx','vz','vertical','heading','pitch','bank'])near(p[key],bot[key],1e-5)
    }
    assert.ok(p.capture&&bot.capture&&!bot.resets&&!p.resets)
  }
})

test('a delayed Direct correction can pass the fastest rival on final and take a separate rail',()=>{
  for(const cadence of [16,17,18,19,20]){
    const r=new OrbitRace({assist:false}),p=r.player,b=r.cars[3],queue=[]
    let input={throttle:1},gap=Infinity
    for(let i=0;i<6800&&(!p.capture||!b.capture);i++){
      if(i%cadence===0&&p.air){
        const {steer,pitch}=burnCue(p)
        input={throttle:1,steer,pitch}
      }
      queue.push(input)
      r.tick(1/120,queue.length>18?queue.shift():{throttle:1})
      assert.ok(!p.resets&&!b.resets&&!p.impact&&!b.impact)
      if(p.gates===3&&b.gates===3)gap=Math.min(gap,Math.hypot(p.s-b.s,p.x-b.x,p.y-b.y))
    }
    assert.ok(p.capture&&b.capture&&gap>4.1&&gap<9)
    assert.notEqual(r.attitude[0].rail,r.attitude[3].rail)
  }
})

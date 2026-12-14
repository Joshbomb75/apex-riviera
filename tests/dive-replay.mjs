import test from 'node:test'
import assert from 'node:assert/strict'
import {DiveRace} from '../src/dive/race.js'
import {FlightReplay} from '../src/flight/replay.js'

test('Dive replay retains the chosen line, panel poses and submerged tyre contact across random seeks',()=>{
  const race=new DiveRace({solo:true}),clip=new FlightReplay()
  const fields=['canopy','covers','jets','fins','wetTyres','y','current','depth','targetDepth','vertical','thrust']
  const keyframes=[]
  let lastAir=false
  for(let i=0;i<10000&&!race.finishTime;i++){
    race.tick(1/120,{throttle:1,pitch:race.player.air&&!race.player.gates?-1:0})
    clip.record(race)
    const p=race.player
    if(p.air!==lastAir||i%127===0)keyframes.push([race.time,{...p}])
    lastAir=p.air
  }
  assert.ok(race.finishTime>0)
  assert.equal(race.player.resets,0)
  assert.ok(keyframes.some(([,p])=>p.route===2&&p.depth>45))
  for(const [t,p] of keyframes.reverse()){
    const frame=clip.at(t),q=frame.player
    assert.equal(frame.course,'dive')
    for(const k of ['route','selection','air','gates','lap'])assert.equal(q[k],p[k],k+' at '+t)
    for(const k of fields)assert.ok(Math.abs(q[k]-p[k])<.07,k+' at '+t+' '+q[k]+' vs '+p[k])
    if(!p.air&&p.y<0)assert.ok(q.y<0)
  }
})

test('All five cars coast to a wheel lock, then spin up only after contact, also between replay samples',()=>{
  const race=new DiveRace(),clip=new FlightReplay(),records=race.cars.map(()=>({}))
  for(let i=0;i<5400&&race.time<36;i++){
    race.tick(1/120,{throttle:1})
    clip.record(race)
    for(const c of race.cars){
      const r=records[c.id]
      if(c.air){
        if(!r.entry){
          r.entry=race.time
          r.initial=c.wheelOmega
          assert.ok(r.initial>50)
        }
        if(race.time-r.entry>.06&&race.time-r.entry<.1)
          assert.ok(c.wheelOmega>0&&c.wheelOmega<.6*r.initial)
        if(race.time-r.entry>.5){
          r.angle??=c.spin
          assert.equal(c.wheelOmega,0)
          assert.equal(c.spin,r.angle)
        }
      }else if(r.entry){
        if(!r.contact){
          r.contact=race.time
          assert.equal(c.wheelOmega,0)
        }
        if(race.time-r.contact>.13)assert.ok(c.wheelOmega>c.speed/.36*.96)
      }
    }
  }
  for(const [i,r] of records.entries()){
    assert.ok(r.contact>r.entry+12)
    for(const t of [r.contact-.001,r.entry+7.018,r.entry+.925]){
      const c=clip.at(t).cars[i]
      assert.ok(c.air&&c.speed>35)
      assert.equal(c.spin,r.angle)
      assert.equal(c.wheelOmega,0)
      assert.ok(c.impeller>0)
    }
    assert.ok(clip.at(r.contact+.12).cars[i].wheelOmega>80)
  }
})

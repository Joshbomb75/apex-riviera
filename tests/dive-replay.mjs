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

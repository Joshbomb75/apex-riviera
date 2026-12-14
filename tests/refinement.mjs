import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTrack} from '../src/track.js'
import {nextPitLap,pits} from '../src/stewards.js'
import {Session,step} from '../src/session.js'
import {Recorder} from '../src/film.js'
import {CanyonRace} from '../src/flight/race.js'
import {OrbitRace} from '../src/orbit/race.js'
import {DiveRace} from '../src/dive/race.js'

test('pit menu and pit button agree before and after the last commitment line',()=>{
  const s=new Session(createTrack())
  s.player.s=2*s.track.length-165
  assert.equal(nextPitLap(s),2)
  s.player.s+=.05
  assert.equal(nextPitLap(s),null)
  assert.equal(s.requestPit(),false)
  s.player.s-=2
  s.player.pitBase=2*s.track.length
  assert.equal(nextPitLap(s),null)
})
test('an alongside rival still blocks pit entry below the limiter speed',()=>{
  const s=new Session(createTrack())
  const [p,q]=s.race.cars
  for(const c of [p,q]){c.s=s.track.length-165;c.speed=15}
  p.x=0;q.x=2.25
  s.requestPit()
  pits(s,step)
  assert.equal(p.pitting,false)
  assert.equal(p.pitLap,2)
  assert.equal(p.pitRequested,true)
  assert.match(s.message,/Unsafe entry/)
})
test('road replay cuts only the recovering car, including between frame samples',()=>{
  const s=new Session(createTrack())
  const [p,q]=s.race.cars
  s.countdown=0
  p.x=-5;p.yaw=3.4;q.s=32
  const tape=new Recorder(s.race)
  for(let i=1;i<=4;i++){
    s.race.time=i*step
    q.s+=.5
    if(i===2)assert.ok(s.recover())
    tape.record(s.race)
  }
  const before=tape.at(1.5*step)
  assert.equal(before.cars[0].x,-5)
  assert.equal(before.cars[1].s,32.75)
  const after=tape.at(2.5*step)
  assert.equal(after.cars[0].x,0)
  assert.equal(after.cars[1].s,33.25)
  assert.equal(after.recoveryTime,2*step)
  assert.equal(tape.at(0).recoveryTime,-1)
})
for(const [event,Race,course] of [['Canyon',CanyonRace,'canyon'],['Frostfjord',CanyonRace,'fjord'],['Earthrise',OrbitRace],['Borealis',DiveRace]]){
  test(event+' rejects repeated recovery pulses without skipping time or distance',()=>{
    const r=new Race({course,solo:true})
    assert.equal(r.recover(),false)
    r.countdown=0
    for(let i=0;i<1200;i++)r.tick(step,{throttle:1})
    const {time,player:p}=r,s=p.s
    assert.equal(r.recover(),true)
    assert.equal(r.recover(),false)
    assert.equal(p.resets,1)
    assert.equal(r.time,time)
    assert.ok(p.s<=s)
  })
}

import {exportResults} from '../src/exports.js'
import {nextSpeed,specialHelp} from '../src/replayControls.js'

test('CSV keeps the exact test preset, camera, sectors and missing GPU data',()=>{
  const settings={preset:8,quality:3,goal:60,scale:1,taa:true}
  const stats={name:'Full lap',seconds:73,mean:59.94,low:56,p95:16.8,p99:17.1,gpuMs:null,gpuSamples:0}
  const csv=exportResults([{name:'Earthrise',label:'Zero-g',stats,
    sectors:[{...stats,name:'Docking',gpuSamples:71,gpu95:11.23}]}],settings,{width:2560,height:1440})
  const [heading,lap,dock]=csv.trim().split('\r\n')
  assert.equal(heading.split(',').length,27)
  assert.equal(lap.split(',').length,27)
  assert.match(lap,/"Ultra\+",2560,1440,100,"Cockpit",60,"On",4096,2560,100,60/)
  assert.match(lap,/"Full lap".*,0,,$/)
  assert.match(dock,/"Docking".*,71,,11\.23$/)
  assert.doesNotMatch(csv,/null|undefined|NaN/)
})
test('road and special replays use the same playback controls at the end of a clip',()=>{
  assert.deepEqual([1,.5,.25,2].map(nextSpeed),[.5,.25,2,1])
  const r={time:10,paused:true,clip:{end:10}}
  assert.match(specialHelp(r,true),/X +Replay.*LB +HUD/)
  assert.match(specialHelp({...r,time:9},false),/Space +Play.*H +HUD/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createTrack} from '../src/track.js'
import {WeekendSession} from '../src/weekend.js'
import {step} from '../src/session.js'
import {pits,updatePitAdvice} from '../src/stewards.js'
import {compoundGrip} from '../src/compound.js'
import {Benchmark} from '../src/benchmark.js'
import {Engineer} from '../src/engineer.js'
import {radioClips} from '../src/radioClips.js'

const track=createTrack(null,'azur')
const changing=(laps=9)=>new WeekendSession(track,false,'race',undefined,laps,{dynamic:true})
const advance=(s,fraction)=>{
  const t=s.weather.duration*fraction
  s.race.surface.step([],t-s.race.time)
  s.race.time=t
  updatePitAdvice(s)
}

test('only dry-grid races with an explicit request use changing weather',()=>{
  for(const [stage,wet,dynamic] of [['race',false,false],['race',true,true],['qualifying',false,true],['practice',false,true]]){
    const s=new WeekendSession(track,wet,stage,undefined,9,{dynamic})
    assert.equal(s.weather,undefined)
    assert.equal(s.race.surface.wet,wet)
    assert.equal(s.setCompound('Wet'),false)
  }
  const s=changing(3)
  assert.equal(s.weather.phase,'Sunny')
  assert.equal(s.race.surface.waterAt(20,-3),0)
  assert.equal(s.player.compound,'Medium')
  assert.equal(s.nextCompound,'Wet')
  assert.match(s.weather.forecast,/^Rain in/)
  assert.ok(s.setCompound('Wet'))
  assert.deepEqual(s.player.temps,[60,60,60,60])
})

test('the storm is deterministic, scales with race distance and drains more slowly than rainfall',()=>{
  const short=changing(3),long=changing()
  assert.ok(long.weather.duration>short.weather.duration*2.9)
  const warm=long.weather.trackTemp
  for(const [t,phase] of [[.2,'Clouding'],[.27,'Showers'],[.41,'Heavy rain'],[.64,'Drying'],[.9,'Sunny']]){
    for(const s of [short,long]){
      advance(s,t)
      const {surface}=s.race
      assert.equal(s.weather.phase,phase)
      assert.equal(surface.rain,surface.rainAt(surface.time))
      if(t===.41){
        assert.equal(s.weather.drsOff,true)
        assert.ok(s.weather.trackTemp<warm-10)
        assert.ok(surface.waterAt(0,.84)>.79)
      }
      if(t===.64){
        assert.equal(surface.rain,0)
        assert.ok(surface.waterAt(0,.84)>.45)
        assert.ok(s.weather.drsOff)
      }
      if(t===.9){
        assert.equal(surface.waterAt(0,.84),0)
        assert.equal(s.weather.drsOff,false)
        assert.equal(s.weather.forecast,'Clear to finish')
      }
    }
    assert.ok(Math.abs(short.weather.damp-long.weather.damp)<1e-8)
  }
})

test('slicks recover grip on a swept wet line, wets win in deep water and replays freeze the road',()=>{
  const s=changing(),{surface,speedLimit}=s.race
  advance(s,.4)
  const snapshot=surface.snapshot()
  const c=s.player
  c.speed=60
  c.pressure=23
  const grip=(water,wet)=>{
    c.water.fill(water)
    c.compound=wet?'Wet':'Medium'
    c.temps.fill(wet?71:94)
    return compoundGrip(c,0,wet,s.weather)
  }
  const standing=surface.waterAt(0,.82)
  assert.ok(grip(standing,true)>grip(standing,false)+.1)
  assert.ok(grip(0,false)>grip(0,true)+.1)
  for(let i=-16;i<=16;i++){
    c.x=0
    c.s=i*step*c.speed
    surface.step([c],step)
  }
  const cleared=surface.waterAt(0,.82)
  assert.ok(grip(cleared,false)>grip(standing,false)+.05)
  assert.equal(snapshot.waterAt(0,.82),standing)
  assert.ok(track.turns.some(t=>speedLimit(t.start,.55)<speedLimit(t.start,.9)-5))
  advance(s,.95)
  assert.equal(surface.waterAt(0,.82),0)
  assert.equal(snapshot.weather.phase,'Heavy rain')
  assert.equal(snapshot.waterAt(0,.82),standing)
})

test('manual requests override forecasts through service, then the engineer resumes planning',()=>{
  const s=changing(),p=s.player
  s.race.cars=[p]
  p.s=3*track.length-200
  p.speed=50
  advance(s,.305)
  assert.equal(s.nextCompound,'Wet')
  assert.equal(s.cycleCompound(-1),'Hard')
  advance(s,.32)
  assert.equal(s.weather.recommended,'Wet')
  assert.equal(s.nextCompound,'Hard')
  assert.ok(s.requestPit())
  assert.equal(s.cycleCompound(),'Wet')
  p.s=3*track.length-165
  for(let i=0;i<30/step&&!p.stops;i++)pits(s,step)
  assert.equal(p.stops,1)
  assert.equal(p.compound,'Wet')
  assert.equal(s.manualPit,false)
  for(let i=0;i<20/step&&p.pitting;i++)pits(s,step)
  assert.equal(p.pitting,false)
  p.s=6*track.length-200
  advance(s,.71)
  assert.equal(s.nextCompound,'Soft')
  assert.match(s.weather.advice,/Box lap 6/)
})

test('a blocked stop cannot carry stale rain tyres into a dry finish',()=>{
  const s=changing(3),p=s.player
  p.s=track.length-165
  p.heading=1
  advance(s,.34)
  assert.ok(s.requestPit())
  assert.equal(s.nextCompound,'Wet')
  pits(s,step)
  assert.equal(p.pitting,false)
  assert.equal(p.pitRequested,false)
  assert.match(s.message,/cancelled/)
})

test('radio calls the approaching front once and respects booked tyre choices',()=>{
  const s=changing(),radio=new Engineer()
  const speak=()=>radio.update(s,null,null,null,false)
  speak()
  assert.equal(radio.caption,'')
  s.countdown=0
  advance(s,.20)
  speak()
  assert.equal(radio.caption,radioClips.forecast.text)
  advance(s,.22)
  speak()
  assert.notEqual(radio.caption,radioClips.forecast.text)
  s.lap=3
  s.player.s=3*track.length-690
  advance(s,.29)
  assert.equal(s.weather.recommended,'Wet')
  assert.equal(s.cycleCompound(-1),'Hard')
  assert.ok(s.requestPit())
  speak()
  assert.notEqual(radio.caption,radioClips.boxWet.text)
  assert.equal(s.cycleCompound(),'Wet')
  advance(s,.30)
  speak()
  assert.equal(radio.caption,radioClips.boxWet.text)
  s.lap=6
  s.player.s=6*track.length-760
  s.player.compound='Wet'
  s.player.pitRequested=false
  advance(s,.71)
  speak()
  assert.equal(radio.caption,radioClips.boxDry.text)
  advance(s,.74)
  speak()
  assert.notEqual(radio.caption,radioClips.boxDry.text)
})

// WEATHER_FULL=1 node --test tests/weather.mjs repeats the exact same storm
// twice. Let the normal assists drive against the full AI field in real ticks.
if(process.env.WEATHER_FULL==='1')test('nine laps, with and without wet stops',t=>{
  function run(box){
    const s=changing(),p=s.player,driver=new Benchmark(),audio={beep(){}}
    const calls=[],phases=new Set(),stints=[],radio=new Engineer()
    for(let i=0;i<1100/step&&s.finishTime===null;i++){
      if(box&&!p.pitting&&!p.pitRequested&&!calls.includes(s.lap)&&
        p.s>s.lap*track.length-580&&s.weather.advice.startsWith('Box lap')){
        calls.push(s.lap)
        s.requestPit()
      }
      s.tick(driver.control(s),audio)
      if(i%4===0)radio.event(s)
      phases.add(s.weather.phase)
      if(stints.length<p.stops)stints.push(p.compound)
    }
    assert.ok(s.finishTime>0)
    assert.equal(s.laps.length,9)
    assert.ok(phases.has('Heavy rain')&&phases.has('Drying'))
    assert.deepEqual(stints,box?['Wet','Soft']:[])
    for(const cue of ['forecast','boxWet','wet'])assert.ok(radio.seen.has(cue),cue)
    assert.equal(radio.seen.has('boxDry'),box)
    for(const q of s.race.cars.slice(1)){
      assert.ok(q.s>8*track.length)
      assert.equal(q.stops,2)
      assert.equal(q.compound,'Soft')
      assert.equal(q.pitting,false)
    }
    t.diagnostic((box?'Weather stops':'Stay out')+' '+s.finishTime.toFixed(2)+' s, P'+s.position)
    return s.finishTime
  }
  assert.ok(run(true)<run(false))
})

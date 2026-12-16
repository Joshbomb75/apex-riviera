import {test} from 'node:test'
import assert from 'node:assert/strict'
import {contacts, trafficMix, acoustics, passing, gripSounds, RaceAudio} from '../src/audio.js'
import {AudioActivity} from '../src/audioActivity.js'
import {Engineer} from '../src/engineer.js'
import {radioClips} from '../src/radioClips.js'

function grid() {
  const player = {
    x: 0, s: 0, yaw: 0, speed: 48, slip: 0,
    temps: [60, 60, 60, 60], wear: [0, 0, 0, 0]
  }
  return {race: {wet: true, time: 0, cars: [player]}, player, countdown: 0, lap: 1, position: 7}
}

test('Doppler and panning across start line, passes and a 180 degree spin', () => {
  const p = {...grid().player, s: 997}
  const car = {...p, s: 5, x: 3, speed: 36}
  const a = passing(p, car, 1000)
  assert.equal(a.ds, 8)
  assert.ok(a.doppler > 1 && a.front > 0 && a.side > 0)
  assert.ok(passing({...p, yaw: Math.PI}, car, 1000).side < 0)
  car.s = 989
  const b = passing(p, car, 1000)
  assert.ok(b.doppler < 1 && b.front < 0)
  car.speed = p.speed
  assert.equal(passing(p, car, 1000).doppler, 1)
})

test('barrier reflections respond to side and city geometry', () => {
  const p = grid().player
  const pit = acoustics(p, 2805)
  assert.equal(pit.left, pit.right)
  assert.deepEqual(pit, acoustics({...p, s: 2805}, 2805))
  const wall = acoustics({...p, x: -8, s: 1230}, 2805)
  assert.ok(wall.left > 0 && wall.left < pit.left && wall.right > pit.right)
  assert.ok(wall.leftTail > pit.leftTail)
  assert.ok(pit.rightTail > wall.rightTail)
})

test('tyre scrub rises before wheel lock and follows outside wheel load', () => {
  const p = grid().player
  const level = gripSounds(p).level
  p.slipFront = .05
  p.loads = [2400, 1600, 2300, 1700]
  const early = gripSounds(p)
  assert.ok(early.pan < 0 && early.level > level)
  p.lockup = 1
  const locked = gripSounds(p)
  assert.ok(locked.level > early.level && locked.pitch > early.pitch)
  p.speed = 0
  assert.equal(gripSounds(p).level, 0)
})

test('radio has no chatter during countdown, replay or disabled calls', () => {
  const audio = new RaceAudio(2805)
  const s = grid()
  const tick = (radio, live = s) => audio.update(.016, s.player, s.race.cars, live, radio)
  s.countdown = 1
  tick(true)
  assert.equal(audio.caption, '')
  s.countdown = 0
  s.race.time = 1.5
  tick(true)
  assert.equal(audio.caption, radioClips.wet.text)
  tick(false, null)
  assert.equal(audio.caption, '')
  s.race.time = 3
  s.lap = 3
  tick(false)
  assert.equal(audio.caption, '')
})

test('radio prioritises final lap, avoids repeats and acknowledges sustained passes', () => {
  const s = grid(), e = new Engineer()
  const event = (time) => {s.race.time = time; return e.event(s)}
  s.race.wet = false
  assert.equal(event(0), undefined)
  assert.equal(event(1.5), 'cold')
  s.position = 5
  assert.equal(event(2), undefined)
  s.position = 7
  assert.equal(event(17), undefined)
  s.position = 6
  assert.equal(event(18), undefined)
  assert.equal(event(21), 'overtake')
  s.player.temps[3] = 119
  assert.equal(event(26), undefined)
  assert.equal(event(42), 'rear')
  assert.equal(event(59), undefined)
  s.lap = 3
  assert.equal(event(59.2), 'last')
  assert.equal(event(59.7), undefined)
  s.solo = true
  assert.equal(event(0), undefined)
  assert.notEqual(event(1.6), 'last')
})

test('engineer captions use the race clock without speaking or ducking the engine',()=>{
  for(const clip of Object.values(radioClips)){
    assert.deepEqual(Object.keys(clip),['text'])
    assert.ok(clip.text.length>0)
  }
  const audio=new RaceAudio(),s=grid()
  // No Web Audio call should be made by the engineer, even at full volume.
  audio.ctx={createBuffer(){assert.fail('speech buffer')}}
  audio.mix={gain:{setTargetAtTime(){assert.fail('engine ducking')}}}
  const tick=time=>{
    s.race.time=time
    audio.update(0,s.player,s.race.cars,s,true)
  }
  tick(0)
  tick(1.5)
  assert.equal(audio.caption,radioClips.wet.text)
  audio.ctx=null
  audio.setVolume(0)
  tick(3)
  assert.equal(audio.caption,radioClips.wet.text)
  tick(4.5)
  assert.equal(audio.caption,'')
  s.lap=3
  tick(5)
  assert.equal(audio.caption,radioClips.last.text)
  tick(0)
  assert.equal(audio.caption,'')
})

test('kerb impulses follow active axles and water softens the contact',()=>{
  const c={speed:60,x:6,curb:1,travel:[0,.03,0,0]}
  const front=contacts(c)
  const rear=contacts({...c,travel:[0,0,0,.03]})
  const wet=contacts(c,1)
  assert.ok(front.pan>0&&front.joint>rear.joint&&front.cutoff>rear.cutoff)
  assert.ok(contacts({...c,travel:[.03,0,0,0]}).pan<0)
  assert.ok(wet.gravel<front.gravel&&wet.cutoff<front.cutoff)
  assert.equal(contacts({...c,speed:30}).rate,front.rate/2)
  assert.equal(contacts({...c,speed:0}).kerb,0)
  assert.equal(contacts({...c,curb:0,shock:1}).kerb,0)
})

test('rear drivers sound more occluded in the cockpit than in chase view',()=>{
  const player=grid().player
  const driver={...player,s:10,rpm:.81,throttle:.92}
  const ahead=trafficMix(driver,passing(player,driver,1000),true)
  driver.s=-10
  const rear=passing(player,driver,1000)
  const masked=trafficMix(driver,rear,true),chase=trafficMix(driver,rear,false)
  assert.ok(masked.cutoff<chase.cutoff&&chase.cutoff<ahead.cutoff)
  assert.ok(masked.level<ahead.level)
  driver.s=0
  driver.x=3
  const side=trafficMix(driver,passing(player,driver,1000),true)
  assert.ok(side.pan>.7&&side.pan<1&&side.level>ahead.level)
  driver.x=90
  assert.ok(trafficMix(driver,passing(player,driver,1000),true).level<side.level*.05)
})

test('pausing keeps the radio history while a session exit drops the old driver and track',()=>{
  const sound=new RaceAudio(),s=grid()
  sound.engineer.event(s)
  sound.prevPlayer=s.player
  sound.setVolume(0)
  assert.equal(sound.engineer.session,s)
  sound.releaseSession()
  assert.equal(sound.engineer.session,null)
  assert.equal(sound.prevPlayer,null)
})

test('mute waits for the fade, restarts cancel it and a pending suspend cannot silence a restart',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const calls=[]
  let finish
  const ctx={
    state:'running',
    suspend(){
      calls.push('suspend')
      return new Promise(resolve=>{finish=()=>{this.state='suspended';resolve()}})
    },
    async resume(){calls.push('resume');this.state='running'},
    async close(){calls.push('close');this.state='closed'}
  }
  const activity=new AudioActivity(ctx)
  activity.setActive(false)
  t.mock.timers.tick(450)
  activity.setActive(true)
  t.mock.timers.tick(1000)
  assert.deepEqual(calls,[])
  activity.setActive(false)
  t.mock.timers.tick(400)
  activity.setActive(false)
  t.mock.timers.tick(200)
  assert.deepEqual(calls,['suspend'])
  activity.setActive(true)
  finish()
  await Promise.resolve()
  assert.deepEqual(calls,['suspend','resume'])
  activity.setActive(false)
  activity.close()
  t.mock.timers.tick(1000)
  assert.deepEqual(calls,['suspend','resume','close'])
})

test('muted driving keeps captions and never queues start beeps against a stopped clock',()=>{
  const sound=new RaceAudio(),s=grid()
  sound.setVolume(0)
  sound.ctx={state:'suspended'}
  sound.beep(true)
  sound.update(1/60,s.player,s.race.cars,s,true)
  s.race.time=1.5
  sound.update(1/60,s.player,s.race.cars,s,true)
  assert.equal(sound.caption,radioClips.wet.text)
})

test('the flag fades the shared output and retires sustained player and rival sounds',()=>{
  const sound=new RaceAudio()
  const param=()=>({
    events:[],
    setValueAtTime(value,at){this.events.push({value,at})},
    setTargetAtTime(value,at,response){this.events.push({value,at,response})}
  })
  const node=props=>({...props,connect(to){return to}})
  const ctx=sound.ctx={
    currentTime:82,
    createGain:()=>node({gain:param()}),
    createBiquadFilter:()=>node({frequency:{},Q:{}}),
    createBufferSource:()=>node({start(){}})
  }
  sound.output=ctx.createGain()
  const player=sound.loop({},'lowpass',1800)
  const rival=sound.loop({},'lowpass',1200)
  sound.traffic.set(1,{voice:rival})
  sound.setVolume(.7)
  ctx.currentTime=84
  sound.fadeFinish()
  assert.equal(sound.volume,0)
  for(const gain of [sound.output.gain,player.gain.gain,rival.gain.gain]){
    const {value,at,response}=gain.events.at(-1)
    assert.equal(value,0)
    assert.equal(at,84)
    assert.ok(response>0&&response<=.05,'smooth fade on the audio clock')
  }
  // Skip immediately to standings and start another race. No queued
  // automation from the old race should cut this unmute short.
  ctx.currentTime+=.016
  sound.fadeFinish()
  sound.setVolume(.7)
  assert.equal(sound.output.gain.events.at(-1).value,.7)
  assert.ok(sound.output.gain.events.every(event=>event.at<=ctx.currentTime))
  assert.doesNotThrow(()=>new RaceAudio().fadeFinish())
})

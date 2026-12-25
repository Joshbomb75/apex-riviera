import test from 'node:test'
import assert from 'node:assert/strict'
import {RaceAudio} from '../src/audio.js'
import {FlightAudio} from '../src/flight/audio.js'
import {OrbitAudio} from '../src/orbit/audio.js'
import {DiveAudio} from '../src/dive/audio.js'

// Observe the automation issued by the real race graph. The clock here
// records targets, not samples, so a fade and a hard cut stay distinguishable.
function parameter(){
  return {
    setValueAtTime(value,at){this.target={value,at}},
    linearRampToValueAtTime(value,at){this.target={value,at}},
    setTargetAtTime(value,at,response){this.target={value,at,response}},
    cancelAndHoldAtTime(at){this.held=at}
  }
}

class Clock {
  currentTime=0
  state='running'
  async suspend(){this.state='suspended'}
  async resume(){this.state='running'}
  async close(){this.state='closed'}
  createBuffer(channels,length){
    const data=Array.from({length:channels},()=>new Float32Array(length))
    return {length,getChannelData:i=>data[i]}
  }
  node(props){return {connect:dest=>dest,disconnect(){},...props}}
  createGain(){return this.node({gain:parameter()})}
  createStereoPanner(){return this.node({pan:parameter()})}
  createDelay(){return this.node({delayTime:parameter()})}
  createWaveShaper(){return this.node()}
  createBiquadFilter(){return this.node({frequency:parameter(),Q:{}})}
  createOscillator(){return this.node({frequency:{},start(){},stop(){}})}
  createBufferSource(){return this.node({playbackRate:parameter(),start(){}})}
}

function installClock(t){
  t.mock.timers.enable({apis:['setTimeout']})
  for(const [key,value] of [['AudioContext',Clock],['window',globalThis]]){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>{
      if(original)Object.defineProperty(globalThis,key,original)
      else delete globalThis[key]
    })
    Object.defineProperty(globalThis,key,{value,configurable:true})
  }
}

test('a cold grid has both engine voices before the next frame and a silent lesson stays ready',t=>{
  installClock(t)
  const audio=new RaceAudio()
  audio.setVolume(0)
  audio.start()
  const player=Object.freeze({rpm:.26})
  const ctx=audio.ctx
  t.mock.timers.tick(800)
  assert.equal(ctx.state,'suspended')
  audio.primeEngine(player,1,.7)
  assert.equal(ctx.state,'running')
  assert.equal(audio.output.gain.target.value,.7)
  for(const voice of [audio.power,audio.intake]){
    assert.ok(voice.gain.gain.target.value>0)
    assert.equal(voice.gain.gain.target.at,ctx.currentTime)
    assert.equal(voice.source.playbackRate.target.value,player.rpm*(15000/9000))
  }
  assert.equal(audio.startCue,undefined)
  assert.equal(audio.prevPlayer,null)
  audio.primeEngine(player,3,.4,true)
  t.mock.timers.tick(1500)
  assert.equal(audio.output.gain.target.value,0)
  assert.equal(ctx.state,'running')
  audio.setVolume(.4)
  assert.equal(audio.output.gain.target.value,.4)
  audio.primeEngine(player,0,0,true)
  t.mock.timers.tick(600)
  assert.equal(ctx.state,'suspended')
  audio.dispose()
})

test('road samples retire wet traffic, revs and a pending GO across immediate and suspended restarts',t=>{
  installClock(t)
  const audio=new RaceAudio(2800)
  const run=wet=>{
    const player={id:0,s:405,x:0,speed:65,rpm:.9,throttle:1,gear:5,impact:0,brake:0,slip:0,draft:0}
    const rival={...player,id:1,s:410,x:1}
    audio.setWet(wet)
    audio.start()
    audio.setVolume(.37)
    audio.update(1/60,player,[player,rival])
    assert.equal(audio.ctx.state,'running')
    assert.equal(audio.output.gain.target.value,.37)
    assert.ok(audio.power.gain.gain.target.value>0)
    assert.ok(audio.traffic.get(1).voice.gain.gain.target.value>0)
    assert.equal(audio.weather.gain.target.value,Number(wet))
    if(wet)for(const channel of [audio.rain,audio.water,audio.spray]){
      assert.ok(channel.gain.gain.target.value>0)
    }
  }
  run(true)
  const {ctx}=audio,voices=audio.loopGains.slice()
  audio.beep(true)
  const go=audio.startCue
  ctx.currentTime=.08
  const exit=()=>{
    audio.fadeFinish()
    assert.equal(audio.prevPlayer,null)
    assert.equal(audio.volume,0)
    for(const param of [audio.output.gain,...voices]){
      const {value,at,response}=param.target
      assert.equal(value,0)
      assert.equal(at,ctx.currentTime)
      assert.ok(response>0&&response<=.05)
    }
  }
  exit()
  assert.equal(go.held,ctx.currentTime)
  assert.equal(go.target.value,0)
  assert.equal(audio.startCue,null)
  run(false)
  t.mock.timers.tick(750)
  assert.equal(ctx.state,'running')
  assert.equal(audio.rain.gain.gain.target.value,0)
  ctx.currentTime+=.75
  exit()
  t.mock.timers.tick(750)
  assert.equal(ctx.state,'suspended')
  audio.beep(true)
  assert.equal(audio.startCue,null)
  run(true)
  assert.equal(audio.ctx,ctx)
  assert.deepEqual(audio.loopGains,voices)
  audio.dispose()
  assert.equal(ctx.state,'closed')
})

test('survey disposal fades the old graph without closing its replacement',t=>{
  installClock(t)
  for(const Sound of [FlightAudio,OrbitAudio,DiveAudio]){
    const sound=new Sound()
    sound.start()
    const old=sound.mix
    old.setVolume(.7)
    sound.muted=false
    const tails=sound.tones??sound.tails
    tails.add({stop(){assert.fail('abrupt cut of a playing cue')}})
    sound.dispose(true)
    assert.equal(sound.mix,null)
    assert.equal(tails.size,0)
    assert.equal(old.output.gain.target.value,0)
    assert.ok(old.output.gain.target.response>0)
    assert.equal(old.ctx.state,'running')

    sound.start()
    sound.mix.setVolume(.7)
    t.mock.timers.tick(250)
    assert.equal(old.ctx.state,'closed')
    const current=sound.mix
    assert.equal(current.ctx.state,'running')
    assert.equal(current.output.gain.target.value,.7)
    sound.dispose()
    assert.equal(current.ctx.state,'closed')
  }
})

// Original electronic instruments for the Riviera soundtrack. No samples, downloads or
// audio worklets. The small kit is synthesized once, then shared by all cues.
const tau = 2*Math.PI
const percussion = {
  kick:[.54,.58], tom:[.63,.32], snare:[.4,.34], rim:[.21,.24],
  clap:[.38,.24], hat:[.24,.14], tick:[.09,.13], metal:[.23,.15],
  crash:[1.65,.14], sweep:[2,.15], shaker:[.15,.15], conga:[.42,.24], break:[.27,.38]
}

function noise(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223) | 0
    return seed/2147483648
  }
}

function drum(ctx,voice) {
  const [length] = percussion[voice]
  const sampleRate = 24000
  const buf = ctx.createBuffer(1,length*sampleRate,sampleRate)
  const samples=buf.getChannelData(0), random=noise(voice.charCodeAt(0)*327+voice.length)
  let body=0, sheen=0, low=0
  for(let i=0;i<samples.length;i++) {
    const t=i/sampleRate, white=random()
    // A shared set of one-pole filters splits the noise into three colours.
    low+=.12*(white-low)
    body+=.52*(white-body)
    sheen+=.83*(white-sheen)
    const fizz=white-body, air=sheen-low
    let x
    switch(voice) {
      case 'kick':
      case 'tom': {
        const kick=voice==='kick'
        const phase=tau*((kick?46.25:92.5)*t+(kick?5:2.1)*(1-Math.exp(-38*t)))
        const shell=.84*Math.sin(phase)+.16*Math.sin(phase*2.03)
        x=Math.tanh(shell*Math.exp(-(kick?11:8)*t)*2.2)+.35*air*Math.exp(-290*t)
        break
      }
      case 'snare':
        x=.68*Math.sin(tau*(179*t+.97*(1-Math.exp(-74*t))))*Math.exp(-27*t)
          +1.13*air*Math.exp(-15*t)+.43*fizz*Math.exp(-11*t)
        break
      case 'clap': {
        const stutter=t<.036?Math.exp(-180*(t%.012)):Math.exp(-16*(t-.036))
        x=1.4*(body-low)*stutter
        break
      }
      case 'rim':
        x=(Math.sin(811*tau*t)*.53+Math.sin(1306*tau*t)*.29+air)*Math.exp(-53*t)
        break
      case 'tick':
      case 'hat':
        x=1.35*(fizz+.19*air)*Math.exp(-(voice==='tick'?83:26)*t)
        break
      case 'metal':
        x=(.4*Math.sin(tau*1124*t)+.27*Math.sin(tau*2981*t)+fizz)*Math.exp(-34*t)
        break
      case 'shaker':
        x=(fizz+.24*air)*Math.min(1,62*t)*Math.exp(-27*t)
        break
      case 'conga':
        x=(.85*Math.sin(tau*(219*t+.43*(1-Math.exp(-116*t))))+
          .34*Math.sin(tau*360*t))*Math.exp(-17*t)+.42*air*Math.exp(-154*t)
        break
      case 'break':
        x=.78*Math.sin(tau*(212*t+.69*(1-Math.exp(-136*t))))*Math.exp(-37*t)
          +1.18*(white-low)*Math.exp(-25*t)+.38*body*Math.exp(-19*t)
        break
      case 'crash':
        x=(.73*fizz+.55*air)*Math.exp(-3.3*t)
        break
      case 'sweep':
        x=white*(t/length)**2.3
        break
    }
    samples[i]=x*Math.min(1,i/10,(samples.length-1-i)/220)
  }
  return buf
}

// A stereo chamber tail and two beat-synchronized, progressively darker
// reflections. No feedback loops. Disconnecting the cue also cuts its tails.
function space(ctx,out,bpm) {
  const send=ctx.createGain()
  const impulse=ctx.createBuffer(2,Math.floor(ctx.sampleRate*1.2),ctx.sampleRate)
  const random=noise(11623)
  for(let k=0;k<2;k++) {
    const samples=impulse.getChannelData(k)
    let tone=0
    for(let i=0;i<samples.length;i++) {
      const t=i/ctx.sampleRate
      tone+=.47*(random()-tone)
      samples[i]=tone*Math.min(1,Math.max(0,(t-.019)*40))*Math.exp(-5*t)
    }
  }
  const chamber=ctx.createConvolver()
  chamber.buffer=impulse
  const wet=ctx.createGain()
  wet.gain.value=.34
  send.connect(chamber).connect(wet).connect(out)
  for(const [delay,frequency,level,pan] of [[.375,3800,.21,.67],[.75,2000,.125,-.67]]) {
    const tap=ctx.createDelay(1.5), filter=ctx.createBiquadFilter(), image=ctx.createStereoPanner(), gain=ctx.createGain()
    tap.delayTime.value=delay*120/bpm
    filter.frequency.value=frequency
    image.pan.value=pan
    gain.gain.value=level
    send.connect(tap).connect(filter).connect(image).connect(gain).connect(out)
  }
  return send
}

// level, attack, decay, sustain fraction, release, space send
const envelopes = {
  pad:  [.105,.23,.48,.82,.68,.48],
  sub:  [.31,.043,.25,.76,.21,0],
  bass: [.34,.006,.12,.68,.058,0],
  brass:[.096,.029,.23,.51,.18,.6],
  keys: [.19,.004,.41,.25,.43,.86],
  pluck:[.159,.007,.22,.08,.18,.95],
  lead: [.187,.029,.25,.82,.33,.88],
  clav: [.19,.003,.12,.18,.072,.14],
  fret: [.255,.006,.57,.44,.16,.37],
  round:[.405,.008,.43,.54,.078,0],
  felt: [.245,.012,.83,.22,.67,.64],
  bell: [.152,.006,.53,.16,.96,.99],
  bow:  [.151,.27,.55,.76,.89,.7],
  reese:[.375,.014,.21,.86,.114,.025],
  flare:[.21,.011,.24,.73,.21,.63],
  pan:   [.205,.005,.38,.16,.39,.69],
  stack: [.24,.008,.22,.72,.128,.23],
  flute: [.196,.08,.38,.72,.36,.91],
  prism: [.172,.023,.27,.67,.24,.62],
  coast: [.233,.034,.35,.78,.28,.81],
  pulse: [.144,.004,.15,.63,.048,.36]
}

export class Instruments {
  constructor(ctx) {
    this.ctx=ctx
    this.kit={}
    for(const name in percussion) this.kit[name]=drum(ctx,name)
    const wave = partials => ctx.createPeriodicWave(new Float32Array(partials.length+1),Float32Array.from([0,...partials]))
    this.waves={
      // A band-limited one-third duty pulse, with a softer top octave.
      pulse:wave(Array.from({length:15},(_,i)=>Math.sin((i+1)*Math.PI/3)/(i+1))),
      coast:wave([1,.29,.21,.085,.096,.064,.035,.02]),
      clav:wave([1,.42,.13,.69,.1,.17,.29,.12,.03,.19,.04,.17,.11]),
      fret:wave([1,.44,.56,.27,.055,.17,.19,.09,.05,.02,.071,.09,.034,.02]),
      round:wave([1,.65,.24,.03,.23,.24,.04,.13,.07,.04]),
      felt:wave([1,.46,.065,.14,.13,.016,.02,.014]),
      bow:wave([1,.56,.39,.23,.21,.18,.22,.23,.14,.11,.07,.11,.08,.044,.02]),
      keys:wave([1,.19,.13,.004,.12,0,.061,.02,0,.024]),
      bass:wave([1,.59,.49,.37,.3,.24,.18,.18,.1,.1,.08,.06,.04]),
      sub:wave([1,.19,.12,.02]),
      lead:wave([1,.31,.28,.13,.23,.09,.11,.05,.06,.05,.06,.02]),
      // Odd upper partials give the guitar a small, driven cabinet sound.
      stack:wave([1,.21,.73,.31,.41,.18,.52,.14,.24,.11,.2,.1,.09,.06]),
      flute:wave([1,.22,.086,.061,.029,.014]),
      pluck:wave([1,.49,.6,.31,.22,.3,.15,.18,.07,.13]),
    }
  }
  cue(out,bpm=120) {
    const ctx=this.ctx, tail=space(ctx,out,bpm)
    const live=new Set()
    const start=(source,at,end)=>{
      source.onended=()=>live.delete(source)
      source.start(at)
      if(end) source.stop(end)
      live.add(source)
    }
    const play=({voice,key,duration,level,pan},at)=>{
      const sample=this.kit[voice]
      const amp=ctx.createGain()
      const image=ctx.createStereoPanner()
      image.pan.value=pan
      amp.connect(image).connect(out)
      if(sample) {
        const src=ctx.createBufferSource()
        src.buffer=sample
        src.playbackRate.value=voice==='sweep'?sample.duration/duration:2**((key-60)/12)
        amp.gain.value=level*percussion[voice][1]
        if (voice==='sweep') {
          const filter=ctx.createBiquadFilter()
          filter.Q.value=2
          filter.frequency.setValueAtTime(220,at)
          filter.frequency.exponentialRampToValueAtTime(9400,at+duration)
          src.connect(filter).connect(amp)
        } else src.connect(amp)
        if(['snare','clap','tom','rim','metal'].includes(voice)) {
          const send=ctx.createGain()
          send.gain.value=.21
          image.connect(send).connect(tail)
        }
        start(src,at)
        return
      }
      const [scale,attack,decay,sustain,release,spaceLevel]=envelopes[voice]
      const value=scale*level, freq=440*2**((key-69)/12)
      const held=Math.min(attack,duration)
      const end=at+duration+release
      amp.gain.setValueAtTime(0,at)
      amp.gain.linearRampToValueAtTime(value,at+held)
      amp.gain.exponentialRampToValueAtTime(value*Math.pow(sustain,Math.min(1,(duration-held)/decay)),at+Math.min(duration,held+decay))
      amp.gain.exponentialRampToValueAtTime(.00005,end)
      if(spaceLevel) {
        const send=ctx.createGain()
        send.gain.value=spaceLevel
        image.connect(send).connect(tail)
      }
      const filter=ctx.createBiquadFilter()
      filter.connect(amp)
      const tone=(cutoff,settled,time,resonance=.62)=>{
        filter.Q.value=resonance
        filter.frequency.setValueAtTime(cutoff,at)
        filter.frequency.exponentialRampToValueAtTime(settled,at+time)
      }
      const osc=(wave,volume,cents=0,octave=1,damp=0)=>{
        const src=ctx.createOscillator(), gain=ctx.createGain()
        if(this.waves[wave]) src.setPeriodicWave(this.waves[wave])
        else src.type=wave
        src.frequency.value=freq*octave
        src.detune.value=cents
        gain.gain.value=volume
        if(damp){
          gain.gain.setValueAtTime(volume,at)
          gain.gain.exponentialRampToValueAtTime(.00005,at+damp)
        }
        src.connect(gain).connect(filter)
        start(src,at,end)
        return src
      }
      switch(voice){
        case 'coast': {
          // The front of a wind note scoops up to pitch. Two softer
          // detuned voices widen it as the low-pass filter opens.
          tone(980,3100,Math.min(.27,duration),.8)
          const horn=osc('coast',.93)
          horn.detune.setValueAtTime(-39,at)
          horn.detune.linearRampToValueAtTime(0,at+.068)
          osc('triangle',.27,-7)
          osc('sawtooth',.19,9)
          break
        }
        case 'pulse':
          tone(5400,2200,.14,.93)
          osc('pulse',.93)
          osc('triangle',.34,0,.5)
          break
        case 'pan': {
          // Pitched steel. The octave sharpens under the mallet then
          // settles. Damp the fifth partial separately after the attack.
          tone(7800,1120,.28)
          osc('sine',.89)
          const ring=osc('sine',.4,0,2.006)
          ring.detune.setValueAtTime(30,at)
          ring.detune.linearRampToValueAtTime(0,at+.059)
          osc('sine',.26,-3,2.997)
          osc('sine',.18,0,5.12,.14)
          break
        }
        case 'stack': {
          tone(3900,1430,.19,1.07)
          // Two slightly offset strings and a pick bend on longer notes.
          for(const cents of [-7,6]){
            const string=osc('stack',.72,cents)
            string.detune.setValueAtTime(cents+16,at)
            string.detune.linearRampToValueAtTime(cents,at+.039)
            if(duration>.36){
              string.detune.setValueAtTime(cents,at+duration*.58)
              string.detune.linearRampToValueAtTime(cents+22,at+duration*.76)
              string.detune.linearRampToValueAtTime(cents,at+duration*.94)
            }
          }
          break
        }
        case 'flute': {
          tone(420,2150,Math.min(.31,duration))
          const wind=osc('flute',.91)
          wind.detune.setValueAtTime(-24,at)
          wind.detune.linearRampToValueAtTime(0,at+.112)
          const vibrato=ctx.createOscillator(), depth=ctx.createGain()
          vibrato.frequency.value=4.6
          depth.gain.setValueAtTime(0,at+.15)
          depth.gain.linearRampToValueAtTime(15,at+.58)
          vibrato.connect(depth).connect(wind.detune)
          start(vibrato,at,end)
          break
        }
        case 'prism':
          // Cut off the sharp leading edge on the way into the chorus.
          tone(1080,4270,Math.min(duration,.22),1.23)
          osc('sawtooth',.47,-14)
          osc('sawtooth',.44,15)
          osc('lead',.61)
          osc('sawtooth',.29,-4,2)
          break
        case 'clav':
          tone(freq*12,freq*2.1,.105,3)
          osc('clav',1.1)
          break
        case 'fret': {
          tone(Math.min(8700,freq*16),freq*3,.32,1.3)
          const wire=osc('fret',.98)
          wire.detune.setValueAtTime(23,at)
          wire.detune.exponentialRampToValueAtTime(1,at+.043)
          osc('fret',.29,-6)
          break
        }
        case 'round':
          tone(freq*13,freq*3,.21,1.8)
          osc('round',.95)
          osc('sine',.34)
          break
        case 'felt':
          tone(3700,860,.61)
          osc('felt',.9)
          osc('triangle',.18,-4)
          break
        case 'bell':
          tone(7300,1300,.41)
          osc('sine',.87)
          osc('sine',.24,0,2.01)
          osc('sine',.14,0,4.19)
          break
        case 'bow':
          tone(380,2450,Math.min(1.8,duration))
          osc('bow',.73,-6)
          osc('bow',.66,8)
          break
        case 'reese':
          tone(345,1120,Math.min(.43,duration),2.1)
          osc('sine',.81)
          osc('sawtooth',.47,-13,2)
          osc('sawtooth',.46,13,2)
          break
        case 'flare':
          tone(4900,1520,.23,1.54)
          osc('sawtooth',.63,8)
          osc('sawtooth',.57,-7)
          osc('lead',.53)
          break
        case 'pad':
          tone(560,1860,1.45)
          osc('sawtooth',.62,-7)
          osc('sawtooth',.61,8)
          osc('triangle',.19,2,2)
          break
        case 'keys':
          tone(6600,1250,.46)
          osc('keys',.79)
          osc('triangle',.28,4)
          break
        case 'brass':
          tone(3200,750,.28,1.22)
          osc('sawtooth',.68,-10)
          osc('sawtooth',.65,6)
          break
        case 'sub':
          tone(410,240,.23)
          osc('sub',1)
          break
        case 'bass':
          tone(freq*13,freq*3,.155,1.6)
          osc('bass',.92)
          osc('sine',.38)
          break
        case 'pluck':
          tone(freq*8,freq*1.3,.175,3.1)
          osc('pluck',1)
          break
        case 'lead': {
          tone(4600,2150,.45)
          osc('lead',.77,5)
          const line=osc('sawtooth',.41,-8)
          line.detune.setValueAtTime(-41,at)
          line.detune.linearRampToValueAtTime(-8,at+.042)
          const lfo=ctx.createOscillator(), depth=ctx.createGain()
          lfo.frequency.value=5.4
          depth.gain.setValueAtTime(0,at+.09)
          depth.gain.linearRampToValueAtTime(12,at+.43)
          lfo.connect(depth).connect(line.detune)
          start(lfo,at,end)
          break
        }
      }
    }
    return {play,stop(at) {
      for(const source of live) source.stop(at)
      live.clear()
    }}
  }
}

import {pinStrike,seatLoad} from '../cabin.js'
// The station deck carries the regular car and its reflections. Only sounds
// coupled to the cabin cross the airlock: feed pumps, steering jets through
// the frame, navigation tones and magnetic capture.
import {RaceAudio} from '../audio.js'
import {ports,magnet,differential} from './systems.js'
import {length} from './course.js'

const {min,max,abs,hypot,sin,PI}=Math
const clamp=x=>max(0,min(1,x))

// A quiet, slightly detuned pair of pumps. All partials and the slow beat
// complete integer cycles across the two-second buffer.
function feedPumps(ctx){
  const hz=24000
  const buffer=ctx.createBuffer(2,2*hz,hz)
  for(let side=0;side<2;side++){
    const out=buffer.getChannelData(side)
    for(let i=0;i<out.length;i++){
      const t=2*PI*i/hz
      const rotor=58*t+.11*sin((3+side)*t)
      out[i]=.145*sin(rotor)+.081*sin(2*rotor+side*.5*t)+.042*sin(3*rotor+sin(t))
    }
  }
  return buffer
}

export class OrbitAudio {
  start(){
    if(!globalThis.AudioContext)return
    if(this.mix){
      this.mix.ctx.resume()
      return
    }
    const mix=this.mix=new RaceAudio(length)
    mix.setVolume(0)
    mix.start()
    this.muted=true
    this.lastRate=this.playback=1
    this.tones=new Set()
    this.driver={draft:0}
    this.race=null
    const ctx=mix.ctx
    // Place the entire exterior mix upstream of the seal filter so an
    // exhaust transient or delayed wall echo cannot leak out into vacuum.
    mix.mix.disconnect(mix.limiter)
    const seal=ctx.createBiquadFilter(), outside=ctx.createGain()
    seal.type='lowpass'
    seal.frequency.value=18500
    outside.gain.value=0
    mix.mix.connect(seal).connect(outside).connect(mix.limiter)
    const pan=ctx.createStereoPanner()
    pan.connect(mix.limiter)
    this.cabin={
      seal,outside,pan,
      slide:mix.loop(mix.gears.source.buffer,'lowpass',1750,0,.12,mix.limiter),
      vents:mix.loop(mix.hiss,'bandpass',930,.9,1.53,mix.limiter),
      pumps:mix.loop(feedPumps(ctx),'lowpass',640,0,0,mix.limiter),
      burn:mix.loop(mix.hiss,'lowpass',240,.45,.23,mix.limiter),
      retro:mix.loop(mix.hiss,'bandpass',620,1.45,.75,mix.limiter),
      locking:mix.loop(mix.gears.source.buffer,'bandpass',392,2.5,.48,mix.limiter),
      shell:mix.loop(mix.hiss,'bandpass',99,3.1,.16,mix.limiter),
      trim:mix.loop(mix.hiss,'bandpass',1320,1.16,2.43,pan)
    }
  }

  // Both transient types share the limiter and the user's master volume.
  // The instruments are heard inside the sealed shell even on the chase cam.
  cue(hz,level,duration,delay=0){
    const {ctx,limiter,hit}=this.mix
    const rate=this.playback,t=ctx.currentTime+delay/rate
    const source=hz?ctx.createOscillator():ctx.createBufferSource()
    if(hz)source.frequency.value=hz*rate
    else {source.buffer=hit;source.playbackRate.value=rate}
    const gain=ctx.createGain()
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(level,t+.006/rate)
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration/rate)
    source.connect(gain).connect(limiter)
    this.tones.add(source)
    source.onended=()=>this.tones.delete(source)
    source.start(t)
    source.stop(t+duration/rate)
  }

  events(race,p,dt){
    const lamps=Math.ceil(race.countdown),rate=this.playback
    const first=this.race!==race||race.time<this.time
    const reset=!first&&p.resets!==this.resets
    const live=!first&&!reset&&!this.muted&&abs(p.s-this.s)<max(18,dt*130)
    if((first&&lamps>0)||(live&&lamps<this.lamps))this.mix.beep(!lamps)
    this.travel=0
    if(!live){
      this.mix.prevPlayer=null
      if(reset&&!this.muted)this.cue(196,.105,.43)
    }else{
      this.travel=clamp((abs(p.canopy-this.canopy)+.74*abs(p.jets-this.jets))/dt)
      const lock=pinStrike(this.canopy,p.canopy)
      if(lock<0)this.mix.latch(.21,1.33*rate,true)
      if(lock>0){
        this.cue(0,.10,.09,.045)
        this.mix.latch(.35,1.02*rate)
        this.cue(880,.065,.32,.11)
      }
      // The hatch catches at full swing. The heavier runners hit their
      // stops before the sharp final click of the bayonet locks.
      if(this.jets<.26&&p.jets>=.26)this.mix.latch(.12,1.27*rate)
      if(this.jets<.47&&p.jets>=.47){
        this.cue(0,.054,.086)
        this.cue(0,.046,.064,.068)
      }
      if(this.jets>.72&&p.jets<=.72)this.mix.latch(.105,1.63*rate,true)
      if(this.jets<.66&&p.jets>=.66)this.mix.latch(.162,.81*rate)
      if(this.jets<1&&p.jets===1)this.mix.latch(.26,1.56*rate)
      if(this.jets>.18&&p.jets<=.18)this.mix.latch(.105,1.31*rate,true)
      if(this.jets>0&&p.jets===0)this.mix.latch(.17,.86*rate,true)
      if(this.canopy>0&&p.canopy===0)this.mix.latch(.18,1.42*rate,true)
      if(!this.air&&p.air){
        this.cue(220,.12,.72)
        this.cue(330,.083,.9,.092)
      }
      if(p.gates>this.gates){
        const note=[0,554.37,659.26,880][p.gates]||880
        this.cue(note,.103,.43)
        this.cue(1.5*note,.065,.57,.088)
      }
      if(this.pressure<99&&differential(p)>=99){
        this.cue(0,.13,.11)
        this.cue(1235,.039,.21,.078)
      }
      if(p.capture&&!this.capture){
        this.cue(660,.09,.43)
        this.cue(440,.11,.54,.105)
        this.cue(220,.1,.72,.21)
      }
      if(this.air&&!p.air){
        this.mix.prevPlayer=null
        this.cue(0,.31+.43*p.impact,.25)
      }else if(p.air&&p.impact>this.impact+.1)this.cue(0,.21+.43*p.impact,.2)
    }
    this.race=race
    this.time=race.time
    this.lamps=lamps
    this.s=p.s
    this.resets=p.resets
    this.canopy=p.canopy
    this.jets=p.jets
    this.gates=p.gates
    this.air=p.air
    this.capture=p.capture
    this.impact=p.impact
    this.pressure=differential(p)
  }

  update(dt,race,view=0,volume=1,rate=1){
    const mix=this.mix
    if(!mix)return
    if(!(volume>0)||!race?.player)return this.mute()
    this.playback=race.replay?rate:1
    dt*=this.playback
    if(race.replay){
      if(!(dt>0)||(race===this.race&&race.time===this.time))return this.mute()
      if(race===this.race&&abs(race.time-this.time-dt)>.025)this.mute()
    }
    if(!(dt>0))return
    const p=race.player
    this.events(race,p,dt)
    this.muted=false
    if(mix.volume!==volume)mix.setVolume(volume)
    if(!p.air){
      // Replays keep poses, not the tyre solver. Maintain one driver
      // identity for shift detection and reconstruct its velocity axis.
      const deck=race.replay?race.cars:race.road.cars
      const driver=race.replay?Object.assign(this.driver,p,{
        yaw:p.heading,heading:p.heading+p.drift
      }):deck[p.id]
      const others=deck.filter(d=>{
        const c=race.cars[d.id]
        return d.id!==p.id&&!c.air&&!c.ghost&&c.finishTime===null
      })
      mix.update(dt,driver,others,null,false,view,this.playback)
    }
    const t=mix.ctx.currentTime
    const set=(param,value,response=.04)=>param.setTargetAtTime(value,t,response)
    const {seal,outside,slide,vents,pumps,burn,retro,trim,pan,shell,locking}=this.cabin
    if(this.lastRate!==this.playback){
      for(const voice of [burn,retro,shell,trim])set(voice.source.playbackRate,this.playback)
      this.lastRate=this.playback
    }
    const closed=p.canopy*(view===0?1:.61)
    set(seal.frequency,18500*.055**closed,.073)
    // Lose the outside mix as the pressure falls in the launch lock.
    const pressure=this.pressure/101.3
    const exchange=4*pressure*(1-pressure)
    set(outside.gain,p.air?0:(1-.51*closed)*(1-pressure),p.air?.029:.067)
    set(slide.gain.gain,.24*this.travel)
    set(slide.source.playbackRate,(.27+.24*p.canopy+.13*p.jets)*this.playback)
    set(vents.gain.gain,.086*p.canopy+.32*this.travel+.18*exchange+.26*seatLoad(p.canopy))
    // A pressurising seal whistles as the last gap closes, then
    // settles to the low cabin ventilation note as pressure equalises.
    set(vents.filter.frequency,510+1080*this.travel+740*exchange+1410*seatLoad(p.canopy),.074)
    set(vents.filter.Q,.75+.92*exchange)
    set(vents.source.playbackRate,(.87+.14*pressure+.28*this.travel)*this.playback)

    // Coasting should sound different from a powered pass at identical
    // speed. Drive the vibration from the actual burn, including the
    // autopilot's correction pulses and automatic braking before the dock.
    const forward=p.air?p.thrust:0, back=p.air?p.reverse:0
    const port=Math.max(...ports(p,-1)),starboard=Math.max(...ports(p,1))
    const jets=clamp(hypot(port,starboard))
    const capture=Number(p.capture)
    const power=clamp(forward+.81*back+.48*jets)
    set(pumps.gain.gain,.081*p.jets+.41*power+.27*capture,.095)
    set(pumps.source.playbackRate,(.83+.69*forward+.41*back+.18*jets+.25*capture)*this.playback,.157)
    set(burn.gain.gain,.61*forward+.33*back+.26*capture)
    set(burn.filter.frequency,148+294*forward+64*capture)
    set(retro.gain.gain,.41*back)
    set(retro.filter.frequency,570+680*back)
    set(pan.pan,.83*(starboard-port),.026)
    const field=capture*magnet(p.s)
    // Conduct a low body resonance through the seat. The locking ring
    // contributes a separate metallic whine with each passing coil.
    const coils=field*(.77+.23*sin(p.s*PI*.5))
    set(shell.gain.gain,.31*power+.34*coils,.021)
    set(shell.filter.frequency,78+63*power+41*coils)
    set(locking.gain.gain,.28*coils,.021)
    set(locking.source.playbackRate,(.22+.73*field)*this.playback)
    set(trim.gain.gain,.295*jets,.022)
    set(trim.filter.frequency,840+870*abs(p.jetY)+316*jets)
  }

  mute(){
    if(!this.mix||this.muted)return
    this.muted=true
    this.mix.setVolume(0)
    for(const source of this.tones)source.stop()
    this.tones.clear()
  }

  dispose(){
    if(!this.mix)return
    this.mute()
    this.mix.output.disconnect()
    if(this.mix.ctx.state!=='closed')this.mix.ctx.close()
    this.mix=this.cabin=this.race=this.driver=null
  }
}

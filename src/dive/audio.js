// Airborne sound is attenuated through the pressure canopy. Pump vibration
// and turbulent water coupled into the hull bypass the exterior low-pass.
import {pressure,cavitation} from './hydrodynamics.js'
import {RaceAudio} from '../audio.js'
import {length} from './course.js'

const {max,min,abs,hypot,sin,PI,exp}=Math
const clamp=x=>min(1,max(0,x))

// A pair of seven-blade impellers. The shaft, passing blades and housing
// resonate at different frequencies. The channels drift half a cycle per
// second relative to each other and meet again at the loop seam.
function pumpBuffer(ctx){
  const rate=24000,buffer=ctx.createBuffer(2,rate*2,rate)
  for(let channel=0;channel<2;channel++){
    const samples=buffer.getChannelData(channel)
    for(let i=0;i<samples.length;i++){
      const t=i*2*PI/rate
      const shaft=(52+channel*.5)*t+.072*sin(7*t)+.019*sin(31*t)
      samples[i]=.138*sin(shaft)+.073*sin(2*shaft)+.048*sin(7*shaft)
        +.024*sin(14*shaft)*(.7+.3*sin(9*t))
    }
  }
  return buffer
}

// Damped, rising resonances of tiny air pockets trapped under the skirts.
// A fixed seed makes the texture repeatable for offline listening tests.
function bubbleBuffer(ctx){
  const rate=24000,buffer=ctx.createBuffer(2,rate*4,rate)
  let seed=91
  const roll=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let channel=0;channel<2;channel++){
    const samples=buffer.getChannelData(channel)
    for(let i=0;i<940;i++){
      const start=Math.floor(roll()*samples.length)
      const size=roll()**3
      const pitch=2*PI*(320+(1-size)*(420+roll()*2900))/rate
      const decay=exp(-1/(rate*(.003+size*.023)))
      for(let j=0,amp=.066+.16*size;amp>.001;j++,amp*=decay){
        const phase=j*pitch*(1+.000081*j)
        samples[(start+j)%samples.length]+=amp*sin(phase)
      }
    }
  }
  return buffer
}

export class DiveAudio{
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
    this.race=null
    const ctx=mix.ctx
    const seal=ctx.createBiquadFilter(),outside=ctx.createGain()
    seal.type='lowpass'
    seal.frequency.value=18000
    outside.gain.value=0
    mix.mix.disconnect(mix.limiter)
    mix.mix.connect(seal).connect(outside).connect(mix.limiter)
    const pan=ctx.createStereoPanner()
    pan.connect(mix.limiter)
    const pump=pumpBuffer(ctx)
    this.cabin={
      seal,outside,pan,
      motor:mix.loop(pump,'lowpass',670,0,0,mix.limiter),
      bubbles:mix.loop(bubbleBuffer(ctx),'lowpass',1080,.35,0,mix.limiter),
      rush:mix.loop(mix.hiss,'lowpass',216,.48,.44,mix.limiter),
      servo:mix.loop(mix.gears.source.buffer,'lowpass',1630,.13,.12,mix.limiter),
      wake:mix.loop(mix.hiss,'bandpass',1400,.83,1.65,mix.limiter),
      passing:mix.loop(pump,'lowpass',430,.9,1.37,pan)
    }
  }

  // A short filtered wash on immersion and a brighter spray on exit.
  wash(entering){
    const {ctx,hiss,limiter}=this.mix,t=ctx.currentTime
    const source=ctx.createBufferSource(),tone=ctx.createBiquadFilter(),gain=ctx.createGain()
    source.buffer=hiss
    tone.type='lowpass'
    tone.frequency.setValueAtTime(entering?5400:290,t)
    tone.frequency.exponentialRampToValueAtTime(entering?220:4200,t+.32)
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(.55,t+.08)
    gain.gain.exponentialRampToValueAtTime(.001,t+1.26)
    source.connect(tone).connect(gain).connect(limiter)
    source.start(t)
    source.stop(t+1.26)
  }

  events(dt,race,p){
    const first=this.race!==race||race.time<this.time
    const live=!first&&!this.muted&&p.resets===this.resets&&abs(p.s-this.s)<max(18,dt*130)
    const lamps=Math.ceil(race.countdown)
    if((first&&lamps>0)||(live&&lamps<this.lamps))this.mix.beep(!lamps)
    this.travel=0
    // The cockpit crosses the waterline before the wheels leave the ramp.
    const immersed=p.depth>1
    if(live){
      this.travel=clamp((abs(p.canopy-this.canopy)+.6*abs(p.covers-this.covers)+
        .81*abs(p.jets-this.jets)+.45*abs(p.fins-this.fins))/dt)
      if(p.canopy===1&&this.canopy<1)this.mix.latch(.37,1.66)
      if(p.covers===1&&this.covers<1)this.mix.latch(.22,1.22)
      if(p.canopy===0&&this.canopy>0)this.mix.latch(.19,1.4,true)
      if(p.jets===0&&this.jets>0)this.mix.latch(.17,.92,true)
      if(immersed!==this.immersed)this.wash(immersed)
      if(p.air&&p.impact>this.impact+.08){
        const {ctx,hit,limiter}=this.mix
        const source=ctx.createBufferSource(),gain=ctx.createGain()
        source.buffer=hit
        source.playbackRate.value=.66
        gain.gain.value=.21+.53*p.impact
        source.connect(gain).connect(limiter)
        source.start()
      }
    }
    if(!live||this.air!==p.air)this.mix.prevPlayer=null
    this.race=race
    this.time=race.time
    this.lamps=lamps
    this.immersed=immersed
    for(const key of ['s','resets','canopy','covers','jets','fins','impact','air'])this[key]=p[key]
  }

  update(dt,race,view=0,volume=1){
    const mix=this.mix
    if(!mix)return
    if(!(volume>0)||!race?.player||race.replay)return this.mute()
    if(!(dt>0))return
    const p=race.player
    this.events(dt,race,p)
    this.muted=false
    if(mix.volume!==volume)mix.setVolume(volume)
    if(!p.air){
      const road=race.road.cars
      const others=road.filter(d=>{
        const c=race.cars[d.id]
        return !c.air&&!c.ghost&&c.finishTime===null
      })
      mix.update(dt,road[p.id],others,null,false,view)
    }
    const t=mix.ctx.currentTime
    const set=(param,value,tau=.047)=>param.setTargetAtTime(value,t,tau)
    const {seal,outside,motor,bubbles,rush,servo,wake,passing,pan}=this.cabin
    const water=clamp((p.depth-.15)/1.17)
    const closed=p.canopy*(view===0?1:.49)
    set(seal.frequency,18000*.092**closed*.18**water)
    set(outside.gain,p.air?0:(1-.48*closed)*(1-.96*water))
    set(servo.gain.gain,.26*this.travel)
    set(servo.source.playbackRate,.26+.24*p.canopy+.15*p.jets)

    // A coasting pass, a braking turn and a powered dive can travel at the
    // same speed. Use actual pump load for the pitch and flow for the roar.
    const load=p.air?clamp(p.thrust+.78*p.reverse+.26*hypot(p.jetX,p.jetY)):0
    const flow=clamp((p.speed-p.current)/62)
    set(motor.gain.gain,p.jets*(.056+.18*water+.55*load),.082)
    set(motor.source.playbackRate,.73+.62*load+.16*flow,.143)
    set(motor.filter.frequency,435+load*590)
    const collapse=cavitation(p),eddies=p.turbulence||0
    set(bubbles.gain.gain,water*(.08+.16*flow+.31*collapse+.11*eddies))
    set(bubbles.filter.frequency,(890+collapse*702)/pressure(p.y)**.16)
    set(rush.gain.gain,water*(.12+.56*flow+.27*load))
    set(rush.filter.frequency,125+220*flow+80*eddies)
    set(wake.gain.gain,.27*flow*(water*.48+(1-water)*p.wetTyres)+.32*water*eddies)
    set(wake.filter.frequency,water>0?320+840*load:1800)

    // Blend the power from all nearby pumps, including true vertical
    // separation. A change of nearest rival must not jump across the stereo
    // field in one frame as traffic rejoins from the deep branch.
    let energy=0,side=0,pitch=0
    if(p.air)for(const other of race.cars){
      if(other.id===p.id||!other.air||other.ghost||other.finishTime!=null)continue
      const dx=other.x-p.x
      const d=hypot(dx,other.s-p.s,other.y-p.y,2)
      if(d>=35)continue
      const weight=(1-d/35)**4
      energy+=weight
      side+=weight*dx/d
      pitch+=weight*(.89+.42*other.thrust+.08*other.reverse)
    }
    set(passing.gain.gain,.32*clamp(Math.sqrt(energy)))
    set(passing.source.playbackRate,energy?pitch/energy:1)
    set(pan.pan,energy?side/energy:0)
  }

  mute(){
    if(!this.mix||this.muted)return
    this.muted=true
    this.mix.setVolume(0)
  }

  dispose(){
    if(!this.mix)return
    this.mute()
    this.mix.output.disconnect()
    if(this.mix.ctx.state!=='closed')this.mix.ctx.close()
    this.mix=this.cabin=this.race=null
  }
}

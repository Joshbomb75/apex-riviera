import {pinStrike} from '../cabin.js'
// Airborne sound is attenuated through the pressure canopy. Pump vibration
// and turbulent water coupled into the hull bypass the exterior low-pass.
import {pressure,cavitation,wakeAt} from './hydrodynamics.js'
import {RaceAudio} from '../audio.js'
import {length} from './course.js'

const {max,min,abs,hypot,sin,PI,exp}=Math
const clamp=x=>min(1,max(0,x))
const tau=2*PI

// Near the surface, broad slow breakers and a thin stereo layer of foam.
// The deeper channel receives just a rolling low-frequency pressure bed.
// Two different swell periods keep the centre from pulling to one side.
function seaBuffer(ctx){
  const hz=16000,b=ctx.createBuffer(2,9*hz,hz)
  let seed=818
  for(let ch=0;ch<2;ch++){
    const out=b.getChannelData(ch)
    let body=0,foam=0
    for(let i=0;i<out.length;i++){
      const t=tau*i/out.length
      const swell=.57+.27*sin(3*t+.74*ch)+.16*sin(5*t+ch*1.28)
      const n=(seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1
      body+=.061*(n-body)
      foam+=.42*(n-foam)
      out[i]=(body*(.84+.53*swell)+.17*swell*swell*foam)*min(1,i/250,(out.length-i)/250)
    }
  }
  return b
}

// The hull flexes in short, irregular steps. Two damped modes ring after
// each slip while the pitch of the strained panel slides down as it settles.
function flexBuffer(ctx){
  const hz=24000,b=ctx.createBuffer(1,hz,hz),y=b.getChannelData(0)
  for(const [start,level,frequency] of [[0,.31,79],[.065,.1,122],[.087,.22,81],
    [.184,.12,145],[.196,.18,167],[.227,.09,154],[.319,.067,189]]){
    const first=Math.round(start*hz)
    for(let i=first;i<y.length;i++){
      const t=(i-first)/hz
      const phase=tau*frequency*(t+.013*(1-exp(-14*t)))
      const attack=1-exp(-440*t)
      y[i]+=level*attack*(exp(-8*t)*sin(phase)+exp(-15*t)*(
        .74*sin(phase*2.32)+.32*sin(phase*5.13)+.12*sin(phase*8.61)))
    }
  }
  return b
}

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
      const blade=7*shaft+.11*sin(2*shaft)
      const ripple=.81+.13*sin(t*1.5+channel)+.06*sin(7*t)
      samples[i]=.111*sin(shaft)+.069*sin(2*shaft)+ripple*(.048*sin(blade)
        +.024*sin(2*blade)+.012*sin(3*blade)+.019*sin(5*shaft))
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
      // Large pockets break into progressively smaller, brighter pairs.
      const pops=size>.73?3:1
      for(let k=0;k<pops;k++){
        const offset=start+Math.floor(k*rate*(.016+.037*roll()))
        for(let j=0,amp=(.066+.16*size)/(1+k);amp>.001;j++,amp*=decay){
          const phase=j*pitch*(1+.38*k+.000081*j)
          samples[(offset+j)%samples.length]+=amp*sin(phase)
        }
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
    const pump=pumpBuffer(ctx),shearPan=ctx.createStereoPanner()
    shearPan.connect(mix.limiter)
    this.tails=new Set()
    this.driver={}
    this.cabin={
      seal,outside,pan,shearPan,flex:flexBuffer(ctx),
      sea:mix.loop(seaBuffer(ctx),'lowpass',1560,.35,0,mix.limiter),
      shear:mix.loop(mix.hiss,'bandpass',572,1.2,2.38,shearPan),
      motor:mix.loop(pump,'lowpass',670,0,0,mix.limiter),
      bubbles:mix.loop(bubbleBuffer(ctx),'lowpass',1080,.35,0,mix.limiter),
      rush:mix.loop(mix.hiss,'lowpass',216,.48,.44,mix.limiter),
      servo:mix.loop(mix.gears.source.buffer,'lowpass',1630,.13,.12,mix.limiter),
      wake:mix.loop(mix.hiss,'bandpass',1400,.83,1.65,mix.limiter),
      passing:mix.loop(pump,'lowpass',430,.9,1.37,pan)
    }
  }

  // Finite, dry transients are downstream of the canopy. Keep handles so
  // an underwater seek cannot carry a splash into an unrelated road shot.
  pulse(buffer,rate,level,pan,attack,length,from,to,delay=0){
    const {ctx,limiter}=this.mix
    const start=ctx.currentTime+delay/this.playback
    const end=start+length/this.playback
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
    const gain=ctx.createGain(),position=ctx.createStereoPanner()
    src.buffer=buffer
    src.playbackRate.value=rate*this.playback
    const span=end-start
    filter.type='lowpass'
    filter.frequency.setValueAtTime(from,start)
    filter.frequency.exponentialRampToValueAtTime(to,start+.38*span)
    gain.gain.setValueAtTime(0,start)
    gain.gain.linearRampToValueAtTime(level,start+attack/this.playback)
    gain.gain.exponentialRampToValueAtTime(.0001,end)
    position.pan.value=pan
    src.connect(filter).connect(gain).connect(position).connect(limiter)
    this.tails.add(src)
    src.onended=()=>this.tails.delete(src)
    src.start(start)
    src.stop(end)
  }

  clearTails(){
    for(const src of this.tails)src.stop()
    this.tails.clear()
  }

  wash(entering,p){
    const {hiss,hit}=this.mix
    const bubbles=this.cabin.bubbles.source.buffer
    const force=.36+.64*clamp(hypot(p.speed/65,p.vertical/11))
    // A broad bow slap collapses into muffled bubbles as the seal goes
    // under. On exit the two outboard drains clear a little out of phase.
    if(entering){
      this.pulse(hit,.58,.41*force,0,.006,.45,850,156)
      this.pulse(hiss,.86,.64*force,0,.062,1.39,5700,223)
      this.pulse(bubbles,.73,1.27*force,-.24,.093,1.85,2260,741,.044)
    }else{
      this.pulse(hiss,1,.56*force,0,.12,1.44,375,4980)
      for(const side of [-1,1]){
        this.pulse(bubbles,1+.13*side,.92*force,.63*side,.082,2.6,1070,3800,.19+.083*side)
      }
    }
  }

  events(dt,race,p){
    const elapsed=race.time-this.time
    // Replay objects may be reconstructed every draw. Detect cuts with
    // the playhead and recovery marker, not the identity of a frame.
    const first=race.replay?!this.race?.replay||elapsed<0||
      abs(elapsed-dt)>.06||race.cutTime!==this.cutTime:this.race!==race||elapsed<0
    const live=!first&&!this.muted&&p.resets===this.resets&&abs(p.s-this.s)<max(18,dt*130)
    if(!live){
      this.clearTails()
      this.flexAfter=0
    }
    const lamps=Math.ceil(race.countdown)
    if((first&&lamps>0)||(live&&lamps<this.lamps))this.mix.beep(!lamps)
    this.travel=0
    // The cockpit crosses the waterline before the wheels leave the ramp.
    const immersed=p.depth>1
    if(live){
      this.travel=clamp((abs(p.canopy-this.canopy)+.6*abs(p.covers-this.covers)+
        .81*abs(p.jets-this.jets)+.45*abs(p.fins-this.fins))/dt)
      const lock=pinStrike(this.canopy,p.canopy)
      if(this.canopy<.90&&p.canopy>=.90)
        this.pulse(this.mix.hiss,.87,.25,0,.034,.49,4200,460)
      if(lock>0){
        this.mix.latch(.32,1.66*this.playback)
        this.pulse(this.mix.hit,1.35,.17,.48,.004,.11,2330,677,.042)
      }else if(lock<0){
        this.pulse(this.mix.hiss,.76,.25,0,.024,.55,980,4110)
        this.mix.latch(.17,1.4*this.playback,true)
      }
      // Two detents as the nested shutters take up their rails, followed
      // by the separate plane lock at the end of the pump stroke.
      for(const step of [.34,.68]){
        if(this.covers<step&&p.covers>=step || this.covers>=step&&p.covers<step)
          this.pulse(this.mix.hit,.85+.8*step,.10,.5-step,.003,.072,1660,380)
      }
      if(p.fins>=.985&&this.fins<.985)this.mix.latch(.105,1.85*this.playback)
      if(p.covers===1&&this.covers<1)this.mix.latch(.22,1.22)
      if(p.canopy===0&&this.canopy>0)this.mix.latch(.19,1.4,true)
      if(p.jets===0&&this.jets>0)this.mix.latch(.17,.92,true)
      if(p.jets===1&&this.jets<1)this.mix.latch(.2,.79)
      if(immersed!==this.immersed)this.wash(immersed,p)
      if(p.air&&p.impact>this.impact+.08)
        this.pulse(this.mix.hit,.66,.21+.53*p.impact,0,.005,.51,830,287)
      // Entering the deep channel adds two pressure changes. Hysteresis
      // and a hold-off avoid chattering as the pilot trims across a level.
      if(p.air&&race.time>=this.flexAfter&&abs(p.vertical)>1.1){
        const down=p.depth>this.depth
        for(const threshold of [11,25,42]){
          const depth=threshold+(down?1:-1)
          if(down?this.depth<depth&&p.depth>=depth:this.depth>depth&&p.depth<=depth){
            const stress=clamp(abs(p.vertical)/11)
            this.pulse(this.cabin.flex,(down?.92:1.18)-depth*.004,
              .23+.29*stress,threshold===25?.42:-.32,.004,1.13,1520,620)
            this.flexAfter=race.time+1.4
            break
          }
        }
      }
    }
    if(!live||this.air!==p.air)this.mix.prevPlayer=null
    this.race=race
    this.time=race.time
    this.depth=p.depth
    this.cutTime=race.cutTime
    this.lamps=lamps
    this.immersed=immersed
    for(const key of ['s','resets','canopy','covers','jets','fins','impact','air'])this[key]=p[key]
    return live
  }

  update(dt,race,view=0,volume=1,playback=1){
    const mix=this.mix
    if(!mix)return
    if(!(volume>0)||!race?.player||!(playback>0)||race.paused)return this.mute()
    if(!(dt>0))return
    const p=race.player
    this.playback=playback
    const live=this.events(dt*playback,race,p)
    this.muted=false
    if(mix.volume!==volume)mix.setVolume(volume)
    if(!p.air){
      // Replays store the audible car channels, without a road solver.
      // Keep one stable object for RaceAudio's shift and turbo detectors.
      const road=race.replay?race.cars:race.road.cars
      const driver=race.replay?Object.assign(this.driver,p,{
        yaw:p.heading,draft:0,omegaRL:p.wheelOmega,omegaRR:p.wheelOmega
      }):road[p.id]
      const others=road.filter(d=>{
        const c=race.cars[d.id]
        return c.id!==p.id&&!c.air&&!c.ghost&&c.finishTime==null
      })
      mix.update(dt*playback,driver,others,null,false,view,playback)
    }
    const t=mix.ctx.currentTime
    const set=(param,value,tau=.047)=>param.setTargetAtTime(value,t,live?tau:.009)
    const {seal,outside,motor,bubbles,rush,servo,wake,passing,pan,sea,shear,shearPan}=this.cabin
    const water=clamp((p.depth-.15)/1.17)
    const closed=p.canopy*(view===0?1:.49)
    set(seal.frequency,18000*.092**closed*.18**water)
    set(outside.gain,p.air?0:(1-.48*closed)*(1-.96*water))
    set(servo.gain.gain,.26*this.travel)
    set(servo.source.playbackRate,(.26+.24*p.canopy+.15*p.jets)*playback)
    const depth=clamp(p.depth/48)
    const surface=clamp(1-abs(p.y)/11)
    set(sea.gain.gain,.03+.077*surface+.059*depth)
    set(sea.source.playbackRate,(1-.23*depth)*playback)
    set(sea.filter.frequency,(2420-2030*water-212*depth)*(1-.37*closed))

    // A coasting pass, a braking turn and a powered dive can travel at the
    // same speed. Use actual pump load for the pitch and flow for the roar.
    const load=p.air?clamp(p.thrust+.78*p.reverse+.26*hypot(p.jetX,p.jetY)):0
    const flow=clamp((p.air?hypot(-p.vz-p.current,p.vx,p.vertical):p.speed)/62)
    const across=clamp(hypot(p.vx,p.vertical)/12)
    const collapse=cavitation(p),current=clamp(p.current/1.1)
    let eddies=p.air?p.turbulence||0:0
    if(race.replay&&p.air){
      for(const c of race.cars)eddies=clamp(eddies+(wakeAt(p,c,c.s-p.s,race.time)?.amount||0))
    }
    set(motor.gain.gain,p.jets*(.056+.18*water+.54*load),.082)
    set(motor.source.playbackRate,(.73+.62*load+.16*flow)*playback,.143)
    set(motor.filter.frequency,435+load*680-154*depth)
    set(bubbles.gain.gain,water*(.09+.17*flow+.55*collapse+.28*eddies+.31*p.reverse))
    set(bubbles.source.playbackRate,(.79+.23*load+.15*across)*playback)
    set(bubbles.filter.frequency,(1130+collapse*1210)/pressure(p.y)**.18)
    set(rush.gain.gain,water*(.13+.5*flow+.26*load+.26*current))
    set(rush.source.playbackRate,(.69+.37*flow)*playback)
    set(rush.filter.frequency,125+220*flow+80*eddies-91*depth)
    // Lateral slip and vertical manoeuvres put a separate turbulent sheet
    // across the canopy. The deep current is audible even while coasting.
    set(shearPan.pan,Math.tanh(-.11*p.vx-.3*p.jetX))
    set(shear.gain.gain,water*(.27*across+.35*current+.26*p.reverse+.2*eddies))
    set(shear.source.playbackRate,(.69+.39*across+.3*load)*playback)
    set(shear.filter.frequency,265+450*across+225*flow+172*current)
    set(wake.gain.gain,.27*flow*(water*.48+(1-water)*p.wetTyres)+.32*water*eddies)
    set(wake.source.playbackRate,(.84+.26*flow)*playback)
    set(wake.filter.frequency,1800+water*(840*load-1480))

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
    set(passing.source.playbackRate,(energy?pitch/energy:1)*playback)
    set(pan.pan,energy?side/energy:0)
  }

  mute(){
    if(!this.mix||this.muted)return
    this.muted=true
    this.clearTails()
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

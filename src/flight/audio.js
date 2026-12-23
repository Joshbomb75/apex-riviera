import {gridTone} from '../countdown.js'
// Share the road car's V6, driveline, wet ambience and soft limiter. The
// canyon has a much longer echo and the tyre paths fall away at the lip.
import {RaceAudio} from '../audio.js'
import {length} from './course.js'

const {min,max,abs,cos,sin,hypot} = Math
const clamp = (v, lo=0, hi=1) => min(hi,max(lo,v))
const noTraffic = []

// Forward velocity projected on a three-dimensional line of sight. Cars
// passing overhead should neither pan hard left/right nor sound alongside.
function radial(c, dx, dy, ds, range) {
  const horizontal=c.speed*cos(c.climb || 0), heading=c.heading || 0
  return (horizontal*(dx*sin(heading)+ds*cos(heading))+dy*c.vertical)/range
}

export class FlightAudio {
  start() {
    if (!globalThis.AudioContext) return
    if (this.mix) {
      this.mix.start()
      return
    }
    const mix=new RaceAudio(length)
    mix.setVolume(0)
    mix.start()
    const ctx=mix.ctx
    this.mix=mix
    this.driver={}
    this.rivals=[]
    this.race=null
    this.muted=true
    this.lastRate=this.playback=1
    this.tones=new Set()

    // Fade contact sounds together without cutting the engine or individual
    // rain impacts on the visor. The normal V6 and turbo keep running.
    const ground=this.ground=ctx.createGain()
    ground.connect(mix.mix)
    for (const node of [mix.road.gain,mix.tread.gain,mix.kerbPan,mix.floor.gain,mix.tyrePan]) {
      node.disconnect(mix.mix)
      node.connect(ground)
    }
    mix.walls[0].tail.delay.delayTime.value=.187
    mix.walls[1].tail.delay.delayTime.value=.233
    this.servo=mix.loop(mix.hiss,'bandpass',740,4.5,1.13,mix.bus)
    this.drive=mix.loop(mix.gears.source.buffer,'lowpass',2100,0,.15,mix.bus)
    this.wingPan=ctx.createStereoPanner()
    this.wingPan.connect(mix.mix)
    this.airflow=mix.loop(mix.hiss,'bandpass',1180,.77,.15,this.wingPan)
    // The wingtip vortex becomes tonal at high local load. The quiet
    // flutter under it remains broadband so the stall cue stays distinct.
    this.vortex=mix.loop(mix.hiss,'bandpass',650,6,.49,this.wingPan)
    this.shudder=mix.loop(mix.hiss,'lowpass',180,.5,2.61)
  }

  // Flight computer chimes stay dry and centred. The latch and touchdown
  // transients below travel through the motor bus and echo off the walls.
  tone(hz, level, span, delay=0) {
    const {ctx,mix}=this.mix
    const osc=ctx.createOscillator(), envelope=ctx.createGain()
    const rate=this.playback
    const t=ctx.currentTime+delay/rate
    osc.frequency.value=hz*rate
    envelope.gain.setValueAtTime(0,t)
    envelope.gain.linearRampToValueAtTime(level,t+.008/rate)
    envelope.gain.linearRampToValueAtTime(level*.78,t+.055/rate)
    envelope.gain.exponentialRampToValueAtTime(.0001,t+span/rate)
    osc.connect(envelope).connect(mix)
    this.tones.add(osc)
    osc.onended=()=>this.tones.delete(osc)
    osc.start(t)
    osc.stop(t+span/rate)
  }

  events(race,p,dt) {
    const mix=this.mix, rate=this.playback
    const first=race!==this.race || race.time<this.time
    const recovered=!first && p.resets!==this.resets
    const continuous=!first && !this.muted && !recovered &&
      abs(p.s-this.station)<max(20,dt*125)
    if (!continuous) {
      mix.prevPlayer=null
      this.stallAt=0
      if (recovered && !this.muted) this.tone(247,.085,.29)
    } else {
      if (this.deploy===0 && p.deploy>0) {
        mix.knock(.21,1.64*rate)
        mix.transient(mix.hiss,.64*rate,1.49*rate,.51,.51,1950)
      }
      // The hatch stops first, then two cross-bolts seat in the spar.
      // Trigger on crossings so a stopped car cannot repeat the sounds.
      if (this.deploy<.146 && p.deploy>=.146) mix.knock(.11,1.91*rate)
      if (this.deploy<.785 && p.deploy>=.785) mix.latch(.15,1.73*rate)
      if (this.deploy>.704 && p.deploy<=.704) mix.latch(.13,1.66*rate,true)
      if (this.deploy>.032 && p.deploy<=.032) mix.knock(.11,1.51*rate)
      if ((p.deploy===1 && this.deploy<1) || (p.deploy===0 && this.deploy>0))
        mix.latch(.24,(p.deploy===1?1.23:1.05)*rate,p.deploy===0)
      if (!this.air && p.air) mix.transient(mix.hiss,1.28*rate,.52*rate,.64,.74,680)
      if (p.gates>this.gates) {
        const root=p.gates===1 ? 784 : p.gates===2 ? 988 : 1175
        this.tone(root,.125,.34)
        this.tone(root*1.5,.103,.43,.074)
      }
      if (this.air && !p.air) {
        // The solver zeros vertical velocity at contact. Use the last sink
        // rate as well as the attenuated chassis impulse on the new frame.
        const sink=clamp(max(p.impact || 0,-this.vertical/9))
        mix.knock(.17+.33*sink,(.66+.18*sink)*rate)
        mix.transient(mix.hiss,1.7*rate,.67*rate,.47+.38*sink,.34,1320)
      }
      if (p.stall && p.air && race.time>=this.stallAt) {
        this.tone(523,.135,.16)
        this.tone(440,.116,.195,.106)
        this.stallAt=race.time+.64
      }
    }
    this.motion=continuous ? clamp((p.deploy-this.deploy)/dt*2.6,-1,1) : 0
    this.race=race
    this.time=race.time
    this.resets=p.resets
    this.station=p.s
    this.air=p.air
    this.gates=p.gates
    this.vertical=p.vertical
    this.deploy=p.deploy
  }

  traffic(cars,p,inside,length) {
    const mix=this.mix, t=mix.ctx.currentTime
    let i=0
    for (const car of cars) {
      if (car===p) continue
      if (!this.rivals[i]) {
        const pan=mix.ctx.createStereoPanner()
        pan.connect(mix.bus)
        const voice=mix.loop(mix.exhaust,'lowpass',1800,0,(.37+car.id*.41)%2,pan)
        this.rivals[i]={voice,pan}
      }
      const {voice,pan}=this.rivals[i++]
      let ds=car.s-p.s
      ds-=Math.round(ds/length)*length
      const dx=car.x-p.x, dy=(car.y || 0)-(p.y || 0)
      const range=hypot(dx,dy,ds,2)
      if (range>110 || car.ghost || car.finishTime!=null) {
        voice.gain.gain.setTargetAtTime(0,t,.07)
        continue
      }
      const proximity=1/(1+(range/11)**1.7)
      const shift=(343+radial(p,dx,dy,ds,range))/(343+radial(car,dx,dy,ds,range))
      const pitch=max(.25,car.rpm)*(15000/9000)*shift
      const bank=inside ? p.bank : 0
      const across=dx*cos(p.heading || 0)-ds*sin(p.heading || 0)
      const side=(across*cos(bank)+dy*sin(bank))/range
      pan.pan.setTargetAtTime(side,t,.027)
      voice.source.playbackRate.setTargetAtTime(pitch*this.playback,t,.027)
      voice.filter.frequency.setTargetAtTime(1050+proximity*3350,t,.035)
      voice.gain.gain.setTargetAtTime((.115+.16*car.throttle)*proximity,t,.042)
    }
    for (;i<this.rivals.length;i++) this.rivals[i].voice.gain.gain.setTargetAtTime(0,t,.05)
  }

  update(dt,race,view=0,volume=1,rate=1) {
    const mix=this.mix
    if (!mix) return
    gridTone(this,race,volume)
    if (!(volume>0) || !race?.player) return this.mute()
    // Derivatives use simulation seconds. The Web Audio clock stays in
    // real seconds, so change the pitch of each voice only once.
    this.playback=race.replay?rate:1
    dt*=this.playback
    if (race.replay) {
      if (!(dt>0) || (race===this.race && race.time===this.time)) return this.mute()
      if (race===this.race && abs(race.time-this.time-dt)>.025) this.mute()
    }
    if (!(dt>0)) return
    const p=race.player, airborne=Number(p.air), inside=view===0
    if (mix.volume!==volume) mix.setVolume(volume)
    this.events(race,p,dt)
    this.muted=false
    mix.trackLength=race.route?.length??length
    if (mix.wet!==race.wet) mix.setWet(race.wet)
    // Preserve a stable identity for RaceAudio's shift and impact detectors.
    // In particular, never attach audio state to a live car or replay frame.
    const d=this.driver, tyres=p.air ? null : race.road?.cars[p.id]
    d.x=p.x; d.s=p.s; d.gear=p.gear; d.speed=p.speed; d.rpm=p.rpm
    d.throttle=p.throttle; d.brake=p.brake; d.impact=p.impact
    d.touchdown=d.air && !p.air; d.air=p.air
    d.impactSide=p.impactSide; d.scrape=p.air?0:p.scrape
    d.yaw=p.heading
    d.travel=tyres?.travel
    d.curb=tyres?.curb || 0; d.draft=tyres?.draft || 0; d.shock=p.shock
    d.slip=p.slip; d.slipFront=tyres?.slipFront; d.slipRear=tyres?.slipRear
    d.lockup=tyres?.lockup; d.wheelspin=tyres?.wheelspin; d.loads=tyres?.loads
    mix.update(dt,d,noTraffic,null,false,view,this.playback)
    this.traffic(race.cars,p,inside,mix.trackLength)

    const t=mix.ctx.currentTime
    const set=(param,v,response=.046)=>param.setTargetAtTime(v,t,response)
    set(this.ground.gain,1-airborne,.026)
    if (this.lastRate!==this.playback) {
      for (const voice of [this.servo,this.airflow,this.vortex,this.shudder])
        set(voice.source.playbackRate,this.playback)
      this.lastRate=this.playback
    }
    if (p.air && mix.wet) set(mix.water.gain.gain,0,.045)
    for (const wall of mix.walls) set(wall.early.gain.gain,p.air?.01:.095,.12)

    // A pair of actuators tracks wing travel, even if the car stops partway
    // up the ramp. Flow separation adds low-frequency buffet before stall.
    const speed=clamp(p.speed/100)
    const extension=sin(Math.PI*p.deploy)
    // A slight change in load at each of the telescoping sleeve seats.
    const carriage=clamp((p.deploy-.3)/.62)
    const tooth=sin(Math.PI*7*carriage)**8
    const wind=(p.wind||0)/7
    const buffet=airborne*clamp(clamp(((p.alpha || 0)-.12)/.16)+.65*(p.wake||0))
    set(this.servo.gain.gain,abs(this.motion)*(.34+.39*extension-.115*tooth))
    set(this.servo.filter.frequency,530+410*p.deploy+290*extension+205*tooth)
    set(this.drive.gain.gain,abs(this.motion)*(.11+.09*extension))
    set(this.drive.source.playbackRate,(.32+.15*p.deploy+.09*extension-.039*tooth)*this.playback)
    set(this.wingPan.pan,clamp(p.bank*.56-wind*.28,-.74,.74))
    set(this.airflow.gain.gain,p.deploy*speed**1.5*(.14+.31*airborne+.12*buffet+.08*abs(wind)))
    set(this.airflow.filter.frequency,780+1160*speed+430*abs(p.bank)+210*abs(wind))
    const vortex=airborne*clamp(.15+abs(p.bank)+.28*abs(wind)+.8*buffet)
    set(this.vortex.gain.gain,(inside?.083:.107)*speed*vortex,.09)
    set(this.vortex.filter.frequency,520+870*speed+75*wind,.12)
    const flutter=.85+.15*sin(race.time*83)
    set(this.shudder.gain.gain,(.12*speed**2*airborne+.78*buffet)*flutter,.022)
    set(this.shudder.filter.frequency,148+125*buffet)
  }

  fadeFinish() {
    this.muted=true
    this.mix?.fadeFinish()
  }

  mute() {
    if (!this.mix || this.muted) return
    this.muted=true
    this.mix.setVolume(0)
    // A delayed second note from before a seek must not follow the cut.
    for (const osc of this.tones) osc.stop()
    this.tones.clear()
  }

  dispose(fade=false) {
    if (!this.mix) return
    if (fade) this.tones.clear()
    else this.mute()
    this.mix.dispose(fade)
    this.mix=this.driver=this.race=this.rivals=null
    this.ground=this.servo=this.drive=this.wingPan=this.airflow=this.vortex=this.shudder=null
  }
}

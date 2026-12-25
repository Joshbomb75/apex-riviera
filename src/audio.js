import {Engineer} from './engineer.js'
import {AudioActivity} from './audioActivity.js'

// Procedural V6 and track sound. All buffers are generated locally, once.
const TAU = 2 * Math.PI
const hz = 48000
const clip = v => Math.min(1, Math.max(0, v))
const noise = () => Math.random() * 2 - 1

// A four-stroke V6 at 9000 rpm fires 450 times a second. Model each runner's
// delay, pulse strength and reflected wave. Two seconds wraps on a full cycle.
function motor(ctx, exhaust) {
  const b = ctx.createBuffer(1, 2 * hz, hz)
  fillMotor(b.getChannelData(0), exhaust)
  return b
}

// Let the trackside opening sample the very same two-second intake and
// exhaust loops. Only the studio take fixes the performance between plays.
export function fillMotor(out, exhaust, variation = noise) {
  const level = exhaust ? [1, .72, .92, .54, 1.16, .59] : [1, .35, .64, .44, 1.23, .36]
  const lag = [-.025, .024, .013, .06, -.048, .043]
  const period = hz / 450
  const pulse = Float32Array.from({ length: Math.ceil(period * 4) }, (_, j) => {
    const t = j / period
    const blast = Math.exp(-t * 3.8) - Math.exp(-t * 50)
    const ring = Math.sin(TAU * t * 2.14) * Math.exp(-t * 2.5)
    const rasp = Math.sin(TAU * t * 4.28) * Math.exp(-t * 4)
    const body = Math.sin(TAU * t * .45) * Math.exp(-t * 1.44)
    return exhaust ? blast + .18 * ring + .32 * rasp + .48 * body : body + .32 * blast + .08 * ring
  })
  for (let i = 0; i < 900; i++) {
    const c = i % 6
    const drift = .073 * Math.sin(TAU * i / 60) + .041 * Math.sin(TAU * i / 45)
    const start = Math.round(period * (i + lag[c] + drift + variation() * .027))
    const power = level[c] * (1 + variation() * (exhaust ? .19 : .26))
    const echo = Math.round(period * ((exhaust ? .28 : .64) + variation() * .04))
    for (let j = 0; j < pulse.length; j++) {
      const pos = (start + j + out.length) % out.length
      const v = pulse[j] * power
      out[pos] += v
      out[(pos + echo) % out.length] -= .57 * v
    }
  }
  let mean = 0, energy = 0
  for (let i = 0; i < out.length; i++) {
    // Crank and half-order resonances below the primary 450 Hz firing
    // order. These track the intake and exhaust clocks through gear cuts.
    const crank = TAU*150*i/hz
    const chamber = .087*Math.sin(crank)+.058*Math.sin(1.5*crank+.45)+.034*Math.sin(4.5*crank)
    out[i] = Math.tanh(1.7 * out[i]+chamber*(exhaust ? .74 : 1.18))
    mean += out[i]
    energy += out[i] ** 2
  }
  mean /= out.length
  const gain = .25 / Math.sqrt(energy / out.length - mean * mean)
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) * gain
}

function makeNoise(ctx) {
  const buffer = ctx.createBuffer(2, 3 * hz, hz)
  for (let i = 0; i < 2; i++) {
    const channel = buffer.getChannelData(i)
    for (let j = 0; j < channel.length; j++) channel[j] = noise()
  }
  return buffer
}

// Diffuse rain behind individual impacts on the visor and bodywork. A drop
// has a short noisy attack and a damped pitched tail. Wrap the tails so
// the loop has the same impact density across the seam.
function rainfall(ctx) {
  const frequency = 24000
  const buffer = ctx.createBuffer(2, 7 * frequency, frequency)
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1)
  for (const channel of [left, right]) {
    let patter = 0
    for (let i = 0; i < channel.length; i++) {
      patter = patter * .82 + .09 * noise()
      channel[i] = patter + .07 * noise()
    }
  }
  for (let i = 0; i < 2100; i++) {
    const start = Math.floor(Math.random() * buffer.length)
    const size = Math.random() ** 2
    const pan = Math.random()
    const pitch = TAU * (3300 - size * 2450 + 400 * noise()) / frequency
    const decay = Math.exp(-1 / (frequency * (.0015 + .0023 * size)))
    for (let j = 0, amp = .15 + size * .53; amp > .002; j++, amp *= decay) {
      const at = (start + j) % buffer.length
      const v = amp * (.8 * noise() + .33 * Math.sin(j * pitch))
      left[at] += (1 - pan) * v
      right[at] += pan * v
    }
  }
  return buffer
}

// Mechanically coupled sounds: gearbox knock, chassis impact, and repeated
// hits from raised kerb blocks. Pitch and spacing scale with vehicle speed.
function thump(ctx, kerb) {
  const buf = ctx.createBuffer(1, kerb ? hz / 2 : hz / 4, hz)
  const out = buf.getChannelData(0)
  let n = 0
  for (let i = 0; i < out.length; i++) {
    const t = kerb ? (i % 600) / hz : i / hz
    n = .8 * n + .2 * noise()
    const percussion = .58 * Math.sin(TAU * (kerb ? 112 : 61 + 94 * Math.exp(-t * 53)) * t)
    const metallic = .15 * Math.sin(TAU * 363 * t) + .18 * Math.sin(TAU * 636 * t)
    out[i] = (percussion + metallic + 1.6 * n) * Math.exp(-t * (kerb ? 310 : 25))
  }
  return buf
}

// One loop contains exactly ten rotations of a 720 mm tyre at 22.62 m/s.
// Keeping the impacts in the audio clock avoids hitching or skipping a
// revolution when the display is slower than the wheel.
function flatTyre(ctx) {
  const b = ctx.createBuffer(1, hz, hz)
  const y = b.getChannelData(0)
  for (let i=0;i<y.length;i++) {
    const t=(i%(hz/10))/hz
    y[i]=(.54*Math.sin(TAU*98*t)+.21*Math.sin(TAU*204*t)+.14*noise())*Math.exp(-67*t)
  }
  return b
}

// Slowly varying shaft harmonics with gear-tooth sidebands. Integer cycles
// keep both phase and amplitude continuous at the one-second loop boundary.
function bearings(ctx, turbine) {
  const buf = ctx.createBuffer(1, hz, hz), y = buf.getChannelData(0)
  for (let i = 0; i < y.length; i++) {
    const t = TAU * i / hz
    const phase = turbine ? 1680*t + .47*Math.sin(13*t) : 1600*t + .21*Math.sin(80*t)
    const load = turbine ? .21 + .047*Math.sin(25*t) : .17 + .052*Math.sin(100*t)
    y[i] = load * (Math.sin(phase) + .17*Math.sin(phase*2) +
      .25*Math.sin(phase - (turbine ? 31 : 100)*t))
  }
  return buf
}

export function acoustics(p, length) {
  const s = length > 0 ? ((p.s % length) + length) % length : 0
  const pit = clip((153 - Math.min(s, length - s)) / 42)
  const city = clip((s - 230) / 160) * clip((length - s - 215) / 122)
  // Short early reflections follow the two concrete walls. Late returns
  // fall away along the open waterfront, with pits to the driver's right.
  const side = Math.max(-8, Math.min(8, p.x))
  return {
    left: 2 * (8.7 + side) / 343,
    right: 2 * (8.7 - side) / 343,
    leftTail: .013 + .108 * city,
    rightTail: .036 + .08 * city + .149 * pit
  }
}

// Positive ds is ahead, positive x is right. Project both velocities and
// listener-relative bearing independently so a spin turns the stereo field.
export function passing(player, car, length) {
  const dx = car.x - player.x
  let ds = car.s - player.s
  if (length > 0) ds -= Math.round(ds / length) * length
  const dist = Math.hypot(dx, ds, 2)
  const radial = c => c.speed * (ds * Math.cos(c.heading || 0) + dx * Math.sin(c.heading || 0)) / dist
  const yaw = player.yaw || 0
  return {
    dx, ds, dist,
    doppler: (343 + radial(player)) / (343 + radial(car)),
    side: (Math.cos(yaw) * dx - Math.sin(yaw) * ds) / dist,
    front: (Math.cos(yaw) * ds + Math.sin(yaw) * dx) / dist
  }
}

// Contact direction follows the loaded upright. This keeps the kerb on the
// correct side of a spin and differentiates a front strike from a rear one.
// The two-metre undulation in the suspension generates one hit every 2 m.
export function contacts(p, water=0) {
  const hub=p.travel
  const bump=i=>clip(((hub?.[i]||0)-.004)/.028)
  const fl=bump(0),fr=bump(1),rl=bump(2),rr=bump(3)
  const front=fl+fr, rear=rl+rr, total=front+rear
  const fallback=clip(Math.abs(p.x)/6)*Math.sign(p.x)*Math.cos(p.yaw||0)
  const side=total>.10?(fr+rr-fl-rl)/total:fallback
  const speed=clip(p.speed/96), moving=clip(p.speed/12)
  const intensity=clip(p.curb||0)*moving
  const impact=clip(p.shock||0)*moving
  // A sliding tyre along concrete is a continuous rasp on the side
  // of contact. Blend out of the joint noise without retriggering knocks.
  const scrape=clip(p.scrape||0)*moving
  return {
    pan:.72*(side+(fallback-side)*scrape),
    scrape,
    kerb:(.36+.13*clip(total))*intensity,
    rate:Math.max(.08,p.speed/160),
    cutoff:1130+700*speed+550*clip(front)-260*clip(rear)-310*water,
    joint:(.17*impact+.19*intensity*clip(front))*(1-.35*water)+.21*scrape,
    gravel:(.041*impact+.083*intensity+.061*Math.sqrt(speed))*(1-.73*water)
  }
}

// Preserve lateral separation at close range, but roll off upper harmonics
// behind the driver's head. The exposed chase camera has much less occlusion.
export function trafficMix(car,position,inside){
  const {dist,front,side}=position
  const proximity=1/(1+(dist/9.3)**1.48)
  const occlusion=clip(-front)*(inside?.42:.15)
  const load=.095+.11*car.throttle+.069*car.rpm
  const across=Math.abs(side)
  return {
    level:load*proximity*(1+.27*across)*(1-.5*occlusion),
    pan:Math.tanh(side*1.32),
    cutoff:(875+3860*proximity)*(1-occlusion)
  }
}

export function gripSounds(p) {
  const front = Math.abs(p.slipFront || 0), rear = Math.abs(p.slipRear || 0)
  const peak = Math.max(front, rear)
  // Give early warning on approach to the slip-angle peak. A scrub turns
  // to a brighter howl on lockup, and a lower bark for driven-wheel spin.
  const slip = Math.max(.76*(p.tyreWarning||0),clip((peak - .018) / .071), .9 * (p.slip || 0))
  const lock = p.lockup || 0, spin = p.wheelspin || 0
  const loads = p.loads
  const weight = loads ? (loads[1] + loads[3] - loads[0] - loads[2]) /
    Math.max(1, loads[0] + loads[1] + loads[2] + loads[3]) : 0
  return {
    level: clip(p.speed / 14) * clip(.52 * slip + .45 * lock + .32 * spin + .019 * Math.abs(p.latG || 0)),
    pan: Math.max(-.7, Math.min(.7, weight * 1.15)),
    pitch: 790 + 220 * clip(p.speed / 80) + 410 * slip + 520 * lock - 240 * spin
  }
}

// The automatic slow-motion finish is picture only. The replay the
// player chooses from standings still carries the original race audio.
export function filmAudio({kind,paused}) {
  return !paused && (kind === 'intro' || kind === 'replay') ? kind : 'off'
}

function driveAt(t,playback){
  return (voice,level,rate,cutoff,response=.035,shaft=.022)=>{
    voice.gain.gain.setTargetAtTime(level,t,response)
    voice.source.playbackRate.setTargetAtTime(rate*playback,t,shaft)
    voice.filter.frequency.setTargetAtTime(cutoff,t,.05)
  }
}

// The first picture can take a long time to draw. Put the actual intake
// and exhaust on the audio clock without simulating a frame or consuming
// any radio, impact, shift or start-light events.
function enginePair(mix,drive,inside,rpm,rate,torque=0,brake=0,braking=0,firing=1,clutchTime=.023){
  drive(mix.intake, (.13 + .18 * rpm + .058 * brake) * (inside ? 1 : .57), rate, 650 + 1220 * rpm, .033,clutchTime)
  drive(mix.power, (.053 + .31 * torque + .054 * rpm + .046 * braking) * (inside ? .88 : 1.23), rate,
    (inside ? 1250 : 1670) + 3640 * torque, firing<.5?.009:.023,clutchTime)
}

export class RaceAudio {
  get caption() { return this.engineer.caption || '' }

  constructor(trackLength = 0) {
    this.trackLength = trackLength
    this.engineer = new Engineer()
    this.volume = 1
    this.traffic = new Map()
    this.loopGains = []
    this.gear = 1
    this.lastImpact = 0
    this.cutUntil = 0
    this.wet = false
  }

  start() {
    if (!window.AudioContext) return
    if (this.ctx) {
      this.activity.unlock()
      return
    }
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' })
    this.activity = new AudioActivity(ctx)
    this.output = ctx.createGain()
    this.output.gain.setValueAtTime(0, ctx.currentTime)
    this.output.connect(ctx.destination)
    this.mix = ctx.createGain()
    const limit = this.limiter = ctx.createWaveShaper()
    limit.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(i / 512 - 1))
    this.mix.connect(limit).connect(this.output)

    // Short, asymmetric reflections from barriers give the centred engine
    // stereo width. Keep wind and UI sounds out of this path.
    this.bus = ctx.createGain()
    this.bus.connect(this.mix)
    this.walls = [-1, 1].map(side => {
      const pan = ctx.createStereoPanner()
      pan.pan.value = side * .89
      pan.connect(this.mix)
      const echo = (seconds, level, cutoff) => {
        const delay = ctx.createDelay(.25)
        delay.delayTime.value = seconds
        const damp = ctx.createBiquadFilter()
        damp.type = 'lowpass'
        damp.frequency.value = cutoff
        const gain = ctx.createGain()
        gain.gain.value = level
        this.bus.connect(delay).connect(damp).connect(gain).connect(pan)
        return { delay, gain }
      }
      return { early: echo(.05, .12, 5400), tail: echo(side < 0 ? .139 : .178, .05, 2650) }
    })

    this.exhaust = motor(ctx, true)
    const hiss = this.hiss = makeNoise(ctx)
    this.hit = thump(ctx, false)
    this.intake = this.loop(motor(ctx, false), 'lowpass', 1250)
    this.power = this.loop(this.exhaust, 'lowpass', 2300, 0, 0, this.bus)
    this.intake.source.playbackRate.value = this.power.source.playbackRate.value = .364
    this.overrun = this.loop(this.exhaust, 'lowpass', 690, 0, .425, this.bus)
    // A fixed intake resonance responds as different firing orders pass
    // through it. Feed the same crank source to keep both layers in phase.
    this.plenum=ctx.createBiquadFilter()
    this.plenum.type='bandpass'
    this.plenum.frequency.value=925
    this.plenum.Q.value=2.7
    this.intake.source.connect(this.plenum)
    this.induction=ctx.createGain()
    this.induction.gain.value=0
    this.loopGains.push(this.induction.gain)
    this.plenum.connect(this.induction).connect(this.mix)
    const mesh = bearings(ctx, false)
    this.gears = this.loop(mesh, 'lowpass', 4700)
    this.finalDrive = this.loop(mesh, 'bandpass', 1700, .8, .49)
    this.whistle = this.loop(bearings(ctx, true), 'lowpass', 3300, 0, .32, this.bus)
    this.turbo = this.loop(hiss, 'bandpass', 2300, 7, .32)
    this.road = this.loop(hiss, 'bandpass', 235, 1.2, 1.8)
    this.wind = this.loop(hiss, 'lowpass', 1200, .1, 1.1)
    this.buffet = this.loop(hiss, 'bandpass', 165, .67, 2.21)
    this.floor = this.loop(hiss, 'bandpass', 700, .8, 1.43)
    this.tyrePan = ctx.createStereoPanner()
    this.tyrePan.connect(this.mix)
    this.scrub = this.loop(hiss, 'bandpass', 1280, 4, .7, this.tyrePan)
    this.howl = this.loop(mesh, 'lowpass', 2280, .1, .21, this.tyrePan)
    this.flatSpot = this.loop(flatTyre(ctx), 'lowpass', 470, 0, 0, this.tyrePan)
    this.kerbPan=ctx.createStereoPanner()
    this.kerbPan.connect(this.mix)
    this.kerb = this.loop(thump(ctx, true), 'lowpass', 1450, 0, 0, this.kerbPan)
    this.joint = this.loop(hiss, 'bandpass', 452, .59, 1.4, this.kerbPan)
    this.tread = this.loop(hiss, 'bandpass', 950, .77, 2.16)
    this.setWet(this.wet)
    this.setVolume(this.volume)
  }

  setWet(wet) {
    this.wet = !!wet
    if (!this.ctx) return
    if (this.wet && !this.weather) {
      const bus = this.weather = this.ctx.createGain()
      bus.gain.value = 0
      bus.connect(this.mix)
      this.rain = this.loop(rainfall(this.ctx), 'lowpass', 4200, 0, 0, bus)
      this.rain.gain.gain.setValueAtTime(.15, this.ctx.currentTime)
      this.water = this.loop(this.hiss, 'bandpass', 1200, .68, .03, bus)
      this.sprayPan = this.ctx.createStereoPanner()
      this.sprayPan.connect(bus)
      this.spray = this.loop(this.hiss, 'bandpass', 2600, 1, 2.34, this.sprayPan)
    }
    this.weather?.gain.setTargetAtTime(Number(this.wet), this.ctx.currentTime, .075)
  }

  loop(buffer, type, frequency, q = 0, offset = 0, destination = this.mix) {
    const ctx = this.ctx
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.value = frequency
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, ctx.currentTime)
    this.loopGains.push(gain.gain)
    source.connect(filter).connect(gain).connect(destination)
    source.start(ctx.currentTime, offset)
    return { source, filter, gain }
  }

  // Pause preserves the radio history. Only a session exit should forget
  // the driver and the track referenced by the engineer.
  resetReplay() {
    // A seek near a stationary car can jump several seconds while moving
    // fewer than 16 metres. Re-seed shift and impact detectors on the cut.
    this.prevPlayer=null
  }

  releaseSession() {
    this.engineer.silence()
    this.engineer.session = this.prevPlayer = null
  }

  setVolume(v) {
    this.volume = clip(v)
    // A rapid restart can reopen the master before the previous GO tone
    // has ended. Fade that cue independently and retire its envelope.
    if (!this.volume && this.startCue) {
      const t = this.ctx.currentTime
      const cue = this.startCue
      if (cue.cancelAndHoldAtTime) cue.cancelAndHoldAtTime(t)
      else {
        const level = cue.value
        cue.cancelScheduledValues(t)
        cue.setValueAtTime(level, t)
      }
      cue.setTargetAtTime(0, t, .008)
      this.startCue = null
    }
    if (this.ctx) this.output.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .02)
    this.activity?.setActive(this.volume > 0)
  }

  dispose(fade = false) {
    const {output, activity} = this
    const close = () => {
      output?.disconnect()
      activity?.close()
    }
    if (fade && this.ctx) {
      // Benchmark swaps may leave at full throttle. Let the master decay
      // for eight time constants before disconnecting just this graph.
      this.fadeFinish()
      setTimeout(close, 160)
    } else {
      this.releaseSession()
      close()
    }
  }

  fadeFinish() {
    // Fade the whole mix, including reflections and one-shots. Retire
    // the sustained revs too, so reopening the output for another grid
    // or a replay cannot bring back the last frame of the previous race.
    this.setVolume(0)
    this.releaseSession()
    if (!this.ctx) return
    const now = this.ctx.currentTime
    for (const gain of this.loopGains) gain.setTargetAtTime(0, now, .028)
  }

  primeEngine(player,view,volume,waiting=false) {
    this.fadeFinish()
    if (!this.ctx || !(volume>0)) return
    // The rolling lesson stays silent until a fresh throttle press. Keep
    // the device awake behind its closed master so that press needs no resume.
    if (waiting) this.activity.setActive(true)
    else this.setVolume(volume)
    const rpm=Math.max(.24,player.rpm)
    enginePair(this,driveAt(this.ctx.currentTime,1),view===0,rpm,rpm*(15000/9000))
  }

  beep(go) {
    const ctx = this.ctx
    if (!ctx || !this.volume) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.frequency.value = go ? 1280 : 740
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(.16, t + .006)
    gain.gain.setTargetAtTime(0, t + (go ? .24 : .075), .016)
    this.startCue = gain.gain
    osc.onended = () => { if (this.startCue === gain.gain) this.startCue = null }
    // The first 3 is on the handoff frame, before the cabin opens its
    // exterior gain. Send the instrument cue through the shared limiter.
    osc.connect(gain).connect(this.limiter)
    osc.start(t)
    osc.stop(t + .4)
  }

  knock(strength, rate, pan) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.hit
    source.playbackRate.value = rate
    const gain = this.ctx.createGain()
    gain.gain.value = strength
    source.connect(gain)
    if (pan !== undefined) {
      const side = this.ctx.createStereoPanner()
      side.pan.value = pan
      gain.connect(side).connect(this.bus)
    } else gain.connect(this.bus)
    source.start(this.ctx.currentTime)
  }

  // Two latches engage in sequence on either side of the driver.
  // These vibrations reach the seat via the structure, downstream of
  // exterior filtering, but still pass through the limiter and mute.
  latch(level,rate,retracting=false) {
    const ctx=this.ctx
    if(!ctx||!this.volume)return
    for(let i=0;i<2;i++){
      const src=ctx.createBufferSource()
      const pan=ctx.createStereoPanner(),gain=ctx.createGain()
      const t=ctx.currentTime+i*.043
      src.buffer=this.hit
      src.playbackRate.value=rate*(i?1.16:1)
      pan.pan.value=(i===1?.63:-.63)*(retracting?-1:1)
      gain.gain.setValueAtTime(0,t)
      gain.gain.linearRampToValueAtTime(level*(i?.76:1),t+.004)
      gain.gain.exponentialRampToValueAtTime(.0001,t+.19)
      src.connect(gain).connect(pan).connect(this.limiter)
      src.start(t)
      src.stop(t+.2)
    }
  }

  // Pitch-swept pressure release on a lift or clutch cut. These and the
  // short exhaust blips use the engine bus so they reflect off the circuit.
  transient(buffer, rate, target, volume, length, cutoff) {
    const ctx = this.ctx, t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    src.playbackRate.exponentialRampToValueAtTime(target, t + length)
    const tone = ctx.createBiquadFilter()
    tone.type = buffer === this.hiss ? 'bandpass' : 'lowpass'
    tone.frequency.value = cutoff
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + .012)
    gain.gain.exponentialRampToValueAtTime(.0001, t + length)
    src.connect(tone).connect(gain).connect(this.bus)
    src.start(t)
    src.stop(t + length)
  }

  update(dt, player, cars, session = null, radio = false, view = 0, playback = 1) {
    if (radio && session) this.engineer.update(session)
    else this.engineer.silence()
    // Captions use the race clock even at zero volume. Do not queue sound
    // effects or parameter changes against a suspended audio clock.
    if (!this.ctx || !this.volume || !player || dt <= 0) return
    const t = this.ctx.currentTime
    const set = (param, value, time = .035) => param.setTargetAtTime(value, t, time)
    const drive = driveAt(t,playback)

    const { gear, throttle, brake, speed, slip, impact, draft } = player
    const rpm = Math.max(.24, player.rpm)
    const v = clip(speed / 96), moving = clip(speed / 12)
    const load = clip(throttle)
    const rate = rpm * (15000 / 9000)
    const inside = view === 0
    const profile = acoustics(player, this.trackLength)
    const surface = session?.race.surface
    const rain = surface?.rain ?? 1
    if (surface?.weather) {
      const wet = rain > .002 || surface.damp > .02
      if (wet !== this.wet) this.setWet(wet)
    }
    const film = this.wet ? surface?.waterAt(player.s, player.x) ?? 1 : 0
    const grip = gripSounds(player)
    const left = this.walls[0], right = this.walls[1]
    set(left.early.delay.delayTime, profile.left, .08)
    set(right.early.delay.delayTime, profile.right, .08)
    set(left.tail.gain.gain, profile.leftTail, .12)
    set(right.tail.gain.gain, profile.rightTail, .12)

    // Reset edge detectors on a new race, camera reel, seek or recovery.
    if (this.prevPlayer !== player || Math.abs(player.s - this.prevS) > 16) {
      this.gear = gear
      this.lastImpact = impact
      this.releaseArmed = false
      this.boost = load * rpm
      this.cutUntil = this.dumpUntil = 0
    }
    this.prevPlayer = player
    this.prevS = player.s
    const upshift = gear > this.gear && speed > 5
    if (gear !== this.gear && speed > 5) {
      this.knock(upshift ? .25 : .18, (upshift ? 1.18 : 1.5) * playback + .07 * noise())
      // Brief dog engagement. The input shaft unloads during an
      // upshift and accelerates into a lower gear under engine braking.
      const shaft = Math.max(.4,rate)*playback
      this.transient(this.gears.source.buffer,shaft*(upshift?1.24:.78),shaft,.18,.104,3900)
      if (!upshift) {
        const blip = Math.min(1.72, rate * 1.19) * playback
        this.transient(this.exhaust, blip, rate * playback, .39, .237, 3800)
        this.transient(this.exhaust, rate * .6 * playback, rate * .39 * playback, .25, .19, 1100)
      }
      this.cutUntil = upshift ? t + .046 / playback : t
    }
    this.gear = gear
    // Keep airborne and touchdown cues separate. On pavement a glancing
    // hit is brighter, shorter and on the struck side of the chassis.
    if (player.air) {
      if (impact > this.lastImpact + .1) this.knock(.23 + .58 * impact, .7 + .14 * noise())
    } else if (!player.touchdown && impact > this.lastImpact + .025) {
      const side = player.impactSide || 0
      this.knock(.08 + .73 * impact, (.69 + .48 * Math.abs(side)) * playback, .76 * side)
    }
    this.lastImpact = impact

    // Release torque over the returning clutch rather than stepping from a
    // muted firing order to full scale in a single display frame.
    const change=clip((player.shiftTime||0)/.14)
    const firing=t<this.cutUntil||player.cut>0||player.limiter ? .15
      : .15+.85*clip((.78-change)/.38)
    const torque = load * firing
    const target = torque * clip((rpm - .19) / .68)
    const braking = clip((player.engineBrake ?? (1 - load) * rpm) / 1.3) * moving
    this.boost += (target - this.boost) * (1 - Math.exp(-dt / (target > this.boost ? .235 : .41)))
    if (load > .66 && this.boost > .36) this.releaseArmed = true
    if ((load < .3 || upshift) && this.releaseArmed && t >= this.dumpUntil) {
      this.releaseArmed = false
      this.dumpUntil = t + .23
      this.transient(this.hiss, 1.4, .54, this.boost * (upshift ? .24 : .46), upshift ? .17 : .36, 3400)
    }

    const clutchTime=.023+.015*change
    set(this.induction.gain,(inside?.26:.13)*torque*(.4+.6*rpm),.036)
    set(this.plenum.frequency,810+215*this.boost,.104)
    enginePair(this,drive,inside,rpm,rate,torque,brake,braking,firing,clutchTime)
    drive(this.overrun, .15 * braking + .05 * (player.limiter ? 1 : 0), .5 * rate, 540 + 610 * rpm)
    drive(this.turbo, .165 * this.boost + .045 * brake, .77 + .23 * rpm, 1150 + 1900 * this.boost, .11)
    drive(this.whistle, .071 * this.boost ** 1.5, .42 + .83 * this.boost, 3500)
    const driveline = Math.max(.12, Math.min(1, (player.omegaRL + player.omegaRR) * .18 / 97 || v))
    const gearHz = 250 * (11 + gear) * rpm
    drive(this.gears, (inside ? .12 : .061) * (.32 + .49 * braking + .54 * torque) * moving,
      gearHz / 1600, 4600 + 1900 * driveline)
    // Differential stays tied to the rear axle through a clutch cut.
    drive(this.finalDrive, (.028+.056*braking+.028*torque)*moving, .12+driveline*.95, 470+driveline*1510)
    const flat = player.flat ? Math.max(...player.flat) : 0
    drive(this.flatSpot, .38*flat*moving*(1-(player.lockup||0)), Math.max(.15,speed/(10*TAU*.36)), 375+v*640)
    drive(this.wind, (.48 - .07 * film) * v ** 1.51 * (1 - .27 * draft) * (inside ? 1 : .76),
      .86 + .29 * v, 405 + v * 1790, .14)
    drive(this.buffet, (.24 + .12 * (player.dirtyAir || 0)) * v ** 1.8, .75 + .24 * v, 147 + 117 * v)
    drive(this.road, .32 * Math.sqrt(v), .85 + .32 * v, 145 + 300 * v)
    set(this.tyrePan.pan, grip.pan)
    drive(this.scrub, grip.level * (1 - .23 * film), 1, grip.pitch)
    drive(this.howl, grip.level * grip.level * .17, grip.pitch / 1600, 2350)
    const road=contacts(player,film)
    set(this.kerbPan.pan,road.pan,.013)
    drive(this.kerb,road.kerb,road.rate,road.cutoff,.012)
    drive(this.joint,road.joint,.67+.27*v,470+320*v+920*road.scrape,.009)
    drive(this.tread,road.gravel,.69+.65*v,690+870*v,.06)
    drive(this.floor, .46 * (player.bottoming || 0) * moving, .7 + v, 460 + 940 * v, .01)

    // Each rival has an independent phase, revs, Doppler shift and bearing.
    let spray = 0, bearing = 0
    // Stable IDs avoid swapping voices when a rival leaves the airlock.
    for(const voice of this.traffic.values())voice.active=false
    for (const car of cars) {
      if (car === player || car.ghost) continue
      if (!this.traffic.has(car.id)) {
        const pan = this.ctx.createStereoPanner()
        pan.connect(this.bus)
        const voice = this.loop(this.exhaust, 'lowpass', 1700, 0, Math.random() * 2, pan)
        this.traffic.set(car.id,{ voice, pan, tune: 1 + noise() * .029 })
      }
      const channel=this.traffic.get(car.id)
      const {voice,pan,tune}=channel
      channel.active=true
      const relative=passing(player,car,this.trackLength)
      const {dx,ds,dist,doppler,side}=relative
      const pitch = Math.max(car.rpm, .25) * (15000 / 9000) * tune * doppler
      const traffic=trafficMix(car,relative,inside)
      drive(voice,traffic.level,pitch,traffic.cutoff,.029)
      set(pan.pan,traffic.pan,.021)
      if (this.wet && dist < 40) {
        // Passing tyres hiss at either side. A car ahead also leaves a
        // widening plume that strikes the visor as we enter its wake.
        const proximity = 1 / (1 + (dist / 10) ** 1.45)
        const wake = ds > 0 ? clip(1 - Math.abs(dx) / (2 + .07 * ds)) : 0
        const water = clip(car.speed / 64) * (surface?.waterAt(car.s, car.x) ?? 1) * (1 - dist / 40) * (.75 * proximity + wake)
        spray += water
        bearing += water * side
      }
    }
    for(const channel of this.traffic.values())if(!channel.active)set(channel.voice.gain.gain,0)
    if (this.wet) {
      const plume = clip(spray)
      drive(this.rain, (.15 + .06 * v) * Math.sqrt(rain) + .09 * plume, .94 + .33 * v, 4200 + 1900 * v, .12)
      drive(this.water, Math.sqrt(v * film) * (.14 + .06 * slip), .8 + .41 * v, 830 + 1600 * v, .09)
      drive(this.spray, .18 * plume, 1 + .16 * plume, 1700 + 1800 * plume, .055)
      set(this.sprayPan.pan, bearing / Math.max(.1, spray), .05)
    }
  }
}

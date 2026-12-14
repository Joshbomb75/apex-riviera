// Procedural V6 and track sound. All buffers are generated locally, once.
const TAU = 2 * Math.PI
const hz = 48000
const clip = v => Math.min(1, Math.max(0, v))
const noise = () => Math.random() * 2 - 1

// A four-stroke V6 at 9000 rpm fires 450 times a second. Model each runner's
// delay, pulse strength and reflected wave. Two seconds wraps on a full cycle.
function motor(ctx, exhaust) {
  const b = ctx.createBuffer(1, 2 * hz, hz)
  const out = b.getChannelData(0)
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
    const start = Math.round(period * (i + lag[c] + drift + noise() * .027))
    const power = level[c] * (1 + noise() * (exhaust ? .19 : .26))
    const echo = Math.round(period * ((exhaust ? .28 : .64) + noise() * .04))
    for (let j = 0; j < pulse.length; j++) {
      const pos = (start + j + out.length) % out.length
      const v = pulse[j] * power
      out[pos] += v
      out[(pos + echo) % out.length] -= .57 * v
    }
  }
  let mean = 0, energy = 0
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.tanh(1.7 * out[i])
    mean += out[i]
    energy += out[i] ** 2
  }
  mean /= out.length
  const gain = .25 / Math.sqrt(energy / out.length - mean * mean)
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) * gain
  return b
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

export class RaceAudio {
  constructor(trackLength = 0) {
    this.trackLength = trackLength
    this.volume = 1
    this.traffic = []
    this.gear = 1
    this.lastImpact = 0
    this.cutUntil = 0
    this.wet = false
  }

  start() {
    if (!window.AudioContext) return
    if (this.ctx) {
      this.ctx.resume()
      return
    }
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' })
    ctx.resume()
    this.output = ctx.createGain()
    this.output.gain.setValueAtTime(0, ctx.currentTime)
    this.output.connect(ctx.destination)
    this.mix = ctx.createGain()
    const limit = ctx.createWaveShaper()
    limit.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(i / 512 - 1))
    this.mix.connect(limit).connect(this.output)

    // Short, asymmetric reflections from barriers give the centred engine
    // stereo width. Keep wind and UI sounds out of this path.
    this.bus = ctx.createGain()
    this.bus.connect(this.mix)
    for (const side of [-1, 1]) {
      const delay = ctx.createDelay(.1)
      delay.delayTime.value = side < 0 ? .026 : .043
      const gain = ctx.createGain()
      gain.gain.value = .145
      const pan = ctx.createStereoPanner()
      pan.pan.value = side
      this.bus.connect(delay).connect(gain).connect(pan).connect(this.mix)
    }

    this.exhaust = motor(ctx, true)
    const hiss = this.hiss = makeNoise(ctx)
    this.hit = thump(ctx, false)
    this.intake = this.loop(motor(ctx, false), 'lowpass', 1250)
    this.power = this.loop(this.exhaust, 'lowpass', 2300, 0, 0, this.bus)
    this.intake.source.playbackRate.value = this.power.source.playbackRate.value = .364
    this.turbo = this.loop(hiss, 'bandpass', 2300, 7, .32)
    this.road = this.loop(hiss, 'bandpass', 235, 1.2, 1.8)
    this.wind = this.loop(hiss, 'lowpass', 1200, .1, 1.1)
    this.scrub = this.loop(hiss, 'bandpass', 1280, 4, .7)
    this.kerb = this.loop(thump(ctx, true), 'lowpass', 1450)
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
    source.connect(filter).connect(gain).connect(destination)
    source.start(ctx.currentTime, offset)
    return { source, filter, gain }
  }

  setVolume(v) {
    this.volume = clip(v)
    if (this.ctx) this.output.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .02)
  }

  beep(go) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.frequency.value = go ? 1280 : 740
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(.16, t + .006)
    gain.gain.setTargetAtTime(0, t + (go ? .24 : .075), .016)
    osc.connect(gain).connect(this.mix)
    osc.start(t)
    osc.stop(t + .4)
  }

  knock(strength, rate) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.hit
    source.playbackRate.value = rate
    const gain = this.ctx.createGain()
    gain.gain.value = strength
    source.connect(gain).connect(this.bus)
    source.start(this.ctx.currentTime)
  }

  update(dt, player, cars) {
    if (!this.ctx || !player || dt <= 0) return
    const t = this.ctx.currentTime
    const set = (param, value, time = .035) => param.setTargetAtTime(value, t, time)
    const drive = (voice, level, rate, cutoff, response) => {
      set(voice.gain.gain, level, response)
      set(voice.source.playbackRate, rate, .022)
      set(voice.filter.frequency, cutoff, .05)
    }

    const { gear, throttle, rpm, brake, speed, slip, latG, impact, curb, draft } = player
    const v = clip(speed / 96)
    const load = clip(throttle)
    const rate = Math.max(.25,rpm) * 1.4
    if (gear !== this.gear && speed > 5) {
      const up = gear > this.gear
      this.knock(up ? .26 : .19, (up ? 1.22 : 1.55) + .1 * noise())
      this.cutUntil = up ? t + .048 : t
    }
    this.gear = gear
    if (impact > this.lastImpact + .1) this.knock(.23 + .58 * impact, .7 + .14 * noise())
    this.lastImpact = impact

    const firing = t < this.cutUntil ? .12 : 1
    drive(this.intake, .13 + .11 * rpm + .045 * brake, rate, 710 + 835 * rpm)
    drive(this.power, firing * (.05 + .27 * load + .055 * rpm), rate, 1100 + 3700 * load, .014)
    drive(this.turbo, .16 * rpm * load + .06 * brake, 1, 1410 + 1360 * rpm, .19)
    drive(this.wind, (this.wet ? .36 : .42) * v ** 1.55 * (1 - .26 * draft), 1, 465 + v * 1300, .14)
    drive(this.road, .32 * Math.sqrt(v), .85 + .32 * v, 145 + 300 * v)
    drive(this.scrub, (.043 * Math.abs(latG) + .67 * slip) * clip(speed / 12), 1, 840 + 430 * slip + 280 * v + 550 * (player.lockup||0))
    drive(this.kerb, (.63 * curb + .30 * (player.shock||0)) * clip(speed / 14), .25 + 1.42 * v, 1200 + v * 870, .012)

    // Each rival has an independent phase, revs, Doppler shift and bearing.
    let count = 0, spray = 0, bearing = 0
    for (const car of cars) {
      if (car === player) continue
      if (!this.traffic[count]) {
        const pan = this.ctx.createStereoPanner()
        pan.connect(this.bus)
        const voice = this.loop(this.exhaust, 'lowpass', 1700, 0, Math.random() * 2, pan)
        this.traffic.push({ voice, pan, tune: 1 + noise() * .029 })
      }
      const { voice, pan, tune } = this.traffic[count++]
      const dx = car.x - player.x
      let ds = car.s - player.s
      if (this.trackLength) ds -= Math.round(ds / this.trackLength) * this.trackLength
      const dist = Math.hypot(dx, ds, 2)
      const radial = (car.speed - speed) * ds / dist
      const pitch = Math.max(car.rpm, .25) * 1.4 * tune * (343 / (343 + radial))
      const proximity = 1 / (1 + (dist / 10) ** 1.45)
      const power = .095 + .08 * car.throttle + .075 * car.rpm
      drive(voice, power * proximity, pitch, 900 + 3000 * proximity)
      set(pan.pan, dx / dist)
      if (this.wet && dist < 40) {
        // Passing tyres hiss at either side. A car ahead also leaves a
        // widening plume that strikes the visor as we enter its wake.
        const wake = ds > 0 ? clip(1 - Math.abs(dx) / (2 + .07 * ds)) : 0
        const water = clip(car.speed / 64) * (1 - dist / 40) * (.75 * proximity + wake)
        spray += water
        bearing += water * dx / dist
      }
    }
    for (; count < this.traffic.length; count++) set(this.traffic[count].voice.gain.gain, 0)
    if (this.wet) {
      const plume = clip(spray)
      drive(this.rain, .15 + .06 * v + .09 * plume, .94 + .33 * v, 4200 + 1900 * v, .12)
      drive(this.water, Math.sqrt(v) * (.14 + .06 * slip), .8 + .41 * v, 830 + 1600 * v, .09)
      drive(this.spray, .18 * plume, 1 + .16 * plume, 1700 + 1800 * plume, .055)
      set(this.sprayPan.pan, bearing / Math.max(.1, spray), .05)
    }
  }
}

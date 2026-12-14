import {radioClips} from './radioClips.js'

// A small bank of narrowband recordings avoids relying on browser speech
// services, a default Windows voice, network access or wall-clock timers.
function decodeByte(n) {
  const u = ~n
  const level = ((132 + (u & 15) * 8) << ((u >> 4) & 7)) - 132
  return (u & 128 ? -level : level) / 32768
}

export function receiverSamples(key) {
  const raw = atob(radioClips[key].data)
  const out = new Float32Array(raw.length + 1280)
  let power = 0
  for (let i = 0; i < raw.length; i++) {
    const v = decodeByte(raw.charCodeAt(i))
    out[i + 400] = v
    power += v * v
  }
  // Equalise phrase loudness and model the transmitter's level limiter,
  // carrier hiss and brief squelch on button press and release.
  const gain = .245 / Math.sqrt(power / raw.length)
  let last = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / 8000, left = (out.length - i) / 8000
    const squelch = Math.exp(-t * 54) + Math.exp(-Math.abs(left - .064) * 60)
    const rand = 2 * Math.random() - 1
    const hiss = (rand - .46 * last) * (.011 + squelch * .19)
    last = rand
    out[i] = (.83 * Math.tanh(out[i] * gain) + hiss) * Math.min(1, t * 240, left * 60)
  }
  return out
}

// A stop is an option, never a command. Speak on the approach only, while
// there is still time to request service, and honour a booked alternative.
function weatherCue(s, seen) {
  const w = s.weather, p = s.player
  if (!w || p.pitting) return
  if (w.rainETA > 0 && w.rainETA <= 28 && !seen.has('forecast')) return 'forecast'
  if (w.pitLap === s.lap && w.pitETA <= 24 && w.pitETA > 3 &&
      (!p.pitRequested || s.nextCompound === w.recommended)) {
    const wet = w.recommended === 'Wet'
    const call = wet ? 'boxWet' : 'boxDry'
    if (wet !== (p.compound === 'Wet') && !seen.has(call)) return call
  }
  if (w.damp > .78 && w.rain > .7 && !seen.has('wet')) return 'wet'
}

export class Engineer {
  constructor() { this.cache = new Map() }

  reset(s) {
    this.session = s
    this.next = s.race.time > 1 ? s.race.time + 1 : 1.35
    this.position = s.position
    this.pass = 0
    this.wake = 0
    this.seen = new Set()
    this.wingReported = -1
    this.weatherAfter = this.next
    this.last = s.solo || s.lap === (s.totalLaps || 3)
    this.initial = s.race.time < 1
    this.time = s.race.time
  }

  // Only sustained passes and wake exposure warrant interrupting the driver.
  // Keep the final-lap call clear of regular chatter.
  event(s) {
    const {time, wet, surface} = s.race
    if (this.session !== s || time < this.time) this.reset(s)
    const dt = time - this.time
    this.time = time
    if (s.countdown > 0 || s.finishTime != null) return
    const p = s.player
    const place = s.position
    if (place < this.position) this.pass += dt
    else {
      this.position = place
      this.pass = 0
    }
    this.wake = p.dirtyAir > .55 && p.speed > 40 ? this.wake + dt : 0
    if (!this.last && s.lap === (s.totalLaps || 3)) {
      this.last = true
      this.next = this.weatherAfter = time + 11
      return 'last'
    }
    // Speak once per severity band. Re-arm after a wing replacement.
    if (!p.wingDamage) this.wingReported = -1
    else if (!p.pitting && time >= this.weatherAfter) {
      const loss = Math.min(6,Math.round(s.race.wingDelta(p)))
      if (loss !== this.wingReported) {
        this.wingReported = loss
        this.next = this.weatherAfter = time + 4
        return 'wing' + loss
      }
    }
    // Weather can pre-empt routine chatter, but never cut off another
    // sentence. A short sprint can reach the pit gate within one cooldown.
    if (s.weather && time >= this.weatherAfter) {
      const cue = weatherCue(s, this.seen)
      if (cue) {
        this.seen.add(cue)
        this.next = this.weatherAfter = time + 7
        return cue
      }
    }
    if (time < this.next) return
    let call
    const wetTyres = wet || p.compound === 'Wet'
    const limit = wetTyres ? 87 : 112
    if (this.initial) {
      this.initial = false
      if (wet && (surface?.waterAt(p.s, p.x) ?? 1) > .55) call = 'wet'
      else if (p.temps && Math.min(...p.temps) < (wetTyres ? 64 : 83)) call = 'cold'
    } else if (p.temps && Math.max(p.temps[2], p.temps[3]) > limit && !this.seen.has('rear')) call = 'rear'
    else if ((p.lockup > .62 || p.temps && Math.max(p.temps[0], p.temps[1]) > limit) && !this.seen.has('front')) call = 'front'
    else if (p.wear && Math.max(...p.wear) > .62 && !this.seen.has('wear')) call = 'wear'
    else if (this.pass > 2) {
      this.position = place
      this.pass = 0
      call = place === 1 ? 'lead' : 'overtake'
    } else if (this.wake > 2.2 && !this.seen.has('wake')) call = 'wake'
    else if (p.wheelspin > .64 && !this.seen.has('spin')) call = 'spin'
    if (call && !this.seen.has(call)) {
      this.seen.add(call)
      this.weatherAfter = time + 4
      this.next = time + 14
      return call
    }
  }

  silence() {
    if (this.voice) {
      this.voice.stop()
      this.voice = null
      this.duck.setTargetAtTime(1, this.voiceContext.currentTime, .07)
    }
    this.caption = ''
  }

  update(s, ctx, mix, destination, audible) {
    const t = s.race.time
    if (this.session !== s || t >= this.captionEnd) this.silence()
    const call = this.event(s)
    if (!call) return
    this.silence()
    this.caption = radioClips[call].text
    this.captionEnd = t + 2.8
    if (!ctx || !audible) return
    if (!this.cache.has(call)) {
      const samples = receiverSamples(call)
      const clip = ctx.createBuffer(1, samples.length, 8000)
      clip.copyToChannel(samples, 0)
      this.cache.set(call, clip)
    }
    const source = this.voice = ctx.createBufferSource()
    source.buffer = this.cache.get(call)
    this.voiceContext = ctx
    this.duck = mix.gain
    this.duck.setTargetAtTime(.49, ctx.currentTime, .026)
    source.onended = () => {
      if (source !== this.voice) return
      this.voice = null
      this.duck.setTargetAtTime(1, ctx.currentTime, .11)
    }
    source.connect(destination)
    source.start(ctx.currentTime + .042)
  }
}

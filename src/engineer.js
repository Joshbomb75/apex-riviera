import {radioClips} from './radioClips.js'

// A stop is an option, never a command. Show it on the approach only, while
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
  caption = ''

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
    if (s.countdown > 0 || s.finishTime != null || (!s.solo && s.pitsOpen === false)) return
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
    // Report once per severity band. Re-arm after a wing replacement.
    if (!p.wingDamage) this.wingReported = -1
    else if (!p.pitting && time >= this.weatherAfter) {
      const loss = Math.min(6,Math.round(s.race.wingDelta(p)))
      if (loss !== this.wingReported) {
        this.wingReported = loss
        this.next = this.weatherAfter = time + 4
        return 'wing' + loss
      }
    }
    // Weather can pre-empt routine chatter, but leave time to read
    // each caption. A short sprint can reach the pit gate within one cooldown.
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

  silence() { this.caption = '' }

  update(s) {
    const t = s.race.time
    if (this.session !== s || t < this.time || t >= this.captionEnd) this.silence()
    const call = this.event(s)
    if (!call) return
    this.caption = radioClips[call].text
    this.captionEnd = t + 2.8
  }
}

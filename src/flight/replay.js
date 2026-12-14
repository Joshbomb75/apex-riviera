// Sample in simulation time. A spare slot tracks the current 120 Hz tick,
// so pausing or finishing between two 30 Hz samples keeps the exact pose.
const rate = 30, duration = 300, capacity = rate*duration+2
const bucket = t => Math.floor(t*rate+1e-7)
const circle = 2*Math.PI
const motion = ['s','x','y','speed','heading','pitch','bank','steer','spin','brake',
  'throttle','rpm','ride','shock','slip','latG','longG','impact','deploy','vertical',
  'alpha','climb','ghost','wind','wake']
const discrete = ['id','gear','gates','lap','resets']
const flags = ['stall','aided']
const fields = [...motion,...discrete,...flags]
const height = fields.indexOf('y'), deploy = fields.indexOf('deploy')
const resets = fields.indexOf('resets'), speed = fields.indexOf('speed')
const finish = fields.length, cut = finish+1, air = cut+1, airSince = air+1, stride = airSince+1

export class FlightReplay {
  constructor() {
    this.times = new Float64Array(capacity)
    this.positions = new Uint8Array(capacity)
    this.length = 0
  }

  get end() { return this.length ? this.times[(this.length-1)%capacity] : 0 }
  get start() {
    const oldest = this.times[Math.max(0,this.length-capacity)%capacity]
    return Math.max(oldest,this.end-duration)
  }

  record(race) {
    const t = race.time
    if (!this.length || t<this.end || race.cars.length!==this.count ||
        race.course!==this.course || race.wet!==this.wet || race.totalLaps!==this.totalLaps) {
      this.count = race.cars.length
      this.course = race.course
      this.route = race.route
      this.wet = race.wet
      this.totalLaps = race.totalLaps
      this.width = stride*this.count
      // About 12 MB for the entire five-car field. No references to the
      // road solver, contact patches, live cars or prior races survive.
      this.frames = new Float64Array(capacity*this.width)
      this.length = 0
    }
    // The last slot is provisional until the first tick of a new 30 Hz bucket.
    const elapsed = t-this.end
    const last = (this.length-1)%capacity
    if (!this.length || (this.fixed && elapsed>0)) this.length++
    const slot = (this.length-1)%capacity
    this.fixed = this.length===1 || bucket(t)>bucket(this.times[(this.length-2)%capacity])
    this.times[slot] = t
    this.positions[slot] = race.position
    const data = this.frames
    let prev = last*this.width, base = slot*this.width
    for (const c of race.cars) {
      // Inspect the preceding tick before replacing the provisional sample.
      // Even a reset in the middle of a sample gets a precise cut point.
      const jump = last>=0 && (data[prev+resets]!==c.resets ||
        Math.hypot(c.s-data[prev],c.x-data[prev+1],c.y-data[prev+2])>3+130*elapsed)
      data[base+cut] = jump ? t : last>=0 ? data[prev+cut] : -1
      // The renderer switches between contact shadows and open air on
      // the physics tick, even when the transition falls between samples.
      data[base+airSince] = last>=0 && !!data[prev+air]===c.air ? data[prev+airSince] : t
      data[base+air] = c.air
      data[base+finish] = c.finishTime ?? Infinity
      for (let i=0;i<fields.length;i++) data[base+i] = c[fields[i]]
      prev += stride
      base += stride
    }
  }

  at(seconds) {
    if (!this.length) return null
    const time = Math.max(this.start,Math.min(seconds,this.end))
    // Find the bracketing timestamps in logical order, including after wrap.
    let lo = Math.max(0,this.length-capacity), hi = this.length-1
    while (lo<hi) {
      const mid = Math.ceil((lo+hi)/2)
      if (this.times[mid%capacity]<=time) lo = mid
      else hi = mid-1
    }
    const a = lo%capacity, b = Math.min(lo+1,this.length-1)%capacity
    const span = this.times[b]-this.times[a]
    const mix = span ? (time-this.times[a])/span : 0
    const data = this.frames, cars = []
    for (let n=0;n<this.count;n++) {
      const from = a*this.width+n*stride, to = b*this.width+n*stride
      // A recovery snaps only the affected car. Rivals continue moving.
      const jump = data[to+cut]
      const f = jump>this.times[a] ? Number(time>=jump) : mix
      const nearest = f<.5 ? from : to
      const c = {}
      for (let j=0;j<motion.length;j++) {
        const key = motion[j], x = data[from+j], y = data[to+j]
        let delta = y-x
        if (key==='heading') delta -= circle*Math.round(delta/circle)
        if (key==='spin') {
          // A fast wheel makes more than a complete turn in one frame.
          const expected = (data[from+speed]+data[to+speed])*.5*span/.36
          delta += circle*Math.round((expected-delta)/circle)
        }
        c[key] = f===0 ? x : f===1 ? y : x+delta*f
      }
      let i = nearest+motion.length
      for (const key of discrete) c[key] = data[i++]
      for (const key of flags) c[key] = !!data[i++]
      const contact = data[to+airSince]
      c.air = !!data[(time<contact ? from : to)+air]
      // Do not retract panels before the tyres touch. Split descent and
      // folding at the exact contact tick instead of across the whole span.
      if (data[from+air] && !data[to+air] && jump<=this.times[a]) {
        const descent = Math.max(0,contact-time)/(contact-this.times[a])
        const folded = time>contact ? (time-contact)/(this.times[b]-contact) : 0
        c.y = data[from+height]*descent
        c.deploy = 1+(data[to+deploy]-1)*folded
      }
      c.finishTime = data[to+finish]<=time ? data[to+finish] : null
      cars.push(c)
    }
    const player = cars[0]
    return {replay:true,course:this.course,route:this.route,cars,player,time,countdown:0,wet:this.wet,totalLaps:this.totalLaps,
      lap:player.lap,position:this.positions[mix<.5?a:b],finishTime:player.finishTime}
  }
}

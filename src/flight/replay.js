import {ImpactHistory} from '../impact.js'

// Sample in simulation time. A spare slot tracks the current 120 Hz tick,
// so pausing or finishing between two 30 Hz samples keeps the exact pose.
const rate = 30, duration = 300, capacity = rate*duration+2
const bucket = t => Math.floor(t*rate+1e-7)
const circle = 2*Math.PI
const common = ['s','x','y','speed','heading','pitch','bank','steer','spin','brake',
  'throttle','rpm','ride','shock','slip','latG','longG','impact','impactSide','scrape','deploy','vertical',
  'alpha','climb','ghost']
const discrete = ['resets']
const commonFlags = ['stall','aided','reverseReady','manual','limiter','stopReverse']

// Each format retains only the channels its renderer and instruments use.
// Discrete transitions need the time of the actual physics tick. In a four-
// tick interval the nearest sample can claim deck contact two ticks early.
function format(orbit,dive=false) {
  const flags = dive ? [...commonFlags,'reverseHeld'] : commonFlags
  const motion = orbit ? [...common,'canopy','jets','thrust','reverse','jetX','jetY',
    'drift','targetSpeed','vx','vz'] : [...common,'wind','wake','load','flex','flexRate','aileron','contactTime','sink']
  const transitions = orbit ? ['air','gates','lap','capture'] : ['air','gates','lap']
  if (dive) {
    motion.push('depth','wetTyres','covers','fins','current','targetDepth','wheelOmega','impeller')
    transitions.push('route','selection','waterReverse')
  }
  // Keep the gear channel last for signed wheel interpolation. A waterjet
  // direction change gets its own timestamp without shifting the gearbox.
  transitions.push('gear')
  const fields = [...motion,...discrete]
  const finish = fields.length, cut = finish+1, air = cut+1
  return {motion,fields,flags,transitions,finish,cut,air,stride:air+2*transitions.length,
    resets:fields.indexOf('resets'),speed:fields.indexOf('speed'),
    gear:air+2*(transitions.length-1),
    height:fields.indexOf('y'),deploy:fields.indexOf('deploy'),omega:fields.indexOf('wheelOmega')}
}
const wing = format(false), orbit = format(true), dive = format(true,true)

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
      this.assist = race.assist
      this.format = race.course==='dive' ? dive : race.course==='orbit' ? orbit : wing
      this.width = this.format.stride*this.count
      // Under 24 MB for the entire five-car field. No references to the
      // road solver, contact patches, live cars or prior races survive.
      // Keep the existing frame stride. Car IDs are stable across the
      // recording and the seven or fewer boolean flags fit in one byte.
      this.ids = race.cars.map(c=>c.id)
      this.denied = null
      this.masks = new Uint8Array(capacity*this.count)
      this.impacts = new ImpactHistory(capacity,this.count)
      this.frames = new Float64Array(capacity*this.width)
      this.length = 0
    }
    // The last slot is provisional until the first tick of a new 30 Hz bucket.
    const elapsed = t-this.end
    const last = (this.length-1)%capacity
    if (!this.length || (this.fixed && elapsed>0)) this.length++
    const slot = (this.length-1)%capacity
    this.fixed = this.length===1 || bucket(t)>bucket(this.times[(this.length-2)%capacity])
    this.impacts.record(race)
    this.times[slot] = t
    this.positions[slot] = race.position
    // Only the driver can request an unsafe shift. Preserve every tick of
    // the timer so a seek never anticipates the warning or a repeat press.
    // The provisional end pose can be replaced on the next tick. Keep
    // those intervening readings with the preceding fixed pose as well.
    const denied = race.cars[0].shiftDenied
    if (denied || this.denied) {
      this.denied ??= new Float64Array(capacity*4)
      this.denied.fill(denied,slot*4,slot*4+4)
      if (this.length>1) {
        const previous = (this.length-2)%capacity
        const ticks = Math.round((t-this.times[previous])*120)
        if (ticks<4) this.denied.fill(denied,previous*4+ticks,previous*4+4)
      }
    }
    const data = this.frames
    const {fields,flags,transitions,resets,finish,cut,air,stride} = this.format
    let prev = last*this.width, base = slot*this.width, flag = slot*this.count
    for (const c of race.cars) {
      // Inspect the preceding tick before replacing the provisional sample.
      // Even a reset in the middle of a sample gets a precise cut point.
      const jump = last>=0 && (data[prev+resets]!==c.resets ||
        Math.hypot(c.s-data[prev],c.x-data[prev+1],c.y-data[prev+2])>3+130*elapsed)
      data[base+cut] = jump ? t : last>=0 ? data[prev+cut] : -1
      let offset = air
      for (const key of transitions) {
        const value = Number(c[key])
        data[base+offset+1] = last>=0 && data[prev+offset]===value ? data[prev+offset+1] : t
        data[base+offset] = value
        offset += 2
      }
      data[base+finish] = c.finishTime ?? Infinity
      for (let i=0;i<fields.length;i++) data[base+i] = c[fields[i]]
      let mask=0
      for(let i=0;i<flags.length;i++) if(c[flags[i]])mask|=1<<i
      this.masks[flag++]=mask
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
    const {motion,flags,transitions,speed,finish,cut,air,height,deploy,omega,stride,gear} = this.format
    for (let n=0;n<this.count;n++) {
      const from = a*this.width+n*stride, to = b*this.width+n*stride
      // A recovery snaps only the affected car. Rivals continue moving.
      const jump = data[to+cut]
      const f = jump>this.times[a] ? Number(time>=jump) : mix
      const nearest = f<.5 ? from : to
      const c = {id:this.ids[n],shiftDenied:0}
      const transition = data[from+air]!==data[to+air]
      for (let j=0;j<motion.length;j++) {
        const key = motion[j], x = data[from+j], y = data[to+j]
        // The sink speed and contact timestamp latch together on the
        // same tick as the air-to-deck transition, even between samples.
        if (key==='sink'||key==='contactTime') {
          c[key]=jump>this.times[a] ? (f ? y : x) : time<data[to+air+1] ? x : y
          continue
        }
        // Latch launch and touchdown cues with the actual transition,
        // even if the wheels leave or rejoin between samples.
        if (transition && (key==='impact'||key==='impactSide'||key==='scrape')) {
          c[key]=jump>this.times[a] ? (f ? y : x) : time<data[to+air+1] ? x : y
          continue
        }
        let delta = y-x
        if (key==='heading'||key==='drift') delta -= circle*Math.round(delta/circle)
        if (key==='spin') {
          // A fast wheel makes more than a complete turn in one frame.
          // A fast submersible can also have stationary wheels. Recover
          // wraps using axle velocity instead of jet-driven hull speed.
          const expected = omega<0 ? (data[from+speed]+data[to+speed])*.5*span/.36*(data[from+gear]<0?-1:1) :
            (data[from+omega]+data[to+omega])*.5*span
          delta += circle*Math.round((expected-delta)/circle)
        }
        if (omega>=0 && (key==='spin'||key==='wheelOmega') &&
            data[from+air] && !data[to+air] && jump<=this.times[a]) {
          // Keep wheels still right up to the exact slipway contact tick.
          const contact = data[to+air+1]
          c[key] = time<=contact ? x : x+delta*(time-contact)/(this.times[b]-contact)
        } else c[key] = f===0 ? x : f===1 ? y : x+delta*f
      }
      let i = nearest+motion.length
      for (const key of discrete) c[key] = data[i++]
      const mask=this.masks[(f<.5?a:b)*this.count+n]
      for(let k=0;k<flags.length;k++) c[flags[k]]=!!(mask&(1<<k))
      let offset = air
      for (const key of transitions) {
        const changed = data[to+offset+1]
        const value = data[(time<changed ? from : to)+offset]
        c[key] = key==='air'||key==='capture'||key==='waterReverse' ? !!value : value
        offset += 2
      }
      if (!c.air && mix>0 && mix<1) this.impacts.read(c,n,time,this.times[a])
      // The submersible still rides a sloping, submerged road after
      // capture. Preserve height, but stop jet effects at the contact tick.
      if (this.format===dive && !c.air)
        c.vx = c.vz = c.thrust = c.reverse = c.jetX = c.jetY = c.current = 0
      const contact = data[to+air+1]
      // Do not retract panels before the tyres touch. Split descent and
      // folding at the exact contact tick instead of across the whole span.
      if (this.format!==dive && data[from+air] && !data[to+air] && jump<=this.times[a]) {
        const descent = Math.max(0,contact-time)/(contact-this.times[a])
        const folded = time>contact ? (time-contact)/(this.times[b]-contact) : 0
        c.y = data[from+height]*descent
        c.deploy = 1+(data[to+deploy]-1)*folded
        if (this.format===orbit) {
          c.jets = c.deploy
          // Forward speed determines the wheel-lock marker. The ground
          // model clears it at contact, never during the final descent.
          c.vz = c.air ? data[from+motion.indexOf('vz')] : 0
        }
      }
      if (this.format===orbit && !data[from+air] && data[to+air] && jump<=this.times[a]) {
        // The deck drives the car right up to release. Do not fade the
        // exhaust on early or lift the wheels through the deck.
        const free = time>contact ? (time-contact)/(this.times[b]-contact) : 0
        c.y = data[to+height]*free
        if (!c.air) c.vx = c.vz = c.thrust = c.reverse = c.jetX = c.jetY = 0
      }
      c.finishTime = data[to+finish]<=time ? data[to+finish] : null
      cars.push(c)
    }
    const player = cars[0]
    if (this.denied) {
      const epsilon = 4*Number.EPSILON*Math.max(1,time)
      const ticks = Math.min(3,Math.floor((time-this.times[a]+epsilon)*120))
      player.shiftDenied = this.denied[a*4+ticks]
    }
    // This marker is stable under random seeks. Only a jump by the player
    // invalidates the chase camera, not a recovery elsewhere in the field.
    const jump = data[b*this.width+cut]
    const cutTime = jump<=time ? jump : data[a*this.width+cut]
    return {replay:true,cutTime,course:this.course,route:this.route,assist:this.assist,
      cars,player,time,countdown:0,wet:this.wet,totalLaps:this.totalLaps,
      lap:player.lap,position:this.positions[mix<.5?a:b],finishTime:player.finishTime}
  }
}

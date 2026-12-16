import {ImpactHistory} from '../impact.js'

// Sample in simulation time. A spare slot tracks the current 120 Hz tick,
// so pausing or finishing between two 30 Hz samples keeps the exact pose.
const rate = 30, duration = 300, capacity = rate*duration+2
// Resolve the live tick first. A long race can accumulate enough rounding
// error to put an exact boundary in the previous four-tick group.
const bucket = (t,offset) => Math.floor(Math.round((t-offset)*120)/4)
const circle = 2*Math.PI
const common = ['s','x','y','speed','heading','pitch','bank','steer','spin','brake',
  'throttle','rpm','ride','shock','slip','latG','longG','impact','impactSide','scrape','deploy','vertical',
  'alpha','climb','ghost']
const commonFlags = ['stall','aided','reverseReady','manual','limiter','stopReverse']

// Each format retains only the channels its renderer and instruments use.
// Discrete transitions need the time of the actual physics tick. In a four-
// tick interval the nearest sample can claim deck contact two ticks early.
function format(orbit,dive=false) {
  const flags = dive ? [...commonFlags,'reverseHeld'] : commonFlags
  const motion = orbit ? [...common,'canopy','thrust','reverse','jetX','jetY',
    'drift','targetSpeed','vx','vz'] : [...common,'wind','wake','load','flex','flexRate','aileron','contactTime','sink']
  const transitions = orbit ? ['air','gates','lap','capture'] : ['air','gates','lap']
  if (dive) {
    motion.push('jets','depth','wetTyres','covers','fins','current','targetDepth','wheelOmega','impeller')
    transitions.push('route','selection','waterReverse')
  }
  // Keep the gear channel last for signed wheel interpolation.
  transitions.push('gear')
  const jets = ['thrust','reverse','jetX','jetY','vx','vz']
  if (dive) jets.push('wetTyres','vertical')
  else jets.push('alpha')
  const cut = motion.length, changed = cut+1
  return {motion,flags,transitions,cut,changed,stride:changed+transitions.length,
    commands:dive?6:5, velocities:dive?3:2, jets,
    speed:motion.indexOf('speed'),
    height:motion.indexOf('y'),deploy:motion.indexOf('deploy'),omega:motion.indexOf('wheelOmega')}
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

  // The three ticks between poses can include release with no thrust,
  // the first burn and a change of input. Don't blend those across the
  // slipway or deck. Store rival velocities in cm/s and commands in
  // bytes. Keep higher precision for the cockpit instrument thresholds.
  recordJets(race,slot) {
    const {commands,velocities} = this.format
    if (this.fixed) {
      // Negative thrust marks absent samples after a wrap.
      const size = 3*commands
      this.burn.fill(-1,slot*size,(slot+1)*size)
      return
    }
    const previous = (this.length-2)%capacity
    const tick = Math.round((race.time-this.times[previous])*120)
    if (tick<1 || tick>3) return
    const frame = previous*3+tick-1
    for (let n=0;n<this.count;n++) {
      const c = race.cars[n]
      const index = n ? frame*(this.count-1)+n-1 : frame
      const i = index*commands, j = index*velocities
      const burn = n ? this.rivalBurn : this.burn
      burn[i] = n ? Math.round(c.thrust*255) : c.thrust
      burn[i+1] = n ? Math.round(c.reverse*255) : c.reverse
      burn[i+2] = n ? Math.round(c.jetX*127)+127 : c.jetX
      burn[i+3] = n ? Math.round(c.jetY*127)+127 : c.jetY
      if (n===0) {
        this.driver[j] = c.vx
        this.driver[j+1] = c.vz
        if (this.format===dive) this.driver[j+2] = c.vertical
      } else {
        this.rivals[j] = Math.round(c.vx*100)
        this.rivals[j+1] = Math.round(c.vz*100)
        if (this.format===dive) this.rivals[j+2] = Math.round(c.vertical*100)
      }
      if (this.format===dive) {
        burn[i+4] = n ? Math.round(c.wetTyres*255) : c.wetTyres
        // A short brake press and the return to forward can both
        // happen between two poses. Keep the cue with the actual burn.
        burn[i+5] = +c.waterReverse | (+c.reverseHeld<<1) | (+c.reverseReady<<2)
      } else burn[i+4] = n ? Math.round(c.alpha*127)+127 : c.alpha
    }
  }

  readJets(c,slot,n,ticks,from) {
    const {motion,jets,commands,velocities} = this.format
    if (ticks===0) {
      for (const key of jets) c[key] = this.frames[from+motion.indexOf(key)]
      return
    }
    if (ticks>3) return
    const frame = slot*3+ticks-1
    if (this.burn[frame*commands]<0) return
    const index = n ? frame*(this.count-1)+n-1 : frame
    const i = index*commands, j = index*velocities
    const burn = n ? this.rivalBurn : this.burn
    c.thrust = n ? burn[i]/255 : burn[i]
    c.reverse = n ? burn[i+1]/255 : burn[i+1]
    c.jetX = n ? (burn[i+2]-127)/127 : burn[i+2]
    c.jetY = n ? (burn[i+3]-127)/127 : burn[i+3]
    const vector = n ? this.rivals : this.driver
    const scale = n ? 100 : 1
    c.vx = vector[j]/scale
    c.vz = vector[j+1]/scale
    if (this.format===dive) {
      c.wetTyres = n ? burn[i+4]/255 : burn[i+4]
      const reverse = burn[i+5]
      c.waterReverse = !!(reverse&1)
      c.reverseHeld = !!(reverse&2)
      c.reverseReady = !!(reverse&4)
      c.vertical = vector[j+2]/scale
    } else c.alpha = n ? (burn[i+4]-127)/127 : burn[i+4]
  }

  record(race) {
    const t = race.time
    if (!this.length || t<this.end || race.cars.length!==this.count ||
        race.course!==this.course || race.wet!==this.wet || race.totalLaps!==this.totalLaps) {
      // Preserve the starting phase even for a clip begun halfway
      // between absolute ticks. On a rewind the new clip sets its own.
      this.offset = t-Math.round(t*120)/120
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
      // Keep precise transition times in the pose and small signed
      // values (including reverse gear) separately to fit jet commands.
      this.states = new Int8Array(capacity*this.count*this.format.transitions.length)
      this.resets = new Uint32Array(capacity*this.count)
      const samples = 3*capacity
      this.burn = this.format===wing ? null : new Float32Array(samples*this.format.commands)
      this.rivalBurn = this.format===wing ? null : new Uint8Array(samples*(this.count-1)*this.format.commands)
      this.driver = this.format===wing ? null : new Float64Array(samples*this.format.velocities)
      this.rivals = this.format===wing ? null : new Int16Array(samples*(this.count-1)*this.format.velocities)
      // Each car finishes at most once. A seek only exposes its time
      // once the frame has crossed that car's finish line.
      this.finishes = new Float64Array(this.count)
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
    this.fixed = this.length===1 ||
      bucket(t,this.offset)>bucket(this.times[(this.length-2)%capacity],this.offset)
    this.impacts.record(race)
    if (this.burn) this.recordJets(race,slot)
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
    const {motion,flags,transitions,cut,changed,stride} = this.format
    let prev = last*this.width, base = slot*this.width, flag = slot*this.count
    let previous = last*this.count, prior = previous*transitions.length, state = flag*transitions.length
    for (let n=0;n<this.count;n++) {
      const c = race.cars[n]
      // Inspect the preceding tick before replacing the provisional sample.
      // Even a reset in the middle of a sample gets a precise cut point.
      const jump = last>=0 && (this.resets[previous]!==c.resets ||
        Math.hypot(c.s-data[prev],c.x-data[prev+1],c.y-data[prev+2])>3+130*elapsed)
      this.resets[flag] = c.resets
      previous++
      data[base+cut] = jump ? t : last>=0 ? data[prev+cut] : -1
      let offset = changed
      for (const key of transitions) {
        const value = Number(c[key])
        data[base+offset] = last>=0 && this.states[prior]===value ? data[prev+offset] : t
        this.states[state++] = value
        prior++
        offset++
      }
      this.finishes[n] = c.finishTime ?? Infinity
      for (let i=0;i<motion.length;i++) data[base+i] = c[motion[i]]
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
    const {motion,flags,transitions,speed,cut,changed,height,deploy,omega,stride} = this.format
    const epsilon = 4*Number.EPSILON*Math.max(1,time)
    const ticks = Math.floor((time-this.times[a]+epsilon)*120)
    for (let n=0;n<this.count;n++) {
      const from = a*this.width+n*stride, to = b*this.width+n*stride
      // A recovery snaps only the affected car. Rivals continue moving.
      const jump = data[to+cut]
      const f = jump>this.times[a] ? Number(time>=jump) : mix
      const nearest = (f<.5?a:b)*this.count+n
      const c = {id:this.ids[n],shiftDenied:0}
      const left = (a*this.count+n)*transitions.length, right = (b*this.count+n)*transitions.length
      const airborne = this.states[left], flying = this.states[right]
      const transition = airborne!==flying
      const contact = data[to+changed]
      for (let j=0;j<motion.length;j++) {
        const key = motion[j], x = data[from+j], y = data[to+j]
        // The sink speed and contact timestamp latch together on the
        // same tick as the air-to-deck transition, even between samples.
        if (key==='sink'||key==='contactTime') {
          c[key]=jump>this.times[a] ? (f ? y : x) : time<contact ? x : y
          continue
        }
        // Latch launch and touchdown cues with the actual transition,
        // even if the wheels leave or rejoin between samples.
        if (transition && (key==='impact'||key==='impactSide'||key==='scrape')) {
          c[key]=jump>this.times[a] ? (f ? y : x) : time<contact ? x : y
          continue
        }
        let delta = y-x
        if (key==='heading'||key==='drift') delta -= circle*Math.round(delta/circle)
        if (key==='spin') {
          // A fast wheel makes more than a complete turn in one frame.
          // A fast submersible can also have stationary wheels. Recover
          // wraps using axle velocity instead of jet-driven hull speed.
          const reverse = this.states[left+transitions.length-1]<0
          const expected = omega<0 ? (data[from+speed]+data[to+speed])*.5*span/.36*(reverse?-1:1) :
            (data[from+omega]+data[to+omega])*.5*span
          delta += circle*Math.round((expected-delta)/circle)
        }
        if (omega>=0 && (key==='spin'||key==='wheelOmega') &&
            airborne && !flying && jump<=this.times[a]) {
          // Keep wheels still right up to the exact slipway contact tick.
          c[key] = time<=contact ? x : x+delta*(time-contact)/(this.times[b]-contact)
        } else c[key] = f===0 ? x : f===1 ? y : x+delta*f
      }
      c.resets = this.resets[nearest]
      const early=this.format===dive && ticks===0
      const mask=this.masks[early?a*this.count+n:nearest]
      for(let k=0;k<flags.length;k++) c[flags[k]]=!!(mask&(1<<k))
      for (let k=0;k<transitions.length;k++) {
        const key = transitions[k]
        const value = this.states[(time<data[to+changed+k] ? left : right)+k]
        c[key] = key==='air'||key==='capture'||key==='waterReverse' ? !!value : value
      }
      if (mix>0 && mix<1) {
        if (!c.air) this.impacts.read(c,n,time,this.times[a])
        if (this.burn) this.readJets(c,a,n,ticks,from)
      }
      // The submersible still rides a sloping, submerged road after
      // capture. Preserve height, but stop jet effects at the contact tick.
      if (this.format===dive && !c.air)
        c.vx = c.vz = c.thrust = c.reverse = c.jetX = c.jetY = c.current = 0
      // Do not retract panels before the tyres touch. Split descent and
      // folding at the exact contact tick instead of across the whole span.
      if (this.format!==dive && airborne && !flying && jump<=this.times[a]) {
        const descent = Math.max(0,contact-time)/(contact-this.times[a])
        const folded = time>contact ? (time-contact)/(this.times[b]-contact) : 0
        c.y = data[from+height]*descent
        c.deploy = 1+(data[to+deploy]-1)*folded
        if (this.format===orbit) {
          // Magnetic capture holds forward speed until tyre contact.
          c.vz = c.air ? data[from+motion.indexOf('vz')] : 0
        }
      }
      if (this.format===orbit && !airborne && flying && jump<=this.times[a]) {
        // The deck drives the car right up to release. Do not fade the
        // exhaust on early or lift the wheels through the deck.
        const free = time>contact ? (time-contact)/(this.times[b]-contact) : 0
        c.y = data[to+height]*free
        if (!c.air) c.vx = c.vz = c.thrust = c.reverse = c.jetX = c.jetY = 0
      }
      // Earthrise uses deploy itself as its jet pod position.
      if (this.format===orbit) c.jets = c.deploy
      c.finishTime = this.finishes[n]<=time ? this.finishes[n] : null
      cars.push(c)
    }
    const player = cars[0]
    if (this.denied) player.shiftDenied = this.denied[a*4+Math.min(3,ticks)]
    // This marker is stable under random seeks. Only a jump by the player
    // invalidates the chase camera, not a recovery elsewhere in the field.
    const jump = data[b*this.width+cut]
    const cutTime = jump<=time ? jump : data[a*this.width+cut]
    return {replay:true,cutTime,course:this.course,route:this.route,assist:this.assist,
      cars,player,time,countdown:0,wet:this.wet,totalLaps:this.totalLaps,
      lap:player.lap,position:this.positions[mix<.5?a:b],finishTime:player.finishTime}
  }
}

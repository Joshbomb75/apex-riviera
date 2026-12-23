import {driverTurn,brakeHelp} from '../drivingAssist.js'
import {launchRetry} from '../speed.js'
// The flight event uses the same four contact patches, transmission,
// steering and dampers as the road circuits. Only the power and control
// surfaces change at the ramp. No renderer or wall clock in this module.
import {
  groundAngles,groundReverse,groundFields,drivingInput,prepareGround,engageGround,
  groundContacts,clearGround,assistedTurn,behindOnGround
} from './ground.js'
import {approachMode,approachBlend} from './approach.js'
import {Race} from '../physics.js'
import {eventSize} from '../field.js'
import {transmission, resetTransmission} from '../transmission.js'
import {mass, resetTyres, wheelbase} from '../tyres.js'
import {prepareRide, suspension} from '../suspension.js'
import {flightCourse} from './course.js'
import {airflow,airContact,groundEffect} from './flow.js'

const {abs, atan, atan2, cos, exp, max, min, PI, sin, sqrt} = Math
const clamp = (x, lo=0, hi=1) => min(hi, max(lo, x))
const smooth = (v, target, rate, dt) => v + (target-v)*(1-exp(-rate*dt))
const g = 9.81
export const launchSpeed = 52, stallSpeed = 43
const halfSpan = 4.6
// qS/m, for a nine square metre lifting surface on an 800 kg car.
const liftScale = speed => .5*1.205*9/800*speed*speed
// Below this, even a level wing at peak attached lift cannot hold altitude.
// The stall warning starts sooner, leaving room for a low-speed recovery.
const separationAngle = .225
export const minimumFlightSpeed = sqrt(g/(liftScale(1)*(.2+4.7*separationAngle)))
const flightLane = id => id ? (id%2 ? -4.7 : 4.7) : 0
const wall = (c,width) => width*.5-1.05-(halfSpan-1)*c.deploy
const wrapGap = (a,b,length) => b.s - a.s - Math.round((b.s-a.s)/length)*length
const roadFields = [...groundFields,'spin']

// Keep the exposed state flat, including the rivals. The road solver owns
// the per-wheel arrays and thermal history, which need no interpolation.
function car(id) {
  return {
    id, s:12*id, x:id ? (id%2 ? -3 : 3) : 0, y:0, speed:0,
    heading:0, pitch:0, bank:0, steer:0, spin:0, brake:0, throttle:0,
    gear:1,exhaust:false,manual:false,shiftDenied:0,reverseReady:false,limiter:false,stopReverse:false, rpm:.26, ride:0, shock:0, slip:0, latG:0, longG:0, impact:0,impactSide:0,scrape:0,
    air:false, deploy:0, gates:0, stall:false, vertical:0, alpha:0,
    load:0,flex:0,flexRate:0,aileron:0,contactTime:-10,sink:0,
    landingPitch:0,landingBank:0,landingAlpha:0,
    climb:0, ghost:0, wake:0, wind:0, resets:0, finishTime:null, lap:1, aided:false
  }
}

// Keep a single trim state per pilot, outside the flat replay samples. A
// wingtip pass, steep dive or near stall shouldn't make every retry fail.
// Re-use this same crossing speed on subsequent retries, even after a dive.
function checkpoint(c, gate, {distance,reference}) {
  const before=reference(gate.s-1), after=reference(gate.s+1)
  const heading=atan((after.x-before.x)/2)
  const climb=atan((after.y-before.y)*cos(heading)/2)
  const speed=c.speed
  const alpha=(g*cos(climb)/liftScale(speed)-.2)/4.7
  return {
    s:c.s-distance(c.s)+gate.s,x:gate.x+flightLane(c.id),y:gate.y,
    heading,climb,speed,alpha,pitch:climb+alpha,vertical:speed*sin(climb),
    air:true,deploy:1,gates:c.gates,gear:c.gear,rpm:c.rpm,load:1,flex:1,
    throttle:c.throttle,stall:speed<stallSpeed
  }
}

// Lateral and vertical acceleration demanded by the guidance computer.
// Feed forward the curvature, then damp errors in position and velocity.
// Joystick commands act on the controls as well, so a pilot can deliberately
// fly outside the gates even with assistance enabled.
function guidance(c, steer, pitch, {distance,reference,landing,touchdown}, blend) {
  const speed = c.speed*cos(c.climb)
  const forward = speed*cos(c.heading), across = speed*sin(c.heading)
  const p = distance(c.s)
  let manual
  if (!c.id && !c.aided) {
    // Manual mode has a wing leveller and shallow glide trim. The pilot
    // supplies the entire turn, climb, descent and runway alignment.
    manual={
      ax:2.15*(steer*19-across),
      ay:1.9*(pitch*14-1.6-c.vertical)
    }
    if(!blend)return manual
  }
  const h = 10
  const prev = reference(p-h), aim = reference(p), next = reference(p+h)
  const command = (a,b,d,x,v) => {
    const slope = (d-a)/(2*h)
    const curve = (d-2*b+a)/(h*h)
    return curve*forward*forward + 3.2*(forward*slope-v) + 2.6*(b-x)
  }
  // Alternate left/right flight lines to leave passing space in the gates.
  const lane = flightLane(c.id)
  const guided={
    ax:command(prev.x,aim.x,next.x,c.x-lane,across)+steer*33,
    ay:command(prev.y,aim.y,next.y,c.y,c.vertical)+pitch*28
  }
  if(!blend){
    // Slow guided approaches can float a few centimetres above the deck
    // past the target. Let the controller settle through the ground cushion.
    guided.ay-=1.55*clamp((p-touchdown)/20)
    return guided
  }
  // A small downward bias on short final prevents the ground cushion
  // balancing the glider just above the deck. Contact is still physical.
  guided.ay-=1.55*clamp((p-landing+45)/65)
  return {
    ax:manual.ax+blend.x*(guided.ax-manual.ax),
    ay:manual.ay+blend.y*(guided.ay-manual.ay)
  }
}

// Independent wheel and paddle inputs can both reach full travel.
// Ease the added deflection into the stop without flattening the last
// part of the axis. The two branches meet with equal value and slope.
function bankedAxis(axis,delta) {
  const sign=Math.sign(delta), room=1-sign*axis
  if (2*abs(delta)<=room) return axis+delta
  return sign*(1-room*room/(4*abs(delta)))
}

function fly(c, dt, steer, pitch, race, pilot) {
  const v = c.speed
  const {distance,gates,landing}=race.route
  const blend=approachBlend(race,c,distance(c.s),gates,landing,{steer,pitch})
  if (pilot) {
    // Positive roll raises the right wing. Project the pilot axes onto
    // the course plane before adding velocity damping or route guidance.
    const side=cos(c.bank), up=sin(c.bank)
    const right=side*steer-up*pitch, climb=up*steer+side*pitch
    // Lift already turns with the wing. Ease the extra coupling as
    // sideways and vertical speed build, especially on the elevator
    // where sustained corrections can cost too much height.
    const across=v*cos(c.climb)*sin(c.heading)
    const motion=across**4+c.vertical**4
    const effort=steer*steer+pitch*pitch
    const support=side*side
    const rollWeight=support/sqrt(1+effort*(1+motion/64))
    const pitchWeight=support/sqrt(1+effort*(1+motion/9))
    steer=bankedAxis(steer,.10*rollWeight*(right-steer))
    pitch=bankedAxis(pitch,.02*pitchWeight*(climb-pitch))
  }
  const {ax,ay} = guidance(c,steer,pitch,race.route,blend)
  const flow=airflow(c,race)
  // Point-mass flight in velocity coordinates. Lift is perpendicular to
  // velocity. Banking tilts lift, trading vertical support for turn rate.
  const normal = clamp(g*cos(c.climb)+ay, .4, 25)
  const bank = clamp(atan2(-ax,max(normal,.55*g)), -1.18,1.18)
  c.aileron = smooth(c.aileron,clamp(2.5*(bank-c.bank),-1,1),16,dt)
  c.bank = smooth(c.bank,bank,7.8,dt) + flow.roll*1.35*dt
  const q = liftScale(v)
  const cushion=groundEffect(c,race.route)
  // Anticipate the flare in guided mode. In direct control the pilot
  // feels the full increase in lift and must ease the nose down.
  const flare=.109*cushion*((c.aided||c.id)?1:blend?.y??0)
  const demand = normal/((1+flare)*max(.01,q*cos(c.bank)))
  const trim = clamp((demand-.2)/4.7, -.042, .36)
  // An excessive angle of attack separates flow. Unload the wing by
  // lowering the nose or regain speed on throttle to reattach it.
  c.alpha = smooth(c.alpha, trim, 13, dt)
  const separation = clamp((c.alpha-separationAngle)/.105)
  const cl = (.2+4.7*c.alpha)*(1-.7*separation)
  const lift = q*cl*(1-.095*c.wake)*(1+.12*cushion)
  c.load=clamp((lift+.8*flow.up)/g,-.4,3.7)
  const drag = q*(.105+.13*cl*cl*(1-.48*cushion)+.47*c.brake+.26*separation)
  const thrust = 430*c.throttle / max(36,v)
  const acceleration = thrust-drag-g*sin(c.climb)
  const lateral = -lift*sin(c.bank)+.43*c.wind
  c.speed = clamp(v+acceleration*dt, 1, 105)
  c.heading += dt*lateral / max(1,v*cos(c.climb))
  c.climb = clamp(c.climb + dt*(lift*cos(c.bank)-g*cos(c.climb)+.8*flow.up)/v, -1.25, 1.25)
  c.vertical = c.speed*sin(c.climb)
  const horiz = c.speed*cos(c.climb)
  c.y += dt*c.vertical
  c.s += dt*horiz*cos(c.heading)
  c.x += dt*horiz*sin(c.heading)
  c.pitch = c.climb+c.alpha
  c.stall = c.speed < stallSpeed || separation > .35
  c.steer = smooth(c.steer,0,15,dt)
  c.ride = smooth(c.ride,0,13,dt)
  c.slip = smooth(c.slip,0,10,dt)
  c.impact *= exp(-dt*9)
  c.shock *= exp(-dt*12)
  c.latG = lateral/g
  c.longG = acceleration/g
  c.spin = (c.spin + dt*v/.36) % (2*PI)
  c.rpm = smooth(c.rpm, .36+.36*c.throttle+.26*v/96, 6,dt)
}

export class CanyonRace {
  constructor({approach,wet=false, assist=true, cars, solo=false, laps=1, course='canyon'}={}) {
    const route=this.route=flightCourse(course)
    this.course=route.id
    const {length,width,curvature,rampAngle}=route
    const track=this.track={length,width,curvature}
    this.wet = wet
    this.assist = assist
    this.approach=approachMode({assist,approach})
    this.totalLaps = laps===3 ? 3 : 1
    this.road = new Race(track, eventSize({cars,solo})-1, wet, {roadSpec:false})
    this.road.slope = d => { d.grade = -g*sin(rampAngle(d.s)); d.bank = 0 }
    this.cars = this.road.cars.map(d => {
      // Race shortens tyre life on shorter circuits. Keep Canyon's original
      // wear per metre so changing the return cannot change launch grip.
      if(route.id==='canyon')d.wearScale=sqrt(2805/(2920+220*PI))
      const c=car(d.id)
      Object.assign(d,{s:c.s,x:c.x,frontWing:5,rearWing:5,bias:.61,springs:5,pressure:23})
      return c
    })
    this.player = this.cars[0]
    this.order = this.cars.slice().reverse()
    this.starts = new Array(this.cars.length)
    this.checkpoints = new Array(this.cars.length)
    this.countdown = 3
    this.time = 0
    this.laps = []
    this.lastSplit = 0
    this.message = ''
    this.messageTime = 0
  }

  get lap() { return this.player.lap }
  get finishTime() { return this.player.finishTime }
  get position() { return 1+this.order.indexOf(this.player) }

  notify(c, text, duration=1.6) {
    if (c.id) return
    this.message = text
    this.messageTime = duration
  }

  reset(c, reason) {
    if(c===this.player){
      this.retryAfter=this.time+1
      this.overriding=false
    }
    const {distance,landing,gates}=this.route
    const p = distance(c.s)
    const saved = c.air && this.checkpoints[c.id]
    // Before the first gate use the ramp approach. After a successful
    // landing recover on the road, even while the wings are folding.
    const retry = c.air || (p > 100 && p < landing)
    Object.assign(c,car(c.id),saved || {
      s:retry ? c.s-p+100 : c.s,x:0,gates:retry ? 0 : c.gates,
      speed:c.gear===-1?0:min(c.speed,retry ? 30 : 15)
    },{
      lap:c.lap,resets:c.resets+1,ghost:2,aided:this.assist,manual:c.manual
    })
    const d = this.road.cars[c.id]
    Object.assign(d,{s:c.s,x:c.x,speed:c.speed,spin:0,heading:0,yaw:0,impact:0,wallTimer:0})
    clearGround(this,c)
    d.wall=wall(c,this.route.width)
    resetTyres(d)
    if(saved){
      resetTransmission(d)
      d.manual=c.manual
      d.gear=c.gear
      d.rpm=c.rpm
      reason??=c.gates===gates.length?'Retrying landing':'Retrying gate '+(1+c.gates)
    }else engageGround(c,d)
    prepareRide(d)
    if(!saved)this.alignReturn(c)
    this.notify(c,reason??'Back on track',2.5)
  }

  recover(){
    if(this.countdown||this.finishTime!==null||this.time<(this.retryAfter??0))return false
    this.reset(this.player)
    return true
  }

  // Corner speed comes from the same static and aero grip curves as the
  // tyre solver. Reserve enough friction for line changes and wet braking.
  speedLimit(c) {
    const {route,road}=this, t=road.tyres
    const p=route.distance(c.s)
    // Without the steering aid this is a brake cue only. Allow room for
    // steering corrections through linked bends, including in the wet.
    const direct=!c.id && this.course==='canyon' && p>=route.turns[0].end &&
      !(road.cars[0].stability??this.assist)
    const reserve=c.id ? .70+.018*c.id : direct ? .72 : .79
    let limit=97, entry=0, previous=0
    for (const {start,end,radius} of route.turns) {
      if(start>previous)entry=start
      previous=end
      if(p>=end || (direct?entry:start)-p>400)continue
      const turn = sqrt(t.staticGrip*reserve / max(.001,1/radius-t.aeroGrip*reserve))
      const approach = max(0,start-p-10)
      const peak=t.peakBraking(turn)
      if(direct && approach){
        // Plan the entire sequence from its entry. The car can brake hard
        // on the straight, then trail off as the front wheels turn. Include
        // the work of gravity over the actual climb or descent.
        const arc=max(0,start-max(p,entry)-10)
        const rise=route.sample(start-10).y-route.sample(p).y
        const work=peak*(.68*(approach-arc)+.20*arc)+g*rise
        limit=min(limit,sqrt(turn*turn+2*work))
      }else limit=min(limit,sqrt(turn*turn+2*peak*.68*approach))
    }
    return limit
  }

  // Track cars leave a larger gap while extending. The AI looks ahead for
  // slower rivals in its lane and can pass on the opposite side.
  traffic(c, lane) {
    let limit = 105
    for (const other of this.cars) {
      if (c===other || other.ghost || c.ghost || other.finishTime!==null) continue
      const gap = wrapGap(c,other,this.route.length)
      if (gap <= 0 || gap > 80) continue
      if (behindOnGround(c,other,gap,this.starts[other.id])) continue
      const span = 2.55 + 7*max(c.deploy,other.deploy)
      if (abs(c.x-other.x) > span) continue
      if (c.id && other.speed+5<c.speed && gap<60 && span<3) {
        // A rival braking for the next ridge bend is not an obstacle.
        // Hold the approach lane rather than cutting across a third car.
        // A stranded car still needs room for traffic to get past.
        const p=this.route.distance(c.s)
        const turning=this.course==='canyon' && other.speed>25 &&
          this.route.turns.some(t=>p>=t.start-2.5*c.speed && p<t.end)
        if(!turning)lane = other.x > 0 ? -4 : 4
      }
      limit = min(limit,max(0, other.speed+.85*(gap-9)))
    }
    return {limit,lane}
  }

  drive(c, dt, input) {
    const {distance,launch,lip,curvature,rampAngle,width}=this.route
    const extendAt=launch-225
    const d = prepareGround(this,c,input), v = c.speed
    const p = distance(c.s)
    if (p <= launch) c.deploy = clamp((p-extendAt)/(launch-extendAt-7))
    else c.deploy = max(0,c.deploy-dt/2.1)
    const guide = d.stability
    const sign = c.id%2 ? -1 : 1
    const lane = c.id ? sign*(3+1.7*c.deploy) : input.steer*(6-1.25*c.deploy)
    const traffic = this.traffic(c,lane)
    const t = this.road.tyres
    const lock = t.steeringLock(v)
    let throttle = c.id ? (this.time < d.reaction ? 0 : 1) : input.throttle
    let brake = c.id ? 0 : input.brake
    let steer = input.steer
    const drag = this.road.groundDrag(d,(this.wet ? .00013 : 0)+.00015*c.deploy)
    d.power = min(12.2+.0032*v*v,900/max(v,1))
    if (guide) {
      const speed = this.speedLimit(c)
      const target = min(speed,traffic.limit)
      const accel = (target-v)*5
      throttle = min(throttle,clamp((accel+drag)/d.power))
      brake = brakeHelp(d,brake,accel,drag,t.peakBraking(v),speed,(traffic.limit-v)*5)
      // Preview steering through the straight / arc joins. Positive x
      // shortens the path on a right turn, just as in Race.integrate.
      const k = curvature(c.s+.14*v)
      const aim = k/(1-k*c.x) + (3.8*(traffic.lane-c.x) -
        3.75*v*sin(d.heading))/max(13,v)**2
      steer = driverTurn(d,input,dt,steer,assistedTurn(d,aim/lock),k,lock)
    }
    this.road.wall = d.wall = wall(c,width)
    if(!groundReverse(this,c,d,dt,input,p,extendAt,this.route.touchdown)){
      d.brake = smooth(c.brake,brake,29,dt)
      d.throttle = smooth(c.throttle,throttle*(1-brake),18,dt)
      const rate = guide ? 21 : input.digital ? 6 : 14
      d.steer = smooth(c.steer, atan(wheelbase*lock*steer), rate, dt)
      transmission(d,dt,!c.id&&input.manual,input.shift)
      // Against the uphill outside rail a braced front tyre scrubs even
      // under opposite lock. A single brush never raises wallLoad.
      let scrub=0
      if(d.wallLoad && this.course==='canyon' && p>=this.route.south){
        const outside=-d.wallSide*curvature(c.s)
        if(outside>0){
          // Compare each tyre angle with the lock needed to turn.
          // Against the wall a tyre can scrub across its tread in
          // either direction, including under opposite lock.
          const side=d.wallSide<0?0:1
          const bend=wheelbase*outside
          const front=clamp(abs(sin(d.yaw+d.steer))/bend)
          const rear=clamp(abs(sin(d.yaw))/bend)
          // The rail carries the turn at the car's wider radius,
          // even if the driver unwinds the steering. Limit the total
          // drag by speed so the contact releases at rest.
          const radius=1/outside+abs(d.x)
          const cornering=(v*cos(d.heading))**2/radius
          const rubbing=(front*d.loads[side]+rear*d.loads[side+2])/mass
          scrub=d.wallLoad*min(.8*v,cornering+rubbing)
        }
      }
      this.road.integrate(d,dt,drag+scrub,max(97,v))
    }
    suspension(d,this.track,dt)
    for (const field of roadFields) c[field] = d[field]
    c.heading = d.yaw
    c.bank = d.roll
    c.pitch = rampAngle(c.s)+d.pitch
    const station = distance(c.s)
    c.y = station <= launch ? lip(launch-station) : 0
  }

  takeoff(c) {
    const {lip,launch,rampAngle}=this.route
    this.checkpoints[c.id]=null
    const heading = this.road.cars[c.id].heading
    if (c.speed < launchSpeed || abs(heading) > .18 || cos(c.heading)<.92) {
      this.reset(c,launchRetry)
      return
    }
    clearGround(this,c)
    if(c===this.player)this.manualLaunch=c.manual
    c.air = true
    c.landingPitch=c.landingBank=c.landingAlpha=0
    c.y = lip(0)
    c.deploy = 1
    c.gates = 0
    c.climb = rampAngle(launch)
    c.vertical = c.speed*sin(c.climb)
    c.alpha = 0
    c.pitch = c.climb
    c.heading = heading
    this.notify(c,'Airborne  /  Gate 1')
  }

  land(c) {
    const {width,gates}=this.route
    if (c.gates !== gates.length) return this.reset(c,'Missed gate '+(1+c.gates))
    if (abs(c.x)>width/2-halfSpan) return this.reset(c,c.x<0?'Too far left':'Too far right')
    if (abs(c.bank)>.24) return this.reset(c,'Banked  /  Level wings')
    if (abs(c.heading)>.15) return this.reset(c,'Heading off line  /  Straighten up')
    if (c.vertical < -8.5) return this.reset(c,'Descending too fast  /  Flare sooner')
    this.checkpoints[c.id]=null
    const d = this.road.cars[c.id]
    c.air = c.stall = false
    c.wind=c.wake=0
    c.y = 0
    const aft=clamp(c.pitch*7,-.3,.3)
    c.contactTime=this.time
    // Visual attitude at the instant of contact, before the road solver takes over.
    c.landingPitch=c.pitch
    c.landingBank=c.bank
    c.landingAlpha=c.alpha
    c.sink=max(0,-c.vertical)
    c.impact = clamp(-c.vertical/9)
    c.speed *= cos(c.climb)*(1-.065*c.impact*c.impact)
    c.pitch = c.bank = c.alpha = c.climb = 0
    d.s = c.s
    d.x = c.x
    d.speed = c.speed
    d.yaw = d.heading = c.heading
    d.spin = c.spin
    d.impact = c.impact
    clearGround(this,c)
    d.wall=wall(c,this.route.width)
    resetTyres(d)
    engageGround(c,d,this.manualLaunch)
    prepareRide(d)
    // Wheel contact absorbs most of the sink speed. The remaining impulse
    // excites the four dampers, producing a compression and rebound.
    // The pitched-up chassis takes most of the initial strike aft.
    d.dampers.fill(.46*c.vertical*(1-aft),4,6)
    d.dampers.fill(.46*c.vertical*(1+aft),6)
    c.vertical = 0
    this.notify(c,'Touchdown')
  }

  airborne(c, dt, input) {
    const {distance,landing,gates,cutoff}=this.route
    const bot = c.id!==0
    let throttle = bot ? 1 : input.throttle
    let brake = bot ? 0 : input.brake
    if (bot) {
      const margin = this.traffic(c,0).limit-c.speed
      throttle = clamp(1+.34*margin)
      brake = clamp(-.18*margin)
    }
    c.throttle = smooth(c.throttle,throttle*(1-brake),12,dt)
    c.brake = smooth(c.brake,brake,15,dt)
    const before = distance(c.s), x = c.x, y = c.y
    fly(c,dt,bot ? 0 : input.steer,bot ? 0 : input.pitch,this,!bot&&input.pilot)
    const p = distance(c.s)
    const gate = gates[c.gates]
    if (gate && p >= gate.s) {
      const f = clamp((gate.s-before)/max(.001,p-before))
      const dx = x+f*(c.x-x)-gate.x, dy = y+f*(c.y-y)-gate.y
      // Score the two tips, rotated into the hoop plane. A centreline
      // pass brushing the rim still catches a wing and costs a retry.
      const clears = side => Math.hypot(
        dx + side*halfSpan*cos(c.bank) - .9*sin(c.bank),
        dy + side*halfSpan*sin(c.bank) + .9*cos(c.bank)
      ) <= gate.radius
      if (!clears(-1) || !clears(1)) return this.reset(c,'Missed gate '+(1+c.gates))
      if (c.speed<minimumFlightSpeed) return this.reset(c,'Too slow  /  Add throttle')
      c.gates++
      this.checkpoints[c.id]=checkpoint(c,gate,this.route)
      if(c.gates===gates.length)this.notify(c,'',0)
      else this.notify(c,'Gate '+c.gates+' / '+gates.length)
    }
    if (c.speed<18) return this.reset(c,'Too slow  /  Add throttle')
    if (c.y < -9) return this.reset(c,'Short landing  /  Raise the nose')
    if (c.y > 80) return this.reset(c,'Too high  /  Lower the nose')
    if (abs(c.x)>60 || abs(c.heading)>1.1) return this.reset(c,'Off course  /  Aim for centre')
    // One step can cross both the stripe and the runway plane. Judge the
    // station at contact, including both painted edges of the landing zone.
    if (p >= landing && c.y<=0) {
      const contact=y<=0?before:before+(p-before)*y/(y-c.y)
      if (contact<landing) return this.reset(c,'Short landing  /  Raise the nose')
      if (contact<=cutoff) return this.land(c)
    }
    if (p>=cutoff) this.reset(c,'Missed runway  /  Descend sooner')
  }

  // Resolve the deck pose after contact separation can shift both the
  // station and the lane. Recovery needs the same pose before its first draw.
  alignReturn(c) {
    const {route}=this
    if(c.air||route.id!=='canyon'||route.distance(c.s)<route.north)return
    const d=this.road.cars[c.id], grade=groundAngles(route,c)
    c.y=route.sample(c.s).y
    c.pitch=grade.pitch+d.pitch
    c.bank=grade.bank+d.roll
  }

  contacts() {
    groundContacts(this)
    const {length}=this.route
    for (const a of this.cars) {
      this.alignReturn(a)
      if (a.finishTime!==null || a.ghost) continue
      for (let j=a.id+1; j<this.cars.length; j++) {
        const b = this.cars[j]
        if (b.finishTime!==null || b.ghost) continue
        if(!a.air&&!b.air)continue
        if(airContact(a,b,wrapGap(a,b,length)))this.notify(a,'Air contact',.75)
      }
    }
  }

  tick(dt, controls={}) {
    if (!(dt>0) || this.finishTime!==null) return
    const input = drivingInput(this,controls)
    // flightInput supplies a stick sample for every live device, even
    // keyboard and wheel. Scripted velocity targets stay in course axes.
    input.pilot = 'stick' in controls
    if (this.countdown>0) {
      this.countdown = max(0,this.countdown-dt)
      if (this.countdown<1e-8) this.countdown = 0
      return
    }
    const {distance,launch,landing,length}=this.route
    this.time += dt
    this.messageTime = max(0,this.messageTime-dt)
    if (!this.messageTime) this.message = ''
    this.starts.fill(null)
    for (const c of this.cars) {
      if (c.finishTime!==null) continue
      // A stranded car with extended wings can block the whole launch
      // lane. Move it to the approach only if another racer needs the ramp.
      if (!c.air && c.deploy>.2 && c.speed<2 && distance(c.s)<launch &&
        this.cars.some(other => {
          const gap = wrapGap(other,c,length)
          return other.finishTime===null && other.speed>15 && gap>0 && gap<155
        })) this.reset(c,'Launch lane blocked  /  Back on approach')
      c.ghost = max(0,c.ghost-dt)
      c.aided = this.assist
      this.starts[c.id] = c.air ? null : c.s
      if (c.air) this.airborne(c,dt,input)
      else this.drive(c,dt,input)
      if(!c.air){
        c.load=0
        c.aileron=smooth(c.aileron,0,13,dt)
      }
      // First bending mode of the spar. Keep the ring-down after
      // touchdown so both the live car and replay settle on the deck.
      c.flexRate+=dt*(441*(c.load-c.flex)-13*c.flexRate)
      c.flex+=dt*c.flexRate
    }
    this.contacts()
    for (const c of this.cars) {
      if (c.finishTime!==null) continue
      const start = this.starts[c.id]
      if (start===null) continue
      const from = distance(start)
      if (!c.air && from < launch && from+(c.s-start)>=launch) this.takeoff(c)
      // A car backing up on the landing strip cannot drive on thin air.
      if (!c.air && from>=landing && from+(c.s-start)<landing) {
        c.s = start-from+landing+4
        this.reset(c,'Runway edge  /  Back on track')
      }
      const line = c.lap*length
      if (c.s>=line) {
        const crossing = this.time - dt*clamp((c.s-line)/max(.001,c.s-start))
        if (!c.id) {
          this.laps.push(crossing-this.lastSplit)
          this.lastSplit = crossing
        }
        if (c.lap===this.totalLaps) c.finishTime = crossing
        else { c.lap++; c.gates = 0; this.checkpoints[c.id]=null }
      }
    }
    this.order.sort((a,b) => {
      if (a.finishTime!==null || b.finishTime!==null) {
        return (a.finishTime??Infinity)-(b.finishTime??Infinity)
      }
      return b.s-a.s
    })
  }
}

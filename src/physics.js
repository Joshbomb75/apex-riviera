import {driverTurn,brakeHelp} from './drivingAssist.js'
import {recordImpact} from './impact.js'
import {strikeBarrier,barrierDrag} from './barrier.js'
import {fitRunningGear,heatDisc,strikeWheel} from './mechanics.js'
import {lostAero,replaceWing,noseContact} from './damage.js'
import {getChassis} from './constructor.js'
import {prepareRacecraft,zonesFor,detect,hybrid,planOpponent,pitTraffic,followingSpeed} from './racecraft.js'
import {wheelbase,rearArm,inertia,resetTyres,tyreForces,wrap} from './tyres.js'
import {prepareCompound} from './compound.js'
import {resetTransmission,transmission,selectDirection,reverseLimit,changeGearbox} from './transmission.js'
import {prepareRide,suspension} from './suspension.js'
// Distances are metres, velocities m/s, angles radians, +x to the driver's right.
// The centreline is a coordinate system only. The car's velocity is free to
// cross it, including while braking or sliding into the edge of the circuit.
const { abs, atan, cos, exp, max, min, sign, sin, sqrt } = Math
const clamp = (x, lo = 0, hi = 1) => max(lo, min(hi, x))
const ease = (from, to, dt, rate) => from + (to - from) * (1 - exp(-dt * rate))


// The same force limits drive the tyres, speed-sensitive steering and the
// braking preview used by the opponents and driver aids. Water reduces the
// available friction on both the static load and the aerodynamic load.
function tyreModel(wet, friction = wet ? .74 : 1) {
  const staticGrip = 18.8 * friction
  const aeroGrip = .0055 * friction
  const lateralGrip = v => staticGrip + aeroGrip * v * v
  const peakBraking = v => (20 + .0058 * v * v) * friction
  const steeringLock = v => min(.127, 1.24 * lateralGrip(v) / max(1, v * v))
  return { staticGrip, aeroGrip, lateralGrip, peakBraking, steeringLock }
}

// Solve the cornering limit v²/R = mu*g + downforce(v)/m, then propagate
// braking requirements backwards around the circuit, including across s=0.
function brakingProfile(track, tyres) {
  const { staticGrip, aeroGrip, lateralGrip, peakBraking } = tyres
  const count = Math.ceil(track.length / 2)
  const ds = track.length / count
  const speeds = new Float32Array(count)
  // Fast downhill sweepers require earlier, more conservative turn-in
  // than the tighter low-speed Port Azur streets. The extra margin also
  // leaves enough steering authority to change lanes in a group.
  const reserve = track.id==='dune' ? .66 : track.id==='summit' ? .72 : .88
  const brakeReserve = reserve<.88 ? .68 : .76
  for (let i = 0; i < count; i++) {
    const k = abs(track.curvature(ds * i))
    speeds[i] = min(106, sqrt(staticGrip * reserve / max(.001, k - aeroGrip * reserve)))
  }
  for (let i = count * 2 - 1; i >= 0; i--) {
    const next = speeds[(i + 1) % count]
    const fraction = next * next * abs(track.curvature(i % count * ds)) / lateralGrip(next)
    const braking = peakBraking(next) * brakeReserve * sqrt(1 - min(.94, fraction * fraction))
    speeds[i % count] = min(speeds[i % count], sqrt(next * next + 2 * ds * braking))
  }
  return s => {
    const u = (s - track.length*Math.floor(s/track.length)) / ds
    const i = Math.floor(u)
    return speeds[i % count] + (u - i) * (speeds[(i + 1) % count] - speeds[i % count])
  }
}

function gridCar(id, wet) {
  const x = id % 2 ? -2.5 : 2.5
  const c = {
    id, x, s: id * 8, speed: 0, spin: 0, steer: 0, yaw: 0, heading: 0,
    rpm: .26, gear: 1, cut: 0, throttle: 0, brake: 0, latG: 0, longG: 0,
    slip: 0, curb: 0, impact: 0, impactSide: 0, draft: 0, targetSpeed: 0,
    lock: 0, steerHold: 0, steerDevice: null, lateral: 0, wallTimer: 0, scrape: 0, wallLoad: 0, wallSide: 0, contactRecovery: 0,
  }
  replaceWing(c)
  prepareRacecraft(c)
  prepareCompound(c, wet)
  prepareRide(c)
  resetTransmission(c)
  resetTyres(c)
  return c
}

// Precompute gravity components in the local road frame. Sample once every
// four metres so physics never allocates Three.js objects during a lap.
const slopes = new WeakMap()
function roadGrades(track) {
  if (slopes.has(track)) return slopes.get(track)
  const count = Math.ceil(track.length / 4)
  const grade = new Float32Array(count), bank = new Float32Array(count)
  for (let i = 0; i < count && track.sample; i++) {
    const frame = track.sample(i * track.length / count)
    grade[i] = -9.81 * frame.forward.y
    bank[i] = -9.81 * frame.right.y
  }
  function slope(car) {
    const u = car.s * count / track.length
    const j = Math.floor(u), t = u - j
    const i = ((j % count) + count) % count, next = (i + 1) % count
    car.grade = grade[i] + t * (grade[next] - grade[i])
    car.bank = bank[i] + t * (bank[next] - bank[i])
  }
  slopes.set(track, slope)
  return slope
}

const contactPair = (a,b) => max(a.id,b.id)**2 + min(a.id,b.id)
const halfLength = 2.71, halfWidth = 1.015
const wallClearance = car => halfLength * abs(sin(car.yaw)) + halfWidth * (abs(cos(car.yaw)) - 1)

// Distance from the centre of the rotated footprint to its furthest
// corner in a given direction.
function extent(yaw, s, x) {
  return halfLength*abs(s*cos(yaw)+x*sin(yaw)) +
         halfWidth*abs(x*cos(yaw)-s*sin(yaw))
}

export function collisionImpulse(c, ds, dx, turn) {
  const along = c.speed*cos(c.heading)+ds
  const across = c.speed*sin(c.heading)+dx
  if (c.gear < 0) {
    // Contact has already pushed the cars apart. The low-speed no-slip
    // solver can keep only motion along the reversed wheel path. Otherwise
    // a push from behind becomes a fresh burst of reverse on the next tick.
    c.speed = clamp(along*cos(c.heading)+across*sin(c.heading), 0, reverseLimit)
    return
  }
  // Preserve legal speed carried off a faster landing. A brush must
  // neither apply the 97 m/s drive limiter nor boost that excess.
  c.speed = min(max(97,c.speed), Math.hypot(along, across))
  c.heading = Math.atan2(across, along)
  c.beta = wrap(c.yaw-c.heading)
  // Crumple limits the spin that contact can start. A light brush
  // during a faster spin must not instantly cancel that rotation.
  if (turn) c.yawRate = clamp(c.yawRate + turn, min(c.yawRate,-2.2), max(c.yawRate,2.2))
}

// A front wheel braced into the wall can hold a rival indefinitely, even
// with full opposite lock. Use the same footprint and load as integrate().
function pinned(race, c) {
  return c.gear === 1 && !c.shiftTime && c.speed < .08 &&
    abs(c.x) >= (c.wall ?? race.wall) - wallClearance(c) - .001 &&
    sign(c.x)*sin(c.yaw) > 0 && barrierDrag(c) > 0
}

// At 5.5 m/s allow a further two metres to brake. Add the two car
// half-diagonals and room for the shorter inside radius on bends.
const backLimit = 11
const sharedLimit = 9
const stopMargin = 2
const clearStation = 24
const queueApproach = 24

function reverseLock(a) {
  const limit = min(1, 2*(Math.PI-abs(a)))
  return clamp(3*a,-limit,limit)
}

// Check the projected reverse arc and its stopping margin against a
// stationary footprint. Use the rear axle path and the local road radius.
// Repeat from the actual pose each tick, including while waiting in R.
function blockedArc(race, c, q, exit) {
  let s = c.s, x = c.x, a = wrap(c.yaw)
  const remaining = (c.escape?.limit ?? sharedLimit) - (c.escape?.distance ?? 0)
  const left = exit ? (q.escape ? 8 : 11) : remaining + stopMargin
  const other = c.s + race.gap(c,q)
  const step = .3
  for (let travel=0; travel<=left; travel+=step) {
    const d = other-s, k = race.track.curvature(s+d*.5)
    const ds = d*(1-k*(q.x+x)*.5), dx = q.x-x
    const yaw = a-.5*k*d, otherYaw = q.yaw+.5*k*d
    // Allow for steering lag and the interval between the samples.
    // The axes of either rectangle can provide a separating direction.
    let gap = -Infinity
    for (let i=0;i<4;i++) {
      const axis = (i<2 ? yaw : otherYaw) + i%2*Math.PI*.5
      const u = cos(axis), v = sin(axis)
      gap = max(gap,abs(ds*u+dx*v)-extent(yaw,u,v)-extent(otherYaw,u,v))
    }
    if (gap < .6) return true
    const turn = (exit ? -sign(a) : reverseLock(a))*race.tyres.steeringLock(5)
    const heading = a + atan(rearArm*turn)
    const move = exit ? step : -step
    const advance = move*cos(heading)/(1-k*x)
    x += move*sin(heading)
    s += advance
    a = wrap(a + turn*move - k*advance)
  }
  return false
}

// Exclude classified cars in the result review from both the choice
// of arc and the traffic check. Retain real traffic at the pit merge.
function inCorridor(race, c, q) {
  // A pit car held wholly on the apron must leave the turn free.
  // Once it moves out, check its real position as for all merge traffic.
  if (q.pitting && q.pitWaiting && q.x > race.wall + 2.5) return false
  return q !== c && !(q.pitting && (!q.pitPhase || q.x > race.wall + 3))
}

function recoveryClear(race, c, exit) {
  for (const q of race.cars) {
    if (!inCorridor(race,c,q)) continue
    const d = race.gap(c,q)
    // A rival parked in reverse with a blocked exit must let its
    // neighbour move first if the other arc is free.
    const waiting = q.gear<0 && q.escape?.stop && q.speed<.08 && !q.escape.clear
    if (abs(d)<clearStation+queueApproach && q.escape && q.gear<0 && !waiting && c.gear>0) return false
    const closing = -sign(d)*q.speed*cos(q.heading)
    // A moving car or a rival about to launch gets the whole corridor.
    // Allow room to accelerate from rest as well as the closing speed.
    if (abs(d) > clearStation + 2.5*max(0,closing) + (d<0 ? queueApproach : 0)) continue
    if (q.speed > .25 || (q.id && !q.pitting && !waiting && !pinned(race,q))) return false
    // For two stalled rivals, check the actual stopped pose. One moves
    // first. An approaching car in reverse can gain or lose station.
    if (abs(d)>=clearStation) continue
    // At close range let the driver who can back away move first.
    // Otherwise move the lead car clear of the following driver's exit.
    if (q.id && !q.pitting && !waiting && c.x*q.x>0 && c.gear>0) {
      if (abs(d)<11 && cos(c.yaw)*cos(q.yaw)>0) {
        if (d*cos(c.yaw)<0) return false
      } else if (d>0 && !blockedArc(race,q,c,false)) return false
    }
    if (blockedArc(race,c,q,exit)) return false
  }
  return true
}

function freeOpponent(race, c, dt) {
  const backing = c.gear < 0
  if (!backing && !pinned(race,c)) {
    if (c.escape) c.escape = null
    if (c.escapeCount && c.speed > 10) c.escapeCount = 0
    return false
  }
  // Keep this on the car so the isolated finish review advances its own
  // copy of an in-progress recovery, including the traffic hold.
  const e = c.escape ??= {still:0, clear:0, distance:0, time:0, stop:false}
  if (!backing) {
    e.still = min(.6,e.still + dt)
    if (e.still < .6 || c.escapeCount >= 3) return false
    // A shorter leg leaves the opposite rail free. Freeze this choice
    // on engagement so the distance driven matches the arc we checked.
    const close = race.cars.some(q => inCorridor(race,c,q) && abs(race.gap(c,q))<clearStation)
    e.limit = close ? sharedLimit : backLimit
  }
  const a = wrap(c.yaw)
  if (backing) e.distance += c.speed*dt
  const aligned = e.distance > .6 && (abs(a) < .25 || c.x*sign(a) < 1)
  // Opening a gap may take more than straightening the nose. Continue
  // only while the reverse corridor is free, with hard travel limits.
  if (e.distance >= e.limit || e.time >= 4 || aligned && recoveryClear(race,c,true)) e.stop = true
  e.clear = recoveryClear(race,c,e.stop) ? min(.15,e.clear + dt) : 0
  const ready = e.clear >= .15
  if (!backing && !ready) return false
  const shift = !backing ? -1 : ready && e.stop && c.speed <= .25 && !c.shiftTime ? 1 : 0
  c.passing = null
  c.defendUntil = 0
  const drive = ready && !e.stop
  if (drive) e.time += dt
  const cmd = {manual:true, shift, steer:reverseLock(a),
    brake:drive ? 0 : 1, throttle:drive ? clamp(5.5-c.speed) : 0}
  const handled = race.reverseControls(c,dt,cmd)
  if (c.gear > 0) {
    // Bound multi-point turns until the car is moving freely again.
    c.escapeCount = (c.escapeCount ?? 0) + 1
    c.lane = c.x
    c.escape = null
  }
  return handled
}

export class Race {
  // Transformation events reuse the road integrator with their own
  // wheel and aero specifications for each takeoff and landing.
  constructor(track, n = 6, wet = false, {roadSpec = true} = {}) {
    this.track = track
    this.damageEnabled = false
    this.surface = null
    this.cars = Array.from({ length: n + 1 }, (_, i) => gridCar(i, wet))
    if (roadSpec) this.cars.forEach(fitRunningGear)
    this.wet = wet
    // Compress tyre life a little more on shorter circuits. The underlying
    // heat and abrasion still come from each wheel's work and distance.
    for (const car of this.cars) car.wearScale = sqrt(min(1,2805/track.length))
    this.zones = zonesFor(track)
    this.tyres = tyreModel(wet)
    this.playerTyres = {...this.tyres}
    this.speedLimit = brakingProfile(track, this.tyres)
    this.slope = roadGrades(track)
    this.time = 0
    this.wall = track.width * .5 + 1
  }

  enableWeather() {
    // Interpolate precomputed braking envelopes for each driver's actual
    // grip. Slowing every corner by sqrt(grip) understates the braking
    // distance when downforce is lost on a fast, waterlogged bend.
    const dry = this.speedLimit
    const levels = [ .4, .5, .6, .7, .8, .9 ].map(mu=>brakingProfile(this.track, tyreModel(false, mu)))
    levels.push(dry)
    this.speedLimit = (s, grip = 1) => {
      if (grip >= 1) return dry(s)
      const u = clamp((grip-.4)*10,0,6)
      const i = min(5,Math.floor(u))
      return levels[i](s)*(i+1-u) + levels[i+1](s)*(u-i)
    }
  }

  enableDamage() {
    if (!this.grandPrix || this.damageEnabled) return
    // A second braking curve localises the pace loss to fast corners and
    // their approaches. Straight-line engine power is unchanged. Integrate
    // time over the two profiles for a comparable clean-lap estimate.
    this.damageEnabled = true
    const model = {...this.tyres, aeroGrip:this.tyres.aeroGrip * (1-lostAero)}
    model.lateralGrip = v => model.staticGrip + model.aeroGrip*v*v
    model.peakBraking = v => this.tyres.peakBraking(v) - lostAero*.45*model.aeroGrip*v*v
    const damaged = brakingProfile(this.track, model)
    let loss = 0
    for (let s=0; s<this.track.length; s+=4) {
      loss += 4 * (1/min(90,damaged(s)) - 1/min(90,this.speedLimit(s)))
    }
    this.wingLoss = loss
    this.wingProfile = s => max(0, this.speedLimit(s) - damaged(s))
  }

  limitFor(c,s,mu=1) {
    const limit = this.speedLimit(s,mu)
    // A slower, wetter approach puts less load on the front wing.
    if (!this.damageEnabled || !c.wingDamage) return limit
    return limit - c.wingDamage*this.wingProfile(s)*mu
  }

  wingDelta(c) {
    if (!this.damageEnabled || !c.wingDamage) return 0
    return this.wingLoss*c.wingDamage
  }

  // Compare even lapped cars using the shorter path around the circuit.
  gap(car, other) {
    const d = other.s - car.s
    return d - Math.round(d / this.track.length) * this.track.length
  }

  recover() {
    const p = this.cars[0]
    if (p.pitting) return false
    // Check the swept path to prevent a reset directly in front of a
    // faster car, including one a lap behind or rejoining from the pits.
    const speed = p.gear < 0 ? 0 : min(18, p.speed)
    const lane = [0, -3, 3, -5.5, 5.5].find(x => {
      if (abs(x) > this.wall - 1) return false
      for (const q of this.cars) {
        if (q === p || (q.pitting && !pitTraffic(q))) continue
        const d = this.gap(p, q)
        const closing = speed - q.speed*cos(q.heading)
        const t = closing ? clamp(d/closing, 0, .65) : 0
        if (abs(d-closing*t) > 6.5) continue
        const drift = clamp(t*q.speed*sin(q.heading), -2, 2)
        const space = 2.4 + wallClearance(q)
        if (abs(x-q.x-drift) < space || (abs(d) < 6.5 && abs(x-q.x) < space)) return false
      }
      return true
    })
    if (lane === undefined) return false
    p.eligible = p.qualified = p.drs = p.deploying = false
    p.x = lane
    p.speed = speed
    p.draft = p.throttle = p.brake = 0
    p.steer = p.lock = p.heading = p.yaw = p.lateral = p.impact = 0
    this.clearContact(p)
    resetTyres(p)
    resetTransmission(p)
    prepareRide(p)
    return true
  }

  // Lift-off, recovery and reattachment end contacts with this car
  // only. Another pair can still be rubbing on the same tick.
  clearContact(car) {
    car.steerHold = 0
    car.contactRecovery = car.wallSide = car.wallTimer = car.scrape = car.wallLoad = car.impactSide = 0
    if (!this.touches) return
    for (const other of this.cars) {
      if (car !== other) this.touches[contactPair(car,other)] = 0
    }
  }

  reverseControls(car, dt, input) {
    const manual = !!input.manual
    // Brake in the existing direction until it is safe to engage first.
    // Do not turn a held reverse throttle into forward drive on that tick.
    if (car.stopReverse) {
      if (car.gear > 0 && input.throttle < .08 && input.brake < .08) car.stopReverse = false
      else input = {...input,manual:false,throttle:1,brake:0,shift:0}
    }
    if (!selectDirection(car, input) && !car.stopReverse) return false
    // The brake pedal in automatic requests reverse torque. Throttle first
    // slows the car to rest, then selects first on the following tick.
    const reversing = car.gear < 0
    const brake = reversing ? clamp(input.manual ? input.brake : input.throttle) : 0
    const drive = reversing ? clamp(input.manual ? input.throttle : input.brake) : 0
    car.brake = ease(car.brake, brake, dt, 29)
    car.reverseDrive = brake <= .08 && drive > 0
    car.throttle = ease(car.throttle, brake > .08 ? 0 : drive, dt, 18)
    car.power = 5.6
    car.draft = car.dirtyAir = 0
    car.drs = car.eligible = car.qualified = car.deploying = false
    car.detection = null
    car.passage.length = 0
    // Bypass forward lane guidance and slide correction. The steering
    // wheel still points the front tyres in the direction the driver chose.
    car.steerHold = 0
    car.stability = false
    const steer = clamp(input.steer, -1, 1)
    car.lock = ease(car.lock, steer, dt, input.wheel ? 54 : input.digital ? 6 : 13)
    car.steer = atan(wheelbase * this.tyres.steeringLock(car.speed) * car.lock)
    transmission(car, dt, manual, 0)
    return true
  }

  // Special circuits choose when ground controls are safe to engage.
  // Share the road solver, including contact loads, grade and wall limits.
  reverseGround(car, dt, input) {
    if (car.id || car.pitting || !this.reverseControls(car, dt, input)) return false
    this.integrate(car, dt, .32)
    return true
  }

  // Share tuning and assists with the pavement on transforming circuits.
  // Air, water and orbital forces use separate models after release.
  configureCar(car, input) {
    const bot = car.id !== 0
    const setup = bot ? null : input.setup
    const chassis = getChassis(setup?.chassis)
    if (!bot) this.playerTyres.aeroGrip = this.tyres.aeroGrip * chassis.downforce
    car.frontWing = clamp(setup?.frontWing ?? 5, 1, 9)
    car.rearWing = clamp(setup?.rearWing ?? 5, 1, 9)
    car.bias = clamp(setup?.bias ?? 61, 54, 66) / 100
    car.springs = clamp(setup?.springs ?? 5, 1, 9)
    car.pressure = clamp(setup?.pressure ?? 23, 20, 26)
    car.dragFactor = (1 + .013 * (car.frontWing - 5) + .027 * (car.rearWing - 5)) * chassis.drag
    if (!input.assist) car.steerHold = 0
    car.stability = bot || input.assist
    car.absEnabled = bot || (input.abs ?? input.assist)
    car.tcEnabled = bot || (input.tc ?? input.assist)
    if (!bot) changeGearbox(car,!!input.manual)
  }

  groundDrag(car, extra = 0) {
    const v = car.speed
    return .00104 * v * v * (car.dragFactor - .115 * car.draft) + .32 * (23 / car.pressure) + extra * v * v
  }

  controls(car, dt, input) {
    const v = car.speed
    const { peakBraking, steeringLock } = this.tyres
    const bot = car.id !== 0
    this.configureCar(car,input)
    if (!bot && car.roadSpec && this.reverseControls(car, dt, input)) return .32
    if (bot && car.roadSpec && freeOpponent(this, car, dt)) return .32
    detect(this, car, dt)
    let throttle = bot ? 1 : clamp(input.throttle)
    let brake = bot ? 0 : clamp(input.brake)
    let steer = bot ? planOpponent(this, car, dt) : clamp(input.steer, -1, 1)
    const k = this.track.curvature(car.s + v * .12)
    let draft = 0, wash = 0
    let trafficSpeed = Infinity
    for (const q of this.cars) {
      if (car === q || (q.pitting && !pitTraffic(q))) continue
      const d = this.gap(car, q)
      if (d < .1 || d > 160) continue
      const dx = abs(car.x - q.x)
      if ((bot || input.assist) && dx < 5) trafficSpeed = min(trafficSpeed, followingSpeed(this, car, q, d, dx))
      if (d > 90) continue
      const flow = q.pitting ? 0 : clamp(q.speed*cos(q.heading) / 36) * clamp(v*cos(car.heading) / 36)
      const wake = flow * clamp(1 - dx / (2.8 + d * .014))
      draft = max(draft, wake * (1 - d / 90))
      // The turbulent core trails the leader's velocity, not the
      // centre of the car. Edges of the plume mix with clean air.
      const drift = clamp(.56*d*(sin(q.heading)-.5*k*d), -3, 3)
      const offset = abs(car.x-q.x+drift)/(2.7+d*.023)
      wash = max(wash, flow*clamp(1-offset*offset)**2*exp(-max(0,d-5.4)/33))
    }
    car.draft = ease(car.draft, draft, dt, 5)
    car.dirtyAir = ease(car.dirtyAir, wash, dt, 6)
    // Back off progressively on worn or overheated rubber. This changes
    // the driver's target speed only. The available grip comes from tyres.
    const grip = min(...car.grip)
    const changing = this.surface?.weather
    const mu = changing ? clamp(grip+.015,.4,1) : 1
    const envelope = changing ? car.pace : car.pace * sqrt(clamp(grip + .042, .46, 1))
    // A trailing driver must brake earlier for a corner when the wing
    // is in turbulent air. Carry a margin for faded brakes or a bent link.
    const caution = bot ? .025*car.dirtyAir+.012*car.tyreWarning : 0
    const repairs = car.bent ? .07*max(...car.bent)+.12*car.brakeFade : 0
    const pace = envelope * (1-caution-repairs)
    const target = this.limitFor(car,car.s,mu) * pace
    car.targetSpeed = target
    const waterDrag = this.wet || changing ? (.00013 * v * v + .08) * .5 * (car.water[0]+car.water[1]) : 0
    let drag = this.groundDrag(car) + waterDrag
    const power = min(12.2 + .0032 * v * v, 900 / max(v, 1))
    if (bot || input.assist) {
      // Leave room to recover grip before the outside wheels reach the
      // verge. Only moderate the pedals for the player, never add steering.
      const outward = max(0, sign(car.x)*v*sin(car.heading))
      const margin = this.track.width*.5 - abs(car.x)
      // A late move around the outside can use all the available grip
      // just holding a line. Lift early if the overtake projects beyond
      // the paint, leaving cornering reserve for the correction.
      if (bot && car.roadSpec && car.passing && k*car.x < 0 && outward > 0) {
        const wide = clamp((.65*outward-margin)/2)
        if (wide) trafficSpeed = min(trafficSpeed, target*(1-.105*wide))
      }
      let edgeSpeed = Infinity
      if (!bot && margin < 5 && outward > .25) {
        const risk = clamp((2.35 - margin + .62*outward) / 2.5)
        if (risk > 0) edgeSpeed = target * (1 - .16*risk)
      }
      const preview = this.limitFor(car,car.s + 3,mu) * pace
      const slope = (preview * preview - target * target) / 6
      const accel = min((target - v) * 6 + slope, (min(trafficSpeed,edgeSpeed) - v) * 4)
      throttle = min(throttle, clamp((accel + drag) / power))
      brake = brakeHelp(car,brake,accel,drag,peakBraking(v),target,(trafficSpeed-v)*4)
    }
    if (bot && this.time < car.reaction) throttle = 0
    // Match assisted digital steering travel to actual lateral authority.
    // Smooth the available lock so a single puddle cannot jerk the wheel.
    let limit = steeringLock(v)
    if (changing && !bot && input.assist && input.digital) {
      car.lockGrip = ease(car.lockGrip ?? 1, mu, dt, 6)
      limit *= car.lockGrip
    }
    if (!bot) {
      // A calibrated wheel already has long physical travel. Preserve its linear response.
      if (!input.digital && !input.wheel) {
        // Leave full stick travel intact, with finer aiming near centre.
        const fine = car.roadSpec ? .14*clamp(1-abs(steer)/.18)**2 : 0
        steer *= .6 + .4 * abs(steer) - fine
      }
      if (input.assist) {
        const direct = steer
        const damping = -car.heading / max(7, v * .31)
        // At walking speed outside the paint, leave the escape angle to
        // the driver. Otherwise damping can steer a caught nose free.
        const support = car.roadSpec ? 1-clamp(abs(car.x)-this.track.width*.5)*(1-clamp(v/13)) : 1
        const aid = clamp((k * .37 + damping) / limit, -.48, .48) * support
        // A held key through a loaded bend should feel like holding a
        // steering angle. With no input this damps yaw, but won't make the turn.
        if (input.digital) {
          const direction = steer
          const load = clamp(abs(k / limit) / .69)
          const requested = steer * (.66 - .2 * load) + aid
          steer = clamp(steer + (requested - steer) * clamp(v / 28), -1, 1)
          // Let the front wheels unwind more gradually after releasing
          // a key on a fast sweeper. Tighter corners still need driver input.
          if (!direction && v > 68 && abs(k) < .005) {
            steer += .44*k/limit * clamp((v-68)/12) * clamp((.005-abs(k))/.001)
          }
          // A key can jump from full left to full right. Aim a short way
          // into the requested lane to damp overshoot in loaded bends.
          if (direction && v > 67 && abs(k) > .001) {
            const look = .43 * v
            const aim = k/(1-car.x*k) + 2*(direction*2.35-car.x)/(look*look)-2.2*car.heading/look
            const strength = clamp((v-67)/13) * clamp((abs(k)-.001)*400)
            steer += (clamp(aim/limit,-1,1) - steer)*strength
          }
          const projected = car.x + .42 * v * sin(car.heading)
          if (direction && abs(projected) > 3.3 && v > 25) {
            const look = max(14,.50*v)
            const regain = k/(1-car.x*k) + 2*(sign(projected)*2-car.x)/(look*look)-2.2*car.heading/look
            const strength = clamp((abs(projected)-3.3)*.34)*clamp((v-25)/30)
            steer += (clamp(regain/limit,-1,1) - steer)*strength
          }
        } else {
          steer = clamp(steer * .87 + aid * (1 - abs(steer) * .57), -1, 1)
        }
        steer = driverTurn(car,input,dt,direct,steer,k,limit)
      }
    }
    car.brake = ease(car.brake, brake, dt, 29)
    car.throttle = ease(car.throttle, throttle * (1 - brake), dt, 18)
    // In a tight turn the velocity at the centre of mass naturally points
    // inside the nose. Blend in extra opposite lock only if the rear axle
    // is slipping the same way as the centre.
    let counterGain = 1
    if (car.roadSpec && !car.stability) {
      const rear = sign(car.beta)*(v*sin(car.beta)+rearArm*car.yawRate)/max(4,v)
      const t = clamp((rear-.012)/.046)*clamp((v-5)/6)
      counterGain = t*t*(3-2*t)
    }
    if (!bot && input.digital) {
      const returning = abs(steer) < abs(car.lock) || steer * car.lock < 0
      // With assists off, allow small straight-line corrections without
      // slowing the unwind or forcing a gentle response to opposite lock.
      const speed = clamp((v - 42) / 34)
      const fine = input.assist ? 0 : speed * clamp(1 - abs(car.lock) * 2)
      const demand = -steer*car.beta
      const counter = input.assist ? 0 : car.roadSpec ?
        counterGain*clamp((demand-.035)/.035) : Number(demand>.055)
      const rate = dt * (returning ? 7.2 : 3.2 + 2*counter - 1.25*fine*(1-counter))
      car.lock += clamp(steer - car.lock, -rate, rate)
    } else {
      car.lock = ease(car.lock, steer, dt, bot ? 22 : input.wheel ? 54 : 13)
    }
    car.steer = atan(wheelbase * limit * car.lock)
    // Allow extra opposite lock to catch a slide even when the ordinary
    // speed-sensitive steering range is narrow.
    if (car.beta * car.lock < 0 && !car.stability) {
      // Lead a growing slide by a fraction of the steering lag. As the
      // car unwinds, give back the excess lock to avoid a tank-slapper.
      const growth = sign(car.beta)*(car.yawRate-car.lateral/max(8,v))
      const correction = max(0, abs(car.beta) - .035 + clamp(.055*growth,-.08,.055))
      car.steer = clamp(car.steer + counterGain * correction * car.lock * 1.8, -.44, .44)
    }
    if (car.eligible && throttle > .65 && brake < .02 && v >= 27 &&
        abs(car.steer) < .03 && abs(car.beta) < .08 && abs(k) < .002) {
      car.drs = true
      drag -= .00104 * v * v * .155
    }
    car.power = power
    transmission(car, dt, !bot && !!input.manual, input.shift)
    hybrid(car, this, input, dt)
    return drag
  }

  integrate(car, dt, drag, speedCeiling = 97) {
    const v = car.speed
    const reverse = car.gear < 0
    const edge = abs(car.x) - this.track.width * .5
    // The road suspension samples actual kerb contacts at the four hubs.
    if (!car.roadSpec) car.curb = clamp(1 - abs(edge) / 1.25) * clamp(v / 14)
    const runoff = clamp(edge + .4)
    this.slope(car)
    // Opening the flap temporarily reduces the effective rear wing angle.
    if (car.drs) car.rearWing -= 4
    const force = tyreForces(car, car.id ? this.tyres : this.playerTyres, this.wet, dt, this.surface)
    if (car.drs) car.rearWing += 4
    const grade = reverse ? car.grade*cos(car.heading) + car.bank*sin(car.heading) : car.grade
    const wall = car.wall ?? this.wall
    const braced = v<4 && abs(car.x)>=wall-wallClearance(car)-.001
    // A loaded wheel continues to scrub between contact corrections.
    // Where a tight bend would need more than .022 rad of steering,
    // riding the outside rail also braces the front wheel. Ramp in
    // that cornering load (v² / radius) with lock, leaving gentle arcs
    // alone. Runoff drag already covers shoulder scrub.
    let scrub = 0
    if (car.wallLoad) {
      const outside = max(0,-car.wallSide*this.track.curvature(car.s))
      const brace = clamp((wheelbase*outside-.022)/.025)
      scrub = (min(35,.8*v)+brace*min(26,outside*v*v))*car.wallLoad*(1-runoff)
    }
    const accel = force - drag - scrub - runoff * v * .36 + grade * clamp(v) - (braced ? barrierDrag(car) : 0)
    if (!reverse) car.lateral += car.bank * clamp(v / 6)
    car.speed = clamp(v + dt * accel, 0, reverse ? reverseLimit : speedCeiling)
    // Judge reverse before collisions. A short pulse can move the car
    // from rest just after the clutch engages. Once rolling, distinguish
    // a new command or coasting from a shove with residual throttle.
    if (!car.id) {
      const driven = !car.cut && (car.reverseDrive || v === 0 && car.throttle > 0)
      car.reversing = reverse && car.speed > 0 && (driven || v > 0 && !!car.reversing)
    }
    const direction = reverse ? -1 : 1
    car.latG = direction * car.lateral / 9.81
    car.longG = direction * (car.speed - v) / (9.81 * dt)
    car.spin = (car.spin + direction * car.speed * dt / .36) % (Math.PI * 2)
    car.impact *= exp(-dt * 9)
    if (car.scrape) car.scrape = car.scrape < .001 ? 0 : car.scrape * exp(-dt*22)
    if (car.wallLoad) car.wallLoad = car.wallLoad < .001 ? 0 : car.wallLoad * exp(-dt*8)
    car.contactRecovery = max(0, car.contactRecovery - dt)
    car.wallTimer = max(0, car.wallTimer - dt)

    // Integrate road-relative heading. Positive lateral offsets shorten right
    // bends, hence the radius correction to forward distance.
    const k = this.track.curvature(car.s + .5 * dt * v)
    const ds = dt * car.speed * cos(car.heading) / (1 - k * car.x)
    const rotation = dt * car.lateral / max(1, v) - k * ds
    car.s += ds
    car.x += dt * car.speed * sin(car.heading + rotation * .5)
    // Once momentum is zero the next launch starts in the chosen gear.
    // Keep the chassis orientation continuous for the cockpit and replays.
    car.yaw += car.turn - k * ds
    if (!car.speed && !reverse) car.beta = 0
    car.heading = wrap(car.yaw - car.beta)
    const side = sign(car.x)
    const edgeLimit = wall - wallClearance(car)
    // Keep the latch engaged over millimetre bounces, even if the tyres
    // briefly unload. Another hit needs actual daylight between the two.
    if (edgeLimit - abs(car.x) > .16) car.wallSide = car.wallLoad = 0
    if (abs(car.x) > edgeLimit) {
      car.x = edgeLimit * side
      strikeBarrier(this,car,side,dt)
    }
  }

  contact(a, b) {
    const d = this.gap(a, b)
    const dx = b.x - a.x
    const pair = contactPair(a,b)
    if (a.pitting || b.pitting || abs(d) > 7.5 || abs(dx) > 6) {
      if (this.touches?.[pair]) this.touches[pair] = 0
      return
    }
    // Resolve the two oriented footprints in a common road frame, with
    // curvature between the centres split equally between their headings.
    // A sideways car now blocks the correct lane after a spin.
    const k = this.track.curvature(a.s + d*.5)
    const arc = 1 - k*(a.x + b.x)*.5
    const ds = d * arc
    const bend = k*d*.5
    const yawA = a.yaw-bend, yawB = b.yaw+bend
    const cosine = abs(cos(yawA-yawB)), sine = abs(sin(yawA-yawB))
    const span = halfLength*(1+cosine) + halfWidth*sine
    const width = halfWidth*(1+cosine) + halfLength*sine
    let depth = Infinity, nx = 0, ns = 0
    for (let i=0; i<2; i++) {
      const yaw = i ? yawB : yawA
      const sn = sin(yaw), cs = cos(yaw)
      const lateral = dx*cs - ds*sn, longitudinal = ds*cs + dx*sn
      const xDepth = width-abs(lateral), sDepth = span-abs(longitudinal)
      // Leave a hand's breadth of daylight before the pair can register
      // another hit. Sub-centimetre corrections should never rearm it.
      if (xDepth < -.16 || sDepth < -.16) {
        if (this.touches?.[pair]) this.touches[pair] = 0
        return
      }
      if (xDepth < depth) {
        depth = xDepth
        nx = cs * (sign(lateral)||1)
        ns = -sn * (sign(lateral)||1)
      }
      if (sDepth < depth) {
        depth = sDepth
        nx = sn * (sign(longitudinal)||1)
        ns = cs * (sign(longitudinal)||1)
      }
    }
    // A discontinuity (for example after recovery) also ends the old
    // contact. Keep observing a close pair even while it is separating.
    const last = this.touches?.[pair]
    if (last) {
      if (this.time-last.seen>.25) last.peak = 0
      last.seen = this.time
    }
    if (depth <= 0) return
    // Share displacement unless a wall blocks one of the cars.
    const limitA = (a.wall ?? this.wall) - wallClearance(a)
    const limitB = (b.wall ?? this.wall) - wallClearance(b)
    const separation = dx + (depth+.012)*nx
    b.x = clamp(b.x+(depth+.012)*nx*.5, -limitB, limitB)
    a.x = clamp(b.x-separation, -limitA, limitA)
    b.x = clamp(a.x+separation, -limitB, limitB)
    const push = (depth+.012)*ns*.5/arc
    a.s -= push
    b.s += push
    // Rotate the shared contact basis back into each car's road frame.
    const aS = ns*cos(bend)-nx*sin(bend), aX = nx*cos(bend)+ns*sin(bend)
    const bS = ns*cos(bend)+nx*sin(bend), bX = nx*cos(bend)-ns*sin(bend)
    let closing = a.speed*(aS*cos(a.heading)+aX*sin(a.heading))
                - b.speed*(bS*cos(b.heading)+bX*sin(b.heading))
    // Resolve contact-point velocity, including rotation. A nose caught
    // on a rear quarter has a different lever arm on each chassis.
    const offset = dx*ns-ds*nx
    const extentA = extent(yawA,-nx,ns), extentB = extent(yawB,-nx,ns)
    const tA = .5*(max(-extentA,offset-extentB)+min(extentA,offset+extentB))
    const tB = tA-offset
    const nA = extent(yawA,ns,nx)-.5*depth, nB = nA-ds*ns-dx*nx
    closing += b.yawRate*tB-a.yawRate*tA
    if (closing <= 0) return true
    const slide = a.speed*(aS*sin(a.heading)-aX*cos(a.heading)) + a.yawRate*nA
                - b.speed*(bS*sin(b.heading)-bX*cos(b.heading)) - b.yawRate*nB
    // A sustained squeeze can require many small impulses. Trigger
    // rebound, sound and vibration just once per pair. Keep the road
    // damage threshold separate: a light touch can still become a crash.
    this.touches ??= []
    const touch = this.touches[pair] ||= {seen:this.time, peak:0}
    const fresh = !touch.peak
    const checkDamage = fresh || (touch.peak < 2.5 && closing > 4)
    touch.peak = max(touch.peak,closing)
    // Inverse mass at the contact, in units of one car. Use the same
    // radius of gyration as the yaw integrator. Friction opposes sliding
    // but cannot exceed a fraction of the normal impulse.
    const nn = 2+(tA*tA+tB*tB)/inertia
    const tt = 2+(nA*nA+nB*nB)/inertia
    const nt = -(nA*tA+nB*tB)/inertia
    const target = closing + (fresh ? min(.16*closing,2.1) : 0)
    const friction = .16
    const stick = (slide*nn-nt*target)/(nn*tt-nt*nt)
    const rub = clamp(stick, -friction*target/(nn-friction*nt), friction*target/(nn+friction*nt))
    const impulse = (target-nt*rub)/nn
    const turnA = (tA*impulse-nA*rub)/inertia
    const turnB = (nB*rub-tB*impulse)/inertia
    if (impulse <= 0) return true
    collisionImpulse(a, -aS*impulse+aX*rub, -aX*impulse-aS*rub, turnA)
    collisionImpulse(b, bS*impulse-bX*rub, bX*impulse+bS*rub, turnB)
    a.contactRecovery = b.contactRecovery = 1
    if (this.damageEnabled && checkDamage) {
      strikeWheel(a,closing,nx*cos(yawA)-ns*sin(yawA),ds*cos(yawA)+dx*sin(yawA))
      strikeWheel(b,closing,-nx*cos(yawB)+ns*sin(yawB),-ds*cos(yawB)-dx*sin(yawB))
      noseContact(a,closing,ds,dx,yawA,ns,nx,this.time)
      noseContact(b,closing,-ds,-dx,yawB,-ns,-nx,this.time)
    }
    if (!fresh) return true
    const shock = clamp(closing / (7+7*abs(ns)))
    recordImpact(a, shock, nx*cos(yawA)-ns*sin(yawA))
    recordImpact(b, shock, -nx*cos(yawB)+ns*sin(yawB))
    return true
  }

  step(dt, input) {
    this.time += dt
    for (const car of this.cars) {
      if (car.pitting) {
        car.drs = car.eligible = car.deploying = false
        car.draft = car.dirtyAir = 0
        car.passing = null
        if (car.brakeTemp) for (let i=0;i<4;i++) heatDisc(car,i,dt,0,0)
      } else car.drag = this.controls(car, dt, input)
    }
    for (const car of this.cars) if (!car.pitting) this.integrate(car, dt, car.drag)
    this.resolveContacts()
    for (const car of this.cars) suspension(car, this.track, dt)
  }

  resolveContacts(field = this.cars) {
    // Revisit an earlier pair if the next car pushed it back into contact.
    // The usual clear lap only scans the field once.
    const event = field !== this.cars
    for (let pass=0; pass<8; pass++) {
      let count = 0
      for (const car of field) {
        if (event && (car.air || car.ghost || car.finishTime != null)) continue
        for (let j=car.id+1; j<field.length; j++) {
          const other = field[j]
          if (event && (other.air || other.ghost || other.finishTime != null)) continue
          if (this.contact(this.cars[car.id],this.cars[j])) count++
        }
      }
      if (!count || this.cars.length<=2) break
    }
  }
}

import {getChassis} from './constructor.js'
import {prepareRacecraft,zonesFor,detect,hybrid,planOpponent,pitTraffic} from './racecraft.js'
import {wheelbase,resetTyres,tyreForces,wrap} from './tyres.js'
import {prepareCompound} from './compound.js'
import {resetTransmission,transmission} from './transmission.js'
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
function tyreModel(wet) {
  const friction = wet ? .74 : 1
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
    slip: 0, curb: 0, impact: 0, draft: 0, targetSpeed: 0,
    lock: 0, lateral: 0, wallTimer: 0,
  }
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

function collisionImpulse(c, dv) {
  const along = c.speed*cos(c.heading)+dv
  const across = c.speed*sin(c.heading)
  c.speed = min(97, Math.hypot(along, across))
  c.heading = Math.atan2(across, along)
  c.beta = wrap(c.yaw-c.heading)
}

export class Race {
  constructor(track, n = 6, wet = false) {
    this.track = track
    this.surface = null
    this.cars = Array.from({ length: n + 1 }, (_, i) => gridCar(i, wet))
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

  // Compare even lapped cars using the shorter path around the circuit.
  gap(car, other) {
    const d = other.s - car.s
    return d - Math.round(d / this.track.length) * this.track.length
  }

  recover() {
    const p = this.cars[0]
    if (p.pitting) return
    p.eligible = p.drs = p.deploying = false
    for (const x of [0, -3, 3, -5.5, 5.5]) {
      if (!this.cars.some(q => p !== q && !q.pitting && abs(this.gap(p, q)) < 6 && abs(x - q.x) < 2.2)) {
        p.x = x
        break
      }
    }
    p.speed = min(18, p.speed)
    p.steer = p.lock = p.heading = p.yaw = p.lateral = p.impact = p.wallTimer = 0
    resetTyres(p)
    resetTransmission(p)
    prepareRide(p)
  }

  controls(car, dt, input) {
    const v = car.speed
    const { peakBraking, steeringLock } = this.tyres
    const bot = car.id !== 0
    const setup = bot ? null : input.setup
    const chassis = getChassis(setup?.chassis)
    if (!bot) this.playerTyres.aeroGrip = this.tyres.aeroGrip * chassis.downforce
    detect(this, car, dt)
    car.frontWing = clamp(setup?.frontWing ?? 5, 1, 9)
    car.rearWing = clamp(setup?.rearWing ?? 5, 1, 9)
    car.bias = clamp(setup?.bias ?? 61, 54, 66) / 100
    car.springs = clamp(setup?.springs ?? 5, 1, 9)
    car.pressure = clamp(setup?.pressure ?? 23, 20, 26)
    car.stability = bot || input.assist
    car.absEnabled = bot || (input.abs ?? input.assist)
    car.tcEnabled = bot || (input.tc ?? input.assist)
    let throttle = bot ? 1 : clamp(input.throttle)
    let brake = bot ? 0 : clamp(input.brake)
    let steer = bot ? planOpponent(this, car, dt) : clamp(input.steer, -1, 1)
    const k = this.track.curvature(car.s + v * .12)
    let draft = 0, wash = 0
    let trafficSpeed = Infinity
    for (const q of this.cars) {
      if (car === q || (q.pitting && !pitTraffic(q))) continue
      const d = this.gap(car, q)
      if (d < .1 || d > 90) continue
      const dx = abs(car.x - q.x)
      const flow = q.pitting ? 0 : clamp(q.speed / 36) * clamp(v / 36)
      const wake = flow * clamp(1 - dx / (2.8 + d * .014))
      draft = max(draft, wake * (1 - d / 90))
      wash = max(wash, wake * exp(-max(0, d - 5.4) / 32))
      if ((bot || input.assist) && dx < (bot ? 2.4 : 1.92) && d < 8 + v * 1.2) {
        const clearance = d - 7.3
        trafficSpeed = min(trafficSpeed, max(5, q.speed + (clearance > 0 ? 3 + clearance * .85 : clearance * 3)))
      }
    }
    car.draft = ease(car.draft, draft, dt, 5)
    car.dirtyAir = ease(car.dirtyAir, wash, dt, 6)
    // Back off progressively on worn or overheated rubber. This changes
    // the driver's target speed only. The available grip comes from tyres.
    const grip = min(...car.grip)
    const pace = car.pace * sqrt(clamp(grip + .042, .46, 1))
    const target = this.speedLimit(car.s) * pace
    car.targetSpeed = target
    const waterDrag = this.wet ? (.00013 * v * v + .08) * .5 * (car.water[0]+car.water[1]) : 0
    const wingDrag = 1 + .013 * (car.frontWing - 5) + .027 * (car.rearWing - 5)
    let drag = .00104 * v * v * (wingDrag * chassis.drag - .115 * car.draft) + .32 * (23 / car.pressure) + waterDrag
    const power = min(12.2 + .0032 * v * v, 900 / max(v, 1))
    if (bot || input.assist) {
      const preview = this.speedLimit(car.s + 3) * pace
      const slope = (preview * preview - target * target) / 6
      const accel = min((target - v) * 6 + slope, (trafficSpeed - v) * 4)
      throttle = min(throttle, clamp((accel + drag) / power))
      brake = max(brake, clamp((-accel - drag) / peakBraking(v)))
    }
    if (bot && this.time < car.reaction) throttle = 0
    if (!bot) {
      // A calibrated wheel already has long physical travel. Preserve its linear response.
      if (!input.digital && !input.wheel) steer = steer * (.6 + .4 * abs(steer))
      if (input.assist) {
        const limit = steeringLock(v)
        const damping = -car.heading / max(7, v * .31)
        const aid = clamp((k * .37 + damping) / limit, -.48, .48)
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
      }
    }
    car.brake = ease(car.brake, brake, dt, 29)
    car.throttle = ease(car.throttle, throttle * (1 - brake), dt, 18)
    if (!bot && input.digital) {
      const returning = abs(steer) < abs(car.lock) || steer * car.lock < 0
      const rate = dt * (returning ? 7.2 : 3.2)
      car.lock += clamp(steer - car.lock, -rate, rate)
    } else {
      car.lock = ease(car.lock, steer, dt, bot ? 22 : input.wheel ? 54 : 13)
    }
    car.steer = atan(wheelbase * steeringLock(v) * car.lock)
    // Allow extra opposite lock to catch a slide even when the ordinary
    // speed-sensitive steering range is narrow.
    if (car.beta * car.lock < 0 && !car.stability) {
      const correction = max(0, abs(car.beta) - .035)
      car.steer = clamp(car.steer + correction * car.lock * 1.8, -.44, .44)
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

  integrate(car, dt, drag) {
    const v = car.speed
    const edge = abs(car.x) - this.track.width * .5
    car.curb = clamp(1 - abs(edge) / 1.25) * clamp(v / 14)
    const runoff = clamp(edge + .4)
    this.slope(car)
    // Opening the flap temporarily reduces the effective rear wing angle.
    if (car.drs) car.rearWing -= 4
    const force = tyreForces(car, car.id ? this.tyres : this.playerTyres, this.wet, dt, this.surface)
    if (car.drs) car.rearWing += 4
    const accel = force - drag - runoff * v * .36 + car.grade * clamp(v)
    car.lateral += car.bank * clamp(v / 6)
    car.speed = clamp(v + dt * accel, 0, 97)
    car.latG = car.lateral / 9.81
    car.longG = (car.speed - v) / (9.81 * dt)
    car.spin = (car.spin + car.speed * dt / .36) % (Math.PI * 2)
    car.impact *= exp(-dt * 9)
    car.wallTimer = max(0, car.wallTimer - dt)

    // Integrate road-relative heading. Positive lateral offsets shorten right
    // bends, hence the radius correction to forward distance.
    const k = this.track.curvature(car.s + .5 * dt * v)
    const ds = dt * car.speed * cos(car.heading) / (1 - k * car.x)
    const rotation = dt * car.lateral / max(1, v) - k * ds
    car.s += ds
    car.x += dt * car.speed * sin(car.heading + rotation * .5)
    // Preserve a continuous body orientation for the cockpit and replays.
    // Travel can point up-track after a spin. At low speed it settles
    // onto the wheel direction without visually snapping the chassis.
    car.yaw += car.turn - k * ds
    car.heading = wrap(car.yaw - car.beta)
    const side = sign(car.x)
    const edgeLimit = this.wall - 1.8 * abs(sin(car.yaw))
    if (abs(car.x) > edgeLimit) {
      car.x = edgeLimit * side
      if (side * car.heading > 0) {
        const normalSpeed = car.speed * abs(sin(car.heading))
        car.impact = max(car.impact, clamp(normalSpeed / 14))
        const tangent = cos(car.heading)
        car.speed *= abs(tangent) * (car.wallTimer ? 1 - 6 * dt : .77)
        const bounce = min(.14, .025 + .18 * abs(car.heading))
        car.heading = -side * (tangent < 0 ? Math.PI - bounce : bounce)
        car.lateral *= .25
        if (car.stability || abs(car.beta) < .15) {
          car.beta *= .25
          car.yaw += wrap(car.heading + car.beta - car.yaw)
          car.yawRate *= .25
        } else {
          car.beta = wrap(car.yaw - car.heading)
          car.yawRate *= .78
        }
        car.wallTimer = .24
      }
    }
  }

  contact(a, b) {
    if (a.pitting || b.pitting) return
    const d = this.gap(a, b)
    const dx = b.x - a.x
    const overlap = 5.42 - abs(d) * (1 - this.track.curvature(a.s) * (a.x + b.x) * .5)
    const sideOverlap = 2.03 - abs(dx)
    if (overlap <= 0 || sideOverlap <= 0) return
    let shock
    if (sideOverlap < overlap) {
      const side = sign(dx) || 1
      const correction = (sideOverlap + .015) * .5 * side
      a.x = clamp(a.x - correction, -this.wall, this.wall)
      b.x = clamp(b.x + correction, -this.wall, this.wall)
      const closing = max(0, side * (sin(a.heading) * a.speed - sin(b.heading) * b.speed))
      a.heading = wrap(a.heading - side * closing * .55 / max(a.speed, 10))
      b.heading = wrap(b.heading + side * closing * .55 / max(b.speed, 10))
      a.beta = wrap(a.yaw - a.heading)
      b.beta = wrap(b.yaw - b.heading)
      shock = closing / 7
    } else {
      const front = d > 0 ? b : a
      const rear = d > 0 ? a : b
      const closing = max(0, rear.speed*cos(rear.heading) - front.speed*cos(front.heading))
      front.s += overlap * .5
      rear.s -= overlap * .5
      // Resolve head-on contact along the track tangent, including when
      // either car has spun and is travelling against the field.
      if (cos(front.heading)<0 || cos(rear.heading)<0) {
        collisionImpulse(front, closing*.53)
        collisionImpulse(rear, -closing*.53)
      } else {
        front.speed = min(97, front.speed + closing * .38)
        rear.speed = max(0, rear.speed - closing * .65)
      }
      shock = closing / 14
    }
    a.impact = max(a.impact, clamp(shock))
    b.impact = max(b.impact, clamp(shock))
  }

  step(dt, input) {
    this.time += dt
    for (const car of this.cars) {
      if (car.pitting) {
        car.drs = car.eligible = car.deploying = false
        car.draft = car.dirtyAir = 0
        car.passing = null
      } else car.drag = this.controls(car, dt, input)
    }
    for (const car of this.cars) if (!car.pitting) this.integrate(car, dt, car.drag)
    for (const car of this.cars) {
      for (let j = car.id + 1; j < this.cars.length; j++) this.contact(car, this.cars[j])
      suspension(car, this.track, dt)
    }
  }
}

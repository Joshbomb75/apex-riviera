// Distances are metres, velocities m/s, angles radians, +x to the driver's right.
// The centreline is a coordinate system only. The car's velocity is free to
// cross it, including while braking or sliding into the edge of the circuit.
const { abs, atan, cos, exp, max, min, sign, sin, sqrt, tan, tanh } = Math
const clamp = (x, lo = 0, hi = 1) => max(lo, min(hi, x))
const ease = (from, to, dt, rate) => from + (to - from) * (1 - exp(-dt * rate))
const gearSpeeds = [0, 31, 44, 55, 65, 74, 82, 89, 97]
const wheelbase = 3.56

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
  const reserve = .88
  for (let i = 0; i < count; i++) {
    const k = abs(track.curvature(ds * i))
    speeds[i] = min(106, sqrt(staticGrip * reserve / max(.001, k - aeroGrip * reserve)))
  }
  for (let i = count * 2 - 1; i >= 0; i--) {
    const next = speeds[(i + 1) % count]
    const fraction = next * next * abs(track.curvature(i % count * ds)) / lateralGrip(next)
    const braking = peakBraking(next) * .76 * sqrt(1 - min(.94, fraction * fraction))
    speeds[i % count] = min(speeds[i % count], sqrt(next * next + 2 * ds * braking))
  }
  return s => {
    const u = (s + track.length) / ds
    const i = Math.floor(u)
    return speeds[i % count] + (u - i) * (speeds[(i + 1) % count] - speeds[i % count])
  }
}

function gridCar(id) {
  const x = id % 2 ? -2.5 : 2.5
  return {
    id, x, s: id * 8, speed: 0, spin: 0, steer: 0, yaw: 0, heading: 0,
    rpm: .26, gear: 1, cut: 0, throttle: 0, brake: 0, latG: 0, longG: 0,
    slip: 0, curb: 0, impact: 0, draft: 0, targetSpeed: 0,
    lock: 0, lateral: 0, wallTimer: 0,
    pace: [1, .976, .95, .982, .965, .928, .957][id % 7],
    reaction: [0, .12, .12, .18, .14, .19, .15][id % 7],
    lane: x, passing: null, passSide: 0
  }
}

export class Race {
  constructor(track, n = 6, wet = false) {
    this.track = track
    this.cars = Array.from({ length: n + 1 }, (_, i) => gridCar(i))
    this.wet = wet
    this.tyres = tyreModel(wet)
    this.speedLimit = brakingProfile(track, this.tyres)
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
    for (const x of [0, -3, 3, -5.5, 5.5]) {
      if (!this.cars.some(q => p !== q && abs(this.gap(p, q)) < 6 && abs(x - q.x) < 2.2)) {
        p.x = x
        break
      }
    }
    p.speed = min(18, p.speed)
    p.steer = p.lock = p.heading = p.yaw = p.lateral = p.impact = p.wallTimer = 0
    p.gear = 1
  }

  // Predict a smooth racing line that starts outside and cuts towards the apex.
  // Commit to a passing side until clear; avoid squeezing cars already alongside.
  planOpponent(car, dt) {
    const { s, speed: v, x } = car
    const k = this.track.curvature
    const side = car.id % 2 ? -1 : 1
    const line = 2.7 * tanh(110 * k(s + 9)) - 1.9 * tanh(110 * k(s + 49))
    // Leave a wider margin to the slippery kerbs and make lane changes
    // more progressive when there is less grip available for passing.
    const edge = this.track.width * .5 - (this.wet ? 1.8 : 1.3)
    let lane = s < 100 ? 2.5 * side : line + .32 * side
    let lo = -edge, hi = edge, stopped = null
    let ahead = null, dist = 22 + 1.2 * v
    for (const q of this.cars) {
      if (car === q) continue
      const d = this.gap(car, q)
      if (d > 0 && d < dist && abs(x - q.x) < 2.7 && v + 3 > q.speed) {
        dist = d
        ahead = q
      }
      if (q.speed < 10 && d > -6 && d < 90 && this.time > 3) stopped = q
      if (d > -6 && d < 8 && abs(x - q.x) > .75) {
        const projected = q.x + clamp(q.speed * sin(q.heading) * .22, -1, 1)
        if (x < q.x) hi = min(hi, projected - 3.1)
        else lo = max(lo, projected + 3.1)
      }
    }
    if (car.passing) {
      const gap = this.gap(car, car.passing)
      if (gap < -8 || gap > 22 + v) car.passing = null
    }
    const blocked = ahead && car.passing && dist < this.gap(car, car.passing) && v > ahead.speed + 7
    if (ahead && (!car.passing || blocked) && (s > 90 || ahead.speed + 6 < v)) {
      car.passing = ahead
      car.passSide = abs(ahead.x) > edge - 3.5 ? -sign(ahead.x) : sign(x - ahead.x) || side
    }
    if (car.passing) lane = car.passing.x + car.passSide * 4.2
    if (stopped) {
      if ((x > stopped.x && stopped.x < edge - 2.8) || stopped.x < 2.8 - edge) lo = max(lo, stopped.x + 3.5)
      else hi = min(hi, stopped.x - 3.5)
    }
    lane = lo > hi ? clamp((lo + hi) * .5, -edge, edge) : clamp(lane, lo, hi)
    const shift = (this.wet ? 4 : 6) * dt
    car.lane += clamp(lane - car.lane, -shift, shift)

    // Feed forward the road curvature, with damping based on the angle of
    // travel, so that changing lane doesn't require moving the car sideways.
    const look = max(10, (this.wet ? .42 : .33) * v)
    const turn = k(s + v * .105)
    const correction = 2 * (car.lane - x) / (look * look) - 2.2 * car.heading / look
    const command = turn / (1 - x * turn) + correction
    return clamp(command / this.tyres.steeringLock(v), -1, 1)
  }

  controls(car, dt, input) {
    const v = car.speed
    const { peakBraking, steeringLock } = this.tyres
    const bot = car.id !== 0
    let throttle = bot ? 1 : clamp(input.throttle)
    let brake = bot ? 0 : clamp(input.brake)
    let steer = bot ? this.planOpponent(car, dt) : clamp(input.steer, -1, 1)
    const k = this.track.curvature(car.s + v * .12)
    let draft = 0
    let trafficSpeed = Infinity
    for (const q of this.cars) {
      if (car === q) continue
      const d = this.gap(car, q)
      if (d < .1 || d > 90) continue
      const dx = abs(car.x - q.x)
      draft = max(draft, (1 - d / 90) * clamp(1 - dx / 3.8))
      if (bot && dx < 2.4 && d < 8 + v * 1.2) {
        const clearance = d - 7.3
        trafficSpeed = min(trafficSpeed, max(5, q.speed + (clearance > 0 ? 3 + clearance * .85 : clearance * 3)))
      }
    }
    car.draft = ease(car.draft, draft, dt, 5)
    const target = this.speedLimit(car.s) * car.pace
    car.targetSpeed = target
    const waterDrag = this.wet ? .00013 * v * v + .08 : 0
    const drag = .00104 * v * v * (1 - .115 * car.draft) + .32 + waterDrag
    const power = min(12.2 + .0032 * v * v, 900 / max(v, 1))
    if (bot || input.assist) {
      const preview = this.speedLimit(car.s + 3) * car.pace
      const slope = (preview * preview - target * target) / 6
      const accel = min((target - v) * 6 + slope, (trafficSpeed - v) * 4)
      throttle = min(throttle, clamp((accel + drag) / power))
      brake = max(brake, clamp((-accel - drag) / peakBraking(v)))
    }
    if (bot && this.time < car.reaction) throttle = 0
    if (!bot) {
      if (!input.digital) steer = steer * (.6 + .4 * abs(steer))
      if (input.assist) {
        const limit = steeringLock(v)
        const damping = -car.heading / max(7, v * .31)
        const aid = clamp((k * .37 + damping) / limit, -.48, .48)
        // A held key through a loaded bend should feel like holding a
        // steering angle. With no input this damps yaw, but won't make the turn.
        if (input.digital) {
          const load = clamp(abs(k / limit) / .69)
          const requested = steer * (.66 - .2 * load) + aid
          steer = clamp(steer + (requested - steer) * clamp(v / 28), -1, 1)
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
      car.lock = ease(car.lock, steer, dt, bot ? 22 : 13)
    }
    car.steer = atan(wheelbase * steeringLock(v) * car.lock)
    return (car.cut > 0 ? 0 : car.throttle * power) - car.brake * peakBraking(v) - drag
  }

  integrate(car, dt, demand) {
    const v = car.speed
    const { lateralGrip, peakBraking } = this.tyres
    const edge = abs(car.x) - this.track.width * .5
    car.curb = clamp(1 - abs(edge) / 1.25) * clamp(v / 14)
    const runoff = clamp(edge + .4)
    const surface = 1 - .32 * runoff - (this.wet ? .16 : .04) * car.curb
    // Friction ellipse. Under load the tyres need time to build lateral
    // force. Braking deep into a corner leaves less grip for steering.
    const maxLat = lateralGrip(v) * surface
    const wantLat = v * v * tan(car.steer) / wheelbase
    const braking = clamp(-demand / (peakBraking(v) * surface))
    const capacity = maxLat * sqrt(1 - .82 * braking * braking)
    car.lateral = ease(car.lateral, clamp(wantLat, -capacity, capacity), dt, this.wet ? 16 : 19)
    const saturation = clamp(abs(car.lateral) / maxLat)
    const traction = sqrt(1 - .86 * saturation * saturation) * surface
    // Only the rear tyres can deliver power. On a wet launch the available
    // drive force grows as the rear wing loads up, then falls off at turn-in.
    const rearGrip = this.wet ? .72 * this.tyres.staticGrip + .56 * this.tyres.aeroGrip * v * v : 20
    const accel = clamp(demand, -peakBraking(v) * traction, rearGrip * traction) - runoff * v * .36
    const scrub = clamp((abs(wantLat) / max(.1, capacity) - .78) * 2.25)
    car.slip = ease(car.slip, scrub * clamp(v / 16), dt, 9)
    car.speed = clamp(v + dt * (accel - .035 * abs(car.lateral) - scrub * 1.3), 0, 97)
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
    car.heading = clamp(car.heading + rotation, -1.25, 1.25)
    const side = sign(car.x)
    const edgeLimit = this.wall - 1.8 * abs(sin(car.heading))
    if (abs(car.x) > edgeLimit) {
      car.x = edgeLimit * side
      if (side * car.heading > 0) {
        const normalSpeed = car.speed * abs(sin(car.heading))
        car.impact = max(car.impact, clamp(normalSpeed / 14))
        car.speed *= cos(car.heading) * (car.wallTimer ? 1 - 6 * dt : .77)
        car.heading = -side * min(.14, .025 + .18 * abs(car.heading))
        car.lateral *= .25
        car.wallTimer = .24
      }
    }
    car.yaw = car.heading + clamp(.001 * car.lateral - car.steer * .28, -.04, .04) * clamp(v / 12)
    car.cut -= dt
    if (car.speed > gearSpeeds[car.gear] && car.gear < 8) {
      car.gear++
      car.cut = .04
    } else if (car.gear > 1 && car.speed < gearSpeeds[car.gear - 1] - 3.6) {
      car.gear--
    }
    const revs = max(.26 + .38 * car.throttle, car.speed / gearSpeeds[car.gear])
    car.rpm = ease(car.rpm, clamp(revs), dt, 32)
  }

  contact(a, b) {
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
      a.heading = clamp(a.heading - side * closing * .55 / max(a.speed, 10), -1.25, 1.25)
      b.heading = clamp(b.heading + side * closing * .55 / max(b.speed, 10), -1.25, 1.25)
      shock = closing / 7
    } else {
      const front = d > 0 ? b : a
      const rear = d > 0 ? a : b
      const closing = max(0, rear.speed - front.speed)
      front.s += overlap * .5
      rear.s -= overlap * .5
      front.speed = min(97, front.speed + closing * .38)
      rear.speed -= closing * .65
      shock = closing / 14
    }
    a.impact = max(a.impact, clamp(shock))
    b.impact = max(b.impact, clamp(shock))
  }

  step(dt, input) {
    this.time += dt
    for (const car of this.cars) car.demand = this.controls(car, dt, input)
    for (const car of this.cars) this.integrate(car, dt, car.demand)
    for (const car of this.cars) {
      for (let j = car.id + 1; j < this.cars.length; j++) this.contact(car, this.cars[j])
    }
  }
}

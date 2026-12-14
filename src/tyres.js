// Plane dynamics. +x is right, yaw is positive clockwise, and heading follows
// the velocity vector. Forces below are divided by mass (m/s²) until the
// contact loads and downforce reported to the suspension, which are in N.
const { abs, atan, cos, exp, min, max, sin, sqrt, tan } = Math
const clamp = (x, lo = 0, hi = 1) => min(hi, max(lo, x))
const ease = (from, to, dt, rate) => from + (to-from)*(1-exp(-dt*rate))
const mass = 800, g = 9.81, front = .45, cg = .29, width = 1.66, radius = .36
export const wheelbase = 3.56
const a = (1-front)*wheelbase, b = front*wheelbase, inertia = 1.57**2
const revolution = 2*Math.PI
const spin = ['spinFL', 'spinFR', 'spinRL', 'spinRR']
const omega = ['omegaFL', 'omegaFR', 'omegaRL', 'omegaRR']

export function resetTyres(c) {
  c.beta = c.yawRate = c.understeer = c.oversteer = c.lockup = c.wheelspin = 0
  c.downforce = c.rollLoad = c.pitchLoad = c.lateral = c.longG = c.latG = 0
  c.slip = c.slipFront = c.slipRear = c.grade = c.bank = 0
  c.absActive = c.tcActive = false
  c.loads = [front, front, 1-front, 1-front].map(f => f*g*mass*.5)
  c.skid = [0, 0, 0, 0]
  c.spinSlip = [0, 0, 0, 0]
  for (let j = 0; j < 4; j++) {
    c[spin[j]] = c.spin
    c[omega[j]] = c.speed/radius
  }
}

// Slip angle curve: linear at first, a rounded peak and progressive loss
// beyond the limit. Peak slip is slightly smaller on wet tyres.
function lateralFraction(angle, wet) {
  return sin(1.45*atan((wet ? 21 : 18)*angle))
}

export function tyreForces(c, model, wet, dt, road) {
  const v = c.speed, v2 = v*v
  const aero = g*model.aeroGrip/model.staticGrip*v2
  const total = g+aero
  c.downforce = mass*aero
  // Small pitch and roll lag prevents an instantaneous load jump on turn-in.
  // Both transfers are equal and opposite across the corresponding axle.
  c.pitchLoad = ease(c.pitchLoad, clamp(c.longG, -6, 3)*g*cg/wheelbase, dt, 23)
  c.rollLoad = ease(c.rollLoad, clamp(c.latG, -6, 6)*g*cg/width, dt, 19)
  const frontLoad = clamp(front*total-c.pitchLoad, total*.15, total*.85)
  const rearLoad = total-frontLoad
  const limitF = .495*frontLoad, limitR = .495*rearLoad
  const rollF = clamp(.46*c.rollLoad, -limitF, limitF)
  const rollR = clamp(.54*c.rollLoad, -limitR, limitR)
  c.loads[0] = mass*(.5*frontLoad+rollF)
  c.loads[1] = mass*(.5*frontLoad-rollF)
  c.loads[2] = mass*(.5*rearLoad+rollR)
  c.loads[3] = mass*(.5*rearLoad-rollR)

  // Per-wheel speed in the chassis frame. The rolling direction differs
  // from travel when the car has sideslip, or is rotating about the CG.
  const forward = v*cos(c.beta), sideways = -v*sin(c.beta)
  const kinematic = clamp((11-v)/6)
  const muY = model.staticGrip/g
  const muX = model.peakBraking(0)/g
  const pedal = c.brake*model.peakBraking(v)*1.16
  const drive = c.cut > 0 ? 0 : c.throttle*c.power
  const towards = sin(c.yaw)
  let longitudinal = 0, lateral = 0, torque = 0, frontSlip = 0, rearSlip = 0
  let spinMax = 0, lockMax = 0, scrub = 0
  c.tcActive = c.absActive = false
  for (let i = 0; i < 4; i++) {
    const steerAxle = i < 2
    const z = steerAxle ? a : -b
    const side = (i%2-.5)*width
    const patch = c.x+side+z*towards-.5*road*z*z
    const kerb = clamp(1-abs(abs(patch)-7.6)/.65)
    const rough = clamp(abs(patch)-7.9)
    const surface = 1-.31*rough-(wet ? .24 : .075)*kerb
    const normal = c.loads[i]/mass
    // A pair with unequal loads has slightly less combined grip than a
    // balanced pair. The axle reference includes the aero load.
    const reference = .5*total*(steerAxle ? front : 1-front)
    const grip = normal*surface*clamp(1-.10*(normal/reference-1), .78, 1.11)
    // Slightly wider rear tyres. The rain compound has a higher drive
    // coefficient along the tread than across it.
    const peakY = grip*muY*(steerAxle ? 1 : 1.045)
    const peakX = grip*muX*(wet && !steerAxle && drive > pedal ? 1.11 : 1)
    const steer = steerAxle ? c.steer : 0
    const u = forward-side*c.yawRate
    const w = sideways+z*c.yawRate
    const alpha = steer-atan(w/max(u, 6))
    if (steerAxle) frontSlip += .5*alpha
    else rearSlip += .5*alpha
    const fraction = lateralFraction(alpha, wet)
    // Limited-slip differential: transfer some torque towards the more
    // heavily loaded rear wheel. Brake bias is 61% front.
    let ask = (steerAxle ? 0 : drive*(.15+.70*normal/rearLoad))-pedal*(steerAxle ? .305 : .195)
    const braking = ask < 0
    const remaining = peakX*sqrt(max(0, 1-fraction*fraction))
    if (braking && c.absEnabled && -ask > .96*remaining) {
      c.absActive = v > 2
      ask = -.96*remaining
    }
    if (!braking && c.tcEnabled && ask > remaining) {
      c.tcActive = true
      ask = remaining
    }
    // Wheel slip rises when drive/brake demand outruns the grip available
    // at this contact patch. At full lock, lateral authority also vanishes.
    const overload = clamp((abs(ask)-remaining)/peakX*2.8)
    const lock = braking ? clamp((-ask/peakX-.96)*5)*clamp(v/3) : 0
    const wheelspin = !braking ? overload : 0
    c.skid[i] = ease(c.skid[i], lock, dt, lock > 0 ? 16 : 31)
    c.spinSlip[i] = ease(c.spinSlip[i], wheelspin, dt, wheelspin > 0 ? 15 : 24)
    lockMax = max(lockMax, c.skid[i])
    spinMax = max(spinMax, c.spinSlip[i])
    const use = clamp(ask/peakX, -1, 1)
    const fx = use*peakX*(1-.105*c.skid[i]-.045*c.spinSlip[i])
    const capacity = sqrt(1-use*use)
    const fy = clamp(fraction, -capacity, capacity)*peakY*(1-.89*c.skid[i])
    const cs = cos(steer), ss = sin(steer)
    const along = fx*cs-fy*ss
    const across = fy*cs+fx*ss
    longitudinal += along
    lateral += across
    torque += z*across-side*along
    const surfaceSpeed = max(0, u*cs+w*ss)
    c[omega[i]] = (surfaceSpeed*(1-c.skid[i])+c.spinSlip[i]*max(5, v*.36))/radius
    c[spin[i]] = (c[spin[i]]+dt*c[omega[i]])%revolution
    scrub = max(scrub, clamp((abs(alpha)-.059)*10))
  }
  c.lockup = lockMax
  c.wheelspin = spinMax
  c.slipFront = frontSlip
  c.slipRear = rearSlip
  // Integrate yaw independently of the path. At walking speeds use the
  // no-slip geometry to avoid a discontinuity in slip angle at standstill.
  const yawTarget = v*tan(c.steer)/wheelbase
  const geometric = -atan(b*tan(c.steer)/wheelbase)*clamp(v/4)
  const cb = cos(c.beta), sb = sin(c.beta)
  const bodyLat = cb*lateral+sb*longitudinal
  const bodyLong = cb*longitudinal-sb*lateral
  c.lateral = bodyLat+(v*yawTarget-bodyLat)*kinematic
  const oldYaw = c.yawRate
  let yawAccel = torque/inertia
  // Steering assist adds a bounded yaw moment to help recover from slides.
  // It never changes the tyre grip or forces the car onto a prescribed path.
  if (c.stability) {
    const rateLimit = model.lateralGrip(v)/max(5, v)
    const target = clamp(yawTarget, -rateLimit, rateLimit)
    yawAccel += clamp((target-c.yawRate)*17-30*(c.beta-clamp(c.beta, -.043, .043)), -6, 6)
  }
  c.yawRate += dt*yawAccel
  c.yawRate += (yawTarget-c.yawRate)*kinematic
  const beta = c.beta+dt*((oldYaw+c.yawRate)*.5-c.lateral/max(v, 4))
  // The circuit-relative model supports slides up to about 22 degrees.
  // Eliminate accumulated yaw velocity at the boundary so that easing
  // the throttle or countersteering can restore steering authority.
  c.beta = clamp(beta+(geometric-beta)*kinematic, -.38, .38)
  if (abs(c.beta) >= .38 && c.beta*c.yawRate > 0) c.yawRate = c.lateral/max(v, 4)
  c.yawRate = clamp(c.yawRate, -2.4, 2.4)
  const moving = clamp(v/12)
  // Distinguish pushing wide from rotating faster than the front wheels
  // ask for. A wheel lock signals lost steering authority too.
  const imbalance = abs(frontSlip)-abs(rearSlip)
  const push = clamp((abs(frontSlip)-.042)*15)*clamp(.5+imbalance*20)
  const slide = clamp((abs(rearSlip)-.042)*14)*clamp(.5-imbalance*20)
  c.understeer = ease(c.understeer, max(push, lockMax*.6)*moving, dt, 12)
  c.oversteer = ease(c.oversteer, slide*moving, dt, 12)
  c.slip = ease(c.slip, max(scrub*moving, lockMax, spinMax), dt, 12)
  return bodyLong
}

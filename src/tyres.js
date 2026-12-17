import {floorEfficiency,heatDisc,brakeLoss,contactAngle,updateTyre} from './mechanics.js'
import {lostAero} from './damage.js'
import {xs, zs} from './suspension.js'
import {compoundGrip, heat} from './compound.js'

// Plane dynamics. +x is right, yaw is positive clockwise, and heading follows
// the velocity vector. Forces below are divided by mass (m/s²) until the
// contact loads and downforce reported to the suspension, which are in N.
const { abs, atan, cos, exp, min, max, sin, sqrt, tan } = Math
const clamp = (x, lo = 0, hi = 1) => min(hi, max(lo, x))
const ease = (from, to, dt, rate) => from + (to-from)*(1-exp(-dt*rate))
const g = 9.81, front = .45, cg = .29, width = 1.66, radius = .36
export const mass = 800, wheelbase = 3.56
const frontArm = (1-front)*wheelbase
export const inertia = 1.57**2 // Yaw moment of inertia per unit mass, m².
export const rearArm = front*wheelbase
const revolution = 2*Math.PI
const slidingAngle = .35 // About 20 degrees off the wheel path.
export const wrap = x => x-revolution*Math.floor((x+Math.PI)/revolution)
const spin = ['spinFL', 'spinFR', 'spinRL', 'spinRR']
const omega = ['omegaFL', 'omegaFR', 'omegaRL', 'omegaRR']

export function resetTyres(c) {
  c.thump?.fill(0)
  c.relaxedSlip?.fill(0)
  c.utilisation?.fill(0)
  c.rack = c.tyreWarning = c.brakeFade = 0
  c.frontWarning = c.rearWarning = 0
  c.dirtyAir = c.turn = c.beta = c.yawRate = c.understeer = c.oversteer = c.lockup = c.wheelspin = 0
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

export function tyreForces(c, model, wet, dt, waterMap) {
  const v = c.speed, v2 = v*v
  const weather=waterMap?.weather
  if(weather)wet=c.compound==='Wet'
  // Aerodynamic forces act through separate centres of pressure. Following
  // a rival disturbs the front wing more than the floor and rear wing.
  const alignment = cos(c.beta)
  const pressure = g*model.aeroGrip/model.staticGrip*v2*(.08+.92*max(0,alignment)**2)
  const floor = c.roadSpec ? floorEfficiency(c) : 1-.13*c.bottoming
  const nose = front*pressure*floor*(1+.030*(c.frontWing-5))*(1-.24*c.dirtyAir)*(1-lostAero*(c.wingDamage||0))
  const tail = (1-front)*pressure*floor*(1+.034*(c.rearWing-5))*(1-.08*c.dirtyAir)
  const aero = nose+tail
  const total = g+aero
  c.downforce = mass*aero
  // Small pitch and roll lag prevents an instantaneous load jump on turn-in.
  // Both transfers are equal and opposite across the corresponding axle.
  c.pitchLoad = ease(c.pitchLoad, clamp(c.longG, -6, 3)*g*cg/wheelbase, dt, 23)
  c.rollLoad = ease(c.rollLoad, clamp(c.latG, -6, 6)*g*cg/width, dt, 19)
  const frontLoad = clamp(front*g+nose-c.pitchLoad, total*.15, total*.85)
  const rearLoad = total-frontLoad
  const limitF = .495*frontLoad, limitR = .495*rearLoad
  // A single compressed spring puts load onto that tyre, taking it
  // off its partner. Pairwise transfer conserves the net normal force.
  const r = c.roadReaction
  const rollF = clamp(.46*c.rollLoad+.5*(r[0]-r[1])/mass, -limitF, limitF)
  const rollR = clamp(.54*c.rollLoad+.5*(r[2]-r[3])/mass, -limitR, limitR)
  c.loads[0] = mass*(.5*frontLoad+rollF)
  c.loads[1] = mass*(.5*frontLoad-rollF)
  c.loads[2] = mass*(.5*rearLoad+rollR)
  c.loads[3] = mass*(.5*rearLoad-rollR)

  // Per-wheel speed in the chassis frame. The rolling direction differs
  // from travel when the car has sideslip, or is rotating about the CG.
  const forward = v*alignment, sideways = -v*sin(c.beta)
  // Reverse is governed at manoeuvring speed. Keep low-speed steering
  // geometry throughout its range, with signed drive and wheel rotation.
  const reverse = c.gear < 0
  const driveSign = reverse ? -1 : 1
  const kinematic = reverse ? 1 : clamp((11-v)/6)
  // In a broadside slide an axle's rolling speed may change sign while
  // the car is still moving quickly across the tread. Taper the opposing
  // force over one braking step instead of alternating full brake torque.
  const brakeStep = !reverse && kinematic && abs(c.beta)>slidingAngle ? dt*model.peakBraking(v) : 0
  const muY = model.staticGrip/g
  const muX = model.peakBraking(0)/g
  const pedal = c.brake*model.peakBraking(v)*1.16
  const drive = c.cut > 0 ? 0 : c.throttle*c.power
  const towards = sin(c.yaw), line = cos(c.yaw)
  let longitudinal = 0, lateral = 0, torque = 0, frontSlip = 0, rearSlip = 0
  let spinMax = 0, lockMax = 0, scrub = 0
  let frontWarning = 0, rearWarning = 0
  c.rack = c.brakeFade = 0
  c.tcActive = c.absActive = false
  for (let i = 0; i < 4; i++) {
    const steerAxle = i < 2
    const z = steerAxle ? frontArm : -rearArm
    const side = (i%2-.5)*width
    const patch = c.x+xs[i]*line-zs[i]*towards
    const distance = c.s-zs[i]*line-xs[i]*towards
    if (wet||weather) c.water[i] = clamp(waterMap?.waterAt(distance,patch) ?? 1)
    const kerb = clamp(1-abs(abs(patch)-7.6)/.65)
    const rough = clamp(abs(patch)-7.9)
    const surface = 1-.31*rough-(weather ? .075+.165*c.water[i] : wet ? .24 : .075)*kerb
    const normal = c.loads[i]/mass
    // A pair with unequal loads has slightly less combined grip than a
    // balanced pair. The axle reference includes the aero load.
    const reference = .5*total*(steerAxle ? front : 1-front)
    if (c.roadSpec) updateTyre(c,i,dt,c[spin[i]],forward-side*c.yawRate)
    const condition = c.roadSpec ? 1-.055*c.flat[i]-.06*c.thump[i]-.085*c.bent[i] : 1
    const available = c.wallLoad && c.wallSide*side>0 ? 1-.26*c.wallLoad : 1
    const grip = available*condition*normal*surface*compoundGrip(c,i,wet,weather)*clamp(1-.10*(normal/reference-1), .78, 1.11)
    // Slightly wider rear tyres. The rain compound has a higher drive
    // coefficient along the tread than across it.
    const peakY = grip*muY*(steerAxle ? 1 : 1.045)
    const peakX = grip*muX*(wet && !steerAxle && drive > pedal ? 1.11 : 1)
    const steer = (steerAxle ? c.steer : 0)+(c.toe?.[i]??0)
    const u = forward-side*c.yawRate
    const w = sideways+z*c.yawRate
    const cs = cos(steer), ss = sin(steer)
    const rolling = u*cs+w*ss, sliding = w*cs-u*ss
    const angle = -atan(sliding/max(abs(rolling), 6))
    const alpha = c.roadSpec ? contactAngle(c,i,angle,rolling,dt) : angle
    if (steerAxle) frontSlip += .5*alpha
    else rearSlip += .5*alpha
    const fraction = lateralFraction(alpha, wet)
    // Limited-slip differential: transfer some torque towards the more
    // heavily loaded rear wheel. Wheel braking opposes rotation even
    // while the car is sliding backwards after a spin.
    const propulsive = steerAxle ? 0 : drive*(.15+.70*normal/rearLoad)
    const fade = c.roadSpec ? brakeLoss(c.brakeTemp[i]) : 0
    c.brakeFade = max(c.brakeFade,fade)
    const hydraulic = pedal*.5*(steerAxle ? c.bias : 1-c.bias)*(1-fade)
    const brakingForce = hydraulic+(steerAxle ? 0 : c.engineBrake*.5)
    const braking = brakingForce > propulsive
    const direction = brakeStep ? clamp(rolling/brakeStep,-1,1) :
      rolling < 0 || (reverse && rolling === 0) ? -1 : 1
    let ask = propulsive-brakingForce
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
    const use = clamp(ask/peakX, -1, 1) * (braking ? direction : driveSign)
    // Even with a sliding contact patch the resisting force follows
    // its slip vector. Preserve lateral stiffness at tiny angles during
    // a launch while allowing heavy wheelspin to break away in a turn.
    const stiffness = .19+.60*clamp(overload*6)*clamp(1-abs(alpha)/.045)
    const scrubLimit = braking ? 0 : abs(fraction)*stiffness
    let fx = use*peakX*(1-.045*c.spinSlip[i])*sqrt(1-scrubLimit*scrubLimit)
    let fy
    if (c.roadSpec) {
      // A driven tyre takes a few revolutions to build and shed wheelspin.
      // Give cornering force priority for the first instant of excess
      // throttle. Once rolling speed catches up, let side grip come back
      // with the tread, even when the driver has already lifted.
      if (wheelspin > 0) fx -= driveSign*.18*(1-c.spinSlip[i])**2*max(0,driveSign*fx-remaining)
      // Blend into the edge of the friction ellipse rather than clipping
      // steering abruptly when the driver carries brake into a corner.
      // Scale the projected lateral request with the actual tread force.
      const x = fx/peakX
      const room = sqrt(max(0,1-x*x))
      const y = abs(fraction)*(1-.34*c.spinSlip[i]*clamp((.96-abs(x))/.56))
      const band = .12*room*abs(x)
      const blend = y-room+band
      const demand = blend<=0 ? y : blend>=2*band ? room : y-blend*blend/(4*band)
      fy = (fraction<0 ? -1 : 1)*peakY*demand
      c.utilisation[i] = min(1,sqrt(x*x+demand*demand))
      // Pneumatic trail falls with steering saturation and combined load.
      if (steerAxle) c.rack += fy*(1-c.skid[i])/(1+(alpha/.128)**2)*(.95-.38*x*x)
      const warning = clamp((c.utilisation[i]-.78)/.22)*clamp(abs(alpha)*34)
      if (steerAxle) frontWarning = max(frontWarning,warning)
      else rearWarning = max(rearWarning,warning)
    } else {
      const capacity = max(scrubLimit, sqrt(1-use*use))
      fy = clamp(fraction, -capacity, capacity)*peakY
    }
    if (c.skid[i] > .001) {
      // A locked tyre cannot steer, but it still resists sideways motion
      // during a spin. Its kinetic friction opposes the entire slip vector.
      const kinetic = -.895*peakX/max(1,sqrt(rolling*rolling+sliding*sliding))
      fx += (kinetic*rolling-fx)*c.skid[i]
      fy += (kinetic*sliding-fy)*c.skid[i]
    }
    const along = fx*cs-fy*ss
    const across = fy*cs+fx*ss
    longitudinal += along
    lateral += across
    torque += z*across-side*along
    const treadSpeed = rolling*(1-c.skid[i])+driveSign*c.spinSlip[i]*max(5, v*.36)
    if (c.roadSpec) {
      const discShare = hydraulic/max(.001,brakingForce)
      heatDisc(c,i,dt,discShare*min(brakingForce,abs(fx-driveSign*propulsive)),treadSpeed)
    }
    heat(c,i,dt,fx,fy,rolling,sliding,treadSpeed,weather)
    c[omega[i]] = treadSpeed/radius
    c[spin[i]] = (c[spin[i]]+dt*c[omega[i]])%revolution
    scrub = max(scrub, clamp((abs(alpha)-.059)*10))
  }
  const warnSpeed = clamp(v/14)
  c.tyreWarning = ease(c.tyreWarning,max(frontWarning,rearWarning)*warnSpeed,dt,18)
  if (c.roadSpec && !c.id) {
    c.frontWarning = ease(c.frontWarning,frontWarning*warnSpeed,dt,18)
    c.rearWarning = ease(c.rearWarning,rearWarning*warnSpeed,dt,18)
  }
  c.lockup = lockMax
  c.wheelspin = spinMax
  c.slipFront = frontSlip
  c.slipRear = rearSlip
  // Integrate yaw independently of the path. At walking speeds use the
  // no-slip geometry to avoid a discontinuity in slip angle at standstill.
  const yawTarget = driveSign*v*tan(c.steer)/wheelbase
  const geometric = (reverse ? Math.PI : 0)-atan(rearArm*tan(c.steer)/wheelbase)*clamp(v/4)
  // A car can be moving broadside or tail first even at walking pace.
  // Keep angular damping, but let tyre forces turn its actual momentum
  // until travel is close to the rolling direction of the wheels.
  const pathBlend = reverse ? 1 : kinematic*clamp((slidingAngle-abs(wrap(c.beta-geometric)))/.15)
  const cb = cos(c.beta), sb = sin(c.beta)
  const bodyLat = cb*lateral+sb*longitudinal
  const bodyLong = cb*longitudinal-sb*lateral
  c.lateral = bodyLat+(v*yawTarget-bodyLat)*pathBlend
  const oldYaw = c.yawRate
  let yawAccel = torque/inertia
  // Steering assist adds a bounded yaw moment to help recover from slides.
  // It never changes the tyre grip or forces the car onto a prescribed path.
  if (c.stability) {
    const rateLimit = model.lateralGrip(v)/max(5, v)
    const target = clamp(yawTarget, -rateLimit, rateLimit)
    yawAccel += clamp((target-c.yawRate)*17-30*(c.beta-clamp(c.beta, -.043, .043)), -6, 6)
  }
  c.yawRate = clamp(c.yawRate+dt*yawAccel, -8, 8)
  c.yawRate += (yawTarget-c.yawRate)*kinematic
  c.turn = (oldYaw+c.yawRate)*.5*dt
  const beta = wrap(c.beta+c.turn-dt*(c.lateral+c.bank*clamp(v/6))/max(v, 4))
  // Rejoining the rolling model must not spend more than a tick's
  // remaining grip, even if the slide crosses into it under hard braking.
  let correction = wrap(geometric-beta)*pathBlend
  if (pathBlend && !reverse) {
    const room = sqrt(max(0,1-(bodyLong/model.peakBraking(v))**2))
    const limit = dt*max(0,room*model.lateralGrip(v)-abs(c.lateral))/max(v,1)
    correction = clamp(correction,-limit,limit)
  }
  c.beta = wrap(beta+correction)
  const moving = clamp(v/12)
  // Distinguish pushing wide from rotating faster than the front wheels
  // ask for. A wheel lock signals lost steering authority too.
  const imbalance = abs(frontSlip)-abs(rearSlip)
  const push = clamp((abs(frontSlip)-.042)*15)*clamp(.5+imbalance*20)
  const sideslip = reverse ? Math.PI-abs(beta) : abs(beta)
  const slide = max(clamp(sideslip*3-1), clamp((abs(rearSlip)-.042)*14)*clamp(.5-imbalance*20))
  c.understeer = ease(c.understeer, max(push, lockMax*.6)*moving, dt, 12)
  c.oversteer = ease(c.oversteer, slide*moving, dt, 12)
  c.slip = ease(c.slip, max(scrub*moving, lockMax, spinMax), dt, 12)
  return bodyLong
}

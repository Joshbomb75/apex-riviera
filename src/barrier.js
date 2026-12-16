import {recordImpact} from './impact.js'
import {strikeWheel} from './mechanics.js'
import {strikeWing} from './damage.js'
import {inertia, wrap} from './tyres.js'

const {abs, cos, sin, sign, min, max, hypot, atan2} = Math
const unit = x => max(0,min(1,x))

// The barrier normal points across the road. Only velocity is projected
// at impact. The tub keeps its angle and turns over subsequent tyre steps.
export function strikeBarrier(race, car, side, dt) {
  const v = car.speed
  const along = v*cos(car.heading)
  const outward = side*v*sin(car.heading)
  const nose = side*sin(car.yaw)
  const facing = cos(car.yaw)
  // The leading end has the longest lever in a shallow strike. A car
  // square to the wall loads both sides of the nose and has no lever.
  const arm = 1.85*facing*max(-1,min(1,nose/.065))
  const closing = outward + side*arm*car.yawRate
  if (outward <= 0 && closing <= 0) return
  const normal = max(0,outward)
  const hit = max(normal, closing)
  const first = car.wallSide !== side
  car.wallSide = side
  if (first) {
    recordImpact(car, unit(hit/14), side*facing)
    if (race.damageEnabled) {
      strikeWheel(car,hit,side*facing,nose)
      if (nose > .012) strikeWing(car,hit,side*facing,race.time)
    }
  }

  // An isolated brush takes only the friction due to its normal impulse.
  // Loaded contact scrubs the outside tyres and body along the wall.
  // Scale rubbing by time in contact, never by rendered frame count.
  const load = unit(hit/.15)
  // A brush alone does not reduce grip. Under sustained pressure the
  // braced side spends part of its grip scrubbing along the barrier.
  if (!first) car.wallLoad = unit((car.wallLoad||0) + 15*dt*load)
  const rub = first ? 0 : dt*(7 + .6*abs(along))*load
  car.scrape = max(car.scrape, unit(abs(along)/46)*load)
  const tangent = sign(along)*max(0,abs(along)-.53*normal-rub)
  const restitution = first ? .34 : .09
  const rebound = min(restitution*normal,5,.3*abs(tangent))
  const across = -side*max(-outward,rebound)
  car.speed = hypot(tangent,across)
  car.heading = car.speed ? atan2(across,tangent) : wrap(car.yaw + (car.gear < 0 ? Math.PI : 0))
  car.beta = wrap(car.yaw - car.heading)
  // Transfer part of the lost motion to yaw. Never create energy from a
  // rotating corner moving out of the wall, or spin a stopped vehicle.
  const rate = car.yawRate
  const torque = min(1.12,max(0,closing)*(.096+.066*unit((10-hit)/6)))*arm*unit(car.speed/12)
  const budget = Math.sqrt(max(0,rate*rate + (v*v-car.speed*car.speed)/inertia))
  car.yawRate = max(-budget,min(budget,rate-side*torque))
  car.contactRecovery = 1
  car.wallTimer = .24
}

// A front tyre braced into the concrete cannot roll through it. The
// no-slip solver at walking speed otherwise turns fresh engine thrust
// into a little forward travel on every tick, even from a dead stop.
// Use actual wheel direction so winding off lock or backing out frees it.
export function barrierDrag(car) {
  const into = sign(car.x)*sin(car.yaw + car.steer)*(car.gear<0 ? -1 : 1)
  return 19 * unit((into-.022)/.05) * unit((4-car.speed)/2)
}

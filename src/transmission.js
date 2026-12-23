import {wrap} from './tyres.js'

// Speed at 15,000 rpm in each ratio (m/s). Torque cuts and rev matching
// operate on the physics clock, independent of display and audio frame rate.
const original = [0, 31, 44, 55, 65, 74, 82, 89, 97]
const shorter = [0, 22, 32, 45, 57, 68, 78, 88, 97]
// Only the dedicated solo comparison can opt in at rest. Never put the
// ratio choice on a save, cloned car, general setup or subsequent race.
const testCars=new WeakSet()
const ratios=c=>testCars.has(c)?shorter:original
export function fitTestRatios(session){
  const c=session.player
  if(!session.solo||session.stage!=='freeDrive'||session.race.cars.length!==1||
     c!==session.race.cars[0]||c.speed!==0||session.race.time!==0)
    throw RangeError('Fit test ratios to a fresh solo car')
  testCars.add(c)
}
export const reverseLimit = 8
const {abs, cos, max, min, exp, sign} = Math

export function resetTransmission(c, rolling = false, selected = 0) {
  const atRedline = ratios(c)
  c.gear = 1
  c.rpm = max(.26, c.speed / atRedline[1])
  // A flying start can already be above the top gear's redline.
  if (rolling) {
    while (c.gear < 8 && c.speed > atRedline[c.gear]) c.gear++
    // At touchdown resetTyres has synchronised the wheels to road speed.
    if (Number.isInteger(selected) && selected >= 1 && selected < atRedline.length &&
        c.speed > .25 && c.speed <= atRedline[selected]) c.gear = selected
    c.rpm = min(1, max(.26, c.speed / atRedline[c.gear]))
  }
  c.cut = c.shiftTime = c.shiftDirection = c.shiftDenied = c.engineBrake = 0
  c.manual = c.limiter = c.exhaust = false
  c.reverseReady = c.reverseHeld = c.stopReverse = c.reverseDrive = c.reversing = false
}

// A gearbox change in Pause must not swap the meaning of the pedals
// while backing up. Keep a legal forward ratio when taking manual control.
export function changeGearbox(c, manual) {
  if (manual === c.manual) return
  if (c.gear < 0) c.stopReverse = true
  else if (!manual || c.speed <= .25 || c.speed > ratios(c)[c.gear]) resetTransmission(c,true)
  c.manual = manual
  c.reverseReady = c.reverseHeld = false
}

// Read physical pedals before assists or smoothing. Holding the brakes all
// the way to rest must never drive the car backwards. Separate thresholds
// allow a pedal or trigger to settle without counting noise as a new press.
export function selectDirection(c, input) {
  const reverse = c.gear < 0
  const stopped = c.speed <= .25
  const manual = !!input.manual
  const accelerating = input.throttle > .08
  let change = false
  if (manual || reverse || !stopped || accelerating || c.gear !== 1) {
    c.reverseReady = c.reverseHeld = false
    if (manual && !c.shiftTime && (reverse ? input.shift > 0 : c.gear === 1 && input.shift < 0)) {
      // Use total ground speed. A sideways slide can have zero wheel speed.
      if (stopped) change = true
      else c.shiftDenied = .6
    } else if (!manual && reverse && accelerating && stopped) change = true
  } else if (input.brake > .25) {
    if (c.reverseReady) change = true
    else c.reverseHeld = true
  } else if (c.reverseHeld && input.brake < .08) {
    c.reverseHeld = false
    c.reverseReady = true
  }
  if (!change) return reverse

  // The clutch takes up at rest. Keep the chassis orientation continuous
  // while the *velocity* changes direction, even after a spin into a wall.
  c.exhaust = false
  c.gear = reverse ? 1 : -1
  c.reverseReady = c.reverseHeld = false
  c.speed = c.yawRate = c.brake = c.throttle = c.shiftDenied = 0
  c.beta = reverse ? 0 : -Math.PI
  c.heading = wrap(c.yaw - c.beta)
  c.shiftDirection = c.gear
  c.shiftTime = .14
  c.cut = .04
  return true
}

export function transmission(c, dt, manual, shift) {
  const atRedline = ratios(c)
  c.manual = manual
  c.cut = max(0, c.cut - dt)
  c.shiftTime = max(0, c.shiftTime - dt)
  // The automatic can drop a ratio every ten ticks under braking.
  // Leave a dark gap between blips. Only an accepted shift can relight.
  const pulse = c.shiftDirection < 0 ? 8/120 : .1
  if (c.shiftTime <= .14 - pulse + 1e-9 || c.gear < 0) c.exhaust = false
  c.shiftDenied = max(0, c.shiftDenied - dt)
  const v = abs(c.speed * cos(c.beta))
  const driven = abs(.18 * (c.omegaRL + c.omegaRR))
  if (c.gear < 0) {
    // Short reverse ratio with enough engine braking to settle on a grade
    // when the driver releases the pedal. The speed governor also applies
    // to downhill coasting, in the road integrator.
    c.limiter = c.speed >= reverseLimit
    c.engineBrake = 2.6 * max(0, 1 - 6 * c.throttle)
    const revs = max(.26 + .38 * c.throttle, max(v, driven) / reverseLimit)
    c.rpm += (min(1, revs) - c.rpm) * (1 - exp(-32 * dt))
    return
  }
  let change = 0
  if (manual) {
    if (shift && !c.shiftTime) change = sign(shift)
  } else if (v > atRedline[c.gear]) {
    change = 1
  } else if (v < atRedline[c.gear - 1] - 3.6) {
    change = -1
  }
  const next = c.gear + change
  if (change && next >= 1 && next <= 8) {
    // Compare both vehicle and wheel speeds. Locking a rear wheel must
    // never permit a downshift that will over-rev on brake release.
    if (manual && change < 0 && max(v, driven) > .995 * atRedline[next]) {
      c.shiftDenied = .6
    } else {
      // Match the audible dog engagement, under load or during a
      // high-rev exhaust blip on overrun. Never infer this from input.
      c.exhaust = v > 5 && (c.throttle > .45 || (change < 0 && v > .6 * atRedline[next]))
      c.gear = next
      c.cut = change > 0 ? .04 : .024
      c.shiftTime = .14
      c.shiftDirection = change
      c.shiftDenied = 0
    }
  }
  const ratio = v / atRedline[c.gear]
  c.limiter = (manual || c.gear === 8) && ratio >= (c.limiter ? .994 : 1)
  const blip = c.shiftDirection < 0 && c.shiftTime > .075 ? .045 : 0
  const revs = max(.26 + .38 * c.throttle, max(v, driven) / atRedline[c.gear] + blip)
  c.rpm += (min(1, revs) - c.rpm) * (1 - exp(-32 * dt))
  // Automatic clutch releases close to idle. Engine retardation acts
  // through the driven contact patches and is stronger in a lower gear.
  const clutch = min(1, max(0, (ratio - .24) / .14))
  c.engineBrake = c.cut ? 0 : clutch * (1 - c.throttle) * (.18 + 1.5 * min(1, ratio) ** 2) * (72 / atRedline[c.gear]) ** .45
  if (c.limiter) c.power = 0
  if (manual && c.gear > 1) c.power *= min(1, .22 + 1.14 * ratio)
}

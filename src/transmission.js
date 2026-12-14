// Speed at 15,000 rpm in each ratio (m/s). Torque cuts and rev matching
// operate on the physics clock, independent of display and audio frame rate.
const atRedline = [0, 31, 44, 55, 65, 74, 82, 89, 97]
const {abs, cos, max, min, exp, sign} = Math

export function resetTransmission(c) {
  c.gear = 1
  c.rpm = max(.26, c.speed / atRedline[1])
  c.cut = c.shiftTime = c.shiftDirection = c.shiftDenied = c.engineBrake = 0
  c.manual = c.limiter = false
}

export function transmission(c, dt, manual, shift) {
  c.manual = manual
  c.cut = max(0, c.cut - dt)
  c.shiftTime = max(0, c.shiftTime - dt)
  c.shiftDenied = max(0, c.shiftDenied - dt)
  const v = abs(c.speed * cos(c.beta))
  const driven = abs(.18 * (c.omegaRL + c.omegaRR))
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

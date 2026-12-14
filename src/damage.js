// Damage is retained through spins and recovery. A hit on a wingtip folds
// the near end first. A hard central impact loads both sides of the spar.
const {abs, min, max} = Math
export const wingTime = 4
export const tyreTime = 2.6
export const lostAero = .36

export function strikeWing(c, normalSpeed, side, time) {
  if (normalSpeed <= 2.5 || time < c.wingAfter || c.pitting) return
  const impact = min(1, (normalSpeed - 2.5) / 10)
  const bias = max(-1, min(1, side * 1.35))
  c.wingLeft = min(1, c.wingLeft + impact * (1 - max(0, bias)))
  c.wingRight = min(1, c.wingRight + impact * (1 + min(0, bias)))
  c.wingDamage = .5 * (c.wingLeft + c.wingRight)
  c.wingAfter = time + .32
}

// Test each nose in its own frame. A rear impact must not break the lead
// car's wing. A side scrape near the rear axle misses the front wing too.
export function noseContact(c, closing, ds, dx, yaw, ns, nx, time) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw)
  const towards = ns * cs + nx * sn
  const ahead = ds * cs + dx * sn
  if (towards < -.05 || (towards < .2 && ahead < 2)) return
  strikeWing(c, .72 * closing, dx * cs - ds * sn, time)
}

export function replaceWing(c) {
  c.wingLeft = c.wingRight = c.wingDamage = c.wingAfter = 0
  c.repairWing = true
}

// Use the same timed path for the car and the two fitters in live and
// replay views. Carry the damaged wing forwards, then fit a fresh one.
export function wingService(remaining) {
  const t = (remaining - tyreTime) / wingTime
  if (t <= 0 || t > 1) return null
  const phase = 1 - abs(2 * t - 1)
  const smooth = x => (x = max(0, min(1, x)), x*x*(3-2*x))
  const away = smooth((phase - .16) / .84)
  return {fresh:t <= .5, reach:smooth(phase / .17), lift:smooth((phase-.17)/.45),
    z: -1.65 * away}
}

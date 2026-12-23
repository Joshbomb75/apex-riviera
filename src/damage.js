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
  if (!(t > 0 && t <= 1)) return null
  const phase = 1 - abs(2 * t - 1)
  const smooth = x => (x = max(0, min(1, x)), x*x*(3-2*x))
  // Reverse the path for the incoming part. The cassette can
  // change only when the old wing is completely below a closed cover.
  const ease=(a,b)=>smooth((phase-a)/(b-a))
  const drop=ease(.727,.89)
  const door=ease(.54,.605)*(1-ease(.895,.97))
  const pickup=.51*ease(.37,.605)+.56*ease(.605,.685)
  return {fresh:t<=.5, reach:ease(0,.145)*(1-ease(.685,.765)),
    lift:ease(.20,.385), z:-2.34*ease(.145,.605),
    door, drop:1.07*drop, tray:pickup-1.07*drop}
}

// Floor lifts bring the replacement up at the nose end and take the
// used set down at the other end. The final 2.6 seconds always belong to
// the tyre crew, even when a wing was serviced first.
export function tyreService(remaining) {
  if (!(remaining > 0 && remaining <= tyreTime)) return null
  const t = tyreTime - remaining
  function ease(a,b) {
    const u = max(0,min(1,(t-a)/(b-a)))
    return u*u*(3-2*u)
  }
  // Both doors clear the tyre before its platform moves. Empty trays
  // are level throughout the exchange, then disappear under the covers.
  const incoming=ease(.175,.68), outgoing=1-ease(1.92,2.425)
  return {
    fresh:incoming, used:outgoing,
    freshDoor:ease(.025,.175)*(1-ease(2.345,2.495)),
    usedDoor:ease(.105,.255)*(1-ease(2.425,2.575)),
    freshTray:incoming*(1-ease(1.84,2.345)),
    usedTray:ease(.255,.76)*outgoing,

    remove:ease(.36,.78), install:1-ease(1.72,2.24),
    roll:ease(.78,1.72),
    kneel:ease(0,.28)*(1-ease(2.32,2.6)),
    tool:ease(0,.16)*(1-ease(.23,.42)) + ease(2.18,2.37)*(1-ease(2.44,2.6)),
    guide:ease(.43,.77)*(1-ease(1.74,2.16)),
    jack:ease(0,.4)*(1-ease(2.2,2.6))
  }
}

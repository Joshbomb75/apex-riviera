// Road cars. A brake rotor stays on the upright during a tyre change.
// Wheel order throughout is FL, FR, RL, RR.
const {abs, min, max, cos, exp} = Math
const unit = x => max(0, min(1, x))
const corners = () => [0,0,0,0]

export function fitRunningGear(c) {
  c.roadSpec = true
  c.brakeTemp = [355,355,325,325]
  c.bent = corners()
  c.deflection = corners()
  c.toe = corners()
  c.flat = corners()
  c.flatPhase = corners()
  c.thump = corners()
  c.relaxedSlip = corners()
  c.utilisation = corners()
  c.tyreWarning = c.brakeFade = c.rack = 0
}

// Effective carbon disc and pad heat capacity in J/K. Only the hydraulic
// share of torque does work in the rotor. A stationary locked wheel heats
// the contact patch instead. Duct cooling weakens in a slipstream.
export function heatDisc(c, i, dt, force, surfaceSpeed) {
  const t = c.brakeTemp[i]
  const power = 800 * abs(force * surfaceSpeed)
  const air = c.speed * (1-.38*c.dirtyAir)
  const cooling = (.012 + .00118*air + .024*c.water[i] + 3.2e-8*t*t)*(t-24)
  c.brakeTemp[i] = min(1350, t+dt*(power/(i<2 ? 1180 : 980)-cooling))
}
export function brakeLoss(t) {
  return .055*unit((190-t)/150) + .39*unit((t-890)/300)**2
}

export function floorEfficiency(c) {
  // Losing the seal as the car rises, and choking the tunnels when
  // either side of the floor is too close to the road, both cost load.
  const gap = .051+c.ride-.67*abs(c.roll)-.8*abs(c.pitch)
  return 1-.13*c.bottoming-.11*unit((.022-gap)/.019)**2-.085*unit((gap-.051)/.024)
}

// The damaged corner pulls toward the impact and loses damper support.
// Require substantial lateral impact speed, so nose taps and paint rubs
// don't bend a track rod. A fresh set of tyres includes a toe adjustment.
export function strikeWheel(c, speed, side, ahead) {
  const severity = unit((speed*abs(side)-6)/12)
  if (!c.bent || !severity) return
  const i = (side>0?1:0)+(ahead<0?2:0)
  c.bent[i] = min(1, c.bent[i]+severity)
}

// Tyre forces lag the change in slip angle by a relaxation length in
// metres. A softer casing takes further to build the same cornering force.
export function contactAngle(c, i, alpha, speed, dt) {
  const length = (.21 + 5*c.deflection[i]) * 23/c.pressure
  const response = 1-exp(-dt*max(11, abs(speed))/length)
  c.relaxedSlip[i] += response*(alpha-c.relaxedSlip[i])
  return c.relaxedSlip[i]
}

export function updateTyre(c, i, dt, spin, rolling) {
  // Store where the rubber was abraded in the spinning tyre frame. Even
  // after the brakes release the short radius returns once per revolution.
  const sliding = max(0,abs(rolling)-5)*unit((c.skid[i]-.75)*4)
  if (sliding) {
    if (c.flat[i]<.005) c.flatPhase[i]=spin
    c.flat[i]=min(1,c.flat[i]+dt*sliding*c.loads[i]/130000)
  }
  c.thump[i]=c.flat[i]*(.5+.5*cos(spin-c.flatPhase[i]))**5
  const squash = min(.015,c.loads[i]/650000*(23/c.pressure)) + .003*c.thump[i]
  c.deflection[i]+=(squash-c.deflection[i])*(1-exp(-dt*110))
  // Shorter steering arm on the inside of a bend (partial Ackermann)
  // plus bump steer and permanent track-rod deflection after contact.
  const side = i%2 ? 1 : -1
  const inside = i<2 ? .096*c.steer*c.steer : 0
  c.toe[i] = side*(inside + .055*c.travel[i] + .016*c.bent[i])
}

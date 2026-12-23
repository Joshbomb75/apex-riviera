// Shared between sim and instrumentation. Reconstruct every visible
// actuator from the recorded channels, even on a backwards replay seek.
import {distance,dock,launch,touchdown} from './course.js'
import {dockLimits} from './dock.js'
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
const ease=x=>clamp(x)**2*(3-2*clamp(x))

export const bankPerThrust=.011

// Side jets can reverse within one simulation tick. The driver's head
// follows the torque-limited chassis bank, with the same settled lean
// as the original lateral acceleration. Bank is also recorded on replay.
export function cockpitLateralG(c){
  const lean=clamp(-c.bank/(bankPerThrust*9.81),-44/9.81,44/9.81)
  if(!c.capture)return lean
  // Let the magnets load the seat as the car settles. Start beyond the
  // latest latch (including the last simulation step) and finish before
  // wheel contact, where the road camera resumes using actual lateral G.
  const start=dock+dockLimits.window+1
  const blend=ease(2*(distance(c.s)-start)/(touchdown-start))
  return lean+blend*(c.latG-lean)
}

// Torque-limited attitude jets arrest angular momentum independently of
// linear velocity. Rates are in inertial radians per second. The moving
// track frame is accounted for by integrate() after the attitude step.
export function orient(c,rates,yaw,pitch,roll,dt){
  const error=Math.atan2(Math.sin(yaw-c.heading),Math.cos(yaw-c.heading))
  const az=clamp(75*error-14*rates.yaw,-6.8,6.8)
  const el=clamp(96*(pitch-c.pitch)-15*rates.pitch,-8,8)
  const bank=clamp(52*(roll-c.bank)-10*rates.roll,-7,7)
  c.heading+=dt*(rates.yaw+az*dt*.5)
  c.pitch+=dt*(rates.pitch+el*dt*.5)
  c.bank+=dt*(rates.roll+bank*dt*.5)
  rates.yaw+=dt*az
  rates.pitch+=dt*el
  rates.roll+=dt*bank
  // This shared replay channel is unused by the orbital lift model.
  c.alpha=az/6.8
}

// The split manifold feeds both fore and aft chambers. A translation
// command fires a parallel pair. A yaw correction fires a diagonal pair
// so the nose can settle after stick release without further side thrust.
export function ports(c,side){
  if(!c.air||c.capture)return [0,0,0,0,0,0]
  const yaw=.68*c.alpha
  const pitch=clamp((c.pitch-c.climb)*2.55,-.5,.5)
  const roll=clamp((c.bank+.484*c.jetX)*1.65,-.5,.5)
  const fore=c.jetY+pitch-side*roll,aft=c.jetY-pitch-side*roll
  return [clamp(-fore),clamp(fore),clamp(-side*(c.jetX+yaw)),
    clamp(-side*(c.jetX-yaw)),clamp(-aft),clamp(aft)]
}

// Pressure differential across the canopy. The deck's airlock bleeds
// down after sealing, then equalises as the induction track takes over.
export function differential(c){
  const s=distance(c.s)
  if(!(c.canopy>0))return 0
  const vacuum=ease((s-launch+138)/138)*(1-ease((s-dock)/(touchdown-dock+10)))
  return c.canopy*101.3*vacuum
}

// The capture field rises as successive coils pass under the chassis.
export function magnet(s){
  const p=distance(s)-dock
  return .21+.79*ease(p/14)
}

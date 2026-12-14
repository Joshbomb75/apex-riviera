// Relative pressure in surface atmospheres. A sealed pressure hull has
// almost constant volume, but a small amount of trapped air in the skirts
// compresses as the car descends. The hull stays slightly positively buoyant.
const {max,min,abs,hypot,exp,sin}=Math
const clamp=x=>max(0,min(x,1))
export const pressure=y=>1+max(0,-y)/10.08
export const buoyancy=y=>.24+.35/pressure(y)

// Cavitation is strongest under high blade loading, especially in the
// shallows. At high ambient pressure fewer bubbles survive the pump.
export function cavitation(c){
  const load=clamp((c.thrust||0)+.72*(c.reverse||0))
  const impeller=.15*clamp(c.speed/46)+.85*load
  return impeller*impeller/(1+.19*(pressure(c.y)-1))
}

export function resistance(c,relative){
  // Surge, sway and heave have different wetted projections. Drag from
  // making surface waves falls away below the slipway. Trim and yaw errors
  // present more hull area to the water, even at steady forward speed.
  const slip=sin(c.drift),incidence=sin(c.pitch-c.climb)
  const cd=.0066*(1+.37*exp(min(0,c.y)/3.8)+2.2*slip**2+1.6*incidence**2)
  return cd*relative*abs(relative)+.013*c.vertical**2+.009*c.vx**2
}

// Resolve a spreading wake in the leader's velocity frame, sampled at the
// follower's depth. Use the same 3-D envelope for turbulence and pump noise.
// Wake velocity fluctuations are deterministic at a given simulation time.
export function wakeAt(c,leader,gap,time){
  if(!leader.air||!c.air||leader===c||leader.ghost||c.ghost||
      leader.finishTime!=null||gap<3||gap>52)return null
  const age=gap/max(10,-leader.vz)
  const dx=c.x-leader.x+age*leader.vx,dy=c.y-leader.y+age*leader.vertical
  const width=1.68+.073*gap
  const r=hypot(dx,1.22*dy)/width
  if(r>2.5)return null
  const amount=clamp((52-gap)/36)*exp(-r*r)*clamp(leader.speed/25)*
    (.4+.6*cavitation(leader))
  const phase=time*7.3+gap*.49+leader.id*5.12
  return {amount,x:amount*(sin(phase)+.5*sin(phase*2.77)),
    y:amount*(sin(phase*1.69)+.37*sin(phase*.64))}
}

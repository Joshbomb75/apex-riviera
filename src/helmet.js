// The shell, steering rack and camera mount transmit different vibrations.
// Work in metres at the eye. Only use recorded quantities so reverse seeks
// and slow motion reproduce the same movement without a second noise clock.
const {sin,min,max,tanh}=Math
const saturate=x=>max(0,min(1,x))

export function headMotion(c,t,helmet=false){
  const airborne=!!c.air
  const rpm=saturate(c.rpm||0)
  const hit=saturate(c.impact||0)
  const speed=saturate((c.speed||0)/90)
  const response=helmet?1:.77
  const shock=saturate(c.shock||0)
  // Damped vibration at the helmet mount. Higher engine orders are
  // mechanically isolated, so keep only the low-frequency beating.
  let vertical=(.00009+.00051*rpm*rpm)*(.73*sin(t*67)+.27*sin(t*109))
  if(airborne){
    const jet=saturate((c.thrust||0)+(c.reverse||0))
    const turbulence=saturate((c.turbulence||0)+(c.wake||0))
    vertical+=.00065*jet*sin(85*t)+(.002*turbulence+shock*.0026)*sin(37*t)
  }else{
    // Fore and aft suspension movements reach the driver independently.
    // Flat spots and floor strikes also feed a small part of the impulse.
    const hub=c.travel
    const travel=hub?.length===4 ? .5*(hub[0]+hub[1])+.23*(hub[2]+hub[3]):0
    const thump=c.thump?max(...c.thump):0
    vertical+=.0025*shock*sin(43*t)+.0016*(c.bottoming||0)*sin(82*t)
      +.003*tanh(travel*37)+speed*(thump*.002+.00036*sin(29*t+sin(t*2)))
  }
  vertical+=hit*(.008*sin(35*t)+.003*sin(72*t))
  return .015*tanh(vertical*response/.015)
}

export function headNod(c){
  // The neck releases a fraction of its bracing force as the gearbox
  // interrupts drive. A downshift moves the head in the opposite direction.
  const phase=saturate(1-(c.shiftTime||0)/.14)
  return phase===1?0:-(c.shiftDirection||0)*.004*sin(phase*Math.PI*2)*sin(phase*Math.PI)
}

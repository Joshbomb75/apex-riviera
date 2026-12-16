// The shell, steering rack and camera mount transmit different vibrations.
// Work in metres at the eye. Only use recorded quantities so reverse seeks
// and slow motion reproduce the same movement without a second noise clock.
const {sin,min,max,tanh}=Math
const saturate=x=>max(0,min(1,x))

// Inertia carries the viewer briefly towards the contact. The recorded
// impulse supplies the decay, so seeking and changing frame rate remain
// deterministic. Off removes the complete movement in every driving view.
export function impactSway(c,motion){
  return c.air ? 0 : .006*motion*(c.impactSide||0)*(c.impact||0)
}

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
    let travel=0
    if(hub?.length===4){
      const front=(hub[0]+hub[1])*.5,rear=(hub[2]+hub[3])*.5
      travel=front+.46*rear
      // One tyre on a kerb excites the shell even if the opposite tyre
      // unloads by exactly as much. Crossing with both fronts gives a
      // different, slower rebound as the rear axle catches up.
      const split=Math.abs(hub[0]-hub[1])+.55*Math.abs(hub[2]-hub[3])
      const kerb=tanh(22*split)
      vertical+=speed*(.00135*kerb*(.64+.36*sin(41*t))+
        .00105*tanh(26*(front-rear))*sin(22*t))
    }
    const thump=c.thump?max(...c.thump):0
    vertical+=.0025*shock*sin(43*t)+.0016*(c.bottoming||0)*sin(82*t)
      +.003*tanh(travel*37)+speed*(thump*.002+.00036*sin(29*t+sin(t*2)))
  }
  vertical+=hit*(.004*sin(35*t)+.0015*sin(72*t))
  return .015*tanh(vertical*response/.015)
}

export function headNod(c){
  // The neck releases a fraction of its bracing force as the gearbox
  // interrupts drive. A downshift moves the head in the opposite direction.
  const phase=saturate(1-(c.shiftTime||0)/.14)
  return phase===1?0:-(c.shiftDirection||0)*.004*sin(phase*Math.PI*2)*sin(phase*Math.PI)
}

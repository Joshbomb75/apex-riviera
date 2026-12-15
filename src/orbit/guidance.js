// On the inbound straight the station travels along +Z. Positive local
// offset is to the driver's right, opposite world X.
import {distance,dock,gates,launch,radius,spinRate} from './course.js'
import {dockIssue,dockLimits} from './dock.js'

export function onFinal(c){
  return c.air&&!c.capture&&c.gates===gates.length&&distance(c.s)+1e-7>=gates.at(-1).s
}

// Project a coast independently of nose angle. Extrapolate in inertial
// space, then rotate back into the station frame at the deck crossing.
// Two Newton steps refine time to the moving plane from the linear estimate.
function coastOffset(c,remaining,target){
  if(remaining<=0||c.vz<=0)return c.x
  const x=radius-c.x,z=target-remaining
  const u=c.vx-spinRate*z,v=c.vz+spinRate*x
  let t=remaining/c.vz
  for(let i=0;i<2;i++){
    const a=spinRate*t,s=Math.sin(a),k=Math.cos(a)
    const across=(x+u*t)*k+(z+v*t)*s
    const along=(z+v*t)*k-(x+u*t)*s
    t-=(along-target)/Math.max(1,v*k-u*s-spinRate*across)
  }
  return radius-(x+u*t)*Math.cos(spinRate*t)-(z+v*t)*Math.sin(spinRate*t)
}

// Turn 1 is on the road. Allow 450 ms to react and brake at 22 m/s²
// towards the banked bend's 89 m/s entry pace. Ignore small variations.
export function brakeDistance(v){
  return v>90 ? .45*v+(v*v-89*89)/44 : 0
}

// Show the corrective input above the track and on the wheel, leaving
// the instruments free to report the measured drift and attitude.
export const dockCorrection={
  'Too slow':'Add thrust',
  'Drifting left':'Pulse right','Drifting right':'Pulse left',
  'Left of deck':'Move right','Right of deck':'Move left',
  'Too high':'Descend','Too low':'Climb',
  'Descending too fast':'Pulse up','Climbing too fast':'Pulse down',
  'Nose left':'Aim right','Nose right':'Aim left'
}

export function dockForecast(c){
  const remaining=dock-distance(c.s)
  const inside=remaining<=0
  const extra=inside?dockLimits.window:0
  const available=remaining+extra
  const projected=coastOffset(c,available,-launch+extra)
  const issue=dockIssue(c)
  const wide=Math.abs(projected)>dockLimits.maxOffset
  // Avoid a last-second correction towards the centreline when the
  // current trajectory already clears the deck with room to settle.
  const seconds=remaining/Math.max(1,c.vz)
  const height=c.y+c.vertical*seconds
  const hold=!inside&&!issue&&!wide&&seconds<=.25&&
    height>=dockLimits.minHeight&&height<=dockLimits.maxHeight
  return {
    remaining,inside,available,projected,issue,wide,hold,
    warning:remaining<90||c.vz<dockLimits.minSpeed?issue:''
  }
}

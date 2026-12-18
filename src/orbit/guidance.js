// On the inbound straight the station travels along +Z. Positive local
// offset is to the driver's right, opposite world X.
import {curvature,distance,dock,gates,launch,radius,reference,sample,spinRate} from './course.js'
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

export {brakeDistance} from './deck.js'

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

// A short pulse around the velocity vector steers the flight path.
// Anticipate the heading through the next bend, then correct drift on
// either side. Stick commands only. Never cut throttle on a fast final.
export function burnCue(p){
  const s=distance(p.s),f=sample(s)
  const right=p.vx*Math.cos(f.yaw)-p.vz*Math.sin(f.yaw)
  const final=onFinal(p)
  const lateral=-p.x-(final?.8:.95)*right
  const vertical=reference(s+.95*p.speed).y-p.y-.95*p.vertical
  const bend=Math.sign(curvature(s+.18*p.speed))
  // Keep 3.4 m in hand for a last correction inside the 8 m capture
  // gate. Smaller pulses at coasting speed need a narrower dead band.
  const margin=final?dockLimits.maxOffset-3.4:Math.min(2.5,p.speed*p.speed/4400)
  const steer=bend?bend*Number(bend*lateral>=-1.1):Math.abs(lateral)>margin?Math.sign(lateral):0
  const pitch=Math.abs(vertical)>.55?Math.sign(vertical):0
  return {steer,pitch,brake:false,coast:false}
}

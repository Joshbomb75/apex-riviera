// On the inbound straight the station travels along +Z. Positive local
// offset is to the driver's right, opposite world X.
import {distance,dock,gates,launch,radius,spinRate} from './course.js'
import {dockIssue,dockLimits,dockSpeed} from './dock.js'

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

// Leave reaction room and some coast before the first capture coil.
// The earlier of the normal brake marker and the high-speed marker wins.
export function brakeDistance(v){
  return Math.max(185,27+(v*v-dockSpeed*dockSpeed)/48)
}

export function dockForecast(c){
  const remaining=dock-distance(c.s)
  const inside=remaining<=0
  const extra=inside?dockLimits.window:0
  const available=remaining+extra
  const projected=coastOffset(c,available,-launch+extra)
  const brakeIn=remaining-brakeDistance(c.vz)
  const issue=dockIssue(c)
  return {
    remaining,inside,available,projected,issue,brakeIn,
    brake:brakeIn<=0&&c.vz>dockSpeed+2,
    wide:Math.abs(projected)>dockLimits.maxOffset
  }
}

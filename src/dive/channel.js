// Scenery uses the same horizontal timing planes as the two driving
// lines. The height is absolute relative to sea level. Positive dz points
// back down the channel, e.g. towards an approaching driver at a gate.
import {sample,reference} from './course.js'
import {V} from './base.js'

export function section(s){
  const {x,z,yaw}=sample(s)
  const c=Math.cos(yaw),d=Math.sin(yaw)
  return (dx,y,dz=0)=>V(x+dx*c+dz*d,y,z-dx*d+dz*c)
}

export function along(s,lane,offset=0,height=0){
  const {x,y}=reference(s,lane)
  return section(s)(x+offset,y+height)
}

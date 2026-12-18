// Signed radii are positive clockwise. Road and flight both use horizontal
// metres along the centre line. Height and bank are applied separately.
const {abs,atan2,cos,hypot,PI,sin}=Math

function point(part,ds){
  const {x,z,angle,sn,cs,radius:r}=part
  const a=angle+(r?ds/r:0)
  return {
    x:x+(r?r*(cs-cos(a)):ds*sn),
    z:z+(r?r*(sn-sin(a)):-ds*cs),
    yaw:-a,y:0,curvature:r?1/r:0
  }
}

export function ribbon(startZ){
  const sections=[]
  let x=0,z=startZ,angle=0,s=0

  // Every part starts on the exact tangent of the preceding one.
  function add(metres,radius=0){
    const part={x,z,angle,sn:sin(angle),cs:cos(angle),radius,start:s,end:s+metres}
    sections.push(part)
    const p=point(part,metres)
    x=p.x
    z=p.z
    angle=-p.yaw
    s=part.end
  }
  function at(p){
    for(const part of sections)if(p<part.end)return part
    return sections.at(-1)
  }

  return {
    get x(){return x},
    get z(){return z},
    get angle(){return angle},
    get s(){return s},
    straight:metres=>add(metres),
    turn:(r,degrees)=>add(r*(degrees*PI/180),r),
    sections,
    sample(p){
      const part=at(p)
      return point(part,p-part.start)
    },
    curvature(p){
      const {radius}=at(p)
      return radius?1/radius:0
    }
  }
}

// Invert each straight or arc in its own tangent frame. On an arc the
// car is on a spoke from the centre, so the angle gives the exact arc
// length and the radial difference gives the lane. Use arcs <= 180°.
// Take the nearest valid projection when the two long straights overlap
// in Z. Their open ends extend across release and the capture window.
export function project(parts,x,z){
  let s,offset=Infinity
  for(const part of parts){
    const {sn,cs,radius:r,start,end}=part
    const dx=x-part.x,dz=z-part.z
    const right=dx*cs+dz*sn,along=dx*sn-dz*cs
    const ds=r?r*atan2(along/r,1-right/r):along
    // Allow both parts to own their common normal despite roundoff.
    if(ds < -1e-8&&part!==parts[0])continue
    if(start+ds>end+1e-8&&part!==parts.at(-1))continue
    const lane=r?r-Math.sign(r)*hypot(r-right,along):right
    if(abs(lane)<abs(offset)){
      s=start+ds
      offset=lane
    }
  }
  return {s,x:offset}
}

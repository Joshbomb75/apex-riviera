// Earthrise is fixed to the station. Its angular velocity points down -Y.
// The sky and inertial velocities rotate counter to the station in this frame.
const {PI,sin,cos}=Math
export const spinRate=.003, radius=310, width=24
export const launch=420
export const turnIn=launch+620, turnOut=turnIn+PI*radius
export const dock=turnOut+620, landing=dock, touchdown=dock+60
export const ring=dock+launch, length=ring+PI*radius
export const distance=s=>s-Math.floor(s/length)*length

// Heading is clockwise, Three.js yaw is its negative. At the start of
// each straight the forward direction is either -Z (launch) or +Z (dock).
export function curvature(s){
  const p=distance(s)
  return (p>=turnIn&&p<turnOut)||p>=ring ? 1/radius : 0
}

export function sample(s){
  const p=distance(s)
  if(p<turnIn)return {x:0,y:0,z:launch-p,yaw:0,curvature:0}
  if(p<turnOut){
    const a=(p-turnIn)/radius
    return {x:radius*(1-cos(a)),y:0,z:-620-radius*sin(a),yaw:-a,curvature:1/radius}
  }
  if(p<ring)return {x:2*radius,y:0,z:p-dock,yaw:-PI,curvature:0}
  const a=(p-ring)/radius
  return {x:radius*(1+cos(a)),y:0,z:launch+radius*sin(a),yaw:-PI-a,curvature:1/radius}
}

// Reference is the guide line through the gate centres, not a constraint.
// Lateral offset is positive to the right. Elevation is above deck level.
export function reference(s){
  const p=distance(s)
  if(p<=launch||p>=touchdown)return {x:0,y:0}
  const u=(p-launch)/(touchdown-launch),h=sin(PI*u)
  return {x:9*sin(2*PI*u)*h*h,y:57*h*h+20*sin(2*PI*u)**2}
}
export const gates=[launch+400,(turnIn+turnOut)/2,dock-400].map(s=>({s,...reference(s),radius:25}))

// Keep the 60 m transitions and the existing entry from the docking deck.
// Unwind fully 12 m before the line so the last grid car, its rear tyres
// and the deck triangles behind it all sit on the level part of the road.
export function bank(s){
  const p=distance(s)
  const t=Math.max(0,Math.min(1,(p-ring+30)/60,(length-p-12)/60))
  return PI/18*t*t*(3-2*t)
}

// Inverse of the flight ribbon only. The two tangencies at z=-620 keep
// both position and tangent continuous between the straights and the arc.
export function locate(x,z){
  if(z>=-620)return x<radius ? {s:launch-z,x} : {s:dock+z,x:2*radius-x}
  return {
    s:turnIn+radius*Math.atan2(-620-z,radius-x),
    x:radius-Math.hypot(radius-x,z+620)
  }
}

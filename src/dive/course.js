// Distances follow the horizontal centre line. Both routes share a timing
// coordinate, so a car in the lower channel has to travel farther to keep up.
const {PI,cos,sin,atan,min,max}=Math
export const width=19,launch=430,split=665,merge=1275,landing=1510,hairpin=1685
export const ramp=120,quay=10,lip=-3.5,seaLevel=0
const bend=.7,arc=220,diagonal=270
const exit=hairpin+75*PI,left=exit+300,endLeft=left+arc*bend
const right=endLeft+diagonal,endRight=right+arc*bend
const cut=arc*(1-cos(bend)),reach=arc*sin(bend)
const pier=150+2*cut+diagonal*sin(bend)
export const returnTurn=endRight+hairpin-300-2*reach-diagonal*cos(bend)
export const length=returnTurn+PI*pier/2
export const distance=s=>s-length*Math.floor(s/length)

export function curvature(s){
  const p=distance(s)
  if(p<hairpin)return 0
  if(p<exit)return 1/75
  if(p>=left&&p<endLeft)return -1/arc
  if(p>=right&&p<endRight)return 1/arc
  return p<returnTurn ? 0 : 2/pier
}

const clamp=t=>max(0,min(1,t))
const ease=t=>t*t*(3-2*t)
// Each slipway starts level, ending at the same tangent as the dive
// guide. World y=0 is the waterline. The main station stands 10 m above it.
const apron=t=>quay+(lip-quay)*t*t*(1.8-.8*t)
const grade=t=>(lip-quay)/ramp*t*(3.6-2.4*t)
let dry=0,submerged=1
for(let i=0;i<32;i++){
  const t=(dry+submerged)/2
  if(apron(t)>seaLevel)dry=t
  else submerged=t
}
export const waterIn=launch-ramp*(1-dry),waterOut=landing+launch-waterIn
const rampT=p=>clamp(1-max(launch-p,p-landing)/ramp)
export function slope(s,route=1){
  const p=distance(s)
  if(p<=launch)return grade(rampT(p))
  if(p>=landing)return -grade(rampT(p))
  const t=clamp(min(p-launch,landing-p)/(split-launch))
  const d=clamp(min(p-split,merge-p)/200)
  const tangent=(-18-lip)*6*t*(1-t)/(split-launch)+grade(1)*(1-t)*(1-3*t)
  return (p<(split+merge)/2?1:-1)*(tangent-(route===2?32*6*d*(1-d)/200:0))
}

export const gates=[
  {s:split,x:0,y:-18,radius:13},
  {s:(split+merge)/2,x:0,y:-18,radius:7,y2:-50,radius2:14},
  {s:merge,x:0,y:-18,radius:13}
]
export function reference(s,route=1){
  const p=distance(s)
  if(p<=launch||p>=landing)return {x:0,y:apron(rampT(p))}
  const t=clamp(min(p-launch,landing-p)/(split-launch))
  const drop=ease(clamp(min(p-split,merge-p)/200))
  const y=lip+(-18-lip)*ease(t)+(split-launch)*grade(1)*t*(1-t)**2
  return {x:0,y:route===2?y-32*drop:y}
}

// Yaw around +Y in Three.js. The road and the underwater timing plane
// share a common right axis (cos(yaw), 0, -sin(yaw)). Pass a route number
// to sample the deeper guide in the central section.
export function sample(s,route=1){
  const p=distance(s)
  let x=0,z=-p,y=quay,yaw=0,pitch=0
  if(p<hairpin){
    y=reference(p,route).y
    pitch=atan(slope(p,route))
  }else if(p<exit){
    const a=(p-hairpin)/75
    x=75*(1-cos(a)); z=-hairpin-75*sin(a); yaw=-a
  }else if(p<left){
    x=150; z=-hairpin+(p-exit); yaw=-PI
  }else if(p<endLeft){
    const a=(p-left)/arc
    x=150+arc*(1-cos(a)); z=300-hairpin+arc*sin(a); yaw=-PI+a
  }else if(p<right){
    x=150+cut+(p-endLeft)*sin(bend)
    z=300-hairpin+reach+(p-endLeft)*cos(bend); yaw=-PI+bend
  }else if(p<endRight){
    const a=(endRight-p)/arc
    x=pier-arc*(1-cos(a)); z=endRight-returnTurn-arc*sin(a); yaw=-PI+a
  }else if(p<returnTurn){
    x=pier; z=p-returnTurn; yaw=-PI
  }else{
    const a=(p-returnTurn)*2/pier
    x=pier*.5*(1+cos(a)); z=pier*.5*sin(a); yaw=-PI-a
  }
  return {x,y,z,yaw,pitch,curvature:curvature(p)}
}

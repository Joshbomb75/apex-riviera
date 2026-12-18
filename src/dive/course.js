// Distances follow the horizontal centre line. Both routes share timing
// planes, so the longer path through the current costs real metres.
const {PI,cos,sin,asin,atan,min,max,sqrt,floor,abs}=Math
export const width=19,launch=430,split=665
export const ramp=120,quay=10,lip=-3.5,seaLevel=0

// The dive bends left, right, then left between two fixed slipways.
// Prescribe the lateral component of the unit tangent over the turn.
// It integrates to a sin³ bow, with zero yaw and curvature at both ends.
const turnIn=535,straight=870,swing=.87
const side=u=>-swing*sin(2*u)*sin(u)
const north=u=>sqrt(1-side(u)**2)

// Integrate the other tangent component once, then scale the arc so its
// projection on -Z is exactly 870 m. Only a partial cell needs quadrature
// when sampling between stations. The parameter t is a fraction of arc length.
function advance(t,h){
  return h*(north(PI*t)+4*north(PI*(t+h/2))+north(PI*(t+h)))/6
}
const cells=1024,progress=new Float64Array(cells+1)
for(let i=0;i<cells;i++)progress[i+1]=progress[i]+advance(i/cells,1/cells)
const span=straight/progress[cells],turnOut=turnIn+span,extra=span-straight
function channel(s){
  const t=(s-turnIn)/span,u=PI*t,i=floor(t*cells)
  const x=-2*swing*span/(3*PI)*sin(u)**3
  const z=-turnIn-span*(progress[i]+advance(i/cells,t-i/cells))
  return {x,z,yaw:-asin(side(u))}
}

// Downstream stations shift by the extra distance through the bow.
// The paved return, including the first hairpin at Z=-1685, stays put.
const far=1685
export const merge=1275+extra,landing=1510+extra,hairpin=far+extra
const bend=.7,arc=220,diagonal=270
const exit=hairpin+75*PI,left=exit+300,endLeft=left+arc*bend
const right=endLeft+diagonal,endRight=right+arc*bend
const cut=arc*(1-cos(bend)),reach=arc*sin(bend)
const pier=150+2*cut+diagonal*sin(bend)
export const returnTurn=endRight+far-300-2*reach-diagonal*cos(bend)
export const length=returnTurn+PI*pier/2
export const distance=s=>s-length*floor(s/length)

export function curvature(s){
  const p=distance(s)
  if(p>=turnIn&&p<turnOut){
    const u=PI*((p-turnIn)/span)
    const derivative=-swing*(2*cos(2*u)*sin(u)+sin(2*u)*cos(u))
    return PI/span*derivative/north(u)
  }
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

const ice=9,current=-14
export const gates=[
  {s:split,x:0,y:-18,radius:13},
  {s:(split+merge)/2,x:ice,y:-18,radius:7,x2:current,y2:-50,radius2:14},
  {s:merge,x:0,y:-18,radius:13}
]
function elevation(p,route){
  if(p<=launch||p>=landing)return apron(rampT(p))
  const t=clamp(min(p-launch,landing-p)/(split-launch))
  const drop=ease(clamp(min(p-split,merge-p)/200))
  const y=lip+(-18-lip)*ease(t)+(split-launch)*grade(1)*t*(1-t)**2
  return route===2?y-32*drop:y
}

// Turn right early across the inside of the Ice Slot. The deeper line
// swings wider and carries more heading out of the turn. Both offsets and
// their derivatives vanish at the split and merge. dx and dy are per metre
// along the timing line, with x positive to the right and y positive up.
export function reference(s,route=1){
  const p=distance(s),y=elevation(p,route),dy=slope(p,route)
  if(p<=split||p>=merge)return {x:0,y,dx:0,dy}
  const u=PI*((p-split)/(merge-split))
  const gate=route===2?current:ice,lead=route===2?6:-5
  const bow=sin(u)**2,cross=sin(2*u),fade=(1+cos(u))/2
  const shift=cross*bow+fade*cross**2
  const rate=2*cos(2*u)*bow+cross**2+2*fade*sin(4*u)-.5*sin(u)*cross**2
  return {x:gate*bow+lead*shift,y,dx:PI/(merge-split)*(gate*cross+lead*rate),dy}
}

// Yaw around +Y in Three.js. The road and the underwater timing plane
// share a common right axis (cos(yaw), 0, -sin(yaw)). Pass a route number
// to sample the deeper guide in the central section.
export function sample(s,route=1){
  const p=distance(s)
  let x=0,z=-p,y=quay,yaw=0,pitch=0
  if(p<hairpin){
    if(p>=turnIn&&p<turnOut)({x,z,yaw}=channel(p))
    else if(p>=turnOut)z+=extra
    y=elevation(p,route)
    pitch=atan(slope(p,route))
  }else if(p<exit){
    const a=(p-hairpin)/75
    x=75*(1-cos(a)); z=-far-75*sin(a); yaw=-a
  }else if(p<left){
    x=150; z=-far+(p-exit); yaw=-PI
  }else if(p<endLeft){
    const a=(p-left)/arc
    x=150+arc*(1-cos(a)); z=300-far+arc*sin(a); yaw=-PI+a
  }else if(p<right){
    x=150+cut+(p-endLeft)*sin(bend)
    z=300-far+reach+(p-endLeft)*cos(bend); yaw=-PI+bend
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

// Project onto the nearest timing plane in the driving corridor. A coarse
// search separates opposite straights. Each Newton step then removes the
// along-track error using the actual length scale at that lane offset.
const seeds=[]
for(let s=0;s<length;s+=20){
  const {x,z}=sample(s)
  seeds.push({s,x,z})
}
export function locate(x,z){
  let s=0,best=Infinity
  for(const b of seeds){
    const d=(x-b.x)**2+(z-b.z)**2
    if(d<best){best=d;s=b.s}
  }
  for(let i=0;;i++){
    const f=sample(s),cs=cos(f.yaw),sn=sin(f.yaw)
    const along=(f.x-x)*sn+(f.z-z)*cs
    const offset=(x-f.x)*cs-(z-f.z)*sn
    if(abs(along)<1e-10||i===5)return {s:distance(s),x:offset}
    s+=along/max(.25,1-f.curvature*offset)
  }
}

// The driving ribbon and flight corridor share one metre scale. Distances
// always increase through the gap, even while a car is above the deck.
import {lip} from './path.js'
import {canyonReturn} from './ridge.js'

const {sin, cos, atan, PI} = Math
export const radius = 110, width = 20
export const launch = 360, landing = 980, touchdown = 1040, cutoff = touchdown + 110
export const north = 1400
const ridge = canyonReturn(north,radius,launch)
export const {south, length} = ridge
const slope = 6 / 59
export const distance = s => s - Math.floor(s / length) * length

export function rampAngle(s) {
  const p = distance(s)
  if (p>=north) return ridge.grade(p)
  const d = launch - p
  return d >= 0 && d < 59 ? atan(slope * (1 - d / 59)) : 0
}

// Desired flight line only. The roll and elevator servos can follow it,
// but the rendered car always uses its integrated position and attitude.
export function reference(s) {
  const p = distance(s)
  if (p <= launch) return {x:0, y:lip(launch - p)}
  if (p >= touchdown) return {x:0, y:0}
  const u = (p - launch) / (touchdown - launch)
  const v = Math.min(1, (p - launch) / (landing - launch))
  // Hermite curve with an exact ramp tangent and shallow final descent.
  const y = 3 * (1 - u*u*(3 - 2*u)) + 8 * sin(PI*u)**2 +
    (touchdown - launch) * u * (1-u) * (slope * (1-u) + .028 * u)
  return {x:v<1 ? 16 * sin(2*PI*v) * sin(PI*v) : 0, y}
}

export const gates = [550, 780].map(s => ({s, ...reference(s), radius:14}))

export function curvature(s) {
  return ridge.curvature(distance(s))
}

// Three.js convention, forward is local -Z. Positive lateral displacement
// adds (cos(yaw), 0, -sin(yaw)) times the offset to this centre point.
export function sample(s) {
  const p = distance(s)
  if (p < north) return {x:0, y:p < landing ? reference(p).y : 0, z:launch-p, yaw:0, curvature:0}
  return ridge.sample(p)
}

// Course definitions are immutable in use. A live run, replay and results
// screen may coexist, so no global state is changed when selecting a course.
const hairpin=(start,radius,dir)=>({start,radius,dir,end:start+PI*radius})
const canyon={
  id:'canyon',name:'Canyon Flight',dir:1,length,width,launch,landing,touchdown,cutoff,
  gates,reference,north,south,radius,distance,sample,curvature,rampAngle,
  lip,ramp:59,turns:ridge.turns, bridge:ridge.bridge
}

function makeFjord(){
  const launch=480, landing=1440, touchdown=1515, cutoff=touchdown+110, ramp=79, rise=5.2
  const lip=z=>rise*Math.max(0,1-z/ramp)**2
  const slope=rise*2/ramp
  // A broad left sweeper, reverse curves on the viaduct, then a tighter
  // left hairpin. Both curves are tangent to the two straight bridge spans.
  const radius=140, tail=94, north=1900
  const first=hairpin(north,radius,-1)
  const dx=2*(radius-tail), dz=356
  const bow=(dx*dx+dz*dz)/(4*dx), angle=2*atan(dx/dz)
  const part=bow*angle
  const entry=first.end+768, exit=entry+2*part
  const south=exit+296+launch+85, last=hairpin(south,tail,-1)
  const length=last.end+85
  const turns=[first,{start:entry,end:entry+part,radius:bow,dir:-1},
    {start:entry+part,end:exit,radius:bow,dir:1},last]
  const distance=s=>s-Math.floor(s/length)*length
  function rampAngle(s){
    const z=launch-distance(s)
    return z>=0 && z<ramp ? atan(slope*(1-z/ramp)) : 0
  }
  function reference(s){
    const p=distance(s)
    if(p<=launch)return {x:0,y:lip(launch-p)}
    if(p>=touchdown)return {x:0,y:0}
    const u=(p-launch)/(touchdown-launch)
    const v=Math.min(1,(p-launch)/(landing-launch))
    const y=rise*(1-u*u*(3-2*u))+9*sin(PI*u)**2+
      (touchdown-launch)*u*(1-u)*(slope*(1-u)+.038*u)
    const x=v===1?0:-14*sin(3*PI*v)*sin(PI*v)*(1+.5*cos(PI*v)**2)
    return {x,y}
  }
  const gates=[674,960,1218].map(s=>({s,...reference(s),radius:14}))
  function curvature(s){
    const p=distance(s)
    for(const t of turns)if(p>=t.start&&p<t.end)return t.dir/t.radius
    return 0
  }
  function sample(s){
    const p=distance(s)
    if(p<north)return {x:0,y:p<landing?reference(p).y:0,z:launch-p,yaw:0,curvature:0}
    let x=0,z=launch-north,yaw=0,from=north
    for(const t of turns){
      const ds=Math.min(p,t.start)-from
      x-=sin(yaw)*ds
      z-=cos(yaw)*ds
      if(p<t.start)break
      const r=t.dir*t.radius
      const end=yaw-(Math.min(p,t.end)-t.start)/r
      x+=r*(cos(yaw)-cos(end))
      z+=r*(sin(end)-sin(yaw))
      yaw=end
      if(p<t.end)break
      from=t.end
      if(t===last)z-=p-from
    }
    return {x,y:0,z,yaw,curvature:curvature(p)}
  }
  return {id:'fjord',name:'Frostfjord',dir:-1,length,width,launch,landing,touchdown,cutoff,
    gates,reference,north,south,radius,distance,sample,curvature,rampAngle,lip,ramp,turns}
}
const fjord=makeFjord()
export function flightCourse(id){
  return id==='fjord'?fjord:canyon
}

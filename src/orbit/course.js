import {ribbon,project} from './geometry.js'

// The station rotates about (radius, launch) in the inertial XZ plane.
// The launch and docking straights face -Z and +Z respectively.
const {PI,sin,cos,min}=Math
export const spinRate=.003, radius=310, width=24
export const launch=420
const route=ribbon(launch)
route.straight(launch)

// Open right off the launch straight. Gate one is on the long left,
// with 391 m to choose a line into the rising orbital arc.
route.straight(439)
route.turn(340,18)
route.straight(82)
route.turn(-337,-74)
route.straight(391)
export const turnIn=route.s
// Split the 228° right at gate two for a unique inverse on each half.
// This radius lands the last two bends tangent to the dock at X=620.
const outer=338.82062967507653
route.turn(outer,114)
const crest=route.s
route.turn(outer,114)

// Reverse the turn twice on descent, then leave 871 m to line up.
route.straight(72)
route.turn(-335,-60)
route.straight(88)
route.turn(338,68)
export const turnOut=route.s
route.straight(-route.z)
export const dock=route.s, landing=dock, touchdown=dock+60
const flight=route.sections.slice(1)
export const locate=(x,z)=>project(flight,x,z)

// Adjacent arcs with the same signed radius are one continuous turn.
function bends(sections){
  const turns=[]
  for(const {start,end,radius} of sections){
    if(!radius)continue
    const last=turns.at(-1)
    if(last?.end===start&&last.radius===radius)last.end=end
    else turns.push({start,end,radius})
  }
  return turns
}
export const flightBends=bends(flight)

// Leave room to brake after the last coil. Switch sides between the
// left and the sweeping right, then cross the station on a diagonal.
// Size that straight so the final right exits at x=0, facing the grid.
route.straight(434)
export const ring=route.s
route.turn(-175,-27)
route.straight(78)
route.turn(212,146)
const exitRadius=155
const exitX=exitRadius*(1-cos(route.angle))
route.straight((exitX-route.x)/sin(route.angle))
route.turn(exitRadius,61)
route.straight(route.z-launch)
export const length=route.s
export const stationBends=bends(route.sections.filter(b=>b.start>=ring))

export const distance=s=>s-Math.floor(s/length)*length
export const sample=s=>route.sample(distance(s))
export const curvature=s=>route.curvature(distance(s))

const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)

// The guide passes through the ring centres. Keep the first climb and
// the final descent tangent to the deck, with positive X to the right.
export function reference(s){
  const p=distance(s)
  if(p<=launch||p>=touchdown)return {x:0,y:0}
  const u=PI*(p-launch)/(touchdown-launch)
  return {
    x:-7*sin(3*u)*ease(min(p-launch,touchdown-p)/450),
    y:116*sin(u)**2+24*sin(2*u)**2+4*sin(u)**2*sin(2*u)
  }
}
export const gates=[launch+791,crest,dock-532].map(s=>({s,...reference(s),radius:25}))

// Use a shorter ramp on the 82 m left so it still reaches its full bank.
// The last ramp ends 93 m before the stripe. All five grid slots are flat.
export function bank(s){
  const p=distance(s)
  let amount=0
  for(const b of stationBends){
    const half=b.start===ring?36:48
    amount+=Math.sign(b.radius)*ease((min(p-b.start,b.end-p)+half)/(2*half))
  }
  return PI/18*amount
}

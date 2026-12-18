import {collisionImpulse} from '../physics.js'
import {distance,dock,touchdown} from './course.js'

// Limits in the rotating deck frame, in metres, seconds and radians.
// The pilot display, Cues and capture solver use the same tests.
const {abs}=Math
// Reference pace for assisted final approaches and AI pilots only.
export const dockSpeed=52
export const railSpacing=4.5
// Account for drift over the first 140 ms, while the field ramps up.
const approachX=c=>c.x-.14*c.vx
export const dockLimits={
  minSpeed:20,maxOffset:8,maxDrift:8,maxHeading:.26,
  minHeight:-.7,maxHeight:7,maxVertical:7,window:10
}

// The first coils and the three rings stay fixed. Use more of the straight
// at racing speed so even a late capture has about a second to settle.
// At lock, record the pace used to size the capture zone. If a rail
// is more than five metres across, allow 1.35 s for the longer pull.
// Only the length changes. The magnets never add forward speed.
export const coilLength=132
export function capturePace(c,rail){
  if(abs(approachX(c)-rail)<=5)return c.vz
  return (distance(c.s)-dock+1.35*c.vz)/1.15
}
// A rear strike can extend the pull but must never shorten the descent.
export function captureEnd(c){
  const entry=c.capture?c.targetSpeed??0:0
  return Math.max(touchdown,dock+Math.min(coilLength,1.15*Math.max(entry,c.vz)))
}

// The inbound deck faces +Z, so positive world X is drift to the left.
// Report one cause using the same component limits as the instruments.
export function dockIssue(c){
  const d=dockLimits
  if(c.vz<d.minSpeed)return 'Too slow'
  if(abs(c.vx)>d.maxDrift)return c.vx>0?'Drifting left':'Drifting right'
  if(abs(c.x)>d.maxOffset)return c.x<0?'Left of deck':'Right of deck'
  if(c.y>d.maxHeight)return 'Too high'
  if(c.y<d.minHeight)return 'Too low'
  if(abs(c.vertical)>d.maxVertical)return c.vertical<0?'Descending too fast':'Climbing too fast'
  if(abs(c.heading)>d.maxHeading)return c.heading<0?'Nose left':'Nose right'
  return ''
}

// Leave a narrow opportunity to correct drift or add thrust. There
// is no magnetic force until the pilot actually meets every capture limit.
export function borderline(c){
  const d=dockLimits
  return c.vz>=d.minSpeed-4 &&
    abs(c.vx)<=d.maxDrift+2 && abs(c.x)<=d.maxOffset+1.5 &&
    c.y>=d.minHeight && c.y<=d.maxHeight+1.5 &&
    abs(c.vertical)<=d.maxVertical+2 && abs(c.heading)<=d.maxHeading+.07
}

// The coils have three guides 4.5 m apart. Predict which incoming
// neighbours will be alongside on the way to wheel contact, including
// a faster car arriving behind. Leave one slot for each side. Never
// move a pilot from an already latched rail to accommodate a newcomer.
export function captureRail(c,{cars,attitude,road}){
  const taken=[]
  const approach=approachX(c)
  const time=(captureEnd(c)-distance(c.s))/c.vz
  let left=0,right=0
  for(const b of cars){
    if(b===c||b.ghost||c.ghost||b.finishTime!==null||b.gates!==c.gates)continue
    const speed=b.air?b.vz:b.speed*Math.cos(road.cars[b.id].heading)
    const gap=distance(b.s)-distance(c.s)
    const end=gap+(speed-c.vz)*time
    if(Math.min(gap,end)>7||Math.max(gap,end)<-7)continue
    if(b.capture||!b.air){
      taken.push(b.capture?attitude[b.id].rail:b.x)
    }else{
      const across=approachX(b)
      if(across<approach||across===approach&&b.id<c.id)left++
      else right++
    }
  }
  // Spread unusually wide packs into the gaps between the three
  // guides. Assign each arrival only once, preserving lateral order.
  const count=Math.max(3,1+left+right+taken.length)
  const rails=Array.from({length:count},(_,i)=>railSpacing*(2*i/(count-1)-1))
  const nearest=x=>(a,b)=>abs(a-x)<abs(b-x)?a:b
  for(const x of taken){
    const slot=rails.indexOf(rails.reduce(nearest(x)))
    rails.splice(slot,1)
  }
  return rails.slice(left,rails.length-right).reduce(nearest(approach))
}

// A rear hit can happen before the coils pull a closing pair apart.
// Use the deck footprint and the same equal-mass impulse as free flight.
// Resolve the smaller overlap, so a side swipe changes sideways drift
// without costing the pilot the speed of a head-on impact.
export function captureContact(a,b,gap,road){
  const across=b.x-a.x
  const width=2.03-abs(across),length=5.42-abs(gap)
  if(width<=0||length<=0||abs(a.y-b.y)>1.5)return
  const side=width<length
  const normal=Math.sign(side?across:gap)||1
  const separation=normal*(Math.min(width,length)+.012)*.5
  function velocity(c){
    if(c.air)return side?-c.vx:c.vz
    const d=road.cars[c.id]
    return c.speed*(side?Math.sin(d.heading):Math.cos(d.heading))
  }
  const closing=(velocity(a)-velocity(b))*normal
  function push(c,direction){
    if(side)c.x+=direction*separation
    else c.s+=direction*separation
    const delta=direction*.57*normal*Math.max(0,closing)
    c.impact=Math.max(c.impact,Math.min(1,closing/10))
    if(c.air){
      if(side)c.vx-=delta
      else c.vz+=delta
      c.speed=Math.hypot(c.vx,c.vz,c.capture?0:c.vertical)
    }else{
      const d=road.cars[c.id]
      d.s=c.s
      d.x=c.x
      d.impact=c.impact
      if(closing<=0)return
      collisionImpulse(d,side?0:delta,side?delta:0,0)
      c.speed=d.speed
    }
  }
  push(a,-1)
  push(b,1)
}

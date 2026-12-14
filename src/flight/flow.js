// Low-frequency wind follows position as well as simulation time, so two
// cars crossing the same shear layer experience related gusts. The ramps
// shelter the takeoff and flare. Return velocities in metres per second.
const {cos,sin,hypot,min,max,exp,abs}=Math
const clamp=(n,lo=0,hi=1)=>min(hi,max(lo,n))
export function airflow(c,race) {
  const {route,time,wet}=race
  const s=route.distance(c.s)-route.launch
  const envelope=clamp(s/78)*clamp((route.landing-route.launch-s)/142)
  const force=(route.id==='fjord'?5.4:3.2)*(wet?1.27:1)*envelope
  const phase=s*.016-time*.38
  const wind=force*(.74*sin(phase)+.44*cos(.039*s+time*.63))
  let up=force*(.23*cos(phase*.85)+.15*sin(.039*s-time*1.3))
  let wake=0,roll=0
  // A narrow column rises over the sun-facing rock. The tilted core
  // drifts with the crosswind. Air descends around its perimeter.
  const cold=route.id==='fjord'
  const dx=c.x-(cold?-8:9)-.09*c.y-4*sin(time*.43)
  const dz=s-(cold?312:177)
  const d2=(dx/19)**2+(dz/62)**2
  const strength=wet?.46:cold?1.1:2.7
  const thermal=strength*(1-d2)*exp(-.74*d2)*envelope
  // Short eddies on the lee side of the second outcrop buffet the
  // wings independently. Sampling at the same point is deterministic.
  const edge=(s-(cold?603:357))/55
  const shear=exp(-edge*edge)*force
  const eddy=.27*sin(.22*s+3*time+.05*c.y)+.17*cos(.44*s-.25*c.x-time)
  up+=thermal+shear*eddy
  roll=-.013*dx*thermal+.073*shear*sin(.31*s+.2*c.x+2*time)
  // A pair of trailing vortices. Project the follower into the leader's
  // banked wing frame. The core sinks, with opposite upwash outside.
  for(const front of race.cars){
    if(front===c||!front.air||front.ghost||c.ghost)continue
    const dz=route.distance(front.s)-route.distance(c.s)
    if(dz<=0||dz>91)continue
    const dx=c.x-front.x+sin(front.heading)*dz
    const dy=c.y-front.y+sin(front.climb)*dz+dz*.016
    const x=dx*cos(front.bank)+dy*sin(front.bank)
    const y=dy*cos(front.bank)-dx*sin(front.bank)
    if(abs(x)>12||abs(y)>9)continue
    const width=1.5+.025*dz
    const strength=exp(-dz/38)*clamp((91-dz)/22)*exp(-(y*y)/(width*width))
    wake=max(wake,strength*clamp((10-abs(x))/6))
    const left=(x+4)/width, right=(x-4)/width
    up+=strength*3.3*(right/(1+right*right)-left/(1+left*left))
    roll+=strength*(1/(1+right*right)-1/(1+left*left))
  }
  c.wind=wind+.39*shear*eddy
  c.wake=wake
  return {up:clamp(up,-4,4),roll:clamp(roll,-1,1)}
}

// Aircraft collision geometry in the straight flight corridor. Each pair
// uses a spanwise capsule for the wing and a longitudinal one for the car.
// The narrow-phase work runs only for close pairs. Ignore ghost recoveries.
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
const add=(a,b,t)=>({x:a.x+b.x*t,y:a.y+b.y*t,z:a.z+b.z*t})
const mag2=a=>dot(a,a)
function hull(c,z){
  const side=sin(c.heading),ahead=cos(c.heading),flat=cos(c.bank)
  const wing={x:flat*ahead,y:sin(c.bank),z:-flat*side}
  const nose={x:side*cos(c.pitch),y:sin(c.pitch),z:ahead*cos(c.pitch)}
  const center={x:c.x,y:c.y+.61,z}
  const capsule=(p,axis,len,r)=>({p:add(p,axis,-len),d:add({x:0,y:0,z:0},axis,len*2),r})
  const root=add({...center,y:c.y+.93},nose,-.32)
  return [capsule(center,nose,1.72,.9),capsule(root,wing,4.38,.26)]
}
function overlap(a,b){
  const ab=add(a.p,b.p,-1)
  const u=dot(a.d,b.d),v=dot(a.d,ab),w=dot(b.d,ab)
  const aa=mag2(a.d),bb=mag2(b.d),den=aa*bb-u*u
  let s=den<1e-7?0:clamp((u*w-bb*v)/den)
  const t=clamp((u*s+w)/bb)
  s=clamp((u*t-v)/aa)
  const diff=add(add(ab,a.d,s),b.d,-t)
  const dist=hypot(diff.x,diff.y,diff.z)
  const depth=a.r+b.r-dist
  return depth>0?{depth,diff,dist}:null
}
function velocity(c){
  const speed=c.speed*cos(c.climb)
  return {x:speed*sin(c.heading),y:c.vertical,z:speed*cos(c.heading)}
}
function impulse(c,v,n,push,force,correction){
  if(!c.air)return
  const next=add(v,n,push)
  const horizontal=hypot(next.x,next.z)
  c.speed=min(105,hypot(horizontal,next.y))
  c.heading=Math.atan2(next.x,next.z)
  c.climb=Math.atan2(next.y,horizontal)
  c.vertical=c.speed*sin(c.climb)
  // Leave the scoring station untouched. Separate laterally/vertically
  // and let the changed forward velocities resolve nose-to-tail overlap.
  c.x+=n.x*correction
  c.y+=n.y*correction
  c.bank=clamp(c.bank-.14*n.x*force,-1.22,1.22)
  c.impact=max(c.impact,force)
}
export function airContact(a,b,ds){
  if(a.ghost||b.ghost||abs(ds)>8||abs(a.x-b.x)>10||abs(a.y-b.y)>10)return false
  const left=hull(a,0),right=hull(b,ds)
  let best=null
  for(const x of left)for(const y of right){
    const hit=overlap(x,y)
    if(hit&&(!best||hit.depth>best.depth))best=hit
  }
  if(!best)return false
  const {diff,dist,depth}=best
  const va=velocity(a),vb=velocity(b)
  // Collinear overlapping segments have zero closest-point distance.
  // Use the centre line to separate them, including tip-to-tip impacts.
  const d=dist>.001?diff:{x:a.x-b.x,y:a.y-b.y,z:-ds}
  const size=hypot(d.x,d.y,d.z)
  const n=size?{x:d.x/size,y:d.y/size,z:d.z/size}:{x:1,y:0,z:0}
  const approach=dot(add(vb,va,-1),n)
  const push=clamp(1.17*approach+depth*5,0,18)/(a.air&&b.air?2:1)
  const force=clamp(push/6)
  const correction=min(.18,.52*depth)
  impulse(a,va,n,push,force,correction)
  impulse(b,vb,{x:-n.x,y:-n.y,z:-n.z},push,force,correction)
  return true
}

// A finite-width deck only shelters a wing directly above it. Scale
// induced drag with height above the strip in units of wing span.
export function groundEffect(c,route) {
  const edge=route.distance(c.s)-route.landing
  const covered=clamp(edge/7)*clamp((route.width*.5-abs(c.x))/4.6)
  return covered/(1+(max(0,c.y+.8)/1.76)**2)
}

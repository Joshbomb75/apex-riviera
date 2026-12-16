import {MathUtils,Vector3} from 'three'
import {shot,finishLength} from './film.js'

const {abs,min,max,sin,cos,atan,tan,hypot,PI}=Math
const {smoothstep}=MathUtils
const stripe=4.2

// The live clock stops on the first tick over the line. Run down from
// quarter speed to about one eighth as the nose arrives. Let the wheels
// clear the stripe in the last 130 ms of *picture*, never in the results.
function sample(clip,t,parked){
  const d=t-stripe,offset=.128*d-.017*d*d
  const frame=clip.at(clip.end+offset)
  const over=max(0,offset)
  for(const c of frame.cars){
    // On transforming circuits the simulation parks each rival as it
    // finishes. Continue close finishers through the take on the same
    // line instead of letting the leader vanish in front of the player.
    const stop=parked[c.id]
    if(stop&&frame.time>=stop.at-1/30){
      // The parked sample includes the fraction of the last physics
      // tick beyond the stripe. Anchor at the actual crossing time,
      // including the last 30 Hz interval that brackets the stop.
      c.s=stop.line+(frame.time+over-stop.at)*stop.speed
      c.spin=stop.spin+(c.s-stop.s)/.36
      c.finishTime=null
      continue
    }
    if(c.air||!over)continue
    const travel=c.speed*over
    c.s+=travel
    c.spin+=travel/.36
    if(c.spinFL!==undefined){
      for(const wheel of ['FL','FR','RL','RR'])c['spin'+wheel]+=over*c['omega'+wheel]
    }
  }
  frame.time+=over
  return frame
}

// The road ribbon supplies a banked basis. The return bends at Earthrise
// and Borealis supply yaw and a local deck height instead.
function point(track,s,x,h){
  const f=track.sample(s)
  if(f.pos)return f.pos.addScaledVector(f.right,x).addScaledVector(f.up,h)
  const tilt=track.bank?.(s)??0
  return new Vector3(f.x+x*cos(tilt)*cos(f.yaw),f.y-x*sin(tilt)+h,f.z-x*cos(tilt)*sin(f.yaw))
}

function lens(track,p,plan,t){
  const [rail,height,z,,aim,,angle]=shot('finish',t)
  const wide=smoothstep(t,1.95,4.95)
  const target=point(track,p.s,p.x,aim)
  if(plan.chase){
    // Aim down the track even during a spin. Stay above a tailgating
    // car and on the player's side of the pit wall.
    const back=7.2+2*wide
    const eye=point(track,p.s-back,p.x,3.75+1.34*wide)
    return {eye,target,angle:47+6*wide}
  }
  const x=plan.side*rail
  // On wider decks a rival can be *outside* the camera rail. Draw
  // ahead of both cars when they use opposite edges of the straight.
  const spread=max(0,abs(plan.across)-7)
  const lead=-z+wide*(max(0,plan.gap-3)+spread)
  const eye=point(track,p.s+lead,x,height)
  // Compensate for a driver on the far side without zooming on steering
  // corrections. Give the closest finisher some of the frame at the flag.
  const scale=hypot(rail,z)/hypot(x-plan.lane,z)
  const lens=angle*scale+wide*(plan.extra+1.5*spread)
  if(plan.extra){
    const rival=point(track,p.s+plan.gap,p.x+plan.across,aim)
    const a=eye.distanceTo(target),b=eye.distanceTo(rival)
    target.lerp(rival,.9*wide*a/(a+b))
  }
  return {eye,target,angle:lens}
}

// Intersect the finite eye-to-subject segment with the other car's
// oriented footprint, including both wings. Allow some clearance for
// motion between preflight samples, near-plane clipping and a banked deck.
function blocked(track,cars,plan,t){
  const p=cars[0]
  if(p.pitting||abs(p.x)>track.width*.5-1.35||abs(p.x-plan.side*7.48)<4)return 'wall'
  const {eye}=lens(track,p,plan,t)
  for(const c of cars){
    if(c===p||c.finishTime!=null||c.air)continue
    const gap=c.s-p.s
    if(abs(gap-Math.round(gap/track.length)*track.length)>32)continue
    const f=track.sample(c.s)
    const yaw=(f.pos?Math.atan2(-f.forward.x,-f.forward.z):f.yaw)-(c.yaw??c.heading??0)
    const centre=point(track,c.s,c.x,0)
    const local=v=>{
      const dx=v.x-centre.x,dz=v.z-centre.z
      return [dx*cos(yaw)-dz*sin(yaw),v.y-centre.y,dz*cos(yaw)+dx*sin(yaw)]
    }
    const from=local(eye)
    for(const offset of [-1.5,0,1.8]){
      const to=local(point(track,p.s+offset,p.x,.63))
      let enter=0,exit=1
      for(const [axis,r] of [1.36,1.65,3.05].entries()){
        const a=from[axis],d=to[axis]-a
        if(abs(d)<1e-6){
          if(abs(a)>r)exit=-1
        }else{
          const near=(-r-a)/d,far=(r-a)/d
          enter=max(enter,min(near,far))
          exit=min(exit,max(near,far))
        }
      }
      if(enter<=exit)return 'traffic'
    }
  }
}

// Decide once against the actual recording. A momentary obstruction must
// not cause a mid-take cut, nor a different camera at 30 and 60 Hz.
function planFinish(track,clip,parked){
  const {cars}=sample(clip,stripe,parked)
  const p=cars[0],lane=p.x
  const plan={side:lane>0?-1:1,lane,gap:0,across:0,extra:0}
  let nearest=15
  for(const c of cars){
    if(c===p||c.finishTime!=null||c.air)continue
    const gap=c.s-p.s,across=c.x-p.x
    const distance=hypot(gap,across)
    if(distance>=nearest)continue
    nearest=distance
    Object.assign(plan,{gap,across,extra:min(22,4+distance*1.4)})
  }
  // If two cars run door to door choose the player's side.
  if(plan.across&&abs(lane)<3)plan.side=plan.across>0?-1:1
  for(let i=0;i<=40;i++){
    const time=i*finishLength/40
    plan.chase=blocked(track,sample(clip,time,parked).cars,plan,time)
    if(plan.chase)break
  }
  return plan
}

export function finishFrame(track,clip,film){
  if(!film.plan){
    film.parked=clip.at(clip.end).cars.map(c=>{
      if(!c.id||c.finishTime==null||clip.end-c.finishTime>1.1)return null
      const line=Math.round(c.s/track.length)*track.length
      return {line,s:c.s,spin:c.spin,speed:c.speed,at:c.finishTime}
    })
    film.plan=planFinish(track,clip,film.parked)
  }
  return sample(clip,film.time,film.parked)
}

export function finishCamera(camera,track,race,film){
  const p=race.cars[0]
  const plan=film.plan??{chase:true}
  const {eye,target,angle}=lens(track,p,plan,film.time)
  camera.position.copy(eye)
  camera.up.set(0,1,0)
  camera.lookAt(target)
  // Leave room for the front wing on narrower displays.
  camera.fov=360/PI*atan(tan(angle*PI/360)*max(1,1.7/camera.aspect))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

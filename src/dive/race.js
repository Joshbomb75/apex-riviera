import {driverTurn,brakeHelp} from '../drivingAssist.js'
// Borealis Sound. Contact with a slipway uses the normal four-tyre model.
// Between the slipways the car can move on three independent axes. World
// +Y is up. -vz points along the horizontal tangent and vx across it.
import {
  groundReverse,groundFields,drivingInput,prepareGround,engageGround,
  groundContacts,clearGround,assistedTurn,behindOnGround
} from '../flight/ground.js'
import {approachMode,approachBlend} from '../flight/approach.js'
import {resistance,buoyancy,wakeAt} from './hydrodynamics.js'
import {Race} from '../physics.js'
import {eventSize} from '../field.js'
import {resetTyres,wheelbase,wrap} from '../tyres.js'
import {transmission} from '../transmission.js'
import {prepareRide,suspension} from '../suspension.js'
import {
  width,length,curvature,distance,slope,reference,launch,landing,split,merge,
  gates,sample,hairpin,quay,lip,waterIn,waterOut,returnTurn
} from './course.js'

const {min,max,abs,sin,cos,atan,atan2,hypot,sqrt,exp,PI,sign}=Math
const clamp=(x,low=0,high=1)=>max(low,min(x,high))
const ease=t=>clamp(t)**2*(3-2*clamp(t))
const approach=(v,target,k,dt)=>v+(target-v)*(1-exp(-k*dt))
const track={length,width,curvature}

const pace=[1,.982,.953,1.006,.968]
const g=9.81,seal=104,lane=id=>id?(id%2?-4:4):0
const roadSlope=slope(landing)
const deep=s=>ease(min(s-split,merge-s)/200)
export const waterReverseLimit=4 // m/s along the channel
const reverseEnd=launch+2,midRetry=gates[1].s+30

function car(id){
  return {
    id,s:id*13,x:lane(id),y:quay,speed:0,heading:0,pitch:0,bank:0,
    spin:0,wheelOmega:0,impeller:0,steer:0,brake:0,throttle:0,gear:1,exhaust:false,manual:false,shiftDenied:0,reverseReady:false,limiter:false,stopReverse:false,rpm:.26,ride:0,shock:0,
    slip:0,latG:0,longG:0,impact:0,impactSide:0,scrape:0,air:false,deploy:0,stall:false,
    vertical:0,climb:0,alpha:0,ghost:0,resets:0,gates:0,finishTime:null,
    lap:1,aided:false,canopy:0,jets:0,capture:false,thrust:0,reverse:0,
    waterReverse:false,reverseHeld:false,retryFork:false,
    jetX:0,jetY:0,drift:0,targetSpeed:97,vx:0,vz:0,
    route:0,selection:0,turbulence:0,depth:0,targetDepth:0,covers:0,fins:0,current:0,wetTyres:0,wetScrub:0
  }
}

// Track a free wheel independently of the vehicle. Water drag dissipates
// the initial rotation and the brake holds it until slipway contact.
function roll(c,dt,grounded){
  const initial=c.wheelOmega
  c.wheelOmega=grounded?approach(initial,(c.gear===-1?-1:1)*c.speed/.36,36,dt):
    max(0,(initial+2)*exp(-14*dt)-2)
  c.spin=(c.spin+.5*(initial+c.wheelOmega)*dt)%(2*PI)
}

// Estimate where drag will arrest vertical motion if the fins go neutral.
// The recommendation is deliberately discrete for a keyboard and paddles.
// It has no authority over the car in Direct mode.
export function diveCue(c){
  if(!c.air)return {steer:sign(curvature(c.s+.12*c.speed)),pitch:0,brake:c.speed>c.targetSpeed+1}
  if(c.capture)return {steer:0,pitch:0,brake:false}
  const s=distance(c.s)
  // Project the next part of the chosen channel on the current right
  // axis. An offset alone would tell the driver nothing about bends.
  const ahead=min(landing,s-.72*c.vz/(1-curvature(s)*c.x))
  const target=reference(ahead,c.route)
  const aim=target.y-c.y-c.vertical*.57
  const here=sample(s),there=sample(ahead)
  const aimX=(there.x-here.x)*cos(here.yaw)-(there.z-here.z)*sin(here.yaw)+
    target.x*cos(there.yaw-here.yaw)
  const lateral=c.x+.7*c.vx-aimX
  // Keep the choice at gate one intentional. A late depth correction
  // inside the clear aperture could otherwise cue an unwanted branch.
  const choosing=!c.gates&&s>split-44&&s<split&&abs(c.y-gates[0].y)<5
  return {pitch:!choosing&&abs(aim)>1.9?sign(aim):0,
    steer:abs(lateral)>1.6?-sign(lateral):0,brake:false}
}

function equip(c,p){
  const entering=p<=launch
  const t=entering?p-seal:waterOut+180-p
  c.canopy=ease(t/(entering?121:76))
  c.covers=ease((t-(entering?90:70))/(entering?126:96))
  c.jets=c.deploy=ease((t-(entering?169:63))/(entering?122:107))
  c.fins=ease((t-(entering?252:105))/(entering?74:98))
}

// Use independent damped fins. Guidance can trim a lateral lane and a
// depth profile, while Direct has only the driver's commands, drag and
// the slight positive buoyancy of the sealed cockpit.
function fins(c,p,input,dt,offset,wakeX,wakeY,guide){
  const v=-c.vz,bot=!!c.id,steer=bot?0:input.steer,pitch=bot?0:input.pitch
  let ax,ay
  if(c.aided||c.capture||guide){
    // Feed forward the turn of the common frame and the change in
    // slope of this lane. Correct errors independently on each axis.
    const back=reference(p-2,c.route),ref=reference(p,c.route),ahead=reference(p+2,c.route)
    const a=back.y,b=ref.y,d=ahead.y
    const k=curvature(p),rate=v/(1-k*c.x)
    const feed=(ahead.x+back.x-2*ref.x)*.25*rate**2+ref.dx*c.longG*g
    const side=ref.dx*rate
    const slope=(d-a)/4,curve=(d+a-2*b)/4
    const trim=c.capture?0:pitch*min(2.6,max(0,-b-2.5))
    ax=rate*k*v+feed+5.6*(offset-c.x)+4.7*(side-c.vx)
    ay=curve*rate*rate+slope*c.longG*g+4.7*(rate*slope-c.vertical)+5.6*(b+trim-c.y)
    if(c.capture&&v>8){
      // Intercept the lip with matching height and vertical velocity.
      // Use the initial acceleration of a cubic Hermite segment over the
      // time remaining, then update the estimate as the driver pedals.
      const h=max(dt,(landing-p)/v),exitV=v*roadSlope
      ay=6*(lip-c.y)/(h*h)-(4*c.vertical+2*exitV)/h
    }
  }
  if(!c.aided&&!c.capture){
    // Preserve strong lateral damping for stops and reverse. At speed
    // the fins need enough authority for the tighter inside turn.
    const damping=2.24-1.04*ease(abs(v)/24)
    const side=24*steer-(damping+.032*abs(c.vx))*c.vx
    const up=27*pitch+buoyancy(c.y)-(1.49+.028*abs(c.vertical))*c.vertical
    ax=guide?side+guide.x*(ax-side):side
    ay=guide?up+guide.y*(ay-up):up
  }
  // At manoeuvring speed use the fins to hold station. The driver
  // retains both steering and depth control in Direct.
  if(!bot&&!c.aided&&(c.waterReverse||c.reverseHeld||c.reverseReady)){
    ax=4*(2.5*steer-c.vx)
    ay=4*(3*pitch-c.vertical)
  }
  // Auto-trim counters steady buoyancy, but a jet crossing can still
  // buffet the car. Blend the disturbance out as the ramp takes over.
  const wakeForce=4.3*ease((landing-54-p)/26)
  ax+=wakeForce*wakeX
  ay+=wakeForce*wakeY
  ax=clamp(ax,-24,24)
  ay=clamp(ay,-28,28)
  c.vx+=dt*ax
  c.vertical+=dt*ay
  const authority=c.aided||c.capture?1:guide?.x??0
  c.jetX=steer+authority*(ax/24-steer)
  c.jetY=clamp(ay/27,-1,1)
  c.latG=ax/g
}

function clearReverse(c){
  c.waterReverse=c.reverseHeld=c.reverseReady=false
}

// Leave the last road gear alone. Only a second brake press by the
// driver can engage reverse thrust, in either gearbox mode.
function selectJets(c,input){
  if(c.capture||input.throttle>.08||-c.vz>.25){
    clearReverse(c)
    return
  }
  if(c.waterReverse)return
  // The first press must settle all three axes before arming. Once
  // stopped, let the driver aim the fins before squeezing the brake
  // again. A push along the channel still cancels the gesture.
  if(c.vz!==0){
    clearReverse(c)
    return
  }
  if(input.brake>.25&&c.reverseReady){
    c.waterReverse=true
    c.reverseReady=false
  }else if(input.brake<.08&&c.reverseHeld){
    c.reverseHeld=false
    c.reverseReady=true
  }
}

export function waterReverseCue(c){
  if(!c.air||c.capture)return
  if(c.waterReverse||c.vz>0){
    if(distance(c.s)<reverseEnd+3)return {label:'Reverse limit',guide:'Slipway behind',warn:true}
    return {label:'Waterjet reverse',guide:'Throttle for forward'}
  }
  if(c.reverseReady)return {label:'Reverse ready',guide:'Brake again for R'}
  if(c.reverseHeld)return {label:'Release brake',guide:'Then brake again for R'}
}

// The current acts through relative speed. It can carry a coasting car,
// but the second dive and climb both spend thrust overcoming cross-flow.
function swim(c,p,input,dt,{offset,limit,wakeX,wakeY,turbulence},guide){
  const v=-c.vz
  if(!c.id)selectJets(c,input)
  const flow=3*deep(p)*ease((-c.y-21)/18)
  const relative=v-flow
  c.turbulence=turbulence
  const drag=(v<0?-resistance(c,-relative):resistance(c,relative))*(1+.047*turbulence)
  const power=14*pace[c.id]**2,boost=c.id?1:input.throttle
  let brake=c.id?0:input.brake,throttle=boost
  if(c.aided){
    const needed=drag+3.8*(limit-v)
    brake=max(brake,clamp(-needed/18))
    throttle=min(boost,clamp(needed/power))
  }
  c.thrust=c.throttle=throttle*(1-brake)
  c.reverse=c.brake=brake
  c.current=flow
  let next=max(0,v+(power*c.thrust-drag-18*brake)*dt)
  if(!c.id&&(c.waterReverse||v<0)){
    // Slow down before the launch lip. A released pedal, forward input
    // or pause first arrests reverse motion without flipping velocity.
    const room=max(0,p-reverseEnd)
    const target=c.waterReverse&&input.brake>.08?-min(waterReverseLimit*input.brake,room*1.4):0
    next=v+clamp(target-v,-4*dt,8*dt)
    const pump=(next-v)/dt+drag
    c.thrust=clamp(pump/power)
    c.reverse=clamp(-pump/18)
  }else if(c.reverseHeld||c.reverseReady){
    // Counter the deep current while the brake is released to select R.
    next=0
    c.reverse=clamp(-drag/18)
  }
  c.longG=(next-v)/(dt*g)
  const before=c.vx
  fins(c,p,input,dt,offset,wakeX,wakeY,guide)
  // Pivot the moving frame. A centred car with neutral controls carries
  // straight on into the outside of a bend. Only the fins turn it in.
  const k=curvature(p),travel=dt*(v+next)*.5/(1-k*c.x)
  const turn=k*travel
  c.vx-=next*turn
  // At speed a rudder redirects momentum. Near rest the thrusters
  // can move the hull sideways without stealing reverse authority.
  if(next>8)next-=ease((next-8)/12)*(c.vx**2-before**2)/(2*next)
  c.s+=max(travel,min(0,reverseEnd-p))
  c.vz=-next
  c.x+=dt*(before+c.vx)*.5
  c.y+=dt*c.vertical
  c.speed=hypot(next,c.vx,c.vertical)
  if(!c.id&&!c.capture&&!c.waterReverse&&!next&&c.speed<.35&&input.brake>.25&&input.throttle<=.08){
    c.reverseHeld=true
  }
  c.climb=atan2(c.vertical,max(9,hypot(next,c.vx)))
  const yaw=atan2(c.vx,max(10,next))
  c.heading=approach(c.heading-turn,yaw+.055*c.jetX,6,dt)
  c.drift=wrap(yaw-c.heading)
  c.bank=approach(c.bank,-.14*c.jetX-.012*c.vx,5,dt)
  c.pitch=approach(c.pitch,clamp(c.climb+.04*c.jetY,-.5,.5),7,dt)
  c.rpm=approach(c.rpm,.22+.48*c.thrust+.25*c.reverse,7,dt)
  c.steer=approach(c.steer,0,10,dt)
  c.shock*=exp(-12*dt)
  c.ride*=exp(-10*dt)
  c.slip*=exp(-12*dt)
  c.impact*=exp(-6*dt)
  roll(c,dt,false)
  // Keep an unwrapped shaft angle for interpolation at replay sample rate.
  c.impeller+=dt*2*PI*(4+28*c.thrust+14*c.reverse)
}

export class DiveRace {
  constructor({approach,assist=true,cars,solo=false,laps=1,wet=false}={}){
    this.course='dive'
    this.wet=wet // Aurora variant. Road wetness comes from the slipway.
    this.totalLaps=laps===3?3:1
    this.assist=assist
    this.approach=approachMode({assist,approach})
    this.road=new Race(track,eventSize({cars,solo})-1,false,{roadSpec:false})
    this.road.wall=width/2-1.2
    this.road.enableWeather()
    // Feed carried water into the actual tyre contact patches. On the
    // return ramp the first corner requires braking while grip is low.
    this.film=0
    this.road.surface={weather:{trackTemp:14},waterAt:()=>this.film}
    this.road.slope=d=>{
      d.grade=-g*sin(atan(slope(d.s)))
      d.bank=0
    }
    this.cars=this.road.cars.map(d=>{
      const c=car(d.id)
      Object.assign(d,{x:c.x,s:c.s,frontWing:5,rearWing:5,bias:.61,springs:5,pressure:23})
      return c
    })
    this.player=this.cars[0]
    this.order=this.cars.slice().reverse()
    this.countdown=3
    this.time=this.lastSplit=this.messageTime=0
    this.laps=[]
    this.message=''
    this.starts=new Float64Array(this.cars.length)
  }

  get lap(){return this.player.lap}
  get position(){return this.order.indexOf(this.player)+1}
  get finishTime(){return this.player.finishTime}

  // The last bend ends at the stripe. Aim at the slipway centre from
  // inside the two approach lanes. Steering after the green is unchanged.
  alignGrid(){
    const p=this.player,d=this.road.cars[0]
    const {x,z,yaw}=sample(p.s)
    // A rollback can put the driver behind the original box. Use the
    // slipway corridor while it overlaps the bend. Farther around the
    // turn, keep the normal recovery on the centreline and tangent.
    if(p.s<returnTurn-length||x>width/2)return
    const line=min(x,4)
    p.x=d.x=(line-x)/cos(yaw)
    p.heading=d.heading=d.yaw=wrap(yaw-atan2(line,launch+z-p.x*sin(yaw)))
  }

  disarmWaterReverse(){
    if(this.player.air)clearReverse(this.player)
  }

  notify(c,text,time=1.9){
    if(c.id)return
    this.message=text
    this.messageTime=time
  }

  attach(c){
    clearGround(this,c)
    const d=this.road.cars[c.id]
    Object.assign(d,{s:c.s,x:c.x,speed:c.speed,spin:c.spin,
      heading:c.heading,yaw:c.heading,impact:c.impact,wallTimer:0})
    resetTyres(d)
    engageGround(c,d)
    prepareRide(d)
  }

  // Retry at the last clear sector with a collision grace period. No
  // checkpoint advances progress, clears the lap clock or awards speed.
  reset(c,message){
    if(c===this.player)this.retryAfter=this.time+1
    const p=distance(c.s),passed=c.gates
    let checkpoint=p,route=c.route,gates=passed
    if(c.air||p>seal&&p<landing){
      // At rest on the marker a second retry must stay there. Retrying
      // the fork clears its gate for a fresh choice, but keeps eligibility
      // for that marker unless the driver backs past it.
      if(passed>=3&&p>=merge+10)checkpoint=merge+10
      else if(passed>=2&&p>=midRetry){checkpoint=midRetry; gates=2}
      else if((passed>=1||c.retryFork)&&p>=split-92){checkpoint=split-92; gates=route=0}
      else{checkpoint=seal; gates=route=0}
    }
    const air=checkpoint>=launch&&checkpoint<landing,s=c.s-p+checkpoint
    const backwards=c.gear===-1||c.air&&(c.waterReverse||c.vz>=0)
    const {x,y,dx,dy}=reference(s,route),depth=max(0,-y),speed=backwards?0:min(c.speed,air?25:19)
    Object.assign(c,car(c.id),{s,y,speed,lap:c.lap,gates,air,route,depth,targetDepth:depth,
      aided:this.assist||!!c.id,retryFork:checkpoint===split-92,wetTyres:c.wetTyres,
      ghost:2.5,resets:c.resets+1,manual:c.manual})
    if(air){
      // Rejoin on the tangent of the selected lane, including pitch.
      // Resolve the saved speed instead of awarding extra velocity.
      c.x+=x
      const forward=1-curvature(s)*c.x,rate=speed/hypot(forward,dx,dy)
      c.vz=-forward*rate
      c.vx=dx*rate
      c.vertical=dy*rate
      c.heading=atan2(dx,forward)
      c.climb=c.pitch=atan2(dy,hypot(forward,dx))
      c.jets=c.deploy=c.canopy=c.covers=c.fins=c.wetTyres=1
    }else{
      c.wheelOmega=speed/.36
      c.pitch=atan(slope(c.s))
      equip(c,checkpoint)
      this.attach(c)
      if(!c.id&&this.gridStart<0&&c.s<0)this.alignGrid()
    }
    this.notify(c,message,2.4)
  }

  recover(){
    if(this.countdown||this.finishTime!==null||this.time<(this.retryAfter??0))return false
    this.reset(this.player,'Back on course')
    return true
  }

  // Faster cars choose the following current if the inside line is
  // occupied. Driver preferences break ties in clear water.
  select(c){
    if(!c.id)return c.selection||1
    for(const b of this.cars){
      const gap=this.road.gap(c,b)
      if(gap>0&&gap<40&&b.route===1&&b.speed<c.speed+1.1)return 2
    }
    return (c.id+c.lap)%3===0?2:1
  }

  traffic(c,input){
    const p=distance(c.s)
    const narrow=c.air&&c.route===1?ease(min(p-split,merge-p)/130):0
    const offset=(c.air?reference(p,c.route).x:0)+(c.id?lane(c.id)*(1-.77*narrow):
      input.steer*(c.air?(c.route===2?6.8:5.1)-3.6*narrow:5.8))
    let limit=110,wakeX=0,wakeY=0,turbulence=0
    for(const b of this.cars){
      if(b===c||c.ghost||b.ghost||b.finishTime!==null)continue
      const gap=this.road.gap(c,b)
      if(gap<0||gap>78||gap===0&&c.id<b.id)continue
      if(behindOnGround(c,b,gap,this.starts[b.id]))continue
      const backing=b.air&&(b.waterReverse||b.vz>0)
      if(c.air&&!backing){
        const wake=wakeAt(c,b,gap,this.time)
        if(wake){
          wakeX+=wake.x
          wakeY+=wake.y
          turbulence=clamp(turbulence+wake.amount)
        }
      }
      const sameSlot=narrow>.1&&b.route===1
      const merging=c.air&&b.air&&p>merge-110
      if(c.air&&b.air&&c.route!==b.route&&p<merge-110&&p>split+30)continue
      if(!sameSlot&&abs(offset-b.x)>3.2&&abs(c.x-b.x)>3.2)continue
      if(!merging&&abs(c.y-b.y)>6)continue
      // Let the leading car through a convergence first, with enough
      // headway to avoid braking on top of each other on the slipway.
      const space=merging?14:10
      limit=min(limit,max(0,(backing?-b.vz:b.speed)+.94*(gap-space)))
    }
    return {offset,limit,wakeX,wakeY,turbulence}
  }

  speedLimit(c){
    const p=distance(c.s)
    if(c.air)return 46*pace[c.id]+c.current
    const grip=clamp(.97-.28*c.wetTyres,.5,1)
    let speed=this.road.speedLimit(c.s+3,grip)*.916
    if(p<=launch)speed=min(speed,sqrt(50**2+2*19*max(0,waterIn-p)))
    return speed*pace[c.id]
  }

  drive(c,dt,input){
    const d=prepareGround(this,c,input),v=c.speed
    const bot=!!c.id,guide=d.stability,t=this.road.tyres,lock=t.steeringLock(v)
    this.film=.53*c.wetTyres
    const drag=this.road.groundDrag(d)+.0022*v*v*clamp(-c.y)
    d.power=min(12.2+.0032*v*v,900/max(1,v))
    let throttle=bot?+(this.time>d.reaction):input.throttle
    let brake=bot?0:input.brake,steer=input.steer
    if(guide){
      const {limit,offset}=this.traffic(c,input)
      const accel=5*(min(limit,c.targetSpeed)-v)
      throttle=min(throttle,clamp((accel+drag)/d.power))
      brake=brakeHelp(d,brake,accel,drag,t.peakBraking(v),c.targetSpeed,(limit-v)*5)
      const k=curvature(c.s+v*.135)
      const aim=k/(1-k*c.x)+(4*(offset-c.x)-3.9*v*sin(d.heading))/max(14,v)**2
      steer=driverTurn(d,input,dt,steer,assistedTurn(d,aim/lock),k,lock)
    }else if(input.digital){
      const k=abs(curvature(c.s+v*.16))
      const aim=steer*min(lock,max(.005,k+.0002))-(input.keyboardDamping?d.heading/max(9,v*.43):0)
      steer+=(clamp(aim/lock,-1,1)-steer)*clamp((v-12)/17)
    }
    if(input.keyboardDamping)d.stability=true
    if(!groundReverse(this,c,d,dt,input,distance(c.s),seal,waterOut+180)){
      d.throttle=approach(c.throttle,throttle*(1-brake),18,dt)
      d.brake=approach(c.brake,brake,29,dt)
      d.steer=approach(c.steer,atan(wheelbase*lock*steer),guide?20:input.digital?9:14,dt)
      transmission(d,dt,!c.id&&input.manual,input.shift)
      // Repeated contact braces the outside wheel in the wet hairpin.
      // Let the tread settle on release instead of restoring
      // free rolling between successive hits. A brush has no wall load.
      const bend=distance(c.s)-hairpin
      if(d.wallSide<0&&c.wetTyres&&bend>=0&&bend<75*PI)
        c.wetScrub=max(c.wetScrub,d.wallLoad)
      const scrub=c.wetScrub*min(v,2.4*max(0,v-16))
      this.road.integrate(d,dt,drag+scrub)
      c.wetScrub=c.wetScrub>.001?c.wetScrub*exp(-dt/.9):0
    }
    suspension(d,track,dt)
    for(const k of groundFields)c[k]=d[k]
    roll(c,dt,true)
    c.heading=d.yaw
    c.bank=d.roll
    c.drift=d.gear===-1?0:wrap(d.heading-d.yaw)
    const s=distance(c.s)
    c.y=reference(s).y
    c.climb=atan(slope(s))
    c.vertical=c.speed*sin(c.climb)
    c.pitch=d.pitch+c.climb
    c.wetTyres=c.y<=0?1:max(0,c.wetTyres-max(0,c.speed)*dt/455)
    equip(c,s)
  }

  release(c){
    const heading=this.road.cars[c.id].heading
    if(abs(heading)>.33||abs(wrap(c.heading))>.48){
      this.reset(c,'Enter the water facing the gate')
      return
    }
    clearReverse(c)
    clearGround(this,c)
    c.air=true
    c.fins=c.covers=c.canopy=c.jets=c.deploy=c.wetTyres=1
    c.climb=atan(slope(launch))
    c.pitch=c.climb
    c.vx=c.speed*sin(heading)
    c.vz=-c.speed*cos(heading)*cos(c.climb)
    c.vertical=c.speed*cos(heading)*sin(c.climb)
    c.gates=c.route=c.selection=0
    this.notify(c,'Dive   /   Choose your line')
  }

  surface(c){
    // Match the road tangent. Lateral velocity becomes a small heading
    // on contact, so steering is continuous through the change of solver.
    clearReverse(c)
    c.air=c.capture=false
    c.climb=c.pitch=atan(slope(c.s))
    c.heading=clamp(atan2(c.vx,max(1,-c.vz)),-.14,.14)
    c.vertical=c.speed*sin(c.pitch)
    c.y=reference(c.s).y
    c.bank=c.drift=c.vx=c.vz=c.current=c.turbulence=0
    c.impact=.19
    c.jetX=c.jetY=c.thrust=c.reverse=0
    c.wetTyres=1
    this.attach(c)
    this.road.cars[c.id].dampers.fill(-.39,4)
    this.notify(c,'Wet tyres   /   Brake early',3)
  }

  dive(c,dt,input){
    const start=distance(c.s),x=c.x,y=c.y
    if(!c.id&&!c.gates&&start<split){
      // The assisted diver can request a branch in advance. A Direct
      // diver can take the lower line either by depth or by pitching down.
      if(c.aided&&abs(input.pitch)>.3)c.selection=input.pitch<0?2:1
    }
    const guide=approachBlend(this,c,start,gates,landing-54,input)
    swim(c,start,input,dt,this.traffic(c,input),guide)
    if(!c.id&&c.waterReverse&&distance(c.s)<start)this.reversed=true
    const p=distance(c.s)
    const gate=gates[c.gates]
    if(gate&&start<=gate.s&&p>=gate.s&&p>start){
      const t=clamp((gate.s-start)/max(.001,p-start))
      const cx=x+t*(c.x-x),cy=y+t*(c.y-y)
      const deep=c.route===2&&gate.y2!==undefined
      const radius=deep?gate.radius2:gate.radius
      if(hypot(cx-(deep?gate.x2:gate.x),cy-(deep?gate.y2:gate.y))>radius-1.65){
        this.reset(c,'Missed gate '+(c.gates+1)+'   /   Retry')
        return
      }
      c.gates++
      if(c.gates===1){
        c.retryFork=false
        if(!c.aided)c.selection=cy<-24||input.pitch<-.3?2:1
        c.route=this.select(c)
        this.notify(c,c.route===2?'Current Channel':'Ice Slot')
      }else this.notify(c,c.gates===2?'Gate 2   /   Merge ahead':'Climb to the slipway')
    }

    const rel=p-gates[1].s,shelf=abs(rel)<=118
    const tooHigh=rel>=-170&&rel<=130?-11:p>=split&&p<=merge?-6:-1.65
    const lateral=shelf?(c.route===2?16:7):13
    if(abs(c.x-reference(p,c.route).x)>lateral||c.y>tooHigh||c.y<-68||
        shelf&&(c.route===2?c.y>-36:c.y<-25)){
      this.reset(c,'Ice boundary   /   Retry')
      return
    }
    if(!c.capture&&p>=landing-54){
      if(c.gates!==gates.length||abs(c.x)>8||abs(c.y-reference(p).y)>6){
        this.reset(c,'Centre on the slipway')
        return
      }
      clearReverse(c)
      c.capture=true
    }
    if(p>=landing){
      if(abs(c.y-lip)>.6||abs(c.x)>8.15)this.reset(c,'Level out before the ramp')
      else this.surface(c)
    }
  }

  contacts(){
    groundContacts(this)
    for(const a of this.cars){
      if(a.finishTime!==null||a.ghost)continue
      for(let i=a.id+1;i<this.cars.length;i++){
        const b=this.cars[i],dz=this.road.gap(a,b)
        if(b.finishTime!==null||b.ghost||abs(dz)>8)continue
        if(a.air&&b.air){
          // Hull clearance along each axis. Keep upper and lower traffic
          // independent until they share a depth at the confluence.
          const dx=b.x-a.x,dy=b.y-a.y
          // Inner lanes have less room between adjacent timing planes.
          const spacing=1-curvature(a.s+dz/2)*(a.x+b.x)/2
          const gapX=3.25-abs(dx),gapY=2.15-abs(dy),gapZ=5.52-abs(dz)*spacing
          if(min(gapX,gapY,gapZ)<=0)continue
          const dim=gapX<gapY&&gapX<gapZ?'x':gapY<gapZ?'y':'s'
          const axis=dim==='x'?'vx':dim==='y'?'vertical':'vz'
          const n=sign(dim==='s'?dz:b[dim]-a[dim])||1
          const outward=n*(dim==='s'?-1:1)
          const push=.5*(min(gapX,gapY,gapZ)+.005)*n
          if(dim==='s'){
            // The trailing hull yields distance. Advancing its rival could
            // move it through an unchecked gate or the landing plane.
            const rear=n>0?a:b
            rear.s=max(rear.s-distance(rear.s)+launch,rear.s-(gapZ+.005)/spacing)
          }else{a[dim]-=push;b[dim]+=push}
          const closing=outward*(a[axis]-b[axis])
          if(closing<=0)continue
          const impulse=.54*closing*outward
          a[axis]-=impulse
          b[axis]+=impulse
          a.impact=b.impact=clamp(closing/10)
        }
      }
    }
  }

  tick(dt,controls={}){
    if(!(dt>0)||this.finishTime!==null)return
    const input=drivingInput(this,controls)
    if(this.countdown>0){
      this.countdown=max(0,this.countdown-dt)
      if(this.countdown<1e-8)this.countdown=0
      return
    }
    this.time+=dt
    this.messageTime=max(0,this.messageTime-dt)
    if(!this.messageTime)this.message=''
    for(const c of this.cars)this.starts[c.id]=c.s
    for(const c of this.cars){
      if(c.finishTime!==null)continue
      c.ghost=max(0,c.ghost-dt)
      c.aided=this.assist||!!c.id
      c.targetSpeed=this.speedLimit(c)
      if(c.air)this.dive(c,dt,input)
      else this.drive(c,dt,input)
    }
    this.contacts()
    for(const c of this.cars){
      if(c.finishTime!==null)continue
      // Resolve slipway crossings after road contact. A nudge across
      // the lip must trigger exactly the same transition as driving it.
      const p=distance(c.s)
      if(!c.air&&p>=launch&&p<landing){
        if(distance(this.starts[c.id])>=landing)this.reset(c,'Retry the slipway')
        else this.release(c)
      }
      c.depth=max(0,-c.y)
      c.targetDepth=max(0,-reference(c.s,c.route).y)
      const line=c.lap*length
      if(c.s>=line){
        const crossing=this.time-dt*clamp((c.s-line)/max(.001,c.s-this.starts[c.id]))
        if(!c.id){
          this.laps.push(crossing-this.lastSplit)
          this.lastSplit=crossing
        }
        if(c.lap===this.totalLaps)c.finishTime=crossing
        else{c.lap++;c.gates=c.route=c.selection=0}
      }
    }
    this.order.sort((a,b)=>a.finishTime!==null||b.finishTime!==null
      ?(a.finishTime??Infinity)-(b.finishTime??Infinity):b.s-a.s)
  }
}

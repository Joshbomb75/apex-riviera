import {driverTurn,brakeHelp} from '../drivingAssist.js'
import {launchRetry} from '../speed.js'
// The ring and its approach decks rotate together. The ground model uses
// the road car's contact patches and springs. Free flight advances a point
// mass in an inertial frame before projecting it back onto the course map.
import {
  groundReverse,groundFields,drivingInput,prepareGround,engageGround,
  groundContacts,clearGround,assistedTurn,behindOnGround
} from '../flight/ground.js'
import {approachMode,approachBlend} from '../flight/approach.js'
import {
  dockIssue,dockLimits,dockSpeed,borderline,railSpacing,
  captureEnd,capturePace,captureRail,captureContact
} from './dock.js'
import {stationPace,deckLock} from './deck.js'
import {orient,magnet,bankPerThrust} from './systems.js'
import {Race} from '../physics.js'
import {eventSize} from '../field.js'
import {transmission,resetTransmission} from '../transmission.js'
import {resetTyres,wheelbase,wrap} from '../tyres.js'
import {prepareRide,suspension} from '../suspension.js'
import {
  radius,width,length,spinRate,launch,turnIn,turnOut,dock,touchdown,
  reference,gates,distance,curvature,bank,sample,locate
} from './course.js'

const {max,min,abs,atan,atan2,hypot,sin,cos,exp,sqrt,PI}=Math
const clamp=(x,lo=0,hi=1)=>max(lo,min(hi,x))
const smooth=(v,target,rate,dt)=>v+(target-v)*(1-exp(-rate*dt))
const ease=t=>clamp(t)**2*(3-2*clamp(t))
const track={length,width,curvature}
const g=9.81,sealAt=95,minFlightSpeed=12
const lane=id=>id?(id%2?-railSpacing:railSpacing):0
export const launchSpeed=160/3.6
export {dockSpeed}

function flightIssue(c){
  if(c.speed<minFlightSpeed)return 'Too slow'
  if(c.y < -18)return 'Too low'
  if(c.y>145)return 'Too high'
  if(abs(c.x)>105)return c.x<0?'Left of course':'Right of course'
  if(abs(c.drift+c.heading)>1.35)return 'Off heading'
  return ''
}

const roadFields = [...groundFields,'spin']

function vehicle(id){
  return {
    id,x:lane(id),s:id*13,y:0,speed:0,heading:0,pitch:0,bank:0,
    spin:0,steer:0,brake:0,throttle:0,gear:1,exhaust:false,manual:false,shiftDenied:0,reverseReady:false,limiter:false,stopReverse:false,rpm:.26,ride:0,shock:0,
    slip:0,latG:0,longG:0,impact:0,impactSide:0,scrape:0,air:false,deploy:0,stall:false,
    vertical:0,climb:0,alpha:0,ghost:0,resets:0,gates:0,finishTime:null,
    lap:1,aided:false,canopy:0,jets:0,capture:false,thrust:0,reverse:0,
    jetX:0,jetY:0,drift:0,targetSpeed:97,vx:0,vz:0
  }
}

// The engine burns along/across the course in station coordinates. Keep
// inertial momentum on coast: remove frame rotation, advance position,
// then rotate the axes and subtract the new deck velocity. This exact
// drift also gives the Coriolis and centrifugal effects without Euler slip.
function integrate(c,f,dt,along,across,up){
  const sn=-sin(f.yaw),cs=cos(f.yaw)
  const x=f.x+c.x*cs-radius,z=f.z+c.x*sn-launch
  const u=c.vx-spinRate*z,v=c.vz+spinRate*x
  const du=(along*sn+across*cs)*dt,dv=(-along*cs+across*sn)*dt
  const x1=x+dt*(u+.5*du),z1=z+dt*(v+.5*dv)
  const co=cos(spinRate*dt),si=sin(spinRate*dt)
  const x2=x1*co+z1*si,z2=z1*co-x1*si
  c.vx=(u+du)*co+(v+dv)*si+spinRate*z2
  c.vz=(v+dv)*co-(u+du)*si-spinRate*x2
  c.y+=dt*(c.vertical+.5*up*dt)
  c.vertical+=dt*up
  const next=locate(x2+radius,z2+launch)
  c.s+=next.s-distance(c.s)
  c.x=next.x
  const horizontal=hypot(c.vx,c.vz)
  c.speed=hypot(horizontal,c.vertical)
  c.climb=atan2(c.vertical,horizontal)
  c.heading=wrap(c.heading+sample(c.s).yaw-f.yaw-spinRate*dt)
  c.drift=wrap(atan2(c.vx,-c.vz)+sample(c.s).yaw-c.heading)
}

const deckPace=[1,.984,.951,1.003,.972]
// Speeds in m/s. The assisted player keeps the original line and approach.
// The quicker pilots turn in at speed and brake later for a faster capture.
// Leave both the central Direct line and the assisted guide clear for passes.
const pilots=[
  {cruise:101,bend:87,arrival:dockSpeed,decel:14,wide:0},
  {cruise:104,bend:98,arrival:84,decel:17,wide:7},
  {cruise:98,bend:87,arrival:55,decel:12,wide:8},
  {cruise:105,bend:104.5,arrival:97,decel:20,wide:6},
  {cruise:101,bend:89,arrival:68,decel:14,wide:7}
]
function orbitTarget(s,id){
  const pilot=pilots[id]
  const bend=ease(min((s-turnIn+130)/130,(turnOut-s+130)/130))
  return min(pilot.cruise-(pilot.cruise-pilot.bend)*bend,
    sqrt(pilot.arrival**2+2*pilot.decel*max(0,dock-60-s)))
}

function flightLine(s,id){
  const point=reference(s)
  if(id){
    // Fan out, then aim 1.25 m outside the assigned rail. A car correcting
    // towards the centre still has room to pass before magnetic lock.
    const spread=pilots[id].wide*ease((s-launch)/400)
    const final=ease((s-dock+280)/280)
    point.y+=7*ease(min(s-launch,dock-s)/450)
    point.x=lane(id)+Math.sign(lane(id))*(spread+(1.25-spread)*final)
  }
  return point
}

// Restore a stable tangent through the cleared hoop even after a spin or
// dive through its edge. Compute station-frame velocity once at the original
// crossing so repeated retries cannot build up speed.
function checkpoint(c,gate){
  const s=gate.s,x=flightLine(s,c.id).x,f=sample(s)
  const a=flightLine(s-1,c.id),b=flightLine(s+1,c.id)
  const along=1-f.curvature*x,right=(b.x-a.x)/2,up=(b.y-a.y)/2
  const targetSpeed=orbitTarget(s,c.id),speed=min(c.speed,targetSpeed)
  const scale=speed/hypot(along,right,up)
  const sn=-sin(f.yaw),cs=cos(f.yaw),climb=atan2(up,hypot(along,right))
  return {
    s:c.s-distance(c.s)+s,x,y:gate.y,lap:c.lap,gates:c.gates,
    air:true,canopy:1,jets:1,deploy:1,aided:c.aided,gear:c.gear,
    targetSpeed,speed,heading:atan2(right,along),pitch:climb,climb,
    vx:scale*(along*sn+right*cs),vz:scale*(-along*cs+right*sn),vertical:scale*up
  }
}

function thrust(c,input,f,limit,trim){
  const s=distance(c.s),sn=-sin(f.yaw),cs=cos(f.yaw)
  const vf=c.vx*sn-c.vz*cs,vr=c.vx*cs+c.vz*sn
  const v=hypot(vf,vr),drift=atan2(vr,vf)
  const bot=!!c.id
  let steer=bot?0:input.steer,pitch=bot?0:input.pitch
  const throttle=bot?1:input.throttle,brake=bot?0:input.brake
  let forward,right,up
  if(bot||c.aided||trim){
    const ds=vf/(1-f.curvature*c.x)
    const omega=f.curvature*ds+2*spinRate
    const speed=min(c.targetSpeed,limit)
    const accel=clamp(4*(speed-vf),-27,throttle*17)*(1-brake)-27*brake
    // Feed forward the bend, rotation and reference height, then correct
    // off-line drift. Driver inputs can shift the selected line in flight.
    const a=flightLine(s-10,c.id),b=flightLine(s,c.id),d=flightLine(s+10,c.id)
    const correction=(a,b,d,x,v)=>{
      const slope=(d-a)/20, curve=(d-2*b+a)/100
      return curve*ds*ds+slope*accel+3.8*(slope*ds-v)+3.6*(b-x)
    }
    const rx=f.x+c.x*cs-radius,rz=f.z+c.x*sn-launch
    forward=accel-omega*vr-spinRate**2*(rx*sn-rz*cs)
    right=omega*vf-spinRate**2*(rx*cs+rz*sn)
      +correction(a.x,b.x,d.x,c.x-steer*12,vr)
    up=correction(a.y,b.y,d.y,c.y-pitch*15,c.vertical)
  }
  const power=clamp(3*(105-v),0,18)
  const lock=min(44,1.2*max(12,v*v/radius+2*spinRate*v))
  if(bot||trim){
    // A rival can plan its line in station coordinates, but must fly it
    // using the same jet axes and available thrust as a Direct pilot.
    const along=forward*cos(drift)+right*sin(drift)
    right=right*cos(drift)-forward*sin(drift)
    forward=along
  }
  if(bot){
    forward=clamp(forward,-27,power)
    right=clamp(right,-lock,lock)
    up=clamp(up,-15,15)
    steer=right/lock
    pitch=up/15
  }else if(!c.aided){
    // In Direct the pedals act along the flight path and the stick fires
    // the side jets across it. Keep 20% in reserve for late turn-in.
    const burn=throttle*power*(1-brake)-brake*27
    const lateral=steer*lock
    if(trim){
      // A full steering override still leaves the speed controller active.
      forward=burn+trim.blend*(forward-burn)
      right=lateral+trim.x*(right-lateral)
    }else{
      forward=burn
      right=lateral
    }
    up=trim?15*pitch+trim.y*(up-15*pitch):15*pitch
  }
  return {forward:clamp(forward,-30,20),right:clamp(right,-44,44),up:clamp(up,-21,21),drift,v,steer,pitch}
}

function fly(c,rates,dt,input,limit,trim){
  const f=sample(c.s)
  const {forward,right,up,drift,v,steer,pitch:stick}=thrust(c,input,f,limit,trim)
  const direct=!!c.id||!c.aided
  // A short drift correction at racing speed used to swing the nose 18°
  // past the flight path. Ease the high-speed lead down to 8° on final.
  // Only the attitude changes, never the pilot's lateral thrust or drift.
  const final=direct&&c.gates===gates.length?ease(1-(dock-distance(c.s))/(dock-gates.at(-1).s)):0
  const yaw=direct?steer*clamp(c.speed*.0032,.12,.32-.18*final):clamp(right*.006,-.25,.25)
  const pitch=direct?stick*.22:clamp(up*.008,-.18,.18)
  orient(c,rates,drift+yaw,clamp(c.climb+pitch,-.48,.48),-right*bankPerThrust,dt)
  c.jetX=right/44
  c.jetY=up/21
  c.thrust=clamp(forward/18)
  c.reverse=clamp(-forward/27)
  c.throttle=c.thrust
  c.brake=c.reverse
  c.latG=right/g
  c.longG=forward/g
  c.rpm=smooth(c.rpm,.18+.35*c.thrust+.27*c.reverse,7,dt)
  c.steer=smooth(c.steer,0,12,dt)
  c.ride=smooth(c.ride,0,10,dt)
  c.slip*=exp(-dt*10)
  c.shock*=exp(-dt*12)
  c.impact*=exp(-dt*6)
  c.spin=(c.spin+c.speed*dt/.36)%(2*PI)
  if(direct){
    // Rotate the actual jet commands into the course frame only for
    // integration. Aim halfway through the turn so holding the stick
    // alone changes direction without accumulating speed every tick.
    const angle=drift+.5*right*dt/max(1,v)
    const sn=sin(angle),cs=cos(angle)
    integrate(c,f,dt,forward*cs-right*sn,forward*sn+right*cs,up)
  }else integrate(c,f,dt,forward,right,up)
}

// A rival pinned nose-first to the rail cannot escape on forward lock.
// Reverse on the tyres until the nose unwinds. Use the same gearbox,
// steering lock, brakes and speed governor as the player's car.
function backOut(road,d,dt,s,deploy){
  if(d.gear>0&&(d.speed>.25||d.gear!==1||d.shiftTime||deploy||s>=sealAt&&s<touchdown+22))return false
  const angle=wrap(d.yaw)
  if(d.gear>0&&(abs(d.x)<7||abs(angle)<.45||d.x*sin(angle)<1))return false
  const stop=abs(angle)<.25||d.x*Math.sign(angle)<1
  const shift=d.gear>0?-1:stop&&d.speed<=.25?1:0
  // With the nose almost backwards, full lock would point the
  // reversing front wheels into the wall. Ease it on as they clear.
  const limit=clamp(1.5*(PI-abs(angle)))
  const input={manual:true,shift,steer:clamp(3*angle,-limit,limit),throttle:+!stop,brake:+stop}
  if(!road.reverseControls(d,dt,input))return false
  road.integrate(d,dt,.32)
  return true
}

export class OrbitRace {
  constructor({approach,assist=true,cars,solo=false,laps=1}={}){
    this.course='orbit'
    this.wet=false
    this.assist=assist
    this.approach=approachMode({assist,approach})
    this.totalLaps=laps===3?3:1
    this.road=new Race(track,eventSize({cars,solo})-1,false,{roadSpec:false})
    this.road.wall=width/2-1.2
    // Gravity on the bank and the two rotating-frame terms. Project
    // the radius from the spin axis onto the road's local right.
    this.road.slope=d=>{
      const f=sample(d.s)
      const radial=(f.x-radius)*cos(f.yaw)-(f.z-launch)*sin(f.yaw)+d.x
      d.grade=0
      d.bank=g*sin(bank(d.s))-2*spinRate*d.speed+spinRate**2*radial
    }
    this.cars=this.road.cars.map(d=>{
      Object.assign(d,{frontWing:5,rearWing:5,bias:.61,springs:5,pressure:23})
      const c=vehicle(d.id)
      d.x=c.x; d.s=c.s
      return c
    })
    // Only the resulting pose and firing channels are part of a replay.
    this.attitude=this.cars.map(()=>({yaw:0,pitch:0,roll:0,rail:0}))
    this.player=this.cars[0]
    this.order=this.cars.slice().reverse()
    this.countdown=3
    this.time=0
    this.lastSplit=0
    this.laps=[]
    this.message=''
    this.messageTime=0
    this.starts=new Float64Array(this.cars.length)
    this.checkpoints=this.cars.map(()=>null)
  }

  get lap(){return this.player.lap}
  get position(){return this.order.indexOf(this.player)+1}
  get finishTime(){return this.player.finishTime}

  notify(c,text,seconds=1.8){
    if(c.id)return
    this.message=text
    this.messageTime=seconds
  }

  recover(){
    if(this.countdown||this.finishTime!==null||this.time<(this.retryAfter??0))return false
    const p=this.player
    this.reset(p,!p.air?'Back on track':!p.gates?'Retrying launch':
      p.gates===gates.length?'Retrying dock':'Retrying gate '+(p.gates+1))
    return true
  }

  reset(c,message){
    if(c===this.player){
      this.retryAfter=this.time+1
      this.overriding=false
    }
    const p=distance(c.s)
    // Use the last scored hoop of this lap. Before gate one, restart
    // early enough for the canopy to seal and the jets to deploy.
    const retry=c.air||p>sealAt&&p<dock
    const saved=this.checkpoints[c.id]
    const s=retry ? c.s-p+sealAt : c.s
    const speed=c.gear===-1?0:min(c.speed,retry?30:16)
    Object.assign(c,vehicle(c.id),{
      s,speed,lap:c.lap,ghost:2,resets:c.resets+1,gates:retry?0:c.gates,manual:c.manual
    })
    if(retry&&saved?.lap===c.lap)Object.assign(c,saved)
    this.starts[c.id]=c.s
    Object.assign(this.attitude[c.id],{yaw:0,pitch:0,roll:0,rail:0})
    this.attach(c)
    this.notify(c,message,2.5)
  }

  attach(c){
    clearGround(this,c)
    const d=this.road.cars[c.id]
    Object.assign(d,{s:c.s,x:c.x,speed:c.speed,spin:c.spin,
      heading:0,yaw:0,impact:c.impact,wallTimer:0})
    resetTyres(d)
    if(c.air)resetTransmission(d,true)
    else engageGround(c,d)
    prepareRide(d)
  }

  speedLimit(c){
    const p=distance(c.s)
    if(c.air)return orbitTarget(p,c.id)
    return stationPace(p,deckPace[c.id])
  }

  // Predict slowing traffic and keep room on adjacent approach lanes.
  traffic(c){
    let limit=110,offset=lane(c.id)
    for(const b of this.cars){
      if(b===c||c.ghost||b.ghost||b.finishTime!==null)continue
      const gap=this.road.gap(c,b)
      if(gap<0||gap>80||abs(c.x-b.x)>3.8||abs(c.y-b.y)>4)continue
      if(behindOnGround(c,b,gap,this.starts[b.id]))continue
      if(c.id&&!c.air&&gap<60&&b.speed+8<c.speed)offset=b.x>0?-4.6:4.6
      limit=min(limit,max(0,b.speed+.95*(gap-10)))
    }
    return {limit,offset}
  }

  drive(c,dt,input){
    const p=distance(c.s),d=prepareGround(this,c,input),v=c.speed
    if(p<=launch){
      c.canopy=ease((p-sealAt)/155)
      c.jets=ease((p-185)/215)
    }else if(p>=dock){
      if(p>touchdown+12)c.jets=max(0,c.jets-dt*.72)
      if(c.jets<.55)c.canopy=max(0,c.canopy-dt*.62)
    }
    c.deploy=c.jets
    const bot=!!c.id,guide=d.stability
    const t=this.road.tyres,lock=t.steeringLock(v)
    const drag=this.road.groundDrag(d)
    d.power=min(12.2+.0032*v*v,900/max(1,v))
    let throttle=bot?(this.time>d.reaction?1:0):input.throttle
    let brake=bot?0:input.brake,steer=input.steer
    if(guide){
      const {limit,offset}=this.traffic(c)
      const goal=bot?offset:steer*6
      const accel=(min(limit,c.targetSpeed)-v)*4
      throttle=min(throttle,clamp((accel+drag)/d.power))
      brake=brakeHelp(d,brake,accel,drag,t.peakBraking(v),c.targetSpeed,(limit-v)*4)
      const k=curvature(c.s+v*.14)
      const aim=k/(1-k*c.x)+(4*(goal-c.x)-3.9*v*sin(d.heading))/max(14,v)**2
      steer=driverTurn(d,input,dt,steer,assistedTurn(d,aim/lock),k,lock)
    }else if(input.digital){
      // A held key reaches the tightest radius on the station.
      // Damping fades at low speed so a trapped car can turn off the wall.
      const maxK=min(lock,deckLock)
      const turn=steer*maxK-(input.keyboardDamping?d.heading/max(12,v*.42):0)
      steer+=(clamp(turn/lock,-1,1)-steer)*clamp((v-18)/28)
    }
    if(input.keyboardDamping)d.stability=true
    const backing=bot?backOut(this.road,d,dt,p,c.deploy):groundReverse(this,c,d,dt,input,p,sealAt,touchdown+12)
    if(!backing){
      d.throttle=smooth(c.throttle,throttle*(1-brake),18,dt)
      d.brake=smooth(c.brake,brake,29,dt)
      d.steer=smooth(c.steer,atan(wheelbase*lock*steer),guide?20:input.digital?6:14,dt)
      transmission(d,dt,!c.id&&input.manual,input.shift)
      // Flight can exceed the road limiter. Let drag and the driver's
      // brakes shed that speed instead of clipping it on the first tick.
      this.road.integrate(d,dt,drag,max(97,v))
    }
    suspension(d,track,dt)
    for(const k of roadFields)c[k]=d[k]
    c.heading=d.yaw
    c.bank=d.roll
    c.pitch=d.pitch
    c.y=0
    c.drift=d.gear===-1?0:wrap(d.heading-d.yaw)
  }

  release(c){
    const heading=this.road.cars[c.id].heading
    if(c.speed<launchSpeed||abs(heading)>.19||abs(wrap(c.heading))>.36){
      this.reset(c,launchRetry)
      return
    }
    clearGround(this,c)
    c.air=true
    c.canopy=c.deploy=c.jets=1
    c.vx=c.speed*sin(heading)
    c.vz=-c.speed*cos(heading)
    c.vertical=c.climb=0
    c.gates=0
    c.targetSpeed=this.speedLimit(c)
    this.notify(c,'Released   /   Gate 1')
  }

  freeFlight(c,dt,input){
    const before=distance(c.s),{x,y,vx,vz,vertical,heading}=c
    const trim=approachBlend(this,c,before,gates,dock,input)
    fly(c,this.attitude[c.id],dt,input,this.traffic(c).limit,trim)
    const p=distance(c.s)
    const gate=gates[c.gates]
    const offCourse=flightIssue(c)
    if(offCourse)return this.reset(c,offCourse)
    if(gate&&p>=gate.s){
      // Intersect the gate plane between ticks. Require clearance for the
      // chassis, including the side pods, rather than just its centre.
      const t=clamp((gate.s-before)/max(.001,p-before))
      if(before>gate.s||hypot(x+t*(c.x-x)-gate.x,y+t*(c.y-y)+.8-gate.y)>gate.radius-2.2){
        this.reset(c,'Missed gate '+(1+c.gates))
        return
      }
      c.gates++
      this.checkpoints[c.id]=checkpoint(c,gate)
      this.notify(c,'Gate '+c.gates+' / '+gates.length)
    }
    if(p>=dock){
      if(c.gates!==gates.length)return this.reset(c,'Missed gate '+(1+c.gates))
      const end=dock+dockLimits.window
      if(p>=end){
        // A correction may take effect between samples, just before
        // or just after the window closes. Judge it at the actual cutoff.
        const t=clamp((end-before)/max(.001,p-before))
        const issue=dockIssue({
          x:x+t*(c.x-x),y:y+t*(c.y-y),vx:vx+t*(c.vx-vx),vz:vz+t*(c.vz-vz),
          vertical:vertical+t*(c.vertical-vertical),heading:heading+t*wrap(c.heading-heading)
        })
        if(issue||before>end)return this.reset(c,issue||'Past dock')
      }else{
        const issue=dockIssue(c)
        if(issue){
          if(!borderline(c))this.reset(c,issue)
          return
        }
      }
      // Latch the nearest available rail once. A large lateral velocity
      // cannot make the car oscillate between competing rails.
      const rail=captureRail(c,this)
      this.attitude[c.id].rail=rail
      c.targetSpeed=capturePace(c,rail)
      c.capture=true
      this.notify(c,'Docking',.85)
    }
  }

  captureDeck(c,dt){
    // The magnets act across the deck and vertically. Leave forward
    // momentum to the driver and carry it straight onto the tyres.
    const p=distance(c.s),force=magnet(c.s),rates=this.attitude[c.id]
    const end=captureEnd(c),x0=c.vx
    const remaining=max(.032,(end-p)/c.vz)
    // The first coils arrest drift. As the wheels approach the rail,
    // blend into a cubic that finishes with no lateral velocity.
    const offset=c.x-rates.rail
    const spring=27*offset-10.6*c.vx
    const align=(6*offset/remaining-4*c.vx)/remaining
    c.vx+=dt*force*clamp(spring+(align-spring)*ease(1-remaining),-37,37)
    c.s+=dt*c.vz
    c.x-=dt*(x0+c.vx)*.5
    c.speed=hypot(c.vx,c.vz)
    // Re-solve the cubic descent from the current height and sink rate
    // to a gentle closing speed at the wheel locks, even after a fast
    // approach. Bound acceleration on a marginally accepted arrival.
    const accel=(-6*c.y/remaining-4*c.vertical+.84)/remaining
    const dv=dt*clamp(accel,-48,48)
    c.y=max(0,c.y+dt*(c.vertical+.5*dv))
    c.vertical+=dv
    if(c.y===0)c.vertical=max(-.42,c.vertical)
    c.climb=atan2(c.vertical,c.speed)
    orient(c,rates,0,0,0,dt)
    c.drift=atan2(-c.vx,c.vz)-c.heading
    c.latG=(x0-c.vx)/(dt*g)
    c.longG=0
    c.impact*=exp(-dt*6)
    c.jetX=c.jetY=c.reverse=c.thrust=c.brake=c.throttle=0
    c.rpm=smooth(c.rpm,.18,7,dt)
    c.spin=(c.spin+c.speed*dt/.36)%(2*PI)
    if(distance(c.s)<end)return
    c.capture=c.air=false
    this.checkpoints[c.id]=null
    rates.yaw=rates.pitch=rates.roll=c.alpha=0
    c.speed=c.vz
    c.y=c.heading=c.bank=c.pitch=c.drift=c.climb=c.vx=c.vz=0
    c.impact=.18+.6*clamp(-c.vertical/8)
    this.attach(c)
    const d=this.road.cars[c.id]
    d.dampers.fill(-.32-max(0,-c.vertical)*.25,4)
    c.vertical=0
    this.notify(c,'Deck contact',.55)
  }

  contacts(){
    groundContacts(this)
    for(const a of this.cars){
      if(a.finishTime!==null||a.ghost)continue
      for(let j=a.id+1;j<this.cars.length;j++){
        const b=this.cars[j]
        if(b.finishTime!==null||b.ghost||abs(this.road.gap(a,b))>8)continue
        if(a.capture||b.capture)captureContact(a,b,this.road.gap(a,b),this.road)
        else if(a.air&&b.air){
          // In space use a three-dimensional contact normal and transfer
          // momentum. Two cars can safely pass above or below each other.
          const fa=sample(a.s),fb=sample(b.s)
          const x=fb.x+b.x*cos(fb.yaw)-fa.x-a.x*cos(fa.yaw)
          const z=fb.z-b.x*sin(fb.yaw)-fa.z+a.x*sin(fa.yaw)
          const y=b.y-a.y
          const scale=1/max(.001,hypot(x,y,z))
          if(scale<1/4.1)continue
          const closing=scale*((a.vx-b.vx)*x+(a.vertical-b.vertical)*y+(a.vz-b.vz)*z)
          if(closing<=0)continue
          const impulse=closing*.57*scale
          a.vx-=impulse*x; b.vx+=impulse*x
          a.vz-=impulse*z; b.vz+=impulse*z
          a.vertical-=impulse*y; b.vertical+=impulse*y
          // Off-centre impacts kick the attitude controller as well as
          // transferring linear momentum to the other chassis.
          const kick=clamp(closing/10)
          const yaw=kick*scale*(x*cos(fa.yaw)-z*sin(fa.yaw))
          this.attitude[a.id].yaw-=yaw; this.attitude[b.id].yaw+=yaw
          this.attitude[a.id].roll+=yaw*.71; this.attitude[b.id].roll-=yaw*.71
          this.attitude[a.id].pitch-=kick*y*scale; this.attitude[b.id].pitch+=kick*y*scale
          a.impact=b.impact=kick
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
      if(!c.capture)c.targetSpeed=this.speedLimit(c)
      if(c.capture)this.captureDeck(c,dt)
      else if(c.air)this.freeFlight(c,dt,input)
      else this.drive(c,dt,input)
    }
    this.contacts()
    for(const c of this.cars){
      if(c.finishTime!==null)continue
      // A head-on collision can knock a latched car off the coils or
      // reverse its forward motion. Retry from the last scored gate.
      if(c.capture&&(c.vz<minFlightSpeed||distance(c.s)<dock)){
        this.reset(c,'Lost magnetic lock')
        continue
      }
      const start=this.starts[c.id],from=distance(start)
      if(!c.air&&from<launch&&from+(c.s-start)>=launch)this.release(c)
      if(!c.air&&from>=dock&&from+(c.s-start)<dock)this.reset(c,'Return to the approach')
      const line=c.lap*length
      if(c.s>=line){
        const crossing=this.time-dt*clamp((c.s-line)/max(.001,c.s-start))
        if(!c.id){
          this.laps.push(crossing-this.lastSplit)
          this.lastSplit=crossing
        }
        if(c.lap===this.totalLaps)c.finishTime=crossing
        else{c.lap++;c.gates=0}
      }
    }
    this.order.sort((a,b)=>a.finishTime!==null||b.finishTime!==null
      ?(a.finishTime??Infinity)-(b.finishTime??Infinity):b.s-a.s)
  }
}

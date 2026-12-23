import {resetTransmission} from '../transmission.js'
import {approachMode} from './approach.js'

const clamp=(n,low=0)=>Math.max(low,Math.min(1,n||0))
const gearFields=['gear','exhaust','manual','rpm','limiter','shiftDenied','reverseReady','stopReverse']
export const groundFields=['s','x','speed','steer',...gearFields,
  'throttle','brake','impact','impactSide','scrape','latG','longG','ride','shock','slip']

// Express the road normal in the car's yaw frame. A spin on the ridge
// turns an uphill pitch into a sideways tilt, then a downhill pitch.
// The inner lane climbs the same height over a shorter horizontal arc.
export function groundAngles(route,c){
  const grade=route.rampAngle(c.s)
  if(!grade||route.id!=='canyon'||route.distance(c.s)<route.north)
    return {pitch:grade,bank:0}
  const angle=Math.atan2(Math.sin(grade),Math.cos(grade)-route.curvature(c.s)*c.x)
  const rise=Math.sin(angle)
  return {
    pitch:Math.atan2(rise*Math.cos(c.heading),Math.cos(angle)),
    bank:-Math.asin(rise*Math.sin(c.heading))
  }
}

// At the grid or on resume, update instruments before the first tick
// without advancing a checkpoint, the clock or the approach controller.
export function setDrivingMode(race,config,settings){
  const p=race.player
  race.assist=p.aided=!!config.assist
  // Assisted accepts a request before Gate 1. Direct reads the driver's
  // input at the gate. A committed route survives a pause in either mode.
  if(race.course==='dive'&&!p.aided&&!p.gates)p.selection=0
  race.approach=approachMode(config)
  race.overriding=false
  race.road.cars[0].steerHold=0
  disarmReverse(race)
  if(!settings)return
  const {manual,assist,abs,tc}=settings
  const input=drivingInput(race,{manual,assist,abs,tc,setup:settings})
  // Stage any changes on the detached road car too. Its speed and rpm
  // must not replace the pilot's until the wheels make contact.
  if(p.air)race.road.configureCar(race.road.cars[0],input)
  else{
    const d=prepareGround(race,p,input)
    for(const key of gearFields)p[key]=d[key]
  }
}

// The player's road assistance and pilot guidance can differ. Older callers
// which supply only pilot controls retain their original pavement defaults.
export function drivingInput(race,controls){
  const p=race.player
  p.manual=!!controls.manual
  // A gate retry restores the pose, not a manual choice abandoned in flight.
  if(p.air&&race.manualLaunch&&!p.manual)race.manualLaunch=false
  return {
    steer:clamp(controls.steer,-1),pitch:clamp(controls.pitch,-1),
    throttle:clamp(controls.throttle),brake:clamp(controls.brake),
    digital:controls.digital,wheel:controls.wheel,setup:controls.setup,
    manual:p.manual,shift:p.air?0:controls.shift,
    assist:controls.assist??race.assist,abs:controls.abs??controls.assist??true,
    tc:controls.tc??controls.assist??true,
    keyboardDamping:controls.assist==null&&controls.digital
  }
}

// Cars move in sequence. When nearly abreast the first can pass the
// second within this tick, making both brake behind an apparent leader.
// Compare their order on the same tick. Let the lower ID win a tie.
export function behindOnGround(c,other,gap,start){
  if(c.air||other.air)return false
  const lead=gap-(other.s-(start??other.s))
  return lead<0||lead===0&&c.id<other.id
}

export function prepareGround(race,c,input){
  const d=race.road.cars[c.id]
  d.s=c.s
  d.x=c.x
  d.speed=c.speed
  race.road.configureCar(d,input)
  return d
}

// The event owns the race clock. The detached chassis owns contact
// history only while its wheels are on the deck.
export function clearGround(race,c){
  race.road.clearContact(race.road.cars[c.id])
  c.scrape=c.impactSide=c.shiftDenied=0
  c.exhaust=false
}

export function groundContacts({road,cars,time}){
  road.time=time
  road.resolveContacts(cars)
  for(const c of cars){
    if(c.air||c.ghost||c.finishTime!==null)continue
    const d=road.cars[c.id]
    c.s=d.s
    c.x=d.x
    c.speed=d.speed
    c.heading=d.yaw
    c.impact=d.impact
    c.impactSide=d.impactSide
  }
}

// Lane guidance aims down the velocity vector. After a side hit the
// nose can already be swinging across that line. Unwind or countersteer
// briefly, using only the ordinary steering range, to catch the slide.
export function assistedTurn(d,request){
  if(!d.contactRecovery)return clamp(request,-1)
  const hit=Math.min(1,5*d.contactRecovery)
  const slip=d.beta+.075*(d.yawRate-d.lateral/Math.max(8,d.speed))
  const correction=Math.sign(slip)*Math.max(0,Math.abs(slip)-.035)
  return clamp(request-hit*14*correction,-1)
}

// Only a clean flight landing stamps contactTime. A gearbox change
// aloft can leave the pilot and detached chassis in different gears.
export function engageGround(c,d,manualLaunch=true){
  const retain=manualLaunch&&c.id===0&&c.contactTime>0&&c.manual&&d.manual&&c.gear===d.gear
  resetTransmission(d,true,retain?c.gear:0)
  d.manual=!!c.manual
  for(const key of gearFields)c[key]=d[key]
}

// The road gearbox is independent of retro thrust and waterjet braking.
// Reserve a stopping distance before the hardware starts to move. Clear
// the direction latch on both sides of a pause or device handover.
const stopMargin=10

export function disarmReverse(race){
  race.disarmWaterReverse?.()
  const d=race.road.cars[0]
  d.reverseHeld=d.reverseReady=race.player.reverseReady=false
}

export function groundReverse(race,c,d,dt,input,p,deploy,clear){
  if(c.id)return false
  // The drivable stretch wraps through the grid. A car facing the wrong
  // way after a spin can back towards launch instead of towards landing.
  const length=race.road.track.length
  const s=p<=deploy?p+length:p
  const transforming=c.deploy||c.canopy||c.air||c.capture||s<clear
  race.reverseRoom=transforming?0:Math.cos(d.yaw)<0?length+deploy-s:s-clear
  if(race.reverseRoom<=stopMargin){
    race.reverseRoom=0
    disarmReverse(race)
    if(d.gear!==-1&&!d.stopReverse)return false
    if(input.manual)d.stopReverse=true
    else if(!d.stopReverse)input={...input,throttle:1,brake:0}
  }
  const handled=race.road.reverseGround(d,dt,input)
  if(d.gear===-1)race.reverseUsed=true
  if(d.reversing)race.reversed=true
  return handled
}

export function reverseCue(race){
  const p=race.player
  if(p.air||p.capture||race.countdown||race.finishTime!=null)return
  if(p.stopReverse&&p.gear>0)return {label:'Gear 1',guide:'Release pedals'}
  if(p.gear===-1){
    if(race.reverseRoom<25)return {label:'Reverse limit',guide:race.reverseRoom?'Slow down':'Braking',warn:true}
    if(p.stopReverse)return {label:'Gear R',guide:'Braking'}
    return {label:'Gear R',guide:p.speed>.25?'Reversing':p.manual?'Shift up for first':'Throttle for first'}
  }
  if(p.speed>.25||p.ghost&&race.message)return
  if(!race.reverseRoom&&p.brake>.25)return {label:'Transition zone',guide:'Reverse unavailable'}
  if(race.reverseUsed)return
  if(p.manual){
    if(p.brake>.25)return {label:'Reverse',guide:p.gear>1?'Shift down to first':'Shift down for R'}
    return
  }
  if(p.reverseReady)return {label:'Reverse ready',guide:'Brake again for R'}
  if(p.brake>.25)return {label:'Release brake',guide:'Then brake again for R'}
}

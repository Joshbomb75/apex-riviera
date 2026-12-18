import * as orbit from '../src/orbit/course.js'
import * as dive from '../src/dive/course.js'
import {resetTyres} from '../src/tyres.js'

// The filmed and measured runs share this rolling start and only the
// driver gets scripted corrections. Opponents run their own controllers.
export function setupIncident(race,stretch,name){
  const back=stretch==='back'
  const s=back?({canyon:1160,fjord:1650,orbit:orbit.dock+206,dive:dive.hairpin+250})[race.course]:12
  race.time=5
  race.countdown=0
  const wall=race.route?race.route.width/2-1.05:race.road.wall
  const lane=({orbit:-4.5,dive:-4})[race.course]??-3
  const place=(id,offset,x,speed,heading=0)=>{
    const c=race.cars[id],d=race.road.cars[id]
    Object.assign(c,{s:s+offset,x,speed,gear:speed<43?2:speed<54?3:4,heading,
      gates:back?(race.route?.gates.length??3):0})
    Object.assign(d,{s:c.s,x,speed,gear:c.gear,heading,yaw:heading})
    resetTyres(d)
  }
  if(name==='tap'){
    place(0,0,lane,50)
    place(1,7,lane,39)
  }else if(name==='quarter'){
    place(0,0,lane+1.35,50)
    place(1,7,lane,39)
  }else if(name==='squeeze'){
    place(0,0,-wall+3.4,44,-.14)
    place(1,3,-wall+.21,42)
  }else if(name==='pileup'){
    place(0,0,-.3,63)
    place(1,11,0,34)
    place(2,16.75,-.15,34)
    place(3,22.5,.25,32.5)
  }else throw new Error('Unknown contact scenario '+name)
  for(const c of race.cars.slice(name==='pileup'?4:2))c.finishTime=0
  const d=race.road.cars[0]
  const input={throttle:.24,brake:0,steer:0,assist:false}
  return i=>{
    if(i>=24&&i%12===0){
      input.steer=Math.max(-1,Math.min(1,-.024*d.x-2*d.heading-4*d.beta-.55*d.yawRate))
    }
    return input
  }
}

const {abs,min,max,PI}=Math, clamp=(x,a=0,b=1)=>max(a,min(b,x))
const dt=1/120
// Both runs use the same approach, tyre state, gearbox and steering
// controller. The wall rider holds the throttle and aims past the wall
// until the 4.9 wall timer has run for 450 ms. No clock penalties.
// On the final bend the following straight crosses the lap line. The
// Earthrise course has three bends. Test each including the exit to the grid.
export function sector(race,stretch,ride,tyreAids=true,entry={}){
  const {course,road,route,wet,player:p}=race
  const out=stretch==='out'
  const track=route??(course==='orbit'?orbit:dive)
  const {length,launch,curvature,width}=track
  const turn=route?.turns.at(out?-1:0)
  const bend=course==='orbit'?orbit.stationBends[stretch==='middle'?1:out?2:0]:null
  const dir=turn?.dir??(bend?Math.sign(bend.radius):1)
  // Start 95 m before the whole hairpin. On the Canyon climb the
  // final arc starts nearly three quarters of the way around.
  const start=out&&course==='canyon'?route.south:turn?.start??bend?.start??(out?dive.returnTurn:dive.hairpin)
  const end=turn?.end??bend?.end??(out?length:dive.hairpin+75*PI)
  const finish=out||course==='orbit'?length+launch-10:route?route.turns[1].start-10:end+290
  const wall=width/2-(route?1.05:1.2)
  const standard=wet?(out?54:62):course==='orbit'?stretch==='back'?103:97:course==='dive'?out?97:59:out?70:84
  const {speed=standard,wetTyres=.82,aimAt=bend?90:62,over=.4,apex=1,pace=1}=entry
  const gear=speed>88?8:speed>77?7:speed>65?6:speed>54?5:4
  const d=road.cars[0]
  const entrance=start-95
  // Some wet entries reward leaning on the rail *before* the corner.
  // Carry the actual dive, tyre water and suspension state into the test.
  const fromGrid=course==='dive'&&entry.channel
  if(fromGrid){
    while((p.air||p.s<dive.landing)&&race.time<50&&!p.resets){
      race.tick(dt,{throttle:1,assist:false,tc:tyreAids,abs:tyreAids,
        pitch:entry.channel===2&&!p.gates?-1:0,
        steer:p.s>dive.merge+18?-4/(entry.channel===2?6.8:5.1):0})
    }
    if(p.air||p.route!==entry.channel||p.gates!==3||p.resets||!p.wetTyres)
      throw Error('Expected a clean resurfacing on wet tyres in channel '+entry.channel)
  }else{
    Object.assign(p,{s:entrance,x:-dir*4,speed,gear,gates:track.gates.length})
    if(course==='dive'&&!out)Object.assign(p,{wetTyres,y:track.reference(p.s).y})
    Object.assign(d,{s:p.s,x:p.x,speed,gear})
    resetTyres(d)
    race.countdown=0
  }
  const deadline=race.time+38
  let hits=0,loadedTicks=0,pressureTicks=0,contact=0,firstAngle,first,brake=0,before,slowest=speed,peakLoad=0,maxYaw=0
  const {steeringLock,peakBraking}=road.tyres
  while(p.s<finish&&race.time<deadline&&!p.air&&!p.resets){
    const {s,speed:v,x,heading}=d
    const approach=fromGrid&&s<entrance
    const attack=ride&&!approach&&contact<.45
    const aim=approach?-4:attack?-dir*(s<start-aimAt?4:wall+over):dir*apex*clamp((s-start+25)/70)*clamp((end-s)/60)
    const look=max(20,.56*v)
    const k=curvature(s+.11*v)
    const command=k/(1-x*k)+2*(aim-x)/look**2-2.25*heading/look
    // Feed forward curvature and take opposite lock on excess rear slip.
    const rear=d.beta+1.6*d.yawRate/max(1,v)
    const counter=5*(d.beta-1.5*k)+.5*(d.yawRate-k*v)+16*(rear-clamp(rear,-.026,.026))
    const authority=course==='orbit'?.80:.92
    const steer=clamp(clamp(command/steeringLock(v),-authority,authority)-counter,-1,1)
    // Brake later than the traffic controller, particularly on the wet
    // ramp. Leave grip for steering while a wheel is off the main line.
    const targetAt=s=>course==='dive'&&out?(s<end?89:97):race.speedLimit({...p,s})*pace
    const reserve=1-.12*clamp((abs(x)-4)/4)
    const point=s-(s<start?(course==='dive'?31:10):0)
    const target=targetAt(point)*reserve, next=targetAt(point+3)*reserve
    const accel=(target-v)*3+(next**2-target**2)/6+.001*v*v
    const prev=d.wallTimer
    before=s
    // Without traction control, ease off as rear slip grows. Keep the
    // throttle pinned during the wall attack in both settings.
    const grip=tyreAids?1:1-clamp(abs(rear)*12-.14)
    race.tick(dt,{assist:false,wheel:true,steer,tc:tyreAids,abs:tyreAids,
      throttle:attack||approach?1:grip*clamp(accel/10)*(1-.75*clamp((abs(x)-5)/2)),
      brake:attack||approach?0:clamp(-accel/peakBraking(v),0,.59)})
    if(d.wallTimer>prev){
      if(!hits){firstAngle=abs(heading)*180/PI;first=p.s-start}
      hits++
    }
    // Keep the legacy .24 s tail for the controller, but count physical
    // corrections separately, including hits on consecutive ticks.
    if(d.wallTimer===.24)loadedTicks++
    if(d.wallSide&&d.wallLoad>.1)pressureTicks++
    if(d.wallTimer)contact+=dt
    peakLoad=max(peakLoad,d.wallLoad||0)
    slowest=min(p.speed,slowest)
    brake=max(brake,p.brake)
    maxYaw=max(maxYaw,abs(d.yaw))
  }
  const reached=p.s>=finish
  const time=reached?race.time-dt*(p.s-finish)/(p.s-before):null
  return {entrance,speed,finish,reached,time,hits,loadedTicks,pressureTicks,firstAngle,first,contact,brake,slowest,maxYaw,peakLoad,
    resets:p.resets,air:p.air,clear:!d.wallTimer}
}

import {pitSpeed as limit,pitControl} from './speed.js'
import {wingTime,tyreTime,replaceWing} from './damage.js'
import {forecastStop,updateStrategy} from './weather.js'
// Pit coordinates are shared by all circuits. s=0 is the last grid row,
// s=85 is the timing line. The lane opens on the right from -104 to -52
// metres and rejoins between +70 and +126 metres.
import {prepareCompound} from './compound.js'
import {transmission} from './transmission.js'
import {resetTyres,wheelbase,wrap} from './tyres.js'
import {xs,zs} from './suspension.js'

export const compounds=['Soft','Medium','Hard']
export const allCompounds=[...compounds,'Wet']
const {sin,cos,sqrt,min,max,abs,floor,atan,exp}=Math
const gate=-165, box=20, release=128
const clamp=(v,a=0,b=1)=>max(a,min(b,v))
const smooth=x=>(x=clamp(x),x*x*(3-2*x))
const spins=['FL','FR','RL','RR']

export function updatePitAdvice(session){
  if(session.weather)updateStrategy(session,gate)
}

export function prepareOfficials(session){
  const race=session.race
  race.totalLaps=session.totalLaps
  race.grandPrix=!session.solo
  for(const c of race.cars){
    c.penalty=c.warnings=c.stops=c.stintStart=0
    c.pitting=c.pitRequested=c.invalidLap=c.offTrack=false
    c.pitPhase=''
    c.serviceLeft=c.outTime=c.inTime=0
    c.compound=race.wet?'Wet':c.id&&race.totalLaps>3?compounds[(c.id-1)%3]:'Medium'
  }
  session.nextCompound=session.player.compound
}

// A request made after the commitment point stays active for the next lap
// if there is one. The pits close before the final run to the chequered flag.
export function nextPitLap(s){
  const c=s.player
  if(!s.pitsOpen||s.finishTime!==null||c.pitting)return null
  let lap=max(1,Math.ceil((c.s-gate)/s.track.length))
  // Coming back across the commitment line must not open a second entry.
  if(c.pitBase===lap*s.track.length)lap++
  return lap<s.totalLaps?lap:null
}

export function requestPit(s){
  const c=s.player
  if(!s.pitsOpen||s.finishTime!==null||c.pitting)return false
  if(c.pitRequested){
    c.pitRequested=false
    s.notify('Pit stop cancelled')
    return false
  }
  const lap=nextPitLap(s)
  if(lap===null){
    s.notify('Pit window closed')
    return false
  }
  c.pitRequested=true
  c.pitLap=lap
  s.notify('Box on lap '+lap+'   /   '+s.nextCompound+(c.wingDamage&&c.repairWing?' + wing':''),2.5)
  return true
}

// Plan by stint distance instead of a prescribed lap, since the three
// circuits differ greatly in length. A damaged tread can bring the stop
// forward. The final short stint can favour fresh soft tyres.
function tyreChoice(c,race,lap,eta=0){
  if(race.surface?.weather)return forecastStop(c,race,lap,eta)
  const worn=max(...c.wear)
  const remaining=(race.totalLaps-lap)*race.track.length
  if(race.totalLaps<=3&&worn<.64)return
  const km=c.compound==='Soft'?11:c.compound==='Medium'?14:c.compound==='Hard'?17:15
  const stagger=(c.id%3-1)*.85
  const scheduled=lap*race.track.length+gate-c.stintStart+350>=(km+stagger)*1000
  if(worn>.56||(remaining>4000&&(scheduled||worn>.47))){
    return race.wet?'Wet':remaining<10600?'Soft':remaining<15800?'Medium':'Hard'
  }
}

// Compare the estimated lost time up to the next tyre stop or the flag
// with the time in the box. An unscheduled visit also costs lane transit.
// A due tyre change absorbs that cost. Use identical advice for both sides.
export function wingPlan(c,race,lap=max(1,Math.ceil((c.s-gate)/race.track.length))){
  if(!c.wingDamage||lap>=race.totalLaps)return 'Stay out'
  const loss=race.wingDelta(c)
  const lapTime=race.surface?.weather?.lapTime||race.track.length/54
  const eta=max(0,lap*race.track.length+gate-c.s)/race.track.length*lapTime
  const laps=race.totalLaps-lap
  if(laps*loss<=wingTime)return 'Keep wing'
  if(tyreChoice(c,race,lap,eta))return 'Combine now'
  for(let wait=1;wait<laps;wait++){
    if(tyreChoice(c,race,lap+wait,eta+lapTime*wait)){
      const repairLater=min(wingTime,(laps-wait)*loss)
      return wait*loss+repairLater>wingTime+18?'Box now':'Wait for tyres'
    }
  }
  return laps*loss>wingTime+18?'Box now':'Stay out'
}

function strategy(c,race,lap){
  const next=tyreChoice(c,race,lap)
  const plan=c.wingDamage?wingPlan(c,race,lap):null
  c.repairWing=plan==='Combine now'||plan==='Box now'
  c.pitRequested=!!next||plan==='Box now'
  if(c.pitRequested)c.replacement=next||c.compound
}

// Follow the entry braking ramp until the limiter takes over.
function entryDistance(c,t){
  const braking=min(t,max(0,(c.speed-limit)/c.pitDecel))
  return (c.speed-.5*c.pitDecel*braking)*braking+min(limit,c.speed)*(t-braking)
}

// Check the approach before committing. A car already alongside on the
// right, or overtaking under braking, must have space to continue racing.
function entryConflict(c,race){
  if(cos(c.heading)<.8)return true
  for(const q of race.cars){
    if(c===q)continue
    const gap=race.gap(c,q)
    if(q.pitting){
      if(abs(gap)<8)return true
      continue
    }
    if(gap< -85||gap>100)continue
    const velocity=q.speed*cos(q.heading)
    const lateral=q.speed*sin(q.heading)
    for(let t=0;t<2.5;t+=.06){
      // Continue checking after reaching the limiter. Cars making a
      // slow approach used to skip every check, even when side by side.
      const d=entryDistance(c,t)
      const z=c.pitStart+d
      if(z> -83)break
      if(abs(gap+(velocity+2*t)*t-d)>6.1)continue
      if(abs(q.x+clamp(lateral*t,-1.5,1.5)-path(c,z))<2.3)return true
    }
  }
  return false
}

function enter(s,c,lap){
  c.pitBase=lap*s.track.length
  c.pitStart=c.s-c.pitBase
  // Choose the braking ramp at commitment. The high-speed approach on
  // Dune needs more braking than the short straight at Port Azur.
  c.pitDecel=max(12,(c.speed*c.speed-limit*limit)/(2*(-54-c.pitStart)))
  c.pitStartX=c.x
  c.pitSlope=clamp(Math.tan(c.heading),-.12,.12)
  if(entryConflict(c,s.race)){
    c.pitRequested=!c.id&&lap+1<s.totalLaps
    c.pitLap=lap+1
    // A deferred switch may be pointless by the next lap. Re-check the
    // forecast before carrying the request, respecting a manual choice.
    if(c.pitRequested&&s.weather&&!s.manualPit){
      const next=forecastStop(c,s.race,lap+1,s.weather.lapTime)
      if(next)s.nextCompound=next
      else{
        c.pitRequested=false
        s.notify('Unsafe entry   /   Stop cancelled',3)
        return false
      }
    }
    if(!c.id)s.notify('Unsafe entry   /   '+(c.pitRequested?'Box next lap':'Pit window closed'),3)
    return false
  }
  c.pitRequested=false
  c.pitting=true
  c.reverseReady=c.reverseHeld=false
  c.pitPhase='entry'
  c.pitServiced=false
  c.wingChange=!!(c.wingDamage&&c.repairWing)
  if(c===s.player)s.invalidateLap('Pit stop')
  else c.invalidLap=true
  c.passing=null
  c.drs=c.eligible=c.deploying=false
  c.qualified=false
  c.detection=null
  c.pitWaiting=false
  c.tactic='pit'
  s.race.clearContact(c)
  resetTyres(c)
  if(!c.id){
    c.replacement=s.nextCompound
    s.notify(pitControl,2.4)
  }
  return true
}

// Cubic Hermite paths join the two breaks in the wall, the fast lane
// and the service bay. The approach inherits the driver's line and slope.
function path(c,z){
  if(z< -104){
    const d=-104-c.pitStart,u=clamp((z-c.pitStart)/d)
    return c.pitStartX+(5.7-c.pitStartX)*smooth(u)+d*u*(1-u)*((1-u)*c.pitSlope-.12*u)
  }
  if(z< -56){
    const u=(z+104)/48
    return 5.7+6.3*smooth(u)+48*.12*u*(1-u)*(1-u)
  }
  if(z<box)return 12+2.5*smooth((z+12)/28)
  if(z<70)return 14.5-2.5*smooth((z-24)/24)
  return 12-7*smooth((z-72)/50)
}

// A car against the wall near the timing line may pull out as the
// pit car passes. Allow half a metre more once the paths converge.
const mergeMargin=station=>station<85?2.5:3

// Predict through the whole crossing. The holding line is at 70 m.
function mergeConflict(c,race,z){
  const eta=(sqrt(c.speed*c.speed+12*(121-z))-c.speed)/6
  // At the limiter to the holding line, then 6 m/s² for the next
  // 20 m. A faster road car can change lanes during the crossing.
  const first=max(0,70-z)/limit+(sqrt(limit*limit+12*20)-limit)/6
  for(const q of race.cars){
    if(q===c||q.pitting)continue
    const exitX=q.x+clamp(q.speed*sin(q.heading)*eta,-4,4)
    const gap=race.gap(c,q)
    const v=q.speed*cos(q.heading),station=z+gap
    // The car reaches the divider near 90 m, puts its left wheels
    // on track near 100 m and straightens by 121 m. Allow 12 m
    // extra for fast traffic, projecting 4 m/s² of acceleration.
    if(v>limit&&station+(v+2*first)*first<102&&station+(v+2*eta)*eta>100)return true
    // Until the line our limiter stays on. A car accelerating through
    // the lower gears can arrive before we straighten even from far back.
    // Use current pedal demand to begin a yield. Once committed,
    // allow a full pull again even across a brief lift or upshift.
    if(v>2&&(q.throttle>0||c.pitWaiting)&&max(q.x,exitX)>=1.4&&station+(v+2*first)*first<102){
      const horizon=max(eta,max(0,70-z)/limit+(sqrt(limit*limit+12*51)-limit)/6)
      // Estimate 15 m/s² at full throttle, 18 with energy deployed.
      // Allow 30 m before the 121 m mark for a fast closing car.
      const pull=(q.deploying?18:15)*(c.pitWaiting?1:q.throttle)
      if(station+(v+.5*pull*horizon)*horizon>91)return true
    }
    if(max(q.x,exitX)<1.4)continue
    // A stopped car can block the beginning of the merge.
    const at=station+v*eta
    if(v<=limit&&at>=70&&at<=release+6&&exitX>=path(c,at+5)-mergeMargin(at))return true
    const relative=at-121
    if(abs(relative)<12+.52*q.speed)return true
  }
  return false
}

// A driver can brake or start moving as we leave the pit lane.
function mergeSpeed(c,q,station,gap,dt){
  const speed=max(0,q.speed*cos(q.heading))
  // Before the paths meet, continue past a slower car if matching
  // speed would need more than 16 m/s². Braking alongside traps both.
  const closing=max(0,c.speed-speed)
  if(station<87&&gap<closing*closing/32)return Infinity
  // Look one second ahead, including up to 3 m for acceleration.
  const at=station+speed+min(3,speed*6)
  if(abs(q.x-path(c,at+5))>mergeMargin(at))return Infinity
  // Follow eight metres back under normal pit braking (9 m/s²).
  // Account for harder braking ahead and limit emergency deceleration.
  const leadStop=speed*speed/(2*max(9,-9.81*q.longG))
  const target=sqrt(18*max(0,leadStop+gap-8))
  return max(c.speed-24*dt,target)
}

// A car can change its line after the first check. Before a rival
// turns across the apron, compare the two trajectories once more.
function crossingTraffic(c,race,z){
  for(const q of race.cars){
    if(q===c||q.pitting)continue
    const d=race.gap(c,q)
    if(d< -90||d>50)continue
    const v=q.speed*cos(q.heading), lateral=q.speed*sin(q.heading)
    const grip=.7*race.tyres.lateralGrip(q.speed)
    const turn=clamp(q.speed*q.speed*Math.tan(q.steer)/wheelbase,-grip,grip)
    // First leave room for a straight, accelerating follower without
    // automatic braking. A guided follower can already see us slowing.
    const early=z< -120
    if(early&&(q.stability||d>=0||abs(lateral)>1||abs(turn)>2||q.longG<=0))continue
    const acceleration=early?9.81*q.longG:4
    // Check everyone over the final 16 m. In the last 8 m also
    // look through the turn, while the rival can still stay out.
    const horizon=early?.90:z< -112?.32:.70
    for(let t=0;t<=horizon;t+=.04){
      const distance=entryDistance(c,t)
      const next=z+distance
      if(next> -77)break
      // One car length and a little more than one car width.
      if(abs(d+(v+.5*acceleration*t)*t-distance)>5.5)continue
      const lane=min(race.wall-.05,q.x+(lateral+.5*turn*t)*t)
      if(abs(path(c,next)-lane)<2.25)return true
    }
  }
  return false
}

function pitStep(s,c,dt,active){
  const race=s.race
  const z=c.s-c.pitBase
  // Allow a short run after commitment to observe the response to
  // braking. Never drop a player out of automatic pit control.
  if(c.id&&z>gate+14&&z< -104&&crossingTraffic(c,race,z)){
    c.pitting=false
    c.pitPhase=''
    c.lane=c.x
    c.tactic='line'
    resetTyres(c)
    return
  }
  if(z>=release){
    c.pitting=false
    c.pitPhase=''
    c.lane=c.x
    c.tactic='line'
    if(!c.id){
      // This notice hides the next corner and braking cues. Leave them
      // room if the driver can reach Turn 1 within the usual 2.2 s.
      // Allow the same 18 m/s² of acceleration as the merge check.
      const full=2.2,turn=s.track.turns?.[0]?.start
      const near=turn>z&&turn-z<=c.speed*full+9*full*full
      // Bring the cue forward by a full second. At steady display rates
      // this also keeps the later turn prompts on their usual frames.
      s.notify('Pit exit   /   You have control',near?full-1:full)
    }
    return
  }

  let distance=Infinity
  if(!c.pitServiced)distance=box-z
  // The divider ends just ahead. Only add a hold while the car
  // can still brake outside the racing surface. At station 85.5 the
  // inside corner of a pit car remains behind the edge of the road.
  const lastHold=85.5,hardStop=22
  const stopping=z+c.speed*c.speed/(2*hardStop)
  const turning=c.pitServiced&&z>=40&&(c.pitWaiting||stopping<=lastHold)&&race.cars.some(q=>{
    if(q===c||q.pitting||!(q.escape||q.escapeCount))return false
    // A car stranded on the opposite wall does not own this lane.
    // Keep tracking a right-side driver through a swing past centre.
    if(q.x<=0&&!(q.x> -3&&sin(q.yaw)>0))return false
    // A blocked driver can be stopped in either gear. Leave an
    // occupied path to the existing traffic check even in that case.
    if(q.speed<.08&&!q.shiftTime){
      if(q.gear>0&&q.escapeCount>=3)return false
      // A wall strike can precede a renewed attempt by a single tick.
      if(!q.escape?!q.wallTimer:q.escape.still>=.6&&!q.escape.clear)return false
    }
    const at=z+race.gap(c,q)
    return at>=60&&at<=release+40
  })
  if(c.pitServiced&&z>=40&&(z<=70||c.pitWaiting||turning)){
    // A late conflict can appear too close to the line for an ordinary
    // stop. The remaining braking distance still fits on the pit side.
    const wait=turning||mergeConflict(c,race,z)
    if(wait&&!c.pitWaiting)c.pitHold=max(70,min(lastHold,z+c.speed*c.speed/18))
    c.pitWaiting=wait
    if(wait)distance=max(0,c.pitHold-z)
  }
  // One service bay. A following car queues at least eight metres back.
  let leaderSpeed=Infinity
  for(const q of race.cars){
    // Classified copies are parked as inert pit cars to preserve car IDs.
    // They occupy no space in the queue on the extended results timeline.
    if(q===c||(active&&!active.has(q)))continue
    const gap=race.gap(c,q)
    if(gap<=0||gap>=50)continue
    if(q.pitting){
      leaderSpeed=min(leaderSpeed,sqrt(q.speed*q.speed+19*max(0,gap-8)))
      distance=min(distance,max(0,gap-7.8))
    }else if(c.pitServiced&&z>=70&&z+gap<=release+6){
      leaderSpeed=min(leaderSpeed,mergeSpeed(c,q,z+gap,gap,dt))
    }
  }
  const old=c.speed
  const approach=sqrt(limit*limit+2*c.pitDecel*max(0,-54-z))
  // Use the ordinary pit braking ramp unless a newly seen manoeuvre
  // needs a firmer stop just short of the edge.
  const ramp=sqrt(18*distance)
  const stopSpeed=c.pitWaiting&&c.pitHold===lastHold?max(old-hardStop*dt,ramp):ramp
  const desired=min(z<70?approach:32,leaderSpeed,z< -52?Infinity:stopSpeed)
  let v=min(desired,old+dt*(z>=70?6:7.5))
  if(z>=-52&&z<70)v=min(v,limit)
  let next=min(z+distance,z+v*dt)
  if(!c.pitServiced&&next>=box-.001){
    v=0
    next=box
    c.pitPhase='service'
    if(!c.serviceLeft)c.serviceLeft=tyreTime+(c.wingChange?wingTime:0)
    c.serviceLeft=max(0,c.serviceLeft-dt)
    if(c.serviceLeft<1e-7){
      c.serviceLeft=0
      if(c.wingChange)replaceWing(c)
      c.bent?.fill(0)
      c.toe?.fill(0)
      c.compound=c.replacement
      prepareCompound(c,c.compound==='Wet')
      if(race.surface?.weather){
        c.water.fill(race.surface.waterAt(c.s,c.x))
        if(!c.id)s.manualPit=false
      }
      c.pitServiced=true
      c.stops++
      c.stintStart=c.s
      c.pitPhase='exit'
      if(!c.id)s.notify((c.wingChange?'New wing':'Tyres fitted')+'   /   '+c.compound,2)
    }
  }else c.pitPhase=desired<.1?'queue':next< -52?'entry':next>=70?'merge':c.pitServiced?'exit':'lane'

  // Kinematic limiter control still drives the suspension, wheel rotations,
  // helmet, rev counter and audio. Keep yaw continuous for a post-spin visit.
  const x=path(c,next)
  const angle=atan((path(c,next+.1)-path(c,next-.1))*5)
  const bend=race.track.curvature(c.s)
  const yaw=wrap(angle-c.yaw)
  c.turn=yaw+bend*(next-z)
  c.yaw+=yaw
  c.heading=angle
  c.yawRate=c.turn/dt
  c.s=c.pitBase+next
  c.x=x
  c.speed=v
  c.steer=clamp(atan(c.yawRate*wheelbase/max(1,v)),-.38,.38)
  c.lock=c.steer/.38
  c.latG=clamp(c.yawRate*v/9.81,-3,3)
  c.longG=clamp((v-old)/dt/9.81,-3,2)
  c.throttle=v?clamp(.08+c.longG*.92):0
  c.brake=v?clamp(-c.longG*.65):1
  c.curb=c.impact=c.wallTimer=c.scrape=c.draft=0
  c.downforce=v*v*2.3
  // Feed the springs with the approach braking load and lateral transfer
  // as the car turns across the apron. Keep a small load on inside wheels.
  const weight=800*9.81,total=weight+c.downforce
  const front=.45-weight*c.longG*.29/(wheelbase*total)
  const left=clamp(.5+weight*c.latG*.29/(1.66*total),.05,.95)
  for(let i=0;i<4;i++){
    const axis=spins[i]
    c['omega'+axis]=v/.36
    c['spin'+axis]=(c['spin'+axis]+dt*v/.36)%(Math.PI*2)
    c.loads[i]=total*(i<2?front:1-front)*(xs[i]<0?left:1-left)
    c.temps[i]+=(26-c.temps[i])*(1-exp(-dt*.005))
  }
  c.spin=c.spinFL
  transmission(c,dt,false,0)
}

export function pits(s,dt){
  if(!s.pitsOpen)return
  const race=s.race
  const length=s.track.length
  for(const c of race.cars){
    if(!c.pitting){
      if(c.gear<0)continue
      const lap=floor((c.s-gate)/length)
      const approach=c.s-lap*length
      if(lap<1||lap>=s.totalLaps||approach>=gate+1.5||c.pitBase===lap*length)continue
      if(c.id)strategy(c,race,lap)
      if(!c.pitRequested||c.pitLap>lap)continue
      if(!enter(s,c,lap))continue
    }
    pitStep(s,c,dt)
  }
}

// The active offence and its anti-repeat latch have separate lifetimes.
// Rejoining before a timing line can start a clean lap immediately.
export const cutting=c=>c.outTime>=.08

// Count one excursion until the car has stayed back inside both lines.
// Like suspension(), project each axle's inside hub onto the road normal.
// The white line is part of the track. An impact is never a second test.
export function trackLimits(s,dt){
  const line=(s.track.paintEdge??s.track.width*.5)+1e-9
  for(const c of s.race.cars){
    if(c.pitting||s.results.has(c))continue
    const yaw=sin(c.yaw)*Math.sign(c.x),along=abs(cos(c.yaw))
    const inside=abs(c.x)-max(xs[1]*along+zs[1]*yaw,xs[3]*along+zs[3]*yaw)
    const outside=abs(c.x)+max(xs[1]*along-zs[1]*yaw,xs[3]*along-zs[3]*yaw)
    if(outside<=line){
      c.inTime+=dt
      if(c.inTime>=.25-1e-9)c.offTrack=false
    }else c.inTime=0
    if(inside>line)c.outTime+=dt
    else c.outTime=0
    if(!cutting(c))continue
    if(!c.invalidLap){
      if(c===s.player)s.invalidateLap('Track limits')
      else c.invalidLap=true
    }
    if(c.offTrack)continue
    c.offTrack=true
    c.warnings++
    const penalty=!s.solo&&c.warnings%3===0
    if(penalty)c.penalty+=3
    if(c===s.player){
      // Lap, gear and radio messages have their own lifetimes. The ruling
      // must survive a crossing on this very step, even at the flag.
      const result=s.solo?(s.start===null?'Before timing':'Lap invalid'):
        penalty?'+3 s applied':c.warnings%3===2?'2/3 · next +3 s':'1/3'
      s.trackRuling(result)
    }
  }
}

// Only interpolate within a forward crossing. A stationary or reversing car
// beyond a timing line cannot generate a time before the start of the tick.
export function crossedAt(time,dt,before,after,line){
  if(before>line||after<line||after<=before)return null
  return time-dt*(after-line)/(after-before)
}

// Complete the mandatory review before reporting the player's place.
// Only the optional tail can yield, always on the same isolated race.
export function settlePenalties(s,dt){
  if(s.pendingResults!==undefined)return
  // A trailing Weekend driver can still be taking service or approaching
  // the final pit entry. The results copy cannot make new pit calls and
  // ignores parked cars. Keep the original ruling on these grids.
  if(s.stage==='race'&&s.lateWindow){
    const finalStraight=(s.totalLaps-1)*s.track.length
    if(s.round!=null||s.race.cars.some(c=>!s.results.has(c)&&(c.pitting||c.s<finalStraight)))s.lateWindow=0
  }
  const review=finishReview(s,dt)
  if(!review.next().done)s.pendingResults=review
  else if(s.lateWindow)s.pendingResults=null
}

function* finishReview(s,dt){
  const live=s.race
  let mandatory=max(...s.results.values())
  const cutoff=s.lateWindow?s.rawTime(s.player)+s.lateWindow:0
  let deadline=max(mandatory,cutoff)
  if(deadline<=live.time||s.results.size===live.cars.length)return
  // Allow 120 m/s for the shorter inside radius, plus room for contact.
  const reach=(deadline-live.time)*120
  if(!live.cars.some(c=>!s.results.has(c)&&s.finish-c.s<=reach+10))return
  const race=Object.assign(Object.create(Object.getPrototypeOf(live)),live,
    structuredClone({cars:live.cars,touches:live.touches}))
  if(live.wet||live.surface?.weather){
    race.surface=Object.assign(Object.create(Object.getPrototypeOf(live.surface)),structuredClone(live.surface))
  }
  const officials={race,track:race.track,results:new Map(),solo:false}
  function exclude(c){
    c.pitting=true
    c.pitPhase=''
    c.speed=0
  }
  const pending=new Map()
  for(const c of race.cars){
    if(s.results.has(live.cars[c.id]))exclude(c)
    else pending.set(c,live.cars[c.id])
  }
  // A rival assessed a penalty during review can extend the deadline.
  // Run everyone from the same clock, stopping as soon as even the
  // maximum approach speed cannot bring another driver into contention.
  const old=[],crossings=[],late=[]
  while(race.time<deadline&&pending.size){
    let nearest=Infinity
    for(const c of pending.keys()){
      old[c.id]=c.s
      nearest=min(nearest,s.finish-c.s)
    }
    if(nearest>(deadline-race.time)*120+10)break
    if(race.time>=mandatory)yield
    for(const c of race.cars)if(c.pitting&&c.pitPhase)pitStep(officials,c,dt,s.lateWindow?pending:null)
    race.step(dt,{})
    if(race.wet||race.surface?.weather)race.surface.step(race.cars,dt)
    trackLimits(officials,dt)
    crossings.length=0
    for(const c of pending.keys()){
      const at=crossedAt(race.time,dt,old[c.id],c.s,s.finish)
      if(at!==null)crossings.push({c,at})
    }
    // One finish can extend the review to another in the very same tick.
    if(crossings.length>1)crossings.sort((a,b)=>a.at-b.at)
    for(const {c,at} of crossings){
      if(at>deadline)break
      if(at<=mandatory){
        s.classify(pending.get(c),at,c.penalty)
        mandatory=max(mandatory,at+c.penalty)
        deadline=max(mandatory,cutoff)
      }else late.push([pending.get(c),at,c.penalty])
      pending.delete(c)
      exclude(c)
    }
  }
  // An extra arrival cannot extend the window. Publish the tail together.
  for(const [car,at,penalty] of late)s.classify(car,at,penalty)
}

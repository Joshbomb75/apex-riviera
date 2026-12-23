// All competitors use the same grip, propulsive power and braking model.
// Their differences come from their preferred lines, risks and timing.
const {abs,cos,max,min,sign,sin,tanh} = Math
const clamp = (x,lo=0,hi=1) => max(lo,min(hi,x))

// Pace is a fraction of the circuit braking profile. Attack determines how
// long the driver follows in the tow before making a move, defence how early
// they protect the inside line, and reserve how much battery they save.
export const drivers = [
  {style:'Player',       pace:1,    reaction:0,   attack:0,   defence:0,   reserve:0},
  {style:'Late braker',  pace:.976, reaction:.12, attack:.87, defence:.60, reserve:.22},
  {style:'Defender',     pace:.954, reaction:.14, attack:.46, defence:.99, reserve:.29},
  {style:'Attacker',     pace:.993, reaction:.16, attack:1,   defence:.82, reserve:.12},
  {style:'Slipstream',   pace:.965, reaction:.14, attack:.59, defence:.38, reserve:.37},
  {style:'Conservative', pace:.935, reaction:.19, attack:.31, defence:.25, reserve:.52},
  {style:'Opportunist',  pace:.951, reaction:.15, attack:.76, defence:.72, reserve:.30}
]

export function prepareRacecraft(c) {
  const driver=drivers[c.id%drivers.length]
  c.pace=driver.pace
  c.reaction=driver.reaction
  c.lane=c.x
  c.passing=null
  c.passSide=c.attackUntil=c.nextAttack=0
  c.defendUntil=c.nextDefence=c.defendLane=0
  c.tactic='line'
  c.energy=1
  c.drs=c.eligible=c.deploying=false
  c.detection=null
  c.qualified=false
  c.passage=[]
}

// Place a detection line a few metres after corner exit on each of the two
// longest straights. A zone can span s=0 without ending at the lap seam.
export function zonesFor(track){
  if(!track.turns?.length)return []
  return track.turns.map((turn,i)=>{
    const exit=i?track.turns[i-1].end:track.turns.at(-1).end-track.length
    return {start:exit+19,end:turn.start-35}
  }).filter(z=>z.end-z.start>125)
    .sort((a,b)=>(b.end-b.start)-(a.end-a.start)).slice(0,2)
}

export function detect(race,c,dt){
  c.eligible=false
  c.drs=false
  if(race.wet||race.surface?.weather?.drsOff||c.pitting||c.gear<0||c.speed<1||cos(c.heading)<.5)return
  const length=race.track.length
  for(let i=0;i<race.zones.length;i++){
    const z=race.zones[i]
    const lap=Math.floor((c.s-z.start)/length)
    const offset=c.s-lap*length-z.start
    if(offset>z.end-z.start)continue
    const key=lap*2+i
    if(c.detection!==key){
      c.detection=key
      c.qualified=false
      const elapsed=offset/max(1,c.speed*cos(c.heading))
      const at=race.time-elapsed
      // Record the crossing instant, rather than dividing the current
      // distance to the car ahead by an arbitrary constant speed.
      c.passage[i]=elapsed<2*dt?at:null
      for(const other of race.cars){
        if(c===other||other.pitting||other.gear<0)continue
        const past=other.passage[i]
        const ahead=race.gap(c,other)
        if(ahead<=0||ahead>=105)continue
        // A standing start or rejoining the track mid-zone may not have
        // a recorded passage. In that case estimate from the physical gap.
        const gap=past!=null&&c.passage[i]!=null?at-past:ahead/max(1,c.speed)
        if(gap>=0&&gap<1){
          c.qualified=true
          break
        }
      }
    }
    const solo=!(race.grandPrix??(race.cars.length>1))
    c.eligible=solo||(c.s>=length+85&&c.qualified)
    break
  }
}

// 4 MJ store with a 120 kW motor. The energy actually supplied is limited
// by the remaining charge. Braking recovers only a fraction of the existing
// brake work, so charging does not introduce extra pedal deceleration.
const capacity=4e6, motor=120000, mass=800
export function hybrid(c,race,input,dt){
  c.deploying=false
  if(c.gear<0)return
  if(c.brake>.025){
    const brakeWork=mass*c.speed*c.brake*race.tyres.peakBraking(c.speed)
    c.energy=min(1,c.energy+dt*min(motor,brakeWork*.33)*(1-c.lockup)/capacity)
    return
  }
  if(c.speed<22||c.speed>96||c.throttle<.65||c.cut||c.limiter||
    abs(c.beta)>.11||abs(c.heading)>.22||c.energy<=0)return
  if(c.id){
    const fight=c.tactic==='attack'||c.tactic==='defend'||c.tactic==='tow'
    const finishing=c.s>85+((race.totalLaps??3)-.5)*race.track.length
    const reserve=drivers[c.id%drivers.length].reserve
    if(!finishing&&c.energy<=reserve*(fight?.15:1))return
    if(abs(race.track.curvature(c.s+12))>.002||race.speedLimit(c.s+25)<c.speed+1)return
    if(!fight&&!finishing&&!c.eligible&&c.speed>58)return
  }else if(!input.deploy)return
  const watts=min(motor*c.throttle,c.energy*capacity/dt)
  c.energy=max(0,c.energy-watts*dt/capacity)
  c.power+=watts/(mass*c.speed*c.throttle)
  c.deploying=watts>0
}

// Cars entering or leaving pit control still share a short section of road.
// Their scripted path always exits on the driver's right.
export function pitTraffic(c){
  return c.x<7&&(c.pitPhase==='entry'||c.pitPhase==='merge')
}

// Evaluate the opening on each side at the projected time of overlap.
// Reject blocked lanes even when the ideal approach is on that side.
function chooseSide(race,c,q,d,edge,inside,availableLo,availableHi){
  const eta=clamp((d-5.4)/max(2,c.speed-q.speed),.32,1.05)
  const target=q.x+clamp(q.speed*sin(q.heading)*eta,-.95,.95)
  let reward=-Infinity,choice=0
  for(let side=-1;side<=1;side+=2){
    const lane=clamp(target+side*3.75,-edge,edge)
    if((lane-target)*side<2.75||lane<availableLo||lane>availableHi)continue
    let score=(inside===side?.98:0)-.31*abs(lane-c.x)-.3*abs(lane)/edge
    for(const r of race.cars){
      if(r===c||r===q||(r.pitting&&!pitTraffic(r)))continue
      const gap=race.gap(c,r)
      const overlap=gap+(r.speed-c.speed)*eta
      if(abs(overlap)>9&&abs(gap)>8)continue
      const otherLane=r.x+clamp(r.speed*sin(r.heading)*eta,-1,1)
      if(abs(otherLane-lane)<2.7){score=-Infinity;break}
      if(abs(otherLane-lane)<3.5)score-=2
    }
    if(score>reward){reward=score;choice=side}
  }
  return choice
}

// Start lifting early enough to settle behind a braking car. The clearance
// is bumper-to-bumper along the local radius, including around the lap seam.
// A car on the point of passing can keep accelerating as soon as the paths
// separate. A vehicle facing backwards is not a lead car moving at full pace.
export function followingSpeed(race,c,q,d,dx){
  const v=c.speed*cos(c.heading),ahead=q.speed*cos(q.heading)
  if (v<0 || d>12+v*1.45) return Infinity
  const obstacle=abs(sin(q.yaw))*1.75
  const side=q.x-c.x
  const drift=q.speed*sin(q.heading)-c.speed*sin(c.heading)
  const eta=clamp((d-5.42)/max(2,v-ahead),0,.36)
  const predicted=abs(side+clamp(drift*eta,-1,1))
  if (min(dx,predicted)>2.22+obstacle) return Infinity
  const arc=1-race.track.curvature(c.s)*(c.x+q.x)*.5
  const braking=max(0,-q.longG*9.81)
  const room=d*arc-6.45-(race.wet?.42:0)
  const pace=max(0,ahead-.13*braking)
  // Leave a small reserve against changes in relative speed in the wet.
  const decel=race.tyres.peakBraking(c.speed)*.62*(race.surface?.weather?min(1,...c.grip):1)
  const approach=room>0?min(room*1.32,Math.sqrt(2*decel*room)):3*room
  return max(0,pace+approach)
}

export function planOpponent(race,c,dt){
  const {s,speed:v,x}=c
  const k=race.track.curvature
  const driver=drivers[c.id%drivers.length]
  const side=c.id%2?-1:1
  const line=2.7*tanh(110*k(s+9))-1.9*tanh(110*k(s+49))
  const slippery=race.wet||race.surface?.weather?.drsOff
  const edge=race.track.width*.5-(slippery?2.15:1.95)
  // The preferred line leaves room for another wheel width of tarmac.
  // In a fight use it, instead of squeezing the inside car against a rival.
  const verge=race.track.width*.5-.92
  const straight=abs(k(s+5))<.002
  const inside=sign(k(s+55)||k(s+103)||k(s+160))||side
  let lane=s<100?(c.gridLane??2.5*side):line+.32*side
  let lo=-verge,hi=verge,stopped=null
  let ahead=null,dist=22+1.2*v,threat=null,behind=12+v*(.15+.36*driver.defence)
  c.tactic='line'
  for(const q of race.cars){
    if(c===q)continue
    const d=race.gap(c,q)
    if(q.pitting){
      if(pitTraffic(q)&&d>-6&&d<max(24,v*.85))hi=min(hi,max(-edge,q.x-3.2))
      continue
    }
    const dx=abs(x-q.x)
    if(d>0&&d<dist&&dx<3.7&&v+3>q.speed){dist=d;ahead=q}
    if(d<0&&-d<behind&&q.speed>v-.7&&dx<3.5){behind=-d;threat=q}
    if((q.speed<10||cos(q.heading)<.5)&&d>-6&&d<90&&race.time>3)stopped=q
    const closing=(v-q.speed*cos(q.heading))*sign(d)
    if(abs(d)<10+max(0,closing)*.65&&dx>1.1){
      const projected=q.x+clamp(q.speed*sin(q.heading)*.33,-1.5,1.5)
      if(x<q.x)hi=min(hi,projected-3.35)
      else lo=max(lo,projected+3.35)
    }
  }
  if(c.passing){
    const gap=race.gap(c,c.passing)
    if(c.passing.pitting||gap< -8||gap>max(26,v*.61)||gap>7&&race.time>c.attackUntil){
      c.passing=null
      c.nextAttack=race.time+1.15
    }
  }
  // Beyond reach, tuck in for the tow. As closing speed grows, pull out
  // sooner. A less aggressive driver waits for a bigger advantage.
  if(ahead&&!c.passing&&(s>95||v>ahead.speed+6)){
    const closing=v-ahead.speed
    const attackRange=10+8*driver.attack+max(0,closing)*(1.02+driver.attack*.43)
    const chance=closing>1.5-driver.attack*2.2||c.pace>ahead.pace||c.eligible
    if(dist<attackRange&&((chance&&straight&&race.time>c.nextAttack)||dist<8.8||ahead===stopped)){
      const pass=chooseSide(race,c,ahead,dist,edge,inside,lo,hi)
      if(pass){c.passing=ahead;c.passSide=pass;c.attackUntil=race.time+2.3+driver.attack*.7}
    }else if(straight&&dist>14&&dist<76){
      c.tactic='tow'
      lane=clamp(ahead.x,-3.3,3.3)
    }
  }
  if(c.passing){
    c.tactic='attack'
    c.defendUntil=0
    lane=c.passing.x+c.passSide*3.85
  }else if(threat&&threat.s-c.s>race.track.length*.5){
    // Give the faster car a predictable path on the racing line when lapped.
    c.tactic='yield'
    lane=sign(x||side)*3.65
  }else if(s>100&&straight&&c.tactic==='line'){
    // Commit to one early inside move. Do not track a pursuer's steering,
    // change line under braking, or defend after an overlap has begun.
    if(threat&&behind>10&&race.time>=c.nextDefence&&c.brake<.1&&
        v>25&&threat.speed-v<9&&dist>18){
      c.defendLane=inside*(1.3+1.9*driver.defence)
      c.defendUntil=race.time+.72+driver.defence*.85
      c.nextDefence=race.time+4
    }
    if(c.defendUntil>race.time){
      c.tactic='defend'
      lane=c.defendLane
    }
  }
  if(stopped){
    // At speed, cutting across a parked car to claim the preferred lane
    // can put the nose straight into it. Keep an established passing side
    // if the verge and the other drivers still leave us a full lane.
    const gap=x-stopped.x
    const obstacle=1.75*abs(sin(stopped.yaw))
    const turning=stopped.escape&&stopped.speed<.5
    const keep=turning||c.roadSpec&&straight&&v>10&&stopped.speed<=.25&&abs(gap)>2.22+obstacle
    // A few centimetres less than the preferred width does not mean
    // the whole lane is blocked. Keep a margin over followingSpeed.
    const safe=max(3.35,2.57+obstacle)
    const room=turning?max(3.5,3.35+obstacle):safe
    const right=stopped.x+safe<=hi, left=stopped.x-safe>=lo
    if(keep&&right&&(gap>0||!left))lo=max(lo,min(hi,stopped.x+room))
    else if(keep&&left)hi=min(hi,max(lo,stopped.x-room))
    else if((x>stopped.x&&stopped.x<edge-2.8)||stopped.x<2.8-edge)lo=max(lo,stopped.x+3.5)
    else hi=min(hi,stopped.x-3.5)
  }
  lane=clamp(lane,-edge,edge)
  lane=lo>hi?clamp((lo+hi)*.5,-verge,verge):clamp(lane,lo,hi)
  const shift=(slippery?4:6)*dt*(.91+.15*driver.attack)
  c.lane+=clamp(lane-c.lane,-shift,shift)
  // Protect a claimed lane immediately. The car still has to turn on its
  // tyres and is subject to the same steering rate and force limits.
  if(lo<=hi)c.lane=clamp(c.lane,lo,hi)
  // When pulling away from a multi-point turn, aim at the passing
  // lane before the nose reaches the next stopped car. Restore the
  // normal preview at road speed.
  const look=max(c.escapeCount&&stopped?.escape?5:10,(slippery?.42:.38)*v)
  const turn=k(s+v*.105)
  const correction=2*(c.lane-x)/(look*look)-2.2*c.heading/look
  const command=turn/(1-x*turn)+correction
  return clamp(command/race.tyres.steeringLock(v),-1,1)
}

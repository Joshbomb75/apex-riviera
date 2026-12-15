import * as course from './course.js'
import {cabinState} from '../cabin.js'
import {approachCue} from '../flight/approach.js'
import {reverseCue} from '../flight/ground.js'
import {eventHud} from '../eventHud.js'
import {Vector3} from 'three'
import {length,launch,turnIn,turnOut,dock,touchdown,ring,gates,distance,reference,sample} from './course.js'
import {launchSpeed} from './race.js'
import {dockSpeed,dockLimits} from './dock.js'
import {onFinal,dockForecast,brakeDistance} from './guidance.js'

const m=v=>Math.max(0,Math.ceil(v))+' m'
const signed=v=>(Math.round(v)>0?'+':'')+Math.round(v)
const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}

// Draw direction and velocity separately. Projection uses the actual camera
// orientation, roll and field of view, with no parallax from a chase offset.
const point=new Vector3()
function bearing(el,camera,yaw,pitch){
  const h=Math.cos(pitch)
  point.set(Math.sin(yaw)*h,Math.sin(pitch),-Math.cos(yaw)*h)
    .multiplyScalar(100).add(camera.position).project(camera)
  const hidden=point.z>1||Math.abs(point.x)>.85||Math.abs(point.y)>.6
  el.style.display=hidden?'none':''
  if(!hidden){
    el.style.left=(50+50*point.x)+'%'
    el.style.top=(50-50*point.y)+'%'
  }
}

// Indicate a correction for the projected position one second from now,
// so the pilot sees when to arrest drift before overshooting the next gate.
export function burnCue(p){
  const s=distance(p.s),f=sample(s)
  const right=p.vx*Math.cos(f.yaw)-p.vz*Math.sin(f.yaw)
  const lateral=-p.x-.95*right
  const vertical=reference(s+.95*p.speed).y-p.y-.95*p.vertical
  const lead=s+.18*p.speed,bend=lead>=turnIn&&lead<turnOut
  const steer=bend?Number(lateral>=-1.1):Math.abs(lateral)>1.6?Math.sign(lateral):0
  const pitch=Math.abs(vertical)>.55?Math.sign(vertical):0
  const approach=onFinal(p)
  const brake=approach&&p.vz>dockSpeed+2&&dock-s<=brakeDistance(p.vz)
  const coast=approach&&p.vz<=dockSpeed+2&&p.vz>=dockLimits.minSpeed&&!steer
  return {steer,pitch,brake,coast}
}

const kmh=v=>Math.round(v*3.6)
const side=(value,unit)=>Math.abs(value)<.1?'Centre':Math.abs(value).toFixed(1)+' '+unit+(value<0?' left':' right')
const pct=n=>Math.max(4,Math.min(96,n))+'%'

// A white cursor is the live reading. The hollow diamond shows the
// projected crossing and the green strips mark the accepted intervals.
function dockReadout(speed,vector){
  const el=document.createElement('div')
  const {minSpeed,maxSpeed,maxOffset,maxDrift}=dockLimits
  el.id='orbitDock'
  el.hidden=true
  el.innerHTML=`
    <div>${kmh(minSpeed)}–${kmh(maxSpeed)} km/h<strong>Aim ${kmh(dockSpeed)}</strong></div>
    <div class="dockScale"><i></i><u></u></div>
    <div>Offset ±${maxOffset} m<strong></strong></div>
    <div>If coasting<strong></strong></div>
    <div class="dockScale"><i></i><u></u></div>
    <div>Drift<strong></strong></div>`
  vector.before(el)
  const [,band,offset,coast,line,drift]=el.children
  const speedMark=v=>pct(100*v/115)
  const offsetMark=x=>pct(50+25*x/maxOffset)
  band.style.setProperty('--low',speedMark(minSpeed))
  band.style.setProperty('--high',speedMark(maxSpeed))
  band.lastElementChild.style.left=speedMark(dockSpeed)
  function update(c,d,auto){
    el.hidden=!d
    speed.classList.toggle('braking',!!d?.brake&&!auto)
    if(!d)return
    const slow=c.vz<minSpeed,fast=c.vz>maxSpeed
    const status=slow?'Too slow':auto?(fast?'Matching speed':'In speed band'):
      d.brake?'Brake now':c.vz>dockSpeed+2?'Brake in '+m(d.brakeIn):'In speed band'
    set(speed.lastElementChild,status)
    band.firstElementChild.style.left=speedMark(c.vz)
    band.classList.toggle('outside',slow||fast)
    set(offset.lastElementChild,side(c.x,'m'))
    set(coast.firstChild,d.inside?'At cutoff':'If coasting')
    set(coast.lastElementChild,side(d.projected,'m'))
    line.firstElementChild.style.left=offsetMark(c.x)
    line.lastElementChild.style.left=offsetMark(d.projected)
    line.classList.toggle('outside',Math.abs(c.x)>maxOffset)
    coast.classList.toggle('outside',d.wide)
    set(drift.lastElementChild,Math.abs(c.vx)<.1?'Steady':side(-c.vx,'m/s'))
    drift.classList.toggle('outside',Math.abs(c.vx)>maxDrift)
    offset.classList.toggle('outside',Math.abs(c.x)>maxOffset)
  }
  return update
}

export function orbitHud(){
  const {start,showReplay,hide,cue,speed,views,detail:vector,aim}=eventHud('orbit',course,`<div id="orbitAim">
      <svg viewBox="-20 -10 40 20" id="orbitNose"><path d="M-19 1h10L0 5L9 1h10"/></svg>
      <svg viewBox="-20 -15 40 30" id="orbitTravel"><circle r="7"/><path d="M-19 0h12M0-7v-7M7 0h12"/></svg>
    </div>`)
  const readDock=dockReadout(speed,vector)
  const retry=document.createElement('div')
  retry.id='orbitRecovery'
  retry.className='raceRecovery'
  cue.append(retry)
  let lastCue=null,cueTime=0,resets=0
  function drive(r,view,hidden,pad,key,camera){
    if(!start(r,view,hidden))return
    const p=r.player,s=distance(p.s),f=sample(s)
    const seal=cabinState(p.canopy,s>=dock)
    vector.classList.toggle('locking',p.canopy>0&&p.canopy<.985)
    const gate=gates[p.gates],air=p.air,approach=air&&!gate
    const mode=r.assist?'Guided':'Direct'
    const final=onFinal(p)?dockForecast(p):null
    const auto=r.assist||r.approach==='assist'
    const recovery=p.ghost>0&&r.message
    readDock(p,view<=2?final:null,auto)
    aim.hidden=!air||p.capture||!camera?.isCamera||view>2
    if(!aim.hidden){
      const yaw=p.heading-f.yaw
      bearing(aim.firstElementChild,camera,yaw,p.pitch)
      bearing(aim.lastElementChild,camera,yaw+p.drift,p.climb)
    }
    let label='',guide='',warn=false
    // The second checkpoint is mid-turn. Show the new burn immediately
    // and keep the reason for the retry below it while contact is disabled.
    if(!air||r.assist||p.resets!==resets)lastCue=null
    resets=p.resets
    retry.hidden=!air||!recovery
    set(retry,retry.hidden?'':r.message)
    const reverse=reverseCue(r)
    if(reverse){
      label=reverse.label;guide=reverse.guide;warn=!!reverse.warn
    }else if(r.countdown>0){
      label='Hold '+(pad?'RT':key('KeyW'))+' to start'
      guide=String(Math.ceil(r.countdown))
    }else if(!air&&r.message){
      label=recovery?'Recovery':'Earthrise'
      guide=r.message
      warn=p.ghost>0
    }else if(p.capture){
      label='Touchdown   /   '+m(touchdown-s)
      guide='Magnetic lock'
    }else if(air){
      label=gate?'Gate 0'+(p.gates+1)+'   /   '+m(gate.s-s):(recovery?'Dock retry':'Dock')+'   /   '+m(dock-s)
      if(r.assist){
        guide=approach?'Docking approach':s<turnIn?'Outbound':s<turnOut?'Orbital turn':'Inbound'
      }else{
        // Hold pilot instructions long enough to read when an axis
        // hovers at the dead zone. The reticles themselves stay live.
        if(!lastCue||r.time-cueTime>=.12||r.time<cueTime){
          lastCue=burnCue(p)
          cueTime=r.time
        }
        const {steer,pitch,brake,coast}=lastCue
        const axis=steer>0?'Right':steer<0?'Left':brake?'':'Straight'
        const burn=coast?'Coast':brake?'Brake '+axis:axis
        guide=burn+'   /   '+(pitch>0?'Climb':pitch<0?'Descend':'Level')
        warn=brake
      }
    }else if(s<launch){
      label='Launch   /   '+m(launch-s)
      warn=s>220&&p.speed<launchSpeed
      guide=warn?'Accelerate   /   160 km/h':p.jets===1?'Ready for release':
        p.jets>0?'Jets extending':p.canopy>0?seal:'Full throttle'
    }else if(s<ring){
      label='Right turn   /   '+m(ring-s)
      guide='Station ring'
    }else{
      label=(r.lap===r.totalLaps?'Finish':'Next lap')+'   /   '+m(length-s)
      guide=r.assist?'Station ring':'Hold right'
    }
    const prompt=approachCue(r,s,gates,dock,guide)
    cue.classList.toggle('final',!!prompt)
    if(prompt){label=prompt.label;guide=prompt.guide;warn=prompt.warn}
    if(final){
      if(final.inside){
        label='Capture closes   /   '+m(final.available)
        guide=final.issue||'Aligned'
        warn=!!final.issue
      }else if(!r.assist&&r.approach==='cues'&&final.remaining<90&&final.issue&&!final.brake){
        guide=p.vz<dockLimits.minSpeed?'Add thrust':final.issue
        warn=true
      }
    }
    cue.classList.toggle('warn',warn)
    set(cue.firstElementChild,label)
    set(cue.children[1],guide)

    const pilot=r.assist?'Guided':r.approach==='assist'?'Assist':r.approach==='cues'?'Cues':'Manual'
    set(speed.firstElementChild,final?'Dock speed   /   '+pilot:air?mode+'   /   Zero-g':mode+'   /   Gear '+(p.gear===-1?'R':p.gear))
    set(speed.children[1],String(kmh(final?p.vz:p.speed)))
    const vectoring=Math.abs(p.jetX)>.02||Math.abs(p.jetY)>.02
    if(!final||view>2)set(speed.lastElementChild,approach?'Target   '+kmh(dockSpeed)+' km/h':
      air?(p.reverse>.04?'Retro thrust':p.thrust>.04?'Thrust':vectoring?'Vectoring':'Coasting'):views[view])
    const elevated=air||p.canopy>0
    set(vector.firstElementChild,air?'Height above deck':elevated?'Canopy':'Sector')
    set(vector.children[1],air?p.y.toFixed(1)+' m':elevated?Math.round(100*p.canopy)+'%':s<launch?'Launch':'Ring')
    const offset=Math.abs(p.x)<1?'Centred':Math.abs(p.x).toFixed(1)+(p.x<0?' m left':' m right')
    const axis=final?'Nose '+signed(p.heading*180/Math.PI)+'°':approach?offset:signed(p.drift*180/Math.PI)+'° drift'
    vector.classList.toggle('risk',!!final&&final.remaining<90&&(
      Math.abs(p.vertical)>dockLimits.maxVertical||p.y<dockLimits.minHeight||
      p.y>dockLimits.maxHeight||Math.abs(p.heading)>dockLimits.maxHeading))
    set(vector.lastElementChild,air?signed(p.vertical)+' m/s   ·   '+axis:
      elevated?seal+'   /   Jets '+Math.round(100*p.jets)+'%':m(length-s)+'   to line')
  }
  return {drive,showReplay,hide}
}

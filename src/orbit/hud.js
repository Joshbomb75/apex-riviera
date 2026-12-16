import * as course from './course.js'
import {cabinState} from '../cabin.js'
import {approachCue} from '../flight/approach.js'
import {reverseCue} from '../flight/ground.js'
import {eventHud,roadGear} from '../eventHud.js'
import {replayOnly} from '../flight/camera.js'
import {Vector3} from 'three'
import {length,launch,turnIn,turnOut,dock,ring,gates,distance,reference,sample} from './course.js'
import {launchSpeed} from './race.js'
import {captureEnd,dockLimits} from './dock.js'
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
  // At racing speed a short jet pulse can change drift by 8 m/s.
  // Allow half the dock margin to avoid alternating left and right cues.
  const margin=onFinal(p)?dockLimits.maxOffset*.5:1.6
  const steer=bend?Number(lateral>=-1.1):Math.abs(lateral)>margin?Math.sign(lateral):0
  const pitch=Math.abs(vertical)>.55?Math.sign(vertical):0
  // The side jets can correct the line at any throttle position.
  return {steer,pitch,brake:false,coast:false}
}

const kmh=v=>Math.round(v*3.6)
const side=(value,unit)=>Math.abs(value)<.1?'Centre':Math.abs(value).toFixed(1)+' '+unit+(value<0?' left':' right')
const pct=n=>Math.max(4,Math.min(96,n))+'%'

// The white cursor shows lateral position. The hollow diamond predicts
// the crossing if the driver coasts. The green strip spans the dock.
function dockReadout(vector){
  const el=document.createElement('div')
  const {maxOffset,maxDrift}=dockLimits
  el.id='orbitDock'
  el.hidden=true
  el.innerHTML=`
    <div>Offset ±${maxOffset} m<strong></strong></div>
    <div>If coasting<strong></strong></div>
    <div class="dockScale"><i></i><u></u></div>
    <div>Drift<strong></strong></div>`
  vector.before(el)
  const [offset,coast,line,drift]=el.children
  const offsetMark=x=>pct(50+25*x/maxOffset)
  function update(c,d){
    el.hidden=!d
    if(!d)return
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
  const readDock=dockReadout(vector)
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
    const recovery=p.ghost>0&&r.message
    readDock(p,replayOnly(view)?null:final)
    aim.hidden=!air||p.capture||!camera?.isCamera||replayOnly(view)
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
      label='Touchdown   /   '+m(captureEnd(p)-s)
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
        const {steer,pitch}=lastCue
        const burn=steer>0?'Right':steer<0?'Left':'Straight'
        guide=final?.hold?'Hold line':burn+'   /   '+(pitch>0?'Climb':pitch<0?'Descend':'Level')
      }
    }else if(s<launch){
      label='Launch   /   '+m(launch-s)
      warn=s>220&&p.speed<launchSpeed
      guide=warn?'Accelerate   /   160 km/h':p.jets===1?'Ready for release':
        p.jets>0?'Jets extending':p.canopy>0?seal:'Full throttle'
    }else if(s<ring){
      const brake=r.assist?0:brakeDistance(p.speed)
      const remaining=ring-s
      label='Turn 1 right   /   '+m(remaining)
      guide=!brake?'Station ring':remaining<=brake?'Brake point':'Brake point · '+m(remaining-brake)
    }else{
      label=(r.lap===r.totalLaps?'Finish':'Next lap')+'   /   '+m(length-s)
      guide=r.assist?'Station ring':'Hold right'
    }
    const prompt=approachCue(r,s,gates,dock,guide)
    cue.classList.toggle('final',!!prompt)
    if(prompt){label=prompt.label;guide=prompt.guide;warn=prompt.warn}
    if(final?.inside){
      label='Capture closes   /   '+m(final.available)
      guide=prompt?.warn?prompt.guide:final.issue||'Aligned'
      warn=!!final.issue
    }
    cue.classList.toggle('warn',warn)
    set(cue.firstElementChild,label)
    set(cue.children[1],guide)

    const pilot=r.assist?'Guided':r.approach==='assist'?'Assist':r.approach==='cues'?'Cues':'Manual'
    set(speed.firstElementChild,final?'Dock   /   '+pilot:air?mode+'   /   Zero-g':roadGear(p))
    set(speed.children[1],String(kmh(final?p.vz:p.speed)))
    const vectoring=Math.abs(p.jetX)>.02||Math.abs(p.jetY)>.02
    const slow=final&&p.vz<dockLimits.minSpeed
    speed.classList.toggle('risk',!!(final?.warning||final?.wide))
    if(final)set(speed.lastElementChild,slow?'Add thrust · '+kmh(dockLimits.minSpeed)+' km/h min':
      final.warning||(final.wide?'Wide of deck':final.issue?'Line up':'Aligned'))
    else set(speed.lastElementChild,p.capture?'Magnetic lock':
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

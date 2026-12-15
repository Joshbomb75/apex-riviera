import {cabinState} from '../cabin.js'
import {approachCue} from '../flight/approach.js'
import {specialHelp} from '../replayControls.js'
import {Vector3} from 'three'
import {length,launch,turnIn,turnOut,dock,touchdown,ring,gates,distance,reference,sample} from './course.js'
import {launchSpeed,dockSpeed} from './race.js'
import {duration} from '../session.js'

const mark=s=>'left:'+100*s/length+'%'
const views=['Cockpit','Chase','T-cam','Flyby','Mechanism']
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
  const approach=s>dock-400
  const brake=approach&&p.speed>dockSpeed+2&&
    (s>=dock-185||p.speed>Math.sqrt(dockSpeed**2+2*24*(dock-s-27)))
  const coast=approach&&p.speed<=dockSpeed+2&&!steer
  return {steer,pitch,brake,coast}
}

export function orbitHud(){
  const hud=document.createElement('div')
  hud.id='orbitHUD'
  hud.hidden=true
  hud.innerHTML=`
    <section id="orbitPlace"><small>Earthrise</small><b></b><span></span></section>
    <section id="orbitClock"><small>Event time</small><b></b></section>
    <section id="orbitCue"><small></small><b></b></section>
    <section id="orbitVector"><small></small><b></b><span></span></section>
    <section id="orbitSpeed"><small></small><b></b><em> km/h</em><span></span></section>
    <div id="orbitProgress"><i style="${mark(launch)};width:${100*(touchdown-launch)/length}%"></i>${gates.map(g=>'<em style="'+mark(g.s)+'"></em>').join('')}<b></b></div>
    <div id="orbitAim">
      <svg viewBox="-20 -10 40 20" id="orbitNose"><path d="M-19 1h10L0 5L9 1h10"/></svg>
      <svg viewBox="-20 -15 40 30" id="orbitTravel"><circle r="7"/><path d="M-19 0h12M0-7v-7M7 0h12"/></svg>
    </div>
    <div id="orbitFilm"><span></span><b></b><div><i></i></div></div>`
  document.body.insertBefore(hud,document.getElementById('film'))
  const [place,timer,cue,vector,speed,progress,aim,film]=hud.children

  let lastCue=null,cueTime=0
  function drive(r,view,hidden,pad,key,camera){
    hud.hidden=hidden&&!r.countdown
    if(hud.hidden)return
    hud.className=''
    const p=r.player,s=distance(p.s),f=sample(s)
    const seal=cabinState(p.canopy,s>=dock)
    vector.classList.toggle('locking',p.canopy>0&&p.canopy<.985)
    const gate=gates[p.gates],air=p.air,approach=air&&!gate
    const mode=r.assist?'Guided':'Direct'
    set(place.children[1],r.cars.length===1?'Solo':'P'+r.position+' / '+r.cars.length)
    set(place.children[2],'Lap '+r.lap+' / '+r.totalLaps)
    set(timer.firstElementChild,p.resets&&!r.tourRound?'No record · Recovery':'Event time')
    set(timer.lastElementChild,duration(r.time))
    progress.lastElementChild.style.left=100*s/length+'%'

    aim.hidden=!air||p.capture||!camera?.isCamera||view===3
    if(!aim.hidden){
      const yaw=p.heading-f.yaw
      bearing(aim.firstElementChild,camera,yaw,p.pitch)
      bearing(aim.lastElementChild,camera,yaw+p.drift,p.climb)
    }
    let label='',guide='',warn=false
    if(!air||r.assist)lastCue=null
    if(r.countdown>0){
      label='Hold '+(pad?'RT':key('KeyW'))+' to start'
      guide=String(Math.ceil(r.countdown))
    }else if(!air&&r.message){
      label=p.ghost?'Recovery':'Earthrise'
      guide=r.message
      warn=p.ghost>0
    }else if(p.capture){
      label='Touchdown   /   '+m(touchdown-s)
      guide='Magnetic lock'
    }else if(air){
      label=gate?'Gate 0'+(p.gates+1)+'   /   '+m(gate.s-s):'Dock   /   '+m(dock-s)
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
    const final=approachCue(r,s,gates,dock,guide)
    cue.classList.toggle('final',!!final)
    if(final){label=final.label;guide=final.guide;warn=final.warn}
    cue.classList.toggle('warn',warn)
    set(cue.firstElementChild,label)
    set(cue.lastElementChild,guide)

    set(speed.firstElementChild,air?mode+'   /   Zero-g':mode+'   /   Gear '+p.gear)
    set(speed.children[1],String(Math.round(p.speed*3.6)))
    const vectoring=Math.abs(p.jetX)>.02||Math.abs(p.jetY)>.02
    set(speed.lastElementChild,approach?'Target   '+Math.round(3.6*dockSpeed)+' km/h':
      air?(p.reverse>.04?'Retro thrust':p.thrust>.04?'Thrust':vectoring?'Vectoring':'Coasting'):views[view])
    const elevated=air||p.canopy>0
    set(vector.firstElementChild,air?'Height above deck':elevated?'Canopy':'Sector')
    set(vector.children[1],air?p.y.toFixed(1)+' m':elevated?Math.round(100*p.canopy)+'%':s<launch?'Launch':'Ring')
    const offset=Math.abs(p.x)<1?'Centred':Math.abs(p.x).toFixed(1)+(p.x<0?' m left':' m right')
    const axis=approach?offset:signed(p.drift*180/Math.PI)+'° drift'
    vector.classList.toggle('risk',approach&&!p.capture&&dock-s<65&&
      (Math.abs(p.x)>8||Math.abs(p.vertical)>7||p.y<-.7))
    set(vector.lastElementChild,air?signed(p.vertical)+' m/s   ·   '+axis:
      elevated?seal+'   /   Jets '+Math.round(100*p.jets)+'%':m(length-s)+'   to line')
  }

  function showReplay(replay,hidden,pad){
    hud.hidden=hidden
    hud.className='review'
    const {time,view,paused,speed:rate,clip}=replay
    set(film.children[0],'Replay    /    '+views[view]+'    /    '+(paused?'Paused  ':'')+rate+'×    /    '+duration(time-clip.start))
    set(film.children[1],specialHelp(replay,pad))
    film.lastElementChild.firstElementChild.style.width=100*(time-clip.start)/(clip.end-clip.start)+'%'
  }
  return {drive,showReplay,hide:()=>hud.hidden=true}
}

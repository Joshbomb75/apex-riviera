import {cabinState} from '../cabin.js'
import {approachCue} from '../flight/approach.js'
import {specialHelp} from '../replayControls.js'
import {length,gates,launch,split,merge,landing,waterIn,waterOut,hairpin,distance} from './course.js'
import {diveCue} from './race.js'
import {duration} from '../session.js'

const views=['Cockpit','Chase','T-cam','Flyby','Mechanism']
const m=n=>Math.round(Math.max(0,n))+' m'
const pct=n=>100*n/length+'%'
const put=(el,text)=>{if(el.textContent!==text)el.textContent=text}
const signed=n=>(n>.05?'+':'')+n.toFixed(1)

export function diveHud(){
  const hud=document.createElement('div')
  hud.id='diveHUD'
  hud.hidden=true
  hud.innerHTML=`
    <section id="divePlace"><small>Borealis Sound</small><b></b><span></span></section>
    <section id="diveClock"><small>Event time</small><b></b></section>
    <section id="diveCue"><small></small><b></b></section>
    <section id="diveDepth"><small></small><b></b><span></span></section>
    <section id="diveSpeed"><small></small><b></b><em> km/h</em><span></span></section>
    <div id="diveProgress"><i style="left:${pct(waterIn)};width:${pct(waterOut-waterIn)}"></i>${gates.map(g=>'<em style="left:'+pct(g.s)+'"></em>').join('')}<b></b></div>
    <div id="diveFilm"><span></span><b></b><div><i></i></div></div>`
  document.body.insertBefore(hud,document.getElementById('film'))
  const [place,timer,cue,depth,speed,progress,film]=hud.children

  function drive(r,view,hidden,pad,key){
    hud.hidden=hidden&&!r.countdown
    if(hud.hidden)return
    hud.className=''
    const p=r.player,s=distance(p.s),deep=(p.route||p.selection)===2
    const seal=cabinState(p.canopy,s>=waterOut)
    depth.classList.toggle('locking',p.canopy>0&&p.canopy<.985)
    const inWater=s>=waterIn&&s<waterOut
    const target=diveCue(p)
    const down=pad?'Stick ↑':key('KeyQ'),up=pad?'Stick ↓':key('KeyE')
    const assist=r.assist?'Assisted':'Direct'
    const gate=gates[p.gates]
    // Show only rivals already committed ahead, never reveal AI intent.
    const traffic=r.cars.filter(c=>c!==p&&c.air&&c.s>p.s&&c.s-p.s<105)
    const mode=p.air&&s<merge?(deep?'Current Channel':'Ice Slot'):assist
    put(place.children[1],r.cars.length===1?'Solo':'P'+r.position+' / '+r.cars.length)
    put(place.children[2],'Lap '+r.lap+' / '+r.totalLaps)
    put(timer.firstElementChild,p.resets&&!r.tourRound?'No record · Recovery':'Event time')
    put(timer.lastElementChild,duration(r.time))
    progress.lastElementChild.style.left=pct(s)
    hud.style.setProperty('--info',deep&&p.air?'#ffbb69':'#77ffed')
    let label=mode,text='',warn=false
    if(r.countdown>0){
      label='Hold '+(pad?'RT':key('KeyW'))+' to start'
      text=String(Math.ceil(r.countdown))
    }else if(p.ghost>0&&r.message){
      label='Recovery'
      text=r.message
      warn=true
    }else if(s<launch){
      label='Slipway   /   '+m(launch-s)
      text=p.jets>.92?'Fins deploying':p.covers>.9?'Waterjets':p.canopy>=.99?'Wheel fairings':p.canopy>0?seal:'Approach'
    }else if(p.air){
      const guide=target.pitch>0?up+'  Rise':target.pitch<0?down+'  Dive':'Hold depth'
      if(!r.assist&&!p.capture){
        label=mode+'   /   Aim '+m(p.targetDepth)
        if(s<split&&s>split-90)label=down+' at gate for deep'
        text=guide+(target.steer>0?'  →':target.steer<0?'  ←':'')
        warn=!!target.pitch
      }else if(s<split){
        const blocked=traffic.some(c=>c.route===1)
        label=blocked&&!deep?'Traffic in Ice Slot':'Split   /   '+m(split-s)
        text=deep?up+'  for Ice Slot':down+'  for Current Channel'
      }else if(s<merge){
        const closing=gate?.s===merge&&merge-s<125&&traffic.some(c=>c.route!==p.route&&c.s-p.s<22)
        warn=closing
        text=(closing?'Merge traffic':gate?.s===merge?'Merge':'Gate 02')+'   /   '+m((gate?.s??merge)-s)
      }else{
        label='Return ramp   /   '+m(landing-s)
        text=p.capture?'Ramp aligned':'Climb to surface'
      }
    }else if(s<hairpin+140){
      label='Wet tyres   /   Hairpin'
      text=s<hairpin?'Brake early   '+m(hairpin-s):'Ease on throttle'
      warn=true
    }else{
      label='Coast road   /   '+assist
      text=!r.assist&&target.brake?'Brake':m(length-s)+' to line'
      warn=!r.assist&&target.brake
    }
    const final=approachCue(r,s,gates,landing,text)
    cue.classList.toggle('final',!!final)
    if(final){label=final.label;text=final.guide;warn=final.warn}
    put(cue.firstElementChild,label)
    put(cue.lastElementChild,text)
    cue.classList.toggle('warn',warn)
    put(depth.firstElementChild,inWater?'Depth':p.canopy>0?'Cockpit seal':'Surface')
    put(depth.children[1],inWater?p.depth.toFixed(1)+' m':p.canopy>0?Math.round(100*p.canopy)+'%':p.wetTyres>0?'Wet':'Dry')
    put(depth.lastElementChild,inWater?signed(p.vertical)+' m/s  ·  '+m(p.targetDepth)+' target':
      p.canopy>0?seal+'   /   Jets '+Math.round(100*p.jets)+'%':views[view])
    put(speed.firstElementChild,inWater?'Waterjets':'Gear   '+p.gear)
    put(speed.children[1],String(Math.round(p.speed*3.6)))
    put(speed.lastElementChild,inWater&&p.current>.1?'Current  '+signed(p.current)+' m/s':assist)
  }

  function showReplay(replay,hidden,pad){
    hud.hidden=hidden
    hud.className='review'
    const {time,view,paused,speed:rate,clip}=replay
    put(film.children[0],'Replay    /    '+views[view]+'    /    '+(paused?'Paused  ':'')+rate+'×    /    '+duration(time-clip.start))
    put(film.children[1],specialHelp(replay,pad))
    film.lastElementChild.firstElementChild.style.width=100*(time-clip.start)/(clip.end-clip.start)+'%'
  }
  return {drive,showReplay,hide:()=>hud.hidden=true}
}

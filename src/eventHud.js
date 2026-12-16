import {raceMap} from './raceMap.js'
import {duration} from './session.js'
import {specialHelp} from './replayControls.js'
import {eventViews as views} from './flight/camera.js'

export const roadGear=p=>(p.manual?'Manual':'Auto')+' · Gear '+(p.gear===-1?'R':p.gear)

const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}

// The four gate events share their race shell, timing, map and replay.
// The event modules still own their flight, docking and dive instructions.
export function eventHud(kind,course,reticles=''){
  const hud=document.createElement('div')
  hud.id=kind+'HUD'
  hud.hidden=true
  const wing=kind==='flight'
  const level=wing?'Level':kind==='orbit'?'Vector':'Depth'
  hud.innerHTML=`
    <section id="${kind}Place" class="racePlace"><small></small><b></b><span></span></section>
    <section id="${kind}${wing?'Time':'Clock'}" class="raceClock"><small></small><b></b></section>
    <section id="${kind}Cue" class="raceCue"><small></small><b></b></section>
    <div class="raceReadout">
      <section id="${kind}Speed" class="raceSpeed"><small></small><b></b><em> km/h</em>${wing?'<div><i></i></div>':'<span></span>'}</section>
      <section id="${kind}${level}" class="raceLevel"><small></small><b></b><span></span></section>
    </div>
    <div id="${kind}Progress"></div>
    <div id="${kind}Film"><span></span><b></b><div><i></i></div></div>${reticles}`
  document.body.insertBefore(hud,document.getElementById('film'))
  const [place,timer,cue,readout,progress,film,aim]=hud.children
  const [speed,detail]=readout.children
  const drawMap=raceMap(hud)
  let active
  function start(r,view,hidden){
    hud.hidden=hidden&&!r.countdown
    if(hud.hidden)return false
    hud.classList.remove('review')
    readout.classList.toggle('cockpit',view===0)
    speed.hidden=view===0&&!r.player.air
    const route=course??r.route
    if(active!==route){
      active=route
      const mark=s=>'left:'+(100*s/route.length)+'%'
      const begin=route.waterIn??route.launch,end=route.waterOut??(wing?route.landing:route.touchdown)
      place.firstElementChild.textContent=route.name??(kind==='orbit'?'Earthrise':'Borealis Sound')
      progress.innerHTML=`<i style="${mark(begin)};width:${100*(end-begin)/route.length}%"></i>`+
        route.gates.map(g=>'<em style="'+mark(g.s)+'"></em>').join('')+'<b></b>'
    }
    set(place.children[1],r.cars.length===1?'Solo':'P'+r.position+' / '+r.cars.length)
    set(place.children[2],'Lap '+r.lap+' / '+r.totalLaps)
    set(timer.firstElementChild,r.player.resets&&!r.tourRound?'No record · Recovery':'Race time')
    set(timer.lastElementChild,duration(r.time))
    progress.lastElementChild.style.left=100*route.distance(r.player.s)/route.length+'%'
    drawMap(route,r)
    return true
  }
  function showReplay(replay,hidden,pad){
    hud.hidden=hidden
    if(hidden)return
    hud.classList.add('review')
    const {time,view,paused,speed:rate,clip,frame}=replay
    drawMap(course??frame.route,frame)
    set(film.children[0],'Replay    /    '+views[view]+'    /    '+(paused?'Paused  ':'')+rate+'×    /    '+duration(time-clip.start))
    set(film.children[1],specialHelp(replay,pad))
    film.lastElementChild.firstElementChild.style.width=100*(time-clip.start)/(clip.end-clip.start)+'%'
  }
  return {start,showReplay,hide:()=>hud.hidden=true,hud,speed,detail,cue,aim,views:{...views,rear:'Rear'}}
}

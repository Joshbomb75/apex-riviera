import {speedUnit,speedValue,speedText} from './speed.js'
import {pilotKeys} from './keyboard.js'
import {raceMap} from './raceMap.js'
import {duration} from './session.js'
import {specialHelp} from './replayControls.js'
import {eventViews as views} from './flight/camera.js'

const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}

// The four gate events share their race shell, timing, map and replay.
// The event modules still own their flight, docking and dive instructions.
export function eventHud(kind,settings,course,reticles='',readSpeed=p=>p.speed){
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
      <section id="${kind}Speed" class="raceSpeed"><small></small><b></b><em></em><strong class="raceGear"></strong>${wing?'<div><i></i></div>':'<span></span>'}</section>
      <section id="${kind}${level}" class="raceLevel"><small></small><b></b><span></span></section>
      <section class="pilotControls">
        <div>${wing?'Bank':kind==='orbit'?'Jets':'Steer'}<strong></strong></div>
        <div>${kind==='dive'?'Rise / dive':'Climb / descend'}<strong></strong></div>
        <div>Power / brake<strong></strong></div>
      </section>
    </div>
    <div id="${kind}Progress"></div>
    <div id="${kind}Film"><span></span><b></b><div><i></i></div></div>${reticles}`
  document.body.insertBefore(hud,document.getElementById('film'))
  const [place,timer,cue,readout,progress,film,aim]=hud.children
  const [speed,detail,controls]=readout.children
  const gear=speed.querySelector('.raceGear')
  const [steer,pitch,power]=controls.children
  function pilot(p,pad,wheel,key){
    // During magnetic capture the deck has control. On the slipway
    // the fins lock, but the driver's throttle and brake still work.
    controls.hidden=!p.air||p.capture&&kind==='orbit'
    if(controls.hidden)return
    controls.classList.toggle('arrows',!!settings?.pilotArrows&&!pad&&!wheel)
    steer.hidden=pitch.hidden=p.capture
    const k=pilotKeys(settings??{key})
    set(steer.lastElementChild,pad?'Stick ← →':wheel?'Wheel':k.left+' / '+k.right)
    set(pitch.lastElementChild,pad?'Pull / push':wheel?'Paddles + / −':k.up+' / '+k.down)
    set(power.lastElementChild,pad?'RT / LT':wheel?'Pedals':k.throttle+' / '+k.brake)
  }
  const drawMap=raceMap(hud)
  let active
  function start(r,view,hidden,pad,key,wheel){
    hud.hidden=hidden
    if(hud.hidden)return false
    hud.classList.remove('review')
    readout.classList.toggle('cockpit',view===0)
    // Contact, not deployment progress or the waterline, hands the
    // transmission back to the driver on the very first grounded frame.
    const p=r.player
    const denied=!p.air&&p.shiftDenied>0
    speed.hidden=view===0&&!p.air&&!denied
    gear.hidden=p.air||view===0
    pilot(p,pad,wheel,key)
    speed.classList.toggle('denied',denied)
    if(!p.air){
      set(gear,p.gear<0?'R':String(p.gear))
      set(speed.firstElementChild,denied?(p.gear<0?'Stop to shift':'Downshift blocked'):(p.manual?'Manual':'Auto')+' · Gear')
    }
    set(speed.children[1],String(speedValue(readSpeed(p),settings)))
    set(speed.children[2],' '+speedUnit(settings))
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
    const reason=r.player.resets?'Recovery':r.reversed?'Reverse':''
    set(timer.firstElementChild,reason&&!r.tourRound?'No record · '+reason:'Race time')
    set(timer.lastElementChild,duration(r.time))
    const progressMetres=r.gridStart<0&&r.player.s<0?0:route.distance(r.player.s)
    progress.lastElementChild.style.left=100*progressMetres/route.length+'%'
    drawMap(route,r)
    return true
  }
  function showReplay(replay,hidden,pad){
    hud.hidden=hidden
    if(hidden)return
    hud.classList.add('review')
    const {time,view,paused,speed:rate,clip,frame}=replay
    drawMap(course??frame.route,frame)
    const playback=(paused?'Paused ':'')+rate+'×'
    const velocity=speedText(readSpeed(frame.player),settings)
    set(film.children[0],['Replay',views[view],playback,duration(time-clip.start),velocity].join(' / '))
    set(film.children[1],specialHelp(replay,pad))
    film.lastElementChild.firstElementChild.style.width=100*(time-clip.start)/(clip.end-clip.start)+'%'
  }
  return {start,showReplay,hide:()=>hud.hidden=true,hud,speed,detail,cue,aim,views:{...views,rear:'Rear'}}
}

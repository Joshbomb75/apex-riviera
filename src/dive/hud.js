import * as course from './course.js'
import {cabinState} from '../cabin.js'
import {approachCue} from '../flight/approach.js'
import {reverseCue} from '../flight/ground.js'
import {eventHud,roadGear} from '../eventHud.js'
import {length,gates,launch,split,merge,landing,waterIn,waterOut,hairpin,distance} from './course.js'
import {diveCue,waterReverseCue} from './race.js'

const m=n=>Math.round(Math.max(0,n))+' m'
const put=(el,text)=>{if(el.textContent!==text)el.textContent=text}
const signed=n=>Math.abs(n)<.05?'0.0':(n>0?'+':'')+n.toFixed(1)

export function diveHud(){
  const {start,showReplay,hide,cue,speed,views,detail:depth,hud}=eventHud('dive',course)
  function drive(r,view,hidden,pad,key){
    if(!start(r,view,hidden))return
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
    hud.style.setProperty('--info',deep&&p.air?'#ffbb69':'#77ffed')
    let label=mode,text='',warn=false
    const reverse=p.ghost>0&&r.message?null:waterReverseCue(p)??reverseCue(r)
    if(reverse){
      label=reverse.label;text=reverse.guide;warn=!!reverse.warn
    }else if(r.countdown>0){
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
        if(!p.gates&&s<split&&s>split-90)label=down+' at gate for deep'
        text=guide+(target.steer>0?'  →':target.steer<0?'  ←':'')
        warn=!!target.pitch
      }else if(!p.gates&&s<split){
        const blocked=traffic.some(c=>c.route===1)
        label=blocked&&!deep?'Traffic in Ice Slot':'Split   /   '+m(split-s)
        text=deep?up+'  for Ice Slot':down+'  for Current Channel'
      }else if(gate){
        const closing=gate.s===merge&&merge-s<125&&traffic.some(c=>c.route!==p.route&&c.s-p.s<22)
        warn=closing
        text=(closing?'Merge traffic':gate.s===merge?'Merge':'Gate 02')+'   /   '+m(gate.s-s)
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
    const final=!reverse&&approachCue(r,s,gates,landing,text)
    cue.classList.toggle('final',!!final)
    if(final){label=final.label;text=final.guide;warn=final.warn}
    put(cue.firstElementChild,label)
    put(cue.lastElementChild,text)
    cue.classList.toggle('warn',warn)
    put(depth.firstElementChild,inWater?'Depth':p.canopy>0?'Cockpit seal':'Surface')
    put(depth.children[1],inWater?p.depth.toFixed(1)+' m':p.canopy>0?Math.round(100*p.canopy)+'%':p.wetTyres>0?'Wet':'Dry')
    put(depth.lastElementChild,inWater?signed(p.vertical)+' m/s  ·  '+m(p.targetDepth)+' target':
      p.canopy>0?seal+'   /   Jets '+Math.round(100*p.jets)+'%':views[view])
    put(speed.firstElementChild,p.air&&(p.waterReverse||p.vz>0)?'Reverse':inWater?'Waterjets':roadGear(p))
    put(speed.children[1],String(Math.round(p.speed*3.6)))
    put(speed.lastElementChild,inWater&&p.current>.1?'Current  '+signed(p.current)+' m/s':assist)
  }
  return {drive,showReplay,hide}
}

import * as course from './course.js'
import {guideStation} from '../flight/grid.js'
import {pilotKeys} from '../keyboard.js'
import {cabinState} from '../cabin.js'
import {approachCue} from '../flight/approach.js'
import {reverseCue} from '../flight/ground.js'
import {eventHud} from '../eventHud.js'
import {length,gates,launch,split,merge,landing,waterIn,waterOut,hairpin,distance} from './course.js'
import {diveCue,waterReverseCue} from './race.js'

const m=n=>Math.round(Math.max(0,n))+' m'
const put=(el,text)=>{if(el.textContent!==text)el.textContent=text}
const signed=n=>Math.abs(n)<.05?'0.0':(n>0?'+':'')+n.toFixed(1)

export function diveHud(settings){
  const {start,showReplay,hide,cue,speed,views,detail:depth,hud}=eventHud('dive',settings,course)
  const branch=document.createElement('strong')
  cue.insertBefore(branch,cue.lastElementChild)
  branch.hidden=true
  function drive(r,view,hidden,pad,key,camera,wheel){
    if(!start(r,view,hidden,pad,key,wheel))return
    const p=r.player,s=guideStation(r,distance),deep=(p.route||p.selection)===2
    const seal=cabinState(p.canopy,s>=waterOut)
    depth.classList.toggle('locking',p.canopy>0&&p.canopy<.985)
    const inWater=s>=waterIn&&s<waterOut
    const target=diveCue(p)
    const keys=pilotKeys(settings??{key})
    const down=pad?'Stick ↑':wheel?'Paddle −':keys.down
    const up=pad?'Stick ↓':wheel?'Paddle +':keys.up
    const roadAssist=r.road?.cars[0].stability??r.assist
    const assist=p.air?(r.assist?'Assisted':'Direct'):(roadAssist?'Road aids':'Driver')
    const lateral=target.steer>0?'→':target.steer<0?'←':''
    const gate=gates[p.gates]
    // Show only rivals already committed ahead, never reveal AI intent.
    const traffic=r.cars.filter(c=>c!==p&&c.air&&distance(c.s-p.s)>0&&distance(c.s-p.s)<105)
    const mode=p.air&&s<merge?(deep?'Current Channel':'Ice Slot'):assist
    hud.style.setProperty('--info',deep&&p.air?'#ffbb69':'#77ffed')
    let label=mode,text='',choice='',warn=false
    const reverse=p.ghost>0&&r.message?null:waterReverseCue(p)??reverseCue(r)
    if(reverse){
      label=reverse.label;text=reverse.guide;warn=!!reverse.warn
    }else if(p.ghost>0&&r.message){
      // A restart at the fork already faces a bend. Keep the correction
      // visible during the grace period without hiding the reason.
      label='Recovery'
      if(p.air&&p.retryFork&&!p.gates&&s<split){
        const lower=r.assist?deep:p.y<-24
        label=(lower?up+' for Ice Slot':down+(r.assist?'':' at gate')+' for deep')+
          (!r.assist&&lateral?'  '+lateral:'')
      }else if(p.air&&!r.assist&&!p.capture){
        const action=target.pitch>0?'Rise':target.pitch<0?'Dive':'Hold depth'
        label+='   /   '+action+' '+lateral
      }
      text=r.message
      warn=true
    }else if(s<launch){
      label='Slipway   /   '+m(launch-s)
      text=p.jets>.92?'Fins deploying':p.covers>.9?'Waterjets':p.canopy>=.99?'Wheel fairings':p.canopy>0?seal:'Approach'
    }else if(p.air){
      const guide=target.pitch>0?up+'  Rise':target.pitch<0?down+'  Dive':'Hold depth'
      if(!r.assist&&!p.capture){
        label=mode+'   /   Aim '+m(p.targetDepth)
        if(!p.gates&&s<split&&s>split-90)label=p.y<-24?up+' for Ice Slot':down+' at gate for deep'
        text=guide+(lateral?'  '+lateral:'')
        warn=!!target.pitch
      }else if(!p.gates&&s<split){
        const blocked=traffic.some(c=>c.route===1)
        // Assisted requests persist after release. The last row always
        // offers the other route until Gate 1 commits this one.
        choice=mode
        const state=blocked&&!deep?'Traffic in Ice Slot':p.selection?'Selected':'Default'
        label=state+'   /   '+m(split-s)
        text=deep?up+'  for Ice Slot':down+'  for Current Channel'
      }else if(gate){
        const closing=gate.s===merge&&merge-s<125&&traffic.some(c=>c.route!==p.route&&distance(c.s-p.s)<22)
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
      text=!roadAssist&&target.brake?'Brake':m(length-s)+' to line'
      warn=!roadAssist&&target.brake
    }
    const final=!reverse&&approachCue(r,s,gates,landing,text)
    cue.classList.toggle('final',!!final)
    if(final){label=final.label;text=final.guide;warn=final.warn}
    branch.hidden=!choice
    put(branch,choice)
    put(cue.firstElementChild,label)
    put(cue.lastElementChild,text)
    cue.classList.toggle('warn',warn)
    put(depth.firstElementChild,inWater?'Depth':p.canopy>0?'Cockpit seal':'Surface')
    put(depth.children[1],inWater?p.depth.toFixed(1)+' m':p.canopy>0?Math.round(100*p.canopy)+'%':p.wetTyres>0?'Wet':'Dry')
    put(depth.lastElementChild,inWater?signed(p.vertical)+' m/s  ·  '+m(p.targetDepth)+' target':
      p.canopy>0?seal+'   /   Jets '+Math.round(100*p.jets)+'%':views[view])
    if(p.air)put(speed.firstElementChild,p.waterReverse||p.vz>0?'Reverse':'Waterjets')
    put(speed.lastElementChild,inWater&&p.current>.1?'Current  '+signed(p.current)+' m/s':assist)
  }
  return {drive,showReplay,hide}
}

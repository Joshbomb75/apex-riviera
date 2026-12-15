import {approachCue} from './approach.js'
import {reverseCue} from './ground.js'
import {eventHud} from '../eventHud.js'
import {launchSpeed} from './race.js';

export function instruments(){
  const {start,showReplay,hide,cue,speed,views,detail:level}=eventHud('flight')
  const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}
  function drive(r,view,hidden,pad,key){
    if(!start(r,view,hidden))return
    const {launch,gates,distance,touchdown,north,south,turns,name}=r.route
    const p=r.player,s=distance(p.s);
    const air=p.air;
    const m=d=>Math.max(0,Math.ceil(d))+' m';
    const climb=Math.round(p.vertical);
    const wind=Math.round(Math.abs(p.wind));
    const flow=p.wake>.28?'Wake':wind?'Wind '+(p.wind>0?'→ ':'← ')+wind+' m/s':'Airspeed';
    set(speed.firstElementChild,air?flow:'Gear '+(p.gear===-1?'R':p.gear));
    set(speed.children[1],String(Math.round(p.speed*3.6)));
    speed.lastElementChild.firstElementChild.style.width=Math.round(100*Math.min(1,p.rpm))+'%';
    const ready=p.deploy>0;
    set(level.firstElementChild,air?'Above runway':ready?'Wing extension':'Next sector');
    set(level.children[1],air?p.y.toFixed(1)+' m':ready?Math.round(100*p.deploy)+'%':
      s<launch?'Launch':s<north?'North bend':s<south?'Bridge':'Finish');
    set(level.lastElementChild,air?(climb>0?'+':'')+climb+' m/s  ·  '+Math.round(Math.abs(p.bank)*180/Math.PI)+'° bank':views[view]);
    let label='',guide='',warn=false;
    const reverse=reverseCue(r)
    if(reverse){
      label=reverse.label;guide=reverse.guide;warn=!!reverse.warn
    }else if(r.countdown>0){
      label='Hold '+(pad?'RT':key('KeyW'))+' to launch';
      guide=String(Math.ceil(r.countdown));
    }else if(p.stall){
      warn=true;guide='Lower nose';label='Stall';
    }else if(r.message&&(!air||r.message.startsWith('Gate '+gates.length)||r.message==='Air contact')){
      guide=r.message;label=p.ghost?'Recovery':name;warn=r.message==='Air contact';
    }else if(air){
      const gate=gates[p.gates];
      if(gate){
        const distance=m(gate.s-s);
        label='Gate 0'+(p.gates+1)+(r.assist?'':'   /   '+distance);
        const dx=gate.x-p.x,dy=gate.y-p.y;
        guide=r.assist?distance:(Math.abs(dx)<3?'Centre':dx>0?'Right':'Left')+'   ·   '+(Math.abs(dy)<3?'Level':dy>0?'Climb':'Descend');
      }else{
        label='Touchdown   /   '+m(touchdown-s);
        guide=r.assist?'Guided approach':Math.abs(p.x)>3?p.x>0?'Move left':'Move right':climb < -6?'Raise nose':p.y>8?'Descend':'Level wings';
        warn=climb < -6;
      }
    }else if(s<launch){
      label='Ramp   /   '+m(launch-s);
      warn=s>launch-140&&p.speed<launchSpeed;
      guide=warn?'Accelerate   ·   188 km/h':ready?'Wings deploying':s>55?'Wings ready':'Full throttle';
    }else{
      for(const {start,end,dir,radius} of turns){
        if(s<start-(radius>300?155:310)||s>end)continue;
        const turn=(dir>0?'Right':'Left')+(radius>300?' sweep':' hairpin');
        label=turn+'   /   '+m(start-s);
        if(s>=start){label=turn;guide=dir>0?'Hold right':'Hold left'}
        else if(p.speed>r.speedLimit({...p,s:p.s+p.speed*.26})){guide='Brake';warn=true}
        else guide='Approach';
        if(r.assist){guide=s>=start?'Cornering':'Approach';warn=false}
        break;
      }
    }
    const final=approachCue(r,s,gates,touchdown,guide)
    cue.classList.toggle('final',!!final)
    if(final){label=final.label;guide=final.guide;warn=final.warn}
    cue.hidden=!guide;
    cue.classList.toggle('warn',warn);
    set(cue.firstElementChild,label);set(cue.lastElementChild,guide);
  }
  return {drive,showReplay,hide}
}

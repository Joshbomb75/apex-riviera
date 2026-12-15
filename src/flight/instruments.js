import {approachCue,landingDistances} from './approach.js'
import {reverseCue} from './ground.js'
import {eventHud} from '../eventHud.js'
import {launchSpeed,stallSpeed,minimumFlightSpeed} from './race.js';

export function instruments(){
  const {start,showReplay,hide,cue,speed,views,detail:level}=eventHud('flight')
  const [title,action]=cue.children
  const marks=document.createElement('div')
  marks.id='flightLanding'
  marks.hidden=true
  marks.innerHTML='<div>Ideal target<strong></strong></div><div>Last touchdown<strong></strong></div>'
  const [ideal,limit]=marks.querySelectorAll('strong')
  const retry=document.createElement('div')
  retry.id='flightRecovery'
  retry.className='raceRecovery'
  retry.hidden=true
  cue.append(marks,retry)
  const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}
  function drive(r,view,hidden,pad,key){
    if(!start(r,view,hidden))return
    const {launch,gates,distance,touchdown,north,south,turns,name}=r.route
    const p=r.player,s=distance(p.s);
    const air=p.air,recovery=p.ghost>0&&r.message;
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
    }else if(!air&&recovery){
      label='Recovery';guide=r.message;
    }else if(p.stall){
      warn=true;
      const gate=gates[p.gates];
      if(gate&&p.speed<stallSpeed){
        label='Gate 0'+(p.gates+1)+'   /   '+m(gate.s-s);
        guide='Throttle  ·  Min '+Math.ceil(minimumFlightSpeed*3.6)+' km/h';
      }else{
        label='Stall';guide='Lower nose';
      }
    }else if(r.message&&(!air||r.message==='Air contact')){
      guide=r.message;label=name;warn=r.message==='Air contact';
    }else if(air){
      const gate=gates[p.gates];
      if(gate){
        const distance=m(gate.s-s);
        label='Gate 0'+(p.gates+1)+(r.assist?'':'   /   '+distance);
        const dx=gate.x-p.x,dy=gate.y-p.y;
        guide=r.assist?distance:(Math.abs(dx)<3?'Centre':dx>0?'Right':'Left')+'   ·   '+(Math.abs(dy)<3?'Level':dy>0?'Climb':'Descend');
      }else{
        label=r.assist?'Guided landing':'Manual landing';
        guide=r.assist?'Land by red stripe':Math.abs(p.x)>3?p.x>0?'Move left':'Move right':
          climb < -6?'Raise nose':p.y>8?'Descend':Math.abs(p.bank)>.24?'Level wings':'Land by red stripe';
        warn=!r.assist&&climb < -6;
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
    const distances=landingDistances(r,s)
    marks.hidden=!distances
    cue.classList.toggle('final',!!distances)
    if(distances){
      set(ideal,distances.ideal===null?'Passed':distances.ideal+' m')
      set(limit,distances.limit+' m')
      marks.classList.toggle('late',distances.ideal===null)
    }
    const final=approachCue(r,s,gates,touchdown,guide)
    if(final){label=final.label;guide=final.guide;warn=final.warn}
    retry.hidden=!air||!recovery
    set(retry,retry.hidden?'':r.message)
    cue.hidden=!guide;
    cue.classList.toggle('warn',warn);
    set(title,label);set(action,guide);
  }
  return {drive,showReplay,hide}
}

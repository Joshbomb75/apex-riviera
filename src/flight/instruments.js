import {speedText,launchMessage} from '../speed.js'
import {approachCue,landingDistances} from './approach.js'
import {reverseCue} from './ground.js'
import {guideStation} from './grid.js'
import {eventHud} from '../eventHud.js'
import {launchSpeed,stallSpeed,minimumFlightSpeed} from './race.js';

export function instruments(settings){
  const {start,showReplay,hide,cue,speed,views,detail:level}=eventHud('flight',settings)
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
  function drive(r,view,hidden,pad,key,camera,wheel){
    if(!start(r,view,hidden,pad,key,wheel))return
    const {launch,gates,distance,touchdown,north,south,turns,name,bridge}=r.route
    const message=launchMessage(r.message,launchSpeed,settings)
    const p=r.player,s=guideStation(r,distance);
    const air=p.air,recovery=p.ghost>0&&r.message;
    const m=d=>Math.max(0,Math.ceil(d))+' m';
    const climb=Math.round(p.vertical);
    const wind=Math.round(Math.abs(p.wind));
    const flow=p.wake>.28?'Wake':wind?'Wind '+(p.wind>0?'→ ':'← ')+wind+' m/s':'Airspeed';
    if(air)set(speed.firstElementChild,flow);
    speed.lastElementChild.firstElementChild.style.width=Math.round(100*Math.min(1,p.rpm))+'%';
    const ready=p.deploy>0;
    set(level.firstElementChild,air?'Above runway':ready?'Wing extension':'Next sector');
    set(level.children[1],air?p.y.toFixed(1)+' m':ready?Math.round(100*p.deploy)+'%':
      s<launch?'Launch':s<north?'North bend':
      bridge&&s<bridge.start?'Ridge':bridge&&s>=bridge.end&&s<south?'Climb':s<south?'Bridge':'Finish');
    set(level.lastElementChild,air?(climb>0?'+':'')+climb+' m/s  ·  '+Math.round(Math.abs(p.bank)*180/Math.PI)+'° bank':views[view]);
    let label='',guide='',warn=false;
    // A fast wet landing can put the first braking point inside the
    // touchdown notice. Give the driver the full warning distance.
    const landed=!air&&r.message==='Touchdown';
    const reverse=reverseCue(r)
    if(reverse){
      label=reverse.label;guide=reverse.guide;warn=!!reverse.warn
    }else if(!air&&recovery){
      label='Recovery';guide=message;
    }else if(p.stall){
      warn=true;
      const gate=gates[p.gates];
      if(gate&&p.speed<stallSpeed){
        label='Gate 0'+(p.gates+1)+'   /   '+m(gate.s-s);
        guide='Throttle  ·  Min '+speedText(minimumFlightSpeed,settings,Math.ceil);
      }else{
        label='Stall';guide='Lower nose';
      }
    }else if(!landed&&r.message&&(!air||r.message==='Air contact')){
      guide=message;label=name;warn=r.message==='Air contact';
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
      guide=warn?'Accelerate   ·   '+speedText(launchSpeed,settings,Math.ceil):ready?'Wings deploying':s>55?'Wings ready':'Full throttle';
    }else{
      // Both circuits use the road car's braking aid after landing.
      // A pilot using guided flight can still be driving by hand.
      const assisted=r.road.cars[0].stability??r.assist;
      for(const [i,{start,end,dir,radius}] of turns.entries()){
        const ridge=bridge&&start>north&&start<south;
        const uphill=bridge&&start>=south;
        const sweep=ridge||radius>300;
        if(s<start-(sweep?155:310)||s>end)continue;
        const turn=uphill?'Right uphill':(dir>0?'Right':'Left')+(sweep?' sweep':' hairpin');
        if(s<start){
          label=turn+'   /   '+m(start-s);
          // The dry Frostfjord landing leaves little time to shed speed.
          // Include one 30 Hz frame in the lead, independent of the display.
          const ahead=r.course==='fjord'&&!r.wet&&i===0 ? .36+1/30 : .26;
          warn=!assisted&&p.speed>r.speedLimit({...p,s:p.s+p.speed*ahead});
          guide=warn?'Brake':'Approach';
          break;
        }
        label=turn;
        guide=assisted?'Cornering':dir>0?'Hold right':'Hold left';
        // Give the next direction while the current bend is still visible.
        // Three decreasing radii uphill share one entry and one late apex.
        const next=turns[i+1];
        if(ridge&&end-s<42&&next?.start===end)guide=next.dir>0?'Then right':'Then left';
        if(uphill)guide=next?'Tightens':'Late apex';
        // Keep the direction on screen at excess speed. Allow a small
        // margin at steady corner speed before showing a warning.
        if(!assisted&&(ridge||uphill)&&p.speed>r.speedLimit({...p,s:p.s+p.speed*.26})+1.5){
          guide='Slow gently';warn=true;
        }
        break;
      }
      if(landed&&!warn){label=name;guide=message}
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
    // A reset can put the pilot above the glide path after a short
    // landing. Keep the previous cause, never its old pitch command.
    const split=retry.hidden?-1:message.indexOf('  /  ')
    set(retry,retry.hidden?'':split<0?message:'Last try · '+message.slice(0,split))
    cue.hidden=!guide;
    cue.classList.toggle('warn',warn);
    set(title,label);set(action,guide);
  }
  return {drive,showReplay,hide}
}

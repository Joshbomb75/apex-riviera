import {approachCue} from './approach.js'
import {specialHelp} from '../replayControls.js'
import {launchSpeed} from './race.js';
import {duration} from '../session.js';

const names=['Cockpit','Chase','T-cam','Flyby','Mechanism'];
export function instruments(){
  const hud=document.createElement('div');
  hud.id='flightHUD';
  hud.hidden=true;
  hud.innerHTML=`
    <section id="flightPlace"><small>Canyon Flight</small><b></b><span></span></section>
    <section id="flightTime"><small>Event time</small><b></b></section>
    <div id="flightCue"><small></small><b></b></div>
    <section id="flightSpeed"><small></small><b></b><span>km/h</span><div><i></i></div></section>
    <section id="flightLevel"><small></small><b></b><span></span></section>
    <div id="flightProgress"></div>
    <div id="flightFilm"><span></span><b></b><div><i></i></div></div>`;
  document.body.insertBefore(hud,document.getElementById('film'));
  const [place,timer,cue,speed,level,progress,film]=hud.children;
  const set=(el,text)=>{if(el.textContent!==text)el.textContent=text};
  let active;
  function drive(r,view,hidden,pad,key){
    hud.hidden=hidden&&r.countdown===0;
    if(hud.hidden)return;
    hud.className='';
    const {length,launch,landing,gates,distance,touchdown,north,south,turns,name}=r.route;
    if(active!==r.route){
      active=r.route;
      const mark=s=>'left:'+(100*s/length)+'%';
      place.firstElementChild.textContent=name;
      progress.innerHTML=`<i style="${mark(launch)};width:${100*(landing-launch)/length}%"></i>`+
        gates.map(g=>'<em style="'+mark(g.s)+'"></em>').join('')+'<b></b>';
    }
    const p=r.player,s=distance(p.s);
    const solo=r.cars.length===1,air=p.air;
    const m=d=>Math.max(0,Math.ceil(d))+' m';
    const climb=Math.round(p.vertical);
    set(place.children[1],solo?'Solo':'P'+r.position+' / '+r.cars.length);
    set(place.children[2],'Lap '+r.lap+' / '+r.totalLaps);
    set(timer.firstElementChild,p.resets&&!r.tourRound?'No record · Recovery':'Event time');
    set(timer.lastElementChild,duration(r.time));
    const wind=Math.round(Math.abs(p.wind));
    const flow=p.wake>.28?'Wake':wind?'Wind '+(p.wind>0?'→ ':'← ')+wind+' m/s':'Airspeed';
    set(speed.firstElementChild,air?flow:'Gear '+p.gear);
    set(speed.children[1],String(Math.round(p.speed*3.6)));
    speed.lastElementChild.firstElementChild.style.width=Math.round(100*Math.min(1,p.rpm))+'%';
    progress.lastElementChild.style.left=100*s/length+'%';
    const ready=p.deploy>0;
    set(level.firstElementChild,air?'Above runway':ready?'Wing extension':'Next sector');
    set(level.children[1],air?p.y.toFixed(1)+' m':ready?Math.round(100*p.deploy)+'%':
      s<launch?'Launch':s<north?'North bend':s<south?'Bridge':'Finish');
    set(level.lastElementChild,air?(climb>0?'+':'')+climb+' m/s  ·  '+Math.round(Math.abs(p.bank)*180/Math.PI)+'° bank':names[view]);
    let label='',guide='',warn=false;
    if(r.countdown>0){
      label='Hold '+(pad?'RT':key('KeyW'))+' to launch';
      guide=String(Math.ceil(r.countdown));
    }else if(p.stall){
      warn=true;guide='Lower nose';label='Stall';
    }else if(r.message&&(!air||r.message.startsWith('Gate '+gates.length)||r.message==='Air contact')){
      guide=r.message;label=p.ghost?'Recovery':name;warn=r.message==='Air contact';
    }else if(air){
      const gate=gates[p.gates];
      if(gate){
        label='Gate 0'+(p.gates+1)+'   /   '+m(gate.s-s);
        const dx=gate.x-p.x,dy=gate.y-p.y;
        guide=r.assist?'Guidance active':(Math.abs(dx)<3?'Centre':dx>0?'Right':'Left')+'   ·   '+(Math.abs(dy)<3?'Level':dy>0?'Climb':'Descend');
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
  function showReplay(replay,hidden,pad){
    hud.hidden=hidden;
    hud.className='review';
    const {time,view,paused,speed:rate,clip}=replay;
    set(film.children[0],'Replay    /    '+names[view]+'    /    '+(paused?'Paused  ':'')+rate+'×    /    '+duration(time-clip.start));
    set(film.children[1],specialHelp(replay,pad));
    film.lastElementChild.firstElementChild.style.width=100*(time-clip.start)/(clip.end-clip.start)+'%';
  }
  return {drive,showReplay,hide:()=>hud.hidden=true};
}

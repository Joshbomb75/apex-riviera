import {length,launch,landing,touchdown,gates,distance,north,south,radius} from './course.js';
import {launchSpeed} from './race.js';
import {duration} from '../session.js';

const mark=s=>'left:'+(100*s/length)+'%';
const names=['Cockpit','Chase','T-cam','Flyby'];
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
    <div id="flightProgress"><i style="${mark(launch)};width:${100*(landing-launch)/length}%"></i>${gates.map(g=>'<em style="'+mark(g.s)+'"></em>').join('')}<b></b></div>
    <div id="flightFilm"><span></span><b></b><div><i></i></div></div>`;
  document.body.insertBefore(hud,document.getElementById('film'));
  const [place,timer,cue,speed,level,progress,film]=hud.children;
  const set=(el,text)=>{if(el.textContent!==text)el.textContent=text};
  function drive(r,view,hidden,pad,key){
    hud.hidden=hidden&&r.countdown===0;
    if(hud.hidden)return;
    hud.className='';
    const p=r.player,s=distance(p.s);
    const solo=r.cars.length===1,air=p.air;
    const m=d=>Math.max(0,Math.ceil(d))+' m';
    const climb=Math.round(p.vertical);
    set(place.children[1],solo?'Solo':'P'+r.position+' / '+r.cars.length);
    set(place.children[2],'Lap '+r.lap+' / '+r.totalLaps);
    set(timer.lastElementChild,duration(r.time));
    set(speed.firstElementChild,air?'Airspeed':'Gear '+p.gear);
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
    }else if(r.message&&(!air||r.message.includes('Gate 2'))){
      guide=r.message;label=p.ghost?'Recovery':'Canyon Flight';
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
      warn=s>220&&p.speed<launchSpeed;
      guide=warn?'Accelerate   ·   188 km/h':ready?'Wings deploying':s>55?'Wings ready':'Full throttle';
    }else{
      for(const start of [north,south]){
        if(s<start-310||s>start+Math.PI*radius)continue;
        label='Right hairpin   /   '+m(start-s);
        if(s>=start){label='Right hairpin';guide='Hold right'}
        else if(p.speed>r.speedLimit({...p,s:p.s+p.speed*.26})){guide='Brake';warn=true}
        else guide='Approach';
        if(r.assist){guide=s>=start?'Cornering':'Approach';warn=false}
        break;
      }
    }
    cue.hidden=!guide;
    cue.classList.toggle('warn',warn);
    set(cue.firstElementChild,label);set(cue.lastElementChild,guide);
  }
  function showReplay(replay,hidden,pad){
    hud.hidden=hidden;
    hud.className='review';
    const {time,view,paused,speed:rate,clip}=replay;
    set(film.children[0],'Replay    /    '+names[view]+'    /    '+(paused?'Paused':rate+'×')+'    /    '+duration(time));
    set(film.children[1],pad?'X   Pause     Y   Camera     D-pad   Seek     A   Speed     B   Exit':'Space   Pause     C   Camera     ← →   Seek     Enter   Speed     Esc   Exit');
    film.lastElementChild.firstElementChild.style.width=100*(time-clip.start)/(clip.end-clip.start)+'%';
  }
  return {drive,showReplay,hide:()=>hud.hidden=true};
}

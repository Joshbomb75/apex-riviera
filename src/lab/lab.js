import {sectorMap} from './sectorMap.js';
import {roadLabel} from '../golden.js';
import {getChassis} from '../constructor.js';
import {duration} from '../session.js';
import {LapBook,Trial} from './trace.js';
import {signed,colour,sectionsFor,analysis,inspect} from './analysis.js';
import {readSlot} from '../storage.js';

const id='riviera-trial-controls-14';
function preferences(){
  const saved={ghost:true,delta:true};
  try{
    const parsed=readSlot(localStorage,id,1024);
    for(const k in saved)if(typeof parsed?.[k]==='boolean')saved[k]=parsed[k];
  }catch{}
  return saved;
}

function createDelta(){
  const card=document.createElement('section');
  card.id='labDelta';
  card.className='glass';
  card.hidden=true;
  card.innerHTML='<small></small><strong></strong><div><i></i><i></i><i></i></div>';
  const [label,value,lights]=card.children;
  document.getElementById('hud').append(card);
  function display(trial){
    card.hidden=!trial||trial.start===null;
    if(card.hidden)return;
    const {marker,pair,splits,session:s}=trial;
    const split=marker&&s.race.time-marker.at<=2.4;
    const sector=split?marker.sector:splits.length+1;
    let title=getChassis(trial.settings.chassis).code+'   /   S'+sector;
    let gap=split?marker.delta:trial.delta;
    let text=gap==null?'Set a clean lap':signed(gap)+' s';
    if(s.player.invalidLap){text='Lap invalid';gap=null}
    else if(split){
      title='S'+sector+'   /   '+duration(marker.split);
      if(gap==null)text=sector===3?'Ghost set':'Split time';
    }else if(pair.best)title+='   /   Δ';
    if(value.textContent!==text)value.textContent=text;
    if(value.className!==colour(gap))value.className=colour(gap);
    if(title!==label.textContent){
      label.textContent=title;
      for(let i=0;i<3;i++)lights.children[i].className=i+1===sector?'current':i<sector?'done':'';
    }
  }
  return display;
}

export function lapLab({panel,settings,back}){
  const book=new LapBook(),flags=preferences(),showDelta=createDelta();
  let trial=null,section=0,cursor=0;
  function open(selected=0,keep=false){
    const {session:s,pair}=trial;
    const parts=sectionsFor(trial),part=parts[section];
    const map=pair.last?sectorMap(s.track,part,trial.line):null;
    const {at,html}=analysis(trial,section,part,map?.html);
    const move=m=>{
      cursor=Math.max(part.start,Math.min(part.end,m));
      inspect(pair,part,cursor,settings);
      map.move(cursor);
    };
    const items=[];
    function switchItem(title,key){
      const index=items.length;
      items.push([title,()=>{
        flags[key]=!flags[key];
        try{localStorage.setItem(id,JSON.stringify(flags))}catch{}
        open(index,true);
      },null,flags[key]?'On':'Off']);
    }
    if(pair.last){
      items.push(['Section',dir=>{
        section=(section+dir+parts.length)%parts.length;
        open();
      },null,part.name],['Inspect',dir=>{
        move(cursor+10*dir);
        // The scrubber and the four traces may be below the fold on a
        // short display. Keep the controls fixed when using keys or a pad.
        const graph=document.getElementById('labReadout').parentElement;
        graph.scrollIntoView({block:'nearest',inline:'nearest'});
      },null,'±10 m']);
    }
    switchItem('Ghost','ghost');
    switchItem('Live delta','delta');
    items.push(['Back',back,'back']);
    const sub=['Time trial',s.track.name,getChassis(settings.chassis).code,roadLabel(settings)].join('   /   ');
    const notes=[];
    if(!pair.persisted)notes.push('Local storage unavailable. Laps kept until you exit.');
    if(trial.invalid)notes.push('Last lap invalid'+(s.lastLapReason?' · '+s.lastLapReason:'')+'. Reference unchanged.');
    if(pair.last?.mixed||pair.reference?.mixed)notes.push('Setup changed mid-lap. Showing starting values.');
    if(!notes.length&&pair.last)notes.push('Drag or use Inspect. Select a sector or turn with Section.');
    panel('lab','Lap analysis',sub,items,html,notes.join('  '),selected);
    if(!keep)document.getElementById('extra').scrollTop=0;
    if(pair.last){
      const scrub=document.getElementById('labScrub');
      scrub.onpointerup=scrub.onchange=()=>document.getElementById('choices').children[1].focus({preventScroll:true});
      scrub.oninput=e=>move(part.start+(part.end-part.start)*Number(e.target.value)/10000);
      move(keep?cursor:at);
    }
  }
  return {
    start(s){
      showDelta(null);
      trial=s?.solo&&!s.stage?new Trial(s,settings,book):null;
    },
    tick(s){if(trial&&trial.session===s)trial.tick()},
    hud(s){
      const active=trial&&trial.session===s;
      s.race.ghost=active&&flags.ghost?trial.ghost():null;
      showDelta(active&&settings.hud&&flags.delta?trial:null);
    },
    options(s){
      return trial&&trial.session===s?[['Lap analysis',()=>{section=0;open()},'gauge']]:[];
    }
  };
}

import {speedValue,speedUnit} from '../speed.js';
import {duration} from '../session.js';

export const dash='—';
export const signed=value=>value==null?dash:(value<-.0005?'−':value>=.0005?'+':'')+Math.abs(value).toFixed(3);
export const colour=value=>value==null?'':value<-.0005?'faster':value>=.0005?'slower':'';
export function sectionsFor(trial){
  const {length,line}=trial;
  const parts=[{name:'Full lap',start:0,end:length}];
  for(let i=0;i<3;i++)parts.push({name:'Sector '+(i+1),start:length*i/3,end:i===2?length:length*(i+1)/3});
  for(const [i,t] of trial.session.track.turns.entries()){
    const entry=t.start-line,exit=t.end-line;
    parts.push({name:'T'+(i+1)+(t.dir>0?' right':' left'),entry,exit,
      start:Math.max(0,entry-165),end:Math.min(length,exit+55)});
  }
  return parts;
}

const speed=(v,settings)=>speedValue(v.speed,settings);
const channels=[
  ['Speed',null,speed,(v,range)=>(v.speed-range.base)/range.speed],
  ['Brake','%',v=>Math.round(v.brake*100),v=>v.brake],
  ['Throttle','%',v=>Math.round(v.throttle*100),v=>v.throttle],
  ['Steer','°',v=>(Math.abs(v.steer)*180/Math.PI).toFixed(1)+(Math.abs(v.steer)<.001?'':v.steer>0?' R':' L'),(v,range)=>v.steer/(2*range.steer)+.5]
];

// Use identical axes for both traces. Scale steering symmetrically about
// straight ahead so small corrections remain legible at racing speeds.
function plotRange(last,prior,part){
  let lo=Infinity,hi=0,steer=.035;
  for(const trace of [last,prior]){
    if(!trace)continue;
    for(const p of trace.samples){
      if(p.s<part.start||p.s>part.end)continue;
      lo=Math.min(lo,p.speed);hi=Math.max(hi,p.speed);
      steer=Math.max(steer,Math.abs(p.steer));
    }
  }
  const base=Number.isFinite(lo)?Math.max(0,lo-3):0;
  return {base,speed:Math.max(14,hi-base+3),steer};
}

function plot(trace,part,range){
  if(!trace)return '';
  const paths=channels.map(()=>'');
  for(let i=0;i<=480;i++){
    const sample=trace.atDistance(part.start+i*(part.end-part.start)/480);
    for(const [j,[,,,scale]] of channels.entries()){
      const y=60*j+51-43*Math.max(0,Math.min(1,scale(sample,range)));
      paths[j]+=(i?'L':'M')+i+' '+y.toFixed(1);
    }
  }
  return '<path d="'+paths.join('')+'"/>';
}

function chart(pair,part,settings){
  const {last,reference}=pair;
  const range=plotRange(last,reference,part);
  const labels=channels.map(([label,unit])=>'<div><small>'+label+' <em>'+(unit??speedUnit(settings))+'</em></small><b></b><i></i></div>').join('');
  const marks=Array.from({length:5},(_,i)=>Math.round(part.start+(part.end-part.start)*i/4)+' m');
  const axis=marks.map(m=>'<span>'+m+'</span>').join('');
  const highlight=part.entry==null?'':'<rect x="'+480*(part.entry-part.start)/(part.end-part.start)+'" width="'+
    480*(part.exit-part.entry)/(part.end-part.start)+'" height="240" fill="#8ebbff16"/>';
  return '<div id="labReadout"><span><b>Last clean</b>'+(reference?'<i>Prior best</i>':'')+'</span>'+
    '<strong id="labMetres"></strong><span>Lap delta <output id="labValue"></output></span></div>'+
    '<div id="labScope"><div id="labValues">'+labels+'</div><div id="labTracks">'+
    '<svg viewBox="0 0 480 240" preserveAspectRatio="none" aria-label="Telemetry by lap distance">'+highlight+
    '<path fill="none" stroke="#7791a54d" stroke-width=".8" d="M0 60H480 M0 120H480 M0 180H480 M0 210H480 M120 0V240 M240 0V240 M360 0V240"/>'+
    '<g fill="none" stroke-width="1.7" stroke-linejoin="round"><g stroke="var(--a)">'+plot(last,part,range)+
    '</g><g stroke="#ffb56e" stroke-dasharray="4 3">'+plot(reference,part,range)+'</g></g></svg>'+
    '<div id="labCursor"></div><input id="labScrub" type="range" min="0" max="10000" aria-label="Inspect telemetry by distance"/></div></div>'+
    '<div id="labTicks">'+axis+'</div>';
}
export function inspect(pair,part,distance,settings){
  const scrub=document.getElementById('labScrub');
  const pct=(distance-part.start)/(part.end-part.start);
  document.getElementById('labCursor').style.left=pct*100+'%';
  const location=Math.round(distance)+' m';
  scrub.value=String(Math.round(10000*pct));
  scrub.setAttribute('aria-valuetext',location);
  document.getElementById('labMetres').textContent=location;
  const latest=pair.last.atDistance(distance),prior=pair.reference?.atDistance(distance);
  const delta=prior?latest.time-prior.time:null;
  const value=document.getElementById('labValue');
  value.className=colour(delta);value.textContent=signed(delta)+(prior?' s':'');
  const rows=document.getElementById('labValues').children;
  for(const [i,[,,format]] of channels.entries()){
    rows[i].children[1].textContent=format(latest,settings);
    rows[i].children[2].textContent=prior?format(prior,settings):dash;
  }
}

function setupTable(pair){
  const fields=[['Wings F / R',s=>s.frontWing+' / '+s.rearWing],['Front bias',s=>s.bias+'%'],
    ['Springs',s=>s.springs],['Pressure',s=>s.pressure+' psi'],
    ['Assist',s=>s.assist?'On':'Off'],['ABS / TC',s=>(s.abs?'On':'Off')+' / '+(s.tc?'On':'Off')],
    ['Gearbox',s=>s.manual?'Manual':'Auto']];
  const rows=fields.map(([label,format])=>{
    const a=format(pair.last.setup),b=pair.reference?format(pair.reference.setup):dash;
    return '<div><span>'+label+'</span><b>'+a+'</b><i>'+b+'</i></div>';
  });
  return '<section id="labSetups"><header><small>Car setup</small><small>Last</small><small>Prior</small></header>'+rows.join('')+'</section>';
}
function lapTimes(pair,section){
  const times=lap=>lap?[lap.time,...lap.sectors]:[];
  const prior=times(pair.reference);
  return '<div id="labTimes">'+times(pair.last).map((v,i)=>{
    const delta=prior[i]==null?null:v-prior[i];
    return '<div'+(i===section?' class="lit"':'')+'><small>'+(i?'Sector '+i:'Last clean')+'</small><b>'+duration(v)+
      '</b><span>'+duration(prior[i])+'</span><em class="'+colour(delta)+'">'+signed(delta)+'</em></div>';
  }).join('')+'</div>';
}

// Locate the largest loss over equal stretches, independent of frame rate.
// Compare the actual brake application near turn-in when a turn is selected.
function brakePoint(trace,part){
  let armed=false,point=null;
  for(let d=part.start;d<part.entry+15;d++){
    const b=trace.atDistance(d).brake;
    if(b<.08)armed=true;
    if(armed&&b>.2){point=d;armed=false}
  }
  return point;
}
function guidance(pair,part,settings){
  const {last,reference}=pair;
  const {start,end,entry,exit}=part;
  if(!reference)return {at:(start+end)/2,title:'Reference set',
    tip:'Your next clean lap will be compared here. Try a different setup on a fresh run.'};
  if(entry!=null){
    const a=brakePoint(last,part),b=brakePoint(reference,part);
    const change=speed(last.atDistance(exit),settings)-speed(reference.atDistance(exit),settings);
    const exitTip=change?'Exit speed was '+Math.abs(change)+' '+speedUnit(settings)+' '+(change>0?'higher.':'lower.'):'Exit speed matched.';
    const brakeTip=a!=null&&b!=null?'Braking began '+(a===b?'at the same point.':Math.abs(a-b)+' m '+(a>b?'later.':'earlier.')):
      'Compare the throttle traces at the exit.';
    return {at:a??entry,title:part.name,tip:brakeTip+' '+exitTip};
  }
  const lapDelta=s=>last.atDistance(s).time-reference.atDistance(s).time;
  let d=start,loss=-Infinity;
  function compare(from,to){
    const change=lapDelta(to)-lapDelta(from);
    if(change>loss){loss=change;d=from}
  }
  // Reserve the last full window for the exact boundary, even on a stride.
  for(let i=start;i+120<end;i+=10)compare(i,i+120);
  if(end-start>=120)compare(end-120,end);
  if(loss<.005)return {at:(start+end)/2,title:'Steady pace',tip:'No loss of 0.005 s or more over any sampled 120 m stretch.'};
  return {at:d+60,title:'Largest sampled loss  /  '+signed(loss)+' s',
    tip:'Review '+Math.round(d)+'–'+Math.round(d+120)+' m. Compare brake release and the return to throttle.'};
}

export function analysis(trial,section,part,map=''){
  const {pair}=trial;
  if(!pair.last)return {html:'<section id="labEmpty"><small>Time trial</small><strong>Set a clean lap</strong>'+
    '<p>After the timing line, avoid recovery and reversing. Keep at least one wheel centre on the track or the white line. Wall contact alone is legal.</p>'+
    '<p>Each circuit, weather setting and chassis keeps its own reference. Your next clean lap unlocks a comparison of three sectors and both setups.</p></section>'};
  const note=guidance(pair,part,trial.settings);
  return {at:note.at,html:'<div id="labSummary">'+lapTimes(pair,section)+map+'</div><div id="labReview"><section>'+chart(pair,part,trial.settings)+'</section>'+
    '<aside>'+setupTable(pair)+'<section id="labAdvice"><small>'+note.title+'</small><p>'+note.tip+'</p></section></aside></div>'};
}

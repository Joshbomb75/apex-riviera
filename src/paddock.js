import {circuits} from './circuits.js';
import {createTrack} from './track.js';
import {coursePlot} from './raceMap.js';
import {getChassis,getLivery} from './constructor.js';

export const venues=circuits.map(c=>c.id);
export const venueName=id=>(circuits.find(c=>c.id===id)||circuits[0]).name;
export const colour=n=>'#'+n.toString(16).padStart(6,'0');
const descriptions=[
  'Close barriers, a twisting hillside sector and a narrow run along the harbour.',
  'Switchbacks lead to a high ridge. Watch the braking zones on the downhill run.',
  'Long straights and banked sweepers feed into a technical desert infield.'
];
const surveys=new Map();
// The plots share the actual three-dimensional centreline and detection zones.
export function preview(id){
  if(surveys.has(id))return surveys.get(id);
  const track=createTrack(null,id);
  const {name,length,turns,circuit}=track;
  const {path,line,sections,grid}=coursePlot(track);
  const zones=sections.map(section=>'<polyline points="'+section.join(' ')+'"/>').join('');
  const ys=path.map(p=>p.z),top=Math.max(...ys),low=Math.min(...ys),n=path.length-1;
  const profile=ys.map((y,i)=>(380*i/n).toFixed(1)+','+(47-41*(y-low)/(top-low)).toFixed(1)).join(' ');
  const number=venues.indexOf(id);
  const outline='<svg viewBox="0 0 380 216" role="img" aria-label="'+name+' circuit map"><g fill="none" stroke-linejoin="round" stroke-linecap="round">'+
    '<path d="M'+line.join(' ')+' Z" stroke="#ecf4ff" stroke-width="5"/><g stroke="var(--ink)" stroke-width="6">'+zones+'</g></g>'+
    '<rect x="'+(grid.x-6).toFixed(1)+'" y="'+(grid.y-3).toFixed(1)+'" width="12" height="6" fill="#fc6347" stroke="#050a14" stroke-width="1.5"/></svg>';
  const text='<aside id="survey" style="--ink:'+circuit.accent+'"><header><small>0'+(number+1)+'　 /　 '+(number===0?'Harbour':number===1?'Alpine':'Desert')+'</small><span>DRS zones</span></header>'+
    '<strong>'+name+'</strong>'+outline+
    '<svg viewBox="0 0 380 49" aria-label="Elevation profile"><polygon points="0,49 '+profile+' 380,49" fill="var(--ink)" opacity=".17"/><polyline points="'+profile+'" stroke="var(--ink)" stroke-width="1.35" fill="none"/></svg>'+
    '<footer><span>'+(length/1000).toFixed(2)+' km</span><span>'+turns.length+' turns</span><span>'+Math.round(top-low)+' m relief</span></footer></aside>';
  const survey={text,outline,mapD:'M'+line.join(' ')+' Z',length,feature:turns.length+' turns',description:descriptions[number]};
  surveys.set(id,survey);
  return survey;
}
export function swatches(s){
  const c=getChassis(s.chassis),l=getLivery(s.livery);
  return '<div id="paint"><header>'+[l.primary,l.secondary,l.trim].map(col=>'<i style="background:'+colour(col)+'"></i>').join('')+'</header><b>'+c.name+'</b>　/　'+l.name+'</div>';
}

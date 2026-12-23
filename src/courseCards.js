import {coursePlot} from './raceMap.js';
import {flightCourse} from './flight/course.js';
import * as orbit from './orbit/course.js';
import * as dive from './dive/course.js';
import {venues,venueName,preview} from './paddock.js';
export const courses=[...venues,'canyon','fjord','orbit','dive'];
const special={
  canyon:[flightCourse('canyon'),'Canyon Flight','Flight','#ffb365','Fly through two rings. Thread the ridge, pass on the bridge and climb to the grid.'],
  fjord:[flightCourse('fjord'),'Frostfjord','Flight','#96eaff','Climb past the glacier, pass through three gates and brake before the viaduct.'],
  orbit:[orbit,'Earthrise','Zero-G','#83afff','Open right, sweep left and climb past Earth. Switch sides again before the dock.'],
  dive:[dive,'Borealis Sound','Dive','#41f6d8','Turn early in Ice Slot or dive for the current. Pass before the channels meet.']
};
export const discipline=courses.map(id=>special[id]?.[2]??'Road');
const cache=new Map();
export function courseCard(id){
  if(venues.includes(id))return {...preview(id),name:venueName(id)};
  if(cache.has(id))return cache.get(id);
  const [route,name,discipline,ink,description]=special[id];
  const {length,launch,landing,gates}=route;
  const {path,line,sections,channels,gates:marks,lower,grid}=coursePlot(route);
  const levels=path.map(p=>p.z),high=Math.max(...levels),n=path.length-1;
  const deep=lower?path.map(p=>route.reference(p.s,2).y):[];
  const low=Math.min(...levels,...deep);
  const elevation=(values,start=0)=>values.map((z,i)=>(380*(i+start)/n).toFixed(1)+','+(47-41*(z-low)/(high-low)).toFixed(1)).join(' ');
  const profile=elevation(levels);
  const split=lower?path.findIndex(p=>p.s>=route.split):0;
  const bottom=lower?elevation(deep.slice(split,path.findIndex(p=>p.s>route.merge)),split):'';
  const fork=channels.map((line,i)=>'<polyline points="'+line.join(' ')+'" stroke="'+(i?'#ff9a45':'#40ffdb')+'" stroke-width="3.5"/>').join('');
  const outline='<svg viewBox="0 0 380 216" role="img" aria-label="'+name+' circuit map"><g fill="none" stroke-linejoin="round" stroke-linecap="round">'+
    '<path d="M'+line.join(' ')+' Z" stroke="#ecf4ff" stroke-width="5"/>'+
    '<polyline points="'+sections[0].join(' ')+'" stroke="var(--ink)" stroke-width="7"/>'+fork+'</g>'+
    marks.map(({x,y})=>'<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="5" stroke="var(--ink)" stroke-width="2" fill="#092338"/>').join('')+
    (lower?'<circle cx="'+lower.x.toFixed(1)+'" cy="'+lower.y.toFixed(1)+'" r="2.3" fill="#ff9a45"/>':'')+
    '<circle cx="'+grid.x.toFixed(1)+'" cy="'+grid.y.toFixed(1)+'" r="4.5" fill="#fc6347"/></svg>';
  const text='<aside id="survey" style="--ink:'+ink+'"><header><small>0'+(courses.indexOf(id)+1)+'　 /　 '+discipline+'</small><span>Gate sector</span></header>'+
    '<strong>'+name+'</strong>'+outline+'<svg viewBox="0 0 380 49" aria-label="Elevation profile"><polygon points="0,49 '+profile+' 380,49" fill="var(--ink)" opacity=".17"/><polyline points="'+profile+'" stroke="var(--ink)" stroke-width="1.35" fill="none"/>'+
    (lower?'<polyline points="'+bottom+'" stroke="#ff9a45" stroke-width="1.4" fill="none"/>':'')+'</svg>'+
    '<footer><span>'+(length/1000).toFixed(2)+' km</span><span>'+gates.length+' gates</span><span>'+((landing-launch)/1000).toFixed(2)+' km '+discipline+'</span></footer></aside>';
  const card={name,text,outline,description,length,feature:gates.length+' gates'};
  if(id==='canyon'){
    card.mapD='M'+line.join(' ')+' Z';
    card.rings=marks;
  }
  cache.set(id,card);
  return card;
}

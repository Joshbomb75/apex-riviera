import {flightCourse} from './flight/course.js';
import * as orbit from './orbit/course.js';
import * as dive from './dive/course.js';
import {venues,venueName,preview} from './paddock.js';
export const courses=[...venues,'canyon','fjord','orbit','dive'];
const special={
  canyon:[flightCourse('canyon'),'Canyon Flight','Flight','#ffb365','Clear two rings above the ravine and cross the suspension bridge on the way back.'],
  fjord:[flightCourse('fjord'),'Frostfjord','Flight','#96eaff','Climb past the glacier, pass through three gates and brake before the viaduct.'],
  orbit:[orbit,'Earthrise','Zero G','#83afff','Seal the cockpit, fire the jets and match your speed to the magnetic dock.'],
  dive:[dive,'Borealis Sound','Dive','#41f6d8','Enter the sound and choose a channel under the ice. Line up for the exit ramp.']
};
const cache=new Map();
export function courseCard(id){
  if(venues.includes(id))return {...preview(id),name:venueName(id)};
  if(cache.has(id))return cache.get(id);
  const [route,name,discipline,ink,description]=special[id];
  const {length,launch,landing,gates}=route;
  // Rotate the long axis of the flight corridors into the horizontal space.
  const n=400;
  const path=Array.from({length:n+1},(_,i)=>{
    const s=i*length/n,p=route.sample(s);
    return {x:-p.z,y:p.x,z:route.reference(s).y,s};
  });
  const bounds=key=>{
    const values=path.map(p=>p[key]);
    return [Math.min(...values),Math.max(...values)];
  };
  const [x0,x1]=bounds('x'),[y0,y1]=bounds('y'),[low,high]=bounds('z');
  const scale=Math.min(330/(x1-x0),172/(y1-y0));
  const plot=p=>[(190+scale*(p.x-(x0+x1)/2)).toFixed(1),(108+scale*(p.y-(y0+y1)/2)).toFixed(1)];
  const profile=path.map((p,i)=>(380*i/n).toFixed(1)+','+(47-41*(p.z-low)/(high-low)).toFixed(1)).join(' ');
  const outline='<svg viewBox="0 0 380 216" role="img" aria-label="'+name+' circuit map"><g fill="none" stroke-linejoin="round" stroke-linecap="round">'+
    '<path d="M'+path.map(plot).join(' ')+' Z" stroke="#ecf4ff" stroke-width="5"/>'+
    '<polyline points="'+path.filter(p=>p.s>=launch&&p.s<=landing).map(plot).join(' ')+'" stroke="var(--ink)" stroke-width="7"/></g>'+
    gates.map(g=>{const [x,y]=plot(path[Math.round(g.s*n/length)]);return '<circle cx="'+x+'" cy="'+y+'" r="5" stroke="var(--ink)" stroke-width="2" fill="#092338"/>'}).join('')+
    '<circle cx="'+plot(path[0])[0]+'" cy="'+plot(path[0])[1]+'" r="4.5" fill="#fc6347"/></svg>';
  const text='<aside id="survey" style="--ink:'+ink+'"><header><small>0'+(courses.indexOf(id)+1)+'　 /　 '+discipline+'</small><span>Gate sector</span></header>'+
    '<strong>'+name+'</strong>'+outline+'<svg viewBox="0 0 380 49" aria-label="Elevation profile"><polygon points="0,49 '+profile+' 380,49" fill="var(--ink)" opacity=".17"/><polyline points="'+profile+'" stroke="var(--ink)" stroke-width="1.35" fill="none"/></svg>'+
    '<footer><span>'+(length/1000).toFixed(2)+' km</span><span>'+gates.length+' gates</span><span>'+((landing-launch)/1000).toFixed(2)+' km '+discipline+'</span></footer></aside>';
  const card={name,text,outline,description,length,feature:gates.length+' gates'};
  cache.set(id,card);
  return card;
}

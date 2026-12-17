// The last standalone start is independent of the road renderer. A tour,
// benchmark or visit to another circuit must never replace this shortcut.
import {layouts} from './flight/layout.js';
import {fieldLabel} from './field.js';
import {courses,courseCard} from './courseCards.js';
import {venues} from './paddock.js';
import {roadKey,roadLabel} from './golden.js';
import {readSlot} from './storage.js';
const slot='riviera-last-race';
export {discipline} from './courseCards.js';

export function raceMemory(venue,storage){
  let road=venues.includes(venue)?venue:venues[0];
  let last={course:road,trial:false,weekend:false,played:false};
  const race=(course,trial,weekend)=>({
    course,trial:venues.includes(course)&&trial===true,
    weekend:venues.includes(course)&&trial!==true&&weekend===true,played:true
  });
  try{
    const value=readSlot(storage,slot,1024);
    if(courses.includes(value?.course)){
      last=race(value.course,value.trial,value.weekend);
      if(venues.includes(last.course))road=last.course;
      else if(venues.includes(value.road))road=value.road;
    }
  }catch{}
  return {
    get last(){return last},
    get road(){return road},
    remember(course,trial=false,weekend=false){
      if(!courses.includes(course))return;
      last=race(course,trial,weekend);
      if(venues.includes(course))road=course;
      try{storage.setItem(slot,JSON.stringify({...last,road}))}catch{}
    }
  };
}
export function homeCaption(track){
  return '<div class="tricolor '+track.id+'"></div><div>'+track.name+
    '<small>'+(track.length/1000).toFixed(2)+' km　 /　 '+track.turns.length+' turns</small></div>';
}

export const formats=['Grand Prix','Time trial'];
export const weekendFormat='Race weekend';
// The course discipline and pilot guidance never replace the race format.
export function launchLabel({trial,weekend}){
  return 'Start '+(weekend?'race':trial?formats[1]:formats[0]);
}
export function roadDetails(format,settings){
  const trial=format==='Time trial',weekend=format===weekendFormat;
  const changing=weekend&&settings.dynamic&&!settings.wet;
  return {
    format,trial,weekend,field:fieldLabel(trial?1:weekend?7:settings.roadCars??7),
    distance:trial?'Unlimited':weekend?settings.distance+' laps':'3 laps',
    lighting:changing?'changing':roadKey(settings),
    conditions:changing?'Changing':roadLabel(settings)
  };
}

export function describeCircuit(index,details,preview=false){
  const id=courses[index],card=courseCard(id);
  const format=venues.includes(id)?details.format:formats[0];
  const label=(card.length/1000).toFixed(2)+' km   ·   '+card.feature+'   /   '+details.field;
  return '<aside id="survey"><header>'+(preview?'Preview':format)+'　 /　 '+
    (details.lighting==='changing'?'Sun → Rain → Sun':details.conditions)+'</header>'+
    '<strong>'+card.name+'</strong><div>'+label+'</div><div class="personal">'+
    (details.best?(layouts[id]?layouts[id].name+' best　':'Best　')+details.best:'')+'</div>'+card.outline+'</aside>';
}

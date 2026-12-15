// The last standalone start is independent of the road renderer. A tour,
// benchmark or visit to another circuit must never replace this shortcut.
import {courses,courseCard} from './courseCards.js';
import {venues} from './paddock.js';
const slot='riviera-last-race';
export const discipline=['Road','Road','Road','Flight','Flight','Zero-G','Dive'];

export function raceMemory(venue,storage){
  let last={course:venue,trial:false,weekend:false,played:false};
  const race=(course,trial,weekend)=>({
    course,trial:venues.includes(course)&&trial===true,
    weekend:venues.includes(course)&&trial!==true&&weekend===true,played:true
  });
  try{
    const value=JSON.parse(storage.getItem(slot));
    if(courses.includes(value?.course)){
      last=race(value.course,value.trial,value.weekend);
    }
  }catch{}
  return {
    get last(){return last},
    remember(course,trial=false,weekend=false){
      if(!courses.includes(course))return;
      last=race(course,trial,weekend);
      try{storage.setItem(slot,JSON.stringify(last))}catch{}
    }
  };
}
export function homeCaption({course,played}){
  const card=courseCard(course);
  return '<div><small>'+(played?'Last circuit':'First race')+'</small><strong>'+card.name+'</strong><span>'+
    (card.length/1000).toFixed(2)+' km　 /　 '+card.feature+'</span></div>';
}

export function describeCircuit(index,details){
  const id=courses[index],card=courseCard(id);
  const label=(card.length/1000).toFixed(2)+' km　 ·　 '+card.feature+'　 ·　 '+details.field;
  return '<aside id="survey"><header>'+details.format+'　 /　 '+details.conditions+'</header>'+
    '<strong>'+card.name+'</strong><div>'+label+'</div><div class="personal">'+
    (details.best?'Best　'+details.best:'')+'</div>'+card.outline+'</aside>';
}

import {photo} from './photo.js';
import {driverDefaults,driverProfile,guidanceValues,approachValues,motionValues} from './driverProfile.js';
import {guidanceOptions,approachLabels} from './flight/guidance.js';
import {reducedMotion,setMenuMotion,onMenuMotionChange} from './menuCamera.js';
import {fieldItem,fieldLabel,roadFields} from './field.js';
import {raceMemory,discipline,launchLabel,homeCaption,describeCircuit,formats,weekendFormat,roadDetails} from './raceMenu.js';
import {courses,courseCard} from './courseCards.js';
import {Gamepads,instruments,monitor,pulse} from './gamepad.js';
import {roadLabel,roadKey,cycleConditions} from './golden.js';
import {lapLab} from './lab/lab.js';
import {flightEvent,flightInput} from './flight/event.js';
import {worldTour} from './tour/menu.js';
import {seasonMenus} from './seasonMenu.js';
import {watchGraphics} from './recovery.js';
import {loadSave,saveRoad} from './saves.js';
import {Keyboard,bindings} from './keyboard.js';
import {eventFor,practice,qualify,classify} from './championship.js';
import {DrivingWheel,wheelDefaults,wheelMenus} from './drivingWheel.js';
import {venues,venueName,swatches} from './paddock.js';
import {chassis,liveries,getChassis,getLivery} from './constructor.js';
import {standings,racePoints,WeekendSession,qualifyingGrid,validGrid} from './weekend.js';
import {baseline,tuning,setupSheet} from './setup.js';
import {presetName,cyclePreset,activeProfile} from './profile.js';
import {performanceReport,tourReport} from './report.js';
import {Feedback,gripDisplay} from './feedback.js';
import {Recorder,introLength,finishLength} from './film.js';
import {drawOpening,endOpening} from './opening.js';
import {finishFrame} from './finishCamera.js';
import {Benchmark} from './benchmark.js';
import {createGraphics} from './graphics.js';
import {Music} from './music.js';
import {RaceAudio,filmAudio} from './audio.js';
import {Session,duration,drivers,step} from './session.js';
import {createHud} from './hud.js';
import {exportResults,exportButton} from './exports.js';
import {playLabel,nextSpeed} from './replayControls.js';
import {wingReport} from './wingReport.js';
import {wingTime} from './damage.js';
import {nextPitLap} from './stewards.js';

const el=id=>document.getElementById(id);
const app=navigator.userAgent.includes('Electron/');
// Keep the original 0.7 records available if the player returns to that release.
const prefs='riviera-08';
const music=new Music();
addEventListener('pagehide',()=>{music.dispose();audio?.dispose()},{once:true});
const feedback=new Feedback(),tyrePanel=gripDisplay(el('grip'));
const defaults={...driverDefaults,...wheelDefaults,...baseline,roadCars:7,lastRoad:null,venue:"azur",chassis:0,livery:0,distance:3,golden:false,dynamic:false,startingTyre:"Medium",manual:false,coach:false,radio:true,helmet:false,dirt:true,hud:true,
  damage:false,preset:2,shadows:-1,mirrors:-1,reflections:-1,taa:true,goal:60,quality:2,profile5060:true,scale:1,seat:0,reach:0,apex:1,abs:true,tc:true,nintendo:false,rumble:.5,telemetry:false,deadzone:.08,view:0,motion:1,fov:63,assist:true,halo:0,volume:70,music:60,song:0,favourites:0,replayMusic:false,fps:false,wet:true,blur:.65,films:true};
const loaded=loadSave({getItem:k=>localStorage.getItem(k)},prefs,defaults);
const {settings,records,qualifications}=loaded;
const driver=driverProfile({getItem:k=>localStorage.getItem(k)},prefs,settings);
setMenuMotion(settings.menuMotion);
onMenuMotionChange(()=>{
  dirty=true;
  if(mode==='display'&&settings.menuMotion==='system')setup('display',selected);
});
let {cup:history,season}=loaded;
const keyboard=new Keyboard(),key=k=>keyboard.name(k);
Object.defineProperty(settings,'key',{value:key});
let shift=0,tear=0;
// Tear-offs belong to the current drive and are excluded from saved settings.
Object.defineProperty(settings,'tear',{get:()=>tear});
const cameras=['Cockpit','Low chase','T-cam','High chase'];
const replayCameras=[...cameras,'Trackside'];
const conditions=()=>roadLabel(settings);
// A visit can load another road without starting a race. Older saves
// without a shortcut must retain their original road across relaunches.
const recent=raceMemory(settings.lastRoad??settings.venue,{
  getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)
});
let venueIndex=0,browseIndex=0;
const surface=()=>settings.venue+'-'+roadKey(settings);
let best=records[surface()]??null,benchmark=null,tour=null;
const stageName=()=>({qualifying:'Qualifying',practice:'Practice',cup:'Riviera Cup',world:'World Tour'})[session.stage]||(session.solo?'Time trial':'Grand Prix');
let saveFailed=false,worldConditions=null,seasonConditions=null;
function save(){
  if(tour)return; // Temporary test conditions never change the player's save.
  if(best!=null&&!worldConditions)records[surface()]=best;
  settings.lastRoad=recent.road;
  const temporary=worldConditions??seasonConditions;
  const current=temporary?{...settings,...temporary}:settings;
  try{saveRoad(localStorage,prefs,{settings:current,records,qualifications,cup:history,season});saveFailed=false}
  catch{saveFailed=true}
  el('saveWarning').hidden=!saveFailed;
}
const wheel=new DrivingWheel(settings,window.rivieraWheel);
const wheelUI=wheelMenus(wheel,{panel,save,back:()=>settingsMenu(6)});
const paths={
  garage:'M2 21V8L12 2L22 8V21H2 M6 21V10H18V21 M6 14H18 M6 17H18',
  trophy:'M6 3H18V8Q18 16 12 16Q6 16 6 8Z M6 5H2Q2 12 7 12 M18 5H22Q22 12 17 12 M12 16V21M7 21H17',
  audio:'M3 9H7L12 5V19L7 15H3Z M16 8Q20 12 16 16 M19 5Q26 12 19 19',
  camera:'M3 7H7L9 4H15L17 7H21V20H3Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  display:'M2 4H22V17H2Z M12 17V21M7 21H17',
  rain:'M6 15a4 4 0 1 1 .6-8A6 6 0 0 1 18 9a3.3 3.3 0 0 1 .5 6M10 13L7 20M15 13L12 20M19 18L18 21',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 1V4M12 20V23M1 12H4M20 12H23M4 4L6 6M18 18L20 20M4 20L6 18M18 6L20 4',
  film:'M2 4H22V20H2ZM10 8L16 12L10 16Z',
  save:'M12 2V16M6 10L12 16L18 10M3 15V21H21V15',
  gauge:'M3 18A10 10 0 1 1 21 18H3 M12 15L17 9 M6 12L7 13 M11 7V9',
  dive:'M2 5Q4 3 7 5T12 5T17 5T22 5 M10 13V9H14 M2 12L6 14Q8 12 14 12Q20 12 22 16Q20 20 14 20Q8 20 6 18L2 20Z',
  orbit:'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0 M5 12Q-2 18 3 19Q9 20 19 12Q27 4 16 7 M16 3h4 M18 1v4',
  wing:'M11 4L12 2L13 4L14 9L22 14V16L14 14L13 19L16 21V22L12 21L8 22V21L11 19L10 14L2 16V14L10 9Z',
  race:'M4 22V3 Q8 0 13 3T22 3V14Q17 17 13 14T4 14 M4 8Q8 5 13 8T22 8 M10 2V13 M16 4V15',
  time:'M9 2H15 M12 2V5 M18 7L20 5 M12 13L15 10 M12 5a8 8 0 1 0 .01 0',
  tune:'M3 6H7 M11 6H21 M3 12H13 M17 12H21 M3 18H7 M11 18H21 M9 4v4 M15 10v4 M9 16v4',
  exit:'M11 4H4V20H11 M9 12H21 M16 7L21 12L16 17',
  go:'M7 4L19 12L7 20Z',next:'M9 5L16 12L9 19',
  back:'M20 12H4 M10 6L4 12L10 18',
  retry:'M4 10A8 8 0 1 1 5 17 M4 4V10H10',
  help:'M12 2a10 10 0 1 0 .01 0 M9 9Q9 6 12 6T15 9Q15 11 12 12V14 M12 17v.3'
};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const row=(name,val,me=false)=>'<div class="row'+(me?' me':'')+'"><span>'+name+'</span><b>'+val+'</b></div>';
const hint=(...items)=>items.map(([name,...keys])=>'<div>'+keys.map(k=>'<kbd>'+k+'</kbd>').join('')+' '+name+'</div>').join('');
const commands=el('choices');
const keys=new Set();
// LB also hides the replay HUD. Require a fresh driving press when
// returning from pause, a controller change, or playback.
let padRear=false;
const lookingBack=()=>padRear||keys.has('Space');
let g,hud,audio,session,mode='loading',prev='home',list=[],selected=0,acc=0,last=0,clock=0,dirty=true;
let pad=null,padState=[],padUsed=false,frames=0,frameTime=0;
let lastHome=0,defaultNote='',lastTests=0;
// Keep the highlighted car on screen outside the list. When heading down
// toward Garage, skip rows the pointer is only crossing. A click is immediate.
let routeHover;
function crossingToGarage(e,i){
  if(i<=selected||i>=primary||e.pointerType!=='mouse'||e.movementY<=0||
    e.movementY>=e.currentTarget.offsetHeight)return false;
  const garage=commands.children[garageRow].getBoundingClientRect();
  const x=e.clientX+e.movementX*(garage.top-e.clientY)/e.movementY;
  return x>=garage.left-12&&x<=garage.right+12;
}
function focus(index){
  routeHover=null;
  if(mode==='seating')dirty=true;
  selected=(index+list.length)%list.length;
  if(mode==='home')lastHome=selected;
  else if(mode==='tests')lastTests=selected;
  else if(mode==='venues'&&!circuitReady&&selected<primary&&selected!==browseIndex){
    browseIndex=selected;
    previewCircuit(browseIndex);
  }
  if(list.some(item=>item[4]))el('note').textContent=list[selected]?.[4]??defaultNote;
  if(mode==='garage')document.querySelectorAll('#sheet .setting').forEach((n,i)=>n.classList.toggle('focused',i===selected));
  Array.from(commands.children).forEach((btn,i)=>{
    btn.classList.toggle('active',i===selected);
    btn.tabIndex=i===selected?0:-1;
  });
  if(commands.contains(document.activeElement))commands.children[selected]?.focus({preventScroll:true});
}
function footer(){
  if(mode==='film')updateFilmHints();
  if(['home','series','venues','raceSetup','hangar','weekend','championship','round','standings','archive','replaceSeason','car','focusTest','settings','help','wheel','gamepad','keyboard'].includes(mode)||groups.includes(mode)){
    const extra=commands.querySelector('button.option:enabled:not([hidden])')?[['Adjust','←','→']]:[];
    if(mode==='venues')extra.push(['Garage',padUsed?'Y':'G']);
    const action=mode==='venues'&&!circuitReady?'Confirm':'Select';
    el('footer').innerHTML=padUsed?hint(['Navigate','LS / D-pad'],...extra,[action,'A'],['Back','B']):
      hint(['Navigate','↑','↓'],...extra,[action,'Enter'],['Back','Esc']);
    return;
  }
  if(mode==='tests'||mode==='skyReport'||mode==='guidance'||mode==='tourProfile'||mode==='confirmReset'||el('panel').classList.contains('benchmark')){
    el('footer').innerHTML=padUsed?hint(['Navigate','LS / D-pad'],['Select','A'],['Back','B']):
      hint(['Navigate','↑','↓'],['Select','Enter'],['Back','Esc']);
    return;
  }
  if(['flightHelp','skyPause','skyResults'].includes(mode)){
    const control=flight===airEvent?'Bank':'Steer',underwater=flight===diveEvent;
    el('footer').innerHTML=padUsed?hint([control,'LS'],['Pitch','LS ↕'],['Throttle','RT'],['Select','A'],['Back','B']):
      hint([control,key('KeyA'),key('KeyD')],[underwater?'Rise':'Climb',key('KeyE')],[underwater?'Dive':'Descend',key('KeyQ')],['Throttle',key('KeyW')],['Back','Esc']);
    return;
  }
  el('footer').innerHTML=padUsed
    ?hint(['Navigate','LS / D-pad'],['Throttle','RT'],['Brake','LT'],['Camera','Y'],['Select','A'],['Back','B'])
    :hint(['Steer',key('KeyA'),key('KeyD')],['Throttle',key('KeyW')],['Brake',key('KeyS')],['Camera',key('KeyC')],['Select','Enter'],['Back','Esc']);
}
function buttonLabel(button,name,art,value){
  // Only the built-in icons are markup. Keep labels and option values as text.
  button.innerHTML=art?icon(art):'';
  const arrows=document.createElement('i');
  if(value!==undefined){
    arrows.innerHTML=icon('next');
    arrows.append(value);
  }
  arrows.insertAdjacentHTML('beforeend',icon('next'));
  button.append(name,arrows);
}
const inPicker=id=>['venues','raceSetup','hangar','flightHelp','guidance'].includes(id)||inRaceGarage(id);
const menuScene=id=>inPicker(id)||id==='home'||id==='car'||(id==='garage'&&prev==='car');
function panel(id,title,sub,options,extra='',note='',which=0){
  if(!menuScene(id)&&menuScene(mode))g?.preview?.clear();
  const livePanel=menuScene(mode)&&menuScene(id)&&id!==mode;
  shift=0;
  mode=id;
  dirty=true;
  list=options;
  audio.setVolume(0);
  feedback.stop();
  wheel.stop();
  document.body.classList.toggle('tuning',id==='seating');
  document.body.classList.remove('driving');
  el('film').hidden=true;
  el('panel').hidden=false;el('panel').className=id;
  const panelData=el('panel').dataset;
  for(const attr of ['preview','ready'])delete panelData[attr];
  if(!inRaceGarage(id)){
    delete panelData.course;
    delete panelData.condition;
    if(!inPicker(id))delete panelData.live;
  }
  // Keep the canvas showing between the input event and the next frame.
  if(inPicker(id)&&g?.preview&&!panelData.live)panelData.live='pending';
  if(livePanel&&!reducedMotion()){
    const sheet=el('panel').querySelector('.sheet');
    sheet.animate([{opacity:.72},{opacity:1}],{duration:150,easing:'ease-out'});
  }
  el('hud').hidden=el('signals').hidden=true;
  el('grip').hidden=true;
  el('brand').hidden=id!=='home';
  el('event').hidden=id!=='home';
  el('heading').textContent=title;
  el('subtitle').textContent=sub;
  el('extra').innerHTML=extra;
  el('note').dataset.index='';
  defaultNote=note;
  el('note').textContent=note;
  el('note').className=groups.includes(id)?'explain':'';
  commands.replaceChildren();
  options.forEach(([name,action,art,value],i)=>{
    const b=document.createElement('button');
    if(value!==undefined)b.className='option';
    if(name==='Field')b.classList.add('fieldSize');
    buttonLabel(b,name,art,value);
    const pointerFocus=()=>{
      if(id==='venues')pads.suspendRepeat();
      if(i!==selected)focus(i);
    };
    b.onpointermove=e=>{
      if(b.disabled)return;
      if(id==='venues'&&crossingToGarage(e,i)){
        pads.suspendRepeat();
        // Let queued pointer moves arrive before deciding the user
        // stopped here. A busy frame must not count as a deliberate hover.
        routeHover={after:performance.now()+150,frames:0,apply:pointerFocus};
        return;
      }
      pointerFocus();
    };
    if(id==='venues')b.onpointerleave=()=>{routeHover=null};
    b.onpointerdown=e=>{if(!b.disabled&&e.button===0)pointerFocus()};
    b.onfocus=()=>{if(i!==selected)focus(i)};
    b.onclick=e=>{
      if(i!==selected)focus(i);
      if(options[i].adjust&&e.target.closest('i')){options[i].adjust();return}
      action(value!==undefined&&e.target.closest('i svg:first-child')?-1:1);
    };
    commands.append(b);
  });
  focus(which);
  footer();
}
const lab=lapLab({panel,settings,back:pauseMenu});
const linkSettings=['Settings',()=>settingsMenu(),'tune'];
const linkHelp=['Controls',()=>help(false),'help'];
const linkHome=['Main menu',()=>home(),'back'];
function restoreRoadWeather(){
  // Calendar weather is temporary, including a quit during a session.
  if(seasonConditions){
    Object.assign(settings,seasonConditions);
    seasonConditions=null;
    best=records[surface()];
    g.updateSettings();
    audio.setWet(settings.wet);
  }
}
function home(which=lastHome){
  restoreRoadWeather();
  refreshRoad();
  hud.reset();
  audio.releaseSession();
  lab.start(null);
  // Returning from the selector keeps the parked grid and its surface.
  if(!menuScene(mode)||!session||session.track!==g.track||session.race.wet!==settings.wet){
    session=new Session(g.track,false,settings.wet);
  }
  film=recording=null;
  audio.setWet(settings.wet);
  g.track.setLights(0);
  benchmark?.dispose();benchmark=null;
  prev='home';
  const {course}=recent.last,road=venues.includes(course);
  const details=raceDetails(course,rememberedFormat(course));
  if(g.preview?.preload){
    g.preview.preload(course,details.lighting);
    for(const id of courses)if(id!==course)g.preview.preload(id,raceDetails(id,rememberedFormat(id)).lighting);
  }
  const next=season&&eventFor(season);
  const raceNote=details.trial?'Time trial   /   Best   '+details.best:
    [details.format,details.distance,road?details.field:details.conditions].join('   /   ');
  const buttons=[['Race',()=>paddock(),'race',undefined,raceNote]];
  if(road)buttons.push(['Conditions',dir=>{
    changeWeather(dir,details.weekend);
    home('Conditions');
  },settings.wet?'rain':'sun',details.conditions,weatherNote(details)]);
  buttons.push(
    ['Series',()=>series(),'trophy',undefined,next?'Next   /   '+venueName(next.venue)+'   /   Round '+(season.results.length+1)+' of '+season.rounds:
      season?'Season complete   /   View standings':history.length?'Riviera Cup   /   '+history.length+' of 3 complete':'Riviera Cup   /   Championship   /   World Tour'],
    ['Garage',()=>garage(false),'garage',undefined,getChassis(settings.chassis).name+'   /   '+getLivery(settings.livery).name],
    ['Settings',()=>settingsMenu(),'tune',undefined,'Controls   /   Driving aids   /   Graphics   /   Sound']
  );
  if(app)buttons.push(['Quit',()=>window.close(),'exit',undefined,'Return to Windows']);
  if(typeof which==='string')which=buttons.findIndex(item=>item[0]===which);
  panel('home','','',buttons,'','',Math.max(0,which));
  // The road in view and the quick repeat can differ after a series or a flight.
  el('event').innerHTML=homeCaption(g.track);
  commands.children[0].querySelector('i').prepend((road?'':'Last race · ')+courseCard(course).name);
  if(app)commands.lastElementChild.classList.add('quit');
}
function series(index=0){
  restoreRoadWeather();
  const next=season&&eventFor(season);
  panel('series','Series','Race calendar',[
    ['Riviera Cup',cup,'trophy',undefined,'Three road rounds. '+history.length+' of 3 complete.'],
    ['Championship',()=>championship.hub(),'trophy',undefined,season?
      next?'Round '+(season.results.length+1)+' of '+season.rounds+' · '+venueName(next.venue):'Season complete. Review the final standings.':
      'Practice → Qualifying → Race. Score points over three or six road weekends.'],
    ['World Tour',()=>resolveProfile(()=>world.hub(),()=>series(2)),'trophy',undefined,world.description()],
    ['Back',()=>home('Series'),'back']
  ],'','',index);
  ['3 road races',season?season.rounds+' weekends':'3 or 6 weekends','7 circuits'].forEach((text,i)=>{
    commands.children[i].querySelector('i').prepend(text);
  });
}
// On a venue change release the old renderer before allocating the next
// set of shadow maps, temporal history buffers and scenery. Keep menus,
// audio, keyboard/gamepad bindings and the animation loop alive.
function visit(venue,ready){
  if(graphicsLost())return;
  g.preview?.clear();
  if(venue===g.track.id){refreshRoad();ready();return}
  save();
  mode='loading';
  keys.clear();
  el('loading').hidden=false;
  el('status').textContent='Preparing '+venueName(venue);
  el('panel').hidden=true;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(graphicsLost())return;
    try{
      recording=film=null;
      audio.releaseSession();
      g.dispose();
      const world=document.createElement('canvas');
      world.id='world';
      el('world').replaceWith(world);
      settings.venue=venue;
      g=createGraphics(world,settings);
      pendingWeather=false;
      hud=createHud(g.track);
      audio.trackLength=g.track.length;
      best=records[surface()];
      save();
      home();
      ready();
      last=performance.now();
      el('loading').hidden=true;
    }catch(error){
      console.error(error);
      el('status').textContent='Unable to load the venue. Restart the game to return to the previous circuit.';
    }
  }));
}
// The highlighted course drives the preview and Garage. Only confirmation
// changes the course and format used by Start.
const primary=courses.length,setupRow=primary+1,garageRow=primary+2,backRow=primary+3;
const formatRow=backRow+1,weatherRow=backRow+2;
const specialEvent=id=>({canyon:airEvent,fjord:airEvent,orbit:orbitEvent,dive:diveEvent})[id];
let raceFormat=formats[0],circuitReady=false;
function rememberedFormat(id){
  const last=recent.last;
  if(last.course!==id)return formats[0];
  return last.weekend?weekendFormat:formats[last.trial?1:0];
}
function raceDetails(id,format=raceFormat){
  const special=specialEvent(id);
  if(special)return special.summary(id);
  return {...roadDetails(format,settings),best:duration(records[id+'-'+roadKey(settings)])};
}
function weatherNote(info){
  if(info.lighting==='changing')return 'Sun → Rain → Sun   /   Dry qualifying';
  return settings.wet?'Wet tyres   /   Reduced grip':settings.golden?'Slick tyres   /   Late afternoon to sunset':'Slick tyres   /   Full grip';
}
// Do not rebuild a hidden track's lighting probes while browsing circuits.
let pendingWeather=false;
function refreshRoad(){
  if(!pendingWeather)return;
  g.updateSettings();
  pendingWeather=false;
}
function changeWeather(dir,weekendRace){
  save();
  cycleConditions(settings,dir,weekendRace);
  best=records[surface()];
  save();
  pendingWeather=true;
  if(mode!=='raceSetup'&&mode!=='venues')refreshRoad();
  audio.setWet(settings.wet);
  // Update the tyres and rain on the live grid as well as the sky.
  if(mode!=='home')session=new Session(g.track,false,settings.wet);
}
function showCourse(id,info){
  const panel=el('panel');
  panel.dataset.course=id;
  panel.dataset.condition=info.lighting;
  if(inPicker(mode)&&g.preview){
    g.preview.select(id,info.lighting);
  }else{
    if(id===g.track.id)refreshRoad();
    panel.toggleAttribute('data-live',id===g.track.id);
  }
}
function previewFormat(i){
  return i===venueIndex?raceFormat:rememberedFormat(courses[i]);
}
function previewCircuit(i){
  const id=courses[i],special=specialEvent(id),format=previewFormat(i);
  const info=raceDetails(id,format);
  showCourse(id,info);
  el('extra').innerHTML=describeCircuit(i,info,!circuitReady);
  el('note').textContent=!circuitReady?courseCard(id).description:
    info.lighting==='changing'?'Dry qualifying. A shower and a drying line during the race.':info.controls||courseCard(id).description;
  // Keep even the dimmed actions consistent with the course in view.
  const start=commands.children[primary],type=commands.children[formatRow],weather=commands.children[weatherRow];
  buttonLabel(start,launchLabel(info),'race');
  start.querySelector('i').prepend(info.distance);
  type.hidden=!!special;
  if(type.hidden)type.replaceChildren();
  else buttonLabel(type,'Format','time',info.weekend?'Weekend race':format);
  weather.hidden=id==='orbit';
  if(weather.hidden)weather.replaceChildren();
  else buttonLabel(weather,'Conditions',info.lighting==='wet'?'rain':'sun',info.conditions);
}
// Retain the buttons through confirmation and Back. Their opacity can then
// transition in place, and an unmoved pointer can't steal the new focus.
function pickerState(ready,index){
  // A direction held while entering the picker must not move focus on
  // the next screen, even if another device made the selection.
  pads.suspendRepeat();
  const focused=commands.contains(document.activeElement);
  circuitReady=ready;
  browseIndex=ready?venueIndex:index;
  el('panel').toggleAttribute('data-ready',ready);
  el('panel').toggleAttribute('data-preview',!ready);
  Array.from(commands.children).forEach((button,i)=>{
    button.disabled=i!==backRow&&i!==garageRow&&(i<primary?ready:!ready);
    if(i>=primary)return;
    button.setAttribute('aria-pressed',String(ready&&i===venueIndex));
    button.querySelector('i').textContent=discipline[i];
  });
  focus(index);
  // Chrome blurs a focused button when it becomes disabled.
  if(focused)commands.children[index].focus({preventScroll:true});
  previewCircuit(browseIndex);
  // Only the current weather per track. A late decode can never select it.
  if(g.preview)for(const [i,id] of courses.entries()){
    g.preview.warm(id,raceDetails(id,previewFormat(i)).lighting);
  }
  footer();
}
function paddock(index){
  prev='home';
  // Home opens Browse on the last actual start. Returning from setup or
  // the garage keeps the current selection, including an unstarted format.
  if(index===undefined){
    venueIndex=courses.indexOf(recent.last.course);
    raceFormat=rememberedFormat(courses[venueIndex]);
  }
  const items=courses.map((id,i)=>[courseCard(id).name,()=>{
    if(i!==venueIndex)raceFormat=rememberedFormat(id);
    venueIndex=i;
    pickerState(true,primary);
  }]);
  items.push(['Start',()=>enterCircuit(true),'race'],['Race setup',()=>enterCircuit(false),'tune'],
    ['Garage',()=>garage(true),'garage'],['Back',back,'back'],
    ['Format',dir=>{
      // A weekend race can be resumed here, but is set up only in Sessions.
      const current=formats.indexOf(raceFormat);
      raceFormat=current<0?formats[dir>0?0:1]:formats[(current+dir+formats.length)%formats.length];
      previewCircuit(venueIndex);
    },'time',''],
    ['Conditions',dir=>{
      const special=specialEvent(courses[venueIndex]);
      if(special)special.cycleWeather();
      else changeWeather(dir,raceFormat===weekendFormat);
      previewCircuit(venueIndex);
    },'sun','']);
  const target=index??venueIndex;
  browseIndex=target<primary?target:venueIndex;
  panel('venues','Choose circuit','Race',items,'','',target);
  for(let i=0;i<primary;i++)commands.children[i].classList.add('route');
  ['launch','configure','customize','close'].forEach((name,i)=>commands.children[primary+i].classList.add(name));
  commands.children[garageRow].setAttribute('aria-keyshortcuts','G');
  pickerState(target>=primary,target);
}
// Resolve old conflicting views and pilot settings only on explicit entry.
// Browsing, cancelling and running a performance test leave the save intact.
function resolveProfile(proceed,cancel,id){
  const choices=driver.choices;
  if(!choices.length){proceed();return}
  const items=choices.map(({sources,view,guidance,approach},i)=>{
    const aid=guidance==='follow'?'Follow road':guidance==='assisted'?'Assisted':'Direct';
    const guided=guidance==='follow'?settings.assist:guidance==='assisted';
    const effective=guided?'Assisted':'Direct · '+approachLabels[approach];
    const choose=()=>{driver.choose(i);save();proceed()};
    const details=cameras[view]+'   /   '+aid+(guidance==='direct'?' · '+approachLabels[approach]:'');
    return [details,choose,'go',undefined,sources.join(' + ')+'   /   '+effective+'. Change any time in Settings.'];
  });
  items.push(['Back',cancel,'back',undefined,'Return without choosing a profile.']);
  panel(id?'guidance':'tourProfile','One driver','Saved preferences',items,
    '<p>Older saves use different cameras or guidance. Choose one combination for every circuit. Your previous choices and times are kept.</p>');
  if(id)showCourse(id,raceDetails(id));
}
function enterCircuit(launch){
  const id=courses[venueIndex],special=specialEvent(id);
  if(special){
    flight=special;
    resolveProfile(()=>flight.selectCourse(id,launch),()=>paddock(launch?primary:setupRow),id);
  }else if(launch){
    const {trial,weekend}=raceDetails(id);
    startRoad(trial,weekend);
  }else roadSetup(raceFormat===weekendFormat?3:raceFormat===formats[1]?2:0);
}
function startRoad(solo,weekendRace=false){
  visit(courses[venueIndex],()=>start(solo,false,weekendRace?'race':undefined));
}
function roadSetup(index=0){
  const id=courses[venueIndex],info=raceDetails(id);
  const changing=info.lighting==='changing';
  panel('raceSetup',venueName(id),'Race setup',[
    ['Grand Prix',()=>startRoad(false),'race',undefined,'Three-lap sprint. Start from P'+settings.roadCars+' on the grid.'],
    fieldItem(roadFields,settings.roadCars,cars=>{
      settings.roadCars=cars;
      raceFormat=formats[0];
      save();
      roadSetup(1);
    }),
    ['Time trial',()=>startRoad(true),'time',undefined,'Practise alone with a ghost and lap analysis.'],
    ['Sessions',()=>{raceFormat=weekendFormat;visit(id,()=>weekend())},'trophy',undefined,
      'One weekend with practice, qualifying and a seven-car race. For a season, choose Series → Championship.'],
    ['Conditions',dir=>{
      changeWeather(dir,info.weekend);
      roadSetup(4);
    },settings.wet?'rain':'sun',info.conditions,weatherNote(info)],
    ['Back',back,'back']
  ],row('Best lap',info.best),'Return to circuit selection.',index);
  const labels=changing?['Sunny day','Sunny day','Changing']:['3 laps','Solo','Single weekend'];
  [0,2,3].forEach((i,n)=>commands.children[i].querySelector('i').prepend(labels[n]));
  showCourse(id,info);
}
function garageSheet(){
  if(prev!=='car'||!garageFromRace)return setupSheet(settings);
  const id=courses[browseIndex],info=raceDetails(id,previewFormat(browseIndex));
  return setupSheet(settings,{name:courseCard(id).name,conditions:info.conditions,special:!!specialEvent(id)});
}
let garageFromRace=false;
function inRaceGarage(id=mode){
  return garageFromRace&&(id==='car'||id==='garage');
}
function garage(fromRace){
  pads.suspendRepeat();
  if(!fromRace)refreshRoad();
  garageFromRace=fromRace;
  g.warmGarage?.();
  customize();
}
function closeGarage(){
  if(!garageFromRace){home('Garage');return}
  paddock(circuitReady?garageRow:browseIndex);
  garageFromRace=false;
}
function customize(index=0){
  const items=[
    option('Chassis','chassis',chassis.map((_,i)=>i),chassis.map(c=>c.name),()=>{g.changeCar();customize()}),
    option('Livery','livery',liveries.map((_,i)=>i),liveries.map(c=>c.name),()=>{g.changeCar();customize(1)}),
    ['Car setup',()=>{prev='car';setup('garage')},'tune',undefined,'Adjust the wings, balance, suspension and gearing.'],
    ['Done',closeGarage,'go',undefined,'The selected car is saved for all circuits.']
  ];
  items[0][4]=getChassis(settings.chassis).description;
  items[1][4]='Paint, driver suit and trim change together.';
  prev='home';
  panel('car','Garage','Car & livery',items,swatches(settings),items[0][4],index);
}
const championship=seasonMenus({
  panel,icon,row,home:()=>home('Series'),returnToSeries:()=>series(1),current:()=>season,
  begin:value=>{season=value;save()},
  tyre:()=>settings.startingTyre,
  cycleTyre:dir=>{
    const tyres=['Soft','Medium','Hard'];
    settings.startingTyre=tyres[(tyres.indexOf(settings.startingTyre)+dir+tyres.length)%tyres.length];
    save();
  },
  launch:stage=>{
    const event=eventFor(season);
    if(!event)return;
    visit(event.venue,()=>{
      const {wet,golden,dynamic}=settings;
      seasonConditions??={wet,golden,dynamic};
      if(settings.wet!==event.wet||settings.golden){
        save();
        settings.wet=event.wet;
        settings.golden=false;
        best=records[surface()];
        g.updateSettings();
        audio.setWet(settings.wet);
        save();
      }
      start(stage!=='race',stage!=='race',stage,season.results.length);
    });
  }
});
// Only road races borrow the current venue. Restore the player's normal
// weather, qualifying category and circuit on every path out of the tour.
const world=worldTour({settings,
  panel,row,icon,home:()=>home('Series'),
  launchRoad(event){
    const {venue,wet,golden,dynamic}=settings;
    worldConditions={venue,wet,golden,dynamic};
    Object.assign(settings,{wet:event.wet,golden:!!event.golden,dynamic:false});
    visit(event.course,()=>{
      g.updateSettings();
      start(false,false,'world');
    });
  },
  launchSpecial(type,config,award,done){
    flight={air:airEvent,orbit:orbitEvent,dive:diveEvent}[type];
    flight.startRound(config,award,done);
  }
});
function returnToWorld(){
  Object.assign(settings,worldConditions);
  visit(settings.venue,()=>{
    worldConditions=null;
    best=records[surface()];
    g.updateSettings();
    home();
    world.hub();
  });
}
const tourLink=['World Tour',returnToWorld,'trophy'];
function cup(){
  const rank=standings(history),round=history.length,next=venues[round];
  const rows=rank.map(({id,points},i)=>row((i+1)+'　'+drivers[id],points+' pts',!id)).join('');
  const buttons=[];
  if(next)buttons.push(['Race '+venueName(next),()=>visit(next,()=>start(false,false,'cup')),'race']);
  if(round)buttons.push(['New cup',()=>panel('resetCup','New cup','Riviera Cup',[
    ['Keep standings',()=>cup(),'back'],['Reset standings',()=>{history=[];save();cup()},'retry']
  ],'','This clears the saved cup on this device.'),'retry']);
  buttons.push(linkHome);
  panel('cup',next?'Riviera Cup':'P'+(rank.findIndex(d=>d.id===0)+1)+' / 7',
    next?'Round '+(round+1)+' of 3   /   '+conditions():'Riviera Cup   /   Final standings',buttons,rows,
    next?'Three laps per venue. Results save after the flag.':'Champion   /   '+drivers[rank[0].id]);
}
function weekend(index=0){
  const previous=qualifications[surface()];
  const qualified=previous&&validGrid(previous.grid);
  const grid=qualified?previous.grid:null;
  const rank=qualified?grid.indexOf(0)+1:7;
  const position=qualified?'P'+rank+'   /   '+duration(previous.time):'P7   /   No time';
  const stats=row('Grid position',position,true)+row('Race field',fieldLabel(7))+row('Start tyres',settings.wet?'Wet':settings.startingTyre);
  const items=[
    ['Practice',()=>start(true,true,'practice'),'go',undefined,'Unlimited laps. Pause to return to the weekend.'],
    ['Qualifying',()=>start(true,true,'qualifying'),'time',undefined,'One flying lap. A valid time sets your starting position.'],
    ['Start race',()=>start(false,false,'race'),'race',undefined,'Starting P'+rank+'. Press '+key('KeyX')+' or D-pad right to call for tyres.'],
    option('Race distance','distance',[3,9],['3 laps','9 laps'],()=>weekend(3))
  ];
  items[3][4]='Longer races reward tyre management and a well-timed stop.';
  if(!settings.wet){
    items.push(option('Start tyres','startingTyre',['Soft','Medium','Hard'],null,()=>weekend(4)));
    items.at(-1)[4]='Soft has more grip. Hard resists wear on long runs.';
  }
  const changing=settings.dynamic&&!settings.wet;
  items.push(['Race weather',dir=>{
    changeWeather(dir,true);
    weekend(settings.wet?4:5);
  },null,changing?'Changing':conditions(),settings.golden?'Dry race from late afternoon to sunset. Expect moving shadows and low sun.':changing?'Qualify in the sun. Expect a shower and a drying line during the race.':'Select Changing for a daytime shower during the race.']);
  const damageIndex=items.length;
  items.push(option('Collision damage','damage',[false,true],['Off','On'],()=>weekend(damageIndex)));
  items.at(-1)[4]='Race only. Tyre stops fix bent suspension. A new front wing adds '+wingTime+' s.';
  items.push(['Back',back,'back',undefined,'Return to Race setup.'],linkHome);
  panel('weekend','Race weekend',g.track.name+'   /   '+(changing?'Sun · Rain · Sun':conditions()),items,stats,'Return to the main menu.',index);
}
function qualifyingResults(){
  const s=session;
  const clean=s.lapValid[0]!==false;
  const time=clean?s.laps[0]:null;
  const q=qualifyingGrid(g.track,settings.wet,time);
  if(s.round!=null){
    if(s.round===season.results.length)qualify(season,time);
  }else qualifications[surface()]={grid:q.grid,time};
  save();
  const grid=q.grid.map((id,i)=>row('P'+(i+1)+'　'+drivers[id],id===0&&!clean?'Invalid':duration(q.times[id]),!id)).join('');
  panel('finish','P'+(1+q.grid.indexOf(0))+' / 7','Qualifying   /   '+g.track.name,[
    ['Race weekend',()=>s.round!=null?championship.round(2):weekend(2),'race'],['Retry',()=>start(true,true,'qualifying',s.round),'retry'],linkHome
  ],grid,clean?(s.round!=null?'Starting grid saved for championship round '+(s.round+1)+'.':'Grid saved for this circuit and weather.'):'Lap invalid. You start from the back.');
}
function pitMenu(index=0){
  const s=session,p=s.player;
  const lap=nextPitLap(s);
  if(!p.pitRequested&&lap===null){
    panel('strategy','Pit strategy',g.track.name+'   /   Lap '+s.lap+' of '+s.totalLaps,
      [['Back',pauseMenu,'back']],row('On the car',p.compound)+row('Stops',p.stops)+
      row('Time penalty','+'+p.penalty+' s'),'Pit window closed. Finish this race on the current set.');
    return;
  }
  const items=[[p.pitRequested?'Cancel stop':'Request stop',()=>{s.requestPit();drive()},'race']];
  if(!settings.wet)items.push(['Next tyres',d=>{s.cycleCompound(d);pitMenu(1)},null,s.nextCompound]);
  const assessment=(s.race.damageEnabled?wingReport(s,row):'');
  items[0][4]=p.pitRequested?'Box on lap '+p.pitLap+'   /   '+s.nextCompound+'. Select to cancel.':
    lap>s.lap?'Entry line passed. A request now books lap '+lap+'.':'Box on lap '+lap+'   /   '+s.nextCompound+'   /   60 km/h pit limiter.';
  if(p.wingDamage){
    const slot=items.length;
    items.push(['Front wing',()=>{p.repairWing=!p.repairWing;pitMenu(slot)},null,
      p.repairWing?'Replace  +'+wingTime+' s':'Keep']);
  }
  items.push(['Back',pauseMenu,'back']);
  panel('strategy','Pit strategy',g.track.name+'   /   Lap '+s.lap+' of '+s.totalLaps,items,
    assessment+(s.weather?row('Forecast',s.weather.forecast)+row('Tyre advice',s.weather.advice,true):'')+
    row('On the car',p.compound)+row('Next set',s.nextCompound,true)+row('Tyre wear',Math.round(Math.max(...p.wear)*100)+'%')+
    row('Stops',p.stops)+row('Warnings',p.warnings)+row('Time penalty','+'+p.penalty+' s'),
    p.wingDamage?'Choose whether to fit a fresh wing at your tyre stop. Request a stop before pit entry.':
    'Call before the pit entry. The crew takes over at 60 km/h. Choose a new compound before entry.',index);
}
function pause(){
  if(graphicsLost())return;
  photo.close();
  if(mode==='sky'||mode==='skyReplay'){flight.pause();return}
  if(mode==='film'){
    if(film.kind==='intro'){
      endOpening(film);
      keys.clear();
      music.stop();
      if(flight.active)flight.pause();
      else pauseMenu();
    }
    else stopFilm();
    return;
  }
  if(mode!=='drive')return;
  keys.clear();
  if(benchmark){if(tour)endTour(false);else{home();testMenu()}return}
  pauseMenu();
}
function pauseMenu(){
  g?.resetLook?.();
  g.track.setLights(0);
  // A brake pedal held while resuming must never complete a reverse gesture.
  session.player.reverseReady=session.player.reverseHeld=false;
  prev='pause';
  const s=session;
  const stats=row('Current lap',s.lap)+row('Best lap',duration(best))+row('Last lap',duration(s.laps.at(-1)));
  panel('pause','Paused',(s.round!=null?'Round '+(s.round+1)+'   /   ':'')+stageName()+(s.solo?'':'   /   P'+s.position)+'   /   '+(settings.manual?'Manual':'Automatic'),[
    ['Resume',()=>drive(),'go'],['Restart',()=>start(s.solo,true,s.stage,s.round),'retry'],
    ...lab.options(s),
    ...(!s.solo&&!s.player.pitting?[['Pit strategy',()=>pitMenu(),'race']]:[]),
    ...(s.stage==='world'?[]:s.round!=null?[['Race weekend',()=>championship.round(s.stage==='practice'?1:2),'race'],['Championship',()=>championship.hub(),'trophy']]:s.stage==='cup'?[['Riviera Cup',()=>cup(),'go']]:s.stage?[['Race weekend',()=>weekend(s.stage==='practice'?1:2),'time']]:[]),
    ...(recording.end>.3?[linkReplay()]:[]),linkSettings,linkHelp,s.stage==='world'?tourLink:linkHome
  ],stats);
}
// Group conditions by circuit to avoid building each venue twice.
function testMenu(index=lastTests){
  prev='home';
  const {width,height}=g.renderer.domElement;
  const quick=g.track.name+'   /   '+conditions()+'   /   '+cameras[settings.view];
  const options=[
    ['Quick sample',testPerformance,'time',undefined,quick+'. 2 s warm-up, then 20 s of driving.'],
    ['All seven',()=>startTour(true),'wing',undefined,'Three road samples plus full laps of Canyon Flight, Frostfjord, Earthrise and Borealis Sound.'],
    ['Road comparison',()=>startTour(false),'race',undefined,'Test Port Azur, Col du Vent and Sirocco Park in daylight and night rain.'],
    ['Circuit test',()=>focusedTests(),'gauge',undefined,'Repeat a flight, launch or dive on one circuit.']
  ];
  if(lastReport)options.push(['Last results',()=>previousReport(0),'gauge',undefined,'Review the previous test or export its results.']);
  options.push(['Back',back,'back',undefined,'Return to Graphics.']);
  const info='<div class="testSetup"><div><small>Preset</small><b>'+presetName(settings)+
    '</b></div><div><small>Render size</small><b>'+width+' × '+height+
    '</b></div><div><small>Target</small><b>'+settings.goal+' FPS</b></div></div>';
  panel('tests','Performance','Automatic driving   /   Esc cancels',options,info,'',index);
  ['22 s','~7 min','~3 min'].forEach((t,i)=>commands.children[i].querySelector('i').prepend(t));
}
let focusCourse=0;
function focusedTests(index=0,message=''){
  const ids=courses.slice(venues.length),id=ids[focusCourse];
  const target=specialEvent(id),details=target.summary(id);
  const run=test=>{
    const row=selected;
    flight=target;
    target.measure(id,test,error=>focusedTests(row,error));
  };
  panel('focusTest','Circuit test','Graphics   /   Performance',[
    ['Circuit',dir=>{focusCourse=(focusCourse+dir+ids.length)%ids.length;focusedTests()},null,courseCard(id).name],
    ...(id==='dive'?[]:[['Test flight',()=>run(true),'wing']]),
    ['Test full lap',()=>run('lap'),'gauge'],
    ['Back',back,'back']
  ],row('Conditions',details.conditions)+row('Target',settings.goal+' FPS'),
    message||'Automatic driving with five cars. Esc cancels. Change camera and conditions in Race setup.',index);
  showCourse(id,details);
}
function startTour(seven=false){
  const {venue,wet,view,golden}=settings;
  const schedule=seven?[
    ...venues.map(venue=>({venue,wet:venue==='summit'})),
    {event:airEvent,course:'canyon',name:'Canyon Flight',label:'Day flight',wet:false},
    {event:airEvent,course:'fjord',name:'Frostfjord',label:'Night flight',wet:true},
    {event:orbitEvent,course:'orbit',name:'Earthrise',label:'Zero-g',wet:false},
    {event:diveEvent,course:'dive',name:'Borealis Sound',label:'Polar dive',wet:false}
  ]:venues.flatMap(venue=>[false,true].map(wet=>({venue,wet})));
  tour={original:{venue,wet,view,golden},homeIndex:lastHome,seven,schedule,results:[]};
  settings.golden=false;
  settings.view=0;
  nextTest();
}
function nextTest(){
  const {schedule,results}=tour;
  if(results.length===schedule.length){endTour(true);return}
  const {event,course,name,label,venue,wet}=schedule[results.length];
  if(event){
    flight=event;
    flight.surveyLap({course,wet},results.length+1,(rows,message)=>{
      if(!rows){endTour(false,message);return}
      results.push({name,label,stats:rows.at(-1),sectors:rows.slice(0,-1)});
      nextTest();
    });
    return;
  }
  settings.wet=wet;
  visit(venue,()=>{
    g.updateSettings();
    audio.setWet(wet);
    best=records[surface()];
    testPerformance();
  });
}
function endTour(completed,message=''){
  const {original,results,seven,homeIndex}=tour;
  benchmark?.dispose();
  benchmark=null;
  const restore=()=>{
    tour=null;
    g.updateSettings();
    audio.trackLength=g.track.length;
    audio.setWet(settings.wet);
    best=records[surface()];
    home(homeIndex);
    if(!completed){
      testMenu();
      if(message)el('note').textContent=message;
    }
    if(completed){
      lastReport={...tourReport(results,settings,g.renderer.domElement),csv:exportResults(results,settings,g.renderer.domElement),tour:true,seven,goal:settings.goal};
      previousReport(0);
    }
  };
  Object.assign(settings,original);
  if(g)visit(original.venue,restore);
  else flightOptions.swap('Returning to the paddock',restore,null,true);
}
function testPerformance(){
  start(false,true,undefined,null,true);
  benchmark=new Benchmark(g.renderer.getContext(),settings.goal);
  session.player.manual=false;
  el('hud').hidden=false;
}
function report(){
  const stats=benchmark.result();
  if(tour){
    benchmark.dispose();
    benchmark=null;
    tour.results.push({...tour.schedule[tour.results.length],stats});
    nextTest();
    return;
  }
  const {statsHtml,advice}=performanceReport(stats,settings,g.renderer.domElement,cameras[settings.view]);
  benchmark.dispose();
  benchmark=null;
  const csv=exportResults([{name:g.track.name,label:conditions(),stats}],settings,g.renderer.domElement,cameras[settings.view]);
  lastReport={statsHtml,advice,goal:settings.goal,csv,venue:settings.venue,weather:conditions(),view:settings.view};
  previousReport(0);
}
let lastReport;
function previousReport(index=1){
  const {statsHtml,advice,tour:multi,seven,csv}=lastReport;
  const same=multi||(lastReport.venue===settings.venue&&lastReport.weather===conditions()&&lastReport.view===settings.view);
  prev='report';
  panel('finish',multi?'Circuit comparison':'Performance',(seven?'3 road samples + 4 full laps':multi?'6 × 20 second samples':'20 second sample')+'   /   '+lastReport.goal+' FPS target',[
    [same?'Run again':'Quick sample',multi?()=>startTour(seven):testPerformance,'retry',undefined,
      same?advice:'Run with your current selection. '+g.track.name+' / '+conditions()+' / '+cameras[settings.view]],['Graphics',()=>setup('display'),'display'],
    ...(!multi||seven?[['Road comparison',()=>startTour(),'race',undefined,'Six road samples in daylight and rain. Esc cancels.']]:[]),
    ...(!seven?[['All seven',()=>startTour(true),'wing',undefined,'Three road samples and four full laps with traffic. Allow about 7 minutes. Esc cancels.']]:[]),exportButton(csv),linkHome
  ],statsHtml,advice,index);
  el('panel').classList.add('benchmark',multi?'comparison':'single');footer();
}
// Store the race as soon as the flag drops, before any optional finish film.
// Returning from a replay or viewing the results twice cannot advance a round.
function scoreSeason(s){
  if(s.stage==='world'){world.roadResult(s);return}
  if(s.stage==='cup'&&!s.scored&&g.track.id===venues[history.length]){
    history.push(s.order.map(c=>c.id));
    s.scored=true;
    save();
  }
  if(s.round==null||s.scored||s.stage!=='race')return;
  s.scored=classify(season,s.round,s);
  if(s.scored)save();
}
function results(){
  audio.fadeFinish();
  const s=session;
  if(s.stage==='qualifying'){qualifyingResults();return}
  scoreSeason(s);
  const finish=s.order.map((c,i)=>{
    const t=s.results.get(c);
    return row(i+1+'　'+drivers[c.id]+(c.penalty?'  +'+c.penalty+'s':''),t!=null?duration(t):'On track',!c.id);
  }).join('');
  if(s.stage==='world'){
    panel('finish','P'+s.position+' / '+s.race.cars.length,'World Tour   /   '+g.track.name,
      [tourLink,linkReplay()],finish,s.tourReceipt);
    return;
  }
  const title=s.round!=null?'Round '+(s.round+1)+'   /   '+g.track.name:s.stage==='cup'?'Riviera Cup':'Grand Prix';
  const earned=s.round==null?'':s.scored?'   /   +'+racePoints[s.position-1]+' pts':'   /   Round could not be recorded';
  panel('finish','P'+s.position+' / '+s.race.cars.length,'Chequered flag   /   '+title,[
    s.round!=null?['Championship',()=>championship.hub(),'trophy']:s.stage==='cup'?['Cup standings',()=>cup(),'go']:s.stage?['Race weekend',()=>weekend(0),'race']:['Race again',()=>start(false,true),'retry'],linkReplay(),linkHome
  ],finish,'Best lap   /   '+duration(s.bestLap)+earned);
}
function back(){
  if(mode==='tests')setup('display',4);
  else if(mode==='focusTest')testMenu(3);
  else if(mode==='advanced')setup('display',1);
  else if(mode==='series')home('Series');
  else if(mode==='raceSetup')paddock(setupRow);
  else if(mode==='garage'&&prev==='car')customize(2);
  else if(mode==='confirmReset')list[0][1]();
  else if(mode==='guidance'||mode==='tourProfile')list.at(-1)[1]();
  else if(mode==='hangar')flight.home();
  else if(mode==='flightHelp')flight.briefing();
  else if(mode==='skyPause')flight.resume();
  else if(mode==='skyResults'||mode==='skyReport')flight.exit();
  else if(mode==='drive')pause();
  else if(mode==='pause')drive();
  else if(mode==='lab')pauseMenu();
  else if(mode==='gamepad')settingsMenu(8);
  else if(mode==='keyboard')settingsMenu(7);
  else if(mode==='wheel')settingsMenu(6);
  else if(mode==='calibrate')wheelUI.menu(1);
  else if(mode==='motor')wheelUI.menu(3);
  else if(mode==='venues')circuitReady?pickerState(false,venueIndex):home(0);
  else if(mode==='car')closeGarage();
  else if(['championship','round','standings','archive','replaceSeason'].includes(mode))championship.back(mode);
  else if(mode==='worldTour')series(2);
  else if(mode.startsWith('world'))world.back(mode);
  else if(mode==='cup')series(0);
  else if(mode==='resetCup')cup();
  else if(mode==='strategy')pauseMenu();
  else if(mode==='weekend')roadSetup(3);
  else if(mode==='finish'&&prev==='report')home();
  else if(mode==='finish'&&session.stage==='world')returnToWorld();
  else if(mode==='finish'&&session.round!=null)session.stage==='qualifying'?championship.round(2):championship.hub();
  else if(mode==='finish')session.stage==='cup'?cup():session.stage?weekend(2):home();
  else if(mode==='pilot')setup('driving',10);
  else if(groups.includes(mode))prev==='report'?previousReport():settingsMenu(groups.indexOf(mode));
  else if(mode==='help'&&helpFromSettings)settingsMenu(10);
  else if(mode==='settings'||mode==='help')prev==='pause'?pauseMenu():prev==='skyPause'?flight.pause():home('Settings');
}
const groups=['driving','seating','display','garage','sound','advanced','pilot'];
function resetPrompt(keysOnly){
  const cancel=()=>keysOnly?keyMenu(bindings.length):settingsMenu(9);
  const confirm=()=>{
    const ok=keyboard.clear();
    if(keysOnly){keyMenu(bindings.length,ok?'Original bindings restored.':'Storage unavailable. Defaults restored for this session.');return}
    // Restoring driver preferences in pause must not change the grid,
    // distance or forecast at the next Restart or Race again.
    const {wet,golden,dynamic,distance,venue,chassis,livery,roadCars}=settings;
    Object.assign(settings,defaults,{wet,golden,dynamic,distance,venue,chassis,livery,roadCars});
    driver.choose();setMenuMotion(settings.menuMotion);
    pads.manual=null;wheel.connect();save();g?.updateSettings();settingsMenu(9);
    if(!ok)el('note').textContent='Key bindings reset for this session only.';
  };
  panel('confirmReset',keysOnly?'Reset keys?':'Restore defaults?','Settings',[
    ['Keep settings',cancel,'back'],[keysOnly?'Reset keys':'Restore defaults',confirm,'retry']
  ],'',keysOnly?'Clear all custom keyboard bindings. Your other settings stay the same.':
    'Reset controls, wheel calibration, driving aids, setup, sound, camera and graphics. Times, championships and livery stay saved.');
}
function settingsMenu(index=0){
  const items=[
    ['Driving aids',()=>setup('driving'),'gauge'],
    ['Camera & seat',()=>setup('seating'),'camera'],
    ['Graphics',()=>setup('display'),'display'],
    ['Car setup',()=>setup('garage'),'tune'],
    ['Sound & radio',()=>setup('sound'),'audio'],
    option('Race cinematics','films',[false,true],['Off','On'],()=>settingsMenu(5)),
    ['Steering wheel',()=>wheelUI.menu(),'tune'],
    ['Keyboard',()=>keyMenu(),'tune'],
    ['Gamepad',()=>padMenu(),'tune'],
    ['Restore defaults',()=>resetPrompt(false),'retry'],
    ['Controls',()=>help(true),'help'],
    ['Back',back,'back']
  ];
  panel('settings','Settings','Preferences',items,'','Left / right to adjust   •   Autosaved',index);
}
function option(name,prop,values,labels,after,unit=''){
  const current=values.indexOf(settings[prop]);
  return [name,dir=>{
    settings[prop]=values[(current+dir+values.length)%values.length];
    if(prop==='view')driver.choose('view');
    if(prop==='menuMotion')setMenuMotion(settings.menuMotion);
    if(prop==='guidance'||prop==='approach'){
      if(prop==='approach')settings.guidance='direct';
      driver.choose('guidance');
    }
    if(['scale','reflections','shadows','mirrors','taa'].includes(prop))g?.updateSettings();
    save();
    after();
  },null,labels?.[current]??String(settings[prop])+unit];
}
function setup(id,index=0){
  const items=[];
  const change=(name,prop,values=[false,true],labels=['Off','On'],unit='')=>{
    const item=items.length;
    items.push(option(name,prop,values,labels,()=>setup(id,item),unit));
  };
  let title,note;
  const amount=['Off','Reduced','Full'];
  if(id==='garage'){
    title='Car setup';
    for(const [label,k,values,unit,help] of tuning){
      change(label,k,values,null,unit);
      items.at(-1)[4]=help;
    }
    items.push(['Standard setup',()=>{Object.assign(settings,baseline);save();setup('garage',5)},'retry',undefined,'Restore all five chassis settings to standard.']);
    note='Changes apply when you drive. Saved on this device.';
  }else if(id==='sound'){
    title='Sound & radio';
    change('Master volume','volume',Array.from({length:11},(_,i)=>10*i),null,'%');
    change('Engineer radio','radio',[false,true],['Off','Captions']);
    change('Music volume','music',Array.from({length:11},(_,i)=>10*i),null,'%');
    change('Replay music','replayMusic');
    items[0][4]='Overall level for the car, environment and music. Menus are silent.';
    items[1][4]='Show race updates as captions, even when muted. Replays and performance tests hide them.';
    items[2][4]='Adjust the music in race intros and replays. Set to 0% to switch it off.';
    items[3][4]='Add a quiet instrumental track to the recorded race sounds. Pausing stops both.';
    note='Music and radio settings are saved on this device.';
  }else if(id==='driving'){
    title='Driving aids';
    change('Braking & steering assist','assist');
    change('Anti-lock brakes','abs');
    change('Traction control','tc');
    change('Gearbox','manual',[false,true],['Automatic','Manual']);
    change('Tyre telemetry','telemetry');
    change('Driving HUD','hud');
    change('Gamepad vibration','rumble',[0,.5,1],amount);
    change('Stick dead zone','deadzone',[.04,.08,.12,.16,.2],['4%','8%','12%','16%','20%']);
    change('Corner guide','coach');
    change('Collision damage','damage');
    const notes=['Controls braking and steering help. Follow road uses this for flight, orbit and diving.',
      'Reduces brake pressure at a tyre about to lock.',
      'Limits torque when a driven tyre loses grip.',
      settings.manual?'Shift with '+key('KeyQ')+' / '+key('KeyE')+' or B / A. Stop in first and shift down for reverse.':
        'To reverse, stop, release the brake and press it again. Use throttle to drive forward.',
      'Press '+key('KeyT')+' or D-pad down for tyre data on the road and flight, orbit or dive readings off it.',
      'Press '+key('KeyH')+' to hide the screen overlay. The steering wheel stays active.',
      'For gamepads with dual rumble. Reacts to kerbs, slip and contact.',
      'Raise this if steering or the camera drifts with both sticks at rest.',
      'Shows the next turn and suggested speed based on grip. The guide never steers or brakes for you.',
      'Road race contact can bend the wing and suspension. Tyre stops reset alignment.',
      'Driving aids are saved on this device.'];
    items.forEach((item,i)=>item[4]=notes[i]);
    items.push(['Flight & dive',()=>setup('pilot'),'wing',undefined,'Choose guidance for flight, zero-G and diving, independently of your gearbox.']);
    note=notes.at(-1);
  }else if(id==='pilot'){
    title='Flight & dive';
    change('Guidance','guidance',guidanceValues,guidanceOptions);
    const assisted=settings.guidance==='follow'?settings.assist:settings.guidance==='assisted';
    items[0][4]=settings.guidance==='follow'?'Follows braking & steering assist. Currently '+(assisted?'Assisted.':'Direct with manual approach.'):
      assisted?'Guidance helps you steer and manage speed. Your road aids stay separate.':'You control pitch, direction and speed. Choose how much help to use on final approach.';
    if(!assisted){
      change('Approach','approach',approachValues,approachValues.map(v=>approachLabels[v]));
      if(settings.guidance==='follow')items[1]=['Approach',dir=>{
        settings.guidance='direct';settings.approach=dir<0?'assist':'cues';
        driver.choose('guidance');save();setup(id,1);
      },null,'Manual'];
      items[1][4]='Changing approach selects Direct. Cues adds prompts. Assist helps line up and has a separate record.';
    }
    note='These preferences apply to all four circuits with a transformation.';
  }else if(id==='seating'){
    title='Camera & seat';
    change('Camera','view',[0,1,2,3],cameras);
    change('Perspective','helmet',[false,true],['Driver','Helmet']);
    change('Seat height','seat',[-3,-2,-1,0,1,2,3],null,' cm');
    change('Seat position','reach',[-4,-2,0,2,4,6],['4 cm forward','2 cm forward','Centre','2 cm back','4 cm back','6 cm back']);
    change('Field of view','fov',[55,59,63,67,71,75],null,'°');
    change('Halo pillar','halo',[0,1,2],['Faded','Solid','Hidden']);
    change('Head movement','motion',[0,.5,1],amount);
    change('Look into turns','apex',[0,.5,1],amount);
    change('Visor debris','dirt');
    change('Replay start','replayChase',[false,true],['Auto','Chase']);
    items.at(-1)[4]='Chase starts behind the car. Auto uses the director on roads and chase on transforming circuits.';
    note='Adjust the cockpit with left / right. Press '+key('KeyV')+' or D-pad up to pull a tear-off.';
  }else if(id==='advanced'){
    title='Advanced';
    const p=activeProfile(settings);
    change('Render scale','scale',[.7,.8,.9,1],['70%','80%','90%','100%']);
    items.at(-1)[4]='Lower the render size to improve frame rate. Menu text stays sharp.';
    if(settings.quality){
      if(settings.quality>=2){
        change('Temporal anti-aliasing','taa');
        items.at(-1)[4]='Combine recent frames to reduce shimmer on thin edges.';
      }
      change('Reflections','reflections',[-1,0,1,2,3,4],['Preset · '+Math.round(1000*p.reflection)/10+'%','Off','34%','55%','62%','75%']);
      items.at(-1)[4]='Set the resolution of reflections on wet roads.';
      change('Shadows','shadows',[-1,0,1,2,4],['Preset · '+(p.cascade?'Dual':p.shadow),'Off','1536','3072','4096']);
      items.at(-1)[4]=p.cascade?'Preset uses two shadow maps. Choose a resolution to use just one.':'Higher shadow resolution keeps fine details visible in sunlight.';
      change('Mirror refresh','mirrors',[-1,1,2,3,4],['Preset · '+p.mirror+' Hz','20 Hz','40 Hz','50 Hz','60 Hz']);
      items.at(-1)[4]='Update the cockpit mirrors more often for smoother movement behind you.';
      change('Motion blur','blur',[0,.65,1.25],['Off','Subtle','Full']);
      items.at(-1)[4]='Adjust the streaks on moving objects. Turn off for a sharper view at speed.';
    }
    note=prev==='skyPause'?'Rendering quality updates the next time the circuit loads.':'Return to Graphics. Changes are saved on this device.';
  }else{
    title='Graphics';
    items.push(['Preset',dir=>{
      cyclePreset(settings,dir);
      g?.updateSettings();save();setup(id,0);
    },null,presetName(settings),'Changing preset resets anti-aliasing, reflections, shadows and mirrors.']);
    items.push(['Advanced',()=>setup('advanced'),'tune',undefined,settings.quality?
      'Adjust render scale and individual effects.':'Low offers render scale only. Choose Medium or higher for more effects.']);
    change('Show FPS','fps');
    items.at(-1)[4]='Show a live frame rate counter.';
    change('Test target','goal',[45,60,90,120],null,' FPS');
    items.at(-1)[4]='Score frame pacing against this target. The display refresh rate stays the same.';
    if(!['pause','report','skyPause'].includes(prev))items.push(['Performance test',()=>testMenu(),'gauge',undefined,
      'Run a sample or compare circuits at the current settings.']);
    change('Menu motion','menuMotion',motionValues,['System · '+(reducedMotion()?'Reduced':'Full'),'Full','Reduced']);
    items.at(-1)[4]='System follows Animation effects in Windows. Driving cameras are unchanged.';
    note=prev==='skyPause'?'Rendering quality updates the next time the circuit loads.':'Graphics settings are saved on this device.';
  }
  items.push(['Back',back,'back',undefined,note]);
  const canvas=el('world');
  const extra=id==='display'||id==='advanced'?row('Render size',canvas.width+' × '+canvas.height,true)+row('Display',screenSize()):id==='garage'?garageSheet():'';
  const subtitle=prev==='skyPause'&&['display','advanced'].includes(id)?'Quality applies on next load':
    id==='advanced'?'Graphics   /   '+presetName(settings):prev==='car'?'Garage':'Settings';
  panel(id,title,subtitle,items,extra,note,index);
}
function screenSize(){return Math.round(innerWidth*devicePixelRatio)+' × '+Math.round(innerHeight*devicePixelRatio)}
function keyMenu(index=0,note='Choose an action, then press a new key. Arrow keys always work.'){
  const actions=bindings.map(([name,k],i)=>[name,()=>listen(i),null,key(k)]);
  actions.push(['Reset keys',()=>resetPrompt(true),'retry'],['Back',back,'back']);
  panel('keyboard','Keyboard','Driving controls',actions,'',note,index);
}
let captureKey;
function listen(index){
  const [name,action]=bindings[index];
  panel('capture',name,'Driving controls',[['Cancel',()=>keyMenu(index),'back']],'','Press a free key to bind it. Esc cancels.');
  captureKey=code=>{
    const notice=keyboard.assign(action,code);
    keyMenu(index,notice||name+' set to '+key(action)+'.');
  };
}
let helpFromSettings=false;
function help(fromSettings){
  helpFromSettings=fromSettings;
  const items=[
    ['Steer',key('KeyA')+' / '+key('KeyD')+' or ← / →','Left stick'],['Accelerate',key('KeyW')+' or ↑','RT'],['Brake',key('KeyS')+' or ↓','LT'],
    ['Change camera',key('KeyC'),'Y'],['Look around','Right stick'],['Look back',key('Space'),'LB'],['Recover car',key('KeyR'),'X'],
    ['Shift down / up',key('KeyQ')+' / '+key('KeyE'),'B / A'],['Deploy energy',key('ShiftLeft'),'RB'],['Call / cancel pit',key('KeyX'),'D-pad right'],['Tear-off',key('KeyV'),'D-pad up'],['Skip intro','Enter / Space','A / X'],['HUD / telemetry',key('KeyH')+' / '+key('KeyT'),'D-pad left / down'],['Pause','Esc','Start'],['Navigate','Arrows','LS / D-pad'],['Confirm / Back','Enter / Esc','A / B']
  ];
  if(prev==='skyPause'){
    const hidden=['Deploy energy','Call / cancel pit'];
    for(let i=items.length-1;i>=0;i--)if(hidden.includes(items[i][0]))items.splice(i,1);
    items.splice(8,0,[flight===diveEvent?'Dive / rise':'Descend / climb',key('KeyQ')+' / '+key('KeyE'),'Left stick ↕']);
    if(flight===diveEvent)items.splice(9,0,['Reverse underwater','Stop, release brake, brake again','']);
  }
  if(app)items.push(['Full screen','F11','']);
  panel('help','Controls','Driving school',[['Back',back,'back']],
    items.map(([action,k,p])=>row(action,k+(p?'   ·   '+p:''))).join(''),
    prev==='skyPause'?'Shift on pavement. In flight or underwater, use the paddles for pitch or depth. Release before switching.':
    settings.manual?'Reverse   /   Stop in 1st, shift down for R. Stop and shift up for 1st.':
      'Reverse   /   Stop, release the brake and press it again. Throttle returns to 1st.');
}
// A held pedal must continue to brake in first, but it cannot finish
// the pre-pause reverse gesture. Discard shifts until a fresh press.
function clearDriveCommands(){
  // Only carry a deliberate throttle hold from the opening. A key
  // inherited from a menu, pause, disconnect or capture cannot launch.
  const grid=mode==='film'&&film.kind==='intro';
  padRear=false;
  for(const key of keys){
    if(key==='KeyS'||key==='ArrowDown'||grid&&(key==='KeyW'||key==='ArrowUp'))continue;
    keys.delete(key);
  }
  shift=0;
}
function drive(){
  document.body.classList.remove('tuning');
  clearDriveCommands();mode='drive';acc=0;last=performance.now();
  if(!benchmark&&!session.player.pitting)session.race.configureCar(session.player,controls());
  el('film').hidden=true;
  g.track.setLights(session.signal);
  if(session.onGrid)g.draw(0,clock,session.race,session.lap,false,false);
  hud(session,settings,padUsed,best,false,!!wheel.input);
  lab.hud(session);
  el('hud').hidden=!settings.hud&&!benchmark;el('panel').hidden=true;
  el('radio').hidden=true;
  el('grip').hidden=true;
  document.body.classList.add('driving');
  audio.start();audio.setVolume(settings.volume/100);
}
function start(solo,short=false,stage,round=null,timing=false){
  // The hidden buttons and their keyboard actions can capture the session
  // being restarted. The next panel rebuilds both lists.
  list=[];
  commands.replaceChildren();
  hud.reset();
  audio.releaseSession();
  if(!timing&&round==null&&(!stage||stage==='race'))recent.remember(settings.venue,solo,stage==='race');
  const grid=round!=null?season.qualifying?.grid:qualifications[surface()]?.grid;
  if(stage==='world')best=null;
  const rivals=!timing&&!stage?settings.roadCars-1:6;
  session=stage==='world'?world.roadRace(g.track):
    stage&&stage!=='cup'?new WeekendSession(g.track,settings.wet,stage,validGrid(grid)?grid:undefined,round!=null?season.distance:settings.distance,{dynamic:settings.dynamic&&round==null}):
    new Session(g.track,solo,settings.wet,3,rivals);
  audio.setWet(settings.wet);
  if(timing)session.countdown=0;
  session.round=round;
  if(settings.golden)session.race.sunsetLaps=stage==='qualifying'?1:session.totalLaps;
  if(round!=null&&stage==='race'){
    session.priorOrders=season.results.map(r=>r.order);
    session.rounds=season.rounds;
  }
  if(stage==='cup')session.stage='cup';
  if(stage==='race'||stage==='cup'||stage==='world')session.setCompound(settings.startingTyre);
  if(settings.damage&&!solo)session.race.enableDamage();
  lab.start(timing?null:session);
  shift=0;
  recording=timing?null:new Recorder(session.race);
  g.track.setLights(0);
  if(!solo&&!short&&settings.films){
    audio.start();
    playFilm('intro');
  }else drive();
}
function changeView(){
  settings.view=(settings.view+1)%cameras.length;
  driver.choose('view');
  save();
  session.notify(cameras[settings.view],1);
}
function toggleTelemetry(){
  settings.telemetry=!settings.hud||!settings.telemetry;
  settings.hud=true;
  save();
}
function press(code){
  if(photo.active){photo.press(code);return}
  if(mode==='loading')return;
  if(mode==='capture'){if(code==='Escape'||code==='Enter')list[0][1]();return}
  if(mode==='sky'||mode==='skyReplay'){flight.press(mode,code,padUsed);return}
  if(mode==='film'){filmInput(code);return}
  if(code==='Escape'||code==='KeyP'){back();return}
  if(mode==='drive'){
    if(benchmark)return;
    if(code==='KeyC')changeView();
    if(code==='KeyH'){
      settings.hud=!settings.hud;el('hud').hidden=!settings.hud;save();
    }
    if(code==='KeyT'){
      toggleTelemetry();
      el('hud').hidden=false;
    }
    if(code==='KeyV'&&settings.view===0&&settings.quality>0){
      ++tear;
      if(session.countdown<=0)session.notify('Visor cleared',.7);
    }
    if(code==='KeyX'&&!session.solo&&!session.player.pitting)session.requestPit();
    if(settings.manual&&!session.player.pitting&&session.countdown<=0){
      if(code==='KeyQ')shift=-1;
      if(code==='KeyE')shift=1;
    }
    if(code==='KeyR'&&session.countdown<=0){
      shift=0;session.recover();
    }
    return;
  }
  if(mode==='venues'){pickerInput(code);return}
  if(code==='Home')focus(0);
  if(code==='End')focus(list.length-1);
  if(code==='Tab')focus(selected+1);
  if(code==='BackTab')focus(selected-1);
  const up=code==='ArrowUp'||code==='KeyW',down=code==='ArrowDown'||code==='KeyS';
  if(up||down){
    const direction=up?-1:1;
    focus(selected+direction*(el('panel').classList.contains('single')?3:1));
  }
  if(code==='ArrowLeft'||code==='ArrowRight'){
    const dir=code==='ArrowLeft'?-1:1;
    if(list[selected]?.adjust)list[selected].adjust();
    else if(list[selected]?.[3]!==undefined)list[selected][1](dir);
    else if(el('panel').classList.contains('benchmark'))focus(selected+dir);
  }
  if(code==='Enter'||code==='Space')list[selected]?.[1](1);
}
function pickerInput(code){
  if(code==='KeyG'){garage(true);return}
  if(code==='Enter'||code==='Space'){list[selected][1](1);return}
  // Tab includes Garage and Back in both states. Arrows and
  // the D-pad wrap through circuits alone while browsing.
  const rows=circuitReady
    ?[primary,setupRow,formatRow,weatherRow,garageRow,backRow].filter(i=>!commands.children[i].hidden)
    :[...courses.keys(),garageRow,backRow];
  const step=(rows,dir)=>rows[(rows.indexOf(selected)+dir+rows.length)%rows.length];
  if(code==='Tab'||code==='BackTab')focus(step(rows,code==='Tab'?1:-1));
  if(code==='Home')focus(rows[0]);
  if(code==='End')focus(circuitReady?backRow:primary-1);
  const up=code==='ArrowUp'||code==='KeyW',down=code==='ArrowDown'||code==='KeyS';
  if(up||down){
    const dir=up?-1:1;
    if(!circuitReady){
      if(selected===garageRow)focus(browseIndex);
      else focus(selected===backRow?(up?primary-1:0):step(rows.slice(0,primary),dir));
    }
    else{
      // Keep the same column when moving between Start / Setup and Garage / Back.
      const right=selected===setupRow||selected===backRow;
      focus(step(rows.filter(i=>right?i!==primary&&i!==garageRow:i!==setupRow&&i!==backRow),dir));
    }
  }
  if(circuitReady&&(code==='ArrowLeft'||code==='ArrowRight')){
    const right=code==='ArrowRight';
    if(list[selected][3]!==undefined)list[selected][1](right?1:-1);
    else focus((selected<=setupRow?primary:garageRow)+Number(right));
  }
}
addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey)return;
  if(mode==='venues'&&!e.repeat)pads.suspendRepeat();
  if(padUsed){padUsed=false;footer()}
  if(photo.active){e.preventDefault();photo.press(e.code,e.repeat);return}
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','Enter','Tab'].includes(e.code))e.preventDefault();
  if(mode==='capture'){
    if(!e.repeat){
      if(e.code==='Escape')list[0][1]();
      else captureKey(e.code);
    }
    return;
  }
  if(e.code==='Tab'&&!['drive','sky','film','skyReplay','loading'].includes(mode)){
    press(e.shiftKey?'BackTab':'Tab');
    commands.children[selected]?.focus({preventScroll:true});
    return;
  }
  const action=keyboard.action(e.code);
  // Physical Space confirms or skips even if it doubles as a pedal.
  const driving=mode==='drive'||mode==='sky';
  if(action&&!e.repeat&&(driving||e.code!=='Space'))keys.add(action);
  if(!e.repeat)press(driving?action:e.code);
});
addEventListener('keyup',e=>keys.delete(keyboard.action(e.code)));
addEventListener('blur',()=>{keys.clear();wheel.stop(true);if(!photo.active)pause()});
function resized(){
  if(graphicsLost())return;
  dirty=true;
  if(mode==='display'||mode==='advanced')setup(mode,selected);
  // A replacement renderer can receive resize after this listener.
  if(mode==='tests')requestAnimationFrame(()=>{
    if(mode!=='tests')return;
    const {width,height}=g.renderer.domElement;
    el('extra').querySelector('.testSetup div:nth-child(2) b').textContent=width+' × '+height;
  });
  // Avoid combining frame times at different render sizes in one report.
  if(tour&&flight.active){flight.exit();return}
  if(benchmark){
    benchmark.dispose();
    if(tour){tour.results=[];nextTest()}else testPerformance();
  }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){wheel.stop(true);if(!photo.active)pause()}else{dirty=true;last=performance.now()}});
const pads=new Gamepads();
function padMenu(index=0){
  const labels=['Automatic',...pads.devices.map(d=>'Pad '+(d.index+1))];
  const manual=pads.devices.findIndex(d=>d.key===pads.manual);
  panel('gamepad','Gamepad','Settings   /   Controller',[
    ['Controller',dir=>{pads.select(dir);padMenu()},null,labels[manual+1],'Automatic follows the last pad used in menus. In a race the selected controller stays in control.'],
    [...option('Layout','nintendo',[false,true],['Xbox','Nintendo'],()=>padMenu(1)),'Match the letters on your controller. A selects and B goes back.'],
    [...option('Vibration','rumble',[0,.5,1],['Off','Reduced','Full'],()=>padMenu(2)),'Adjust the motors for kerbs, slip, touchdown and transformations.'],
    ['Test vibration',async()=>{
      const panel=el('padPanel');
      const result=await pulse(pad,settings.rumble);
      if(panel===el('padPanel')&&selected===3)el('note').textContent=result;
    },'gauge',undefined,'Send a short pulse at your selected strength.'],
    ['Back',back,'back',undefined,'Return to Settings.']
  ],instruments(settings.nintendo),'',index);
  monitor(el('padPanel'),pads,pad);
}
function readPad(now){
  const menu=!['drive','sky','film','skyReplay'].includes(mode);
  const manual=pads.manual;
  const sample=pads.read(navigator.getGamepads?.()||[],menu,now,settings.nintendo);
  const hadPad=!!pad;
  pad=sample.pad;
  padState=sample.buttons;
  // The first poll after reconnect can report a held LB as a new edge.
  if(menu||!hadPad||sample.disconnected||!padState[4])padRear=false;
  else if(sample.edges[4]&&(mode==='sky'||mode==='drive'))padRear=true;
  if(mode==='gamepad'){
    if(manual!==pads.manual)padMenu(selected);
    monitor(el('padPanel'),pads,pad);
  }
  if(sample.disconnected){
    padUsed=false;footer();pause();
    return;
  }
  if(!pad)return;
  if(!padUsed&&sample.active){padUsed=true;footer()}
  const b=sample.edges;
  if(photo.active){photo.pad(b);return}
  if(menu){
    // Never route B through the adjustable row's previous-value action.
    if(b[1]||b[9])press('Escape');
    else if(b[0])press('Enter');
    else if(b[3]&&mode==='venues')press('KeyG');
    else if(sample.step)press(sample.step);
    return;
  }
  // Pause takes priority over shifts or D-pad taps from the same poll.
  if(b[9]){press('Escape');return}
  const map=mode==='film'||mode==='skyReplay'?{0:'Enter',1:'Escape',2:'Space',3:'KeyC',4:'KeyH',5:'KeyF',14:'ArrowLeft',15:'ArrowRight'}:{0:'KeyE',1:'KeyQ',2:'KeyR',3:'KeyC',12:'KeyV',13:'KeyT',14:'KeyH',15:'KeyX'};
  const sourceMode=mode;
  for(const [n,code] of Object.entries(map))if(b[n]){
    press(code);
    if(mode!==sourceMode)break;
  }
}
// Steering unwind depends on the last driving device. Looking back or
// changing the HUD can switch button prompts without changing that device.
let digitalSteering=true;
function controls(){
  const key=(a,b)=>Number(keys.has(a)||keys.has(b));
  const kb=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
  const analog=wheel.input;
  const x=pad?.axes[0]||0;
  const axis=Math.sign(x)*Math.max(0,Math.abs(x)-settings.deadzone)/(1-settings.deadzone);
  const throttle=key('KeyW','ArrowUp'),brake=key('KeyS','ArrowDown');
  const rt=pad?.buttons[7]?.value||0,lt=pad?.buttons[6]?.value||0;
  if(kb||axis||analog)digitalSteering=!!kb;
  else if(throttle||brake)digitalSteering=true;
  else if(rt>.08||lt>.08)digitalSteering=false;
  return {
    manual:settings.manual,setup:settings,shift,deploy:!!(keys.has('ShiftLeft')||keys.has('ShiftRight')||padState[5]),
    wheel:!!analog && !kb && !axis,
    steer:kb||axis||analog?.steer||0,throttle:Math.max(analog?.throttle||0,throttle,rt),
    brake:Math.max(analog?.brake||0,brake,lt),
    digital:digitalSteering,assist:settings.assist,abs:settings.abs,tc:settings.tc
  };
}
let recording,film;
function linkReplay(){
  const label=()=>settings.replayChase?'Chase':'Director';
  const item=['Instant replay',()=>playFilm('replay'),'film',label(),
    'Choose the opening camera with ← / →. Chase stays behind your car. Select to play.'];
  item.adjust=()=>{
    settings.replayChase=!settings.replayChase;
    save();
    item[3]=label();
    buttonLabel(commands.children[selected],item[0],item[2],item[3]);
  };
  return item;
}
function playFilm(kind){
  wheel.stop();
  const replay=kind==='replay',special=flight.active;
  const s=special?flight.race:session;
  const count=special?s.cars.length:s.race.cars.length;
  if(kind==='intro'){
    clearDriveCommands();
    if(!special)session.race.configureCar(session.player,controls());
  }
  const length=replay?recording.end-recording.start:kind==='intro'?introLength:finishLength;
  film={kind,length,time:0,view:replay&&settings.replayChase?1:-1,rate:1,paused:false};
  mode='film';
  el('panel').hidden=el('hud').hidden=el('signals').hidden=true;
  el('film').hidden=false;
  el('film').className=kind;
  el('film').style.opacity=1;
  el('grip').hidden=el('radio').hidden=true;
  document.body.classList.add('driving');
  const course=special?courseCard(flight.course).name:g.track.name;
  el('filmTitle').textContent=kind==='intro'?course:replay?'Replay':count===1?'Solo':'P'+s.position+'  /  '+count;
  el('filmSub').textContent=kind==='intro'?'Grand Prix   /   '+(special?flight.conditions():conditions()):
    replay?(replayCameras[film.view]||'Director'):'Chequered flag   /   '+duration(s.finishTime);
  updateFilmHints();
  if(!special){
    if(kind==='finish')audio.fadeFinish();
    else audio.setVolume(settings.volume/100);
  }
  if(!replay)drawFilm(0);
  last=performance.now();
}
function updateFilmHints(){
  el('filmHelp').innerHTML=film.kind==='replay'?
    hint([playLabel(film.paused,film.time,film.length),padUsed?'X':'Space'],['Seek','←','→'],['Camera',padUsed?'Y':'C'],
      ['Speed',padUsed?'A':'Enter'],['HUD',padUsed?'LB':'H'],['Photo',padUsed?'RB':'F'],['Back',padUsed?'B':'Esc']):
    hint(['Skip',padUsed?'A':wheel.input?'Enter / Paddle':'Enter']);
}
function stopFilm(){
  photo.close();
  if(film.kind==='intro'){
    endOpening(film);
    music.stop();
    if(flight.active)flight.resume();
    else drive();
  }
  else if(flight.active)flight.results();
  else if(session.finishTime!==null)results();
  else pauseMenu();
}
function filmInput(code){
  if(code==='Escape'||code==='KeyP'){pause();return}
  if(film.kind!=='replay'){
    if(code==='Enter'||code==='Space')stopFilm();
    return;
  }
  if(code==='KeyF'){film.paused=true;audio.setVolume(0);updateFilmHints();photo.open(padUsed);return}
  if(code==='KeyH'){el('film').hidden=!el('film').hidden;return}
  if(code==='KeyC'){
    film.view=(film.view+2)%(replayCameras.length+1)-1;
    el('filmSub').textContent=replayCameras[film.view]||'Director';
  }
  if(code==='Space'){
    if(film.paused&&film.time>=film.length){film.time=0;audio.resetReplay()}
    film.paused=!film.paused;dirty=true;
    audio.setVolume(film.paused?0:settings.volume/100);
  }
  if(code==='ArrowLeft'||code==='ArrowRight'){
    audio.resetReplay();
    film.time=Math.max(0,Math.min(film.length,film.time+(code==='ArrowLeft'?-3:3)));
  }
  if(code==='Enter')film.rate=nextSpeed(film.rate);
  updateFilmHints();
}
function drawFilm(dt){
  const intro=film.kind==='intro',replay=film.kind==='replay';
  if(film.paused&&!dirty&&film.lastDraw===film.time&&film.lastView===film.view&&film.lastRate===film.rate&&film.lastPaused)return;
  const advance=film.paused?0:dt*film.rate;
  film.time+=advance;
  if(film.time+1e-8>=film.length&&!film.paused){
    if(!replay){stopFilm();return}
    film.time=film.length;
    film.paused=true;
    audio.setVolume(0);
    updateFilmHints();
  }
  dirty=false;
  film.lastDraw=film.time;film.lastView=film.view;film.lastRate=film.rate;film.lastPaused=film.paused;
  el('playhead').style.transform='scaleX('+film.time/film.length+')';
  if(intro){
    clock+=advance;
    return drawOpening(film,cut=>{
      if(flight.active)return flight.frameOpening(cut,advance);
      const {race}=session;
      if(advance>0)audio.update(advance,race.cars[0],race.cars,{race},false,cut?-1:settings.view);
      g.draw(advance,clock,race,session.lap,false,false,cut);
    });
  }
  if(flight.active)return flight.frameFilm(film,advance);
  const race=replay?recording.at(recording.start+film.time):finishFrame(g.track,recording,film);
  if(replay)hud.replay(race);
  if(advance>0&&filmAudio(film)!=='off')audio.update(advance,race.cars[0],race.cars,{race},false,film.view,film.rate);
  if(replay)el('filmTime').textContent=duration(film.time).slice(0,6)+'  /  '+duration(film.length).slice(0,6)+'    '+film.rate+'×'+(film.paused?'    Paused':'');
  const lap=Math.max(1,1+Math.floor((race.cars[0].s-85)/g.track.length));
  g.draw(advance,race.time,race,session.solo?lap:Math.min(session.totalLaps,lap),false,false,film);
}

function soundtrack(){
  if(tour||benchmark)return 'off';
  if(mode==='skyReplay')return flight.replayRunning?'replay':'off';
  if(mode==='film')return filmAudio(film);
  return 'off';
}
function loop(now){
  if(graphicsLost())return;
  music.update(soundtrack(),settings,flight.active?flight.course:settings.venue);
  if(mode==='loading'||document.hidden){requestAnimationFrame(loop);return}
  const opening=mode==='film'&&film.kind==='intro';
  readPad(now);
  if(routeHover&&++routeHover.frames>=2&&now>=routeHover.after){
    const {apply}=routeHover;
    routeHover=null;
    apply();
  }
  if(photo.tick(now,pad))dirty=true;
  // Consume a simultaneous paddle and pad skip together even if the pad
  // already switched to the grid on this frame.
  const skippable=opening||mode==='film'&&film.kind!=='replay';
  wheel.poll(skippable||mode==='sky'||mode==='drive'&&!benchmark,skippable?code=>{
    if(mode==='film'&&code==='KeyE')press('Enter');
  }:press,()=>{
    pause();
    el('note').textContent='Wheel disconnected. Motor off. Reconnect or resume with keyboard or gamepad.';
  });
  if(['wheel','calibrate','motor'].includes(mode))wheelUI.display();
  if(mode==='loading'){requestAnimationFrame(loop);return}
  // A button edge consumed on this animation frame already drew the
  // complete first grid frame. Don't charge the preceding interval to it.
  if(opening&&(mode==='drive'||mode==='sky')){
    last=now;
    requestAnimationFrame(loop);
    return;
  }
  const delta=Math.max(0,(now-last)*.001);
  const dt=Math.min(delta,.125);
  last=now;
  frames++;frameTime+=delta;
  el('fps').hidden=!settings.fps;
  if(frameTime>.5){
    el('fps').textContent=Math.round(frames/frameTime)+' FPS';
    frames=frameTime=0;
  }
  if(flight.active){
    try{
      const input=mode==='sky'?flightInput(controls(),pad,wheel.input,keys,settings.deadzone):null;
      const preview=mode==='seating'?(selected===0?settings.view:0):null;
      if(preview!=null)el('liveView').textContent=preview===0&&settings.helmet?'Helmet':cameras[preview];
      if(mode==='film')drawFilm(dt);
      else flight.frame(dt,input,padUsed,dirty,delta,pad,preview,mode==='sky'&&lookingBack());
      dirty=false;
    }catch(error){
      console.error(error);
      endOpening(film);
      flight.failed();
    }
    requestAnimationFrame(loop);
    return;
  }
  if(mode==='film'){
    drawFilm(dt);
    requestAnimationFrame(loop);
    return;
  }
  const running=mode==='drive';
  const preview=mode==='seating';
  const menu=menuScene(mode)||['weekend','cup','resetCup'].includes(mode)||(['settings','help','display','advanced','driving','pilot','garage','sound'].includes(mode)&&prev==='home');
  if(running){
    const input=controls();
    const laps=session.completedLaps;
    acc+=dt;
    while(acc>=step){
      const moving=session.countdown<=0;
      session.tick(benchmark?benchmark.control(session):input,audio);
      lab.tick(session);
      // A button edge is consumed by exactly one simulation step, even at
      // 144 Hz where some displayed frames have no new physics sample.
      shift=input.shift=0;
      if(moving&&!benchmark)recording.record(session.race,session.finishTime!==null);
      acc-=step;
      if(session.finishTime!==null)break;
    }
    if(session.stage==='world')best=session.bestLap;
    else if(session.completedLaps>laps&&session.lapValid.at(-1)!==false&&!benchmark&&!session.weather){
      const lapTime=session.laps.at(-1);
      if(session.round!=null&&session.stage==='practice'&&practice(season,lapTime))save();
      if(!best||lapTime<best){
        best=lapTime;save();
        session.notify('Personal best   '+duration(best),2.3);
      }
    }
    if(session.finishTime===null)audio.update(dt,session.player,session.race.cars,session,!benchmark&&settings.radio,settings.view);
    const caption=settings.radio&&!benchmark?audio.caption:'';
    el('radio').hidden=!caption;
    if(caption&&el('transcript').textContent!==caption)el('transcript').textContent=caption;
    hud(session,settings,padUsed,best,!benchmark&&lookingBack(),input.wheel);
    lab.hud(session);
    tyrePanel(session.player,settings.hud&&settings.telemetry&&!benchmark,now,session.race.surface,session.race);
    wheel.updateForce(!benchmark && input.wheel && session.countdown<=0 && session.finishTime===null && document.hasFocus()?session.player:null,delta);
    if(!benchmark)feedback.update(pad,session.player,now,settings.rumble);
    if(benchmark){
      const done=benchmark.update(delta);
      el('toast').hidden=false;
      el('toast').textContent=(tour?(tour.results.length+1)+' / '+tour.schedule.length+'   '+g.track.name+'   '+conditions():'Auto test')+'   /   '+Math.max(0,Math.ceil(22-benchmark.elapsed))+' s';
      if(done){report();requestAnimationFrame(loop);return}
    }else if(session.finishTime!==null){
      scoreSeason(session);
      if(settings.films&&!session.solo){
        playFilm('finish');
        requestAnimationFrame(loop);
        return;
      }
      results();
    }
  }
  if(g?.preview&&(inPicker(mode)||menuScene(mode)&&g.preview.returning)){
    clock+=dt;
    const live=g.preview.draw(clock,dt,()=>g.draw(dt,clock,session.race,session.lap,true,false),!inPicker(mode));
    const {dataset}=el('panel');
    if(live&&inPicker(mode)){
      if(dataset.live!==live)dataset.live=live;
    }else delete dataset.live;
    requestAnimationFrame(loop);
    return;
  }
  // A fallback poster needs no background race render or per-frame GPU work.
  const poster=['hangar','flightHelp','guidance','focusTest'].includes(mode)||
    ((mode==='venues'||mode==='raceSetup')&&!el('panel').hasAttribute('data-live'));
  if(!poster&&(running||menu||preview||dirty)){
    clock+=dt;
    const view=selected===0?settings.view:0;
    if(preview)el('liveView').textContent=(view===0&&settings.helmet?'Helmet':cameras[view])+(view===0?'    /    '+(settings.fov+(settings.helmet?3:0))+'°':'');
    benchmark?.beginFrame();
    g.draw(dt,clock,session.race,session.lap,menu,running&&!benchmark&&lookingBack(),
      preview?{view,kind:'setup'}:null,mode==='drive'&&!benchmark?pad:null);
    benchmark?.endFrame();
    dirty=false;
  }
  requestAnimationFrame(loop);
}
// Release the previous scene before allocating the other circuit. Keep the
// road save, calibration and the single input/animation loop alive.
const graphicsLost=watchGraphics({
  nintendo:()=>settings.nintendo,
  stop(){
    endOpening(film);
    mode='loading';
    el('signals').hidden=true;
    keys.clear();
    wheel.stop(true);
    wheel.bridge?.enable(false);
    feedback.stop();
    audio?.dispose();
    music.dispose();
    flight.interrupt();
    benchmark?.dispose();
    benchmark=null;
    photo.close();
    // No pending body, panorama or upload should outlive the lost context.
    g?.stopGarage?.();
  }
});
const flightOptions={playFilm,settings,key,panel,keys,graphicsLost,showCourse,tyrePanel,toggleTelemetry,
  groundForce:(car,dt)=>wheel.updateForce(document.hasFocus()?car:null,dt),
  saveDriver:save,tearOff:()=>++tear,openSettings(){prev='skyPause';settingsMenu()},
  onStart:id=>recent.remember(id),
  home:(quick=false)=>paddock(quick?primary:setupRow),
  activate(id){
    clearDriveCommands();mode=id;dirty=true;
    el('panel').hidden=el('hud').hidden=el('film').hidden=true;
    document.body.classList.add('driving');
    wheel.stop();
    if(id==='sky'&&flight.onGrid){
      flight.frame(0,flightInput(controls(),pad,wheel.input,keys,settings.deadzone),padUsed,true);
    }
    last=performance.now();
  },
  swap(title,ready,failed,returning=false){
    if(graphicsLost())return;
    g?.preview?.clear();
    mode='loading';
    el('film').hidden=true;
    keys.clear();wheel.stop();audio.setVolume(0);
    el('loading').hidden=false;
    el('panel').hidden=el('hud').hidden=true;
    el('status').textContent=title;
    requestAnimationFrame(()=>requestAnimationFrame(async()=>{
      if(graphicsLost())return;
      try{
        lab.start(null);
        audio.releaseSession();
        g?.dispose();
        recording=film=session=hud=g=null;
        const canvas=document.createElement('canvas');
        canvas.id='world';el('world').replaceWith(canvas);
        if(returning){
          g=createGraphics(canvas,settings);
          pendingWeather=false;
          hud=createHud(g.track);
          home();
        }
        await ready(canvas);
        el('loading').hidden=true;
        last=performance.now();
        if(document.hidden)pause();
      }catch(error){
        console.error(error);
        if(failed)failed();
        else el('status').textContent='Unable to reload the circuit. Restart the game to reopen the paddock.';
      }
    }));
  }
};
const airEvent=flightEvent(flightOptions);
const orbitEvent=flightEvent({...flightOptions,orbital:true});
const diveEvent=flightEvent({...flightOptions,dive:true});
let flight=airEvent;
function boot(){
  try{
    g=createGraphics(el('world'),settings);
    addEventListener('resize',resized);
    audio=new RaceAudio(g.track.length);
    hud=createHud(g.track);
    home();
    // Prewarm cockpit and track materials before the car is released from the grid.
    g.draw(.016,0,session.race,1,false,false);
    g.draw(.016,0,session.race,1,true,false);
    el('loading').hidden=true;
    last=performance.now();
    requestAnimationFrame(loop);
  }catch(e){
    console.error(e);
    el('status').textContent='Game failed to load. Check your graphics driver and WebGL 2 support. '+e.message;
  }
}
document.fonts.ready.then(()=>requestAnimationFrame(boot));
